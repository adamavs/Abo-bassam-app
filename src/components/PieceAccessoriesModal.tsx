import { Plus, RotateCcw, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORY_LABELS } from '../config/defaults';
import { calculatePiece } from '../engine/calculations';
import type {
  AccessoryUnit,
  AppConfig,
  PieceAccessoryOverride,
  PieceItem,
} from '../types';
import { formatNum, formatUsd, generateId } from '../utils/format';

interface PieceAccessoriesModalProps {
  open: boolean;
  piece: PieceItem | null;
  config: AppConfig;
  onClose: () => void;
  onSaveOverrides: (pieceId: string, overrides: PieceAccessoryOverride[]) => void;
}

const UNITS: AccessoryUnit[] = ['قطعة', 'م²', 'متر', 'لوح', 'طقم', 'عبوة'];

export function PieceAccessoriesModal({
  open,
  piece,
  config,
  onClose,
  onSaveOverrides,
}: PieceAccessoriesModalProps) {
  const [overrides, setOverrides] = useState<PieceAccessoryOverride[]>(
    piece?.accessoryOverrides ? piece.accessoryOverrides.map((o) => ({ ...o })) : []
  );

  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState(5);
  const [newQty, setNewQty] = useState(1);
  const [newUnit, setNewUnit] = useState<AccessoryUnit>('قطعة');

  const resolved = useMemo(() => {
    if (!piece) return [];
    const tempPiece: PieceItem = { ...piece, accessoryOverrides: overrides };
    return calculatePiece(tempPiece, config).resolvedAccessories;
  }, [piece, overrides, config]);

  if (!open || !piece) return null;

  const totalPerPiece = resolved.reduce(
    (s, a) => s + (a.enabled ? a.qtyPerPiece * a.price : 0),
    0
  );
  const totalForQty = totalPerPiece * Math.max(1, piece.qty);

  const upsertOverride = (
    accessoryId: string,
    patch: Partial<PieceAccessoryOverride>
  ) => {
    setOverrides((prev) => {
      const idx = prev.findIndex((o) => o.accessoryId === accessoryId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...patch };
        return next;
      }
      return [...prev, { accessoryId, ...patch }];
    });
  };

  const removeCustomOverride = (accessoryId: string) => {
    setOverrides((prev) => prev.filter((o) => o.accessoryId !== accessoryId));
  };

  const handleAddCustom = () => {
    if (!newName.trim()) return;
    setOverrides((prev) => [
      ...prev,
      {
        accessoryId: generateId('cust_acc'),
        name: newName.trim(),
        price: Number(newPrice) || 0,
        qty: Number(newQty) || 1,
        unit: newUnit,
        enabled: true,
        isCustom: true,
      },
    ]);
    setNewName('');
    setNewPrice(5);
    setNewQty(1);
  };

  const handleResetPieceDefaults = () => {
    setOverrides([]);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="piece-acc-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 id="piece-acc-modal-title" className="text-base font-bold truncate">
                تعديل إكسسوارات هذه القطعة: {piece.label || CATEGORY_LABELS[piece.category]}
              </h2>
              <p className="text-xs text-slate-400">
                أي تغيير هنا ينطبق على هذه القطعة فقط ({piece.width}×{piece.height} سم × {piece.qty}) دون التأثير على باقي القطع.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              تكلفة الإكسسوارات لهذه القطعة:{' '}
              <span className="font-mono-num font-bold text-slate-900">
                {formatUsd(totalPerPiece)} / قطعة
              </span>
              {piece.qty > 1 && (
                <>
                  {' · '}الإجمالي للعدد ({piece.qty}):{' '}
                  <span className="font-mono-num font-bold text-amber-700">
                    {formatUsd(totalForQty)}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleResetPieceDefaults}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>استعادة الإكسسوارات الافتراضية</span>
            </button>
          </div>

          {/* Accessories Table */}
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 text-center w-12">مفعّل</th>
                  <th className="py-2.5 px-3">اسم الإكسسوار (قابل للتخصيص)</th>
                  <th className="py-2.5 px-3 w-28">السعر ($)</th>
                  <th className="py-2.5 px-3 w-28">الكمية / قطعة</th>
                  <th className="py-2.5 px-3 w-20">الوحدة</th>
                  <th className="py-2.5 px-3 w-28 text-left">الإجمالي (×{piece.qty})</th>
                  <th className="py-2.5 px-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {resolved.map((acc) => (
                  <tr
                    key={acc.accessoryId}
                    className={`${
                      !acc.enabled
                        ? 'bg-slate-50/70 opacity-60'
                        : acc.isOverridden
                        ? 'bg-amber-50/50'
                        : 'bg-white'
                    }`}
                  >
                    <td className="py-2 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={acc.enabled}
                        aria-label={`تفعيل ${acc.name}`}
                        onChange={(e) =>
                          upsertOverride(acc.accessoryId, { enabled: e.target.checked })
                        }
                        className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={acc.name}
                        aria-label={`اسم الإكسسوار ${acc.name}`}
                        onChange={(e) =>
                          upsertOverride(acc.accessoryId, { name: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={acc.price}
                        aria-label={`سعر ${acc.name}`}
                        onChange={(e) =>
                          upsertOverride(acc.accessoryId, {
                            price: Number(e.target.value),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        value={Number(acc.qtyPerPiece.toFixed(3))}
                        aria-label={`كمية ${acc.name}`}
                        onChange={(e) =>
                          upsertOverride(acc.accessoryId, {
                            qty: Number(e.target.value),
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </td>
                    <td className="py-2 px-3 text-xs text-slate-600">{acc.unit}</td>
                    <td className="py-2 px-3 text-left font-mono-num font-bold text-slate-900">
                      {formatUsd(acc.totalCost)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {acc.isCustom ? (
                        <button
                          type="button"
                          onClick={() => removeCustomOverride(acc.accessoryId)}
                          aria-label={`حذف ${acc.name}`}
                          className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : acc.isOverridden ? (
                        <button
                          type="button"
                          title="إعادة هذا الصف للافتراضي"
                          aria-label={`إعادة ${acc.name} للافتراضي`}
                          onClick={() => removeCustomOverride(acc.accessoryId)}
                          className="p-1 text-amber-600 hover:text-slate-900 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Add Custom Accessory Only for this Piece */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs font-bold text-slate-800 mb-3">
              + إضافة إكسسوار إضافي خاص بهذه القطعة فقط (مثلاً: مسكة إيطالي، قفل أمان إضافي)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <label
                  htmlFor="custom-acc-name"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  الاسم
                </label>
                <input
                  id="custom-acc-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="مثال: مسكة إيطالي ذهبي"
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="custom-acc-price"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  السعر ($)
                </label>
                <input
                  id="custom-acc-price"
                  type="number"
                  step="0.1"
                  min="0"
                  value={newPrice}
                  onChange={(e) => setNewPrice(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="custom-acc-qty"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  الكمية
                </label>
                <input
                  id="custom-acc-qty"
                  type="number"
                  step="0.5"
                  min="0.1"
                  value={newQty}
                  onChange={(e) => setNewQty(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="custom-acc-unit"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  الوحدة
                </label>
                <select
                  id="custom-acc-unit"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value as AccessoryUnit)}
                  className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <button
                  type="button"
                  onClick={handleAddCustom}
                  aria-label="إضافة إكسسوار مخصص"
                  className="w-full py-2 flex items-center justify-center bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-lg transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="text-xs text-slate-500">
            عدد البنود المخصصة لهذه القطعة:{' '}
            <span className="font-mono-num font-bold text-slate-800">
              {formatNum(overrides.length, 0)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveOverrides(piece.id, overrides);
                onClose();
              }}
              className="px-5 py-2 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors"
            >
              اعتماد التخصيص للقطعة
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
