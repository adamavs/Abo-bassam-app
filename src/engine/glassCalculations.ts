import {
  DEFAULT_GLASS_CURRENCY,
  DEFAULT_GLASS_ROUNDING,
  DEFAULT_GLASS_TYPES,
  GLASS_ROUNDING_LABELS,
  GLASS_SOURCE_LABELS,
} from '../config/defaults';
import type {
  AppConfig,
  GlassOrderItem,
  GlassRoundingMode,
  GlassSourceType,
  GlassTypeConfig,
  GlassUnit,
  Project,
} from '../types';
import { formatNum, generateId, todayIso } from '../utils/format';
import { safeNum, type ProjectSummary } from './calculations';

export interface GlassLineCalculation {
  item: GlassOrderItem;
  typeName: string;
  defaultUnitPrice: number;
  effectiveUnitPrice: number;
  isPriceOverridden: boolean;
  widthCm: number;
  heightCm: number;
  widthMm: number;
  heightMm: number;
  qty: number;
  singlePaneAreaM2: number;
  rawAreaM2: number;
  effectiveAreaM2: number;
  isRounded: boolean;
  lineTotal: number;
}

export interface GlassTypeBreakdown {
  typeId: string;
  typeName: string;
  linesCount: number;
  totalPanes: number;
  rawAreaM2: number;
  effectiveAreaM2: number;
  unitPrice: number;
  hasMixedPrices: boolean;
  totalCost: number;
}

export interface GlassOrderSummary {
  lines: GlassLineCalculation[];
  byType: GlassTypeBreakdown[];
  totalLines: number;
  totalPanes: number;
  totalRawAreaM2: number;
  totalEffectiveAreaM2: number;
  totalCost: number;
  roundingMode: GlassRoundingMode;
  roundingLabel: string;
  currency: string;
  unit: GlassUnit;
}

function roundTo(n: number, decimals: number): number {
  const safe = Number.isFinite(n) ? n : 0;
  return Number(safe.toFixed(decimals));
}

/**
 * Formats a monetary value using the configured glass pricing currency.
 * Keeps prefix formatting for symbol currencies like `$` / `€` and suffix for Arabic codes.
 */
export function formatGlassMoney(
  amount: number,
  currency: string = DEFAULT_GLASS_CURRENCY,
  decimals = 2
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const cleanCurrency = (currency || DEFAULT_GLASS_CURRENCY).trim();
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sign = safe < 0 ? '-' : '';
  if (cleanCurrency === '$' || cleanCurrency === '€' || cleanCurrency === '£') {
    return `${sign}${cleanCurrency}${formatted}`;
  }
  return `${sign}${formatted} ${cleanCurrency}`;
}

export function getEffectiveGlassTypes(config: AppConfig): GlassTypeConfig[] {
  return Array.isArray(config.glassTypes) && config.glassTypes.length > 0
    ? config.glassTypes
    : DEFAULT_GLASS_TYPES;
}

export function getEffectiveGlassRounding(config: AppConfig): GlassRoundingMode {
  return config.glassRounding ?? DEFAULT_GLASS_ROUNDING;
}

export function getEffectiveGlassCurrency(config: AppConfig): string {
  return config.glassCurrency?.trim() || DEFAULT_GLASS_CURRENCY;
}

export function getGlassUnitLabel(unit: GlassUnit): string {
  return unit === 'mm' ? 'ملم' : 'سم';
}

export function toDisplayDimension(cm: number, unit: GlassUnit): number {
  const safe = Math.max(0, safeNum(cm));
  return unit === 'mm' ? roundTo(safe * 10, 2) : roundTo(safe, 2);
}

export function fromDisplayDimension(value: number, unit: GlassUnit): number {
  const safe = Math.max(0, safeNum(value));
  return unit === 'mm' ? roundTo(safe / 10, 4) : roundTo(safe, 4);
}

/**
 * Applies glass factory area rounding policy with a small epsilon to prevent
 * floating-point artifacts (e.g. 1.0000000000000002 jumping to 1.1 or 1.5).
 */
export function applyGlassRounding(
  rawAreaM2: number,
  mode: GlassRoundingMode
): number {
  const safe = Math.max(0, safeNum(rawAreaM2));
  if (safe === 0 || mode === 'exact') {
    return roundTo(safe, 4);
  }

  const eps = 1e-9;
  switch (mode) {
    case 'ceil_0.1':
      return roundTo(Math.ceil((safe - eps) * 10) / 10, 2);
    case 'ceil_0.5':
      return roundTo(Math.ceil((safe - eps) * 2) / 2, 2);
    case 'nearest_0.1':
      return roundTo(Math.round(safe * 10) / 10, 2);
    case 'nearest_0.5':
      return roundTo(Math.round(safe * 2) / 2, 2);
    default:
      return roundTo(safe, 4);
  }
}

export function calculateGlassLine(
  item: GlassOrderItem,
  glassTypes: GlassTypeConfig[],
  roundingMode: GlassRoundingMode
): GlassLineCalculation {
  const matchedType =
    glassTypes.find((t) => t.id === item.glassTypeId) ?? glassTypes[0];
  const typeName = matchedType?.name ?? 'غير محدد';
  const defaultUnitPrice = Math.max(0, safeNum(matchedType?.pricePerM2));
  const isPriceOverridden =
    item.priceOverride !== undefined &&
    item.priceOverride !== null &&
    Number.isFinite(item.priceOverride);
  const effectiveUnitPrice = isPriceOverridden
    ? Math.max(0, safeNum(item.priceOverride))
    : defaultUnitPrice;

  const widthCm = Math.max(0, safeNum(item.width));
  const heightCm = Math.max(0, safeNum(item.height));
  const widthMm = roundTo(widthCm * 10, 2);
  const heightMm = roundTo(heightCm * 10, 2);
  const rawQty = Math.round(safeNum(item.qty));
  const qty = rawQty > 0 ? rawQty : 0;

  const singlePaneAreaM2 =
    widthCm > 0 && heightCm > 0 ? (widthCm * heightCm) / 10000 : 0;
  const rawAreaM2 = singlePaneAreaM2 * qty;
  const effectiveAreaM2 = applyGlassRounding(rawAreaM2, roundingMode);
  const isRounded = Math.abs(effectiveAreaM2 - roundTo(rawAreaM2, 4)) > 1e-4;
  const lineTotal = roundTo(effectiveAreaM2 * effectiveUnitPrice, 2);

  return {
    item,
    typeName,
    defaultUnitPrice,
    effectiveUnitPrice,
    isPriceOverridden,
    widthCm: roundTo(widthCm, 2),
    heightCm: roundTo(heightCm, 2),
    widthMm,
    heightMm,
    qty,
    singlePaneAreaM2: roundTo(singlePaneAreaM2, 4),
    rawAreaM2: roundTo(rawAreaM2, 4),
    effectiveAreaM2: roundTo(effectiveAreaM2, 4),
    isRounded,
    lineTotal,
  };
}

export function calculateGlassOrderSummary(
  project: Project,
  config: AppConfig
): GlassOrderSummary {
  const glassTypes = getEffectiveGlassTypes(config);
  const roundingMode = getEffectiveGlassRounding(config);
  const currency = getEffectiveGlassCurrency(config);
  const unit: GlassUnit = project.glassUnit === 'mm' ? 'mm' : 'cm';
  const items = Array.isArray(project.glassItems) ? project.glassItems : [];

  const lines = items.map((item) =>
    calculateGlassLine(item, glassTypes, roundingMode)
  );

  let totalPanes = 0;
  let totalRawAreaM2 = 0;
  let totalEffectiveAreaM2 = 0;
  let totalCost = 0;

  const typeMap = new Map<string, GlassTypeBreakdown>();

  for (const line of lines) {
    totalPanes += line.qty;
    totalRawAreaM2 += line.rawAreaM2;
    totalEffectiveAreaM2 += line.effectiveAreaM2;
    totalCost += line.lineTotal;

    const matchedTypeId =
      glassTypes.find((t) => t.id === line.item.glassTypeId)?.id ??
      glassTypes[0]?.id ??
      line.item.glassTypeId;

    const existing = typeMap.get(matchedTypeId);
    if (existing) {
      if (Math.abs(existing.unitPrice - line.effectiveUnitPrice) > 1e-4) {
        existing.hasMixedPrices = true;
      }
      existing.linesCount += 1;
      existing.totalPanes += line.qty;
      existing.rawAreaM2 = roundTo(existing.rawAreaM2 + line.rawAreaM2, 4);
      existing.effectiveAreaM2 = roundTo(
        existing.effectiveAreaM2 + line.effectiveAreaM2,
        4
      );
      existing.totalCost = roundTo(existing.totalCost + line.lineTotal, 2);
    } else {
      typeMap.set(matchedTypeId, {
        typeId: matchedTypeId,
        typeName: line.typeName,
        linesCount: 1,
        totalPanes: line.qty,
        rawAreaM2: line.rawAreaM2,
        effectiveAreaM2: line.effectiveAreaM2,
        unitPrice: line.effectiveUnitPrice,
        hasMixedPrices: false,
        totalCost: line.lineTotal,
      });
    }
  }

  return {
    lines,
    byType: Array.from(typeMap.values()),
    totalLines: lines.length,
    totalPanes,
    totalRawAreaM2: roundTo(totalRawAreaM2, 4),
    totalEffectiveAreaM2: roundTo(totalEffectiveAreaM2, 4),
    totalCost: roundTo(totalCost, 2),
    roundingMode,
    roundingLabel: GLASS_ROUNDING_LABELS[roundingMode],
    currency,
    unit,
  };
}

/**
 * Generates GlassOrderItem entries from eligible project pieces (window, door, skylight)
 * using the exact deducted glass dimensions calculated by the workshop engine.
 * Windows produce 2 glass panes per piece; doors and skylights produce 1 pane per piece.
 */
export function buildGlassItemsFromProjectPieces(
  projectSummary: ProjectSummary,
  defaultGlassTypeId: string,
  existingItems: GlassOrderItem[]
): GlassOrderItem[] {
  const existingLinkedIds = new Set(
    existingItems.map((i) => i.linkedPieceId).filter(Boolean)
  );
  const created: GlassOrderItem[] = [];

  for (const pc of projectSummary.pieceCalcs) {
    const cat = pc.piece.category;
    if (cat !== 'window' && cat !== 'door' && cat !== 'skylight') {
      continue;
    }
    if (
      !pc.glassWidth ||
      !pc.glassHeight ||
      pc.glassWidth <= 0 ||
      pc.glassHeight <= 0
    ) {
      continue;
    }
    if (existingLinkedIds.has(pc.piece.id)) {
      continue;
    }

    const pieceQty = Math.max(1, Math.round(safeNum(pc.piece.qty, 1)));
    const panesPerUnit = cat === 'window' ? 2 : 1;

    created.push({
      id: generateId('gl'),
      sourceType: cat as GlassSourceType,
      linkedPieceId: pc.piece.id,
      label:
        pc.piece.label?.trim() ||
        GLASS_SOURCE_LABELS[cat as GlassSourceType],
      width: roundTo(pc.glassWidth, 2),
      height: roundTo(pc.glassHeight, 2),
      qty: pieceQty * panesPerUnit,
      glassTypeId: defaultGlassTypeId,
      notes: pc.piece.notes?.trim() || undefined,
    });
  }

  return created;
}

export function buildGlassOrderWhatsAppText(
  project: Project,
  summary: GlassOrderSummary,
  config: AppConfig,
  includePrices: boolean
): string {
  const w = config.workshop;
  const unitLabel = getGlassUnitLabel(summary.unit);
  const lines: string[] = [];

  lines.push(`*${w.name}*`);
  if (w.phone) lines.push(`هاتف: ${w.phone}`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  lines.push(
    includePrices
      ? `*طلب وكشف أسعار البلور (الزجاج)*`
      : `*طلب تفصيل لمعمل البلور (بدون أسعار)*`
  );
  lines.push(`*المشروع:* ${project.name}`);
  if (project.customerName) lines.push(`*الزبون:* ${project.customerName}`);
  lines.push(`*التاريخ:* ${todayIso()}`);
  lines.push(`*وحدة القياس:* ${unitLabel} | *سياسة التقريب:* ${summary.roundingLabel}`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);

  if (summary.lines.length === 0) {
    lines.push(`لا توجد بنود بلور مضافة.`);
  } else {
    summary.lines.forEach((line, idx) => {
      const src = GLASS_SOURCE_LABELS[line.item.sourceType];
      const title = line.item.label?.trim()
        ? `${line.item.label} (${src})`
        : src;
      const dispW = toDisplayDimension(line.widthCm, summary.unit);
      const dispH = toDisplayDimension(line.heightCm, summary.unit);
      let row = `${idx + 1}. ${title} | ${formatNum(dispW, 2)}×${formatNum(dispH, 2)} ${unitLabel} | العدد: ${line.qty} | النوع: ${line.typeName} | المساحة: ${formatNum(line.effectiveAreaM2, 3)} م²`;
      if (line.isRounded) {
        row += ` (دقيق: ${formatNum(line.rawAreaM2, 3)})`;
      }
      if (includePrices) {
        row += ` | السعر/م²: ${formatGlassMoney(line.effectiveUnitPrice, summary.currency)} | الإجمالي: ${formatGlassMoney(line.lineTotal, summary.currency)}`;
      }
      lines.push(row);
    });
  }

  if (summary.byType.length > 0) {
    lines.push(``);
    lines.push(`*التفصيل حسب نوع البلور:*`);
    summary.byType.forEach((grp) => {
      let grpLine = `• ${grp.typeName}: ${grp.totalPanes} لوح | ${formatNum(grp.effectiveAreaM2, 3)} م²`;
      if (includePrices) {
        grpLine += ` | ${formatGlassMoney(grp.totalCost, summary.currency)}`;
      }
      lines.push(grpLine);
    });
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`*إجمالي عدد الألواح:* ${summary.totalPanes}`);
  lines.push(
    `*إجمالي المساحة:* ${formatNum(summary.totalEffectiveAreaM2, 3)} م²${
      summary.roundingMode !== 'exact'
        ? ` (المساحة الدقيقة: ${formatNum(summary.totalRawAreaM2, 3)} م²)`
        : ''
    }`
  );
  if (includePrices) {
    lines.push(
      `*إجمالي تكلفة البلور:* ${formatGlassMoney(summary.totalCost, summary.currency)}`
    );
  }

  return lines.join('\n');
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildGlassOrderCsv(
  project: Project,
  summary: GlassOrderSummary,
  config: AppConfig,
  includePrices: boolean
): string {
  const unitLabel = getGlassUnitLabel(summary.unit);
  const rows: (string | number)[][] = [];

  rows.push(['الورشة', config.workshop.name]);
  rows.push(['المشروع', project.name]);
  if (project.customerName) {
    rows.push(['الزبون', project.customerName]);
  }
  rows.push(['التاريخ', todayIso()]);
  rows.push(['وحدة القياس', unitLabel]);
  rows.push(['سياسة التقريب', summary.roundingLabel]);
  rows.push([]);

  const headers: string[] = [
    '#',
    'المصدر',
    'العنصر / الوصف',
    `العرض (${unitLabel})`,
    `الارتفاع (${unitLabel})`,
    'العدد',
    'نوع البلور',
    'المساحة الدقيقة (م²)',
    'المساحة المعتمدة (م²)',
  ];
  if (includePrices) {
    headers.push(`سعر الم² (${summary.currency})`);
    headers.push(`الإجمالي (${summary.currency})`);
  }
  headers.push('ملاحظات');
  rows.push(headers);

  summary.lines.forEach((line, idx) => {
    const dispW = toDisplayDimension(line.widthCm, summary.unit);
    const dispH = toDisplayDimension(line.heightCm, summary.unit);
    const row: (string | number)[] = [
      idx + 1,
      GLASS_SOURCE_LABELS[line.item.sourceType],
      line.item.label || GLASS_SOURCE_LABELS[line.item.sourceType],
      dispW,
      dispH,
      line.qty,
      line.typeName,
      line.rawAreaM2,
      line.effectiveAreaM2,
    ];
    if (includePrices) {
      row.push(line.effectiveUnitPrice);
      row.push(line.lineTotal);
    }
    row.push(line.item.notes ?? '');
    rows.push(row);
  });

  rows.push([]);
  const totalRow: (string | number)[] = [
    '',
    'الإجمالي',
    '',
    '',
    '',
    summary.totalPanes,
    '',
    summary.totalRawAreaM2,
    summary.totalEffectiveAreaM2,
  ];
  if (includePrices) {
    totalRow.push('');
    totalRow.push(summary.totalCost);
  }
  rows.push(totalRow);

  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}
