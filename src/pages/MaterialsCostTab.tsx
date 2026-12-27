import { RotateCcw } from 'lucide-react';
import type { ProjectSummary } from '../engine/calculations';
import type { AppConfig, MaterialOverride, Project } from '../types';
import { formatCurrencyDual, formatNum } from '../utils/format';

interface MaterialsCostTabProps {
  project: Project;
  summary: ProjectSummary;
  config: AppConfig;
  onUpdateProject: (patch: Partial<Project>) => void;
  onUpdateMaterialOverride: (key: string, override: MaterialOverride | null) => void;
}

export function MaterialsCostTab({
  project,
  summary,
  config,
  onUpdateProject,
  onUpdateMaterialOverride,
}: MaterialsCostTabProps) {
  const activeColor =
    config.aluminumColors.find((c) => c.id === project.aluminumColorId) ??
    config.aluminumColors[0];
  const activeWeightSys =
    config.weightSystems.find((w) => w.id === project.weightSystemId) ??
    config.weightSystems[0];

  const activeProfiles = summary.profileSummaries.filter((p) => p.barsNeeded > 0);

  return (
    <div className="space-y-6">
      {/* Section 1: Aluminum Profiles, Bars & Weights */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              المطلوب من قضبان الألمنيوم والأوزان
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              اللون: {activeColor?.name} (${activeColor?.pricePerKg}/كغ) · نظام الوزن الصافي: {activeWeightSys?.name}
            </p>
          </div>

          {/* Pricing basis toggle */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => onUpdateProject({ weightPricingMode: 'bars_6m' })}
              className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                project.weightPricingMode === 'bars_6m'
                  ? 'bg-slate-900 text-amber-400'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              تسعير بوزن القضبان (6م)
            </button>
            <button
              type="button"
              onClick={() => onUpdateProject({ weightPricingMode: 'net_cm' })}
              className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                project.weightPricingMode === 'net_cm'
                  ? 'bg-slate-900 text-amber-400'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              تسعير بالوزن الصافي (كغ/سم)
            </button>
          </div>
        </div>

        {activeProfiles.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            لا توجد مقاطع ألمنيوم مطلوبة بعد. أضف قطعاً في تبويب «المقاسات والأبجور».
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-3 px-4">المقطع</th>
                  <th className="py-3 px-3 text-left">طول القضيب</th>
                  <th className="py-3 px-3 text-left">إجمالي المقصوص</th>
                  <th className="py-3 px-3 text-left">عدد القضبان</th>
                  <th className="py-3 px-3 text-left">الوزن (قضبان 6م)</th>
                  <th className="py-3 px-3 text-left">الوزن الصافي (كغ/سم)</th>
                  <th className="py-3 px-4 text-left">التكلفة المعتمدة ($)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeProfiles.map((prof) => {
                  const chosenCost =
                    project.weightPricingMode === 'net_cm'
                      ? prof.costNet
                      : prof.cost6m;
                  return (
                    <tr key={prof.profile} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {prof.label}
                      </td>
                      <td className="py-3 px-3 text-left font-mono-num text-slate-600">
                        {prof.barLength} سم
                      </td>
                      <td className="py-3 px-3 text-left font-mono-num text-slate-700">
                        {formatNum(prof.totalCutCm)} سم
                      </td>
                      <td className="py-3 px-3 text-left font-mono-num font-bold text-slate-900">
                        {prof.barsNeeded} قضيب
                        {prof.barsSaved > 0 && (
                          <span className="text-xs text-emerald-700 font-bold mr-1.5">
                            (وفّر {prof.barsSaved})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-left font-mono-num text-slate-700">
                        {formatNum(prof.weight6mKg)} كغ
                      </td>
                      <td className="py-3 px-3 text-left font-mono-num text-slate-700">
                        {formatNum(prof.netWeightKg)} كغ
                      </td>
                      <td className="py-3 px-4 text-left font-mono-num font-bold text-slate-900">
                        {formatCurrencyDual(chosenCost, config.workshop).usd}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-900 text-white text-xs sm:text-sm font-bold">
                <tr>
                  <td colSpan={3} className="py-3 px-4">
                    إجمالي الألمنيوم المطلوب
                  </td>
                  <td className="py-3 px-3 text-left font-mono-num">
                    {summary.totalAluminumBars} قضيب
                  </td>
                  <td className="py-3 px-3 text-left font-mono-num">
                    {formatNum(summary.totalAluminumWeight6m)} كغ
                  </td>
                  <td className="py-3 px-3 text-left font-mono-num">
                    {formatNum(summary.totalAluminumWeightNet)} كغ
                  </td>
                  <td className="py-3 px-4 text-left font-mono-num text-amber-400">
                    {formatCurrencyDual(summary.aluminumCost, config.workshop).usd}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Section 2: Editable Accessories, Glass, Screen & Fiber */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              تفصيل الإكسسوارات والبلور والمنخل والفايبر (قابل للتعديل المباشر)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يمكنك تعديل أي كمية أو سعر وحدة مباشرة لهذا المشروع دون تغيير الإعدادات العامة للنظام.
            </p>
          </div>
          <div className="text-xs text-slate-600 font-mono-num">
            البلور: {formatNum(summary.totalGlassArea)} م² · المنخل: {formatNum(summary.totalScreenArea)} م² · الفايبر: {summary.totalFiberSheetsNeeded} لوح
          </div>
        </div>

        {summary.accessoriesLines.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            لا توجد إكسسوارات أو مواد محسوبة بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-3 px-4">البند / المادة</th>
                  <th className="py-3 px-3">الوحدة</th>
                  <th className="py-3 px-3 w-32">الكمية المحسوبة</th>
                  <th className="py-3 px-3 w-32">الكمية المعتمدة</th>
                  <th className="py-3 px-3 w-32">سعر الوحدة ($)</th>
                  <th className="py-3 px-4 text-left">الإجمالي ($)</th>
                  <th className="py-3 px-3 w-12 text-center">إعادة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.accessoriesLines.map((line) => (
                  <tr
                    key={line.key}
                    className={
                      line.isOverriddenAtProject
                        ? 'bg-amber-50/40'
                        : 'bg-white hover:bg-slate-50/60'
                    }
                  >
                    <td className="py-2.5 px-4">
                      <span className="font-bold text-slate-900">{line.name}</span>
                      {line.hasPieceOverrides && (
                        <span className="mr-2 text-[11px] font-semibold text-amber-700">
                          (تخصيص قطعة)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">{line.unit}</td>
                    <td className="py-2.5 px-3 font-mono-num text-xs text-slate-500">
                      {formatNum(line.computedQty)}
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={line.effectiveQty}
                        aria-label={`الكمية المعتمدة لـ ${line.name}`}
                        onChange={(e) =>
                          onUpdateMaterialOverride(line.key, {
                            ...project.materialOverrides[line.key],
                            qty: Number(e.target.value),
                          })
                        }
                        className="w-24 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.effectiveUnitPrice}
                        aria-label={`سعر الوحدة لـ ${line.name}`}
                        onChange={(e) =>
                          onUpdateMaterialOverride(line.key, {
                            ...project.materialOverrides[line.key],
                            unitPrice: Number(e.target.value),
                          })
                        }
                        className="w-24 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </td>
                    <td className="py-2.5 px-4 text-left font-mono-num font-bold text-slate-900">
                      {formatCurrencyDual(line.totalCost, config.workshop).usd}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {line.isOverriddenAtProject && (
                        <button
                          type="button"
                          title="إعادة للقيمة المحسوبة تلقائياً"
                          aria-label={`إعادة ${line.name} للقيمة التلقائية`}
                          onClick={() => onUpdateMaterialOverride(line.key, null)}
                          className="p-1.5 text-amber-600 hover:text-slate-900 rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-900 text-white text-xs sm:text-sm font-bold">
                <tr>
                  <td colSpan={5} className="py-3 px-4">
                    إجمالي الإكسسوارات والبلور والمنخل والفايبر
                  </td>
                  <td className="py-3 px-4 text-left font-mono-num text-amber-400">
                    {formatCurrencyDual(
                      summary.accessoriesAndConsumablesCost,
                      config.workshop
                    ).usd}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Section 3: Full Profitability Analysis */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-bold text-slate-900 pb-3 mb-4 border-b border-slate-100">
          ملخص التكاليف وصافي الربح
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Cost breakdown list */}
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">تكلفة الألمنيوم</span>
              <span className="font-mono-num font-bold text-slate-900">
                {formatCurrencyDual(summary.aluminumCost, config.workshop).usd}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">تكلفة الإكسسوارات والبلور والمنخل والفايبر</span>
              <span className="font-mono-num font-bold text-slate-900">
                {formatCurrencyDual(
                  summary.accessoriesAndConsumablesCost,
                  config.workshop
                ).usd}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">تكلفة معمل الأبجور</span>
              <span className="font-mono-num font-bold text-slate-900">
                {formatCurrencyDual(summary.abajourFactoryCost, config.workshop).usd}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">تكلفة المطبخ التقديرية</span>
              <span className="font-mono-num font-bold text-slate-900">
                {formatCurrencyDual(summary.kitchenCost, config.workshop).usd}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">تكلفة الأكورديون التقديرية</span>
              <span className="font-mono-num font-bold text-slate-900">
                {formatCurrencyDual(summary.accordionCost, config.workshop).usd}
              </span>
            </div>
            <div className="flex items-center justify-between pt-2 text-base font-extrabold text-slate-900">
              <span>إجمالي التكلفة التقديرية</span>
              <span className="font-mono-num">
                {formatCurrencyDual(summary.estimatedTotalCost, config.workshop).usd}
              </span>
            </div>
          </div>

          {/* Net Profit Box */}
          <div className="p-5 rounded-2xl bg-slate-900 text-white flex flex-col justify-between space-y-4">
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">صافي الفاتورة للزبون (بعد الخصم)</span>
                <span className="font-mono-num font-bold text-white">
                  {formatCurrencyDual(summary.netInvoiceTotal, config.workshop).usd}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">إجمالي التكلفة التقديرية</span>
                <span className="font-mono-num font-bold text-slate-300">
                  - {formatCurrencyDual(summary.estimatedTotalCost, config.workshop).usd}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-700 flex items-end justify-between">
              <div>
                <div className="text-xs text-slate-400">صافي الربح التقديري</div>
                <div
                  className={`text-2xl sm:text-3xl font-extrabold font-mono-num mt-1 ${
                    summary.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {formatCurrencyDual(summary.netProfit, config.workshop).usd}
                </div>
                {config.workshop.showSyp && (
                  <div className="text-xs text-slate-400 font-mono-num mt-0.5">
                    {formatCurrencyDual(summary.netProfit, config.workshop).syp}
                  </div>
                )}
              </div>
              <div className="text-left">
                <div className="text-xs text-slate-400">نسبة هامش الربح</div>
                <div className="text-xl font-extrabold font-mono-num text-amber-400">
                  {formatNum(summary.profitMarginPct, 1)}%
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
