import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  DEFAULT_GLASS_CURRENCY,
  DEFAULT_GLASS_ROUNDING,
  DEFAULT_GLASS_TYPES,
  GLASS_ROUNDING_LABELS,
} from '../config/defaults';
import {
  applyGlassRounding,
  formatGlassMoney,
  getEffectiveGlassCurrency,
  getEffectiveGlassRounding,
  getEffectiveGlassTypes,
} from '../engine/glassCalculations';
import type { AppConfig, GlassRoundingMode, GlassTypeConfig } from '../types';
import { formatNum, generateId } from '../utils/format';
import { NumericInput } from './NumericInput';

interface GlassSettingsPanelProps {
  config: AppConfig;
  onUpdateConfig: (next: AppConfig) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const CURRENCY_PRESETS = ['$', 'ل.س', 'ر.س', 'د.إ', 'د.أ', '€'];
const ROUNDING_MODES: GlassRoundingMode[] = [
  'exact',
  'ceil_0.1',
  'ceil_0.5',
  'nearest_0.1',
  'nearest_0.5',
];

export function GlassSettingsPanel({
  config,
  onUpdateConfig,
  onNotify,
}: GlassSettingsPanelProps) {
  const glassTypes = getEffectiveGlassTypes(config);
  const roundingMode = getEffectiveGlassRounding(config);
  const currency = getEffectiveGlassCurrency(config);

  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState(0);
  const [newNotes, setNewNotes] = useState('');

  const handleAddType = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      onNotify('يرجى إدخال اسم نوع البلور.', 'warning');
      return;
    }
    const nextType: GlassTypeConfig = {
      id: generateId('gtype'),
      name: trimmed,
      pricePerM2: Math.max(0, Number(newPrice) || 0),
      notes: newNotes.trim() || undefined,
    };
    onUpdateConfig({
      ...config,
      glassTypes: [...glassTypes, nextType],
    });
    setNewName('');
    setNewPrice(0);
    setNewNotes('');
    onNotify(`تمت إضافة نوع البلور «${trimmed}».`);
  };

  const handleUpdateType = (id: string, patch: Partial<GlassTypeConfig>) => {
    onUpdateConfig({
      ...config,
      glassTypes: glassTypes.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    });
  };

  const handleDeleteType = (id: string) => {
    if (glassTypes.length <= 1) {
      onNotify('يجب الإبقاء على نوع بلور واحد على الأقل.', 'warning');
      return;
    }
    onUpdateConfig({
      ...config,
      glassTypes: glassTypes.filter((t) => t.id !== id),
    });
    onNotify('تم حذف نوع البلور.', 'info');
  };

  const handleRestoreDefaults = () => {
    onUpdateConfig({
      ...config,
      glassTypes: DEFAULT_GLASS_TYPES.map((g) => ({ ...g })),
      glassRounding: DEFAULT_GLASS_ROUNDING,
      glassCurrency: DEFAULT_GLASS_CURRENCY,
    });
    onNotify('تمت استعادة أنواع وأسعار البلور الافتراضية.');
  };

  const sampleRawArea = 1.23;
  const sampleRoundedArea = applyGlassRounding(sampleRawArea, roundingMode);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            إدارة أنواع البلور وأسعار المتر المربع
          </h3>
          <p className="text-xs text-slate-500">
            عدّل أنواع الزجاج وأسعارها، والعملة المعتمدة، وسياسة تقريب المساحة لمعمل البلور.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRestoreDefaults}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>استعادة الافتراضي</span>
        </button>
      </div>

      {/* Rounding & Currency Settings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <label
            htmlFor="glass-rounding-select"
            className="block text-xs font-bold text-slate-800"
          >
            سياسة تقريب مساحة البلور للمعمل
          </label>
          <select
            id="glass-rounding-select"
            value={roundingMode}
            onChange={(e) =>
              onUpdateConfig({
                ...config,
                glassRounding: e.target.value as GlassRoundingMode,
              })
            }
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            {ROUNDING_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {GLASS_ROUNDING_LABELS[mode]}
              </option>
            ))}
          </select>
          <p className="text-xs text-slate-500">
            مثال توضيحي:{' '}
            <span className="font-mono-num font-bold text-slate-800">
              {formatNum(sampleRawArea, 2)} م²
            </span>{' '}
            ← تُحتسب{' '}
            <span className="font-mono-num font-bold text-amber-700">
              {formatNum(sampleRoundedArea, 2)} م²
            </span>
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <label
            htmlFor="glass-currency-input"
            className="block text-xs font-bold text-slate-800"
          >
            عملة تسعير البلور
          </label>
          <div className="flex items-center gap-2">
            <input
              id="glass-currency-input"
              type="text"
              value={config.glassCurrency ?? DEFAULT_GLASS_CURRENCY}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  glassCurrency: e.target.value,
                })
              }
              placeholder="$"
              className="w-24 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-bold text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {CURRENCY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      ...config,
                      glassCurrency: preset,
                    })
                  }
                  className={`px-2.5 py-1.5 text-xs font-bold rounded-lg border transition-colors ${
                    currency === preset
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-slate-500">
            معاينة التنسيق:{' '}
            <span className="font-mono-num font-bold text-slate-800">
              {formatGlassMoney(25.5, currency)}
            </span>
          </p>
        </div>
      </div>

      {/* Add New Glass Type Bar */}
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-4">
          <label
            htmlFor="new-glass-type-name"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            اسم نوع البلور الجديد
          </label>
          <input
            id="new-glass-type-name"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddType();
              }
            }}
            placeholder="مثال: دبل غلاس عاكس عسلي"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="new-glass-type-price"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            سعر الم² ({currency})
          </label>
          <NumericInput
            id="new-glass-type-price"
            value={newPrice}
            onValueChange={setNewPrice}
            placeholder="0.00"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="sm:col-span-4">
          <label
            htmlFor="new-glass-type-notes"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            ملاحظة / سماكة (اختياري)
          </label>
          <input
            id="new-glass-type-notes"
            type="text"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            placeholder="مثال: سماكة 6 ملم"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="sm:col-span-2">
          <button
            type="button"
            onClick={handleAddType}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة</span>
          </button>
        </div>
      </div>

      {/* Editable Glass Types Table */}
      <div className="border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-right">
          <thead className="bg-slate-100 text-xs text-slate-600">
            <tr>
              <th className="py-2.5 px-3 font-bold">#</th>
              <th className="py-2.5 px-3 font-bold">نوع البلور</th>
              <th className="py-2.5 px-3 font-bold">سعر الم² ({currency})</th>
              <th className="py-2.5 px-3 font-bold">ملاحظة / سماكة</th>
              <th className="py-2.5 px-3 font-bold text-center w-16">حذف</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {glassTypes.map((gt, idx) => (
              <tr key={gt.id} className="hover:bg-slate-50/70">
                <td className="py-2 px-3 font-mono-num text-xs text-slate-400">
                  {idx + 1}
                </td>
                <td className="py-2 px-3 min-w-[160px]">
                  <input
                    type="text"
                    value={gt.name}
                    onChange={(e) =>
                      handleUpdateType(gt.id, { name: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </td>
                <td className="py-2 px-3 w-36">
                  <NumericInput
                    value={gt.pricePerM2}
                    emptyWhenZero={false}
                    onValueChange={(val) =>
                      handleUpdateType(gt.id, { pricePerM2: Math.max(0, val) })
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-mono-num font-bold text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </td>
                <td className="py-2 px-3 min-w-[160px]">
                  <input
                    type="text"
                    value={gt.notes ?? ''}
                    onChange={(e) =>
                      handleUpdateType(gt.id, { notes: e.target.value })
                    }
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </td>
                <td className="py-2 px-3 text-center">
                  <button
                    type="button"
                    onClick={() => handleDeleteType(gt.id)}
                    aria-label={`حذف نوع البلور ${gt.name}`}
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
