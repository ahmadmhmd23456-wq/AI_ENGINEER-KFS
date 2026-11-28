import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAuth } from "@/lib/auth-guard";

export async function GET() {
  try {
    const { error, user: authUser } = await requireAuth();
    if (error || !authUser) return error!;

    const purchases = await prisma.purchase.findMany({
      where: { userId: authUser.id },
      select: {
        id: true,
        amount: true,
        currency: true,
        status: true,
        paymentMethod: true,
        transactionId: true,
        gatewayOrderId: true,
        createdAt: true,
        subject: {
          select: { name: true, code: true, term: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(purchases, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Student Purchases GET Error:", error);
    return NextResponse.json(
      { error: "فشل تحميل سجل المدفوعات" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
