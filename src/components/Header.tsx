import {
  Cloud,
  CloudOff,
  FolderKanban,
  Plus,
  RefreshCw,
  Settings,
  User,
  Users,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { getUserDisplayName } from '../storage/authLogic';
import { isAdminUser } from '../storage/userAdminLogic';
import type { AuthUser, Project, SyncStatus, WorkshopInfo } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  workshop: WorkshopInfo;
  user: AuthUser | null;
  activeProject: Project | null;
  projectCount: number;
  cloudSyncEnabled: boolean;
  syncStatus: SyncStatus;
  isOnline: boolean;
  onOpenProjects: () => void;
  onOpenSettings: () => void;
  onOpenCloudSync: () => void;
  onOpenAccount: () => void;
  onOpenUsersManagement?: () => void;
  onNewProject: () => void;
  onNotifyInstalled: () => void;
}

export function Header({
  workshop,
  user,
  activeProject,
  projectCount,
  cloudSyncEnabled,
  syncStatus,
  isOnline,
  onOpenProjects,
  onOpenSettings,
  onOpenCloudSync,
  onOpenAccount,
  onOpenUsersManagement,
  onNewProject,
  onNotifyInstalled,
}: HeaderProps) {
  const renderSyncIndicator = () => {
    if (!isOnline) {
      return (
        <button
          type="button"
          onClick={onOpenCloudSync}
          title="وضع أوفلاين - سيتم المزامنة عند توفر الإنترنت"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-amber-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xl:inline">
            وضع أوفلاين - سيتم المزامنة عند توفر الإنترنت
          </span>
          <span className="xl:hidden">وضع أوفلاين</span>
        </button>
      );
    }

    if (!cloudSyncEnabled) return null;

    if (syncStatus === 'offline_pending') {
      return (
        <button
          type="button"
          onClick={onOpenCloudSync}
          title="تغييرات معلّقة بانتظار المزامنة"
          className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-amber-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden lg:inline">بانتظار المزامنة</span>
        </button>
      );
    }

    if (syncStatus === 'syncing') {
      return (
        <button
          type="button"
          onClick={onOpenCloudSync}
          title="جاري المزامنة السحابية"
          className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-amber-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span className="hidden lg:inline">جاري المزامنة...</span>
        </button>
      );
    }

    if (syncStatus === 'error') {
      return (
        <button
          type="button"
          onClick={onOpenCloudSync}
          title="تعذرت المزامنة السحابية — اضغط للتفاصيل"
          className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-red-300 bg-red-950/60 hover:bg-red-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <CloudOff className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden lg:inline">خطأ في المزامنة</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={onOpenCloudSync}
        title="متصل ومحفوظ سحابياً"
        className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-emerald-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
      >
        <Cloud className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden lg:inline">متصل ومحفوظ سحابياً</span>
      </button>
    );
  };

  return (
    <header className="no-print sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Zone 1: Brand / Workshop Title */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {workshop.logoDataUrl ? (
            <img
              src={workshop.logoDataUrl}
              alt={workshop.name}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-cover bg-white border border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          )}
          <span className="text-sm sm:text-lg font-bold tracking-tight text-white truncate max-w-[100px] sm:max-w-none">
            {workshop.name || 'منظومة ورشة الألمنيوم والمطابخ'}
          </span>
        </div>

        {/* Zone 2: Clean navigation triggers */}
        <nav
          aria-label="إدارة النظام"
          className="flex items-center gap-1 sm:gap-2 min-w-0 shrink"
        >
          <button
            type="button"
            onClick={onOpenProjects}
            className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap min-w-0"
          >
            <FolderKanban className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate max-w-[70px] sm:max-w-[190px]">
              {activeProject ? activeProject.name : 'المشاريع'}
            </span>
            <span className="font-mono-num text-[11px] sm:text-xs text-slate-400 shrink-0">
              ({projectCount})
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="مركز الإعدادات"
            className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Settings className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="hidden sm:inline">مركز الإعدادات</span>
            <span className="hidden xs:inline sm:hidden">الإعدادات</span>
          </button>

          {user && isAdminUser(user) && onOpenUsersManagement && (
            <button
              type="button"
              onClick={onOpenUsersManagement}
              aria-label="إدارة المستخدمين"
              title="إدارة المستخدمين والصلاحيات (Admin)"
              className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-amber-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Users className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">إدارة المستخدمين</span>
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={onOpenAccount}
              aria-label="حسابي وتسجيل الخروج"
              title={`حسابي: ${user.email}`}
              className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <User className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="hidden md:inline truncate max-w-[110px]">
                {getUserDisplayName(user)}
              </span>
              <span className="md:hidden">حسابي</span>
            </button>
          )}

          {renderSyncIndicator()}
          <PWAInstallButton onInstalled={onNotifyInstalled} />
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onNewProject}
            className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">مشروع جديد</span>
            <span className="sm:hidden">جديد</span>
          </button>
        </div>
      </div>
    </header>
  );
}

