import crypto from "crypto";

export const DEVICE_COOKIE_NAME = "eng_device_id";

function getDeviceSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AI_VAULT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXTAUTH_SECRET_MISSING");
    }
    return "local-dev-device-binding-secret";
  }
  return secret;
}

export function normalizeUserAgentFamily(ua?: string | null): string {
  const clean = (ua || "").toLowerCase();
  const os = clean.includes("windows")
    ? "win"
    : clean.includes("android")
    ? "android"
    : clean.includes("iphone") || clean.includes("ipad")
    ? "ios"
    : clean.includes("mac os")
    ? "mac"
    : clean.includes("linux")
    ? "linux"
    : "other";
  const browser = clean.includes("edg")
    ? "edge"
    : clean.includes("chrome")
    ? "chrome"
    : clean.includes("firefox")
    ? "firefox"
    : clean.includes("safari")
    ? "safari"
    : "other";
  return `${os}:${browser}`;
}

export function deriveServerDeviceBinding(clientFingerprint: string, userAgent?: string | null): string {
  const secret = getDeviceSecret();
  const fp = (clientFingerprint || "unknown").trim().slice(0, 128);
  const uaFam = normalizeUserAgentFamily(userAgent);
  return crypto
    .createHmac("sha256", secret)
    .update(`DEV_BIND_V1:${fp}:${uaFam}`)
    .digest("hex");
}

export function mintSignedDeviceCookieValue(deviceTokenId: string): string {
  const secret = getDeviceSecret();
  const mac = crypto
    .createHmac("sha256", secret)
    .update(`COOKIE_DEV_V1:${deviceTokenId}`)
    .digest("hex");
  return `v1.${deviceTokenId}.${mac}`;
}

export function parseAndVerifyDeviceCookie(cookieHeader?: string | null): string | null {
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(";").map((c) => c.trim());
  const match = cookies.find((c) => c.startsWith(`${DEVICE_COOKIE_NAME}=`));
  if (!match) return null;

  const rawValue = decodeURIComponent(match.slice(DEVICE_COOKIE_NAME.length + 1));
  const parts = rawValue.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;

  const [, deviceTokenId, receivedMac] = parts;
  if (!deviceTokenId || !receivedMac) return null;

  const expectedMac = crypto
    .createHmac("sha256", getDeviceSecret())
    .update(`COOKIE_DEV_V1:${deviceTokenId}`)
    .digest("hex");

  const recBuf = Buffer.from(receivedMac);
  const expBuf = Buffer.from(expectedMac);
  if (recBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(recBuf, expBuf)) return null;

  return deviceTokenId;
}

export function sanitizeHeaderString(val?: string | null, fallback = "unknown", maxLen = 200): string {
  if (!val || typeof val !== "string") return fallback;
  return val.replace(/[\r\n<>]/g, "").trim().slice(0, maxLen) || fallback;
}
