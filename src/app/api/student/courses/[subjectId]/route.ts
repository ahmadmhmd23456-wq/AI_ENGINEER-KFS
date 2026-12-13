import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ subjectId: string }> }
) {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const { subjectId } = await params;
    if (!subjectId || typeof subjectId !== "string") {
      return NextResponse.json(
        { error: "معرف المادة غير صالح" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const isAdmin = authUser.role === "ADMIN";

    // 1. التحقق من شراء المادة (أو وجود محتوى مجاني مسموح؟ صفحة المادة محصورة بالمشتركين فقط)
    if (!isAdmin) {
      const purchase = await prisma.purchase.findFirst({
        where: {
          userId: authUser.id,
          subjectId,
          status: "COMPLETED",
        },
      });

      if (!purchase) {
        return NextResponse.json(
          { error: "هذا الكورس مغلق، يتطلب تفعيل الاشتراك يدوياً من قِبل الإدارة" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    const now = new Date();

    // 2. جلب تفاصيل المادة ومحتوياتها بدون كشف الروابط الخام أو المعرفات الخارجية
    const subject = await prisma.subject.findUnique({
      where: { id: subjectId },
      select: {
        id: true,
        name: true,
        code: true,
        description: true,
        imageUrl: true,
        price: true,
        term: true,
        department: true,
        isActive: true,
        academicLevel: {
          select: { id: true, name: true, slug: true },
        },
        lessons: {
          where: isAdmin
            ? {}
            : {
                isPublished: true,
                OR: [{ publishAt: null }, { publishAt: { lte: now } }],
              },
          orderBy: { order: "asc" },
          select: {
            id: true,
            title: true,
            description: true,
            order: true,
            publishAt: true,
            videos: {
              orderBy: { order: "asc" },
              select: {
                id: true,
                title: true,
                durationSeconds: true,
                order: true,
                isPreviewFree: true,
              },
            },
            files: {
              orderBy: { order: "asc" },
              select: {
                id: true,
                title: true,
                fileSize: true,
                fileType: true,
                order: true,
                isPreviewFree: true,
              },
            },
          },
        },
        exams: {
          where: isAdmin ? {} : { isPublished: true },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            title: true,
            description: true,
            durationMinutes: true,
            totalMarks: true,
            passMarks: true,
            questionsToSelect: true,
            windowStartTime: true,
            windowEndTime: true,
            attempts: {
              where: { userId: authUser.id },
              select: {
                id: true,
                score: true,
                isPassed: true,
                status: true,
                submittedAt: true,
              },
            },
          },
        },
      },
    });

    if (!subject || (!isAdmin && !subject.isActive)) {
      return NextResponse.json(
        { error: "المادة غير موجودة أو غير متاحة" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ...subject, serverNow: now.toISOString() },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Subject Content GET Error:", error);
    return NextResponse.json(
      { error: "فشل تحميل محتوى المادة" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
