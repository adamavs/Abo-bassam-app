import { Copy, Printer } from 'lucide-react';
import { CATEGORY_LABELS, PROFILE_LABELS } from '../config/defaults';
import type { ProjectSummary } from '../engine/calculations';
import { buildWorkshopWhatsAppText } from '../engine/whatsapp';
import type { AppConfig, Project } from '../types';
import { formatNum } from '../utils/format';

interface WorkshopTabProps {
  project: Project;
  summary: ProjectSummary;
  config: AppConfig;
  onNotify: (msg: string) => void;
}

export function WorkshopTab({
  project,
  summary,
  config,
  onNotify,
}: WorkshopTabProps) {
  const aluPieces = summary.pieceCalcs.filter(
    (p) => p.piece.category !== 'abajour'
  );
  const abajourPieces = summary.pieceCalcs.filter(
    (p) => p.piece.category === 'abajour'
  );
  const colorName =
    config.aluminumColors.find((c) => c.id === project.aluminumColorId)?.name ??
    '';

  const handleCopyWhatsApp = async () => {
    const text = buildWorkshopWhatsAppText(project, summary, config);
    try {
      await navigator.clipboard.writeText(text);
      onNotify('تم نسخ أمر تفصيل الورشة ومعمل الأبجور للواتساب.');
    } catch {
      onNotify('تعذر النسخ التلقائي للحافظة.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Action Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            أمر تفصيل الورشة والخصم وأمر معمل الأبجور
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            الألمنيوم: {project.aluminumType} ({colorName}) · جميع القياسات بالسنتيمتر والمساحات بالمتر المربع
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap"
          >
            <Copy className="w-4 h-4" />
            <span>نسخ للواتساب</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة ورقة الورشة</span>
          </button>
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print-only pb-4 border-b-2 border-slate-900 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold">{config.workshop.name}</h1>
            <p className="text-sm text-slate-600">
              أمر تفصيل الورشة والخصم — مشروع: {project.name}
            </p>
          </div>
          <div className="text-left text-xs text-slate-600">
            <div>الألمنيوم: {project.aluminumType} ({colorName})</div>
            {project.customerName && <div>الزبون: {project.customerName}</div>}
          </div>
        </div>
      </div>

      {/* Section 1: Aluminum Workshop Deductions */}
      <section className="space-y-4">
        <h3 className="text-sm font-extrabold text-slate-800">
          تفصيل وخصم قطع الألمنيوم ({aluPieces.length} بند)
        </h3>

        {aluPieces.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            لا توجد قطع ألمنيوم (شباك، باب، طاقة، سقيفة) في المشروع حتى الآن.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {aluPieces.map((pc, idx) => (
              <div
                key={pc.piece.id}
                className="print-break-inside-avoid bg-white border border-slate-200 rounded-2xl overflow-hidden"
              >
                <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-xs text-amber-400 font-bold">
                      #{idx + 1}
                    </span>
                    <span className="font-bold text-sm truncate">
                      {pc.piece.label || CATEGORY_LABELS[pc.piece.category]}
                    </span>
                    <span className="text-xs text-slate-300">
                      ({CATEGORY_LABELS[pc.piece.category]}
                      {pc.piece.category === 'skylight'
                        ? pc.piece.skylightMode === 'moving'
                          ? ' متحرك'
                          : ' ثابت'
                        : ''}
                      {pc.piece.category === 'door'
                        ? ` · ${pc.piece.doorLeavesCount} درفة / ${pc.piece.doorKaabCount} كعب`
                        : ''}
                      )
                    </span>
                  </div>
                  <div className="font-mono-num text-xs font-bold text-amber-400 shrink-0 text-left">
                    <div>
                      {pc.hajibW > 0 || pc.hajibH > 0
                        ? `فعلي ${formatNum(pc.effectiveWidth)}×${formatNum(pc.effectiveHeight)} سم × ${pc.piece.qty}`
                        : `${pc.piece.width}×${pc.piece.height} سم × ${pc.piece.qty}`}
                    </div>
                    {(pc.hajibW > 0 || pc.hajibH > 0) && (
                      <div className="text-[10px] font-normal text-slate-300">
                        أصلي {formatNum(pc.baseWidth)}×{formatNum(pc.baseHeight)} + حاجب ({formatNum(pc.hajibW)}×{formatNum(pc.hajibH)})
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <table className="w-full text-xs text-right">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-100">
                        <th className="pb-1.5 font-semibold">المقطع</th>
                        <th className="pb-1.5 font-semibold">البيان</th>
                        <th className="pb-1.5 font-semibold text-left">طول القص</th>
                        <th className="pb-1.5 font-semibold text-left">العدد/قطعة</th>
                        <th className="pb-1.5 font-semibold text-left">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {pc.profileCuts.map((cut, cIdx) => (
                        <tr key={`${cut.profile}_${cIdx}`}>
                          <td className="py-1.5 font-bold text-slate-800">
                            {PROFILE_LABELS[cut.profile]}
                          </td>
                          <td className="py-1.5 text-slate-500">
                            <div>{cut.note}</div>
                            {cut.cutDetail && (cut.hajibAdded ?? 0) > 0 && (
                              <div className="text-[10px] font-mono-num text-amber-700 font-semibold">
                                {cut.cutDetail}
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 text-left font-mono-num font-bold text-slate-900">
                            {formatNum(cut.length)} سم
                          </td>
                          <td className="py-1.5 text-left font-mono-num text-slate-600">
                            ×{cut.countPerPiece}
                          </td>
                          <td className="py-1.5 text-left font-mono-num font-bold text-amber-700">
                            ×{cut.countPerPiece * pc.piece.qty}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Glass / Screen / Fiber summary */}
                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
                    {pc.glassAreaPerUnit > 0 && pc.glassWidth && pc.glassHeight && (
                      <div>
                        <span className="font-bold text-slate-700">البلور: </span>
                        <span className="font-mono-num text-slate-900">
                          {formatNum(pc.glassWidth)}×{formatNum(pc.glassHeight)} سم
                          {pc.piece.category === 'window' ? ' (×2 درفة)' : ''}
                        </span>{' '}
                        <span className="text-slate-500 font-mono-num">
                          ({formatNum(pc.totalGlassArea)} م²)
                        </span>
                      </div>
                    )}
                    {pc.screenAreaPerUnit > 0 && pc.screenWidth && pc.screenHeight && (
                      <div>
                        <span className="font-bold text-slate-700">المنخل: </span>
                        <span className="font-mono-num text-slate-900">
                          {formatNum(pc.screenWidth)}×{formatNum(pc.screenHeight)} سم
                        </span>{' '}
                        <span className="text-slate-500 font-mono-num">
                          ({formatNum(pc.totalScreenArea)} م²)
                        </span>
                      </div>
                    )}
                    {pc.fiberAreaPerUnit > 0 && pc.fiberWidth && pc.fiberHeight && (
                      <div>
                        <span className="font-bold text-slate-700">الفايبر: </span>
                        <span className="font-mono-num text-slate-900">
                          {formatNum(pc.fiberWidth)}×{formatNum(pc.fiberHeight)} سم
                        </span>{' '}
                        <span className="text-slate-500 font-mono-num">
                          ({formatNum(pc.totalFiberArea)} م²)
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Abajour Factory Order */}
      <section className="print-break-inside-avoid bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">أمر معمل الأبجور</h3>
            <p className="text-xs text-slate-500">
              عرض قص الشفرة = العرض - {config.formulas.abajourCutWidthDeduction} سم · عدد الشفرات = ROUND((الارتفاع + {config.formulas.abajourHeightAdd}) ÷ قياس الشفرة)
            </p>
          </div>
        </div>

        {abajourPieces.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            لا توجد بنود أبجور مضافة في هذا المشروع.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-3 px-4">البند</th>
                  <th className="py-3 px-3">نوع الأبجور</th>
                  <th className="py-3 px-3 text-center">المقاس الأصلي</th>
                  <th className="py-3 px-3 text-center">العدد</th>
                  <th className="py-3 px-3 text-left">عرض قص الشفرة</th>
                  <th className="py-3 px-3 text-left">عدد الشفرات</th>
                  <th className="py-3 px-3 text-left">مساحة المعمل</th>
                  <th className="py-3 px-4 text-left">مساحة الزبون</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {abajourPieces.map((ab) => (
                  <tr key={ab.piece.id}>
                    <td className="py-3 px-4 font-bold text-slate-900">
                      {ab.piece.label || 'أبجور'}
                    </td>
                    <td className="py-3 px-3 text-slate-700">{ab.piece.abajourType}</td>
                    <td className="py-3 px-3 text-center font-mono-num">
                      {ab.piece.width}×{ab.piece.height} سم
                    </td>
                    <td className="py-3 px-3 text-center font-mono-num font-bold">
                      {ab.piece.qty}
                    </td>
                    <td className="py-3 px-3 text-left font-mono-num font-bold text-amber-700">
                      {formatNum(ab.abajourCutWidth ?? 0)} سم
                    </td>
                    <td className="py-3 px-3 text-left font-mono-num font-bold text-slate-900">
                      {ab.abajourSlatCount} شفرة ({ab.piece.slatSize} سم)
                    </td>
                    <td className="py-3 px-3 text-left font-mono-num font-bold text-slate-900">
                      {formatNum(ab.abajourTotalFactoryArea ?? 0)} م²
                    </td>
                    <td className="py-3 px-4 text-left font-mono-num text-slate-600">
                      {formatNum(ab.totalClientArea)} م²
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-900 text-white text-xs sm:text-sm font-bold">
                <tr>
                  <td colSpan={6} className="py-3 px-4">
                    إجمالي مساحات الأبجور
                  </td>
                  <td className="py-3 px-3 text-left font-mono-num text-amber-400">
                    {formatNum(
                      abajourPieces.reduce(
                        (s, a) => s + (a.abajourTotalFactoryArea ?? 0),
                        0
                      )
                    )}{' '}
                    م²
                  </td>
                  <td className="py-3 px-4 text-left font-mono-num">
                    {formatNum(
                      abajourPieces.reduce((s, a) => s + a.totalClientArea, 0)
                    )}{' '}
                    م²
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
