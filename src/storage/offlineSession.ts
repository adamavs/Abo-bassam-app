import type { AuthUser, OfflineSessionRecord, SessionDurationDays } from '../types';
import { normalizeUserRole } from './userAdminLogic';

export const OFFLINE_SESSION_STORAGE_KEY = 'alu_workshop_offline_session_v1';
export const SESSION_DURATION_PREF_KEY = 'alu_workshop_session_duration_pref_v1';
export const DEFAULT_SESSION_DURATION_DAYS: SessionDurationDays = 30;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const SESSION_DURATION_OPTIONS: {
  value: SessionDurationDays;
  label: string;
}[] = [
  { value: 7, label: '7 أيام' },
  { value: 30, label: '30 يوماً (موصى به)' },
  { value: 90, label: '90 يوماً' },
  { value: null, label: 'حتى تسجيل الخروج اليدوي' },
];

export function computeExpiresAt(
  durationDays: SessionDurationDays,
  fromMs: number = Date.now()
): string | null {
  if (durationDays === null) return null;
  if (!Number.isFinite(durationDays) || durationDays <= 0) {
    return new Date(fromMs + 30 * MS_PER_DAY).toISOString();
  }
  return new Date(fromMs + durationDays * MS_PER_DAY).toISOString();
}

export function isOfflineSessionExpired(
  session: OfflineSessionRecord | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!session || !session.user?.id) return true;
  if (session.expiresAt === null) return false;
  const expiresMs = Date.parse(session.expiresAt);
  if (Number.isNaN(expiresMs)) return true;
  return nowMs >= expiresMs;
}

/**
 * Computes a deterministic SHA-256 hex digest using Web Crypto when available,
 * falling back to a lightweight non-reversible FNV-1a-based 64-bit hex digest in non-browser/test environments.
 * Never used to store passwords — only to fingerprint cached session metadata.
 */
export async function computeSessionFingerprint(
  userId: string,
  email: string,
  createdAt: string
): Promise<string> {
  const input = `alu_session::${userId}::${email.trim().toLowerCase()}::${createdAt}`;
  try {
    if (
      typeof globalThis !== 'undefined' &&
      globalThis.crypto &&
      globalThis.crypto.subtle &&
      typeof TextEncoder !== 'undefined'
    ) {
      const encoded = new TextEncoder().encode(input);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fall back to deterministic hash below
  }

  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function createOfflineSessionRecord(
  user: AuthUser,
  durationDays: SessionDurationDays = DEFAULT_SESSION_DURATION_DAYS,
  nowIso: string = new Date().toISOString()
): Promise<OfflineSessionRecord> {
  const nowMs = Date.parse(nowIso) || Date.now();
  const safeTokenVersion =
    typeof user.tokenVersion === 'number' && Number.isFinite(user.tokenVersion)
      ? user.tokenVersion
      : 1;
  const safeUser: AuthUser = {
    id: user.id,
    email: user.email,
    workshopName: user.workshopName ?? '',
    role: normalizeUserRole(user.role, user.email),
    isActive: user.isActive !== false,
    tokenVersion: safeTokenVersion,
  };
  const sessionFingerprint = await computeSessionFingerprint(
    safeUser.id,
    safeUser.email,
    nowIso
  );
  return {
    version: 1,
    user: safeUser,
    sessionFingerprint,
    tokenVersion: safeTokenVersion,
    durationDays,
    createdAt: nowIso,
    lastVerifiedAt: nowIso,
    expiresAt: computeExpiresAt(durationDays, nowMs),
    needsReauth: false,
  };
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSessionDurationPreference(): SessionDurationDays {
  const storage = getSafeStorage();
  if (!storage) return DEFAULT_SESSION_DURATION_DAYS;
  try {
    const raw = storage.getItem(SESSION_DURATION_PREF_KEY);
    if (!raw) return DEFAULT_SESSION_DURATION_DAYS;
    if (raw === 'manual' || raw === 'null') return null;
    const parsed = Number(raw);
    if (parsed === 7 || parsed === 30 || parsed === 90) {
      return parsed;
    }
    return DEFAULT_SESSION_DURATION_DAYS;
  } catch {
    return DEFAULT_SESSION_DURATION_DAYS;
  }
}

export function saveSessionDurationPreference(
  durationDays: SessionDurationDays
): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(
      SESSION_DURATION_PREF_KEY,
      durationDays === null ? 'manual' : String(durationDays)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineSession(): OfflineSessionRecord | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(OFFLINE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineSessionRecord>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      !parsed.user ||
      typeof parsed.user.id !== 'string' ||
      !parsed.user.id.trim() ||
      typeof parsed.sessionFingerprint !== 'string' ||
      !parsed.sessionFingerprint.trim()
    ) {
      return null;
    }
    const safeEmail =
      typeof parsed.user.email === 'string' ? parsed.user.email : '';
    const safeTokenVersion =
      typeof parsed.tokenVersion === 'number' && Number.isFinite(parsed.tokenVersion)
        ? parsed.tokenVersion
        : typeof parsed.user.tokenVersion === 'number' &&
            Number.isFinite(parsed.user.tokenVersion)
          ? parsed.user.tokenVersion
          : 1;
    const record: OfflineSessionRecord = {
      version: 1,
      user: {
        id: parsed.user.id,
        email: safeEmail,
        workshopName:
          typeof parsed.user.workshopName === 'string'
            ? parsed.user.workshopName
            : '',
        role: normalizeUserRole(parsed.user.role, safeEmail),
        isActive: parsed.user.isActive !== false,
        tokenVersion: safeTokenVersion,
      },
      sessionFingerprint: parsed.sessionFingerprint,
      tokenVersion: safeTokenVersion,
      durationDays:
        parsed.durationDays === 7 ||
        parsed.durationDays === 30 ||
        parsed.durationDays === 90 ||
        parsed.durationDays === null
          ? parsed.durationDays
          : DEFAULT_SESSION_DURATION_DAYS,
      createdAt:
        typeof parsed.createdAt === 'string'
          ? parsed.createdAt
          : new Date().toISOString(),
      lastVerifiedAt:
        typeof parsed.lastVerifiedAt === 'string'
          ? parsed.lastVerifiedAt
          : new Date().toISOString(),
      expiresAt:
        typeof parsed.expiresAt === 'string' ? parsed.expiresAt : null,
      needsReauth: Boolean(parsed.needsReauth),
      reauthReason:
        typeof parsed.reauthReason === 'string'
          ? parsed.reauthReason
          : undefined,
    };
    return record;
  } catch {
    return null;
  }
}

export function saveOfflineSession(record: OfflineSessionRecord): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const safeTokenVersion =
      typeof record.tokenVersion === 'number' && Number.isFinite(record.tokenVersion)
        ? record.tokenVersion
        : typeof record.user.tokenVersion === 'number' &&
            Number.isFinite(record.user.tokenVersion)
          ? record.user.tokenVersion
          : 1;
    // Strictly persist only minimal non-sensitive profile metadata + SHA-256 fingerprint (never a password)
    const sanitized: OfflineSessionRecord = {
      version: 1,
      user: {
        id: record.user.id,
        email: record.user.email,
        workshopName: record.user.workshopName,
        role: normalizeUserRole(record.user.role, record.user.email),
        isActive: record.user.isActive !== false,
        tokenVersion: safeTokenVersion,
      },
      sessionFingerprint: record.sessionFingerprint,
      tokenVersion: safeTokenVersion,
      durationDays: record.durationDays,
      createdAt: record.createdAt,
      lastVerifiedAt: record.lastVerifiedAt,
      expiresAt: record.expiresAt,
      needsReauth: Boolean(record.needsReauth),
      ...(record.reauthReason ? { reauthReason: record.reauthReason } : {}),
    };
    storage.setItem(OFFLINE_SESSION_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage errors
  }
}

export function clearOfflineSession(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(OFFLINE_SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Classifies whether a Supabase/fetch error indicates temporary offline/network failure
 * rather than an invalid or disabled user account.
 */
export function isNetworkAuthError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const text = (
    typeof err === 'string'
      ? err
      : err && typeof err === 'object'
        ? `${(err as { message?: string }).message ?? ''} ${(err as { name?: string }).name ?? ''}`
        : ''
  ).toLowerCase();

  return (
    text.includes('failed to fetch') ||
    text.includes('networkerror') ||
    text.includes('network error') ||
    text.includes('load failed') ||
    text.includes('timeout') ||
    text.includes('offline') ||
    text.includes('err_internet_disconnected') ||
    text.includes('authretryablefetcherror')
  );
}

/**
 * Classifies whether a server error indicates the user's account/session was invalidated,
 * revoked, expired, deleted, or disabled on the server.
 */
export function isAccountInvalidError(err: unknown): boolean {
  if (!err || isNetworkAuthError(err)) return false;
  const rec =
    typeof err === 'object'
      ? (err as { message?: string; code?: string; status?: number })
      : { message: String(err) };
  const status = rec.status;
  const text = `${rec.code ?? ''} ${rec.message ?? ''}`.toLowerCase();

  return (
    status === 401 ||
    status === 403 ||
    text.includes('jwt expired') ||
    text.includes('invalid jwt') ||
    text.includes('user_banned') ||
    text.includes('user is banned') ||
    text.includes('user_not_found') ||
    text.includes('user from sub claim in jwt does not exist') ||
    text.includes('session_not_found') ||
    text.includes('refresh_token_not_found') ||
    text.includes('invalid refresh token') ||
    text.includes('bad_jwt')
  );
}

export function formatSessionExpiryLabel(
  session: OfflineSessionRecord | null | undefined
): string {
  if (!session) return '';
  if (session.expiresAt === null) {
    return 'حتى تسجيل الخروج اليدوي';
  }
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      dateStyle: 'medium',
    }).format(new Date(session.expiresAt));
  } catch {
    return session.expiresAt.slice(0, 10);
  }
}
