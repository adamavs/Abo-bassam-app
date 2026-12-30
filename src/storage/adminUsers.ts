import { createClient } from '@supabase/supabase-js';
import type {
  AdminUserRecord,
  CloudSyncSettings,
  UserRole,
} from '../types';
import { translateAuthError } from './authLogic';
import {
  getEffectiveSupabaseCredentials,
  getSupabaseClient,
  isValidHttpUrl,
  sendPasswordResetEmail,
} from './cloudSync';
import { broadcastKickUser, sendPresenceHeartbeat } from './realtimePresence';
import {
  normalizeUserRole,
  validateAdminCreateUserForm,
  validateAdminEditUserForm,
} from './userAdminLogic';

export { sendPresenceHeartbeat as heartbeatUserPresence };

interface RawProfileRow {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string | null;
  is_active: boolean | null;
  is_online?: boolean | null;
  last_seen?: string | null;
  token_version: number | null;
  last_sign_in_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export function mapProfileRowToAdminRecord(row: RawProfileRow): AdminUserRecord {
  const email = (row.email ?? '').trim().toLowerCase();
  return {
    id: row.user_id,
    email,
    fullName: (row.full_name ?? '').trim(),
    role: normalizeUserRole(row.role, email),
    isActive: row.is_active !== false,
    isOnline: row.is_online === true,
    lastSeen: row.last_seen ?? null,
    tokenVersion:
      typeof row.token_version === 'number' && Number.isFinite(row.token_version)
        ? row.token_version
        : 1,
    lastSignInAt: row.last_sign_in_at ?? null,
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

function isMissingProfileSchemaError(
  err: { message?: string; code?: string } | null | undefined
): boolean {
  if (!err) return false;
  const code = (err.code ?? '').toUpperCase();
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    msg.includes('user_access_control') ||
    msg.includes('user_profiles') ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

export interface ServerAdminCheckResult {
  ok: boolean;
  isAdmin: boolean;
  missingSchema?: boolean;
  error?: string;
}

/**
 * Verifies admin privilege strictly against the Supabase server RPC `public.is_admin()`.
 * Never trusts client-side localStorage values.
 */
export async function checkIsServerAdmin(
  settings?: Partial<CloudSyncSettings> | null
): Promise<ServerAdminCheckResult> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return { ok: false, isAdmin: false, error: 'عميل Supabase غير مهيأ.' };
    }
    const { data, error } = await client.rpc('is_admin');
    if (error) {
      if (isMissingProfileSchemaError(error)) {
        return { ok: false, isAdmin: false, missingSchema: true, error: error.message };
      }
      return { ok: false, isAdmin: false, error: error.message };
    }
    return { ok: true, isAdmin: data === true };
  } catch (err) {
    return {
      ok: false,
      isAdmin: false,
      error: err instanceof Error ? err.message : 'تعذر التحقق من صلاحية المدير.',
    };
  }
}

export interface MyProfileResult {
  status: 'ok' | 'missing_schema' | 'error';
  profile?: AdminUserRecord;
  error?: string;
}

export async function fetchMyProfile(
  settings?: Partial<CloudSyncSettings> | null
): Promise<MyProfileResult> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return { status: 'error', error: 'عميل Supabase غير مهيأ.' };
    }
    const { data, error } = await client.rpc('get_my_profile');
    if (error) {
      if (isMissingProfileSchemaError(error)) {
        return { status: 'missing_schema' };
      }
      return { status: 'error', error: error.message };
    }
    const row = Array.isArray(data)
      ? (data[0] as RawProfileRow | undefined)
      : (data as RawProfileRow | null);
    if (!row || !row.user_id) {
      return { status: 'missing_schema' };
    }
    return { status: 'ok', profile: mapProfileRowToAdminRecord(row) };
  } catch (err) {
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'تعذر قراءة ملف المستخدم.',
    };
  }
}

export interface AdminListResult {
  ok: boolean;
  users: AdminUserRecord[];
  missingSchema?: boolean;
  error?: string;
}

export async function adminListUsers(
  settings?: Partial<CloudSyncSettings> | null
): Promise<AdminListResult> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return {
        ok: false,
        users: [],
        error: 'تعذر الاتصال بخدمة الحسابات حالياً.',
      };
    }
    const { data, error } = await client.rpc('admin_list_users');
    if (error) {
      if (isMissingProfileSchemaError(error)) {
        return {
          ok: false,
          users: [],
          missingSchema: true,
          error:
            'جداول وصلاحيات إدارة المستخدمين غير منشأة في Supabase بعد. انسخ سكربت supabase_schema.sql المحدّث وشغّله في SQL Editor.',
        };
      }
      return {
        ok: false,
        users: [],
        error: error.message.includes('Admin access required')
          ? 'هذه العملية مخصصة لحساب المدير الرئيسي (Admin) فقط.'
          : error.message,
      };
    }
    const rows = Array.isArray(data) ? (data as RawProfileRow[]) : [];
    return {
      ok: true,
      users: rows.map(mapProfileRowToAdminRecord),
    };
  } catch (err) {
    return {
      ok: false,
      users: [],
      error: err instanceof Error ? err.message : 'تعذر جلب قائمة المستخدمين.',
    };
  }
}

export interface AdminMutationResult {
  ok: boolean;
  message?: string;
  error?: string;
  missingSchema?: boolean;
  nextTokenVersion?: number;
}

/**
 * Creates a new Supabase Auth user using an isolated, non-persisting auth client
 * so the active admin session is never replaced, then registers role/name via RPC.
 * Never embeds any service_role key in the browser.
 */
export async function adminCreateUser(
  params: {
    fullName: string;
    email: string;
    initialPassword: string;
    role: UserRole;
  },
  settings?: Partial<CloudSyncSettings> | null
): Promise<AdminMutationResult> {
  const validationError = validateAdminCreateUserForm(
    params.fullName,
    params.email,
    params.initialPassword,
    params.role
  );
  if (validationError) {
    return { ok: false, error: validationError };
  }

  try {
    const creds = getEffectiveSupabaseCredentials(settings);
    if (!creds.url || !creds.anonKey || !isValidHttpUrl(creds.url)) {
      return {
        ok: false,
        error: 'إعدادات الاتصال بـ Supabase غير مكتملة.',
      };
    }

    const adminClient = getSupabaseClient(settings);
    if (!adminClient) {
      return { ok: false, error: 'تعذر الوصول لجلسة المدير.' };
    }

    // Isolated client with persistSession: false prevents replacing the admin's active session
    const isolatedClient = createClient(creds.url, creds.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const cleanEmail = params.email.trim().toLowerCase();
    const cleanName = params.fullName.trim();
    const redirectTo =
      typeof window !== 'undefined' ? window.location.origin : undefined;

    const { data, error } = await isolatedClient.auth.signUp({
      email: cleanEmail,
      password: params.initialPassword,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          workshop_name: cleanName,
          full_name: cleanName,
        },
      },
    });

    if (error) {
      return { ok: false, error: translateAuthError(error) };
    }

    if (
      !data.user ||
      (Array.isArray(data.user.identities) && data.user.identities.length === 0)
    ) {
      return {
        ok: false,
        error: 'هذا البريد الإلكتروني مسجل مسبقاً في النظام.',
      };
    }

    const { error: rpcErr } = await adminClient.rpc(
      'admin_sync_new_user_profile',
      {
        p_target_user_id: data.user.id,
        p_email: cleanEmail,
        p_full_name: cleanName,
        p_role: params.role,
      }
    );

    if (rpcErr) {
      if (isMissingProfileSchemaError(rpcErr)) {
        return {
          ok: false,
          missingSchema: true,
          error:
            'تم تسجيل الحساب، لكن جدول user_access_control غير منشأ بعد. يرجى تشغيل supabase_schema.sql المحدّث.',
        };
      }
      return { ok: false, error: rpcErr.message };
    }

    return {
      ok: true,
      message: data.session
        ? `تم إنشاء حساب «${cleanName}» وتفعيله بنجاح.`
        : `تم إنشاء حساب «${cleanName}» وإرسال رابط التفعيل لبريده الإلكتروني.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر إنشاء المستخدم الجديد.',
    };
  }
}

export async function adminUpdateUserProfile(
  targetUserId: string,
  fullName: string,
  role: UserRole,
  settings?: Partial<CloudSyncSettings> | null
): Promise<AdminMutationResult> {
  const validationError = validateAdminEditUserForm(fullName, role);
  if (validationError) {
    return { ok: false, error: validationError };
  }

  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return { ok: false, error: 'تعذر الاتصال بخدمة الحسابات.' };
    }
    const { error } = await client.rpc('admin_update_user_profile', {
      p_target_user_id: targetUserId,
      p_full_name: fullName.trim(),
      p_role: role,
    });
    if (error) {
      if (isMissingProfileSchemaError(error)) {
        return {
          ok: false,
          missingSchema: true,
          error: 'يرجى تشغيل سكربت supabase_schema.sql المحدّث أولاً.',
        };
      }
      return { ok: false, error: translateAdminRpcError(error.message) };
    }
    return { ok: true, message: 'تم تحديث بيانات المستخدم بنجاح.' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر تحديث بيانات المستخدم.',
    };
  }
}

export async function adminSetUserActive(
  targetUserId: string,
  isActive: boolean,
  settings?: Partial<CloudSyncSettings> | null
): Promise<AdminMutationResult> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return { ok: false, error: 'تعذر الاتصال بخدمة الحسابات.' };
    }
    const { error } = await client.rpc('admin_set_user_active', {
      p_target_user_id: targetUserId,
      p_is_active: isActive,
    });
    if (error) {
      if (isMissingProfileSchemaError(error)) {
        return {
          ok: false,
          missingSchema: true,
          error: 'يرجى تشغيل سكربت supabase_schema.sql المحدّث أولاً.',
        };
      }
      return { ok: false, error: translateAdminRpcError(error.message) };
    }
    if (!isActive) {
      await broadcastKickUser(targetUserId, settings);
    }
    return {
      ok: true,
      message: isActive
        ? 'تم إعادة تفعيل الحساب بنجاح.'
        : 'تم إيقاف وطرد المستخدم وإرسال إشارة الخروج الفوري.',
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر تغيير حالة الحساب.',
    };
  }
}

export async function adminRevokeUserSessions(
  targetUserId: string,
  settings?: Partial<CloudSyncSettings> | null
): Promise<AdminMutationResult> {
  try {
    const client = getSupabaseClient(settings);
    if (!client) {
      return { ok: false, error: 'تعذر الاتصال بخدمة الحسابات.' };
    }
    const { data, error } = await client.rpc('admin_revoke_user_sessions', {
      p_target_user_id: targetUserId,
    });
    if (error) {
      if (isMissingProfileSchemaError(error)) {
        return {
          ok: false,
          missingSchema: true,
          error: 'يرجى تشغيل سكربت supabase_schema.sql المحدّث أولاً.',
        };
      }
      return { ok: false, error: translateAdminRpcError(error.message) };
    }
    await broadcastKickUser(targetUserId, settings);
    return {
      ok: true,
      nextTokenVersion: typeof data === 'number' ? data : undefined,
      message:
        'تم تسجيل خروج المستخدم إجبارياً وإرسال إشارة الخروج الفوري مع بقاء مسوداته المحلية محفوظة.',
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر إبطال جلسة المستخدم.',
    };
  }
}

export async function adminSendPasswordReset(
  email: string,
  settings?: Partial<CloudSyncSettings> | null
): Promise<AdminMutationResult> {
  const res = await sendPasswordResetEmail(email, settings);
  if (!res.ok) {
    return { ok: false, error: res.error ?? 'تعذر إرسال رابط إعادة تعيين كلمة المرور.' };
  }
  return {
    ok: true,
    message:
      'تم إرسال رابط آمن لإعادة تعيين كلمة المرور إلى بريد المستخدم دون تخزين أو عرض أي كلمة مرور نصية.',
  };
}

function translateAdminRpcError(message: string): string {
  const lower = (message || '').toLowerCase();
  if (lower.includes('primary admin')) {
    return 'لا يمكن إيقاف أو حذف أو تنزيل رتبة الحساب الرئيسي للنظام.';
  }
  if (lower.includes('last active admin')) {
    return 'لا يمكن إيقاف أو حذف أو تنزيل رتبة آخر حساب مدير (Admin) نشط في النظام.';
  }
  if (lower.includes('cannot suspend your own')) {
    return 'لا يمكنك إيقاف حسابك الشخصي أثناء تسجيل الدخول.';
  }
  if (lower.includes('admin access required')) {
    return 'هذه الصلاحية متاحة لحساب المدير الرئيسي (Admin) فقط.';
  }
  if (lower.includes('user profile not found')) {
    return 'لم يتم العثور على ملف هذا المستخدم.';
  }
  return message || 'تعذر تنفيذ العملية الإدارية.';
}
