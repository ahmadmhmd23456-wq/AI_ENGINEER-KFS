import crypto from "crypto";
import prisma from "./prisma";
import { sendExamResultWhatsApp } from "./whatsapp";
import { getExamPdfPool } from "./exam-pdf";
import { recordAuditEvent } from "./audit";

// Seeded PRNG (Mulberry32) لتوليد أرقام عشوائية ثابتة بناءً على Seed
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// دالة خلط مصفوفة باستخدام الـ PRNG
function seededShuffle<T>(array: T[], randomFn: () => number): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatCairoDateTime(date: Date): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Africa/Cairo",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function getEffectiveDueTime(attempt: {
  serverDueTime: Date | string;
  exam?: { windowEndTime?: Date | string } | null;
}): Date {
  const attemptDueMs = new Date(attempt.serverDueTime).getTime();
  const windowEndMs = attempt.exam?.windowEndTime
    ? new Date(attempt.exam.windowEndTime).getTime()
    : NaN;

  if (Number.isFinite(windowEndMs) && Number.isFinite(attemptDueMs)) {
    return new Date(Math.min(attemptDueMs, windowEndMs));
  }
  if (Number.isFinite(windowEndMs)) {
    return new Date(windowEndMs);
  }
  return new Date(attemptDueMs);
}

function sanitizeSubmittedAnswers(
  assignedQuestions: any[],
  rawAnswers?: Record<string, string> | null
): Record<string, string> {
  if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
    return {};
  }

  const allowedQuestionOptions = new Map<string, Set<string>>();
  for (const q of assignedQuestions || []) {
    if (!q?.id) continue;
    const optIds = new Set<string>();
    if (Array.isArray(q.options)) {
      for (const opt of q.options) {
        if (typeof opt?.id === "string" && opt.id.trim()) {
          optIds.add(opt.id.trim());
        }
      }
    }
    allowedQuestionOptions.set(String(q.id), optIds);
  }

  const clean: Record<string, string> = {};
  for (const [qId, val] of Object.entries(rawAnswers)) {
    const validOpts = allowedQuestionOptions.get(qId);
    if (!validOpts || typeof val !== "string") continue;
    const trimmed = val.trim().slice(0, 200);
    if (!trimmed) continue;
    if (validOpts.size === 0 || validOpts.has(trimmed)) {
      clean[qId] = trimmed;
    }
  }
  return clean;
}

/**
 * بدء محاولة امتحان جديدة للطالب أو استئناف محاولته الجارية
 */
export async function startOrResumeExam(params: {
  examId: string;
  userId: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const { examId, userId, ipAddress, userAgent } = params;

  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      subject: true,
      attempts: {
        where: { userId },
      },
    },
  });

  if (!exam) {
    throw new Error("الامتحان غير موجود");
  }

  const now = new Date();
  const globalStartTime = new Date(exam.windowStartTime);
  const globalEndTime = new Date(exam.windowEndTime);

  // 1. فحص هل لدى الطالب محاولة سابقة؟
  const existingAttempt = exam.attempts[0];
  if (existingAttempt) {
    // إذا كان الامتحان قد تم تسليمه بالفعل
    if (existingAttempt.status === "SUBMITTED" || existingAttempt.status === "TIMED_OUT") {
      const review = await getExamAttemptReview(existingAttempt.id, userId);
      return {
        isFinished: true,
        attempt: existingAttempt,
        review,
        message: "لقد أتممت محاولتك في هذا الامتحان بالفعل.",
      };
    }

    const effectiveDueTime = getEffectiveDueTime({
      serverDueTime: existingAttempt.serverDueTime,
      exam,
    });

    // إذا كانت المحاولة جارية، نفحص هل انتهى الموعد العالمي للامتحان؟
    if (now >= effectiveDueTime) {
      // تسليم تلقائي لانتهاء الوقت
      const finishedAttempt = await finalizeAndGradeAttempt(existingAttempt.id, userId, true);
      const review = await getExamAttemptReview(finishedAttempt.id, userId);
      return {
        isFinished: true,
        attempt: finishedAttempt,
        review,
        message: "انتهى الوقت المحدد للامتحان على الساعة العالمية وتم تسليمه تلقائياً.",
      };
    }

    // منع فتح نفس المحاولة الجارية من متصفح أو جهاز مختلف لمنع مشاركة الجلسة أثناء الامتحان
    if (
      existingAttempt.userAgent &&
      userAgent &&
      existingAttempt.userAgent !== userAgent
    ) {
      await recordAuditEvent({
        userId,
        action: "EXAM_CONCURRENT_DEVICE_ATTEMPT",
        ipAddress: ipAddress || "unknown",
        userAgent,
        reason: `محاولة فتح محاولة الامتحان (${exam.title}) من متصفح/جهاز مختلف أثناء انعقاد الامتحان`,
      }).catch(() => {});

      throw new Error(
        "لا يمكن فتح نفس محاولة الامتحان من متصفح أو جهاز آخر أثناء انعقاد الامتحان."
      );
    }

    // استئناف نفس المحاولة ونفس الأسئلة تماماً مع المزامنة مع الموعد العالمي
    const remainingSeconds = Math.max(
      0,
      Math.floor((effectiveDueTime.getTime() - now.getTime()) / 1000)
    );

    return {
      isFinished: false,
      attemptId: existingAttempt.id,
      assignedQuestions: existingAttempt.assignedQuestions,
      savedAnswers: existingAttempt.submittedAnswers || {},
      remainingSeconds,
      tabSwitchCount: existingAttempt.tabSwitchCount,
      serverDueTime: effectiveDueTime,
      windowStartTime: globalStartTime,
      windowEndTime: globalEndTime,
      serverNow: now.toISOString(),
    };
  }

  // 2. فحص موعد الامتحان على الساعة العالمية (خادم السيرفر)
  if (now < globalStartTime) {
    throw new Error(
      `لم يحن موعد بدء الامتحان بعد. يبدأ بالساعة العالمية (توقيت مصر): ${formatCairoDateTime(globalStartTime)}`
    );
  }

  if (now >= globalEndTime) {
    throw new Error(
      `انتهى موعد الامتحان المحدد (بالساعة العالمية). أغلق في: ${formatCairoDateTime(globalEndTime)}`
    );
  }

  // 3. جلب بنك أسئلة الامتحان (من ملف الـ PDF المرفوع للامتحان إن وُجد، وإلا فمن بنك المادة بالكامل)
  const pdfPool = await getExamPdfPool(examId);
  let questionsBank =
    pdfPool && pdfPool.questionIds.length > 0
      ? await prisma.question.findMany({
          where: {
            id: { in: pdfPool.questionIds },
            subjectId: exam.subjectId,
          },
        })
      : [];

  if (questionsBank.length === 0) {
    questionsBank = await prisma.question.findMany({
      where: { subjectId: exam.subjectId },
    });
  }

  if (questionsBank.length === 0) {
    throw new Error("لا توجد أسئلة لهذا الامتحان بعد. يرجى رفع ملف PDF أو إضافة أسئلة لبنك المادة.");
  }

  // 4. توليد Seed عشوائي فريد غير متوقع لهذه المحاولة
  const seed = crypto.randomInt(1, 2147483647);
  const randomFn = mulberry32(seed);

  // اختيار عدد الأسئلة المطلوب عشوائياً وخلط ترتيبها
  const shuffledBank = seededShuffle(questionsBank, randomFn);
  const countToSelect = Math.min(exam.questionsToSelect, shuffledBank.length);
  const selectedQuestions = shuffledBank.slice(0, countToSelect);

  // تجهيز مصفوفة الأسئلة للعميل (بدون الإجابات الصحيحة والتوضيحات) مع خلط الخيارات
  const clientQuestions = selectedQuestions.map((q: any) => {
    let options = Array.isArray(q.options) ? (q.options as any[]) : [];
    const shuffledOptions = seededShuffle(options, randomFn).map((opt: any) => ({
      id: opt.id,
      text: opt.text,
    }));

    return {
      id: q.id,
      text: q.text,
      imageUrl: q.imageUrl,
      type: q.type,
      points: Number(q.points),
      options: shuffledOptions,
    };
  });

  // وقت انتهاء الامتحان موحد للجميع حسب الساعة العالمية (windowEndTime) وليس من وقت دخول الطالب
  const serverDueTime = globalEndTime;

  // 5. إنشاء محاولة الطالب في قاعدة البيانات (محاولة واحدة فقط وفريدة)
  const newAttempt = await prisma.examAttempt.create({
    data: {
      examId,
      userId,
      seed,
      assignedQuestions: clientQuestions,
      submittedAnswers: {},
      serverDueTime,
      status: "IN_PROGRESS",
      ipAddress,
      userAgent,
    },
  });

  const nowMs = Date.now();
  const remainingSeconds = Math.max(0, Math.floor((serverDueTime.getTime() - nowMs) / 1000));

  return {
    isFinished: false,
    attemptId: newAttempt.id,
    assignedQuestions: clientQuestions,
    savedAnswers: {},
    remainingSeconds,
    tabSwitchCount: 0,
    serverDueTime,
    windowStartTime: globalStartTime,
    windowEndTime: globalEndTime,
    serverNow: new Date(nowMs).toISOString(),
  };
}

/**
 * حفظ الإجابات التلقائي وتسجيل مغادرة التبويب (Tab Switching / Anti-cheat)
 */
export async function autoSaveAttemptAnswers(params: {
  attemptId: string;
  userId: string;
  answers?: Record<string, string>;
  tabSwitched?: boolean;
}) {
  const { attemptId, userId, answers, tabSwitched } = params;

  const attempt: any = await prisma.examAttempt.findFirst({
    where: { id: attemptId, userId },
    include: {
      exam: {
        select: { windowEndTime: true },
      },
    },
  });

  if (!attempt || attempt.status !== "IN_PROGRESS") {
    return {
      success: false,
      timedOut: attempt?.status === "TIMED_OUT",
      remainingSeconds: 0,
      serverNow: new Date().toISOString(),
      error: "المحاولة غير متاحة أو منتهية",
    };
  }

  const now = new Date();
  const effectiveDueTime = getEffectiveDueTime(attempt);
  const remainingSeconds = Math.max(
    0,
    Math.floor((effectiveDueTime.getTime() - now.getTime()) / 1000)
  );

  // فحص الوقت على السيرفر؛ إذا انتهى الموعد العالمي يغلق السيرفر المحاولة ويصحح المحفوظ تلقائياً
  if (now >= effectiveDueTime) {
    await finalizeAndGradeAttempt(attemptId, userId, true);
    return {
      success: false,
      timedOut: true,
      remainingSeconds: 0,
      serverNow: now.toISOString(),
      error: "انتهى الموعد العالمي المحدد للامتحان وتم تسليمه تلقائياً.",
    };
  }

  const assignedQuestions = Array.isArray(attempt.assignedQuestions)
    ? (attempt.assignedQuestions as any[])
    : [];
  const sanitizedAnswers = sanitizeSubmittedAnswers(assignedQuestions, answers);
  const hasAnswersToUpdate = Object.keys(sanitizedAnswers).length > 0;
  if (hasAnswersToUpdate || tabSwitched) {
    await prisma.examAttempt.update({
      where: { id: attemptId },
      data: {
        ...(hasAnswersToUpdate ? { submittedAnswers: sanitizedAnswers } : {}),
        tabSwitchCount: tabSwitched ? { increment: 1 } : undefined,
      },
    });
  }

  return {
    success: true,
    timedOut: false,
    remainingSeconds,
    serverNow: now.toISOString(),
  };
}

/**
 * تسليم نهائي للامتحان والتصحيح الآلي حصراً على السيرفر
 */
export async function finalizeAndGradeAttempt(
  attemptId: string,
  userId: string,
  _clientTimedOut: boolean = false,
  finalAnswers?: Record<string, string>,
  incrementTabSwitch: boolean = false
) {
  const attempt = await prisma.examAttempt.findFirst({
    where: { id: attemptId, userId },
    include: {
      exam: true,
      user: true,
    },
  });

  if (!attempt) throw new Error("المحاولة غير موجودة");

  if (attempt.status === "SUBMITTED" || attempt.status === "TIMED_OUT") {
    return attempt;
  }

  const now = new Date();
  const effectiveDueTime = getEffectiveDueTime(attempt);
  const dueMs = effectiveDueTime.getTime();
  const serverExpired = now.getTime() > dueMs;
  const expiredBeyondGrace = now.getTime() > dueMs + 3_000;

  // جلب الأسئلة المخصصة للمحاولة وتصفية الإجابات ضد الخيارات الصالحة فقط
  const assigned = (attempt.assignedQuestions as any[]) || [];
  const rawSavedAnswers = (attempt.submittedAnswers as Record<string, string>) || {};
  // إذا انتهى وقت السيرفر بأكثر من مهلة الشبكة القصيرة (3 ثوانٍ)، نرفض أي إجابات متأخرة ونصحح المحفوظ مسبقاً على السيرفر فقط
  const answers = sanitizeSubmittedAnswers(
    assigned,
    !expiredBeyondGrace && finalAnswers ? finalAnswers : rawSavedAnswers
  );

  // جلب الأسئلة الأصلية من قاعدة البيانات بمفاتيح الإجابات الصحيحة على السيرفر فقط
  const questionIds = assigned.map((q) => q.id);

  const originalQuestions = await prisma.question.findMany({
    where: { id: { in: questionIds } },
  });

  const questionMap = new Map(originalQuestions.map((q) => [q.id, q]));

  let totalScore = 0;

  for (const q of assigned) {
    const original: any = questionMap.get(q.id);
    if (!original) continue;

    const points = Number(original.points);
    const studentAnswer = answers[q.id];
    if (
      typeof studentAnswer === "string" &&
      studentAnswer.trim().toLowerCase() === String(original.correctAnswer || "").trim().toLowerCase()
    ) {
      totalScore += points;
    }
  }

  const isPassed = totalScore >= Number(attempt.exam.passMarks);

  // قفل ذري لمنع سباق التسليم المزدوج وتكرار التصحيح أو إشعارات الواتساب
  const claim = await prisma.examAttempt.updateMany({
    where: {
      id: attemptId,
      userId,
      status: "IN_PROGRESS",
    },
    data: {
      submittedAnswers: answers,
      score: totalScore,
      isPassed,
      status: serverExpired ? "TIMED_OUT" : "SUBMITTED",
      submittedAt: now,
      tabSwitchCount: incrementTabSwitch ? { increment: 1 } : undefined,
    },
  });

  const finished = await prisma.examAttempt.findFirst({
    where: { id: attemptId, userId },
  });

  if (!claim?.count) {
    return finished || attempt;
  }

  // إرسال رسالة واتساب فورية بالنتيجة للطالب
  if (attempt.user.phone) {
    try {
      await sendExamResultWhatsApp({
        phone: attempt.user.phone,
        studentName: attempt.user.name,
        examTitle: attempt.exam.title,
        score: totalScore,
        totalMarks: Number(attempt.exam.totalMarks),
      });
    } catch (e) {
      console.error("فشل إرسال إشعار نتيجة الامتحان عبر الواتساب:", e);
    }
  }

  return finished || attempt;
}

/**
 * جلب تفاصيل الامتحان الكاملة والإجابات النموذجية بعد انتهاء الوقت أو التسليم
 */
export async function getExamAttemptReview(
  attemptId: string,
  userId: string,
  options?: { isAdmin?: boolean }
) {
  let attempt: any = await prisma.examAttempt.findFirst({
    where: { id: attemptId, userId },
    include: {
      exam: {
        include: {
          subject: true,
        },
      },
      user: true,
    },
  });

  if (!attempt) {
    throw new Error("محاولة الامتحان غير موجودة");
  }

  const now = new Date();
  const effectiveDueTime = getEffectiveDueTime(attempt);
  const isTimeExpired = now >= effectiveDueTime;

  // إذا كانت المحاولة ما زالت IN_PROGRESS ولكن وقت السيرفر انتهى، نسلمها فوراً
  if (attempt.status === "IN_PROGRESS" && isTimeExpired) {
    attempt = await finalizeAndGradeAttempt(attempt.id, userId, true);
    // Reload with relations
    attempt = await prisma.examAttempt.findFirst({
      where: { id: attemptId, userId },
      include: {
        exam: {
          include: {
            subject: true,
          },
        },
        user: true,
      },
    });
  }

  // إذا لم تنتهِ المحاولة بعد ولم ينتهِ الوقت، نمنع عرض الإجابات حفاظاً على سرية الامتحان
  if (attempt.status === "IN_PROGRESS" && !isTimeExpired) {
    throw new Error("لا يمكن عرض الإجابات أثناء استمرار وقت الامتحان");
  }

  const assignedQuestions = (attempt.assignedQuestions as any[]) || [];
  const submittedAnswers = (attempt.submittedAnswers as Record<string, string>) || {};
  const questionIds = assignedQuestions.map((q: any) => q.id);

  const windowEndMs = attempt.exam?.windowEndTime
    ? new Date(attempt.exam.windowEndTime).getTime()
    : 0;
  const policy = attempt.exam?.showAnswersPolicy || "AFTER_WINDOW_CLOSES";
  const isReviewLocked =
    !options?.isAdmin &&
    ((policy === "NEVER") ||
      (policy !== "AFTER_SUBMIT" && Number.isFinite(windowEndMs) && now.getTime() < windowEndMs));

  if (isReviewLocked) {
    const fallbackTotalMarks =
      assignedQuestions.reduce((sum: number, q: any) => sum + Number(q.points || 0), 0) ||
      Number(attempt.exam.totalMarks || 10);
    const score = Number(attempt.score || 0);
    const percentage = fallbackTotalMarks > 0 ? Math.round((score / fallbackTotalMarks) * 100) : 0;

    return {
      attemptId: attempt.id,
      examId: attempt.examId,
      examTitle: attempt.exam.title,
      subjectName: attempt.exam.subject?.name || "المادة",
      durationMinutes: attempt.exam.durationMinutes,
      windowStartTime: attempt.exam.windowStartTime,
      windowEndTime: attempt.exam.windowEndTime,
      totalMarks: fallbackTotalMarks,
      passMarks: Number(attempt.exam.passMarks),
      score,
      percentage,
      isPassed: attempt.isPassed ?? false,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
      startedAt: attempt.startedAt,
      tabSwitchCount: attempt.tabSwitchCount,
      totalQuestions: assignedQuestions.length,
      correctCount: 0,
      wrongCount: 0,
      unansweredCount: 0,
      reviewLocked: true,
      reviewLockedUntil: attempt.exam.windowEndTime,
      reviewLockedReason:
        policy === "NEVER"
          ? "تم إغلاق مراجعة الأسئلة لهذا الامتحان بناءً على إعدادات المدرس."
          : "حفاظاً على نزاهة الامتحان ومنع تسريب الأسئلة، ستظهر تفاصيل المراجعة فور انتهاء الموعد العالمي للامتحان للجميع.",
      reviewQuestions: [],
    };
  }

  // جلب الأسئلة الأصلية مع مفاتيح الإجابات والشرح
  const originalQuestions = await prisma.question.findMany({
    where: { id: { in: questionIds } },
  });

  const questionMap = new Map(originalQuestions.map((q: any) => [q.id, q]));

  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const hasWindowClosed = !Number.isFinite(windowEndMs) || now.getTime() >= windowEndMs;

  // عدم إرسال مفاتيح الإجابات الصحيحة أو الشرح للمتصفح قبل انتهاء الموعد العالمي للامتحان للجميع
  const reviewQuestions = assignedQuestions.map((clientQ: any, index: number) => {
    const original: any = questionMap.get(clientQ.id);
    const studentAnswer = submittedAnswers[clientQ.id] || null;
    const correctAnswer = original ? original.correctAnswer : null;
    const isAnswered = studentAnswer !== null && studentAnswer !== undefined && studentAnswer !== "";

    let isCorrect = false;
    if (isAnswered && correctAnswer) {
      isCorrect = String(studentAnswer).trim().toLowerCase() === String(correctAnswer).trim().toLowerCase();
    }

    if (!isAnswered) {
      unansweredCount++;
    } else if (isCorrect) {
      correctCount++;
    } else {
      wrongCount++;
    }

    // إظهار الإجابة الصحيحة والتوضيح فقط بعد انتهاء الموعد العالمي للامتحان للجميع
    const options = (clientQ.options || []).map((opt: any) => {
      const isSelectedByStudent = studentAnswer === opt.id || studentAnswer === opt.text;
      const isRightOption =
        hasWindowClosed &&
        correctAnswer &&
        (String(opt.id).trim().toLowerCase() === String(correctAnswer).trim().toLowerCase() ||
          String(opt.text).trim().toLowerCase() === String(correctAnswer).trim().toLowerCase());
      return {
        id: opt.id,
        text: opt.text,
        isSelected: !!isSelectedByStudent,
        ...(hasWindowClosed ? { isCorrectOption: !!isRightOption } : {}),
      };
    });

    let studentAnswerText = studentAnswer;
    const matchedStudentOption = options.find((o: any) => o.isSelected);
    if (matchedStudentOption) {
      studentAnswerText = matchedStudentOption.text;
    }

    let correctAnswerText: string | undefined;
    if (hasWindowClosed && correctAnswer) {
      const matchedCorrectOption = options.find((o: any) => o.isCorrectOption);
      correctAnswerText = matchedCorrectOption ? matchedCorrectOption.text : String(correctAnswer);
    }

    return {
      index: index + 1,
      id: clientQ.id,
      text: original?.text || clientQ.text,
      imageUrl: original?.imageUrl || clientQ.imageUrl,
      type: original?.type || clientQ.type,
      points: Number(original?.points || clientQ.points || 1),
      options,
      studentAnswer,
      studentAnswerText,
      isCorrect,
      isAnswered,
      ...(hasWindowClosed && correctAnswerText ? { correctAnswerText } : {}),
      ...(hasWindowClosed && original?.explanation ? { explanation: original.explanation } : {}),
    };
  });

  const totalQuestions = assignedQuestions.length;
  const calculatedTotalMarks = reviewQuestions.reduce((sum: number, q: any) => sum + Number(q.points || 0), 0);
  const totalMarks = calculatedTotalMarks > 0 ? calculatedTotalMarks : Number(attempt.exam.totalMarks || 10);
  const score = Number(attempt.score || 0);
  const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;

  return {
    attemptId: attempt.id,
    examId: attempt.examId,
    examTitle: attempt.exam.title,
    subjectName: attempt.exam.subject?.name || "المادة",
    durationMinutes: attempt.exam.durationMinutes,
    windowStartTime: attempt.exam.windowStartTime,
    windowEndTime: attempt.exam.windowEndTime,
    totalMarks,
    passMarks: Number(attempt.exam.passMarks),
    score,
    percentage,
    isPassed: attempt.isPassed ?? false,
    status: attempt.status,
    submittedAt: attempt.submittedAt,
    startedAt: attempt.startedAt,
    tabSwitchCount: attempt.tabSwitchCount,
    totalQuestions,
    correctCount,
    wrongCount,
    unansweredCount,
    reviewQuestions,
  };
}
