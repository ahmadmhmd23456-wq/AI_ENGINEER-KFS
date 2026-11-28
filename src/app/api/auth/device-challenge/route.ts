import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { normalizeEgyptianPhone } from "@/lib/arabic-search";
import { sendOtpWhatsApp } from "@/lib/whatsapp";
import { buildRateLimitHeaders, consumeRateLimit } from "@/lib/rate-limiter";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import {
  DEVICE_COOKIE_NAME,
  deriveServerDeviceBinding,
  mintSignedDeviceCookieValue,
  sanitizeHeaderString,
} from "@/lib/device-trust";
import { NO_STORE_HEADERS } from "@/lib/auth-guard";

const isProduction = process.env.NODE_ENV === "production";

export async function POST(req: NextRequest) {
  const { ipAddress, userAgent } = extractRequestMeta(req);

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");
    const identifier = String(body?.identifier || "").trim().toLowerCase();
    const password = String(body?.password || "");
    const code = String(body?.code || "").trim();
    const rawFingerprint = sanitizeHeaderString(body?.deviceFingerprint, "unknown-fp", 128);
    const deviceModel = sanitizeHeaderString(body?.phoneType, "جهاز جديد", 100);

    if (!identifier || !password) {
      return NextResponse.json(
        { error: "البيانات غير مكتملة" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rateRes = consumeRateLimit({
      bucket: "device_challenge_api",
      key: `${identifier}:${ipAddress}`,
      maxRequests: 6,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateRes.allowed) {
      return NextResponse.json(
        { error: "تم تجاوز محاولات التحقق من الجهاز مؤقتاً. يرجى المحاولة بعد قليل." },
        { status: 429, headers: buildRateLimitHeaders(rateRes) }
      );
    }

    const normalizedPhone = normalizeEgyptianPhone(identifier);
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: identifier },
          { phone: identifier },
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
        ],
      },
    });

    const isPasswordValid = user?.passwordHash
      ? await bcrypt.compare(password, user.passwordHash)
      : false;

    if (!user || !isPasswordValid || user.status === "LOCKED") {
      return NextResponse.json(
        { error: "تعذر التحقق من بيانات الحساب أو الحساب غير متاح." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    if (action === "SEND_CHALLENGE_OTP") {
      if (!user.phone) {
        return NextResponse.json(
          { error: "لا يوجد رقم هاتف مسجل لهذا الحساب. يرجى التواصل مع الأدمن لاعتماد جهازك." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const sendOtpRate = consumeRateLimit({
        bucket: "device_challenge_send_otp",
        key: `${user.id}:${ipAddress}`,
        maxRequests: 3,
        windowMs: 15 * 60 * 1000,
      });
      if (!sendOtpRate.allowed) {
        return NextResponse.json(
          { error: "يرجى الانتظار قبل طلب رمز تحقق جديد." },
          { status: 429, headers: buildRateLimitHeaders(sendOtpRate) }
        );
      }

      const rawCode = crypto.randomInt(100000, 1000000).toString();
      const codeHash = await bcrypt.hash(rawCode, 10);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await prisma.otpVerification.create({
        data: {
          phone: user.phone,
          codeHash,
          expiresAt,
        },
      });

      const sent = await sendOtpWhatsApp(user.phone, rawCode);

      if (!sent) {
        return NextResponse.json(
          {
            error:
              "إرسال الواتساب غير مفعّل حالياً؛ يمكن للأدمن اعتماد جهازك مباشرة من لوحة التحكم.",
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: "تم إرسال رمز تأكيد الجهاز إلى رقم هاتفك المسجل.",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action === "VERIFY_DEVICE_CHALLENGE") {
      if (!user.phone || !/^\d{6}$/.test(code)) {
        return NextResponse.json(
          { error: "رمز التحقق يجب أن يكون مكوناً من 6 أرقام." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const otpRecord = await prisma.otpVerification.findFirst({
        where: {
          phone: user.phone,
          isVerified: false,
          expiresAt: { gt: new Date() },
          attempts: { lt: 5 },
        },
        orderBy: { createdAt: "desc" },
      });

      if (!otpRecord) {
        return NextResponse.json(
          { error: "رمز التحقق منتهي أو غير صالح." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const isCodeValid = await bcrypt.compare(code, otpRecord.codeHash);
      if (!isCodeValid) {
        await prisma.otpVerification.update({
          where: { id: otpRecord.id },
          data: { attempts: { increment: 1 } },
        });
        await recordAuditEvent({
          userId: user.id,
          action: "DEVICE_CHALLENGE_FAILED",
          attemptedEmail: user.email,
          attemptedPhone: user.phone,
          attemptedDeviceModel: deviceModel,
          ipAddress,
          userAgent,
          reason: "فشل إدخال رمز التحقق لتأكيد الجهاز الجديد",
        });
        return NextResponse.json(
          { error: "رمز التحقق غير صحيح." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      // منع تغيير الأجهزة المتكرر بشكل مفرط (حد أقصى 2 تبديل ذاتي كل 30 يوماً)
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const recentSelfApprovals = await prisma.auditLog.count({
        where: {
          userId: user.id,
          action: "DEVICE_CHALLENGE_VERIFIED",
          createdAt: { gte: thirtyDaysAgo },
        },
      });

      if (recentSelfApprovals >= 2) {
        return NextResponse.json(
          { error: "تجاوزت الحد المسموح لتغيير الأجهزة ذاتياً هذا الشهر. يرجى مراجعة الإدارة." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      await prisma.otpVerification.update({
        where: { id: otpRecord.id },
        data: { isVerified: true },
      });

      const serverBoundFingerprint = deriveServerDeviceBinding(rawFingerprint, userAgent);

      const approvedSession = await prisma.deviceSession.upsert({
        where: {
          userId_deviceFingerprint: {
            userId: user.id,
            deviceFingerprint: serverBoundFingerprint,
          },
        },
        update: {
          isApproved: true,
          deviceModel,
          deviceName: deviceModel,
          ipAddress,
          userAgent,
          lastActiveAt: new Date(),
        },
        create: {
          userId: user.id,
          deviceFingerprint: serverBoundFingerprint,
          deviceName: deviceModel,
          deviceModel,
          ipAddress,
          userAgent,
          isApproved: true,
          lastActiveAt: new Date(),
        },
      });

      await recordAuditEvent({
        userId: user.id,
        action: "DEVICE_CHALLENGE_VERIFIED",
        attemptedEmail: user.email,
        attemptedPhone: user.phone,
        attemptedFingerprint: serverBoundFingerprint,
        attemptedDeviceModel: deviceModel,
        ipAddress,
        userAgent,
        reason: `تم تأكيد واعتماد الجهاز الجديد (${deviceModel}) عبر رمز OTP بنجاح`,
      });

      const response = NextResponse.json(
        {
          success: true,
          message: "تم تأكيد جهازك الجديد بنجاح، جاري تسجيل الدخول...",
        },
        { headers: NO_STORE_HEADERS }
      );

      response.cookies.set(
        DEVICE_COOKIE_NAME,
        mintSignedDeviceCookieValue(approvedSession.id),
        {
          httpOnly: true,
          sameSite: "lax",
          secure: isProduction,
          path: "/",
          maxAge: 365 * 24 * 60 * 60,
        }
      );

      return response;
    }

    return NextResponse.json(
      { error: "إجراء غير مدعوم" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Device Challenge Error:", error);
    return NextResponse.json(
      { error: "حدث خطأ أثناء معالجة التحقق من الجهاز." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
