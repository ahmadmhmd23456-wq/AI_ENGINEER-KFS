"use client";

import React from "react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen bg-[#070b14] text-white flex items-center justify-center p-4 font-sans">
        <div className="max-w-md w-full bg-slate-900 border border-rose-500/40 rounded-3xl p-6 text-center shadow-2xl space-y-4">
          <h2 className="text-lg font-bold text-rose-300">
            تعذر تحميل المنصة بسبب انقطاع أو خطأ في الاتصال
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            يرجى التحقق من اتصال الإنترنت ثم الضغط على الزر أدناه لإعادة المحاولة.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <button
              type="button"
              onClick={() => reset()}
              className="py-2.5 px-5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold"
            >
              إعادة المحاولة
            </button>
            <a
              href=""
              className="py-2.5 px-5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold"
            >
              تحديث الصفحة
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
