import {
  Copy,
  Edit3,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { NumericInput } from '../components/NumericInput';
import { CATEGORY_LABELS } from '../config/defaults';
import type { ProjectSummary } from '../engine/calculations';
import { resolveColorLabel } from '../engine/offcutsLogic';
import type { AppConfig, PieceCategory, PieceItem, Project } from '../types';
import { formatCurrencyDual, formatNum } from '../utils/format';

interface MeasurementsTabProps {
  project: Project;
  summary: ProjectSummary;
  config: AppConfig;
  onUpdateProject: (patch: Partial<Project>) => void;
  onAddPieceModal: (category?: PieceCategory) => void;
  onEditPieceModal: (piece: PieceItem) => void;
  onEditPieceAccessories: (piece: PieceItem) => void;
  onQuickUpdatePiece: (pieceId: string, patch: Partial<PieceItem>) => void;
  onDuplicatePiece: (pieceId: string) => void;
  onDeletePiece: (pieceId: string) => void;
}

export function MeasurementsTab({
  project,
  summary,
  config,
  onUpdateProject,
  onAddPieceModal,
  onEditPieceModal,
  onEditPieceAccessories,
  onQuickUpdatePiece,
  onDuplicatePiece,
  onDeletePiece,
}: MeasurementsTabProps) {
  return (
    <div className="space-y-6">
      {/* Project Metadata Panel */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">
            بيانات المشروع ومواصفات الألمنيوم
          </h2>
          <span className="text-xs text-slate-500">
            تُحدث الحسابات والأوزان تلقائياً عند تغيير أي مواصفة
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="proj-name-inp" className="block text-xs font-semibold text-slate-600 mb-1">
              اسم المشروع
            </label>
            <input
              id="proj-name-inp"
              type="text"
              value={project.name}
              onChange={(e) => onUpdateProject({ name: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div>
            <label htmlFor="proj-cust-inp" className="block text-xs font-semibold text-slate-600 mb-1">
              اسم الزبون
            </label>
            <input
              id="proj-cust-inp"
              type="text"
              value={project.customerName}
              onChange={(e) => onUpdateProject({ customerName: e.target.value })}
              placeholder="اسم الزبون"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div>
            <label htmlFor="proj-phone-inp" className="block text-xs font-semibold text-slate-600 mb-1">
              رقم الهاتف
            </label>
            <input
              id="proj-phone-inp"
              type="text"
              value={project.customerPhone}
              onChange={(e) => onUpdateProject({ customerPhone: e.target.value })}
              placeholder="09xxxxxxxx"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-num focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div>
            <label htmlFor="proj-addr-inp" className="block text-xs font-semibold text-slate-600 mb-1">
              العنوان
            </label>
            <input
              id="proj-addr-inp"
              type="text"
              value={project.customerAddress}
              onChange={(e) => onUpdateProject({ customerAddress: e.target.value })}
              placeholder="المدينة / الحي"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div>
            <label htmlFor="proj-alu-type" className="block text-xs font-semibold text-slate-600 mb-1">
              نوع الألمنيوم
            </label>
            <select
              id="proj-alu-type"
              value={project.aluminumType}
              onChange={(e) => onUpdateProject({ aluminumType: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {config.aluminumTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="proj-alu-color" className="block text-xs font-semibold text-slate-600 mb-1">
              اللون وسعر الكيلو
            </label>
            <select
              id="proj-alu-color"
              value={project.aluminumColorId}
              onChange={(e) => onUpdateProject({ aluminumColorId: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {config.aluminumColors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (${c.pricePerKg}/كغ)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="proj-ws-sys" className="block text-xs font-semibold text-slate-600 mb-1">
              نظام الأوزان الصافي (كغ/سم)
            </label>
            <select
              id="proj-ws-sys"
              value={project.weightSystemId}
              onChange={(e) => onUpdateProject({ weightSystemId: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {config.weightSystems.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="proj-abajour-def" className="block text-xs font-semibold text-slate-600 mb-1">
              نوع الأبجور الافتراضي
            </label>
            <select
              id="proj-abajour-def"
              value={project.abajourType}
              onChange={(e) => onUpdateProject({ abajourType: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {config.abajourTypes.map((ab) => (
                <option key={ab} value={ab}>
                  {ab}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Pieces & Abajour Table Section */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              جدول المقاسات (شبابيك، أبواب، طاقات، سقائف، أبجور)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يمكنك تعديل القياسات والسعر مباشرة في الصف أو فتح التعديل التفصيلي وتخصيص إكسسوار كل قطعة على حدة.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onAddPieceModal('window')}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة قطعة</span>
            </button>
          </div>
        </div>

        {/* Quick-Add Bar by Type */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">إضافة سريعة حسب النوع:</span>
          {(['window', 'door', 'skylight', 'shed', 'abajour'] as PieceCategory[]).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onAddPieceModal(cat)}
                className="px-2.5 py-1 font-semibold text-slate-700 bg-white border border-slate-200 hover:border-amber-400 hover:text-slate-900 rounded-md transition-colors whitespace-nowrap"
              >
                + {CATEGORY_LABELS[cat]}
              </button>
            )
          )}
        </div>

        {summary.pieceCalcs.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-semibold text-slate-600">
              لا توجد قطع مضافة في هذا المشروع بعد.
            </p>
            <p className="text-xs text-slate-400 mt-1">
              ابدأ بإضافة شباك أو باب أو طاقة أو سقيفة أو أبجور لحساب المساحات والقص والتكلفة تلقائياً.
            </p>
            <button
              type="button"
              onClick={() => onAddPieceModal('window')}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة أول قطعة</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-3 px-3 w-10 text-center">#</th>
                  <th className="py-3 px-3 min-w-36">الوصف / النوع</th>
                  <th className="py-3 px-2 w-24">العرض (سم)</th>
                  <th className="py-3 px-2 w-24">الارتفاع (سم)</th>
                  <th className="py-3 px-2 w-20">العدد</th>
                  <th className="py-3 px-2 w-24">سعر م² ($)</th>
                  <th className="py-3 px-3 text-left">مساحة الزبون</th>
                  <th className="py-3 px-3 text-left">الإجمالي ($)</th>
                  <th className="py-3 px-3 text-center min-w-44">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.pieceCalcs.map((pc, idx) => {
                  const p = pc.piece;
                  const customAccCount = p.accessoryOverrides?.length ?? 0;
                  const priceDual = formatCurrencyDual(pc.totalPrice, config.workshop);

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3 text-center font-mono-num text-xs text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          value={p.label}
                          aria-label={`وصف القطعة ${idx + 1}`}
                          onChange={(e) =>
                            onQuickUpdatePiece(p.id, { label: e.target.value })
                          }
                          className="w-full font-bold text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-amber-500 rounded px-1.5 py-0.5 text-sm focus:outline-none"
                        />
                        <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 px-1.5 mt-0.5">
                          <span className="font-semibold text-slate-700">
                            {CATEGORY_LABELS[p.category]}
                          </span>
                          {p.category === 'door' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {p.doorLeavesCount} درفة / {p.doorKaabCount} كعب
                              </span>
                            </>
                          )}
                          {p.category === 'skylight' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{p.skylightMode === 'moving' ? 'متحرك' : 'ثابت'}</span>
                            </>
                          )}
                          {p.category === 'abajour' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {p.abajourType} ({pc.abajourSlatCount} شفرة)
                              </span>
                            </>
                          )}
                          {(pc.hajibW > 0 || pc.hajibH > 0) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num text-amber-800 font-semibold">
                                حاجب +{formatNum(pc.hajibW)}/+{formatNum(pc.hajibH)} ← فعلي للقص{' '}
                                {formatNum(pc.effectiveWidth)}×{formatNum(pc.effectiveHeight)}
                              </span>
                            </>
                          )}
                          {(p.aluminumType?.trim() ||
                            p.aluminumColorId?.trim() ||
                            p.aluminumColorName?.trim()) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold">
                                {p.aluminumType?.trim() || project.aluminumType} —{' '}
                                {resolveColorLabel(
                                  p.aluminumColorId || project.aluminumColorId,
                                  p.aluminumColorName,
                                  config.aluminumColors
                                )}
                              </span>
                            </>
                          )}
                          {customAccCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 font-bold">
                                إكسسوار مخصص ({customAccCount})
                              </span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <NumericInput
                          value={p.width}
                          placeholder="العرض"
                          aria-label={`عرض ${p.label}`}
                          onValueChange={(val) =>
                            onQuickUpdatePiece(p.id, { width: val })
                          }
                          className="w-20 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num text-right bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <NumericInput
                          value={p.height}
                          placeholder="الارتفاع"
                          aria-label={`ارتفاع ${p.label}`}
                          onValueChange={(val) =>
                            onQuickUpdatePiece(p.id, { height: val })
                          }
                          className="w-20 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num text-right bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <NumericInput
                          integerOnly
                          value={p.qty}
                          placeholder="1"
                          aria-label={`عدد ${p.label}`}
                          onValueChange={(val) =>
                            onQuickUpdatePiece(p.id, {
                              qty: val,
                            })
                          }
                          className="w-16 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num text-right bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <NumericInput
                          value={p.pricePerM2}
                          placeholder="السعر"
                          aria-label={`سعر متر ${p.label}`}
                          onValueChange={(val) =>
                            onQuickUpdatePiece(p.id, {
                              pricePerM2: val,
                            })
                          }
                          className="w-20 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num text-right bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-left font-mono-num text-slate-700 whitespace-nowrap">
                        <div>{formatNum(pc.totalClientArea)} م²</div>
                        {p.qty > 1 && (
                          <div className="text-[11px] text-slate-400">
                            ({formatNum(pc.clientAreaPerUnit)} × {p.qty})
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-left font-mono-num whitespace-nowrap">
                        <div className="font-bold text-slate-900">{priceDual.usd}</div>
                        {priceDual.syp && (
                          <div className="text-[11px] text-slate-400">{priceDual.syp}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-center gap-1">
                          {p.category !== 'abajour' && (
                            <button
                              type="button"
                              onClick={() => onEditPieceAccessories(p)}
                              title="تعديل إكسسوارات هذه القطعة"
                              aria-label={`تعديل إكسسوارات ${p.label}`}
                              className={`flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                                customAccCount > 0
                                  ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">إكسسوار</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditPieceModal(p)}
                            title="تعديل تفصيلي"
                            aria-label={`تعديل تفصيلي للقطعة ${p.label}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicatePiece(p.id)}
                            title="تكرار قطعة"
                            aria-label={`تكرار ${p.label}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePiece(p.id)}
                            title="حذف"
                            aria-label={`حذف ${p.label}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-900 text-white text-xs sm:text-sm font-bold">
                <tr>
                  <td colSpan={6} className="py-3 px-4">
                    مجموع الألمنيوم والأبجور ({summary.pieceCalcs.reduce((s, x) => s + x.piece.qty, 0)} قطعة)
                  </td>
                  <td className="py-3 px-3 text-left font-mono-num">
                    {formatNum(
                      summary.pieceCalcs.reduce((s, x) => s + x.totalClientArea, 0)
                    )}{' '}
                    م²
                  </td>
                  <td className="py-3 px-3 text-left font-mono-num text-amber-400">
                    {formatCurrencyDual(
                      summary.aluminumRevenue + summary.abajourRevenue,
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
    </div>
  );
}
