import Dexie, { type Table } from 'dexie';
import type {
  AppConfig,
  AppData,
  BackupMeta,
  CloudSyncSettings,
  Project,
} from '../types';
import {
  createInitialAppData,
  loadAppData as loadLegacyLocalStorage,
  mergeConfig,
  saveAppData as saveLegacyLocalStorage,
} from '../utils/storage';
import { getEnvSupabaseCredentials } from './cloudSync';
import {
  createDefaultBackupMeta,
  createDefaultCloudSyncSettings,
} from './syncLogic';

interface KvEntry {
  key: string;
  value: unknown;
}

class AluWorkshopDatabase extends Dexie {
  projects!: Table<Project, string>;
  kv!: Table<KvEntry, string>;

  constructor() {
    super('AluWorkshopProDB');
    this.version(1).stores({
      projects: 'id, updatedAt',
      kv: 'key',
    });
  }
}

const KV_CONFIG = 'config';
const KV_CONFIG_UPDATED_AT = 'configUpdatedAt';
const KV_ACTIVE_PROJECT = 'activeProjectId';
const KV_CLOUD_SYNC = 'cloudSync';
const KV_BACKUP_META = 'backupMeta';
const KV_DELETED_IDS = 'deletedProjectIds';
const KV_MIGRATED = 'migratedFromLocalStorage';

const LS_CLOUD_SYNC_KEY = 'alu_workshop_cloud_sync_v1';
const LS_BACKUP_META_KEY = 'alu_workshop_backup_meta_v1';

let dbInstance: AluWorkshopDatabase | null = null;

function getDb(): AluWorkshopDatabase | null {
  try {
    if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
      return null;
    }
    if (!dbInstance) {
      dbInstance = new AluWorkshopDatabase();
    }
    return dbInstance;
  } catch {
    return null;
  }
}

export interface HydratedStorageState {
  appData: AppData;
  configUpdatedAt: string;
  cloudSync: CloudSyncSettings;
  backupMeta: BackupMeta;
  deletedProjectIds: string[];
  storageEngine: 'indexeddb' | 'localstorage';
}

function readLocalStorageJson<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return null;
    }
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalStorageJson(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or iframe storage restrictions
  }
}

function buildFallbackHydratedState(nowIso: string): HydratedStorageState {
  let legacy: AppData;
  try {
    legacy = loadLegacyLocalStorage();
  } catch {
    legacy = createInitialAppData();
  }
  const env = getEnvSupabaseCredentials();
  return {
    appData: legacy,
    configUpdatedAt: nowIso,
    cloudSync: {
      ...createDefaultCloudSyncSettings(env.url, env.anonKey),
      ...(readLocalStorageJson<Partial<CloudSyncSettings>>(LS_CLOUD_SYNC_KEY) ?? {}),
    },
    backupMeta:
      readLocalStorageJson<BackupMeta>(LS_BACKUP_META_KEY) ??
      createDefaultBackupMeta(nowIso),
    deletedProjectIds: [],
    storageEngine: 'localstorage',
  };
}

/**
 * Loads application data from IndexedDB (Dexie.js).
 * If IndexedDB is empty on first boot, transparently migrates any existing
 * data from legacy localStorage (`alu_workshop_pro_v1`), while keeping
 * brand-new installs strictly in Empty State (0 projects).
 */
export async function loadPersistedState(): Promise<HydratedStorageState> {
  const nowIso = new Date().toISOString();

  try {
    const db = getDb();
    if (!db) {
      return buildFallbackHydratedState(nowIso);
    }
    const [
      migratedEntry,
      configEntry,
      configUpdatedEntry,
      activeIdEntry,
      cloudSyncEntry,
      backupMetaEntry,
      deletedIdsEntry,
      idbProjects,
    ] = await Promise.all([
      db.kv.get(KV_MIGRATED),
      db.kv.get(KV_CONFIG),
      db.kv.get(KV_CONFIG_UPDATED_AT),
      db.kv.get(KV_ACTIVE_PROJECT),
      db.kv.get(KV_CLOUD_SYNC),
      db.kv.get(KV_BACKUP_META),
      db.kv.get(KV_DELETED_IDS),
      db.projects.orderBy('updatedAt').reverse().toArray(),
    ]);

    let appData: AppData;

    if (!migratedEntry && idbProjects.length === 0 && !configEntry) {
      // First run with IndexedDB: migrate from legacy localStorage if present
      const legacy = loadLegacyLocalStorage();
      appData = legacy;
      await db.transaction('rw', db.projects, db.kv, async () => {
        if (legacy.projects.length > 0) {
          await db.projects.bulkPut(legacy.projects);
        }
        await db.kv.bulkPut([
          { key: KV_CONFIG, value: legacy.config },
          { key: KV_CONFIG_UPDATED_AT, value: nowIso },
          { key: KV_ACTIVE_PROJECT, value: legacy.activeProjectId },
          { key: KV_MIGRATED, value: true },
        ]);
      });
    } else {
      const config = mergeConfig(configEntry?.value as Partial<AppConfig> | undefined);
      const savedActive = (activeIdEntry?.value as string | null) ?? null;
      const activeProjectId =
        savedActive && idbProjects.some((p) => p.id === savedActive)
          ? savedActive
          : idbProjects[0]?.id ?? null;

      appData = {
        version: 1,
        config,
        projects: idbProjects,
        activeProjectId,
      };
    }

    const env = getEnvSupabaseCredentials();
    const cloudSync: CloudSyncSettings = {
      ...createDefaultCloudSyncSettings(env.url, env.anonKey),
      ...(readLocalStorageJson<Partial<CloudSyncSettings>>(LS_CLOUD_SYNC_KEY) ?? {}),
      ...((cloudSyncEntry?.value as Partial<CloudSyncSettings> | undefined) ?? {}),
    };

    let backupMeta =
      (backupMetaEntry?.value as BackupMeta | undefined) ??
      readLocalStorageJson<BackupMeta>(LS_BACKUP_META_KEY);

    if (!backupMeta) {
      backupMeta = createDefaultBackupMeta(nowIso);
      await db.kv.put({ key: KV_BACKUP_META, value: backupMeta });
      writeLocalStorageJson(LS_BACKUP_META_KEY, backupMeta);
    }

    const deletedProjectIds = Array.isArray(deletedIdsEntry?.value)
      ? (deletedIdsEntry.value as string[])
      : [];

    const configUpdatedAt =
      typeof configUpdatedEntry?.value === 'string'
        ? configUpdatedEntry.value
        : nowIso;

    return {
      appData,
      configUpdatedAt,
      cloudSync,
      backupMeta,
      deletedProjectIds,
      storageEngine: 'indexeddb',
    };
  } catch {
    return buildFallbackHydratedState(nowIso);
  }
}

export async function persistAppData(
  data: AppData,
  configUpdatedAt: string = new Date().toISOString()
): Promise<void> {
  // Always keep a fast synchronous fallback mirror in localStorage
  saveLegacyLocalStorage(data);

  const db = getDb();
  if (!db) return;

  try {
    await db.transaction('rw', db.projects, db.kv, async () => {
      const existingKeys = await db.projects.toCollection().primaryKeys();
      const nextIds = new Set(data.projects.map((p) => p.id));
      const removedKeys = existingKeys.filter((k) => !nextIds.has(k));

      if (removedKeys.length > 0) {
        await db.projects.bulkDelete(removedKeys);
      }
      if (data.projects.length > 0) {
        await db.projects.bulkPut(data.projects);
      }

      await db.kv.bulkPut([
        { key: KV_CONFIG, value: data.config },
        { key: KV_CONFIG_UPDATED_AT, value: configUpdatedAt },
        { key: KV_ACTIVE_PROJECT, value: data.activeProjectId },
        { key: KV_MIGRATED, value: true },
      ]);
    });
  } catch {
    // Fallback mirror in localStorage already saved
  }
}

export async function saveCloudSyncSettings(
  settings: CloudSyncSettings
): Promise<void> {
  writeLocalStorageJson(LS_CLOUD_SYNC_KEY, settings);
  const db = getDb();
  if (!db) return;
  try {
    await db.kv.put({ key: KV_CLOUD_SYNC, value: settings });
  } catch {
    // Ignore
  }
}

export async function saveBackupMeta(meta: BackupMeta): Promise<void> {
  writeLocalStorageJson(LS_BACKUP_META_KEY, meta);
  const db = getDb();
  if (!db) return;
  try {
    await db.kv.put({ key: KV_BACKUP_META, value: meta });
  } catch {
    // Ignore
  }
}

export async function saveDeletedProjectIds(ids: string[]): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await db.kv.put({ key: KV_DELETED_IDS, value: ids });
  } catch {
    // Ignore
  }
}

export function getInitialEmptyState(): AppData {
  return createInitialAppData();
}
