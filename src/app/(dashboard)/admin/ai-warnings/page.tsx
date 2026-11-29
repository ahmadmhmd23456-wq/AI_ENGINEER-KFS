"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  Mail,
  MessageCircle,
  MessageSquareWarning,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
  X,
} from "lucide-react";

interface AiWarningAudit {
  id: string;
  action: string;
  reason: string;
  adminNotes: string | null;
  ipAddress: string;
  userAgent: string;
  resolvedAt: string | null;
  createdAt: string;
  resolvedBy?: { id: string; name: string; email: string } | null;
}

interface WarnedStudentItem {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  waPhone: string | null;
  status: string;
  department: string | null;
  academicLevel?: { id: string; name: string } | null;
  warningCount: number;
  activeWarningCount: number;
  hasUnresolved: boolean;
  latestWarningAt: string;
  warnSecrets: { id: string; createdAt: string }[];
  auditLogs: AiWarningAudit[];
}

interface WarningsSummary {
  totalWarnedStudents: number;
  unresolvedCount: number;
  lockedCount: number;
  resolvedCount: number;
}

const DEPT_LABELS: Record<string, string> = {
  GENERAL: "عام / إعدادي",
  AI: "ذكاء اصطناعي",
  MECHATRONICS: "ميكاترونكس",
  ARCHITECTURE: "عمارة رقمية",
  CIVIL: "هندسة إنشائية (مدني)",
};

const ACTION_LABELS: Record<string, { label: string; colorClass: string }> = {
  AI_ABUSE_WARNING: {
    label: "تحذير أول من النموذج",
    colorClass: "bg-[#FF9F0A]/15 text-[#FFB340] border-[#FF9F0A]/30",
  },
  AI_ABUSE_REPORTED: {
    label: "تصعيد وتكرار مخالفة",
    colorClass: "bg-[#FF453A]/15 text-[#FF6961] border-[#FF453A]/30",
  },
  ADMIN_AI_ABUSE_LOCK: {
    label: "قفل حساب بواسطة الأدمن",
    colorClass: "bg-[#FF453A]/20 text-[#FF6961] border-[#FF453A]/40",
  },
  ADMIN_UNLOCK_AI_WARNING: {
    label: "فك حظر وتصفير التحذيرات",
    colorClass: "bg-[#30D158]/15 text-[#30D158] border-[#30D158]/30",
  },
  ADMIN_AI_WARNING_DISMISSED: {
    label: "مسامحة وتصفير التحذيرات",
    colorClass: "bg-[#0A84FF]/15 text-[#409CFF] border-[#0A84FF]/30",
  },
  ADMIN_WHATSAPP_WARNING: {
    label: "تنبيه واتساب إداري",
    colorClass: "bg-[#30D158]/15 text-[#30D158] border-[#30D158]/30",
  },
};

export default function AdminAiWarningsPage() {
  const [warnings, setWarnings] = useState<WarnedStudentItem[]>([]);
  const [summary, setSummary] = useState<WarningsSummary>({
    totalWarnedStudents: 0,
    unresolvedCount: 0,
    lockedCount: 0,
    resolvedCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"ALL" | "UNRESOLVED" | "LOCKED" | "RESOLVED">("ALL");
  const [search, setSearch] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string; waUrl?: string } | null>(
    null
  );

  // نافذة الإجراء الإداري
  const [modalState, setModalState] = useState<{
    student: WarnedStudentItem;
    action: "LOCK_ACCOUNT" | "UNLOCK_AND_CLEAR" | "DISMISS_WARNINGS" | "SEND_WHATSAPP_WARNING";
  } | null>(null);
  const [notesInput, setNotesInput] = useState("");
  const [waMessageInput, setWaMessageInput] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadWarnings = () => {
    setLoading(true);
    fetch("/api/admin/ai-warnings")
      .then((res) => res.json())
      .then((data) => {
        setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
        if (data.summary) setSummary(data.summary);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    loadWarnings();
  }, []);

  const filteredWarnings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return warnings.filter((w) => {
      if (filter === "UNRESOLVED" && !w.hasUnresolved) return false;
      if (filter === "LOCKED" && w.status !== "LOCKED") return false;
      if (filter === "RESOLVED" && (w.hasUnresolved || w.status !== "ACTIVE")) return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.email.toLowerCase().includes(q) ||
        (w.phone || "").toLowerCase().includes(q)
      );
    });
  }, [warnings, filter, search]);

  const openActionModal = (
    student: WarnedStudentItem,
    action: "LOCK_ACCOUNT" | "UNLOCK_AND_CLEAR" | "DISMISS_WARNINGS" | "SEND_WHATSAPP_WARNING"
  ) => {
    setModalState({ student, action });
    if (action === "LOCK_ACCOUNT") {
      setNotesInput("تم قفل الحساب بناءً على تحذيرات شات الذكاء الاصطناعي وتجاوز قواعد السلوك.");
    } else if (action === "UNLOCK_AND_CLEAR") {
      setNotesInput("تمت مراجعة الطالب وفك حظر الحساب وتصفير التحذيرات.");
    } else if (action === "DISMISS_WARNINGS") {
      setNotesInput("تم تنبيه الطالب وتصفير سجل التحذيرات.");
    } else {
      setNotesInput("");
      setWaMessageInput(
        `تنبيه إداري من أكاديمية هندسة للطالب ${student.name}: وصلنا إشعار بتجاوز قواعد الاحترام في محادثة المساعد الذكي. يرجى الالتزام لتجنب قفل حسابك نهائياً على المنصة.`
      );
    }
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalState) return;
    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/ai-warnings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: modalState.student.id,
          action: modalState.action,
          adminNotes: notesInput,
          whatsappMessage:
            modalState.action === "SEND_WHATSAPP_WARNING" ? waMessageInput : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "تعذر تنفيذ الإجراء" });
      } else {
        setFeedback({
          type: "ok",
          text: data.message || "تم تنفيذ الإجراء بنجاح",
          waUrl: data.waDirectUrl,
        });
        setModalState(null);
        loadWarnings();
      }
    } catch {
      setFeedback({ type: "err", text: "حدث خطأ في الاتصال بالسيرفر" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* الترويسة */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-10 h-10 rounded-xl bg-[#FF9F0A]/15 border border-[#FF9F0A]/30 flex items-center justify-center text-[#FFB340] eng-icon-float">
              <MessageSquareWarning className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl font-bold text-[#f5f5f7]">تحذيرات شات الذكاء الاصطناعي</h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FF9F0A]/15 text-[#FFB340] border border-[#FF9F0A]/30 tabular-nums">
                  {summary.totalWarnedStudents} طالب
                </span>
              </div>
              <p className="text-xs text-[#8e8e93] mt-1">
                متابعة الطلاب الذين حذّرهم نموذج بشمهندس هندكس من قفل الحساب لاتخاذ القرار الإداري المناسب.
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={loadWarnings}
          className="px-3.5 py-2.5 rounded-xl bg-[#15171e] border border-white/[0.08] text-[#d1d1d6] hover:text-white hover:bg-[#1d2028] transition-all text-xs font-medium flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          <span>تحديث القائمة</span>
        </button>
      </div>

      {/* بطاقات الملخص والفلاتر السريعة */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setFilter("ALL")}
          className={`text-right p-4 rounded-2xl border transition-all ${
            filter === "ALL"
              ? "bg-[#262934] border-white/20"
              : "bg-[#15171e] border-white/[0.08] hover:border-white/15"
          }`}
        >
          <div className="text-[11px] text-[#8e8e93]">إجمالي الطلاب المحذَّرين</div>
          <div className="text-xl font-bold text-[#f5f5f7] mt-1 font-mono tabular-nums">
            {summary.totalWarnedStudents}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("UNRESOLVED")}
          className={`text-right p-4 rounded-2xl border transition-all ${
            filter === "UNRESOLVED"
              ? "bg-[#FF9F0A]/15 border-[#FF9F0A]/40"
              : "bg-[#15171e] border-white/[0.08] hover:border-white/15"
          }`}
        >
          <div className="text-[11px] text-[#FFB340]">بانتظار تصرف الأدمن</div>
          <div className="text-xl font-bold text-[#FFB340] mt-1 font-mono tabular-nums">
            {summary.unresolvedCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("LOCKED")}
          className={`text-right p-4 rounded-2xl border transition-all ${
            filter === "LOCKED"
              ? "bg-[#FF453A]/15 border-[#FF453A]/40"
              : "bg-[#15171e] border-white/[0.08] hover:border-white/15"
          }`}
        >
          <div className="text-[11px] text-[#FF6961]">حسابات مقفولة بسبب الشات</div>
          <div className="text-xl font-bold text-[#FF6961] mt-1 font-mono tabular-nums">
            {summary.lockedCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("RESOLVED")}
          className={`text-right p-4 rounded-2xl border transition-all ${
            filter === "RESOLVED"
              ? "bg-[#30D158]/15 border-[#30D158]/40"
              : "bg-[#15171e] border-white/[0.08] hover:border-white/15"
          }`}
        >
          <div className="text-[11px] text-[#30D158]">تمت مراجعتهم / تصفيرهم</div>
          <div className="text-xl font-bold text-[#30D158] mt-1 font-mono tabular-nums">
            {summary.resolvedCount}
          </div>
        </button>
      </div>

      {/* شريط البحث */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#8e8e93] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث باسم الطالب أو البريد الإلكتروني أو رقم الهاتف..."
          className="w-full pr-10 pl-4 py-2.5 bg-[#15171e] border border-white/[0.08] rounded-xl text-xs text-[#f5f5f7] placeholder-[#8e8e93] focus:outline-none focus:border-[#0A84FF]"
        />
      </div>

      {/* رسالة الحالة بعد الإجراء */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            feedback.type === "ok"
              ? "bg-[#30D158]/10 border-[#30D158]/30 text-[#30D158]"
              : "bg-[#FF453A]/10 border-[#FF453A]/30 text-[#FF6961]"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <div className="flex items-center gap-2">
            {feedback.waUrl && (
              <a
                href={feedback.waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#30D158] text-black font-semibold text-[11px] inline-flex items-center gap-1"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>فتح واتساب الآن</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <button onClick={() => setFeedback(null)} className="p-1 hover:opacity-75">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* قائمة الطلاب */}
      {loading ? (
        <div className="text-center py-12 text-[#8e8e93] text-xs">جاري تحميل سجل تحذيرات الشات...</div>
      ) : filteredWarnings.length === 0 ? (
        <div className="bg-[#15171e] border border-white/[0.08] rounded-3xl p-12 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#30D158]/10 border border-[#30D158]/20 text-[#30D158] mx-auto flex items-center justify-center mb-4">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-[#f5f5f7] mb-1">لا توجد تحذيرات في هذا التصنيف</h3>
          <p className="text-xs text-[#8e8e93]">
            كل الطلاب الملتزمين يظهرون بشكل طبيعي، وأي تجاوز جديد في الشات سيظهر هنا فوراً.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredWarnings.map((student) => {
            const isLocked = student.status !== "ACTIVE";
            const borderColor = isLocked
              ? "border-[#FF453A]/35"
              : student.hasUnresolved
              ? "border-[#FF9F0A]/35"
              : "border-white/[0.08]";

            const barColor = isLocked
              ? "bg-[#FF453A]"
              : student.hasUnresolved
              ? "bg-[#FF9F0A]"
              : "bg-[#30D158]";

            return (
              <div
                key={student.id}
                className={`bg-[#15171e] border ${borderColor} rounded-2xl p-5 relative overflow-hidden space-y-4`}
              >
                <div className={`absolute top-0 bottom-0 right-0 w-1.5 ${barColor}`} />

                {/* رأس البطاقة */}
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pr-2">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/students/${student.id}`}
                        className="text-base font-bold text-[#f5f5f7] hover:text-[#409CFF] transition-colors inline-flex items-center gap-1.5"
                      >
                        <span>{student.name}</span>
                        <ExternalLink className="w-3.5 h-3.5 text-[#8e8e93]" />
                      </Link>

                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1d2028] border border-white/[0.08] text-[#d1d1d6]">
                        {student.academicLevel?.name || "فرقة غير محددة"}
                      </span>

                      {student.department && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#1d2028] text-[#8e8e93]">
                          {DEPT_LABELS[student.department] || student.department}
                        </span>
                      )}

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border tabular-nums ${
                          student.warningCount >= 2
                            ? "bg-[#FF453A]/15 text-[#FF6961] border-[#FF453A]/30"
                            : "bg-[#FF9F0A]/15 text-[#FFB340] border-[#FF9F0A]/30"
                        }`}
                      >
                        {student.warningCount} {student.warningCount === 1 ? "تحذير" : "تحذيرات"}
                      </span>

                      {isLocked ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FF453A]/20 text-[#FF6961] border border-[#FF453A]/30">
                          الحساب مقفول ({student.status})
                        </span>
                      ) : student.hasUnresolved ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FF9F0A]/15 text-[#FFB340] border border-[#FF9F0A]/30">
                          حذّره النموذج — بانتظار المراجعة
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30">
                          تمت المراجعة والتصفير
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#d1d1d6]">
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-[#8e8e93]" />
                        <span className="font-mono" dir="ltr">
                          {student.phone || "بدون رقم"}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-[#8e8e93]" />
                        <span className="font-mono">{student.email}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#8e8e93] text-[11px]">
                        <Clock className="w-3.5 h-3.5" />
                        <span>آخر تحذير: {new Date(student.latestWarningAt).toLocaleString("ar-EG")}</span>
                      </span>
                    </div>
                  </div>

                  {/* أزرار التصرف الإداري */}
                  <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                    {!isLocked ? (
                      <button
                        type="button"
                        onClick={() => openActionModal(student, "LOCK_ACCOUNT")}
                        className="px-3.5 py-2 rounded-xl bg-[#FF453A] hover:bg-[#FF6961] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>قفل الحساب الآن</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openActionModal(student, "UNLOCK_AND_CLEAR")}
                        className="px-3.5 py-2 rounded-xl bg-[#30D158] hover:bg-[#3ee067] text-black text-xs font-semibold inline-flex items-center gap-1.5 transition-all"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>فك الحظر وتصفير التحذيرات</span>
                      </button>
                    )}

                    {(student.hasUnresolved || student.activeWarningCount > 0) && !isLocked && (
                      <button
                        type="button"
                        onClick={() => openActionModal(student, "DISMISS_WARNINGS")}
                        className="px-3.5 py-2 rounded-xl bg-[#1d2028] hover:bg-[#262934] border border-white/[0.1] text-[#f5f5f7] text-xs font-medium inline-flex items-center gap-1.5 transition-all"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-[#30D158]" />
                        <span>تصفير ومسامحة</span>
                      </button>
                    )}

                    {student.phone && (
                      <button
                        type="button"
                        onClick={() => openActionModal(student, "SEND_WHATSAPP_WARNING")}
                        className="px-3.5 py-2 rounded-xl bg-[#1d2028] hover:bg-[#262934] border border-white/[0.1] text-[#f5f5f7] text-xs font-medium inline-flex items-center gap-1.5 transition-all"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-[#30D158]" />
                        <span>تنبيه واتساب</span>
                      </button>
                    )}

                    <Link
                      href={`/admin/students/${student.id}`}
                      className="px-3 py-2 rounded-xl bg-[#111318] hover:bg-[#1d2028] border border-white/[0.08] text-[#8e8e93] hover:text-[#f5f5f7] text-xs font-medium inline-flex items-center gap-1.5 transition-all"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>ملف الطالب</span>
                    </Link>
                  </div>
                </div>

                {/* سجل التحذيرات والإجراءات */}
                <div className="pr-2 space-y-2">
                  {student.auditLogs.length > 0 ? (
                    <div className="bg-[#111318] border border-white/[0.06] rounded-xl p-3 space-y-2">
                      {student.auditLogs.slice(0, 5).map((log) => {
                        const badge = ACTION_LABELS[log.action] || {
                          label: log.action,
                          colorClass: "bg-white/10 text-[#d1d1d6] border-white/15",
                        };
                        return (
                          <div
                            key={log.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 last:pb-0 border-b last:border-b-0 border-white/[0.05] text-xs"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badge.colorClass}`}
                                >
                                  {badge.label}
                                </span>
                                <span className="text-[#f5f5f7]">{log.reason}</span>
                              </div>
                              {log.adminNotes && (
                                <div className="text-[11px] text-[#8e8e93]">
                                  ملاحظة الأدمن: {log.adminNotes}
                                </div>
                              )}
                            </div>
                            <div className="text-[11px] text-[#8e8e93] font-mono flex items-center gap-3 flex-shrink-0">
                              <span>IP: {log.ipAddress}</span>
                              <span>{new Date(log.createdAt).toLocaleString("ar-EG")}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="bg-[#111318] border border-white/[0.06] rounded-xl p-3 text-xs text-[#8e8e93] flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-[#FFB340] flex-shrink-0" />
                      <span>
                        هذا الطالب تلقى {student.activeWarningCount} تحذير(ات) مسجلة في الخزنة الأمنية قبل تحديث سجل الرقابة الفوري.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* نافذة تنفيذ الإجراء */}
      {modalState && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#15171e] border border-white/[0.1] rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                {modalState.action === "LOCK_ACCOUNT" ? (
                  <ShieldAlert className="w-5 h-5 text-[#FF6961]" />
                ) : modalState.action === "SEND_WHATSAPP_WARNING" ? (
                  <MessageCircle className="w-5 h-5 text-[#30D158]" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-[#30D158]" />
                )}
                <h2 className="text-base font-bold text-[#f5f5f7]">
                  {modalState.action === "LOCK_ACCOUNT"
                    ? "تأكيد قفل حساب الطالب"
                    : modalState.action === "UNLOCK_AND_CLEAR"
                    ? "فك الحظر وتصفير التحذيرات"
                    : modalState.action === "DISMISS_WARNINGS"
                    ? "تصفير ومسامحة التحذيرات"
                    : "إرسال رسالة تحذير عبر واتساب"}
                </h2>
              </div>
              <button
                onClick={() => setModalState(null)}
                className="text-[#8e8e93] hover:text-[#f5f5f7]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-[#111318] border border-white/[0.08] rounded-xl text-xs space-y-1">
              <div className="font-bold text-[#f5f5f7]">{modalState.student.name}</div>
              <div className="text-[#8e8e93] font-mono">
                {modalState.student.email} {modalState.student.phone ? `• ${modalState.student.phone}` : ""}
              </div>
            </div>

            <form onSubmit={handleConfirmAction} className="space-y-4">
              {modalState.action === "SEND_WHATSAPP_WARNING" ? (
                <div>
                  <label className="block text-xs font-medium text-[#d1d1d6] mb-1.5">
                    نص رسالة الواتساب للطالب
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={waMessageInput}
                    onChange={(e) => setWaMessageInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#111318] border border-white/[0.1] rounded-xl text-xs text-[#f5f5f7] focus:outline-none focus:border-[#0A84FF]"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-[#d1d1d6] mb-1.5">
                    ملاحظة الأدمن / سبب الإجراء (تُسجل في سجل الرقابة)
                  </label>
                  <textarea
                    rows={3}
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="اكتب السبب أو الملاحظة..."
                    className="w-full px-3.5 py-2.5 bg-[#111318] border border-white/[0.1] rounded-xl text-xs text-[#f5f5f7] focus:outline-none focus:border-[#0A84FF]"
                  />
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-semibold transition-all disabled:opacity-50 ${
                    modalState.action === "LOCK_ACCOUNT"
                      ? "bg-[#FF453A] hover:bg-[#FF6961] text-white"
                      : "bg-[#0A84FF] hover:bg-[#2E96FF] text-white"
                  }`}
                >
                  {submitting ? "جاري التنفيذ..." : "تأكيد التنفيذ"}
                </button>
                <button
                  type="button"
                  onClick={() => setModalState(null)}
                  className="px-4 py-2.5 rounded-xl bg-[#1d2028] hover:bg-[#262934] text-xs font-medium text-[#d1d1d6]"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
