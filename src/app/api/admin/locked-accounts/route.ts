import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAdmin } from "@/lib/auth-guard";
import { unlockStudentAccount } from "@/lib/security-guard";
import { sendWhatsAppMessage } from "@/lib/whatsapp";

// جلب قائمة الحسابات المقفولة أو التي بها أجهزة بانتظار المراجعة وسجلاتها الأمنية
export async function GET() {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const lockedUsers = await prisma.user.findMany({
      where: {
        OR: [
          { status: "LOCKED" },
          { devices: { some: { isApproved: false } } },
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        status: true,
        department: true,
        updatedAt: true,
        academicLevel: { select: { id: true, name: true } },
        devices: true,
        auditLogs: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json(lockedUsers, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Locked Accounts GET Error:", error);
    return NextResponse.json(
      { error: "فشل تحميل الحسابات المقفولة" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

// تنفيذ فك الحظر بواسطة الأدمن
export async function POST(req: NextRequest) {
  try {
    const { error, user: adminSession } = await requireAdmin();
    if (error) return error;

    const body = await req.json();
    const { userId, adminNotes, actionType, newEmail, newDeviceFingerprint } = body;

    if (!userId || !adminNotes) {
      return NextResponse.json(
        { error: "برجاء تحديد الطالب وكتابة ملاحظات سبب فك الحظر" },
        { status: 400 }
      );
    }

    const adminUser = adminSession?.id
      ? await prisma.user.findUnique({
          where: { id: adminSession.id },
          select: { id: true },
        })
      : null;

    // تنفيذ فك الحظر الأمني وتسجيل الإجراء
    const updatedUser = await unlockStudentAccount({
      userId,
      adminId: adminUser?.id ?? null,
      adminNotes,
      actionType: actionType || "UNLOCK_ONLY",
      newEmail,
      newDeviceFingerprint,
    });

    // إرسال رسالة واتساب للطالب لإبلاغه بفك الحظر
    if (updatedUser.phone) {
      const msg = `أهلاً يا بشمهندس ${updatedUser.name} 👋
تمت مراجعة حسابك بواسطة الأستاذ وفك الحظر بنجاح! 🎉
يمكنك الآن تسجيل الدخول والمتابعة بشكل طبيعي. بالتوفيق.`;
      try {
        await sendWhatsAppMessage(updatedUser.phone, msg);
      } catch (e) {
        console.error("فشل إرسال إشعار فك الحظر:", e);
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: "تم فك الحظر وتوثيق الإجراء بنجاح",
        user: updatedUser,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Unlock POST Error:", error);
    return NextResponse.json(
      { error: "حدث خطأ أثناء فك الحظر" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
