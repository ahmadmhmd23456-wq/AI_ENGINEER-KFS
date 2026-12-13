import { z } from "zod";

export const safeIdSchema = z
  .string()
  .trim()
  .min(1, "المعرف مطلوب")
  .max(100, "المعرف طويل جداً")
  .regex(/^[A-Za-z0-9_-]+$/, "صيغة المعرف غير صالحة");

export const examStartSchema = z.object({
  examId: safeIdSchema,
});

export const examSaveSchema = z.object({
  attemptId: safeIdSchema,
  answers: z
    .record(safeIdSchema, z.string().max(200))
    .optional(),
  tabSwitched: z.boolean().optional(),
});

export const examSubmitSchema = z.object({
  attemptId: safeIdSchema,
  answers: z
    .record(safeIdSchema, z.string().max(200))
    .optional(),
  violationReason: z.string().max(300).optional(),
  isTimedOut: z.boolean().optional(),
});

export const checkoutSchema = z.object({
  subjectId: safeIdSchema,
  paymentMethod: z.enum(["CARD", "WALLET", "INSTAPAY"]).optional().default("CARD"),
});

export const adminExamCreateSchema = z.object({
  id: safeIdSchema.optional(),
  subjectId: safeIdSchema,
  title: z.string().trim().min(2, "عنوان الامتحان مطلوب").max(200),
  description: z.string().max(2000).optional().nullable(),
  durationMinutes: z.union([z.number(), z.string()]).optional(),
  totalMarks: z.coerce.number().positive("إجمالي الدرجات غير صالح").max(10000),
  passMarks: z.coerce.number().min(0).max(10000).optional(),
  questionsToSelect: z.coerce.number().int().min(1).max(500),
  windowStartTime: z.string().trim().min(1).max(80).optional(),
  windowEndTime: z.string().trim().min(1).max(80).optional(),
  showAnswersPolicy: z.enum(["NEVER", "AFTER_SUBMIT", "AFTER_WINDOW_CLOSES"]).optional(),
  isPublished: z.boolean().optional(),
});
