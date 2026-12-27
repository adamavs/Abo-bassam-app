import type { BackupMeta, CloudSyncSettings, Project } from '../types';

export const BACKUP_REMINDER_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface RemoteProjectRow {
  id: string;
  workspace_key: string;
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
