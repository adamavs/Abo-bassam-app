import { AlertTriangle, Copy, Plus, Trash2 } from 'lucide-react';
import type { ProjectSummary } from '../engine/calculations';
import type { AccordionItem, AppConfig, KitchenItem } from '../types';
import { formatCurrencyDual, formatNum, generateId } from '../utils/format';

interface KitchenAccordionTabProps {
  summary: ProjectSummary;
  config: AppConfig;
  kitchenItems: KitchenItem[];
  accordionItems: AccordionItem[];
  onChangeKitchen: (items: KitchenItem[]) => void;
  onChangeAccordion: (items: AccordionItem[]) => void;
}

const KITCHEN_PRESETS: {
  label: string;
  category: KitchenItem['category'];
  widthCm: number;
  qty: number;
  unitPrice: number;
  costPrice: number;
}[] = [
  { label: 'خزائن علوية (فوق)', category: 'upper', widthCm: 300, qty: 1, unitPrice: 120, costPrice: 75 },
  { label: 'خزائن سفلية (تحت)', category: 'lower', widthCm: 300, qty: 1, unitPrice: 140, costPrice: 88 },
  { label: 'جرارات', category: 'unit', widthCm: 0, qty: 3, unitPrice: 20, costPrice: 12 },
  { label: 'مفصلات', category: 'unit', widthCm: 0, qty: 10, unitPrice: 3, costPrice: 1.5 },
  { label: 'سكك', category: 'unit', widthCm: 0, qty: 3, unitPrice: 8, costPrice: 4.5 },
  { label: 'إكسسوار مطبخ', category: 'unit', widthCm: 0, qty: 1, unitPrice: 25, costPrice: 15 },
  { label: 'إضافات أخرى', category: 'unit', widthCm: 0, qty: 1, unitPrice: 30, costPrice: 18 },
];

export function KitchenAccordionTab({
  summary,
  config,
  kitchenItems,
  accordionItems,
  onChangeKitchen,
  onChangeAccordion,
}: KitchenAccordionTabProps) {
  const addKitchenItem = (preset?: (typeof KITCHEN_PRESETS)[number]) => {
    const next: KitchenItem = {
      id: generateId('kit'),
      name: preset?.label ?? 'بند مطبخ جديد',
      category: preset?.category ?? 'upper',
      widthCm: preset?.widthCm ?? 200,
      qty: preset?.qty ?? 1,
      unitPrice: preset?.unitPrice ?? 120,
      costPrice: preset?.costPrice ?? 75,
    };
    onChangeKitchen([...kitchenItems, next]);
  };

  const updateKitchenItem = (id: string, patch: Partial<KitchenItem>) => {
    onChangeKitchen(
      kitchenItems.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const duplicateKitchenItem = (id: string) => {
    const target = kitchenItems.find((i) => i.id === id);
    if (!target) return;
    onChangeKitchen([
      ...kitchenItems,
      { ...target, id: generateId('kit'), name: `${target.name} (نسخة)` },
    ]);
  };

  const deleteKitchenItem = (id: string) => {
    onChangeKitchen(kitchenItems.filter((i) => i.id !== id));
  };

  const addAccordionItem = (openings: 1 | 2 = 1) => {
    const next: AccordionItem = {
      id: generateId('acc'),
      label: openings === 1 ? 'باب أكورديون فتحة واحدة' : 'باب أكورديون فتحتان',
      width: openings === 1 ? 140 : 260,
      height: 220,
      openings,
      pricePerM2: 42,
      openingPrice: 10,
      singleLockPrice: openings === 1 ? 8 : 0,
      doubleLockPrice: openings === 2 ? 14 : 0,
      costPerM2: 24,
      qty: 1,
    };
    onChangeAccordion([...accordionItems, next]);
  };

  const updateAccordionItem = (id: string, patch: Partial<AccordionItem>) => {
    onChangeAccordion(
      accordionItems.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const duplicateAccordionItem = (id: string) => {
    const target = accordionItems.find((i) => i.id === id);
    if (!target) return;
    onChangeAccordion([
      ...accordionItems,
      { ...target, id: generateId('acc'), label: `${target.label} (نسخة)` },
    ]);
  };

  const deleteAccordionItem = (id: string) => {
    onChangeAccordion(accordionItems.filter((i) => i.id !== id));
  };

  return (
    <div className="space-y-8">
      {/* SECTION 1: KITCHEN */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">حسابات المطبخ</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              بنود «فوق» و«تحت» تُحسب بالمتر الطولي (العرض_سم ÷ 100 × السعر)، وبقية البنود (جرارات، مفصلات، سكك، إكسسوار) تُحسب (العدد × السعر).
            </p>
          </div>
          <button
            type="button"
            onClick={() => addKitchenItem(KITCHEN_PRESETS[0])}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة بند مطبخ</span>
          </button>
        </div>

        {/* Presets */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">إضافة سريعة:</span>
          {KITCHEN_PRESETS.map((pr) => (
            <button
              key={pr.label}
              type="button"
              onClick={() => addKitchenItem(pr)}
              className="px-2.5 py-1 font-semibold text-slate-700 bg-white border border-slate-200 hover:border-amber-400 rounded-md transition-colors whitespace-nowrap"
            >
              + {pr.label}
            </button>
          ))}
        </div>

        {summary.kitchenCalcs.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-slate-500">
            لا توجد بنود مطبخ مضافة حالياً. اختر من الإضافة السريعة بالأعلى لإضافة خزائن أو ملحقات.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-3 px-3 min-w-44">البند</th>
                  <th className="py-3 px-2 w-32">طريقة الحساب</th>
                  <th className="py-3 px-2 w-28">العرض(سم) / العدد</th>
                  <th className="py-3 px-2 w-24">سعر البيع ($)</th>
                  <th className="py-3 px-2 w-24">التكلفة ($)</th>
                  <th className="py-3 px-3 text-left">الإجمالي ($)</th>
                  <th className="py-3 px-3 text-center w-24">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.kitchenCalcs.map((kc) => {
                  const it = kc.item;
                  const isMeter = it.category === 'upper' || it.category === 'lower';
                  return (
                    <tr key={it.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          value={it.name}
                          aria-label={`اسم بند المطبخ ${it.name}`}
                          onChange={(e) =>
                            updateKitchenItem(it.id, { name: e.target.value })
                          }
                          className="w-full px-2 py-1 text-sm font-semibold border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <select
                          value={it.category}
                          aria-label={`نوع بند ${it.name}`}
                          onChange={(e) =>
                            updateKitchenItem(it.id, {
                              category: e.target.value as KitchenItem['category'],
                            })
                          }
                          className="w-full px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
                        >
                          <option value="upper">فوق (بالمتر)</option>
                          <option value="lower">تحت (بالمتر)</option>
                          <option value="unit">بالعدد</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-2">
                        {isMeter ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              step="5"
                              value={it.widthCm}
                              aria-label={`عرض ${it.name} بالسنتيمتر`}
                              onChange={(e) =>
                                updateKitchenItem(it.id, {
                                  widthCm: Number(e.target.value),
                                })
                              }
                              className="w-20 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                            />
                            <span className="text-[11px] text-slate-400">سم</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={it.qty}
                              aria-label={`عدد ${it.name}`}
                              onChange={(e) =>
                                updateKitchenItem(it.id, {
                                  qty: Number(e.target.value),
                                })
                              }
                              className="w-20 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                            />
                            <span className="text-[11px] text-slate-400">عدد</span>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={it.unitPrice}
                          aria-label={`سعر بيع ${it.name}`}
                          onChange={(e) =>
                            updateKitchenItem(it.id, {
                              unitPrice: Number(e.target.value),
                            })
                          }
                          className="w-20 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={it.costPrice}
                          aria-label={`تكلفة ${it.name}`}
                          onChange={(e) =>
                            updateKitchenItem(it.id, {
                              costPrice: Number(e.target.value),
                            })
                          }
                          className="w-20 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-left font-mono-num whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {formatCurrencyDual(kc.totalPrice, config.workshop).usd}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {isMeter ? `${formatNum(kc.effectiveMeasure)} م` : `${kc.effectiveMeasure} قطعة`}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => duplicateKitchenItem(it.id)}
                            aria-label={`تكرار ${it.name}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteKitchenItem(it.id)}
                            aria-label={`حذف ${it.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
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
                  <td colSpan={5} className="py-3 px-4">
                    إجمالي المطبخ (التكلفة التقديرية:{' '}
                    <span className="font-mono-num text-slate-300">
                      {formatCurrencyDual(summary.kitchenCost, config.workshop).usd}
                    </span>
                    )
                  </td>
                  <td className="py-3 px-3 text-left font-mono-num text-amber-400">
                    {formatCurrencyDual(summary.kitchenRevenue, config.workshop).usd}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* SECTION 2: ACCORDION DOORS */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              حسابات أبواب الأكورديون (الجداول القياسية الدقيقة)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يُحدد عدد الشفرات والعرض المحسوب تلقائياً من جدول الفتحة الواحدة (62–300 سم) والفتحتين (126–486 سم).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => addAccordionItem(1)}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>+ أكورديون (فتحة)</span>
            </button>
            <button
              type="button"
              onClick={() => addAccordionItem(2)}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>+ أكورديون (فتحتان)</span>
            </button>
          </div>
        </div>

        {summary.accordionCalcs.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-slate-500">
            لا توجد أبواب أكورديون مضافة حالياً. اضغط على «+ أكورديون» لإضافة باب جديد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-3 px-3 min-w-36">الوصف</th>
                  <th className="py-3 px-2 w-24">الفتحات</th>
                  <th className="py-3 px-2 w-20">العرض</th>
                  <th className="py-3 px-2 w-20">الارتفاع</th>
                  <th className="py-3 px-2">الشفرات / العرض المحسوب</th>
                  <th className="py-3 px-2 w-20">سعر م²</th>
                  <th className="py-3 px-2 w-20">سعر الفتحة</th>
                  <th className="py-3 px-2 w-20">قفل مفرد</th>
                  <th className="py-3 px-2 w-20">قفل مزدوج</th>
                  <th className="py-3 px-2 w-16">العدد</th>
                  <th className="py-3 px-3 text-left">الإجمالي ($)</th>
                  <th className="py-3 px-2 text-center w-20">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.accordionCalcs.map((ac) => {
                  const it = ac.item;
                  return (
                    <tr key={it.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          value={it.label}
                          aria-label={`وصف أكورديون ${it.label}`}
                          onChange={(e) =>
                            updateAccordionItem(it.id, { label: e.target.value })
                          }
                          className="w-full px-2 py-1 text-sm font-semibold border border-slate-200 rounded-md"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <select
                          value={it.openings}
                          aria-label={`عدد فتحات ${it.label}`}
                          onChange={(e) =>
                            updateAccordionItem(it.id, {
                              openings: Number(e.target.value) as 1 | 2,
                            })
                          }
                          className="w-full px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
                        >
                          <option value={1}>فتحة 1</option>
                          <option value={2}>فتحتان 2</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="1"
                          value={it.width}
                          aria-label={`عرض أكورديون ${it.label}`}
                          onChange={(e) =>
                            updateAccordionItem(it.id, {
                              width: Number(e.target.value),
                            })
                          }
                          className="w-18 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="1"
                          value={it.height}
                          aria-label={`ارتفاع أكورديون ${it.label}`}
                          onChange={(e) =>
                            updateAccordionItem(it.id, {
                              height: Number(e.target.value),
                            })
                          }
                          className="w-18 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                        />
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <div className="text-xs font-bold text-slate-800 font-mono-num">
                          {ac.slats} شفرة · {ac.calcW} سم
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          المساحة: {formatNum(ac.areaPerUnit)} م²
                        </div>
                        {ac.outOfRange && (
                          <div className="flex items-center gap-1 text-[11px] text-amber-700 font-semibold mt-0.5">
                            <AlertTriangle className="w-3 h-3" />
                            <span>خارج النطاق القياسي</span>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={it.pricePerM2}
                          aria-label={`سعر متر أكورديون ${it.label}`}
                          onChange={(e) =>
                            updateAccordionItem(it.id, {
                              pricePerM2: Number(e.target.value),
                            })
                          }
                          className="w-16 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={it.openingPrice}
                          aria-label={`سعر الفتحة ${it.label}`}
                          onChange={(e) =>
                            updateAccordionItem(it.id, {
                              openingPrice: Number(e.target.value),
                            })
                          }
                          className="w-16 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={it.singleLockPrice}
                          aria-label={`قفل مفرد ${it.label}`}
                          onChange={(e) =>
                            updateAccordionItem(it.id, {
                              singleLockPrice: Number(e.target.value),
                            })
                          }
                          className="w-16 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={it.doubleLockPrice}
                          aria-label={`قفل مزدوج ${it.label}`}
                          onChange={(e) =>
                            updateAccordionItem(it.id, {
                              doubleLockPrice: Number(e.target.value),
                            })
                          }
                          className="w-16 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={it.qty}
                          aria-label={`عدد أكورديون ${it.label}`}
                          onChange={(e) =>
                            updateAccordionItem(it.id, {
                              qty: Math.max(1, Number(e.target.value)),
                            })
                          }
                          className="w-14 px-2 py-1 text-sm border border-slate-200 rounded-md font-mono-num"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-left font-mono-num font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrencyDual(ac.totalPrice, config.workshop).usd}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => duplicateAccordionItem(it.id)}
                            aria-label={`تكرار ${it.label}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteAccordionItem(it.id)}
                            aria-label={`حذف ${it.label}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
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
                  <td colSpan={10} className="py-3 px-4">
                    إجمالي الأكورديون
                  </td>
                  <td className="py-3 px-3 text-left font-mono-num text-amber-400">
                    {formatCurrencyDual(summary.accordionRevenue, config.workshop).usd}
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
