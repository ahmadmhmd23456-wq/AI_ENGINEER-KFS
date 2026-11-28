import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAdmin } from "@/lib/auth-guard";

export async function GET() {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const count = await prisma.user.count({
      where: {
        OR: [
          { status: "LOCKED" },
          { devices: { some: { isApproved: false } } },
        ],
      },
    });
    return NextResponse.json({ count }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json({ count: 0 }, { headers: NO_STORE_HEADERS });
  }
}
