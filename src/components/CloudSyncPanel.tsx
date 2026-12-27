import {
  Cloud,
  CloudOff,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Upload,
  WifiOff,
} from 'lucide-react';
import { useRef } from 'react';
import type { BackupMeta, CloudSyncSettings, SyncStatus } from '../types';

interface CloudSyncPanelProps {
  cloudSync: CloudSyncSettings;
  syncStatus: SyncStatus;
  syncError: string | null;
  isOnline: boolean;
  storageEngine: 'indexeddb' | 'localstorage';
  projectCount: number;
  backupMeta: BackupMeta;
  onUpdateCloudSync: (next: CloudSyncSettings) => void;
  onSyncNow: () => void;
  onExportFullBackup: () => void;
  onImportJsonText: (text: string) => void;
}

function formatArabicDateTime(iso: string | null): string {
  if (!iso) return 'لم يتم بعد';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function CloudSyncPanel({
  cloudSync,
  syncStatus,
  syncError,
  isOnline,
  storageEngine,
  projectCount,
  backupMeta,
  onUpdateCloudSync,
  onSyncNow,
  onExportFullBackup,
  onImportJsonText,
}: CloudSyncPanelProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJsonText(reader.result);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            المزامنة السحابية والنسخ الاحتياطي
          </h3>
          <p className="text-xs text-slate-500">
            تُحفظ مشاريعك تلقائياً على جهازك وتُزامن بأمان مع حسابك الشخصي بين الجوال والكمبيوتر.
          </p>
        </div>
      </div>

      {/* Cloud Sync Status & Manual Sync Card */}
      <div className="border border-slate-200 rounded-xl p-5 space-y-5 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                حالة المزامنة السحابية
              </h4>
              <p className="text-xs text-slate-500">
                حفظ تلقائي لحظة بلحظة لكل مشروع وتعديل ودفعة ضمن حسابك الخاص.
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2.5 px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={cloudSync.enabled}
              onChange={(e) =>
                onUpdateCloudSync({
                  ...cloudSync,
                  enabled: e.target.checked,
                })
              }
              className="w-4 h-4 accent-amber-500 cursor-pointer"
            />
            <span className="text-xs sm:text-sm font-bold text-slate-900">
              تفعيل المزامنة التلقائية
            </span>
          </label>
        </div>

        {/* Clean Sync Status Badge Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm">
          <div className="flex items-center gap-2 font-bold">
            {!cloudSync.enabled ? (
              <>
                <CloudOff className="w-4 h-4 text-slate-400" />
                <span className="text-slate-600">
                  المزامنة السحابية متوقفة — الحفظ محلي فقط
                </span>
              </>
            ) : !isOnline || syncStatus === 'offline_pending' ? (
              <>
                <WifiOff className="w-4 h-4 text-amber-600" />
                <span className="text-amber-700">
                  محفوظ محلياً بانتظار الإنترنت
                </span>
              </>
            ) : syncStatus === 'syncing' ? (
              <>
                <RefreshCw className="w-4 h-4 text-amber-600 animate-spin" />
                <span className="text-slate-800">جاري المزامنة السحابية...</span>
              </>
            ) : syncStatus === 'error' ? (
              <>
                <CloudOff className="w-4 h-4 text-red-600" />
                <span className="text-red-700">
                  تعذرت المزامنة مؤقتاً{syncError ? `: ${syncError}` : ''}
                </span>
              </>
            ) : (
              <>
                <Cloud className="w-4 h-4 text-emerald-600" />
                <span className="text-emerald-700">متصل ومحفوظ سحابياً</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-xs text-slate-500">
              آخر مزامنة:{' '}
              <strong className="text-slate-800">
                {formatArabicDateTime(cloudSync.lastSyncedAt)}
              </strong>
            </div>
            <button
              type="button"
              disabled={!cloudSync.enabled || syncStatus === 'syncing'}
              onClick={onSyncNow}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  syncStatus === 'syncing' ? 'animate-spin' : ''
                }`}
              />
              <span>مزامنة الآن</span>
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            بياناتك ومشاريعك معزولة ومحمية بالكامل بحسابك الشخصي فقط ولا يمكن لأي مستخدم
            آخر الاطلاع عليها أو تعديلها.
          </span>
        </div>
      </div>

      {/* Local Storage & JSON Backup Export / Import */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="text-sm font-bold text-slate-900">
              الحفظ المحلي على الجهاز
            </div>
            <div className="text-xs text-slate-600">
              المشاريع المحفوظة لحسابك:{' '}
              <strong className="font-mono-num text-slate-900">
                {projectCount}
              </strong>
            </div>
            <div className="text-xs text-slate-500">
              {storageEngine === 'indexeddb'
                ? 'يعمل بسلاسة حتى عند انقطاع الإنترنت.'
                : 'محفوظ محلياً على هذا المتصفح.'}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-bold text-slate-900">
                النسخ الاحتياطي اليدوي (JSON)
              </div>
              <div className="text-xs text-slate-600">
                آخر نسخة احتياطية:{' '}
                <strong className="text-slate-900">
                  {formatArabicDateTime(backupMeta.lastBackupAt)}
                </strong>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onExportFullBackup}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير نسخة (JSON)</span>
            </button>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>استيراد نسخة (JSON)</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFileChange}
              className="hidden"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
