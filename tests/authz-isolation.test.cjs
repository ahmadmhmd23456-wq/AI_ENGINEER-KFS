const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const { NextRequest } = require("next/server");

require("ts-node").register({
  transpileOnly: true,
  compilerOptions: {
    module: "commonjs",
    moduleResolution: "node",
    esModuleInterop: true,
    target: "ES2022",
    jsx: "react-jsx",
  },
});

const ROOT = process.cwd();
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    const mapped = path.join(ROOT, "src", request.slice(2));
    return originalResolve.call(this, mapped, parent, isMain, options);
  }
  return originalResolve.call(this, request, parent, isMain, options);
};

// In-memory state without touching any real/production DB
let mockSession = null;

const users = {
  student_sub: {
    id: "student_sub",
    name: "Subscribed Student",
    email: "sub.student@test.invalid",
    role: "STUDENT",
    status: "ACTIVE",
    department: "ARCHITECTURE",
    academicLevelId: "lvl_1",
    academicLevel: { id: "lvl_1", name: "الفرقة الأولى", slug: "first" },
  },
  student_unsub: {
    id: "student_unsub",
    name: "Unsubscribed Student",
    email: "unsub.student@test.invalid",
    role: "STUDENT",
    status: "ACTIVE",
    department: "ARCHITECTURE",
    academicLevelId: "lvl_1",
    academicLevel: { id: "lvl_1", name: "الفرقة الأولى", slug: "first" },
  },
  student_locked: {
    id: "student_locked",
    name: "Locked Student",
    email: "locked.student@test.invalid",
    role: "STUDENT",
    status: "LOCKED",
    department: "ARCHITECTURE",
    academicLevelId: "lvl_1",
    academicLevel: { id: "lvl_1", name: "الفرقة الأولى", slug: "first" },
  },
  admin_real: {
    id: "admin_real",
    name: "Platform Admin",
    email: "ahmadmhmd23456@gmail.com",
    role: "ADMIN",
    status: "ACTIVE",
    department: "GENERAL",
    academicLevelId: "lvl_1",
    academicLevel: { id: "lvl_1", name: "إعدادي", slug: "prep" },
  },
};

const subjects = {
  subj_owned: {
    id: "subj_owned",
    name: "تصميم معماري 1",
    price: 300,
    isActive: true,
    department: "ARCHITECTURE",
    academicLevelId: "lvl_1",
    academicLevel: { id: "lvl_1", name: "الفرقة الأولى", slug: "first" },
    lessons: [
      {
        id: "lesson_owned",
        title: "الحصة 1",
        isPublished: true,
        publishAt: new Date("2025-01-01"),
        order: 1,
        videos: [
          {
            id: "vid_owned",
            title: "فيديو التصميم",
            provider: "YOUTUBE",
            videoId: "dQw4w9WgXcQ",
            isPreviewFree: false,
            durationSeconds: 600,
          },
        ],
        files: [
          {
            id: "file_owned",
            title: "شيت التصميم",
            s3Key: "pdfs/arch-1.pdf",
            isPreviewFree: false,
            fileSize: 1024,
          },
        ],
        exams: [],
      },
    ],
  },
  subj_locked: {
    id: "subj_locked",
    name: "إنشاء معماري 1",
    price: 300,
    isActive: true,
    department: "ARCHITECTURE",
    academicLevelId: "lvl_1",
    academicLevel: { id: "lvl_1", name: "الفرقة الأولى", slug: "first" },
    lessons: [
      {
        id: "lesson_locked",
        title: "الحصة السرية",
        isPublished: true,
        publishAt: new Date("2025-01-01"),
        order: 1,
        videos: [
          {
            id: "vid_locked",
            title: "فيديو الإنشاء",
            provider: "BUNNY",
            videoId: "secret-bunny-guid",
            isPreviewFree: false,
            durationSeconds: 900,
          },
        ],
        files: [
          {
            id: "file_locked",
            title: "ملزمة الإنشاء",
            s3Key: "pdfs/secret-const.pdf",
            isPreviewFree: false,
            fileSize: 2048,
          },
        ],
        exams: [],
      },
    ],
  },
};

const videos = {
  vid_owned: {
    ...subjects.subj_owned.lessons[0].videos[0],
    lesson: { ...subjects.subj_owned.lessons[0], subjectId: "subj_owned", subject: subjects.subj_owned },
  },
  vid_locked: {
    ...subjects.subj_locked.lessons[0].videos[0],
    lesson: { ...subjects.subj_locked.lessons[0], subjectId: "subj_locked", subject: subjects.subj_locked },
  },
};

const files = {
  file_locked: {
    ...subjects.subj_locked.lessons[0].files[0],
    lesson: { ...subjects.subj_locked.lessons[0], subjectId: "subj_locked", subject: subjects.subj_locked },
  },
};

const exams = {
  exam_locked: {
    id: "exam_locked",
    title: "امتحان الإنشاء",
    subjectId: "subj_locked",
    isPublished: true,
    maxAttempts: 2,
    durationMinutes: 30,
    passScore: 50,
    passMarks: 5,
    totalMarks: 10,
    questionsToSelect: 1,
    windowStartTime: new Date("2024-01-01"),
    windowEndTime: new Date("2028-01-01"),
    showAnswersPolicy: "AFTER_SUBMIT",
    subject: subjects.subj_locked,
    lesson: subjects.subj_locked.lessons[0],
    attempts: [],
  },
  exam_owned: {
    id: "exam_owned",
    title: "امتحان التصميم",
    subjectId: "subj_owned",
    isPublished: true,
    maxAttempts: 2,
    durationMinutes: 30,
    passMarks: 5,
    totalMarks: 10,
    questionsToSelect: 2,
    windowStartTime: new Date(Date.now() - 60_000),
    windowEndTime: new Date(Date.now() + 30 * 60 * 1000),
    showAnswersPolicy: "AFTER_SUBMIT",
    subject: subjects.subj_owned,
    lesson: subjects.subj_owned.lessons[0],
    attempts: [],
  },
  exam_global_late: {
    id: "exam_global_late",
    title: "امتحان بالساعة العالمية",
    subjectId: "subj_owned",
    isPublished: true,
    maxAttempts: 1,
    durationMinutes: 60,
    passMarks: 5,
    totalMarks: 10,
    questionsToSelect: 2,
    windowStartTime: new Date(Date.now() - 50 * 60 * 1000),
    windowEndTime: new Date(Date.now() + 10 * 60 * 1000),
    showAnswersPolicy: "AFTER_SUBMIT",
    subject: subjects.subj_owned,
    lesson: subjects.subj_owned.lessons[0],
    attempts: [],
  },
  exam_closed: {
    id: "exam_closed",
    title: "امتحان منتهي الموعد العالمي",
    subjectId: "subj_owned",
    isPublished: true,
    maxAttempts: 1,
    durationMinutes: 60,
    passMarks: 5,
    totalMarks: 10,
    questionsToSelect: 1,
    windowStartTime: new Date(Date.now() - 120 * 60 * 1000),
    windowEndTime: new Date(Date.now() - 5 * 60 * 1000),
    showAnswersPolicy: "AFTER_SUBMIT",
    subject: subjects.subj_owned,
    lesson: subjects.subj_owned.lessons[0],
    attempts: [],
  },
  exam_window_policy: {
    id: "exam_window_policy",
    title: "امتحان إخفاء المراجعة حتى الغلق",
    subjectId: "subj_owned",
    isPublished: true,
    maxAttempts: 1,
    durationMinutes: 60,
    passMarks: 5,
    totalMarks: 10,
    questionsToSelect: 2,
    windowStartTime: new Date(Date.now() - 10 * 60 * 1000),
    windowEndTime: new Date(Date.now() + 20 * 60 * 1000),
    showAnswersPolicy: "AFTER_WINDOW_CLOSES",
    subject: subjects.subj_owned,
    lesson: subjects.subj_owned.lessons[0],
    attempts: [],
  },
};

const questionsBank = [
  {
    id: "q_owned_1",
    subjectId: "subj_owned",
    text: "سؤال معماري 1",
    type: "MCQ",
    points: 5,
    correctAnswer: "opt_b",
    explanation: "توضيح سري جداً",
    options: [
      { id: "opt_a", text: "خطأ", isCorrect: false },
      { id: "opt_b", text: "صواب", isCorrect: true },
    ],
  },
  {
    id: "q_owned_2",
    subjectId: "subj_owned",
    text: "سؤال معماري 2",
    type: "MCQ",
    points: 5,
    correctAnswer: "opt_a",
    explanation: "توضيح آخر سري",
    options: [
      { id: "opt_a", text: "صواب", isCorrect: true },
      { id: "opt_b", text: "خطأ", isCorrect: false },
    ],
  },
];

const purchases = [
  {
    id: "pur_1",
    userId: "student_sub",
    subjectId: "subj_owned",
    status: "COMPLETED",
    amount: 300,
    transactionId: "tx_already_used_99",
    gatewayOrderId: "order_orig_1",
  },
];

const attempts = {
  att_sub: {
    id: "att_sub",
    userId: "student_sub",
    examId: "exam_locked",
    status: "IN_PROGRESS",
    submittedAt: null,
    serverDueTime: new Date(Date.now() + 300_000),
    submittedAnswers: {},
    assignedQuestions: [],
    score: null,
    exam: exams.exam_locked,
    user: users.student_sub,
  },
  att_expired: {
    id: "att_expired",
    userId: "student_sub",
    examId: "exam_owned",
    status: "IN_PROGRESS",
    submittedAt: null,
    startedAt: new Date(Date.now() - 2_400_000),
    serverDueTime: new Date(Date.now() - 120_000), // انتهى قبل دقيقتين على الخادم
    submittedAnswers: { q_owned_1: "opt_b", q_owned_2: "opt_b" }, // سؤال واحد صح (5 درجات)
    assignedQuestions: [
      { id: "q_owned_1", text: "سؤال معماري 1", type: "MCQ", points: 5, options: [{ id: "opt_a", text: "خطأ" }, { id: "opt_b", text: "صواب" }] },
      { id: "q_owned_2", text: "سؤال معماري 2", type: "MCQ", points: 5, options: [{ id: "opt_a", text: "صواب" }, { id: "opt_b", text: "خطأ" }] },
    ],
    score: null,
    isPassed: null,
    tabSwitchCount: 0,
    exam: exams.exam_owned,
    user: users.student_sub,
  },
};

let capturedOrderAmount = null;
const recordedAudits = [];

// Prime module cache mocks for next-auth, prisma, and paymob
const nextAuthPath = require.resolve("next-auth");
require.cache[nextAuthPath] = {
  id: nextAuthPath,
  filename: nextAuthPath,
  loaded: true,
  exports: {
    __esModule: true,
    default: () => () => {},
    getServerSession: async () => mockSession,
  },
};

const authPath = path.join(ROOT, "src/lib/auth.ts");
require.cache[authPath] = {
  id: authPath,
  filename: authPath,
  loaded: true,
  exports: {
    __esModule: true,
    authOptions: {},
    isPlatformAdmin: (email) => email === "ahmadmhmd23456@gmail.com",
  },
};

let lastSubjectFindArgs = null;

function applyPrismaSelect(obj, select) {
  if (!obj || !select) return obj;
  const out = {};
  for (const [key, val] of Object.entries(select)) {
    if (!val) continue;
    if (val === true) {
      out[key] = obj[key];
    } else if (typeof val === "object" && Array.isArray(obj[key])) {
      out[key] = obj[key].map((item) => applyPrismaSelect(item, val.select || val));
    } else if (typeof val === "object" && obj[key] && typeof obj[key] === "object") {
      out[key] = applyPrismaSelect(obj[key], val.select || val);
    }
  }
  return out;
}

const platformSettingsStore = {};
const aiSecretsStore = [];

const deviceSessions = [
  {
    id: "dev_approved_1",
    userId: "student_locked",
    deviceFingerprint: "fp_old_approved",
    deviceName: "Samsung A52",
    isApproved: true,
    lastActiveAt: new Date(),
  },
  {
    id: "dev_pending_1",
    userId: "student_locked",
    deviceFingerprint: "fp_new_pending",
    deviceName: "Windows Laptop",
    isApproved: false,
    lastActiveAt: new Date(),
  },
];

const prismaMock = {
  user: {
    findUnique: async ({ where, select }) => {
      const u = users[where.id];
      if (!u) return null;
      if (!select) return u;
      return {
        ...u,
        devices: select.devices ? deviceSessions.filter((d) => d.userId === u.id) : undefined,
        purchases: select.purchases
          ? purchases
              .filter((p) => p.userId === u.id)
              .map((p) => ({ ...p, subject: subjects[p.subjectId] }))
          : undefined,
        auditLogs: select.auditLogs ? recordedAudits.filter((a) => a.userId === u.id) : undefined,
      };
    },
    findFirst: async ({ where }) => {
      if (!where) return null;
      if (where.id) return users[where.id] || null;
      if (where.email) {
        return Object.values(users).find((u) => u.email === where.email) || null;
      }
      return null;
    },
    findMany: async ({ where, select } = {}) => {
      if (where?.role === "STUDENT" && Array.isArray(where?.OR)) {
        return Object.values(users)
          .filter((u) => u.role === "STUDENT")
          .filter((u) => {
            const hasWarnSecret = aiSecretsStore.some(
              (s) => s.userId === u.id && s.category === "ABUSE_WARN"
            );
            const hasWarnAudit = recordedAudits.some(
              (a) =>
                a.userId === u.id &&
                ["AI_ABUSE_WARNING", "AI_ABUSE_REPORTED", "ADMIN_AI_ABUSE_LOCK"].includes(a.action)
            );
            return hasWarnSecret || hasWarnAudit;
          })
          .map((u) => ({
            ...u,
            updatedAt: new Date(),
            createdAt: new Date(),
            aiSecrets: aiSecretsStore.filter(
              (s) => s.userId === u.id && s.category === "ABUSE_WARN"
            ),
            auditLogs: recordedAudits
              .filter((a) => a.userId === u.id)
              .map((a, idx) => ({
                id: a.id || `aud_w_${idx}`,
                action: a.action,
                reason: a.reason,
                adminNotes: a.adminNotes || null,
                ipAddress: a.ipAddress || "127.0.0.1",
                userAgent: a.userAgent || "ua",
                resolvedAt: a.resolvedAt || null,
                createdAt: a.createdAt || new Date(),
                resolvedBy: null,
              })),
          }));
      }
      return [];
    },
    update: async ({ where, data }) => {
      const target = users[where.id];
      if (!target) throw new Error("User not found");
      Object.assign(target, data);
      return target;
    },
  },
  deviceSession: {
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const dev of deviceSessions) {
        const matchesUser = !where?.userId || dev.userId === where.userId;
        const matchesApproved =
          where?.isApproved === undefined || dev.isApproved === where.isApproved;
        if (matchesUser && matchesApproved) {
          Object.assign(dev, data);
          count++;
        }
      }
      return { count };
    },
    deleteMany: async ({ where }) => {
      let count = 0;
      for (let i = deviceSessions.length - 1; i >= 0; i--) {
        const dev = deviceSessions[i];
        const matchesUser = !where?.userId || dev.userId === where.userId;
        const matchesApproved =
          where?.isApproved === undefined || dev.isApproved === where.isApproved;
        if (matchesUser && matchesApproved) {
          deviceSessions.splice(i, 1);
          count++;
        }
      }
      return { count };
    },
    upsert: async ({ where, update, create }) => {
      const key = where?.userId_deviceFingerprint;
      const existing = deviceSessions.find(
        (d) =>
          key &&
          d.userId === key.userId &&
          d.deviceFingerprint === key.deviceFingerprint
      );
      if (existing) {
        Object.assign(existing, update);
        return existing;
      }
      const created = { id: "dev_new_" + deviceSessions.length, ...create };
      deviceSessions.push(created);
      return created;
    },
  },
  subject: {
    findUnique: async (args) => {
      lastSubjectFindArgs = args;
      const found = subjects[args.where.id];
      return found ? applyPrismaSelect(found, args.select) : null;
    },
    findMany: async (args) => {
      const ids = args?.where?.id?.in;
      const list = Object.values(subjects).filter((s) => !ids || ids.includes(s.id));
      return list.map((s) => ({
        ...s,
        exams: Object.values(exams).filter((e) => e.subjectId === s.id),
      }));
    },
  },
  purchase: {
    findUnique: async ({ where }) =>
      purchases.find((p) => (where.transactionId ? p.transactionId === where.transactionId : p.id === where.id)) ||
      null,
    findFirst: async ({ where }) =>
      purchases.find(
        (p) =>
          (!where.userId || p.userId === where.userId) &&
          (!where.subjectId || p.subjectId === where.subjectId) &&
          (!where.status || p.status === where.status)
      ) || null,
    findMany: async ({ where }) =>
      purchases.filter((p) => (!where?.userId || p.userId === where.userId)),
    create: async ({ data }) => ({ id: "pur_new", ...data }),
    upsert: async ({ create }) => ({ id: "pur_upserted", ...create }),
  },
  video: { findUnique: async ({ where }) => videos[where.id] || null },
  file: { findUnique: async ({ where }) => files[where.id] || null },
  videoProgress: {
    findUnique: async () => null,
    findMany: async ({ where } = {}) =>
      where?.userId === "student_sub"
        ? [
            {
              videoId: "vid_owned",
              lastPositionSeconds: 600,
              maxPositionSeconds: 600,
              isCompleted: true,
              updatedAt: new Date(),
            },
          ]
        : [],
    upsert: async () => ({}),
  },
  exam: {
    findUnique: async ({ where, include } = {}) => {
      const ex = exams[where.id];
      if (!ex) return null;
      const filterUserId = include?.attempts?.where?.userId;
      const matchedAttempts =
        filterUserId && ex.id !== "exam_owned"
          ? Object.values(attempts).filter((a) => a.examId === ex.id && a.userId === filterUserId)
          : [];
      return { ...ex, attempts: matchedAttempts };
    },
    findFirst: async ({ where } = {}) => {
      return (
        Object.values(exams).find((ex) => {
          if (where?.isPublished !== undefined && ex.isPublished !== where.isPublished) return false;
          if (where?.windowStartTime?.lte && new Date(ex.windowStartTime) > new Date(where.windowStartTime.lte)) {
            return false;
          }
          if (where?.windowEndTime?.gt && new Date(ex.windowEndTime) <= new Date(where.windowEndTime.gt)) {
            return false;
          }
          if (where?.subject?.purchases?.some) {
            const pWhere = where.subject.purchases.some;
            const hasPurchase = purchases.some(
              (p) =>
                p.subjectId === ex.subjectId &&
                (!pWhere.userId || p.userId === pWhere.userId) &&
                (!pWhere.status || p.status === pWhere.status)
            );
            if (!hasPurchase) return false;
          }
          return true;
        }) || null
      );
    },
  },
  question: {
    findMany: async ({ where }) =>
      questionsBank.filter(
        (q) =>
          (!where?.subjectId || q.subjectId === where.subjectId) &&
          (!where?.id?.in || where.id.in.includes(q.id))
      ),
    create: async ({ data }) => {
      const item = { id: `q_gen_${questionsBank.length + 1}`, ...data };
      questionsBank.push(item);
      return item;
    },
  },
  platformSetting: {
    findUnique: async ({ where }) =>
      platformSettingsStore[where.key]
        ? { key: where.key, value: platformSettingsStore[where.key] }
        : null,
    upsert: async ({ where, update, create }) => {
      const value = update?.value ?? create?.value;
      platformSettingsStore[where.key] = value;
      return { key: where.key, value };
    },
  },
  examAttempt: {
    findUnique: async ({ where }) => attempts[where.id] || null,
    findFirst: async ({ where }) => {
      if (where?.id) {
        const a = attempts[where.id];
        if (!a) return null;
        if (where.userId && a.userId !== where.userId) return null;
        return a;
      }
      const nowMs = Date.now();
      return (
        Object.values(attempts).find((a) => {
          if (where?.userId && a.userId !== where.userId) return false;
          if (where?.status && a.status !== where.status) return false;
          if (where?.serverDueTime?.gt && new Date(a.serverDueTime).getTime() <= new Date(where.serverDueTime.gt).getTime()) {
            return false;
          }
          if (
            where?.exam?.windowEndTime?.gt &&
            a.exam?.windowEndTime &&
            new Date(a.exam.windowEndTime).getTime() <= new Date(where.exam.windowEndTime.gt).getTime()
          ) {
            return false;
          }
          if (where?.examId && a.examId !== where.examId) return false;
          void nowMs;
          return true;
        }) || null
      );
    },
    create: async ({ data }) => {
      const id = "att_new_" + Object.keys(attempts).length;
      const created = { id, startedAt: new Date(), ...data, exam: exams[data.examId], user: users[data.userId] };
      attempts[id] = created;
      return created;
    },
    update: async ({ where, data }) => {
      const a = attempts[where.id];
      Object.assign(a, {
        ...data,
        tabSwitchCount: data.tabSwitchCount?.increment ? (a.tabSwitchCount || 0) + 1 : a.tabSwitchCount,
      });
      return a;
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const a of Object.values(attempts)) {
        if (where?.id && a.id !== where.id) continue;
        if (where?.userId && a.userId !== where.userId) continue;
        if (where?.status && a.status !== where.status) continue;
        Object.assign(a, {
          ...data,
          tabSwitchCount: data.tabSwitchCount?.increment ? (a.tabSwitchCount || 0) + 1 : a.tabSwitchCount,
        });
        count++;
      }
      return { count };
    },
    findMany: async ({ where, select } = {}) => {
      if (where?.role === "STUDENT" && Array.isArray(where?.OR)) {
        return Object.values(users)
          .filter((u) => u.role === "STUDENT")
          .filter((u) => {
            const hasWarnSecret = aiSecretsStore.some(
              (s) => s.userId === u.id && s.category === "ABUSE_WARN"
            );
            const hasWarnAudit = recordedAudits.some(
              (a) =>
                a.userId === u.id &&
                ["AI_ABUSE_WARNING", "AI_ABUSE_REPORTED", "ADMIN_AI_ABUSE_LOCK"].includes(a.action)
            );
            return hasWarnSecret || hasWarnAudit;
          })
          .map((u) => ({
            ...u,
            updatedAt: new Date(),
            createdAt: new Date(),
            aiSecrets: aiSecretsStore.filter(
              (s) => s.userId === u.id && s.category === "ABUSE_WARN"
            ),
            auditLogs: recordedAudits
              .filter((a) => a.userId === u.id)
              .map((a, idx) => ({
                id: a.id || `aud_w_${idx}`,
                action: a.action,
                reason: a.reason,
                adminNotes: a.adminNotes || null,
                ipAddress: a.ipAddress || "127.0.0.1",
                userAgent: a.userAgent || "ua",
                resolvedAt: a.resolvedAt || null,
                createdAt: a.createdAt || new Date(),
                resolvedBy: null,
              })),
          }));
      }
      return [];
    },
  },
  auditLog: {
    create: async ({ data }) => {
      const entry = {
        id: "aud_" + (recordedAudits.length + 1),
        createdAt: new Date(),
        ...data,
      };
      recordedAudits.push(entry);
      return entry;
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const aud of recordedAudits) {
        const matchUser = !where?.userId || aud.userId === where.userId;
        const matchAction = !where?.action?.in || where.action.in.includes(aud.action);
        const matchResolved =
          where?.resolvedAt === null ? !aud.resolvedAt : true;
        if (matchUser && matchAction && matchResolved) {
          Object.assign(aud, data);
          count++;
        }
      }
      return { count };
    },
  },
  aiPrivateSecret: {
    count: async ({ where }) =>
      aiSecretsStore.filter(
        (s) =>
          (!where?.userId || s.userId === where.userId) &&
          (!where?.category || s.category === where.category)
      ).length,
    deleteMany: async ({ where }) => {
      let count = 0;
      for (let i = aiSecretsStore.length - 1; i >= 0; i--) {
        const s = aiSecretsStore[i];
        if (
          (!where?.userId || s.userId === where.userId) &&
          (!where?.category || s.category === where.category)
        ) {
          aiSecretsStore.splice(i, 1);
          count++;
        }
      }
      return { count };
    },
  },
  $transaction: async (ops) => Promise.all(ops),
};

const prismaPath = path.join(ROOT, "src/lib/prisma.ts");
require.cache[prismaPath] = {
  id: prismaPath,
  filename: prismaPath,
  loaded: true,
  exports: { __esModule: true, default: prismaMock },
};

const realPaymob = require(path.join(ROOT, "src/lib/paymob.ts"));
const paymobPath = path.join(ROOT, "src/lib/paymob.ts");
require.cache[paymobPath] = {
  id: paymobPath,
  filename: paymobPath,
  loaded: true,
  exports: {
    ...realPaymob,
    createPaymobOrder: async (params) => {
      capturedOrderAmount = params.amountEgp;
      return {
        orderId: "mock_order_999",
        paymentUrl: "https://accept.paymob.com/api/acceptance/iframes/1?payment_token=tok",
      };
    },
  },
};

const coursesSubjectRoute = require(path.join(ROOT, "src/app/api/student/courses/[subjectId]/route.ts"));
const signVideoRoute = require(path.join(ROOT, "src/app/api/media/sign-video/route.ts"));
const signPdfRoute = require(path.join(ROOT, "src/app/api/media/sign-pdf/route.ts"));
const videoProgressRoute = require(path.join(ROOT, "src/app/api/video/progress/route.ts"));
const examStartRoute = require(path.join(ROOT, "src/app/api/exams/start/route.ts"));
const examSaveRoute = require(path.join(ROOT, "src/app/api/exams/save/route.ts"));
const examSubmitRoute = require(path.join(ROOT, "src/app/api/exams/submit/route.ts"));
const examReviewRoute = require(path.join(ROOT, "src/app/api/exams/review/route.ts"));
const checkoutRoute = require(path.join(ROOT, "src/app/api/purchases/checkout/route.ts"));
const adminPaymentsRoute = require(path.join(ROOT, "src/app/api/admin/payments/route.ts"));
const adminExamPdfRoute = require(path.join(ROOT, "src/app/api/admin/exams/pdf-questions/route.ts"));
const examPdfLib = require(path.join(ROOT, "src/lib/exam-pdf.ts"));
const onboardingRoute = require(path.join(ROOT, "src/app/api/auth/onboarding/route.ts"));
const captureBanRoute = require(path.join(ROOT, "src/app/api/security/capture-ban/route.ts"));
const adminLockedRoute = require(path.join(ROOT, "src/app/api/admin/locked-accounts/route.ts"));
const adminStudentsRoute = require(path.join(ROOT, "src/app/api/admin/students/route.ts"));
const adminStudentDetailRoute = require(path.join(ROOT, "src/app/api/admin/students/[studentId]/route.ts"));
const adminAiWarningsRoute = require(path.join(ROOT, "src/app/api/admin/ai-warnings/route.ts"));
const rateLimiterLib = require(path.join(ROOT, "src/lib/rate-limiter.ts"));
const videoHelperLib = require(path.join(ROOT, "src/lib/video-helper.ts"));
const whatsappLib = require(path.join(ROOT, "src/lib/whatsapp.ts"));
const paymobWebhookRoute = require(path.join(ROOT, "src/app/api/webhooks/paymob/route.ts"));

function makeReq(url, method = "GET", body = undefined) {
  return new NextRequest(new URL(url, "http://127.0.0.1:3000"), {
    method,
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.10.0.1" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

test("Unsubscribed student gets 403 and no video/PDF/questions", async () => {
  mockSession = { user: { id: "student_unsub", role: "STUDENT", status: "ACTIVE" } };

  const videoRes = await signVideoRoute.POST(makeReq("/api/media/sign-video", "POST", { videoId: "vid_locked" }));
  assert.equal(videoRes.status, 403);
  assert.match(videoRes.headers.get("cache-control") || "", /private, no-store/);
  const videoBody = await videoRes.json();
  assert.equal(videoBody.signedUrl, undefined);

  const pdfRes = await signPdfRoute.POST(makeReq("/api/media/sign-pdf", "POST", { fileId: "file_locked" }));
  assert.equal(pdfRes.status, 403);
  const pdfBody = await pdfRes.json();
  assert.equal(pdfBody.presignedUrl, undefined);

  const examRes = await examStartRoute.POST(makeReq("/api/exams/start", "POST", { examId: "exam_locked" }));
  assert.equal(examRes.status, 403);
  const examBody = await examRes.json();
  assert.equal(examBody.questions, undefined);
});

test("Subscribed student accesses ONLY own subject; changing IDs (IDOR) is blocked", async () => {
  mockSession = { user: { id: "student_sub", role: "STUDENT", status: "ACTIVE" } };

  // Owned subject works & omits raw provider / s3Key / videoId
  const ownedRes = await coursesSubjectRoute.GET(makeReq("/api/student/courses/subj_owned"), {
    params: Promise.resolve({ subjectId: "subj_owned" }),
  });
  assert.equal(ownedRes.status, 200);
  assert.match(ownedRes.headers.get("cache-control") || "", /private, no-store/);
  const ownedJson = await ownedRes.json();
  assert.equal(ownedJson.id, "subj_owned");
  assert.equal(ownedJson.lessons[0].videos[0].videoId, undefined);
  assert.equal(ownedJson.lessons[0].videos[0].provider, undefined);
  assert.equal(ownedJson.lessons[0].files[0].s3Key, undefined);
  assert.equal(lastSubjectFindArgs?.select?.lessons?.select?.videos?.select?.videoId, undefined);

  // Accessing another non-purchased subject returns 403 & zero content leaked
  const otherRes = await coursesSubjectRoute.GET(makeReq("/api/student/courses/subj_locked"), {
    params: Promise.resolve({ subjectId: "subj_locked" }),
  });
  assert.equal(otherRes.status, 403);
  const otherJson = await otherRes.json();
  assert.equal(otherJson.lessons, undefined);

  // Direct ID tampering on media/progress/exam endpoints for unpurchased subject returns 403
  const stealVideo = await signVideoRoute.POST(makeReq("/api/media/sign-video", "POST", { videoId: "vid_locked" }));
  assert.equal(stealVideo.status, 403);

  const stealProgress = await videoProgressRoute.POST(
    makeReq("/api/video/progress", "POST", { videoId: "vid_locked", positionSeconds: 120 })
  );
  assert.equal(stealProgress.status, 403);

  const stealSave = await examSaveRoute.POST(
    makeReq("/api/exams/save", "POST", { attemptId: "att_sub", answers: { q1: "A" } })
  );
  assert.equal(stealSave.status, 403);

  // Student B trying to save or review Student A's attemptId -> 403
  mockSession = { user: { id: "student_unsub", role: "STUDENT", status: "ACTIVE" } };
  const idorSave = await examSaveRoute.POST(
    makeReq("/api/exams/save", "POST", { attemptId: "att_sub", answers: { q1: "A" } })
  );
  assert.equal(idorSave.status, 403);
  const idorReview = await examReviewRoute.GET(makeReq("/api/exams/review?attemptId=att_sub"));
  assert.equal(idorReview.status, 403);
});

test("Regular student cannot access Admin routes (403)", async () => {
  mockSession = { user: { id: "student_sub", role: "STUDENT", status: "ACTIVE" } };

  const adminGet = await adminPaymentsRoute.GET();
  assert.equal(adminGet.status, 403);
  assert.match(adminGet.headers.get("cache-control") || "", /private, no-store/);

  const adminPost = await adminPaymentsRoute.POST(
    makeReq("/api/admin/payments", "POST", {
      userId: "student_sub",
      subjectId: "subj_locked",
      status: "COMPLETED",
    })
  );
  assert.equal(adminPost.status, 403);
});

test("Checkout ignores client price/status/role tampering and computes price server-side", async () => {
  mockSession = { user: { id: "student_unsub", role: "STUDENT", status: "ACTIVE" } };
  capturedOrderAmount = null;

  const res = await checkoutRoute.POST(
    makeReq("/api/purchases/checkout", "POST", {
      subjectId: "subj_locked",
      paymentMethod: "CARD",
      price: 1,
      amount: 0,
      paid: true,
      status: "COMPLETED",
      role: "ADMIN",
    })
  );

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(capturedOrderAmount, 300, "Server must enforce catalog price (300), ignoring client price=1");
  assert.equal(data.status, undefined);
});

test("Paymob webhook rejects reused transactionId across orders (409 Anti-Replay)", async () => {
  const crypto = require("node:crypto");
  process.env.PAYMOB_HMAC_SECRET = "unit_test_paymob_hmac";

  const obj = {
    amount_cents: 30000,
    created_at: "2026-11-28T00:00:00Z",
    currency: "EGP",
    error_occured: false,
    has_parent_transaction: false,
    id: "tx_already_used_99",
    integration_id: 1,
    is_3d_secure: true,
    is_auth: false,
    is_capture: false,
    is_refunded: false,
    is_standalone_payment: true,
    is_voided: false,
    order: { id: "order_attacker_new" },
    owner: 1,
    pending: false,
    source_data: { pan: "1234", sub_type: "MasterCard", type: "card" },
    success: true,
  };

  const keys = [
    "amount_cents", "created_at", "currency", "error_occured", "has_parent_transaction",
    "id", "integration_id", "is_3d_secure", "is_auth", "is_capture", "is_refunded",
    "is_standalone_payment", "is_voided", "order.id", "owner", "pending",
    "source_data.pan", "source_data.sub_type", "source_data.type", "success",
  ];
  const concatenated = keys
    .map((k) => k.split(".").reduce((acc, part) => (acc ? acc[part] : undefined), obj))
    .join("");
  const validHmac = crypto
    .createHmac("sha512", process.env.PAYMOB_HMAC_SECRET)
    .update(concatenated)
    .digest("hex");

  const replayRes = await paymobWebhookRoute.POST(
    makeReq(`/api/webhooks/paymob?hmac=${validHmac}`, "POST", { obj })
  );
  assert.equal(replayRes.status, 409);
  const body = await replayRes.json();
  assert.match(body.error, /Transaction ID already associated/);
});

test("Exam grading & answer-key isolation: answers are NEVER sent to browser, grading runs on server", async () => {
  mockSession = { user: { id: "student_sub", role: "STUDENT", status: "ACTIVE" } };

  // 1. Start exam -> must return questions WITHOUT correctAnswer / isCorrect / explanation, plus serverNow
  const startRes = await examStartRoute.POST(makeReq("/api/exams/start", "POST", { examId: "exam_owned" }));
  assert.equal(startRes.status, 200);
  const startData = await startRes.json();
  assert.ok(startData.serverNow);
  assert.ok(startData.remainingSeconds > 1700 && startData.remainingSeconds <= 1800);
  for (const q of startData.assignedQuestions) {
    assert.equal(q.correctAnswer, undefined);
    assert.equal(q.explanation, undefined);
    for (const opt of q.options) {
      assert.equal(opt.isCorrect, undefined);
      assert.equal(opt.isCorrectOption, undefined);
    }
  }

  // 2. Submit exam with forged score/isPassed/isTimedOut -> server grades real answers (only 1 right = 5 marks) & strips answer keys
  const submitRes = await examSubmitRoute.POST(
    makeReq("/api/exams/submit", "POST", {
      attemptId: startData.attemptId,
      answers: { q_owned_1: "opt_b", q_owned_2: "opt_b" },
      score: 999,
      isPassed: true,
      isTimedOut: false,
    })
  );
  assert.equal(submitRes.status, 200);
  const submitData = await submitRes.json();
  assert.equal(submitData.score, 5, "Score must be computed exclusively on server");
  for (const rq of submitData.review.reviewQuestions) {
    assert.equal(rq.correctAnswer, undefined, "correctAnswer must never be sent to browser");
    assert.equal(rq.correctAnswerText, undefined, "correctAnswerText must never be sent to browser");
    assert.equal(rq.explanation, undefined, "explanation must not expose solution key");
    for (const opt of rq.options) {
      assert.equal(opt.isCorrectOption, undefined, "isCorrectOption must never be sent to browser");
    }
  }
});

test("Exam server timer enforces deadline: expired save closes attempt & submit ignores late client answers", async () => {
  mockSession = { user: { id: "student_sub", role: "STUDENT", status: "ACTIVE" } };

  // Late save on already-expired attempt triggers server-side timeout & grading of pre-deadline saved answers
  const saveRes = await examSaveRoute.POST(
    makeReq("/api/exams/save", "POST", {
      attemptId: "att_expired",
      answers: { q_owned_1: "opt_b", q_owned_2: "opt_a" },
    })
  );
  const saveData = await saveRes.json();
  assert.equal(saveData.timedOut, true);
  assert.equal(saveData.remainingSeconds, 0);
  assert.equal(attempts.att_expired.status, "TIMED_OUT");
  assert.equal(attempts.att_expired.score, 5, "Server must ignore late answer q_owned_2=opt_a after serverDueTime");

  // Global clock scheduling: student entering 50m into a 60m exam gets only the remaining 10m until global windowEndTime
  const lateStartRes = await examStartRoute.POST(
    makeReq("/api/exams/start", "POST", { examId: "exam_global_late" })
  );
  assert.equal(lateStartRes.status, 200);
  const lateStartData = await lateStartRes.json();
  assert.ok(
    lateStartData.remainingSeconds > 540 && lateStartData.remainingSeconds <= 600,
    `Expected <=600s until global windowEndTime, got ${lateStartData.remainingSeconds}`
  );
  assert.equal(
    new Date(lateStartData.serverDueTime).getTime(),
    exams.exam_global_late.windowEndTime.getTime()
  );

  // Starting an exam after global windowEndTime is rejected
  const closedRes = await examStartRoute.POST(
    makeReq("/api/exams/start", "POST", { examId: "exam_closed" })
  );
  assert.equal(closedRes.status, 400);
  const closedData = await closedRes.json();
  assert.match(closedData.error, /انتهى موعد الامتحان/);

  // Concurrent different-browser attempt on IN_PROGRESS exam_global_late is rejected
  const diffBrowserReq = new Request("https://eng-academy.local/api/exams/start", {
    method: "POST",
    headers: { "Content-Type": "application/json", "user-agent": "Other-Phone-Browser/9.0" },
    body: JSON.stringify({ examId: "exam_global_late" }),
  });
  const diffBrowserRes = await examStartRoute.POST(diffBrowserReq);
  assert.equal(diffBrowserRes.status, 400);
  const diffBrowserData = await diffBrowserRes.json();
  assert.match(diffBrowserData.error, /متصفح أو جهاز آخر/);

  // AFTER_WINDOW_CLOSES policy hides reviewQuestions & forged option IDs are stripped on submit
  const policyStartRes = await examStartRoute.POST(
    makeReq("/api/exams/start", "POST", { examId: "exam_window_policy" })
  );
  assert.equal(policyStartRes.status, 200);
  const policyStartData = await policyStartRes.json();

  const forgedSubmitRes = await examSubmitRoute.POST(
    makeReq("/api/exams/submit", "POST", {
      attemptId: policyStartData.attemptId,
      answers: {
        q_owned_1: "opt_b",
        q_owned_2: "forged_invalid_option",
        q_not_assigned: "opt_a",
      },
    })
  );
  assert.equal(forgedSubmitRes.status, 200);
  const forgedSubmitData = await forgedSubmitRes.json();
  assert.equal(forgedSubmitData.score, 5, "Only valid option on assigned question should be graded");
  assert.equal(forgedSubmitData.review.reviewLocked, true);
  assert.equal(forgedSubmitData.review.reviewQuestions.length, 0);

  // Double-submit idempotency returns same score without re-grading
  const doubleSubmitRes = await examSubmitRoute.POST(
    makeReq("/api/exams/submit", "POST", {
      attemptId: policyStartData.attemptId,
      answers: { q_owned_1: "opt_b", q_owned_2: "opt_a" },
    })
  );
  assert.equal(doubleSubmitRes.status, 200);
  const doubleSubmitData = await doubleSubmitRes.json();
  assert.equal(doubleSubmitData.score, 5, "Already submitted attempt must ignore subsequent submit answers");

  // Once global exam windowEndTime passes, reviewQuestions & model answers unlock
  exams.exam_window_policy.windowEndTime = new Date(Date.now() - 1000);
  const unlockedRevRes = await examReviewRoute.GET(
    makeReq(`/api/exams/review?attemptId=${policyStartData.attemptId}`)
  );
  assert.equal(unlockedRevRes.status, 200);
  const unlockedRev = await unlockedRevRes.json();
  assert.equal(unlockedRev.reviewLocked, undefined);
  assert.equal(unlockedRev.reviewQuestions.length, 2);
  const q1Rev = unlockedRev.reviewQuestions.find((q) => q.id === "q_owned_1");
  assert.ok(q1Rev.explanation);
  assert.equal(q1Rev.options.find((o) => o.id === "opt_b").isCorrectOption, true);
  assert.equal(q1Rev.options.find((o) => o.id === "opt_a").isCorrectOption, false);
});

test("Exam PDF extraction API enforces Admin-only auth, validates PDF magic bytes, and isolates exam PDF pool", async () => {
  // 1. Non-admin student blocked with 403
  mockSession = { user: { id: "student_sub", role: "STUDENT", status: "ACTIVE" } };
  const forbiddenRes = await adminExamPdfRoute.POST(makeReq("/api/admin/exams/pdf-questions", "POST"));
  assert.equal(forbiddenRes.status, 403);

  // 2. Validate PDF magic header & normalization helpers
  assert.equal(examPdfLib.validatePdfBuffer(Buffer.from("not-a-pdf")).valid, false);
  assert.equal(examPdfLib.validatePdfBuffer(Buffer.from("%PDF-1.7 valid")).valid, true);

  const normalized = examPdfLib.normalizeExtractedQuestions(
    [
      {
        text: "ما هي وحدة القوة؟",
        options: [
          { id: "A", text: "جول" },
          { id: "B", text: "نيوتن" },
          { id: "C", text: "وات" },
          { id: "D", text: "باسكال" },
        ],
        correctAnswer: "b",
      },
    ],
    2
  );
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].correctAnswer, "B");
  assert.equal(normalized[0].points, 2);

  // 3. Dedicated EXAM_PDF_POOL restricts random selection exclusively to that exam's PDF pool
  platformSettingsStore["EXAM_PDF_POOL:exam_owned"] = JSON.stringify({
    fileName: "sheet1.pdf",
    questionIds: ["q_owned_2"],
    extractedCount: 1,
    updatedAt: new Date().toISOString(),
  });
  exams.exam_owned.attempts = [];
  const pooledStart = await examStartRoute.POST(makeReq("/api/exams/start", "POST", { examId: "exam_owned" }));
  assert.equal(pooledStart.status, 200);
  const pooledData = await pooledStart.json();
  assert.equal(pooledData.assignedQuestions.length, 1);
  assert.equal(pooledData.assignedQuestions[0].id, "q_owned_2");
});

test("Hardening checks: LOCKED account cannot self-activate via onboarding, XSS URLs & SSRF hooks blocked", async () => {
  // 1. LOCKED user blocked at requireAuth() on onboarding
  mockSession = { user: { id: "student_locked", role: "STUDENT", status: "LOCKED" } };
  const lockedOnboarding = await onboardingRoute.POST(
    makeReq("/api/auth/onboarding", "POST", {
      name: "Locked Attacker",
      phone: "01012349999",
      academicLevelId: "lvl_1",
    })
  );
  assert.equal(lockedOnboarding.status, 403);

  // 2. Unauthenticated capture-ban blocked with 401 + no-store
  mockSession = null;
  const unauthBan = await captureBanRoute.POST(makeReq("/api/security/capture-ban", "POST", {}));
  assert.equal(unauthBan.status, 401);
  assert.match(unauthBan.headers.get("cache-control") || "", /private, no-store/);

  // 3. XSS javascript: URL in DIRECT video provider throws
  assert.throws(() => videoHelperLib.generateVideoEmbedUrl("DIRECT", "javascript:alert(1)"));

  // 4. SSRF private/loopback/metadata URLs rejected for WhatsApp custom webhook
  assert.equal(whatsappLib.isSafePublicWebhookUrl("http://127.0.0.1:8080/hook"), false);
  assert.equal(whatsappLib.isSafePublicWebhookUrl("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(whatsappLib.isSafePublicWebhookUrl("https://192.168.1.1/api"), false);
  assert.equal(whatsappLib.isSafePublicWebhookUrl("https://api.whatsapp-gateway.example.com/send"), true);
});

test("Admin unlock clears LOCKED status, pending unapproved devices, and login rate-limit lockouts", async () => {
  mockSession = {
    user: {
      id: "admin_real",
      email: "ahmadmhmd23456@gmail.com",
      role: "ADMIN",
      status: "ACTIVE",
    },
  };

  // محاكاة حظر محاولات الدخول المؤقت للطالب
  for (let i = 0; i < 5; i++) {
    await rateLimiterLib.recordFailedLogin("locked.student@test.invalid", "10.0.0.1");
  }
  assert.equal(
    rateLimiterLib.checkLoginRateLimit("locked.student@test.invalid", "10.0.0.1").isBlocked,
    true
  );

  // 1) UNLOCK_ONLY يفتح الحساب + يحذف الأجهزة غير المعتمدة المعلقة + يمسح Rate Limit
  const unlockOnlyRes = await adminLockedRoute.POST(
    makeReq("/api/admin/locked-accounts", "POST", {
      userId: "student_locked",
      adminNotes: "تم التواصل مع الطالب وفك الحظر",
      actionType: "UNLOCK_ONLY",
    })
  );
  assert.equal(unlockOnlyRes.status, 200);
  assert.equal(users.student_locked.status, "ACTIVE");
  assert.equal(
    deviceSessions.some((d) => d.userId === "student_locked" && d.isApproved === false),
    false
  );
  assert.equal(
    rateLimiterLib.checkLoginRateLimit("locked.student@test.invalid", "10.0.0.1").isBlocked,
    false
  );

  // 2) AUTHORIZE_NEW_DEVICE يعتمد الأجهزة المعلقة بدون الحاجة لبصمة مفقودة
  deviceSessions.push({
    id: "dev_pending_2",
    userId: "student_locked",
    deviceFingerprint: "fp_laptop_pending_2",
    deviceName: "Laptop",
    isApproved: false,
    lastActiveAt: new Date(),
  });
  const authDevRes = await adminLockedRoute.POST(
    makeReq("/api/admin/locked-accounts", "POST", {
      userId: "student_locked",
      adminNotes: "اعتماد جهاز الطالب الجديد",
      actionType: "AUTHORIZE_NEW_DEVICE",
    })
  );
  assert.equal(authDevRes.status, 200);
  assert.equal(
    deviceSessions.find((d) => d.id === "dev_pending_2")?.isApproved,
    true
  );

  // 3) TOGGLE_LOCK يقفل ثم يفتح الحساب مع مسح أي جهاز معلق
  const lockRes = await adminStudentsRoute.POST(
    makeReq("/api/admin/students", "POST", {
      userId: "student_locked",
      action: "TOGGLE_LOCK",
    })
  );
  assert.equal(lockRes.status, 200);
  assert.equal(users.student_locked.status, "LOCKED");

  deviceSessions.push({
    id: "dev_pending_3",
    userId: "student_locked",
    deviceFingerprint: "fp_pending_3",
    isApproved: false,
  });
  const unlockToggleRes = await adminStudentsRoute.POST(
    makeReq("/api/admin/students", "POST", {
      userId: "student_locked",
      action: "TOGGLE_LOCK",
    })
  );
  assert.equal(unlockToggleRes.status, 200);
  assert.equal(users.student_locked.status, "ACTIVE");
  assert.equal(
    deviceSessions.some((d) => d.userId === "student_locked" && d.isApproved === false),
    false
  );
});

test("Admin student detail API enforces Admin auth and returns department, lessons watch status, and exams", async () => {
  // 1. Regular student cannot read student detail profile
  mockSession = { user: { id: "student_sub", role: "STUDENT", status: "ACTIVE" } };
  const forbiddenRes = await adminStudentDetailRoute.GET(
    makeReq("/api/admin/students/student_sub"),
    { params: Promise.resolve({ studentId: "student_sub" }) }
  );
  assert.equal(forbiddenRes.status, 403);

  // 2. Admin retrieves complete profile with department, enrolled subject watch progress, and exams
  mockSession = {
    user: {
      id: "admin_real",
      email: "ahmadmhmd23456@gmail.com",
      role: "ADMIN",
      status: "ACTIVE",
    },
  };
  const okRes = await adminStudentDetailRoute.GET(
    makeReq("/api/admin/students/student_sub"),
    { params: Promise.resolve({ studentId: "student_sub" }) }
  );
  assert.equal(okRes.status, 200);
  assert.match(okRes.headers.get("cache-control") || "", /private, no-store/);

  const detail = await okRes.json();
  assert.equal(detail.student.department, "ARCHITECTURE");
  assert.equal(detail.student.passwordHash, undefined);
  assert.equal(detail.enrolledSubjects.length, 1);
  assert.equal(detail.enrolledSubjects[0].id, "subj_owned");
  assert.equal(detail.enrolledSubjects[0].summary.completedVideos, 1);
  assert.equal(detail.enrolledSubjects[0].lessons[0].videos[0].status, "COMPLETED");
  assert.equal(detail.enrolledSubjects[0].exams.length, 4);
  assert.ok(detail.enrolledSubjects[0].exams.some((e) => e.id === "exam_owned"));
});

test("AI Companion academic solver mode detects engineering questions and safely parses LaTeX JSON", () => {
  const aiCompanion = require("@/lib/ai-companion");

  assert.equal(aiCompanion.isAcademicQuestionMessage("عامل إيه يا هندكس", false), false);
  assert.equal(aiCompanion.isAcademicQuestionMessage("صباح الفل", false), false);
  assert.equal(aiCompanion.isAcademicQuestionMessage("لخّصلي أهم قوانين موادي", false), true);
  assert.equal(aiCompanion.isAcademicQuestionMessage("اختبرني بـ 3 أسئلة MCQ في منهجي", false), true);
  assert.equal(aiCompanion.isAcademicQuestionMessage("", true), true);
  assert.equal(
    aiCompanion.isAcademicQuestionMessage("احسب قيمة التيار في مقاومة 3 أوم على التوازي مع 6 أوم", false),
    true
  );
  assert.equal(
    aiCompanion.isAcademicQuestionMessage("Solve y'' - 5y' + 6y = 0, A) e^(2x) B) 2e^(3x)", false),
    true
  );
  assert.equal(
    aiCompanion.isAcademicQuestionMessage("ليه اختارنا C مش B؟", false, [
      { role: "USER", content: "احسب تكامل sin(x) cos^2(x) dx" },
      { role: "ASSISTANT", content: "الإجابة النهائية: 1/3" },
    ]),
    true
  );

  // Unescaped LaTeX inside JSON must not leak raw JSON to student
  const latexJson =
    '{"reactToUser":null,"sticker":null,"preferredNickname":null,"isInsult":false,"sendScheduleImage":false,"reply":"الحل النهائي: $\\\\int_0^{\\\\pi/2} \\sin(x)\\\\cos^2(x) dx = \\frac{1}{3}$"}';
  const parsedLatex = aiCompanion.parseStructuredAiOutput(latexJson);
  assert.equal(parsedLatex.reply.startsWith("{"), false);
  assert.match(parsedLatex.reply, /الحل النهائي:/);

  // Truncated JSON recovery
  const truncatedJson =
    '{"reactToUser":null,"sticker":null,"reply":"أول خطوة نحسب R_eq = 2 ohm\\nوبعدين I = 4 A","isInsult":false';
  const parsedTruncated = aiCompanion.parseStructuredAiOutput(truncatedJson);
  assert.equal(parsedTruncated.reply.includes("R_eq = 2 ohm"), true);
});

test("Admin AI Warnings API enforces Admin auth and handles LOCK_ACCOUNT / UNLOCK_AND_CLEAR", async () => {
  // Seed a warned student
  aiSecretsStore.push({
    id: "sec_warn_1",
    userId: "student_sub",
    category: "ABUSE_WARN",
    createdAt: new Date(),
  });
  recordedAudits.push({
    id: "aud_warn_1",
    userId: "student_sub",
    action: "AI_ABUSE_WARNING",
    reason: "تحذير أول من النموذج بإمكانية قفل الحساب",
    ipAddress: "10.10.0.1",
    userAgent: "ua",
    resolvedAt: null,
    createdAt: new Date(),
  });

  // 1. Student cannot view or act on AI warnings
  mockSession = { user: { id: "student_sub", role: "STUDENT", status: "ACTIVE" } };
  const forbiddenGet = await adminAiWarningsRoute.GET();
  assert.equal(forbiddenGet.status, 403);
  const forbiddenPost = await adminAiWarningsRoute.POST(
    makeReq("/api/admin/ai-warnings", "POST", { userId: "student_sub", action: "LOCK_ACCOUNT" })
  );
  assert.equal(forbiddenPost.status, 403);

  // 2. Admin retrieves warned student
  mockSession = {
    user: {
      id: "admin_real",
      email: "ahmadmhmd23456@gmail.com",
      role: "ADMIN",
      status: "ACTIVE",
    },
  };
  const listRes = await adminAiWarningsRoute.GET();
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  assert.equal(listData.summary.unresolvedCount, 1);
  assert.equal(listData.warnings[0].id, "student_sub");
  assert.equal(listData.warnings[0].warningCount, 1);

  // 3. Admin cannot target another admin account
  const adminTargetRes = await adminAiWarningsRoute.POST(
    makeReq("/api/admin/ai-warnings", "POST", { userId: "admin_real", action: "LOCK_ACCOUNT" })
  );
  assert.equal(adminTargetRes.status, 403);

  // 4. Admin locks the warned student account
  const lockRes = await adminAiWarningsRoute.POST(
    makeReq("/api/admin/ai-warnings", "POST", {
      userId: "student_sub",
      action: "LOCK_ACCOUNT",
      adminNotes: "قفل بسبب التطاول في الشات",
    })
  );
  assert.equal(lockRes.status, 200);
  assert.equal(users.student_sub.status, "LOCKED");

  // 5. Admin unlocks & clears AI warnings
  const unlockRes = await adminAiWarningsRoute.POST(
    makeReq("/api/admin/ai-warnings", "POST", {
      userId: "student_sub",
      action: "UNLOCK_AND_CLEAR",
      adminNotes: "تمت مراجعة الطالب وفك الحظر",
    })
  );
  assert.equal(unlockRes.status, 200);
  assert.equal(users.student_sub.status, "ACTIVE");
  assert.equal(
    aiSecretsStore.some((s) => s.userId === "student_sub" && s.category === "ABUSE_WARN"),
    false
  );
});

test("AI key parser deduplicates multi-keys and summary mode requires auth & skips chat decrypt", async () => {
  const aiCompanion = require("@/lib/ai-companion");
  const studentAiRoute = require(path.join(ROOT, "src/app/api/student/ai-companion/route.ts"));

  assert.deepEqual(
    aiCompanion.parseApiKeys("key-one, key-two\nkey-one ; key-three"),
    ["key-one", "key-two", "key-three"]
  );
  assert.deepEqual(aiCompanion.parseApiKeys(""), []);

  mockSession = null;
  const unauthRes = await studentAiRoute.GET(makeReq("/api/student/ai-companion?mode=summary"));
  assert.equal(unauthRes.status, 401);

  // Student with active IN_PROGRESS exam cannot ask Handex AI academic questions
  mockSession = { user: { id: "student_sub", role: "STUDENT", status: "ACTIVE" } };
  const activeCheatRes = await studentAiRoute.POST(
    makeReq("/api/student/ai-companion", "POST", {
      action: "CHAT",
      message: "Solve y'' - 5y' + 6y = 0, A) e^(2x) B) 2e^(3x)",
    })
  );
  assert.equal(activeCheatRes.status, 403);
  const activeCheatData = await activeCheatRes.json();
  assert.match(activeCheatData.error, /ممنوع استخدام المساعد الذكي/);
});

test("Full PDF splitter chunks multi-page PDFs safely and bank import deduplicates questions", async () => {
  const { PDFDocument } = require("pdf-lib");
  const { splitPdfForUpload } = require("@/lib/pdf-client-splitter");

  // 1. Build a synthetic 15-page PDF in memory and verify automatic chunking (10 + 5 pages)
  const doc = await PDFDocument.create();
  for (let i = 0; i < 15; i++) doc.addPage();
  const pdfBytes = await doc.save();
  const fakeFile = new File([new Uint8Array(pdfBytes)], "full-course-bank.pdf", {
    type: "application/pdf",
  });

  const splitResult = await splitPdfForUpload(fakeFile, {
    maxBytesPerChunk: 3_400_000,
    maxPagesPerChunk: 10,
  });
  assert.equal(splitResult.totalPages, 15);
  assert.equal(splitResult.chunks.length, 2);
  assert.equal(splitResult.chunks[0].startPage, 1);
  assert.equal(splitResult.chunks[0].endPage, 10);
  assert.equal(splitResult.chunks[1].startPage, 11);
  assert.equal(splitResult.chunks[1].endPage, 15);

  // 2. Bank import (examId omitted) extracts and deduplicates repeated questions across chunks
  mockSession = {
    user: {
      id: "admin_real",
      email: "ahmadmhmd23456@gmail.com",
      role: "ADMIN",
      status: "ACTIVE",
    },
  };
  const origExtract = examPdfLib.extractQuestionsFromPdfWithAi;
  examPdfLib.extractQuestionsFromPdfWithAi = async () => ({
    ok: true,
    model: "gemini-3.6-flash",
    questions: [
      {
        text: "سؤال معماري 1", // Already exists in questionsBank for subj_owned
        type: "MCQ",
        options: [
          { id: "A", text: "خطأ" },
          { id: "B", text: "صواب" },
        ],
        correctAnswer: "B",
        points: 2,
      },
      {
        text: "ما هي وحدة قياس المقاومة الكهربائية؟",
        type: "MCQ",
        options: [
          { id: "A", text: "أوم" },
          { id: "B", text: "فولت" },
        ],
        correctAnswer: "A",
        points: 2,
      },
    ],
  });

  try {
    const fd = new FormData();
    fd.append("file", fakeFile);
    fd.append("subjectId", "subj_owned");
    fd.append("extractMode", "ALL");
    fd.append("questionPoints", "2");

    const req = new NextRequest(new URL("/api/admin/exams/pdf-questions", "http://127.0.0.1:3000"), {
      method: "POST",
      headers: { "x-forwarded-for": "10.10.0.1" },
      body: fd,
    });

    const res = await adminExamPdfRoute.POST(req);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.createdCount, 1);
    assert.equal(json.reusedCount, 1);
    assert.equal(json.extractedCount, 2);
  } finally {
    examPdfLib.extractQuestionsFromPdfWithAi = origExtract;
  }
});
