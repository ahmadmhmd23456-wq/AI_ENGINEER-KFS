import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { normalizeEgyptianPhone } from "@/lib/arabic-search";
import { buildRateLimitHeaders, consumeRateLimit } from "@/lib/rate-limiter";
import { extractRequestMeta, recordAuditEvent } from "@/lib/audit";
import { NO_STORE_HEADERS } from "@/lib/auth-guard";
import {
  DEVICE_COOKIE_NAME,
  deriveServerDeviceBinding,
  mintSignedDeviceCookieValue,
} from "@/lib/device-trust";

// التحقق من صيغة الهاتف المصري: 010, 011, 012, 015
const EGYPT_PHONE_REGEX = /^01[0125][0-9]{8}$/;

// التحقق من صيغة البريد الإلكتروني
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// أرقام هواتف وهمية محظورة
const DUMMY_PHONES = [
  "01000000000",
  "01111111111",
  "01222222222",
  "01555555555",
  "01012345678",
  "01234567890",
  "01505854513",
];

// تنظيف المدخلات من أي أكواد خبيثة (Sanitization)
function sanitizeText(input: string): string {
  return input
    .replace(/[<>]/g, "") // إزالة وسوم HTML لمنع XSS
    .trim();
}

export async function POST(req: NextRequest) {
  try {
    const { ipAddress, userAgent } = extractRequestMeta(req);

    // 1. تقييد معدل الطلبات حسب الـ IP لمنع هجمات الإغراق والإنشاء الآلي
    const ipRate = consumeRateLimit({
      bucket: "auth_register_ip",
      key: ipAddress,
      maxRequests: 5,
      windowMs: 15 * 60 * 1000,
    });
    if (!ipRate.allowed) {
      return NextResponse.json(
        { error: "تم تجاوز الحد المسموح به لطلبات التسجيل. يرجى الانتظار والمحاولة لاحقاً." },
        { status: 429, headers: buildRateLimitHeaders(ipRate) }
      );
    }

    const body = await req.json().catch(() => ({}));

    // 2. فحص حقل المصيدة (Honeypot) - إذا تم ملؤه بواسطة روبوت يتم الرفض
    if (body.website || body.company || body.url) {
      return NextResponse.json(
        { error: "تم رفض الطلب بواسطة نظام الحماية." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const {
      name,
      email,
      phone,
      password,
      academicLevelId,
      department,
      phoneType,
      deviceFingerprint,
    } = body;

    // 1. التحقق من وجود الحقول الإلزامية
    if (!name || !email || !phone || !password || !deviceFingerprint) {
      return NextResponse.json(
        {
          error:
            "يرجى استكمال جميع البيانات المطلوبة (الاسم، الجيميل، الهاتف، كلمة المرور)",
        },
        { status: 400 }
      );
    }

    const cleanName = sanitizeText(name);
    const cleanEmail = email.toLowerCase().trim();
    const cleanPhone = normalizeEgyptianPhone(phone);
    const cleanPhoneType = sanitizeText(phoneType || "هاتف محمول");
    const cleanFingerprint = sanitizeText(deviceFingerprint);

    // التحقق من طول الاسم
    if (cleanName.length < 3 || cleanName.length > 80) {
      return NextResponse.json(
        { error: "الاسم يجب أن يكون بين 3 و 80 حرفاً." },
        { status: 400 }
      );
    }

    // التحقق من صحة البريد الإلكتروني
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json(
        { error: "صيغة البريد الإلكتروني غير صحيحة." },
        { status: 400 }
      );
    }

    // التحقق من صيغة الهاتف المصري
    if (!EGYPT_PHONE_REGEX.test(cleanPhone)) {
      return NextResponse.json(
        {
          error:
            "رقم الهاتف غير صحيح. يجب أن يكون رقم مصري يبدأ بـ 010 أو 011 أو 012 أو 015 مكون من 11 رقم.",
        },
        { status: 400 }
      );
    }

    // حظر الأرقام الوهمية والمتكررة
    if (DUMMY_PHONES.includes(cleanPhone)) {
      return NextResponse.json(
        { error: "يرجى إدخال رقم هاتف حقيقي وخاص بك لضمان حماية حسابك." },
        { status: 400 }
      );
    }

    // التحقق من قوة كلمة المرور (على الأقل 8 أحرف)
    if (typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { error: "كلمة المرور يجب ألا تقل عن 8 أحرف وأرقام لضمان أمان حسابك." },
        { status: 400 }
      );
    }

    // 2. التحقق من عدم وجود الجيميل أو الهاتف مسبقاً برسالة موحدة لا تكشف وجود أيهما
    const [existingByEmail, existingByPhone] = await Promise.all([
      prisma.user.findUnique({ where: { email: cleanEmail }, select: { id: true } }),
      prisma.user.findUnique({ where: { phone: cleanPhone }, select: { id: true } }),
    ]);
    if (existingByEmail || existingByPhone) {
      await recordAuditEvent({
        action: "REGISTRATION_CONFLICT",
        attemptedEmail: cleanEmail,
        attemptedPhone: cleanPhone,
        ipAddress,
        userAgent,
        reason: "محاولة تسجيل ببيانات موجودة مسبقاً",
      });
      return NextResponse.json(
        {
          error:
            "تعذر إتمام التسجيل بالبيانات المدخلة. إذا كان لديك حساب مسجل بالفعل يرجى تسجيل الدخول أو استعادة كلمة المرور.",
        },
        { status: 400, headers: buildRateLimitHeaders(ipRate) }
      );
    }

    // التحقق من الفرقة الدراسية والقسم الهندسي
    const ALLOWED_DEPARTMENTS = ["AI", "MECHATRONICS", "ARCHITECTURE", "CIVIL"];
    if (typeof academicLevelId !== "string" || !academicLevelId.trim()) {
      return NextResponse.json(
        { error: "يرجى اختيار الفرقة / الدفعة الدراسية" },
        { status: 400 }
      );
    }

    const selectedLevel = await prisma.academicLevel.findUnique({
      where: { id: academicLevelId.trim() },
      select: { id: true, slug: true },
    });

    if (!selectedLevel) {
      return NextResponse.json(
        { error: "الفرقة الدراسية المختارة غير صالحة" },
        { status: 400 }
      );
    }

    const isPrepLevel = selectedLevel.slug === "prep";
    let finalDepartment = "GENERAL";
    if (!isPrepLevel) {
      const normalizedDept = typeof department === "string" ? department.trim() : "";
      if (!ALLOWED_DEPARTMENTS.includes(normalizedDept)) {
        return NextResponse.json(
          { error: "يرجى اختيار القسم الهندسي الخاص بك" },
          { status: 400 }
        );
      }
      finalDepartment = normalizedDept;
    }

    // 4. تشفير كلمة المرور بـ Salt قوي (12 جولة bcrypt) وتوليد بصمة مرتبطة بالخادم
    const passwordHash = await bcrypt.hash(password, 12);
    const serverBoundFingerprint = deriveServerDeviceBinding(cleanFingerprint, userAgent);

    // 6. إنشاء حساب الطالب
    const user = await prisma.user.create({
      data: {
        name: cleanName,
        email: cleanEmail,
        initialEmail: cleanEmail,
        phone: cleanPhone,
        initialPhone: cleanPhone,
        phoneType: cleanPhoneType,
        initialFingerprint: serverBoundFingerprint,
        passwordHash,
        academicLevelId: selectedLevel.id,
        department: finalDepartment,
        role: "STUDENT",
        status: "ACTIVE",
        emailVerified: new Date(),
        phoneVerified: new Date(),
        devices: {
          create: {
            deviceFingerprint: serverBoundFingerprint,
            deviceName: cleanPhoneType,
            deviceModel: cleanPhoneType,
            ipAddress,
            userAgent,
            isApproved: true,
            lastActiveAt: new Date(),
          },
        },
      },
      include: {
        devices: { select: { id: true } },
      },
    });

    // 7. توثيق عملية التسجيل دون تخزين كلمات المرور
    await recordAuditEvent({
      userId: user.id,
      action: "STUDENT_REGISTRATION",
      attemptedEmail: cleanEmail,
      attemptedPhone: cleanPhone,
      attemptedDeviceModel: cleanPhoneType,
      ipAddress,
      userAgent,
      reason: "تسجيل حساب طالب جديد بنجاح",
    });

    const response = NextResponse.json(
      {
        success: true,
        message: "تم إنشاء الحساب بنجاح",
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
        },
      },
      { headers: buildRateLimitHeaders(ipRate) }
    );

    const primaryDeviceId = user.devices[0]?.id;
    if (primaryDeviceId) {
      response.cookies.set(
        DEVICE_COOKIE_NAME,
        mintSignedDeviceCookieValue(primaryDeviceId),
        {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 180,
        }
      );
    }

    return response;
  } catch (error: any) {
    console.error("Registration POST Error:", error?.message || error);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء معالجة طلب التسجيل." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
