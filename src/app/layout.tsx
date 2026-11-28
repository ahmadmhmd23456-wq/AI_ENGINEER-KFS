import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import SessionProvider from "@/components/providers/SessionProvider";
import SoundController from "@/components/common/SoundController";
import ScrollRevealManager from "@/components/common/ScrollRevealManager";

export const metadata: Metadata = {
  title: "منصة هندسة التعليمية | المحاضرات والامتحانات التفاعلية",
  description: "المنصة التعليمية الشاملة لطلاب كلية الهندسة في مصر - محاضرات وفيديوهات مشفرة، بنوك أسئلة وامتحانات فورية.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") || undefined;

  return (
    <html lang="ar" dir="rtl" data-csp-nonce={nonce ? "active" : undefined}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body className="font-cairo antialiased min-h-screen bg-[#090d16] text-slate-100 selection:bg-blue-600 selection:text-white">
        <noscript>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070b14] p-4 text-center text-white">
            <div className="max-w-md rounded-2xl border border-amber-500/40 bg-slate-900 p-6 shadow-2xl space-y-3">
              <h2 className="text-lg font-bold text-amber-300">يلزم تفعيل JavaScript لتشغيل المنصة</h2>
              <p className="text-sm leading-relaxed text-slate-300">
                متصفحك يعطل تشغيل JavaScript حالياً أو فشل الاتصال بالإنترنت قبل اكتمال التحميل. يرجى تفعيل JavaScript وإعادة تحميل الصفحة للوصول إلى المحاضرات والامتحانات.
              </p>
              <a
                href=""
                className="inline-block rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white"
              >
                إعادة تحميل الصفحة
              </a>
            </div>
          </div>
        </noscript>
        <ScrollRevealManager />
        <SessionProvider>
          {children}
          <SoundController />
        </SessionProvider>
      </body>
    </html>
  );
}
