import {
  Boxes,
  Check,
  Layers,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmModal } from '../components/ConfirmModal';
import { PROFILE_KEYS, PROFILE_LABELS } from '../config/defaults';
import {
  convertLengthFromCm,
  convertLengthToCm,
  formatOffcutLength,
  getMergedColorOptions,
  getMergedTypeOptions,
  normalizeColorKey,
  normalizeTypeKey,
  resolveColorLabel,
  resolveColorSwatch,
  sanitizeOffcuts,
  sortOffcuts,
  validateOffcutForm,
  type OffcutUnit,
} from '../engine/offcutsLogic';
import type {
  AluminumOffcut,
  AppConfig,
  CuttingSettings,
  ProfileKey,
  ToastMessage,
} from '../types';
import { formatNum, generateId } from '../utils/format';

interface OffcutsInventoryTabProps {
  offcuts: AluminumOffcut[];
  config: AppConfig;
  onChangeOffcuts: (next: AluminumOffcut[], deletedIds?: string[]) => void;
  onUpdateCuttingSettings: (patch: Partial<CuttingSettings>) => void;
  onNotify: (msg: string, type?: ToastMessage['type']) => void;
}

const CUSTOM_TYPE_VALUE = '__custom_type__';
const CUSTOM_COLOR_VALUE = '__custom_color__';

interface ColorSubGroup {
  colorKey: string;
  colorLabel: string;
  swatchHex: string;
  items: AluminumOffcut[];
  totalPieces: number;
  totalMeters: number;
}

interface TypeGroup {
  typeKey: string;
  typeLabel: string;
  subGroups: ColorSubGroup[];
  totalPieces: number;
  totalMeters: number;
}

export function OffcutsInventoryTab({
  offcuts,
  config,
  onChangeOffcuts,
  onUpdateCuttingSettings,
  onNotify,
}: OffcutsInventoryTabProps) {
  const unit: OffcutUnit = config.cutting.offcutUnit === 'mm' ? 'mm' : 'cm';
  const unitLabel = unit === 'mm' ? 'ملم' : 'سم';
  const secondaryUnit: OffcutUnit = unit === 'mm' ? 'cm' : 'mm';

  const cleanOffcuts = useMemo(() => sanitizeOffcuts(offcuts), [offcuts]);

  const typeOptions = useMemo(
    () => getMergedTypeOptions(config.aluminumTypes, cleanOffcuts),
    [config.aluminumTypes, cleanOffcuts]
  );

  const colorOptions = useMemo(
    () => getMergedColorOptions(config.aluminumColors, cleanOffcuts),
    [config.aluminumColors, cleanOffcuts]
  );

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [typeSelect, setTypeSelect] = useState<string>(
    () => config.aluminumTypes[0] ?? 'مدار'
  );
  const [customType, setCustomType] = useState<string>('');
  const [colorSelect, setColorSelect] = useState<string>(
    () => colorOptions[0]?.id ?? 'champagne'
  );
  const [customColor, setCustomColor] = useState<string>('');
  const [profile, setProfile] = useState<ProfileKey>('janb');
  const [lengthValue, setLengthValue] = useState<string>('');
  const [qtyValue, setQtyValue] = useState<string>('1');
  const [note, setNote] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterColor, setFilterColor] = useState<string>('all');
  const [filterProfile, setFilterProfile] = useState<string>('all');

  // Delete confirmations
  const [deleteTarget, setDeleteTarget] = useState<AluminumOffcut | null>(null);
  const [clearAllOpen, setClearAllOpen] = useState(false);

  const sortedAll = useMemo(() => sortOffcuts(cleanOffcuts), [cleanOffcuts]);

  const filteredOffcuts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedAll.filter((item) => {
      if (filterProfile !== 'all' && item.profile !== filterProfile) {
        return false;
      }

      const itemTypeKey = normalizeTypeKey(item.aluminumType);
      if (filterType === '__untyped__' && itemTypeKey !== '') {
        return false;
      }
      if (
        filterType !== 'all' &&
        filterType !== '__untyped__' &&
        itemTypeKey !== normalizeTypeKey(filterType)
      ) {
        return false;
      }

      const itemColorKey = normalizeColorKey(
        item.colorId,
        item.colorName,
        config.aluminumColors
      );
      if (filterColor === '__none__' && itemColorKey !== '') {
        return false;
      }
      if (
        filterColor !== 'all' &&
        filterColor !== '__none__' &&
        itemColorKey !== filterColor
      ) {
        return false;
      }

      if (!q) return true;
      const profLabel = (PROFILE_LABELS[item.profile] ?? item.profile).toLowerCase();
      const typeText = (item.aluminumType ?? 'غير محدد').toLowerCase();
      const colorText = (
        resolveColorLabel(item.colorId, item.colorName, config.aluminumColors) ||
        'بدون لون'
      ).toLowerCase();
      const noteText = (item.note ?? '').toLowerCase();
      return (
        profLabel.includes(q) ||
        typeText.includes(q) ||
        colorText.includes(q) ||
        noteText.includes(q) ||
        String(item.lengthCm).includes(q)
      );
    });
  }, [
    sortedAll,
    filterProfile,
    filterType,
    filterColor,
    searchQuery,
    config.aluminumColors,
  ]);

  // Grouped structure: Type (النوع) first -> Color (اللون) second
  const groupedByTypeAndColor = useMemo<TypeGroup[]>(() => {
    const typeMap = new Map<
      string,
      {
        typeKey: string;
        typeLabel: string;
        colorMap: Map<string, ColorSubGroup>;
        totalPieces: number;
        totalMeters: number;
      }
    >();

    for (const item of filteredOffcuts) {
      const cleanType = (item.aluminumType ?? '').trim();
      const typeKey = normalizeTypeKey(cleanType) || '__untyped__';
      const typeLabel = cleanType || 'نوع غير محدد (سجل قديم)';

      const colorLabel =
        resolveColorLabel(item.colorId, item.colorName, config.aluminumColors) ||
        'بدون لون محدد';
      const colorKey =
        normalizeColorKey(item.colorId, item.colorName, config.aluminumColors) ||
        '__none__';
      const swatchHex = resolveColorSwatch(
        item.colorId,
        item.colorName,
        config.aluminumColors
      );

      let tEntry = typeMap.get(typeKey);
      if (!tEntry) {
        tEntry = {
          typeKey,
          typeLabel,
          colorMap: new Map(),
          totalPieces: 0,
          totalMeters: 0,
        };
        typeMap.set(typeKey, tEntry);
      }

      let cEntry = tEntry.colorMap.get(colorKey);
      if (!cEntry) {
        cEntry = {
          colorKey,
          colorLabel,
          swatchHex,
          items: [],
          totalPieces: 0,
          totalMeters: 0,
        };
        tEntry.colorMap.set(colorKey, cEntry);
      }

      const qty = Math.max(0, Math.floor(item.qty));
      const meters = (Math.max(0, item.lengthCm) * qty) / 100;

      cEntry.items.push(item);
      cEntry.totalPieces += qty;
      cEntry.totalMeters += meters;

      tEntry.totalPieces += qty;
      tEntry.totalMeters += meters;
    }

    const groups: TypeGroup[] = Array.from(typeMap.values()).map((t) => ({
      typeKey: t.typeKey,
      typeLabel: t.typeLabel,
      totalPieces: t.totalPieces,
      totalMeters: t.totalMeters,
      subGroups: Array.from(t.colorMap.values()).sort((a, b) => {
        if (a.colorKey === '__none__') return 1;
        if (b.colorKey === '__none__') return -1;
        return a.colorLabel.localeCompare(b.colorLabel, 'ar');
      }),
    }));

    return groups.sort((a, b) => {
      if (a.typeKey === '__untyped__') return 1;
      if (b.typeKey === '__untyped__') return -1;
      return a.typeLabel.localeCompare(b.typeLabel, 'ar');
    });
  }, [filteredOffcuts, config.aluminumColors]);

  // Metrics
  const totalPieces = useMemo(
    () => cleanOffcuts.reduce((s, o) => s + Math.max(0, Math.floor(o.qty)), 0),
    [cleanOffcuts]
  );
  const totalMeters = useMemo(
    () =>
      cleanOffcuts.reduce(
        (s, o) => s + (Math.max(0, o.lengthCm) * Math.max(0, Math.floor(o.qty))) / 100,
        0
      ),
    [cleanOffcuts]
  );
  const distinctGroupsCount = useMemo(() => {
    const keys = new Set<string>();
    for (const o of cleanOffcuts) {
      if (o.qty <= 0) continue;
      keys.add(
        `${normalizeTypeKey(o.aluminumType)}||${normalizeColorKey(
          o.colorId,
          o.colorName,
          config.aluminumColors
        )}`
      );
    }
    return keys.size;
  }, [cleanOffcuts, config.aluminumColors]);

  const hasUntypedOffcuts = useMemo(
    () => cleanOffcuts.some((o) => !normalizeTypeKey(o.aluminumType)),
    [cleanOffcuts]
  );
  const hasUncoloredOffcuts = useMemo(
    () =>
      cleanOffcuts.some(
        (o) => !normalizeColorKey(o.colorId, o.colorName, config.aluminumColors)
      ),
    [cleanOffcuts, config.aluminumColors]
  );

  const resetForm = () => {
    setEditingId(null);
    setLengthValue('');
    setQtyValue('1');
    setNote('');
    setFormError(null);
  };

  const handleSwitchUnit = (nextUnit: OffcutUnit) => {
    if (nextUnit === unit) return;
    const currentNum = Number(lengthValue);
    if (lengthValue.trim() && Number.isFinite(currentNum) && currentNum > 0) {
      const asCm = convertLengthToCm(currentNum, unit);
      setLengthValue(String(convertLengthFromCm(asCm, nextUnit)));
    }
    onUpdateCuttingSettings({ offcutUnit: nextUnit });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedType = (
      typeSelect === CUSTOM_TYPE_VALUE ? customType : typeSelect
    )
      .trim()
      .replace(/\s+/g, ' ');

    const isCustomColor = colorSelect === CUSTOM_COLOR_VALUE;
    const selectedColorOption = !isCustomColor
      ? colorOptions.find((c) => c.id === colorSelect)
      : undefined;

    const resolvedColorName = isCustomColor
      ? customColor.trim().replace(/\s+/g, ' ')
      : selectedColorOption?.name ?? '';

    const resolvedColorId = isCustomColor
      ? resolvedColorName
        ? `custom:${resolvedColorName}`
        : ''
      : selectedColorOption?.id ?? colorSelect.trim();

    const err = validateOffcutForm({
      profile,
      aluminumType: resolvedType,
      colorValue: resolvedColorName,
      lengthValue,
      qtyValue,
      unit,
    });
    if (err) {
      setFormError(err);
      return;
    }

    const lengthCm = convertLengthToCm(Number(lengthValue), unit);
    const qty = Math.floor(Number(qtyValue));
    const cleanNote = note.trim();
    const nowIso = new Date().toISOString();

    if (editingId) {
      const next = cleanOffcuts.map((item) =>
        item.id === editingId
          ? {
              ...item,
              profile,
              aluminumType: resolvedType,
              colorId: resolvedColorId,
              colorName: resolvedColorName,
              lengthCm,
              qty,
              note: cleanNote,
              updatedAt: nowIso,
            }
          : item
      );
      onChangeOffcuts(sortOffcuts(next));
      onNotify(
        `تم تحديث بيانات الفضلة (${resolvedType} — ${resolvedColorName}).`
      );
      resetForm();
      return;
    }

    // Merge strictly if (profile, aluminumType, color, lengthCm, note) ALL match identically
    const targetTypeKey = normalizeTypeKey(resolvedType);
    const targetColorKey = normalizeColorKey(
      resolvedColorId,
      resolvedColorName,
      config.aluminumColors
    );

    const existing = cleanOffcuts.find(
      (item) =>
        item.profile === profile &&
        normalizeTypeKey(item.aluminumType) === targetTypeKey &&
        normalizeColorKey(item.colorId, item.colorName, config.aluminumColors) ===
          targetColorKey &&
        Math.abs(item.lengthCm - lengthCm) < 0.05 &&
        (item.note ?? '').trim() === cleanNote
    );

    if (existing) {
      const next = cleanOffcuts.map((item) =>
        item.id === existing.id
          ? {
              ...item,
              qty: Math.floor(item.qty) + qty,
              updatedAt: nowIso,
            }
          : item
      );
      onChangeOffcuts(sortOffcuts(next));
      onNotify(
        `تمت إضافة ${qty} قطعة إلى الفضلة المطابقة (${resolvedType} — ${resolvedColorName} — ${PROFILE_LABELS[profile]} — ${formatOffcutLength(lengthCm, unit)}).`
      );
      resetForm();
      return;
    }

    const created: AluminumOffcut = {
      id: generateId('offcut'),
      profile,
      aluminumType: resolvedType,
      colorId: resolvedColorId,
      colorName: resolvedColorName,
      lengthCm,
      qty,
      note: cleanNote,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onChangeOffcuts(sortOffcuts([created, ...cleanOffcuts]));
    onNotify(
      `تمت إضافة الفضلة إلى المخزون (${resolvedType} — ${resolvedColorName} — ${PROFILE_LABELS[profile]} — ${formatOffcutLength(lengthCm, unit)}).`
    );
    resetForm();
  };

  const handleStartEdit = (item: AluminumOffcut) => {
    setEditingId(item.id);
    setProfile(item.profile);

    const cleanType = (item.aluminumType ?? '').trim();
    if (!cleanType) {
      setTypeSelect(config.aluminumTypes[0] ?? 'مدار');
      setCustomType('');
    } else if (typeOptions.some((t) => normalizeTypeKey(t) === normalizeTypeKey(cleanType))) {
      const match = typeOptions.find(
        (t) => normalizeTypeKey(t) === normalizeTypeKey(cleanType)
      )!;
      setTypeSelect(match);
      setCustomType('');
    } else {
      setTypeSelect(CUSTOM_TYPE_VALUE);
      setCustomType(cleanType);
    }

    const itemColorKey = normalizeColorKey(
      item.colorId,
      item.colorName,
      config.aluminumColors
    );
    const matchingColorOpt = colorOptions.find(
      (c) => c.normalizedKey === itemColorKey
    );
    if (matchingColorOpt) {
      setColorSelect(matchingColorOpt.id);
      setCustomColor('');
    } else {
      const label = resolveColorLabel(
        item.colorId,
        item.colorName,
        config.aluminumColors
      );
      if (label) {
        setColorSelect(CUSTOM_COLOR_VALUE);
        setCustomColor(label);
      } else {
        setColorSelect(colorOptions[0]?.id ?? 'champagne');
        setCustomColor('');
      }
    }

    setLengthValue(String(convertLengthFromCm(item.lengthCm, unit)));
    setQtyValue(String(Math.max(1, Math.floor(item.qty))));
    setNote(item.note ?? '');
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickAdjustQty = (item: AluminumOffcut, delta: number) => {
    const nextQty = Math.floor(item.qty) + delta;
    if (nextQty <= 0) {
      setDeleteTarget(item);
      return;
    }
    const nowIso = new Date().toISOString();
    const next = cleanOffcuts.map((o) =>
      o.id === item.id ? { ...o, qty: nextQty, updatedAt: nowIso } : o
    );
    onChangeOffcuts(sortOffcuts(next));
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    onChangeOffcuts(
      cleanOffcuts.filter((o) => o.id !== id),
      [id]
    );
    if (editingId === id) {
      resetForm();
    }
    setDeleteTarget(null);
    onNotify('تم حذف الفضلة من المخزون.', 'info');
  };

  const handleConfirmClearAll = () => {
    const allIds = cleanOffcuts.map((o) => o.id);
    if (allIds.length > 0) {
      onChangeOffcuts([], allIds);
    }
    resetForm();
    setClearAllOpen(false);
    onNotify('تم تفريغ مخزون الفضلات بالكامل.', 'info');
  };

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    filterType !== 'all' ||
    filterColor !== 'all' ||
    filterProfile !== 'all';

  return (
    <div className="space-y-6">
      {/* Header + Metrics */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                مخزون فضلات الألمنيوم (مصنّف حسب النوع واللون)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                تُصنَّف وتُطابَق الفضلات بصرامة حسب (نوع المقطع + اللون + السحبة). يبدأ المخزون فارغاً ولا يُضاف إليه أي شيء تلقائياً أثناء القص.
              </p>
            </div>
          </div>

          {/* Unit Switcher (cm / mm) */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-bold">
            <button
              type="button"
              onClick={() => handleSwitchUnit('cm')}
              className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                unit === 'cm'
                  ? 'bg-slate-900 text-amber-400'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              سنتيمتر (سم)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchUnit('mm')}
              className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                unit === 'mm'
                  ? 'bg-slate-900 text-amber-400'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              مليمتر (ملم)
            </button>
          </div>
        </div>

        {/* 4 Summary Metric Cards */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500">إجمالي القطع المتوفرة</div>
            <div className="mt-1 text-lg font-extrabold text-slate-900 font-mono-num">
              {totalPieces} قطعة
            </div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/60">
            <div className="text-[11px] font-semibold text-emerald-800">إجمالي الطول المتوفر</div>
            <div className="mt-1 text-lg font-extrabold text-emerald-700 font-mono-num">
              {formatNum(totalMeters, 2)} م
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500">مجموعات (النوع / اللون)</div>
            <div className="mt-1 text-lg font-extrabold text-slate-900 font-mono-num">
              {distinctGroupsCount} مجموعة
            </div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70">
            <div className="text-[11px] font-semibold text-amber-900">حد الفضلة الصالحة للإرجاع</div>
            <div className="mt-1 text-lg font-extrabold text-amber-800 font-mono-num">
              {formatOffcutLength(config.cutting.minReusableOffcut, unit)}
            </div>
          </div>
        </div>
      </section>

      {/* Add / Edit Form */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            {editingId ? (
              <>
                <Pencil className="w-4 h-4 text-amber-600" />
                <span>تعديل بيانات الفضلة</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 text-amber-600" />
                <span>إضافة فضلة جديدة إلى المخزون</span>
              </>
            )}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>إلغاء التعديل</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {/* Aluminum Type / Series */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700">
                نوع البروفيل / المقطع *
              </label>
              <select
                value={typeSelect}
                onChange={(e) => {
                  setTypeSelect(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {typeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                <option value={CUSTOM_TYPE_VALUE}>+ كتابة نوع مخصص...</option>
              </select>
              {typeSelect === CUSTOM_TYPE_VALUE && (
                <input
                  type="text"
                  value={customType}
                  onChange={(e) => {
                    setCustomType(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="اكتب اسم المقطع (مثال: سحبة خاص)"
                  className="w-full h-9 px-3 text-xs sm:text-sm bg-amber-50/40 border border-amber-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              )}
            </div>

            {/* Color (Ready Presets + Custom Free-Text) */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700">
                اللون *
              </label>
              <select
                value={colorSelect}
                onChange={(e) => {
                  setColorSelect(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {colorOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value={CUSTOM_COLOR_VALUE}>+ كتابة لون مخصص...</option>
              </select>
              {colorSelect === CUSTOM_COLOR_VALUE && (
                <input
                  type="text"
                  value={customColor}
                  onChange={(e) => {
                    setCustomColor(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="اكتب اسم اللون (مثال: خشبي غامق)"
                  className="w-full h-9 px-3 text-xs sm:text-sm bg-amber-50/40 border border-amber-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              )}
            </div>

            {/* Profile Part (جنب، سفلية، إلخ) */}
            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-700">السحبة / الجزء *</span>
              <select
                value={profile}
                onChange={(e) => setProfile(e.target.value as ProfileKey)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {PROFILE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {PROFILE_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>

            {/* Length */}
            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-700">
                طول الفضلة ({unitLabel}) *
              </span>
              <input
                type="number"
                step="any"
                min="0.1"
                inputMode="decimal"
                value={lengthValue}
                onChange={(e) => {
                  setLengthValue(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder={unit === 'mm' ? 'مثال: 1850' : 'مثال: 185'}
                className="w-full h-10 px-3 text-sm font-mono-num bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </label>

            {/* Quantity */}
            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-700">الكمية (عدد القطع) *</span>
              <input
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={qtyValue}
                onChange={(e) => {
                  setQtyValue(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="1"
                className="w-full h-10 px-3 text-sm font-mono-num bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </label>

            {/* Note / Storage Location */}
            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-700">ملاحظة / مكان التخزين</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="مثال: الرف الثاني - يمين"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </label>
          </div>

          {formError && (
            <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500">
              قاعدة المطابقة الصارمة: فضلة <strong className="text-slate-700">(مدار - شامبيه)</strong> تُستخدم فقط لقص <strong className="text-slate-700">(مدار - شامبيه)</strong> ولا تُطابق لوناً أو نوعاً مختلفاً.
            </p>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              {editingId ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>حفظ التعديلات</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>إضافة للمخزون</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Search & Quick Filters + Grouped Display (النوع أولاً ← ثم اللون) */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالنوع أو اللون أو السحبة أو مكان التخزين..."
              className="w-full h-9 pr-9 pl-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            aria-label="تصفية حسب النوع"
            className="h-9 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="all">كل الأنواع</option>
            {typeOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            {hasUntypedOffcuts && <option value="__untyped__">نوع غير محدد</option>}
          </select>

          <select
            value={filterColor}
            onChange={(e) => setFilterColor(e.target.value)}
            aria-label="تصفية حسب اللون"
            className="h-9 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="all">كل الألوان</option>
            {colorOptions.map((c) => (
              <option key={c.normalizedKey} value={c.normalizedKey}>
                {c.name}
              </option>
            ))}
            {hasUncoloredOffcuts && <option value="__none__">بدون لون محدد</option>}
          </select>

          <select
            value={filterProfile}
            onChange={(e) => setFilterProfile(e.target.value)}
            aria-label="تصفية حسب السحبة"
            className="h-9 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="all">كل السحبات</option>
            {PROFILE_KEYS.map((key) => (
              <option key={key} value={key}>
                {PROFILE_LABELS[key]}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setFilterType('all');
                setFilterColor('all');
                setFilterProfile('all');
              }}
              className="inline-flex items-center gap-1 h-9 px-3 text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>مسح الفلاتر</span>
            </button>
          )}

          {cleanOffcuts.length > 0 && (
            <button
              type="button"
              onClick={() => setClearAllOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-bold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-xl transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>تفريغ المخزون بالكامل</span>
            </button>
          )}
        </div>

        {/* Grouped Content: Type first -> Color second */}
        {groupedByTypeAndColor.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {cleanOffcuts.length === 0 ? (
              <div className="space-y-2">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <Boxes className="w-6 h-6" />
                </div>
                <p className="font-bold text-slate-700">لا توجد فضلات مسجلة حالياً في الورشة</p>
                <p className="text-xs text-slate-500">
                  استخدم النموذج أعلاه لإضافة القطع المتبقية وتصنيفها حسب النوع واللون لتقليل الهدر.
                </p>
              </div>
            ) : (
              'لا توجد نتائج تطابق معايير البحث أو التصفية الحالية.'
            )}
          </div>
        ) : (
          <div className="p-4 sm:p-5 space-y-5">
            {groupedByTypeAndColor.map((typeGroup) => (
              <div
                key={typeGroup.typeKey}
                className={`rounded-2xl border overflow-hidden ${
                  typeGroup.typeKey === '__untyped__'
                    ? 'border-amber-300 bg-amber-50/20'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {/* Level 1 Header: Aluminum Type (النوع) */}
                <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-amber-400 shrink-0" />
                    <h4 className="text-sm font-extrabold">
                      {typeGroup.typeLabel}
                    </h4>
                    <span className="px-2 py-0.5 text-[11px] font-bold bg-slate-800 text-amber-300 rounded-md font-mono-num">
                      {typeGroup.subGroups.length}{' '}
                      {typeGroup.subGroups.length === 1 ? 'لون' : 'ألوان'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono-num">
                    <span className="text-slate-300">
                      <strong className="text-white">{typeGroup.totalPieces}</strong> قطعة
                    </span>
                    <span className="text-emerald-400 font-bold">
                      {formatNum(typeGroup.totalMeters, 2)} م
                    </span>
                  </div>
                </div>

                {typeGroup.typeKey === '__untyped__' && (
                  <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] font-bold text-amber-900">
                    تنبيه: هذه الفضلات مسجّلة بدون نوع مقطع ولن تُطابق الطلبيات المصنفة. اضغط «تعديل» لتحديد نوعها ولونها.
                  </div>
                )}

                {/* Level 2: Color Subgroups (اللون) */}
                <div className="divide-y divide-slate-200">
                  {typeGroup.subGroups.map((colorGroup) => (
                    <div key={`${typeGroup.typeKey}__${colorGroup.colorKey}`}>
                      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-4 h-4 rounded-full border border-slate-300 shrink-0 shadow-xs"
                            style={{ backgroundColor: colorGroup.swatchHex }}
                          />
                          <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                            {typeGroup.typeKey === '__untyped__'
                              ? colorGroup.colorLabel
                              : `${typeGroup.typeLabel} — ${colorGroup.colorLabel}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs font-mono-num text-slate-600">
                          <span>
                            <strong className="text-slate-900">
                              {colorGroup.totalPieces}
                            </strong>{' '}
                            قطعة
                          </span>
                          <span className="font-bold text-emerald-700">
                            {formatNum(colorGroup.totalMeters, 2)} م
                          </span>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-right border-collapse text-xs sm:text-sm">
                          <thead>
                            <tr className="bg-white text-slate-500 text-[11px] font-bold border-b border-slate-100">
                              <th className="py-2 px-4">السحبة / الجزء</th>
                              <th className="py-2 px-4">طول الفضلة</th>
                              <th className="py-2 px-4 text-center">الكمية</th>
                              <th className="py-2 px-4">إجمالي الطول</th>
                              <th className="py-2 px-4">ملاحظة / مكان التخزين</th>
                              <th className="py-2 px-4 text-center">إجراءات</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {colorGroup.items.map((item) => {
                              const rowTotalMeters =
                                (item.lengthCm * Math.floor(item.qty)) / 100;
                              const isEditingThis = editingId === item.id;

                              return (
                                <tr
                                  key={item.id}
                                  className={`transition-colors ${
                                    isEditingThis
                                      ? 'bg-amber-50/70'
                                      : 'hover:bg-slate-50/80'
                                  }`}
                                >
                                  <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                                    {PROFILE_LABELS[item.profile] ?? item.profile}
                                  </td>
                                  <td className="py-2.5 px-4 whitespace-nowrap">
                                    <div className="font-mono-num font-extrabold text-slate-900">
                                      {formatOffcutLength(item.lengthCm, unit)}
                                    </div>
                                    <div className="font-mono-num text-[11px] text-slate-400">
                                      ({formatOffcutLength(item.lengthCm, secondaryUnit)})
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-4 whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5 justify-center w-full">
                                      <button
                                        type="button"
                                        onClick={() => handleQuickAdjustQty(item, -1)}
                                        title="إنقاص قطعة"
                                        className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="font-mono-num font-extrabold text-slate-900 min-w-[2.2rem] text-center">
                                        {Math.floor(item.qty)}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleQuickAdjustQty(item, 1)}
                                        title="زيادة قطعة"
                                        className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-4 font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                                    {formatNum(rowTotalMeters, 2)} م
                                  </td>
                                  <td
                                    className="py-2.5 px-4 text-slate-600 max-w-[220px] truncate"
                                    title={item.note ?? ''}
                                  >
                                    {item.note?.trim() ? (
                                      item.note
                                    ) : (
                                      <span className="text-slate-300">—</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 whitespace-nowrap">
                                    <div className="flex items-center justify-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleStartEdit(item)}
                                        title="تعديل"
                                        className="p-2 rounded-lg text-slate-600 hover:text-amber-700 hover:bg-amber-50 transition-colors"
                                      >
                                        <Pencil className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeleteTarget(item)}
                                        title="حذف"
                                        className="p-2 rounded-lg text-slate-600 hover:text-red-700 hover:bg-red-50 transition-colors"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف فضلة من المخزون"
        message={
          deleteTarget
            ? `هل تريد حذف «${deleteTarget.aluminumType || 'غير محدد'} — ${resolveColorLabel(deleteTarget.colorId, deleteTarget.colorName, config.aluminumColors) || 'بدون لون'} — ${PROFILE_LABELS[deleteTarget.profile]} — ${formatOffcutLength(deleteTarget.lengthCm, unit)} (الكمية: ${deleteTarget.qty})» من مخزون الفضلات؟`
            : ''
        }
        confirmLabel="حذف"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={clearAllOpen}
        title="تفريغ مخزون الفضلات بالكامل"
        message={`هل تريد حذف جميع الفضلات المسجلة (${totalPieces} قطعة) نهائياً من المخزون وقاعدة البيانات السحابية؟`}
        confirmLabel="تفريغ المخزون"
        onConfirm={handleConfirmClearAll}
        onCancel={() => setClearAllOpen(false)}
      />
    </div>
  );
}
