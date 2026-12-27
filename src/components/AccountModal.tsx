import {
  Cloud,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { getUserDisplayName } from '../storage/authLogic';
import type { AuthUser, SyncStatus } from '../types';

interface AccountModalProps {
  open: boolean;
  user: AuthUser;
  projectCount: number;
  cloudSyncEnabled: boolean;
  syncStatus: SyncStatus;
  onClose: () => void;
  onOpenCloudSync: () => void;
  onSignOut: () => Promise<void>;
}

export function AccountModal({
  open,
  user,
  projectCount,
  cloudSyncEnabled,
  syncStatus,
  onClose,
  onOpenCloudSync,
  onSignOut,
}: AccountModalProps) {
  const [signingOut, setSigningOut] = useState(false);

  if (!open) return null;

  const displayName = getUserDisplayName(user);

  const handleSignOutClick = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </div>
            <h2 id="account-modal-title" className="text-base font-bold">
              حسابي والخصوصية
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الحساب"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="text-base font-extrabold text-slate-900">
              {displayName}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span dir="ltr" className="font-mono-num truncate">
                {user.email}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 pt-1 border-t border-slate-200/70">
              <span>المشاريع المحفوظة:</span>
              <strong className="font-mono-num text-slate-900">
                {projectCount}
              </strong>
              <span aria-hidden="true">·</span>
              <span>
                {!cloudSyncEnabled
                  ? 'حفظ محلي معزول'
                  : syncStatus === 'synced'
                    ? 'متزامن سحابياً'
                    : syncStatus === 'syncing'
                      ? 'جاري المزامنة...'
                      : 'بانتظار المزامنة'}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              جميع مشاريعك وإعداداتك معزولة بالكامل بحسابك الخاص (سحابياً عبر RLS
              ومحلياً في قاعدة بيانات مخصصة لحسابك). عند تسجيل الخروج تُمسح البيانات
              النشطة من الذاكرة فوراً.
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCloudSync();
              }}
              className="w-full py-2.5 px-4 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              <Cloud className="w-4 h-4 text-amber-600" />
              <span>إعدادات المزامنة السحابية والنسخ الاحتياطي</span>
            </button>

            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOutClick}
              className="w-full py-2.5 px-4 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-xl transition-colors"
            >
              {signingOut ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <LogOut className="w-4 h-4" />
              )}
              <span>{signingOut ? 'جاري تسجيل الخروج...' : 'تسجيل الخروج'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
