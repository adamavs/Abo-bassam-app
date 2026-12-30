import type { AdminUserRecord, AuthUser, UserRole } from '../types';
import { isValidEmail } from './authLogic';

/** Sole immutable system administrator email (no hardcoded password anywhere) */
export const PRIMARY_ADMIN_EMAIL = 'shadi999.986@gmail.com';

/** Exact Arabic message shown when an account is suspended / kicked by the admin */
export const ACCOUNT_BANNED_MESSAGE = 'تم إيقاف حسابك من قبل الإدارة';

/** Users with a DB heartbeat fresher than 75s are treated as online even between presence frames */
export const ONLINE_HEARTBEAT_STALE_MS = 75_000;

export function isPrimaryAdminEmail(email: string | null | undefined): boolean {
  return (email ?? '').trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}

/**
 * Strictly restricts the 'admin' role to PRIMARY_ADMIN_EMAIL only.
 * Any forged `role: 'admin'` value from localStorage or metadata is ignored.
 */
export function normalizeUserRole(
  _rawRole: unknown,
  email?: string | null
): UserRole {
  return isPrimaryAdminEmail(email) ? 'admin' : 'user';
}

export function isAdminUser(
  user: Pick<AuthUser, 'role' | 'email'> | null | undefined
): boolean {
  if (!user) return false;
  return isPrimaryAdminEmail(user.email);
}

export function countActiveAdmins(users: AdminUserRecord[]): number {
  return users.filter(
    (u) => u.isActive && isPrimaryAdminEmail(u.email)
  ).length;
}

export function canDemoteUser(
  users: AdminUserRecord[],
  targetUserId: string
): { allowed: boolean; reason?: string } {
  const target = users.find((u) => u.id === targetUserId);
  if (!target) return { allowed: false, reason: 'لم يتم العثور على المستخدم.' };
  if (isPrimaryAdminEmail(target.email)) {
    return {
      allowed: false,
      reason: 'لا يمكن تنزيل رتبة الحساب الرئيسي للنظام.',
    };
  }
  return { allowed: true };
}

export function canSuspendUser(
  users: AdminUserRecord[],
  targetUserId: string,
  currentAdminId?: string | null
): { allowed: boolean; reason?: string } {
  const target = users.find((u) => u.id === targetUserId);
  if (!target) return { allowed: false, reason: 'لم يتم العثور على المستخدم.' };
  if (currentAdminId && target.id === currentAdminId) {
    return {
      allowed: false,
      reason: 'لا يمكنك إيقاف حسابك الشخصي أثناء تسجيل الدخول.',
    };
  }
  if (isPrimaryAdminEmail(target.email)) {
    return {
      allowed: false,
      reason: 'لا يمكن إيقاف الحساب الرئيسي للنظام.',
    };
  }
  return { allowed: true };
}

export function canDeleteUser(
  users: AdminUserRecord[],
  targetUserId: string,
  currentAdminId?: string | null
): { allowed: boolean; reason?: string } {
  const target = users.find((u) => u.id === targetUserId);
  if (!target) return { allowed: false, reason: 'لم يتم العثور على المستخدم.' };
  if (currentAdminId && target.id === currentAdminId) {
    return {
      allowed: false,
      reason: 'لا يمكنك حذف حسابك الشخصي أثناء تسجيل الدخول.',
    };
  }
  if (isPrimaryAdminEmail(target.email)) {
    return {
      allowed: false,
      reason: 'لا يمكن حذف الحساب الرئيسي للنظام.',
    };
  }
  return { allowed: true };
}

/**
 * Checks whether a cached offline session must be forcefully cleared immediately upon reconnect
 * or Realtime update because an admin suspended the account or incremented tokenVersion.
 */
export function isSessionRevokedByAdmin(
  localTokenVersion: number | undefined,
  remoteProfile: { isActive: boolean; tokenVersion: number }
): { revoked: boolean; reason?: string } {
  if (!remoteProfile.isActive) {
    return {
      revoked: true,
      reason: ACCOUNT_BANNED_MESSAGE,
    };
  }
  const localVer =
    typeof localTokenVersion === 'number' && Number.isFinite(localTokenVersion)
      ? localTokenVersion
      : 1;
  const remoteVer =
    typeof remoteProfile.tokenVersion === 'number' &&
    Number.isFinite(remoteProfile.tokenVersion)
      ? remoteProfile.tokenVersion
      : 1;
  if (remoteVer > localVer) {
    return {
      revoked: true,
      reason:
        'تم إنهاء جلستك من قبل الإدارة (تسجيل خروج إجباري). يرجى تسجيل الدخول من جديد. مسوداتك المحلية محفوظة بأمان.',
    };
  }
  return { revoked: false };
}

/**
 * Determines if a user is currently online using live Realtime Presence first,
 * falling back to recent DB heartbeat (`is_online !== false` and `last_seen` within 75s).
 */
export function isUserCurrentlyOnline(
  user: Pick<AdminUserRecord, 'id' | 'isActive' | 'isOnline' | 'lastSeen'>,
  presenceIds: ReadonlySet<string>,
  nowMs: number = Date.now()
): boolean {
  if (!user.isActive) return false;
  if (presenceIds.has(user.id)) return true;
  if (user.isOnline === false) return false;
  if (!user.lastSeen) return false;
  const lastSeenMs = Date.parse(user.lastSeen);
  if (!Number.isFinite(lastSeenMs)) return false;
  const diff = nowMs - lastSeenMs;
  return diff >= -60_000 && diff <= ONLINE_HEARTBEAT_STALE_MS;
}

export function validateAdminCreateUserForm(
  fullName: string,
  email: string,
  password: string,
  role: UserRole
): string | null {
  if (!fullName.trim()) {
    return 'يرجى إدخال اسم المستخدم أو الورشة.';
  }
  if (!email.trim() || !isValidEmail(email)) {
    return 'يرجى إدخال بريد إلكتروني صحيح.';
  }
  if (!password || password.length < 6) {
    return 'يجب أن تتكون كلمة المرور الأولية من 6 أحرف على الأقل.';
  }
  if (role !== 'admin' && role !== 'user') {
    return 'الدور المختار غير صالح.';
  }
  return null;
}

export function validateAdminEditUserForm(
  fullName: string,
  role: UserRole
): string | null {
  if (!fullName.trim()) {
    return 'يرجى إدخال اسم المستخدم أو الورشة.';
  }
  if (role !== 'admin' && role !== 'user') {
    return 'الدور المختار غير صالح.';
  }
  return null;
}

export function formatArabicDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function formatLastSeenArabic(
  iso: string | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!iso) return 'لم يتصل بعد';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return 'الآن';
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    if (mins === 1) return 'منذ دقيقة';
    if (mins === 2) return 'منذ دقيقتين';
    return `منذ ${mins} دقيقة`;
  }
  if (diffSec < 86_400) {
    const hrs = Math.floor(diffSec / 3600);
    if (hrs === 1) return 'منذ ساعة';
    if (hrs === 2) return 'منذ ساعتين';
    return `منذ ${hrs} ساعة`;
  }
  return formatArabicDateTime(iso);
}
