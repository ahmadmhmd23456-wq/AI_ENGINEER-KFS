import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { generatePresignedPdfUrl } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const body = await req.json().catch(() => ({}));
    const fileId = typeof body?.fileId === "string" ? body.fileId.trim() : "";

    if (!fileId) {
      return NextResponse.json(
        { error: "معرف الملف مطلوب" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const file = await prisma.file.findUnique({
      where: { id: fileId },
      include: {
        lesson: {
          include: { subject: true },
        },
      },
    });

    if (!file) {
      return NextResponse.json(
        { error: "الملف غير موجود" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const isAdmin = authUser.role === "ADMIN";

    if (!isAdmin) {
      if (!file.lesson.subject.isActive || !file.lesson.isPublished) {
        return NextResponse.json(
          { error: "هذا الملف غير متاح حالياً" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      if (file.lesson.publishAt && new Date(file.lesson.publishAt) > new Date()) {
        return NextResponse.json(
          { error: "هذا الملف مجدول للنشر في تاريخ لاحق" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      if (!file.isPreviewFree) {
        const purchase = await prisma.purchase.findFirst({
          where: {
            userId: authUser.id,
            subjectId: file.lesson.subjectId,
            status: "COMPLETED",
          },
        });

        if (!purchase) {
          return NextResponse.json(
            { error: "يجب الاشتراك في هذه المادة أولاً للاطلاع على هذا الملف" },
            { status: 403, headers: NO_STORE_HEADERS }
          );
        }
      }
    }

    const presignedUrl = generatePresignedPdfUrl(file.s3Key, 300); // 5 دقائق فقط

    return NextResponse.json(
      {
        success: true,
        presignedUrl,
        title: file.title,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Sign PDF Error:", error);
    return NextResponse.json(
      { error: "فشل إعداد رابط الملف" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
