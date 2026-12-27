import { Calculator, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORY_LABELS } from '../config/defaults';
import { calculatePiece } from '../engine/calculations';
import type { AppConfig, PieceCategory, PieceItem, SkylightMode } from '../types';
import { formatNum, formatUsd, generateId } from '../utils/format';

interface PieceModalProps {
  open: boolean;
  config: AppConfig;
  defaultAbajourType: string;
  defaultCategory?: PieceCategory;
  initialPiece?: PieceItem | null;
  onClose: () => void;
  onSave: (piece: PieceItem) => void;
}

function getDefaultsForCategory(cat: PieceCategory) {
  switch (cat) {
    case 'door':
      return { width: 90, height: 210, pricePerM2: 95, hajibW: 10, hajibH: 5 };
    case 'skylight':
      return { width: 60, height: 70, pricePerM2: 80, hajibW: 5, hajibH: 5 };
    case 'shed':
      return { width: 100, height: 80, pricePerM2: 70, hajibW: 5, hajibH: 5 };
    case 'abajour':
      return { width: 150, height: 140, pricePerM2: 45, hajibW: 0, hajibH: 0 };
    case 'window':
    default:
      return { width: 140, height: 120, pricePerM2: 75, hajibW: 10, hajibH: 10 };
  }
}

export function PieceModal({
  open,
  config,
  defaultAbajourType,
  defaultCategory = 'window',
  initialPiece,
  onClose,
  onSave,
}: PieceModalProps) {
  const initCat = initialPiece?.category ?? defaultCategory;
  const catDefaults = getDefaultsForCategory(initCat);

  const [label, setLabel] = useState(initialPiece?.label ?? '');
  const [category, setCategory] = useState<PieceCategory>(initCat);
  const [width, setWidth] = useState(initialPiece?.width ?? catDefaults.width);
  const [height, setHeight] = useState(initialPiece?.height ?? catDefaults.height);
  const [qty, setQty] = useState(initialPiece?.qty ?? 1);
  const [pricePerM2, setPricePerM2] = useState(
    initialPiece?.pricePerM2 ?? catDefaults.pricePerM2
  );
  const [hajibW, setHajibW] = useState(initialPiece?.hajibW ?? catDefaults.hajibW);
  const [hajibH, setHajibH] = useState(initialPiece?.hajibH ?? catDefaults.hajibH);
  const [doorLeavesCount, setDoorLeavesCount] = useState(
    initialPiece?.doorLeavesCount ?? 1
  );
  const [doorKaabCount, setDoorKaabCount] = useState<1 | 2 | 3>(
    initialPiece?.doorKaabCount ?? 1
  );
  const [skylightMode, setSkylightMode] = useState<SkylightMode>(
    initialPiece?.skylightMode ?? 'moving'
  );
  const [abajourType, setAbajourType] = useState(
    initialPiece?.abajourType ?? defaultAbajourType
  );
  const [slatSize, setSlatSize] = useState(
    initialPiece?.slatSize ?? config.formulas.abajourDefaultSlatSize
  );
  const [abajourCostPerM2, setAbajourCostPerM2] = useState(
    initialPiece?.abajourCostPerM2 ?? 28
  );
  const [notes, setNotes] = useState(initialPiece?.notes ?? '');
  const [error, setError] = useState('');

  const draftPiece: PieceItem = useMemo(
    () => ({
      id: initialPiece?.id ?? 'draft',
      label: label.trim() || CATEGORY_LABELS[category],
      category,
      width: Number(width) || 0,
      height: Number(height) || 0,
      qty: Math.max(1, Number(qty) || 1),
      pricePerM2: Number(pricePerM2) || 0,
      hajibW: category === 'abajour' ? 0 : Number(hajibW) || 0,
      hajibH: category === 'abajour' ? 0 : Number(hajibH) || 0,
      doorLeavesCount: Math.max(1, Number(doorLeavesCount) || 1),
      doorKaabCount,
      skylightMode,
      abajourType,
      slatSize: Number(slatSize) || config.formulas.abajourDefaultSlatSize,
      abajourCostPerM2: Number(abajourCostPerM2) || 0,
      accessoryOverrides: initialPiece?.accessoryOverrides ?? [],
      notes: notes.trim(),
    }),
    [
      initialPiece,
      label,
      category,
      width,
      height,
      qty,
      pricePerM2,
      hajibW,
      hajibH,
      doorLeavesCount,
      doorKaabCount,
      skylightMode,
      abajourType,
      slatSize,
      abajourCostPerM2,
      notes,
      config.formulas.abajourDefaultSlatSize,
    ]
  );

  const preview = useMemo(
    () => calculatePiece(draftPiece, config),
    [draftPiece, config]
  );

  if (!open) return null;

  const handleCategorySwitch = (next: PieceCategory) => {
    setCategory(next);
    if (!initialPiece) {
      if (next === 'door') {
        setWidth(90);
        setHeight(210);
        setPricePerM2(95);
        setHajibW(10);
        setHajibH(5);
      } else if (next === 'window') {
        setWidth(140);
        setHeight(120);
        setPricePerM2(75);
        setHajibW(10);
        setHajibH(10);
      } else if (next === 'skylight') {
        setWidth(60);
        setHeight(70);
        setPricePerM2(80);
        setHajibW(5);
        setHajibH(5);
      } else if (next === 'shed') {
        setWidth(100);
        setHeight(80);
        setPricePerM2(70);
        setHajibW(5);
        setHajibH(5);
      } else if (next === 'abajour') {
        setWidth(150);
        setHeight(140);
        setPricePerM2(45);
        setHajibW(0);
        setHajibH(0);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (width <= 0 || height <= 0) {
      setError('يرجى إدخال عرض وارتفاع صحيحين أكبر من الصفر.');
      return;
    }
    if (qty < 1) {
      setError('يجب أن يكون العدد 1 على الأقل.');
      return;
    }
    setError('');
    onSave({
      ...draftPiece,
      id: initialPiece?.id ?? generateId('piece'),
    });
    onClose();
  };

  const categories: PieceCategory[] = [
    'window',
    'door',
    'skylight',
    'shed',
    'abajour',
  ];

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="piece-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-amber-400" />
            <h2 id="piece-modal-title" className="text-base font-bold">
              {initialPiece ? 'تعديل تفصيلي للقطعة' : 'إضافة قطعة ألمنيوم أو أبجور'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {/* Category segmented control */}
          <div>
            <span className="block text-xs font-bold text-slate-700 mb-2">نوع القطعة</span>
            <div className="grid grid-cols-5 gap-1.5 p-1 bg-slate-100 rounded-xl">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategorySwitch(cat)}
                  className={`py-2 text-xs sm:text-sm font-bold rounded-lg transition-colors whitespace-nowrap ${
                    category === cat
                      ? 'bg-slate-900 text-amber-400 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="piece-label"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                الوصف / الموقع (مثلاً: شباك صالون، باب مطبخ)
              </label>
              <input
                id="piece-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={`مثال: ${CATEGORY_LABELS[category]} غرفة الضيوف`}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="piece-width"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                العرض (سم) *
              </label>
              <input
                id="piece-width"
                type="number"
                step="0.5"
                min="1"
                value={width}
                onChange={(e) => setWidth(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num"
              />
            </div>

            <div>
              <label
                htmlFor="piece-height"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                الارتفاع (سم) *
              </label>
              <input
                id="piece-height"
                type="number"
                step="0.5"
                min="1"
                value={height}
                onChange={(e) => setHeight(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num"
              />
            </div>

            <div>
              <label
                htmlFor="piece-qty"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                العدد
              </label>
              <input
                id="piece-qty"
                type="number"
                min="1"
                step="1"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num"
              />
            </div>

            <div>
              <label
                htmlFor="piece-price"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                سعر المتر للزبون ($/م²)
              </label>
              <input
                id="piece-price"
                type="number"
                step="0.5"
                min="0"
                value={pricePerM2}
                onChange={(e) => setPricePerM2(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num"
              />
            </div>

            {category !== 'abajour' && (
              <>
                <div>
                  <label
                    htmlFor="piece-hajib-w"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    حاجب العرض (سم)
                  </label>
                  <input
                    id="piece-hajib-w"
                    type="number"
                    step="0.5"
                    min="0"
                    value={hajibW}
                    onChange={(e) => setHajibW(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num"
                  />
                </div>
                <div>
                  <label
                    htmlFor="piece-hajib-h"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    حاجب الارتفاع (سم)
                  </label>
                  <input
                    id="piece-hajib-h"
                    type="number"
                    step="0.5"
                    min="0"
                    value={hajibH}
                    onChange={(e) => setHajibH(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num"
                  />
                </div>
              </>
            )}

            {category === 'door' && (
              <>
                <div>
                  <label
                    htmlFor="door-leaves"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    عدد الدرف
                  </label>
                  <select
                    id="door-leaves"
                    value={doorLeavesCount}
                    onChange={(e) => setDoorLeavesCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value={1}>درفة واحدة (×1)</option>
                    <option value={2}>درفتان (×2)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="door-kaabs"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    عدد الكعوب (يحدد خصم البلور)
                  </label>
                  <select
                    id="door-kaabs"
                    value={doorKaabCount}
                    onChange={(e) =>
                      setDoorKaabCount(Number(e.target.value) as 1 | 2 | 3)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value={1}>كعب واحد (خصم بلور {config.formulas.doorGlassHDeduction1})</option>
                    <option value={2}>كعبان (خصم بلور {config.formulas.doorGlassHDeduction2})</option>
                    <option value={3}>3 كعوب (خصم بلور {config.formulas.doorGlassHDeduction3})</option>
                  </select>
                </div>
              </>
            )}

            {category === 'skylight' && (
              <div className="sm:col-span-2">
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  نمط الطاقة
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSkylightMode('moving')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                      skylightMode === 'moving'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    متحرك (كادر + درفة + مفصلات)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkylightMode('fixed')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                      skylightMode === 'fixed'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    ثابت (كادر + بركلوز)
                  </button>
                </div>
              </div>
            )}

            {category === 'abajour' && (
              <>
                <div>
                  <label
                    htmlFor="abajour-type"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    نوع الأبجور
                  </label>
                  <select
                    id="abajour-type"
                    value={abajourType}
                    onChange={(e) => setAbajourType(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {config.abajourTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="abajour-slat"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    قياس الشفرة (سم)
                  </label>
                  <input
                    id="abajour-slat"
                    type="number"
                    step="0.1"
                    min="1"
                    value={slatSize}
                    onChange={(e) => setSlatSize(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="abajour-cost"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    تكلفة متر المعمل ($/م²)
                  </label>
                  <input
                    id="abajour-cost"
                    type="number"
                    step="0.5"
                    min="0"
                    value={abajourCostPerM2}
                    onChange={(e) => setAbajourCostPerM2(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num"
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2">
              <label
                htmlFor="piece-notes"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                ملاحظات (اختياري)
              </label>
              <input
                id="piece-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: بلور عاكس، اتجاه فتح يمين..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Live Calculation Preview Strip */}
          <div className="p-4 rounded-xl bg-slate-900 text-white grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div>
              <div className="text-[11px] text-slate-400">مساحة القطعة</div>
              <div className="text-sm font-bold font-mono-num text-amber-400">
                {formatNum(preview.clientAreaPerUnit)} م²
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">المساحة الإجمالية</div>
              <div className="text-sm font-bold font-mono-num">
                {formatNum(preview.totalClientArea)} م²
              </div>
            </div>
            {category === 'abajour' ? (
              <div>
                <div className="text-[11px] text-slate-400">الشفرات / عرض القص</div>
                <div className="text-sm font-bold font-mono-num">
                  {preview.abajourSlatCount} شفرة · {formatNum(preview.abajourCutWidth ?? 0)} سم
                </div>
              </div>
            ) : (
              <div>
                <div className="text-[11px] text-slate-400">تكلفة الإكسسوار</div>
                <div className="text-sm font-bold font-mono-num">
                  {formatUsd(preview.totalAccessoriesCost)}
                </div>
              </div>
            )}
            <div>
              <div className="text-[11px] text-slate-400">السعر الإجمالي</div>
              <div className="text-sm font-extrabold font-mono-num text-emerald-400">
                {formatUsd(preview.totalPrice)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors"
            >
              {initialPiece ? 'حفظ التعديلات' : 'إضافة القطعة للمشروع'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
