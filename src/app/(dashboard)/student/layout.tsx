"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { GraduationCap, BookOpen, CreditCard, LogOut, ShieldCheck, Bot, User } from "lucide-react";
import AiCompanionWidget from "@/components/student/AiCompanionWidget";

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: session } = useSession();

  const navItems = [
    { label: "المواد الدراسية", href: "/student/courses", icon: BookOpen },
    { label: "بشمهندس هندكس", href: "/student/ai-companion", icon: Bot },
    { label: "مدفوعاتي واشتراكاتي", href: "/student/purchases", icon: CreditCard },
    { label: "حسابي", href: "/account", icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#0b0c10] text-[#f5f5f7] flex flex-col" dir="rtl">
      {/* الشريط العلوي لبوابة الطالب */}
      <header className="bg-[#111318]/85 border-b border-white/[0.08] px-4 sm:px-6 py-3 flex items-center justify-between sticky top-0 z-40 backdrop-blur-xl">
        <Link href="/student/courses" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0A84FF] flex items-center justify-center text-white">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm text-[#f5f5f7] tracking-tight">منصة كلية الهندسة</div>
            <div className="text-[11px] text-[#8e8e93]">بوابة الطالب</div>
          </div>
        </Link>

        {/* روابط سطح المكتب */}
        <nav className="hidden sm:flex items-center gap-1 bg-[#16181f] border border-white/[0.07] p-1 rounded-xl">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || pathname?.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                  isActive
                    ? "bg-[#262934] text-[#f5f5f7] border border-white/[0.08]"
                    : "text-[#8e8e93] hover:text-[#f5f5f7] hover:bg-white/[0.04]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* معلومات الطالب وتسجيل الخروج */}
        <div className="flex items-center gap-3">
          <div className="hidden sm:block text-left">
            <div className="text-xs font-semibold text-[#f5f5f7]">{session?.user?.name || "طالب هندسة"}</div>
            <div className="text-[10px] text-[#30D158] flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              <span>جهاز موثق</span>
            </div>
          </div>

          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="p-2.5 rounded-xl bg-[#1d2028] border border-white/[0.08] text-[#8e8e93] hover:text-[#FF6961] hover:bg-[#FF453A]/10 transition-all text-xs"
            title="تسجيل الخروج"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* المحتوى الرئيسي */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 md:p-8 pb-36 sm:pb-10">
        {children}
      </main>

      {/* زر ونافذة رفيق الطالب الذكي العائمة */}
      <AiCompanionWidget />

      {/* الشريط السفلي للموبايل (Mobile Tab Bar) */}
      <nav className="sm:hidden bg-[#111318]/90 border-t border-white/[0.08] px-2 py-1.5 fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around backdrop-blur-xl">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname?.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-1 py-1.5 px-3.5 rounded-xl text-[11px] font-semibold transition-all ${
                isActive ? "text-[#f5f5f7] bg-[#262934]" : "text-[#8e8e93] hover:text-[#d1d1d6]"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
