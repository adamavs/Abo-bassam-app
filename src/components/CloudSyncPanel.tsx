import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import {
  getEffectiveSupabaseCredentials,
  SUPABASE_SCHEMA_SQL,
  testSupabaseConnection,
} from '../storage/cloudSync';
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
  onNotify: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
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
  onNotify,
}: CloudSyncPanelProps) {
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [showSqlPreview, setShowSqlPreview] = useState(false);

  const effective = getEffectiveSupabaseCredentials(cloudSync);

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testSupabaseConnection(cloudSync);
    setTestResult(res);
    setTesting(false);
    onNotify(res.message, res.ok ? 'success' : 'error');
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setSqlCopied(true);
      onNotify('تم نسخ كود supabase_schema.sql بنجاح.');
      window.setTimeout(() => setSqlCopied(false), 2500);
    } catch {
      onNotify('تعذر النسخ التلقائي — افتح المعاينة وانسخ الكود يدوياً.', 'warning');
      setShowSqlPreview(true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            نظام الحفظ الثلاثي والمزامنة السحابية (Supabase)
          </h3>
          <p className="text-xs text-slate-500">
            البيانات محفوظة دائماً في قاعدة بيانات محلية (IndexedDB) + مزامنة سحابية اختيارية لحظية + نسخ احتياطي JSON.
          </p>
        </div>

        <button
          type="button"
          onClick={onExportFullBackup}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تصدير نسخة احتياطية كاملة (JSON)</span>
        </button>
      </div>

      {/* Layer 1 & Layer 3 Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="text-sm font-bold text-slate-900">
              1. قاعدة البيانات المحلية الدائمة
            </div>
            <div className="text-xs text-slate-600">
              المحرك النشط:{' '}
              <strong className="text-slate-900">
                {storageEngine === 'indexeddb'
                  ? 'IndexedDB (Dexie.js)'
                  : 'LocalStorage الاحتياطي'}
              </strong>
            </div>
            <div className="text-xs text-slate-600">
              عدد المشاريع المحفوظة محلياً:{' '}
              <strong className="font-mono-num text-slate-900">
                {projectCount}
              </strong>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="text-sm font-bold text-slate-900">
              3. النسخ الاحتياطي الدوري (JSON)
            </div>
            <div className="text-xs text-slate-600">
              آخر نسخة احتياطية:{' '}
              <strong className="text-slate-900">
                {formatArabicDateTime(backupMeta.lastBackupAt)}
              </strong>
            </div>
            <div className="text-xs text-slate-500">
              يذكّرك التطبيق تلقائياً كل 7 أيام إذا كانت المزامنة السحابية غير مفعّلة.
            </div>
          </div>
        </div>
      </div>

      {/* Layer 2: Cloud Sync Configuration */}
      <div className="border border-slate-200 rounded-xl p-5 space-y-5 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                2. المزامنة السحابية اللحظية (Supabase)
              </h4>
              <p className="text-xs text-slate-500">
                تزامن تلقائي لكل مشروع وتعديل ودفعة بين الجوال والكمبيوتر فور توفر الإنترنت.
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
              تفعيل المزامنة السحابية التلقائية
            </span>
          </label>
        </div>

        {/* Live Cloud Sync Status Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm">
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
                  تعذرت المزامنة السحابية{syncError ? `: ${syncError}` : ''}
                </span>
              </>
            ) : (
              <>
                <Cloud className="w-4 h-4 text-emerald-600" />
                <span className="text-emerald-700">متصل ومحفوظ سحابياً</span>
              </>
            )}
          </div>
          <div className="text-xs text-slate-500">
            آخر مزامنة ناجحة:{' '}
            <strong className="text-slate-800">
              {formatArabicDateTime(cloudSync.lastSyncedAt)}
            </strong>
          </div>
        </div>

        {/* Credentials Form */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="supabase-url"
                className="text-xs font-semibold text-slate-700"
              >
                رابط المشروع (VITE_SUPABASE_URL)
              </label>
              {effective.urlSource === 'env' && (
                <span className="text-[11px] font-semibold text-emerald-700">
                  تمت قراءته تلقائياً من متغيرات البيئة
                </span>
              )}
            </div>
            <input
              id="supabase-url"
              type="url"
              dir="ltr"
              value={cloudSync.supabaseUrl}
              onChange={(e) =>
                onUpdateCloudSync({
                  ...cloudSync,
                  supabaseUrl: e.target.value,
                })
              }
              placeholder={
                effective.urlSource === 'env'
                  ? 'مضبوط من VITE_SUPABASE_URL (اتركه فارغاً للاستخدام الافتراضي)'
                  : 'https://xxxxxxxxxxxx.supabase.co'
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num text-left"
            />
          </div>

          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="supabase-anon-key"
                className="text-xs font-semibold text-slate-700"
              >
                المفتاح العام (VITE_SUPABASE_ANON_KEY)
              </label>
              {effective.keySource === 'env' && (
                <span className="text-[11px] font-semibold text-emerald-700">
                  تمت قراءته تلقائياً من متغيرات البيئة
                </span>
              )}
            </div>
            <div className="relative">
              <input
                id="supabase-anon-key"
                type={showKey ? 'text' : 'password'}
                dir="ltr"
                value={cloudSync.supabaseAnonKey}
                onChange={(e) =>
                  onUpdateCloudSync({
                    ...cloudSync,
                    supabaseAnonKey: e.target.value,
                  })
                }
                placeholder={
                  effective.keySource === 'env'
                    ? 'مضبوط من VITE_SUPABASE_ANON_KEY'
                    : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
                }
                className="w-full pl-10 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num text-left"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                {showKey ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="supabase-workspace-key"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              رمز الورشة الخاص (Workspace Key) — لعزل بيانات ورشتك ومزامنتها بين أجهزتك
            </label>
            <input
              id="supabase-workspace-key"
              type="text"
              dir="ltr"
              value={cloudSync.workspaceKey}
              onChange={(e) =>
                onUpdateCloudSync({
                  ...cloudSync,
                  workspaceKey: e.target.value,
                })
              }
              placeholder="Abo_bassam"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num text-left"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={testing}
            onClick={handleTestConnection}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
          >
            <Database className="w-3.5 h-3.5 text-amber-400" />
            <span>{testing ? 'جاري اختبار الاتصال...' : 'اختبار الاتصال'}</span>
          </button>

          <button
            type="button"
            disabled={!cloudSync.enabled || syncStatus === 'syncing'}
            onClick={onSyncNow}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-45 rounded-lg transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                syncStatus === 'syncing' ? 'animate-spin' : ''
              }`}
            />
            <span>مزامنة الآن</span>
          </button>

          <button
            type="button"
            onClick={handleCopySql}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            {sqlCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>
              {sqlCopied ? 'تم نسخ كود SQL!' : 'نسخ كود supabase_schema.sql'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSqlPreview((s) => !s)}
            className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-4"
          >
            {showSqlPreview ? 'إخفاء كود SQL' : 'معاينة كود إنشاء الجداول'}
          </button>
        </div>

        {testResult && (
          <div
            className={`p-3 rounded-lg text-xs font-semibold border ${
              testResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {testResult.message}
          </div>
        )}

        {showSqlPreview && (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-600">
              انسخ هذا الكود والصقه في{' '}
              <span dir="ltr" className="inline-block font-mono-num">
                Supabase &gt; SQL Editor
              </span>{' '}
              ثم اضغط Run:
            </div>
            <pre
              dir="ltr"
              className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-[11px] leading-relaxed overflow-x-auto max-h-60 font-mono-num text-left"
            >
              {SUPABASE_SCHEMA_SQL}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
