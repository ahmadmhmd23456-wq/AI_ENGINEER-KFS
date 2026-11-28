import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { createPaymobOrder } from "@/lib/paymob";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { buildRateLimitHeaders, consumeRateLimit } from "@/lib/rate-limiter";

const ALLOWED_METHODS = ["CARD", "WALLET", "INSTAPAY"] as const;

export async function POST(req: NextRequest) {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const { ipAddress, userAgent } = extractRequestMeta(req);
    const rateRes = consumeRateLimit({
      bucket: "checkout",
      key: `${authUser.id}:${ipAddress}`,
      maxRequests: 8,
      windowMs: 10 * 60 * 1000,
    });

    if (!rateRes.allowed) {
      return NextResponse.json(
        { error: "تم تجاوز الحد المسموح به لمحاولات الدفع مؤقتاً. يرجى الانتظار والمحاولة مجدداً." },
        { status: 429, headers: buildRateLimitHeaders(rateRes) }
      );
    }

    const body = await req.json().catch(() => ({}));
    const subjectId = typeof body?.subjectId === "string" ? body.subjectId.trim() : "";
    const paymentMethod = ALLOWED_METHODS.includes(body?.paymentMethod)
      ? (body.paymentMethod as "CARD" | "WALLET" | "INSTAPAY")
      : "CARD";

    if (!subjectId) {
      return NextResponse.json(
        { error: "معرف المادة مطلوب" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // رفض أي محاولة من العميل لفرض السعر أو الحالة أو الصلاحية أو التفعيل الفوري
    const user = await prisma.user.findUnique({
      where: { id: authUser.id },
      select: { id: true, name: true, email: true, phone: true, status: true },
    });

    const subject = await prisma.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, name: true, price: true, isActive: true },
    });

    if (!user || !subject || !subject.isActive) {
      return NextResponse.json(
        { error: "المستخدم أو المادة غير متاحة" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    // فحص هل المادة مشتراة بالفعل
    const existing = await prisma.purchase.findFirst({
      where: {
        userId: user.id,
        subjectId: subject.id,
        status: "COMPLETED",
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: "أنت مشترك بالفعل في هذه المادة!" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // السعر يُحسب حصراً على الخادم من سجل المادة
    const serverAmount = Number(subject.price);
    if (!Number.isFinite(serverAmount) || serverAmount <= 0) {
      return NextResponse.json(
        { error: "سعر المادة غير صالح حالياً" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const paymobOrder = await createPaymobOrder({
      amountEgp: serverAmount,
      studentName: user.name,
      studentEmail: user.email,
      studentPhone: user.phone || "01000000000",
      subjectName: subject.name,
      paymentMethod,
    });

    await prisma.purchase.upsert({
      where: {
        userId_subjectId: { userId: user.id, subjectId: subject.id },
      },
      update: {
        status: "PENDING",
        amount: serverAmount,
        gatewayOrderId: paymobOrder.orderId,
        paymentMethod,
        paymentGateway: "PAYMOB",
      },
      create: {
        userId: user.id,
        subjectId: subject.id,
        amount: serverAmount,
        status: "PENDING",
        gatewayOrderId: paymobOrder.orderId,
        paymentMethod,
        paymentGateway: "PAYMOB",
      },
    });

    await recordAuditEvent({
      userId: user.id,
      action: "PAYMENT_CHECKOUT_INITIATED",
      reason: `بدء طلب دفع Paymob لمادة (${subject.name}) بمبلغ ${serverAmount} ج.م`,
      ipAddress,
      userAgent,
    });

    return NextResponse.json(
      {
        success: true,
        paymentUrl: paymobOrder.paymentUrl,
        orderId: paymobOrder.orderId,
        amount: serverAmount,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Checkout Error:", error);
    return NextResponse.json(
      { error: "تعذر بدء عملية الدفع الإلكتروني حالياً. يرجى استخدام التفعيل المعتمد." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
