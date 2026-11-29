import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAdmin } from "@/lib/auth-guard";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { clearLoginLockouts } from "@/lib/rate-limiter";
import { formatEgyptianPhone, sendWhatsAppMessage } from "@/lib/whatsapp";

const AI_WARNING_ACTIONS = ["AI_ABUSE_WARNING", "AI_ABUSE_REPORTED"];
const AI_AUDIT_HISTORY_ACTIONS = [
  "AI_ABUSE_WARNING",
  "AI_ABUSE_REPORTED",
  "ADMIN_AI_ABUSE_LOCK",
  "ADMIN_UNLOCK_AI_WARNING",
  "ADMIN_AI_WARNING_DISMISSED",
  "ADMIN_WHATSAPP_WARNING",
];

// جلب قائمة الطلاب الذين تلقوا تحذيرات من نموذج الذكاء الاصطناعي وسجل التصعيدات
export async function GET() {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const users = await prisma.user.findMany({
      where: {
        role: "STUDENT",
        OR: [
          { aiSecrets: { some: { category: "ABUSE_WARN" } } },
          { auditLogs: { some: { action: { in: AI_AUDIT_HISTORY_ACTIONS } } } },
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        status: true,
        department: true,
        createdAt: true,
        updatedAt: true,
        academicLevel: { select: { id: true, name: true } },
        aiSecrets: {
          where: { category: "ABUSE_WARN" },
          select: { id: true, createdAt: true },
          orderBy: { createdAt: "desc" },
        },
        auditLogs: {
          where: { action: { in: AI_AUDIT_HISTORY_ACTIONS } },
          select: {
            id: true,
            action: true,
            reason: true,
            adminNotes: true,
            ipAddress: true,
            userAgent: true,
            resolvedAt: true,
            createdAt: true,
            resolvedBy: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 25,
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    const warnings = users
      .map((u) => {
        const warningLogs = u.auditLogs.filter((a) => AI_WARNING_ACTIONS.includes(a.action));
        const activeWarningCount = u.aiSecrets.length;
        const warningCount = Math.max(activeWarningCount, warningLogs.length);
        const hasOpenAudit = warningLogs.some((a) => !a.resolvedAt);
        const hasUnresolved = hasOpenAudit || (activeWarningCount > 0 && u.status === "ACTIVE");

        const timestamps = [
          ...u.aiSecrets.map((s) => new Date(s.createdAt).getTime()),
          ...u.auditLogs.map((a) => new Date(a.createdAt).getTime()),
        ];
        const latestWarningAt =
          timestamps.length > 0 ? new Date(Math.max(...timestamps)).toISOString() : u.updatedAt.toISOString();

        return {
          id: u.id,
          name: u.name,
          email: u.email,
          phone: u.phone,
          waPhone: u.phone ? formatEgyptianPhone(u.phone) : null,
          status: u.status,
          department: u.department,
          academicLevel: u.academicLevel,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
          warningCount,
          activeWarningCount,
          hasUnresolved,
          latestWarningAt,
          warnSecrets: u.aiSecrets,
          auditLogs: u.auditLogs,
        };
      })
      .sort((a, b) => {
        if (a.hasUnresolved !== b.hasUnresolved) return a.hasUnresolved ? -1 : 1;
        return new Date(b.latestWarningAt).getTime() - new Date(a.latestWarningAt).getTime();
      });

    const summary = {
      totalWarnedStudents: warnings.length,
      unresolvedCount: warnings.filter((w) => w.hasUnresolved).length,
      lockedCount: warnings.filter((w) => w.status === "LOCKED").length,
      resolvedCount: warnings.filter((w) => !w.hasUnresolved && w.status === "ACTIVE").length,
    };

    return NextResponse.json({ warnings, summary }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("Admin AI Warnings GET Error:", err);
    return NextResponse.json(
      { error: "فشل تحميل قائمة تحذيرات الذكاء الاصطناعي" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

// تنفيذ إجراء إداري بحق طالب تلقى تحذيرات في شات الذكاء الاصطناعي
export async function POST(req: NextRequest) {
  try {
    const { error, user: adminSession } = await requireAdmin();
    if (error || !adminSession) return error!;

    const { ipAddress, userAgent } = extractRequestMeta(req);
    const body = await req.json();
    const { userId, action, adminNotes, whatsappMessage } = body || {};

    if (!userId || typeof userId !== "string" || !action || typeof action !== "string") {
      return NextResponse.json(
        { error: "بيانات الإجراء غير مكتملة" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, phone: true, role: true, status: true },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: "الطالب غير موجود" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (targetUser.role !== "STUDENT") {
      return NextResponse.json(
        { error: "لا يمكن تطبيق هذا الإجراء على حساب إداري" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const adminUser = await prisma.user.findUnique({
      where: { id: adminSession.id },
      select: { id: true },
    });
    const resolverId = adminUser?.id ?? null;
    const now = new Date();
    const trimmedNotes = typeof adminNotes === "string" ? adminNotes.trim() : "";

    if (action === "LOCK_ACCOUNT") {
      const lockReason =
        trimmedNotes ||
        "تم قفل الحساب بواسطة الإدارة بناءً على تحذيرات شات الذكاء الاصطناعي وتجاوز قواعد السلوك";

      await prisma.$transaction([
        prisma.user.update({
          where: { id: userId },
          data: { status: "LOCKED" },
        }),
        prisma.auditLog.updateMany({
          where: {
            userId,
            action: { in: AI_WARNING_ACTIONS },
            resolvedAt: null,
          },
          data: {
            resolvedAt: now,
            resolvedByUserId: resolverId,
            adminNotes: lockReason,
          },
        }),
      ]);

      await recordAuditEvent({
        userId,
        resolvedByUserId: resolverId ?? undefined,
        action: "ADMIN_AI_ABUSE_LOCK",
        reason: lockReason,
        adminNotes: lockReason,
        ipAddress,
        userAgent,
      });

      return NextResponse.json(
        {
          success: true,
          message: `تم قفل حساب الطالب "${targetUser.name}" وتوثيق السبب بنجاح.`,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action === "UNLOCK_AND_CLEAR") {
      const clearNote =
        trimmedNotes || "تم فك حظر الطالب وتصفير تحذيرات شات الذكاء الاصطناعي من قبل الإدارة";

      await prisma.$transaction([
        prisma.user.update({
          where: { id: userId },
          data: { status: "ACTIVE" },
        }),
        prisma.aiPrivateSecret.deleteMany({
          where: { userId, category: "ABUSE_WARN" },
        }),
        prisma.auditLog.updateMany({
          where: {
            userId,
            action: { in: AI_WARNING_ACTIONS },
            resolvedAt: null,
          },
          data: {
            resolvedAt: now,
            resolvedByUserId: resolverId,
            adminNotes: clearNote,
          },
        }),
      ]);

      clearLoginLockouts({
        userId,
        identifiers: [targetUser.email, targetUser.phone],
      });

      await recordAuditEvent({
        userId,
        resolvedByUserId: resolverId ?? undefined,
        action: "ADMIN_UNLOCK_AI_WARNING",
        reason: clearNote,
        adminNotes: clearNote,
        ipAddress,
        userAgent,
      });

      return NextResponse.json(
        {
          success: true,
          message: `تم فك الحظر وتصفير تحذيرات الطالب "${targetUser.name}" بنجاح.`,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action === "DISMISS_WARNINGS") {
      const dismissNote =
        trimmedNotes || "تمت مراجعة تحذيرات الطالب وتصفيرها من الإدارة";

      await prisma.$transaction([
        prisma.aiPrivateSecret.deleteMany({
          where: { userId, category: "ABUSE_WARN" },
        }),
        prisma.auditLog.updateMany({
          where: {
            userId,
            action: { in: AI_WARNING_ACTIONS },
            resolvedAt: null,
          },
          data: {
            resolvedAt: now,
            resolvedByUserId: resolverId,
            adminNotes: dismissNote,
          },
        }),
      ]);

      await recordAuditEvent({
        userId,
        resolvedByUserId: resolverId ?? undefined,
        action: "ADMIN_AI_WARNING_DISMISSED",
        reason: dismissNote,
        adminNotes: dismissNote,
        ipAddress,
        userAgent,
      });

      return NextResponse.json(
        {
          success: true,
          message: `تم تصفير تحذيرات الطالب "${targetUser.name}" وإغلاق البلاغ.`,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action === "SEND_WHATSAPP_WARNING") {
      if (!targetUser.phone) {
        return NextResponse.json(
          { error: "الطالب لا يملك رقم هاتف مسجل" },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const textToSend =
        (typeof whatsappMessage === "string" && whatsappMessage.trim()) ||
        `تنبيه إداري من أكاديمية هندسة للطالب ${targetUser.name}: تم رصد تجاوز في محادثة المساعد الذكي، يرجى الالتزام بقواعد الاحترام داخل المنصة لتجنب إيقاف الحساب نهائياً.`;

      let sent = false;
      try {
        sent = Boolean(await sendWhatsAppMessage(targetUser.phone, textToSend));
      } catch {
        sent = false;
      }

      const waPhone = formatEgyptianPhone(targetUser.phone);
      const waDirectUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(textToSend)}`;

      await recordAuditEvent({
        userId,
        resolvedByUserId: resolverId ?? undefined,
        action: "ADMIN_WHATSAPP_WARNING",
        reason: sent
          ? "تم إرسال رسالة تحذير عبر واتساب للطالب"
          : "تم تجهيز رابط تحذير واتساب للطالب",
        adminNotes: textToSend.slice(0, 300),
        ipAddress,
        userAgent,
      });

      return NextResponse.json(
        {
          success: true,
          sent,
          waDirectUrl,
          message: sent
            ? `تم إرسال رسالة التحذير على واتساب (${targetUser.phone}) بنجاح.`
            : "تعذر الإرسال التلقائي لواتساب، يمكنك فتح الرابط المباشر وإرسال الرسالة يدوياً.",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { error: "إجراء غير مدعوم" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("Admin AI Warnings POST Error:", err);
    return NextResponse.json(
      { error: "فشل تنفيذ الإجراء الإداري" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
