export interface WafDecision {
  blocked: boolean;
  status?: number;
  reason?: string;
}

const SCANNER_UA_REGEX = /\b(sqlmap|nikto|acunetix|nessus|wpscan|gobuster|dirbuster|masscan|nuclei|havij)\b/i;

const FORBIDDEN_PROBE_PATH_REGEX =
  /(?:^|\/)(?:\.env(?:\.[^/]+)?|\.git(?:\/|$)|\.htaccess|\.htpasswd|wp-admin|wp-login\.php|wp-content|phpmyadmin|pma|adminer|actuator|cgi-bin|server-status|etc\/passwd)(?:$|\/|\?)/i;

const PATH_TRAVERSAL_REGEX = /(?:\.\.\/|\.\.\\|%2e%2e%2f|%2e%2e\/|\.\.%2f|%2e%2e%5c)/i;

const SQLI_PAYLOAD_REGEX =
  /(?:(?:\bunion\b\s+(?:all\s+)?\bselect\b)|(?:\bselect\b\s+.*\bfrom\b\s+(?:pg_|information_schema|mysql\.|sys\.))|(?:;\s*(?:drop|truncate|alter|create|grant|revoke)\s+(?:table|database|schema|role|user))|(?:\b(?:waitfor\s+delay|pg_sleep|sleep|benchmark)\s*\()|(?:\bxp_cmdshell\b)|(?:['"`]\s*(?:or|and)\s+['"`]?\d+['"`]?\s*=\s*['"`]?\d+)|(?:\b(?:or|and)\b\s+\d+\s*=\s*\d+\s*(?:--|#|\/\*)))/i;

const XSS_PAYLOAD_REGEX =
  /(?:<\s*script\b|javascript\s*:|vbscript\s*:|\bon(?:error|load|click|mouseover|focus)\s*=)/i;

const MAX_NON_UPLOAD_BODY_BYTES = 5 * 1024 * 1024; // 5 MB max at Edge

const wafApiRateHits = new Map<string, { count: number; resetAt: number }>();

function checkGlobalApiRateLimit(ip: string): boolean {
  const now = Date.now();
  const key = ip || "unknown";
  if (wafApiRateHits.size > 5000) {
    for (const [k, v] of wafApiRateHits.entries()) {
      if (now > v.resetAt) wafApiRateHits.delete(k);
    }
  }
  const existing = wafApiRateHits.get(key);
  if (!existing || now > existing.resetAt) {
    wafApiRateHits.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  existing.count += 1;
  return existing.count <= 150;
}

function decodeWafComponent(input: string, isQuery = false): string {
  let current = isQuery ? input.replace(/\+/g, " ") : input;
  for (let i = 0; i < 2; i += 1) {
    try {
      const next = decodeURIComponent(current);
      const normalized = isQuery ? next.replace(/\+/g, " ") : next;
      if (normalized === current) break;
      current = normalized;
    } catch {
      break;
    }
  }
  return current;
}

export function evaluateWafRequest(params: {
  pathname: string;
  search: string;
  method: string;
  userAgent?: string | null;
  contentLengthHeader?: string | null;
  clientIp?: string | null;
  skipApiRateLimit?: boolean;
}): WafDecision {
  const pathname = params.pathname || "/";
  const rawSearch = params.search || "";
  const method = (params.method || "GET").toUpperCase();
  const ua = params.userAgent || "";

  const decodedPath = decodeWafComponent(pathname, false);
  const decodedSearch = decodeWafComponent(rawSearch, true);

  // 1. حظر أدوات الفحص الآلية المعروفة
  if (SCANNER_UA_REGEX.test(ua)) {
    return { blocked: true, status: 403, reason: "WAF: Blocked automated vulnerability scanner" };
  }

  // 2. حظر محاولات الوصول للملفات الحساسة أو مسارات CMS الشائعة أو Path Traversal
  if (
    FORBIDDEN_PROBE_PATH_REGEX.test(decodedPath) ||
    PATH_TRAVERSAL_REGEX.test(pathname) ||
    PATH_TRAVERSAL_REGEX.test(rawSearch) ||
    PATH_TRAVERSAL_REGEX.test(decodedPath) ||
    PATH_TRAVERSAL_REGEX.test(decodedSearch)
  ) {
    return { blocked: true, status: 403, reason: "WAF: Suspicious path probe blocked" };
  }

  // 3. فحص توقيعات SQL Injection و XSS في الروابط والـ Query Strings
  const combinedTarget = `${decodedPath} ${decodedSearch}`;
  if (SQLI_PAYLOAD_REGEX.test(combinedTarget) || XSS_PAYLOAD_REGEX.test(combinedTarget)) {
    return { blocked: true, status: 403, reason: "WAF: Malicious SQL/XSS signature blocked" };
  }

  // 4. منع أحجام الطلبات المبالغ فيها على مستوى Edge
  if (["POST", "PUT", "PATCH"].includes(method) && params.contentLengthHeader) {
    const contentLength = Number(params.contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_NON_UPLOAD_BODY_BYTES) {
      return { blocked: true, status: 413, reason: "WAF: Request payload exceeds maximum allowed size" };
    }
  }

  // 5. تقييد معدل طلبات API العام على مستوى Edge
  const isApi = pathname.startsWith("/api/");
  const isWebhook = pathname.startsWith("/api/webhooks/");
  if (isApi && !isWebhook && !params.skipApiRateLimit) {
    const allowed = checkGlobalApiRateLimit(params.clientIp || "unknown");
    if (!allowed) {
      return { blocked: true, status: 429, reason: "WAF: Too many API requests" };
    }
  }

  return { blocked: false };
}
