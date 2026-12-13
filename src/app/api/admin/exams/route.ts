import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAdmin } from "@/lib/auth-guard";
import { EXAM_PDF_POOL_PREFIX } from "@/lib/exam-pdf";
import { adminExamCreateSchema } from "@/lib/validation";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const { searchParams } = new URL(req.url);
    const subjectId = searchParams.get("subjectId");

    const where: any = {};
    if (subjectId) where.subjectId = subjectId;

    const [examsRaw, subjects, questions, poolSettings] = await Promise.all([
      prisma.exam.findMany({
        where,
        include: {
          subject: { select: { id: true, name: true, academicLevel: true } },
          attempts: {
            include: {
              user: { select: { id: true, name: true, phone: true } },
            },
            orderBy: { score: "desc" },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.subject.findMany({
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" },
      }),
      prisma.question.findMany({
        where: subjectId ? { subjectId } : undefined,
        include: { subject: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.platformSetting.findMany({
        where: { key: { startsWith: EXAM_PDF_POOL_PREFIX } },
      }),
    ]);

    const poolMap = new Map<string, { fileName: string; extractedCount: number; updatedAt: string }>();
    for (const row of poolSettings) {
      const id = row.key.slice(EXAM_PDF_POOL_PREFIX.length);
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed?.questionIds)) {
          poolMap.set(id, {
            fileName: String(parsed.fileName || "exam.pdf"),
            extractedCount: Number(parsed.extractedCount || parsed.questionIds.length || 0),
            updatedAt: String(parsed.updatedAt || ""),
          });
        }
      } catch {}
    }

    const exams = examsRaw.map((exam) => ({
      ...exam,
      pdfPool: poolMap.get(exam.id) || null,
    }));

    return NextResponse.json({ exams, subjects, questions }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Admin Exams GET Error:", error);
    return NextResponse.json(
      { error: "فشل تحميل الامتحانات" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

// إنشاء أو تعديل امتحان
export async function POST(req: NextRequest) {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const body = await req.json().catch(() => ({}));
    const parsed = adminExamCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "برجاء استكمال كافة حقول الامتحان المطلوبة" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const {
      id,
      subjectId,
      title,
      description,
      durationMinutes,
      totalMarks,
      passMarks,
      questionsToSelect,
      windowStartTime,
      windowEndTime,
      showAnswersPolicy,
      isPublished,
    } = parsed.data;

    const parsedStart = windowStartTime ? new Date(windowStartTime) : new Date();
    const parsedEnd = windowEndTime
      ? new Date(windowEndTime)
      : new Date(parsedStart.getTime() + (parseInt(String(durationMinutes ?? 60), 10) || 60) * 60 * 1000);

    if (Number.isNaN(parsedStart.getTime()) || Number.isNaN(parsedEnd.getTime())) {
      return NextResponse.json(
        { error: "تنسيق موعد بداية أو نهاية الامتحان غير صالح" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (parsedEnd.getTime() <= parsedStart.getTime()) {
      return NextResponse.json(
        { error: "يجب أن يكون موعد غلق الامتحان بعد موعد بدايته." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // حساب المدة الإجمالية تلقائياً من الساعة العالمية للامتحان (من البداية للنهاية)
    const computedDurationMinutes = Math.max(
      1,
      Math.round((parsedEnd.getTime() - parsedStart.getTime()) / 60000)
    );

    const data: any = {
      subjectId,
      title,
      description,
      durationMinutes: computedDurationMinutes,
      totalMarks,
      passMarks: passMarks ?? totalMarks / 2,
      questionsToSelect,
      windowStartTime: parsedStart,
      windowEndTime: parsedEnd,
      showAnswersPolicy: showAnswersPolicy || "AFTER_WINDOW_CLOSES",
      isPublished: isPublished !== undefined ? isPublished : true,
    };

    let exam;
    if (id) {
      exam = await prisma.exam.update({ where: { id }, data });
      // مزامنة المحاولات الجارية فوراً لتلتزم بالموعد العالمي المحدّث
      await prisma.examAttempt.updateMany({
        where: { examId: id, status: "IN_PROGRESS" },
        data: { serverDueTime: parsedEnd },
      });
    } else {
      exam = await prisma.exam.create({ data });
    }

    return NextResponse.json({ success: true, exam }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Admin Exams POST Error:", error);
    return NextResponse.json(
      { error: "فشل حفظ بيانات الامتحان" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
