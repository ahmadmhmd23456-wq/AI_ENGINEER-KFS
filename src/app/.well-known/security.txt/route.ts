import { NextResponse } from "next/server";

const OFFICIAL_ORIGIN = "https://eng-academy-eg.vercel.app";

function getSafeOfficialOrigin(): string {
  const envOrigin = (
    process.env.SECURITY_OFFICIAL_ORIGIN ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    ""
  ).trim();

  if (!envOrigin || envOrigin.toLowerCase().includes("trycloudflare.com")) {
    return OFFICIAL_ORIGIN;
  }

  try {
    const parsed = new URL(envOrigin);
    if (parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {}

  return OFFICIAL_ORIGIN;
}

export async function GET() {
  const officialOrigin = getSafeOfficialOrigin();
  const contactEmail = (
    process.env.SECURITY_CONTACT_EMAIL || "security@eng-academy-eg.vercel.app"
  ).trim();
  const policyUrl = process.env.SECURITY_POLICY_URL?.trim();

  const lines = [
    `Contact: mailto:${contactEmail}`,
    "Expires: 2027-12-31T23:59:59.000Z",
    "Preferred-Languages: ar, en",
    `Canonical: ${officialOrigin}/.well-known/security.txt`,
  ];

  // لا تُضاف صفحة سياسة إلا إذا كانت مضبوطة فعلياً على نفس النطاق
  if (policyUrl && policyUrl.startsWith(officialOrigin)) {
    lines.push(`Policy: ${policyUrl}`);
  }

  return new NextResponse(lines.join("\n") + "\n", {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
