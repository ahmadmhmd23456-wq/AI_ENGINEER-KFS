import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAdmin } from "@/lib/auth-guard";
import { buildStudentSearchQuery } from "@/lib/arabic-search";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { clearLoginLockouts } from "@/lib/rate-limiter";
import bcrypt from "bcryptjs";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const levelId = searchParams.get("levelId") || "";
    const status = searchParams.get("status") || "";

    const where: any = { role: "STUDENT" };
    if (levelId) where.academicLevelId = levelId;
    if (status) where.status = status;
    if (search) {
      const searchQuery = buildStudentSearchQuery(search);
      Object.assign(where, searchQuery);
    }

    const students = await prisma.user.findMany({
      where,
      include: {
        academicLevel: true,
        devices: {
          orderBy: { lastActiveAt: "desc" },
        },
        purchases: {
          where: { status: "COMPLETED" },
          select: {
            id: true,
            subjectId: true,
            amount: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            purchases: { where: { status: "COMPLETED" } },
            examAttempts: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const levels = await prisma.academicLevel.findMany({
      orderBy: { order: "asc" },
    });

    const subjects = await prisma.subject.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        code: true,
        price: true,
        academicLevelId: true,
        academicLevel: {
          select: {
            id: true,
            name: true,
          },
        },
        department: true,
        term: true,
      },
      orderBy: [
        { term: "asc" },
        { order: "asc" },
      ],
    });

    return NextResponse.json({ students, levels, subjects });
  } catch (error) {
    console.error("Admin Students GET Error:", error);
    return NextResponse.json({ error: "فشل تحميل قائمة الطلاب" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { error, user: adminUser } = await requireAdmin();
    if (error || !adminUser) return error!;

    const { ipAddress, userAgent } = extractRequestMeta(req);
    const body = await req.json();
    const {
      userId,
      action,
      newEmail,
      newPassword,
      academicLevelId,
      department,
      subjectId,
      grant,
      deviceId,
      maxAllowedDevices,
    } = body;

    if (!userId || !action) {
      return NextResponse.json({ error: "البيانات ناقصة" }, { status: 400 });
    }

    // 1. فتح أو إغلاق مادة للطالب (شحن يدوي)
    if (action === "TOGGLE_SUBJECT" && subjectId) {
      const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
      if (!subject) {
        return NextResponse.json({ error: "المادة غير موجودة" }, { status: 404 });
      }

      if (grant) {
        await prisma.purchase.upsert({
          where: {
            userId_subjectId: { userId, subjectId },
          },
          update: {
            status: "COMPLETED",
            amount: subject.price,
            paymentMethod: "MANUAL_GRANT",
            paymentGateway: "MANUAL",
            adminNotes: "شحن وفتح يدوي من لوحة الأدمن",
          },
          create: {
            userId,
            subjectId,
            amount: subject.price,
            status: "COMPLETED",
            paymentMethod: "MANUAL_GRANT",
            paymentGateway: "MANUAL",
            transactionId: `MANUAL_${Date.now()}`,
            adminNotes: "شحن وفتح يدوي من لوحة الأدمن",
          },
        });
        await recordAuditEvent({
          userId,
          resolvedByUserId: adminUser.id,
          action: "ADMIN_TOGGLE_SUBJECT_GRANT",
          reason: `فتح مادة (${subject.name}) بمبلغ ${subject.price} ج.م من لوحة الطلاب`,
          ipAddress,
          userAgent,
        });
        return NextResponse.json(
          { success: true, message: "تم فتح وتفعيل المادة للطالب بنجاح!" },
          { headers: NO_STORE_HEADERS }
        );
      } else {
        await prisma.purchase.deleteMany({
          where: { userId, subjectId },
        });
        await recordAuditEvent({
          userId,
          resolvedByUserId: adminUser.id,
          action: "ADMIN_TOGGLE_SUBJECT_REVOKE",
          reason: `إلغاء وتجميد اشتراك مادة (${subject.name}) عن الطالب`,
          ipAddress,
          userAgent,
        });
        return NextResponse.json(
          { success: true, message: "تم قفل المادة عن الطالب بنجاح!" },
          { headers: NO_STORE_HEADERS }
        );
      }
    }

    // 2. حذف جهاز محدد لطالب (Unbind Device)
    if (action === "DELETE_DEVICE" && deviceId) {
      await prisma.deviceSession.delete({
        where: { id: deviceId },
      });
      await recordAuditEvent({
        userId,
        resolvedByUserId: adminUser.id,
        action: "ADMIN_DELETE_DEVICE",
        reason: `حذف جهاز مسجل (${deviceId}) للطالب`,
        ipAddress,
        userAgent,
      });
      return NextResponse.json(
        { success: true, message: "تم إزالة الجهاز بنجاح ويمكن للطالب ربط جهاز جديد" },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 3. إعادة ضبط كامل أجهزة وبصمات الطالب (Reset All Devices)
    if (action === "RESET_ALL_DEVICES") {
      await prisma.deviceSession.deleteMany({
        where: { userId },
      });
      const resetUser = await prisma.user.update({
        where: { id: userId },
        data: {
          phoneType: null,
          initialFingerprint: null,
          status: "ACTIVE",
        },
        select: { email: true, phone: true },
      });
      clearLoginLockouts({
        userId,
        identifiers: [resetUser.email, resetUser.phone],
      });
      await recordAuditEvent({
        userId,
        resolvedByUserId: adminUser.id,
        action: "ADMIN_RESET_DEVICES",
        reason: "إعادة ضبط جميع أجهزة الطالب وفك الحظر",
        ipAddress,
        userAgent,
      });
      return NextResponse.json(
        {
          success: true,
          message: "تم مسح جميع الأجهزة وفك الحظر بنجاح، الجهاز القادم سيتم ربطه تلقائياً كجهازه الأساسي.",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 4. تعديل الحد الأقصى للأجهزة المسموح بها للطالب
    if (action === "UPDATE_MAX_DEVICES" && maxAllowedDevices) {
      const num = parseInt(maxAllowedDevices, 10);
      if (isNaN(num) || num < 1 || num > 5) {
        return NextResponse.json({ error: "عدد الأجهزة يجب أن يكون بين 1 و 5" }, { status: 400 });
      }
      await prisma.user.update({
        where: { id: userId },
        data: { maxAllowedDevices: num },
      });
      await recordAuditEvent({
        userId,
        resolvedByUserId: adminUser.id,
        action: "ADMIN_UPDATE_MAX_DEVICES",
        reason: `تعديل الحد الأقصى للأجهزة إلى ${num}`,
        ipAddress,
        userAgent,
      });
      return NextResponse.json(
        { success: true, message: `تم تحديث الحد الأقصى للأجهزة إلى (${num})` },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 5. تعديل البريد الإلكتروني
    if (action === "CHANGE_EMAIL" && newEmail) {
      await prisma.user.update({
        where: { id: userId },
        data: { email: newEmail.toLowerCase().trim() },
      });
      await recordAuditEvent({
        userId,
        resolvedByUserId: adminUser.id,
        action: "ADMIN_CHANGE_EMAIL",
        reason: `تعديل البريد الإلكتروني إلى (${newEmail.toLowerCase().trim()})`,
        ipAddress,
        userAgent,
      });
    }
    // 6. تعيين كلمة مرور جديدة للطالب
    else if (action === "RESET_PASSWORD" && newPassword) {
      if (typeof newPassword !== "string" || newPassword.length < 8) {
        return NextResponse.json({ error: "كلمة المرور يجب ألا تقل عن 8 أحرف" }, { status: 400 });
      }
      const passwordHash = await bcrypt.hash(newPassword, 12);
      const updatedPwdUser = await prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
        select: { email: true, phone: true },
      });
      clearLoginLockouts({
        userId,
        identifiers: [updatedPwdUser.email, updatedPwdUser.phone],
      });
      await recordAuditEvent({
        userId,
        resolvedByUserId: adminUser.id,
        action: "ADMIN_RESET_PASSWORD",
        reason: "تعيين كلمة مرور جديدة للطالب بواسطة الأدمن",
        ipAddress,
        userAgent,
      });
      return NextResponse.json(
        { success: true, message: "تم تعيين كلمة المرور الجديدة للطالب بنجاح!" },
        { headers: NO_STORE_HEADERS }
      );
    }
    // 7. قفل أو فك حظر الحساب
    else if (action === "TOGGLE_LOCK") {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, status: true, email: true, phone: true },
      });
      if (!user) {
        return NextResponse.json(
          { error: "الحساب غير موجود" },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      const newStatus = user.status === "ACTIVE" ? "LOCKED" : "ACTIVE";
      await prisma.user.update({
        where: { id: userId },
        data: { status: newStatus },
      });
      if (newStatus === "ACTIVE") {
        // مسح أجهزة التحقق المعلقة وأي قيد محاولات مؤقت لضمان فك الحظر الفوري الكامل
        await prisma.deviceSession.deleteMany({
          where: { userId, isApproved: false },
        });
        clearLoginLockouts({
          userId,
          identifiers: [user.email, user.phone],
        });
      }
      await recordAuditEvent({
        userId,
        resolvedByUserId: adminUser.id,
        action: newStatus === "LOCKED" ? "ADMIN_LOCK_ACCOUNT" : "ADMIN_UNLOCK_ACCOUNT",
        reason: newStatus === "LOCKED" ? "قفل الحساب يدوياً بواسطة الأدمن" : "فك حظر الحساب بواسطة الأدمن",
        ipAddress,
        userAgent,
      });
    }
    // 8. تغيير الدفعة الأكاديمية والقسم الهندسي (للأدمن فقط)
    else if (action === "UPDATE_LEVEL_AND_DEPARTMENT") {
      const allowedDepts = ["GENERAL", "AI", "MECHATRONICS", "ARCHITECTURE", "CIVIL"];
      const updateData: any = {};

      if (academicLevelId) {
        const lvl = await prisma.academicLevel.findUnique({
          where: { id: academicLevelId },
          select: { id: true, slug: true },
        });
        if (!lvl) {
          return NextResponse.json({ error: "الفرقة الدراسية غير صالحة" }, { status: 400 });
        }
        updateData.academicLevelId = lvl.id;
        if (lvl.slug === "prep") {
          updateData.department = "GENERAL";
        }
      }

      if (department && allowedDepts.includes(department) && !updateData.department) {
        updateData.department = department;
      }

      await prisma.user.update({
        where: { id: userId },
        data: updateData,
      });
      await recordAuditEvent({
        userId,
        resolvedByUserId: adminUser.id,
        action: "ADMIN_ACADEMIC_CHANGE",
        reason: `تعديل الفرقة/القسم للطالب: level=${updateData.academicLevelId || "-"}, dept=${updateData.department || "-"}`,
        ipAddress,
        userAgent,
      });
      return NextResponse.json(
        { success: true, message: "تم تحديث الفرقة والقسم الهندسي للطالب بنجاح" },
        { headers: NO_STORE_HEADERS }
      );
    }
    // 9. تغيير الدفعة الأكاديمية فقط
    else if (action === "CHANGE_LEVEL" && academicLevelId) {
      await prisma.user.update({
        where: { id: userId },
        data: { academicLevelId },
      });
      await recordAuditEvent({
        userId,
        resolvedByUserId: adminUser.id,
        action: "ADMIN_ACADEMIC_CHANGE",
        reason: `تعديل الفرقة الدراسية للطالب إلى (${academicLevelId})`,
        ipAddress,
        userAgent,
      });
    }

    return NextResponse.json(
      { success: true, message: "تم تحديث بيانات الطالب بنجاح" },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Admin Students POST Error:", error);
    return NextResponse.json(
      { error: "فشل تنفيذ الإجراء الإداري" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
