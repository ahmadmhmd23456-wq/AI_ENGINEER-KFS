/**
 * أدوات حماية الروابط ومنع ثغرات Open Redirect والتحقق من نطاقات المنصة الرسمية فقط
 */

export function sanitizeCallbackUrl(
  rawUrl?: string | null,
  allowedOrigin?: string | null,
  fallback: string = "/student/courses"
): string {
  if (!rawUrl || typeof rawUrl !== "string") {
    return fallback;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) return fallback;

  // رفض أي محارف تحكم أو شرطات مائلة عكسية أو بروتوكولات خطيرة (//evil.com, /\evil.com, javascript:)
  if (/[\r\n\t\\]/.test(trimmed)) {
    return fallback;
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  if (allowedOrigin) {
    try {
      const parsed = new URL(trimmed);
      const base = new URL(allowedOrigin);
      if (parsed.origin === base.origin) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}` || fallback;
      }
    } catch {
      return fallback;
    }
  }

  return fallback;
}

export function extractSafeOriginHost(urlValue?: string | null): string | null {
  if (!urlValue) return null;
  try {
    return new URL(urlValue).host.toLowerCase();
  } catch {
    return null;
  }
}

export function extractSafeOrigin(urlValue?: string | null): string | null {
  if (!urlValue) return null;
  try {
    return new URL(urlValue).origin;
  } catch {
    return null;
  }
}
