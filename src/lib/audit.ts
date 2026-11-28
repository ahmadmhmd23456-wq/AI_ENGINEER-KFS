import prisma from "./prisma";
import type { NextRequest } from "next/server";

export function extractRequestMeta(req?: Request | NextRequest | { headers?: Headers | Record<string, string | string[] | undefined> }) {
  try {
    const h: any = req?.headers;
    const getHeader = (name: string): string | null => {
      if (!h) return null;
      if (typeof h.get === "function") return h.get(name);
      const key = Object.keys(h).find((k) => k.toLowerCase() === name.toLowerCase());
      const val = key ? h[key] : null;
      return Array.isArray(val) ? val[0] : val || null;
    };

    const forwarded = getHeader("x-forwarded-for");
    const ipAddress =
      (forwarded ? forwarded.split(",")[0]?.trim() : null) ||
      getHeader("x-real-ip") ||
      "unknown";
    const userAgent = (getHeader("user-agent") || "unknown").slice(0, 300);
    return { ipAddress, userAgent };
  } catch {
    return { ipAddress: "unknown", userAgent: "unknown" };
  }
}

export async function recordAuditEvent(params: {
  userId?: string | null;
  action: string;
  reason: string;
  attemptedEmail?: string | null;
  attemptedPhone?: string | null;
  attemptedFingerprint?: string | null;
  attemptedDeviceModel?: string | null;
  adminNotes?: string | null;
  resolvedByUserId?: string | null;
  ipAddress?: string;
  userAgent?: string;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId || null,
        action: params.action,
        reason: params.reason.slice(0, 500),
        attemptedEmail: params.attemptedEmail || null,
        attemptedPhone: params.attemptedPhone || null,
        attemptedFingerprint: params.attemptedFingerprint || null,
        attemptedDeviceModel: params.attemptedDeviceModel || null,
        adminNotes: params.adminNotes || null,
        resolvedByUserId: params.resolvedByUserId || null,
        resolvedAt: params.resolvedByUserId ? new Date() : null,
        ipAddress: params.ipAddress || "unknown",
        userAgent: (params.userAgent || "unknown").slice(0, 300),
      },
    });
  } catch (err) {
    console.error("Audit log write skipped:", err);
  }
}
