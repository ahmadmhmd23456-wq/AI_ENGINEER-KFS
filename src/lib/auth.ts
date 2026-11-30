import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import prisma from "./prisma";
import {
  checkLoginRateLimit,
  recordFailedLogin,
  recordSuccessfulLogin,
  consumeRateLimit,
} from "./rate-limiter";
import { normalizeEgyptianPhone } from "./arabic-search";
import { sanitizeCallbackUrl } from "./url-safety";
import {
  deriveServerDeviceBinding,
  parseAndVerifyDeviceCookie,
  sanitizeHeaderString,
} from "./device-trust";
import { recordAuditEvent } from "./audit";

export const ADMIN_EMAILS = [
  "ahmadmhmd23456@gmail.com",
  process.env.ADMIN_EMAIL?.toLowerCase().trim(),
].filter(Boolean) as string[];

export function isPlatformAdmin(email?: string | null): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.toLowerCase().trim());
}

const isProduction =
  process.env.NODE_ENV === "production" ||
  Boolean(process.env.NEXTAUTH_URL?.startsWith("https://"));

const hasConfiguredGoogleOAuth =
  process.env.ENABLE_GOOGLE_AUTH === "true" &&
  Boolean(
    process.env.GOOGLE_CLIENT_ID?.endsWith(".apps.googleusercontent.com") &&
      process.env.GOOGLE_CLIENT_SECRET &&
      !process.env.GOOGLE_CLIENT_ID.startsWith("demo-") &&
      !process.env.GOOGLE_CLIENT_SECRET.startsWith("demo-")
  );

function getReqHeader(req: any, name: string): string | null {
  const headers = req?.headers;
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  const val = key ? headers[key] : null;
  return Array.isArray(val) ? val[0] : val || null;
}

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
    maxAge: 7 * 24 * 60 * 60, // 7 أيام
    updateAge: 24 * 60 * 60, // تجديد الجلسة كل 24 ساعة
  },
  useSecureCookies: isProduction,
  cookies: {
    sessionToken: {
      name: isProduction
        ? "__Secure-next-auth.session-token"
        : "next-auth.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
        maxAge: 7 * 24 * 60 * 60,
      },
    },
    callbackUrl: {
      name: isProduction
        ? "__Secure-next-auth.callback-url"
        : "next-auth.callback-url",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
      },
    },
    csrfToken: {
      name: isProduction
        ? "__Host-next-auth.csrf-token"
        : "next-auth.csrf-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
      },
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [
    CredentialsProvider({
      id: "student-login",
      name: "تسجيل دخول الطالب",
      credentials: {
        email: { label: "البريد الإلكتروني", type: "email" },
        password: { label: "كلمة المرور", type: "password" },
        deviceFingerprint: { label: "بصمة الجهاز", type: "text" },
        phoneType: { label: "نوع الفون", type: "text" },
        twoFactorCode: { label: "رمز المصادقة 2FA", type: "text" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("بيانات تسجيل الدخول غير صحيحة.");
        }

        const rawIdentifier = (credentials.email || "").trim();
        const email = rawIdentifier.toLowerCase();
        const normalizedPhone = normalizeEgyptianPhone(rawIdentifier);

        // قراءة عنوان الـ IP و User-Agent و الكوكي الموقّع من ترويسات الخادم الفعلية (وليس من جسم العميل)
        const rawForwarded = getReqHeader(req, "x-forwarded-for");
        const ipAddress = sanitizeHeaderString(
          (rawForwarded ? rawForwarded.split(",")[0] : null) ||
            getReqHeader(req, "x-real-ip"),
          "127.0.0.1",
          64
        );
        const userAgent = sanitizeHeaderString(
          getReqHeader(req, "user-agent"),
          "متصفح الويب",
          250
        );
        const cookieHeader = getReqHeader(req, "cookie");
        const cookieDeviceTokenId = parseAndVerifyDeviceCookie(cookieHeader);

        const rawFingerprint = sanitizeHeaderString(
          credentials.deviceFingerprint,
          "unknown-fp",
          128
        );
        const serverBoundFingerprint = deriveServerDeviceBinding(rawFingerprint, userAgent);
        const currentPhoneType = sanitizeHeaderString(
          credentials.phoneType,
          "جهاز ويب",
          100
        );

        // أ) فحص Rate Limit على تسجيل الدخول
        const rateLimit = checkLoginRateLimit(email, ipAddress);
        if (rateLimit.isBlocked) {
          throw new Error(
            `تم حظر محاولات الدخول مؤقتاً بسبب تكرار المحاولات الخاطئة. يرجى الانتظار ${rateLimit.waitSeconds} ثانية والمحاولة مجدداً.`
          );
        }

        const user = await prisma.user.findFirst({
          where: {
            OR: [
              { email },
              { phone: email },
              ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
            ],
          },
          include: {
            devices: true,
            academicLevel: true,
          },
        });

        // رسالة موحدة لا تكشف وجود البريد أو الهاتف
        const GENERIC_AUTH_ERROR =
          "بيانات تسجيل الدخول غير صحيحة. يرجى التحقق والمحاولة مجدداً.";

        if (!user || !user.passwordHash) {
          await recordFailedLogin(email, ipAddress);
          throw new Error(GENERIC_AUTH_ERROR);
        }

        // ب) التحقق من كلمة المرور مع تأخير تدريجي وحظر مؤقت بعد 5 محاولات
        const isPasswordValid = await bcrypt.compare(
          credentials.password,
          user.passwordHash
        );
        if (!isPasswordValid) {
          const failResult = await recordFailedLogin(email, ipAddress);
          if (failResult.isNowLocked) {
            throw new Error(
              "تم إيقاف محاولات الدخول مؤقتاً لمدة 15 دقيقة بعد تكرار المحاولات الخاطئة لحماية حسابك."
            );
          }
          throw new Error(GENERIC_AUTH_ERROR);
        }

        // ج) فحص هل الحساب مقفول إدارياً أو أمنياً؟
        if (user.status === "LOCKED" || user.status === "SUSPENDED") {
          await recordAuditEvent({
            userId: user.id,
            action: "BLOCKED_LOGIN_ATTEMPT",
            attemptedEmail: email,
            attemptedFingerprint: rawFingerprint,
            attemptedDeviceModel: currentPhoneType,
            ipAddress,
            userAgent,
            reason: "محاولة تسجيل دخول لحساب موقوف أمنياً",
          });
          throw new Error("ACCOUNT_LOCKED");
        }

        // د) فحص المصادقة الثنائية 2FA لحسابات الإدارة بدون أي رمز افتراضي مكشوف
        if (user.role === "ADMIN") {
          const admin2FaRequired = process.env.ADMIN_2FA_ENABLED === "true";
          if (admin2FaRequired) {
            const twoFaRate = consumeRateLimit({
              bucket: "admin_2fa",
              key: `${user.id}:${ipAddress}`,
              maxRequests: 5,
              windowMs: 15 * 60 * 1000,
            });
            if (!twoFaRate.allowed) {
              throw new Error(
                `تم تجاوز محاولات رمز التحقق الثنائي مؤقتاً. يرجى الانتظار ${twoFaRate.retryAfterSeconds} ثانية.`
              );
            }

            const expectedCode = process.env.ADMIN_2FA_SECRET?.trim();
            if (!expectedCode) {
              throw new Error("إعدادات التحقق الثنائي للإدارة غير مكتملة.");
            }

            const code = credentials.twoFactorCode?.trim();
            if (!code) {
              throw new Error("ADMIN_2FA_REQUIRED");
            }

            const codeBuf = Buffer.from(code);
            const expBuf = Buffer.from(expectedCode);
            const valid2Fa =
              codeBuf.length === expBuf.length && crypto.timingSafeEqual(codeBuf, expBuf);

            if (!valid2Fa) {
              await recordFailedLogin(email, ipAddress);
              throw new Error("رمز التحقق الثنائي 2FA غير صحيح.");
            }
          }
        }

        // هـ) التحقق من بصمة الجهاز + كوكي الربط الخادمي للطلاب (دون قفل دائم تلقائي!)
        if (user.role === "STUDENT") {
          const matchedApprovedDevice = user.devices.find(
            (d) =>
              d.isApproved &&
              (d.deviceFingerprint === serverBoundFingerprint ||
                d.deviceFingerprint === rawFingerprint ||
                (cookieDeviceTokenId && d.id === cookieDeviceTokenId))
          );

          if (!matchedApprovedDevice) {
            const approvedCount = user.devices.filter((d) => d.isApproved).length;

            if (approvedCount >= user.maxAllowedDevices) {
              // لا يتم قفل الحساب نهائياً؛ بل يتم تسجيل تحدي جهاز جديد (Device Challenge) مع حماية المعدل
              const challengeRate = consumeRateLimit({
                bucket: "device_challenge_login",
                key: `${user.id}:${ipAddress}`,
                maxRequests: 5,
                windowMs: 15 * 60 * 1000,
              });

              await prisma.deviceSession.upsert({
                where: {
                  userId_deviceFingerprint: {
                    userId: user.id,
                    deviceFingerprint: serverBoundFingerprint,
                  },
                },
                update: {
                  isApproved: false,
                  ipAddress,
                  userAgent,
                  deviceModel: currentPhoneType,
                  lastActiveAt: new Date(),
                },
                create: {
                  userId: user.id,
                  deviceFingerprint: serverBoundFingerprint,
                  deviceName: currentPhoneType,
                  deviceModel: currentPhoneType,
                  ipAddress,
                  userAgent,
                  isApproved: false,
                  lastActiveAt: new Date(),
                },
              });

              await recordAuditEvent({
                userId: user.id,
                action: "NEW_DEVICE_CHALLENGE",
                attemptedEmail: email,
                attemptedPhone: user.phone,
                attemptedFingerprint: serverBoundFingerprint,
                attemptedDeviceModel: currentPhoneType,
                ipAddress,
                userAgent,
                reason: `رصد تسجيل دخول من جهاز جديد (${currentPhoneType}) يتطلب تحدي التحقق أو موافقة الإدارة`,
              });

              if (!challengeRate.allowed) {
                throw new Error(
                  `تم تعليق محاولات الجهاز الجديد مؤقتاً لمدة ${challengeRate.retryAfterSeconds} ثانية.`
                );
              }

              throw new Error("DEVICE_CHALLENGE_REQUIRED");
            } else {
              // أول جهاز ضمن الحد المسموح: يُسجَّل بالبصمة المرتبطة بالخادم
              await prisma.deviceSession.upsert({
                where: {
                  userId_deviceFingerprint: {
                    userId: user.id,
                    deviceFingerprint: serverBoundFingerprint,
                  },
                },
                update: {
                  isApproved: true,
                  lastActiveAt: new Date(),
                  ipAddress,
                  userAgent,
                  deviceModel: currentPhoneType,
                },
                create: {
                  userId: user.id,
                  deviceFingerprint: serverBoundFingerprint,
                  deviceName: currentPhoneType,
                  deviceModel: currentPhoneType,
                  ipAddress,
                  userAgent,
                  isApproved: true,
                  lastActiveAt: new Date(),
                },
              });
            }
          } else {
            await prisma.deviceSession.update({
              where: { id: matchedApprovedDevice.id },
              data: {
                lastActiveAt: new Date(),
                ipAddress,
                userAgent,
                deviceModel: currentPhoneType,
              },
            });
          }
        }

        recordSuccessfulLogin(email, ipAddress);

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: isPlatformAdmin(user.email) ? "ADMIN" : "STUDENT",
          status: user.status,
          phone: user.phone,
          academicLevelId: user.academicLevelId,
        };
      },
    }),

    ...(hasConfiguredGoogleOAuth
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          }),
        ]
      : []),
  ],
  callbacks: {
    async redirect({ url, baseUrl }) {
      const safePath = sanitizeCallbackUrl(url, baseUrl, "/student/courses");
      try {
        return new URL(safePath, baseUrl).toString();
      } catch {
        return `${baseUrl}/student/courses`;
      }
    },

    async signIn({ user }) {
      if (!user.email) return false;
      const email = user.email.toLowerCase().trim();

      const existingUser = await prisma.user.findUnique({
        where: { email },
      });

      if (existingUser && existingUser.status === "LOCKED") {
        throw new Error("ACCOUNT_LOCKED");
      }

      return true;
    },

    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.role = isPlatformAdmin(user.email) ? "ADMIN" : "STUDENT";
        token.status = (user as any).status;
        token.phone = (user as any).phone;
        token.academicLevelId = (user as any).academicLevelId;
        token.sessionId = crypto.randomUUID();
        token.signedInAt = Date.now();
        token.syncedAt = Date.now();
      }

      if (trigger === "update" && session) {
        if (session.academicLevelId)
          token.academicLevelId = session.academicLevelId;
        if (session.phone) token.phone = session.phone;
      }

      const lastSyncedAt = typeof token.syncedAt === "number" ? token.syncedAt : 0;
      const shouldRefreshTokenFromDb =
        Boolean(token.email) &&
        (!token.id || trigger === "update" || Date.now() - lastSyncedAt > 60_000);

      if (shouldRefreshTokenFromDb && token.email) {
        const dbUser = await prisma.user.findUnique({
          where: { email: token.email },
          select: {
            id: true,
            role: true,
            status: true,
            phone: true,
            academicLevelId: true,
          },
        });
        if (dbUser) {
          token.id = dbUser.id;
          token.role =
            isPlatformAdmin(token.email) && dbUser.role === "ADMIN" ? "ADMIN" : "STUDENT";
          token.status = dbUser.status;
          token.phone = dbUser.phone;
          token.academicLevelId = dbUser.academicLevelId;
          token.syncedAt = Date.now();
        }
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).role = isPlatformAdmin(session.user.email) && token.role === "ADMIN"
          ? "ADMIN"
          : "STUDENT";
        (session.user as any).status = token.status;
        (session.user as any).phone = token.phone;
        (session.user as any).academicLevelId = token.academicLevelId;
        (session.user as any).sessionId = token.sessionId;
      }
      return session;
    },
  },
};

export default authOptions;
