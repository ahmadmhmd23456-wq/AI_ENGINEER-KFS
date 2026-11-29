import crypto from "crypto";

/**
 * نظام حماية موحد ومكافحة هجمات القوة الغاشمة والإغراق (Brute Force & Rate Limiter)
 * - يدعم نوافذ زمنية مرنة حسب المسار (دخول، تسجيل، OTP، استعادة كلمة المرور، دفع، ذكاء اصطناعي، رسائل).
 * - يطبق تأخيراً تدريجياً (Progressive Delay) وحظراً مؤقتاً دون حظر دائم من محاولة واحدة.
 * - لا يضع أي بيانات حساسة داخل ترويسات X-RateLimit.
 */

interface AttemptRecord {
  count: number;
  firstAttemptAt: number;
  lastAttemptAt: number;
  lockedUntil?: number;
  associatedIps?: string[];
}

const stores = new Map<string, Map<string, AttemptRecord>>();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 دقيقة
const CAPTCHA_THRESHOLD = 3;
const WINDOW_DURATION_MS = 15 * 60 * 1000;

function getStore(bucket: string): Map<string, AttemptRecord> {
  let store = stores.get(bucket);
  if (!store) {
    store = new Map<string, AttemptRecord>();
    stores.set(bucket, store);
  }
  return store;
}

if (typeof setInterval !== "undefined") {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const store of stores.values()) {
      for (const [key, record] of store.entries()) {
        if (
          now - record.lastAttemptAt > 60 * 60 * 1000 &&
          (!record.lockedUntil || now > record.lockedUntil)
        ) {
          store.delete(key);
        }
      }
    }
  }, 10 * 60 * 1000);
  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

export interface RateLimitConsumeResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export function consumeRateLimit(params: {
  bucket: string;
  key: string;
  maxRequests: number;
  windowMs: number;
  blockDurationMs?: number;
}): RateLimitConsumeResult {
  const { bucket, key, maxRequests, windowMs, blockDurationMs } = params;
  const now = Date.now();
  const cleanKey = (key || "anonymous").toLowerCase().trim();
  const store = getStore(bucket);
  let record = store.get(cleanKey);

  if (record?.lockedUntil) {
    if (now < record.lockedUntil) {
      return {
        allowed: false,
        limit: maxRequests,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((record.lockedUntil - now) / 1000)),
      };
    }
    record = undefined;
    store.delete(cleanKey);
  }

  if (!record || now - record.firstAttemptAt > windowMs) {
    record = { count: 1, firstAttemptAt: now, lastAttemptAt: now };
    store.set(cleanKey, record);
    return {
      allowed: true,
      limit: maxRequests,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSeconds: 0,
    };
  }

  record.count += 1;
  record.lastAttemptAt = now;

  if (record.count > maxRequests) {
    const lockDuration = blockDurationMs ?? windowMs;
    record.lockedUntil = now + lockDuration;
    store.set(cleanKey, record);
    return {
      allowed: false,
      limit: maxRequests,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(lockDuration / 1000)),
    };
  }

  store.set(cleanKey, record);
  return {
    allowed: true,
    limit: maxRequests,
    remaining: Math.max(0, maxRequests - record.count),
    retryAfterSeconds: 0,
  };
}

export function buildRateLimitHeaders(res: RateLimitConsumeResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(res.limit),
    "X-RateLimit-Remaining": String(res.remaining),
    "Cache-Control": "private, no-store",
  };
  if (!res.allowed && res.retryAfterSeconds > 0) {
    headers["Retry-After"] = String(res.retryAfterSeconds);
  }
  return headers;
}

export interface RateLimitStatus {
  isBlocked: boolean;
  waitSeconds?: number;
  requiresCaptcha: boolean;
  failedCount: number;
  remainingAttempts: number;
}

export function checkLoginRateLimit(identifier: string, ip: string): RateLimitStatus {
  const now = Date.now();
  const cleanId = identifier.toLowerCase().trim();
  const cleanIp = ip.trim();
  const ipAttempts = getStore("login_ip");
  const accountAttempts = getStore("login_account");

  const ipRecord = ipAttempts.get(cleanIp);
  const accountRecord = accountAttempts.get(cleanId);

  if (ipRecord?.lockedUntil && now < ipRecord.lockedUntil) {
    return {
      isBlocked: true,
      waitSeconds: Math.ceil((ipRecord.lockedUntil - now) / 1000),
      requiresCaptcha: true,
      failedCount: ipRecord.count,
      remainingAttempts: 0,
    };
  }

  if (accountRecord?.lockedUntil && now < accountRecord.lockedUntil) {
    return {
      isBlocked: true,
      waitSeconds: Math.ceil((accountRecord.lockedUntil - now) / 1000),
      requiresCaptcha: true,
      failedCount: accountRecord.count,
      remainingAttempts: 0,
    };
  }

  const currentCount = Math.max(ipRecord?.count || 0, accountRecord?.count || 0);
  return {
    isBlocked: false,
    requiresCaptcha: currentCount >= CAPTCHA_THRESHOLD,
    failedCount: currentCount,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - currentCount),
  };
}

export async function recordFailedLogin(
  identifier: string,
  ip: string
): Promise<{ delayMs: number; isNowLocked: boolean; waitSeconds?: number }> {
  const now = Date.now();
  const cleanId = identifier.toLowerCase().trim();
  const cleanIp = ip.trim();
  const ipAttempts = getStore("login_ip");
  const accountAttempts = getStore("login_account");

  const ipPrev = ipAttempts.get(cleanIp);
  const accPrev = accountAttempts.get(cleanId);

  const currentIpRecord =
    ipPrev && now - ipPrev.firstAttemptAt <= WINDOW_DURATION_MS
      ? { ...ipPrev, count: ipPrev.count + 1, lastAttemptAt: now }
      : { count: 1, firstAttemptAt: now, lastAttemptAt: now };

  const prevIps = accPrev && now - accPrev.firstAttemptAt <= WINDOW_DURATION_MS
    ? accPrev.associatedIps || []
    : [];
  const nextIps = prevIps.includes(cleanIp)
    ? prevIps
    : [...prevIps.slice(-9), cleanIp];

  const currentAccRecord: AttemptRecord =
    accPrev && now - accPrev.firstAttemptAt <= WINDOW_DURATION_MS
      ? { ...accPrev, count: accPrev.count + 1, lastAttemptAt: now, associatedIps: nextIps }
      : { count: 1, firstAttemptAt: now, lastAttemptAt: now, associatedIps: [cleanIp] };

  const totalCount = Math.max(currentIpRecord.count, currentAccRecord.count);

  let isNowLocked = false;
  let waitSeconds: number | undefined;

  if (totalCount >= MAX_FAILED_ATTEMPTS) {
    const lockTime = now + LOCKOUT_DURATION_MS;
    currentIpRecord.lockedUntil = lockTime;
    currentAccRecord.lockedUntil = lockTime;
    isNowLocked = true;
    waitSeconds = Math.ceil(LOCKOUT_DURATION_MS / 1000);
  }

  ipAttempts.set(cleanIp, currentIpRecord);
  accountAttempts.set(cleanId, currentAccRecord);

  // تأخير تدريجي فقط أثناء المحاولات قبل القفل المؤقت
  const delayMs = Math.min(400 * Math.pow(2, Math.max(0, totalCount - 1)), 2500);
  await new Promise((resolve) => setTimeout(resolve, delayMs));

  return { delayMs, isNowLocked, waitSeconds };
}

export function recordSuccessfulLogin(identifier: string, ip: string): void {
  const cleanId = identifier.toLowerCase().trim();
  const cleanIp = ip.trim();
  getStore("login_ip").delete(cleanIp);
  getStore("login_account").delete(cleanId);
}

/**
 * مسح أي قيود مؤقتة (Rate Limit) مرتبطة بحساب الطالب عند فك الحظر يدوياً من الأدمن
 */
export function clearLoginLockouts(params: {
  userId?: string | null;
  identifiers?: Array<string | null | undefined>;
  ips?: Array<string | null | undefined>;
}): void {
  const accStore = getStore("login_account");
  const ipStore = getStore("login_ip");
  const challengeStore = getStore("device_challenge_login");

  for (const id of params.identifiers || []) {
    if (typeof id === "string" && id.trim()) {
      const cleanId = id.toLowerCase().trim();
      const record = accStore.get(cleanId);
      for (const ip of record?.associatedIps || []) {
        ipStore.delete(ip);
      }
      accStore.delete(cleanId);
    }
  }
  for (const ip of params.ips || []) {
    if (typeof ip === "string" && ip.trim()) {
      ipStore.delete(ip.trim());
    }
  }
  if (params.userId) {
    const prefix = `${params.userId.toLowerCase().trim()}:`;
    for (const key of challengeStore.keys()) {
      if (key.startsWith(prefix)) {
        challengeStore.delete(key);
      }
    }
  }
}

function getCaptchaSecret(): string {
  return process.env.NEXTAUTH_SECRET || process.env.AI_VAULT_SECRET || "local-captcha-dev-secret";
}

export function generateSimpleCaptchaChallenge(): { question: string; answerHash: string } {
  const num1 = Math.floor(Math.random() * 20) + 1;
  const num2 = Math.floor(Math.random() * 10) + 1;
  const sum = (num1 + num2).toString();
  const ts = Date.now().toString();
  const mac = crypto
    .createHmac("sha256", getCaptchaSecret())
    .update(`${sum}:${ts}`)
    .digest("hex");
  const answerHash = Buffer.from(`${ts}:${mac}`).toString("base64");
  return {
    question: `ما ناتج جمع: ${num1} + ${num2} ؟`,
    answerHash,
  };
}

export function verifySimpleCaptchaChallenge(userAnswer: string, answerHash: string): boolean {
  try {
    const decoded = Buffer.from(answerHash, "base64").toString("utf-8");
    const [timestampStr, mac] = decoded.split(":");
    const timestamp = parseInt(timestampStr, 10);
    if (!timestamp || !mac || Date.now() - timestamp > 5 * 60 * 1000) {
      return false;
    }

    const expectedMac = crypto
      .createHmac("sha256", getCaptchaSecret())
      .update(`${userAnswer.trim()}:${timestampStr}`)
      .digest("hex");

    const macBuf = Buffer.from(mac);
    const expBuf = Buffer.from(expectedMac);
    if (macBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(macBuf, expBuf);
  } catch {
    return false;
  }
}
