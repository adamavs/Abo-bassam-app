import {
  Boxes,
  Calculator,
  ChefHat,
  Hammer,
  Layers,
  PackageCheck,
  Receipt,
  RefreshCw,
  Scissors,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountModal } from './components/AccountModal';
import { AuthScreen } from './components/AuthScreen';
import { BackupReminderBanner } from './components/BackupReminderBanner';
import { ConfirmModal } from './components/ConfirmModal';
import {
  ControlCenterModal,
  type ControlCenterTab,
} from './components/ControlCenterModal';
import { EmptyState } from './components/EmptyState';
import { Header } from './components/Header';
import { KpiStrip } from './components/KpiStrip';
import { PieceAccessoriesModal } from './components/PieceAccessoriesModal';
import { PieceModal } from './components/PieceModal';
import { ProjectsModal } from './components/ProjectsModal';
import { PWAUpdateBanner } from './components/PWAUpdateBanner';
import { ToastContainer } from './components/ToastContainer';
import { UsersManagementModal } from './components/UsersManagementModal';
import { createSampleProject } from './config/sampleProject';
import { calculateProjectSummary } from './engine/calculations';
import {
  applyCuttingPlanToOffcuts,
  resolveColorLabel,
  sanitizeOffcuts,
  sendLeftoversToOffcuts,
  type ProjectOffcutPlanSummary,
} from './engine/offcutsLogic';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { CuttingStockTab } from './pages/CuttingStockTab';
import { GlassOrdersTab } from './pages/GlassOrdersTab';
import { InvoicePaymentsTab } from './pages/InvoicePaymentsTab';
import { KitchenAccordionTab } from './pages/KitchenAccordionTab';
import { MaterialsCostTab } from './pages/MaterialsCostTab';
import { MeasurementsTab } from './pages/MeasurementsTab';
import { OffcutsInventoryTab } from './pages/OffcutsInventoryTab';
import { WorkshopTab } from './pages/WorkshopTab';
import {
  fetchUserOffcutsFromSupabase,
  getCurrentAuthSession,
  getEffectiveSupabaseCredentials,
  getEnvSupabaseCredentials,
  signOutCurrentUser,
  subscribeToAuthChanges,
  syncWithSupabase,
  verifyRemoteAccountSession,
} from './storage/cloudSync';
import {
  clearLocalOffcutsStorage,
  closeUserDatabase,
  loadPersistedState,
  persistAppData,
  saveBackupMeta,
  saveCloudSyncSettings,
  saveDeletedOffcutIds,
  saveDeletedProjectIds,
  savePendingOffcutIds,
} from './storage/db';
import {
  clearOfflineSession,
  computeExpiresAt,
  createOfflineSessionRecord,
  isOfflineSessionExpired,
  loadOfflineSession,
  loadSessionDurationPreference,
  saveOfflineSession,
  saveSessionDurationPreference,
} from './storage/offlineSession';
import { checkIsServerAdmin } from './storage/adminUsers';
import {
  BACKUP_REMINDER_DAYS,
  createDefaultBackupMeta,
  createDefaultCloudSyncSettings,
  getDaysSinceLastBackup,
  shouldShowBackupReminder,
} from './storage/syncLogic';
import { startUserPresenceSession } from './storage/realtimePresence';
import {
  ACCOUNT_BANNED_MESSAGE,
  isPrimaryAdminEmail,
} from './storage/userAdminLogic';
import type {
  AluminumOffcut,
  AppConfig,
  AppData,
  AuthUser,
  BackupMeta,
  CloudSyncSettings,
  CuttingSettings,
  MainTabId,
  MaterialOverride,
  OfflineSessionRecord,
  PieceAccessoryOverride,
  PieceCategory,
  PieceItem,
  Project,
  SessionDurationDays,
  SyncStatus,
  ToastMessage,
} from './types';
import { generateId } from './utils/format';
import {
  createInitialAppData,
  downloadJson,
  parseBackupJson,
} from './utils/storage';

const MAIN_TABS: { id: MainTabId; label: string; icon: typeof Calculator }[] = [
  { id: 'measurements', label: 'المقاسات والأبجور', icon: Calculator },
  { id: 'kitchen', label: 'المطبخ والأكورديون', icon: ChefHat },
  { id: 'workshop', label: 'الورشة والخصم والأبجور', icon: Hammer },
  { id: 'glass', label: 'طلبات البلور', icon: Layers },
  { id: 'cutting', label: 'تفصيل القص الذكي', icon: Scissors },
  { id: 'offcuts', label: 'مخزون الفضلات', icon: Boxes },
  { id: 'materials', label: 'المطلوب والأوزان والتكلفة', icon: PackageCheck },
  { id: 'invoice', label: 'الفاتورة وسجل الدفعات', icon: Receipt },
];

export default function App() {
  // Authentication state (strict gate before any private workshop data is loaded)
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [offlineSession, setOfflineSession] =
    useState<OfflineSessionRecord | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [usersModalOpen, setUsersModalOpen] = useState(false);
  const [forcedLogoutMessage, setForcedLogoutMessage] = useState<string | null>(
    null
  );
  const [reauthRequired, setReauthRequired] = useState(false);
  const [reauthReason, setReauthReason] = useState<string | undefined>(
    undefined
  );
  const [hasPendingSync, setHasPendingSync] = useState(false);
  // Strictly in-memory admin verification (NEVER stored or read from localStorage)
  const [serverAdminVerified, setServerAdminVerified] = useState(false);
  const [onlinePresenceIds, setOnlinePresenceIds] = useState<Set<string>>(
    () => new Set()
  );
  const [adminRealtimeTick, setAdminRealtimeTick] = useState(0);

  // Strictly start empty in memory until authenticated user's isolated DB hydrates
  const [appData, setAppData] = useState<AppData>(() => createInitialAppData());
  const [configUpdatedAt, setConfigUpdatedAt] = useState<string>(() =>
    new Date().toISOString()
  );
  const [storageReady, setStorageReady] = useState(false);
  const [storageEngine, setStorageEngine] = useState<'indexeddb' | 'localstorage'>(
    'indexeddb'
  );
  const [cloudSync, setCloudSync] = useState<CloudSyncSettings>(() => {
    const env = getEnvSupabaseCredentials();
    return createDefaultCloudSyncSettings(env.url, env.anonKey);
  });
  const [backupMeta, setBackupMeta] = useState<BackupMeta>(() =>
    createDefaultBackupMeta()
  );
  const [deletedProjectIds, setDeletedProjectIds] = useState<string[]>([]);
  const [deletedOffcutIds, setDeletedOffcutIds] = useState<string[]>([]);
  const [pendingOffcutIds, setPendingOffcutIds] = useState<string[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('disabled');
  const [syncError, setSyncError] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<MainTabId>('measurements');

  // Modals state
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [projectsModalCreateMode, setProjectsModalCreateMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<ControlCenterTab>('accessories');

  const [pieceModalOpen, setPieceModalOpen] = useState(false);
  const [editingPiece, setEditingPiece] = useState<PieceItem | null>(null);
  const [newPieceCategory, setNewPieceCategory] =
    useState<PieceCategory>('window');

  const [accessoriesPiece, setAccessoriesPiece] = useState<PieceItem | null>(
    null
  );

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Refs for debounced cloud sync loop protection
  const isApplyingRemoteRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const manualSignOutRef = useRef(false);
  const wasOnlineRef = useRef(isOnline);
  const previousUserIdRef = useRef<string | null>(null);
  const runCloudSyncRef = useRef<(manual?: boolean) => Promise<void>>(
    async () => {}
  );
  const latestStateRef = useRef({
    authUser,
    offlineSession,
    appData,
    configUpdatedAt,
    cloudSync,
    deletedProjectIds,
    deletedOffcutIds,
    pendingOffcutIds,
    isOnline,
  });
  latestStateRef.current = {
    authUser,
    offlineSession,
    appData,
    configUpdatedAt,
    cloudSync,
    deletedProjectIds,
    deletedOffcutIds,
    pendingOffcutIds,
    isOnline,
  };

  const clearInMemoryUserState = useCallback((closingUserId?: string | null) => {
    if (closingUserId) {
      closeUserDatabase(closingUserId);
    }
    setStorageReady(false);
    setAppData(createInitialAppData());
    setConfigUpdatedAt(new Date().toISOString());
    setDeletedProjectIds([]);
    setDeletedOffcutIds([]);
    setPendingOffcutIds([]);
    setBackupMeta(createDefaultBackupMeta());
    setSyncStatus('disabled');
    setSyncError(null);
    setActiveTab('measurements');
    setAccountModalOpen(false);
    setUsersModalOpen(false);
    setProjectsModalOpen(false);
    setSettingsOpen(false);
    setPieceModalOpen(false);
    setEditingPiece(null);
    setAccessoriesPiece(null);
    setConfirmState((s) => ({ ...s, open: false }));
  }, []);

  const markSessionNeedsReauth = useCallback((reason: string) => {
    setReauthRequired(true);
    setReauthReason(reason);
    const current = latestStateRef.current.offlineSession ?? loadOfflineSession();
    if (current) {
      const updated: OfflineSessionRecord = {
        ...current,
        needsReauth: true,
        reauthReason: reason,
      };
      saveOfflineSession(updated);
      setOfflineSession(updated);
    }
  }, []);

  const enforceForcedLogout = useCallback(
    async (reason: string) => {
      const closingId =
        latestStateRef.current.authUser?.id ?? previousUserIdRef.current ?? null;
      manualSignOutRef.current = true;
      clearOfflineSession();
      try {
        await signOutCurrentUser(latestStateRef.current.cloudSync);
      } catch {
        // Ignore network errors while wiping local session
      }
      // Strictly preserves IndexedDB local drafts for this user
      clearInMemoryUserState(closingId);
      previousUserIdRef.current = null;
      setOfflineSession(null);
      setServerAdminVerified(false);
      setOnlinePresenceIds(new Set());
      setReauthRequired(false);
      setReauthReason(undefined);
      setHasPendingSync(false);
      setForcedLogoutMessage(reason);
      setAuthUser(null);
      setAuthLoading(false);
      manualSignOutRef.current = false;
    },
    [clearInMemoryUserState]
  );

  // 1. Offline-First session restore & auth listener
  useEffect(() => {
    let cancelled = false;
    setAuthLoading(true);

    const cached = loadOfflineSession();
    const validCached = cached && !isOfflineSessionExpired(cached) ? cached : null;
    if (cached && !validCached) {
      clearOfflineSession();
    }

    const restoreFromValidCache = (session: OfflineSessionRecord) => {
      previousUserIdRef.current = session.user.id;
      setOfflineSession(session);
      setAuthUser(session.user);
      setReauthRequired(Boolean(session.needsReauth));
      setReauthReason(session.reauthReason);
      setAuthLoading(false);
    };

    const refreshAndSaveSession = async (
      user: AuthUser,
      base?: OfflineSessionRecord | null
    ) => {
      const nowIso = new Date().toISOString();
      const duration = base?.durationDays ?? loadSessionDurationPreference();
      const tokenVersion =
        typeof user.tokenVersion === 'number' && Number.isFinite(user.tokenVersion)
          ? user.tokenVersion
          : (base?.tokenVersion ?? 1);
      const record =
        base && base.user.id === user.id
          ? {
              ...base,
              user,
              tokenVersion,
              lastVerifiedAt: nowIso,
              expiresAt: computeExpiresAt(duration, Date.parse(nowIso)),
              needsReauth: false,
              reauthReason: undefined,
            }
          : await createOfflineSessionRecord({ ...user, tokenVersion }, duration, nowIso);
      if (cancelled) return;
      saveOfflineSession(record);
      setOfflineSession(record);
      setReauthRequired(false);
      setReauthReason(undefined);
    };

    // Offline startup: open directly from cached non-expired session without blocking
    // Note: serverAdminVerified stays false until online public.is_admin() confirms identity
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setServerAdminVerified(false);
      if (validCached) {
        restoreFromValidCache(validCached);
      } else {
        setAuthUser(null);
        setOfflineSession(null);
        setAuthLoading(false);
      }
    } else {
      getCurrentAuthSession()
        .then(async (res) => {
          if (cancelled) return;
          if (res.user) {
            const verification = await verifyRemoteAccountSession(
              res.user.id,
              undefined,
              validCached?.tokenVersion
            );
            if (cancelled) return;
            if (verification.status === 'revoked') {
              await enforceForcedLogout(
                verification.reason ?? ACCOUNT_BANNED_MESSAGE
              );
              return;
            }
            const finalUser =
              verification.status === 'valid' && verification.user
                ? verification.user
                : res.user;
            setServerAdminVerified(
              verification.status === 'valid' &&
                isPrimaryAdminEmail(finalUser.email) &&
                Boolean(verification.isAdminVerified)
            );
            previousUserIdRef.current = finalUser.id;
            setAuthUser(finalUser);
            await refreshAndSaveSession(finalUser, validCached);
            setAuthLoading(false);
            return;
          }

          if (res.isNetworkError && validCached) {
            setServerAdminVerified(false);
            restoreFromValidCache(validCached);
            return;
          }

          if (validCached) {
            const verification = await verifyRemoteAccountSession(
              validCached.user.id,
              undefined,
              validCached.tokenVersion
            );
            if (cancelled) return;
            if (verification.status === 'revoked') {
              await enforceForcedLogout(
                verification.reason ?? ACCOUNT_BANNED_MESSAGE
              );
              return;
            }
            if (verification.status === 'offline') {
              setServerAdminVerified(false);
              restoreFromValidCache(validCached);
              return;
            }
            if (verification.status === 'valid' && verification.user) {
              setServerAdminVerified(
                isPrimaryAdminEmail(verification.user.email) &&
                  Boolean(verification.isAdminVerified)
              );
              previousUserIdRef.current = verification.user.id;
              setAuthUser(verification.user);
              await refreshAndSaveSession(verification.user, validCached);
              setAuthLoading(false);
              return;
            }
            // Server invalidated/revoked account: keep local drafts accessible with clear banner
            setServerAdminVerified(false);
            const reason =
              verification.reason ??
              'تغيّرت بيانات حسابك أو انتهت صلاحية الجلسة على الخادم. مسوداتك المحلية محفوظة بأمان.';
            const flagged: OfflineSessionRecord = {
              ...validCached,
              needsReauth: true,
              reauthReason: reason,
            };
            saveOfflineSession(flagged);
            restoreFromValidCache(flagged);
            return;
          }

          setServerAdminVerified(false);
          setAuthUser(null);
          setOfflineSession(null);
          setReauthRequired(false);
          setReauthReason(undefined);
          setAuthLoading(false);
        })
        .catch(() => {
          if (cancelled) return;
          setServerAdminVerified(false);
          if (validCached) {
            restoreFromValidCache(validCached);
          } else {
            setAuthUser(null);
            setOfflineSession(null);
            setAuthLoading(false);
          }
        });
    }

    const unsubscribe = subscribeToAuthChanges(null, (nextUser, event) => {
      if (cancelled) return;
      const prevId = previousUserIdRef.current;

      if (!nextUser || event === 'SIGNED_OUT') {
        if (manualSignOutRef.current) {
          return;
        }
        const localSession = loadOfflineSession();
        const hasValidLocal =
          localSession && !isOfflineSessionExpired(localSession);

        // Never kick offline users out when background token refresh fails without internet
        if (
          hasValidLocal &&
          typeof navigator !== 'undefined' &&
          navigator.onLine === false
        ) {
          return;
        }

        // When online and server ends/revokes the session, preserve local drafts & show re-auth banner
        if (hasValidLocal && prevId === localSession.user.id) {
          setServerAdminVerified(false);
          markSessionNeedsReauth(
            'انتهت صلاحية جلسة الخادم أو تم إنهاء الدخول من جهاز آخر. مسوداتك المحلية محفوظة بأمان.'
          );
          setAuthLoading(false);
          return;
        }

        if (prevId) {
          clearInMemoryUserState(prevId);
        }
        clearOfflineSession();
        previousUserIdRef.current = null;
        setServerAdminVerified(false);
        setOnlinePresenceIds(new Set());
        setOfflineSession(null);
        setAuthUser(null);
        setReauthRequired(false);
        setReauthReason(undefined);
        setHasPendingSync(false);
        setAuthLoading(false);
        return;
      }

      if (prevId && prevId !== nextUser.id) {
        clearInMemoryUserState(prevId);
        setServerAdminVerified(false);
      }
      previousUserIdRef.current = nextUser.id;
      setAuthUser(nextUser);
      const localSession = loadOfflineSession();
      void refreshAndSaveSession(
        nextUser,
        localSession && localSession.user.id === nextUser.id
          ? localSession
          : null
      );
      if (isPrimaryAdminEmail(nextUser.email) && navigator.onLine) {
        void checkIsServerAdmin().then((res) => {
          if (!cancelled && latestStateRef.current.authUser?.id === nextUser.id) {
            setServerAdminVerified(res.ok && res.isAdmin);
          }
        });
      } else {
        setServerAdminVerified(false);
      }
      setAuthLoading(false);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [clearInMemoryUserState, markSessionNeedsReauth, enforceForcedLogout]);

  // 2. Hydrate strictly from the signed-in user's isolated Dexie IndexedDB
  useEffect(() => {
    const userId = authUser?.id;
    if (!userId) {
      return;
    }

    let cancelled = false;
    setStorageReady(false);

    loadPersistedState(userId, authUser.workshopName)
      .then((hydrated) => {
        if (cancelled) return;
        isApplyingRemoteRef.current = true;
        setAppData(hydrated.appData);
        setConfigUpdatedAt(hydrated.configUpdatedAt);
        setCloudSync(hydrated.cloudSync);
        setBackupMeta(hydrated.backupMeta);
        setDeletedProjectIds(hydrated.deletedProjectIds);
        setDeletedOffcutIds(hydrated.deletedOffcutIds);
        setPendingOffcutIds(hydrated.pendingOffcutIds);
        setStorageEngine(hydrated.storageEngine);
        setSyncStatus(
          hydrated.cloudSync.enabled
            ? navigator.onLine
              ? 'synced'
              : 'offline_pending'
            : 'disabled'
        );
        setStorageReady(true);
        window.setTimeout(() => {
          if (cancelled) return;
          isApplyingRemoteRef.current = false;
          if (!navigator.onLine) return;

          if (hydrated.cloudSync.enabled) {
            void runCloudSyncRef.current(false);
          } else {
            // Even if full sync is disabled, reconcile offcuts against Supabase on startup
            // so an empty remote table always clears any stale cached offcuts in localStorage/IndexedDB.
            void fetchUserOffcutsFromSupabase(userId, hydrated.cloudSync).then(
              async (res) => {
                if (cancelled || latestStateRef.current.authUser?.id !== userId) {
                  return;
                }
                if (!res.ok) return;
                const currentPending = latestStateRef.current.pendingOffcutIds;
                if (res.activeCount === 0 && currentPending.length === 0) {
                  await clearLocalOffcutsStorage(userId);
                  isApplyingRemoteRef.current = true;
                  setAppData((prev) =>
                    (prev.offcuts?.length ?? 0) === 0 ? prev : { ...prev, offcuts: [] }
                  );
                  window.setTimeout(() => {
                    isApplyingRemoteRef.current = false;
                  }, 120);
                }
              }
            );
          }
        }, 60);
      })
      .catch(() => {
        if (cancelled) return;
        setStorageEngine('localstorage');
        setStorageReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [authUser?.id, authUser?.workshopName]);

  // 3. Auto-persist every appData change to the signed-in user's isolated IndexedDB (+ per-user localStorage mirror)
  useEffect(() => {
    if (!storageReady || !authUser?.id) return;
    void persistAppData(authUser.id, appData, configUpdatedAt);
  }, [authUser?.id, appData, configUpdatedAt, storageReady]);

  const notify = useCallback(
    (message: string, type: ToastMessage['type'] = 'success') => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const runCloudSync = useCallback(
    async (manual = false) => {
      const snap = latestStateRef.current;
      const userId = snap.authUser?.id;
      if (!userId) {
        setSyncStatus('disabled');
        return;
      }
      if (!snap.cloudSync.enabled) {
        setSyncStatus('disabled');
        return;
      }

      const creds = getEffectiveSupabaseCredentials(snap.cloudSync);
      if (!creds.url || !creds.anonKey) {
        setSyncStatus('error');
        setSyncError('المزامنة السحابية غير متوفرة حالياً.');
        if (manual) {
          notify('المزامنة السحابية غير متوفرة حالياً.', 'error');
        }
        return;
      }

      if (!snap.isOnline) {
        setSyncStatus('offline_pending');
        setSyncError(null);
        if (manual) {
          notify(
            'أنت غير متصل بالإنترنت — ستتم المزامنة تلقائياً عند العودة.',
            'warning'
          );
        }
        return;
      }

      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const result = await syncWithSupabase({
          userId,
          settings: snap.cloudSync,
          localData: snap.appData,
          localConfigUpdatedAt: snap.configUpdatedAt,
          deletedProjectIds: snap.deletedProjectIds,
          deletedOffcutIds: snap.deletedOffcutIds,
          pendingOffcutIds: snap.pendingOffcutIds,
        });

        // Abort applying results if user signed out or switched mid-sync
        if (latestStateRef.current.authUser?.id !== userId) {
          return;
        }

        if (!result.ok || !result.mergedData) {
          if (result.authInvalid) {
            const msg =
              result.error ??
              'تغيّرت صلاحية حسابك على الخادم. مسوداتك المحلية محفوظة بأمان.';
            markSessionNeedsReauth(msg);
            setSyncStatus('error');
            setSyncError(msg);
            if (manual) {
              notify(msg, 'warning');
            }
            return;
          }
          if (result.isNetworkError) {
            setSyncStatus('offline_pending');
            setSyncError(null);
            setHasPendingSync(true);
            if (manual) {
              notify(
                'تعذر الوصول للإنترنت — جميع تغييراتك محفوظة محلياً وستُزامَن تلقائياً.',
                'warning'
              );
            }
            return;
          }
          setSyncStatus('error');
          setSyncError(result.error ?? 'تعذرت المزامنة');
          if (manual) {
            notify(result.error ?? 'فشلت المزامنة السحابية.', 'error');
          }
          return;
        }

        isApplyingRemoteRef.current = true;
        setAppData(result.mergedData);
        if (result.configUpdatedAt) {
          setConfigUpdatedAt(result.configUpdatedAt);
        }
        setDeletedProjectIds([]);
        void saveDeletedProjectIds(userId, []);
        if (result.offcutsClearedFromRemote) {
          void clearLocalOffcutsStorage(userId);
        }
        if (result.offcutsSynced) {
          setDeletedOffcutIds([]);
          void saveDeletedOffcutIds(userId, []);
          setPendingOffcutIds([]);
          void savePendingOffcutIds(userId, []);
        }

        const updatedSync: CloudSyncSettings = {
          ...latestStateRef.current.cloudSync,
          lastSyncedAt: result.syncedAt ?? new Date().toISOString(),
        };
        setCloudSync(updatedSync);
        void saveCloudSyncSettings(userId, updatedSync);

        // Update session verification timestamp on successful sync
        const curSession = latestStateRef.current.offlineSession;
        if (curSession && curSession.user.id === userId) {
          const verifiedIso = result.syncedAt ?? new Date().toISOString();
          const refreshed: OfflineSessionRecord = {
            ...curSession,
            lastVerifiedAt: verifiedIso,
            needsReauth: false,
            reauthReason: undefined,
          };
          saveOfflineSession(refreshed);
          setOfflineSession(refreshed);
        }

        setHasPendingSync(false);
        setReauthRequired(false);
        setReauthReason(undefined);
        setSyncStatus('synced');
        setSyncError(null);

        window.setTimeout(() => {
          isApplyingRemoteRef.current = false;
        }, 150);

        if (manual) {
          if (result.offcutsSyncWarning) {
            notify(result.offcutsSyncWarning, 'warning');
          } else {
            notify('تمت المزامنة السحابية لحسابك بنجاح.');
          }
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'فشلت المزامنة السحابية.';
        setSyncStatus('error');
        setSyncError(msg);
        if (manual) {
          notify(msg, 'error');
        }
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [notify, markSessionNeedsReauth]
  );

  runCloudSyncRef.current = runCloudSync;

  // Debounced auto-sync whenever data changes and user is authenticated + Cloud Sync enabled
  useEffect(() => {
    if (!authUser?.id || !storageReady || !cloudSync.enabled) {
      if (!cloudSync.enabled) {
        setSyncStatus('disabled');
        setHasPendingSync(false);
      }
      return;
    }
    if (isApplyingRemoteRef.current) return;

    setHasPendingSync(true);

    if (!isOnline) {
      setSyncStatus('offline_pending');
      return;
    }

    if (reauthRequired) {
      return;
    }

    const timer = window.setTimeout(() => {
      void runCloudSync(false);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    authUser?.id,
    appData,
    configUpdatedAt,
    deletedProjectIds,
    deletedOffcutIds,
    cloudSync.enabled,
    cloudSync.supabaseUrl,
    cloudSync.supabaseAnonKey,
    isOnline,
    storageReady,
    reauthRequired,
    runCloudSync,
  ]);

  // Verify account state (isActive + tokenVersion) & auto-sync on reconnect
  useEffect(() => {
    const cameBackOnline = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;
    if (!cameBackOnline || !authUser?.id) return;

    let cancelled = false;
    const expectedUserId = authUser.id;
    const localTokenVersion =
      latestStateRef.current.offlineSession?.tokenVersion ??
      authUser.tokenVersion;

    verifyRemoteAccountSession(
      expectedUserId,
      latestStateRef.current.cloudSync,
      localTokenVersion
    )
      .then(async (res) => {
        if (cancelled || latestStateRef.current.authUser?.id !== expectedUserId) {
          return;
        }
        if (res.status === 'revoked') {
          await enforceForcedLogout(res.reason ?? ACCOUNT_BANNED_MESSAGE);
          return;
        }
        if (res.status === 'invalid') {
          setServerAdminVerified(false);
          const reason =
            res.reason ??
            'تغيّرت بيانات حسابك أو تم تعطيله على الخادم. مسوداتك المحلية محفوظة بأمان.';
          markSessionNeedsReauth(reason);
          notify(
            'تغيّرت حالة حسابك على الخادم — مسوداتك المحلية محفوظة بأمان.',
            'warning'
          );
          return;
        }
        if (res.status === 'valid') {
          const nowIso = new Date().toISOString();
          const cur = latestStateRef.current.offlineSession;
          const nextUser = res.user ?? cur?.user;
          const verifiedAdmin = Boolean(
            nextUser &&
              isPrimaryAdminEmail(nextUser.email) &&
              res.isAdminVerified
          );
          setServerAdminVerified(verifiedAdmin);
          if (!verifiedAdmin) {
            setUsersModalOpen(false);
          }
          if (nextUser) {
            setAuthUser(nextUser);
          }
          if (cur && cur.user.id === expectedUserId) {
            const refreshed: OfflineSessionRecord = {
              ...cur,
              user: nextUser ?? cur.user,
              tokenVersion:
                nextUser?.tokenVersion ?? cur.tokenVersion ?? 1,
              lastVerifiedAt: nowIso,
              needsReauth: false,
              reauthReason: undefined,
            };
            saveOfflineSession(refreshed);
            setOfflineSession(refreshed);
          }
          setReauthRequired(false);
          setReauthReason(undefined);
          if (latestStateRef.current.cloudSync.enabled) {
            notify('عاد الاتصال بالإنترنت — جاري مزامنة التغييرات المعلّقة...', 'info');
            void runCloudSyncRef.current(false);
          } else {
            notify('عاد الاتصال بالإنترنت.', 'info');
          }
        }
      })
      .catch(() => {
        // Stay gracefully in current state if verification fails unexpectedly
      });

    return () => {
      cancelled = true;
    };
  }, [isOnline, authUser?.id, markSessionNeedsReauth, enforceForcedLogout, notify]);

  // Realtime Presence + 30s last_seen heartbeat + instant kick/ban listener
  useEffect(() => {
    if (!authUser || !authUser.id || !isOnline) {
      setOnlinePresenceIds(new Set());
      return;
    }

    const localTokenVer =
      latestStateRef.current.offlineSession?.tokenVersion ??
      authUser.tokenVersion;

    const cleanup = startUserPresenceSession({
      user: authUser,
      localTokenVersion: localTokenVer,
      settings: latestStateRef.current.cloudSync,
      onPresenceChange: (ids) => {
        setOnlinePresenceIds(ids);
      },
      onUserTableChange: () => {
        setAdminRealtimeTick((n) => n + 1);
      },
      onKicked: (reason) => {
        void enforceForcedLogout(reason);
      },
    });

    return cleanup;
  }, [authUser, isOnline, enforceForcedLogout]);

  // Periodic online check (throttled on window focus / visibility) to enforce admin suspend & force logout promptly
  useEffect(() => {
    if (!authUser?.id || !isOnline) return;
    let lastCheckedAt = Date.now();
    const MIN_INTERVAL_MS = 60_000;

    const runCheck = () => {
      if (!navigator.onLine) return;
      if (Date.now() - lastCheckedAt < MIN_INTERVAL_MS) return;
      lastCheckedAt = Date.now();
      const expectedId = latestStateRef.current.authUser?.id;
      if (!expectedId) return;
      const localTokenVer =
        latestStateRef.current.offlineSession?.tokenVersion ??
        latestStateRef.current.authUser?.tokenVersion;
      void verifyRemoteAccountSession(
        expectedId,
        latestStateRef.current.cloudSync,
        localTokenVer
      ).then((res) => {
        if (latestStateRef.current.authUser?.id !== expectedId) return;
        if (res.status === 'revoked') {
          void enforceForcedLogout(res.reason ?? ACCOUNT_BANNED_MESSAGE);
        } else if (res.status === 'valid' && res.user) {
          const verifiedAdmin =
            isPrimaryAdminEmail(res.user.email) && Boolean(res.isAdminVerified);
          setServerAdminVerified(verifiedAdmin);
          if (!verifiedAdmin) {
            setUsersModalOpen(false);
          }
          setAuthUser(res.user);
          const cur = latestStateRef.current.offlineSession;
          if (cur && cur.user.id === expectedId) {
            const refreshed: OfflineSessionRecord = {
              ...cur,
              user: res.user,
              tokenVersion: res.user.tokenVersion ?? cur.tokenVersion ?? 1,
              lastVerifiedAt: new Date().toISOString(),
            };
            saveOfflineSession(refreshed);
            setOfflineSession(refreshed);
          }
        }
      });
    };

    window.addEventListener('focus', runCheck);
    const interval = window.setInterval(runCheck, 5 * 60_000);
    return () => {
      window.removeEventListener('focus', runCheck);
      window.clearInterval(interval);
    };
  }, [authUser?.id, isOnline, enforceForcedLogout]);

  const handleUpdateCloudSync = useCallback(
    (next: CloudSyncSettings) => {
      setCloudSync(next);
      if (authUser?.id) {
        void saveCloudSyncSettings(authUser.id, next);
      }
      if (!next.enabled) {
        setSyncStatus('disabled');
        setSyncError(null);
        setHasPendingSync(false);
      }
    },
    [authUser?.id]
  );

  const handleUpdateSessionDuration = useCallback(
    (days: SessionDurationDays) => {
      saveSessionDurationPreference(days);
      setOfflineSession((prev) => {
        if (!prev) return prev;
        const updated: OfflineSessionRecord = {
          ...prev,
          durationDays: days,
          expiresAt: computeExpiresAt(days),
        };
        saveOfflineSession(updated);
        return updated;
      });
      notify('تم تحديث مدة صلاحية الجلسة المحلية بنجاح.', 'info');
    },
    [notify]
  );

  const handleReauthenticate = useCallback(async () => {
    const closingId = authUser?.id ?? null;
    manualSignOutRef.current = true;
    clearOfflineSession();
    try {
      await signOutCurrentUser(cloudSync);
    } catch {
      // Ignore network errors while navigating back to login
    }
    // Note: clearInMemoryUserState does NOT delete IndexedDB drafts
    clearInMemoryUserState(closingId);
    previousUserIdRef.current = null;
    setOfflineSession(null);
    setReauthRequired(false);
    setReauthReason(undefined);
    setHasPendingSync(false);
    setAuthUser(null);
    manualSignOutRef.current = false;
    notify('مسوداتك المحلية محفوظة بأمان. سجّل الدخول للمتابعة والمزامنة.', 'info');
  }, [authUser?.id, cloudSync, clearInMemoryUserState, notify]);

  const handleSignOut = useCallback(async () => {
    const closingId = authUser?.id ?? null;
    manualSignOutRef.current = true;
    clearOfflineSession();
    try {
      await signOutCurrentUser(cloudSync);
    } catch {
      // Even if network fails, clear local session and memory immediately
    }
    clearInMemoryUserState(closingId);
    previousUserIdRef.current = null;
    setServerAdminVerified(false);
    setOnlinePresenceIds(new Set());
    setOfflineSession(null);
    setReauthRequired(false);
    setReauthReason(undefined);
    setForcedLogoutMessage(null);
    setHasPendingSync(false);
    setAuthUser(null);
    manualSignOutRef.current = false;
    notify(
      'تم تسجيل الخروج ومسح الجلسة المحلية. سيلزم توفر الإنترنت لتسجيل الدخول من جديد.',
      'info'
    );
  }, [authUser?.id, cloudSync, clearInMemoryUserState, notify]);

  const activeProject = useMemo(() => {
    if (!appData.activeProjectId) return null;
    return (
      appData.projects.find((p) => p.id === appData.activeProjectId) ?? null
    );
  }, [appData.projects, appData.activeProjectId]);

  const projectSummary = useMemo(() => {
    if (!activeProject) return null;
    return calculateProjectSummary(activeProject, appData.config);
  }, [activeProject, appData.config]);

  const showBackupReminder = useMemo(
    () =>
      storageReady &&
      shouldShowBackupReminder(
        backupMeta,
        appData.projects.length > 0,
        cloudSync.enabled
      ),
    [storageReady, backupMeta, appData.projects.length, cloudSync.enabled]
  );

  const daysSinceBackup = useMemo(
    () => getDaysSinceLastBackup(backupMeta),
    [backupMeta]
  );

  const updateActiveProject = useCallback(
    (updater: (proj: Project) => Project) => {
      setAppData((prev) => {
        if (!prev.activeProjectId) return prev;
        return {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === prev.activeProjectId
              ? { ...updater(p), updatedAt: new Date().toISOString() }
              : p
          ),
        };
      });
    },
    []
  );

  const handlePatchActiveProject = useCallback(
    (patch: Partial<Project>) => {
      updateActiveProject((p) => ({ ...p, ...patch }));
    },
    [updateActiveProject]
  );

  const handleUpdateConfig = useCallback((nextConfig: AppConfig) => {
    setAppData((prev) => ({ ...prev, config: nextConfig }));
    setConfigUpdatedAt(new Date().toISOString());
  }, []);

  const handleUpdateCuttingSettings = useCallback(
    (patch: Partial<CuttingSettings>) => {
      setAppData((prev) => ({
        ...prev,
        config: {
          ...prev.config,
          cutting: {
            ...prev.config.cutting,
            ...patch,
          },
        },
      }));
      setConfigUpdatedAt(new Date().toISOString());
    },
    []
  );

  const handleChangeOffcuts = useCallback(
    (nextOffcuts: AluminumOffcut[], newlyDeletedIds?: string[]) => {
      const cleanNext = sanitizeOffcuts(nextOffcuts);
      const prevOffcuts = sanitizeOffcuts(latestStateRef.current.appData.offcuts);
      const prevById = new Map(prevOffcuts.map((o) => [o.id, o]));
      const touchedIds: string[] = [];
      for (const item of cleanNext) {
        const prevItem = prevById.get(item.id);
        if (
          !prevItem ||
          prevItem.profile !== item.profile ||
          (prevItem.aluminumType ?? '') !== (item.aluminumType ?? '') ||
          prevItem.colorId !== item.colorId ||
          (prevItem.colorName ?? '') !== (item.colorName ?? '') ||
          prevItem.lengthCm !== item.lengthCm ||
          prevItem.qty !== item.qty ||
          (prevItem.note ?? '') !== (item.note ?? '')
        ) {
          touchedIds.push(item.id);
        }
      }

      const deletedSet = new Set(newlyDeletedIds ?? []);

      setAppData((prev) => ({ ...prev, offcuts: cleanNext }));

      if (touchedIds.length > 0 || deletedSet.size > 0) {
        setPendingOffcutIds((prev) => {
          const next = Array.from(
            new Set([
              ...prev.filter((id) => !deletedSet.has(id)),
              ...touchedIds,
            ])
          );
          if (authUser?.id) {
            void savePendingOffcutIds(authUser.id, next);
          }
          return next;
        });
      }

      if (newlyDeletedIds && newlyDeletedIds.length > 0) {
        setDeletedOffcutIds((prev) => {
          const merged = Array.from(new Set([...prev, ...newlyDeletedIds]));
          if (authUser?.id) {
            void saveDeletedOffcutIds(authUser.id, merged);
          }
          return merged;
        });
      }
    },
    [authUser?.id]
  );

  const handleApplyOffcutsPlan = useCallback(
    (planSummary: ProjectOffcutPlanSummary) => {
      if (!activeProject) return;
      const nowIso = new Date().toISOString();
      const currentOffcuts = sanitizeOffcuts(appData.offcuts);
      const prevById = new Map(currentOffcuts.map((o) => [o.id, o]));
      // Strictly deduct consumed inventory offcuts ONLY — never auto-add leftovers!
      const res = applyCuttingPlanToOffcuts({
        currentOffcuts,
        planSummary,
        aluminumType: activeProject.aluminumType ?? '',
        colorId: activeProject.aluminumColorId ?? '',
        colorName: resolveColorLabel(
          activeProject.aluminumColorId,
          undefined,
          appData.config.aluminumColors
        ),
        colorList: appData.config.aluminumColors,
        projectName: activeProject.name,
        minReusableOffcut: appData.config.cutting.minReusableOffcut,
        includeShortenedOffcutLeftovers: false,
        includeNewBarLeftovers: false,
        idFactory: (prefix) => generateId(prefix),
        nowIso,
      });

      const cleanNext = sanitizeOffcuts(res.nextOffcuts);
      const touchedIds = cleanNext
        .filter((item) => {
          const prevItem = prevById.get(item.id);
          return !prevItem || prevItem.qty !== item.qty || prevItem.updatedAt !== item.updatedAt;
        })
        .map((item) => item.id);
      const deletedSet = new Set(res.deletedOffcutIds);

      setAppData((prev) => ({
        ...prev,
        offcuts: cleanNext,
        projects: prev.projects.map((p) =>
          p.id === prev.activeProjectId
            ? { ...p, offcutsAppliedAt: nowIso, updatedAt: nowIso }
            : p
        ),
      }));

      if (touchedIds.length > 0 || deletedSet.size > 0) {
        setPendingOffcutIds((prev) => {
          const next = Array.from(
            new Set([
              ...prev.filter((id) => !deletedSet.has(id)),
              ...touchedIds,
            ])
          );
          if (authUser?.id) {
            void savePendingOffcutIds(authUser.id, next);
          }
          return next;
        });
      }

      if (res.deletedOffcutIds.length > 0) {
        setDeletedOffcutIds((prev) => {
          const merged = Array.from(
            new Set([...prev, ...res.deletedOffcutIds])
          );
          if (authUser?.id) {
            void saveDeletedOffcutIds(authUser.id, merged);
          }
          return merged;
        });
      }

      notify(
        `تم اعتماد القص وخصم ${res.consumedInstancesCount} فضلة مستخدمة فقط (لم تُضف أي بواقي تلقائياً للمخزون).`
      );
    },
    [
      activeProject,
      appData.offcuts,
      appData.config.cutting.minReusableOffcut,
      appData.config.aluminumColors,
      authUser?.id,
      notify,
    ]
  );

  const handleSendLeftoversToOffcuts = useCallback(
    (planSummary: ProjectOffcutPlanSummary) => {
      if (!activeProject) return;
      const nowIso = new Date().toISOString();
      const currentOffcuts = sanitizeOffcuts(appData.offcuts);
      const prevById = new Map(currentOffcuts.map((o) => [o.id, o]));
      const res = sendLeftoversToOffcuts({
        currentOffcuts,
        planSummary,
        aluminumType: activeProject.aluminumType ?? '',
        colorId: activeProject.aluminumColorId ?? '',
        colorName: resolveColorLabel(
          activeProject.aluminumColorId,
          undefined,
          appData.config.aluminumColors
        ),
        colorList: appData.config.aluminumColors,
        projectName: activeProject.name,
        minReusableOffcut: appData.config.cutting.minReusableOffcut,
        includeShortenedOffcutLeftovers: true,
        includeNewBarLeftovers: true,
        idFactory: (prefix) => generateId(prefix),
        nowIso,
      });

      if (res.totalAddedCount === 0) {
        notify('لا توجد بواقي صالحة لإرسالها إلى المخزون.', 'info');
        return;
      }

      const cleanNext = sanitizeOffcuts(res.nextOffcuts);
      const touchedIds = cleanNext
        .filter((item) => {
          const prevItem = prevById.get(item.id);
          return !prevItem || prevItem.qty !== item.qty || prevItem.updatedAt !== item.updatedAt;
        })
        .map((item) => item.id);

      setAppData((prev) => ({
        ...prev,
        offcuts: cleanNext,
      }));

      if (touchedIds.length > 0) {
        setPendingOffcutIds((prev) => {
          const next = Array.from(new Set([...prev, ...touchedIds]));
          if (authUser?.id) {
            void savePendingOffcutIds(authUser.id, next);
          }
          return next;
        });
      }

      notify(
        `تم إرسال ${res.totalAddedCount} قطعة من البواقي إلى مخزون الفضلات يدوياً.`
      );
    },
    [
      activeProject,
      appData.offcuts,
      appData.config.cutting.minReusableOffcut,
      appData.config.aluminumColors,
      authUser?.id,
      notify,
    ]
  );

  // Project CRUD
  const handleCreateProject = (input: {
    name: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    aluminumType: string;
    aluminumColorId: string;
    weightSystemId: string;
    abajourType: string;
  }) => {
    const now = new Date().toISOString();
    const newProj: Project = {
      id: generateId('proj'),
      name: input.name,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      customerAddress: input.customerAddress,
      createdAt: now,
      updatedAt: now,
      aluminumType: input.aluminumType,
      aluminumColorId: input.aluminumColorId,
      weightSystemId: input.weightSystemId,
      abajourType: input.abajourType,
      weightPricingMode: 'bars_6m',
      discount: 0,
      notes: '',
      pieces: [],
      kitchenItems: [],
      accordionItems: [],
      payments: [],
      materialOverrides: {},
    };
    setAppData((prev) => ({
      ...prev,
      projects: [newProj, ...prev.projects],
      activeProjectId: newProj.id,
    }));
    setActiveTab('measurements');
    notify(`تم إنشاء مشروع «${newProj.name}» بنجاح.`);
  };

  const handleDuplicateProject = (id: string) => {
    const target = appData.projects.find((p) => p.id === id);
    if (!target) return;
    const now = new Date().toISOString();
    const copy: Project = {
      ...JSON.parse(JSON.stringify(target)),
      id: generateId('proj'),
      name: `${target.name} (نسخة)`,
      createdAt: now,
      updatedAt: now,
    };
    setAppData((prev) => ({
      ...prev,
      projects: [copy, ...prev.projects],
      activeProjectId: copy.id,
    }));
    notify('تم تكرار المشروع بنجاح.');
  };

  const handleDeleteProject = (id: string) => {
    const target = appData.projects.find((p) => p.id === id);
    if (!target) return;
    setConfirmState({
      open: true,
      title: 'حذف المشروع',
      message: `هل أنت متأكد من حذف مشروع «${target.name}» نهائياً؟ لا يمكن التراجع عن هذا الإجراء.`,
      onConfirm: () => {
        setAppData((prev) => {
          const remaining = prev.projects.filter((p) => p.id !== id);
          const nextActive =
            prev.activeProjectId === id
              ? remaining[0]?.id ?? null
              : prev.activeProjectId;
          return { ...prev, projects: remaining, activeProjectId: nextActive };
        });
        setDeletedProjectIds((prev) => {
          const next = prev.includes(id) ? prev : [...prev, id];
          if (authUser?.id) {
            void saveDeletedProjectIds(authUser.id, next);
          }
          return next;
        });
        setConfirmState((s) => ({ ...s, open: false }));
        notify('تم حذف المشروع.', 'info');
      },
    });
  };

  const handleLoadSampleProject = () => {
    const sample = createSampleProject();
    setAppData((prev) => ({
      ...prev,
      projects: [sample, ...prev.projects],
      activeProjectId: sample.id,
    }));
    setActiveTab('measurements');
    notify('تم تحميل المشروع التجريبي بنجاح.');
  };

  const markBackupDone = () => {
    const nextMeta: BackupMeta = {
      ...backupMeta,
      lastBackupAt: new Date().toISOString(),
      reminderDismissedUntil: null,
    };
    setBackupMeta(nextMeta);
    if (authUser?.id) {
      void saveBackupMeta(authUser.id, nextMeta);
    }
  };

  const handleSnoozeBackupReminder = () => {
    const snoozeUntil = new Date(
      Date.now() + BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    const nextMeta: BackupMeta = {
      ...backupMeta,
      reminderDismissedUntil: snoozeUntil,
    };
    setBackupMeta(nextMeta);
    if (authUser?.id) {
      void saveBackupMeta(authUser.id, nextMeta);
    }
    notify('سنذكّرك بالنسخ الاحتياطي بعد 7 أيام.', 'info');
  };

  // Backup Export / Import
  const handleExportProject = (proj: Project) => {
    downloadJson(`project_${proj.name.replace(/\s+/g, '_')}.json`, proj);
    notify('تم تصدير ملف المشروع بصيغة JSON.');
  };

  const handleExportFullBackup = () => {
    downloadJson(
      `aluminum_workshop_backup_${new Date().toISOString().slice(0, 10)}.json`,
      appData
    );
    markBackupDone();
    notify('تم تصدير النسخة الاحتياطية الكاملة للنظام.');
  };

  const handleImportJsonText = (text: string) => {
    const parsed = parseBackupJson(text);
    if (parsed.error) {
      notify(parsed.error, 'error');
      return;
    }
    if (parsed.kind === 'full' && parsed.data) {
      setAppData(parsed.data);
      setConfigUpdatedAt(new Date().toISOString());
      notify('تم استيراد النسخة الاحتياطية الكاملة للنظام بنجاح.');
      setProjectsModalOpen(false);
    } else if (parsed.kind === 'project' && parsed.project) {
      const impProj = parsed.project;
      setAppData((prev) => ({
        ...prev,
        projects: [impProj, ...prev.projects],
        activeProjectId: impProj.id,
      }));
      notify(`تم استيراد مشروع «${impProj.name}» بنجاح.`);
      setProjectsModalOpen(false);
    }
  };

  // Piece CRUD
  const handleSavePiece = (piece: PieceItem) => {
    updateActiveProject((proj) => {
      const exists = proj.pieces.some((p) => p.id === piece.id);
      return {
        ...proj,
        pieces: exists
          ? proj.pieces.map((p) => (p.id === piece.id ? piece : p))
          : [...proj.pieces, piece],
      };
    });
    notify(
      editingPiece ? 'تم تحديث بيانات القطعة.' : 'تمت إضافة القطعة للمشروع.'
    );
  };

  const handleQuickUpdatePiece = (pieceId: string, patch: Partial<PieceItem>) => {
    updateActiveProject((proj) => ({
      ...proj,
      pieces: proj.pieces.map((p) =>
        p.id === pieceId ? { ...p, ...patch } : p
      ),
    }));
  };

  const handleDuplicatePiece = (pieceId: string) => {
    updateActiveProject((proj) => {
      const idx = proj.pieces.findIndex((p) => p.id === pieceId);
      if (idx < 0) return proj;
      const copy: PieceItem = {
        ...JSON.parse(JSON.stringify(proj.pieces[idx])),
        id: generateId('piece'),
        label: `${proj.pieces[idx].label} (نسخة)`,
      };
      const next = [...proj.pieces];
      next.splice(idx + 1, 0, copy);
      return { ...proj, pieces: next };
    });
    notify('تم تكرار القطعة.');
  };

  const handleDeletePiece = (pieceId: string) => {
    const target = activeProject?.pieces.find((p) => p.id === pieceId);
    if (!target) return;
    setConfirmState({
      open: true,
      title: 'حذف القطعة',
      message: `هل تريد حذف «${target.label}» من المشروع؟`,
      onConfirm: () => {
        updateActiveProject((proj) => ({
          ...proj,
          pieces: proj.pieces.filter((p) => p.id !== pieceId),
        }));
        setConfirmState((s) => ({ ...s, open: false }));
        notify('تم حذف القطعة.', 'info');
      },
    });
  };

  const handleSavePieceAccessories = (
    pieceId: string,
    overrides: PieceAccessoryOverride[]
  ) => {
    updateActiveProject((proj) => ({
      ...proj,
      pieces: proj.pieces.map((p) =>
        p.id === pieceId ? { ...p, accessoryOverrides: overrides } : p
      ),
    }));
    notify('تم حفظ تخصيص إكسسوارات هذه القطعة بنجاح.');
  };

  const handleUpdateMaterialOverride = (
    key: string,
    override: MaterialOverride | null
  ) => {
    updateActiveProject((proj) => {
      const next = { ...(proj.materialOverrides ?? {}) };
      if (override === null) {
        delete next[key];
      } else {
        next[key] = override;
      }
      return { ...proj, materialOverrides: next };
    });
  };

  const openNewProjectModal = () => {
    setProjectsModalCreateMode(true);
    setProjectsModalOpen(true);
  };

  const openProjectsListModal = () => {
    setProjectsModalCreateMode(false);
    setProjectsModalOpen(true);
  };

  const openSettingsAtTab = (tab: ControlCenterTab) => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  };

  // Auth Gate: show loading screen during session restore, or AuthScreen when unauthenticated
  if (authLoading) {
    return (
      <div className="min-h-screen w-full bg-slate-900 text-white flex flex-col items-center justify-center p-6 gap-4">
        <div className="w-12 h-12 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center">
          <Wrench className="w-6 h-6" />
        </div>
        <div className="flex items-center gap-2 text-sm font-bold text-slate-200">
          <RefreshCw className="w-4 h-4 text-amber-400 animate-spin" />
          <span>جاري التحقق من جلسة الحساب...</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <>
        <AuthScreen
          isOnline={isOnline}
          forcedLogoutMessage={forcedLogoutMessage}
          onAuthenticated={(user, durationDays) => {
            previousUserIdRef.current = user.id;
            setReauthRequired(false);
            setReauthReason(undefined);
            setForcedLogoutMessage(null);
            setServerAdminVerified(false);
            setAuthUser(user);
            void createOfflineSessionRecord(user, durationDays).then((record) => {
              saveOfflineSession(record);
              setOfflineSession(record);
            });
            if (isPrimaryAdminEmail(user.email)) {
              void checkIsServerAdmin().then((res) => {
                if (latestStateRef.current.authUser?.id === user.id) {
                  setServerAdminVerified(res.ok && res.isAdmin);
                }
              });
            }
            notify('مرحباً بك! تم تسجيل الدخول وحفظ الجلسة المحلية بأمان.');
          }}
        />
        <PWAUpdateBanner
          onOfflineReady={() =>
            notify('التطبيق جاهز للعمل بدون إنترنت.', 'info')
          }
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const canShowAdmin = Boolean(
    authUser && isPrimaryAdminEmail(authUser.email) && serverAdminVerified
  );

  // Single Source of Truth for offcuts shared by OffcutsInventoryTab & CuttingStockTab
  const safeOffcuts = sanitizeOffcuts(appData.offcuts);

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <Header
        workshop={appData.config.workshop}
        user={authUser}
        activeProject={activeProject}
        projectCount={appData.projects.length}
        cloudSyncEnabled={cloudSync.enabled}
        syncStatus={syncStatus}
        isOnline={isOnline}
        onOpenProjects={openProjectsListModal}
        onOpenSettings={() => openSettingsAtTab('accessories')}
        onOpenCloudSync={() => openSettingsAtTab('cloud')}
        onOpenAccount={() => setAccountModalOpen(true)}
        onOpenUsersManagement={
          canShowAdmin ? () => setUsersModalOpen(true) : undefined
        }
        onNewProject={openNewProjectModal}
        onNotifyInstalled={() => notify('تم تثبيت التطبيق على جهازك بنجاح!')}
      />

      {/* 6 Main Navigation Tabs (above the live KPI strip when a project is active) */}
      {activeProject && (
        <nav
          aria-label="التبويبات الرئيسية للورشة"
          className="no-print bg-slate-900 border-b border-slate-800"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div
              role="tablist"
              className="flex items-center gap-1 overflow-x-auto py-2"
            >
              {MAIN_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>
      )}

      {/* Live KPI Strip (always visible: $0.00 / 0 on Empty State, live numbers when active) */}
      <KpiStrip summary={projectSummary} workshop={appData.config.workshop} />

      {/* Offline Safe Notice + Pending Sync + Re-auth Alert + 7-Day Backup Reminder Banner */}
      <BackupReminderBanner
        showBackupReminder={showBackupReminder}
        daysSinceBackup={daysSinceBackup}
        isOnline={isOnline}
        cloudSyncEnabled={cloudSync.enabled}
        hasPendingSync={hasPendingSync}
        reauthRequired={reauthRequired}
        reauthReason={reauthReason}
        onExportNow={handleExportFullBackup}
        onSnoozeReminder={handleSnoozeBackupReminder}
        onOpenCloudSettings={() => openSettingsAtTab('cloud')}
        onSyncNow={() => void runCloudSync(true)}
        onReauthenticate={() => void handleReauthenticate()}
      />

      {/* Main Content Area */}
      {activeTab === 'offcuts' && (!activeProject || !projectSummary) ? (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('measurements')}
              className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
            >
              العودة للرئيسية
            </button>
          </div>
          <OffcutsInventoryTab
            offcuts={safeOffcuts}
            config={appData.config}
            onChangeOffcuts={handleChangeOffcuts}
            onUpdateCuttingSettings={handleUpdateCuttingSettings}
            onNotify={notify}
          />
        </main>
      ) : !activeProject || !projectSummary ? (
        <EmptyState
          onCreateFirstProject={openNewProjectModal}
          onOpenProjects={openProjectsListModal}
          onOpenSettings={() => openSettingsAtTab('accessories')}
          onOpenOffcuts={() => setActiveTab('offcuts')}
        />
      ) : (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
          {activeTab === 'measurements' && (
            <MeasurementsTab
              project={activeProject}
              summary={projectSummary}
              config={appData.config}
              onUpdateProject={handlePatchActiveProject}
              onAddPieceModal={(cat) => {
                setEditingPiece(null);
                setNewPieceCategory(cat ?? 'window');
                setPieceModalOpen(true);
              }}
              onEditPieceModal={(piece) => {
                setEditingPiece(piece);
                setPieceModalOpen(true);
              }}
              onEditPieceAccessories={(piece) => setAccessoriesPiece(piece)}
              onQuickUpdatePiece={handleQuickUpdatePiece}
              onDuplicatePiece={handleDuplicatePiece}
              onDeletePiece={handleDeletePiece}
            />
          )}

          {activeTab === 'kitchen' && (
            <KitchenAccordionTab
              summary={projectSummary}
              config={appData.config}
              kitchenItems={activeProject.kitchenItems}
              accordionItems={activeProject.accordionItems}
              onChangeKitchen={(kitchenItems) =>
                handlePatchActiveProject({ kitchenItems })
              }
              onChangeAccordion={(accordionItems) =>
                handlePatchActiveProject({ accordionItems })
              }
            />
          )}

          {activeTab === 'workshop' && (
            <WorkshopTab
              project={activeProject}
              summary={projectSummary}
              config={appData.config}
              onNotify={(msg) => notify(msg)}
            />
          )}

          {activeTab === 'glass' && (
            <GlassOrdersTab
              project={activeProject}
              summary={projectSummary}
              config={appData.config}
              onUpdateProject={handlePatchActiveProject}
              onOpenGlassSettings={() => openSettingsAtTab('glass')}
              onNotify={notify}
            />
          )}

          {activeTab === 'cutting' && (
            <CuttingStockTab
              project={activeProject}
              summary={projectSummary}
              config={appData.config}
              offcuts={safeOffcuts}
              onUpdateProject={handlePatchActiveProject}
              onUpdateCuttingSettings={handleUpdateCuttingSettings}
              onApplyOffcutsPlan={handleApplyOffcutsPlan}
              onSendLeftoversToOffcuts={handleSendLeftoversToOffcuts}
              onOpenOffcutsTab={() => setActiveTab('offcuts')}
            />
          )}

          {activeTab === 'offcuts' && (
            <OffcutsInventoryTab
              offcuts={safeOffcuts}
              config={appData.config}
              onChangeOffcuts={handleChangeOffcuts}
              onUpdateCuttingSettings={handleUpdateCuttingSettings}
              onNotify={notify}
            />
          )}

          {activeTab === 'materials' && (
            <MaterialsCostTab
              project={activeProject}
              summary={projectSummary}
              config={appData.config}
              onUpdateProject={handlePatchActiveProject}
              onUpdateMaterialOverride={handleUpdateMaterialOverride}
            />
          )}

          {activeTab === 'invoice' && (
            <InvoicePaymentsTab
              project={activeProject}
              summary={projectSummary}
              config={appData.config}
              onUpdateProject={handlePatchActiveProject}
              onNotify={(msg) => notify(msg)}
            />
          )}
        </main>
      )}

      {/* Modals */}
      <ProjectsModal
        key={`proj_modal_${projectsModalOpen}_${projectsModalCreateMode}`}
        open={projectsModalOpen}
        projects={appData.projects}
        activeProjectId={appData.activeProjectId}
        config={appData.config}
        initialShowCreate={projectsModalCreateMode}
        onClose={() => setProjectsModalOpen(false)}
        onSelectProject={(id) => {
          setAppData((prev) => ({ ...prev, activeProjectId: id }));
          notify('تم تبديل المشروع النشط.', 'info');
        }}
        onCreateProject={handleCreateProject}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
        onExportProject={handleExportProject}
        onExportFullBackup={handleExportFullBackup}
        onImportJsonText={handleImportJsonText}
        onLoadSampleProject={handleLoadSampleProject}
      />

      {activeProject && (
        <PieceModal
          key={`piece_modal_${pieceModalOpen}_${editingPiece?.id ?? newPieceCategory}`}
          open={pieceModalOpen}
          config={appData.config}
          defaultAbajourType={activeProject.abajourType}
          defaultAluminumType={activeProject.aluminumType}
          defaultColorId={activeProject.aluminumColorId}
          defaultCategory={newPieceCategory}
          initialPiece={editingPiece}
          onClose={() => setPieceModalOpen(false)}
          onSave={handleSavePiece}
        />
      )}

      <PieceAccessoriesModal
        key={`acc_modal_${accessoriesPiece?.id ?? 'none'}`}
        open={Boolean(accessoriesPiece)}
        piece={accessoriesPiece}
        config={appData.config}
        onClose={() => setAccessoriesPiece(null)}
        onSaveOverrides={handleSavePieceAccessories}
      />

      <ControlCenterModal
        open={settingsOpen}
        initialTab={settingsInitialTab}
        config={appData.config}
        cloudSync={cloudSync}
        syncStatus={syncStatus}
        syncError={syncError}
        isOnline={isOnline}
        storageEngine={storageEngine}
        projectCount={appData.projects.length}
        backupMeta={backupMeta}
        onClose={() => setSettingsOpen(false)}
        onUpdateConfig={handleUpdateConfig}
        onUpdateCloudSync={handleUpdateCloudSync}
        onSyncNow={() => void runCloudSync(true)}
        onExportFullBackup={handleExportFullBackup}
        onImportJsonText={handleImportJsonText}
        onNotify={notify}
      />

      <AccountModal
        open={accountModalOpen}
        user={authUser}
        projectCount={appData.projects.length}
        cloudSyncEnabled={cloudSync.enabled}
        syncStatus={syncStatus}
        offlineSession={offlineSession}
        onUpdateSessionDuration={handleUpdateSessionDuration}
        onClose={() => setAccountModalOpen(false)}
        onOpenCloudSync={() => openSettingsAtTab('cloud')}
        onOpenUsersManagement={
          canShowAdmin ? () => setUsersModalOpen(true) : undefined
        }
        onSignOut={handleSignOut}
      />

      {canShowAdmin && (
        <UsersManagementModal
          open={usersModalOpen}
          currentUser={authUser}
          cloudSync={cloudSync}
          isOnline={isOnline}
          serverAdminVerified={serverAdminVerified}
          onlinePresenceIds={onlinePresenceIds}
          realtimeTick={adminRealtimeTick}
          onClose={() => setUsersModalOpen(false)}
          onNotify={notify}
          onSelfUpdated={(patch) => {
            setAuthUser((prev) => (prev ? { ...prev, ...patch } : prev));
            setOfflineSession((prev) => {
              if (!prev) return prev;
              const nextTokenVersion =
                patch.tokenVersion ?? prev.tokenVersion ?? 1;
              const updated: OfflineSessionRecord = {
                ...prev,
                user: { ...prev.user, ...patch },
                tokenVersion: nextTokenVersion,
              };
              saveOfflineSession(updated);
              return updated;
            });
          }}
        />
      )}

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((s) => ({ ...s, open: false }))}
      />

      <PWAUpdateBanner
        onOfflineReady={() =>
          notify('التطبيق جاهز للعمل بدون إنترنت.', 'info')
        }
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
