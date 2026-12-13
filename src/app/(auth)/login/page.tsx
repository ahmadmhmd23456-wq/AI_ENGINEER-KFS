"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  BookOpen,
  GraduationCap,
  CheckCircle2,
  Lock,
  ArrowLeft,
  Smartphone,
  UserCheck,
  UserPlus,
  LogIn,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import { getDeviceFingerprint, DeviceInfo } from "@/lib/fingerprint";
import { playCyberHover, playCyberClick, playSuccessChime, playTargetLock } from "@/lib/sound";
import { sanitizeCallbackUrl } from "@/lib/url-safety";

const DEPARTMENT_OPTIONS = [
  { id: "AI", name: "هندسة الذكاء الاصطناعي" },
  { id: "MECHATRONICS", name: "هندسة الميكاترونكس" },
  { id: "ARCHITECTURE", name: "الهندسة المعمارية" },
  { id: "CIVIL", name: "الهندسة المدنية" },
];

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const errorParam = searchParams.get("error");
  const modeParam = searchParams.get("mode");

  const [mode, setMode] = useState<"LOGIN" | "REGISTER">(() =>
    modeParam?.toUpperCase() === "REGISTER" ? "REGISTER" : "LOGIN"
  );
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [levelsLoadError, setLevelsLoadError] = useState(false);
  const statusBannerRef = useRef<HTMLDivElement | null>(null);

  // حقول التسجيل الجديد
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [academicLevelId, setAcademicLevelId] = useState("");
  const [department, setDepartment] = useState("");
  const [phoneType, setPhoneType] = useState("");
  const [levels, setLevels] = useState<any[]>([]);

  const selectedLevel = levels.find((lvl) => lvl.id === academicLevelId);
  const isPrepLevel = Boolean(
    selectedLevel &&
      (selectedLevel.slug === "prep" ||
        (typeof selectedLevel.name === "string" && selectedLevel.name.includes("إعدادي")))
  );
  const availableDepartmentSubjects: any[] =
    !isPrepLevel && department && Array.isArray(selectedLevel?.subjects)
      ? selectedLevel.subjects.filter(
          (sub: any) => sub.department === department || sub.department === "GENERAL"
        )
      : [];
  const selectedDepartmentMeta = DEPARTMENT_OPTIONS.find((d) => d.id === department);

  // حقول تسجيل الدخول
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [rememberCredentials, setRememberCredentials] = useState(true);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [is2FaRequired, setIs2FaRequired] = useState(false);
  const [isDeviceChallengeRequired, setIsDeviceChallengeRequired] = useState(false);
  const [deviceChallengeCode, setDeviceChallengeCode] = useState("");
  const [deviceChallengeSent, setDeviceChallengeSent] = useState(false);
  const [isChallengeLoading, setIsChallengeLoading] = useState(false);

  const persistCredentialsForBrowser = async (identifier: string, secret: string) => {
    if (typeof window === "undefined") return;
    const cleanId = identifier.trim();
    if (!rememberCredentials) {
      localStorage.setItem("eng_remember_login_pref", "0");
      localStorage.removeItem("eng_saved_login_identifier");
      return;
    }

    localStorage.setItem("eng_remember_login_pref", "1");
    if (cleanId) {
      localStorage.setItem("eng_saved_login_identifier", cleanId);
    }

    // إشعار مدير كلمات المرور في المتصفح (Chrome / Edge / Android) لحفظ الرقم وكلمة المرور بأمان
    if (
      cleanId &&
      secret &&
      "PasswordCredential" in window &&
      navigator.credentials &&
      typeof navigator.credentials.store === "function"
    ) {
      try {
        const CredCtor = (window as any).PasswordCredential;
        const cred = new CredCtor({
          id: cleanId,
          name: cleanId,
          password: secret,
        });
        await navigator.credentials.store(cred);
      } catch {}
    }
  };

  useEffect(() => {
    // استرجاع الرقم/البريد المحفوظ وخيار تذكر البيانات من المتصفح
    if (typeof window !== "undefined") {
      const pref = localStorage.getItem("eng_remember_login_pref");
      const shouldRemember = pref !== "0";
      setRememberCredentials(shouldRemember);
      if (shouldRemember) {
        const savedIdentifier = localStorage.getItem("eng_saved_login_identifier");
        if (savedIdentifier) {
          setLoginIdentifier((prev) => prev || savedIdentifier);
        }
        if (
          navigator.credentials &&
          typeof navigator.credentials.get === "function"
        ) {
          navigator.credentials
            .get({ password: true, mediation: "silent" } as any)
            .then((cred: any) => {
              if (cred && cred.type === "password") {
                if (cred.id) setLoginIdentifier((prev) => prev || cred.id);
                if (cred.password) setLoginPassword((prev) => prev || cred.password);
              }
            })
            .catch(() => {});
        }
      }
    }
  }, []);

  const loadAcademicLevels = () => {
    setLevelsLoadError(false);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    fetch("/api/levels", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("LEVELS_LOAD_FAILED");
        return res.json();
      })
      .then((data) => {
        if (Array.isArray(data)) {
          setLevels(data);
          if (data.length > 0) {
            setAcademicLevelId((prev) => prev || data[0].id);
          }
        }
      })
      .catch((err) => {
        if (err?.name === "AbortError" || controller.signal.aborted) return;
        setLevelsLoadError(true);
      })
      .finally(() => clearTimeout(timeoutId));
    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  };

  useEffect(() => {
    if (modeParam?.toUpperCase() === "REGISTER") {
      setMode("REGISTER");
    } else if (modeParam?.toUpperCase() === "LOGIN") {
      setMode("LOGIN");
    }
  }, [modeParam]);

  useEffect(() => {
    // 1. توليد بصمة الجهاز وكشف نوع وموديل الهاتف تلقائياً
    getDeviceFingerprint().then((info) => {
      setDeviceInfo(info);
      setPhoneType((prev) => prev || info.deviceModel);
    });

    // 2. تحميل الدفعات الأكاديمية لمرة واحدة عند فتح الصفحة
    const cancelLevels = loadAcademicLevels();
    return cancelLevels;
  }, []);

  useEffect(() => {
    if (errorParam === "ACCOUNT_LOCKED") {
      window.location.href = "/locked";
    } else if (errorParam) {
      if (errorParam === "CredentialsSignin") {
        setErrorMessage("بيانات تسجيل الدخول غير صحيحة. يرجى التحقق والمحاولة مجدداً.");
      } else if (errorParam === "SessionRequired") {
        setErrorMessage("يرجى تسجيل الدخول للمتابعة.");
      } else {
        setErrorMessage("فشل تسجيل الدخول أو تم رفض الجلسة.");
      }
    }
  }, [errorParam]);

  useEffect(() => {
    if (errorMessage) {
      statusBannerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [errorMessage]);

  const switchAuthMode = (nextMode: "LOGIN" | "REGISTER") => {
    playCyberClick();
    setMode(nextMode);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  // إرسال طلب تسجيل حساب جديد
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    let activeDeviceInfo = deviceInfo;
    if (!activeDeviceInfo) {
      activeDeviceInfo = await getDeviceFingerprint();
      setDeviceInfo(activeDeviceInfo);
      setPhoneType((prev) => prev || activeDeviceInfo!.deviceModel);
    }

    if (!academicLevelId) {
      setErrorMessage("يرجى اختيار الفرقة / الدفعة الدراسية أو إعادة تحميل القائمة.");
      setIsLoading(false);
      return;
    }

    if (password.length < 8) {
      setErrorMessage("كلمة المرور يجب ألا تقل عن 8 أحرف أو أرقام.");
      playTargetLock();
      setIsLoading(false);
      return;
    }

    if (!isPrepLevel && !department) {
      setErrorMessage("يرجى اختيار القسم الهندسي الخاص بك أولاً.");
      playTargetLock();
      setIsLoading(false);
      return;
    }

    const finalDepartment = isPrepLevel ? "GENERAL" : department;

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone,
          password,
          academicLevelId,
          department: finalDepartment,
          phoneType: phoneType || activeDeviceInfo.deviceModel,
          deviceFingerprint: activeDeviceInfo.fingerprint,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "فشل تسجيل الحساب");
        playTargetLock();
        setIsLoading(false);
        return;
      }

      if (typeof window !== "undefined") {
        localStorage.setItem("student_selected_dept", finalDepartment);
      }

      playSuccessChime();
      setSuccessMessage("تم إنشاء الحساب بنجاح! جاري تسجيل دخولك تلقائياً...");

      // تسجيل الدخول الفوري بالجلسة الجديدة
      const loginRes = await signIn("student-login", {
        email,
        password,
        deviceFingerprint: activeDeviceInfo.fingerprint,
        phoneType: phoneType || activeDeviceInfo.deviceModel,
        redirect: false,
      });

      if (loginRes?.ok) {
        await persistCredentialsForBrowser(phone || email, password);
        window.location.href = "/student/courses";
      } else {
        setMode("LOGIN");
        setLoginIdentifier(email);
        setSuccessMessage("تم إنشاء الحساب بنجاح! أدخل كلمة المرور لتسجيل الدخول فوراً.");
        setIsLoading(false);
      }
    } catch {
      setErrorMessage("حدث خطأ في الاتصال بالخادم");
      setIsLoading(false);
    }
  };

  // إرسال طلب تسجيل الدخول المباشر
  const handleStudentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    let activeDeviceInfo = deviceInfo;
    if (!activeDeviceInfo) {
      activeDeviceInfo = await getDeviceFingerprint();
      setDeviceInfo(activeDeviceInfo);
      setPhoneType((prev) => prev || activeDeviceInfo!.deviceModel);
    }

    try {
      const signInPayload: Record<string, any> = {
        email: loginIdentifier.trim(),
        password: loginPassword,
        deviceFingerprint: activeDeviceInfo.fingerprint,
        phoneType: phoneType || activeDeviceInfo.deviceModel,
        redirect: false,
      };
      if (is2FaRequired && twoFactorCode.trim()) {
        signInPayload.twoFactorCode = twoFactorCode.trim();
      }

      const res = await signIn("student-login", signInPayload);

      if (res?.error) {
        if (res.error.includes("ACCOUNT_LOCKED")) {
          window.location.href = "/locked";
          return;
        }
        if (res.error.includes("DEVICE_CHALLENGE_REQUIRED")) {
          setIsDeviceChallengeRequired(true);
          setErrorMessage(
            "تم اكتشاف تسجيل دخول من جهاز جديد. يرجى تأكيد الجهاز برمز التحقق المرسل لهاتفك أو التواصل مع الإدارة للمراجعة."
          );
          playTargetLock();
          setIsLoading(false);
          return;
        }
        if (res.error.includes("ADMIN_2FA_REQUIRED")) {
          setIs2FaRequired(true);
          setErrorMessage("هذا الحساب محمي بالمصادقة الثنائية (2FA). يرجى إدخال رمز التحقق المخصص للمتابعة.");
          setIsLoading(false);
          return;
        }
        setErrorMessage(res.error || "بيانات تسجيل الدخول غير صحيحة.");
        playTargetLock();
        setIsLoading(false);
        return;
      }

      if (!res?.ok) {
        setErrorMessage(
          res?.status === 429
            ? "تم تجاوز الحد المسموح لمحاولات تسجيل الدخول مؤقتاً. يرجى الانتظار قليلاً ثم المحاولة."
            : "تعذر إتمام تسجيل الدخول حالياً. يرجى تحديث الصفحة والمحاولة مجدداً."
        );
        playTargetLock();
        setIsLoading(false);
        return;
      }

      playSuccessChime();
      await persistCredentialsForBrowser(loginIdentifier, loginPassword);

      // التوجيه الذكي حسب الدور (أدمن أو طالب) وحسب الـ callbackUrl الآمن فقط
      const rawCallbackUrl = searchParams.get("callbackUrl");
      const currentOrigin = typeof window !== "undefined" ? window.location.origin : undefined;
      try {
        const sessionRes = await fetch("/api/auth/session");
        const sessionData = await sessionRes.json();
        if (sessionData?.user?.role === "ADMIN") {
          window.location.href = sanitizeCallbackUrl(
            rawCallbackUrl,
            currentOrigin,
            "/admin/dashboard"
          );
          return;
        }
      } catch {}

      window.location.href = sanitizeCallbackUrl(
        rawCallbackUrl,
        currentOrigin,
        "/student/courses"
      );
    } catch {
      setErrorMessage("حدث خطأ غير متوقع أثناء تسجيل الدخول");
      setIsLoading(false);
    }
  };

  const handleSendDeviceChallengeOtp = async () => {
    if (!deviceInfo) return;
    setIsChallengeLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await fetch("/api/auth/device-challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_CHALLENGE_OTP",
          identifier: loginIdentifier,
          password: loginPassword,
          deviceFingerprint: deviceInfo.fingerprint,
          phoneType: phoneType || deviceInfo.deviceModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "تعذر إرسال رمز تأكيد الجهاز");
      } else {
        setDeviceChallengeSent(true);
        setSuccessMessage(data.message || "تم إرسال رمز التحقق بنجاح.");
      }
    } catch {
      setErrorMessage("تعذر الاتصال بالخادم لإرسال رمز التحقق");
    } finally {
      setIsChallengeLoading(false);
    }
  };

  const handleVerifyDeviceChallenge = async () => {
    if (!deviceInfo) return;
    setIsChallengeLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await fetch("/api/auth/device-challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "VERIFY_DEVICE_CHALLENGE",
          identifier: loginIdentifier,
          password: loginPassword,
          code: deviceChallengeCode,
          deviceFingerprint: deviceInfo.fingerprint,
          phoneType: phoneType || deviceInfo.deviceModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "رمز التحقق غير صحيح");
        setIsChallengeLoading(false);
        return;
      }

      const loginRes = await signIn("student-login", {
        email: loginIdentifier,
        password: loginPassword,
        deviceFingerprint: deviceInfo.fingerprint,
        phoneType: phoneType || deviceInfo.deviceModel,
        redirect: false,
      });

      if (loginRes?.ok) {
        playSuccessChime();
        await persistCredentialsForBrowser(loginIdentifier, loginPassword);
        const rawCallbackUrl = searchParams.get("callbackUrl");
        const currentOrigin = typeof window !== "undefined" ? window.location.origin : undefined;
        window.location.href = sanitizeCallbackUrl(
          rawCallbackUrl,
          currentOrigin,
          "/student/courses"
        );
      } else {
        setIsDeviceChallengeRequired(false);
        setSuccessMessage("تم اعتماد جهازك الجديد بنجاح. يمكنك الآن تسجيل الدخول.");
        setIsChallengeLoading(false);
      }
    } catch {
      setErrorMessage("حدث خطأ أثناء التحقق من الجهاز");
      setIsChallengeLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0c10] text-[#f5f5f7] flex flex-col justify-between p-4 sm:p-6" dir="rtl">
      {/* رأس الصفحة */}
      <header className="max-w-4xl w-full mx-auto flex items-center justify-between py-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0A84FF] flex items-center justify-center text-white">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#f5f5f7]">أكاديمية هندسة</h1>
            <p className="text-xs text-zinc-400">بوابة الدخول والتسجيل الموحدة</p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium text-[#30D158] bg-[#30D158]/10 border border-[#30D158]/20 px-3 py-1.5 rounded-full">
          <ShieldCheck className="w-4 h-4" />
          <span>حساب محمي وآمن</span>
        </div>
      </header>

      {/* المحتوى الرئيسي */}
      <main className="max-w-lg w-full mx-auto my-auto py-6">
        <div className="bg-[#15171e] border border-white/[0.08] rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
          {/* أزرار التبديل بين تسجيل الدخول وإنشاء الحساب */}
          <div className="bg-[#101218] p-1 rounded-2xl border border-white/[0.07] flex items-center gap-1 mb-6">
            <button
              type="button"
              onClick={() => switchAuthMode("LOGIN")}
              onMouseEnter={playCyberHover}
              className={`flex-1 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
                mode === "LOGIN"
                  ? "bg-[#242832] text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <LogIn className="w-4 h-4" />
              <span>تسجيل الدخول</span>
            </button>

            <button
              type="button"
              onClick={() => switchAuthMode("REGISTER")}
              onMouseEnter={playCyberHover}
              className={`flex-1 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
                mode === "REGISTER"
                  ? "bg-[#242832] text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>إنشاء حساب جديد</span>
            </button>
          </div>

          {/* تنبيه الأخطاء أو النجاح */}
          <div ref={statusBannerRef} />
          {errorMessage && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMessage}</span>
              </div>
              {mode === "REGISTER" && errorMessage.includes("مسجل بالفعل") && (
                <button
                  type="button"
                  onClick={() => {
                    playCyberClick();
                    setMode("LOGIN");
                    if (email) setLoginIdentifier(email);
                    else if (phone) setLoginIdentifier(phone);
                    setErrorMessage(null);
                  }}
                  className="text-xs text-blue-400 hover:text-blue-300 font-bold underline text-right transition-colors"
                >
                  اضغط هنا لتسجيل الدخول مباشرة بهذا الحساب ←
                </button>
              )}
              {mode === "LOGIN" && errorMessage.includes("غير صحيحة") && (
                <div className="flex flex-col gap-1.5 pt-1 border-t border-red-500/20">
                  <a
                    href="https://wa.me/201065375309?text=%D8%A7%D9%84%D8%B3%D9%84%D8%A7%D9%85%20%D8%B9%D9%84%D9%8A%D9%83%D9%85%20%D9%85%2F%D8%A3%D8%AD%D9%85%D8%AF%D8%8C%20%D9%86%D8%B3%D9%8A%D8%AA%20%D9%83%D9%84%D9%85%D8%A9%20%D8%A7%D9%84%D9%85%D8%B1%D9%88%D8%B1%20%D9%84%D8%AD%D8%B3%D8%A7%D8%A8%D9%8A%20%D8%B9%D9%84%D9%89%20%D9%85%D9%86%D8%B5%D8%A9%20%D9%87%D9%86%D8%AF%D8%B3%D8%A9"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-emerald-400 hover:text-emerald-300 font-bold underline text-right transition-colors"
                  >
                    لو نسيت كلمة السر تواصل مع م/احمد عبر الواتساب ←
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      playCyberClick();
                      setMode("REGISTER");
                      if (loginIdentifier.includes("@")) setEmail(loginIdentifier);
                      else if (loginIdentifier.startsWith("01")) setPhone(loginIdentifier);
                      setErrorMessage(null);
                    }}
                    className="text-xs text-blue-400 hover:text-blue-300 font-bold underline text-right transition-colors"
                  >
                    طالب جديد وتريد التسجيل؟ اضغط هنا لإنشاء حساب جديد ←
                  </button>
                </div>
              )}
            </div>
          )}

          {successMessage && (
            <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* 1. نموذج إنشاء حساب جديد */}
          {mode === "REGISTER" && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">الاسم ثلاثي أو رباعي</label>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: أحمد محمد علي"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  البريد الإلكتروني (الجيميل)
                  <span className="text-[10px] text-blue-400 mr-1.5 font-normal">
                    (سيتم حفظه وربطه بحسابك نهائياً)
                  </span>
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="example@gmail.com"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                  dir="ltr"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">رقم الهاتف (واتساب)</label>
                  <input
                    type="tel"
                    required
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01xxxxxxxxx"
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    كلمة المرور الجديدة
                    <span className="text-[10px] text-slate-400 mr-1.5 font-normal">(8 أحرف على الأقل)</span>
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="8 أحرف أو أرقام على الأقل"
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                    dir="ltr"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-300">الفرقة / الدفعة الدراسية</label>
                  {levelsLoadError && (
                    <button
                      type="button"
                      onClick={() => loadAcademicLevels()}
                      className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold underline"
                    >
                      إعادة تحميل الفرق
                    </button>
                  )}
                </div>
                <select
                  required
                  value={academicLevelId}
                  onChange={(e) => {
                    setAcademicLevelId(e.target.value);
                    setDepartment("");
                    setErrorMessage(null);
                  }}
                  className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {levels.length === 0 ? (
                    <option value="">جاري تحميل الفرق الدراسية...</option>
                  ) : (
                    levels.map((lvl) => (
                      <option key={lvl.id} value={lvl.id}>
                        {lvl.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {!isPrepLevel && selectedLevel && (
                <div className="space-y-2.5 animate-in fade-in duration-200">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      القسم الهندسي
                    </label>
                    <select
                      required
                      value={department}
                      onChange={(e) => {
                        setDepartment(e.target.value);
                        setErrorMessage(null);
                      }}
                      className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">-- اختر القسم الهندسي --</option>
                      {DEPARTMENT_OPTIONS.map((dept) => (
                        <option key={dept.id} value={dept.id}>
                          {dept.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {department && (
                    <div className="p-3 bg-slate-950/90 border border-indigo-500/30 rounded-xl space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                          <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                          <span>مواد {selectedDepartmentMeta?.name || "القسم"}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-[10px] font-bold text-indigo-300">
                          {availableDepartmentSubjects.length} مادة
                        </span>
                      </div>

                      {availableDepartmentSubjects.length > 0 ? (
                        <ul className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                          {availableDepartmentSubjects.map((sub: any, idx: number) => (
                            <li
                              key={sub.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-900/90 border border-slate-800/80 text-[11px]"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-5 h-5 rounded-md bg-blue-600/20 border border-blue-500/30 text-blue-300 flex items-center justify-center text-[10px] font-bold flex-shrink-0">
                                  {idx + 1}
                                </span>
                                <span className="text-slate-100 font-medium truncate">
                                  {sub.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                {sub.code && (
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {sub.code}
                                  </span>
                                )}
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300">
                                  {sub.term === "SECOND" ? "ترم ثاني" : "ترم أول"}
                                </span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          لا توجد مواد مضافة لهذا القسم في هذه الفرقة حالياً، وسيتم إضافتها قريباً.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="p-3 bg-blue-950/30 border border-blue-800/40 rounded-xl text-[11px] text-slate-300 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>
                  تسجيل حسابك يتيح لك الوصول الفوري للمحاضرات والشيتات وبنك الأسئلة والامتحانات التفاعلية.
                </span>
              </div>

              {errorMessage && (
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-[11px] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                onMouseEnter={playCyberHover}
                onClick={playCyberClick}
                className="w-full py-3.5 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50 active:scale-[0.98]"
              >
                <span>{isLoading ? "جاري إنشاء الحساب..." : "إنشاء الحساب وبدء التعلم"}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>

              <div className="text-center pt-3 border-t border-slate-800/80 mt-4">
                <p className="text-xs text-slate-400">
                  لديك حساب مسجل بالفعل؟{" "}
                  <button
                    type="button"
                    onClick={() => switchAuthMode("LOGIN")}
                    className="text-blue-400 hover:text-blue-300 font-bold underline transition-colors mr-1"
                  >
                    تسجيل الدخول مباشرة
                  </button>
                </p>
              </div>
            </form>
          )}

          {/* 2. نموذج تسجيل الدخول المباشر */}
          {mode === "LOGIN" && (
            <form
              method="post"
              autoComplete={rememberCredentials ? "on" : "off"}
              onSubmit={handleStudentLogin}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  البريد الإلكتروني (الجيميل) أو رقم الهاتف
                </label>
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  required
                  autoComplete={rememberCredentials ? "username" : "off"}
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="أدخل الجيميل أو رقم الهاتف المسجل"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                  dir="ltr"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-300"
                  >
                    كلمة المرور الحالية
                  </label>
                  <a
                    href="https://wa.me/201065375309?text=%D8%A7%D9%84%D8%B3%D9%84%D8%A7%D9%85%20%D8%B9%D9%84%D9%8A%D9%83%D9%85%20%D9%85%2F%D8%A3%D8%AD%D9%85%D8%AF%D8%8C%20%D9%86%D8%B3%D9%8A%D8%AA%20%D9%83%D9%84%D9%85%D8%A9%20%D8%A7%D9%84%D9%85%D8%B1%D9%88%D8%B1%20%D9%84%D8%AD%D8%B3%D8%A7%D8%A8%D9%8A%20%D8%B9%D9%84%D9%89%20%D9%85%D9%86%D8%B5%D8%A9%20%D9%87%D9%86%D8%AF%D8%B3%D8%A9"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-emerald-400 hover:text-emerald-300 transition-colors font-semibold hover:underline"
                  >
                    لو نسيت كلمة السر تواصل مع م/احمد
                  </a>
                </div>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  required
                  autoComplete={rememberCredentials ? "current-password" : "off"}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                  dir="ltr"
                />
              </div>

              {/* حقل المصادقة الثنائية 2FA إذا كان مطلوباً */}
              {is2FaRequired && (
                <div className="p-3.5 bg-amber-950/40 border border-amber-500/40 rounded-xl space-y-2 animate-fadeIn">
                  <label className="block text-xs font-bold text-amber-300">
                    رمز المصادقة الثنائية (2FA Code):
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="one-time-code"
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value)}
                    placeholder="أدخل رمز التحقق المكون من 6 أرقام"
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-amber-500/50 rounded-xl text-xs text-white font-mono text-center tracking-widest focus:outline-none focus:border-amber-400"
                    maxLength={8}
                    dir="ltr"
                  />
                  <p className="text-[10px] text-amber-400/80">
                    تم إرسال رمز التحقق إلى وسيلة المصادقة المعتمدة لحسابك.
                  </p>
                </div>
              )}

              {/* تحدي التحقق من الجهاز الجديد بدون قفل دائم للحساب */}
              {isDeviceChallengeRequired && (
                <div className="p-3.5 bg-blue-950/40 border border-blue-500/40 rounded-xl space-y-3 animate-fadeIn">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-300">
                      تأكيد الجهاز الجديد (Device Challenge)
                    </span>
                    <button
                      type="button"
                      disabled={isChallengeLoading}
                      onClick={handleSendDeviceChallengeOtp}
                      className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold transition disabled:opacity-50"
                    >
                      {deviceChallengeSent ? "إعادة إرسال الرمز" : "إرسال رمز على الهاتف"}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={deviceChallengeCode}
                      onChange={(e) => setDeviceChallengeCode(e.target.value)}
                      placeholder="رمز مكون من 6 أرقام"
                      maxLength={6}
                      dir="ltr"
                      className="flex-1 px-3 py-2 bg-slate-950 border border-blue-500/40 rounded-xl text-xs text-white font-mono text-center tracking-widest focus:outline-none focus:border-blue-400"
                    />
                    <button
                      type="button"
                      disabled={isChallengeLoading || deviceChallengeCode.trim().length !== 6}
                      onClick={handleVerifyDeviceChallenge}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition disabled:opacity-50"
                    >
                      تأكيد ودخول
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    حسابك غير محظور. يمكنك تأكيد هذا الجهاز بالرمز المرسل لهاتفك أو مراجعة الإدارة.
                  </p>
                </div>
              )}

              {/* خيار حفظ الرقم وكلمة المرور في المتصفح */}
              <label className="flex items-start gap-2.5 p-3 bg-slate-950/90 border border-slate-800 hover:border-slate-700 rounded-xl cursor-pointer transition-colors select-none">
                <input
                  type="checkbox"
                  checked={rememberCredentials}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRememberCredentials(checked);
                    if (typeof window !== "undefined") {
                      localStorage.setItem("eng_remember_login_pref", checked ? "1" : "0");
                      if (!checked) {
                        localStorage.removeItem("eng_saved_login_identifier");
                      }
                    }
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500 focus:ring-offset-0"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-200">
                    حفظ الرقم وكلمة المرور في المتصفح
                  </div>
                  <div className="text-[10px] text-slate-400">
                    يحتفظ برقمك/بريدك ويفعّل حفظ كلمة المرور في المتصفح لتسجيل الدخول مباشرة دون إعادة الكتابة.
                  </div>
                </div>
              </label>

              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-[11px] text-slate-400 flex items-start gap-2">
                <Lock className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
                <span>
                  تسجيل دخول آمن ومشفر لحماية حسابك ومحتوى محاضراتك التعليمية.
                </span>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                onMouseEnter={playCyberHover}
                onClick={playCyberClick}
                className="w-full py-3.5 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50 active:scale-[0.98]"
              >
                <span>{isLoading ? "جاري التحقق من بيانات الدخول..." : "تسجيل الدخول للمنصة"}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>

              <div className="text-center pt-3 border-t border-slate-800/80 mt-4">
                <p className="text-xs text-slate-400">
                  طالب جديد وتريد الانضمام للمنصة؟{" "}
                  <button
                    type="button"
                    onClick={() => switchAuthMode("REGISTER")}
                    className="text-blue-400 hover:text-blue-300 font-bold underline transition-colors mr-1"
                  >
                    إنشاء حساب جديد الآن
                  </button>
                </p>
              </div>
            </form>
          )}
        </div>
      </main>

      {/* التذييل */}
      <footer className="text-center text-xs text-slate-600 py-3">
        منصة هندسة التعليمية &copy; {new Date().getFullYear()} - جميع الحقوق محفوظة للمدرس
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0b0c10] flex flex-col items-center justify-center p-4 text-center text-[#8e8e93] font-cairo">
          <div className="w-8 h-8 border-2 border-[#0A84FF] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-xs">جاري تهيئة منصة هندسة التعليمية...</p>
          <div className="eng-slow-network-hint mt-5 max-w-xs rounded-2xl border border-white/[0.1] bg-[#15171e] p-4 text-center space-y-2.5">
            <p className="text-xs font-bold text-[#f5f5f7]">
              يستغرق التحميل وقتاً أطول من المعتاد
            </p>
            <p className="text-[11px] text-[#8e8e93] leading-relaxed">
              قد يكون اتصال الإنترنت ضعيفاً أو تعذر تنزيل ملفات الصفحة. تأكد من الاتصال ثم أعد التحميل.
            </p>
            <a
              href=""
              className="inline-block rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white"
            >
              إعادة تحميل الصفحة
            </a>
          </div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
