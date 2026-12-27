import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage:
        error?.message || 'حدث خطأ غير متوقع أثناء تشغيل واجهة التطبيق.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep error visible only in dev diagnostics without crashing the UI tree
    if (import.meta.env.DEV) {
      console.error('ErrorBoundary caught runtime error:', error, info);
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = () => {
    try {
      window.location.reload();
    } catch {
      this.handleRetry();
    }
  };

  private handleDisableCloudSyncAndRetry = () => {
    try {
      const raw = localStorage.getItem('alu_workshop_cloud_sync_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        localStorage.setItem(
          'alu_workshop_cloud_sync_v1',
          JSON.stringify({ ...parsed, enabled: false })
        );
      }
    } catch {
      // Ignore storage errors
    }
    this.handleReload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        dir="rtl"
        className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4"
      >
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
          <div className="bg-slate-900 text-white px-6 py-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold">
                حدث خطأ غير متوقع في التطبيق
              </h1>
              <p className="text-xs text-slate-400">
                بيانات مشاريعك محفوظة بأمان ولم تتأثر
              </p>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <p className="text-sm text-slate-700 leading-relaxed">
              واجهت الواجهة خطأً تقنياً أثناء العرض. يمكنك إعادة المحاولة فوراً
              أو تحديث الصفحة للمتابعة.
            </p>

            {this.state.errorMessage && (
              <div
                dir="ltr"
                className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-mono-num break-words text-left"
              >
                {this.state.errorMessage}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>إعادة تحميل التطبيق</span>
              </button>

              <button
                type="button"
                onClick={this.handleRetry}
                className="px-4 py-2.5 text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl transition-colors"
              >
                المحاولة مجدداً
              </button>

              <button
                type="button"
                onClick={this.handleDisableCloudSyncAndRetry}
                className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-xl transition-colors"
              >
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                <span>إيقاف المزامنة السحابية وإعادة التشغيل</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
