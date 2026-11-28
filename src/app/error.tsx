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
    <div className="min-h-screen bg-[#070b14] text-white flex items-center justify-center p-4" dir="rtl">
      <div className="max-w-md w-full bg-slate-900 border border-rose-500/35 rounded-3xl p-6 sm:p-8 text-center shadow-2xl space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7" />
        </div>

        <h2 className="text-lg font-bold text-white">
          {isChunkOrNetworkError
            ? "تعذر تحميل ملفات الصفحة بسبب ضعف الإنترنت"
            : "حدث خطأ غير متوقع أثناء تحميل الصفحة"}
        </h2>

        <p className="text-xs text-slate-300 leading-relaxed">
          {isChunkOrNetworkError
            ? "انقطع الاتصال مؤقتاً قبل اكتمال تنزيل ملفات الموقع. تأكد من استقرار باقة الإنترنت ثم اضغط إعادة التحميل."
            : "نعتذر عن هذا العطل المؤقت. يمكنك إعادة المحاولة أو تحديث الصفحة للعودة للعمل بشكل طبيعي."}
        </p>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="flex-1 py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <RefreshCw className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </button>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex-1 py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition"
          >
            تحديث الصفحة بالكامل
          </button>
        </div>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-white pt-1"
        >
          <Home className="w-3.5 h-3.5" />
          <span>العودة إلى الصفحة الرئيسية</span>
        </Link>
      </div>
    </div>
  );
}
