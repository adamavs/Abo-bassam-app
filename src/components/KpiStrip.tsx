import type { ProjectSummary } from '../engine/calculations';
import type { WorkshopInfo } from '../types';
import { formatCurrencyDual, formatNum } from '../utils/format';

interface KpiStripProps {
  summary: ProjectSummary | null;
  workshop: WorkshopInfo;
}

export function KpiStrip({ summary, workshop }: KpiStripProps) {
  const invoiceVal = summary?.netInvoiceTotal ?? 0;
  const costVal = summary?.estimatedTotalCost ?? 0;
  const profitVal = summary?.netProfit ?? 0;
  const marginPct = summary?.profitMarginPct ?? 0;
  const remainingVal = summary?.remainingBalance ?? 0;

  const invFmt = formatCurrencyDual(invoiceVal, workshop);
  const costFmt = formatCurrencyDual(costVal, workshop);
  const profitFmt = formatCurrencyDual(profitVal, workshop);
  const remFmt = formatCurrencyDual(remainingVal, workshop);

  const profitColor =
    profitVal > 0
      ? 'text-emerald-700'
      : profitVal < 0
      ? 'text-red-600'
      : 'text-slate-900';

  const remainingColor =
    remainingVal > 0
      ? 'text-amber-700'
      : remainingVal < 0
      ? 'text-emerald-700'
      : 'text-slate-900';

  return (
    <section
      aria-label="ملخص مؤشرات المشروع الحية"
      className="no-print bg-white border-b border-slate-200"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-3.5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {/* 1. إجمالي الفاتورة */}
          <div className="px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl bg-slate-50 border border-slate-200/80 min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">
              إجمالي الفاتورة
            </div>
            <div
              dir="ltr"
              className="mt-1 text-base sm:text-xl font-extrabold text-slate-900 font-mono-num text-right"
            >
              {invFmt.usd}
            </div>
            {invFmt.syp ? (
              <div className="text-[11px] sm:text-xs text-slate-500 font-mono-num mt-0.5 truncate">
                {invFmt.syp}
              </div>
            ) : (
              <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 truncate">
                {summary && summary.discount > 0 ? (
                  <>
                    بعد خصم{' '}
                    <span dir="ltr" className="inline-block font-mono-num">
                      {formatCurrencyDual(summary.discount, workshop).usd}
                    </span>
                  </>
                ) : (
                  'الصافي المستحق للورشة'
                )}
              </div>
            )}
          </div>

          {/* 2. التكلفة التقديرية */}
          <div className="px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl bg-slate-50 border border-slate-200/80 min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">
              التكلفة التقديرية
            </div>
            <div
              dir="ltr"
              className="mt-1 text-base sm:text-xl font-extrabold text-slate-900 font-mono-num text-right"
            >
              {costFmt.usd}
            </div>
            {costFmt.syp ? (
              <div className="text-[11px] sm:text-xs text-slate-500 font-mono-num mt-0.5 truncate">
                {costFmt.syp}
              </div>
            ) : (
              <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 truncate">
                مواد + ألمنيوم + إكسسوارات
              </div>
            )}
          </div>

          {/* 3. صافي الربح ونسبة الهامش */}
          <div className="px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl bg-slate-50 border border-slate-200/80 min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">
                صافي الربح
              </span>
              <span
                className={`text-[11px] sm:text-xs font-bold font-mono-num shrink-0 ${
                  marginPct >= 20
                    ? 'text-emerald-700'
                    : marginPct > 0
                    ? 'text-amber-700'
                    : 'text-slate-500'
                }`}
              >
                {formatNum(marginPct, 1)}%
              </span>
            </div>
            <div
              dir="ltr"
              className={`mt-1 text-base sm:text-xl font-extrabold font-mono-num text-right ${profitColor}`}
            >
              {profitFmt.usd}
            </div>
            {profitFmt.syp ? (
              <div className="text-[11px] sm:text-xs text-slate-500 font-mono-num mt-0.5 truncate">
                {profitFmt.syp}
              </div>
            ) : (
              <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 truncate">
                الفاتورة ناقص التكلفة
              </div>
            )}
          </div>

          {/* 4. المتبقي على الزبون */}
          <div className="px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl bg-slate-50 border border-slate-200/80 min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">
                المتبقي
              </span>
              <span className="text-[10px] sm:text-xs text-slate-500 shrink-0">
                مدفوع:{' '}
                <span dir="ltr" className="inline-block font-mono-num">
                  {formatCurrencyDual(summary?.totalPaid ?? 0, workshop).usd}
                </span>
              </span>
            </div>
            <div
              dir="ltr"
              className={`mt-1 text-base sm:text-xl font-extrabold font-mono-num text-right ${remainingColor}`}
            >
              {remFmt.usd}
            </div>
            {remFmt.syp ? (
              <div className="text-[11px] sm:text-xs text-slate-500 font-mono-num mt-0.5 truncate">
                {remFmt.syp}
              </div>
            ) : (
              <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 truncate">
                {remainingVal === 0 && invoiceVal > 0
                  ? 'مسدد بالكامل'
                  : remainingVal < 0
                  ? 'رصيد دائن للزبون'
                  : 'الرصيد المتبقي للتحصيل'}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
