import { Clock, Download, ShieldAlert, WifiOff } from 'lucide-react';

interface BackupReminderBannerProps {
  showBackupReminder: boolean;
  daysSinceBackup: number;
  isOnline: boolean;
  cloudSyncEnabled: boolean;
  onExportNow: () => void;
  onSnoozeReminder: () => void;
  onOpenCloudSettings: () => void;
}

export function BackupReminderBanner({
  showBackupReminder,
  daysSinceBackup,
  isOnline,
  cloudSyncEnabled,
  onExportNow,
  onSnoozeReminder,
  onOpenCloudSettings,
}: BackupReminderBannerProps) {
  const showOfflineBar = !isOnline && !cloudSyncEnabled;

  if (!showBackupReminder && !showOfflineBar) {
    return null;
  }

  return (
    <div className="no-print max-w-7xl w-full mx-auto px-4 sm:px-6 pt-3 space-y-2">
      {showOfflineBar && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-slate-900 text-slate-100 border border-slate-700 text-xs sm:text-sm"
        >
          <div className="flex items-center gap-2 min-w-0">
            <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-semibold">
              وضع عدم الاتصال — جميع المشاريع والتعديلات محفوظة محلياً بأمان في قاعدة البيانات.
            </span>
          </div>
        </div>
      )}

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
