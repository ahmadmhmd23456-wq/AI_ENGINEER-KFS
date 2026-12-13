import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { getExamAttemptReview } from "@/lib/exam-engine";
import prisma from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const url = new URL(req.url);
    const attemptId = url.searchParams.get("attemptId")?.trim() || null;
    const examId = url.searchParams.get("examId")?.trim() || null;

    let targetAttemptId = attemptId;

    if (!targetAttemptId && examId) {
      const attempt = await prisma.examAttempt.findFirst({
        where: { examId, userId: authUser.id },
        orderBy: { createdAt: "desc" },
      });
      if (!attempt) {
        return NextResponse.json(
          { error: "لم يتم العثور على محاولة لهذا الامتحان" },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      targetAttemptId = attempt.id;
    }

    if (!targetAttemptId) {
      return NextResponse.json(
        { error: "معرف المحاولة أو الامتحان مطلوب" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const review = await getExamAttemptReview(targetAttemptId, authUser.id, {
      isAdmin: authUser.role === "ADMIN",
    });
    return NextResponse.json(review, { headers: NO_STORE_HEADERS });
  } catch (error: any) {
    console.error("Exam Review GET Error:", error);
    const isForbiddenError =
      error?.message === "محاولة الامتحان غير موجودة" ||
      error?.message === "الاشتراك غير مفعل لهذه المادة";
    const safeMsg =
      error?.message && error.message.includes("الامتحان")
        ? error.message
        : "فشل جلب تفاصيل وإجابات الامتحان";
    return NextResponse.json(
      { error: safeMsg },
      { status: isForbiddenError ? 403 : 400, headers: NO_STORE_HEADERS }
    );
  }
}
