"use client";

import React, { useState, useEffect } from "react";
import {
  FileQuestion,
  Plus,
  Clock,
  Trophy,
  CheckCircle2,
  BookOpen,
  Calendar,
  X,
  UploadCloud,
  FileText,
  Sparkles,
  RefreshCw,
  Lightbulb,
  Trash2,
} from "lucide-react";
import LatexRenderer from "@/components/common/LatexRenderer";
import { splitPdfForUpload } from "@/lib/pdf-client-splitter";

function toLocalDatetimeInput(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatExamClock(value: Date | string): string {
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

export default function AdminExamsPage() {
  const [exams, setExams] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<"EXAMS" | "BANK">("EXAMS");
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState("");

  // مودال إنشاء أو تعديل امتحان
  const [isExamModalOpen, setIsExamModalOpen] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examForm, setExamForm] = useState(() => ({
    subjectId: "",
    title: "",
    description: "",
    durationMinutes: "60",
    totalMarks: "10",
    passMarks: "5",
    questionsToSelect: "5",
    windowStartTime: toLocalDatetimeInput(new Date()),
    windowEndTime: toLocalDatetimeInput(new Date(Date.now() + 60 * 60 * 1000)),
  }));
  const [examQuestionSource, setExamQuestionSource] = useState<"PDF" | "BANK">("PDF");
  const [examPdfFile, setExamPdfFile] = useState<File | null>(null);
  const [examPdfExtractMode, setExamPdfExtractMode] = useState<"ALL" | "COUNT">("ALL");
  const [examPdfPoolCount, setExamPdfPoolCount] = useState("20");
  const [isSubmittingExam, setIsSubmittingExam] = useState(false);

  // مودال رفع PDF لامتحان قائم
  const [pdfUploadExam, setPdfUploadExam] = useState<any | null>(null);
  const [standalonePdfFile, setStandalonePdfFile] = useState<File | null>(null);
  const [standalonePdfExtractMode, setStandalonePdfExtractMode] = useState<"ALL" | "COUNT">("ALL");
  const [standalonePdfCount, setStandalonePdfCount] = useState("20");
  const [standalonePdfMode, setStandalonePdfMode] = useState<"REPLACE" | "APPEND">("REPLACE");
  const [isUploadingStandalonePdf, setIsUploadingStandalonePdf] = useState(false);
  const [pdfFeedbackMessage, setPdfFeedbackMessage] = useState<string | null>(null);
  const [pdfProgressText, setPdfProgressText] = useState<string | null>(null);

  // مودال استيراد PDF كامل لبنك الأسئلة مباشرة
  const [isBankPdfModalOpen, setIsBankPdfModalOpen] = useState(false);
  const [bankPdfSubjectId, setBankPdfSubjectId] = useState("");
  const [bankPdfFile, setBankPdfFile] = useState<File | null>(null);
  const [bankPdfExtractMode, setBankPdfExtractMode] = useState<"ALL" | "COUNT">("ALL");
  const [bankPdfCount, setBankPdfCount] = useState("30");
  const [bankPdfPoints, setBankPdfPoints] = useState("1");
  const [isUploadingBankPdf, setIsUploadingBankPdf] = useState(false);

  // مودال إضافة سؤال
  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);
  const [questionForm, setQuestionForm] = useState({
    subjectId: "",
    text: "",
    optA: "",
    optB: "",
    optC: "",
    optD: "",
    correctAnswer: "A",
    points: "2",
    explanation: "",
  });

  // مودال تقرير الامتحان
  const [selectedExamReport, setSelectedExamReport] = useState<any | null>(null);

  const fetchExamsData = () => {
    setLoading(true);
    let url = "/api/admin/exams";
    if (selectedSubjectFilter) url += `?subjectId=${selectedSubjectFilter}`;

    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        setExams(data.exams || []);
        setSubjects(data.subjects || []);
        setQuestions(data.questions || []);
        if (data.subjects?.length > 0 && !examForm.subjectId) {
          setExamForm((prev) => ({ ...prev, subjectId: data.subjects[0].id }));
          setQuestionForm((prev) => ({ ...prev, subjectId: data.subjects[0].id }));
          setBankPdfSubjectId((prev) => prev || data.subjects[0].id);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    fetchExamsData();
  }, [selectedSubjectFilter]);

  const uploadPdfForExam = async (params: {
    file: File;
    subjectId: string;
    examId?: string;
    questionCount: number;
    questionPoints?: number;
    mode?: "REPLACE" | "APPEND";
    extractMode?: "ALL" | "COUNT";
  }) => {
    setPdfProgressText("جاري قراءة صفحات ملف PDF وتجهيزها...");
    const { totalPages, chunks } = await splitPdfForUpload(params.file);
    const extractMode = params.extractMode || "COUNT";

    let totalExtracted = 0;
    let totalCreated = 0;
    let lastPool = null;
    let lastErrorMessage = "";

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const chunkMode = i === 0 ? params.mode || "REPLACE" : "APPEND";
      const targetForChunk =
        extractMode === "ALL"
          ? 40
          : Math.max(2, Math.ceil(params.questionCount / chunks.length));

      setPdfProgressText(
        chunks.length > 1
          ? `جاري تحليل الجزء ${i + 1} من ${chunks.length} (صفحات ${chunk.startPage}–${chunk.endPage} من ${totalPages}) — تم استخراج ${totalExtracted} سؤال حتى الآن...`
          : `جاري تحليل ملف PDF (${totalPages} صفحة) واستخراج الأسئلة بالذكاء الاصطناعي...`
      );

      const fd = new FormData();
      fd.append("file", chunk.file);
      fd.append("subjectId", params.subjectId);
      if (params.examId) fd.append("examId", params.examId);
      fd.append("questionCount", String(targetForChunk));
      if (params.questionPoints) fd.append("questionPoints", String(params.questionPoints));
      fd.append("mode", chunkMode);
      fd.append("extractMode", extractMode);

      const pdfRes = await fetch("/api/admin/exams/pdf-questions", {
        method: "POST",
        body: fd,
      });
      if (pdfRes.status === 413) {
        throw new Error("حجم جزء من ملف PDF تجاوز الحد المسموح للخادم.");
      }
      const pdfJson = await pdfRes.json().catch(() => ({}));
      if (!pdfRes.ok) {
        const msg = String(pdfJson.error || "فشل استخراج الأسئلة من ملف PDF");
        // في الملفات الكاملة متعددة الأجزاء: إذا لم يحتوِ جزء غلاف/فهرس على أسئلة نكمل لباقي الصفحات
        if (chunks.length > 1 && msg.includes("لم يتمكن الذكاء الاصطناعي من استخراج أسئلة صالحة")) {
          lastErrorMessage = msg;
          continue;
        }
        throw new Error(msg);
      }

      totalExtracted += Number(pdfJson.extractedCount || 0);
      totalCreated += Number(pdfJson.createdCount ?? pdfJson.extractedCount ?? 0);
      if (pdfJson.pool) lastPool = pdfJson.pool;
    }

    setPdfProgressText(null);
    if (totalExtracted === 0) {
      throw new Error(lastErrorMessage || "لم يتم العثور على أسئلة صالحة داخل هذا الملف.");
    }

    return {
      success: true,
      extractedCount: lastPool?.extractedCount || totalExtracted,
      createdCount: totalCreated,
      totalPages,
      chunksCount: chunks.length,
      message: `تم تحليل الملف بالكامل (${totalPages} صفحة${
        chunks.length > 1 ? ` في ${chunks.length} أجزاء` : ""
      }) واستخراج ${totalExtracted} سؤالاً بنجاح (أُضيف ${totalCreated} سؤالاً جديداً للبنك)!`,
    };
  };

  const handleBankPdfUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankPdfSubjectId || !bankPdfFile) return;
    setIsUploadingBankPdf(true);
    setPdfFeedbackMessage(null);
    try {
      const out = await uploadPdfForExam({
        file: bankPdfFile,
        subjectId: bankPdfSubjectId,
        questionCount: parseInt(bankPdfCount, 10) || 30,
        questionPoints: parseFloat(bankPdfPoints) || 1,
        mode: "APPEND",
        extractMode: bankPdfExtractMode,
      });
      setPdfFeedbackMessage(out.message);
      setBankPdfFile(null);
      setIsBankPdfModalOpen(false);
      setActiveTab("BANK");
      fetchExamsData();
    } catch (err: any) {
      setPdfProgressText(null);
      alert(err?.message || "فشل استيراد ملف PDF إلى بنك الأسئلة");
    } finally {
      setIsUploadingBankPdf(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!confirm("هل تريد حذف هذا السؤال من بنك الأسئلة؟")) return;
    try {
      const res = await fetch(`/api/admin/questions?id=${encodeURIComponent(questionId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setQuestions((prev) => prev.filter((q) => q.id !== questionId));
      } else {
        alert("تعذر حذف السؤال");
      }
    } catch {
      alert("حدث خطأ بالاتصال");
    }
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExamId && examQuestionSource === "PDF" && !examPdfFile) {
      alert("يرجى اختيار ملف PDF للمادة لاستخراج أسئلة الامتحان منه، أو التبديل إلى بنك الأسئلة الحالي.");
      return;
    }

    const startDate = new Date(examForm.windowStartTime);
    const endDate = new Date(examForm.windowEndTime);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      alert("يرجى تحديد موعد صحيح لبداية ونهاية الامتحان.");
      return;
    }
    if (endDate.getTime() <= startDate.getTime()) {
      alert("يجب أن يكون موعد غلق الامتحان بعد موعد بدايته.");
      return;
    }

    const computedDurationMinutes = Math.max(
      1,
      Math.round((endDate.getTime() - startDate.getTime()) / 60000)
    );

    setIsSubmittingExam(true);
    setPdfFeedbackMessage(null);
    try {
      const res = await fetch("/api/admin/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingExamId ? { id: editingExamId } : {}),
          subjectId: examForm.subjectId,
          title: examForm.title,
          description: examForm.description,
          totalMarks: examForm.totalMarks,
          passMarks: examForm.passMarks,
          questionsToSelect: examForm.questionsToSelect,
          durationMinutes: String(computedDurationMinutes),
          windowStartTime: startDate.toISOString(),
          windowEndTime: endDate.toISOString(),
        }),
      });

      const created = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(created.error || "فشل حفظ الامتحان");
        setIsSubmittingExam(false);
        return;
      }

      if (!editingExamId && examQuestionSource === "PDF" && examPdfFile && created?.exam?.id) {
        try {
          const minPool = Math.max(Number(examForm.questionsToSelect || 5), 5);
          const count = Math.max(parseInt(examPdfPoolCount, 10) || minPool * 2, minPool);
          const pdfOut = await uploadPdfForExam({
            file: examPdfFile,
            subjectId: examForm.subjectId,
            examId: created.exam.id,
            questionCount: count,
            mode: "REPLACE",
            extractMode: examPdfExtractMode,
          });
          setPdfFeedbackMessage(pdfOut.message || `تم إنشاء الامتحان واستخراج ${pdfOut.extractedCount} سؤالاً من ملف PDF بنجاح.`);
        } catch (pdfErr: any) {
          setPdfProgressText(null);
          alert(`تم إنشاء الامتحان بنجاح، لكن تعذر استخراج الأسئلة من PDF: ${pdfErr?.message || ""}`);
        }
      } else if (editingExamId) {
        setPdfFeedbackMessage("تم تحديث موعد وبيانات الامتحان بنجاح ومزامنة المحاولات الجارية بالساعة العالمية.");
      }

      setExamPdfFile(null);
      setEditingExamId(null);
      setIsExamModalOpen(false);
      fetchExamsData();
    } catch {
      alert("حدث خطأ بالاتصال");
    } finally {
      setIsSubmittingExam(false);
    }
  };

  const handleStandalonePdfUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfUploadExam || !standalonePdfFile) return;
    setIsUploadingStandalonePdf(true);
    setPdfFeedbackMessage(null);
    try {
      const minPool = Math.max(Number(pdfUploadExam.questionsToSelect || 5), 5);
      const count = Math.max(parseInt(standalonePdfCount, 10) || minPool * 2, minPool);
      const out = await uploadPdfForExam({
        file: standalonePdfFile,
        subjectId: pdfUploadExam.subjectId,
        examId: pdfUploadExam.id,
        questionCount: count,
        mode: standalonePdfMode,
        extractMode: standalonePdfExtractMode,
      });
      setPdfFeedbackMessage(out.message || `تم استخراج ${out.extractedCount} سؤالاً من ملف PDF بنجاح!`);
      setStandalonePdfFile(null);
      setPdfUploadExam(null);
      fetchExamsData();
    } catch (err: any) {
      setPdfProgressText(null);
      alert(err?.message || "فشل رفع وتحليل ملف PDF");
    } finally {
      setIsUploadingStandalonePdf(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const options = [
        { id: "A", text: questionForm.optA },
        { id: "B", text: questionForm.optB },
        { id: "C", text: questionForm.optC },
        { id: "D", text: questionForm.optD },
      ];

      const res = await fetch("/api/admin/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: questionForm.subjectId,
          text: questionForm.text,
          type: "MCQ",
          options,
          correctAnswer: questionForm.correctAnswer,
          points: questionForm.points,
          explanation: questionForm.explanation,
        }),
      });

      if (res.ok) {
        setIsQuestionModalOpen(false);
        fetchExamsData();
      } else {
        alert("فشل إضافة السؤال");
      }
    } catch {
      alert("حدث خطأ");
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* الترويسة والأزرار */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">الامتحانات وبنك الأسئلة</h1>
          <p className="text-xs text-slate-400 mt-1">
            إعداد الامتحانات العشوائية، ضبط نوافذ الوقت، مراقبة الغش، ومتابعة الدرجات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setBankPdfFile(null);
              setIsBankPdfModalOpen(true);
            }}
            className="px-3.5 py-2.5 bg-emerald-600/15 hover:bg-emerald-600 border border-emerald-500/35 text-emerald-300 hover:text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
          >
            <UploadCloud className="w-4 h-4" />
            <span>استيراد PDF كامل للبنك</span>
          </button>

          <button
            onClick={() => setIsQuestionModalOpen(true)}
            className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all"
          >
            <Plus className="w-4 h-4 text-indigo-400" />
            <span>إضافة سؤال للبنك</span>
          </button>

          <button
            onClick={() => {
              setEditingExamId(null);
              setExamPdfFile(null);
              const now = new Date();
              setExamForm((prev) => ({
                ...prev,
                subjectId: prev.subjectId || subjects[0]?.id || "",
                title: "",
                description: "",
                durationMinutes: "60",
                totalMarks: "10",
                passMarks: "5",
                questionsToSelect: "5",
                windowStartTime: toLocalDatetimeInput(now),
                windowEndTime: toLocalDatetimeInput(new Date(now.getTime() + 60 * 60 * 1000)),
              }));
              setIsExamModalOpen(true);
            }}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-lg shadow-blue-600/25"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء امتحان جديد</span>
          </button>
        </div>
      </div>

      {/* التبويبات والفلاتر */}
      {pdfFeedbackMessage && (
        <div className="bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 rounded-2xl px-4 py-3 text-xs font-bold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
            <span>{pdfFeedbackMessage}</span>
          </div>
          <button onClick={() => setPdfFeedbackMessage(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-4 items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab("EXAMS")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === "EXAMS"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                : "text-slate-400 hover:text-white"
            }`}
          >
            الامتحانات والتقارير ({exams.length})
          </button>

          <button
            onClick={() => setActiveTab("BANK")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === "BANK"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                : "text-slate-400 hover:text-white"
            }`}
          >
            بنك الأسئلة ({questions.length})
          </button>
        </div>

        <select
          value={selectedSubjectFilter}
          onChange={(e) => setSelectedSubjectFilter(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 w-full sm:w-64"
        >
          <option value="">جميع المواد</option>
          {subjects.map((sub) => (
            <option key={sub.id} value={sub.id}>
              {sub.name}
            </option>
          ))}
        </select>
      </div>

      {/* قسم 1: بطاقات الامتحانات (مرتبة رأسياً تحت بعضها) */}
      {activeTab === "EXAMS" && (
        <div className="space-y-4">
          {loading && exams.length === 0 && (
            <div className="bg-slate-900/70 border border-slate-800 rounded-3xl p-8 flex items-center justify-center gap-2 text-xs text-slate-400">
              <RefreshCw className="w-4 h-4 animate-spin text-blue-400" />
              <span>جاري تحميل الامتحانات...</span>
            </div>
          )}
          {exams.map((exam, idx) => {
            const attemptsCount = exam.attempts?.length || 0;
            const scores = exam.attempts?.map((a: any) => Number(a.score)) || [];
            const avgScore = scores.length > 0 ? (scores.reduce((a: any, b: any) => a + b, 0) / scores.length).toFixed(1) : 0;
            const highestScore = scores.length > 0 ? Math.max(...scores) : 0;

            return (
              <div
                key={exam.id}
                className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:border-slate-700 transition-all"
              >
                <div className="flex items-start gap-4 flex-1">
                  <div className="w-11 h-11 rounded-2xl bg-blue-600/10 border border-blue-500/20 text-blue-400 font-mono font-bold text-sm flex items-center justify-center flex-shrink-0">
                    {idx < 9 ? `0${idx + 1}` : idx + 1}
                  </div>

                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-white">{exam.title}</h3>
                      <span className="text-[11px] font-bold text-blue-400 bg-blue-500/10 border border-blue-500/20 px-2.5 py-0.5 rounded-full">
                        {exam.subject?.name}
                      </span>
                      <span className="text-xs font-bold text-emerald-400 font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/20">
                        {exam.totalMarks} درجات
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed max-w-2xl">
                      {exam.description || "امتحان عشوائي بمحاولة واحدة ونافذة دخول محددة ومؤقت سيرفري."}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 pt-0.5">
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-blue-400" />
                        <span>إجمالي الموعد: {exam.durationMinutes} دقيقة (بالساعة العالمية)</span>
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1.5">
                        <FileQuestion className="w-3.5 h-3.5 text-indigo-400" />
                        <span>سحب {exam.questionsToSelect} أسئلة عشوائية</span>
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1.5 font-mono text-[11px] text-emerald-300">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          يفتح: {formatExamClock(exam.windowStartTime)} ← يغلق للجميع: {formatExamClock(exam.windowEndTime)}
                        </span>
                      </span>
                      {exam.pdfPool && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-0.5 rounded-full">
                            <FileText className="w-3 h-3" />
                            <span>
                              مصدر PDF: {exam.pdfPool.fileName} ({exam.pdfPool.extractedCount} سؤال عشوائي)
                            </span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* إحصائيات الامتحان وزر رفع PDF والتقرير */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-800/80 flex-shrink-0">
                  <div className="flex items-center justify-around sm:justify-start gap-4 bg-slate-950/80 px-4 py-2 rounded-2xl border border-slate-800 text-center text-xs">
                    <div>
                      <span className="font-bold font-mono text-white block">{attemptsCount}</span>
                      <span className="text-[10px] text-slate-400">ممتحن</span>
                    </div>
                    <div className="h-6 w-px bg-slate-800"></div>
                    <div>
                      <span className="font-bold font-mono text-emerald-400 block">{highestScore}</span>
                      <span className="text-[10px] text-slate-400">أعلى درجة</span>
                    </div>
                    <div className="h-6 w-px bg-slate-800"></div>
                    <div>
                      <span className="font-bold font-mono text-blue-400 block">{avgScore}</span>
                      <span className="text-[10px] text-slate-400">المتوسط</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingExamId(exam.id);
                      setExamPdfFile(null);
                      setExamForm({
                        subjectId: exam.subjectId,
                        title: exam.title,
                        description: exam.description || "",
                        durationMinutes: String(exam.durationMinutes || 60),
                        totalMarks: String(exam.totalMarks || 10),
                        passMarks: String(exam.passMarks || 5),
                        questionsToSelect: String(exam.questionsToSelect || 5),
                        windowStartTime: toLocalDatetimeInput(exam.windowStartTime),
                        windowEndTime: toLocalDatetimeInput(exam.windowEndTime),
                      });
                      setIsExamModalOpen(true);
                    }}
                    className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Calendar className="w-3.5 h-3.5 text-blue-400" />
                    <span>تعديل الموعد</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPdfUploadExam(exam);
                      setStandalonePdfFile(null);
                      setStandalonePdfCount(String(Math.max(Number(exam.questionsToSelect || 5) * 2, 10)));
                      setStandalonePdfMode(exam.pdfPool ? "APPEND" : "REPLACE");
                    }}
                    className="py-2.5 px-4 bg-emerald-600/15 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>{exam.pdfPool ? "تحديث/إضافة أسئلة PDF" : "رفع PDF للامتحان"}</span>
                  </button>

                  <button
                    onClick={() => setSelectedExamReport(exam)}
                    className="py-2.5 px-5 bg-blue-600/15 hover:bg-blue-600 text-blue-300 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap shadow-sm"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>تقرير النتائج ومراقبة الغش</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* قسم 2: بنك الأسئلة */}
      {activeTab === "BANK" && (
        <div className="space-y-4">
          <div className="bg-emerald-950/20 border border-emerald-500/25 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                <span>استيراد ملف PDF كامل إلى بنك أسئلة المادة</span>
              </div>
              <p className="text-[11px] text-slate-400">
                ارفع كتاباً أو ملزمة أو بنك أسئلة PDF بأي حجم؛ سيتم تقسيمه تلقائياً صفحةً بصفحة وإضافة أسئلته للبنك لتسحب منه الامتحانات عشوائياً.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setBankPdfFile(null);
                setIsBankPdfModalOpen(true);
              }}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 flex-shrink-0"
            >
              <UploadCloud className="w-4 h-4" />
              <span>رفع PDF كامل الآن</span>
            </button>
          </div>

          {questions.length === 0 ? (
            <div className="bg-slate-900/70 border border-slate-800 rounded-3xl p-10 text-center space-y-2">
              <FileQuestion className="w-10 h-10 text-slate-500 mx-auto" />
              <div className="text-sm font-bold text-white">بنك الأسئلة فارغ حالياً</div>
              <p className="text-xs text-slate-400">
                اضغط "رفع PDF كامل الآن" لاستخراج الأسئلة تلقائياً من ملف PDF أو أضف أسئلة يدوياً.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-blue-400 font-bold">سؤال #{idx + 1} ({q.subject?.name})</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-400">الدرجة: {q.points}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteQuestion(q.id)}
                        className="p-1 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                        title="حذف السؤال"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                <div className="text-sm font-bold text-white leading-relaxed">
                  <LatexRenderer content={q.text} />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {(q.options as any[])?.map((opt: any) => {
                    const isCorrect = opt.id === q.correctAnswer;
                    return (
                      <div
                        key={opt.id}
                        className={`p-2 rounded-xl border flex items-center gap-2 ${
                          isCorrect
                            ? "bg-emerald-600/15 border-emerald-500/40 text-emerald-300 font-bold"
                            : "bg-slate-950/60 border-slate-800 text-slate-400"
                        }`}
                      >
                        <span className="font-mono font-bold">{opt.id}.</span>
                        <span><LatexRenderer content={opt.text} /></span>
                      </div>
                    );
                  })}
                </div>

                {q.explanation && (
                  <div className="p-2.5 bg-blue-950/30 border border-blue-800/30 rounded-xl text-[11px] text-blue-300 flex items-start gap-1.5">
                    <span className="flex-shrink-0 inline-flex items-center gap-1 font-bold text-amber-300">
                      <span className="eng-icon-glow">
                        <Lightbulb className="w-3.5 h-3.5" />
                      </span>
                      <span>التفسير:</span>
                    </span>
                    <div><LatexRenderer content={q.explanation} /></div>
                  </div>
                )}
              </div>
            ))}
            </div>
          )}
        </div>
      )}

      {/* مودال تقرير نتائج الطلاب ومكافحة الغش */}
      {selectedExamReport && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl relative max-h-[85vh] flex flex-col">
            <button
              onClick={() => setSelectedExamReport(null)}
              className="absolute top-5 left-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-4">
              <h3 className="text-base font-bold text-white">{selectedExamReport.title}</h3>
              <p className="text-xs text-slate-400">
                تقرير أداء الطلاب ومعدل مغادرة التبويب (Anti-cheat tab switching).
              </p>
            </div>

            <div className="overflow-y-auto flex-1">
              {selectedExamReport.attempts?.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">لا توجد محاولات مكتملة بعد.</div>
              ) : (
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">الطالب</th>
                      <th className="py-2.5 px-3">الدرجة</th>
                      <th className="py-2.5 px-3">مرات تبديل التبويب (Tab switch)</th>
                      <th className="py-2.5 px-3">الحالة</th>
                      <th className="py-2.5 px-3">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {selectedExamReport.attempts?.map((a: any) => (
                      <tr key={a.id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 font-bold text-white">
                          {a.user?.name}
                          <span className="block text-[10px] text-slate-400 font-mono" dir="ltr">
                            {a.user?.phone}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-400 text-sm">
                          {a.score} / {selectedExamReport.totalMarks}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              a.tabSwitchCount > 0
                                ? "bg-red-500/20 text-red-400 border border-red-500/30 font-mono"
                                : "text-slate-400"
                            }`}
                          >
                            {a.tabSwitchCount} مرات
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              a.isPassed ? "bg-emerald-500/20 text-emerald-400" : "bg-red-500/20 text-red-400"
                            }`}
                          >
                            {a.isPassed ? "ناجح" : "راسب"}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-400">
                          {new Date(a.createdAt).toLocaleDateString("ar-EG")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* مودال إنشاء أو تعديل امتحان */}
      {isExamModalOpen && (() => {
        const startMs = new Date(examForm.windowStartTime).getTime();
        const endMs = new Date(examForm.windowEndTime).getTime();
        const computedMinutes =
          Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
            ? Math.max(1, Math.round((endMs - startMs) / 60000))
            : 0;

        const applyQuickWindowMinutes = (mins: number) => {
          const base = Number.isFinite(startMs) ? startMs : Date.now();
          setExamForm((prev) => ({
            ...prev,
            windowStartTime: Number.isFinite(startMs) ? prev.windowStartTime : toLocalDatetimeInput(new Date(base)),
            windowEndTime: toLocalDatetimeInput(new Date(base + mins * 60 * 1000)),
          }));
        };

        return (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => {
                setIsExamModalOpen(false);
                setEditingExamId(null);
              }}
              className="absolute top-5 left-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-4">
              {editingExamId ? "تعديل موعد وبيانات الامتحان" : "إنشاء امتحان جديد للمادة"}
            </h3>

            <form onSubmit={handleCreateExam} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">المادة:</label>
                <select
                  value={examForm.subjectId}
                  onChange={(e) => setExamForm({ ...examForm, subjectId: e.target.value })}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">عنوان الامتحان:</label>
                <input
                  type="text"
                  required
                  value={examForm.title}
                  onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
                  placeholder="مثال: كويز 1 على الفصل الأول (تفاضل وتكامل)"
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">إجمالي الدرجات:</label>
                  <input
                    type="number"
                    required
                    value={examForm.totalMarks}
                    onChange={(e) => setExamForm({ ...examForm, totalMarks: e.target.value })}
                    className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl font-mono text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">عدد الأسئلة المسحوبة:</label>
                  <input
                    type="number"
                    required
                    value={examForm.questionsToSelect}
                    onChange={(e) => setExamForm({ ...examForm, questionsToSelect: e.target.value })}
                    className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl font-mono text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="p-3.5 bg-blue-950/25 border border-blue-500/30 rounded-2xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-blue-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4" />
                    <span>توقيت الامتحان بالساعة العالمية (موحد للجميع)</span>
                  </span>
                  {computedMinutes > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/30 text-blue-200 font-mono text-[10px] font-bold">
                      {computedMinutes} دقيقة
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">موعد فتح الامتحان:</label>
                    <input
                      type="datetime-local"
                      required
                      value={examForm.windowStartTime}
                      onChange={(e) => setExamForm({ ...examForm, windowStartTime: e.target.value })}
                      className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">موعد غلق الامتحان للجميع:</label>
                    <input
                      type="datetime-local"
                      required
                      value={examForm.windowEndTime}
                      onChange={(e) => setExamForm({ ...examForm, windowEndTime: e.target.value })}
                      className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-slate-400 ml-1">ضبط سريع من وقت البداية:</span>
                  {[30, 45, 60, 90, 120].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => applyQuickWindowMinutes(mins)}
                      className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-blue-600/25 border border-slate-700 hover:border-blue-500/40 text-[10px] text-slate-200 font-mono transition-colors"
                    >
                      +{mins} د
                    </button>
                  ))}
                </div>

                <p className="text-[11px] text-slate-300 leading-relaxed">
                  يبدأ الامتحان وينتهي حسب <strong className="text-white">الساعة العالمية للخادم</strong>؛ يُغلق تلقائياً لدى جميع الطلاب في موعد الغلق المحدد أياً كان وقت دخول الطالب.
                </p>
              </div>

              {/* خيار تحديد مصدر أسئلة الامتحان عند الإنشاء فقط */}
              {!editingExamId && (
              <div className="space-y-2.5">
                <label className="block text-slate-300 font-bold">مصدر أسئلة الامتحان:</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExamQuestionSource("PDF")}
                    className={`p-2.5 rounded-xl border text-right transition-all flex items-center gap-2 ${
                      examQuestionSource === "PDF"
                        ? "bg-emerald-600/20 border-emerald-500 text-emerald-200 font-bold"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <UploadCloud className="w-4 h-4 flex-shrink-0 text-emerald-400" />
                    <span>رفع PDF للمادة (استخراج الأسئلة منه)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExamQuestionSource("BANK")}
                    className={`p-2.5 rounded-xl border text-right transition-all flex items-center gap-2 ${
                      examQuestionSource === "BANK"
                        ? "bg-blue-600/20 border-blue-500 text-blue-200 font-bold"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <BookOpen className="w-4 h-4 flex-shrink-0 text-blue-400" />
                    <span>من بنك الأسئلة الحالي للمادة</span>
                  </button>
                </div>

                {examQuestionSource === "PDF" && (
                  <div className="p-3.5 bg-emerald-950/25 border border-emerald-500/35 rounded-2xl space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-emerald-300 font-bold flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>اختر ملف PDF الذي ستُؤخذ منه أسئلة الامتحان:</span>
                      </label>
                    </div>

                    <input
                      type="file"
                      required={examQuestionSource === "PDF"}
                      accept="application/pdf,.pdf"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        setExamPdfFile(file);
                        const qSelect = Math.max(parseInt(examForm.questionsToSelect, 10) || 5, 5);
                        setExamPdfPoolCount(String(Math.max(qSelect * 2, 15)));
                      }}
                      className="w-full text-[11px] text-slate-300 file:ml-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:bg-emerald-600/20 file:text-emerald-300 file:font-bold hover:file:bg-emerald-600/30 cursor-pointer bg-slate-950/70 border border-emerald-500/20 rounded-xl p-2"
                    />

                    {examPdfFile && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setExamPdfExtractMode("ALL")}
                            className={`p-2 rounded-xl border font-semibold ${
                              examPdfExtractMode === "ALL"
                                ? "bg-emerald-600/25 border-emerald-500 text-emerald-200"
                                : "bg-slate-950 border-slate-800 text-slate-400"
                            }`}
                          >
                            استخراج جميع الأسئلة بالـ PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => setExamPdfExtractMode("COUNT")}
                            className={`p-2 rounded-xl border font-semibold ${
                              examPdfExtractMode === "COUNT"
                                ? "bg-emerald-600/25 border-emerald-500 text-emerald-200"
                                : "bg-slate-950 border-slate-800 text-slate-400"
                            }`}
                          >
                            استخراج عدد محدد
                          </button>
                        </div>

                        {examPdfExtractMode === "COUNT" && (
                          <div className="flex items-center justify-between gap-3">
                            <div className="text-[11px] text-slate-300">
                              إجمالي الأسئلة المستخرجة من الـ PDF (يُسحب منها{" "}
                              <span className="font-mono font-bold text-white">{examForm.questionsToSelect}</span> عشوائياً):
                            </div>
                            <input
                              type="number"
                              min={Math.max(Number(examForm.questionsToSelect || 1), 1)}
                              max={200}
                              value={examPdfPoolCount}
                              onChange={(e) => setExamPdfPoolCount(e.target.value)}
                              className="w-20 p-1.5 bg-slate-950 border border-emerald-500/40 rounded-lg font-mono text-white text-center"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {pdfProgressText && (
                      <div className="p-2 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[11px] flex items-center gap-2">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                        <span>{pdfProgressText}</span>
                      </div>
                    )}

                    <p className="text-[10px] text-slate-400">
                      يدعم ملفات PDF الكاملة بأي حجم أو عدد صفحات (يُقسَّم تلقائياً وتُستخرج الأسئلة مع توزيع الدرجات وسحب عشوائي لكل طالب).
                    </p>
                  </div>
                )}
              </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSubmittingExam}
                  onClick={() => {
                    setIsExamModalOpen(false);
                    setEditingExamId(null);
                  }}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-medium disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingExam}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold flex items-center gap-2 disabled:opacity-50"
                >
                  {isSubmittingExam && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isSubmittingExam
                      ? !editingExamId && examQuestionSource === "PDF" && examPdfFile
                        ? "جاري حفظ الامتحان وتحليل الـ PDF..."
                        : "جاري الحفظ..."
                      : editingExamId
                      ? "حفظ الموعد والتعديلات"
                      : "حفظ ونشر الامتحان"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* مودال رفع PDF لامتحان قائم */}
      {pdfUploadExam && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setPdfUploadExam(null)}
              className="absolute top-5 left-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <UploadCloud className="w-5 h-5 text-emerald-400" />
              <span>رفع ملف PDF للامتحان</span>
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              {pdfUploadExam.title} — يسحب <span className="font-mono font-bold text-white">{pdfUploadExam.questionsToSelect}</span> أسئلة عشوائياً من إجمالي <span className="font-mono font-bold text-emerald-400">{pdfUploadExam.totalMarks}</span> درجات.
            </p>

            <form onSubmit={handleStandalonePdfUpload} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1.5">اختر ملف PDF الكامل للمادة:</label>
                <input
                  type="file"
                  required
                  accept="application/pdf,.pdf"
                  onChange={(e) => setStandalonePdfFile(e.target.files?.[0] || null)}
                  className="w-full text-[11px] text-slate-300 file:ml-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:bg-emerald-600/20 file:text-emerald-300 file:font-bold hover:file:bg-emerald-600/30 cursor-pointer bg-slate-950 border border-slate-800 rounded-xl p-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setStandalonePdfExtractMode("ALL")}
                  className={`p-2 rounded-xl border text-[11px] font-semibold ${
                    standalonePdfExtractMode === "ALL"
                      ? "bg-emerald-600/20 border-emerald-500 text-emerald-200"
                      : "bg-slate-950 border-slate-800 text-slate-400"
                  }`}
                >
                  استخراج كل الأسئلة بالـ PDF
                </button>
                <button
                  type="button"
                  onClick={() => setStandalonePdfExtractMode("COUNT")}
                  className={`p-2 rounded-xl border text-[11px] font-semibold ${
                    standalonePdfExtractMode === "COUNT"
                      ? "bg-emerald-600/20 border-emerald-500 text-emerald-200"
                      : "bg-slate-950 border-slate-800 text-slate-400"
                  }`}
                >
                  استخراج عدد محدد
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {standalonePdfExtractMode === "COUNT" && (
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">عدد الأسئلة المستخرجة:</label>
                    <input
                      type="number"
                      min={Math.max(Number(pdfUploadExam.questionsToSelect || 1), 1)}
                      max={200}
                      value={standalonePdfCount}
                      onChange={(e) => setStandalonePdfCount(e.target.value)}
                      className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl font-mono text-white"
                    />
                  </div>
                )}
                <div className={standalonePdfExtractMode === "ALL" ? "col-span-2" : ""}>
                  <label className="block text-slate-300 font-medium mb-1">وضع الاستيراد:</label>
                  <select
                    value={standalonePdfMode}
                    onChange={(e) => setStandalonePdfMode(e.target.value as "REPLACE" | "APPEND")}
                    className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  >
                    <option value="REPLACE">اعتماد أسئلة هذا الـ PDF فقط للامتحان</option>
                    <option value="APPEND">إضافة على الأسئلة الحالية للامتحان</option>
                  </select>
                </div>
              </div>

              {pdfProgressText && (
                <div className="p-2.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[11px] flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                  <span>{pdfProgressText}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isUploadingStandalonePdf}
                  onClick={() => setPdfUploadExam(null)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-medium disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isUploadingStandalonePdf || !standalonePdfFile}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center gap-2 disabled:opacity-50"
                >
                  {isUploadingStandalonePdf && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isUploadingStandalonePdf ? "جاري قراءة الـ PDF واستخراج الأسئلة..." : "استخراج الأسئلة وربطها"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* مودال استيراد PDF كامل لبنك أسئلة المادة */}
      {isBankPdfModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              type="button"
              disabled={isUploadingBankPdf}
              onClick={() => setIsBankPdfModalOpen(false)}
              className="absolute top-5 left-5 text-slate-400 hover:text-white disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
              <UploadCloud className="w-5 h-5 text-emerald-400" />
              <span>استيراد ملف PDF كامل لبنك الأسئلة</span>
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              يقرأ الذكاء الاصطناعي كل صفحات الملف (بتقسيم تلقائي مهما كان حجم الملف كبير) ويضيف جميع الأسئلة لبنك المادة.
            </p>

            <form onSubmit={handleBankPdfUpload} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">المادة الدراسية:</label>
                <select
                  value={bankPdfSubjectId}
                  onChange={(e) => setBankPdfSubjectId(e.target.value)}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1.5">اختر ملف PDF الكامل (محاضرة / بنك أسئلة / كتاب):</label>
                <input
                  type="file"
                  required
                  accept="application/pdf,.pdf"
                  onChange={(e) => setBankPdfFile(e.target.files?.[0] || null)}
                  className="w-full text-[11px] text-slate-300 file:ml-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:bg-emerald-600/20 file:text-emerald-300 file:font-bold hover:file:bg-emerald-600/30 cursor-pointer bg-slate-950 border border-slate-800 rounded-xl p-2"
                />
                {bankPdfFile && (
                  <div className="text-[10px] text-emerald-300 mt-1 font-mono">
                    {bankPdfFile.name} ({(bankPdfFile.size / (1024 * 1024)).toFixed(2)} MB)
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBankPdfExtractMode("ALL")}
                  className={`p-2 rounded-xl border text-[11px] font-semibold ${
                    bankPdfExtractMode === "ALL"
                      ? "bg-emerald-600/20 border-emerald-500 text-emerald-200"
                      : "bg-slate-950 border-slate-800 text-slate-400"
                  }`}
                >
                  استخراج كل الأسئلة بالـ PDF
                </button>
                <button
                  type="button"
                  onClick={() => setBankPdfExtractMode("COUNT")}
                  className={`p-2 rounded-xl border text-[11px] font-semibold ${
                    bankPdfExtractMode === "COUNT"
                      ? "bg-emerald-600/20 border-emerald-500 text-emerald-200"
                      : "bg-slate-950 border-slate-800 text-slate-400"
                  }`}
                >
                  استخراج عدد محدد
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {bankPdfExtractMode === "COUNT" && (
                  <div>
                    <label className="block text-slate-300 font-medium mb-1">العدد المطلوب تقريباً:</label>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      value={bankPdfCount}
                      onChange={(e) => setBankPdfCount(e.target.value)}
                      className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl font-mono text-white"
                    />
                  </div>
                )}
                <div className={bankPdfExtractMode === "ALL" ? "col-span-2" : ""}>
                  <label className="block text-slate-300 font-medium mb-1">درجة كل سؤال في البنك:</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={bankPdfPoints}
                    onChange={(e) => setBankPdfPoints(e.target.value)}
                    className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl font-mono text-white"
                  />
                </div>
              </div>

              {pdfProgressText && (
                <div className="p-2.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[11px] flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                  <span>{pdfProgressText}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isUploadingBankPdf}
                  onClick={() => setIsBankPdfModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-medium disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isUploadingBankPdf || !bankPdfFile || !bankPdfSubjectId}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center gap-2 disabled:opacity-50"
                >
                  {isUploadingBankPdf && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isUploadingBankPdf ? "جاري الاستيراد..." : "تحليل الملف وإضافة الأسئلة"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* مودال إضافة سؤال إلى بنك الأسئلة */}
      {isQuestionModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setIsQuestionModalOpen(false)}
              className="absolute top-5 left-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-4">إضافة سؤال جديد لبنك الأسئلة</h3>

            <form onSubmit={handleAddQuestion} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">المادة:</label>
                <select
                  value={questionForm.subjectId}
                  onChange={(e) => setQuestionForm({ ...questionForm, subjectId: e.target.value })}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-300 font-medium">نص السؤال (يدعم LaTeX للرياضيات والهندسة):</label>
                  <span className="text-[10px] text-blue-400">استخدم $..$ للمعادلات</span>
                </div>

                {/* شريط رموز LaTeX سريعة */}
                <div className="flex flex-wrap gap-1 mb-2">
                  {[
                    { label: "كسر", code: "$\\frac{a}{b}$" },
                    { label: "جذر", code: "$\\sqrt{x}$" },
                    { label: "تكامل", code: "$\\int_0^\\pi f(x) dx$" },
                    { label: "أس", code: "$x^2$" },
                    { label: "أوميجا Ω", code: "$\\Omega$" },
                    { label: "باي π", code: "$\\pi$" },
                    { label: "ثيتا θ", code: "$\\theta$" },
                    { label: "موجب/سالب", code: "$\\pm$" },
                  ].map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() =>
                        setQuestionForm((prev) => ({
                          ...prev,
                          text: prev.text ? `${prev.text} ${tpl.code}` : tpl.code,
                        }))
                      }
                      className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300 transition-all"
                    >
                      +{tpl.label}
                    </button>
                  ))}
                </div>

                <textarea
                  required
                  rows={2}
                  value={questionForm.text}
                  onChange={(e) => setQuestionForm({ ...questionForm, text: e.target.value })}
                  placeholder="مثال: احسب ناتج التكامل $\int_0^1 x^2 dx$ أو إذا كان الجهد $V = 220\text{ V}$..."
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500 font-mono text-xs"
                />

                {/* معاينة حية فورية لمعادلات السؤال */}
                {questionForm.text.trim() && (
                  <div className="mt-2 p-2.5 bg-blue-950/20 border border-blue-800/40 rounded-xl text-xs">
                    <span className="text-[10px] text-blue-400 font-bold block mb-1">معاينة شكل السؤال والمعادلات:</span>
                    <div className="text-white font-semibold">
                      <LatexRenderer content={questionForm.text} />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">الخيار A:</label>
                  <input
                    type="text"
                    required
                    value={questionForm.optA}
                    onChange={(e) => setQuestionForm({ ...questionForm, optA: e.target.value })}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">الخيار B:</label>
                  <input
                    type="text"
                    required
                    value={questionForm.optB}
                    onChange={(e) => setQuestionForm({ ...questionForm, optB: e.target.value })}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">الخيار C:</label>
                  <input
                    type="text"
                    required
                    value={questionForm.optC}
                    onChange={(e) => setQuestionForm({ ...questionForm, optC: e.target.value })}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">الخيار D:</label>
                  <input
                    type="text"
                    required
                    value={questionForm.optD}
                    onChange={(e) => setQuestionForm({ ...questionForm, optD: e.target.value })}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-emerald-400 font-bold mb-1">الإجابة الصحيحة:</label>
                  <select
                    value={questionForm.correctAnswer}
                    onChange={(e) => setQuestionForm({ ...questionForm, correctAnswer: e.target.value })}
                    className="w-full p-2 bg-slate-950 border border-emerald-500/40 rounded-xl font-bold text-white"
                  >
                    <option value="A">الخيار A</option>
                    <option value="B">الخيار B</option>
                    <option value="C">الخيار C</option>
                    <option value="D">الخيار D</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الدرجة:</label>
                  <input
                    type="number"
                    value={questionForm.points}
                    onChange={(e) => setQuestionForm({ ...questionForm, points: e.target.value })}
                    className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl font-mono text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">تفسير الإجابة (اختياري بعد الامتحان):</label>
                <input
                  type="text"
                  value={questionForm.explanation}
                  onChange={(e) => setQuestionForm({ ...questionForm, explanation: e.target.value })}
                  placeholder="سبب صحة هذا الخيار..."
                  className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsQuestionModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-medium"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold"
                >
                  إضافة السؤال للبنك
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
