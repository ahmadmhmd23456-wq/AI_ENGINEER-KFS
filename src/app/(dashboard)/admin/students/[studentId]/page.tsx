"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Lock,
  Mail,
  MessageCircle,
  PauseCircle,
  Phone,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Trophy,
  Unlock,
  User,
  Wallet,
  XCircle,
  AlertTriangle,
} from "lucide-react";

const DEPT_LABELS: Record<string, string> = {
  GENERAL: "مواد عامة",
  AI: "ذكاء اصطناعي",
  MECHATRONICS: "ميكاترونكس",
  ARCHITECTURE: "هندسة معمارية",
  CIVIL: "هندسة مدنية",
  ALL: "جميع الأقسام",
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  MANUAL_GRANT: "تفعيل يدوي من الأدمن",
  CARD: "بطاقة بنكية (Paymob)",
  WALLET: "محفظة إلكترونية",
  INSTAPAY: "إنستا باي",
};

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "ملف PDF";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AdminStudentDetailsPage() {
  const params = useParams<{ studentId: string }>();
  const studentId = params?.studentId;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [subjectTab, setSubjectTab] = useState<"LESSONS" | "EXAMS">("LESSONS");
  const [accountSectionTab, setAccountSectionTab] = useState<"DEVICES" | "PAYMENTS" | "AUDIT">(
    "DEVICES"
  );
  const [actionLoading, setActionLoading] = useState(false);

  const fetchDetails = async () => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "تعذر تحميل ملف الطالب");
        setData(null);
      } else {
        setData(json);
        const enrolled = json.enrolledSubjects || [];
        setSelectedSubjectId((prev) => {
          if (prev && enrolled.some((s: any) => s.id === prev)) return prev;
          return enrolled[0]?.id || null;
        });
      }
    } catch {
      setError("حدث خطأ في الاتصال بالخادم");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetails();
  }, [studentId]);

  const handleToggleLock = async () => {
    if (!data?.student) return;
    const isBlocked = data.student.status !== "ACTIVE";
    if (
      !confirm(
        isBlocked
          ? `هل ترغب في فك الحظر عن "${data.student.name}"؟`
          : `هل ترغب في قفل حساب "${data.student.name}" فوراً؟`
      )
    ) {
      return;
    }

    setActionLoading(true);
    try {
      const res = await fetch("/api/admin/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: data.student.id, action: "TOGGLE_LOCK" }),
      });
      if (res.ok) {
        await fetchDetails();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.error || "فشل تحديث حالة الحساب");
      }
    } catch {
      alert("خطأ في الاتصال بالخادم");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteDevice = async (deviceId: string) => {
    if (!data?.student) return;
    if (!confirm("هل أنت متأكد من حذف هذا الجهاز؟")) return;
    setActionLoading(true);
    try {
      const res = await fetch("/api/admin/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: data.student.id,
          action: "DELETE_DEVICE",
          deviceId,
        }),
      });
      if (res.ok) {
        await fetchDetails();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.error || "فشل حذف الجهاز");
      }
    } catch {
      alert("خطأ في الاتصال بالخادم");
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-slate-400 text-sm" dir="rtl">
        جاري تحميل ملف الطالب وسجل المواد والحصص والامتحانات...
      </div>
    );
  }

  if (error || !data?.student) {
    return (
      <div className="space-y-4" dir="rtl">
        <Link
          href="/admin/students"
          className="inline-flex items-center gap-2 text-xs text-blue-400 hover:text-blue-300"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى قائمة الطلاب</span>
        </Link>
        <div className="bg-red-950/30 border border-red-500/30 rounded-2xl p-6 text-red-300 text-sm">
          {error || "لم يتم العثور على الطالب."}
        </div>
      </div>
    );
  }

  const { student, devices = [], purchases = [], auditLogs = [], enrolledSubjects = [] } = data;
  const isBlocked = student.status !== "ACTIVE";
  const selectedSubject =
    enrolledSubjects.find((s: any) => s.id === selectedSubjectId) || enrolledSubjects[0] || null;

  const totalVideosAcrossAll = enrolledSubjects.reduce(
    (sum: number, s: any) => sum + (s.summary?.totalVideos || 0),
    0
  );
  const completedVideosAcrossAll = enrolledSubjects.reduce(
    (sum: number, s: any) => sum + (s.summary?.completedVideos || 0),
    0
  );
  const totalExamsAcrossAll = enrolledSubjects.reduce(
    (sum: number, s: any) => sum + (s.summary?.totalExams || 0),
    0
  );
  const attemptedExamsAcrossAll = enrolledSubjects.reduce(
    (sum: number, s: any) => sum + (s.summary?.attemptedExams || 0),
    0
  );

  return (
    <div className="space-y-6" dir="rtl">
      {/* شريط التنقل العلوي */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <Link
            href="/admin/students"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition-colors"
          >
            <ArrowRight className="w-4 h-4" />
            <span>قائمة الطلاب</span>
          </Link>
          <Link
            href="/admin/search"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition-colors"
          >
            <span>البحث الشامل</span>
          </Link>
        </div>

        <button
          onClick={fetchDetails}
          disabled={actionLoading}
          className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white text-xs flex items-center gap-1.5"
        >
          <RefreshCw className="w-4 h-4" />
          <span>تحديث البيانات</span>
        </button>
      </div>

      {/* بطاقة الهوية والقسم والمعلومات الأساسية من فوق */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-11 h-11 rounded-2xl bg-blue-600/20 border border-blue-500/30 text-blue-400 flex items-center justify-center">
                <User className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-white">{student.name}</h1>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      isBlocked
                        ? "bg-red-500/20 text-red-400 border border-red-500/30"
                        : "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                    }`}
                  >
                    {isBlocked ? `موقوف (${student.status})` : "حساب نشط"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-blue-950/70 border border-blue-800/50 text-blue-300 text-xs font-bold">
                    <GraduationCap className="w-3.5 h-3.5" />
                    <span>{student.academicLevel?.name || "فرقة غير محددة"}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-950/70 border border-indigo-700/50 text-indigo-300 text-xs font-bold">
                    <span>
                      القسم:{" "}
                      {student.department
                        ? DEPT_LABELS[student.department] || student.department
                        : "غير محدد"}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {student.phone && (
              <a
                href={`https://wa.me/2${student.phone.replace(/^0/, "")}`}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-600/30 text-xs font-bold flex items-center gap-1.5 transition-all"
              >
                <MessageCircle className="w-4 h-4" />
                <span>مراسلة واتساب</span>
              </a>
            )}
            <button
              onClick={handleToggleLock}
              disabled={actionLoading}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-50 ${
                isBlocked
                  ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                  : "bg-red-500/15 hover:bg-red-600 text-red-300 hover:text-white border border-red-500/30"
              }`}
            >
              {isBlocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              <span>{isBlocked ? "فك الحظر الآن" : "قفل الحساب أمنياً"}</span>
            </button>
          </div>
        </div>

        {/* بيانات التواصل والملخص الرقمي */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80 text-xs">
          <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="text-slate-400 flex items-center gap-1.5 mb-1">
              <Mail className="w-3.5 h-3.5 text-slate-500" />
              <span>البريد الإلكتروني</span>
            </div>
            <div className="font-mono text-white truncate">{student.email}</div>
            <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1.5" dir="ltr">
              <Phone className="w-3 h-3 text-slate-500" />
              <span>{student.phone || "بدون رقم"}</span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="text-slate-400 flex items-center gap-1.5 mb-1">
              <BookOpen className="w-3.5 h-3.5 text-blue-400" />
              <span>المواد المسجلة</span>
            </div>
            <div className="text-xl font-black text-white">{enrolledSubjects.length} مادة</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              تاريخ التسجيل: {new Date(student.createdAt).toLocaleDateString("ar-EG")}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="text-slate-400 flex items-center gap-1.5 mb-1">
              <PlayCircle className="w-3.5 h-3.5 text-emerald-400" />
              <span>إنجاز المحاضرات</span>
            </div>
            <div className="text-xl font-black text-white">
              {completedVideosAcrossAll} / {totalVideosAcrossAll} فيديو
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              الامتحانات المؤداة: {attemptedExamsAcrossAll} / {totalExamsAcrossAll}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
            <div className="text-slate-400 flex items-center gap-1.5 mb-1">
              <Smartphone className="w-3.5 h-3.5 text-indigo-400" />
              <span>الأجهزة المرتبطة</span>
            </div>
            <div className="text-xl font-black text-white">
              {devices.length} / {student.maxAllowedDevices}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
              {student.phoneType || devices[0]?.deviceName || "لم يُسجل جهاز بعد"}
            </div>
          </div>
        </div>
      </div>

      {/* قسم المواد المسجلها الطالب (اضغط على أي مادة لعرض تفاصيلها) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-400" />
            <span>المواد المسجلها الطالب ({enrolledSubjects.length})</span>
          </h2>
          <span className="text-[11px] text-slate-400">
            اضغط على أي مادة لعرض حالة مشاهدة الحصص والامتحانات بالكامل
          </span>
        </div>

        {enrolledSubjects.length === 0 ? (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
            هذا الطالب غير مشترك في أي مادة مفعلة حتى الآن.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {enrolledSubjects.map((subj: any) => {
              const isSelected = selectedSubject?.id === subj.id;
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => {
                    setSelectedSubjectId(subj.id);
                    setSubjectTab("LESSONS");
                  }}
                  className={`text-right p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                    isSelected
                      ? "bg-blue-950/50 border-blue-500 shadow-lg shadow-blue-950/40"
                      : "bg-slate-900/80 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-sm text-white leading-snug">{subj.name}</div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 shrink-0">
                        الترم {subj.term}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-950/80 text-indigo-300 border border-indigo-800/40">
                        {DEPT_LABELS[subj.department || "GENERAL"] || subj.department}
                      </span>
                      {subj.enrollment && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-950/60 text-emerald-300 border border-emerald-800/40">
                          {PAYMENT_METHOD_LABELS[subj.enrollment.paymentMethod] ||
                            subj.enrollment.paymentMethod}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 w-full">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300">
                        الحصص: <strong className="text-white">{subj.summary.completedVideos}</strong> /{" "}
                        {subj.summary.totalVideos} فيديو
                      </span>
                      <span className="font-bold text-blue-400">{subj.summary.watchPercent}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-l from-blue-500 to-emerald-500 rounded-full transition-all"
                        style={{ width: `${subj.summary.watchPercent}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>
                        الامتحانات: {subj.summary.attemptedExams} / {subj.summary.totalExams}
                      </span>
                      <span>
                        الناجحة: {subj.summary.passedExams}
                        {subj.summary.avgScorePercent !== null
                          ? ` • المتوسط ${subj.summary.avgScorePercent}%`
                          : ""}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* لوحة تفاصيل المادة المختارة */}
      {selectedSubject && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-white">تفاصيل مادة: {selectedSubject.name}</h3>
                {selectedSubject.code && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-mono text-[11px]">
                    {selectedSubject.code}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1">
                متابعة دقيقة لكل درس وفيديو (سمع الحصة ولا لا) وكل امتحان ودرجة الطالب.
              </p>
            </div>

            {/* أزرار التبديل بين الحصص والامتحانات */}
            <div className="bg-slate-950 border border-slate-800 p-1 rounded-xl inline-flex items-center gap-1 text-xs self-start">
              <button
                type="button"
                onClick={() => setSubjectTab("LESSONS")}
                className={`px-3.5 py-2 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
                  subjectTab === "LESSONS"
                    ? "bg-blue-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <PlayCircle className="w-4 h-4" />
                <span>الحصص والمشاهدات ({selectedSubject.summary.totalLessons})</span>
              </button>
              <button
                type="button"
                onClick={() => setSubjectTab("EXAMS")}
                className={`px-3.5 py-2 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
                  subjectTab === "EXAMS"
                    ? "bg-blue-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Trophy className="w-4 h-4" />
                <span>الامتحانات ({selectedSubject.summary.totalExams})</span>
              </button>
            </div>
          </div>

          {/* ملخص سريع داخل المادة */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-emerald-950/25 border border-emerald-800/30">
              <div className="text-emerald-300/80 text-[11px]">فيديوهات مكتملة</div>
              <div className="text-lg font-black text-emerald-400 mt-0.5">
                {selectedSubject.summary.completedVideos}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-amber-950/25 border border-amber-800/30">
              <div className="text-amber-300/80 text-[11px]">شاهد جزءاً منها</div>
              <div className="text-lg font-black text-amber-400 mt-0.5">
                {selectedSubject.summary.inProgressVideos}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-red-950/25 border border-red-800/30">
              <div className="text-red-300/80 text-[11px]">لم يبدأ مشاهدتها</div>
              <div className="text-lg font-black text-red-400 mt-0.5">
                {selectedSubject.summary.unwatchedVideos}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-blue-950/25 border border-blue-800/30">
              <div className="text-blue-300/80 text-[11px]">إجمالي وقت المشاهدة</div>
              <div className="text-lg font-black text-blue-400 font-mono mt-0.5">
                {formatDuration(selectedSubject.summary.totalWatchedSeconds)}
              </div>
            </div>
          </div>

          {/* تبويب الحصص والمشاهدات */}
          {subjectTab === "LESSONS" && (
            <div className="space-y-4">
              {selectedSubject.lessons.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  لا توجد حصص مضافة في هذه المادة حتى الآن.
                </div>
              ) : (
                selectedSubject.lessons.map((lesson: any, idx: number) => (
                  <div
                    key={lesson.id}
                    className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-slate-800 text-blue-400 font-bold text-xs flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <h4 className="text-sm font-bold text-white">{lesson.title}</h4>
                        {!lesson.isPublished && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-800 text-slate-400">
                            مسودة
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        سمع {lesson.completedVideos} من {lesson.totalVideos} فيديو
                      </span>
                    </div>

                    {/* فيديوهات الحصة */}
                    {lesson.videos.length === 0 ? (
                      <div className="text-[11px] text-slate-500">لا توجد فيديوهات في هذا الدرس.</div>
                    ) : (
                      <div className="space-y-2">
                        {lesson.videos.map((vid: any) => {
                          const badge =
                            vid.status === "COMPLETED"
                              ? {
                                  label: "سمع الحصة بالكامل",
                                  cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
                                  icon: <CheckCircle2 className="w-3.5 h-3.5" />,
                                }
                              : vid.status === "IN_PROGRESS"
                              ? {
                                  label: `سمع جزءاً (${vid.progressPercent}%)`,
                                  cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
                                  icon: <PauseCircle className="w-3.5 h-3.5" />,
                                }
                              : {
                                  label: "لم يسمع بعد",
                                  cls: "bg-red-500/15 text-red-400 border-red-500/30",
                                  icon: <XCircle className="w-3.5 h-3.5" />,
                                };

                          return (
                            <div
                              key={vid.id}
                              className="p-3 rounded-xl bg-slate-900/90 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                            >
                              <div className="space-y-1 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-slate-100">{vid.title}</span>
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}
                                  >
                                    {badge.icon}
                                    <span>{badge.label}</span>
                                  </span>
                                </div>
                                <div className="w-full max-w-md h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      vid.status === "COMPLETED"
                                        ? "bg-emerald-500"
                                        : vid.status === "IN_PROGRESS"
                                        ? "bg-amber-400"
                                        : "bg-slate-700"
                                    }`}
                                    style={{ width: `${vid.progressPercent}%` }}
                                  />
                                </div>
                              </div>

                              <div className="text-[11px] text-slate-400 flex flex-wrap sm:flex-col sm:items-end gap-x-4 gap-y-0.5 font-mono">
                                <span>
                                  المشاهد: {formatDuration(vid.watchedSeconds)} /{" "}
                                  {vid.durationSeconds ? formatDuration(vid.durationSeconds) : "--:--"}
                                </span>
                                <span className="font-sans">
                                  {vid.lastWatchedAt
                                    ? `آخر مشاهدة: ${new Date(vid.lastWatchedAt).toLocaleString("ar-EG")}`
                                    : "لم يفتح الفيديو"}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* المذكرات والملفات المرفقة بالدرس */}
                    {lesson.files.length > 0 && (
                      <div className="pt-2 border-t border-slate-800/60 flex flex-wrap gap-2">
                        {lesson.files.map((f: any) => (
                          <span
                            key={f.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300"
                          >
                            <FileText className="w-3.5 h-3.5 text-rose-400" />
                            <span>{f.title}</span>
                            <span className="text-[10px] text-slate-500">
                              ({formatBytes(f.fileSize)})
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* تبويب الامتحانات */}
          {subjectTab === "EXAMS" && (
            <div className="space-y-3">
              {selectedSubject.exams.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  لا توجد امتحانات مضافة في هذه المادة حتى الآن.
                </div>
              ) : (
                selectedSubject.exams.map((exam: any) => {
                  const att = exam.attempt;
                  const scorePct =
                    att && typeof att.score === "number" && exam.totalMarks > 0
                      ? Math.round((att.score / exam.totalMarks) * 100)
                      : null;

                  return (
                    <div
                      key={exam.id}
                      className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{exam.title}</span>
                          {!att ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300">
                              لم يدخل الامتحان بعد
                            </span>
                          ) : att.status === "IN_PROGRESS" ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              يمتحن حالياً
                            </span>
                          ) : att.isPassed ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                              ناجح ({att.status})
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/30">
                              راسب ({att.status})
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
                          <span>المدة: {exam.durationMinutes} دقيقة</span>
                          <span>درجة النجاح: {exam.passMarks} / {exam.totalMarks}</span>
                          {att && (
                            <>
                              <span>
                                الأسئلة المجاب عنها: {att.answeredCount} / {att.assignedCount}
                              </span>
                              <span
                                className={
                                  att.tabSwitchCount > 0 ? "text-amber-300 font-bold" : undefined
                                }
                              >
                                محاولات مغادرة التاب: {att.tabSwitchCount}
                              </span>
                            </>
                          )}
                        </div>

                        {att && (
                          <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-4">
                            <span>بدأ: {new Date(att.startedAt).toLocaleString("ar-EG")}</span>
                            {att.submittedAt && (
                              <span>سلم: {new Date(att.submittedAt).toLocaleString("ar-EG")}</span>
                            )}
                            {att.ipAddress && <span className="font-mono">IP: {att.ipAddress}</span>}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {att && typeof att.score === "number" ? (
                          <div className="px-4 py-2.5 rounded-2xl bg-slate-900 border border-slate-800 text-center min-w-[110px]">
                            <div className="text-[10px] text-slate-400">الدرجة</div>
                            <div className="text-lg font-black text-white">
                              {att.score} / {exam.totalMarks}
                            </div>
                            {scorePct !== null && (
                              <div className="text-[11px] font-bold text-blue-400">{scorePct}%</div>
                            )}
                          </div>
                        ) : (
                          <div className="px-4 py-2.5 rounded-2xl bg-slate-900/60 border border-slate-800 text-slate-500 text-[11px]">
                            بدون درجة بعد
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* القسم السفلي الشامل: الأجهزة + المدفوعات + السجل الأمني */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Eye className="w-5 h-5 text-indigo-400" />
            <span>باقي تفاصيل الحساب</span>
          </h3>

          <div className="bg-slate-950 border border-slate-800 p-1 rounded-xl inline-flex items-center gap-1 text-xs">
            <button
              type="button"
              onClick={() => setAccountSectionTab("DEVICES")}
              className={`px-3 py-1.5 rounded-lg font-bold ${
                accountSectionTab === "DEVICES"
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              الأجهزة ({devices.length})
            </button>
            <button
              type="button"
              onClick={() => setAccountSectionTab("PAYMENTS")}
              className={`px-3 py-1.5 rounded-lg font-bold ${
                accountSectionTab === "PAYMENTS"
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              المشتريات ({purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setAccountSectionTab("AUDIT")}
              className={`px-3 py-1.5 rounded-lg font-bold ${
                accountSectionTab === "AUDIT"
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              السجل الأمني ({auditLogs.length})
            </button>
          </div>
        </div>

        {accountSectionTab === "DEVICES" && (
          <div className="space-y-2 text-xs">
            {devices.length === 0 ? (
              <div className="text-center py-6 text-slate-400">لا توجد أجهزة مسجلة حتى الآن.</div>
            ) : (
              devices.map((dev: any) => (
                <div
                  key={dev.id}
                  className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-blue-400" />
                      <span className="font-bold text-white">
                        {dev.deviceName || dev.deviceModel || "جهاز غير مسمى"}
                      </span>
                      {dev.isApproved ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
                          <ShieldCheck className="w-3 h-3" />
                          معتمد
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300">
                          <ShieldAlert className="w-3 h-3" />
                          بانتظار المراجعة
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-4 font-mono">
                      <span>IP: {dev.ipAddress}</span>
                      <span className="font-sans">
                        آخر نشاط: {new Date(dev.lastActiveAt).toLocaleString("ar-EG")}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleDeleteDevice(dev.id)}
                    className="p-2 rounded-xl bg-red-500/10 hover:bg-red-600 text-red-400 hover:text-white transition-all"
                    title="حذف الجهاز"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {accountSectionTab === "PAYMENTS" && (
          <div className="space-y-2 text-xs">
            {purchases.length === 0 ? (
              <div className="text-center py-6 text-slate-400">لا توجد معاملات مالية مسجلة.</div>
            ) : (
              purchases.map((p: any) => (
                <div
                  key={p.id}
                  className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-emerald-400" />
                      <span className="font-bold text-white">{p.subject?.name || p.subjectId}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          p.status === "COMPLETED"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : p.status === "PENDING"
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-red-500/15 text-red-400"
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-4">
                      <span>{PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}</span>
                      <span>التاريخ: {new Date(p.createdAt).toLocaleString("ar-EG")}</span>
                      {p.adminNotes && <span className="text-slate-300">ملاحظة: {p.adminNotes}</span>}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-white">
                    {p.amount} {p.currency}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {accountSectionTab === "AUDIT" && (
          <div className="space-y-2 text-xs">
            {auditLogs.length === 0 ? (
              <div className="text-center py-6 text-slate-400">لا توجد أحداث مسجلة في السجل الأمني.</div>
            ) : (
              auditLogs.map((log: any) => (
                <div
                  key={log.id}
                  className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      <span>{log.action}</span>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      <Clock className="w-3 h-3 inline ml-1" />
                      {new Date(log.createdAt).toLocaleString("ar-EG")}
                    </span>
                  </div>
                  <div className="text-slate-300">{log.reason}</div>
                  {log.adminNotes && (
                    <div className="text-[11px] text-emerald-400">ملاحظات الأدمن: {log.adminNotes}</div>
                  )}
                  <div className="text-[10px] text-slate-500 font-mono">IP: {log.ipAddress}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
