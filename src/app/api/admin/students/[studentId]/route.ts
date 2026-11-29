import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { NO_STORE_HEADERS, requireAdmin } from "@/lib/auth-guard";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ studentId: string }> }
) {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const { studentId } = await context.params;
    if (!studentId || !studentId.trim()) {
      return NextResponse.json(
        { error: "معرف الطالب مطلوب" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const student = await prisma.user.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        phoneType: true,
        role: true,
        status: true,
        department: true,
        academicLevelId: true,
        academicLevel: {
          select: { id: true, name: true, slug: true },
        },
        maxAllowedDevices: true,
        aiWhatsappReminders: true,
        lastAiReminderAt: true,
        createdAt: true,
        updatedAt: true,
        devices: {
          orderBy: { lastActiveAt: "desc" },
          select: {
            id: true,
            deviceName: true,
            deviceModel: true,
            ipAddress: true,
            userAgent: true,
            isApproved: true,
            lastActiveAt: true,
            createdAt: true,
          },
        },
        purchases: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            subjectId: true,
            amount: true,
            currency: true,
            status: true,
            paymentMethod: true,
            paymentGateway: true,
            gatewayOrderId: true,
            adminNotes: true,
            createdAt: true,
            subject: {
              select: {
                id: true,
                name: true,
                code: true,
                term: true,
                department: true,
                price: true,
                academicLevel: { select: { id: true, name: true } },
              },
            },
          },
        },
        auditLogs: {
          orderBy: { createdAt: "desc" },
          take: 20,
          select: {
            id: true,
            action: true,
            reason: true,
            adminNotes: true,
            attemptedDeviceModel: true,
            ipAddress: true,
            createdAt: true,
          },
        },
      },
    });

    if (!student) {
      return NextResponse.json(
        { error: "الطالب غير موجود" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const completedPurchases = student.purchases.filter((p) => p.status === "COMPLETED");
    const enrolledSubjectIds = Array.from(
      new Set(completedPurchases.map((p) => p.subjectId))
    );

    const [subjectsRaw, videoProgressRows, examAttemptsRows] = await Promise.all([
      enrolledSubjectIds.length > 0
        ? prisma.subject.findMany({
            where: { id: { in: enrolledSubjectIds } },
            orderBy: [{ term: "asc" }, { order: "asc" }],
            select: {
              id: true,
              name: true,
              code: true,
              description: true,
              term: true,
              department: true,
              price: true,
              isActive: true,
              academicLevel: { select: { id: true, name: true } },
              lessons: {
                orderBy: { order: "asc" },
                select: {
                  id: true,
                  title: true,
                  order: true,
                  isPublished: true,
                  publishAt: true,
                  videos: {
                    orderBy: { order: "asc" },
                    select: {
                      id: true,
                      title: true,
                      provider: true,
                      durationSeconds: true,
                      order: true,
                      isPreviewFree: true,
                    },
                  },
                  files: {
                    orderBy: { order: "asc" },
                    select: {
                      id: true,
                      title: true,
                      fileType: true,
                      fileSize: true,
                      order: true,
                      isPreviewFree: true,
                    },
                  },
                },
              },
              exams: {
                orderBy: { createdAt: "desc" },
                select: {
                  id: true,
                  title: true,
                  description: true,
                  durationMinutes: true,
                  totalMarks: true,
                  passMarks: true,
                  questionsToSelect: true,
                  windowStartTime: true,
                  windowEndTime: true,
                  isPublished: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      prisma.videoProgress.findMany({
        where: { userId: student.id },
        select: {
          videoId: true,
          lastPositionSeconds: true,
          maxPositionSeconds: true,
          isCompleted: true,
          updatedAt: true,
        },
      }),
      prisma.examAttempt.findMany({
        where: { userId: student.id },
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          examId: true,
          status: true,
          score: true,
          isPassed: true,
          tabSwitchCount: true,
          startedAt: true,
          submittedAt: true,
          serverDueTime: true,
          ipAddress: true,
          assignedQuestions: true,
          submittedAnswers: true,
        },
      }),
    ]);

    const progressMap = new Map(videoProgressRows.map((vp) => [vp.videoId, vp]));
    const attemptByExamId = new Map(examAttemptsRows.map((a) => [a.examId, a]));
    const purchaseBySubjectId = new Map(completedPurchases.map((p) => [p.subjectId, p]));

    const enrolledSubjects = subjectsRaw.map((subj) => {
      let totalVideos = 0;
      let completedVideos = 0;
      let inProgressVideos = 0;
      let totalWatchedSeconds = 0;
      let totalDurationSeconds = 0;
      let totalFiles = 0;

      const lessons = subj.lessons.map((lesson) => {
        const videos = lesson.videos.map((vid) => {
          totalVideos += 1;
          totalDurationSeconds += vid.durationSeconds || 0;
          const prog = progressMap.get(vid.id);
          const maxSec = prog?.maxPositionSeconds || 0;
          const lastSec = prog?.lastPositionSeconds || 0;
          const watchedSeconds = Math.max(maxSec, lastSec);
          totalWatchedSeconds += watchedSeconds;

          const isCompleted = Boolean(prog?.isCompleted);
          const progressPercent = isCompleted
            ? 100
            : vid.durationSeconds > 0
            ? Math.min(100, Math.round((watchedSeconds / vid.durationSeconds) * 100))
            : watchedSeconds > 0
            ? 100
            : 0;

          if (isCompleted) {
            completedVideos += 1;
          } else if (watchedSeconds > 0) {
            inProgressVideos += 1;
          }

          return {
            id: vid.id,
            title: vid.title,
            provider: vid.provider,
            durationSeconds: vid.durationSeconds,
            isPreviewFree: vid.isPreviewFree,
            watchedSeconds,
            lastPositionSeconds: lastSec,
            progressPercent,
            isCompleted,
            status: isCompleted ? "COMPLETED" : watchedSeconds > 0 ? "IN_PROGRESS" : "NOT_STARTED",
            lastWatchedAt: prog?.updatedAt || null,
          };
        });

        totalFiles += lesson.files.length;

        const lessonCompletedVideos = videos.filter((v) => v.isCompleted).length;
        const lessonWatchedVideos = videos.filter((v) => v.watchedSeconds > 0).length;

        return {
          id: lesson.id,
          title: lesson.title,
          order: lesson.order,
          isPublished: lesson.isPublished,
          publishAt: lesson.publishAt,
          totalVideos: videos.length,
          completedVideos: lessonCompletedVideos,
          watchedVideos: lessonWatchedVideos,
          videos,
          files: lesson.files,
        };
      });

      let attemptedExams = 0;
      let passedExams = 0;
      let totalTabSwitches = 0;
      let scoreSum = 0;
      let gradedMaxSum = 0;

      const exams = subj.exams.map((exam) => {
        const attempt = attemptByExamId.get(exam.id);
        if (attempt) {
          attemptedExams += 1;
          totalTabSwitches += attempt.tabSwitchCount || 0;
          if (attempt.isPassed) passedExams += 1;
          if (typeof attempt.score === "number" && exam.totalMarks > 0) {
            scoreSum += attempt.score;
            gradedMaxSum += exam.totalMarks;
          }
        }

        const assignedList = Array.isArray(attempt?.assignedQuestions)
          ? (attempt.assignedQuestions as any[])
          : [];
        const submittedMap =
          attempt?.submittedAnswers && typeof attempt.submittedAnswers === "object"
            ? (attempt.submittedAnswers as Record<string, string>)
            : {};
        const answeredCount = Object.keys(submittedMap).filter(
          (k) => typeof submittedMap[k] === "string" && submittedMap[k].trim() !== ""
        ).length;

        return {
          id: exam.id,
          title: exam.title,
          description: exam.description,
          durationMinutes: exam.durationMinutes,
          totalMarks: exam.totalMarks,
          passMarks: exam.passMarks,
          questionsToSelect: exam.questionsToSelect,
          windowStartTime: exam.windowStartTime,
          windowEndTime: exam.windowEndTime,
          isPublished: exam.isPublished,
          attempt: attempt
            ? {
                id: attempt.id,
                status: attempt.status,
                score: attempt.score,
                isPassed: attempt.isPassed,
                tabSwitchCount: attempt.tabSwitchCount,
                startedAt: attempt.startedAt,
                submittedAt: attempt.submittedAt,
                serverDueTime: attempt.serverDueTime,
                ipAddress: attempt.ipAddress,
                assignedCount: assignedList.length,
                answeredCount,
              }
            : null,
        };
      });

      const unwatchedVideos = Math.max(0, totalVideos - completedVideos - inProgressVideos);
      const watchPercent =
        totalVideos > 0
          ? Math.round(
              lessons.reduce(
                (acc, l) => acc + l.videos.reduce((s, v) => s + v.progressPercent, 0),
                0
              ) / totalVideos
            )
          : 0;

      const avgScorePercent =
        gradedMaxSum > 0 ? Math.round((scoreSum / gradedMaxSum) * 100) : null;

      const purchase = purchaseBySubjectId.get(subj.id);

      return {
        id: subj.id,
        name: subj.name,
        code: subj.code,
        description: subj.description,
        term: subj.term,
        department: subj.department,
        price: subj.price,
        isActive: subj.isActive,
        academicLevel: subj.academicLevel,
        enrollment: purchase
          ? {
              purchaseId: purchase.id,
              amount: purchase.amount,
              paymentMethod: purchase.paymentMethod,
              enrolledAt: purchase.createdAt,
              adminNotes: purchase.adminNotes,
            }
          : null,
        summary: {
          totalLessons: lessons.length,
          totalVideos,
          completedVideos,
          inProgressVideos,
          unwatchedVideos,
          watchPercent,
          totalWatchedSeconds,
          totalDurationSeconds,
          totalFiles,
          totalExams: exams.length,
          attemptedExams,
          passedExams,
          totalTabSwitches,
          avgScorePercent,
        },
        lessons,
        exams,
      };
    });

    return NextResponse.json(
      {
        student: {
          id: student.id,
          name: student.name,
          email: student.email,
          phone: student.phone,
          phoneType: student.phoneType,
          role: student.role,
          status: student.status,
          department: student.department,
          academicLevelId: student.academicLevelId,
          academicLevel: student.academicLevel,
          maxAllowedDevices: student.maxAllowedDevices,
          aiWhatsappReminders: student.aiWhatsappReminders,
          lastAiReminderAt: student.lastAiReminderAt,
          createdAt: student.createdAt,
          updatedAt: student.updatedAt,
        },
        devices: student.devices,
        purchases: student.purchases,
        auditLogs: student.auditLogs,
        enrolledSubjects,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Admin Student Details GET Error:", error);
    return NextResponse.json(
      { error: "فشل تحميل ملف الطالب وتفاصيل المواد" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
