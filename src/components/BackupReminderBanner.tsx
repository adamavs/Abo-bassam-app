import {
  AlertTriangle,
  Clock,
  Download,
  LogIn,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';

interface BackupReminderBannerProps {
  showBackupReminder: boolean;
  daysSinceBackup: number;
  isOnline: boolean;
  cloudSyncEnabled: boolean;
  hasPendingSync?: boolean;
  reauthRequired?: boolean;
  reauthReason?: string;
  onExportNow: () => void;
  onSnoozeReminder: () => void;
  onOpenCloudSettings: () => void;
  onSyncNow?: () => void;
  onReauthenticate?: () => void;
}

export function BackupReminderBanner({
  showBackupReminder,
  daysSinceBackup,
  isOnline,
  cloudSyncEnabled,
  hasPendingSync = false,
  reauthRequired = false,
  reauthReason,
  onExportNow,
  onSnoozeReminder,
  onOpenCloudSettings,
  onSyncNow,
  onReauthenticate,
}: BackupReminderBannerProps) {
  const showOfflineBar = !isOnline;
  const showPendingSyncBar = isOnline && cloudSyncEnabled && hasPendingSync && !reauthRequired;

  if (!showBackupReminder && !showOfflineBar && !showPendingSyncBar && !reauthRequired) {
    return null;
  }

  return (
    <div className="no-print max-w-7xl w-full mx-auto px-4 sm:px-6 pt-3 space-y-2">
      {/* Account changed/disabled on server — preserve local drafts safely */}
      {reauthRequired && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-red-50 border border-red-300 text-red-950"
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5 sm:mt-0" />
            <div className="text-xs sm:text-sm leading-relaxed">
              <span className="font-bold">تنبيه الحساب والجلسة:</span>{' '}
              <span>
                {reauthReason ||
                  'تغيّرت حالة الحساب أو انتهت صلاحية الجلسة على الخادم.'}{' '}
                <strong className="font-bold">
                  جميع مسوداتك المحلية غير المرفوعة محفوظة بأمان على جهازك ولم تُحذف.
                </strong>
              </span>
            </div>
          </div>

          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportNow}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-white hover:bg-red-100 text-red-900 border border-red-300 rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>نسخ احتياطي للمسودات</span>
            </button>
            {onReauthenticate && (
              <button
                type="button"
                onClick={onReauthenticate}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>إعادة تسجيل الدخول</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Offline Mode Bar */}
      {showOfflineBar && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-slate-900 text-slate-100 border border-slate-700 text-xs sm:text-sm"
        >
          <div className="flex items-center gap-2 min-w-0">
            <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-semibold">
              {cloudSyncEnabled
                ? 'وضع أوفلاين — يمكنك تعديل الحسابات والفواتير وطلبات البلور بشكل طبيعي، وستتم المزامنة تلقائياً عند توفر الإنترنت.'
                : 'وضع عدم الاتصال — جميع المشاريع والتعديلات محفوظة محلياً بأمان في قاعدة البيانات.'}
            </span>
          </div>
        </div>
      )}

      {/* Back Online Pending Sync Bar */}
      {showPendingSyncBar && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-emerald-50 text-emerald-950 border border-emerald-200 text-xs sm:text-sm"
        >
          <div className="flex items-center gap-2 min-w-0">
            <RefreshCw className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-semibold">
              توجد تغييرات محلية بانتظار المزامنة مع السحابة.
            </span>
          </div>
          {onSyncNow && (
            <button
              type="button"
              onClick={onSyncNow}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>مزامنة الآن</span>
            </button>
          )}
        </div>
      )}

      {/* 7-Day Backup Reminder */}
      {showBackupReminder && (
        <div
          role="region"
          aria-label="تذكير النسخ الاحتياطي الدوري"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 text-slate-900"
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <div className="text-xs sm:text-sm">
              <span className="font-bold text-slate-900">
                تذكير حماية البيانات:
              </span>{' '}
              <span className="text-slate-700">
                مضى{' '}
                <strong className="font-mono-num text-slate-900">
                  {daysSinceBackup}
                </strong>{' '}
                يوم دون أخذ نسخة احتياطية والمزامنة السحابية غير مفعّلة. يُنصح
                بتصدير نسخة JSON الآن أو تفعيل المزامنة السحابية.
              </span>
            </div>
          </div>

          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportNow}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير نسخة احتياطية الآن</span>
            </button>
            <button
              type="button"
              onClick={onOpenCloudSettings}
              className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg transition-colors"
            >
              تفعيل المزامنة السحابية
            </button>
            <button
              type="button"
              onClick={onSnoozeReminder}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg transition-colors"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>تذكيري لاحقاً</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
