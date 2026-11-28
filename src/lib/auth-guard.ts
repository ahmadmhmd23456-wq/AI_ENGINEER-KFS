import { getServerSession } from "next-auth";
import { authOptions, isPlatformAdmin } from "./auth";
import { NextResponse } from "next/server";
import prisma from "./prisma";

export const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
  Vary: "Cookie",
} as const;

export interface GuardResult {
  error: NextResponse | null;
  user: {
    id: string;
    name?: string;
    email?: string;
    role: string;
    status: string;
    phone?: string | null;
    academicLevelId?: string | null;
    department?: string | null;
  } | null;
}

/**
 * التحقق من تسجيل دخول المستخدم والتحقق الفعلي من حالته ودوره في قاعدة البيانات
 */
export async function requireAuth(): Promise<GuardResult> {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as any;

  if (!sessionUser?.id) {
    return {
      error: NextResponse.json(
        { error: "غير مصرح. يرجى تسجيل الدخول للوصول لهذا المورد." },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
      user: null,
    };
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      phone: true,
      academicLevelId: true,
      department: true,
    },
  });

  if (!dbUser) {
    return {
      error: NextResponse.json(
        { error: "غير مصرح. الجلسة غير صالحة." },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
      user: null,
    };
  }

  if (dbUser.status === "LOCKED" || dbUser.status === "SUSPENDED") {
    return {
      error: NextResponse.json(
        { error: "ACCOUNT_LOCKED", message: "حسابك موقوف أمنياً. يرجى التواصل مع الإدارة." },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
      user: null,
    };
  }

  const verifiedRole = isPlatformAdmin(dbUser.email) && dbUser.role === "ADMIN" ? "ADMIN" : "STUDENT";

  return {
    error: null,
    user: {
      ...dbUser,
      role: verifiedRole,
    },
  };
}

/**
 * التحقق من صلاحيات الإدارة (Admin Role) من الجلسة + قاعدة البيانات + القائمة البيضاء
 */
export async function requireAdmin(): Promise<GuardResult> {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as any;

  if (!sessionUser?.id && !sessionUser?.email) {
    return {
      error: NextResponse.json(
        { error: "غير مصرح. يرجى تسجيل الدخول بحساب مسؤول." },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
      user: null,
    };
  }

  const dbUser = await prisma.user.findFirst({
    where: sessionUser.id ? { id: sessionUser.id } : { email: sessionUser.email },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      phone: true,
      academicLevelId: true,
      department: true,
    },
  });

  const isAdmin = Boolean(
    dbUser &&
      dbUser.status === "ACTIVE" &&
      dbUser.role === "ADMIN" &&
      isPlatformAdmin(dbUser.email)
  );

  if (!isAdmin || !dbUser) {
    return {
      error: NextResponse.json(
        { error: "مرفوض: لا تمتلك صلاحيات الإدارة للوصول لهذه البيانات." },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
      user: null,
    };
  }

  return { error: null, user: { ...dbUser, role: "ADMIN" } };
}
