import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { startOrResumeExam } from "@/lib/exam-engine";
import prisma from "@/lib/prisma";
import { examStartSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const body = await req.json().catch(() => ({}));
    const parsed = examStartSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "معرف الامتحان مطلوب" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const { examId } = parsed.data;

    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      include: { subject: true },
    });

    if (!exam) {
      return NextResponse.json(
        { error: "الامتحان غير موجود" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (authUser.role !== "ADMIN") {
      if (!exam.isPublished || !exam.subject.isActive) {
        return NextResponse.json(
          { error: "هذا الامتحان غير متاح حالياً" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      const purchase = await prisma.purchase.findFirst({
        where: {
          userId: authUser.id,
          subjectId: exam.subjectId,
          status: "COMPLETED",
        },
      });

      if (!purchase) {
        return NextResponse.json(
          { error: "يجب الاشتراك في المادة أولاً لدخول الامتحان" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "127.0.0.1";
    const userAgent = (req.headers.get("user-agent") || "Web-Browser").slice(0, 300);

    const result = await startOrResumeExam({
      examId,
      userId: authUser.id,
      ipAddress,
      userAgent,
    });

    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (error: any) {
    console.error("Start Exam Error:", error);
    const safeMsg =
      error?.message &&
      (error.message.includes("الامتحان") ||
        error.message.includes("الأسئلة") ||
        error.message.includes("نافذة") ||
        error.message.includes("موعد") ||
        error.message.includes("متصفح") ||
        error.message.includes("محاولة") ||
        error.message.includes("الساعة"))
        ? error.message
        : "فشل بدء الامتحان";
    return NextResponse.json({ error: safeMsg }, { status: 400, headers: NO_STORE_HEADERS });
  }
}
