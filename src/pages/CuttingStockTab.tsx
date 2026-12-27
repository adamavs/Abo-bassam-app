import { AlertTriangle, CheckCircle2, Printer, Scissors } from 'lucide-react';
import { useState } from 'react';
import type { ProjectSummary } from '../engine/calculations';
import type { CuttingPlanResult } from '../engine/cuttingStock';
import type { AppConfig, Project } from '../types';
import { formatNum } from '../utils/format';

interface CuttingStockTabProps {
  project: Project;
  summary: ProjectSummary;
  config: AppConfig;
}

const CUT_PALETTE = [
  'bg-slate-800 text-white border-slate-900',
  'bg-amber-500 text-slate-950 border-amber-600',
  'bg-sky-700 text-white border-sky-800',
  'bg-teal-700 text-white border-teal-800',
  'bg-indigo-700 text-white border-indigo-800',
  'bg-stone-700 text-white border-stone-800',
];

function PlanVisualCard({
  title,
  subtitle,
  plan,
  unitLabel = 'قضيب',
}: {
  title: string;
  subtitle: string;
  plan: CuttingPlanResult;
  unitLabel?: string;
}) {
  return (
    <section className="print-break-inside-avoid bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Section Header */}
      <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-base font-extrabold text-slate-900">{title}</h3>
            {plan.barsSaved > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-extrabold bg-emerald-600 text-white rounded-md">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  وفّر {plan.barsSaved} {unitLabel}!
                </span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span className="text-slate-500">العدد المطلوب: </span>
            <span className="font-mono-num font-extrabold text-slate-900 text-sm">
              {plan.totalBars} {unitLabel}
            </span>
            <span className="text-slate-400 font-mono-num mr-1">
              (FFD: {plan.ffdBarsCount} · نظري: {plan.theoreticalMinBars})
            </span>
          </div>
          <div>
            <span className="text-slate-500">الاستغلال: </span>
            <span className="font-mono-num font-bold text-slate-900">
              {formatNum(plan.overallUtilizationPct, 1)}%
            </span>
          </div>
          <div>
            <span className="text-emerald-700 font-semibold">فضلة صالحة ({plan.minReusableOffcut} سم فأكثر): </span>
            <span className="font-mono-num font-bold text-emerald-700">
              {formatNum(plan.totalReusableOffcut)} سم
            </span>
          </div>
          <div>
            <span className="text-red-700 font-semibold">هالك فعلي: </span>
            <span className="font-mono-num font-bold text-red-700">
              {formatNum(plan.totalActualWaste)} سم
            </span>
          </div>
        </div>
      </div>

      {/* Oversized Piece Alert */}
      {plan.oversizedPieces.length > 0 && (
        <div
          role="alert"
          className="mx-5 mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800"
        >
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">
              تحذير: توجد قطع أطول من طول ال{unitLabel} ({plan.barLength} سم)!
            </div>
            <div className="mt-1 space-y-0.5">
              {plan.oversizedPieces.map((ov) => (
                <div key={ov.id} className="font-mono-num">
                  • {ov.pieceLabel ? `${ov.pieceLabel} — ` : ''}
                  {ov.label}: {formatNum(ov.length)} سم (أكبر من {plan.barLength} سم)
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bars Visual Layout */}
      <div className="p-5 space-y-4">
        {plan.bars.map((bar) => {
          const isReusable = bar.reusableOffcut > 0;
          const isWaste = bar.actualWaste > 0;
          const remPct = Math.max(0, (bar.remainingLength / plan.barLength) * 100);

          return (
            <div key={bar.barIndex} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-bold text-slate-800">
                  {unitLabel} #{bar.barIndex}{' '}
                  <span className="font-normal text-slate-500 font-mono-num">
                    ({bar.cuts.length} قصّة · مقصوص {formatNum(bar.usedLength)} سم · هدر منشار{' '}
                    {formatNum(bar.kerfLoss)} سم)
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono-num">
                  <span className="font-bold text-slate-700">
                    استغلال {formatNum(bar.utilizationPct, 1)}%
                  </span>
                  {isReusable && (
                    <span className="font-bold text-emerald-700">
                      فضلة صالحة: {formatNum(bar.reusableOffcut)} سم
                    </span>
                  )}
                  {isWaste && (
                    <span className="font-bold text-red-600">
                      هالك: {formatNum(bar.actualWaste)} سم
                    </span>
                  )}
                  {!isReusable && !isWaste && (
                    <span className="font-bold text-emerald-700">قص مثالي 100%</span>
                  )}
                </div>
              </div>

              {/* Horizontal Cutting Bar Diagram */}
              <div
                className="w-full h-11 rounded-lg bg-slate-100 border border-slate-300 overflow-hidden flex items-stretch"
                role="img"
                aria-label={`${unitLabel} ${bar.barIndex} بنسبة استغلال ${bar.utilizationPct}%`}
              >
                {bar.cuts.map((cut, cIdx) => {
                  const widthPct = (cut.length / plan.barLength) * 100;
                  const colorCls = CUT_PALETTE[cIdx % CUT_PALETTE.length];
                  return (
                    <div
                      key={`${cut.id}_${cIdx}`}
                      style={{ width: `${widthPct}%` }}
                      title={`${cut.pieceLabel ? cut.pieceLabel + ' - ' : ''}${cut.label}: ${cut.length} سم`}
                      className={`h-full flex flex-col items-center justify-center px-1 border-l text-[11px] font-bold overflow-hidden select-none ${colorCls}`}
                    >
                      <span className="font-mono-num leading-tight truncate">
                        {formatNum(cut.length, 1)}
                      </span>
                      {widthPct >= 14 && cut.pieceLabel && (
                        <span className="text-[9px] opacity-80 truncate max-w-full leading-tight">
                          {cut.pieceLabel}
                        </span>
                      )}
                    </div>
                  );
                })}

                {/* Remaining segment (Reusable Offcut vs Real Waste) */}
                {bar.remainingLength > 0.1 && (
                  <div
                    style={{ width: `${remPct}%` }}
                    title={
                      isReusable
                        ? `فضلة صالحة لإعادة الاستخدام: ${bar.remainingLength} سم`
                        : `هالك فعلي: ${bar.remainingLength} سم`
                    }
                    className={`h-full flex items-center justify-center px-1 text-[10px] font-bold font-mono-num overflow-hidden ${
                      isReusable
                        ? 'bg-emerald-100 text-emerald-800 border-r border-emerald-300'
                        : 'bg-red-100 text-red-700 border-r border-red-300'
                    }`}
                  >
                    {remPct >= 6 && (
                      <span className="truncate">
                        {isReusable ? 'صالحة ' : 'هالك '}
                        {formatNum(bar.remainingLength, 1)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function CuttingStockTab({ summary, config }: CuttingStockTabProps) {
  const [selectedFilter, setSelectedFilter] = useState<string>('all');

  const activeProfiles = summary.profileSummaries.filter(
    (p) => p.barsNeeded > 0 || p.cuttingPlan.oversizedPieces.length > 0
  );
  const hasFiber =
    summary.fiberCuttingPlan.totalBars > 0 ||
    summary.fiberCuttingPlan.oversizedPieces.length > 0;

  const totalReusableAll =
    activeProfiles.reduce((s, p) => s + p.cuttingPlan.totalReusableOffcut, 0) +
    summary.fiberCuttingPlan.totalReusableOffcut;
  const totalWasteAll =
    activeProfiles.reduce((s, p) => s + p.cuttingPlan.totalActualWaste, 0) +
    summary.fiberCuttingPlan.totalActualWaste;

  const avgUtilization =
    activeProfiles.length > 0
      ? activeProfiles.reduce((s, p) => s + p.cuttingPlan.overallUtilizationPct, 0) /
        activeProfiles.length
      : 0;

  return (
    <div className="space-y-6">
      {/* Top Optimization Overview Bar */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  محرك تفصيل القص الذكي (Branch-and-Bound + Max-Fill)
                </h2>
                {summary.totalAluminumBarsSaved > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-extrabold bg-emerald-600 text-white rounded-md">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>وفّر {summary.totalAluminumBarsSaved} قضيب!</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                طول القضيب: {config.cutting.barLength} سم · السفلية: {config.cutting.sillLength} سم · سن المنشار: {config.cutting.kerf} سم · حد الفضلة الصالحة: {config.cutting.minReusableOffcut} سم فأكثر
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="no-print flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة مخطط القص</span>
          </button>
        </div>

        {/* Metrics Strip */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500">إجمالي قضبان الألمنيوم</div>
            <div className="mt-1 text-lg font-extrabold text-slate-900 font-mono-num">
              {summary.totalAluminumBars} قضيب
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500">متوسط الاستغلال</div>
            <div className="mt-1 text-lg font-extrabold text-slate-900 font-mono-num">
              {formatNum(avgUtilization, 1)}%
            </div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/60">
            <div className="text-[11px] font-semibold text-emerald-800">
              الفضلة الصالحة ({config.cutting.minReusableOffcut} سم فأكثر)
            </div>
            <div className="mt-1 text-lg font-extrabold text-emerald-700 font-mono-num">
              {formatNum(totalReusableAll)} سم
            </div>
          </div>
          <div className="p-3 rounded-xl bg-red-50/60 border border-red-200/60">
            <div className="text-[11px] font-semibold text-red-800">
              الهالك الفعلي (أقل من {config.cutting.minReusableOffcut} سم)
            </div>
            <div className="mt-1 text-lg font-extrabold text-red-700 font-mono-num">
              {formatNum(totalWasteAll)} سم
            </div>
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      {(activeProfiles.length > 0 || hasFiber) && (
        <div className="no-print flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-slate-200 rounded-xl">
          <button
            type="button"
            onClick={() => setSelectedFilter('all')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
              selectedFilter === 'all'
                ? 'bg-slate-900 text-amber-400'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            عرض الكل ({activeProfiles.length + (hasFiber ? 1 : 0)})
          </button>
          {activeProfiles.map((p) => (
            <button
              key={p.profile}
              type="button"
              onClick={() => setSelectedFilter(p.profile)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                selectedFilter === p.profile
                  ? 'bg-slate-900 text-amber-400'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {p.label} ({p.barsNeeded})
            </button>
          ))}
          {hasFiber && (
            <button
              type="button"
              onClick={() => setSelectedFilter('fiber')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                selectedFilter === 'fiber'
                  ? 'bg-slate-900 text-amber-400'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              ألواح الفايبر ({summary.totalFiberSheetsNeeded})
            </button>
          )}
        </div>
      )}

      {/* Cutting Plans */}
      {activeProfiles.length === 0 && !hasFiber ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
          لا توجد مقاسات قص حالياً. أضف شبابيك أو أبواب أو طاقات أو سقائف من تبويب «المقاسات والأبجور» لإنشاء مخطط القص الذكي.
        </div>
      ) : (
        <div className="space-y-5">
          {activeProfiles
            .filter((p) => selectedFilter === 'all' || selectedFilter === p.profile)
            .map((prof) => (
              <PlanVisualCard
                key={prof.profile}
                title={`مقطع ${prof.label}`}
                subtitle={`طول القضيب: ${prof.barLength} سم · إجمالي الطول المقصوص: ${formatNum(prof.totalCutCm)} سم`}
                plan={prof.cuttingPlan}
                unitLabel="قضيب"
              />
            ))}

          {hasFiber && (selectedFilter === 'all' || selectedFilter === 'fiber') && (
            <PlanVisualCard
              title="ألواح الفايبر (أبواب وسقائف)"
              subtitle={`طول اللوح القياسي: ${config.cutting.fiberLength} سم · إجمالي المقصوص: ${formatNum(summary.fiberCuttingPlan.totalCutLength)} سم`}
              plan={summary.fiberCuttingPlan}
              unitLabel="لوح"
            />
          )}
        </div>
      )}
    </div>
  );
}
