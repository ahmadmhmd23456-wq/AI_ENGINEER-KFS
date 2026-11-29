import prisma from "./prisma";
import { getOptionalAiKeys } from "./ai-companion";

export const EXAM_PDF_POOL_PREFIX = "EXAM_PDF_POOL:";
export const MAX_EXAM_PDF_BYTES = 10 * 1024 * 1024; // 10 MB max server validation

export interface ExamPdfPoolMeta {
  fileName: string;
  questionIds: string[];
  extractedCount: number;
  updatedAt: string;
}

export interface ExtractedPdfQuestion {
  text: string;
  type: "MCQ" | "TRUE_FALSE";
  options: { id: string; text: string }[];
  correctAnswer: string;
  points: number;
  explanation?: string;
}

export function getExamPdfSettingKey(examId: string): string {
  return `${EXAM_PDF_POOL_PREFIX}${examId}`;
}

export async function getExamPdfPool(examId: string): Promise<ExamPdfPoolMeta | null> {
  try {
    const row = await prisma.platformSetting.findUnique({
      where: { key: getExamPdfSettingKey(examId) },
      select: { value: true },
    });
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value) as Partial<ExamPdfPoolMeta>;
    if (!Array.isArray(parsed.questionIds)) return null;
    return {
      fileName: typeof parsed.fileName === "string" ? parsed.fileName : "exam-questions.pdf",
      questionIds: parsed.questionIds.filter((id): id is string => typeof id === "string" && id.length > 0),
      extractedCount: Number(parsed.extractedCount || parsed.questionIds.length || 0),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function saveExamPdfPool(examId: string, meta: ExamPdfPoolMeta): Promise<void> {
  const key = getExamPdfSettingKey(examId);
  const value = JSON.stringify(meta);
  await prisma.platformSetting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}

export function validatePdfBuffer(buffer: Buffer): { valid: boolean; error?: string } {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: "ملف PDF فارغ." };
  }
  if (buffer.length > MAX_EXAM_PDF_BYTES) {
    return { valid: false, error: "حجم ملف PDF يتجاوز الحد الأقصى المسموح (10 ميجابايت)." };
  }
  const headerSlice = buffer.subarray(0, Math.min(buffer.length, 1024)).toString("latin1");
  if (!headerSlice.includes("%PDF-")) {
    return { valid: false, error: "الملف المرفوع ليس ملف PDF صالحاً." };
  }
  return { valid: true };
}

function sanitizeQuestionText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "").trim();
}

export function normalizeExtractedQuestions(
  rawList: any[],
  defaultPoints: number
): ExtractedPdfQuestion[] {
  const OPTION_IDS = ["A", "B", "C", "D"];
  const normalized: ExtractedPdfQuestion[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const text = sanitizeQuestionText(item.text || item.question);
    if (text.length < 4) continue;

    const rawType = String(item.type || "MCQ").toUpperCase();
    const qType: "MCQ" | "TRUE_FALSE" = rawType === "TRUE_FALSE" ? "TRUE_FALSE" : "MCQ";

    let rawOptions: any[] = [];
    if (Array.isArray(item.options) && item.options.length >= 2) {
      rawOptions = item.options;
    } else if (qType === "TRUE_FALSE") {
      rawOptions = [
        { id: "A", text: "صحيح (True)" },
        { id: "B", text: "خطأ (False)" },
      ];
    } else {
      const candidates = [item.optionA, item.optionB, item.optionC, item.optionD].filter(
        (v) => typeof v === "string" && v.trim()
      );
      if (candidates.length >= 2) {
        rawOptions = candidates.map((txt, idx) => ({ id: OPTION_IDS[idx], text: txt }));
      }
    }

    const options = rawOptions
      .slice(0, 4)
      .map((opt, idx) => {
        const fallbackId = OPTION_IDS[idx] || String.fromCharCode(65 + idx);
        if (typeof opt === "string") {
          return { id: fallbackId, text: sanitizeQuestionText(opt) };
        }
        const optId = String(opt?.id || fallbackId).trim().toUpperCase().slice(0, 4) || fallbackId;
        const optText = sanitizeQuestionText(opt?.text || opt?.label || "");
        return { id: optId, text: optText };
      })
      .filter((o) => o.text.length > 0);

    if (options.length < 2) continue;

    const rawCorrect = String(item.correctAnswer || item.answer || "").trim().toUpperCase();
    let matchedCorrect = options.find(
      (o) => o.id === rawCorrect || o.text.toUpperCase() === rawCorrect
    );
    if (!matchedCorrect && ["1", "2", "3", "4"].includes(rawCorrect)) {
      matchedCorrect = options[Number(rawCorrect) - 1];
    }
    if (!matchedCorrect && qType === "TRUE_FALSE") {
      if (["TRUE", "T", "صح", "صحيح"].includes(rawCorrect)) matchedCorrect = options[0];
      if (["FALSE", "F", "خطأ", "غلط"].includes(rawCorrect)) matchedCorrect = options[1];
    }
    if (!matchedCorrect) {
      matchedCorrect = options[0];
    }

    const explanation = sanitizeQuestionText(item.explanation || "");

    normalized.push({
      text,
      type: qType,
      options,
      correctAnswer: matchedCorrect.id,
      points: defaultPoints > 0 ? defaultPoints : 1,
      ...(explanation ? { explanation } : {}),
    });
  }

  return normalized;
}

function parseJsonFromAiOutput(rawText: string): any {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  return JSON.parse(candidate);
}

export async function extractQuestionsFromPdfWithAi(params: {
  pdfBase64: string;
  subjectName: string;
  questionCount: number;
  questionPoints: number;
}): Promise<{ ok: true; questions: ExtractedPdfQuestion[]; model: string } | { ok: false; error: string }> {
  const { geminiKey } = await getOptionalAiKeys();
  if (!geminiKey) {
    return {
      ok: false,
      error:
        "مفتاح Gemini AI غير مهيأ حالياً. يرجى ضبط GEMINI_API_KEY في البيئة أو من إعدادات الذكاء الاصطناعي أولاً.",
    };
  }

  const targetCount = Math.min(Math.max(Math.round(params.questionCount), 1), 40);
  const prompt = `أنت أستاذ جامعي ومساعد تعليمي متخصص في كلية الهندسة لمادة: "${params.subjectName}".
حلل ملف PDF المرفق بالكامل ثم استخرج أو أنشئ منه بالضبط ${targetCount} سؤالاً امتحانياً دقيقاً بصيغة JSON.

القواعد الصارمة:
1. إذا كان الملف يحتوي على أسئلة أو بنك أسئلة أو امتحانات سابقة: استخرج الأسئلة بدقة من محتوى الملف نفسه مع خياراتها وإجاباتها الصحيحة.
2. إذا كان الملف عبارة عن محاضرة أو شرح أو ملخص: أنشئ أسئلة اختيار من متعدد (MCQ) بمستوى جامعي هندسي تغطي أهم الأفكار والقوانين والمسائل داخل الملف فقط.
3. استخدم لغة الأسئلة المناسبة لمحتوى الملف (العربية أو الإنجليزية)، واكتب المعادلات والرموز الرياضية بصيغة LaTeX مثل $...$ عند الحاجة.
4. لكل سؤال من نوع MCQ وفّر 4 خيارات بالمعرّفات "A", "B", "C", "D"، واجعل "correctAnswer" هو الحرف المطابق للخيار الصحيح فقط ("A" أو "B" أو "C" أو "D").
5. أرجع JSON فقط بالشكل التالي دون أي نص إضافي:
{
  "questions": [
    {
      "text": "نص السؤال",
      "type": "MCQ",
      "options": [
        { "id": "A", "text": "الخيار الأول" },
        { "id": "B", "text": "الخيار الثاني" },
        { "id": "C", "text": "الخيار الثالث" },
        { "id": "D", "text": "الخيار الرابع" }
      ],
      "correctAnswer": "A",
      "explanation": "توضيح مختصر لسبب صحة الإجابة"
    }
  ]
}`;

  const models = [
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3-flash-preview",
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
  ];

  let lastError = "فشل الاتصال بنموذج الذكاء الاصطناعي لقراءة ملف PDF.";

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  {
                    inlineData: {
                      mimeType: "application/pdf",
                      data: params.pdfBase64,
                    },
                  },
                  { text: prompt },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.15,
              maxOutputTokens: 8192,
              responseMimeType: "application/json",
            },
          }),
          signal: AbortSignal.timeout(48000),
        }
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        lastError = `خطأ من نموذج الذكاء الاصطناعي (${model}): HTTP ${res.status}`;
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          console.error("Exam PDF Gemini Error:", model, res.status, errText.slice(0, 200));
        }
        continue;
      }

      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const combinedText = parts
        .filter((p: any) => !p?.thought && typeof p?.text === "string")
        .map((p: any) => p.text)
        .join("")
        .trim();

      if (!combinedText) {
        lastError = `رد فارغ من النموذج (${model}).`;
        continue;
      }

      const parsed = parseJsonFromAiOutput(combinedText);
      const rawQuestions = Array.isArray(parsed?.questions)
        ? parsed.questions
        : Array.isArray(parsed)
        ? parsed
        : [];

      const normalized = normalizeExtractedQuestions(rawQuestions, params.questionPoints);
      if (normalized.length === 0) {
        lastError = "لم يتمكن الذكاء الاصطناعي من استخراج أسئلة صالحة من هذا الملف.";
        continue;
      }

      return { ok: true, questions: normalized, model };
    } catch (err: any) {
      lastError = err?.message || `تعذر تحليل PDF عبر ${model}`;
    }
  }

  return { ok: false, error: lastError };
}
