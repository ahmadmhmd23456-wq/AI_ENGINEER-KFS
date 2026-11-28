import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";

export async function POST(req: NextRequest) {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const body = await req.json().catch(() => ({}));
    const videoId = typeof body?.videoId === "string" ? body.videoId.trim() : "";
    const positionSeconds = Number(body?.positionSeconds);
    const durationSeconds = Number(body?.durationSeconds || 0);

    if (!videoId || !Number.isFinite(positionSeconds) || positionSeconds < 0) {
      return NextResponse.json(
        { error: "البيانات غير صالحة" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const video = await prisma.video.findUnique({
      where: { id: videoId },
      include: {
        lesson: {
          include: { subject: { select: { id: true, isActive: true } } },
        },
      },
    });

    if (!video) {
      return NextResponse.json(
        { error: "الفيديو غير موجود" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    // التحقق من ملكية الاشتراك أو الصلاحية لمنع IDOR وتزييف تقدم أي مادة أخرى
    if (authUser.role !== "ADMIN" && !video.isPreviewFree) {
      const purchase = await prisma.purchase.findFirst({
        where: {
          userId: authUser.id,
          subjectId: video.lesson.subjectId,
          status: "COMPLETED",
        },
      });
      if (!purchase) {
        return NextResponse.json(
          { error: "غير مصرح بتحديث تقدم فيديو غير مشترك به" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    const maxValidSeconds = video.durationSeconds > 0 ? video.durationSeconds + 30 : 86400;
    const clampedPosition = Math.min(Math.floor(positionSeconds), maxValidSeconds);
    const refDuration = video.durationSeconds > 0 ? video.durationSeconds : durationSeconds;
    const isCompleted = refDuration > 0 ? clampedPosition >= refDuration * 0.9 : false;

    const progress = await prisma.videoProgress.upsert({
      where: {
        userId_videoId: {
          userId: authUser.id,
          videoId: video.id,
        },
      },
      update: {
        lastPositionSeconds: clampedPosition,
        isCompleted: isCompleted ? true : undefined,
      },
      create: {
        userId: authUser.id,
        videoId: video.id,
        lastPositionSeconds: clampedPosition,
        maxPositionSeconds: clampedPosition,
        isCompleted,
      },
    });

    return NextResponse.json({ success: true, progress }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Video Progress Error:", error);
    return NextResponse.json(
      { error: "فشل حفظ تقدم المشاهدة" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
