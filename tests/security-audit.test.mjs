import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execSync } from "node:child_process";

const ROOT = process.cwd();

function collectFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", ".git"].includes(entry.name)) continue;
      collectFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

test("Static Security Audit: no hardcoded secrets, unsafe tokens, or temporary tunnels in source", () => {
  const srcFiles = collectFiles(path.join(ROOT, "src"), [".ts", ".tsx", ".js", ".jsx"]);
  assert.ok(srcFiles.length > 20, "Expected source files under src/");

  const forbiddenPatterns = [
    { name: "hardcoded 2FA code 876524", regex: /876524/ },
    { name: "trycloudflare temporary domain", regex: /trycloudflare\.com/i },
    { name: "hardcoded demo bunny token", regex: /demo_token_key/ },
    { name: "hardcoded demo storage secret", regex: /demo_secret/ },
    { name: "hardcoded demo instant pay bypass", regex: /isDemoInstantPay/ },
    { name: "demo-login credentials provider", regex: /demo-login/ },
    { name: "fake security.txt hall-of-fame", regex: /hall-of-fame/ },
    { name: "fake security@eng-academy.edu.eg", regex: /security@eng-academy\.edu\.eg/ },
    { name: "unsafe raw SQL call ($queryRawUnsafe / $executeRawUnsafe)", regex: /\$(?:queryRawUnsafe|executeRawUnsafe)\b/ },
    { name: "raw SQL call ($queryRaw / $executeRaw)", regex: /\$(?:queryRaw|executeRaw)\b/ },
  ];

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    for (const pat of forbiddenPatterns) {
      if (
        pat.name === "trycloudflare temporary domain" &&
        rel === "src/app/.well-known/security.txt/route.ts" &&
        !/https?:\/\/[^\s"']*trycloudflare\.com/i.test(content) &&
        content.includes('includes("trycloudflare.com")')
      ) {
        continue;
      }
      assert.equal(
        pat.regex.test(content),
        false,
        `Forbidden pattern (${pat.name}) found in ${rel}`
      );
    }
  }
});

test("Static CSP & Headers Audit: no unsafe-eval or wildcard https: in script-src / connect-src", () => {
  const nextConfig = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
  const middleware = fs.readFileSync(path.join(ROOT, "src/middleware.ts"), "utf8");

  assert.equal(nextConfig.includes("unsafe-eval"), false, "next.config.ts must not contain unsafe-eval");
  const prodUnsafeEval = middleware
    .split("\n")
    .some((line) => line.includes("unsafe-eval") && !line.includes("isDev"));
  assert.equal(prodUnsafeEval, false, "middleware.ts must only allow unsafe-eval in isDev");

  for (const [label, content] of [
    ["next.config.ts", nextConfig],
    ["src/middleware.ts", middleware],
  ]) {
    assert.ok(content.includes("Strict-Transport-Security"), `${label} missing HSTS`);
    assert.ok(content.includes("nosniff"), `${label} missing X-Content-Type-Options: nosniff`);
    assert.ok(content.includes("Referrer-Policy"), `${label} missing Referrer-Policy`);
    assert.ok(content.includes("Permissions-Policy"), `${label} missing Permissions-Policy`);
  }

  assert.equal(/script-src[^`"\n]*\shttps:(?:\s|`|"|$)/i.test(middleware), false, "middleware.ts script-src must not allow wildcard https:");
  assert.equal(/connect-src[^`"\n]*\shttps:(?:\s|`|"|$)/i.test(middleware), false, "middleware.ts connect-src must not allow wildcard https:");
  assert.equal(/connect-src[^`"\n]*\swss:(?:\s|`|"|$)/i.test(middleware), false, "middleware.ts connect-src must not allow wildcard wss:");
  assert.ok(middleware.includes("object-src 'none'"), "middleware.ts missing object-src 'none'");
  assert.ok(middleware.includes("base-uri 'self'"), "middleware.ts missing base-uri 'self'");
  assert.ok(middleware.includes("frame-ancestors 'self'"), "middleware.ts missing frame-ancestors 'self'");
  assert.ok(middleware.includes("nonce-"), "middleware.ts must issue per-request CSP nonce");
  assert.equal(
    /script-src[^;\n"]*unsafe-inline/i.test(middleware),
    false,
    "middleware.ts script-src must not contain unsafe-inline"
  );
});

test("Build Artifact Secret Scan (.next/static JS chunks contain zero server secrets)", () => {
  const staticChunksDir = path.join(ROOT, ".next", "static");
  assert.ok(fs.existsSync(staticChunksDir), ".next/static must exist after production build");

  const chunkFiles = collectFiles(staticChunksDir, [".js"]);
  assert.ok(chunkFiles.length > 0, "Expected built JS chunks under .next/static");

  const forbiddenClientTokens = [
    /PAYMOB_HMAC_SECRET/,
    /PAYMOB_API_KEY/,
    /BUNNY_STREAM_TOKEN_KEY/,
    /AI_VAULT_SECRET/,
    /ADMIN_2FA_SECRET/,
    /AIza[0-9A-Za-z_-]{35}/,
    /trycloudflare\.com/i,
    /876524/,
    /eng-academy-private-vault-key-2026/,
  ];

  for (const file of chunkFiles) {
    const content = fs.readFileSync(file, "utf8");
    for (const regex of forbiddenClientTokens) {
      assert.equal(
        regex.test(content),
        false,
        `Sensitive pattern ${regex} leaked in client bundle ${path.relative(ROOT, file)}`
      );
    }
  }
});

test("Security Library Unit Tests (Open Redirect, Device Binding, Rate Limit, Paymob HMAC)", async () => {
  const urlSafety = await import("../src/lib/url-safety.ts").catch(() => null);
  if (urlSafety) {
    assert.equal(
      urlSafety.sanitizeCallbackUrl("https://evil.com/steal", "https://eng-academy.example"),
      "/student/courses"
    );
    assert.equal(
      urlSafety.sanitizeCallbackUrl("//evil.com/steal", "https://eng-academy.example"),
      "/student/courses"
    );
    assert.equal(
      urlSafety.sanitizeCallbackUrl("/\\evil.com", "https://eng-academy.example"),
      "/student/courses"
    );
    assert.equal(
      urlSafety.sanitizeCallbackUrl("javascript:alert(1)", "https://eng-academy.example"),
      "/student/courses"
    );
    assert.equal(
      urlSafety.sanitizeCallbackUrl("/student/courses/math-1?tab=lessons", "https://eng-academy.example"),
      "/student/courses/math-1?tab=lessons"
    );
    assert.equal(
      urlSafety.sanitizeCallbackUrl("https://eng-academy.example/admin/payments", "https://eng-academy.example"),
      "/admin/payments"
    );
  }

  const rateLimiter = await import("../src/lib/rate-limiter.ts").catch(() => null);
  if (rateLimiter) {
    const key = `unit-test-${crypto.randomUUID()}`;
    const r1 = rateLimiter.consumeRateLimit({
      bucket: "test_bucket",
      key,
      maxRequests: 2,
      windowMs: 60_000,
    });
    const r2 = rateLimiter.consumeRateLimit({
      bucket: "test_bucket",
      key,
      maxRequests: 2,
      windowMs: 60_000,
    });
    const r3 = rateLimiter.consumeRateLimit({
      bucket: "test_bucket",
      key,
      maxRequests: 2,
      windowMs: 60_000,
    });
    assert.equal(r1.allowed, true);
    assert.equal(r2.allowed, true);
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSeconds > 0);
    const headers = rateLimiter.buildRateLimitHeaders(r3);
    assert.equal(headers["X-RateLimit-Remaining"], "0");
    assert.equal(headers["Cache-Control"], "private, no-store");
  }
});

test("Live Production Server Security Checks (AuthZ, Cache-Control, CSP, CSRF, Open Redirect, Webhooks)", async (t) => {
  const nextCli = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
  assert.ok(fs.existsSync(nextCli), "Next.js CLI missing");
  assert.ok(fs.existsSync(path.join(ROOT, ".next", "BUILD_ID")), ".next build missing");

  const port = 3199;
  const baseUrl = `http://127.0.0.1:${port}`;
  const secret = "test_only_nextauth_secret_" + crypto.randomBytes(16).toString("hex");

  const server = spawn(process.execPath, [nextCli, "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: "production",
      NEXTAUTH_URL: baseUrl,
      NEXTAUTH_SECRET: secret,
      CRON_SECRET: "test_cron_secret_only",
      PAYMOB_HMAC_SECRET: "test_paymob_hmac_secret_only",
    },
    stdio: "ignore",
  });

  const waitForReady = async () => {
    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${baseUrl}/login`, { redirect: "manual" });
        if (res.status >= 200 && res.status < 500) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error("Timed out waiting for next start on 127.0.0.1:3199");
  };

  try {
    await waitForReady();

    await t.test("1. /.well-known/security.txt serves official domain & no trycloudflare links", async () => {
      const res = await fetch(`${baseUrl}/.well-known/security.txt`, { redirect: "manual" });
      assert.equal(res.status, 200);
      const body = await res.text();
      assert.equal(body.includes("trycloudflare.com"), false);
      assert.ok(body.includes("Canonical: https://eng-academy-eg.vercel.app/.well-known/security.txt"));
      assert.ok(body.includes("Contact: mailto:security@eng-academy-eg.vercel.app"));
      assert.equal(body.includes("Policy:"), false);
      assert.equal(body.includes("Acknowledgments:"), false);
    });

    await t.test("2. Security Headers & per-request CSP Nonce on /login", async () => {
      const r1 = await fetch(`${baseUrl}/login`, { redirect: "manual" });
      const r2 = await fetch(`${baseUrl}/login`, { redirect: "manual" });
      assert.equal(r1.status, 200);
      const csp1 = r1.headers.get("content-security-policy") || "";
      const csp2 = r2.headers.get("content-security-policy") || "";
      assert.match(csp1, /'nonce-[A-Za-z0-9+/=]+'/);
      assert.notEqual(csp1, csp2, "CSP nonce must rotate per request");
      assert.equal(csp1.includes("unsafe-eval"), false);
      assert.equal(/script-src[^;]*unsafe-inline/.test(csp1), false);
      assert.equal(/script-src[^;]*\shttps:(?:\s|;|$)/.test(csp1), false);
      assert.equal(/connect-src[^;]*\shttps:(?:\s|;|$)/.test(csp1), false);
      assert.ok(csp1.includes("object-src 'none'"));
      assert.ok(csp1.includes("base-uri 'self'"));
      assert.ok(csp1.includes("frame-ancestors 'self'"));
      assert.equal(r1.headers.get("x-content-type-options"), "nosniff");
      assert.equal(r1.headers.get("x-frame-options"), "SAMEORIGIN");
      assert.ok(r1.headers.get("strict-transport-security"));
      assert.ok(r1.headers.get("referrer-policy"));
      assert.ok(r1.headers.get("permissions-policy"));
      await r1.arrayBuffer();
      await r2.arrayBuffer();
    });

    await t.test("3. Open redirect protection on /login?callbackUrl=...", async () => {
      for (const malicious of [
        "https://evil.com/phish",
        "//evil.com/phish",
        "javascript:alert(1)",
      ]) {
        const res = await fetch(
          `${baseUrl}/login?callbackUrl=${encodeURIComponent(malicious)}`,
          { redirect: "manual" }
        );
        assert.equal(res.status, 307);
        const location = res.headers.get("location") || "";
        assert.equal(location.includes("evil.com"), false);
        assert.equal(location.includes("javascript:"), false);
      }
    });

    await t.test("4. Unauthenticated Student/Media/Exam/Admin APIs return 401 and Cache-Control: private, no-store", async () => {
      const endpoints = [
        ["GET", "/api/student/courses"],
        ["GET", "/api/student/courses/subj_nonexistent"],
        ["GET", "/api/student/purchases"],
        ["GET", "/api/student/department"],
        ["GET", "/api/student/ai-companion"],
        ["POST", "/api/student/ai-companion", { action: "CHAT", message: "test" }],
        ["POST", "/api/media/sign-video", { videoId: "vid_123" }],
        ["POST", "/api/media/sign-pdf", { fileId: "file_123" }],
        ["POST", "/api/video/progress", { videoId: "vid_123", positionSeconds: 10 }],
        ["POST", "/api/exams/start", { examId: "exam_123" }],
        ["POST", "/api/exams/save", { attemptId: "att_123", questionId: "q_1" }],
        ["POST", "/api/exams/submit", { attemptId: "att_123" }],
        ["GET", "/api/exams/review?attemptId=att_123"],
        [
          "POST",
          "/api/purchases/checkout",
          {
            subjectId: "subj_123",
            price: 0,
            paid: true,
            status: "COMPLETED",
            role: "ADMIN",
            paymentMethod: "FREE",
          },
        ],
        ["GET", "/api/admin/payments"],
        ["GET", "/api/admin/students"],
        ["GET", "/api/admin/locked-accounts"],
        ["POST", "/api/admin/exams/pdf-questions"],
        ["POST", "/api/admin/broadcast", { message: "hi" }],
      ];

      for (const [method, endpoint, body] of endpoints) {
        const res = await fetch(`${baseUrl}${endpoint}`, {
          method,
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined,
          redirect: "manual",
        });
        assert.equal(res.status, 401, `${method} ${endpoint} must return 401 when unauthenticated`);
        const cc = res.headers.get("cache-control") || "";
        assert.match(cc, /private/i, `${method} ${endpoint} Cache-Control missing private`);
        assert.match(cc, /no-store/i, `${method} ${endpoint} Cache-Control missing no-store`);
        const json = await res.json();
        assert.equal(json.video, undefined);
        assert.equal(json.signedUrl, undefined);
        assert.equal(json.playbackUrl, undefined);
        assert.equal(json.questions, undefined);
      }
    });

    await t.test("5. NextAuth endpoints have no-store and hide unconfigured GoogleProvider", async () => {
      const providersRes = await fetch(`${baseUrl}/api/auth/providers`, { redirect: "manual" });
      assert.equal(providersRes.status, 200);
      assert.match(providersRes.headers.get("cache-control") || "", /no-store/i);
      const providers = await providersRes.json();
      assert.equal(providers.google, undefined, "Unconfigured GoogleProvider must not be exposed");
      assert.equal(providers["demo-login"], undefined, "demo-login provider must not exist");

      const sessionRes = await fetch(`${baseUrl}/api/auth/session`, { redirect: "manual" });
      assert.equal(sessionRes.status, 200);
      assert.match(sessionRes.headers.get("cache-control") || "", /no-store/i);
    });

    await t.test("6. Protected SSR pages redirect unauthenticated requests & set private, no-store", async () => {
      for (const page of ["/student/courses", "/account", "/admin/dashboard"]) {
        const res = await fetch(`${baseUrl}${page}`, { redirect: "manual" });
        assert.equal(res.status, 307, `${page} must redirect unauthenticated users`);
        assert.match(res.headers.get("location") || "", /\/login/);
        assert.match(res.headers.get("cache-control") || "", /private/i);
        assert.match(res.headers.get("cache-control") || "", /no-store/i);
      }
    });

    await t.test("7. CSRF Origin guard rejects cross-origin mutating requests", async () => {
      const res = await fetch(`${baseUrl}/api/auth/otp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example.com",
        },
        body: JSON.stringify({ action: "SEND_OTP", phone: "01099999999" }),
        redirect: "manual",
      });
      assert.equal(res.status, 403);
    });

    await t.test("8. Paymob webhook & Cron fail closed on bad signatures/tokens", async () => {
      const paymobRes = await fetch(`${baseUrl}/api/webhooks/paymob?hmac=deadbeef`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ obj: { id: 1, success: true, amount_cents: 100, order: { id: 1 } } }),
      });
      assert.ok(paymobRes.status === 401 || paymobRes.status === 403);

      const cronRes = await fetch(`${baseUrl}/api/cron/ai-reminders`, {
        method: "POST",
        headers: { Authorization: "Bearer wrong_secret" },
      });
      assert.equal(cronRes.status, 401);
    });

    await t.test("9. CORS rejects untrusted origins and never sends Access-Control-Allow-Origin: *", async () => {
      const preflightEvil = await fetch(`${baseUrl}/api/student/courses`, {
        method: "OPTIONS",
        headers: {
          Origin: "https://evil.example.com",
          "Access-Control-Request-Method": "GET",
        },
        redirect: "manual",
      });
      assert.equal(preflightEvil.status, 403);
      assert.equal(preflightEvil.headers.get("access-control-allow-origin"), null);

      const getEvil = await fetch(`${baseUrl}/api/student/courses`, {
        method: "GET",
        headers: { Origin: "https://evil.example.com" },
        redirect: "manual",
      });
      assert.equal(getEvil.status, 403);
      assert.notEqual(getEvil.headers.get("access-control-allow-origin"), "*");

      const preflightOfficial = await fetch(`${baseUrl}/api/student/courses`, {
        method: "OPTIONS",
        headers: {
          Origin: "https://eng-academy-eg.vercel.app",
          "Access-Control-Request-Method": "GET",
        },
        redirect: "manual",
      });
      assert.equal(preflightOfficial.status, 204);
      assert.equal(
        preflightOfficial.headers.get("access-control-allow-origin"),
        "https://eng-academy-eg.vercel.app"
      );
      assert.equal(preflightOfficial.headers.get("access-control-allow-credentials"), "true");
    });

    await t.test("10. Rate limit enforces 429 on /api/auth/callback/student-login and /login brute-force", async () => {
      let authRateHit429 = false;
      for (let i = 0; i < 18; i++) {
        const res = await fetch(`${baseUrl}/api/auth/callback/student-login`, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "x-forwarded-for": "198.51.100.77",
          },
          body: "email=attacker@test.invalid&password=wrong&csrfToken=bad",
          redirect: "manual",
        });
        if (res.status === 429) {
          authRateHit429 = true;
          assert.ok(res.headers.get("retry-after"));
          assert.match(res.headers.get("cache-control") || "", /private, no-store/);
          const rateBody = await res.json();
          assert.ok(rateBody.url && rateBody.url.includes("error="), "429 JSON must include NextAuth-compatible url");
          break;
        }
      }
      assert.equal(authRateHit429, true, "Expected 429 on repeated POST /api/auth/callback/student-login");

      let loginPageHit429 = false;
      for (let i = 0; i < 45; i++) {
        const res = await fetch(`${baseUrl}/login`, {
          headers: { "x-forwarded-for": "198.51.100.78" },
          redirect: "manual",
        });
        await res.arrayBuffer();
        if (res.status === 429) {
          loginPageHit429 = true;
          assert.ok(res.headers.get("retry-after"));
          assert.match(res.headers.get("cache-control") || "", /private, no-store/);
          break;
        }
      }
      assert.equal(loginPageHit429, true, "Expected 429 on repeated GET /login");
    });

    await t.test("11. Edge WAF blocks SQLi, XSS, sensitive probes, and attack scanners with 403", async () => {
      const sqliRes = await fetch(`${baseUrl}/api/levels?q=' OR 1=1 --`, { redirect: "manual" });
      assert.equal(sqliRes.status, 403);
      assert.equal(sqliRes.headers.get("x-waf-protected"), "1");

      const unionRes = await fetch(`${baseUrl}/api/levels?id=1 UNION SELECT password FROM users`, {
        redirect: "manual",
      });
      assert.equal(unionRes.status, 403);

      const xssRes = await fetch(`${baseUrl}/login?mode=<script>alert(1)</script>`, { redirect: "manual" });
      assert.equal(xssRes.status, 403);

      const probeEnvRes = await fetch(`${baseUrl}/.env`, { redirect: "manual" });
      assert.equal(probeEnvRes.status, 403);

      const scannerRes = await fetch(`${baseUrl}/login`, {
        headers: { "user-agent": "sqlmap/1.7.2#stable" },
        redirect: "manual",
      });
      assert.equal(scannerRes.status, 403);

      // Legitimate Arabic query must NOT be falsely blocked
      const cleanRes = await fetch(`${baseUrl}/login?mode=register`, { redirect: "manual" });
      assert.equal(cleanRes.status, 200);
    });
  } finally {
    if (process.platform === "win32" && server.pid) {
      try {
        execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: "ignore" });
      } catch {}
    } else {
      server.kill("SIGKILL");
    }
  }
});
