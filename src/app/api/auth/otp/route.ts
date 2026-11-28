import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { sendOtpWhatsApp } from "@/lib/whatsapp";
import { buildRateLimitHeaders, consumeRateLimit } from "@/lib/rate-limiter";
import { extractRequestMeta } from "@/lib/audit";
import { NO_STORE_HEADERS } from "@/lib/auth-guard";

// التحقق من صيغة الهاتف المصري: 010, 011, 012, 015 متبوعة بـ 8 أرقام
const EGYPT_PHONE_REGEX = /^01[0125][0-9]{8}$/;

export async function POST(req: NextRequest) {
  try {
    const { ipAddress } = extractRequestMeta(req);
    const body = await req.json().catch(() => ({}));
    const { action, phone, code } = body;

    if (!phone || typeof phone !== "string" || !EGYPT_PHONE_REGEX.test(phone.trim())) {
      return NextResponse.json(
        { error: "برجاء إدخال رقم هاتف مصري صحيح يبدأ بـ 01 (11 رقماً)" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const cleanPhone = phone.trim();

    if (action === "SEND_OTP") {
      const ipRate = consumeRateLimit({
        bucket: "otp_send_ip",
        key: ipAddress,
        maxRequests: 6,
        windowMs: 15 * 60 * 1000,
      });
      if (!ipRate.allowed) {
        return NextResponse.json(
          { error: "تم تجاوز الحد المسموح لطلبات الرمز مؤقتاً. يرجى المحاولة لاحقاً." },
          { status: 429, headers: buildRateLimitHeaders(ipRate) }
        );
      }

      const phoneRate = consumeRateLimit({
        bucket: "otp_send_phone",
        key: cleanPhone,
        maxRequests: 3,
        windowMs: 10 * 60 * 1000,
      });
      if (!phoneRate.allowed) {
        return NextResponse.json(
          { error: "يرجى الانتظار قبل طلب رمز تحقق جديد." },
          { status: 429, headers: buildRateLimitHeaders(phoneRate) }
        );
      }

      // 1. فحص هل الرقم مستخدم بالفعل دون كشف وجود الحساب للعميل
      const existingUser = await prisma.user.findFirst({
        where: {
          phone: cleanPhone,
          phoneVerified: { not: null },
        },
        select: { id: true },
      });

      if (existingUser) {
        await new Promise((r) => setTimeout(r, 350));
        return NextResponse.json(
          {
            success: true,
            message: "إذا كان الرقم مؤهلاً للتحقق، فقد تم تجهيز الرمز وإرساله.",
          },
          { headers: buildRateLimitHeaders(phoneRate) }
        );
      }

      // 2. توليد رمز OTP آمن مشفر (CSPRNG) مكون من 6 أرقام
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
          message: "إذا كان الرقم مؤهلاً للتحقق، فقد تم تجهيز الرمز وإرساله.",
          devOtp:
            process.env.NODE_ENV === "development" &&
            process.env.ENABLE_DEV_OTP === "true"
              ? rawCode
              : undefined,
        },
        { headers: buildRateLimitHeaders(phoneRate) }
      );
    }

    if (action === "VERIFY_OTP") {
      const verifyRate = consumeRateLimit({
        bucket: "otp_verify",
        key: `${cleanPhone}:${ipAddress}`,
        maxRequests: 8,
        windowMs: 15 * 60 * 1000,
      });
      if (!verifyRate.allowed) {
        return NextResponse.json(
          { error: "تم تجاوز عدد محاولات التحقق. يرجى الانتظار والمحاولة لاحقاً." },
          { status: 429, headers: buildRateLimitHeaders(verifyRate) }
        );
      }

      if (!code || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
        return NextResponse.json(
          { error: "رمز التحقق يجب أن يتكون من 6 أرقام" },
          { status: 400, headers: buildRateLimitHeaders(verifyRate) }
        );
      }

      // البحث عن آخر OTP ساري وغير متجاوز لمحاولات التخمين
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
        return NextResponse.json(
          { error: "رمز التحقق منتهي الصلاحية أو غير صالح، برجاء طلب رمز جديد" },
          { status: 400, headers: buildRateLimitHeaders(verifyRate) }
        );
      }

      const isValid = await bcrypt.compare(code.trim(), otpRecord.codeHash);
      if (!isValid) {
        await prisma.otpVerification.update({
          where: { id: otpRecord.id },
          data: { attempts: { increment: 1 } },
        });

        return NextResponse.json(
          { error: "رمز التحقق غير صحيح، برجاء المحاولة مجدداً" },
          { status: 400, headers: buildRateLimitHeaders(verifyRate) }
        );
      }

      await prisma.otpVerification.update({
        where: { id: otpRecord.id },
        data: { isVerified: true },
      });

      return NextResponse.json(
        {
          success: true,
          message: "تم التحقق من رقم الهاتف بنجاح",
        },
        { headers: buildRateLimitHeaders(verifyRate) }
      );
    }

    return NextResponse.json(
      { error: "إجراء غير معروف" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error("OTP API Error:", error?.message || error);
    return NextResponse.json(
      { error: "حدث خطأ أثناء معالجة الطلب" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
