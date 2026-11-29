"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw, Home } from "lucide-react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("App Route Error:", error?.message || error);
  }, [error]);

  const isChunkOrNetworkError =
    /chunkloaderror|loading chunk|failed to fetch|networkerror|load failed/i.test(
      error?.message || ""
    );

  return (
    <div className="min-h-screen bg-[#0b0c10] text-[#f5f5f7] flex items-center justify-center p-4" dir="rtl">
      <div className="max-w-md w-full bg-[#15171e] border border-white/[0.08] rounded-3xl p-6 sm:p-8 text-center shadow-2xl space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-[#FF453A]/12 border border-[#FF453A]/25 text-[#FF6961] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7" />
        </div>

        <h2 className="text-lg font-bold text-[#f5f5f7]">
          {isChunkOrNetworkError
            ? "تعذر تحميل ملفات الصفحة بسبب ضعف الإنترنت"
            : "حدث خطأ غير متوقع أثناء تحميل الصفحة"}
        </h2>

        <p className="text-xs text-[#8e8e93] leading-relaxed">
          {isChunkOrNetworkError
            ? "انقطع الاتصال مؤقتاً قبل اكتمال تنزيل ملفات الموقع. تأكد من استقرار باقة الإنترنت ثم اضغط إعادة التحميل."
            : "نعتذر عن هذا العطل المؤقت. يمكنك إعادة المحاولة أو تحديث الصفحة للعودة للعمل بشكل طبيعي."}
        </p>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="flex-1 py-3 px-4 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition"
          >
            <RefreshCw className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </button>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex-1 py-3 px-4 bg-[#242731] hover:bg-[#2e323f] text-[#e5e5ea] rounded-xl text-xs font-semibold transition"
          >
            تحديث الصفحة بالكامل
          </button>
        </div>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[11px] text-[#8e8e93] hover:text-[#f5f5f7] pt-1"
        >
          <Home className="w-3.5 h-3.5" />
          <span>العودة إلى الصفحة الرئيسية</span>
        </Link>
      </div>
    </div>
  );
}
