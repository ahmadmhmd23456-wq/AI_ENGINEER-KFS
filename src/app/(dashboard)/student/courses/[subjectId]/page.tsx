"use client";

import React, { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Video,
  FileText,
  FileQuestion,
  Play,
  Lock,
  Clock,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Calendar,
  RefreshCw,
  MessageCircle,
} from "lucide-react";
import SecureVideoPlayer from "@/components/video/SecureVideoPlayer";
import SecurePdfViewer from "@/components/pdf/SecurePdfViewer";
import {
  playCyberHover,
  playCyberClick,
  playWhoosh,
  playTargetLock,
} from "@/lib/sound";
import { formatDurationArabic, formatDurationCompact } from "@/lib/video-helper";

function formatCairoClock(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Africa/Cairo",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toLocaleString("ar-EG");
  }
}

function formatCountdownMs(ms: number): string {
  const totalSecs = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;
  if (h > 0) {
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export default function SubjectContentPage({
  params,
}: {
  params: Promise<{ subjectId: string }>;
}) {
  const router = useRouter();
  const { data: session } = useSession();
  const resolvedParams = use(params);
  const { subjectId } = resolvedParams;

  const [subject, setSubject] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [syncedNowMs, setSyncedNowMs] = useState(() => Date.now());

  // التبويب النشط: فيديوهات | ملفات | امتحانات
  const [activeTab, setActiveTab] = useState<"VIDEOS" | "FILES" | "EXAMS">("VIDEOS");

  // المشغل النشط
  const [selectedVideo, setSelectedVideo] = useState<any | null>(null);
  const [selectedFile, setSelectedFile] = useState<any | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    fetch(`/api/student/courses/${subjectId}`, { signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        if (data.error === "ACCOUNT_LOCKED") {
          router.replace("/locked");
          return;
        }
        if (data.error) {
          setError(data.error);
        } else {
          if (data.serverNow) {
            const serverMs = Date.parse(data.serverNow);
            if (Number.isFinite(serverMs)) {
              const offset = serverMs - Date.now();
              setServerOffsetMs(offset);
              setSyncedNowMs(Date.now() + offset);
            }
          }
          setSubject(data);
          // اختيار أول فيديو تلقائياً للمعاينة
          const firstVideo = data.lessons?.[0]?.videos?.[0];
          if (firstVideo) setSelectedVideo(firstVideo);
          const firstFile = data.lessons?.[0]?.files?.[0];
          if (firstFile) setSelectedFile(firstFile);
        }
        setLoading(false);
      })
      .catch((err: any) => {
        setError(
          err?.name === "AbortError"
            ? "انتهت مهلة الاتصال بسبب بطء الإنترنت. يرجى إعادة المحاولة."
            : "فشل تحميل محتوى المادة. تأكد من الاتصال بالإنترنت."
        );
        setLoading(false);
      })
      .finally(() => clearTimeout(timeoutId));

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [subjectId, router]);

  useEffect(() => {
    if (activeTab !== "EXAMS") return;
    setSyncedNowMs(Date.now() + serverOffsetMs);
    const ticker = setInterval(() => {
      setSyncedNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => clearInterval(ticker);
  }, [activeTab, serverOffsetMs]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-xs text-slate-400">جاري فتح محتويات المادة المشفرة...</p>
          <div className="eng-slow-network-hint mt-3 max-w-xs rounded-2xl border border-amber-500/30 bg-slate-900/90 p-4 space-y-2">
            <p className="text-xs font-bold text-amber-300">الاتصال يستغرق وقتاً أطول من المعتاد</p>
            <a
              href=""
              className="inline-block rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white"
            >
              إعادة تحميل الصفحة
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    const whatsappMsg = "السلام عليكم، أرغب في تفعيل مادة دراسية على منصة هندسة بعد التحويل.";
    const whatsappUrl = `https://wa.me/201002051553?text=${encodeURIComponent(whatsappMsg)}`;

    return (
      <div className="max-w-md mx-auto my-12 bg-slate-900 border border-slate-700/80 rounded-3xl p-6 sm:p-8 text-center shadow-2xl relative overflow-hidden" dir="rtl">
        <div className="absolute top-0 right-0 w-48 h-48 bg-emerald-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto mb-4">
          <Lock className="w-7 h-7" />
        </div>

        <h2 className="text-lg font-bold text-white mb-2">الكورس مغلق حالياً</h2>
        <p className="text-xs text-slate-300 leading-relaxed mb-4">
          هذا المحتوى يتطلب تفعيل الاشتراك يدوياً من قِبل <span className="font-bold text-white">م/ أحمد</span> بعد تأكيد التحويل لضمان حقوقك وأمان حسابك.
        </p>

        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400 mb-5 space-y-2">
          <div className="flex items-center justify-between">
            <span>اسم المستلم:</span>
            <span className="font-bold text-white">sobhy m</span>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
            <span>رقم فودافون كاش / انستا باي:</span>
            <span className="text-emerald-400 font-mono font-bold text-sm">01002051553</span>
          </div>
        </div>

        <div className="space-y-2">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={playCyberClick}
            className="w-full py-3 bg-[#30D158] hover:bg-[#38DC61] text-[#051a0b] rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
          >
            <MessageCircle className="w-4 h-4" />
            <span>إرسال إيصال التحويل عبر الواتساب لتفعيل الكورس</span>
          </a>

          <button
            onClick={() => {
              playCyberClick();
              router.push("/student/courses");
            }}
            className="w-full py-2.5 bg-[#242731] hover:bg-[#2e323f] text-[#e5e5ea] border border-white/[0.08] rounded-xl text-xs font-semibold transition-all"
          >
            العودة لقائمة المواد
          </button>
        </div>
      </div>
    );
  }

  const studentName = session?.user?.name || "طالب هندسة";
  const studentPhone = (session?.user as any)?.phone || "01000000000";

  return (
    <div className="space-y-6" dir="rtl">
      {/* الترويسة والتنقل */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            onClick={() => router.push("/student/courses")}
            className="flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 font-medium mb-2"
          >
            <ArrowRight className="w-4 h-4" />
            <span>الرجوع للمواد</span>
          </button>
          <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <span>{subject.name}</span>
            <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400">
              {subject.code || "MTH"}
            </span>
          </h1>
        </div>

        {/* أزرار التبديل بين الأقسام الثلاثة */}
        <div className="bg-[#101218] p-1 rounded-2xl border border-white/[0.08] flex items-center gap-1 self-start sm:self-auto">
          <button
            onClick={() => {
              playWhoosh();
              setActiveTab("VIDEOS");
            }}
            onMouseEnter={playCyberHover}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === "VIDEOS"
                ? "bg-[#262934] text-[#f5f5f7] border border-white/[0.08]"
                : "text-[#8e8e93] hover:text-[#f5f5f7]"
            }`}
          >
            <Video className="w-4 h-4" />
            <span>الفيديوهات</span>
          </button>

          <button
            onClick={() => {
              playWhoosh();
              setActiveTab("FILES");
            }}
            onMouseEnter={playCyberHover}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === "FILES"
                ? "bg-[#262934] text-[#f5f5f7] border border-white/[0.08]"
                : "text-[#8e8e93] hover:text-[#f5f5f7]"
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>ملفات الـ PDF</span>
          </button>

          <button
            onClick={() => {
              playWhoosh();
              setActiveTab("EXAMS");
            }}
            onMouseEnter={playCyberHover}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === "EXAMS"
                ? "bg-[#262934] text-[#f5f5f7] border border-white/[0.08]"
                : "text-[#8e8e93] hover:text-[#f5f5f7]"
            }`}
          >
            <FileQuestion className="w-4 h-4" />
            <span>الامتحانات</span>
          </button>
        </div>
      </div>

      {/* قسم 1: الفيديوهات والمحاضرات */}
      {activeTab === "VIDEOS" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* مشغل الفيديو مع الوترمارك */}
          <div className="lg:col-span-2 space-y-4">
            {selectedVideo ? (
              <div>
                <SecureVideoPlayer
                  videoId={selectedVideo.id}
                  videoTitle={selectedVideo.title}
                  studentName={studentName}
                  studentPhone={studentPhone}
                />
                <div className="mt-4 p-4 bg-slate-900 border border-slate-800 rounded-2xl">
                  <h3 className="text-base font-bold text-white mb-1">{selectedVideo.title}</h3>
                  <p className="text-xs text-slate-400">
                    مدة المحاضرة: {formatDurationArabic(selectedVideo.durationSeconds)} • مشغل آمن
                  </p>
                </div>
              </div>
            ) : (
              <div className="aspect-video bg-slate-950 rounded-2xl border border-slate-800 flex items-center justify-center text-xs text-slate-500">
                اختر حصة من القائمة لبدء المشاهدة
              </div>
            )}
          </div>

          {/* قائمة الحصص والمحاضرات */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-4 h-fit">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Video className="w-4 h-4 text-blue-400" />
              <span>فهرس المحاضرات</span>
            </h3>

            <div className="space-y-3">
              {subject.lessons?.map((lesson: any, idx: number) => (
                <div key={lesson.id} className="space-y-2">
                  <div className="text-xs font-bold text-slate-300">
                    {idx + 1}. {lesson.title}
                  </div>

                  {lesson.videos?.map((vid: any) => {
                    const isSelected = selectedVideo?.id === vid.id;
                    return (
                      <button
                        key={vid.id}
                        onClick={() => setSelectedVideo(vid)}
                        className={`w-full p-3 rounded-xl border text-right transition-all flex items-center justify-between text-xs ${
                          isSelected
                            ? "bg-blue-600 text-white font-bold border-blue-500 shadow-md shadow-blue-600/20"
                            : "bg-slate-950/60 border-slate-800/80 text-slate-300 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Play className="w-3.5 h-3.5" />
                          <span className="truncate">{vid.title}</span>
                        </div>
                        <span className="text-[10px] opacity-75 font-mono">
                          {formatDurationCompact(vid.durationSeconds)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* قسم 2: ملفات الـ PDF والشيتات */}
      {activeTab === "FILES" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            {selectedFile ? (
              <SecurePdfViewer
                fileId={selectedFile.id}
                studentName={studentName}
                studentPhone={studentPhone}
              />
            ) : (
              <div className="h-96 bg-slate-950 rounded-2xl border border-slate-800 flex items-center justify-center text-xs text-slate-500">
                اختر ملخصاً أو شيتاً للمعاينة
              </div>
            )}
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-4 h-fit">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-400" />
              <span>الشيتات والملخصات المتاحة</span>
            </h3>

            <div className="space-y-2.5">
              {subject.lessons?.flatMap((l: any) => l.files || []).map((file: any) => {
                const isSelected = selectedFile?.id === file.id;
                return (
                  <button
                    key={file.id}
                    onClick={() => setSelectedFile(file)}
                    className={`w-full p-3 rounded-xl border text-right transition-all flex items-center justify-between text-xs ${
                      isSelected
                        ? "bg-emerald-600 text-white font-bold border-emerald-500 shadow-md shadow-emerald-600/20"
                        : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <FileText className="w-4 h-4 text-emerald-400" />
                      <span className="truncate">{file.title}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* قسم 3: الامتحانات والاختبارات التفاعلية (مرتبة رأسياً تحت بعضها) */}
      {activeTab === "EXAMS" && (
        <div className="space-y-4">
          {subject.exams?.map((exam: any, idx: number) => {
            const attempt = exam.attempts?.[0];
            const isCompleted = attempt && (attempt.status === "SUBMITTED" || attempt.status === "TIMED_OUT");
            const isInProgress = attempt && attempt.status === "IN_PROGRESS";
            const startMs = Date.parse(exam.windowStartTime);
            const endMs = Date.parse(exam.windowEndTime);
            const hasNotStarted = Number.isFinite(startMs) && syncedNowMs < startMs;
            const hasEnded = Number.isFinite(endMs) && syncedNowMs >= endMs;
            const remainingMs = Number.isFinite(endMs) ? Math.max(0, endMs - syncedNowMs) : 0;
            const isLastMinute = !hasNotStarted && !hasEnded && remainingMs <= 60_000;

            return (
              <div
                key={exam.id}
                className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-5 hover:border-slate-700 transition-all"
              >
                <div className="flex items-start gap-4 flex-1">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 font-mono font-bold text-sm flex items-center justify-center flex-shrink-0">
                    {idx < 9 ? `0${idx + 1}` : idx + 1}
                  </div>

                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-white">{exam.title}</h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                        محاولة واحدة فقط
                      </span>

                      {isCompleted ? (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          الدرجة: {attempt.score} من {exam.totalMarks}
                        </span>
                      ) : hasNotStarted ? (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-500/15 text-blue-300 border border-blue-500/30 font-mono">
                          يفتح خلال {formatCountdownMs(startMs - syncedNowMs)}
                        </span>
                      ) : hasEnded ? (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-500/15 text-red-300 border border-red-500/30">
                          انتهى الموعد العالمي
                        </span>
                      ) : (
                        <>
                          {isInProgress && (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                              المحاولة جارية الآن
                            </span>
                          )}
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold border font-mono inline-flex items-center gap-1.5 ${
                              isLastMinute
                                ? "bg-red-600/25 text-red-300 border-red-500/60 animate-pulse"
                                : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            <span>
                              {isLastMinute
                                ? `باقي أقل من دقيقة (${formatCountdownMs(remainingMs)})`
                                : `باقي على الإغلاق: ${formatCountdownMs(remainingMs)}`}
                            </span>
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed max-w-2xl">
                      {exam.description || "اختبار متزامن بالساعة العالمية بنظام السحب العشوائي؛ يُغلق تلقائياً لدى جميع الطلاب في موعد الإغلاق المحدد."}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 pt-1">
                      <div className="flex items-center gap-1.5 text-emerald-300">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          يبدأ: {formatCairoClock(exam.windowStartTime)} ← يغلق للجميع: {formatCairoClock(exam.windowEndTime)}
                        </span>
                      </div>
                      <span>•</span>
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-blue-400" />
                        <span>نطاق الموعد: {exam.durationMinutes} دقيقة</span>
                      </div>
                      <span>•</span>
                      <div className="flex items-center gap-1.5">
                        <FileQuestion className="w-3.5 h-3.5 text-indigo-400" />
                        <span>{exam.questionsToSelect} أسئلة عشوائية</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* زر البدء أو الاستئناف أو مراجعة الإجابات بعد انتهاء الوقت */}
                <div className="flex-shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-slate-800">
                  {isCompleted ? (
                    hasEnded ? (
                      <button
                        onClick={() => {
                          router.push(`/student/courses/${subject.id}/exams/${exam.id}`);
                        }}
                        className="py-2.5 px-5 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/35 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>مراجعة الإجابات والنتيجة</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          router.push(`/student/courses/${subject.id}/exams/${exam.id}`);
                        }}
                        className="py-2.5 px-5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                      >
                        <Clock className="w-4 h-4 text-amber-400" />
                        <span>عرض النتيجة (الإجابات بعد انتهاء الوقت)</span>
                      </button>
                    )
                  ) : hasNotStarted ? (
                    <button
                      disabled
                      className="py-2.5 px-5 bg-slate-800/80 text-slate-400 border border-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
                    >
                      <Clock className="w-4 h-4 text-blue-400" />
                      <span>في انتظار موعد البدء</span>
                    </button>
                  ) : hasEnded && !isInProgress ? (
                    <button
                      disabled
                      className="py-2.5 px-5 bg-slate-800/80 text-slate-400 border border-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
                    >
                      <AlertCircle className="w-4 h-4 text-red-400" />
                      <span>انتهى وقت الامتحان</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        playTargetLock();
                        router.push(`/student/courses/${subject.id}/exams/${exam.id}`);
                      }}
                      onMouseEnter={playCyberHover}
                      className="py-2.5 px-6 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-lg shadow-blue-600/25 whitespace-nowrap hover:scale-105 active:scale-95"
                    >
                      <Play className="w-4 h-4" />
                      <span>
                        {isInProgress && hasEnded
                          ? "عرض النتيجة النهائية"
                          : isInProgress
                          ? "استئناف الامتحان"
                          : "بدء الامتحان الآن"}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
