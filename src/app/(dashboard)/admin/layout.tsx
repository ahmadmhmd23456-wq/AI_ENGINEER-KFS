"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  LayoutDashboard,
  BookOpen,
  Users,
  Search,
  ShieldAlert,
  MessageSquareWarning,
  FileQuestion,
  CreditCard,
  Send,
  LogOut,
  GraduationCap,
  Menu,
  X,
} from "lucide-react";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: session, status: authStatus } = useSession();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lockedCount, setLockedCount] = useState(0);
  const [aiWarnCount, setAiWarnCount] = useState(0);

  const userEmail = session?.user?.email?.toLowerCase().trim();
  const isAdmin =
    (session?.user as any)?.role === "ADMIN" &&
    userEmail === "ahmadmhmd23456@gmail.com";

  useEffect(() => {
    if (authStatus === "authenticated" && !isAdmin) {
      router.push("/student/courses");
    }
  }, [authStatus, isAdmin, router]);

  useEffect(() => {
    if (isAdmin) {
      fetch("/api/admin/locked-accounts/count")
        .then((res) => res.json())
        .then((data) => {
          setLockedCount(data.count || 0);
          setAiWarnCount(data.aiWarnCount || 0);
        })
        .catch(() => {});
    }
  }, [pathname, isAdmin]);

  if (authStatus === "authenticated" && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#0b0c10] flex items-center justify-center p-4 text-center" dir="rtl">
        <div className="bg-[#15171e] border border-white/[0.08] p-8 rounded-3xl max-w-md shadow-2xl">
          <ShieldAlert className="w-12 h-12 text-[#FF453A] mx-auto mb-3" />
          <h2 className="text-lg font-bold text-[#f5f5f7] mb-2">منطقة إدارية محظورة</h2>
          <p className="text-xs text-[#8e8e93] mb-5">هذه اللوحة مخصصة لإدارة المنصة فقط. ليس لديك صلاحيات المسؤول.</p>
          <button
            onClick={() => router.push("/student/courses")}
            className="px-5 py-2.5 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl text-xs font-semibold transition-all"
          >
            الرجوع إلى حسابي
          </button>
        </div>
      </div>
    );
  }

  const navItems = [
    { label: "لوحة التحكم", href: "/admin/dashboard", icon: LayoutDashboard },
    { label: "البحث الشامل", href: "/admin/search", icon: Search },
    { label: "المواد والفيديوهات", href: "/admin/subjects", icon: BookOpen },
    { label: "إدارة الطلاب", href: "/admin/students", icon: Users },
    {
      label: "الحسابات المقفولة",
      href: "/admin/locked-accounts",
      icon: ShieldAlert,
      badge: lockedCount > 0 ? lockedCount : null,
      badgeColor: "bg-red-500 text-white animate-pulse",
    },
    {
      label: "تحذيرات شات الذكاء",
      href: "/admin/ai-warnings",
      icon: MessageSquareWarning,
      badge: aiWarnCount > 0 ? aiWarnCount : null,
      badgeColor: "bg-[#FF9F0A] text-black",
    },
    { label: "الامتحانات وبنك الأسئلة", href: "/admin/exams", icon: FileQuestion },
    { label: "المدفوعات والمبيعات", href: "/admin/payments", icon: CreditCard },
    { label: "رسالة جماعية (واتساب)", href: "/admin/broadcast", icon: Send },
  ];

  return (
    <div className="min-h-screen bg-[#0b0c10] text-[#f5f5f7] flex flex-col md:flex-row" dir="rtl">
      {/* القائمة الجانبية للشاشات الكبيرة */}
      <aside className="hidden md:flex flex-col w-64 bg-[#111318] border-l border-white/[0.08] p-5 justify-between">
        <div className="space-y-6">
          {/* الشعار */}
          <Link href="/admin/dashboard" className="flex items-center gap-3 px-2">
            <div className="w-10 h-10 rounded-xl bg-[#0A84FF] flex items-center justify-center text-white">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm text-[#f5f5f7]">أكاديمية هندسة</div>
              <div className="text-[11px] text-[#8e8e93] font-medium">لوحة المدرس</div>
            </div>
          </Link>

          {/* روابط التنقل */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href || pathname?.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? "bg-[#262934] text-[#f5f5f7] border border-white/[0.08]"
                      : "text-[#8e8e93] hover:text-[#f5f5f7] hover:bg-white/[0.04]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </div>
                  {item.badge !== null && item.badge !== undefined && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${item.badgeColor}`}>
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* معلومات الأستاذ وتسجيل الخروج */}
        <div className="pt-4 border-t border-white/[0.08] space-y-3">
          <div className="px-2">
            <div className="text-xs font-bold text-[#f5f5f7] truncate">
              {session?.user?.name || "م/ أحمد محمد رضا"}
            </div>
            <div className="text-[11px] text-[#8e8e93] truncate font-mono">
              {session?.user?.email || "ahmadmhmd23456@gmail.com"}
            </div>
          </div>

          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#FF6961] hover:bg-[#FF453A]/10 transition-all"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* الشريط العلوي للموبايل */}
      <header className="md:hidden bg-[#111318]/90 backdrop-blur-xl border-b border-white/[0.08] px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-xl bg-[#1d2028] border border-white/[0.08] text-[#d1d1d6]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <span className="font-bold text-sm text-[#f5f5f7]">لوحة تحكم المدرس</span>
        </div>

        <div className="flex items-center gap-1.5">
          {aiWarnCount > 0 && (
            <Link
              href="/admin/ai-warnings"
              className="flex items-center gap-1 px-2.5 py-1 bg-[#FF9F0A]/15 border border-[#FF9F0A]/30 text-[#FFB340] rounded-full text-xs"
            >
              <MessageSquareWarning className="w-3.5 h-3.5" />
              <span>{aiWarnCount} تحذير</span>
            </Link>
          )}
          {lockedCount > 0 && (
            <Link
              href="/admin/locked-accounts"
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[#FF453A]/15 border border-[#FF453A]/30 text-[#FF6961] rounded-full text-xs"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{lockedCount} مقفول</span>
            </Link>
          )}
        </div>
      </header>

      {/* القائمة المنسدلة في الموبايل */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-[#15171e] border-b border-white/[0.08] p-4 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold ${
                  isActive ? "bg-[#262934] text-[#f5f5f7]" : "text-[#8e8e93] hover:bg-white/[0.04]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </div>
                {item.badge !== null && item.badge !== undefined && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${item.badgeColor}`}>
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {/* المحتوى الرئيسي */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 max-w-7xl w-full mx-auto">
        {children}
      </main>
    </div>
  );
}
