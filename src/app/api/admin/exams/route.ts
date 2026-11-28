import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAdmin } from "@/lib/auth-guard";
import { EXAM_PDF_POOL_PREFIX } from "@/lib/exam-pdf";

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

    const body = await req.json();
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
    } = body;

    if (!subjectId || !title || !durationMinutes || !totalMarks || !questionsToSelect) {
      return NextResponse.json({ error: "برجاء استكمال كافة حقول الامتحان المطلوبة" }, { status: 400 });
    }

    const data: any = {
      subjectId,
      title,
      description,
      durationMinutes: parseInt(durationMinutes),
      totalMarks: parseFloat(totalMarks),
      passMarks: parseFloat(passMarks || totalMarks / 2),
      questionsToSelect: parseInt(questionsToSelect),
      windowStartTime: new Date(windowStartTime || Date.now()),
      windowEndTime: new Date(windowEndTime || Date.now() + 86400000),
      showAnswersPolicy: showAnswersPolicy || "AFTER_WINDOW_CLOSES",
      isPublished: isPublished !== undefined ? isPublished : true,
    };

    let exam;
    if (id) {
      exam = await prisma.exam.update({ where: { id }, data });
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
