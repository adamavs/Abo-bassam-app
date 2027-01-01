import {
  createClient,
  type Session,
  type SupabaseClient,
  type User,
} from '@supabase/supabase-js';
import type { AppConfig, AppData, AuthUser, CloudSyncSettings } from '../types';
import { mergeConfig } from '../utils/storage';
import { translateAuthError } from './authLogic';
import {
  isAccountInvalidError,
  isNetworkAuthError,
} from './offlineSession';
import {
  mergeOffcutsByTimestamp,
  mergeProjectsByTimestamp,
  resolveEffectiveCredentials,
  sanitizeCredentialValue,
  type RemoteOffcutRow,
  type RemoteProjectRow,
} from './syncLogic';
import {
  ACCOUNT_BANNED_MESSAGE,
  isPrimaryAdminEmail,
  isSessionRevokedByAdmin,
  normalizeUserRole,
} from './userAdminLogic';

const LS_SUPABASE_CONN_KEY = 'alu_workshop_supabase_conn_v1';

export const SUPABASE_SCHEMA_SQL = `-- ============================================================================
-- منظومة ورشة الألمنيوم والمطابخ — Supabase Auth + RBAC + Realtime Presence
-- انسخ المحتوى الكامل من ملف supabase_schema.sql والصقه في Supabase SQL Editor ثم Run
-- ============================================================================
-- يعيّن البريد الوحيد shadi999.986@gmail.com كمدير رئيسي عبر public.is_admin()
-- ويدير الصلاحيات والحالة والاتصال المباشر عبر جدول public.user_access_control
-- (is_active, is_online, last_seen, token_version) مع تفعيل Supabase Realtime للطرد الفوري.

create table if not exists public.user_access_control (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'user' check (role in ('admin', 'user')),
  is_active boolean not null default true,
  is_online boolean not null default false,
  last_seen timestamptz,
  token_version integer not null default 1,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select (
    auth.uid() is not null
    and lower(coalesce(auth.jwt()->>'email', '')) = 'shadi999.986@gmail.com'
    and coalesce((select u.is_active from public.user_access_control u where u.user_id = auth.uid()), true)
  );
$$;

alter table public.user_access_control replica identity full;
-- راجع ملف supabase_schema.sql في جذر المشروع للنسخة الكاملة مع RLS والنبض والدوال الإدارية.`;

export function loadGlobalSupabaseConnection(): { url: string; anonKey: string } {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return { url: '', anonKey: '' };
    }
    const raw = window.localStorage.getItem(LS_SUPABASE_CONN_KEY);
    if (!raw) return { url: '', anonKey: '' };
    const parsed = JSON.parse(raw) as { url?: unknown; anonKey?: unknown };
    return {
      url: sanitizeCredentialValue(parsed.url).replace(/\/+$/, ''),
      anonKey: sanitizeCredentialValue(parsed.anonKey),
    };
  } catch {
    return { url: '', anonKey: '' };
  }
}

export function saveGlobalSupabaseConnection(url: string, anonKey: string): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return;
    }
    const cleanUrl = sanitizeCredentialValue(url).replace(/\/+$/, '');
    const cleanKey = sanitizeCredentialValue(anonKey);
    window.localStorage.setItem(
      LS_SUPABASE_CONN_KEY,
      JSON.stringify({ url: cleanUrl, anonKey: cleanKey })
    );
    cachedClient = null;
    cachedClientKey = '';
  } catch {
    // Ignore storage errors
  }
}

export function getEnvSupabaseCredentials(): {
  url: string;
  anonKey: string;
} {
  try {
    // Access import.meta.env properties directly so Vite statically inlines them in builds
    const rawUrl =
      typeof import.meta !== 'undefined' && import.meta.env
        ? (import.meta.env.VITE_SUPABASE_URL as string | undefined)
        : undefined;
    const rawAnonKey =
      typeof import.meta !== 'undefined' && import.meta.env
        ? (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
        : undefined;
    const resolved = resolveEffectiveCredentials(null, rawUrl, rawAnonKey);
    return {
      url: resolved.url,
      anonKey: resolved.anonKey,
    };
  } catch {
    return { url: '', anonKey: '' };
  }
}

function buildMissingConfigResult(
  actionName: string,
  settings?: Partial<CloudSyncSettings> | null
): AuthActionResult {
  const creds = getEffectiveSupabaseCredentials(settings);
  const missing: string[] = [];
  if (!creds.url) missing.push('VITE_SUPABASE_URL');
  if (!creds.anonKey) missing.push('VITE_SUPABASE_ANON_KEY');
  const invalidUrl = Boolean(creds.url && !isValidHttpUrl(creds.url));

  const errorDetail =
    missing.length > 0
      ? `Missing env vars: ${missing.join(', ')}`
      : invalidUrl
        ? `Invalid VITE_SUPABASE_URL format (must start with https:// or http://)`
        : 'Supabase client initialization failed';

  console.error(`[Supabase Auth] ${actionName} aborted — client unavailable`, {
    hasUrl: Boolean(creds.url),
    hasAnonKey: Boolean(creds.anonKey),
    urlValid: Boolean(creds.url && isValidHttpUrl(creds.url)),
    urlSource: creds.urlSource,
    keySource: creds.keySource,
  });

  if (missing.length > 0) {
    return {
      ok: false,
      error: `إعدادات الاتصال بـ Supabase غير مضبوطة (${missing.join(' و ')}).`,
      errorDetail,
    };
  }

  if (invalidUrl) {
    return {
      ok: false,
      error: 'صيغة رابط VITE_SUPABASE_URL غير صالحة (يجب أن يبدأ بـ https://).',
      errorDetail,
    };
  }

  return {
    ok: false,
    error: 'تعذر تهيئة خدمة الحسابات حالياً. تحقق من إعدادات Supabase.',
    errorDetail,
  };
}

function formatRawAuthErrorDetail(err: unknown): string {
  if (!err) return 'Unknown error';
  if (typeof err === 'string') return err;
  if (typeof err === 'object') {
    const rec = err as { message?: unknown; status?: unknown; code?: unknown };
    const parts: string[] = [];
    if (rec.code) parts.push(`code=${String(rec.code)}`);
    if (rec.status !== undefined && rec.status !== null) {
      parts.push(`status=${String(rec.status)}`);
    }
    const msg =
      typeof rec.message === 'string' && rec.message.trim()
        ? rec.message.trim()
        : err instanceof Error
          ? err.message
          : '';
    if (parts.length > 0 && msg) return `[${parts.join(', ')}] ${msg}`;
    if (msg) return msg;
    if (parts.length > 0) return parts.join(', ');
  }
  return String(err);
}

export function getEffectiveSupabaseCredentials(
  settings?: Partial<CloudSyncSettings> | null
) {
  try {
    const env = getEnvSupabaseCredentials();
    const globalConn = loadGlobalSupabaseConnection();
    const mergedSettings: Partial<CloudSyncSettings> = {
      ...settings,
      supabaseUrl: settings?.supabaseUrl?.trim() || globalConn.url,
      supabaseAnonKey: settings?.supabaseAnonKey?.trim() || globalConn.anonKey,
    };
    return resolveEffectiveCredentials(mergedSettings, env.url, env.anonKey);
  } catch {
    return {
      url: '',
      anonKey: '',
      workspaceKey: 'Abo_bassam',
      urlSource: 'none' as const,
      keySource: 'none' as const,
    };
  }
}

export function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isMissingTableOrColumnError(
  err: { message?: string; code?: string } | null
): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  const code = (err.code ?? '').toUpperCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('relation') ||
    msg.includes('could not find the table') ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(
  settings?: Partial<CloudSyncSettings> | null
): SupabaseClient | null {
  try {
    const { url, anonKey } = getEffectiveSupabaseCredentials(settings);
    if (!url || !anonKey || !isValidHttpUrl(url)) {
      return null;
    }
    const cacheKey = `${url}::${anonKey}`;
    if (cachedClient && cachedClientKey === cacheKey) {
      return cachedClient;
    }
    const client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'alu_workshop_supabase_auth_v1',
      },
    });
    cachedClientKey = cacheKey;
    cachedClient = client;
    return cachedClient;
  } catch {
    return null;
  }
}

export function mapSupabaseUser(user: User | null | undefined): AuthUser | null {
  if (!user || !user.id) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName =
    typeof meta.workshop_name === 'string'
      ? meta.workshop_name
      : typeof meta.full_name === 'string'
        ? meta.full_name
        : '';
  const email = user.email ?? '';
  return {
    id: user.id,
    email,
    workshopName: rawName.trim(),
    role: normalizeUserRole(undefined, email),
    isActive: true,
    tokenVersion: 1,
  };
}

interface RemoteProfileRpcRow {
  user_id?: string;
  email?: string;
  full_name?: string | null;
  role?: string | null;
  is_active?: boolean | null;
  token_version?: number | null;
}

async function enrichUserFromProfileRpc(
  client: SupabaseClient,
  baseUser: AuthUser
): Promise<{
  user: AuthUser;
  isActive: boolean;
  tokenVersion: number;
  profileLoaded: boolean;
}> {
  try {
    const { data, error } = await client.rpc('get_my_profile');
    if (error || !data) {
      return {
        user: baseUser,
        isActive: true,
        tokenVersion: baseUser.tokenVersion ?? 1,
        profileLoaded: false,
      };
    }
    const row = Array.isArray(data)
      ? (data[0] as RemoteProfileRpcRow | undefined)
      : (data as RemoteProfileRpcRow | null);
    if (!row || !row.user_id) {
      return {
        user: baseUser,
        isActive: true,
        tokenVersion: baseUser.tokenVersion ?? 1,
        profileLoaded: false,
      };
    }
    const email = (row.email ?? baseUser.email).trim().toLowerCase();
    const role = normalizeUserRole(row.role, email);
    const isActive = row.is_active !== false;
    const tokenVersion =
      typeof row.token_version === 'number' && Number.isFinite(row.token_version)
        ? row.token_version
        : 1;
    const workshopName = (row.full_name ?? '').trim() || baseUser.workshopName;
    return {
      user: {
        ...baseUser,
        email,
        workshopName,
        role,
        isActive,
        tokenVersion,
      },
      isActive,
      tokenVersion,
      profileLoaded: true,
    };
  } catch {
    return {
      user: baseUser,
      isActive: true,
      tokenVersion: baseUser.tokenVersion ?? 1,
      profileLoaded: false,
    };
  }
}

export interface SessionRestoreResult {
  user: AuthUser | null;
  configured: boolean;
  error?: string;
  isNetworkError?: boolean;
  isAuthInvalid?: boolean;
}

export async function getCurrentAuthSession(
  settings?: Partial<CloudSyncSettings> | null
): Promise<SessionRestoreResult> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return { user: null, configured: false };
    }
    const { data, error } = await client.auth.getSession();
    if (error) {
      return {
        user: null,
        configured: true,
        error: translateAuthError(error),
        isNetworkError: isNetworkAuthError(error),
        isAuthInvalid: isAccountInvalidError(error),
      };
    }
    return {
      user: mapSupabaseUser(data.session?.user),
      configured: true,
    };
  } catch (err) {
    return {
      user: null,
      configured: Boolean(getSupabaseClient(settings)),
      error: translateAuthError(
        err instanceof Error ? err.message : 'network error'
      ),
      isNetworkError: isNetworkAuthError(err),
      isAuthInvalid: isAccountInvalidError(err),
    };
  }
}

/**
 * Verifies the active session against Supabase Auth server when online.
 * Distinguishes offline/network issues from revoked, deleted, or disabled accounts
 * so local drafts are never lost when a server rejects an account upon reconnect.
 */
export async function verifyRemoteAccountSession(
  expectedUserId: string,
  settings?: Partial<CloudSyncSettings> | null,
  localTokenVersion?: number
): Promise<{
  status: 'valid' | 'offline' | 'invalid' | 'revoked';
  user?: AuthUser | null;
  isAdminVerified?: boolean;
  reason?: string;
}> {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { status: 'offline' };
    }
    const client = getSupabaseClient(settings);
    if (!client) {
      return { status: 'offline' };
    }
    const { data, error } = await client.auth.getUser();
    if (error) {
      if (isNetworkAuthError(error)) {
        return { status: 'offline' };
      }
      if (isAccountInvalidError(error)) {
        return {
          status: 'invalid',
          reason: translateAuthError(error),
        };
      }
      // Treat unknown transient server error (5xx etc.) conservatively as offline
      const statusCode = (error as { status?: number }).status;
      if (typeof statusCode === 'number' && statusCode >= 500) {
        return { status: 'offline' };
      }
      return {
        status: 'invalid',
        reason: translateAuthError(error),
      };
    }

    const mapped = mapSupabaseUser(data.user);
    if (!mapped) {
      return {
        status: 'invalid',
        reason: 'انتهت صلاحية جلسة الخادم أو تم تسجيل الخروج من جهاز آخر.',
      };
    }
    if (mapped.id !== expectedUserId) {
      return {
        status: 'invalid',
        reason: 'تغيّرت بيانات الحساب النشط على الخادم. يرجى إعادة تسجيل الدخول.',
      };
    }

    // Enforce admin-controlled suspension (is_active) and forced logout (token_version)
    const enriched = await enrichUserFromProfileRpc(client, mapped);
    if (enriched.profileLoaded) {
      const check = isSessionRevokedByAdmin(localTokenVersion, {
        isActive: enriched.isActive,
        tokenVersion: enriched.tokenVersion,
      });
      if (check.revoked) {
        return {
          status: 'revoked',
          reason: check.reason,
        };
      }
    }

    let isAdminVerified = false;
    if (isPrimaryAdminEmail(enriched.user.email)) {
      try {
        const { data: adminFlag, error: adminErr } = await client.rpc('is_admin');
        if (!adminErr) {
          isAdminVerified = adminFlag === true;
        }
      } catch {
        isAdminVerified = false;
      }
    }

    return { status: 'valid', user: enriched.user, isAdminVerified };
  } catch (err) {
    if (isNetworkAuthError(err)) {
      return { status: 'offline' };
    }
    return {
      status: 'invalid',
      reason: translateAuthError(err instanceof Error ? err.message : String(err)),
    };
  }
}

export function subscribeToAuthChanges(
  settings: Partial<CloudSyncSettings> | null | undefined,
  onChange: (user: AuthUser | null, event: string) => void
): () => void {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return () => {};
    }
    const { data } = client.auth.onAuthStateChange(
      (event: string, session: Session | null) => {
        try {
          onChange(mapSupabaseUser(session?.user), event);
        } catch {
          // Never crash auth listener
        }
      }
    );
    return () => {
      try {
        data.subscription.unsubscribe();
      } catch {
        // Ignore unsubscribe error
      }
    };
  } catch {
    return () => {};
  }
}

export interface AuthActionResult {
  ok: boolean;
  user?: AuthUser | null;
  needsEmailConfirmation?: boolean;
  message?: string;
  error?: string;
  errorDetail?: string;
}

export async function signInWithEmail(
  email: string,
  password: string,
  settings?: Partial<CloudSyncSettings> | null
): Promise<AuthActionResult> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return buildMissingConfigResult('signInWithPassword', settings);
    }
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) {
      const errorDetail = formatRawAuthErrorDetail(error);
      const isExpectedUserRejection =
        error.code === 'invalid_credentials' ||
        error.code === 'email_not_confirmed' ||
        error.status === 400;
      if (isExpectedUserRejection) {
        console.warn('[Supabase Auth] signInWithPassword rejected:', errorDetail);
      } else {
        console.error('[Supabase Auth] signInWithPassword error:', errorDetail, {
          code: error.code,
          status: error.status,
          message: error.message,
        });
      }
      return {
        ok: false,
        error: translateAuthError(error),
        errorDetail,
      };
    }
    const mapped = mapSupabaseUser(data.user ?? data.session?.user);
    if (!mapped) {
      return { ok: true, user: null };
    }
    const enriched = await enrichUserFromProfileRpc(client, mapped);
    if (enriched.profileLoaded && !enriched.isActive) {
      await client.auth.signOut().catch(() => {});
      return {
        ok: false,
        error: ACCOUNT_BANNED_MESSAGE,
      };
    }
    return {
      ok: true,
      user: enriched.user,
    };
  } catch (err) {
    const errorDetail = formatRawAuthErrorDetail(err);
    console.error('[Supabase Auth] signInWithPassword exception:', errorDetail, err);
    return {
      ok: false,
      error: translateAuthError(
        err instanceof Error ? err.message : 'network error'
      ),
      errorDetail,
    };
  }
}

export async function signUpWithEmail(
  workshopName: string,
  email: string,
  password: string,
  settings?: Partial<CloudSyncSettings> | null
): Promise<AuthActionResult> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return buildMissingConfigResult('signUp', settings);
    }
    const redirectTo =
      typeof window !== 'undefined' ? window.location.origin : undefined;
    const { data, error } = await client.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          workshop_name: workshopName.trim(),
          full_name: workshopName.trim(),
        },
      },
    });

    if (error) {
      const errorDetail = formatRawAuthErrorDetail(error);
      console.error('[Supabase Auth] signUp error:', errorDetail, {
        code: error.code,
        status: error.status,
        message: error.message,
      });
      return {
        ok: false,
        error: translateAuthError(error),
        errorDetail,
      };
    }

    // Supabase returns a user with empty identities array when email is already registered (anti-enumeration mode)
    if (
      data.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      return {
        ok: false,
        error:
          'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.',
      };
    }

    if (data.session?.user) {
      return {
        ok: true,
        user: mapSupabaseUser(data.session.user),
        needsEmailConfirmation: false,
      };
    }

    return {
      ok: true,
      user: null,
      needsEmailConfirmation: true,
      message:
        'تم إنشاء الحساب بنجاح! أرسلنا رابط تفعيل إلى بريدك الإلكتروني — يرجى فتح البريد والضغط على الرابط ثم تسجيل الدخول.',
    };
  } catch (err) {
    const errorDetail = formatRawAuthErrorDetail(err);
    console.error('[Supabase Auth] signUp exception:', errorDetail, err);
    return {
      ok: false,
      error: translateAuthError(
        err instanceof Error ? err.message : 'network error'
      ),
      errorDetail,
    };
  }
}

export async function sendPasswordResetEmail(
  email: string,
  settings?: Partial<CloudSyncSettings> | null
): Promise<AuthActionResult> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return buildMissingConfigResult('resetPasswordForEmail', settings);
    }
    const redirectTo =
      typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await client.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      {
        redirectTo,
      }
    );
    if (error) {
      const errorDetail = formatRawAuthErrorDetail(error);
      console.error('[Supabase Auth] resetPasswordForEmail error:', errorDetail, {
        code: error.code,
        status: error.status,
        message: error.message,
      });
      return {
        ok: false,
        error: translateAuthError(error),
        errorDetail,
      };
    }
    return {
      ok: true,
      message:
        'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني. يرجى مراجعة البريد الوارد (أو مجلد الرسائل غير المرغوب فيها).',
    };
  } catch (err) {
    const errorDetail = formatRawAuthErrorDetail(err);
    console.error('[Supabase Auth] resetPasswordForEmail exception:', errorDetail, err);
    return {
      ok: false,
      error: translateAuthError(
        err instanceof Error ? err.message : 'network error'
      ),
      errorDetail,
    };
  }
}

export async function signOutCurrentUser(
  settings?: Partial<CloudSyncSettings> | null
): Promise<{ ok: boolean; error?: string }> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return { ok: true };
    }
    const { error } = await client.auth.signOut();
    if (error) {
      return { ok: false, error: translateAuthError(error) };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: translateAuthError(
        err instanceof Error ? err.message : 'network error'
      ),
    };
  }
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export async function testSupabaseConnection(
  settings: CloudSyncSettings
): Promise<ConnectionTestResult> {
  try {
    const { url, anonKey } = getEffectiveSupabaseCredentials(settings);
    if (!url || !anonKey) {
      return {
        ok: false,
        message: 'يرجى إدخال رابط Supabase URL ومفتاح Anon Key أولاً.',
      };
    }

    if (!isValidHttpUrl(url)) {
      return {
        ok: false,
        message: 'صيغة رابط Supabase URL غير صالحة (يجب أن يبدأ بـ https://).',
      };
    }

    const client = getSupabaseClient(settings);
    if (!client) {
      return {
        ok: false,
        message: 'تعذرت تهيئة عميل Supabase. تحقق من صحة الرابط والمفتاح.',
      };
    }

    const { data: sessionData } = await client.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (!userId) {
      return {
        ok: false,
        message: 'يرجى تسجيل الدخول بحسابك أولاً لاختبار الجداول المحمية.',
      };
    }

    const { error: cfgErr } = await client
      .from('workshop_configs')
      .select('user_id')
      .eq('user_id', userId)
      .limit(1);

    if (cfgErr) {
      if (isMissingTableOrColumnError(cfgErr)) {
        return {
          ok: false,
          message:
            'تم الاتصال بالسيرفر، لكن جداول الخصوصية الجديدة (user_id + RLS) غير منشأة بعد. انسخ كود supabase_schema.sql المحدّث ونفّذه في SQL Editor.',
        };
      }
      return {
        ok: false,
        message: `تعذر الاتصال بجدول الإعدادات: ${cfgErr.message}`,
      };
    }

    const { error: projErr } = await client
      .from('workshop_projects')
      .select('id')
      .eq('user_id', userId)
      .limit(1);

    if (projErr) {
      if (isMissingTableOrColumnError(projErr)) {
        return {
          ok: false,
          message:
            'جدول المشاريع المحدّث (user_id + RLS) غير موجود بعد. انسخ كود supabase_schema.sql ونفّذه في SQL Editor.',
        };
      }
      return {
        ok: false,
        message: `تعذر الوصول لجدول المشاريع: ${projErr.message}`,
      };
    }

    return {
      ok: true,
      message:
        'تم الاتصال بقاعدة البيانات السحابية المحمية بنجاح! بيانات حسابك جاهزة للمزامنة الخاصة.',
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'خطأ غير متوقع في الشبكة';
    return {
      ok: false,
      message: `فشل الاتصال بالسحابة: ${detail}`,
    };
  }
}

export interface FetchOffcutsResult {
  ok: boolean;
  rows?: RemoteOffcutRow[];
  activeCount?: number;
  isMissingTable?: boolean;
  isNetworkError?: boolean;
  authInvalid?: boolean;
  error?: string;
}

/**
 * Queries the authenticated user's aluminum offcuts directly from Supabase.
 * Used on startup and reconciliation so empty DB state clears stale local caches.
 */
export async function fetchUserOffcutsFromSupabase(
  userId: string,
  settings?: Partial<CloudSyncSettings> | null
): Promise<FetchOffcutsResult> {
  try {
    if (!userId) {
      return { ok: false, error: 'يجب تسجيل الدخول أولاً.' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, isNetworkError: true };
    }
    const client = getSupabaseClient(settings);
    if (!client) {
      return { ok: false, isNetworkError: true };
    }
    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    if (sessionErr) {
      return {
        ok: false,
        isNetworkError: isNetworkAuthError(sessionErr),
        authInvalid: !isNetworkAuthError(sessionErr),
      };
    }
    if (!sessionData.session?.user?.id || sessionData.session.user.id !== userId) {
      return { ok: false, authInvalid: true };
    }

    const { data, error } = await client
      .from('aluminum_offcuts')
      .select(
        'id, user_id, profile_key, color_id, length_cm, qty, note, payload, updated_at, deleted'
      )
      .eq('user_id', userId);

    if (error) {
      if (isMissingTableOrColumnError(error)) {
        return {
          ok: false,
          isMissingTable: true,
          error:
            'جدول مخزون الفضلات (aluminum_offcuts) غير منشأ بعد في Supabase — الفضلات محفوظة محلياً.',
        };
      }
      if (isNetworkAuthError(error)) {
        return { ok: false, isNetworkError: true, error: error.message };
      }
      if (isAccountInvalidError(error)) {
        return { ok: false, authInvalid: true, error: error.message };
      }
      return { ok: false, error: error.message };
    }

    const rows = (data ?? []) as RemoteOffcutRow[];
    const activeCount = rows.filter(
      (r) => !r.deleted && Number(r.payload?.lengthCm ?? r.length_cm ?? 0) > 0
    ).length;

    return { ok: true, rows, activeCount };
  } catch (err) {
    return {
      ok: false,
      isNetworkError: isNetworkAuthError(err),
      error: err instanceof Error ? err.message : 'فشل جلب مخزون الفضلات.',
    };
  }
}

export interface SyncExecutionResult {
  ok: boolean;
  mergedData?: AppData;
  configUpdatedAt?: string;
  syncedAt?: string;
  pushedCount?: number;
  offcutsSynced?: boolean;
  offcutsClearedFromRemote?: boolean;
  offcutsSyncWarning?: string;
  error?: string;
  isNetworkError?: boolean;
  authInvalid?: boolean;
}

export async function syncWithSupabase(params: {
  userId: string;
  settings: CloudSyncSettings;
  localData: AppData;
  localConfigUpdatedAt: string;
  deletedProjectIds: string[];
  deletedOffcutIds?: string[];
  pendingOffcutIds?: string[];
}): Promise<SyncExecutionResult> {
  try {
    const {
      userId,
      settings,
      localData,
      localConfigUpdatedAt,
      deletedProjectIds,
      deletedOffcutIds = [],
      pendingOffcutIds = [],
    } = params;

    if (!userId) {
      return { ok: false, error: 'يجب تسجيل الدخول أولاً للمزامنة السحابية.' };
    }

    const { url, anonKey } = getEffectiveSupabaseCredentials(settings);

    if (!url || !anonKey) {
      return { ok: false, error: 'بيانات الربط السحابي غير مكتملة.' };
    }

    if (!isValidHttpUrl(url)) {
      return {
        ok: false,
        error: 'صيغة رابط Supabase URL غير صالحة (يجب أن يبدأ بـ https://).',
      };
    }

    const client = getSupabaseClient(settings);
    if (!client) {
      return { ok: false, error: 'تعذرت تهيئة الاتصال بـ Supabase.' };
    }

    // Verify active authenticated session matches userId before querying or writing
    const { data: sessionData, error: sessionErr } =
      await client.auth.getSession();
    if (sessionErr) {
      if (isNetworkAuthError(sessionErr)) {
        return {
          ok: false,
          isNetworkError: true,
          error: 'تعذر الوصول للخادم حالياً — التغييرات محفوظة محلياً.',
        };
      }
      return {
        ok: false,
        authInvalid: true,
        error: 'انتهت جلسة تسجيل الدخول. مسوداتك المحلية محفوظة بأمان.',
      };
    }
    if (!sessionData.session?.user?.id) {
      return {
        ok: false,
        authInvalid: true,
        error: 'انتهت جلسة الخادم أو تم تعطيل الحساب. مسوداتك المحلية محفوظة بأمان.',
      };
    }
    if (sessionData.session.user.id !== userId) {
      return {
        ok: false,
        authInvalid: true,
        error: 'تعارض في هوية المستخدم المسجّل. أعد تسجيل الدخول لحماية بياناتك.',
      };
    }

    const nowIso = new Date().toISOString();

    // 1. Fetch remote config scoped strictly by user_id
    const { data: remoteCfgRow, error: fetchCfgErr } = await client
      .from('workshop_configs')
      .select('user_id, config, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (fetchCfgErr) {
      if (isNetworkAuthError(fetchCfgErr)) {
        return {
          ok: false,
          isNetworkError: true,
          error: 'انقطع الاتصال أثناء المزامنة — تم الاحتفاظ بجميع التغييرات محلياً.',
        };
      }
      if (isAccountInvalidError(fetchCfgErr)) {
        return {
          ok: false,
          authInvalid: true,
          error: 'تم رفض الجلسة من الخادم أو تغيّرت صلاحية الحساب.',
        };
      }
      if (isMissingTableOrColumnError(fetchCfgErr)) {
        return {
          ok: false,
          error:
            'جداول الخصوصية المحدّثة (user_id + RLS) غير منشأة في Supabase بعد. نفّذ كود supabase_schema.sql أولاً.',
        };
      }
      return { ok: false, error: fetchCfgErr.message };
    }

    let finalConfig: AppConfig = localData.config;
    let finalConfigUpdatedAt = localConfigUpdatedAt;

    const localCfgMs = Date.parse(localConfigUpdatedAt) || 0;
    const remoteCfgMs = remoteCfgRow?.updated_at
      ? Date.parse(remoteCfgRow.updated_at) || 0
      : 0;

    if (!remoteCfgRow || localCfgMs >= remoteCfgMs) {
      const { error: upsertCfgErr } = await client
        .from('workshop_configs')
        .upsert(
          {
            user_id: userId,
            config: localData.config,
            updated_at: localConfigUpdatedAt || nowIso,
          },
          { onConflict: 'user_id' }
        );
      if (upsertCfgErr) {
        if (isNetworkAuthError(upsertCfgErr)) {
          return {
            ok: false,
            isNetworkError: true,
            error: 'انقطع الاتصال أثناء حفظ الإعدادات — تم الاحتفاظ بجميع التغييرات محلياً.',
          };
        }
        if (isAccountInvalidError(upsertCfgErr)) {
          return {
            ok: false,
            authInvalid: true,
            error: 'تم رفض الجلسة من الخادم أو تغيّرت صلاحية الحساب.',
          };
        }
        return { ok: false, error: upsertCfgErr.message };
      }
    } else if (remoteCfgRow.config) {
      finalConfig = mergeConfig(remoteCfgRow.config as Partial<AppConfig>);
      finalConfigUpdatedAt = remoteCfgRow.updated_at;
    }

    // 2. Fetch remote projects scoped strictly by user_id
    const { data: remoteRowsRaw, error: fetchProjErr } = await client
      .from('workshop_projects')
      .select('id, user_id, name, customer_name, payload, updated_at, deleted')
      .eq('user_id', userId);

    if (fetchProjErr) {
      if (isNetworkAuthError(fetchProjErr)) {
        return {
          ok: false,
          isNetworkError: true,
          error: 'انقطع الاتصال أثناء جلب المشاريع — تم الاحتفاظ بجميع التغييرات محلياً.',
        };
      }
      if (isAccountInvalidError(fetchProjErr)) {
        return {
          ok: false,
          authInvalid: true,
          error: 'تم رفض الجلسة من الخادم أو تغيّرت صلاحية الحساب.',
        };
      }
      if (isMissingTableOrColumnError(fetchProjErr)) {
        return {
          ok: false,
          error:
            'جدول المشاريع المحدّث (user_id + RLS) غير منشأ في Supabase بعد. نفّذ كود supabase_schema.sql أولاً.',
        };
      }
      return { ok: false, error: fetchProjErr.message };
    }

    const remoteRows = (remoteRowsRaw ?? []) as RemoteProjectRow[];
    const { mergedProjects, toUpload, tombstonesToPush } =
      mergeProjectsByTimestamp(
        localData.projects,
        remoteRows,
        deletedProjectIds
      );

    // 3. Push newer local projects scoped strictly by user_id
    if (toUpload.length > 0) {
      const rows = toUpload.map((proj) => ({
        id: proj.id,
        user_id: userId,
        name: proj.name,
        customer_name: proj.customerName ?? '',
        payload: proj,
        updated_at: proj.updatedAt || nowIso,
        deleted: false,
      }));
      const { error: upsertProjErr } = await client
        .from('workshop_projects')
        .upsert(rows, { onConflict: 'user_id,id' });
      if (upsertProjErr) {
        if (isNetworkAuthError(upsertProjErr)) {
          return {
            ok: false,
            isNetworkError: true,
            error: 'انقطع الاتصال أثناء رفع المشاريع — تم الاحتفاظ بجميع التغييرات محلياً.',
          };
        }
        if (isAccountInvalidError(upsertProjErr)) {
          return {
            ok: false,
            authInvalid: true,
            error: 'تم رفض الجلسة من الخادم أو تغيّرت صلاحية الحساب.',
          };
        }
        return { ok: false, error: upsertProjErr.message };
      }
    }

    // 4. Push deletion tombstones scoped strictly by user_id
    if (tombstonesToPush.length > 0) {
      const tombstoneRows = tombstonesToPush.map((id) => ({
        id,
        user_id: userId,
        name: '(محذوف)',
        customer_name: '',
        payload: {},
        updated_at: nowIso,
        deleted: true,
      }));
      const { error: delErr } = await client
        .from('workshop_projects')
        .upsert(tombstoneRows, { onConflict: 'user_id,id' });
      if (delErr) {
        if (isNetworkAuthError(delErr)) {
          return {
            ok: false,
            isNetworkError: true,
            error: 'انقطع الاتصال أثناء مزامنة المحذوفات — تم الاحتفاظ بجميع التغييرات محلياً.',
          };
        }
        if (isAccountInvalidError(delErr)) {
          return {
            ok: false,
            authInvalid: true,
            error: 'تم رفض الجلسة من الخادم أو تغيّرت صلاحية الحساب.',
          };
        }
        return { ok: false, error: delErr.message };
      }
    }

    // 5. Sync aluminum offcuts scoped strictly by user_id (Supabase is authoritative source of truth)
    let mergedOffcuts = Array.isArray(localData.offcuts) ? localData.offcuts : [];
    let offcutsSynced = false;
    let offcutsClearedFromRemote = false;
    let offcutsPushedCount = 0;
    let offcutsSyncWarning: string | undefined;

    const { data: remoteOffcutsRaw, error: fetchOffcutsErr } = await client
      .from('aluminum_offcuts')
      .select(
        'id, user_id, profile_key, color_id, length_cm, qty, note, payload, updated_at, deleted'
      )
      .eq('user_id', userId);

    if (fetchOffcutsErr) {
      if (isMissingTableOrColumnError(fetchOffcutsErr)) {
        offcutsSyncWarning =
          'جدول مخزون الفضلات (aluminum_offcuts) غير منشأ بعد في Supabase — الفضلات محفوظة محلياً.';
      } else if (isNetworkAuthError(fetchOffcutsErr)) {
        offcutsSyncWarning = 'تعذرت مزامنة الفضلات مؤقتاً — محفوظة محلياً.';
      } else if (!isAccountInvalidError(fetchOffcutsErr)) {
        offcutsSyncWarning = fetchOffcutsErr.message;
      }
    } else {
      const remoteOffcuts = (remoteOffcutsRaw ?? []) as RemoteOffcutRow[];
      const mergeRes = mergeOffcutsByTimestamp(
        mergedOffcuts,
        remoteOffcuts,
        deletedOffcutIds,
        {
          pendingUpsertIds: pendingOffcutIds,
          authoritativeRemote: true,
        }
      );
      mergedOffcuts = mergeRes.mergedOffcuts;
      offcutsClearedFromRemote = mergeRes.clearedLocalBecauseRemoteEmpty;

      let uploadOk = true;

      if (mergeRes.toUpload.length > 0) {
        const rows = mergeRes.toUpload.map((item) => ({
          id: item.id,
          user_id: userId,
          profile_key: item.profile,
          color_id: item.colorId ?? '',
          length_cm: item.lengthCm,
          qty: Math.max(1, Math.floor(item.qty)),
          note: item.note ?? '',
          payload: item,
          updated_at: item.updatedAt || nowIso,
          deleted: false,
        }));
        const { error: upsertOffcutsErr } = await client
          .from('aluminum_offcuts')
          .upsert(rows, { onConflict: 'user_id,id' });
        if (upsertOffcutsErr) {
          uploadOk = false;
          offcutsSyncWarning = upsertOffcutsErr.message;
        } else {
          offcutsPushedCount += rows.length;
        }
      }

      if (uploadOk && mergeRes.tombstonesToPush.length > 0) {
        const tombstoneRows = mergeRes.tombstonesToPush.map((id) => ({
          id,
          user_id: userId,
          profile_key: 'janb',
          color_id: '',
          length_cm: 1,
          qty: 1,
          note: '',
          payload: {},
          updated_at: nowIso,
          deleted: true,
        }));
        const { error: delOffcutErr } = await client
          .from('aluminum_offcuts')
          .upsert(tombstoneRows, { onConflict: 'user_id,id' });
        if (delOffcutErr) {
          uploadOk = false;
          offcutsSyncWarning = delOffcutErr.message;
        } else {
          offcutsPushedCount += tombstoneRows.length;
        }
      }

      offcutsSynced = uploadOk;
    }

    const activeProjectId =
      localData.activeProjectId &&
      mergedProjects.some((p) => p.id === localData.activeProjectId)
        ? localData.activeProjectId
        : mergedProjects[0]?.id ?? null;

    return {
      ok: true,
      mergedData: {
        version: 1,
        config: finalConfig,
        projects: mergedProjects,
        activeProjectId,
        offcuts: mergedOffcuts,
      },
      configUpdatedAt: finalConfigUpdatedAt,
      syncedAt: nowIso,
      pushedCount:
        toUpload.length + tombstonesToPush.length + offcutsPushedCount,
      offcutsSynced,
      offcutsClearedFromRemote,
      offcutsSyncWarning,
    };
  } catch (err) {
    return {
      ok: false,
      isNetworkError: isNetworkAuthError(err),
      authInvalid: isAccountInvalidError(err),
      error: err instanceof Error ? err.message : 'فشلت المزامنة مع السحابة.',
    };
  }
}
