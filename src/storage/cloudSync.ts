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
  mergeProjectsByTimestamp,
  resolveEffectiveCredentials,
  sanitizeCredentialValue,
  type RemoteProjectRow,
} from './syncLogic';

const LS_SUPABASE_CONN_KEY = 'alu_workshop_supabase_conn_v1';

export const SUPABASE_SCHEMA_SQL = `-- ============================================================================
-- منظومة ورشة الألمنيوم والمطابخ — Supabase Auth + Strict RLS Schema
-- انسخ هذا الكود بالكامل والصقه في Supabase SQL Editor ثم اضغط Run
-- ============================================================================
-- ملاحظة للترقية من نسخة قديمة (تستخدم workspace_key):
-- إذا كنت أنشأت الجداول سابقاً بدون عمود user_id، احذف الجدولين القديمين أولاً
-- (drop table if exists public.workshop_projects; drop table if exists public.workshop_configs;)
-- ثم شغّل هذا السكربت بالكامل.

-- 1. جدول إعدادات الورشة لكل مستخدم (معادلات الخصم، الإكسسوارات، الأوزان، بيانات الفاتورة)
create table if not exists public.workshop_configs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. جدول المشاريع لكل مستخدم (يشمل القطع، المطبخ، الأكورديون، الدفعات، والتخصيصات)
create table if not exists public.workshop_projects (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  customer_name text default '',
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (user_id, id)
);

-- فهرس لتسريع جلب مشاريع المستخدم مرتبة حسب آخر تعديل
create index if not exists idx_workshop_projects_user_updated
  on public.workshop_projects (user_id, updated_at desc);

-- 3. تفعيل الحماية الصارمة على مستوى الصفوف (Row Level Security)
alter table public.workshop_configs enable row level security;
alter table public.workshop_projects enable row level security;

-- إزالة أي سياسات قديمة مفتوحة للعامة (anon) لضمان عدم وصول أي مستخدم غير مسجل
drop policy if exists "Allow anon workspace configs access" on public.workshop_configs;
drop policy if exists "Allow anon workspace projects access" on public.workshop_projects;

-- 4. سياسات الخصوصية الصارمة لجدول الإعدادات (فقط للمستخدم المسجّل ولبياناته حصراً)
drop policy if exists "Users can select own workshop config" on public.workshop_configs;
create policy "Users can select own workshop config"
  on public.workshop_configs
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own workshop config" on public.workshop_configs;
create policy "Users can insert own workshop config"
  on public.workshop_configs
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own workshop config" on public.workshop_configs;
create policy "Users can update own workshop config"
  on public.workshop_configs
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own workshop config" on public.workshop_configs;
create policy "Users can delete own workshop config"
  on public.workshop_configs
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. سياسات الخصوصية الصارمة لجدول المشاريع (فقط للمستخدم المسجّل ولمشاريعه حصراً)
drop policy if exists "Users can select own workshop projects" on public.workshop_projects;
create policy "Users can select own workshop projects"
  on public.workshop_projects
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own workshop projects" on public.workshop_projects;
create policy "Users can insert own workshop projects"
  on public.workshop_projects
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own workshop projects" on public.workshop_projects;
create policy "Users can update own workshop projects"
  on public.workshop_projects
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own workshop projects" on public.workshop_projects;
create policy "Users can delete own workshop projects"
  on public.workshop_projects
  for delete
  to authenticated
  using (auth.uid() = user_id);`;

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
  return {
    id: user.id,
    email: user.email ?? '',
    workshopName: rawName.trim(),
  };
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
  settings?: Partial<CloudSyncSettings> | null
): Promise<{
  status: 'valid' | 'offline' | 'invalid';
  user?: AuthUser | null;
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
    return { status: 'valid', user: mapped };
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
      email: email.trim(),
      password,
    });
    if (error) {
      const errorDetail = formatRawAuthErrorDetail(error);
      console.error('[Supabase Auth] signInWithPassword error:', errorDetail, {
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
      user: mapSupabaseUser(data.user ?? data.session?.user),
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
      email: email.trim(),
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
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });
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

export interface SyncExecutionResult {
  ok: boolean;
  mergedData?: AppData;
  configUpdatedAt?: string;
  syncedAt?: string;
  pushedCount?: number;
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
}): Promise<SyncExecutionResult> {
  try {
    const {
      userId,
      settings,
      localData,
      localConfigUpdatedAt,
      deletedProjectIds,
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
      },
      configUpdatedAt: finalConfigUpdatedAt,
      syncedAt: nowIso,
      pushedCount: toUpload.length + tombstonesToPush.length,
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
