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
      <body className="min-h-screen bg-[#0b0c10] text-[#f5f5f7] flex items-center justify-center p-4 font-sans">
        <div className="max-w-md w-full bg-[#15171e] border border-white/[0.08] rounded-3xl p-6 text-center shadow-2xl space-y-4">
          <h2 className="text-lg font-bold text-[#FF6961]">
            تعذر تحميل المنصة بسبب انقطاع أو خطأ في الاتصال
          </h2>
          <p className="text-sm text-[#8e8e93] leading-relaxed">
            يرجى التحقق من اتصال الإنترنت ثم الضغط على الزر أدناه لإعادة المحاولة.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <button
              type="button"
              onClick={() => reset()}
              className="py-2.5 px-5 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl text-xs font-semibold"
            >
              إعادة المحاولة
            </button>
            <a
              href=""
              className="py-2.5 px-5 bg-[#242731] hover:bg-[#2e323f] text-[#e5e5ea] rounded-xl text-xs font-semibold"
            >
              تحديث الصفحة
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
