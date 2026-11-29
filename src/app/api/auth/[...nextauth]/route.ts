import NextAuth from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import { authOptions } from "@/lib/auth";
import { buildRateLimitHeaders, consumeRateLimit } from "@/lib/rate-limiter";
import { extractRequestMeta } from "@/lib/audit";

const nextAuthHandler = NextAuth(authOptions);

async function handler(req: NextRequest, context: any) {
  if (req.method === "POST" && req.nextUrl.pathname.includes("/callback/")) {
    const { ipAddress } = extractRequestMeta(req);
    const loginPostRate = consumeRateLimit({
      bucket: "nextauth_login_post_ip",
      key: ipAddress,
      maxRequests: 15,
      windowMs: 15 * 60 * 1000,
    });
    if (!loginPostRate.allowed) {
      const rateMsg =
        "تم تجاوز الحد المسموح لمحاولات تسجيل الدخول مؤقتاً. يرجى الانتظار والمحاولة لاحقاً.";
      const errorUrl = `${req.nextUrl.origin}/api/auth/error?error=${encodeURIComponent(rateMsg)}`;
      return NextResponse.json(
        {
          error: rateMsg,
          url: errorUrl,
        },
        {
          status: 429,
          headers: {
            ...buildRateLimitHeaders(loginPostRate),
            "Cache-Control": "private, no-store",
            Pragma: "no-cache",
            Vary: "Cookie",
          },
        }
      );
    }
  }

  const response = await nextAuthHandler(req, context);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.set("Pragma", "no-cache");
  headers.set("Vary", "Cookie");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export { handler as GET, handler as POST };
