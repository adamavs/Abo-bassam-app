import {
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Import,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Settings2,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NumericInput } from '../components/NumericInput';
import { GLASS_SOURCE_LABELS } from '../config/defaults';
import type { ProjectSummary } from '../engine/calculations';
import {
  buildGlassItemsFromProjectPieces,
  buildGlassOrderCsv,
  buildGlassOrderWhatsAppText,
  calculateGlassOrderSummary,
  formatGlassMoney,
  fromDisplayDimension,
  getEffectiveGlassCurrency,
  getEffectiveGlassTypes,
  getGlassUnitLabel,
  toDisplayDimension,
} from '../engine/glassCalculations';
import type {
  AppConfig,
  GlassOrderItem,
  GlassSourceType,
  GlassUnit,
  Project,
} from '../types';
import { formatNum, generateId, todayIso } from '../utils/format';
import { downloadCsv } from '../utils/storage';

interface GlassOrdersTabProps {
  project: Project;
  summary: ProjectSummary;
  config: AppConfig;
  onUpdateProject: (patch: Partial<Project>) => void;
  onOpenGlassSettings: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const SOURCE_OPTIONS: GlassSourceType[] = ['window', 'door', 'skylight', 'custom'];

export function GlassOrdersTab({
  project,
  summary,
  config,
  onUpdateProject,
  onOpenGlassSettings,
  onNotify,
}: GlassOrdersTabProps) {
  const glassTypes = getEffectiveGlassTypes(config);
  const currency = getEffectiveGlassCurrency(config);
  const activeUnit: GlassUnit = project.glassUnit === 'mm' ? 'mm' : 'cm';
  const unitLabel = getGlassUnitLabel(activeUnit);
  const altUnitLabel = activeUnit === 'cm' ? 'ملم' : 'سم';
  const glassItems = useMemo(
    () => (Array.isArray(project.glassItems) ? project.glassItems : []),
    [project.glassItems]
  );

  const glassSummary = useMemo(
    () => calculateGlassOrderSummary(project, config),
    [project, config]
  );

  // Price visibility toggle (shared across UI summary, Print/PDF, WhatsApp, and CSV)
  const [includePrices, setIncludePrices] = useState(true);

  // Export dropdown state
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [exportOpen]);

  // Quick-add form state
  const defaultTypeId = glassTypes[0]?.id ?? 'glass_clear';
  const [sourceType, setSourceType] = useState<GlassSourceType>('window');
  const [label, setLabel] = useState('');
  const [widthInput, setWidthInput] = useState(0);
  const [heightInput, setHeightInput] = useState(0);
  const [qtyInput, setQtyInput] = useState(1);
  const [selectedTypeId, setSelectedTypeId] = useState(defaultTypeId);
  const [customPriceInput, setCustomPriceInput] = useState<number | null>(null);
  const [notesInput, setNotesInput] = useState('');
  const [formError, setFormError] = useState('');

  // Keep selectedTypeId valid if glass types list changed in settings
  const resolvedSelectedType =
    glassTypes.find((t) => t.id === selectedTypeId) ?? glassTypes[0];

  const handleUnitChange = (nextUnit: GlassUnit) => {
    if (nextUnit === activeUnit) return;
    // Convert current draft width/height so user typing isn't distorted
    const draftCmW = fromDisplayDimension(widthInput, activeUnit);
    const draftCmH = fromDisplayDimension(heightInput, activeUnit);
    setWidthInput(widthInput > 0 ? toDisplayDimension(draftCmW, nextUnit) : 0);
    setHeightInput(heightInput > 0 ? toDisplayDimension(draftCmH, nextUnit) : 0);
    onUpdateProject({ glassUnit: nextUnit });
  };

  const handleAddLine = (e: React.FormEvent) => {
    e.preventDefault();
    if (widthInput <= 0 || heightInput <= 0) {
      setFormError('يرجى إدخال العرض والارتفاع بقيمة أكبر من الصفر.');
      return;
    }
    const safeQty = Math.max(1, Math.round(qtyInput || 1));
    setFormError('');

    const nextItem: GlassOrderItem = {
      id: generateId('gl'),
      sourceType,
      label: label.trim() || GLASS_SOURCE_LABELS[sourceType],
      width: fromDisplayDimension(widthInput, activeUnit),
      height: fromDisplayDimension(heightInput, activeUnit),
      qty: safeQty,
      glassTypeId: resolvedSelectedType?.id ?? defaultTypeId,
      priceOverride:
        customPriceInput !== null && Number.isFinite(customPriceInput)
          ? Math.max(0, customPriceInput)
          : undefined,
      notes: notesInput.trim() || undefined,
    };

    onUpdateProject({ glassItems: [...glassItems, nextItem] });
    setLabel('');
    setWidthInput(0);
    setHeightInput(0);
    setQtyInput(1);
    setCustomPriceInput(null);
    setNotesInput('');
    onNotify('تمت إضافة سطر البلور بنجاح.');
  };

  const handleUpdateLine = (id: string, patch: Partial<GlassOrderItem>) => {
    onUpdateProject({
      glassItems: glassItems.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  };

  const handleDuplicateLine = (id: string) => {
    const idx = glassItems.findIndex((i) => i.id === id);
    if (idx < 0) return;
    const orig = glassItems[idx];
    const copy: GlassOrderItem = {
      ...orig,
      id: generateId('gl'),
      linkedPieceId: undefined,
      label: `${orig.label} (نسخة)`,
    };
    const next = [...glassItems];
    next.splice(idx + 1, 0, copy);
    onUpdateProject({ glassItems: next });
    onNotify('تم تكرار سطر البلور.', 'info');
  };

  const handleDeleteLine = (id: string) => {
    onUpdateProject({
      glassItems: glassItems.filter((item) => item.id !== id),
    });
    onNotify('تم حذف سطر البلور.', 'info');
  };

  const handleImportFromPieces = () => {
    const imported = buildGlassItemsFromProjectPieces(
      summary,
      resolvedSelectedType?.id ?? defaultTypeId,
      glassItems
    );
    if (imported.length === 0) {
      onNotify(
        'لا توجد قطع ألمنيوم جديدة تحتوي على بلور غير مستوردة مسبقاً.',
        'info'
      );
      return;
    }
    onUpdateProject({ glassItems: [...glassItems, ...imported] });
    onNotify(`تم استيراد ${imported.length} سطر بلور من قطع المشروع بنجاح.`);
  };

  const handleCopyWhatsApp = async () => {
    setExportOpen(false);
    const text = buildGlassOrderWhatsAppText(
      project,
      glassSummary,
      config,
      includePrices
    );
    try {
      await navigator.clipboard.writeText(text);
      onNotify(
        includePrices
          ? 'تم نسخ طلب البلور بالأسعار جاهزاً للواتساب.'
          : 'تم نسخ طلب معمل البلور (بدون أسعار) جاهزاً للواتساب.'
      );
    } catch {
      onNotify('تعذر النسخ التلقائي للحافظة.', 'error');
    }
  };

  const handleExportCsv = () => {
    setExportOpen(false);
    const csv = buildGlassOrderCsv(project, glassSummary, config, includePrices);
    const safeName = project.name.trim().replace(/\s+/g, '_') || 'project';
    const suffix = includePrices ? 'priced' : 'factory';
    downloadCsv(`glass_order_${safeName}_${suffix}_${todayIso()}.csv`, csv);
    onNotify('تم تصدير ملف CSV (Excel) لطلب البلور بنجاح.');
  };

  const handlePrint = () => {
    setExportOpen(false);
    window.print();
  };

  const hasEligiblePieces = summary.pieceCalcs.some(
    (pc) =>
      (pc.piece.category === 'window' ||
        pc.piece.category === 'door' ||
        pc.piece.category === 'skylight') &&
      (pc.glassWidth ?? 0) > 0 &&
      (pc.glassHeight ?? 0) > 0
  );

  return (
    <div className="space-y-6">
      {/* Top Action & Export Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 truncate">
              وحدة طلبات البلور (الزجاج) ومعمل القص
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              المشروع: {project.name} · سياسة التقريب: {glassSummary.roundingLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Unit Switcher (cm / mm) */}
          <div
            role="group"
            aria-label="وحدة قياس البلور"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
          >
            <button
              type="button"
              onClick={() => handleUnitChange('cm')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${
                activeUnit === 'cm'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              سم
            </button>
            <button
              type="button"
              onClick={() => handleUnitChange('mm')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${
                activeUnit === 'mm'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ملم
            </button>
          </div>

          {/* Toggle Show / Hide Prices */}
          <button
            type="button"
            onClick={() => setIncludePrices((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg border transition-colors whitespace-nowrap ${
              includePrices
                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {includePrices ? (
              <Eye className="w-4 h-4 text-amber-700" />
            ) : (
              <EyeOff className="w-4 h-4 text-slate-500" />
            )}
            <span>
              {includePrices ? 'إظهار الأسعار (محاسبة)' : 'بدون أسعار (معمل)'}
            </span>
          </button>

          {/* Import from Project Pieces */}
          {hasEligiblePieces && (
            <button
              type="button"
              onClick={handleImportFromPieces}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-sky-900 bg-sky-100 hover:bg-sky-200 border border-sky-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Import className="w-4 h-4" />
              <span>استيراد من قطع المشروع</span>
            </button>
          )}

          {/* Open Glass Settings */}
          <button
            type="button"
            onClick={onOpenGlassSettings}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Settings2 className="w-4 h-4" />
            <span>أسعار الأنواع</span>
          </button>

          {/* Export Dropdown Menu */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportOpen((o) => !o)}
              aria-expanded={exportOpen}
              className="flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-amber-400" />
              <span>تصدير طلب البلور</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-80" />
            </button>

            {exportOpen && (
              <div className="absolute left-0 mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-30">
                <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 border-b border-slate-100">
                  النسخة الحالية:{' '}
                  <span className="font-bold text-slate-800">
                    {includePrices ? 'كاملة بالأسعار' : 'معمل بدون أسعار'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 text-right transition-colors"
                >
                  <Printer className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>طباعة / تصدير PDF (RTL)</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyWhatsApp}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-emerald-800 hover:bg-emerald-50 text-right transition-colors"
                >
                  <Copy className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>نسخ نص للواتساب</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-sky-800 hover:bg-sky-50 text-right transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>تصدير CSV (Excel)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add Glass Line Form */}
      <form
        onSubmit={handleAddLine}
        className="no-print bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900">
            إضافة سطر بلور جديد
          </h3>
          <span className="text-xs text-slate-500">
            الوحدة النشطة: <strong className="text-slate-800">{unitLabel}</strong> · العملة:{' '}
            <strong className="text-slate-800">{currency}</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-12 gap-3 items-end">
          <div className="col-span-1 sm:col-span-2 lg:col-span-2">
            <label
              htmlFor="glass-source"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              المصدر / العنصر
            </label>
            <select
              id="glass-source"
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as GlassSourceType)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {SOURCE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {GLASS_SOURCE_LABELS[opt]}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-1 sm:col-span-4 lg:col-span-2">
            <label
              htmlFor="glass-label"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              الوصف (اختياري)
            </label>
            <input
              id="glass-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="مثال: صالون رئيسي"
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="col-span-1 sm:col-span-2 lg:col-span-1">
            <label
              htmlFor="glass-width"
              className="block text-xs font-semibold text-slate-700 mb-1 truncate"
            >
              العرض ({unitLabel})
            </label>
            <NumericInput
              id="glass-width"
              value={widthInput}
              onValueChange={setWidthInput}
              placeholder={activeUnit === 'mm' ? '665' : '66.5'}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="col-span-1 sm:col-span-2 lg:col-span-1">
            <label
              htmlFor="glass-height"
              className="block text-xs font-semibold text-slate-700 mb-1 truncate"
            >
              الارتفاع ({unitLabel})
            </label>
            <NumericInput
              id="glass-height"
              value={heightInput}
              onValueChange={setHeightInput}
              placeholder={activeUnit === 'mm' ? '1057' : '105.7'}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="col-span-1 sm:col-span-2 lg:col-span-1">
            <label
              htmlFor="glass-qty"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              العدد
            </label>
            <NumericInput
              id="glass-qty"
              value={qtyInput}
              integerOnly
              emptyWhenZero={false}
              onValueChange={(v) => setQtyInput(Math.max(1, v))}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-num font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="col-span-1 sm:col-span-3 lg:col-span-2">
            <label
              htmlFor="glass-type"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              نوع البلور
            </label>
            <select
              id="glass-type"
              value={resolvedSelectedType?.id ?? ''}
              onChange={(e) => {
                setSelectedTypeId(e.target.value);
                setCustomPriceInput(null);
              }}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {glassTypes.map((gt) => (
                <option key={gt.id} value={gt.id}>
                  {gt.name} ({formatGlassMoney(gt.pricePerM2, currency)}/م²)
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-1 sm:col-span-1 lg:col-span-1">
            <label
              htmlFor="glass-price-override"
              className="block text-xs font-semibold text-slate-700 mb-1 truncate"
              title="سعر المتر المربع (تلقائي من الإعدادات أو يدوي)"
            >
              السعر/م²
            </label>
            <NumericInput
              id="glass-price-override"
              value={customPriceInput ?? resolvedSelectedType?.pricePerM2 ?? 0}
              emptyWhenZero={false}
              onValueChange={(val) => setCustomPriceInput(val)}
              className={`w-full px-2 py-2 text-sm border rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                customPriceInput !== null
                  ? 'bg-amber-50 border-amber-400 text-amber-950 font-bold'
                  : 'bg-slate-50 border-slate-300 text-slate-800'
              }`}
            />
          </div>

          <div className="col-span-2 sm:col-span-2 lg:col-span-2">
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-extrabold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة سطر</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <input
            type="text"
            value={notesInput}
            onChange={(e) => setNotesInput(e.target.value)}
            placeholder="ملاحظة للسطر (اختياري): مثل حواف مشطوفة / ثقب مقبض / لون عاكس عسلي..."
            className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          {formError && (
            <span className="text-xs font-bold text-red-600">{formError}</span>
          )}
        </div>
      </form>

      {/* Printable & On-Screen Glass Order Container */}
      <article className="print-container space-y-5">
        {/* Print-only Header */}
        <header className="hidden print-only pb-4 border-b-2 border-slate-900">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              {config.workshop.logoDataUrl && (
                <img
                  src={config.workshop.logoDataUrl}
                  alt={config.workshop.name}
                  className="w-14 h-14 rounded-lg object-cover border border-slate-200"
                />
              )}
              <div>
                <h1 className="text-xl font-extrabold text-slate-900">
                  {config.workshop.name}
                </h1>
                <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 mt-0.5">
                  {config.workshop.phone && (
                    <span className="font-mono-num">
                      هاتف: {config.workshop.phone}
                    </span>
                  )}
                  {config.workshop.address && (
                    <span>{config.workshop.address}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="text-left text-xs text-slate-600 space-y-0.5">
              <div className="text-base font-extrabold text-slate-900">
                {includePrices
                  ? 'طلب وكشف أسعار البلور (الزجاج)'
                  : 'أمر تفصيل لمعمل البلور (بدون أسعار)'}
              </div>
              <div className="font-mono-num">التاريخ: {todayIso()}</div>
              <div>
                المشروع:{' '}
                <strong className="text-slate-900">{project.name}</strong>
              </div>
              {project.customerName && (
                <div>
                  الزبون:{' '}
                  <strong className="text-slate-900">
                    {project.customerName}
                  </strong>
                </div>
              )}
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>وحدة القياس: {unitLabel}</span>
            <span>سياسة تقريب المساحة: {glassSummary.roundingLabel}</span>
            <span>
              نوع النسخة:{' '}
              {includePrices ? 'محاسبة شاملة الأسعار' : 'نسخة معمل (قياسات فقط)'}
            </span>
          </div>
        </header>

        {/* Glass Order Summary KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 print-break-inside-avoid">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500">
              إجمالي عدد الألواح
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold font-mono-num text-slate-900">
                {glassSummary.totalPanes}
              </span>
              <span className="text-xs text-slate-500">
                لوح ({glassSummary.totalLines} سطر)
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500">
              إجمالي المساحة (م²)
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold font-mono-num text-sky-700">
                {formatNum(glassSummary.totalEffectiveAreaM2, 3)}
              </span>
              <span className="text-xs text-slate-500">م²</span>
            </div>
            {glassSummary.roundingMode !== 'exact' &&
              Math.abs(
                glassSummary.totalEffectiveAreaM2 - glassSummary.totalRawAreaM2
              ) > 1e-4 && (
                <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                  المساحة الدقيقة: {formatNum(glassSummary.totalRawAreaM2, 3)} م²
                </div>
              )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500">
              إجمالي تكلفة البلور
            </div>
            {includePrices ? (
              <div className="mt-1 text-2xl font-extrabold font-mono-num text-amber-600">
                {formatGlassMoney(glassSummary.totalCost, currency)}
              </div>
            ) : (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg">
                <EyeOff className="w-3.5 h-3.5" />
                <span>مخفي (نسخة معمل)</span>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500">
              سياسة التقريب المعتمدة
            </div>
            <div className="mt-1.5 text-xs sm:text-sm font-bold text-slate-900 leading-snug">
              {glassSummary.roundingLabel}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              الوحدة: {unitLabel} · العملة: {currency}
            </div>
          </div>
        </section>

        {/* Glass Items Table */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">
              جدول قياسات طلب البلور ({glassSummary.totalLines} بند)
            </h3>
            <span className="text-xs text-slate-300">
              الأبعاد معروضة بـ <strong className="text-amber-400">{unitLabel}</strong>{' '}
              والمساحات بـ <strong className="text-amber-400">م²</strong>
            </span>
          </div>

          {glassSummary.lines.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Layers className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-700">
                لا توجد قياسات بلور مضافة في هذا المشروع حتى الآن
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                يمكنك إضافة سطر بلور يدوياً من النموذج أعلاه، أو استيراد قياسات البلور
                المخصومة تلقائياً من قطع الألمنيوم (شبابيك، أبواب، طاقات) في المشروع.
              </p>
              {hasEligiblePieces && (
                <button
                  type="button"
                  onClick={handleImportFromPieces}
                  className="no-print inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-sky-950 bg-sky-200 hover:bg-sky-300 rounded-lg transition-colors"
                >
                  <Import className="w-4 h-4" />
                  <span>استيراد قياسات البلور من قطع المشروع</span>
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-right">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs">
                  <tr>
                    <th className="py-2.5 px-3 font-bold w-10">#</th>
                    <th className="py-2.5 px-3 font-bold min-w-[180px]">
                      المصدر / العنصر
                    </th>
                    <th className="py-2.5 px-3 font-bold w-28">
                      العرض ({unitLabel})
                    </th>
                    <th className="py-2.5 px-3 font-bold w-28">
                      الارتفاع ({unitLabel})
                    </th>
                    <th className="py-2.5 px-3 font-bold w-20">العدد</th>
                    <th className="py-2.5 px-3 font-bold min-w-[140px]">
                      نوع البلور
                    </th>
                    <th className="py-2.5 px-3 font-bold w-28">المساحة (م²)</th>
                    {includePrices && (
                      <>
                        <th className="py-2.5 px-3 font-bold w-28">
                          سعر الم² ({currency})
                        </th>
                        <th className="py-2.5 px-3 font-bold w-28">
                          الإجمالي ({currency})
                        </th>
                      </>
                    )}
                    <th className="no-print py-2.5 px-3 font-bold text-center w-20">
                      إجراء
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {glassSummary.lines.map((line, idx) => {
                    const dispW = toDisplayDimension(line.widthCm, activeUnit);
                    const dispH = toDisplayDimension(line.heightCm, activeUnit);
                    const altW =
                      activeUnit === 'cm' ? line.widthMm : line.widthCm;
                    const altH =
                      activeUnit === 'cm' ? line.heightMm : line.heightCm;

                    return (
                      <tr
                        key={line.item.id}
                        className="hover:bg-slate-50/70 align-top print-break-inside-avoid"
                      >
                        <td className="py-2.5 px-3 font-mono-num text-xs text-slate-400">
                          {idx + 1}
                        </td>

                        {/* Source & Label */}
                        <td className="py-2 px-3 space-y-1">
                          <div className="no-print flex flex-wrap items-center gap-1.5">
                            <select
                              value={line.item.sourceType}
                              aria-label="المصدر"
                              onChange={(e) =>
                                handleUpdateLine(line.item.id, {
                                  sourceType: e.target.value as GlassSourceType,
                                })
                              }
                              className="px-2 py-1 text-xs font-bold bg-slate-100 border border-slate-200 rounded-md text-slate-800"
                            >
                              {SOURCE_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {GLASS_SOURCE_LABELS[opt]}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={line.item.label}
                              aria-label="اسم العنصر"
                              onChange={(e) =>
                                handleUpdateLine(line.item.id, {
                                  label: e.target.value,
                                })
                              }
                              className="flex-1 min-w-[100px] px-2 py-1 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-md"
                            />
                          </div>
                          {/* Print-only clean label */}
                          <div className="hidden print-only text-xs">
                            <span className="font-bold text-slate-900">
                              {line.item.label ||
                                GLASS_SOURCE_LABELS[line.item.sourceType]}
                            </span>{' '}
                            <span className="text-slate-500">
                              ({GLASS_SOURCE_LABELS[line.item.sourceType]})
                            </span>
                            {line.item.notes && (
                              <div className="text-[10px] text-slate-500">
                                {line.item.notes}
                              </div>
                            )}
                          </div>
                          <div className="no-print flex items-center gap-1.5">
                            <input
                              type="text"
                              value={line.item.notes ?? ''}
                              placeholder="ملاحظة..."
                              onChange={(e) =>
                                handleUpdateLine(line.item.id, {
                                  notes: e.target.value,
                                })
                              }
                              className="w-full px-2 py-0.5 text-[11px] text-slate-500 bg-transparent border border-transparent hover:border-slate-200 focus:border-amber-400 focus:bg-white rounded focus:outline-none"
                            />
                            {line.item.linkedPieceId && (
                              <span
                                title="مستورد من قطعة في المشروع"
                                className="shrink-0 text-[10px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded"
                              >
                                مرتبط
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Width */}
                        <td className="py-2 px-3">
                          <div className="no-print space-y-0.5">
                            <NumericInput
                              value={dispW}
                              emptyWhenZero={false}
                              aria-label={`العرض (${unitLabel})`}
                              onValueChange={(val) =>
                                handleUpdateLine(line.item.id, {
                                  width: fromDisplayDimension(val, activeUnit),
                                })
                              }
                              className="w-full px-2 py-1 text-xs sm:text-sm font-mono-num font-bold text-slate-900 bg-white border border-slate-200 rounded-md"
                            />
                            <div className="text-[10px] text-slate-400 font-mono-num">
                              {formatNum(altW, 2)} {altUnitLabel}
                            </div>
                          </div>
                          <div className="hidden print-only font-mono-num font-bold">
                            {formatNum(dispW, 2)}
                          </div>
                        </td>

                        {/* Height */}
                        <td className="py-2 px-3">
                          <div className="no-print space-y-0.5">
                            <NumericInput
                              value={dispH}
                              emptyWhenZero={false}
                              aria-label={`الارتفاع (${unitLabel})`}
                              onValueChange={(val) =>
                                handleUpdateLine(line.item.id, {
                                  height: fromDisplayDimension(val, activeUnit),
                                })
                              }
                              className="w-full px-2 py-1 text-xs sm:text-sm font-mono-num font-bold text-slate-900 bg-white border border-slate-200 rounded-md"
                            />
                            <div className="text-[10px] text-slate-400 font-mono-num">
                              {formatNum(altH, 2)} {altUnitLabel}
                            </div>
                          </div>
                          <div className="hidden print-only font-mono-num font-bold">
                            {formatNum(dispH, 2)}
                          </div>
                        </td>

                        {/* Qty */}
                        <td className="py-2 px-3">
                          <div className="no-print">
                            <NumericInput
                              value={line.qty}
                              integerOnly
                              emptyWhenZero={false}
                              aria-label="العدد"
                              onValueChange={(val) =>
                                handleUpdateLine(line.item.id, {
                                  qty: Math.max(1, Math.round(val || 1)),
                                })
                              }
                              className="w-full px-2 py-1 text-xs sm:text-sm font-mono-num font-bold text-slate-900 bg-white border border-slate-200 rounded-md"
                            />
                          </div>
                          <div className="hidden print-only font-mono-num font-bold">
                            {line.qty}
                          </div>
                        </td>

                        {/* Glass Type */}
                        <td className="py-2 px-3">
                          <div className="no-print">
                            <select
                              value={line.item.glassTypeId}
                              aria-label="نوع البلور"
                              onChange={(e) =>
                                handleUpdateLine(line.item.id, {
                                  glassTypeId: e.target.value,
                                  priceOverride: undefined,
                                })
                              }
                              className="w-full px-2 py-1 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-md"
                            >
                              {glassTypes.map((gt) => (
                                <option key={gt.id} value={gt.id}>
                                  {gt.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="hidden print-only font-semibold">
                            {line.typeName}
                          </div>
                        </td>

                        {/* Area (m²) */}
                        <td className="py-2.5 px-3 font-mono-num">
                          <div className="font-bold text-sky-800">
                            {formatNum(line.effectiveAreaM2, 3)} م²
                          </div>
                          {line.isRounded && (
                            <div className="text-[10px] text-slate-400">
                              دقيق: {formatNum(line.rawAreaM2, 3)}
                            </div>
                          )}
                        </td>

                        {/* Price/m² & Total (conditional on includePrices) */}
                        {includePrices && (
                          <>
                            <td className="py-2 px-3">
                              <div className="no-print flex items-center gap-1">
                                <NumericInput
                                  value={line.effectiveUnitPrice}
                                  emptyWhenZero={false}
                                  aria-label="سعر المتر المربع"
                                  onValueChange={(val) =>
                                    handleUpdateLine(line.item.id, {
                                      priceOverride: Math.max(0, val),
                                    })
                                  }
                                  className={`w-full px-2 py-1 text-xs font-mono-num rounded-md border ${
                                    line.isPriceOverridden
                                      ? 'bg-amber-50 border-amber-400 font-bold text-amber-950'
                                      : 'bg-white border-slate-200 text-slate-800'
                                  }`}
                                />
                                {line.isPriceOverridden && (
                                  <button
                                    type="button"
                                    title="العودة للسعر الافتراضي للنوع"
                                    onClick={() =>
                                      handleUpdateLine(line.item.id, {
                                        priceOverride: undefined,
                                      })
                                    }
                                    className="p-1 text-amber-700 hover:bg-amber-100 rounded"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              <div className="hidden print-only font-mono-num">
                                {formatGlassMoney(
                                  line.effectiveUnitPrice,
                                  currency
                                )}
                              </div>
                            </td>

                            <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">
                              {formatGlassMoney(line.lineTotal, currency)}
                            </td>
                          </>
                        )}

                        {/* Row Actions */}
                        <td className="no-print py-2 px-2 text-center">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleDuplicateLine(line.item.id)}
                              title="تكرار السطر"
                              aria-label="تكرار السطر"
                              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLine(line.item.id)}
                              title="حذف السطر"
                              aria-label="حذف السطر"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-xs sm:text-sm font-extrabold text-slate-900">
                  <tr>
                    <td className="py-3 px-3" colSpan={4}>
                      الإجمالي الكلي
                    </td>
                    <td className="py-3 px-3 font-mono-num">
                      {glassSummary.totalPanes} لوح
                    </td>
                    <td className="py-3 px-3 text-slate-500 text-xs font-semibold">
                      {glassSummary.byType.length} نوع
                    </td>
                    <td className="py-3 px-3 font-mono-num text-sky-800">
                      {formatNum(glassSummary.totalEffectiveAreaM2, 3)} م²
                    </td>
                    {includePrices && (
                      <>
                        <td className="py-3 px-3" />
                        <td className="py-3 px-3 font-mono-num text-amber-700">
                          {formatGlassMoney(glassSummary.totalCost, currency)}
                        </td>
                      </>
                    )}
                    <td className="no-print py-3 px-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        {/* Breakdown by Glass Type */}
        {glassSummary.byType.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden print-break-inside-avoid">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                ملخص وتفصيل الطلب حسب نوع البلور
              </h3>
              <span className="text-xs text-slate-500">
                {glassSummary.roundingLabel}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-right">
                <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-100">
                  <tr>
                    <th className="py-2 px-4 font-bold">نوع البلور</th>
                    <th className="py-2 px-4 font-bold">عدد البنود</th>
                    <th className="py-2 px-4 font-bold">عدد الألواح</th>
                    <th className="py-2 px-4 font-bold">المساحة الدقيقة (م²)</th>
                    <th className="py-2 px-4 font-bold">المساحة المعتمدة (م²)</th>
                    {includePrices && (
                      <>
                        <th className="py-2 px-4 font-bold">سعر الم² ({currency})</th>
                        <th className="py-2 px-4 font-bold">الإجمالي ({currency})</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {glassSummary.byType.map((grp) => (
                    <tr key={grp.typeId}>
                      <td className="py-2.5 px-4 font-bold text-slate-900">
                        {grp.typeName}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-600">
                        {grp.linesCount}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num font-bold text-slate-900">
                        {grp.totalPanes}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-500">
                        {formatNum(grp.rawAreaM2, 3)} م²
                      </td>
                      <td className="py-2.5 px-4 font-mono-num font-bold text-sky-800">
                        {formatNum(grp.effectiveAreaM2, 3)} م²
                      </td>
                      {includePrices && (
                        <>
                          <td className="py-2.5 px-4 font-mono-num text-slate-700">
                            {grp.hasMixedPrices
                              ? 'متعدد'
                              : formatGlassMoney(grp.unitPrice, currency)}
                          </td>
                          <td className="py-2.5 px-4 font-mono-num font-bold text-amber-700">
                            {formatGlassMoney(grp.totalCost, currency)}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Print-only Footer */}
        <footer className="hidden print-only pt-6 mt-6 border-t border-slate-300 text-xs text-slate-600">
          <div className="flex items-center justify-between gap-6">
            <div>توقيع المستلم (معمل البلور): _____________________</div>
            <div>توقيع الورشة: _____________________</div>
          </div>
        </footer>
      </article>
    </div>
  );
}
