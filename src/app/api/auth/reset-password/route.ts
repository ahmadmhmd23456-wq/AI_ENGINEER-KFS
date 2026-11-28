import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { sendOtpWhatsApp } from "@/lib/whatsapp";
import {
  buildRateLimitHeaders,
  checkLoginRateLimit,
  consumeRateLimit,
  recordFailedLogin,
  recordSuccessfulLogin,
} from "@/lib/rate-limiter";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { NO_STORE_HEADERS } from "@/lib/auth-guard";

const EGYPT_PHONE_REGEX = /^01[0125][0-9]{8}$/;
const UNIFIED_RESET_MESSAGE = "إذا كان الرقم مسجلاً، فقد تم إرسال رمز التحقق بنجاح.";

export async function POST(req: NextRequest) {
  try {
    const { ipAddress, userAgent } = extractRequestMeta(req);

    const body = await req.json().catch(() => ({}));
    const { action, phone, code, newPassword } = body;

    if (!phone || typeof phone !== "string" || !EGYPT_PHONE_REGEX.test(phone.trim())) {
      return NextResponse.json(
        { error: "برجاء إدخال رقم هاتف مصري صحيح يبدأ بـ 01 (11 رقماً)" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const cleanPhone = phone.trim();

    // فحص حظر الـ Rate Limiter
    const rateCheck = checkLoginRateLimit(cleanPhone, ipAddress);
    if (rateCheck.isBlocked) {
      return NextResponse.json(
        { error: `تم حظر المحاولات مؤقتاً. يرجى الانتظار ${rateCheck.waitSeconds} ثانية.` },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            ...(rateCheck.waitSeconds ? { "Retry-After": String(rateCheck.waitSeconds) } : {}),
          },
        }
      );
    }

    // 1. طلب رمز استعادة كلمة المرور
    if (action === "REQUEST_RESET") {
      const reqRate = consumeRateLimit({
        bucket: "pwd_reset_request",
        key: `${cleanPhone}:${ipAddress}`,
        maxRequests: 3,
        windowMs: 15 * 60 * 1000,
      });
      if (!reqRate.allowed) {
        return NextResponse.json(
          { error: "تم تجاوز الحد المسموح لطلبات الاستعادة. يرجى الانتظار والمحاولة لاحقاً." },
          { status: 429, headers: buildRateLimitHeaders(reqRate) }
        );
      }

      const user = await prisma.user.findFirst({
        where: { phone: cleanPhone },
        select: { id: true, status: true },
      });

      // رسالة آمنة عامة ومطابقة تماماً لا تؤكد أو تنفي وجود الحساب لمنع فحص المستخدمين
      if (!user || user.status === "LOCKED") {
        await new Promise((r) => setTimeout(r, 450));
        return NextResponse.json(
          {
            success: true,
            message: UNIFIED_RESET_MESSAGE,
          },
          { headers: buildRateLimitHeaders(reqRate) }
        );
      }

      const rawCode = crypto.randomInt(100000, 1000000).toString();
      const codeHash = await bcrypt.hash(rawCode, 10);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await prisma.otpVerification.create({
        data: {
          phone: cleanPhone,
          codeHash,
          expiresAt,
        },
      });

      await sendOtpWhatsApp(cleanPhone, rawCode);

      return NextResponse.json(
        {
          success: true,
          message: UNIFIED_RESET_MESSAGE,
        },
        { headers: buildRateLimitHeaders(reqRate) }
      );
    }

    // 2. التحقق من الرمز وتعيين كلمة المرور الجديدة
    if (action === "CONFIRM_RESET") {
      if (!code || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
        return NextResponse.json(
          { error: "رمز التحقق يجب أن يتكون من 6 أرقام." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      if (!newPassword || typeof newPassword !== "string" || newPassword.length < 8) {
        return NextResponse.json(
          { error: "كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف وأرقام." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const otpRecord = await prisma.otpVerification.findFirst({
        where: {
          phone: cleanPhone,
          isVerified: false,
          expiresAt: { gt: new Date() },
          attempts: { lt: 5 },
        },
        orderBy: { createdAt: "desc" },
      });

      if (!otpRecord) {
        await recordFailedLogin(cleanPhone, ipAddress);
        return NextResponse.json(
          { error: "رمز التحقق منتهي الصلاحية أو غير صالح، يرجى طلب رمز جديد." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const isCodeValid = await bcrypt.compare(code.trim(), otpRecord.codeHash);
      if (!isCodeValid) {
        await recordFailedLogin(cleanPhone, ipAddress);
        await prisma.otpVerification.update({
          where: { id: otpRecord.id },
          data: { attempts: { increment: 1 } },
        });
        return NextResponse.json(
          { error: "رمز التحقق غير صحيح، يرجى المحاولة مجدداً." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      await prisma.otpVerification.update({
        where: { id: otpRecord.id },
        data: { isVerified: true },
      });

      const passwordHash = await bcrypt.hash(newPassword, 12);
      const targetUser = await prisma.user.findFirst({
        where: { phone: cleanPhone },
        select: { id: true },
      });

      await prisma.user.updateMany({
        where: { phone: cleanPhone },
        data: { passwordHash },
      });

      if (targetUser) {
        await recordAuditEvent({
          userId: targetUser.id,
          action: "PASSWORD_RESET_COMPLETED",
          attemptedPhone: cleanPhone,
          ipAddress,
          userAgent,
          reason: "تم إعادة تعيين كلمة المرور بنجاح عبر رمز التحقق",
        });
      }

      recordSuccessfulLogin(cleanPhone, ipAddress);

      return NextResponse.json(
        {
          success: true,
          message: "تم تغيير كلمة المرور بنجاح.",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { error: "إجراء غير مدعوم." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error("Reset Password Error:", error?.message || error);
    return NextResponse.json(
      { error: "فشل معالجة طلب استعادة كلمة المرور." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
