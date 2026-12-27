import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppConfig, AppData, CloudSyncSettings } from '../types';
import { mergeConfig } from '../utils/storage';
import {
  mergeProjectsByTimestamp,
  resolveEffectiveCredentials,
  type RemoteProjectRow,
} from './syncLogic';

export const SUPABASE_SCHEMA_SQL = `-- ============================================================================
-- منظومة ورشة الألمنيوم والمطابخ — Supabase Cloud Sync Schema
-- انسخ هذا الكود بالكامل والصقه في Supabase SQL Editor ثم اضغط Run
-- ============================================================================

-- 1. جدول إعدادات الورشة (معادلات الخصم، الإكسسوارات، الأوزان، بيانات الفاتورة)
create table if not exists public.workshop_configs (
  workspace_key text primary key,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. جدول المشاريع (يشمل القطع، المطبخ، الأكورديون، الدفعات، والتخصيصات)
create table if not exists public.workshop_projects (
  id text primary key,
  workspace_key text not null default 'Abo_bassam',
  name text not null,
  customer_name text default '',
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- فهرس لتسريع جلب مشاريع الورشة مرتبة حسب آخر تعديل
create index if not exists idx_workshop_projects_workspace_updated
  on public.workshop_projects (workspace_key, updated_at desc);

-- 3. تفعيل الحماية على مستوى الصفوف (Row Level Security)
alter table public.workshop_configs enable row level security;
alter table public.workshop_projects enable row level security;

-- سياسات الوصول عبر مفتاح الورشة (تتيح للتطبيق القراءة والكتابة بمفتاح Anon Key)
-- ملاحظة أمنية: اختر رمز ورشة (Workspace Key) سرياً خاصاً بورشتك من الإعدادات.
drop policy if exists "Allow anon workspace configs access" on public.workshop_configs;
create policy "Allow anon workspace configs access"
  on public.workshop_configs
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Allow anon workspace projects access" on public.workshop_projects;
create policy "Allow anon workspace projects access"
  on public.workshop_projects
  for all
  to anon, authenticated
  using (true)
  with check (true);`;

export function getEnvSupabaseCredentials(): {
  url: string;
  anonKey: string;
} {
  try {
    const env =
      (import.meta as unknown as { env?: Record<string, string | undefined> })
        ?.env ?? {};
    const resolved = resolveEffectiveCredentials(
      null,
      env.VITE_SUPABASE_URL,
      env.VITE_SUPABASE_ANON_KEY
    );
    return {
      url: resolved.url,
      anonKey: resolved.anonKey,
    };
  } catch {
    return { url: '', anonKey: '' };
  }
}

export function getEffectiveSupabaseCredentials(
  settings: Partial<CloudSyncSettings> | null | undefined
) {
  try {
    const env = getEnvSupabaseCredentials();
    return resolveEffectiveCredentials(settings, env.url, env.anonKey);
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

function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isMissingTableError(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  const code = (err.code ?? '').toUpperCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('relation') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

function getSupabaseClient(url: string, anonKey: string): SupabaseClient | null {
  try {
    if (!url || !anonKey || !isValidHttpUrl(url)) {
      return null;
    }
    const cacheKey = `${url}::${anonKey}`;
    if (cachedClient && cachedClientKey === cacheKey) {
      return cachedClient;
    }
    const client = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedClientKey = cacheKey;
    cachedClient = client;
    return cachedClient;
  } catch {
    return null;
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

    const client = getSupabaseClient(url, anonKey);
    if (!client) {
      return {
        ok: false,
        message: 'تعذرت تهيئة عميل Supabase. تحقق من صحة الرابط والمفتاح.',
      };
    }

    const { error: cfgErr } = await client
      .from('workshop_configs')
      .select('workspace_key')
      .limit(1);

    if (cfgErr) {
      if (isMissingTableError(cfgErr)) {
        return {
          ok: false,
          message:
            'تم الاتصال بالسيرفر، لكن الجداول غير موجودة بعد. انسخ كود supabase_schema.sql ونفّذه في SQL Editor.',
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
      .limit(1);

    if (projErr) {
      if (isMissingTableError(projErr)) {
        return {
          ok: false,
          message:
            'جدول المشاريع غير موجود بعد. انسخ كود supabase_schema.sql ونفّذه في SQL Editor.',
        };
      }
      return {
        ok: false,
        message: `تعذر الوصول لجدول المشاريع: ${projErr.message}`,
      };
    }

    return {
      ok: true,
      message: 'تم الاتصال بقاعدة البيانات السحابية بنجاح! الجداول جاهزة للمزامنة.',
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
}

export async function syncWithSupabase(params: {
  settings: CloudSyncSettings;
  localData: AppData;
  localConfigUpdatedAt: string;
  deletedProjectIds: string[];
}): Promise<SyncExecutionResult> {
  try {
    const { settings, localData, localConfigUpdatedAt, deletedProjectIds } =
      params;
    const { url, anonKey, workspaceKey } =
      getEffectiveSupabaseCredentials(settings);

    if (!url || !anonKey) {
      return { ok: false, error: 'بيانات الربط السحابي غير مكتملة.' };
    }

    if (!isValidHttpUrl(url)) {
      return {
        ok: false,
        error: 'صيغة رابط Supabase URL غير صالحة (يجب أن يبدأ بـ https://).',
      };
    }

    const client = getSupabaseClient(url, anonKey);
    if (!client) {
      return { ok: false, error: 'تعذرت تهيئة الاتصال بـ Supabase.' };
    }

    const nowIso = new Date().toISOString();

    // 1. Fetch remote config
    const { data: remoteCfgRow, error: fetchCfgErr } = await client
      .from('workshop_configs')
      .select('workspace_key, config, updated_at')
      .eq('workspace_key', workspaceKey)
      .maybeSingle();

    if (fetchCfgErr) {
      if (isMissingTableError(fetchCfgErr)) {
        return {
          ok: false,
          error:
            'جداول المزامنة غير منشأة في Supabase بعد. نفّذ كود supabase_schema.sql أولاً.',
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
            workspace_key: workspaceKey,
            config: localData.config,
            updated_at: localConfigUpdatedAt || nowIso,
          },
          { onConflict: 'workspace_key' }
        );
      if (upsertCfgErr) {
        return { ok: false, error: upsertCfgErr.message };
      }
    } else if (remoteCfgRow.config) {
      finalConfig = mergeConfig(remoteCfgRow.config as Partial<AppConfig>);
      finalConfigUpdatedAt = remoteCfgRow.updated_at;
    }

    // 2. Fetch remote projects for this workspace
    const { data: remoteRowsRaw, error: fetchProjErr } = await client
      .from('workshop_projects')
      .select('id, workspace_key, name, customer_name, payload, updated_at, deleted')
      .eq('workspace_key', workspaceKey);

    if (fetchProjErr) {
      return { ok: false, error: fetchProjErr.message };
    }

    const remoteRows = (remoteRowsRaw ?? []) as RemoteProjectRow[];
    const { mergedProjects, toUpload, tombstonesToPush } =
      mergeProjectsByTimestamp(
        localData.projects,
        remoteRows,
        deletedProjectIds
      );

    // 3. Push newer local projects
    if (toUpload.length > 0) {
      const rows = toUpload.map((proj) => ({
        id: proj.id,
        workspace_key: workspaceKey,
        name: proj.name,
        customer_name: proj.customerName ?? '',
        payload: proj,
        updated_at: proj.updatedAt || nowIso,
        deleted: false,
      }));
      const { error: upsertProjErr } = await client
        .from('workshop_projects')
        .upsert(rows, { onConflict: 'id' });
      if (upsertProjErr) {
        return { ok: false, error: upsertProjErr.message };
      }
    }

    // 4. Push deletion tombstones
    if (tombstonesToPush.length > 0) {
      const tombstoneRows = tombstonesToPush.map((id) => ({
        id,
        workspace_key: workspaceKey,
        name: '(محذوف)',
        customer_name: '',
        payload: {},
        updated_at: nowIso,
        deleted: true,
      }));
      const { error: delErr } = await client
        .from('workshop_projects')
        .upsert(tombstoneRows, { onConflict: 'id' });
      if (delErr) {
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
      error: err instanceof Error ? err.message : 'فشلت المزامنة مع السحابة.',
    };
  }
}
