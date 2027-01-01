import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Printer,
  Scissors,
  Sparkles,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORY_LABELS } from '../config/defaults';
import type { ProjectSummary } from '../engine/calculations';
import type { CuttingPlanResult } from '../engine/cuttingStock';
import {
  computeProjectOffcutPlans,
  formatOffcutLength,
  getMergedColorOptions,
  getMergedTypeOptions,
  resolveColorLabel,
  resolveColorSwatch,
  sanitizeOffcuts,
  type OffcutUnit,
  type ProfileOffcutCuttingPlan,
  type ProjectOffcutPlanSummary,
  type UsedOffcutBar,
} from '../engine/offcutsLogic';
import type {
  AluminumColor,
  AluminumOffcut,
  AppConfig,
  CuttingSettings,
  Project,
} from '../types';
import { formatNum } from '../utils/format';

interface CuttingStockTabProps {
  project: Project;
  summary: ProjectSummary;
  config: AppConfig;
  offcuts: AluminumOffcut[];
  onUpdateProject?: (patch: Partial<Project>) => void;
  onUpdateCuttingSettings: (patch: Partial<CuttingSettings>) => void;
  onApplyOffcutsPlan: (planSummary: ProjectOffcutPlanSummary) => void;
  onSendLeftoversToOffcuts: (planSummary: ProjectOffcutPlanSummary) => void;
  onOpenOffcutsTab?: () => void;
}

const CUT_PALETTE = [
  'bg-slate-800 text-white border-slate-900',
  'bg-amber-500 text-slate-950 border-amber-600',
  'bg-sky-700 text-white border-sky-800',
  'bg-teal-700 text-white border-teal-800',
  'bg-indigo-700 text-white border-indigo-800',
  'bg-stone-700 text-white border-stone-800',
];

function UsedOffcutRow({
  bar,
  index,
  unit,
  colorList,
}: {
  bar: UsedOffcutBar;
  index: number;
  unit: OffcutUnit;
  colorList: AluminumColor[];
}) {
  const isReusable = bar.reusableOffcut > 0;
  const isWaste = bar.actualWaste > 0;
  const safeOrig = Math.max(1, bar.originalLength);
  const remPct = Math.max(0, (bar.remainingLength / safeOrig) * 100);
  const barColorLabel = resolveColorLabel(bar.colorId, bar.colorName, colorList);
  const barTypeLabel = (bar.aluminumType ?? '').trim();

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-bold text-emerald-950 flex flex-wrap items-center gap-2">
          <span>
            فضلة #{index + 1} (طول أصلي: {formatOffcutLength(bar.originalLength, unit)})
          </span>
          {(barTypeLabel || barColorLabel) && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-bold bg-white border border-emerald-300 text-emerald-900 rounded-md">
              <span
                className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                style={{
                  backgroundColor: resolveColorSwatch(
                    bar.colorId,
                    bar.colorName,
                    colorList
                  ),
                }}
              />
              <span>
                {barTypeLabel}
                {barTypeLabel && barColorLabel ? ' — ' : ''}
                {barColorLabel}
              </span>
            </span>
          )}
          {bar.note?.trim() && (
            <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 rounded-md">
              {bar.note}
            </span>
          )}
          <span className="font-normal text-emerald-800/80 font-mono-num">
            ({bar.cuts.length} قصّة · مقصوص {formatNum(bar.usedLength)} سم · هدر منشار{' '}
            {formatNum(bar.kerfLoss)} سم)
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono-num">
          <span className="font-bold text-emerald-900">
            استغلال {formatNum(bar.utilizationPct, 1)}%
          </span>
          {isReusable && (
            <span className="font-bold text-emerald-700">
              المتبقي من الفضلة: {formatNum(bar.reusableOffcut)} سم
            </span>
          )}
          {isWaste && (
            <span className="font-bold text-red-600">
              هالك: {formatNum(bar.actualWaste)} سم
            </span>
          )}
          {!isReusable && !isWaste && (
            <span className="font-bold text-emerald-700">استهلاك مثالي 100%</span>
          )}
        </div>
      </div>

      {/* Horizontal Offcut Bar Diagram */}
      <div
        className="w-full h-11 rounded-lg bg-white border border-emerald-300 overflow-hidden flex items-stretch"
        role="img"
        aria-label={`فضلة ${index + 1} طول ${bar.originalLength} سم بنسبة استغلال ${bar.utilizationPct}%`}
      >
        {bar.cuts.map((cut, cIdx) => {
          const widthPct = (cut.length / safeOrig) * 100;
          const colorCls = CUT_PALETTE[cIdx % CUT_PALETTE.length];
          return (
            <div
              key={`${cut.id}_${cIdx}`}
              style={{ width: `${widthPct}%` }}
              title={`${cut.pieceLabel ? cut.pieceLabel + ' - ' : ''}${cut.label}: ${cut.length} سم${cut.cutDetail && (cut.hajibAdded ?? 0) > 0 ? ` (${cut.cutDetail})` : ''}`}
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

        {bar.remainingLength > 0.1 && (
          <div
            style={{ width: `${remPct}%` }}
            title={
              isReusable
                ? `المتبقي من الفضلة: ${bar.remainingLength} سم (للعرض فقط — لا يُضاف للمخزون تلقائياً)`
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
                {isReusable ? 'متبقي ' : 'هالك '}
                {formatNum(bar.remainingLength, 1)}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function BarsDiagramList({
  plan,
  unitLabel,
}: {
  plan: CuttingPlanResult;
  unitLabel: string;
}) {
  return (
    <div className="space-y-4">
      {plan.bars.map((bar) => {
        const isReusable = bar.reusableOffcut > 0;
        const isWaste = bar.actualWaste > 0;
        const remPct = Math.max(0, (bar.remainingLength / plan.barLength) * 100);

        return (
          <div key={bar.barIndex} className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-bold text-slate-800">
                {unitLabel} جديد #{bar.barIndex}{' '}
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
                    المتبقي من القضيب: {formatNum(bar.reusableOffcut)} سم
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
                    title={`${cut.pieceLabel ? cut.pieceLabel + ' - ' : ''}${cut.label}: ${cut.length} سم${cut.cutDetail && (cut.hajibAdded ?? 0) > 0 ? ` (${cut.cutDetail})` : ''}`}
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

              {bar.remainingLength > 0.1 && (
                <div
                  style={{ width: `${remPct}%` }}
                  title={
                    isReusable
                      ? `المتبقي من القضيب: ${bar.remainingLength} سم (للعرض فقط — لا يُضاف للمخزون تلقائياً)`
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
                      {isReusable ? 'متبقي ' : 'هالك '}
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
  );
}

function ProfileOffcutPlanCard({
  profilePlan,
  totalCutCm,
  unit,
  hasInventoryOffcuts,
  colorList,
}: {
  profilePlan: ProfileOffcutCuttingPlan;
  totalCutCm: number;
  unit: OffcutUnit;
  hasInventoryOffcuts: boolean;
  colorList: AluminumColor[];
}) {
  const newBarsPlan = profilePlan.newBarsPlan;
  const hasUsedOffcuts = hasInventoryOffcuts && profilePlan.usedOffcuts.length > 0;
  const fullyCoveredByOffcuts = hasUsedOffcuts && profilePlan.newBarsNeeded === 0;

  return (
    <section className="print-break-inside-avoid bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Section Header */}
      <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-base font-extrabold text-slate-900">
              مقطع {profilePlan.label}
            </h3>
            {profilePlan.newBarsSavedByOffcuts > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-extrabold bg-emerald-600 text-white rounded-md">
                <Sparkles className="w-3.5 h-3.5" />
                <span>وفّر {profilePlan.newBarsSavedByOffcuts} قضيب من الفضلات!</span>
              </span>
            )}
            {newBarsPlan.barsSaved > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-extrabold bg-sky-700 text-white rounded-md">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>تحسين قص: -{newBarsPlan.barsSaved} قضيب</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            طول القضيب الجديد: {profilePlan.barLength} سم · إجمالي الطول المقصوص:{' '}
            {formatNum(totalCutCm)} سم
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          {hasUsedOffcuts && (
            <div>
              <span className="text-emerald-700 font-semibold">فضلات مستخدمة: </span>
              <span className="font-mono-num font-extrabold text-emerald-800 text-sm">
                {profilePlan.usedOffcuts.length} قطعة
              </span>
            </div>
          )}
          <div>
            <span className="text-slate-500">قضبان جديدة مطلوبة: </span>
            <span className="font-mono-num font-extrabold text-slate-900 text-sm">
              {profilePlan.newBarsNeeded} قضيب
            </span>
            {hasUsedOffcuts && (
              <span className="text-slate-400 font-mono-num mr-1">
                (بدلاً من {profilePlan.baselineBarsNeeded})
              </span>
            )}
          </div>
          <div>
            <span className="text-emerald-700 font-semibold">
              المتبقي من القضبان ({newBarsPlan.minReusableOffcut} سم+):{' '}
            </span>
            <span className="font-mono-num font-bold text-emerald-700">
              {formatNum(profilePlan.totalReusableAllCm)} سم
            </span>
          </div>
          <div>
            <span className="text-red-700 font-semibold">هالك فعلي: </span>
            <span className="font-mono-num font-bold text-red-700">
              {formatNum(profilePlan.totalWasteAllCm)} سم
            </span>
          </div>
        </div>
      </div>

      {/* Oversized Piece Alert */}
      {newBarsPlan.oversizedPieces.length > 0 && (
        <div
          role="alert"
          className="mx-5 mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800"
        >
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">
              تحذير: توجد قطع أطول من طول القضيب ({newBarsPlan.barLength} سم)!
            </div>
            <div className="mt-1 space-y-0.5">
              {newBarsPlan.oversizedPieces.map((ov) => (
                <div key={ov.id} className="font-mono-num">
                  • {ov.pieceLabel ? `${ov.pieceLabel} — ` : ''}
                  {ov.label}: {formatNum(ov.length)} سم (أكبر من {newBarsPlan.barLength} سم)
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="p-5 space-y-5">
        {/* Section 1: Cut from Inventory Offcuts */}
        {hasUsedOffcuts && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-200/80">
              <div className="flex items-center gap-2">
                <Boxes className="w-4 h-4 text-emerald-700 shrink-0" />
                <h4 className="text-sm font-extrabold text-emerald-900">
                  مقصوص من فضلات المخزون
                </h4>
                <span className="px-2 py-0.5 text-[11px] font-bold bg-emerald-600 text-white rounded-md font-mono-num">
                  {profilePlan.usedOffcuts.length} فضلة · {profilePlan.offcutCutsCount} قصّة
                </span>
              </div>
              <div className="text-xs font-mono-num text-emerald-800 font-bold">
                مقصوص: {formatNum(profilePlan.totalUsedFromOffcutsCm)} سم · المتبقي:{' '}
                {formatNum(profilePlan.totalReusableFromOffcutsCm)} سم
              </div>
            </div>

            <div className="space-y-4">
              {profilePlan.usedOffcuts.map((bar, idx) => (
                <UsedOffcutRow
                  key={bar.instanceId}
                  bar={bar}
                  index={idx}
                  unit={unit}
                  colorList={colorList}
                />
              ))}
            </div>
          </div>
        )}

        {/* Section 2: Cut from Brand-New Full Bars */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Scissors className="w-4 h-4 text-slate-700 shrink-0" />
              <h4 className="text-sm font-extrabold text-slate-900">
                مقصوص من بروفيلات جديدة
              </h4>
              <span className="px-2 py-0.5 text-[11px] font-bold bg-slate-800 text-white rounded-md font-mono-num">
                {profilePlan.newBarsNeeded} قضيب جديد
              </span>
            </div>
            {profilePlan.newBarsNeeded > 0 && (
              <div className="text-xs font-mono-num text-slate-600">
                استغلال:{' '}
                <strong className="text-slate-900">
                  {formatNum(newBarsPlan.overallUtilizationPct, 1)}%
                </strong>{' '}
                · (FFD: {newBarsPlan.ffdBarsCount} · نظري: {newBarsPlan.theoreticalMinBars})
              </div>
            )}
          </div>

          {fullyCoveredByOffcuts ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-bold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>لا حاجة لقضبان جديدة — تم تغطية كامل قصّات هذا المقطع من فضلات المخزون!</span>
            </div>
          ) : newBarsPlan.bars.length === 0 ? (
            <p className="text-xs text-slate-500">لا توجد قصّات من قضبان جديدة.</p>
          ) : (
            <BarsDiagramList plan={newBarsPlan} unitLabel="قضيب" />
          )}
        </div>
      </div>
    </section>
  );
}

function FiberPlanVisualCard({
  title,
  subtitle,
  plan,
}: {
  title: string;
  subtitle: string;
  plan: CuttingPlanResult;
}) {
  return (
    <section className="print-break-inside-avoid bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-base font-extrabold text-slate-900">{title}</h3>
            {plan.barsSaved > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-extrabold bg-emerald-600 text-white rounded-md">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>وفّر {plan.barsSaved} لوح!</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span className="text-slate-500">العدد المطلوب: </span>
            <span className="font-mono-num font-extrabold text-slate-900 text-sm">
              {plan.totalBars} لوح
            </span>
          </div>
          <div>
            <span className="text-slate-500">الاستغلال: </span>
            <span className="font-mono-num font-bold text-slate-900">
              {formatNum(plan.overallUtilizationPct, 1)}%
            </span>
          </div>
        </div>
      </div>

      {plan.oversizedPieces.length > 0 && (
        <div
          role="alert"
          className="mx-5 mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800"
        >
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">
              تحذير: توجد قطع أطول من طول اللوح ({plan.barLength} سم)!
            </div>
            <div className="mt-1 space-y-0.5">
              {plan.oversizedPieces.map((ov) => (
                <div key={ov.id} className="font-mono-num">
                  • {ov.pieceLabel ? `${ov.pieceLabel} — ` : ''}
                  {ov.label}: {formatNum(ov.length)} سم
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="p-5">
        <BarsDiagramList plan={plan} unitLabel="لوح" />
      </div>
    </section>
  );
}

export function CuttingStockTab({
  project,
  summary,
  config,
  offcuts,
  onUpdateProject,
  onUpdateCuttingSettings,
  onApplyOffcutsPlan,
  onSendLeftoversToOffcuts,
  onOpenOffcutsTab,
}: CuttingStockTabProps) {
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [sendLeftoversModalOpen, setSendLeftoversModalOpen] = useState(false);

  const useOffcutsFirst = config.cutting.useOffcutsFirst !== false;
  const offcutUnit: OffcutUnit = config.cutting.offcutUnit === 'mm' ? 'mm' : 'cm';

  const validOffcuts = useMemo(() => sanitizeOffcuts(offcuts), [offcuts]);
  const hasInventoryOffcuts = validOffcuts.length > 0;

  const offcutPlanSummary = useMemo(
    () =>
      computeProjectOffcutPlans(
        project,
        summary,
        config,
        validOffcuts,
        useOffcutsFirst && hasInventoryOffcuts
      ),
    [project, summary, config, validOffcuts, useOffcutsFirst, hasInventoryOffcuts]
  );

  const activeProfilePlans = useMemo(
    () =>
      offcutPlanSummary.profiles.filter(
        (p) =>
          p.usedOffcuts.length > 0 ||
          p.newBarsNeeded > 0 ||
          p.newBarsPlan.oversizedPieces.length > 0
      ),
    [offcutPlanSummary.profiles]
  );

  const totalCutCmMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of summary.profileSummaries) {
      map.set(p.profile, p.totalCutCm);
    }
    return map;
  }, [summary.profileSummaries]);

  const hasFiber =
    summary.fiberCuttingPlan.totalBars > 0 ||
    summary.fiberCuttingPlan.oversizedPieces.length > 0;

  const typeOptions = useMemo(
    () => getMergedTypeOptions(config.aluminumTypes, validOffcuts),
    [config.aluminumTypes, validOffcuts]
  );

  const colorOptions = useMemo(
    () => getMergedColorOptions(config.aluminumColors, validOffcuts),
    [config.aluminumColors, validOffcuts]
  );

  const projectColorLabel = useMemo(
    () =>
      resolveColorLabel(
        project.aluminumColorId,
        undefined,
        config.aluminumColors
      ) || 'غير محدد',
    [config.aluminumColors, project.aluminumColorId]
  );

  const projectColorSwatch = useMemo(
    () =>
      resolveColorSwatch(
        project.aluminumColorId,
        undefined,
        config.aluminumColors
      ),
    [config.aluminumColors, project.aluminumColorId]
  );

  // Preview numbers for approval & manual send-leftovers modals
  const approvalPreview = useMemo(() => {
    let returnedShortened = 0;
    let addedFromNewBars = 0;
    const minReuse = config.cutting.minReusableOffcut;
    for (const p of offcutPlanSummary.profiles) {
      for (const used of p.usedOffcuts) {
        if (used.remainingLength >= minReuse && used.remainingLength > 0) {
          returnedShortened++;
        }
      }
      for (const bar of p.newBarsPlan.bars) {
        if (bar.reusableOffcut >= minReuse && bar.reusableOffcut > 0) {
          addedFromNewBars++;
        }
      }
    }
    return {
      consumed: offcutPlanSummary.totalUsedOffcutPieces,
      returnedShortened,
      addedFromNewBars,
      totalSendableLeftovers: returnedShortened + addedFromNewBars,
    };
  }, [offcutPlanSummary, config.cutting.minReusableOffcut]);

  const formattedAppliedAt = useMemo(() => {
    if (!project.offcutsAppliedAt) return null;
    try {
      return new Date(project.offcutsAppliedAt).toLocaleString('ar-SY', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return project.offcutsAppliedAt;
    }
  }, [project.offcutsAppliedAt]);

  return (
    <div className="space-y-6">
      {/* Top Optimization Overview Bar */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  محرك تفصيل القص الذكي (Best-Fit + Branch-and-Bound)
                </h2>
                {hasInventoryOffcuts && offcutPlanSummary.totalNewBarsSavedByOffcuts > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-extrabold bg-emerald-600 text-white rounded-md">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      وفّر {offcutPlanSummary.totalNewBarsSavedByOffcuts} قضيب من الفضلات!
                    </span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                طول القضيب: {config.cutting.barLength} سم · السفلية: {config.cutting.sillLength} سم · سن المنشار: {config.cutting.kerf} سم · حد الفضلة الصالحة: {config.cutting.minReusableOffcut} سم فأكثر
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {hasInventoryOffcuts && approvalPreview.consumed > 0 && (
              <button
                type="button"
                onClick={() => setApproveModalOpen(true)}
                className="flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>اعتماد القص وتحديث المخزون</span>
              </button>
            )}
            {approvalPreview.totalSendableLeftovers > 0 && (
              <button
                type="button"
                onClick={() => setSendLeftoversModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap"
              >
                <Boxes className="w-4 h-4 text-emerald-700" />
                <span>
                  إرسال هذه البواقي إلى المخزون ({approvalPreview.totalSendableLeftovers})
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة مخطط القص</span>
            </button>
          </div>
        </div>

        {/* Order Default Type & Color Selection Bar (Strict Matching) */}
        <div className="no-print p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-extrabold text-sky-950">
              <span
                className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                style={{ backgroundColor: projectColorSwatch }}
              />
              <span>
                مطابقة صارمة: {project.aluminumType || 'غير محدد'} — {projectColorLabel}
              </span>
            </div>

            {onUpdateProject && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="نوع الألمنيوم للطلبية"
                  value={project.aluminumType}
                  onChange={(e) =>
                    onUpdateProject({ aluminumType: e.target.value })
                  }
                  className="h-8 px-2.5 text-xs font-bold bg-white border border-sky-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  {typeOptions.map((t) => (
                    <option key={t} value={t}>
                      النوع: {t}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="لون الألمنيوم للطلبية"
                  value={project.aluminumColorId}
                  onChange={(e) =>
                    onUpdateProject({ aluminumColorId: e.target.value })
                  }
                  className="h-8 px-2.5 text-xs font-bold bg-white border border-sky-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  {colorOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      اللون: {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <span className="text-[11px] font-semibold text-sky-900/80">
            يمكن تخصيص النوع أو اللون لكل قطعة منفردة من شاشة تعديل القطعة.
          </span>
        </div>

        {/* Toggle Switch: Use Offcuts First */}
        <div className="no-print p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-3 cursor-pointer select-none flex-1 min-w-[240px]">
            <button
              type="button"
              role="switch"
              aria-checked={useOffcutsFirst}
              onClick={() =>
                onUpdateCuttingSettings({ useOffcutsFirst: !useOffcutsFirst })
              }
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                useOffcutsFirst ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
                  useOffcutsFirst ? 'left-0.5' : 'right-0.5'
                }`}
              />
            </button>
            <div>
              <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                استخدام فضلات المخزون أولاً قبل القص من البروفيلات الجديدة
              </div>
              <div className="text-[11px] text-slate-500">
                {hasInventoryOffcuts
                  ? `يطابق بصرامة نفس (النوع + اللون + السحبة) بطريقة «أفضل ملاءمة» مع احتساب سماكة المنشار (${config.cutting.kerf} سم).`
                  : 'مخزون الفضلات فارغ حالياً — يتم حساب كامل القص من بروفيلات جديدة.'}
              </div>
            </div>
          </label>

          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 font-mono-num">
              فضلات مطابقة للنوع واللون: {offcutPlanSummary.totalMatchingOffcutsAvailable} قطعة
            </span>
            {onOpenOffcutsTab && (
              <button
                type="button"
                onClick={onOpenOffcutsTab}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 font-bold text-slate-800 transition-colors whitespace-nowrap"
              >
                <Boxes className="w-3.5 h-3.5 text-amber-600" />
                <span>إدارة المخزون</span>
              </button>
            )}
          </div>
        </div>

        {/* Already-applied indicator */}
        {formattedAppliedAt && (
          <div className="no-print px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              تم اعتماد خصم الفضلات لهذا المشروع مسبقاً بتاريخ{' '}
              <strong className="font-mono-num">{formattedAppliedAt}</strong>. انتبه قبل الاعتماد مرة أخرى لتجنب التكرار.
            </span>
          </div>
        )}

        {/* Metrics Strip */}
        <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500">قضبان جديدة مطلوبة</div>
            <div className="mt-1 text-lg font-extrabold text-slate-900 font-mono-num">
              {offcutPlanSummary.totalNewBarsNeeded} قضيب
            </div>
            {offcutPlanSummary.totalUsedOffcutPieces > 0 && (
              <div className="text-[10px] text-slate-400 font-mono-num">
                (قبل الفضلات: {offcutPlanSummary.totalBaselineBarsNeeded})
              </div>
            )}
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/60">
            <div className="text-[11px] font-semibold text-emerald-800">
              قضبان تم توفيرها بالفضلات
            </div>
            <div className="mt-1 text-lg font-extrabold text-emerald-700 font-mono-num">
              {offcutPlanSummary.totalNewBarsSavedByOffcuts} قضيب
            </div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/60">
            <div className="text-[11px] font-semibold text-amber-900">
              فضلات مستخدمة من المخزون
            </div>
            <div className="mt-1 text-lg font-extrabold text-amber-800 font-mono-num">
              {offcutPlanSummary.totalUsedOffcutPieces} قطعة
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[11px] font-semibold text-slate-600">
              المتبقي من القضبان / هالك فعلي
            </div>
            <div className="mt-1 text-sm sm:text-base font-extrabold font-mono-num flex items-center justify-center gap-1.5">
              <span className="text-emerald-700">
                {formatNum(offcutPlanSummary.totalReusableRemainingCm)} سم
              </span>
              <span className="text-slate-300">/</span>
              <span className="text-red-600">
                {formatNum(offcutPlanSummary.totalActualWasteCm)} سم
              </span>
            </div>
          </div>
        </div>

        {/* Calculation Order Clarification Banner */}
        <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold">
            ترتيب الحساب المعتمد:
            <span className="font-normal mr-1.5">
              (1) البعد الأصلي + الحاجب = البعد الفعلي للقص
              {' ← '}
              (2) خصميات المقاطع والدرفة/الحلق
              {' ← '}
              (3) سماكة سلاح المنشار (Kerf: <strong className="font-mono-num">{config.cutting.kerf} سم</strong>) داخل مطابقة الفضلات والقص الذكي.
            </span>
          </div>
        </div>
      </section>

      {/* Per-Piece Effective Cutting Dimensions Table (Original + Hajib = Final) */}
      {summary.pieceCalcs.filter((pc) => pc.baseWidth > 0 && pc.baseHeight > 0).length > 0 && (
        <section className="print-break-inside-avoid bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                أبعاد القص الفعلية للقطع (شامل حاجب العرض وحاجب الارتفاع)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                تستخدم خوارزمية الفضلات (Best-Fit) ومخطط القص النهائي الأبعاد بعد جمع الحاجب مباشرة (مثال: 150 + 7 = 157 سم).
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/80 text-slate-600 font-bold border-b border-slate-200">
                  <th className="py-2.5 px-4">القطعة</th>
                  <th className="py-2.5 px-3">الفئة</th>
                  <th className="py-2.5 px-3">المقطع واللون</th>
                  <th className="py-2.5 px-3">العرض (أصلي + حاجب = فعلي)</th>
                  <th className="py-2.5 px-3">الارتفاع (أصلي + حاجب = فعلي)</th>
                  <th className="py-2.5 px-3 text-center">العدد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.pieceCalcs
                  .filter((pc) => pc.baseWidth > 0 && pc.baseHeight > 0)
                  .map((pc) => {
                    const pType =
                      (pc.piece.aluminumType ?? '').trim() ||
                      project.aluminumType ||
                      'غير محدد';
                    const pColorLabel =
                      resolveColorLabel(
                        pc.piece.aluminumColorId || project.aluminumColorId,
                        pc.piece.aluminumColorName,
                        config.aluminumColors
                      ) || 'غير محدد';
                    return (
                    <tr key={pc.piece.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                        {pc.piece.label || CATEGORY_LABELS[pc.piece.category]}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {CATEGORY_LABELS[pc.piece.category]}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-[11px] font-bold">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                            style={{
                              backgroundColor: resolveColorSwatch(
                                pc.piece.aluminumColorId ||
                                  project.aluminumColorId,
                                pc.piece.aluminumColorName,
                                config.aluminumColors
                              ),
                            }}
                          />
                          <span>
                            {pType} — {pColorLabel}
                          </span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                        {pc.hajibW > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-slate-500">{formatNum(pc.baseWidth)}</span>
                            <span className="text-amber-700 font-bold">+{formatNum(pc.hajibW)}</span>
                            <span className="text-slate-400">=</span>
                            <strong className="text-slate-950 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              {formatNum(pc.effectiveWidth)} سم
                            </strong>
                          </span>
                        ) : (
                          <span className="text-slate-800 font-semibold">
                            {formatNum(pc.effectiveWidth)} سم{' '}
                            <span className="text-[10px] text-slate-400 font-normal">(بدون حاجب)</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                        {pc.hajibH > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <span className="text-slate-500">{formatNum(pc.baseHeight)}</span>
                            <span className="text-amber-700 font-bold">+{formatNum(pc.hajibH)}</span>
                            <span className="text-slate-400">=</span>
                            <strong className="text-slate-950 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              {formatNum(pc.effectiveHeight)} سم
                            </strong>
                          </span>
                        ) : (
                          <span className="text-slate-800 font-semibold">
                            {formatNum(pc.effectiveHeight)} سم{' '}
                            <span className="text-[10px] text-slate-400 font-normal">(بدون حاجب)</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono-num font-bold text-slate-800">
                        ×{Math.max(1, Math.round(pc.piece.qty || 1))}
                      </td>
                    </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Filter Bar */}
      {(activeProfilePlans.length > 0 || hasFiber) && (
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
            عرض الكل ({activeProfilePlans.length + (hasFiber ? 1 : 0)})
          </button>
          {activeProfilePlans.map((p) => (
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
              {p.label} ({p.newBarsNeeded} جديد
              {p.usedOffcuts.length > 0 ? ` · ${p.usedOffcuts.length} فضلة` : ''})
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
      {activeProfilePlans.length === 0 && !hasFiber ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
          لا توجد مقاسات قص حالياً. أضف شبابيك أو أبواب أو طاقات أو سقائف من تبويب «المقاسات والأبجور» لإنشاء مخطط القص الذكي.
        </div>
      ) : (
        <div className="space-y-5">
          {activeProfilePlans
            .filter((p) => selectedFilter === 'all' || selectedFilter === p.profile)
            .map((profPlan) => (
              <ProfileOffcutPlanCard
                key={profPlan.profile}
                profilePlan={profPlan}
                totalCutCm={totalCutCmMap.get(profPlan.profile) ?? 0}
                unit={offcutUnit}
                hasInventoryOffcuts={hasInventoryOffcuts}
                colorList={config.aluminumColors}
              />
            ))}

          {hasFiber && (selectedFilter === 'all' || selectedFilter === 'fiber') && (
            <FiberPlanVisualCard
              title="ألواح الفايبر (أبواب وسقائف)"
              subtitle={`طول اللوح القياسي: ${config.cutting.fiberLength} سم · إجمالي المقصوص: ${formatNum(summary.fiberCuttingPlan.totalCutLength)} سم`}
              plan={summary.fiberCuttingPlan}
            />
          )}
        </div>
      )}

      {/* Approve Cutting (Deduct-Only) Modal */}
      {approveModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-cutting-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-lg w-full overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <h3 id="approve-cutting-title" className="text-base font-bold text-slate-900">
                  اعتماد القص وتحديث المخزون
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setApproveModalOpen(false)}
                aria-label="إغلاق"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-slate-700">
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                سيتم <strong className="text-slate-900">فقط خصم الفضلات المستهلكة</strong> من مخزون الورشة لمشروع{' '}
                <strong className="text-slate-900">«{project.name}»</strong>:
              </p>

              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-center">
                <div className="text-xs font-bold text-red-700">فضلات ستُخصم من المخزون</div>
                <div className="mt-1 text-2xl font-extrabold text-red-800 font-mono-num">
                  -{approvalPreview.consumed} قطعة
                </div>
              </div>

              <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
                لن تُضاف أي بواقي تلقائياً إلى مخزون الفضلات. إذا أردت حفظ البواقي الصالحة ({config.cutting.minReusableOffcut} سم فأكثر) في المخزون لاحقاً، يمكنك الضغط يدوياً على زر «إرسال هذه البواقي إلى المخزون».
              </div>

              {formattedAppliedAt && (
                <div className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    تنبيه: تم اعتماد خصم الفضلات لهذا المشروع سابقاً بتاريخ {formattedAppliedAt}. التأكيد مرة أخرى سيخصمها مجدداً.
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setApproveModalOpen(false)}
                className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={approvalPreview.consumed === 0}
                onClick={() => {
                  onApplyOffcutsPlan(offcutPlanSummary);
                  setApproveModalOpen(false);
                }}
                className="px-5 py-2 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
              >
                تأكيد خصم الفضلات المستخدمة فقط
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Manual Send Leftovers to Inventory Modal */}
      {sendLeftoversModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="send-leftovers-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-lg w-full overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Boxes className="w-5 h-5" />
                </div>
                <h3 id="send-leftovers-title" className="text-base font-bold text-slate-900">
                  إرسال البواقي إلى مخزون الفضلات
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSendLeftoversModalOpen(false)}
                aria-label="إغلاق"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-slate-700">
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                بناءً على طلبك اليدوي، سيتم حفظ البواقي الصالحة الناتجة عن قص مشروع{' '}
                <strong className="text-slate-900">«{project.name}»</strong> في مخزون الفضلات:
              </p>

              <div className="grid grid-cols-2 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                  <div className="text-[11px] font-bold text-sky-700">بواقي قضبان جديدة</div>
                  <div className="mt-1 text-xl font-extrabold text-sky-800 font-mono-num">
                    +{approvalPreview.addedFromNewBars}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[11px] font-bold text-emerald-700">بواقي فضلات مقصوصة</div>
                  <div className="mt-1 text-xl font-extrabold text-emerald-800 font-mono-num">
                    +{approvalPreview.returnedShortened}
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
                تُحفظ فقط القطع التي يبلغ طولها{' '}
                <strong className="font-mono-num text-slate-800">
                  {config.cutting.minReusableOffcut} سم فأكثر
                </strong>
                . بدون الضغط على زر التأكيد هنا، لن يُضاف أي شيء إلى المخزون.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSendLeftoversModalOpen(false)}
                className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  onSendLeftoversToOffcuts(offcutPlanSummary);
                  setSendLeftoversModalOpen(false);
                }}
                className="px-5 py-2 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
              >
                تأكيد إرسال البواقي للمخزون
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
