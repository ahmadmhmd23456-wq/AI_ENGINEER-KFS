import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyPaymobHmac, doubleVerifyTransactionWithPaymob } from "@/lib/paymob";
import { sendPaymentSuccessWhatsApp } from "@/lib/whatsapp";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { consumeRateLimit } from "@/lib/rate-limiter";
import { NO_STORE_HEADERS } from "@/lib/auth-guard";

export async function POST(req: NextRequest) {
  const { ipAddress, userAgent } = extractRequestMeta(req);

  try {
    const rateRes = consumeRateLimit({
      bucket: "paymob_webhook",
      key: ipAddress,
      maxRequests: 60,
      windowMs: 60 * 1000,
    });
    if (!rateRes.allowed) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: NO_STORE_HEADERS }
      );
    }

    const { searchParams } = new URL(req.url);
    const hmacReceived = searchParams.get("hmac") || req.headers.get("x-paymob-hmac") || "";

    const payload = await req.json();
    const obj = payload?.obj || payload;

    // 1. فحص التوقيع HMAC SHA-512 بشكل صارم
    const isHmacValid = verifyPaymobHmac(payload, hmacReceived);
    if (!isHmacValid) {
      await recordAuditEvent({
        action: "PAYMENT_WEBHOOK_REJECTED",
        reason: "فشل التحقق من توقيع HMAC في Paymob webhook",
        ipAddress,
        userAgent,
      });
      return NextResponse.json(
        { error: "Invalid HMAC signature" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const transactionId = obj?.id?.toString();
    const orderId = obj?.order?.id?.toString() || obj?.order?.toString();
    const isSuccess = obj?.success === true;

    if (!transactionId || !orderId) {
      return NextResponse.json(
        { error: "Missing transaction or order id" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!isSuccess) {
      return NextResponse.json({ received: true }, { headers: NO_STORE_HEADERS });
    }

    // 2. منع إعادة استخدام نفس transactionId لعملية شراء أخرى (Anti-Replay)
    const reusedPurchase = await prisma.purchase.findUnique({
      where: { transactionId },
      select: { id: true, gatewayOrderId: true, status: true },
    });

    if (reusedPurchase && reusedPurchase.gatewayOrderId && reusedPurchase.gatewayOrderId !== orderId) {
      await recordAuditEvent({
        action: "PAYMENT_TX_REUSE_BLOCKED",
        reason: `محاولة إعادة استخدام رقم معاملة Paymob (${transactionId}) لطلب مختلف (${orderId})`,
        ipAddress,
        userAgent,
      });
      return NextResponse.json(
        { error: "Transaction ID already associated with another order" },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    // 3. البحث عن عملية الشراء المرتبطة بهذا الطلب من قاعدة البيانات
    const purchase = await prisma.purchase.findFirst({
      where: {
        gatewayOrderId: orderId,
      },
      include: {
        user: true,
        subject: true,
      },
    });

    if (!purchase) {
      return NextResponse.json(
        { error: "Order not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (purchase.status === "COMPLETED") {
      return NextResponse.json(
        { success: true, message: "Already processed." },
        { headers: NO_STORE_HEADERS }
      );
    }

    const expectedAmountCents = Math.round(Number(purchase.amount) * 100);
    if (Number(obj.amount_cents || 0) < expectedAmountCents) {
      await recordAuditEvent({
        userId: purchase.userId,
        action: "PAYMENT_AMOUNT_MISMATCH",
        reason: `عدم تطابق مبلغ الدفع (${obj.amount_cents}) مع السعر المطلوب (${expectedAmountCents})`,
        ipAddress,
        userAgent,
      });
      return NextResponse.json(
        { error: "Paid amount mismatch" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 4. التأكيد المزدوج (Double-Verification) عبر Paymob API بالتحقق من رقم الطلب والمبلغ
    const isDoubleVerified = await doubleVerifyTransactionWithPaymob(
      transactionId,
      orderId,
      expectedAmountCents
    );
    if (!isDoubleVerified) {
      await recordAuditEvent({
        userId: purchase.userId,
        action: "PAYMENT_DOUBLE_VERIFY_FAILED",
        reason: `فشل التأكيد المزدوج لمعاملة Paymob (${transactionId})`,
        ipAddress,
        userAgent,
      });
      return NextResponse.json(
        { error: "Double verification failed" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 5. التحديث الآمن وتفعيل المادة
    await prisma.purchase.update({
      where: { id: purchase.id },
      data: {
        status: "COMPLETED",
        transactionId,
        rawCallback: payload,
      },
    });

    await recordAuditEvent({
      userId: purchase.userId,
      action: "PAYMENT_WEBHOOK_VERIFIED",
      reason: `تأكيد وتفعيل اشتراك (${purchase.subject.name}) عبر Paymob (${transactionId})`,
      ipAddress,
      userAgent,
    });

    if (purchase.user.phone) {
      try {
        await sendPaymentSuccessWhatsApp({
          phone: purchase.user.phone,
          studentName: purchase.user.name,
          subjectName: purchase.subject.name,
          amount: Number(purchase.amount),
        });
      } catch (e) {
        console.error("فشل إرسال إشعار الواتساب لتأكيد الدفع:", e);
      }
    }

    return NextResponse.json(
      { success: true, message: "Webhook processed and subject unlocked." },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Paymob Webhook Error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
