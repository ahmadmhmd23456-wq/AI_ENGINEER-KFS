import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { extractSafeOrigin, extractSafeOriginHost, sanitizeCallbackUrl } from "@/lib/url-safety";
import { evaluateWafRequest } from "@/lib/waf";

const SENSITIVE_NO_STORE_PREFIXES = [
  "/api/auth",
  "/api/student",
  "/api/account",
  "/api/purchases",
  "/api/subscriptions",
  "/api/lessons",
  "/api/videos",
  "/api/video",
  "/api/files",
  "/api/hls",
  "/api/courses",
  "/api/questions",
  "/api/exams",
  "/api/media",
  "/api/admin",
  "/api/security",
  "/student",
  "/admin",
  "/account",
];

// Rate limiter خفيف على مستوى Edge لصفحة /login ضد التخمين أو الإغراق
const loginPageIpHits = new Map<string, { count: number; resetAt: number }>();

function checkEdgeLoginPageRateLimit(ip: string): { allowed: boolean; remaining: number; retryAfter: number } {
  const now = Date.now();
  const key = ip || "unknown";
  if (loginPageIpHits.size > 5000) {
    for (const [k, v] of loginPageIpHits.entries()) {
      if (now > v.resetAt) loginPageIpHits.delete(k);
    }
  }
  const existing = loginPageIpHits.get(key);
  if (!existing || now > existing.resetAt) {
    loginPageIpHits.set(key, { count: 1, resetAt: now + 60_000 });
    return { allowed: true, remaining: 39, retryAfter: 0 };
  }
  existing.count += 1;
  if (existing.count > 40) {
    return {
      allowed: false,
      remaining: 0,
      retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, remaining: 40 - existing.count, retryAfter: 0 };
}

function isSensitivePath(pathname: string): boolean {
  return SENSITIVE_NO_STORE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function buildCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV !== "production";
  const s3Origin = extractSafeOrigin(process.env.S3_ENDPOINT);
  const bunnyOrigin = process.env.BUNNY_CDN_HOSTNAME
    ? `https://${process.env.BUNNY_CDN_HOSTNAME.replace(/^https?:\/\//, "")}`
    : null;

  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(" ");

  const connectSrc = [
    "'self'",
    "https://accept.paymob.com",
    s3Origin,
    bunnyOrigin,
    ...(isDev ? ["ws:", "http://localhost:*"] : []),
  ]
    .filter(Boolean)
    .join(" ");

  const frameSrc = [
    "'self'",
    "blob:",
    "data:",
    "https://www.youtube.com",
    "https://www.youtube-nocookie.com",
    "https://drive.google.com",
    "https://iframe.mediadelivery.net",
    "https://accept.paymob.com",
    s3Origin,
  ]
    .filter(Boolean)
    .join(" ");

  const mediaSrc = [
    "'self'",
    "blob:",
    "data:",
    "https://iframe.mediadelivery.net",
    "https://*.b-cdn.net",
    bunnyOrigin,
    s3Origin,
  ]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https://i.ytimg.com https://yt3.ggpht.com https://lh3.googleusercontent.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src ${connectSrc}`,
    `media-src ${mediaSrc}`,
    `frame-src ${frameSrc}`,
    "worker-src 'self' blob:",
    "frame-ancestors 'self'",
    process.env.ENABLE_GOOGLE_AUTH === "true"
      ? "form-action 'self' https://accounts.google.com"
      : "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
}

function applySecurityHeaders(
  response: NextResponse,
  pathname: string,
  csp: string
): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "SAMEORIGIN");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), browsing-topics=()"
  );
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains; preload"
  );
  response.headers.set("Content-Security-Policy", csp);
  response.headers.delete("X-Powered-By");

  if (isSensitivePath(pathname)) {
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Vary", "Cookie");
  }

  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const cspHeader = buildCsp(nonce);
  const method = request.method.toUpperCase();
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "127.0.0.1";

  // -1. جدار حماية تطبيقات الويب (Web Application Firewall) على مستوى Edge
  // استثناء callbackUrl فقط في /login لأن معالج Open Redirect أدناه يطهره ويعيد التوجيه (307) بأمان
  let wafSearch = search;
  if (pathname === "/login" && searchParams.has("callbackUrl")) {
    const filteredParams = new URLSearchParams(searchParams.toString());
    filteredParams.delete("callbackUrl");
    const remainingQuery = filteredParams.toString();
    wafSearch = remainingQuery ? `?${remainingQuery}` : "";
  }

  const wafDecision = evaluateWafRequest({
    pathname,
    search: wafSearch,
    method,
    userAgent: request.headers.get("user-agent"),
    contentLengthHeader: request.headers.get("content-length"),
    clientIp,
  });
  if (wafDecision.blocked) {
    return applySecurityHeaders(
      new NextResponse(
        JSON.stringify({ error: wafDecision.reason || "Blocked by Web Application Firewall" }),
        {
          status: wafDecision.status || 403,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "private, no-store",
            "X-WAF-Protected": "1",
          },
        }
      ),
      pathname,
      cspHeader
    );
  }
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.toLowerCase();
  const forwardedHost = request.headers.get("x-forwarded-host")?.toLowerCase();

  const officialHosts = new Set(
    [
      host,
      forwardedHost,
      "eng-academy-eg.vercel.app",
      extractSafeOriginHost(process.env.NEXTAUTH_URL),
      extractSafeOriginHost(process.env.NEXT_PUBLIC_APP_URL),
      process.env.VERCEL_URL ? process.env.VERCEL_URL.toLowerCase() : null,
      process.env.NODE_ENV !== "production" ? "localhost:3000" : null,
      process.env.NODE_ENV !== "production" ? "127.0.0.1:3000" : null,
    ].filter(Boolean) as string[]
  );

  let trustedCorsOrigin: string | null = null;
  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      const originHost = parsedOrigin.host.toLowerCase();
      if (officialHosts.has(originHost)) {
        trustedCorsOrigin = parsedOrigin.origin;
      }
    } catch {
      trustedCorsOrigin = null;
    }
  }

  // 0. حماية CORS الصارمة على جميع مسارات API (منع * ورفض الأصول غير الرسمية)
  const isApiRoute = pathname.startsWith("/api/");
  const isWebhook = pathname.startsWith("/api/webhooks");

  if (isApiRoute && !isWebhook) {
    if (method === "OPTIONS") {
      if (!trustedCorsOrigin) {
        return applySecurityHeaders(
          new NextResponse(
            JSON.stringify({ error: "CORS origin not allowed" }),
            {
              status: 403,
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "private, no-store",
                Vary: "Origin",
              },
            }
          ),
          pathname,
          cspHeader
        );
      }
      return applySecurityHeaders(
        new NextResponse(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": trustedCorsOrigin,
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization, X-CSRF-Token",
            Vary: "Origin",
          },
        }),
        pathname,
        cspHeader
      );
    }

    if (origin && !trustedCorsOrigin) {
      return applySecurityHeaders(
        new NextResponse(
          JSON.stringify({ error: "Cross-origin access denied" }),
          {
            status: 403,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "private, no-store",
              Vary: "Origin",
            },
          }
        ),
        pathname,
        cspHeader
      );
    }
  }

  // 1. فحص حماية CSRF على الطلبات التي تغيّر البيانات (POST, PUT, DELETE, PATCH)
  const isStateChanging = ["POST", "PUT", "DELETE", "PATCH"].includes(method);
  const isNextAuthInternal =
    pathname.startsWith("/api/auth/callback") ||
    pathname.startsWith("/api/auth/signin") ||
    pathname.startsWith("/api/auth/signout");

  if (isStateChanging && !isWebhook && !isNextAuthInternal) {
    if (origin && !trustedCorsOrigin) {
      return applySecurityHeaders(
        new NextResponse(
          JSON.stringify({ error: "CSRF verification failed: Invalid origin" }),
          {
            status: 403,
            headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
          }
        ),
        pathname,
        cspHeader
      );
    }
  }

  // 2. Rate Limit على صفحة /login ضد التخمين والإغراق، ومنع Open Redirect عبر callbackUrl
  if (pathname === "/login") {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "127.0.0.1";
    const loginPageRate = checkEdgeLoginPageRateLimit(clientIp);
    if (!loginPageRate.allowed) {
      return applySecurityHeaders(
        new NextResponse("تم تجاوز الحد المسموح للطلبات مؤقتاً. يرجى المحاولة بعد قليل.", {
          status: 429,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Retry-After": String(loginPageRate.retryAfter),
            "X-RateLimit-Limit": "40",
            "X-RateLimit-Remaining": "0",
            "Cache-Control": "private, no-store",
          },
        }),
        pathname,
        cspHeader
      );
    }

    const rawCallback = searchParams.get("callbackUrl");
    if (rawCallback) {
      const safeCallback = sanitizeCallbackUrl(rawCallback, request.nextUrl.origin, "/student/courses");
      if (safeCallback !== rawCallback) {
        const cleanedUrl = new URL("/login", request.url);
        searchParams.forEach((value, key) => {
          if (key === "callbackUrl") cleanedUrl.searchParams.set("callbackUrl", safeCallback);
          else cleanedUrl.searchParams.set(key, value);
        });
        return applySecurityHeaders(NextResponse.redirect(cleanedUrl), pathname, cspHeader);
      }
    }
  }

  // 3. حماية مسارات الإدارة والحسابات وصفحات الطالب بالجلسة الموثقة
  if (pathname.startsWith("/admin")) {
    const token = await getToken({
      req: request,
      secret: process.env.NEXTAUTH_SECRET,
    });

    if (!token) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("callbackUrl", pathname);
      return applySecurityHeaders(NextResponse.redirect(loginUrl), pathname, cspHeader);
    }

    const adminEmails = [
      "ahmadmhmd23456@gmail.com",
      process.env.ADMIN_EMAIL?.toLowerCase().trim(),
    ].filter(Boolean);

    const isAuthorizedAdmin =
      token.role === "ADMIN" &&
      typeof token.email === "string" &&
      adminEmails.includes(token.email.toLowerCase().trim());

    if (!isAuthorizedAdmin) {
      return applySecurityHeaders(
        NextResponse.redirect(new URL("/student/courses", request.url)),
        pathname,
        cspHeader
      );
    }
  }

  if (pathname.startsWith("/account") || pathname.startsWith("/student")) {
    const token = await getToken({
      req: request,
      secret: process.env.NEXTAUTH_SECRET,
    });

    if (!token) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("callbackUrl", pathname);
      return applySecurityHeaders(NextResponse.redirect(loginUrl), pathname, cspHeader);
    }

    if (token.status === "LOCKED") {
      return applySecurityHeaders(
        NextResponse.redirect(new URL("/locked", request.url)),
        pathname,
        cspHeader
      );
    }
  }

  // 4. تمرير x-nonce للخادم وتطبيق ترويسات الحماية وCache-Control
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  return applySecurityHeaders(response, pathname, cspHeader);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
