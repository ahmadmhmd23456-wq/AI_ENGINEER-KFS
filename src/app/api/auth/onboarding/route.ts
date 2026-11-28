import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { normalizeEgyptianPhone } from "@/lib/arabic-search";
import {
  DEVICE_COOKIE_NAME,
  deriveServerDeviceBinding,
  mintSignedDeviceCookieValue,
} from "@/lib/device-trust";

export async function POST(req: NextRequest) {
  try {
    // التحقق الخادمي الصارم من الجلسة وحالة الحساب (يمنع الحسابات المقفولة أو المعلقة من إعادة تفعيل نفسها)
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) {
      return error!;
    }

    const body = await req.json().catch(() => ({}));
    const { name, phone, academicLevelId, deviceFingerprint, deviceName } = body;

    const email = authUser.email;
    const cleanPhone = typeof phone === "string" ? normalizeEgyptianPhone(phone.trim()) || phone.trim() : "";

    if (!name || !cleanPhone || !academicLevelId) {
      return NextResponse.json(
        { error: "برجاء استكمال جميع البيانات المطلوبة" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // منع ربط رقم هاتف مسجل لطالب آخر
    const existingPhoneOwner = await prisma.user.findUnique({
      where: { phone: cleanPhone },
      select: { id: true },
    });
    if (existingPhoneOwner && existingPhoneOwner.id !== authUser.id) {
      return NextResponse.json(
        { error: "تعذر ربط رقم الهاتف بالبيانات المدخلة." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // التحقق من أن رقم الهاتف تم تأكيده بواسطة OTP حديث (خلال آخر 30 دقيقة)
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);
    const verifiedOtp = await prisma.otpVerification.findFirst({
      where: {
        phone: cleanPhone,
        isVerified: true,
        createdAt: { gte: thirtyMinutesAgo },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!verifiedOtp) {
      return NextResponse.json(
        { error: "لم يتم تأكيد رقم الهاتف حديثاً عبر رمز التحقق OTP" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // التحقق من الدفعة المختارة
    const level = await prisma.academicLevel.findUnique({
      where: { id: String(academicLevelId).trim() },
    });

    if (!level) {
      return NextResponse.json(
        { error: "الدفعة المختارة غير صالحة" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { ipAddress, userAgent } = extractRequestMeta(req);

    // عدم السماح للطالب بتغيير فرقته الدراسية بعد التفعيل الأولي
    const existingAccount = await prisma.user.findUnique({
      where: { id: authUser.id },
      select: { academicLevelId: true },
    });
    const finalLevelId =
      authUser.role === "ADMIN" || !existingAccount?.academicLevelId
        ? level.id
        : existingAccount.academicLevelId;

    const user = await prisma.user.update({
      where: { id: authUser.id },
      data: {
        name: String(name).replace(/[<>]/g, "").trim().slice(0, 80),
        phone: cleanPhone,
        phoneVerified: new Date(),
        academicLevelId: finalLevelId,
      },
    });

    // استهلاك سجل التحقق بعد إتمام التسجيل لمنع إعادة استخدامه
    await prisma.otpVerification
      .delete({ where: { id: verifiedOtp.id } })
      .catch(() => {});

    await recordAuditEvent({
      userId: user.id,
      action: "STUDENT_ONBOARDING_COMPLETED",
      attemptedEmail: email,
      attemptedPhone: cleanPhone,
      ipAddress,
      userAgent,
      reason: "إكمال وتوثيق بيانات الحساب بنجاح",
    });

    const response = NextResponse.json(
      {
        success: true,
        message: "تم تفعيل حسابك واختيار الدفعة بنجاح!",
        redirectUrl: "/student/courses",
      },
      { headers: NO_STORE_HEADERS }
    );

    // تسجيل بصمة الجهاز المرتبطة بالخادم للحساب
    if (deviceFingerprint) {
      const boundFp = deriveServerDeviceBinding(String(deviceFingerprint), userAgent);
      const sessionDevice = await prisma.deviceSession.upsert({
        where: {
          userId_deviceFingerprint: {
            userId: user.id,
            deviceFingerprint: boundFp,
          },
        },
        update: {
          isApproved: true,
          lastActiveAt: new Date(),
        },
        create: {
          userId: user.id,
          deviceFingerprint: boundFp,
          deviceName: String(deviceName || "جهاز الطالب الأساسي").slice(0, 80),
          ipAddress,
          userAgent,
          isApproved: true,
        },
      });

      response.cookies.set(
        DEVICE_COOKIE_NAME,
        mintSignedDeviceCookieValue(sessionDevice.id),
        {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 180,
        }
      );
    }

    return response;
  } catch (error: any) {
    console.error("Onboarding API Error:", error?.message || error);
    return NextResponse.json(
      { error: "حدث خطأ أثناء حفظ البيانات. يرجى المحاولة مرة أخرى." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
