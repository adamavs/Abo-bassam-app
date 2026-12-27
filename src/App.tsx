import {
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
import { ToastContainer } from './components/ToastContainer';
import { createSampleProject } from './config/sampleProject';
import { calculateProjectSummary } from './engine/calculations';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { CuttingStockTab } from './pages/CuttingStockTab';
import { GlassOrdersTab } from './pages/GlassOrdersTab';
import { InvoicePaymentsTab } from './pages/InvoicePaymentsTab';
import { KitchenAccordionTab } from './pages/KitchenAccordionTab';
import { MaterialsCostTab } from './pages/MaterialsCostTab';
import { MeasurementsTab } from './pages/MeasurementsTab';
import { WorkshopTab } from './pages/WorkshopTab';
import {
  getCurrentAuthSession,
  getEffectiveSupabaseCredentials,
  getEnvSupabaseCredentials,
  signOutCurrentUser,
  subscribeToAuthChanges,
  syncWithSupabase,
} from './storage/cloudSync';
import {
  closeUserDatabase,
  loadPersistedState,
  persistAppData,
  saveBackupMeta,
  saveCloudSyncSettings,
  saveDeletedProjectIds,
} from './storage/db';
import {
  BACKUP_REMINDER_DAYS,
  createDefaultBackupMeta,
  createDefaultCloudSyncSettings,
  getDaysSinceLastBackup,
  shouldShowBackupReminder,
} from './storage/syncLogic';
import type {
  AppConfig,
  AppData,
  AuthUser,
  BackupMeta,
  CloudSyncSettings,
  MainTabId,
  MaterialOverride,
  PieceAccessoryOverride,
  PieceCategory,
  PieceItem,
  Project,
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
  { id: 'materials', label: 'المطلوب والأوزان والتكلفة', icon: PackageCheck },
  { id: 'invoice', label: 'الفاتورة وسجل الدفعات', icon: Receipt },
];

export default function App() {
  // Authentication state (strict gate before any private workshop data is loaded)
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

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
  const previousUserIdRef = useRef<string | null>(null);
  const runCloudSyncRef = useRef<(manual?: boolean) => Promise<void>>(
    async () => {}
  );
  const latestStateRef = useRef({
    authUser,
    appData,
    configUpdatedAt,
    cloudSync,
    deletedProjectIds,
    isOnline,
  });
  latestStateRef.current = {
    authUser,
    appData,
    configUpdatedAt,
    cloudSync,
    deletedProjectIds,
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
    setBackupMeta(createDefaultBackupMeta());
    setSyncStatus('disabled');
    setSyncError(null);
    setActiveTab('measurements');
    setAccountModalOpen(false);
    setProjectsModalOpen(false);
    setSettingsOpen(false);
    setPieceModalOpen(false);
    setEditingPiece(null);
    setAccessoriesPiece(null);
    setConfirmState((s) => ({ ...s, open: false }));
  }, []);

  // 1. Restore Supabase Auth session & keep user signed in across refreshes via onAuthStateChange
  useEffect(() => {
    let cancelled = false;
    setAuthLoading(true);

    getCurrentAuthSession()
      .then((res) => {
        if (cancelled) return;
        setAuthUser(res.user);
        previousUserIdRef.current = res.user?.id ?? null;
        setAuthLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setAuthUser(null);
        setAuthLoading(false);
      });

    const unsubscribe = subscribeToAuthChanges(null, (nextUser, event) => {
      if (cancelled) return;
      const prevId = previousUserIdRef.current;
      if (!nextUser || event === 'SIGNED_OUT') {
        if (prevId) {
          clearInMemoryUserState(prevId);
        }
        previousUserIdRef.current = null;
        setAuthUser(null);
        setAuthLoading(false);
        return;
      }

      if (prevId && prevId !== nextUser.id) {
        clearInMemoryUserState(prevId);
      }
      previousUserIdRef.current = nextUser.id;
      setAuthUser(nextUser);
      setAuthLoading(false);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [clearInMemoryUserState]);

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
          isApplyingRemoteRef.current = false;
          if (hydrated.cloudSync.enabled && navigator.onLine) {
            void runCloudSyncRef.current(false);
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
        });

        // Abort applying results if user signed out or switched mid-sync
        if (latestStateRef.current.authUser?.id !== userId) {
          return;
        }

        if (!result.ok || !result.mergedData) {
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

        const updatedSync: CloudSyncSettings = {
          ...latestStateRef.current.cloudSync,
          lastSyncedAt: result.syncedAt ?? new Date().toISOString(),
        };
        setCloudSync(updatedSync);
        void saveCloudSyncSettings(userId, updatedSync);

        setSyncStatus('synced');
        setSyncError(null);

        window.setTimeout(() => {
          isApplyingRemoteRef.current = false;
        }, 150);

        if (manual) {
          notify('تمت المزامنة السحابية لحسابك بنجاح.');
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
    [notify]
  );

  runCloudSyncRef.current = runCloudSync;

  // Debounced auto-sync whenever data changes and user is authenticated + Cloud Sync enabled
  useEffect(() => {
    if (!authUser?.id || !storageReady || !cloudSync.enabled) {
      if (!cloudSync.enabled) setSyncStatus('disabled');
      return;
    }
    if (!isOnline) {
      setSyncStatus('offline_pending');
      return;
    }
    if (isApplyingRemoteRef.current) return;

    const timer = window.setTimeout(() => {
      void runCloudSync(false);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    authUser?.id,
    appData,
    configUpdatedAt,
    deletedProjectIds,
    cloudSync.enabled,
    cloudSync.supabaseUrl,
    cloudSync.supabaseAnonKey,
    isOnline,
    storageReady,
    runCloudSync,
  ]);

  const handleUpdateCloudSync = useCallback(
    (next: CloudSyncSettings) => {
      setCloudSync(next);
      if (authUser?.id) {
        void saveCloudSyncSettings(authUser.id, next);
      }
      if (!next.enabled) {
        setSyncStatus('disabled');
        setSyncError(null);
      }
    },
    [authUser?.id]
  );

  const handleSignOut = useCallback(async () => {
    const closingId = authUser?.id ?? null;
    try {
      await signOutCurrentUser(cloudSync);
    } catch {
      // Even if network fails, clear local session and memory immediately
    }
    clearInMemoryUserState(closingId);
    previousUserIdRef.current = null;
    setAuthUser(null);
    notify('تم تسجيل الخروج بنجاح وإغلاق بيانات حسابك.', 'info');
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
          onAuthenticated={(user) => {
            previousUserIdRef.current = user.id;
            setAuthUser(user);
            notify('مرحباً بك! تم تسجيل الدخول بنجاح.');
          }}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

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

      {/* Offline Safe Notice + 7-Day Backup Reminder Banner */}
      <BackupReminderBanner
        showBackupReminder={showBackupReminder}
        daysSinceBackup={daysSinceBackup}
        isOnline={isOnline}
        cloudSyncEnabled={cloudSync.enabled}
        onExportNow={handleExportFullBackup}
        onSnoozeReminder={handleSnoozeBackupReminder}
        onOpenCloudSettings={() => openSettingsAtTab('cloud')}
      />

      {/* Main Content Area */}
      {!activeProject || !projectSummary ? (
        <EmptyState
          onCreateFirstProject={openNewProjectModal}
          onOpenProjects={openProjectsListModal}
          onOpenSettings={() => openSettingsAtTab('accessories')}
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
        onClose={() => setAccountModalOpen(false)}
        onOpenCloudSync={() => openSettingsAtTab('cloud')}
        onSignOut={handleSignOut}
      />

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((s) => ({ ...s, open: false }))}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
