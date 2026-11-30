import prisma from "./prisma";
import { encryptForUser, decryptForUser } from "./ai-crypto";
import { sendWhatsAppMessage, sendWhatsAppAlertToAdmin, formatEgyptianPhone } from "./whatsapp";
import { formatDurationArabic } from "./video-helper";
import { AI_STICKERS, STICKER_MAP } from "./ai-stickers";

export interface DecodedChatPayload {
  text: string;
  sticker?: string | null;
  imageDataUrl?: string | null;
  imageUrl?: string | null;
  aiReaction?: string | null;
  userReaction?: string | null;
}

export function encodeChatPayload(userId: string, payload: DecodedChatPayload): string {
  return encryptForUser(
    userId,
    JSON.stringify({
      __v2: true,
      text: payload.text || "",
      sticker: payload.sticker || null,
      imageDataUrl: payload.imageDataUrl || null,
      imageUrl: payload.imageUrl || null,
      aiReaction: payload.aiReaction || null,
      userReaction: payload.userReaction || null,
    })
  );
}

export function decodeChatPayload(userId: string, encryptedContent: string): DecodedChatPayload {
  const plain = decryptForUser(userId, encryptedContent);
  if (plain && plain.startsWith("{") && plain.includes('"__v2":true')) {
    try {
      const parsed = JSON.parse(plain);
      return {
        text: typeof parsed.text === "string" ? parsed.text : "",
        sticker: parsed.sticker || null,
        imageDataUrl: typeof parsed.imageDataUrl === "string" ? parsed.imageDataUrl : null,
        imageUrl: typeof parsed.imageUrl === "string" ? parsed.imageUrl : null,
        aiReaction: parsed.aiReaction || null,
        userReaction: parsed.userReaction || null,
      };
    } catch {
      return { text: plain };
    }
  }
  return { text: plain };
}

export interface LectureReminderItem {
  subjectId: string;
  subjectName: string;
  lessonId: string;
  lessonTitle: string;
  videoId: string;
  videoTitle: string;
  durationSeconds: number;
  lastPositionSeconds: number;
  lessonCreatedAt: Date;
  status: "UNWATCHED" | "UNFINISHED";
}

export interface ExamReminderItem {
  examId: string;
  subjectId: string;
  subjectName: string;
  title: string;
  windowEndTime: Date;
}

export interface StudentLearningContext {
  user: {
    id: string;
    name: string;
    preferredNickname: string | null;
    phone: string | null;
    role: string;
    department: string | null;
    academicLevelName: string | null;
    aiWhatsappReminders: boolean;
    lastAiReminderAt: Date | null;
  };
  enrolledSubjectsCount: number;
  enrolledSubjectNames?: string[];
  unwatchedLectures: LectureReminderItem[];
  unfinishedLectures: LectureReminderItem[];
  pendingExams: ExamReminderItem[];
}

export async function getPreferredNickname(userId: string): Promise<string | null> {
  try {
    const row = await prisma.aiPrivateSecret.findFirst({
      where: { userId, category: "NICKNAME" },
      orderBy: { updatedAt: "desc" },
    });
    if (!row) return null;
    const dec = decryptForUser(userId, row.encryptedContent).trim();
    return dec && !dec.startsWith("[") ? dec : null;
  } catch {
    return null;
  }
}

export async function savePreferredNickname(
  userId: string,
  nickname: string
): Promise<{ id: string; nickname: string }> {
  const clean = nickname.trim().slice(0, 32);
  await prisma.aiPrivateSecret.deleteMany({
    where: { userId, category: "NICKNAME" },
  });
  const created = await prisma.aiPrivateSecret.create({
    data: {
      userId,
      encryptedTitle: encryptForUser(userId, "الاسم المفضل"),
      encryptedContent: encryptForUser(userId, clean),
      category: "NICKNAME",
    },
  });
  return { id: created.id, nickname: clean };
}

export async function getStudentLearningContext(userId: string): Promise<StudentLearningContext | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      academicLevel: true,
      purchases: {
        where: { status: "COMPLETED" },
        select: { subjectId: true },
      },
      videoProgress: true,
      examAttempts: {
        where: { status: { in: ["SUBMITTED", "TIMED_OUT"] } },
        select: { examId: true },
      },
    },
  });

  if (!user) return null;

  const [purchasedIds, preferredNickname] = [
    user.purchases.map((p) => p.subjectId),
    await getPreferredNickname(userId),
  ];
  const progressMap = new Map(user.videoProgress.map((vp) => [vp.videoId, vp]));
  const completedExamIds = new Set(user.examAttempts.map((a) => a.examId));
  const now = new Date();

  const subjects =
    purchasedIds.length > 0
      ? await prisma.subject.findMany({
          where: { id: { in: purchasedIds }, isActive: true },
          include: {
            lessons: {
              where: {
                isPublished: true,
                OR: [{ publishAt: null }, { publishAt: { lte: now } }],
              },
              orderBy: { createdAt: "desc" },
              include: {
                videos: { orderBy: { order: "asc" } },
              },
            },
            exams: {
              where: {
                isPublished: true,
                windowStartTime: { lte: now },
                windowEndTime: { gte: now },
              },
            },
          },
        })
      : [];

  const unwatchedLectures: LectureReminderItem[] = [];
  const unfinishedLectures: LectureReminderItem[] = [];
  const pendingExams: ExamReminderItem[] = [];

  for (const subject of subjects) {
    for (const lesson of subject.lessons) {
      for (const video of lesson.videos) {
        const prog = progressMap.get(video.id);
        if (!prog || (prog.lastPositionSeconds === 0 && !prog.isCompleted)) {
          unwatchedLectures.push({
            subjectId: subject.id,
            subjectName: subject.name,
            lessonId: lesson.id,
            lessonTitle: lesson.title,
            videoId: video.id,
            videoTitle: video.title,
            durationSeconds: video.durationSeconds,
            lastPositionSeconds: 0,
            lessonCreatedAt: lesson.createdAt,
            status: "UNWATCHED",
          });
        } else if (!prog.isCompleted) {
          unfinishedLectures.push({
            subjectId: subject.id,
            subjectName: subject.name,
            lessonId: lesson.id,
            lessonTitle: lesson.title,
            videoId: video.id,
            videoTitle: video.title,
            durationSeconds: video.durationSeconds,
            lastPositionSeconds: prog.lastPositionSeconds,
            lessonCreatedAt: lesson.createdAt,
            status: "UNFINISHED",
          });
        }
      }
    }

    for (const exam of subject.exams) {
      if (!completedExamIds.has(exam.id)) {
        pendingExams.push({
          examId: exam.id,
          subjectId: subject.id,
          subjectName: subject.name,
          title: exam.title,
          windowEndTime: exam.windowEndTime,
        });
      }
    }
  }

  return {
    user: {
      id: user.id,
      name: user.name,
      preferredNickname,
      phone: user.phone,
      role: user.role,
      department: user.department,
      academicLevelName: user.academicLevel?.name || null,
      aiWhatsappReminders: user.aiWhatsappReminders,
      lastAiReminderAt: user.lastAiReminderAt,
    },
    enrolledSubjectsCount: subjects.length,
    enrolledSubjectNames: subjects.map((s) => s.name),
    unwatchedLectures,
    unfinishedLectures,
    pendingExams,
  };
}

export function buildPhoneReminderMessage(context: StudentLearningContext): string {
  const firstName = context.user.preferredNickname || extractFirstName(context.user.name);
  const lines: string[] = [
    `أهلاً يا ${firstName} 👋🤖`,
  ];

  if (context.unwatchedLectures.length > 0) {
    lines.push("");
    lines.push(`🆕 *محاضرات جديدة لسه مسمعتهاش (${context.unwatchedLectures.length}):*`);
    for (const item of context.unwatchedLectures.slice(0, 3)) {
      lines.push(`• *${item.subjectName}* — ${item.lessonTitle} (${formatDurationArabic(item.durationSeconds)})`);
    }
  }

  if (context.unfinishedLectures.length > 0) {
    lines.push("");
    lines.push(`⏸️ *محاضرات بدأتها ونسيت تكملها (${context.unfinishedLectures.length}):*`);
    for (const item of context.unfinishedLectures.slice(0, 3)) {
      const stoppedMin = Math.max(1, Math.floor(item.lastPositionSeconds / 60));
      lines.push(`• *${item.subjectName}* — ${item.videoTitle} (وقفت عند الدقيقة ${stoppedMin})`);
    }
  }

  if (context.pendingExams.length > 0) {
    lines.push("");
    lines.push(`📝 *امتحانات مفتوحة متاحة الآن:*`);
    for (const exam of context.pendingExams.slice(0, 2)) {
      lines.push(`• ${exam.title} (${exam.subjectName})`);
    }
  }

  if (
    context.unwatchedLectures.length === 0 &&
    context.unfinishedLectures.length === 0 &&
    context.pendingExams.length === 0
  ) {
    lines.push("");
    lines.push("🎉 ما شاء الله عليك! مفيش عليك أي محاضرات متأخرة دلوقتي. لو احتجت تدردش أو تذاكر، أنا مستنيك على المنصة في أي وقت!");
  } else {
    lines.push("");
    lines.push("💡 ابدأ ولو بـ 15 دقيقة دلوقتي من هنا: https://eng-academy-eg.vercel.app/student/courses");
  }

  return lines.join("\n");
}

export async function sendPhoneReminderToStudent(
  userId: string,
  customMessage?: string
): Promise<{
  sent: boolean;
  phone: string | null;
  messageText: string;
  waDirectUrl: string | null;
}> {
  const context = await getStudentLearningContext(userId);
  if (!context || !context.user.phone) {
    return {
      sent: false,
      phone: null,
      messageText: "",
      waDirectUrl: null,
    };
  }

  const messageText = customMessage || buildPhoneReminderMessage(context);
  const delivered = await sendWhatsAppMessage(context.user.phone, messageText);

  await prisma.notification.create({
    data: {
      userId,
      channel: "WHATSAPP",
      type: "AI_LECTURE_REMINDER",
      title: "رسالة من بشمهندس هندكس",
      body: messageText,
      status: delivered ? "SENT" : "FAILED",
      sentAt: delivered ? new Date() : null,
    },
  });

  await prisma.user.update({
    where: { id: userId },
    data: { lastAiReminderAt: new Date() },
  });

  await prisma.aiChatMessage.create({
    data: {
      userId,
      role: "ASSISTANT",
      channel: "WHATSAPP",
      encryptedContent: encryptForUser(
        userId,
        `📱 بعتلك رسالة تذكير على رقمك الخاص (${context.user.phone}):\n\n${messageText}`
      ),
    },
  });

  return {
    sent: delivered,
    phone: null,
    messageText,
    waDirectUrl: null,
  };
}

/**
 * إرسال إشعار فوري من الرفيق الذكي لكل طلاب المادة عند نزول محاضرة أو فيديو جديد
 */
export async function notifyStudentsOfNewLecture(params: {
  subjectId: string;
  lessonTitle: string;
  videoTitle?: string;
  durationSeconds?: number;
}) {
  try {
    const subject = await prisma.subject.findUnique({
      where: { id: params.subjectId },
      select: { name: true },
    });
    if (!subject) return;

    const purchases = await prisma.purchase.findMany({
      where: {
        subjectId: params.subjectId,
        status: "COMPLETED",
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            phone: true,
            status: true,
            aiWhatsappReminders: true,
          },
        },
      },
    });

    for (const purchase of purchases) {
      const student = purchase.user;
      if (!student || student.status !== "ACTIVE") continue;

      const nickname = await getPreferredNickname(student.id);
      const firstName = nickname || extractFirstName(student.name);
      const durationNote = params.durationSeconds
        ? ` (${formatDurationArabic(params.durationSeconds)})`
        : "";
      const videoPart = params.videoTitle ? ` — فيديو: *${params.videoTitle}*${durationNote}` : "";

      const msg = `أهلاً يا ${firstName} 👋🤖\nحبيت أفكرك إن نزل محاضرة جديدة دلوقتي في مادة *${subject.name}*:\n📚 *${params.lessonTitle}*${videoPart}\n\nلو فاضي ادخل اسمعها، ولو نسيت هفكرك تاني! 🚀\nhttps://eng-academy-eg.vercel.app/student/courses/${params.subjectId}`;

      // حفظ تذكير استباقي مشفر داخل شات الطالب مع رفيقه الذكي
      await prisma.aiChatMessage.create({
        data: {
          userId: student.id,
          role: "ASSISTANT",
          channel: "WEB",
          encryptedContent: encryptForUser(
            student.id,
            `🔔 تنبيه جديد: نزلتلك محاضرة جديدة في مادة "${subject.name}" بعنوان "${params.lessonTitle}"${
              params.videoTitle ? ` (${params.videoTitle})` : ""
            }. لما تكون جاهز قولي نراجعها مع بعض!`
          ),
        },
      });

      if (student.aiWhatsappReminders && student.phone) {
        const ok = await sendWhatsAppMessage(student.phone, msg);
        await prisma.notification.create({
          data: {
            userId: student.id,
            channel: "WHATSAPP",
            type: "AI_NEW_LECTURE",
            title: `محاضرة جديدة في ${subject.name}`,
            body: msg,
            status: ok ? "SENT" : "FAILED",
            sentAt: ok ? new Date() : null,
          },
        });
      }
    }
  } catch (err) {
    console.error("notifyStudentsOfNewLecture Error:", err);
  }
}

function normalizeArabic(text: string): string {
  return (text || "")
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function extractFirstName(fullName?: string | null): string {
  const cleaned = (fullName || "")
    .replace(/^(?:م\/|م\.|د\/|د\.|أ\/|أ\.|المهندس|مهندس|باشمهندس)\s*/i, "")
    .trim();
  return cleaned.split(/\s+/)[0] || "يا هندسة";
}

function cleanNicknameCandidate(raw: string): string | null {
  let s = raw
    .trim()
    .replace(/^["'«»(]+|["'«»).،,!؟?]+$/g, "")
    .replace(/^(?:بـ|ب|يا)\s*/i, "")
    .replace(
      /\s+(?:و?\s*(?:معتش|معدتش|معادش|مبقتش|متنده(?:ليش|نيش)?|ما\s*تند[هة](?:ليش|نيش)?|متناد(?:ينيش)?|ما\s*تناد(?:ينيش)?|بلاش|بدل|مش|غير|وانسى|و\s*انسى|لأن|لان|عشان|علشان|بعد\s*كده|من\s*النهارد[هة]|من\s*دلوقتي|لو\s*سمحت|بس|فقط|نهائي|ابدا|أبدا|خالص|علطول|على\s*طول)).*$/i,
      ""
    )
    .trim()
    .replace(/^["'«»(]+|["'«»).،,!؟?]+$/g, "")
    .trim();
  if (!s || s.length < 2 || s.length > 28) return null;
  if (/^(?:اسم|الاسم|اسمي|تانى|تاني|جديد|كذا|حد)$/i.test(s)) return null;
  return s;
}

export function detectPreferredNickname(message: string): string | null {
  const text = (message || "").trim();
  if (!text) return null;

  const patterns = [
    /(?:عايزك\s+|عاوزك\s+|ممكن\s+|يا\s*ريت\s+)?(?:تندهلي|تنديلي|تندهني|تناديني|اند[هة]لي|ند[هة]لي|ناديني|ندهني|سميني|قولي|قوللي)\s+(?:بـ?\s*|يا\s+)?([^\n,.،!؟?]{2,32})/i,
    /(?:غير\s*اسمي\s*(?:لـ|ل|إلى|الى)|خلي\s*اسمي|اسمي\s*الجديد(?:\s*هو)?|بق[ىي]\s*اسمي)\s*[:\-]?\s*([^\n,.،!؟?]{2,32})/i,
    /(?:call\s+me|my\s+nickname\s+is)\s+([^\n,.!?]{2,28})/i,
  ];

  for (const re of patterns) {
    const match = text.match(re);
    if (match?.[1]) {
      const candidate = cleanNicknameCandidate(match[1]);
      if (candidate) return candidate;
    }
  }
  return null;
}

function scrubOldNameFromText(text: string, oldName: string, newNickname: string): string {
  if (!text || !oldName || !newNickname) return text;
  if (oldName === newNickname) return text;
  // تجنب التعديل لو الاسم الجديد يحتوي على القديم
  if (newNickname.includes(oldName)) return text;
  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(^|[\\s،,.!؟\\(\\[])${escaped}(?=$|[\\s،,.!؟\\)\\]])`, "g"), `$1${newNickname}`);
}

function detectInsultOrProfanity(text: string): boolean {
  const norm = normalizeArabic(text)
    .replace(/[\u064B-\u065F\u0640]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!norm) return false;

  const exactWords = [
    "كسم",
    "كسمك",
    "كسخت",
    "احا",
    "خول",
    "عرص",
    "متناك",
    "منيوك",
    "شرموط",
    "شرموطه",
    "قحبه",
    "لبوه",
    "وسخ",
    "ابن الوسخه",
    "ابن الكلب",
    "ابن الشرموطه",
    "ابن القحبه",
    "يا كلب",
    "يا حمار",
    "يا حيوان",
    "يا غبي",
    "يا تافه",
    "يا جزمه",
    "يا زباله",
    "انت غبي",
    "انت حمار",
    "انت كلب",
    "انت حيوان",
    "انت تافه",
    "انت زباله",
    "انت وسخ",
    "يلعن",
    "دين ام",
    "انيك",
    "يتناك",
    "طيز",
    "زبي",
    "fuck",
    "bitch",
    "asshole",
    "bastard",
    "motherfucker",
    "dickhead",
    "slut",
    "whore",
  ];

  const padded = ` ${norm} `;
  return exactWords.some((w) => padded.includes(` ${w} `));
}

async function handleInsultWarning(params: {
  userId: string;
  userName: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ reply: string; escalatedToAdmin: boolean }> {
  const existingWarns = await prisma.aiPrivateSecret.count({
    where: { userId: params.userId, category: "ABUSE_WARN" },
  });

  await prisma.aiPrivateSecret.create({
    data: {
      userId: params.userId,
      encryptedTitle: encryptForUser(params.userId, "تحذير مخالفة سلوك"),
      encryptedContent: encryptForUser(params.userId, `warn-${existingWarns + 1}`),
      category: "ABUSE_WARN",
    },
  });

  if (existingWarns === 0) {
    // توثيق التحذير الأول في سجل الرقابة ليظهر للأدمن فوراً في لوحة تحذيرات الذكاء الاصطناعي
    try {
      await prisma.auditLog.create({
        data: {
          userId: params.userId,
          action: "AI_ABUSE_WARNING",
          ipAddress: params.ipAddress || "unknown",
          userAgent: params.userAgent || "web-chat",
          reason: "تحذير أول من نموذج الذكاء الاصطناعي بإمكانية قفل الحساب بسبب ألفاظ غير لائقة في الشات",
        },
      });
    } catch {
      // تجاهل أي خطأ في تسجيل التحذير الأول
    }

    return {
      reply:
        "لو اتكرر الكلام ده هيوصل للأدمن وممكن يقفل عليك المنصة، أنا هنا علشان أساعدك مش عشان تشتمني.",
      escalatedToAdmin: false,
    };
  }

  // عند التكرار: إرسال بلاغ فعلي في سجل الرقابة للأدمن
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId,
        action: "AI_ABUSE_REPORTED",
        ipAddress: params.ipAddress || "unknown",
        userAgent: params.userAgent || "web-chat",
        reason: `تكرار توجيه شتائم وألفاظ غير لائقة في الشات بعد التحذير الأول (المخالفة رقم ${
          existingWarns + 1
        })`,
      },
    });
    sendWhatsAppAlertToAdmin(
      process.env.ADMIN_PHONE || "01065375309",
      `⚠️ تنبيه مخالفة: الطالب "${params.userName}" كرر توجيه شتائم في الشات بعد التحذير الأول (المخالفة #${
        existingWarns + 1
      }).`
    ).catch(() => {});
  } catch {
    // تجاهل أي خطأ في تسجيل البلاغ
  }

  return {
    reply:
      "الكلام ده اتكرر رغم التحذير، وتم إرسال تنبيه للأدمن فعلاً لمراجعة حسابك وممكن يقفل عليك المنصة. أنا هنا علشان أساعدك مش عشان تشتمني.",
    escalatedToAdmin: true,
  };
}

function isCleanLlmReply(text: string): boolean {
  if (!text || text.trim().length < 2) return false;
  // منع أي حروف صينية/يابانية/كورية مشوهة قد تصدر أحياناً من بعض النماذج المفتوحة
  if (/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text)) return false;
  return true;
}

interface ParsedAiReply {
  reply: string;
  reactToUser?: string | null;
  sticker?: string | null;
  preferredNickname?: string | null;
  isInsult?: boolean;
  sendScheduleImage?: boolean;
}

export function isAcademicQuestionMessage(
  text: string,
  hasImage: boolean,
  recentMessages?: { role: string; content: string }[]
): boolean {
  if (hasImage) return true;
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  const norm = normalizeArabic(trimmed);

  const academicKeywords = [
    "احسب",
    "اوجد",
    "حل",
    "مساله",
    "مسائل",
    "سؤال",
    "اسئله",
    "اثبت",
    "برهن",
    "استنتج",
    "قيمة",
    "مقدار",
    "معادله",
    "معادلات",
    "تكامل",
    "تفاضل",
    "مشتقه",
    "نهايه",
    "نهايات",
    "مصفوفه",
    "محدد",
    "متجه",
    "دائره",
    "مقاومه",
    "مكثف",
    "ملف",
    "تيار",
    "جهد",
    "قدره",
    "شغل",
    "طاقه",
    "عزم",
    "قوه",
    "سرعه",
    "عجله",
    "تسارع",
    "كتله",
    "كثافه",
    "ضغط",
    "حجم",
    "حراره",
    "ديناميكا",
    "استاتيكا",
    "فيزياء",
    "كيمياء",
    "رياضيات",
    "جبر",
    "هندسه",
    "احتمال",
    "برمجه",
    "كود",
    "برنامج",
    "داله",
    "خوارزميه",
    "منطقي",
    "بوابه",
    "ثنائي",
    "اشرح",
    "فسر",
    "علل",
    "قارن",
    "الفرق بين",
    "يعني ايه",
    "صح ولا غلط",
    "صح ام خطا",
    "اختيار",
    "اختر",
    "لخص",
    "ملخص",
    "اختبرني",
    "اسالني",
    "كويز",
    "مراجعه",
    "قوانين",
    "خطه مذاكره",
  ];
  if (academicKeywords.some((k) => norm.includes(k))) return true;

  // تعبيرات رياضية، كود، وحدات قياس، أو اختيارات MCQ
  if (
    /[=^√∫∑∂πΩ]|\\(?:frac|int|sqrt|sum|lim|sin|cos|tan|theta|alpha|beta|vec|cdot|times)\b/i.test(
      trimmed
    ) ||
    /\b(?:sin|cos|tan|cot|sec|csc|log|ln|lim|det|kvl|kcl|thevenin|norton|laplace|fourier|ohm|volt|amp|watt|joule|newton|pascal|hertz|kelvin|rad|deg)\b/i.test(
      trimmed
    ) ||
    /\b(?:function|class|const|let|var|int|float|double|printf|cout|cin|def|return|while|for|if|else|sql|select|binary|hex|decimal)\b/i.test(
      trimmed
    ) ||
    /(?:^|\s|\()([A-Da-d]|[أبجد])\s*[).:-]\s*\S/.test(trimmed) ||
    (/\d/.test(trimmed) && /[+\-*/×÷^()[\]{}]/.test(trimmed))
  ) {
    return true;
  }

  // لو الرسالة متابعة قصيرة بعد سؤال/حل سابق في المحادثة
  if (recentMessages && recentMessages.length > 0) {
    const followUpMarkers = ["ليه", "ازاي", "تاني", "وضح", "الخطوه", "الناتج", "متاكد", "غلط", "اشرح", "كمل"];
    const recentTail = recentMessages.slice(-2);
    const prevWasAcademic = recentTail.some(
      (m) => m.role === "USER" && isAcademicQuestionMessage(m.content || "", false)
    );
    if (prevWasAcademic && followUpMarkers.some((k) => norm.includes(k))) {
      return true;
    }
  }

  return false;
}

function tryExtractStructuredJson(candidate: string): ParsedAiReply | null {
  const attempts = [
    candidate,
    // إصلاح الشرطات المائلة غير المهربة في صيغ LaTeX مثل \frac أو \theta أو \( داخل JSON
    candidate.replace(/\\(?![\\"\/bfnrtu])/g, "\\\\"),
  ];

  for (const attempt of attempts) {
    try {
      const obj = JSON.parse(attempt);
      if (obj && typeof obj.reply === "string" && obj.reply.trim()) {
        const validSticker =
          typeof obj.sticker === "string" && STICKER_MAP.has(obj.sticker) ? obj.sticker : null;
        const validReact =
          typeof obj.reactToUser === "string" && obj.reactToUser.trim().length <= 8
            ? obj.reactToUser.trim()
            : null;
        const validNickname =
          typeof obj.preferredNickname === "string"
            ? cleanNicknameCandidate(obj.preferredNickname)
            : null;
        return {
          reply: obj.reply.trim(),
          reactToUser: validReact,
          sticker: validSticker,
          preferredNickname: validNickname,
          isInsult: Boolean(obj.isInsult),
          sendScheduleImage: Boolean(obj.sendScheduleImage),
        };
      }
    } catch {
      // نكمل للمحاولة التالية
    }
  }

  // إذا فشل JSON بسبب اقتطاع أو أقواس معقدة، نستخرج قيمة "reply" بأمان حتى لا يظهر JSON خام للطالب
  const replyFieldMatch = candidate.match(
    /"reply"\s*:\s*"([\s\S]*?)"(?:\s*,\s*"|\s*}?\s*$)/
  );
  if (replyFieldMatch?.[1]?.trim()) {
    const unescapedReply = replyFieldMatch[1]
      .replace(/\\n/g, "\n")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\")
      .trim();
    if (unescapedReply) {
      return {
        reply: unescapedReply,
        reactToUser: null,
        sticker: null,
        isInsult: /"isInsult"\s*:\s*true/i.test(candidate),
        sendScheduleImage: /"sendScheduleImage"\s*:\s*true/i.test(candidate),
      };
    }
  }

  return null;
}

export function parseStructuredAiOutput(raw: string): ParsedAiReply {
  const trimmed = (raw || "")
    .trim()
    .replace(/```\s*$/g, "")
    .trim();
  const fencedJsonMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)(?:```|$)/i)?.[1]?.trim();
  const inlineBraceStart = trimmed.indexOf("{");
  const inlineBraceEnd = trimmed.lastIndexOf("}");
  const braceCandidate =
    inlineBraceStart !== -1 && inlineBraceEnd > inlineBraceStart
      ? trimmed.slice(inlineBraceStart, inlineBraceEnd + 1)
      : trimmed.startsWith("{")
      ? trimmed
      : null;

  const jsonMatch =
    fencedJsonMatch ||
    (trimmed.startsWith("{") && trimmed.endsWith("}") ? trimmed : braceCandidate);

  if (jsonMatch) {
    const parsed = tryExtractStructuredJson(jsonMatch);
    if (parsed) return parsed;
  }

  return { reply: trimmed.replace(/^```(?:json)?/i, "").trim(), reactToUser: null, sticker: null };
}

export const MECHATRONICS_LEVEL1_TIMETABLE_IMAGE = "/schedules/mechatronics-level-1-term-1.jpg";
export const MECHATRONICS_LEVEL1_TIMETABLE_TEXT = `جدول طلاب المستوى الأول (أولى) قسم هندسة الميكاترونيات - الفصل الدراسي الأول (الخريفي):
• السبت:
  - 9 إلى 12: تمرين ومعمل ديناميكا حرارية (فصل 1، فصل 2) | تمرين ومعمل دوائر إلكترونية (فصل 3، فصل 4)
  - 12 إلى 3: تمرين ومعمل دوائر إلكترونية (فصل 1، فصل 2)
  - 1 إلى 3: تمرين ديناميكا حرارية (فصل 3، فصل 4)
  - 4 إلى 5: تمرين المعادلات التفاضلية وتحليل الأعداد (فصل 3، فصل 4)
• الثلاثاء:
  - 9 إلى 12: محاضرة المعادلات التفاضلية وتحليل الأعداد
  - 12 إلى 3: تمرين ومعمل ميكانيكا الأجسام الصلبة (فصل 1، فصل 2)
  - 3 إلى 4: محاضرة ديناميكا حرارية
• الأربعاء:
  - 9 إلى 12: محاضرة ميكانيكا الأجسام الصلبة
  - 12 إلى 2: محاضرة دوائر إلكترونية
  - 2 إلى 4: متطلب جامعة اختياري (1) أخلاقيات المهنة
• الخميس:
  - 9 إلى 10: محاضرة الرسم الميكانيكي باستخدام الحاسب
  - 10 إلى 1: معمل الرسم الميكانيكي باستخدام الحاسب (فصل 1، فصل 2)
  - 12 إلى 3: تمرين ومعمل ميكانيكا الأجسام الصلبة (فصل 3، فصل 4)
  - 2 إلى 4: تمرين المعادلات التفاضلية وتحليل الأعداد (فصل 1، فصل 2)
  - 3 إلى 5: معمل الرسم الميكانيكي باستخدام الحاسب (فصل 3، فصل 4)`;

export const AI_LEVEL1_TIMETABLE_IMAGE = "/schedules/ai-level-1-term-1.jpg";
export const AI_LEVEL1_TIMETABLE_TEXT = `جدول طلاب المستوى الأول (أولى) برنامج هندسة الذكاء الاصطناعي - الفصل الدراسي الأول (2026/2027):
• السبت:
  - 9 إلى 10: تمرين برمجة الحاسب (فصل 1، فصل 2) | 9 إلى 11: تمرين تصميم منطقي (فصل 3، فصل 4)
  - 10 إلى 11: معمل برمجة الحاسب (فصل 1، فصل 2)
  - 11 إلى 12: معمل الدوائر الكهربية (فصل 1، فصل 2) | تمرين برمجة الحاسب (فصل 3، فصل 4)
  - 12 إلى 1: معمل الدوائر الكهربية (فصل 3، فصل 4) | 12 إلى 2: تمرين تصميم منطقي (فصل 1، فصل 2)
  - 1 إلى 3: تمرين الدوائر الكهربية (فصل 3، فصل 4)
  - 2 إلى 3: معمل تصميم منطقي (فصل 1، فصل 2)
  - 3 إلى 4: معمل برمجة الحاسب (فصل 3، فصل 4) | 3 إلى 5: تمرين الدوائر الكهربية (فصل 1، فصل 2)
  - 4 إلى 5: معمل تصميم منطقي (فصل 3، فصل 4)
• الأحد:
  - 9 إلى 11: محاضرة معادلات تفاضلية وتحليل عددي (قاعة 202 المبنى الجديد)
  - 11 إلى 12: إرشاد أكاديمي
  - 1 إلى 3: محاضرة أسس الهندسة الإلكترونية (قاعة 202 المبنى الجديد)
• الإثنين:
  - 9 إلى 11: محاضرة برمجة الحاسب (قاعة 202 المبنى الجديد)
  - 11 إلى 1: محاضرة تصميم منطقي (قاعة 202 المبنى الجديد)
  - 1 إلى 3: محاضرة دوائر كهربية (قاعة 202 المبنى الجديد)
  - 3 إلى 5: محاضرة أخلاقيات المهنة (قاعة 202 المبنى الجديد)
• الخميس:
  - 9 إلى 11: تمرين الأسس الإلكترونية (فصل 1، فصل 2 — معامل كلية الهندسة) | تمرين معادلات تفاضلية (فصل 3، فصل 4 — قاعات كلية الهندسة)
  - 11 إلى 12: معمل الأسس الإلكترونية (فصل 1، فصل 2 — معامل كلية الهندسة) | تمرين الأسس الإلكترونية (فصل 3، فصل 4 — معامل كلية الهندسة)
  - 12 إلى 2: تمرين معادلات تفاضلية (فصل 1، فصل 2 — معمل كلية الهندسة) | معمل الأسس الإلكترونية (فصل 3، فصل 4 — معامل كلية الهندسة)`;

export const ARCHITECTURE_LEVEL1_TIMETABLE_IMAGE = "/schedules/architecture-level-1-term-1.jpg";
export const ARCHITECTURE_LEVEL1_TIMETABLE_TEXT = `جدول طلاب المستوى الأول (أولى) برنامج العمارة الرقمية - الفصل الدراسي الأول (الخريفي 2026/2027):
• السبت:
  - 9 إلى 11: محاضرة تصميم معماري (قاعة 414 - كلية الهندسة)
  - 11 إلى 3: سكشن تصميم معماري (قاعة 414 - كلية الهندسة)
• الأحد:
  - 9 إلى 11: محاضرة لغة (قاعة 202 - الجامعة الأهلية)
  - 11 إلى 1: محاضرة تحليل عددي (قاعة 202 - الجامعة الأهلية)
  - 1 إلى 3: سكشن تحليل عددي (قاعة 202 - الجامعة الأهلية)
  - 3 إلى 5: محاضرة أخلاقيات المهنة (قاعة 202 - الجامعة الأهلية)
• الإثنين:
  - 9 إلى 11: محاضرة إنشاء معماري (معمل 422 - كلية الهندسة)
  - 11 إلى 3: سكشن إنشاء معماري (قاعة 402 - كلية الهندسة)
  - 3 إلى 4: إرشاد أكاديمي (قاعة 402 - كلية الهندسة)
• الثلاثاء: إجازة
• الأربعاء: لا توجد محاضرات
• الخميس:
  - 9 إلى 11: محاضرة الرسم الرقمي (معمل 405 - كلية الهندسة)
  - 11 إلى 1: سكشن الرسم الرقمي (معمل 405 - كلية الهندسة)
  - 1 إلى 3: محاضرة تاريخ العمارة (قاعة 202 - الجامعة الأهلية)
  - 3 إلى 5: إرشاد أكاديمي (قاعة 202 - الجامعة الأهلية)`;

export const CIVIL_LEVEL1_TIMETABLE_IMAGE = "/schedules/civil-level-1-term-1.jpg";
export const CIVIL_LEVEL1_TIMETABLE_TEXT = `جدول طلاب المستوى الأول (أولى) برنامج الهندسة الإنشائية / المدنية - الفصل الدراسي الأول (الخريفي 2026/2027):
• السبت (فصل 1، فصل 2):
  - 9 إلى 12: تمرين ومعمل المساحة المستوية (قاعة 626 - كلية الهندسة)
  - 12 إلى 3: تمرين ومعمل خواص مواد البناء (1) (قاعة 626 - كلية الهندسة)
• الثلاثاء (فصل 1، فصل 2):
  - 9 إلى 11: محاضرة المساحة المستوية (قاعة 213 - الجامعة الأهلية)
  - 11 إلى 1: محاضرة تحليل عددي (قاعة 213 - الجامعة الأهلية)
  - 1 إلى 3: محاضرة تحليل إنشائي (1) (قاعة 213 - الجامعة الأهلية)
  - 3 إلى 4: إرشاد أكاديمي (قاعة 213 - الجامعة الأهلية)
• الأربعاء (فصل 1، فصل 2):
  - 9 إلى 12: محاضرة رسم مدني (قاعة 213 - الجامعة الأهلية)
  - 12 إلى 3: محاضرة خواص مواد البناء (1) (قاعة 213 - الجامعة الأهلية)
  - 3 إلى 5: محاضرة أخلاقيات المهنة (قاعة 213 - الجامعة الأهلية)
• الخميس (فصل 1، فصل 2):
  - 9 إلى 10: تمرين تحليل عددي (قاعة 626 - كلية الهندسة)
  - 10 إلى 2: رسم مدني (صالة رسم 414 - كلية الهندسة)
  - 2 إلى 4: تمرين تحليل إنشائي (1) (قاعة 626 - كلية الهندسة)`;

const AI_LLM_VAULT_ID = "PLATFORM_AI_LLM_VAULT";
const AI_LLM_SETTING_KEY = "AI_LLM_CONFIG";
const AI_CONFIG_CACHE_TTL_MS = 60_000;

let cachedAiKeys: { value: AiLlmConfig; expiresAt: number } | null = null;
let cachedTeachingStyle: { value: string; expiresAt: number } | null = null;
const geminiSlotCooldownUntil = new Map<string, number>();

export function parseApiKeys(raw?: string | null): string[] {
  if (!raw || typeof raw !== "string") return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const k = part.trim();
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}

export function resetGeminiCooldownsForTests(): void {
  geminiSlotCooldownUntil.clear();
  cachedAiKeys = null;
  cachedTeachingStyle = null;
}

export interface AiLlmConfig {
  geminiKey?: string;
  groqKey?: string;
  openRouterKey?: string;
  openAiKey?: string;
}

export async function getOptionalAiKeys(): Promise<AiLlmConfig> {
  if (cachedAiKeys && Date.now() < cachedAiKeys.expiresAt) {
    return cachedAiKeys.value;
  }

  let geminiKey = process.env.GEMINI_API_KEY;
  let groqKey = process.env.GROQ_API_KEY;
  let openRouterKey = process.env.OPENROUTER_API_KEY;
  let openAiKey = process.env.OPENAI_API_KEY;

  try {
    const row = await prisma.platformSetting.findUnique({ where: { key: AI_LLM_SETTING_KEY } });
    if (row?.value) {
      const dec = decryptForUser(AI_LLM_VAULT_ID, row.value);
      if (dec && !dec.startsWith("[")) {
        const parsed = JSON.parse(dec) as AiLlmConfig;
        geminiKey = parsed.geminiKey || geminiKey;
        groqKey = parsed.groqKey || groqKey;
        openRouterKey = parsed.openRouterKey || openRouterKey;
        openAiKey = parsed.openAiKey || openAiKey;
      }
    }
  } catch {
    // تجاهل والعودة لمتغيرات البيئة
  }

  const resolved = { geminiKey, groqKey, openRouterKey, openAiKey };
  cachedAiKeys = { value: resolved, expiresAt: Date.now() + AI_CONFIG_CACHE_TTL_MS };
  return resolved;
}

export async function saveAiLlmConfig(input: AiLlmConfig): Promise<void> {
  let existing: AiLlmConfig = {};
  try {
    const row = await prisma.platformSetting.findUnique({ where: { key: AI_LLM_SETTING_KEY } });
    if (row?.value) {
      const dec = decryptForUser(AI_LLM_VAULT_ID, row.value);
      if (dec && !dec.startsWith("[")) {
        existing = JSON.parse(dec);
      }
    }
  } catch {
    // تجاهل
  }

  const pickKey = (nextVal?: string, prevVal?: string) => {
    if (nextVal === undefined) return prevVal || "";
    const t = nextVal.trim();
    if (!t) return "";
    if (t.includes("••••")) return prevVal || "";
    return t;
  };

  const merged: AiLlmConfig = {
    geminiKey: pickKey(input.geminiKey, existing.geminiKey),
    groqKey: pickKey(input.groqKey, existing.groqKey),
    openRouterKey: pickKey(input.openRouterKey, existing.openRouterKey),
    openAiKey: pickKey(input.openAiKey, existing.openAiKey),
  };

  const encrypted = encryptForUser(AI_LLM_VAULT_ID, JSON.stringify(merged));
  await prisma.platformSetting.upsert({
    where: { key: AI_LLM_SETTING_KEY },
    update: { value: encrypted },
    create: { key: AI_LLM_SETTING_KEY, value: encrypted },
  });
  cachedAiKeys = null;
}

export async function getAiLlmConfigSummary() {
  const keys = await getOptionalAiKeys();
  const activeProvider = keys.geminiKey
    ? "GEMINI"
    : keys.groqKey
    ? "GROQ"
    : keys.openRouterKey
    ? "OPENROUTER"
    : keys.openAiKey
    ? "OPENAI"
    : "NONE";

  return {
    isConfigured: activeProvider !== "NONE",
    activeProvider,
    hasGeminiKey: Boolean(keys.geminiKey),
    hasGroqKey: Boolean(keys.groqKey),
    hasOpenRouterKey: Boolean(keys.openRouterKey),
    hasOpenAiKey: Boolean(keys.openAiKey),
  };
}

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { fileData: { fileUri: string; mimeType: string } };

function parseDataUrlImage(dataUrl?: string | null): { mimeType: string; data: string } | null {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const m = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return null;
  const mimeType = m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase();
  return { mimeType, data: m[2] };
}

const ACADEMIC_GEMINI_MODELS = [
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
];

const CHAT_GEMINI_MODELS = [
  "gemini-3-flash-preview",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
];

async function callOpenAiCompatible(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  recentMessages: { role: string; content: string }[];
  userInput: string;
  imageDataUrl?: string | null;
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<{ ok: boolean; text?: string; error?: string }> {
  try {
    const userContent = params.imageDataUrl
      ? [
          { type: "text", text: params.userInput },
          { type: "image_url", image_url: { url: params.imageDataUrl } },
        ]
      : params.userInput;

    const res = await fetch(params.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        messages: [
          { role: "system", content: params.systemInstruction },
          ...params.recentMessages.slice(-10).map((m) => ({
            role: m.role === "ASSISTANT" ? "assistant" : "user",
            content: m.content,
          })),
          { role: "user", content: userContent },
        ],
        temperature: params.temperature ?? 0.85,
        max_tokens: params.maxTokens ?? 1600,
        ...(params.jsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(params.timeoutMs ?? 22000),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      return { ok: false, error: `HTTP ${res.status}: ${errBody.slice(0, 160)}` };
    }
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    return text ? { ok: true, text } : { ok: false, error: "رد فارغ من المزود" };
  } catch (err: any) {
    return { ok: false, error: err?.message || "فشل الاتصال بالمزود" };
  }
}

async function callGemini(params: {
  apiKey: string;
  systemInstruction?: string;
  contents: { role: string; parts: GeminiPart[] }[];
  jsonMode?: boolean;
  maxOutputTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  models?: string[];
}): Promise<{ ok: boolean; model?: string; text?: string; error?: string }> {
  const models = params.models && params.models.length > 0 ? params.models : ACADEMIC_GEMINI_MODELS;
  const apiKeys = parseApiKeys(params.apiKey);
  if (apiKeys.length === 0) {
    return { ok: false, error: "لم يتم تهيئة مفتاح Gemini" };
  }

  let lastError = "فشل الاتصال بـ Gemini";
  const now = Date.now();

  // تدوير الطلب عبر المفاتيح والنماذج مع تجاوز أي خانة أبلغت عن 429 مؤخراً لمدة 45 ثانية
  for (const model of models) {
    for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
      const candidateKey = apiKeys[keyIdx];
      const slotKey = `${keyIdx}:${model}`;
      const cooldownUntil = geminiSlotCooldownUntil.get(slotKey) || 0;
      if (now < cooldownUntil) {
        continue;
      }

      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
            candidateKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...(params.systemInstruction
                ? { systemInstruction: { parts: [{ text: params.systemInstruction }] } }
                : {}),
              contents: params.contents,
              generationConfig: {
                temperature: params.temperature ?? 0.7,
                maxOutputTokens: params.maxOutputTokens ?? 2048,
                ...(params.jsonMode ? { responseMimeType: "application/json" } : {}),
              },
            }),
            signal: AbortSignal.timeout(params.timeoutMs ?? 20000),
          }
        );

        if (res.ok) {
          const data = await res.json();
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const combinedText = parts
            .filter((p: any) => !p?.thought && typeof p?.text === "string")
            .map((p: any) => p.text)
            .join("")
            .trim();
          if (combinedText) {
            return { ok: true, model, text: combinedText };
          }
          lastError = `رد فارغ من ${model}`;
        } else {
          const errText = await res.text().catch(() => "");
          lastError = `HTTP ${res.status} (${model}): ${errText.slice(0, 180)}`;
          if (res.status === 429) {
            geminiSlotCooldownUntil.set(slotKey, Date.now() + 45_000);
          }
          // لو المفتاح نفسه مرفوض أمنياً نوقف استخدامه على باقي النماذج ونكمل لباقي المفاتيح إن وجدت
          if (res.status === 400 || res.status === 401 || res.status === 403) {
            geminiSlotCooldownUntil.set(slotKey, Date.now() + 120_000);
          }
        }
      } catch (e: any) {
        lastError = e?.message || `فشل الاتصال بـ ${model}`;
      }
    }
  }

  return { ok: false, error: lastError };
}

export async function testConfiguredAiProvider(): Promise<{
  ok: boolean;
  provider: string;
  reply?: string;
  error?: string;
}> {
  const { geminiKey, groqKey, openRouterKey, openAiKey } = await getOptionalAiKeys();
  const prompt = "رد بجملة قصيرة واحدة بالعامية المصرية كأنك زميل طالب هندسة: قول إن النظام شغال تمام.";

  if (geminiKey) {
    const g = await callGemini({
      apiKey: geminiKey,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      maxOutputTokens: 1024,
      temperature: 0.7,
    });
    return g.ok
      ? { ok: true, provider: `Google Gemini (${g.model})`, reply: g.text?.trim() }
      : { ok: false, provider: "Gemini", error: g.error };
  }

  if (groqKey) {
    const r = await callOpenAiCompatible({
      endpoint: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: groqKey,
      model: "llama-3.3-70b-versatile",
      systemInstruction: "أنت زميل طالب هندسة مصري ودود.",
      recentMessages: [],
      userInput: prompt,
    });
    return r.ok
      ? { ok: true, provider: "Groq (Llama 3.3 70B)", reply: r.text?.trim() }
      : { ok: false, provider: "Groq", error: r.error };
  }

  if (openRouterKey) {
    const r = await callOpenAiCompatible({
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      apiKey: openRouterKey,
      model: "meta-llama/llama-3.3-70b-instruct:free",
      systemInstruction: "أنت زميل طالب هندسة مصري ودود.",
      recentMessages: [],
      userInput: prompt,
    });
    return r.ok
      ? { ok: true, provider: "OpenRouter Free", reply: r.text?.trim() }
      : { ok: false, provider: "OpenRouter", error: r.error };
  }

  if (openAiKey) {
    const r = await callOpenAiCompatible({
      endpoint: "https://api.openai.com/v1/chat/completions",
      apiKey: openAiKey,
      model: "gpt-4o-mini",
      systemInstruction: "أنت زميل طالب هندسة مصري ودود.",
      recentMessages: [],
      userInput: prompt,
    });
    return r.ok
      ? { ok: true, provider: "OpenAI (gpt-4o-mini)", reply: r.text?.trim() }
      : { ok: false, provider: "OpenAI", error: r.error };
  }

  return { ok: false, provider: "NONE", error: "لم يتم حفظ أي مفتاح ذكاء اصطناعي بعد." };
}

const AI_TEACHING_STYLE_KEY = "AI_TEACHING_STYLE";

export async function getTeachingStyleGuide(): Promise<string> {
  if (cachedTeachingStyle && Date.now() < cachedTeachingStyle.expiresAt) {
    return cachedTeachingStyle.value;
  }
  try {
    const row = await prisma.platformSetting.findUnique({ where: { key: AI_TEACHING_STYLE_KEY } });
    const value = row?.value?.trim() || "";
    cachedTeachingStyle = { value, expiresAt: Date.now() + AI_CONFIG_CACHE_TTL_MS };
    return value;
  } catch {
    return "";
  }
}

export async function saveTeachingStyleGuide(styleText: string): Promise<void> {
  const trimmed = (styleText || "").trim();
  await prisma.platformSetting.upsert({
    where: { key: AI_TEACHING_STYLE_KEY },
    update: { value: trimmed },
    create: { key: AI_TEACHING_STYLE_KEY, value: trimmed },
  });
  cachedTeachingStyle = { value: trimmed, expiresAt: Date.now() + AI_CONFIG_CACHE_TTL_MS };
}

export async function analyzeLectureVideo(videoRecordId: string): Promise<{
  ok: boolean;
  digest?: string;
  reason?: string;
}> {
  const video = await prisma.video.findUnique({
    where: { id: videoRecordId },
    include: {
      lesson: {
        include: {
          subject: true,
          files: true,
        },
      },
    },
  });

  if (!video) return { ok: false, reason: "الفيديو غير موجود" };
  if (video.videoId.startsWith("demo-")) {
    return { ok: false, reason: "فيديو تجريبي" };
  }

  const { geminiKey } = await getOptionalAiKeys();

  if (video.provider === "YOUTUBE" && geminiKey) {
    const ytUrl = `https://www.youtube.com/watch?v=${video.videoId}`;
    const prompt = `أنت بتسمع وبتشوف محاضرة دراسية بعنوان "${video.title}" من درس "${video.lesson.title}" في مادة "${video.lesson.subject.name}" عشان تتعلم أسلوب شرح المحاضر وتشرح للطلاب بنفس طريقته بالظبط.

اكتب ملخصاً دقيقاً باللغة العربية يحتوي على 4 أجزاء واضحة:
1. الموضوعات والمفاهيم الأساسية المشروحة في المحاضرة.
2. القوانين والمعادلات والرموز والوحدات كما استخدمها المحاضر.
3. أهم الأمثلة أو المسائل التي حلّها المحاضر وخطوات الحل التي اتبعها.
4. أسلوب وطريقة شرح المحاضر الخاصة (ترتيب العرض، طريقة التبسيط، الجمل المتكررة أو التلميحات الذكية) عشان نقدر نحل أي سؤال بنفس طريقته.`;

    const res = await callGemini({
      apiKey: geminiKey,
      contents: [
        {
          role: "user",
          parts: [
            { fileData: { fileUri: ytUrl, mimeType: "video/*" } },
            { text: prompt },
          ],
        },
      ],
      maxOutputTokens: 2048,
      temperature: 0.3,
      timeoutMs: 28000,
    });

    if (res.ok && res.text) {
      await prisma.video.update({
        where: { id: video.id },
        data: {
          aiDigest: res.text.trim(),
          aiAnalyzedAt: new Date(),
        },
      });
      return { ok: true, digest: res.text.trim() };
    }
    return { ok: false, reason: res.error || "تعذر تحليل فيديو يوتيوب" };
  }

  // للفيديوهات غير اليوتيوب أو بدون مفتاح Gemini: تجميع سياق الدرس والملفات إن وجد وصف فعلي
  const contextParts: string[] = [];
  if (video.lesson.description?.trim()) {
    contextParts.push(`وصف المحاضرة: ${video.lesson.description.trim()}`);
  }
  if (video.lesson.files.length > 0) {
    contextParts.push(`الملفات المرفقة: ${video.lesson.files.map((f) => f.title).join("، ")}`);
  }
  if (contextParts.length > 0) {
    const fallbackDigest = `مادة ${video.lesson.subject.name} — ${video.lesson.title} (${video.title})\n${contextParts.join("\n")}`;
    await prisma.video.update({
      where: { id: video.id },
      data: {
        aiDigest: fallbackDigest,
        aiAnalyzedAt: new Date(),
      },
    });
    return { ok: true, digest: fallbackDigest };
  }

  return { ok: false, reason: "مزود الفيديو ليس يوتيوب أو مفتاح Gemini غير متوفر" };
}

export async function syncPendingLectureDigests(options?: {
  limit?: number;
  force?: boolean;
}): Promise<{
  analyzedCount: number;
  failedCount: number;
  totalEligible: number;
}> {
  const limit = options?.limit ?? 8;
  const whereClause: any = {
    provider: "YOUTUBE",
    NOT: { videoId: { startsWith: "demo-" } },
    ...(options?.force ? {} : { aiDigest: null }),
  };

  const videos = await prisma.video.findMany({
    where: whereClause,
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true },
  });

  let analyzedCount = 0;
  let failedCount = 0;
  for (const v of videos) {
    const r = await analyzeLectureVideo(v.id);
    if (r.ok) analyzedCount++;
    else failedCount++;
  }

  return {
    analyzedCount,
    failedCount,
    totalEligible: videos.length,
  };
}

async function getStudentCurriculumKnowledge(userId: string): Promise<string> {
  try {
    const [purchases, teachingStyle] = await Promise.all([
      prisma.purchase.findMany({
        where: { userId, status: "COMPLETED" },
        select: { subjectId: true },
      }),
      getTeachingStyleGuide(),
    ]);

    const subjectIds = purchases.map((p) => p.subjectId);
    const sections: string[] = [];

    if (teachingStyle) {
      sections.push(`توجيهات أسلوب شرح المنهج المعتمدة:\n${teachingStyle}`);
    }

    if (subjectIds.length > 0) {
      const [analyzedVideos, explainedQuestions] = await Promise.all([
        prisma.video.findMany({
          where: {
            aiDigest: { not: null },
            lesson: {
              subjectId: { in: subjectIds },
              isPublished: true,
            },
          },
          include: {
            lesson: {
              include: { subject: { select: { name: true } } },
            },
          },
          orderBy: { aiAnalyzedAt: "desc" },
          take: 6,
        }),
        prisma.question.findMany({
          where: {
            subjectId: { in: subjectIds },
            explanation: { not: null },
          },
          include: {
            subject: { select: { name: true } },
          },
          take: 6,
        }),
      ]);

      if (analyzedVideos.length > 0) {
        const videoBlocks = analyzedVideos.map(
          (v) =>
            `• [${v.lesson.subject.name} — ${v.lesson.title} / ${v.title}]:\n${(
              v.aiDigest || ""
            ).slice(0, 900)}`
        );
        sections.push(`محتوى وأسلوب شرح المحاضرات اللي اتسمعت في مواد الطالب:\n${videoBlocks.join("\n\n")}`);
      }

      if (explainedQuestions.length > 0) {
        const qBlocks = explainedQuestions
          .filter((q) => q.explanation?.trim())
          .map(
            (q) =>
              `• (${q.subject.name}) سؤال: ${q.text.slice(0, 140)} => أسلوب الحل في المنهج: ${q.explanation!.slice(0, 260)}`
          );
        if (qBlocks.length > 0) {
          sections.push(`نماذج من طريقة الحل المعتمدة في بنك أسئلة المنهج:\n${qBlocks.join("\n")}`);
        }
      }
    }

    return sections.join("\n\n");
  } catch {
    return "";
  }
}

export async function generateAiCompanionReply(params: {
  userId: string;
  userMessage: string;
  userSticker?: string | null;
  imageDataUrl?: string | null;
  ipAddress?: string;
  userAgent?: string;
  context: StudentLearningContext;
  decryptedSecrets: { id: string; title: string; content: string; category: string; createdAt: Date }[];
  recentMessages: { role: string; content: string }[];
}): Promise<{
  reply: string;
  imageUrl?: string | null;
  reactToUser?: string | null;
  sticker?: string | null;
  savedSecret?: { id: string; title: string; content: string };
  savedNickname?: { id: string; title: string; content: string };
  phoneDispatch?: { sent: boolean; phone: string | null; waDirectUrl: string | null };
}> {
  const { userId, userMessage, userSticker, imageDataUrl, ipAddress, userAgent, context, decryptedSecrets, recentMessages } = params;
  const userStickerDef = userSticker ? STICKER_MAP.get(userSticker) : null;
  const parsedImage = parseDataUrlImage(imageDataUrl);
  const effectiveUserInput = userMessage.trim()
    ? userStickerDef
      ? `${userMessage.trim()} [بعتلك استيكر: ${userStickerDef.emoji} ${userStickerDef.label}]`
      : userMessage.trim()
    : parsedImage
    ? "اشرحلي أو حللي السؤال اللي في الصورة دي بالخطوات الواضحة."
    : userStickerDef
    ? `[الطالب بعتلك استيكر: ${userStickerDef.emoji} "${userStickerDef.label}"]`
    : "";

  const norm = normalizeArabic(effectiveUserInput);
  const oldFirstName = extractFirstName(context.user.name);

  // فحص الشتائم والإهانة قبل أي شيء: تحذير حازم في المرة الأولى، وبلاغ للأدمن عند التكرار
  if (detectInsultOrProfanity(userMessage)) {
    const warn = await handleInsultWarning({
      userId,
      userName: context.user.name,
      ipAddress,
      userAgent,
    });
    return {
      reply: warn.reply,
      reactToUser: null,
      sticker: null,
    };
  }

  // 0. فحص طلب تغيير الاسم المفضل الدائم (ومنع استخدام الاسم القديم نهائياً)
  let savedNickname: { id: string; title: string; content: string } | undefined;
  const detectedNick = detectPreferredNickname(userMessage);
  if (detectedNick) {
    const saved = await savePreferredNickname(userId, detectedNick);
    savedNickname = { id: saved.id, title: "الاسم المفضل", content: saved.nickname };
  }

  let activeNickname =
    savedNickname?.content ||
    context.user.preferredNickname ||
    decryptedSecrets.find((s) => s.category === "NICKNAME")?.content ||
    null;

  const firstName = activeNickname || oldFirstName;

  // 1. فحص رغبة الطالب في حفظ سر شخصي داخل الخزنة المشفرة
  const secretTriggers = [
    "احفظ سر",
    "احفظلي سر",
    "سري",
    "عايز اقولك سر",
    "هقولك سر",
    "متقولش لحد",
    "خلي بالك من سر",
    "خزنه",
    "سر:",
    "خبي",
  ];
  const wantsToSaveSecret = secretTriggers.some((k) => norm.includes(k));

  let savedSecret: { id: string; title: string; content: string } | undefined;
  if (wantsToSaveSecret && userMessage.trim().length > 6) {
    const cleanedSecret =
      userMessage
        .replace(/^(احفظ سر|احفظلي سر|عايز أقولك سر|عايز اقولك سر|هقولك سر|سر:|خبي)[:\s-]*/i, "")
        .trim() || userMessage.trim();
    const shortTitle =
      cleanedSecret.length > 36 ? cleanedSecret.slice(0, 36) + "..." : cleanedSecret;

    const created = await prisma.aiPrivateSecret.create({
      data: {
        userId,
        encryptedTitle: encryptForUser(userId, shortTitle),
        encryptedContent: encryptForUser(userId, cleanedSecret),
        category: "SECRET",
      },
    });
    savedSecret = { id: created.id, title: shortTitle, content: cleanedSecret };
  }

  // 2. فحص طلب الإرسال إلى رقم الهاتف الخاص عبر الواتساب
  const phoneTriggers = [
    "ابعتلي علي رقمي",
    "ابعت علي رقمي",
    "ابعتلي علي الواتس",
    "ابعتلي واتس",
    "فكرني علي رقمي",
    "ذكرني علي رقمي",
    "رساله علي رقمي",
    "ابعتلي رساله",
    "علي موبايلي",
  ];
  const wantsPhoneReminder = phoneTriggers.some((k) => norm.includes(k));

  let phoneDispatch: { sent: boolean; phone: string | null; waDirectUrl: string | null } | undefined;
  if (wantsPhoneReminder) {
    const res = await sendPhoneReminderToStudent(userId);
    phoneDispatch = {
      sent: res.sent,
      phone: res.phone,
      waDirectUrl: res.waDirectUrl,
    };
  }

  // 3. تجهيز سياق الدردشة الحرة + معرفة المحاضرات التي سمعها وأسلوب شرح المنهج
  const [{ geminiKey, openAiKey, groqKey, openRouterKey }, curriculumKnowledge] =
    await Promise.all([getOptionalAiKeys(), getStudentCurriculumKnowledge(userId)]);

  const enrolledNamesText =
    context.enrolledSubjectNames && context.enrolledSubjectNames.length > 0
      ? ` (${context.enrolledSubjectNames.join("، ")})`
      : "";

  const lectureSummaryText = [
    `المواد المشترك بها: ${context.enrolledSubjectsCount}${enrolledNamesText}`,
    `محاضرات جديدة لم يسمعها (${context.unwatchedLectures.length}): ${
      context.unwatchedLectures
        .slice(0, 5)
        .map((l) => `${l.subjectName} - ${l.lessonTitle} (${formatDurationArabic(l.durationSeconds)})`)
        .join(" | ") || "لا يوجد"
    }`,
    `محاضرات بدأها ولم يكملها (${context.unfinishedLectures.length}): ${
      context.unfinishedLectures
        .slice(0, 5)
        .map(
          (l) =>
            `${l.subjectName} - ${l.videoTitle} (الدقيقة ${Math.max(
              1,
              Math.floor(l.lastPositionSeconds / 60)
            )})`
        )
        .join(" | ") || "لا يوجد"
    }`,
    `امتحانات مفتوحة الآن (${context.pendingExams.length}): ${
      context.pendingExams.map((e) => `${e.title} (${e.subjectName})`).join(" | ") || "لا يوجد"
    }`,
  ].join("\n");

  const secretsSummaryText =
    decryptedSecrets.filter((s) => s.category !== "NICKNAME").length > 0
      ? decryptedSecrets
          .filter((s) => s.category !== "NICKNAME")
          .slice(0, 10)
          .map((s, i) => `${i + 1}. ${s.content}`)
          .join("\n")
      : "لا توجد أسرار محفوظة بعد.";

  const stickerMenuText = AI_STICKERS.map((s) => `${s.id} (${s.emoji} ${s.label})`).join("، ");

  const identityLine = activeNickname
    ? `الاسم المفضل الوحيد لصاحبك: "${activeNickname}" — اندهله بيه فقط، وممنوع نهائياً تناديه بأي اسم قديم أو أي اسم تاني غير "${activeNickname}".`
    : `اسمه: ${firstName} (تقدر تقول "يا ${firstName}" أحياناً بالراحة).`;

  const sanitizedRecentMessages = activeNickname
    ? recentMessages.map((m) => ({
        role: m.role,
        content: scrubOldNameFromText(m.content, oldFirstName, activeNickname!),
      }))
    : recentMessages;

  const isAcademicQuestion = isAcademicQuestionMessage(
    userMessage,
    Boolean(parsedImage),
    sanitizedRecentMessages
  );

  const isLevel1 = Boolean(
    context.user.academicLevelName &&
      (context.user.academicLevelName.includes("الأول") || context.user.academicLevelName.includes("1"))
  );
  const isMechatronicsLevel1 = context.user.department === "MECHATRONICS" && isLevel1;
  const isAiLevel1 = context.user.department === "AI" && isLevel1;
  const isArchitectureLevel1 = context.user.department === "ARCHITECTURE" && isLevel1;
  const isCivilLevel1 = context.user.department === "CIVIL" && isLevel1;
  const mentionsMechatronics =
    norm.includes("ميكاترونكس") || norm.includes("ميكاترونيكس") || norm.includes("ميكاترونيات");
  const mentionsAi = norm.includes("ذكاء") || norm.includes("الذكاء");
  const mentionsArchitecture =
    norm.includes("عماره") ||
    norm.includes("معماري") ||
    norm.includes("العماره") ||
    norm.includes("المعماري");
  const mentionsCivil =
    norm.includes("انشائي") ||
    norm.includes("انشاءات") ||
    norm.includes("مدني") ||
    norm.includes("المدني") ||
    norm.includes("المدنيه") ||
    norm.includes("الانشائيه");
  const asksAboutSchedule = [
    "جدول",
    "الجدول",
    "مواعيد",
    "معاد",
    "السكشن",
    "السكاشن",
    "المعمل",
    "المعامل",
  ].some((k) => norm.includes(k));

  const targetSchedule =
    mentionsMechatronics || (isMechatronicsLevel1 && !mentionsAi && !mentionsArchitecture && !mentionsCivil)
      ? {
          image: MECHATRONICS_LEVEL1_TIMETABLE_IMAGE,
          text: MECHATRONICS_LEVEL1_TIMETABLE_TEXT,
          label: "أولى ميكاترونكس",
        }
      : mentionsAi || (isAiLevel1 && !mentionsMechatronics && !mentionsArchitecture && !mentionsCivil)
      ? {
          image: AI_LEVEL1_TIMETABLE_IMAGE,
          text: AI_LEVEL1_TIMETABLE_TEXT,
          label: "أولى ذكاء اصطناعي",
        }
      : mentionsArchitecture || (isArchitectureLevel1 && !mentionsMechatronics && !mentionsAi && !mentionsCivil)
      ? {
          image: ARCHITECTURE_LEVEL1_TIMETABLE_IMAGE,
          text: ARCHITECTURE_LEVEL1_TIMETABLE_TEXT,
          label: "أولى عمارة رقمية",
        }
      : mentionsCivil || (isCivilLevel1 && !mentionsMechatronics && !mentionsAi && !mentionsArchitecture)
      ? {
          image: CIVIL_LEVEL1_TIMETABLE_IMAGE,
          text: CIVIL_LEVEL1_TIMETABLE_TEXT,
          label: "أولى هندسة إنشائية (مدني)",
        }
      : null;

  const wantsDirectScheduleImage =
    Boolean(targetSchedule) &&
    asksAboutSchedule &&
    (norm.includes("جدول") || norm.includes("الجدول"));

  const scheduleInstructionBlock =
    targetSchedule && (isLevel1 || asksAboutSchedule)
      ? `\n${targetSchedule.text}\n[ملاحظة جدول: ممنوع ذكر أي أسماء دكاترة أو معيدين. لو الطالب طلب صورة الجدول أو سأل عن الجدول، خلي "sendScheduleImage": true عشان صورة الجدول تتبعتله.]`
      : "";

  const academicPromptRules = isAcademicQuestion
    ? `قواعد حل الأسئلة والمسائل والشرح الهندسي (أولوية قصوى للدقة العلمية 100%):
1. الطالب باعتلك سؤال علمي أو مسألة أو كود أو طلب ملخص/اختبار أو صورة سؤال: هنا الدقة والصحة العلمية أهم من الاختصار! ممنوع التسرع أو التخمين.
2. اقرأ المعطيات والأرقام والإشارات والوحدات (أو الصورة والرسمة) بحذر شديد قبل أي حساب. ولو سياق المحاضرات المذكور يخص موضوعاً مختلفاً عن سؤال الطالب الحالي، تجاهل سياق المحاضرة وحل سؤال الطالب نفسه بدقة.
3. لو الطالب أرفق صورة سؤال: ابدأ بكتابة نص أو معطيات السؤال كما قرأتها من الصورة باختصار في أول سطرين، ثم ابدأ الحل.
4. اشرح الحل خطوة بخطوة بترتيب واضح:
   - اكتب القانون أو المبدأ الهندسي المستخدم أولاً.
   - عوّض بالأرقام والوحدات خطوة بسطر منفصل واحسب الناتج بدقة حسابية كاملة.
   - راجع الناتج النهائي وتأكد من الوحدات والإشارات (والتحويل بين الدرجات والراديان أو الوحدات الهندسية مثل kΩ/Ω و mA/A و kW/W) وقارنه بكل الاختيارات المتاحة لو السؤال اختيار من متعدد (MCQ).
   - اختم بسطر واضح فيه "الإجابة النهائية:" (والحرف الصحيح لو MCQ).
5. لو طلب اختبار/كويز: جهّز أسئلة MCQ هندسية دقيقة بمستوى جامعي مرتبطة بمواده وقسمه، وضع الإجابات الصحيحة مع التعليل المختصر في قسم واضح في الأسفل.
6. لو الصورة غير واضحة أو فيها جزء مقطوع أو معطى ناقص: قل للطالب بوضوح ما هو الجزء غير الواضح بدلاً من تأليف أرقام خاطئة.
7. للتنسيق الرياضي والكتابي: اكتب المعادلات بوضوح بصيغة LaTeX سليمة مثل $...$ أو $$...$$ (أو برموز واضحة)، واكتب العناوين والخطوات بأرقام وأسطر منظمة بدون رموز ماركداون مثل ### أو ** أو --- لأن واجهة الشات تعرض النص والمعادلات مباشرة، ولا تستخدم أي تنسيق JSON — اكتب الحل والشرح العربي/الإنجليزي مباشرة.`
    : `قواعد الأسلوب المهمة جداً:
1. خليك رايق وسالك وودود في كلامك:
   - مثال لو قالك "عامل إيه يسطا": رد ببساطة زي "فل الفل يا عم، إنت إيه الدنيا؟" أو "تمام والله، أخبارك إنت إيه؟".
   - ممنوع الرخامة أو الجدال أو المعاتبة زي "كررتها ليه" أو "ما لسه قايلك" — خليك دايماً خفيف وذوق ورايق.
2. الردود القصيرة هي الأساس:
   - في الدردشة العادية والفضفضة والهزار: رد في **جملة واحدة أو جملتين قصار بالكتير** (كلام واتساب سريع من غير رغي أو مقالات أو مقدمات).
3. لو طلب تناديه باسم جديد، احفظه في بالك فوراً واكتب الاسم الجديد في حقل "preferredNickname" في الـ JSON، ومن اللحظة دي متندهلوش أبداً بالاسم القديم.
4. متقولش أبداً إنك ذكاء اصطناعي أو بوت أو ChatGPT، ومتختمش كلامك بجمل المساعدين ("تحب أساعدك في حاجة تانية؟")، ومترصش نقط وأرقام في الكلام العادي.
5. متجيبش سيرة المحاضرات أو الكورسات إلا لو هو سأل عنها.
6. أي سر يحكيهولك بينكم إنتو الاتنين بس ومحدش غيره يقدر يشوفه.`;

  const jsonContractBlock = isAcademicQuestion
    ? ""
    : `
الاستيكرز (اختياري ونادر — ابعته فقط لو في نكتة جامدة، تشجيع كبير، أو فضفضة محتاجة دعم، وفي 80% من الرسايل خليه null):
${stickerMenuText}

الريأكت (مهم جداً — ممنوع تعمل ريأكت على كل رسالة!):
- في التحيات العادية (زي "عامل إيه"، "ازيك"، "أهلاً")، والأسئلة العادية، والكلام العام: خلي "reactToUser": null دايماً.
- اعمل ريأكت بإيموجي واحد فقط لما الرسالة تستاهل فعلاً: نكتة تضحك (😂)، فضفضة أو ضيق (🫂)، إنجاز حلو (🔥 أو 👏)، أو شكر مؤثر (❤️).

رد بصيغة JSON فقط:
{"reactToUser":null,"sticker":null,"preferredNickname":null,"isInsult":false,"sendScheduleImage":false,"reply":"ردك القصير الرايق هنا"}
(ملاحظة: لو الطالب شتمك أو سبّك بأي لفظ بذيء أو مهين، خلي "isInsult": true فقط وهنرد عليه بتحذير الأدمن.)`;

  const systemInstruction = `إنت اسمك "هندكس" (وبالبساطة "بشمهندس هندكس")، صاحب الطالب المقرّب وزميله الشاطر في كلية الهندسة، كلامك ودود وواضح.
${identityLine}
معلومات عنه لو احتجتها: فرقة ${context.user.academicLevelName || "هندسة"}، قسم ${context.user.department || "عام"}، رقمه ${context.user.phone || "مش متسجل"}.

${academicPromptRules}

معلومات الدراسة (لوقت الحاجة فقط):
${lectureSummaryText}${scheduleInstructionBlock}
${curriculumKnowledge ? `\n${curriculumKnowledge}\n\n[ملاحظة منهج: استخدم أسلوب الشرح المناسب للمنهج فقط إذا كان السؤال في نفس موضوع المحاضرات المذكورة.]` : ""}

أسراره اللي حكاهالك (بينا إحنا الاتنين):
${secretsSummaryText}
${savedNickname ? `\n[تم تسجيل اسمه المفضل الجديد "${savedNickname.content}" بنجاح — التزم بيه فقط.]` : ""}
${savedSecret ? `\n[تم حفظ كلامه الأخير "${savedSecret.title}" بأمان.]` : ""}
${parsedImage ? `\n[الطالب بعتلك صورة سؤال واقف معاه: انقل السؤال/المعادلات/القيم من الصورة بدقة أولاً ثم حلها خطوة بخطوة وتحقق من الحسابات والاختيار الصحيح.]` : ""}
${
  phoneDispatch
    ? phoneDispatch.phone
      ? `\n[اتبعَت التذكير على واتساب رقمه (${phoneDispatch.phone}).]`
      : `\n[معندوش رقم موبايل متسجل.]`
    : ""
}${jsonContractBlock}`;

  const applySelectiveReactionPolicy = (parsed: ParsedAiReply): ParsedAiReply => {
    const hasEmotionOrTrigger =
      Boolean(userStickerDef) ||
      Boolean(savedSecret) ||
      /😂|🤣|❤️|🫂|🔥|😭|💔|😢|ههه/.test(userMessage) ||
      [
        "نكته",
        "ضحك",
        "مخنوق",
        "تعبان",
        "مضغوط",
        "زهقان",
        "قرفان",
        "خلصت",
        "نجحت",
        "قفلت",
        "شكرا",
        "حبيبي",
        "تسلم",
        "بحبك",
        "فرحان",
        "زعلان",
      ].some((k) => norm.includes(k));

    if (!hasEmotionOrTrigger) {
      return {
        ...parsed,
        reactToUser: null,
        sticker: null,
      };
    }
    return parsed;
  };

  const finalizeLlmResult = async (parsed: ParsedAiReply) => {
    if (parsed.isInsult) {
      const warn = await handleInsultWarning({
        userId,
        userName: context.user.name,
        ipAddress,
        userAgent,
      });
      return {
        reply: warn.reply,
        reactToUser: null,
        sticker: null,
      };
    }

    let finalNick = activeNickname;
    if (!savedNickname && parsed.preferredNickname) {
      const saved = await savePreferredNickname(userId, parsed.preferredNickname);
      savedNickname = { id: saved.id, title: "الاسم المفضل", content: saved.nickname };
      finalNick = saved.nickname;
    }

    const filtered = applySelectiveReactionPolicy(parsed);
    const cleanReply = finalNick
      ? scrubOldNameFromText(filtered.reply, oldFirstName, finalNick)
      : filtered.reply;

    const shouldSendScheduleImg =
      Boolean(targetSchedule) &&
      (wantsDirectScheduleImage || Boolean(parsed.sendScheduleImage));

    return {
      ...filtered,
      reply: cleanReply,
      imageUrl: shouldSendScheduleImg && targetSchedule ? targetSchedule.image : null,
      savedSecret,
      savedNickname,
      phoneDispatch,
    };
  };

  // محاولة 1: Gemini API
  if (geminiKey) {
    const userParts: GeminiPart[] = parsedImage
      ? [
          { text: effectiveUserInput },
          { inlineData: { mimeType: parsedImage.mimeType, data: parsedImage.data } },
        ]
      : [{ text: effectiveUserInput }];

    const contents: { role: string; parts: GeminiPart[] }[] = [
      ...sanitizedRecentMessages.slice(-10).map((m) => ({
        role: m.role === "ASSISTANT" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      { role: "user", parts: userParts },
    ];

    const g = await callGemini({
      apiKey: geminiKey,
      systemInstruction,
      contents,
      jsonMode: !isAcademicQuestion,
      maxOutputTokens: isAcademicQuestion ? 4096 : 1536,
      temperature: isAcademicQuestion ? 0.1 : 0.75,
      timeoutMs: isAcademicQuestion ? 28000 : 16000,
      models: isAcademicQuestion ? ACADEMIC_GEMINI_MODELS : CHAT_GEMINI_MODELS,
    });
    if (g.ok && g.text) {
      const parsed = isAcademicQuestion
        ? { reply: g.text.trim(), reactToUser: null, sticker: null }
        : parseStructuredAiOutput(g.text);
      if (isCleanLlmReply(parsed.reply)) {
        return await finalizeLlmResult(parsed);
      }
    }
  }

  // محاولة 2: Groq / OpenRouter / OpenAI عبر الواجهة الموحدة
  const openAiCompatibleProviders = [
    !parsedImage && groqKey
      ? {
          endpoint: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: groqKey,
          model: "llama-3.3-70b-versatile",
          jsonMode: !isAcademicQuestion,
          vision: false,
        }
      : null,
    openRouterKey
      ? {
          endpoint: "https://openrouter.ai/api/v1/chat/completions",
          apiKey: openRouterKey,
          model: parsedImage
            ? "google/gemma-3-27b-it:free"
            : "meta-llama/llama-3.3-70b-instruct:free",
          jsonMode: false,
          vision: true,
        }
      : null,
    openAiKey
      ? {
          endpoint: "https://api.openai.com/v1/chat/completions",
          apiKey: openAiKey,
          model: "gpt-4o-mini",
          jsonMode: !isAcademicQuestion,
          vision: true,
        }
      : null,
  ].filter(Boolean) as {
    endpoint: string;
    apiKey: string;
    model: string;
    jsonMode: boolean;
    vision: boolean;
  }[];

  for (const prov of openAiCompatibleProviders) {
    const r = await callOpenAiCompatible({
      endpoint: prov.endpoint,
      apiKey: prov.apiKey,
      model: prov.model,
      systemInstruction,
      recentMessages: sanitizedRecentMessages,
      userInput: effectiveUserInput,
      imageDataUrl: prov.vision ? imageDataUrl : null,
      jsonMode: prov.jsonMode,
      temperature: isAcademicQuestion ? 0.15 : 0.85,
      maxTokens: isAcademicQuestion ? 3000 : 1400,
      timeoutMs: isAcademicQuestion ? 26000 : 18000,
    });
    if (r.ok && r.text) {
      const parsed = prov.jsonMode
        ? parseStructuredAiOutput(r.text)
        : { reply: r.text.trim(), reactToUser: null, sticker: null };
      if (isCleanLlmReply(parsed.reply)) {
        return await finalizeLlmResult(parsed);
      }
    }
  }

  if (parsedImage) {
    return {
      reactToUser: null,
      sticker: null,
      reply:
        "الصورة وصلتني، بس السيرفر مضغوط لحظة ومقدرش يقراها دلوقتي — جرب تبعتها تاني كمان ثواني أو اكتبلي السؤال نفسه وأنا معاك!",
    };
  }

  // محاولة 4: بوابة ذكاء اصطناعي مجانية مفتوحة (إن لم يكن هناك ضغط IP)
  try {
    const res = await fetch("https://text.pollinations.ai/openai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai",
        messages: [
          { role: "system", content: systemInstruction },
          ...sanitizedRecentMessages.slice(-6).map((m) => ({
            role: m.role === "ASSISTANT" ? "assistant" : "user",
            content: m.content,
          })),
          { role: "user", content: effectiveUserInput },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      if (text && typeof text === "string" && isCleanLlmReply(text)) {
        const parsed = parseStructuredAiOutput(text);
        if (isCleanLlmReply(parsed.reply)) {
          return await finalizeLlmResult(parsed);
        }
      }
    }
  } catch {
    // نكمل بسلاسة للمحرك المحلي التفاعلي
  }

  // 5. المحرك التفاعلي الحر بشخصية الزميل المصري (مع حفظ الاسم المفضل والجدول إذا طُلب)
  if (wantsDirectScheduleImage && targetSchedule) {
    return {
      reactToUser: null,
      sticker: null,
      imageUrl: targetSchedule.image,
      reply: `اتفضل يا ${firstName} جدول ${targetSchedule.label} أهو 📅 اضغط عليه لو حابب تكبره، ولو عايز تسأل على معاد مادة معينة قولي!`,
    };
  }
  if (savedNickname) {
    return {
      reactToUser: "🫡",
      sticker: null,
      reply: `من عيوني يا ${savedNickname.content}، خلاص اتسجلت عندي ومن دلوقتي مش هندهلك غير يا ${savedNickname.content}!`,
      savedNickname,
      savedSecret,
      phoneDispatch,
    };
  }
  if (savedSecret) {
    return {
      reactToUser: "🤫",
      sticker: "secret_locked",
      reply: pickRandom([
        `تمام يا ${firstName}، سرك في بير متشفر عندي ومحدش في المجرة يعرف يفتحه غيرك. احكيلي براحتك لو حابب تكمل كلام في الموضوع ده 🤍`,
        `متقلقش خالص يا صاحبي، الكلام ده اتقفل عليه بمفتاحك الخاص ومفيش مخلوق يقدر يشوفه. في ضهرك دايماً!`,
      ]),
      savedSecret,
      phoneDispatch,
    };
  }

  if (wantsPhoneReminder && phoneDispatch) {
    if (!phoneDispatch.phone) {
      return {
        reactToUser: "📱",
        sticker: null,
        reply: `يا ${firstName}، لسه رقم موبايلك مش متضاف على حسابك! ضيفه من صفحة الحساب وهرشّقلك تذكيرات على طول 😄`,
        phoneDispatch,
      };
    }
    return {
      reactToUser: "🫡",
      sticker: "rocket_start",
      reply: `وصلت يا زميلي! بعتلك التذكير على رقمك **${phoneDispatch.phone}** وهتلاقي زرار يفتحلك الرسالة على واتساب تحت لو حبيت تراجعها. يلا قوم اعمل كوباية شاي واكسر الدنيا!`,
      phoneDispatch,
    };
  }

  // الرد على استيكر بعته الطالب
  if (userStickerDef && !userMessage.trim()) {
    const stickerReplyMap: Record<string, { react: string; sticker: string; texts: string[] }> = {
      coffee_grind: {
        react: "☕",
        sticker: "rocket_start",
        texts: [
          `احلى كوباية شاي بالنعناع ولا نسكافيه يا ${firstName}! ناوي تفرم إيه النهارده؟ قولّي خليني أزق معاك`,
          `ده الكلام المظبوط! لما القهوة تنزل الساحة المذاكرة بتظبط تلقائي 😄 هتبدأ بإيه؟`,
        ],
      },
      laughing: {
        react: "😂",
        sticker: "laughing",
        texts: [
          `تدوم الضحكة يا صاحبي 😂 احكيلي إيه اللي فصلك ضحك كده!`,
          `ضحكني معاك يسطا، القعدة كانت ناقصاها نكتة حلوة والله 🤣`,
        ],
      },
      sleepy_night: {
        react: "🌙",
        sticker: "coffee_grind",
        texts: [
          `شكلك سهرانين للصبح زي حالاتي يا ${firstName} 😅 لو بتذاكر قولي نشجع بعض، ولو فصلت روح نام ساعة عشان تركيزك يرجع!`,
        ],
      },
      hug_support: {
        react: "🫂",
        sticker: "hug_support",
        texts: [
          `حبيبي يا ${firstName}، إحنا في ضهر بعض دايماً يا هندسة 🤍 لو في أي حاجة شاغلاك احكيلي.`,
        ],
      },
    };
    const match = stickerReplyMap[userStickerDef.id];
    if (match) {
      return {
        reactToUser: match.react,
        sticker: match.sticker,
        reply: pickRandom(match.texts),
      };
    }
    return {
      reactToUser: userStickerDef.emoji,
      sticker: pickRandom(["salute", "3ash_ya_handasa"]),
      reply: `جامد الاستيكر ده يا ${firstName} 😂 إحكيلي عامل إيه النهارده؟`,
    };
  }

  const wantsRecallSecrets = ["اسراري", "الاسرار", "فاكر ايه", "قلتلك ايه", "خزنتي", "ملاحظاتي"].some((k) =>
    norm.includes(k)
  );
  if (wantsRecallSecrets) {
    if (decryptedSecrets.length === 0) {
      return {
        reactToUser: "👀",
        sticker: "secret_locked",
        reply: `لسه محفظناش أسرار بينا يا ${firstName} — لو في أي حاجة شاغلة دماغك قولّي "احفظ سر..." أو سيبها في تبويب الملاحظات فوق وهتفضل بينا إحنا الاتنين وبس.`,
      };
    }
    const list = decryptedSecrets
      .slice(0, 6)
      .map((s, i) => `${i + 1}. 🔐 ${s.content}`)
      .join("\n");
    return {
      reactToUser: "🤫",
      sticker: "secret_locked",
      reply: `أكيد فاكر كل حاجة بينا يا صاحبي، دي أسرارك وملاحظاتك اللي محدش غيرك يقدر يقرأها:\n\n${list}`,
    };
  }

  const isJokeOrFunny = [
    "ههه",
    "نكته",
    "ضحك",
    "يسطا",
    "ياسطا",
    "يا عم",
    "فصلت",
    "يخربيت",
    "مقلب",
    "😂",
    "🤣",
  ].some((k) => norm.includes(k));
  if (isJokeOrFunny && !norm.includes("محاضر") && !norm.includes("امتحان")) {
    return {
      reactToUser: "😂",
      sticker: Math.random() > 0.35 ? "laughing" : null,
      reply: pickRandom([
        `يسطا والله مهندسين مصر دول محتاجين موسوعة جينيس في خفة الدم وسط الضغط 😂 احكيلي إيه الجديد معاك؟`,
        `ده أنا فصلت ضحك والله 🤣 بس استنى، إحنا بنهزر بس وقت الجد بتلاقي التقفيل على الباب! طمني عملت إيه النهارده؟`,
        `أحلى قعدة والله يا ${firstName} 😄 قولي لو عايز نهزر شوية، ولا نتكلم في كود/مسألة، ولا تحكيلي موقف حصل معاك في الكلية؟`,
      ]),
    };
  }

  const isLateNightOrCoffee = [
    "سهران",
    "نوم",
    "نعسان",
    "قهوه",
    "شاي",
    "نسكافيه",
    "بليل",
    "الفجر",
    "صاحي",
  ].some((k) => norm.includes(k));
  if (isLateNightOrCoffee) {
    return {
      reactToUser: "☕",
      sticker: pickRandom(["coffee_grind", "sleepy_night"]),
      reply: pickRandom([
        `أحلى شيفت ليلي ده يا هندسة 🌙☕ بس خد بالك: المخ بعد ما يفصل بيقعد يقرأ السطر الواحد عشر مرات على الفاضي، فلو خلاص هنجت ريّح شوية، ولو لسه فيك طاقة قولي ننجز إيه سوا!`,
        `كوباية شاي بالنعناع ولا قهوة مظبوطة وتبقى الدنيا زي الفل يا ${firstName} ☕ سهران بتذاكر ولا بتفصل من الدنيا؟`,
      ]),
    };
  }

  const isThanksOrPraise = [
    "شكرا",
    "تسلم",
    "حبيبي",
    "جامد",
    "كفو",
    "عاش",
    "ممتاز",
    "برنس",
    "رجوله",
    "الله عليك",
  ].some((k) => norm.includes(k));
  if (isThanksOrPraise) {
    return {
      reactToUser: "❤️",
      sticker: pickRandom(["3ash_ya_handasa", "salute"]),
      reply: pickRandom([
        `حبيبي يا ${firstName} ده واجبي، إحنا زمايل في الضيق قبل الفرج 🫡❤️ أي وقت تحتاجني هتلاقيني فاتحلك الشات.`,
        `عاش بيك إنت يا صاحبي والله! شيد حيلك وأنا في ضهرك في أي حاجة تحتاجها 💪🔥`,
      ]),
    };
  }

  const wantsStudyPlan = ["خطه", "مذاكر", "انظم", "رتب", "جدول"].some((k) => norm.includes(k));
  if (wantsStudyPlan && !norm.includes("محاضر") && !norm.includes("نسيت") && !norm.includes("فكرني")) {
    const firstTask = context.unfinishedLectures[0]
      ? `نكمّل الأول محاضرة **${context.unfinishedLectures[0].videoTitle}** في ${context.unfinishedLectures[0].subjectName} (إنت أصلاً وقفت عند الدقيقة ${Math.max(1, Math.floor(context.unfinishedLectures[0].lastPositionSeconds / 60))})`
      : context.unwatchedLectures[0]
      ? `نسمع **${context.unwatchedLectures[0].lessonTitle}** في ${context.unwatchedLectures[0].subjectName} بتركيز`
      : `نمسك أهم مادة عندك ونحل عليها 5 مسائل بإيدك`;

    return {
      reactToUser: "💪",
      sticker: "rocket_start",
      reply: `بص يا ${firstName}، سيبك من الجداول المثالية اللي بتبوظ من أول ساعة 😅 خلينا نمشي بجدول واقعي تخلصه فعلاً النهاردة:\n\n• **أول 35 دقيقة:** ${firstTask}.\n• **10 دقايق فصلان:** تقوم تشرب مية أو شاي وتسيب الموبايل.\n• **25 دقيقة تطبيق:** تحل بإيدك مسألتين أو تكتب ملخص بإيدك.\n\nإيه رأيك في التجميعة دي؟ لو ثقيلة نظبطها على مقاس طاقتك دلوقتي!`,
    };
  }

  const wantsLectures = [
    "محاضر",
    "نسيت",
    "فكرني",
    "ذكرني",
    "ايه الجديد",
    "جديد",
    "نزل",
    "ابدا",
    "اسمع",
    "فاضل",
    "كورس",
  ].some((k) => norm.includes(k));

  if (wantsLectures) {
    if (
      context.unwatchedLectures.length === 0 &&
      context.unfinishedLectures.length === 0 &&
      context.pendingExams.length === 0
    ) {
      return {
        reactToUser: "🔥",
        sticker: "exam_boss",
        reply:
          context.enrolledSubjectsCount === 0
            ? `حالياً مفيش مواد متفعلة على حسابك لسه يا ${firstName}، أول ما تفتح مادة هتابعلك كل المحاضرات أول بأول 😎`
            : `يا عم انت برنس ومقفل اللي عليك 🔥 مفيش ولا محاضرة متأخرة ولا حصة ناقصة دلوقتي! استمتع بالرايق أو اسألني في أي حاجة تانية تحبها.`,
      };
    }

    const parts: string[] = [`بص يا ${firstName}، ده اللي مستنيك على المنصة دلوقتي:`];
    if (context.unwatchedLectures.length > 0) {
      parts.push(`\n🆕 **جديد ولسه مسمعتوش (${context.unwatchedLectures.length}):**`);
      for (const l of context.unwatchedLectures.slice(0, 4)) {
        parts.push(`• ${l.subjectName} — ${l.lessonTitle} (${formatDurationArabic(l.durationSeconds)})`);
      }
    }
    if (context.unfinishedLectures.length > 0) {
      parts.push(`\n⏸️ **بدأت فيها ووقفت في النص (${context.unfinishedLectures.length}):**`);
      for (const l of context.unfinishedLectures.slice(0, 4)) {
        const min = Math.max(1, Math.floor(l.lastPositionSeconds / 60));
        parts.push(`• ${l.subjectName} — ${l.videoTitle} (الدقيقة ${min})`);
      }
    }
    if (context.pendingExams.length > 0) {
      parts.push(`\n📝 **امتحانات فاتحة دلوقتي:** ${context.pendingExams.map((e) => e.title).join("، ")}`);
    }
    parts.push(`\nابدأ بأخف واحدة فيهم ولو حسيت إنك كسلت قولي وأنا أشجعك 😄`);

    return {
      reactToUser: null,
      sticker: null,
      reply: parts.join("\n"),
    };
  }

  const isStressed = [
    "مضغوط",
    "تعبان",
    "زهق",
    "خايف",
    "صعب",
    "مخنوق",
    "فاشل",
    "تايه",
    "مش قادر",
    "قرفان",
    "محبط",
    "مش طايق",
  ].some((k) => norm.includes(k));
  if (isStressed) {
    return {
      reactToUser: "🫂",
      sticker: "hug_support",
      reply: pickRandom([
        `معلش يا ${firstName}، كلنا بنعدي بأيام تقيلة كده.. خد نفس وريح شوية ولو حابب تحكي أنا سامعك 🤍`,
        `حقك تزهق والله يا صاحبي، افصل شوية من غير تأنيب ضمير وكله هيتحل.`,
      ]),
    };
  }

  const isGreeting = [
    "السلام",
    "اهلا",
    "ازيك",
    "عامل ايه",
    "هاي",
    "hello",
    "hi",
    "صباح",
    "مساء",
    "اخبارك",
    "ايه الدنيا",
  ].some((k) => norm.includes(k));
  if (isGreeting) {
    return {
      reactToUser: null,
      sticker: null,
      reply: pickRandom([
        `فل الفل يا ${firstName}، إنت إيه الدنيا معاك؟`,
        `الحمد لله تمام يا صاحبي، عامل إيه النهارده؟`,
        `أهلاً يا عم، كله رايق.. طمني عليك؟`,
      ]),
    };
  }

  const asksCompanionName = ["اسمك", "انت مين", "مين انت", "بتشتغل ايه"].some((k) =>
    norm.includes(k)
  );
  if (asksCompanionName) {
    return {
      reactToUser: null,
      sticker: null,
      reply: `أنا بشمهندس هندكس يا ${firstName}، زميلك هنا في الكلية 😎 قولّي أخبار المذاكرة إيه؟`,
    };
  }

  // رد حر ومفتوح لأي موضوع عشوائي أو سؤال عام
  const isQuestion =
    userMessage.includes("؟") ||
    userMessage.includes("?") ||
    ["ازاي", "ايه هو", "يعني ايه", "اشرح", "ليه", "ممكن", "قولي", "رايك", "كود", "مسأله", "برمجه"].some(
      (k) => norm.includes(k)
    );

  if (isQuestion) {
    return {
      reactToUser: null,
      sticker: null,
      reply: pickRandom([
        `قولي التفصيلة كاملة يا ${firstName} وخلينا نفصفصها سوا.`,
        `حلو السؤال ده، وضّحلي تقصد أنهي جزء بالظبط وأنا معاك.`,
      ]),
    };
  }

  return {
    reactToUser: null,
    sticker: null,
    reply: pickRandom([
      `أيوة فاهمك يا ${firstName}، كمل إحكيلي؟`,
      `تمام يا صاحبي، وبعدين؟`,
      `معاك يا عم، إيه اللي في دماغك دلوقتي؟`,
    ]),
  };
}
