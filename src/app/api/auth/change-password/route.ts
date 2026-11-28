import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { buildRateLimitHeaders, consumeRateLimit } from "@/lib/rate-limiter";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";

export async function POST(req: NextRequest) {
  try {
    const { error, user: sessionUser } = await requireAuth();
    if (error || !sessionUser) {
      return error!;
    }

    const { ipAddress, userAgent } = extractRequestMeta(req);
    const rateRes = consumeRateLimit({
      bucket: "change_password",
      key: `${sessionUser.id}:${ipAddress}`,
      maxRequests: 5,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateRes.allowed) {
      return NextResponse.json(
        { error: "تم تجاوز محاولات تغيير كلمة المرور مؤقتاً. يرجى المحاولة لاحقاً." },
        { status: 429, headers: buildRateLimitHeaders(rateRes) }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { currentPassword, newPassword } = body;

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "يرجى إدخال كلمة المرور الحالية والجديدة." },
        { status: 400, headers: buildRateLimitHeaders(rateRes) }
      );
    }

    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return NextResponse.json(
        { error: "كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف وأرقام." },
        { status: 400, headers: buildRateLimitHeaders(rateRes) }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, passwordHash: true },
    });

    if (!user) {
      return NextResponse.json(
        { error: "المستخدم غير موجود." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (user.passwordHash) {
      const isCurrentValid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!isCurrentValid) {
        return NextResponse.json(
          { error: "كلمة المرور الحالية غير صحيحة." },
          { status: 400, headers: buildRateLimitHeaders(rateRes) }
        );
      }
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    await recordAuditEvent({
      userId: user.id,
      action: "PASSWORD_CHANGED",
      ipAddress,
      userAgent,
      reason: "تم تحديث كلمة المرور من إعدادات الحساب",
    });

    return NextResponse.json(
      {
        success: true,
        message: "تم تحديث كلمة المرور بنجاح.",
      },
      { headers: buildRateLimitHeaders(rateRes) }
    );
  } catch (error: any) {
    console.error("Change Password Error:", error?.message || error);
    return NextResponse.json(
      { error: "فشل تحديث كلمة المرور." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
