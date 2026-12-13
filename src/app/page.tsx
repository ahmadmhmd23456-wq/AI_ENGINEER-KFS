"use client";

import React from "react";
import Link from "next/link";
import {
  GraduationCap,
  ShieldCheck,
  Video,
  FileQuestion,
  CreditCard,
  ArrowLeft,
  Sparkles,
  LogIn,
  UserPlus,
} from "lucide-react";
import {
  playCyberHover,
  playCyberClick,
} from "@/lib/sound";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#0b0c10] text-[#f5f5f7] selection:bg-[#0A84FF] selection:text-white flex flex-col justify-between" dir="rtl">
      {/* الشريط العلوي */}
      <header className="sticky top-0 z-30 bg-[#0b0c10]/80 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0A84FF] flex items-center justify-center text-white flex-shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#f5f5f7] tracking-tight truncate">أكاديمية هندسة</h1>
              <p className="hidden sm:block text-[11px] text-zinc-400">المنصة الرسمية لطلاب كلية الهندسة</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
            <Link
              href="/login?mode=register"
              onMouseEnter={playCyberHover}
              onClick={playCyberClick}
              className="px-3 py-2 sm:px-4 sm:py-2.5 bg-[#1d2028] hover:bg-[#272b36] text-zinc-100 border border-white/[0.08] rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98]"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#409CFF] flex-shrink-0" />
              <span>إنشاء حساب</span>
            </Link>

            <Link
              href="/login?mode=login"
              onMouseEnter={playCyberHover}
              onClick={playCyberClick}
              className="px-3 py-2 sm:px-5 sm:py-2.5 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98]"
            >
              <LogIn className="w-3.5 h-3.5 flex-shrink-0" />
              <span>تسجيل الدخول</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 flex items-center">
        <section className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center w-full">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#15171e] border border-white/[0.08] text-zinc-300 text-xs font-semibold mb-6">
            <Sparkles className="w-3.5 h-3.5 text-[#0A84FF]" />
            <span>المنصة التعليمية الأولى لطلاب الهندسة في مصر</span>
          </div>

          <h2 className="text-3xl sm:text-5xl font-extrabold text-[#f5f5f7] leading-tight tracking-tight max-w-3xl mx-auto mb-5">
            مستقبلك الهندسي يبدأ هنا مع أفضل شرح ومتابعة شخصية
          </h2>

          <p className="text-zinc-400 text-sm sm:text-base max-w-2xl mx-auto leading-relaxed mb-9">
            منصة تعليمية متكاملة لجميع دفعات هندسة (إعدادي حتى بكالوريوس). محاضرات فيديو مشفرة، شيتات محلولة، وبنوك أسئلة بامتحانات عشوائية تقيس مستواك بدقة.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/login?mode=login"
              onMouseEnter={playCyberHover}
              onClick={playCyberClick}
              className="w-full sm:w-auto px-8 py-3.5 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl font-semibold text-sm transition-all flex items-center justify-center gap-2 active:scale-[0.98]"
            >
              <LogIn className="w-4 h-4" />
              <span>تسجيل الدخول للمنصة</span>
              <ArrowLeft className="w-4 h-4" />
            </Link>

            <Link
              href="/login?mode=register"
              onMouseEnter={playCyberHover}
              onClick={playCyberClick}
              className="w-full sm:w-auto px-7 py-3.5 bg-[#1d2028] hover:bg-[#272b36] text-zinc-100 border border-white/[0.08] rounded-xl font-semibold text-sm transition-all flex items-center justify-center gap-2 active:scale-[0.98]"
            >
              <UserPlus className="w-4 h-4 text-[#409CFF]" />
              <span>إنشاء حساب طالب جديد</span>
            </Link>
          </div>

          {/* مميزات المنصة */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl mx-auto mt-14 text-xs text-zinc-300">
            <div
              onMouseEnter={playCyberHover}
              className="p-4 bg-[#15171e] border border-white/[0.08] rounded-2xl hover:border-white/[0.16] transition-all"
            >
              <ShieldCheck className="w-5 h-5 text-[#409CFF] mx-auto mb-2" />
              <span className="font-semibold">حماية مشددة للحساب</span>
            </div>
            <div
              onMouseEnter={playCyberHover}
              className="p-4 bg-[#15171e] border border-white/[0.08] rounded-2xl hover:border-white/[0.16] transition-all"
            >
              <Video className="w-5 h-5 text-[#409CFF] mx-auto mb-2" />
              <span className="font-semibold">فيديوهات بدون تقطيع</span>
            </div>
            <div
              onMouseEnter={playCyberHover}
              className="p-4 bg-[#15171e] border border-white/[0.08] rounded-2xl hover:border-white/[0.16] transition-all"
            >
              <FileQuestion className="w-5 h-5 text-[#409CFF] mx-auto mb-2" />
              <span className="font-semibold">امتحانات وتصحيح فوري</span>
            </div>
            <div
              onMouseEnter={playCyberHover}
              className="p-4 bg-[#15171e] border border-white/[0.08] rounded-2xl hover:border-white/[0.16] transition-all"
            >
              <CreditCard className="w-5 h-5 text-[#409CFF] mx-auto mb-2" />
              <span className="font-semibold">فودافون كاش وانستاباي</span>
            </div>
          </div>
        </section>
      </main>

      {/* التذييل */}
      <footer className="border-t border-white/[0.08] py-7 text-center text-xs text-zinc-500 w-full">
        منصة هندسة التعليمية &copy; {new Date().getFullYear()} - جميع الحقوق محفوظة للمدرس
      </footer>
    </div>
  );
}
