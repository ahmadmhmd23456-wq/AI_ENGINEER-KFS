import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { generateVideoEmbedUrl } from "@/lib/video-helper";

export async function POST(req: NextRequest) {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const body = await req.json().catch(() => ({}));
    const videoId = typeof body?.videoId === "string" ? body.videoId.trim() : "";

    if (!videoId) {
      return NextResponse.json(
        { error: "معرف الفيديو مطلوب" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const video = await prisma.video.findUnique({
      where: { id: videoId },
      include: {
        lesson: {
          include: { subject: true },
        },
      },
    });

    if (!video) {
      return NextResponse.json(
        { error: "الفيديو غير موجود" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const isAdmin = authUser.role === "ADMIN";

    if (!isAdmin) {
      if (!video.lesson.subject.isActive || !video.lesson.isPublished) {
        return NextResponse.json(
          { error: "هذه الحصة غير متاحة حالياً" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      if (video.lesson.publishAt && new Date(video.lesson.publishAt) > new Date()) {
        return NextResponse.json(
          { error: "هذه الحصة مجدولة للعرض في تاريخ لاحق" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      if (!video.isPreviewFree) {
        const purchase = await prisma.purchase.findFirst({
          where: {
            userId: authUser.id,
            subjectId: video.lesson.subjectId,
            status: "COMPLETED",
          },
        });

        if (!purchase) {
          return NextResponse.json(
            { error: "يجب الاشتراك في هذه المادة أولاً لمشاهدة الفيديو" },
            { status: 403, headers: NO_STORE_HEADERS }
          );
        }
      }
    }

    const progress = await prisma.videoProgress.findUnique({
      where: {
        userId_videoId: {
          userId: authUser.id,
          videoId: video.id,
        },
      },
    });

    const signedUrl = generateVideoEmbedUrl(video.provider, video.videoId);

    return NextResponse.json(
      {
        success: true,
        signedUrl,
        provider: video.provider,
        lastPositionSeconds: progress?.lastPositionSeconds || 0,
        duration: video.durationSeconds,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Sign Video Error:", error);
    return NextResponse.json(
      { error: "حدث خطأ أثناء إعداد رابط الفيديو" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
