import Dexie, { type Table } from 'dexie';
import type {
  AluminumOffcut,
  AppConfig,
  AppData,
  BackupMeta,
  CloudSyncSettings,
  Project,
} from '../types';
import { sanitizeOffcuts } from '../engine/offcutsLogic';
import { createInitialAppData, mergeConfig, STORAGE_KEY } from '../utils/storage';
import { getUserScopedDbName, getUserScopedStorageKey } from './authLogic';
import { getEffectiveSupabaseCredentials } from './cloudSync';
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

  constructor(dbName: string) {
    super(dbName);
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
const KV_OFFCUTS = 'aluminumOffcuts';
const KV_DELETED_OFFCUT_IDS = 'deletedOffcutIds';
const KV_PENDING_OFFCUT_IDS = 'pendingOffcutIds';

const dbInstances = new Map<string, AluWorkshopDatabase>();

function getDbForUser(userId: string): AluWorkshopDatabase | null {
  try {
    if (
      !userId ||
      typeof window === 'undefined' ||
      typeof window.indexedDB === 'undefined'
    ) {
      return null;
    }
    const dbName = getUserScopedDbName(userId);
    let instance = dbInstances.get(dbName);
    if (!instance) {
      instance = new AluWorkshopDatabase(dbName);
      dbInstances.set(dbName, instance);
    }
    return instance;
  } catch {
    return null;
  }
}

/**
 * Closes the active user's IndexedDB handle cleanly on Sign Out
 * so no open database handles remain in memory across account switches.
 */
export function closeUserDatabase(userId: string | null | undefined): void {
  if (!userId) return;
  try {
    const dbName = getUserScopedDbName(userId);
    const instance = dbInstances.get(dbName);
    if (instance) {
      instance.close();
      dbInstances.delete(dbName);
    }
  } catch {
    // Ignore close errors
  }
}

export interface HydratedStorageState {
  appData: AppData;
  configUpdatedAt: string;
  cloudSync: CloudSyncSettings;
  backupMeta: BackupMeta;
  deletedProjectIds: string[];
  deletedOffcutIds: string[];
  pendingOffcutIds: string[];
  storageEngine: 'indexeddb' | 'localstorage';
}

function readLocalStorageJson<T>(key: string): T | null {
  try {
    if (
      typeof window === 'undefined' ||
      typeof window.localStorage === 'undefined'
    ) {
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
    if (
      typeof window === 'undefined' ||
      typeof window.localStorage === 'undefined'
    ) {
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or iframe storage restrictions
  }
}

function createInitialUserAppData(defaultWorkshopName?: string): AppData {
  const initial = createInitialAppData();
  if (defaultWorkshopName && defaultWorkshopName.trim()) {
    initial.config.workshop.name = defaultWorkshopName.trim();
  }
  return initial;
}

function loadUserScopedLocalStorageAppData(
  userId: string,
  defaultWorkshopName?: string
): AppData {
  try {
    const key = getUserScopedStorageKey(userId, 'appData');
    const parsed = readLocalStorageJson<Partial<AppData>>(key);
    if (!parsed) {
      return createInitialUserAppData(defaultWorkshopName);
    }
    const projects = Array.isArray(parsed.projects) ? parsed.projects : [];
    const activeProjectId =
      parsed.activeProjectId && projects.some((p) => p.id === parsed.activeProjectId)
        ? parsed.activeProjectId
        : projects[0]?.id ?? null;

    return {
      version: 1,
      config: mergeConfig(parsed.config),
      projects,
      activeProjectId,
      offcuts: sanitizeOffcuts(parsed.offcuts),
    };
  } catch {
    return createInitialUserAppData(defaultWorkshopName);
  }
}

function saveUserScopedLocalStorageAppData(userId: string, data: AppData): void {
  try {
    const key = getUserScopedStorageKey(userId, 'appData');
    writeLocalStorageJson(key, data);
  } catch {
    // Ignore
  }
}

function buildFallbackHydratedState(
  userId: string,
  nowIso: string,
  defaultWorkshopName?: string
): HydratedStorageState {
  const appData = loadUserScopedLocalStorageAppData(userId, defaultWorkshopName);
  const creds = getEffectiveSupabaseCredentials();
  const lsCloudKey = getUserScopedStorageKey(userId, 'cloudSync');
  const lsBackupKey = getUserScopedStorageKey(userId, 'backupMeta');
  return {
    appData,
    configUpdatedAt: nowIso,
    cloudSync: {
      ...createDefaultCloudSyncSettings(creds.url, creds.anonKey),
      ...(readLocalStorageJson<Partial<CloudSyncSettings>>(lsCloudKey) ?? {}),
    },
    backupMeta:
      readLocalStorageJson<BackupMeta>(lsBackupKey) ??
      createDefaultBackupMeta(nowIso),
    deletedProjectIds: [],
    deletedOffcutIds: [],
    pendingOffcutIds: [],
    storageEngine: 'localstorage',
  };
}

/**
 * Loads application data strictly scoped to the authenticated user's `user_id`
 * from their isolated IndexedDB database (Dexie.js).
 * Brand-new user accounts always start cleanly in Empty State (0 projects).
 */
export async function loadPersistedState(
  userId: string,
  defaultWorkshopName?: string
): Promise<HydratedStorageState> {
  const nowIso = new Date().toISOString();

  try {
    const db = getDbForUser(userId);
    if (!db) {
      return buildFallbackHydratedState(userId, nowIso, defaultWorkshopName);
    }

    const lsCloudKey = getUserScopedStorageKey(userId, 'cloudSync');
    const lsBackupKey = getUserScopedStorageKey(userId, 'backupMeta');

    const [
      configEntry,
      configUpdatedEntry,
      activeIdEntry,
      cloudSyncEntry,
      backupMetaEntry,
      deletedIdsEntry,
      offcutsEntry,
      deletedOffcutIdsEntry,
      pendingOffcutIdsEntry,
      idbProjects,
    ] = await Promise.all([
      db.kv.get(KV_CONFIG),
      db.kv.get(KV_CONFIG_UPDATED_AT),
      db.kv.get(KV_ACTIVE_PROJECT),
      db.kv.get(KV_CLOUD_SYNC),
      db.kv.get(KV_BACKUP_META),
      db.kv.get(KV_DELETED_IDS),
      db.kv.get(KV_OFFCUTS),
      db.kv.get(KV_DELETED_OFFCUT_IDS),
      db.kv.get(KV_PENDING_OFFCUT_IDS),
      db.projects.orderBy('updatedAt').reverse().toArray(),
    ]);

    const offcuts: AluminumOffcut[] = sanitizeOffcuts(offcutsEntry?.value);

    let appData: AppData;

    if (idbProjects.length === 0 && !configEntry) {
      appData = createInitialUserAppData(defaultWorkshopName);
      appData.offcuts = offcuts;
      await db.transaction('rw', db.kv, async () => {
        await db.kv.bulkPut([
          { key: KV_CONFIG, value: appData.config },
          { key: KV_CONFIG_UPDATED_AT, value: nowIso },
          { key: KV_ACTIVE_PROJECT, value: null },
          { key: KV_OFFCUTS, value: offcuts },
        ]);
      });
    } else {
      const config = mergeConfig(
        configEntry?.value as Partial<AppConfig> | undefined
      );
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
        offcuts,
      };
    }

    const creds = getEffectiveSupabaseCredentials();
    const cloudSync: CloudSyncSettings = {
      ...createDefaultCloudSyncSettings(creds.url, creds.anonKey),
      ...(readLocalStorageJson<Partial<CloudSyncSettings>>(lsCloudKey) ?? {}),
      ...((cloudSyncEntry?.value as Partial<CloudSyncSettings> | undefined) ?? {}),
    };

    // Authenticated accounts with valid Supabase credentials default to cloud sync enabled
    if (creds.url && creds.anonKey && cloudSyncEntry === undefined) {
      cloudSync.enabled = true;
    }

    let backupMeta =
      (backupMetaEntry?.value as BackupMeta | undefined) ??
      readLocalStorageJson<BackupMeta>(lsBackupKey);

    if (!backupMeta) {
      backupMeta = createDefaultBackupMeta(nowIso);
      await db.kv.put({ key: KV_BACKUP_META, value: backupMeta });
      writeLocalStorageJson(lsBackupKey, backupMeta);
    }

    const deletedProjectIds = Array.isArray(deletedIdsEntry?.value)
      ? (deletedIdsEntry.value as string[])
      : [];

    const deletedOffcutIds = Array.isArray(deletedOffcutIdsEntry?.value)
      ? (deletedOffcutIdsEntry.value as string[])
      : [];

    const pendingOffcutIds = Array.isArray(pendingOffcutIdsEntry?.value)
      ? (pendingOffcutIdsEntry.value as string[])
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
      deletedOffcutIds,
      pendingOffcutIds,
      storageEngine: 'indexeddb',
    };
  } catch {
    return buildFallbackHydratedState(userId, nowIso, defaultWorkshopName);
  }
}

export async function persistAppData(
  userId: string,
  data: AppData,
  configUpdatedAt: string = new Date().toISOString()
): Promise<void> {
  if (!userId) return;

  // Keep a fast per-user localStorage fallback mirror (never shared globally)
  saveUserScopedLocalStorageAppData(userId, data);

  const db = getDbForUser(userId);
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
        { key: KV_OFFCUTS, value: sanitizeOffcuts(data.offcuts) },
      ]);
    });
  } catch {
    // Per-user localStorage mirror already saved
  }
}

export async function saveCloudSyncSettings(
  userId: string,
  settings: CloudSyncSettings
): Promise<void> {
  if (!userId) return;
  writeLocalStorageJson(getUserScopedStorageKey(userId, 'cloudSync'), settings);
  const db = getDbForUser(userId);
  if (!db) return;
  try {
    await db.kv.put({ key: KV_CLOUD_SYNC, value: settings });
  } catch {
    // Ignore
  }
}

export async function saveBackupMeta(
  userId: string,
  meta: BackupMeta
): Promise<void> {
  if (!userId) return;
  writeLocalStorageJson(getUserScopedStorageKey(userId, 'backupMeta'), meta);
  const db = getDbForUser(userId);
  if (!db) return;
  try {
    await db.kv.put({ key: KV_BACKUP_META, value: meta });
  } catch {
    // Ignore
  }
}

export async function saveDeletedProjectIds(
  userId: string,
  ids: string[]
): Promise<void> {
  if (!userId) return;
  const db = getDbForUser(userId);
  if (!db) return;
  try {
    await db.kv.put({ key: KV_DELETED_IDS, value: ids });
  } catch {
    // Ignore
  }
}

export async function saveDeletedOffcutIds(
  userId: string,
  ids: string[]
): Promise<void> {
  if (!userId) return;
  const db = getDbForUser(userId);
  if (!db) return;
  try {
    await db.kv.put({ key: KV_DELETED_OFFCUT_IDS, value: ids });
  } catch {
    // Ignore
  }
}

export async function savePendingOffcutIds(
  userId: string,
  ids: string[]
): Promise<void> {
  if (!userId) return;
  const db = getDbForUser(userId);
  if (!db) return;
  try {
    await db.kv.put({ key: KV_PENDING_OFFCUT_IDS, value: ids });
  } catch {
    // Ignore
  }
}

/**
 * Purges any stale/cached aluminum offcuts from IndexedDB, the per-user
 * localStorage mirror, and any legacy global STORAGE_KEY entry.
 */
export async function clearLocalOffcutsStorage(userId: string): Promise<void> {
  if (!userId) return;

  // 1. Clear offcuts inside per-user localStorage mirror
  try {
    const key = getUserScopedStorageKey(userId, 'appData');
    const parsed = readLocalStorageJson<Partial<AppData>>(key);
    if (parsed && Array.isArray(parsed.offcuts) && parsed.offcuts.length > 0) {
      writeLocalStorageJson(key, { ...parsed, offcuts: [] });
    }
  } catch {
    // Ignore
  }

  // 2. Clear any stale offcuts from legacy global storage key
  try {
    const legacy = readLocalStorageJson<Partial<AppData>>(STORAGE_KEY);
    if (legacy && Array.isArray(legacy.offcuts) && legacy.offcuts.length > 0) {
      writeLocalStorageJson(STORAGE_KEY, { ...legacy, offcuts: [] });
    }
  } catch {
    // Ignore
  }

  // 3. Clear IndexedDB offcuts store + pending queue
  const db = getDbForUser(userId);
  if (!db) return;
  try {
    await db.kv.bulkPut([
      { key: KV_OFFCUTS, value: [] },
      { key: KV_PENDING_OFFCUT_IDS, value: [] },
    ]);
  } catch {
    // Ignore
  }
}

export function getInitialEmptyState(): AppData {
  return createInitialAppData();
}
