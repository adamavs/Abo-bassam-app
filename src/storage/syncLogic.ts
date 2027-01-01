import type {
  AluminumOffcut,
  BackupMeta,
  CloudSyncSettings,
  Project,
} from '../types';

export const BACKUP_REMINDER_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface RemoteProjectRow {
  id: string;
  user_id: string;
  name: string;
  customer_name?: string | null;
  payload: Project;
  updated_at: string;
  deleted: boolean;
}

export interface MergeProjectsResult {
  mergedProjects: Project[];
  toUpload: Project[];
  tombstonesToPush: string[];
}

export const DEFAULT_WORKSPACE_KEY = 'Abo_bassam';

export function hasEnvSupabaseCredentials(
  envUrl?: unknown,
  envAnonKey?: unknown
): boolean {
  return Boolean(
    sanitizeCredentialValue(envUrl) && sanitizeCredentialValue(envAnonKey)
  );
}

export function createDefaultCloudSyncSettings(
  envUrl?: unknown,
  envAnonKey?: unknown
): CloudSyncSettings {
  return {
    enabled: hasEnvSupabaseCredentials(envUrl, envAnonKey),
    supabaseUrl: '',
    supabaseAnonKey: '',
    workspaceKey: DEFAULT_WORKSPACE_KEY,
    lastSyncedAt: null,
  };
}

export function createDefaultBackupMeta(nowIso = new Date().toISOString()): BackupMeta {
  return {
    firstUsedAt: nowIso,
    lastBackupAt: null,
    reminderDismissedUntil: null,
  };
}

/**
 * Pure check for the gentle 7-day backup reminder banner.
 * Only triggers when Cloud Sync is NOT enabled, there is at least 1 project,
 * the reminder is not currently snoozed, and >= 7 days have passed since last backup
 * (or since first use if no backup has ever been exported).
 */
export function shouldShowBackupReminder(
  meta: BackupMeta,
  hasProjects: boolean,
  cloudSyncEnabled: boolean,
  nowMs: number = Date.now()
): boolean {
  if (cloudSyncEnabled || !hasProjects) return false;

  if (meta.reminderDismissedUntil) {
    const snoozeMs = Date.parse(meta.reminderDismissedUntil);
    if (!Number.isNaN(snoozeMs) && nowMs < snoozeMs) {
      return false;
    }
  }

  const referenceIso = meta.lastBackupAt ?? meta.firstUsedAt;
  const referenceMs = Date.parse(referenceIso);
  if (Number.isNaN(referenceMs)) return false;

  return nowMs - referenceMs >= BACKUP_REMINDER_DAYS * MS_PER_DAY;
}

export function getDaysSinceLastBackup(
  meta: BackupMeta,
  nowMs: number = Date.now()
): number {
  const referenceIso = meta.lastBackupAt ?? meta.firstUsedAt;
  const referenceMs = Date.parse(referenceIso);
  if (Number.isNaN(referenceMs)) return 0;
  return Math.max(0, Math.floor((nowMs - referenceMs) / MS_PER_DAY));
}

export function sanitizeCredentialValue(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function resolveEffectiveCredentials(
  settings: Partial<CloudSyncSettings> | null | undefined,
  envUrl?: unknown,
  envAnonKey?: unknown
): {
  url: string;
  anonKey: string;
  workspaceKey: string;
  urlSource: 'settings' | 'env' | 'none';
  keySource: 'settings' | 'env' | 'none';
} {
  const cleanSettingsUrl = sanitizeCredentialValue(settings?.supabaseUrl).replace(
    /\/+$/,
    ''
  );
  const cleanEnvUrl = sanitizeCredentialValue(envUrl).replace(/\/+$/, '');
  const cleanSettingsKey = sanitizeCredentialValue(settings?.supabaseAnonKey);
  const cleanEnvKey = sanitizeCredentialValue(envAnonKey);

  const url = cleanSettingsUrl || cleanEnvUrl;
  const anonKey = cleanSettingsKey || cleanEnvKey;
  const workspaceKey =
    sanitizeCredentialValue(settings?.workspaceKey) || DEFAULT_WORKSPACE_KEY;

  return {
    url,
    anonKey,
    workspaceKey,
    urlSource: cleanSettingsUrl ? 'settings' : cleanEnvUrl ? 'env' : 'none',
    keySource: cleanSettingsKey ? 'settings' : cleanEnvKey ? 'env' : 'none',
  };
}

function parseTimestamp(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Last-write-wins merge between local projects, remote Supabase rows, and local deletion tombstones.
 */
export function mergeProjectsByTimestamp(
  localProjects: Project[],
  remoteRows: RemoteProjectRow[],
  localDeletedIds: string[]
): MergeProjectsResult {
  const deletedSet = new Set(localDeletedIds);
  const localMap = new Map<string, Project>();
  for (const p of localProjects) {
    if (!deletedSet.has(p.id)) {
      localMap.set(p.id, p);
    }
  }

  const remoteMap = new Map<string, RemoteProjectRow>();
  for (const r of remoteRows) {
    remoteMap.set(r.id, r);
  }

  const allIds = new Set<string>([
    ...localMap.keys(),
    ...remoteMap.keys(),
    ...deletedSet,
  ]);

  const mergedProjects: Project[] = [];
  const toUpload: Project[] = [];
  const tombstonesToPush: string[] = [];

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (deletedSet.has(id)) {
      if (!remote || !remote.deleted) {
        tombstonesToPush.push(id);
      }
      continue;
    }

    if (local && !remote) {
      mergedProjects.push(local);
      toUpload.push(local);
      continue;
    }

    if (!local && remote) {
      if (!remote.deleted && remote.payload) {
        mergedProjects.push(remote.payload);
      }
      continue;
    }

    if (local && remote) {
      const localTs = parseTimestamp(local.updatedAt);
      const remoteTs = parseTimestamp(remote.updated_at || remote.payload?.updatedAt);

      if (remote.deleted) {
        if (localTs > remoteTs) {
          mergedProjects.push(local);
          toUpload.push(local);
        }
        continue;
      }

      if (localTs >= remoteTs) {
        mergedProjects.push(local);
        if (localTs > remoteTs) {
          toUpload.push(local);
        }
      } else if (remote.payload) {
        mergedProjects.push(remote.payload);
      } else {
        mergedProjects.push(local);
      }
    }
  }

  mergedProjects.sort(
    (a, b) => parseTimestamp(b.updatedAt) - parseTimestamp(a.updatedAt)
  );

  return { mergedProjects, toUpload, tombstonesToPush };
}

export interface RemoteOffcutRow {
  id: string;
  user_id: string;
  profile_key: string;
  aluminum_type?: string | null;
  color_id?: string | null;
  color_name?: string | null;
  length_cm: number;
  qty: number;
  note?: string | null;
  payload?: AluminumOffcut | null;
  updated_at: string;
  deleted: boolean;
}

export interface MergeOffcutsResult {
  mergedOffcuts: AluminumOffcut[];
  toUpload: AluminumOffcut[];
  tombstonesToPush: string[];
  clearedLocalBecauseRemoteEmpty: boolean;
}

export interface MergeOffcutsOptions {
  /** IDs genuinely created or edited locally and awaiting upload to Supabase */
  pendingUpsertIds?: string[];
  /**
   * When true, Supabase is treated as the Single Source of Truth:
   * - Local items NOT present on remote AND NOT in `pendingUpsertIds` are purged
   *   instead of being resurrected/re-uploaded.
   * - If remote has 0 active rows and `pendingUpsertIds` is empty, local inventory
   *   is cleared to `[]`.
   */
  authoritativeRemote?: boolean;
}

/**
 * Last-write-wins merge between local aluminum offcuts, remote Supabase rows,
 * and local deletion tombstones (strictly scoped per user_id).
 */
export function mergeOffcutsByTimestamp(
  localOffcuts: AluminumOffcut[],
  remoteRows: RemoteOffcutRow[],
  localDeletedIds: string[],
  options?: MergeOffcutsOptions
): MergeOffcutsResult {
  const deletedSet = new Set(localDeletedIds);
  const authoritative = options?.authoritativeRemote === true;
  const pendingSet = new Set(options?.pendingUpsertIds ?? []);

  const localMap = new Map<string, AluminumOffcut>();
  for (const o of localOffcuts) {
    if (!o || typeof o.id !== 'string' || !o.id.trim()) continue;
    if (!Number.isFinite(Number(o.lengthCm)) || Number(o.lengthCm) <= 0) continue;
    if (!Number.isFinite(Number(o.qty)) || Math.floor(Number(o.qty)) < 1) continue;
    if (!deletedSet.has(o.id)) {
      localMap.set(o.id, o);
    }
  }

  const remoteMap = new Map<string, RemoteOffcutRow>();
  let remoteActiveCount = 0;
  for (const r of remoteRows) {
    remoteMap.set(r.id, r);
    if (!r.deleted && Number(r.payload?.lengthCm ?? r.length_cm ?? 0) > 0) {
      remoteActiveCount++;
    }
  }

  // If Supabase returned zero active offcuts and there are no pending local offline writes,
  // immediately clear local inventory (never keep or re-upload stale cached rows).
  if (authoritative && remoteActiveCount === 0 && pendingSet.size === 0) {
    const tombstonesToPush = Array.from(deletedSet).filter((id) => {
      const remote = remoteMap.get(id);
      return Boolean(remote && !remote.deleted);
    });
    return {
      mergedOffcuts: [],
      toUpload: [],
      tombstonesToPush,
      clearedLocalBecauseRemoteEmpty: localOffcuts.length > 0,
    };
  }

  const allIds = new Set<string>([
    ...localMap.keys(),
    ...remoteMap.keys(),
    ...deletedSet,
  ]);

  const mergedOffcuts: AluminumOffcut[] = [];
  const toUpload: AluminumOffcut[] = [];
  const tombstonesToPush: string[] = [];

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (deletedSet.has(id)) {
      if (!remote || !remote.deleted) {
        tombstonesToPush.push(id);
      }
      continue;
    }

    const remoteItem: AluminumOffcut | null =
      remote && !remote.deleted
        ? {
            id: remote.id,
            profile: (remote.payload?.profile ?? remote.profile_key) as AluminumOffcut['profile'],
            aluminumType: (remote.payload?.aluminumType ?? remote.aluminum_type ?? '').trim(),
            colorId: (remote.payload?.colorId ?? remote.color_id ?? '').trim(),
            colorName: (remote.payload?.colorName ?? remote.color_name ?? '').trim(),
            lengthCm: Number(remote.payload?.lengthCm ?? remote.length_cm ?? 0),
            qty: Math.max(1, Math.floor(Number(remote.payload?.qty ?? remote.qty ?? 1))),
            note: remote.payload?.note ?? remote.note ?? '',
            createdAt: remote.payload?.createdAt ?? remote.updated_at,
            updatedAt: remote.updated_at || remote.payload?.updatedAt || new Date().toISOString(),
          }
        : null;

    if (local && !remote) {
      if (!authoritative || pendingSet.has(id)) {
        mergedOffcuts.push(local);
        toUpload.push(local);
      }
      // Otherwise: stale local cache entry absent from authoritative Supabase — discard it.
      continue;
    }

    if (!local && remote) {
      if (remoteItem && remoteItem.lengthCm > 0) {
        mergedOffcuts.push(remoteItem);
      }
      continue;
    }

    if (local && remote) {
      const localTs = parseTimestamp(local.updatedAt);
      const remoteTs = parseTimestamp(remote.updated_at || remote.payload?.updatedAt);

      if (remote.deleted) {
        if ((!authoritative || pendingSet.has(id)) && localTs > remoteTs) {
          mergedOffcuts.push(local);
          toUpload.push(local);
        }
        continue;
      }

      if (authoritative && !pendingSet.has(id)) {
        if (remoteItem && remoteItem.lengthCm > 0) {
          mergedOffcuts.push(remoteItem);
        }
        continue;
      }

      if (localTs >= remoteTs) {
        mergedOffcuts.push(local);
        if (localTs > remoteTs) {
          toUpload.push(local);
        }
      } else if (remoteItem && remoteItem.lengthCm > 0) {
        mergedOffcuts.push(remoteItem);
      } else {
        mergedOffcuts.push(local);
      }
    }
  }

  return {
    mergedOffcuts,
    toUpload,
    tombstonesToPush,
    clearedLocalBecauseRemoteEmpty: false,
  };
}

