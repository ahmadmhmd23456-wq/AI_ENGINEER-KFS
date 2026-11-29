import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAdmin } from "@/lib/auth-guard";

export async function GET() {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const [count, aiWarnCount] = await Promise.all([
      prisma.user.count({
        where: {
          OR: [
            { status: "LOCKED" },
            { devices: { some: { isApproved: false } } },
          ],
        },
      }),
      prisma.user.count({
        where: {
          role: "STUDENT",
          OR: [
            {
              auditLogs: {
                some: {
                  action: { in: ["AI_ABUSE_WARNING", "AI_ABUSE_REPORTED"] },
                  resolvedAt: null,
                },
              },
            },
            {
              status: "ACTIVE",
              aiSecrets: { some: { category: "ABUSE_WARN" } },
            },
          ],
        },
      }),
    ]);

    return NextResponse.json({ count, aiWarnCount }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json({ count: 0, aiWarnCount: 0 }, { headers: NO_STORE_HEADERS });
  }
}
