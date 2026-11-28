import crypto from "crypto";

/**
 * توليد رابط موقّع قصير المدة لقراءة ملف PDF من Cloudflare R2 / AWS S3
 * مدة الصلاحية الافتراضية: 5 دقائق (300 ثانية)
 */
export function generatePresignedPdfUrl(s3Key: string, expiresInSeconds: number = 300): string {
  const endpoint = process.env.S3_ENDPOINT;
  const bucketName = process.env.S3_BUCKET_NAME;
  const secretKey = process.env.S3_SECRET_ACCESS_KEY;

  if (!endpoint || !bucketName || !secretKey) {
    throw new Error("STORAGE_CONFIG_MISSING");
  }

  const ttl = Math.max(60, Math.min(expiresInSeconds, 900));
  const expires = Math.floor(Date.now() / 1000) + ttl;
  const cleanKey = s3Key.replace(/^\/+/, "");
  const signature = crypto
    .createHmac("sha256", secretKey)
    .update(`${bucketName}/${cleanKey}/${expires}`)
    .digest("hex");

  return `${endpoint.replace(/\/+$/, "")}/${bucketName}/${cleanKey}?token=${signature}&expires=${expires}`;
}
