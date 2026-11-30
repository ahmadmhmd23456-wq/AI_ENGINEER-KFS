"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Lock, X, Send, Sparkles, Bell, ArrowLeft, PauseCircle } from "lucide-react";
import { playCyberClick } from "@/lib/sound";
import LatexRenderer from "@/components/common/LatexRenderer";
import { getStickerById } from "@/lib/ai-stickers";

export default function AiCompanionWidget() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [unwatched, setUnwatched] = useState<any[]>([]);
  const [unfinished, setUnfinished] = useState<any[]>([]);
  const [quickMsg, setQuickMsg] = useState("");
  const [quickReply, setQuickReply] = useState<string | null>(null);
  const [quickSticker, setQuickSticker] = useState<string | null>(null);
  const [quickImageUrl, setQuickImageUrl] = useState<string | null>(null);
  const [quickAiReaction, setQuickAiReaction] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const isOnAiPage = pathname === "/student/ai-companion";

  useEffect(() => {
    if (isOnAiPage) return;

    const CACHE_KEY = "eng_ai_widget_summary_v1";
    const CACHE_TTL_MS = 3 * 60 * 1000;

    try {
      const cachedRaw = sessionStorage.getItem(CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached?.ts && Date.now() - cached.ts < CACHE_TTL_MS && cached.context) {
          const u = cached.context.unwatchedLectures || [];
          const f = cached.context.unfinishedLectures || [];
          setUnwatched(u);
          setUnfinished(f);
          setPendingCount(u.length + f.length);
          return;
        }
      }
    } catch {
      // تجاهل خطأ القراءة من sessionStorage
    }

    fetch("/api/student/ai-companion?mode=summary")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.context) return;
        const u = data.context.unwatchedLectures || [];
        const f = data.context.unfinishedLectures || [];
        setUnwatched(u);
        setUnfinished(f);
        setPendingCount(u.length + f.length);
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), context: data.context }));
        } catch {
          // تجاهل
        }
      })
      .catch(() => {});
  }, [isOnAiPage, pathname]);

  if (isOnAiPage) return null;

  const handleQuickSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickMsg.trim() || sending) return;
    playCyberClick();
    setSending(true);
    try {
      const res = await fetch("/api/student/ai-companion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CHAT", message: quickMsg.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.assistantMessage?.content) {
        setQuickReply(data.assistantMessage.content);
        setQuickSticker(data.assistantMessage.sticker || null);
        setQuickImageUrl(data.assistantMessage.imageUrl || null);
        setQuickAiReaction(data.userMessage?.aiReaction || null);
        setQuickMsg("");
      }
    } catch {
      // تجاهل
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-40" dir="rtl">
      {isOpen && (
        <div className="mb-3 w-80 sm:w-96 bg-[#15171e] border border-white/[0.1] rounded-3xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="bg-[#111318] px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#0A84FF]/15 border border-[#0A84FF]/25 text-[#409CFF] flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#f5f5f7] flex items-center gap-1.5">
                  <span>بشمهندس هندكس</span>
                  <Lock className="w-3 h-3 text-[#30D158]" />
                </div>
                <div className="text-[10px] text-[#30D158]">مشفر خاص بك وحدك (AES-256)</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1 text-zinc-400 hover:text-white rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3 max-h-80 overflow-y-auto text-xs">
            {pendingCount > 0 && (
              <div className="p-3 rounded-2xl bg-[#FF9F0A]/10 border border-[#FF9F0A]/25 space-y-1.5">
                <div className="font-bold text-[#FFB340] flex items-center gap-1.5 text-[11px]">
                  <span className="eng-icon-wave">
                    <Bell className="w-3.5 h-3.5" />
                  </span>
                  <span>لديك {pendingCount} محاضرة تحتاج متابعتك:</span>
                </div>
                {unwatched[0] && (
                  <div className="text-[11px] text-zinc-200 flex items-center gap-1.5">
                    <span className="eng-icon-glow text-[#409CFF] flex-shrink-0">
                      <Sparkles className="w-3 h-3" />
                    </span>
                    <span>{unwatched[0].subjectName}: {unwatched[0].lessonTitle}</span>
                  </div>
                )}
                {unfinished[0] && (
                  <div className="text-[11px] text-zinc-200 flex items-center gap-1.5">
                    <span className="eng-icon-float text-[#FFB340] flex-shrink-0">
                      <PauseCircle className="w-3 h-3" />
                    </span>
                    <span>
                      لم تكمل: {unfinished[0].videoTitle} (دقيقة{" "}
                      {Math.max(1, Math.floor(unfinished[0].lastPositionSeconds / 60))})
                    </span>
                  </div>
                )}
              </div>
            )}

            {quickReply ? (
              <div className="space-y-2">
                {quickAiReaction && (
                  <div className="text-[11px] text-slate-400">
                    ريأكت هندكس على رسالتك: <span className="text-sm">{quickAiReaction}</span>
                  </div>
                )}
                {(() => {
                  const st = getStickerById(quickSticker);
                  return st ? (
                    <div
                      className={`p-2.5 rounded-2xl bg-gradient-to-br ${st.gradient} border ${st.border} flex items-center gap-2`}
                    >
                      <span className="text-2xl">{st.emoji}</span>
                      <span className={`text-[11px] font-bold ${st.textClass}`}>{st.label}</span>
                    </div>
                  ) : null;
                })()}
                <div className="p-3 rounded-2xl bg-slate-800/80 border border-slate-700 text-slate-100 whitespace-pre-wrap leading-relaxed space-y-2">
                  {quickImageUrl && (
                    <img
                      src={quickImageUrl}
                      alt="الجدول الدراسي"
                      className="rounded-xl w-full max-h-44 object-contain bg-white"
                    />
                  )}
                  <div>
                    <LatexRenderer content={quickReply} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-[#8e8e93] leading-relaxed">
                  اسألني في أي مسألة أو كود، أو اطلب ملخص محاضرة أو جدولك، أو افتح الشات الكامل لرفع صور الأسئلة.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {["لخّصلي أهم قوانين موادي", "اختبرني بـ 3 أسئلة", "جدولي إيه؟"].map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={sending}
                      onClick={() => setQuickMsg(q)}
                      className="px-2 py-1 rounded-lg bg-[#1d2028] hover:bg-[#262934] border border-white/[0.08] text-[10px] text-[#d1d1d6] transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={handleQuickSend}
            className="p-3 border-t border-white/[0.08] bg-[#111318] space-y-2"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={quickMsg}
                onChange={(e) => setQuickMsg(e.target.value)}
                placeholder="اكتب رسالة..."
                className="flex-1 py-2 px-3 bg-[#101218] border border-white/[0.1] rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#0A84FF]"
              />
              <button
                type="submit"
                disabled={sending || !quickMsg.trim()}
                className="p-2 bg-[#0A84FF] hover:bg-[#2E96FF] disabled:opacity-50 text-white rounded-xl transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>

            <Link
              href="/student/ai-companion"
              onClick={() => {
                playCyberClick();
                setIsOpen(false);
              }}
              className="w-full py-2 rounded-xl bg-[#1d2028] hover:bg-[#272b36] border border-white/[0.08] text-[#409CFF] text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>فتح المحادثة الكاملة والتذكيرات</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </form>
        </div>
      )}

      {/* الزر العائم */}
      <button
        type="button"
        onClick={() => {
          playCyberClick();
          setIsOpen((prev) => !prev);
        }}
        className="relative group flex items-center gap-2 px-4 py-3 rounded-2xl bg-[#0A84FF] hover:bg-[#2E96FF] text-white shadow-xl border border-white/15 transition-all active:scale-[0.98]"
        title="بشمهندس هندكس • صديقك في الكلية"
      >
        <Bot className="w-5 h-5" />
        <span className="text-xs font-semibold hidden sm:inline">بشمهندس هندكس</span>
        {pendingCount > 0 && (
          <span className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-[#FF453A] text-white text-[10px] font-bold flex items-center justify-center shadow-md tabular-nums">
            {pendingCount}
          </span>
        )}
      </button>
    </div>
  );
}
