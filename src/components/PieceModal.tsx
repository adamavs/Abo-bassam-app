import { Calculator, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORY_LABELS } from '../config/defaults';
import { calculatePiece } from '../engine/calculations';
import type {
  AppConfig,
  PieceCategory,
  PieceItem,
  SkylightMode,
} from '../types';
import {
  getMergedColorOptions,
  getMergedTypeOptions,
  normalizeColorKey,
  resolveColorLabel,
} from '../engine/offcutsLogic';
import { formatNum, formatUsd, generateId } from '../utils/format';
import { NumericInput } from './NumericInput';

interface PieceModalProps {
  open: boolean;
  config: AppConfig;
  defaultAbajourType: string;
  defaultAluminumType?: string;
  defaultColorId?: string;
  defaultCategory?: PieceCategory;
  initialPiece?: PieceItem | null;
  onClose: () => void;
  onSave: (piece: PieceItem) => void;
}

function getPlaceholdersForCategory(cat: PieceCategory) {
  switch (cat) {
    case 'door':
      return {
        width: 'مثال: 90',
        height: 'مثال: 210',
        pricePerM2: 'مثال: 95',
        hajibW: 'مثال: 10',
        hajibH: 'مثال: 5',
      };
    case 'skylight':
      return {
        width: 'مثال: 60',
        height: 'مثال: 70',
        pricePerM2: 'مثال: 80',
        hajibW: 'مثال: 5',
        hajibH: 'مثال: 5',
      };
    case 'shed':
      return {
        width: 'مثال: 100',
        height: 'مثال: 80',
        pricePerM2: 'مثال: 70',
        hajibW: 'مثال: 5',
        hajibH: 'مثال: 5',
      };
    case 'abajour':
      return {
        width: 'مثال: 150',
        height: 'مثال: 140',
        pricePerM2: 'مثال: 45',
        hajibW: '0',
        hajibH: '0',
      };
    case 'window':
    default:
      return {
        width: 'مثال: 140',
        height: 'مثال: 120',
        pricePerM2: 'مثال: 75',
        hajibW: 'مثال: 10',
        hajibH: 'مثال: 10',
      };
  }
}

export function PieceModal({
  open,
  config,
  defaultAbajourType,
  defaultAluminumType = '',
  defaultColorId = '',
  defaultCategory = 'window',
  initialPiece,
  onClose,
  onSave,
}: PieceModalProps) {
  const initCat = initialPiece?.category ?? defaultCategory;

  const typeOptions = useMemo(
    () => getMergedTypeOptions(config.aluminumTypes),
    [config.aluminumTypes]
  );
  const colorOptions = useMemo(
    () => getMergedColorOptions(config.aluminumColors),
    [config.aluminumColors]
  );

  const [label, setLabel] = useState(initialPiece?.label ?? '');
  const [category, setCategory] = useState<PieceCategory>(initCat);
  const [width, setWidth] = useState<number>(initialPiece?.width ?? 0);
  const [height, setHeight] = useState<number>(initialPiece?.height ?? 0);
  const [qty, setQty] = useState<number>(initialPiece?.qty ?? 0);
  const [pricePerM2, setPricePerM2] = useState<number>(
    initialPiece?.pricePerM2 ?? 0
  );
  const [hajibW, setHajibW] = useState<number>(initialPiece?.hajibW ?? 0);
  const [hajibH, setHajibH] = useState<number>(initialPiece?.hajibH ?? 0);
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
  const [slatSize, setSlatSize] = useState<number>(
    initialPiece?.slatSize ?? 0
  );
  const [abajourCostPerM2, setAbajourCostPerM2] = useState<number>(
    initialPiece?.abajourCostPerM2 ?? 0
  );

  // Optional per-piece aluminum type & color overrides ('' = use project default)
  const initType = (initialPiece?.aluminumType ?? '').trim();
  const [pieceTypeSelect, setPieceTypeSelect] = useState<string>(() => {
    if (!initType) return '';
    return typeOptions.includes(initType) ? initType : '__custom_type__';
  });
  const [pieceCustomType, setPieceCustomType] = useState<string>(() =>
    initType && !typeOptions.includes(initType) ? initType : ''
  );

  const initColorId = (initialPiece?.aluminumColorId ?? '').trim();
  const initColorName = (initialPiece?.aluminumColorName ?? '').trim();
  const initColorOpt = initColorId || initColorName
    ? colorOptions.find(
        (c) =>
          c.normalizedKey ===
          normalizeColorKey(initColorId, initColorName, config.aluminumColors)
      )
    : undefined;
  const [pieceColorSelect, setPieceColorSelect] = useState<string>(() => {
    if (!initColorId && !initColorName) return '';
    return initColorOpt ? initColorOpt.id : '__custom_color__';
  });
  const [pieceCustomColor, setPieceCustomColor] = useState<string>(() => {
    if (!initColorId && !initColorName) return '';
    return initColorOpt
      ? ''
      : resolveColorLabel(initColorId, initColorName, config.aluminumColors);
  });

  const [notes, setNotes] = useState(initialPiece?.notes ?? '');
  const [error, setError] = useState('');

  const hints = getPlaceholdersForCategory(category);

  const resolvedPieceType =
    pieceTypeSelect === '__custom_type__'
      ? pieceCustomType.trim()
      : pieceTypeSelect.trim();

  const resolvedPieceColorOpt =
    pieceColorSelect && pieceColorSelect !== '__custom_color__'
      ? colorOptions.find((c) => c.id === pieceColorSelect)
      : undefined;
  const resolvedPieceColorName =
    pieceColorSelect === '__custom_color__'
      ? pieceCustomColor.trim()
      : resolvedPieceColorOpt?.name ?? '';
  const resolvedPieceColorId =
    pieceColorSelect === '__custom_color__'
      ? resolvedPieceColorName
        ? `custom:${resolvedPieceColorName}`
        : ''
      : resolvedPieceColorOpt?.id ?? '';

  const draftPiece: PieceItem = useMemo(
    () => ({
      id: initialPiece?.id ?? 'draft',
      label: label.trim() || CATEGORY_LABELS[category],
      category,
      width: Number(width) || 0,
      height: Number(height) || 0,
      qty: Math.max(1, Math.round(Number(qty) || 1)),
      pricePerM2: Number(pricePerM2) || 0,
      hajibW: Number(hajibW) || 0,
      hajibH: Number(hajibH) || 0,
      doorLeavesCount: Math.max(1, Number(doorLeavesCount) || 1),
      doorKaabCount,
      skylightMode,
      abajourType,
      slatSize:
        Number(slatSize) > 0
          ? Number(slatSize)
          : config.formulas.abajourDefaultSlatSize,
      abajourCostPerM2: Number(abajourCostPerM2) || 0,
      aluminumType: resolvedPieceType || undefined,
      aluminumColorId: resolvedPieceColorId || undefined,
      aluminumColorName: resolvedPieceColorName || undefined,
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
      resolvedPieceType,
      resolvedPieceColorId,
      resolvedPieceColorName,
      notes,
      config.formulas.abajourDefaultSlatSize,
    ]
  );

  const defaultColorLabel =
    resolveColorLabel(defaultColorId, undefined, config.aluminumColors) ||
    'غير محدد';

  const preview = useMemo(
    () => calculatePiece(draftPiece, config),
    [draftPiece, config]
  );

  if (!open) return null;

  const handleCategorySwitch = (next: PieceCategory) => {
    setCategory(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (width <= 0 || height <= 0) {
      setError('يرجى إدخال عرض وارتفاع صحيحين أكبر من الصفر.');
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
              {initialPiece
                ? 'تعديل تفصيلي للقطعة'
                : 'إضافة قطعة ألمنيوم أو أبجور'}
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
            <span className="block text-xs font-bold text-slate-700 mb-2">
              نوع القطعة
            </span>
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
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="piece-width"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                العرض (سم) *
              </label>
              <NumericInput
                id="piece-width"
                value={width}
                onValueChange={setWidth}
                placeholder={hints.width}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num text-right"
              />
            </div>

            <div>
              <label
                htmlFor="piece-height"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                الارتفاع (سم) *
              </label>
              <NumericInput
                id="piece-height"
                value={height}
                onValueChange={setHeight}
                placeholder={hints.height}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num text-right"
              />
            </div>

            <div>
              <label
                htmlFor="piece-qty"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                العدد
              </label>
              <NumericInput
                id="piece-qty"
                integerOnly
                value={qty}
                onValueChange={setQty}
                placeholder="1"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num text-right"
              />
            </div>

            <div>
              <label
                htmlFor="piece-price"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                سعر المتر للزبون ($/م²)
              </label>
              <NumericInput
                id="piece-price"
                value={pricePerM2}
                onValueChange={setPricePerM2}
                placeholder={hints.pricePerM2}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num text-right"
              />
            </div>

            <div>
              <label
                htmlFor="piece-hajib-w"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                حاجب بالعرض (سم)
              </label>
              <NumericInput
                id="piece-hajib-w"
                value={hajibW}
                onValueChange={setHajibW}
                placeholder="0"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num text-right"
              />
            </div>
            <div>
              <label
                htmlFor="piece-hajib-h"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                حاجب بالارتفاع (سم)
              </label>
              <NumericInput
                id="piece-hajib-h"
                value={hajibH}
                onValueChange={setHajibH}
                placeholder="0"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num text-right"
              />
            </div>

            {width > 0 && height > 0 && (
              <div className="sm:col-span-2 p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-amber-950">
                  <span>الأبعاد الفعلية المعتمدة للقص الذكي ومخزون الفضلات:</span>
                  <div className="flex flex-wrap items-center gap-3 font-mono-num">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-amber-300">
                      العرض: {formatNum(preview.baseWidth)} + {formatNum(preview.hajibW)} ={' '}
                      <strong className="text-amber-800">{formatNum(preview.effectiveWidth)} سم</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-amber-300">
                      الارتفاع: {formatNum(preview.baseHeight)} + {formatNum(preview.hajibH)} ={' '}
                      <strong className="text-amber-800">{formatNum(preview.effectiveHeight)} سم</strong>
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-amber-900/80">
                  ترتيب الحساب: (1) البعد الأساسي + الحاجب ← (2) خصميات المقاطع والدرفة ← (3) سماكة سلاح المنشار (Kerf: {config.cutting.kerf} سم) أثناء القص الذكي.
                </p>
              </div>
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
                    <option value={1}>
                      كعب واحد (خصم بلور {config.formulas.doorGlassHDeduction1})
                    </option>
                    <option value={2}>
                      كعبان (خصم بلور {config.formulas.doorGlassHDeduction2})
                    </option>
                    <option value={3}>
                      3 كعوب (خصم بلور {config.formulas.doorGlassHDeduction3})
                    </option>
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
                  <NumericInput
                    id="abajour-slat"
                    value={slatSize}
                    onValueChange={setSlatSize}
                    placeholder={String(config.formulas.abajourDefaultSlatSize)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num text-right"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="abajour-cost"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    تكلفة متر المعمل ($/م²)
                  </label>
                  <NumericInput
                    id="abajour-cost"
                    value={abajourCostPerM2}
                    onValueChange={setAbajourCostPerM2}
                    placeholder="مثال: 28"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono-num text-right"
                  />
                </div>
              </>
            )}

            {category !== 'abajour' && (
              <>
                <div className="space-y-1">
                  <label
                    htmlFor="piece-alu-type"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    نوع الألمنيوم للقص (اختياري)
                  </label>
                  <select
                    id="piece-alu-type"
                    value={pieceTypeSelect}
                    onChange={(e) => setPieceTypeSelect(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">
                      نفس نوع المشروع ({defaultAluminumType || 'غير محدد'})
                    </option>
                    {typeOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                    <option value="__custom_type__">+ نوع مخصص...</option>
                  </select>
                  {pieceTypeSelect === '__custom_type__' && (
                    <input
                      type="text"
                      value={pieceCustomType}
                      onChange={(e) => setPieceCustomType(e.target.value)}
                      placeholder="اكتب نوع المقطع للقطعة"
                      className="w-full px-3 py-1.5 text-xs bg-amber-50/40 border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="piece-alu-color"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    لون الألمنيوم للقص (اختياري)
                  </label>
                  <select
                    id="piece-alu-color"
                    value={pieceColorSelect}
                    onChange={(e) => setPieceColorSelect(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">
                      نفس لون المشروع ({defaultColorLabel})
                    </option>
                    {colorOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                    <option value="__custom_color__">+ لون مخصص...</option>
                  </select>
                  {pieceColorSelect === '__custom_color__' && (
                    <input
                      type="text"
                      value={pieceCustomColor}
                      onChange={(e) => setPieceCustomColor(e.target.value)}
                      placeholder="اكتب اسم اللون للقطعة"
                      className="w-full px-3 py-1.5 text-xs bg-amber-50/40 border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  )}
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
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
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
                <div className="text-[11px] text-slate-400">
                  الشفرات / عرض القص
                </div>
                <div className="text-sm font-bold font-mono-num">
                  {preview.abajourSlatCount ?? 0} شفرة ·{' '}
                  {formatNum(preview.abajourCutWidth ?? 0)} سم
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
