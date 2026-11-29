// تم تعطيل المؤثرات الصوتية بالكامل بناءً على طلب المستخدم مع الإبقاء على نفس التصدير لضمان التوافق

export function unlockAudio() {}

export function isSoundEnabled(): boolean {
  return false;
}

export function toggleSound(): boolean {
  return false;
}

export async function preloadSound(_url: string): Promise<null> {
  return null;
}

export function playVideoSound(_url: string, _volume: number = 0): void {}

export function playCyberHover(): void {}

export function playCyberClick(): void {}

export function playWhoosh(): void {}

export function playCourseRevealSound(): void {}

export function playScrollSwoosh(): void {}

export function playTargetLock(): void {}

export function playSuccessChime(): void {}
