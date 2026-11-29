"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Lock,
  Unlock,
  CheckCircle2,
  CreditCard,
  Smartphone,
  Zap,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  X,
  GraduationCap,
  Video,
  FileQuestion,
  FileText,
  Sparkles,
  Heart,
  Cpu,
  Bot,
  Compass,
  Building2,
  Check,
  Layers,
  Settings2,
  Copy,
  MessageCircle,
  Calendar,
  Hand,
  Flame,
  AlertTriangle,
} from "lucide-react";
import {
  playCyberHover,
  playCyberClick,
  playWhoosh,
  playSuccessChime,
} from "@/lib/sound";

interface DepartmentInfo {
  id: string;
  name: string;
  shortName: string;
  badge: string;
  icon: any;
  colorName: string;
  gradient: string;
  border: string;
  hoverBorder: string;
  glow: string;
  textCol: string;
  tagClass: string;
  description: string;
  focusTopics: string[];
}

const DEPARTMENTS: DepartmentInfo[] = [
  {
    id: "AI",
    name: "هندسة الذكاء الاصطناعي",
    shortName: "ذكاء اصطناعي",
    badge: "AI & Smart Systems",
    icon: Cpu,
    colorName: "cyan",
    gradient: "from-cyan-950/40 via-blue-950/30 to-slate-900",
    border: "border-cyan-500/30",
    hoverBorder: "hover:border-cyan-400",
    glow: "shadow-cyan-500/20",
    textCol: "text-cyan-400",
    tagClass: "bg-cyan-500/10 text-cyan-400 border-cyan-500/30",
    description: "التعلم الآلي والعميق، خوارزميات الرؤية الحاسوبية، النظم الخبيرة، ومعالجة البيانات والذكاء الاصطناعي التوليدي.",
    focusTopics: ["تعلم الآلة والعميق", "رؤية حاسوبية", "بايثون المتقدمة", "خوارزميات وهياكل بيانات"]
  },
  {
    id: "MECHATRONICS",
    name: "هندسة الميكاترونكس والروبوتات",
    shortName: "ميكاترونكس",
    badge: "Robotics & Automation",
    icon: Bot,
    colorName: "amber",
    gradient: "from-amber-950/40 via-orange-950/30 to-slate-900",
    border: "border-amber-500/30",
    hoverBorder: "hover:border-amber-400",
    glow: "shadow-amber-500/20",
    textCol: "text-amber-400",
    tagClass: "bg-amber-500/10 text-amber-400 border-amber-500/30",
    description: "الأنظمة الميكانيكية الذكية، الروبوتات الصناعية، التحكم الآلي PLC، والدوائر الإلكترونية المدمجة.",
    focusTopics: ["التحكم الآلي والروبوتات", "دوائر إلكترونية وأنظمة مدمجة", "ميكانيكا دقيقة وحساسات", "برمجة المتحكمات Microcontrollers"]
  },
  {
    id: "ARCHITECTURE",
    name: "الهندسة المعمارية والتصميم",
    shortName: "معماري",
    badge: "Architecture & Design",
    icon: Compass,
    colorName: "emerald",
    gradient: "from-emerald-950/40 via-teal-950/30 to-slate-900",
    border: "border-emerald-500/30",
    hoverBorder: "hover:border-emerald-400",
    glow: "shadow-emerald-500/20",
    textCol: "text-emerald-400",
    tagClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    description: "التصميم والتخطيط المعماري، الإظهار الرقمي وتقنيات BIM، نظريات وتاريخ العمارة، وتكنولوجيا البناء والتشييد.",
    focusTopics: ["التصميم المعماري الإبداعي", "الإظهار المعماري والـ BIM", "نظريات وتاريخ العمارة", "تكنولوجيا وخامات البناء"]
  },
  {
    id: "CIVIL",
    name: "الهندسة المدنية والإنشائية",
    shortName: "مدني",
    badge: "Civil & Structural",
    icon: Building2,
    colorName: "blue",
    gradient: "from-blue-950/40 via-indigo-950/30 to-slate-900",
    border: "border-blue-500/30",
    hoverBorder: "hover:border-blue-400",
    glow: "shadow-blue-500/20",
    textCol: "text-blue-400",
    tagClass: "bg-blue-500/10 text-blue-400 border-blue-500/30",
    description: "تحليل وتصميم المنشآت الخرسانية والمعدنية، ميكانيكا التربة والأساسات، هندسة المساحة، وإدارة المشروعات.",
    focusTopics: ["تحليل إنشائي وخرسانة مسلحة", "ميكانيكا التربة والأساسات", "هندسة المساحة والطرق", "إدارة مشروعات التشييد"]
  }
];

const MOTIVATIONAL_QUOTES = [
  "كل ساعة بتذاكرها النهاردة بتبني بيها مستقبلك كمهندس ناجح.. استمر ولا تستسلم للضغط.",
  "الهندسة مش بس أرقام ومعادلات، الهندسة نفس طويل وإصرار إنك تفهم وتوصل مهما كانت المادة صعبة.",
  "خطوة صغيرة كل يوم في المحاضرات والشيتات هتفرق معاك جداً ليلة الامتحان.. ابدأ دلوقتي.",
  "الفرق بين الطالب المتفوق وأي طالب تاني هو الاستمرارية في أيام التعب قبل أيام الحماس.",
  "تعب السهر وحل المسائل دلوقتي هو نفسه اللي هيخليك فخور بنفسك يوم النتيجة.",
  "متأجلش محاضرة النهاردة لبكرة؛ تراكم المواد هو العدو الوحيد، وأنت قدها يا بشمهندس.",
  "لو المسألة وقفت معاك مرة واتنين، المرة التالتة هي لحظة الفهم الحقيقية.. كمّل محاولة.",
  "أنت في كلية بيحلم بيها كتير، أثبت لنفسك قبل أي حد إنك تستحق لقب بشمهندس عن جدارة.",
  "المذاكرة بتركيز ساعة واحدة أفضل من خمس ساعات من غير خطة.. نظّم يومك وابدأ بأصعب مادة.",
  "كل مشروع كبير بدأ بسطر كود أو رسمة هندسية بسيطة؛ وكل تفوق بيبدأ بمحاضرة بتسمعها بتركيز.",
  "ما تقارنش سرعتك بغيرك، قارن مستواك النهاردة بمستواك إمبارح وخليك دايماً ماشي لقدام.",
  "الفترة دي هتعدي وهتفتكر ضغوطها بابتسامة لما تشوف ثمرة تعبك في التقدير والنجاح.",
  "التوكل على الله مع الأخذ بالأسباب والمذاكرة الجادة هما أضمن معادلة للنجاح في الهندسة.",
  "كل شيت بتحله بإيدك بيقربك خطوة من التقدير اللي بتتمناه.. ثق في قدرتك واستعن بالله.",
  "صعوبة الطريق معناها إن القمة تستاهل المجهود؛ ركّز في هدفك وخلي همتك عالية.",
  "النجاح الحقيقي بيتصنع في الأيام العادية اللي محدش شايفك فيها وأنت بتجاهد وتذاكر."
];

export default function StudentCoursesPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [currentTerm, setCurrentTerm] = useState<1 | 2>(1);
  const [quoteIndex, setQuoteIndex] = useState<number>(0);

  useEffect(() => {
    try {
      const prevRaw = sessionStorage.getItem("eng_last_quote_idx");
      const prevIdx = prevRaw !== null ? parseInt(prevRaw, 10) : -1;
      let nextIdx = Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length);
      if (MOTIVATIONAL_QUOTES.length > 1 && nextIdx === prevIdx) {
        nextIdx = (nextIdx + 1) % MOTIVATIONAL_QUOTES.length;
      }
      sessionStorage.setItem("eng_last_quote_idx", String(nextIdx));
      setQuoteIndex(nextIdx);
    } catch {
      setQuoteIndex(Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length));
    }
  }, []);

  // القسم المعين للطالب من قاعدة البيانات (يُعدّل فقط من خلال الأدمن)
  const [selectedDept, setSelectedDept] = useState<string>("ALL");

  // حالة مودال طلب تفعيل مادة واحدة (300 ج.م) أو عرض كل المواد (1200 ج.م)
  const [selectedSubjectToBuy, setSelectedSubjectToBuy] = useState<any | null>(null);
  const [isActivationOpen, setIsActivationOpen] = useState(false);
  const [activationMode, setActivationMode] = useState<"SINGLE" | "BUNDLE">("SINGLE");
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  const BUNDLE_PRICE = 1200;

  const LEVEL1_DEPARTMENT_SCHEDULES: Record<string, { title: string; image: string }> = {
    AI: {
      title: "جدول المستوى الأول — الذكاء الاصطناعي (الترم الأول)",
      image: "/schedules/ai-level-1-term-1.jpg",
    },
    MECHATRONICS: {
      title: "جدول المستوى الأول — الميكاترونكس (الترم الأول)",
      image: "/schedules/mechatronics-level-1-term-1.jpg",
    },
    ARCHITECTURE: {
      title: "جدول المستوى الأول — العمارة الرقمية (الترم الأول)",
      image: "/schedules/architecture-level-1-term-1.jpg",
    },
    CIVIL: {
      title: "جدول المستوى الأول — الهندسة الإنشائية / المدنية (الترم الأول)",
      image: "/schedules/civil-level-1-term-1.jpg",
    },
  };

  const fetchCourses = () => {
    setLoading(true);
    setFetchError(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    fetch("/api/student/courses", { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401) {
          window.location.href = "/login";
          return null;
        }
        const json = await res.json().catch(() => null);
        if (!res.ok || !json) {
          throw new Error(json?.error || "تعذر تحميل قائمة المواد حالياً.");
        }
        return json;
      })
      .then((json) => {
        if (!json) return;
        setData(json);
        const isPrepUser = json?.user?.academicLevel?.slug === "prep";
        const assignedDept = isPrepUser
          ? "GENERAL"
          : json?.user?.department || "ALL";
        setSelectedDept(assignedDept);
        setLoading(false);
      })
      .catch((err: any) => {
        setFetchError(
          err?.name === "AbortError"
            ? "انتهت مهلة الاتصال بالخادم بسبب بطء الإنترنت. يرجى إعادة المحاولة."
            : err?.message || "تعذر الاتصال بالخادم لتحميل موادك الدراسية."
        );
        setLoading(false);
      })
      .finally(() => clearTimeout(timeoutId));
  };

  useEffect(() => {
    fetchCourses();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-xs text-slate-400">جاري تحميل موادك الدراسية...</p>
          <div className="eng-slow-network-hint mt-3 max-w-xs rounded-2xl border border-amber-500/30 bg-slate-900/90 p-4 space-y-2">
            <p className="text-xs font-bold text-amber-300">الاتصال بطيء أو يستغرق وقتاً طويلاً</p>
            <p className="text-[11px] text-slate-300">
              إذا تأخر التحميل على شبكة الموبايل، يمكنك إعادة المحاولة أو تحديث الصفحة.
            </p>
            <button
              type="button"
              onClick={fetchCourses}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500"
            >
              إعادة المحاولة الآن
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (fetchError && !data) {
    return (
      <div className="max-w-md mx-auto my-12 bg-slate-900 border border-rose-500/35 rounded-3xl p-6 text-center space-y-4" dir="rtl">
        <h2 className="text-base font-bold text-rose-300">تعذر تحميل المواد الدراسية</h2>
        <p className="text-xs text-slate-300 leading-relaxed">{fetchError}</p>
        <div className="flex flex-col sm:flex-row gap-2 justify-center">
          <button
            type="button"
            onClick={fetchCourses}
            className="py-2.5 px-5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="py-2.5 px-5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold"
          >
            تحديث الصفحة
          </button>
        </div>
      </div>
    );
  }

  const { user, subjects } = data || {};

  // فلترة المواد حسب الترم والقسم المسجل، وترتيبها وفق الترتيب المحدد من قبل الأدمن
  const termSubjects = (subjects || [])
    .filter((s: any) => {
      const matchTerm = s.term === currentTerm;
      if (!matchTerm) return false;
      if (selectedDept === "ALL") return true;
      const dept = s.department || "GENERAL";
      return dept === selectedDept || dept === "GENERAL";
    })
    .sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0));

  const isPrepUser = user?.academicLevel?.slug === "prep";
  const activeDeptSchedule =
    !isPrepUser &&
    (!user?.academicLevel?.slug || user.academicLevel.slug === "level-1") &&
    currentTerm === 1
      ? LEVEL1_DEPARTMENT_SCHEDULES[selectedDept] || null
      : null;

  return (
    <div className="space-y-6" dir="rtl">
      {/* بطاقة ترحيبية ومعلومات الدفعة */}
      <div className="bg-[#15171e] border border-white/[0.08] rounded-3xl p-6 sm:p-8 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 bg-[#1d2028] text-zinc-200 border border-white/[0.08] rounded-full text-xs font-semibold flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 text-[#409CFF]" />
                <span>{user?.academicLevel?.name || "إعدادي هندسة"}</span>
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-[#f5f5f7] flex items-center gap-2 flex-wrap tracking-tight">
              <span>مرحباً يا بشمهندس، {user?.name || ""}</span>
              <span className="eng-icon-wave text-[#0A84FF]">
                <Hand className="w-6 h-6" />
              </span>
            </h1>
            <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
              {isPrepUser
                ? "مقررات وتدريبات الفرقة الإعدادية العامة. يمكنك الدخول لأي مادة لمتابعة المحاضرات والشيتات وبنوك الأسئلة."
                : "مقرراتك وتدريباتك الدراسية المسجلة. يمكنك الدخول لأي مادة لمتابعة المحاضرات والشيتات وبنوك الأسئلة، أو مراجعة بيانات قسمك من صفحة حسابي."}
            </p>
          </div>

          {/* محدد الترم الدراسي */}
          <div className="bg-[#101218] p-1 rounded-xl border border-white/[0.08] flex items-center gap-1 self-start lg:self-auto">
            <button
              onClick={() => {
                playWhoosh();
                setCurrentTerm(1);
              }}
              onMouseEnter={playCyberHover}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                currentTerm === 1 ? "bg-[#262934] text-[#f5f5f7] border border-white/[0.08]" : "text-[#8e8e93] hover:text-[#f5f5f7]"
              }`}
            >
              الترم الأول
            </button>
            <button
              onClick={() => {
                playWhoosh();
                setCurrentTerm(2);
              }}
              onMouseEnter={playCyberHover}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                currentTerm === 2 ? "bg-[#262934] text-[#f5f5f7] border border-white/[0.08]" : "text-[#8e8e93] hover:text-[#f5f5f7]"
              }`}
            >
              الترم الثاني
            </button>
          </div>
        </div>
      </div>

      {/* بطاقة عرض كل المواد (1200 ج.م) مقابل شحن المادة الواحدة (300 ج.م) */}
      {termSubjects.length > 0 && (() => {
        const lockedCount = termSubjects.filter((s: any) => !s.isPurchased).length;
        const singleSubjectsTotal = termSubjects.reduce(
          (sum: number, s: any) => sum + (Number(s.price) || 300),
          0
        );
        const savings = Math.max(0, singleSubjectsTotal - BUNDLE_PRICE);
        if (lockedCount === 0) return null;

        return (
          <div className="bg-[#15171e] border border-white/[0.08] rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0A84FF]/12 border border-[#0A84FF]/25 text-[#409CFF] text-[11px] font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>باقة العرض الكامل للترم — وفّر أكثر</span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-[#f5f5f7]">
                فعّل كل مواد القسم دفعة واحدة بـ <span className="text-[#409CFF] font-mono tabular-nums">1200 ج.م</span> فقط
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                سعر المادة الواحدة <span className="font-mono font-semibold text-zinc-200 tabular-nums">300 ج.م</span>
                {savings > 0 && (
                  <>
                    {" "}— بدلاً من{" "}
                    <span className="line-through text-zinc-500 font-mono tabular-nums">{singleSubjectsTotal} ج.م</span>
                    {" "}(وفّر <span className="font-semibold text-[#30D158] font-mono tabular-nums">{savings} ج.م</span> عند شحن كل المواد معاً)
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  playCyberClick();
                  const firstLocked = termSubjects.find((s: any) => !s.isPurchased) || termSubjects[0];
                  setSelectedSubjectToBuy(firstLocked || null);
                  setActivationMode("BUNDLE");
                  setIsActivationOpen(true);
                }}
                onMouseEnter={playCyberHover}
                className="px-5 py-3 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
              >
                <Zap className="w-4 h-4" />
                <span>تفعيل عرض كل المواد (1200 ج.م)</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* قائمة المواد الدراسية */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-400" />
            <h3 className="text-sm font-bold text-white">
              المقررات الدراسية
            </h3>
          </div>
          <div className="flex items-center gap-2.5">
            {activeDeptSchedule && (
              <button
                type="button"
                onClick={() => {
                  playCyberClick();
                  setShowScheduleModal(true);
                }}
                onMouseEnter={playCyberHover}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-bold flex items-center gap-1.5 transition-all"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>جدول المحاضرات والسكاشن</span>
              </button>
            )}
            <span className="text-xs text-slate-400 font-mono">
              {termSubjects.length} مواد متاحة
            </span>
          </div>
        </div>

        {termSubjects.map((sub: any, index: number) => {
          const isUnlocked = sub.isPurchased;
          const scrollDelay = index === 0 ? "fox-delay-75" : index === 1 ? "fox-delay-150" : index === 2 ? "fox-delay-200" : index === 3 ? "fox-delay-250" : "fox-delay-300";
          return (
            <div
              key={sub.id}
              onMouseEnter={playCyberHover}
              className={`rounded-2xl border p-5 transition-all flex flex-col md:flex-row md:items-center justify-between gap-5 ${
                isUnlocked
                  ? "bg-[#15171e] border-[#30D158]/25 hover:border-[#30D158]/45"
                  : "bg-[#15171e] border-white/[0.08] hover:border-white/[0.18]"
              }`}
            >
              {/* الجانب الأيمن: الترتيب، الأيقونة، الاسم، والوصف */}
              <div className="flex items-start gap-4 flex-1">
                {/* رقم ترتيب المادة */}
                <div
                  className={`w-12 h-12 rounded-2xl flex-shrink-0 flex items-center justify-center font-bold text-sm font-mono tabular-nums border ${
                    isUnlocked
                      ? "bg-[#30D158]/10 text-[#30D158] border-[#30D158]/25"
                      : "bg-[#101218] text-zinc-400 border-white/[0.08]"
                  }`}
                >
                  {sub.order ? (sub.order < 10 ? `0${sub.order}` : sub.order) : `0${index + 1}`}
                </div>

                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-[#f5f5f7]">
                      {sub.name}
                    </span>
                    {sub.code && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono text-zinc-400 bg-[#101218] border border-white/[0.07]">
                        {sub.code}
                      </span>
                    )}

                    {/* بادج التخصص أو المادة المشتركة */}
                    {sub.department && sub.department !== "GENERAL" ? (
                      (() => {
                        const subDept = DEPARTMENTS.find((d) => d.id === sub.department);
                        return subDept ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#1d2028] text-zinc-300 border border-white/[0.08]">
                            {subDept.shortName}
                          </span>
                        ) : null;
                      })()
                    ) : (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#1d2028] text-zinc-300 border border-white/[0.08]">
                        عامة مشتركة
                      </span>
                    )}

                    {isUnlocked ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/25">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>مفعلة بحسابك</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#1d2028] text-zinc-400 border border-white/[0.06]">
                        <Lock className="w-3 h-3 text-zinc-500" />
                        <span>غير مشتركة</span>
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
                    {sub.description || "شرح تفصيلي للمنهج، محاضرات فيديو، شيتات تمارين محلولة وامتحانات دورية."}
                  </p>

                  {/* إحصائيات المحتوى الداخلي */}
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400 pt-1">
                    <span className="flex items-center gap-1.5">
                      <Video className="w-3.5 h-3.5 text-[#409CFF]" />
                      <span>{sub._count?.lessons || 2} حصص ومحاضرات</span>
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1.5">
                      <FileQuestion className="w-3.5 h-3.5 text-[#409CFF]" />
                      <span>{sub._count?.exams || 1} امتحانات تفاعلية</span>
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#30D158]" />
                      <span>شيتات وملخصات PDF</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* الجانب الأيسر: السعر وزر الإجراء */}
              <div className="flex items-center md:flex-col md:items-end justify-between md:justify-center gap-3 pt-3 md:pt-0 border-t md:border-t-0 border-white/[0.08] flex-shrink-0">
                <div className="text-right md:text-left">
                  <div className="text-base font-bold font-mono tabular-nums text-[#f5f5f7]">
                    {sub.price} ج.م
                  </div>
                  <div className="text-[10px] text-zinc-400">سعر المادة الواحدة</div>
                </div>

                {isUnlocked ? (
                  <button
                    onClick={() => {
                      playCyberClick();
                      router.push(`/student/courses/${sub.id}`);
                    }}
                    onMouseEnter={playCyberHover}
                    className="py-2.5 px-5 bg-[#30D158] hover:bg-[#38DC61] text-[#051a0b] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all whitespace-nowrap active:scale-[0.98]"
                  >
                    <span>الدخول للمادة والمحاضرات</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      playCyberClick();
                      setSelectedSubjectToBuy(sub);
                      setActivationMode("SINGLE");
                      setIsActivationOpen(true);
                    }}
                    onMouseEnter={playCyberHover}
                    className="py-2.5 px-5 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap active:scale-[0.98]"
                  >
                    <span>شحن هذه المادة ({sub.price} ج.م)</span>
                    <Lock className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* مساحة تحفيزية متجددة أسفل المواد (ترفع آخر مادة بوضوح فوق شريط الموبايل) */}
      <div className="bg-[#15171e] border border-white/[0.08] rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1c1e26] border border-white/[0.08] text-[#d1d1d6] text-[11px] font-semibold">
            <span className="eng-icon-glow text-[#0A84FF]">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <span>دفعة معنوية لك يا بشمهندس</span>
          </div>
          <p className="text-sm sm:text-base font-semibold text-[#f5f5f7] leading-relaxed">
            {MOTIVATIONAL_QUOTES[quoteIndex]}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = (quoteIndex + 1) % MOTIVATIONAL_QUOTES.length;
            setQuoteIndex(next);
            try {
              sessionStorage.setItem("eng_last_quote_idx", String(next));
            } catch {}
          }}
          className="px-3.5 py-2 rounded-xl bg-[#242731] hover:bg-[#2e323f] border border-white/[0.08] text-[#e5e5ea] text-xs font-semibold flex items-center justify-center gap-1.5 self-start sm:self-center flex-shrink-0 transition-all active:scale-[0.98]"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#409CFF]" />
          <span>كلمة أخرى</span>
        </button>
      </div>

      {/* مودال طلب تفعيل مادة واحدة (300 ج.م) أو عرض كل المواد (1200 ج.م) */}
      {isActivationOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md" dir="rtl">
          <div className="bg-[#15171e] border border-white/[0.1] rounded-3xl max-w-md w-full p-6 shadow-2xl relative overflow-hidden">
            <button
              onClick={() => {
                playCyberClick();
                setIsActivationOpen(false);
                setSelectedSubjectToBuy(null);
              }}
              className="absolute top-4 left-4 p-2 text-zinc-400 hover:text-white rounded-xl hover:bg-white/[0.06] transition-all"
            >
              <X className="w-5 h-5" />
            </button>

            {/* رأس النافذة */}
            <div className="text-center mb-4">
              <div className="w-12 h-12 rounded-2xl bg-[#0A84FF]/15 text-[#409CFF] border border-[#0A84FF]/25 flex items-center justify-center mx-auto mb-3">
                {activationMode === "BUNDLE" ? <Sparkles className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
              </div>
              <h3 className="text-lg font-bold text-[#f5f5f7]">
                {activationMode === "BUNDLE" ? "تفعيل عرض كل المواد" : "شحن وتفعيل مادة واحدة"}
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                {activationMode === "BUNDLE"
                  ? `الباقة الكاملة لجميع مواد الترم (${termSubjects.length} مواد)`
                  : selectedSubjectToBuy?.name || "مادة واحدة"}
              </p>
            </div>

            {/* اختيار نوع الشحن */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#101218] border border-white/[0.07] rounded-2xl mb-4 text-xs">
              <button
                type="button"
                onClick={() => {
                  playCyberClick();
                  setActivationMode("SINGLE");
                  if (!selectedSubjectToBuy) {
                    const fallback = termSubjects.find((s: any) => !s.isPurchased) || termSubjects[0];
                    if (fallback) setSelectedSubjectToBuy(fallback);
                  }
                }}
                className={`py-2.5 px-2 rounded-xl font-semibold flex flex-col items-center justify-center gap-0.5 transition-all ${
                  activationMode === "SINGLE"
                    ? "bg-[#242832] text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <span>مادة واحدة</span>
                <span className="font-mono text-[11px] tabular-nums">{selectedSubjectToBuy?.price || 300} ج.م</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playCyberClick();
                  setActivationMode("BUNDLE");
                }}
                className={`py-2.5 px-2 rounded-xl font-semibold flex flex-col items-center justify-center gap-0.5 transition-all ${
                  activationMode === "BUNDLE"
                    ? "bg-[#0A84FF] text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span className="eng-icon-glow">
                    <Flame className="w-3.5 h-3.5" />
                  </span>
                  <span>عرض كل المواد</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums">{BUNDLE_PRICE} ج.م</span>
              </button>
            </div>

            <div className="text-center mb-4">
              <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-mono font-semibold text-sm border bg-[#101218] border-white/[0.08] text-[#f5f5f7]">
                <span>المبلغ المطلوب تحويله:</span>
                <span className="text-[#409CFF] tabular-nums">
                  {activationMode === "BUNDLE" ? BUNDLE_PRICE : selectedSubjectToBuy?.price || 300} ج.م
                </span>
              </div>
            </div>

            {/* تنبيه وتوضيح سياسة التفعيل */}
            <div className="p-3.5 rounded-2xl bg-[#FF9F0A]/10 border border-[#FF9F0A]/25 text-[#FFB340] text-xs leading-relaxed mb-4">
              <div className="font-bold flex items-center gap-1.5 mb-1">
                <span className="eng-icon-glow">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <span>تنبيه هـام:</span>
              </div>
              <div className="text-zinc-200">
                التفعيل يتم يدوياً عن طريق <span className="font-bold text-white">م/ أحمد</span> فور تأكيد التحويل لضمان أمان حسابك.
              </div>
            </div>

            {/* بيانات التحويل */}
            <div className="bg-[#101218] border border-white/[0.08] rounded-2xl p-4 mb-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">طريقة التحويل:</span>
                <span className="font-semibold text-zinc-200 flex items-center gap-1">
                  <Smartphone className="w-3.5 h-3.5 text-[#30D158]" />
                  <span>فودافون كاش / انستا باي</span>
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">اسم المستلم المعتمد:</span>
                <span className="font-bold text-white">sobhy m</span>
              </div>

              <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-zinc-400">رقم فودافون كاش / انستا باي:</div>
                  <div className="text-base font-bold font-mono text-[#30D158] tracking-wider">
                    01002051553
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText("01002051553");
                    setCopiedPhone(true);
                    playSuccessChime();
                    setTimeout(() => setCopiedPhone(false), 2500);
                  }}
                  className="py-1.5 px-3 rounded-xl bg-[#1d2028] hover:bg-[#272b36] text-zinc-200 text-xs font-semibold flex items-center gap-1.5 border border-white/[0.08] transition-all active:scale-[0.98]"
                >
                  {copiedPhone ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#30D158]" />
                      <span className="text-[#30D158]">تم النسخ!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-zinc-400" />
                      <span>نسخ الرقم</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* أزرار الإجراء */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  playCyberClick();
                  const msg =
                    activationMode === "BUNDLE"
                      ? "السلام عليكم، أرغب في تفعيل باقة عرض كل المواد على منصة هندسة بعد التحويل."
                      : "السلام عليكم، أرغب في تفعيل مادة دراسية على منصة هندسة بعد التحويل.";
                  const url = `https://wa.me/201002051553?text=${encodeURIComponent(msg)}`;
                  window.open(url, "_blank");
                }}
                className="w-full py-3.5 bg-[#0A84FF] hover:bg-[#2E96FF] text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
              >
                <MessageCircle className="w-4 h-4" />
                <span>
                  {activationMode === "BUNDLE"
                    ? "إرسال إيصال عرض كل المواد (1200 ج.م)"
                    : `إرسال إيصال المادة الواحدة (${selectedSubjectToBuy?.price || 300} ج.م)`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playCyberClick();
                  setIsActivationOpen(false);
                  setSelectedSubjectToBuy(null);
                }}
                className="w-full py-2.5 bg-[#1d2028] hover:bg-[#272b36] text-zinc-300 border border-white/[0.07] rounded-xl text-xs font-semibold transition-all"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة عرض جدول القسم الدراسي */}
      {showScheduleModal && activeDeptSchedule && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowScheduleModal(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-3xl max-w-4xl w-full p-4 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Calendar className="w-4 h-4 text-amber-400" />
                <span>{activeDeptSchedule.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden bg-white border border-slate-700 max-h-[75vh] overflow-y-auto">
              <img
                src={activeDeptSchedule.image}
                alt={activeDeptSchedule.title}
                className="w-full h-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
