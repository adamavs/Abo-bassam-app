import { RefreshCw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface PWAUpdateBannerProps {
  onOfflineReady?: () => void;
}

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000; // Check hourly when online

export function PWAUpdateBanner({ onOfflineReady }: PWAUpdateBannerProps) {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(
    null
  );
  const onOfflineReadyRef = useRef(onOfflineReady);
  onOfflineReadyRef.current = onOfflineReady;

  useEffect(() => {
    if (!import.meta.env.PROD) return;

    let intervalId: number | undefined;

    try {
      const updateSW = registerSW({
        immediate: false,
        onNeedRefresh() {
          setDismissed(false);
          setNeedRefresh(true);
        },
        onOfflineReady() {
          onOfflineReadyRef.current?.();
        },
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          intervalId = window.setInterval(() => {
            if (navigator.onLine && !registration.installing) {
              void registration.update().catch(() => {
                // Ignore background update check failures when offline
              });
            }
          }, UPDATE_CHECK_INTERVAL_MS);
        },
      });
      updateSWRef.current = updateSW;
    } catch {
      // Ignore Service Worker registration errors in restricted iframe environments
    }

    return () => {
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
    };
  }, []);

  if (!needRefresh || dismissed) return null;

  const handleApplyUpdate = async () => {
    if (!updateSWRef.current || updating) return;
    setUpdating(true);
    try {
      await updateSWRef.current(true);
    } catch {
      setUpdating(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-50 bg-slate-900 text-white border border-amber-500/60 rounded-xl shadow-2xl p-3.5 flex items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
          <RefreshCw className={`w-4 h-4 ${updating ? 'animate-spin' : ''}`} />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-amber-300">
            يتوفر تحديث جديد للتطبيق
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed mt-0.5">
            تم تنزيل النسخة الجديدة في الخلفية ولن تضيع بياناتك المحلية عند التحديث.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => void handleApplyUpdate()}
          disabled={updating}
          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-extrabold transition-colors whitespace-nowrap"
        >
          {updating ? 'جاري التحديث...' : 'تحديث الآن'}
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="لاحقاً"
          title="لاحقاً"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
