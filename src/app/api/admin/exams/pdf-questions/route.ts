import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAdmin } from "@/lib/auth-guard";
import { buildRateLimitHeaders, consumeRateLimit } from "@/lib/rate-limiter";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import {
  extractQuestionsFromPdfWithAi,
  getExamPdfPool,
  saveExamPdfPool,
  validatePdfBuffer,
} from "@/lib/exam-pdf";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { error, user: adminUser } = await requireAdmin();
    if (error || !adminUser) return error!;

    const { ipAddress, userAgent } = extractRequestMeta(req);
    const rateRes = consumeRateLimit({
      bucket: "admin_exam_pdf_extract",
      key: `${adminUser.id}:${ipAddress}`,
      maxRequests: 80,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateRes.allowed) {
      return NextResponse.json(
        { error: "تم تجاوز الحد المسموح لتحليل ملفات PDF مؤقتاً. يرجى الانتظار قليلاً." },
        { status: 429, headers: buildRateLimitHeaders(rateRes) }
      );
    }

    const formData = await req.formData();
    const fileEntry = formData.get("file");
    const subjectId = String(formData.get("subjectId") || "").trim();
    const examId = String(formData.get("examId") || "").trim();
    const mode = String(formData.get("mode") || "REPLACE").toUpperCase() === "APPEND" ? "APPEND" : "REPLACE";
    const extractMode =
      String(formData.get("extractMode") || "COUNT").toUpperCase() === "ALL" ? "ALL" : "COUNT";
    const requestedCountRaw = parseInt(String(formData.get("questionCount") || ""), 10);
    const questionPointsOverride = parseFloat(String(formData.get("questionPoints") || ""));

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: "يرجى إرفاق ملف PDF صالح." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!subjectId) {
      return NextResponse.json(
        { error: "يرجى تحديد المادة الدراسية." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const subject = await prisma.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, name: true },
    });
    if (!subject) {
      return NextResponse.json(
        { error: "المادة غير موجودة." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    let targetExam: { id: string; subjectId: string; totalMarks: number; questionsToSelect: number; title: string } | null =
      null;
    if (examId) {
      targetExam = await prisma.exam.findUnique({
        where: { id: examId },
        select: { id: true, subjectId: true, totalMarks: true, questionsToSelect: true, title: true },
      });
      if (!targetExam || targetExam.subjectId !== subject.id) {
        return NextResponse.json(
          { error: "الامتحان المحدد غير موجود أو لا ينتمي لهذه المادة." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    }

    const arrayBuf = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const pdfCheck = validatePdfBuffer(buffer);
    if (!pdfCheck.valid) {
      return NextResponse.json(
        { error: pdfCheck.error || "ملف PDF غير صالح." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const questionCount = Number.isFinite(requestedCountRaw)
      ? Math.min(Math.max(requestedCountRaw, 1), 60)
      : targetExam
      ? Math.min(Math.max(targetExam.questionsToSelect * 2, 10), 40)
      : 20;

    // حساب درجة السؤال تلقائياً لتتطابق مع إجمالي درجات الامتحان وعدد أسئلته المسحوبة
    const questionPoints = targetExam
      ? Number((Number(targetExam.totalMarks) / Math.max(1, targetExam.questionsToSelect)).toFixed(2))
      : Number.isFinite(questionPointsOverride) && questionPointsOverride > 0
      ? questionPointsOverride
      : 1;

    const extracted = await extractQuestionsFromPdfWithAi({
      pdfBase64: buffer.toString("base64"),
      subjectName: subject.name,
      questionCount,
      questionPoints,
      extractMode,
    });

    if (!extracted.ok) {
      return NextResponse.json(
        { error: "error" in extracted ? extracted.error : "فشل تحليل ملف PDF." },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    // منع تكرار الأسئلة المتطابقة في نفس المادة أو داخل نفس الدفعة
    const normalizeQuestionKey = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
    const existingSubjectQuestions = await prisma.question.findMany({
      where: { subjectId: subject.id },
      select: { id: true, text: true },
    });
    const existingByText = new Map<string, string>();
    for (const eq of existingSubjectQuestions) {
      if (eq?.text) {
        existingByText.set(normalizeQuestionKey(eq.text), eq.id);
      }
    }

    const toCreate: typeof extracted.questions = [];
    const reusedIds: string[] = [];
    const seenBatch = new Set<string>();
    for (const q of extracted.questions) {
      const key = normalizeQuestionKey(q.text);
      if (seenBatch.has(key)) continue;
      seenBatch.add(key);
      const existingId = existingByText.get(key);
      if (existingId) {
        reusedIds.push(existingId);
      } else {
        toCreate.push(q);
      }
    }

    const createdQuestions =
      toCreate.length > 0
        ? await prisma.$transaction(
            toCreate.map((q) =>
              prisma.question.create({
                data: {
                  subjectId: subject.id,
                  type: q.type,
                  text: q.text,
                  options: q.options,
                  correctAnswer: q.correctAnswer,
                  points: q.points,
                  explanation: q.explanation,
                },
              })
            )
          )
        : [];

    const newIds = [...createdQuestions.map((q) => q.id), ...reusedIds];
    const cleanFileName = (fileEntry.name || "exam-source.pdf").replace(/[<>]/g, "").slice(0, 120);

    let updatedPool = null;
    if (targetExam) {
      const existingPool = mode === "APPEND" ? await getExamPdfPool(targetExam.id) : null;
      const mergedIds = Array.from(new Set([...(existingPool?.questionIds || []), ...newIds]));
      updatedPool = {
        fileName: cleanFileName,
        questionIds: mergedIds,
        extractedCount: mergedIds.length,
        updatedAt: new Date().toISOString(),
      };
      await saveExamPdfPool(targetExam.id, updatedPool);
    }

    await recordAuditEvent({
      userId: adminUser.id,
      resolvedByUserId: adminUser.id,
      action: "EXAM_PDF_QUESTIONS_GENERATED",
      reason: `استخراج ${createdQuestions.length} سؤال من ملف PDF (${cleanFileName}) لمادة ${subject.name}${
        targetExam ? ` للامتحان "${targetExam.title}"` : ""
      }`,
      ipAddress,
      userAgent,
    });

    return NextResponse.json(
      {
        success: true,
        extractedCount: newIds.length,
        createdCount: createdQuestions.length,
        reusedCount: reusedIds.length,
        questionIds: newIds,
        model: extracted.model,
        pool: updatedPool,
        message: `تم استخراج ${newIds.length} سؤالاً (جديد: ${createdQuestions.length}) من ملف "${cleanFileName}"!`,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Admin Exam PDF Upload Error:", error);
    return NextResponse.json(
      { error: "حدث خطأ أثناء معالجة ملف PDF واستخراج الأسئلة." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
