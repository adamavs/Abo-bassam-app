import {
  Boxes,
  Calculator,
  FolderOpen,
  Plus,
  Receipt,
  Scissors,
  Settings2,
} from 'lucide-react';

interface EmptyStateProps {
  onCreateFirstProject: () => void;
  onOpenProjects: () => void;
  onOpenSettings: () => void;
  onOpenOffcuts?: () => void;
}

export function EmptyState({
  onCreateFirstProject,
  onOpenProjects,
  onOpenSettings,
  onOpenOffcuts,
}: EmptyStateProps) {
  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-12 text-center">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center mb-6">
          <Calculator className="w-8 h-8" />
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 text-balance">
          منظومة إدارة وحسابات ورشة الألمنيوم والمطابخ
        </h1>
        <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
          النظام جاهز للعمل ويبدأ بسجل فارغ تماماً. أنشئ مشروعك الأول لإدخال المقاسات،
          حساب خصومات الورشة وأوامر معمل الأبجور، تحسين قص القضبان بأقل هدر ممكن، وإصدار
          الفواتير الاحترافية.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onCreateFirstProject}
            className="flex items-center gap-2 px-6 py-3.5 text-base font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-5 h-5" />
            <span>إنشاء أول مشروع</span>
          </button>

          <button
            type="button"
            onClick={onOpenProjects}
            className="flex items-center gap-2 px-5 py-3.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-4 h-4 text-slate-600" />
            <span>استيراد نسخة احتياطية / إدارة المشاريع</span>
          </button>

          {onOpenOffcuts && (
            <button
              type="button"
              onClick={onOpenOffcuts}
              className="flex items-center gap-2 px-5 py-3.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Boxes className="w-4 h-4 text-amber-600" />
              <span>مخزون الفضلات</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-2 px-5 py-3.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Settings2 className="w-4 h-4 text-slate-500" />
            <span>تخصيص الأسعار والمعادلات</span>
          </button>
        </div>

        {/* Clean 3-column capability overview (flat hairline dividers, no nested cards) */}
        <div className="mt-12 pt-8 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-6 text-right">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0 mt-0.5">
              <Scissors className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">قص ذكي بأقل هدر ممكن</h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                خوارزمية بحث دقيق لتقليل عدد القضبان وتجميع الفضلات الصالحة لإعادة الاستخدام
                تلقائياً لكل مقطع ولألواح الفايبر.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0 mt-0.5">
              <Settings2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">تخصيص شامل لكل قطعة</h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                عدّل معادلات الخصم، أنظمة الأوزان، أسعار الكيلو، أو غيّر إكسسوارات باب أو شباك
                محدد دون التأثير على باقي المشروع.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0 mt-0.5">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">فواتير وطباعة وواتساب</h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                سجل دفعات الزبائن، تتبع الأرباح والهوامش الحية، واطبع الفاتورة بشعار ورشتك أو
                انسخ ملخصاً جاهزاً للواتساب بنقرة واحدة.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
