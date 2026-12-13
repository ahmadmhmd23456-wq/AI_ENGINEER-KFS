import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { finalizeAndGradeAttempt, getExamAttemptReview } from "@/lib/exam-engine";
import prisma from "@/lib/prisma";
import { examSubmitSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const body = await req.json().catch(() => ({}));
    const parsed = examSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "معرف المحاولة مطلوب" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { attemptId, answers: sanitizedAnswers, violationReason } = parsed.data;

    if (authUser.role !== "ADMIN") {
      const attempt = await prisma.examAttempt.findFirst({
        where: { id: attemptId, userId: authUser.id },
        include: { exam: { select: { subjectId: true } } },
      });
      if (!attempt) {
        return NextResponse.json(
          { error: "غير مصرح لهذه المحاولة" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      const purchase = await prisma.purchase.findFirst({
        where: {
          userId: authUser.id,
          subjectId: attempt.exam.subjectId,
          status: "COMPLETED",
        },
      });
      if (!purchase) {
        return NextResponse.json(
          { error: "الاشتراك غير مفعل لهذه المادة" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    // التصحيح وتحديد انتهاء الوقت يتم حصراً على السيرفر
    const result = await finalizeAndGradeAttempt(
      attemptId,
      authUser.id,
      false,
      sanitizedAnswers,
      Boolean(violationReason)
    );

    if (violationReason) {
      const ipAddress =
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("x-real-ip") ||
        "unknown";
      const userAgent = (req.headers.get("user-agent") || "unknown").slice(0, 300);
      await prisma.auditLog
        .create({
          data: {
            userId: authUser.id,
            action: "EXAM_AUTO_SUBMIT",
            ipAddress,
            userAgent,
            reason: `📝 تسليم تلقائي للامتحان: ${String(violationReason).slice(0, 200)}`,
          },
        })
        .catch(() => {});
    }

    const review = await getExamAttemptReview(attemptId, authUser.id, {
      isAdmin: authUser.role === "ADMIN",
    });

    return NextResponse.json(
      {
        success: true,
        score: result.score,
        isPassed: result.isPassed,
        submittedAt: result.submittedAt,
        review,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Submit Exam Error:", error);
    return NextResponse.json(
      { error: "فشل تسليم الامتحان" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
}
