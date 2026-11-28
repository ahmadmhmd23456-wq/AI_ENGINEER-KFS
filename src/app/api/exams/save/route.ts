import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { autoSaveAttemptAnswers } from "@/lib/exam-engine";
import prisma from "@/lib/prisma";

export async function POST(req: NextRequest) {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const body = await req.json().catch(() => ({}));
    const attemptId = typeof body?.attemptId === "string" ? body.attemptId.trim() : "";
    const rawAnswers = body?.answers;
    const tabSwitched = Boolean(body?.tabSwitched);

    if (!attemptId) {
      return NextResponse.json(
        { error: "معرف المحاولة مطلوب" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const sanitizedAnswers: Record<string, string> = {};
    if (rawAnswers && typeof rawAnswers === "object" && !Array.isArray(rawAnswers)) {
      for (const [k, v] of Object.entries(rawAnswers)) {
        if (typeof k === "string" && typeof v === "string") {
          sanitizedAnswers[k] = v.slice(0, 500);
        }
      }
    }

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

    const result = await autoSaveAttemptAnswers({
      attemptId,
      userId: authUser.id,
      answers: sanitizedAnswers,
      tabSwitched,
    });

    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Exam Save Error:", error);
    return NextResponse.json(
      { error: "فشل حفظ إجابات الامتحان" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
