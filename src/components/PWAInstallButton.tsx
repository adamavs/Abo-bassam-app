import { Download, Share, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onInstalled?: () => void;
}

export function PWAInstallButton({ onInstalled }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted && onInstalled) {
        onInstalled();
      }
    } else if (isIOS) {
      setIosGuideOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="تثبيت التطبيق"
        className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-bold text-amber-300 bg-slate-800 hover:bg-slate-700 border border-amber-500/40 rounded-lg transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden md:inline">تثبيت التطبيق</span>
        <span className="md:hidden">تثبيت</span>
      </button>

      {iosGuideOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden text-slate-900">
            <div className="flex items-center justify-between px-5 py-4 bg-slate-900 text-white">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-amber-400" />
                <h3 id="ios-install-title" className="text-sm font-bold">
                  تثبيت التطبيق على iPhone / iPad
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                aria-label="إغلاق نافذة التثبيت"
                className="p-1 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm text-slate-700">
              <p className="text-xs text-slate-500">
                لتثبيت التطبيق على الشاشة الرئيسية والعمل به حتى بدون إنترنت:
              </p>
              <ol className="space-y-2.5 list-decimal list-inside text-sm font-medium">
                <li>
                  اضغط على زر المشاركة{' '}
                  <Share className="inline w-4 h-4 text-amber-600 mx-0.5" /> في
                  شريط متصفح Safari.
                </li>
                <li>
                  اختر{' '}
                  <strong className="text-slate-900">
                    إضافة إلى الشاشة الرئيسية (Add to Home Screen)
                  </strong>
                  .
                </li>
                <li>
                  اضغط{' '}
                  <strong className="text-slate-900">إضافة (Add)</strong>{' '}
                  في الأعلى لتظهر أيقونة الورشة كتطبيق مستقل.
                </li>
              </ol>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                className="px-4 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg"
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
