import crypto from "crypto";

/**
 * توليد رابط فيديو موقّع وقصير الصلاحية من Bunny Stream (Token Authentication)
 * مدة الصلاحية الافتراضية: 30 دقيقة (1800 ثانية)
 */
export function generateBunnySignedUrl(videoId: string, expiresInSeconds: number = 1800): string {
  const libraryId = process.env.BUNNY_LIBRARY_ID;
  const tokenKey = process.env.BUNNY_TOKEN_AUTH_KEY;

  if (!libraryId || !tokenKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("BUNNY_CONFIG_MISSING");
    }
    throw new Error("BUNNY_CONFIG_MISSING");
  }

  const ttl = Math.max(60, Math.min(expiresInSeconds, 3600));
  const expires = Math.floor(Date.now() / 1000) + ttl;
  const hashableBase = `${tokenKey}${videoId}${expires}`;
  const token = crypto.createHash("sha256").update(hashableBase).digest("hex");

  return `https://iframe.mediadelivery.net/embed/${libraryId}/${videoId}?token=${token}&expires=${expires}&autoplay=true`;
}

/**
 * فحص توقيع Bunny Webhook مع مقارنة ثابتة الزمن (Timing-Safe)
 */
export function verifyBunnyWebhook(signature: string, rawBody: string): boolean {
  const apiKey = process.env.BUNNY_API_KEY;
  if (!apiKey || !signature) return false;
  const calculated = crypto.createHmac("sha256", apiKey).update(rawBody).digest("hex");
  const sigBuf = Buffer.from(signature);
  const calcBuf = Buffer.from(calculated);
  if (sigBuf.length !== calcBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, calcBuf);
}
