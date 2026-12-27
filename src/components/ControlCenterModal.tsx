import {
  Building2,
  Calculator,
  Cloud,
  List,
  Package,
  Plus,
  RotateCcw,
  Scale,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_ABAJOUR_TYPES,
  DEFAULT_ACCESSORIES,
  DEFAULT_ALUMINUM_COLORS,
  DEFAULT_ALUMINUM_TYPES,
  DEFAULT_BAR_WEIGHTS_6M,
  DEFAULT_CUTTING,
  DEFAULT_FORMULAS,
  DEFAULT_WEIGHT_SYSTEMS,
  DEFAULT_WORKSHOP,
  PROFILE_KEYS,
  PROFILE_LABELS,
  TARGET_LABELS,
} from '../config/defaults';
import type {
  AccessoryConfig,
  AccessoryTarget,
  AccessoryUnit,
  AppConfig,
  BackupMeta,
  CloudSyncSettings,
  DeductionFormulas,
  ProfileKey,
  SyncStatus,
  WeightSystem,
} from '../types';
import { generateId } from '../utils/format';
import { CloudSyncPanel } from './CloudSyncPanel';

export type ControlCenterTab =
  | 'accessories'
  | 'formulas'
  | 'lists'
  | 'weights'
  | 'workshop'
  | 'cloud';

interface ControlCenterModalProps {
  open: boolean;
  initialTab?: ControlCenterTab;
  config: AppConfig;
  cloudSync: CloudSyncSettings;
  syncStatus: SyncStatus;
  syncError: string | null;
  isOnline: boolean;
  storageEngine: 'indexeddb' | 'localstorage';
  projectCount: number;
  backupMeta: BackupMeta;
  onClose: () => void;
  onUpdateConfig: (next: AppConfig) => void;
  onUpdateCloudSync: (next: CloudSyncSettings) => void;
  onSyncNow: () => void;
  onExportFullBackup: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const UNITS: AccessoryUnit[] = ['قطعة', 'م²', 'متر', 'لوح', 'طقم', 'عبوة'];
const TARGETS: AccessoryTarget[] = [
  'all',
  'window',
  'door',
  'skylight',
  'shed',
  'skylight_shed',
  'abajour',
];

export function ControlCenterModal({
  open,
  initialTab = 'accessories',
  config,
  cloudSync,
  syncStatus,
  syncError,
  isOnline,
  storageEngine,
  projectCount,
  backupMeta,
  onClose,
  onUpdateConfig,
  onUpdateCloudSync,
  onSyncNow,
  onExportFullBackup,
  onNotify,
}: ControlCenterModalProps) {
  const [activeSubTab, setActiveSubTab] = useState<ControlCenterTab>(initialTab);

  useEffect(() => {
    if (open) {
      setActiveSubTab(initialTab);
    }
  }, [open, initialTab]);

  // New accessory state
  const [newAccName, setNewAccName] = useState('');
  const [newAccPrice, setNewAccPrice] = useState(1);
  const [newAccUnit, setNewAccUnit] = useState<AccessoryUnit>('قطعة');
  const [newAccTarget, setNewAccTarget] = useState<AccessoryTarget>('all');
  const [newAccQty, setNewAccQty] = useState(1);

  // New list items state
  const [newAluType, setNewAluType] = useState('');
  const [newAbajourType, setNewAbajourType] = useState('');
  const [newColorName, setNewColorName] = useState('');
  const [newColorPrice, setNewColorPrice] = useState(7.5);
  const [newColorHex, setNewColorHex] = useState('#94A3B8');

  // New weight system state
  const [newSysName, setNewSysName] = useState('');

  const logoInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const updateFormula = <K extends keyof DeductionFormulas>(
    key: K,
    val: number
  ) => {
    onUpdateConfig({
      ...config,
      formulas: { ...config.formulas, [key]: val },
    });
  };

  const handleAddAccessory = () => {
    if (!newAccName.trim()) return;
    const item: AccessoryConfig = {
      id: generateId('acc'),
      name: newAccName.trim(),
      price: Number(newAccPrice) || 0,
      unit: newAccUnit,
      targetType: newAccTarget,
      defaultQty: Number(newAccQty) || 1,
      enabled: true,
      calcMode: 'fixed_per_piece',
    };
    onUpdateConfig({
      ...config,
      accessories: [...config.accessories, item],
    });
    setNewAccName('');
    setNewAccPrice(1);
    setNewAccQty(1);
    onNotify('تمت إضافة الإكسسوار بنجاح.');
  };

  const handleUpdateAccessory = (
    id: string,
    patch: Partial<AccessoryConfig>
  ) => {
    onUpdateConfig({
      ...config,
      accessories: config.accessories.map((a) =>
        a.id === id ? { ...a, ...patch } : a
      ),
    });
  };

  const handleDeleteAccessory = (id: string) => {
    onUpdateConfig({
      ...config,
      accessories: config.accessories.filter((a) => a.id !== id),
    });
    onNotify('تم حذف الإكسسوار.');
  };

  const handleAddWeightSystem = () => {
    if (!newSysName.trim()) return;
    const base = config.weightSystems[0]?.kgPerCm ?? DEFAULT_WEIGHT_SYSTEMS[0].kgPerCm;
    const nextSys: WeightSystem = {
      id: generateId('ws'),
      name: newSysName.trim(),
      kgPerCm: { ...base },
    };
    onUpdateConfig({
      ...config,
      weightSystems: [...config.weightSystems, nextSys],
    });
    setNewSysName('');
    onNotify('تمت إضافة نظام الأوزان الجديد.');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateConfig({
          ...config,
          workshop: { ...config.workshop, logoDataUrl: reader.result },
        });
        onNotify('تم تحديث شعار الورشة.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const subTabs: { id: ControlCenterTab; label: string; icon: typeof Package }[] = [
    { id: 'accessories', label: 'الإكسسوارات والأسعار', icon: Package },
    { id: 'formulas', label: 'معادلات الخصم والحدود', icon: Calculator },
    { id: 'lists', label: 'القوائم وأسعار الكيلو', icon: List },
    { id: 'weights', label: 'الأوزان وأطوال القضبان', icon: Scale },
    { id: 'workshop', label: 'الورشة والفاتورة والعملة', icon: Building2 },
    { id: 'cloud', label: 'المزامنة السحابية', icon: Cloud },
  ];

  const formulaGroups: {
    title: string;
    fields: { key: keyof DeductionFormulas; label: string; unit: string }[];
  }[] = [
    {
      title: 'الحدود الدنيا لمساحات التسعير للزبون',
      fields: [
        { key: 'minAreaWindow', label: 'الحد الأدنى للشباك', unit: 'م²' },
        { key: 'minAreaDoor', label: 'الحد الأدنى للباب', unit: 'م²' },
        { key: 'minAreaShed', label: 'الحد الأدنى للسقيفة', unit: 'م²' },
        { key: 'minAreaSkylight', label: 'الحد الأدنى للطاقة', unit: 'م²' },
      ],
    },
    {
      title: 'معادلات خصم الشباك (سم)',
      fields: [
        { key: 'windowHandleDeduction', label: 'خصم ارتفاع المسكة (H - X)', unit: 'سم' },
        { key: 'windowHookDeduction', label: 'خصم ارتفاع الشنكل (H - X)', unit: 'سم' },
        { key: 'windowScreenHDeduction', label: 'خصم ارتفاع المنخل (H - X)', unit: 'سم' },
        { key: 'windowBottomDeduction', label: 'خصم كعب الشباك ((W - X)/2)', unit: 'سم' },
        { key: 'windowScreenWAdd', label: 'إضافة عرض المنخل (كعب + X)', unit: 'سم' },
        { key: 'windowGlassWAdd', label: 'إضافة عرض البلور (كعب + X)', unit: 'سم' },
        { key: 'windowGlassHDeduction', label: 'خصم ارتفاع البلور (مسكة - X)', unit: 'سم' },
      ],
    },
    {
      title: 'معادلات خصم الباب (سم)',
      fields: [
        { key: 'doorLeafWDeduction', label: 'خصم عرض درفة الباب (W - X)', unit: 'سم' },
        { key: 'doorLeafHDeduction', label: 'خصم ارتفاع درفة الباب (H - X)', unit: 'سم' },
        { key: 'doorBottomDeduction', label: 'خصم كعب الباب (درفة_ع - X)', unit: 'سم' },
        { key: 'doorFiberWAdd', label: 'إضافة عرض الفايبر (كعب + X)', unit: 'سم' },
        { key: 'doorFiberHeight', label: 'ارتفاع لوح الفايبر القياسي', unit: 'سم' },
        { key: 'doorGlassHDeduction1', label: 'خصم ارتفاع بلور (كعب واحد)', unit: 'سم' },
        { key: 'doorGlassHDeduction2', label: 'خصم ارتفاع بلور (كعبان)', unit: 'سم' },
        { key: 'doorGlassHDeduction3', label: 'خصم ارتفاع بلور (3 كعوب)', unit: 'سم' },
      ],
    },
    {
      title: 'معادلات الطاقة والسقيفة والأبجور (سم)',
      fields: [
        { key: 'skylightLeafDeduction', label: 'خصم درفة الطاقة المتحركة', unit: 'سم' },
        { key: 'skylightGlassMovingDeduction', label: 'خصم بلور الطاقة المتحركة', unit: 'سم' },
        { key: 'skylightFixedBarklozW', label: 'خصم بركلوز عرض (طاقة ثابت)', unit: 'سم' },
        { key: 'skylightFixedBarklozH', label: 'خصم بركلوز ارتفاع (طاقة ثابت)', unit: 'سم' },
        { key: 'skylightFixedGlassW', label: 'خصم بلور عرض (طاقة ثابت)', unit: 'سم' },
        { key: 'skylightFixedGlassH', label: 'خصم بلور ارتفاع (طاقة ثابت)', unit: 'سم' },
        { key: 'shedLeafDeduction', label: 'خصم درفة السقيفة', unit: 'سم' },
        { key: 'shedFiberDeduction', label: 'خصم فايبر السقيفة', unit: 'سم' },
        { key: 'abajourCutWidthDeduction', label: 'خصم عرض قص شفرة الأبجور', unit: 'سم' },
        { key: 'abajourHeightAdd', label: 'إضافة ارتفاع الشفرات (H + X)', unit: 'سم' },
        { key: 'abajourDefaultSlatSize', label: 'قياس شفرة الأبجور الافتراضي', unit: 'سم' },
        { key: 'abajourClientHeightAdd', label: 'إضافة ارتفاع مساحة زبون الأبجور', unit: 'سم' },
      ],
    },
  ];

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="control-center-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-6xl w-full h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-amber-400" />
            <div>
              <h2 id="control-center-title" className="text-base font-bold">
                مركز الإعدادات والتخصيص الشامل
              </h2>
              <p className="text-xs text-slate-400">
                تعديل الإكسسوارات، معادلات الخصم، القوائم، أنظمة الأوزان، وبيانات الورشة والفاتورة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق مركز الإعدادات"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 5 Sub-Tabs */}
        <div
          role="tablist"
          aria-label="أقسام مركز الإعدادات"
          className="flex items-center gap-1 px-4 sm:px-6 pt-3 bg-slate-50 border-b border-slate-200 overflow-x-auto shrink-0"
        >
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveSubTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-amber-500 text-slate-900 bg-white rounded-t-lg'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-amber-600' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* SUB-TAB 1: Accessories & Prices */}
          {activeSubTab === 'accessories' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    إدارة الإكسسوارات والأسعار
                  </h3>
                  <p className="text-xs text-slate-500">
                    عدّل أي سعر أو كمية افتراضية أو أضف إكسسواراً جديداً. تُحدث الحسابات فوراً.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig({
                      ...config,
                      accessories: DEFAULT_ACCESSORIES.map((a) => ({ ...a })),
                    });
                    onNotify('تمت استعادة الإكسسوارات والأسعار الافتراضية.');
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة القيم الافتراضية</span>
                </button>
              </div>

              {/* Add New Accessory Bar */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4">
                  <label htmlFor="new-acc-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    اسم الإكسسوار الجديد
                  </label>
                  <input
                    id="new-acc-name"
                    type="text"
                    value={newAccName}
                    onChange={(e) => setNewAccName(e.target.value)}
                    placeholder="مثال: مسكة إيطالي فاخرة"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="new-acc-price" className="block text-xs font-semibold text-slate-700 mb-1">
                    السعر ($)
                  </label>
                  <input
                    id="new-acc-price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={newAccPrice}
                    onChange={(e) => setNewAccPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label htmlFor="new-acc-qty" className="block text-xs font-semibold text-slate-700 mb-1">
                    الكمية
                  </label>
                  <input
                    id="new-acc-qty"
                    type="number"
                    step="0.5"
                    min="0"
                    value={newAccQty}
                    onChange={(e) => setNewAccQty(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="new-acc-unit" className="block text-xs font-semibold text-slate-700 mb-1">
                    الوحدة
                  </label>
                  <select
                    id="new-acc-unit"
                    value={newAccUnit}
                    onChange={(e) => setNewAccUnit(e.target.value as AccessoryUnit)}
                    className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="new-acc-target" className="block text-xs font-semibold text-slate-700 mb-1">
                    القطعة المرتبطة
                  </label>
                  <select
                    id="new-acc-target"
                    value={newAccTarget}
                    onChange={(e) => setNewAccTarget(e.target.value as AccessoryTarget)}
                    className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {TARGETS.map((t) => (
                      <option key={t} value={t}>
                        {TARGET_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-1">
                  <button
                    type="button"
                    onClick={handleAddAccessory}
                    className="w-full py-2 px-3 flex items-center justify-center gap-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm rounded-lg transition-colors"
                    aria-label="إضافة إكسسوار جديد"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Accessories Table */}
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-12">مفعّل</th>
                      <th className="py-2.5 px-3">الاسم</th>
                      <th className="py-2.5 px-3 w-28">السعر ($)</th>
                      <th className="py-2.5 px-3 w-28">الوحدة</th>
                      <th className="py-2.5 px-3 w-36">نوع القطعة</th>
                      <th className="py-2.5 px-3 w-28">الكمية/قطعة</th>
                      <th className="py-2.5 px-3 w-14 text-center">حذف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {config.accessories.map((acc) => (
                      <tr key={acc.id} className={!acc.enabled ? 'opacity-55 bg-slate-50' : 'bg-white'}>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={acc.enabled}
                            aria-label={`تفعيل ${acc.name}`}
                            onChange={(e) =>
                              handleUpdateAccessory(acc.id, { enabled: e.target.checked })
                            }
                            className="w-4 h-4 accent-amber-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={acc.name}
                            onChange={(e) =>
                              handleUpdateAccessory(acc.id, { name: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            value={acc.price}
                            onChange={(e) =>
                              handleUpdateAccessory(acc.id, {
                                price: Number(e.target.value),
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-num"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={acc.unit}
                            onChange={(e) =>
                              handleUpdateAccessory(acc.id, {
                                unit: e.target.value as AccessoryUnit,
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            {UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={acc.targetType}
                            onChange={(e) =>
                              handleUpdateAccessory(acc.id, {
                                targetType: e.target.value as AccessoryTarget,
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            {TARGETS.map((t) => (
                              <option key={t} value={t}>
                                {TARGET_LABELS[t]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          {acc.calcMode === 'glass_area' ||
                          acc.calcMode === 'screen_area' ||
                          acc.calcMode === 'fiber_sheets' ||
                          acc.calcMode === 'brush_perimeter' ? (
                            <span className="text-xs text-slate-500">تلقائي حسب القياس</span>
                          ) : (
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={acc.defaultQty}
                              onChange={(e) =>
                                handleUpdateAccessory(acc.id, {
                                  defaultQty: Number(e.target.value),
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-num"
                            />
                          )}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteAccessory(acc.id)}
                            aria-label={`حذف ${acc.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors"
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
          )}

          {/* SUB-TAB 2: Deduction Formulas Editor */}
          {activeSubTab === 'formulas' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    محرر معادلات الخصم الهندسية والحدود الدنيا
                  </h3>
                  <p className="text-xs text-slate-500">
                    جميع قيم الخصم بالسنتيمتر والحدود الدنيا للمساحة قابلة للتعديل بما يوافق نظام ورشتك.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig({ ...config, formulas: { ...DEFAULT_FORMULAS } });
                    onNotify('تمت استعادة معادلات الخصم الافتراضية.');
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة القيم الافتراضية</span>
                </button>
              </div>

              {formulaGroups.map((group) => (
                <div
                  key={group.title}
                  className="border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
                >
                  <h4 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                    {group.title}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {group.fields.map((field) => (
                      <div key={field.key}>
                        <label
                          htmlFor={`formula-${field.key}`}
                          className="block text-xs font-semibold text-slate-600 mb-1"
                        >
                          {field.label} ({field.unit})
                        </label>
                        <input
                          id={`formula-${field.key}`}
                          type="number"
                          step="0.1"
                          value={config.formulas[field.key]}
                          onChange={(e) =>
                            updateFormula(field.key, Number(e.target.value))
                          }
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* SUB-TAB 3: Lists & Kilo Prices */}
          {activeSubTab === 'lists' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    إدارة القوائم وأسعار كيلو الألمنيوم
                  </h3>
                  <p className="text-xs text-slate-500">
                    أضف أو عدّل أنواع الألمنيوم والألوان وسعر الكيلو لكل لون وأنواع الأبجور.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig({
                      ...config,
                      aluminumTypes: [...DEFAULT_ALUMINUM_TYPES],
                      aluminumColors: DEFAULT_ALUMINUM_COLORS.map((c) => ({ ...c })),
                      abajourTypes: [...DEFAULT_ABAJOUR_TYPES],
                    });
                    onNotify('تمت استعادة القوائم وأسعار الكيلو الافتراضية.');
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة القيم الافتراضية</span>
                </button>
              </div>

              {/* Colors & Price Per Kg */}
              <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                <h4 className="text-sm font-bold text-slate-900">
                  ألوان الألمنيوم وسعر الكيلو ($/كغ)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-5">
                    <label htmlFor="new-color-name" className="block text-xs font-semibold text-slate-600 mb-1">
                      اسم اللون
                    </label>
                    <input
                      id="new-color-name"
                      type="text"
                      value={newColorName}
                      onChange={(e) => setNewColorName(e.target.value)}
                      placeholder="مثال: أسود مطفي"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label htmlFor="new-color-price" className="block text-xs font-semibold text-slate-600 mb-1">
                      سعر الكيلو ($)
                    </label>
                    <input
                      id="new-color-price"
                      type="number"
                      step="0.1"
                      min="0"
                      value={newColorPrice}
                      onChange={(e) => setNewColorPrice(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="new-color-hex" className="block text-xs font-semibold text-slate-600 mb-1">
                      اللون المرئي
                    </label>
                    <input
                      id="new-color-hex"
                      type="color"
                      value={newColorHex}
                      onChange={(e) => setNewColorHex(e.target.value)}
                      className="w-full h-10 p-1 border border-slate-300 rounded-lg cursor-pointer"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!newColorName.trim()) return;
                        onUpdateConfig({
                          ...config,
                          aluminumColors: [
                            ...config.aluminumColors,
                            {
                              id: generateId('clr'),
                              name: newColorName.trim(),
                              pricePerKg: Number(newColorPrice) || 7,
                              swatchHex: newColorHex,
                            },
                          ],
                        });
                        setNewColorName('');
                        onNotify('تمت إضافة اللون الجديد.');
                      }}
                      className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold text-sm rounded-lg"
                    >
                      + إضافة لون
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {config.aluminumColors.map((clr) => (
                    <div
                      key={clr.id}
                      className="flex items-center gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <span
                        className="w-6 h-6 rounded-md border border-slate-300 shrink-0"
                        style={{ backgroundColor: clr.swatchHex || '#CBD5E1' }}
                      />
                      <input
                        type="text"
                        value={clr.name}
                        aria-label={`اسم اللون ${clr.name}`}
                        onChange={(e) =>
                          onUpdateConfig({
                            ...config,
                            aluminumColors: config.aluminumColors.map((c) =>
                              c.id === clr.id ? { ...c, name: e.target.value } : c
                            ),
                          })
                        }
                        className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                      />
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={clr.pricePerKg}
                        aria-label={`سعر كيلو ${clr.name}`}
                        onChange={(e) =>
                          onUpdateConfig({
                            ...config,
                            aluminumColors: config.aluminumColors.map((c) =>
                              c.id === clr.id
                                ? { ...c, pricePerKg: Number(e.target.value) }
                                : c
                            ),
                          })
                        }
                        className="w-20 px-2 py-1 text-sm bg-white border border-slate-200 rounded-md font-mono-num"
                      />
                      <button
                        type="button"
                        disabled={config.aluminumColors.length <= 1}
                        onClick={() =>
                          onUpdateConfig({
                            ...config,
                            aluminumColors: config.aluminumColors.filter(
                              (c) => c.id !== clr.id
                            ),
                          })
                        }
                        aria-label={`حذف لون ${clr.name}`}
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Aluminum Types & Abajour Types */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="border border-slate-200 rounded-xl p-5 space-y-3">
                  <h4 className="text-sm font-bold text-slate-900">أنواع الألمنيوم</h4>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newAluType}
                      onChange={(e) => setNewAluType(e.target.value)}
                      placeholder="نوع ألمنيوم جديد..."
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newAluType.trim()) return;
                        onUpdateConfig({
                          ...config,
                          aluminumTypes: [...config.aluminumTypes, newAluType.trim()],
                        });
                        setNewAluType('');
                      }}
                      className="px-4 py-2 bg-slate-900 text-amber-400 font-bold text-xs rounded-lg"
                    >
                      إضافة
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {config.aluminumTypes.map((t, idx) => (
                      <div key={`${t}_${idx}`} className="flex items-center justify-between px-3 py-2 text-sm">
                        <span className="font-semibold text-slate-800">{t}</span>
                        <button
                          type="button"
                          disabled={config.aluminumTypes.length <= 1}
                          onClick={() =>
                            onUpdateConfig({
                              ...config,
                              aluminumTypes: config.aluminumTypes.filter((_, i) => i !== idx),
                            })
                          }
                          aria-label={`حذف نوع الألمنيوم ${t}`}
                          className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl p-5 space-y-3">
                  <h4 className="text-sm font-bold text-slate-900">أنواع الأبجور</h4>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newAbajourType}
                      onChange={(e) => setNewAbajourType(e.target.value)}
                      placeholder="نوع أبجور جديد..."
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newAbajourType.trim()) return;
                        onUpdateConfig({
                          ...config,
                          abajourTypes: [...config.abajourTypes, newAbajourType.trim()],
                        });
                        setNewAbajourType('');
                      }}
                      className="px-4 py-2 bg-slate-900 text-amber-400 font-bold text-xs rounded-lg"
                    >
                      إضافة
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {config.abajourTypes.map((t, idx) => (
                      <div key={`${t}_${idx}`} className="flex items-center justify-between px-3 py-2 text-sm">
                        <span className="font-semibold text-slate-800">{t}</span>
                        <button
                          type="button"
                          disabled={config.abajourTypes.length <= 1}
                          onClick={() =>
                            onUpdateConfig({
                              ...config,
                              abajourTypes: config.abajourTypes.filter((_, i) => i !== idx),
                            })
                          }
                          aria-label={`حذف نوع الأبجور ${t}`}
                          className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 4: Weight Systems & Bar Lengths */}
          {activeSubTab === 'weights' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    إدارة أنظمة الأوزان وإعدادات أطوال القص
                  </h3>
                  <p className="text-xs text-slate-500">
                    عدّل أوزان القضبان 6م، جداول الوزن الصافي (كغ/سم)، وطول القضيب والسفلية وعرض سن المنشار.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig({
                      ...config,
                      barWeights6m: { ...DEFAULT_BAR_WEIGHTS_6M },
                      weightSystems: DEFAULT_WEIGHT_SYSTEMS.map((w) => ({
                        ...w,
                        kgPerCm: { ...w.kgPerCm },
                      })),
                      cutting: { ...DEFAULT_CUTTING },
                    });
                    onNotify('تمت استعادة الأوزان وإعدادات القص الافتراضية.');
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة القيم الافتراضية</span>
                </button>
              </div>

              {/* Cutting Settings */}
              <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                <h4 className="text-sm font-bold text-slate-900">إعدادات القص والأطوال القياسية</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <div>
                    <label htmlFor="cut-bar-len" className="block text-xs font-semibold text-slate-600 mb-1">
                      طول القضيب القياسي (سم)
                    </label>
                    <input
                      id="cut-bar-len"
                      type="number"
                      min="100"
                      value={config.cutting.barLength}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          cutting: { ...config.cutting, barLength: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="cut-sill-len" className="block text-xs font-semibold text-slate-600 mb-1">
                      طول قضيب السفلية (سم)
                    </label>
                    <select
                      id="cut-sill-len"
                      value={config.cutting.sillLength}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          cutting: { ...config.cutting, sillLength: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num"
                    >
                      <option value={600}>600 سم</option>
                      <option value={625}>625 سم</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="cut-kerf" className="block text-xs font-semibold text-slate-600 mb-1">
                      عرض سن المنشار / Kerf (سم)
                    </label>
                    <input
                      id="cut-kerf"
                      type="number"
                      step="0.1"
                      min="0"
                      value={config.cutting.kerf}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          cutting: { ...config.cutting, kerf: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="cut-fiber-len" className="block text-xs font-semibold text-slate-600 mb-1">
                      طول لوح الفايبر (سم)
                    </label>
                    <input
                      id="cut-fiber-len"
                      type="number"
                      min="50"
                      value={config.cutting.fiberLength}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          cutting: { ...config.cutting, fiberLength: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="cut-offcut" className="block text-xs font-semibold text-slate-600 mb-1">
                      حد الفضلة الصالحة (سم)
                    </label>
                    <input
                      id="cut-offcut"
                      type="number"
                      min="0"
                      value={config.cutting.minReusableOffcut}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          cutting: {
                            ...config.cutting,
                            minReusableOffcut: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                </div>
              </div>

              {/* 6m Bar Weights */}
              <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                <h4 className="text-sm font-bold text-slate-900">
                  أوزان القضيب القياسي 6 متر (كغ / قضيب)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {PROFILE_KEYS.map((key) => (
                    <div key={key}>
                      <label
                        htmlFor={`w6m-${key}`}
                        className="block text-xs font-semibold text-slate-600 mb-1"
                      >
                        {PROFILE_LABELS[key]} (كغ)
                      </label>
                      <input
                        id={`w6m-${key}`}
                        type="number"
                        step="0.1"
                        min="0"
                        value={config.barWeights6m[key]}
                        onChange={(e) =>
                          onUpdateConfig({
                            ...config,
                            barWeights6m: {
                              ...config.barWeights6m,
                              [key]: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono-num"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Net Weight Systems (kg/cm) */}
              <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="text-sm font-bold text-slate-900">
                    جداول الوزن الصافي لكل سم (كغ/سم)
                  </h4>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newSysName}
                      onChange={(e) => setNewSysName(e.target.value)}
                      placeholder="اسم نظام أوزان جديد..."
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleAddWeightSystem}
                      className="px-3 py-1.5 bg-slate-900 text-amber-400 font-bold text-xs rounded-lg whitespace-nowrap"
                    >
                      + إضافة نظام
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3 min-w-40">النظام</th>
                        {PROFILE_KEYS.map((k) => (
                          <th key={k} className="py-2.5 px-2 text-center min-w-20">
                            {PROFILE_LABELS[k]}
                          </th>
                        ))}
                        <th className="py-2.5 px-2 text-center w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {config.weightSystems.map((ws) => (
                        <tr key={ws.id} className="bg-white">
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={ws.name}
                              onChange={(e) =>
                                onUpdateConfig({
                                  ...config,
                                  weightSystems: config.weightSystems.map((item) =>
                                    item.id === ws.id
                                      ? { ...item, name: e.target.value }
                                      : item
                                  ),
                                })
                              }
                              className="w-full px-2 py-1 text-xs font-bold border border-slate-200 rounded-md"
                            />
                          </td>
                          {PROFILE_KEYS.map((pk: ProfileKey) => (
                            <td key={pk} className="py-2 px-1.5">
                              <input
                                type="number"
                                step="0.0001"
                                min="0"
                                value={ws.kgPerCm[pk]}
                                onChange={(e) =>
                                  onUpdateConfig({
                                    ...config,
                                    weightSystems: config.weightSystems.map((item) =>
                                      item.id === ws.id
                                        ? {
                                            ...item,
                                            kgPerCm: {
                                              ...item.kgPerCm,
                                              [pk]: Number(e.target.value),
                                            },
                                          }
                                        : item
                                    ),
                                  })
                                }
                                className="w-full px-1.5 py-1 text-xs border border-slate-200 rounded-md font-mono-num text-center"
                              />
                            </td>
                          ))}
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              disabled={config.weightSystems.length <= 1}
                              onClick={() =>
                                onUpdateConfig({
                                  ...config,
                                  weightSystems: config.weightSystems.filter(
                                    (item) => item.id !== ws.id
                                  ),
                                })
                              }
                              aria-label={`حذف نظام ${ws.name}`}
                              className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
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
            </div>
          )}

          {/* SUB-TAB 5: Workshop Info & Currency */}
          {activeSubTab === 'workshop' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    بيانات الورشة والفاتورة وسعر الصرف
                  </h3>
                  <p className="text-xs text-slate-500">
                    تظهر هذه البيانات تلقائياً في الترويسة وعند طباعة الفواتير ونسخ ملخصات الواتساب.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig({ ...config, workshop: { ...DEFAULT_WORKSHOP } });
                    onNotify('تمت استعادة بيانات الورشة الافتراضية.');
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة القيم الافتراضية</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 border border-slate-200 rounded-xl p-5">
                <div>
                  <label htmlFor="ws-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    اسم الورشة / المحل
                  </label>
                  <input
                    id="ws-name"
                    type="text"
                    value={config.workshop.name}
                    onChange={(e) =>
                      onUpdateConfig({
                        ...config,
                        workshop: { ...config.workshop, name: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label htmlFor="ws-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم الهاتف / الواتساب
                  </label>
                  <input
                    id="ws-phone"
                    type="text"
                    value={config.workshop.phone}
                    onChange={(e) =>
                      onUpdateConfig({
                        ...config,
                        workshop: {
                          ...config.workshop,
                          phone: e.target.value,
                          whatsapp: e.target.value,
                        },
                      })
                    }
                    placeholder="مثال: 0944123456"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="ws-address" className="block text-xs font-semibold text-slate-700 mb-1">
                    عنوان الورشة
                  </label>
                  <input
                    id="ws-address"
                    type="text"
                    value={config.workshop.address}
                    onChange={(e) =>
                      onUpdateConfig({
                        ...config,
                        workshop: { ...config.workshop, address: e.target.value },
                      })
                    }
                    placeholder="المدينة - المنطقة الصناعية - الشارع"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="ws-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                    ملاحظات أسفل الفاتورة
                  </label>
                  <textarea
                    id="ws-notes"
                    rows={2}
                    value={config.workshop.invoiceNotes}
                    onChange={(e) =>
                      onUpdateConfig({
                        ...config,
                        workshop: { ...config.workshop, invoiceNotes: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                {/* Logo Upload */}
                <div className="md:col-span-2 flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
                  {config.workshop.logoDataUrl ? (
                    <img
                      src={config.workshop.logoDataUrl}
                      alt="شعار الورشة"
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-xs text-slate-400">
                      بدون شعار
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>رفع شعار الورشة (Logo)</span>
                    </button>
                    {config.workshop.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            ...config,
                            workshop: { ...config.workshop, logoDataUrl: '' },
                          })
                        }
                        className="px-3 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg"
                      >
                        إزالة الشعار
                      </button>
                    )}
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </div>
                </div>
              </div>

              {/* Currency & SYP Settings */}
              <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                <h4 className="text-sm font-bold text-slate-900">
                  إعدادات العملة والمقابل بالليرة السورية (ل.س)
                </h4>
                <div className="flex flex-wrap items-center gap-6">
                  <label className="flex items-center gap-2.5 text-sm font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.workshop.showSyp}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          workshop: { ...config.workshop, showSyp: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-amber-500 rounded"
                    />
                    <span>إظهار المقابل بالليرة السورية (ل.س) بجانب الدولار ($)</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <label htmlFor="syp-rate" className="text-xs font-semibold text-slate-600">
                      سعر الصرف (1$ = ل.س):
                    </label>
                    <input
                      id="syp-rate"
                      type="number"
                      step="100"
                      min="1"
                      value={config.workshop.sypExchangeRate}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          workshop: {
                            ...config.workshop,
                            sypExchangeRate: Number(e.target.value),
                          },
                        })
                      }
                      className="w-32 px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
          {/* SUB-TAB 6: Cloud Sync & Triple-Layer Persistence */}
          {activeSubTab === 'cloud' && (
            <CloudSyncPanel
              cloudSync={cloudSync}
              syncStatus={syncStatus}
              syncError={syncError}
              isOnline={isOnline}
              storageEngine={storageEngine}
              projectCount={projectCount}
              backupMeta={backupMeta}
              onUpdateCloudSync={onUpdateCloudSync}
              onSyncNow={onSyncNow}
              onExportFullBackup={onExportFullBackup}
              onNotify={onNotify}
            />
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-xs text-slate-500">
            تُحفظ جميع التعديلات تلقائياً في قاعدة البيانات المحلية (IndexedDB) وتُزامن سحابياً عند التفعيل.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors"
          >
            تم وإغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
