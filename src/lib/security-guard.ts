import prisma from "./prisma";
import { sendWhatsAppAlertToAdmin } from "./whatsapp";
import { deriveServerDeviceBinding } from "./device-trust";
import { recordAuditEvent } from "./audit";
import { clearLoginLockouts } from "./rate-limiter";

export interface SecurityCheckInput {
  email: string;
  phone?: string;
  deviceFingerprint: string;
  deviceName?: string;
  ipAddress: string;
  userAgent: string;
}

export interface SecurityCheckResult {
  allowed: boolean;
  isLocked: boolean;
  reason?: string;
  user?: any;
}

/**
 * محرك الأمان والربط الثلاثي:
 * يتحقق من (Google Email/ID + رقم الهاتف + بصمة الجهاز).
 * في حالة وجود أي تضارب أو محاولة دخول مشبوهة، يتم قفل الحساب فوراً وإرسال تنبيه عاجل للأدمن.
 */
export async function verifyLoginSecurity(input: SecurityCheckInput): Promise<SecurityCheckResult> {
  const { email, phone, deviceFingerprint, deviceName, ipAddress, userAgent } = input;

  // 1. البحث عن المستخدم بالبريد الإلكتروني
  let user = await prisma.user.findUnique({
    where: { email },
    include: {
      devices: true,
      academicLevel: true,
    },
  });

  // 2. إذا كان الحساب غير موجود بالبريد، لكن تم تمرير رقم هاتف: نفحص هل الرقم مرتبط بحساب آخر؟
  if (!user && phone) {
    const existingUserWithPhone = await prisma.user.findUnique({
      where: { phone },
      include: { devices: true },
    });

    if (existingUserWithPhone) {
      await recordAuditEvent({
        userId: existingUserWithPhone.id,
        action: "PHONE_EMAIL_CONFLICT",
        attemptedEmail: email,
        attemptedPhone: phone,
        ipAddress,
        userAgent,
        reason: "محاولة ربط رقم هاتف مسجل مسبقاً ببريد إلكتروني مختلف",
      });

      return {
        allowed: false,
        isLocked: false,
        reason: "تعذر إتمام الربط؛ رقم الهاتف مسجل مسبقاً. يرجى تسجيل الدخول بحسابك الأساسي.",
      };
    }
  }

  // 3. إذا كان المستخدم غير مسجل بعد (تسجيل جديد Onboarding)
  if (!user) {
    return {
      allowed: true,
      isLocked: false,
      user: null,
    };
  }

  // 4. إذا كان الحساب مقفولاً بالفعل
  if (user.status === "LOCKED") {
    // تسجيل محاولة دخول لحساب محظور
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "BLOCKED_LOGIN_ATTEMPT",
        attemptedEmail: email,
        attemptedFingerprint: deviceFingerprint,
        ipAddress,
        userAgent,
        reason: "محاولة دخول بحساب محظور حالياً (LOCKED)",
      },
    });

    return {
      allowed: false,
      isLocked: true,
      reason: "تم إيقاف حسابك من قبل الإدارة. يرجى التواصل مع الدعم الفني.",
      user,
    };
  }

  // إذا كان الأدمن، يُسمح له بالدخول من أي جهاز مصرح
  if (user.role === "ADMIN") {
    return {
      allowed: true,
      isLocked: false,
      user,
    };
  }

  // 5. فحص بصمة الجهاز المرتبطة بالخادم للطالب (بدون قفل دائم تلقائي)
  const serverBoundFp = deriveServerDeviceBinding(deviceFingerprint, userAgent);
  const matchingDevice = user.devices.find(
    (d) =>
      d.deviceFingerprint === serverBoundFp ||
      d.deviceFingerprint === deviceFingerprint
  );

  if (!matchingDevice || !matchingDevice.isApproved) {
    const approvedDevicesCount = user.devices.filter((d) => d.isApproved).length;

    if (approvedDevicesCount >= user.maxAllowedDevices) {
      if (!matchingDevice) {
        await prisma.deviceSession.create({
          data: {
            userId: user.id,
            deviceFingerprint: serverBoundFp,
            deviceName: deviceName || "جهاز جديد بانتظار التحقق",
            ipAddress,
            userAgent,
            isApproved: false,
            lastActiveAt: new Date(),
          },
        });
      }

      await recordAuditEvent({
        userId: user.id,
        action: "NEW_DEVICE_CHALLENGE",
        attemptedEmail: email,
        attemptedPhone: phone,
        attemptedFingerprint: serverBoundFp,
        attemptedDeviceModel: deviceName || userAgent.substring(0, 60),
        ipAddress,
        userAgent,
        reason: `محاولة دخول من جهاز جديد غير معتمد (${deviceName || userAgent.substring(0, 40)}) - مطلوب تحدي تحقق بدون قفل دائم.`,
      });

      return {
        allowed: false,
        isLocked: false,
        reason: "تم رصد تسجيل دخول من جهاز جديد. يرجى تأكيد الجهاز برمز التحقق أو مراجعة الإدارة.",
        user,
      };
    } else {
      await prisma.deviceSession.create({
        data: {
          userId: user.id,
          deviceFingerprint: serverBoundFp,
          deviceName: deviceName || "متصفح الويب",
          ipAddress,
          userAgent,
          isApproved: true,
          lastActiveAt: new Date(),
        },
      });
    }
  } else {
    // تحديث وقت آخر نشاط للجهاز
    await prisma.deviceSession.update({
      where: { id: matchingDevice.id },
      data: {
        lastActiveAt: new Date(),
        ipAddress,
      },
    });
  }

  return {
    allowed: true,
    isLocked: false,
    user,
  };
}

/**
 * قفل الحساب فوراً وإرسال إشعار عاجل للأدمن (واتساب + لوحة التحكم + AuditLog)
 */
export async function lockAccountAndAlertAdmin(params: {
  user: any;
  reason: string;
  attemptedEmail?: string;
  attemptedFingerprint?: string;
  ipAddress: string;
  userAgent: string;
}) {
  const { user, reason, attemptedEmail, attemptedFingerprint, ipAddress, userAgent } = params;

  // 1. قفل الحساب فوراً في قاعدة البيانات
  await prisma.user.update({
    where: { id: user.id },
    data: { status: "LOCKED" },
  });

  // 2. تدوين الواقعة في سجل التدقيق الأمني (AuditLog)
  const audit = await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: "ACCOUNT_LOCKED",
      attemptedEmail: attemptedEmail || user.email,
      attemptedPhone: user.phone,
      attemptedFingerprint,
      ipAddress,
      userAgent,
      reason,
    },
  });

  // 3. إنشاء إشعار داخلي في لوحة الأدمن
  await prisma.notification.create({
    data: {
      userId: user.id,
      channel: "IN_APP",
      type: "SECURITY_ALERT",
      title: "🚨 تنبيه أمني عاجل: تم قفل حساب طالب",
      body: `تم إيقاف حساب الطالب: ${user.name} (رقم: ${user.phone}) بسبب: ${reason}`,
      status: "SENT",
    },
  });

  // 4. إرسال رسالة واتساب فورية إلى هاتف الأدمن المباشر
  const adminPhone = process.env.ADMIN_PHONE || "01012345678";
  const alertMessage = `🚨 *تنبيه أمني عاجل - تم إيقاف حساب طالب!*
👤 *اسم الطالب:* ${user.name}
📱 *رقم الهاتف:* ${user.phone || "غير مسجل"}
📧 *الجيميل الأصلي:* ${user.email}
⚠️ *الجيميل المشبوه المحاول:* ${attemptedEmail || "نفسه"}
💻 *بصمة الجهاز:* ${attemptedFingerprint ? attemptedFingerprint.substring(0, 16) + "..." : "غير معروفة"}
🌐 *عنوان الـ IP:* ${ipAddress}
⏰ *الوقت:* ${new Date().toLocaleString("ar-EG")}
📝 *السبب:* ${reason}

يمكنك مراجعة وفك الحظر من لوحة تحكم الأدمن:
${process.env.NEXTAUTH_URL || "http://localhost:3000"}/admin/locked-accounts`;

  try {
    await sendWhatsAppAlertToAdmin(adminPhone, alertMessage);
  } catch (err) {
    console.error("فشل إرسال إشعار الواتساب للأدمن:", err);
  }

  return audit;
}

/**
 * فك الحظر بواسطة الأدمن مع تسجيل الملاحظات وتحديد الإجراء
 */
export async function unlockStudentAccount(params: {
  userId: string;
  adminId?: string | null;
  adminNotes: string;
  actionType: "UNLOCK_ONLY" | "CHANGE_EMAIL" | "AUTHORIZE_NEW_DEVICE" | "RESET_ALL_DEVICES";
  newEmail?: string;
  newDeviceFingerprint?: string;
}) {
  const { userId, adminId, adminNotes, actionType, newEmail, newDeviceFingerprint } = params;

  const updateData: any = {
    status: "ACTIVE",
  };

  if (actionType === "CHANGE_EMAIL" && newEmail) {
    updateData.email = newEmail.toLowerCase().trim();
  }
  if (actionType === "RESET_ALL_DEVICES") {
    updateData.phoneType = null;
    updateData.initialFingerprint = null;
  }

  // تطبيق فك الحظر على حالة المستخدم
  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: updateData,
  });

  // إدارة الأجهزة حسب الإجراء المختار بحيث لا يظل هناك جهاز معلق (isApproved: false) يُبقي الحساب في قائمة المحظورين
  if (actionType === "RESET_ALL_DEVICES") {
    await prisma.deviceSession.deleteMany({
      where: { userId },
    });
  } else if (actionType === "AUTHORIZE_NEW_DEVICE") {
    // اعتماد كل الأجهزة المعلقة التي حاول الطالب الدخول منها
    await prisma.deviceSession.updateMany({
      where: { userId, isApproved: false },
      data: { isApproved: true, lastActiveAt: new Date() },
    });

    const trimmedFp = newDeviceFingerprint?.trim();
    if (trimmedFp) {
      await prisma.deviceSession.upsert({
        where: {
          userId_deviceFingerprint: {
            userId,
            deviceFingerprint: trimmedFp,
          },
        },
        update: { isApproved: true, lastActiveAt: new Date() },
        create: {
          userId,
          deviceFingerprint: trimmedFp,
          deviceName: "جهاز مصرح به يدوياً من الأدمن",
          ipAddress: "Admin-Approved",
          userAgent: "Manual Approval",
          isApproved: true,
        },
      });
    }
  } else {
    // في حالة UNLOCK_ONLY أو CHANGE_EMAIL: إزالة جلسات التحقق المعلقة حتى يُغلق التنبيه مع الإبقاء على الأجهزة المعتمدة سابقاً
    await prisma.deviceSession.deleteMany({
      where: { userId, isApproved: false },
    });
  }

  // مسح أي حظر مؤقت (Rate Limit) مرتبط بالبريد أو الهاتف أو تحديات الأجهزة
  clearLoginLockouts({
    userId,
    identifiers: [updatedUser.email, updatedUser.phone],
  });

  // توثيق فك الحظر في الـ AuditLog (مع تجنب تمرير معرف غير موجود في جدول User)
  await prisma.auditLog.create({
    data: {
      userId,
      action: "MANUAL_UNLOCK",
      reason: `تم فك الحظر بواسطة الأدمن. الإجراء: ${actionType}`,
      adminNotes,
      resolvedByUserId: adminId || null,
      resolvedAt: new Date(),
      ipAddress: "Admin-Panel",
      userAgent: "Admin-Panel",
    },
  });

  return updatedUser;
}
