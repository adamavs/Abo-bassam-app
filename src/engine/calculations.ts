import {
  ACCORDION_CALC_W,
  ACCORDION_ONE_OPENING,
  ACCORDION_TWO_OPENINGS,
  PROFILE_KEYS,
  PROFILE_LABELS,
} from '../config/defaults';
import type {
  AccessoryConfig,
  AccessoryUnit,
  AccordionItem,
  AppConfig,
  KitchenItem,
  PieceItem,
  ProfileKey,
  Project,
} from '../types';
import {
  optimizeCuttingStock,
  type CutRequest,
  type CuttingPlanResult,
} from './cuttingStock';

export interface ProfileCutEntry {
  profile: ProfileKey;
  length: number; // cm (final cut length used in cutting stock & offcuts)
  countPerPiece: number;
  note: string;
  /** Original raw width/height before adding hajib */
  baseDimension?: number;
  /** Hajib added on this axis (hajibW for width, hajibH for height) */
  hajibAdded?: number;
  /** Effective dimension after hajib (baseDimension + hajibAdded) */
  effectiveDimension?: number;
  axis?: 'width' | 'height';
  /** Human-readable step breakdown (e.g. "150 + 7 = 157" or "200 + 10 = 210 ثم خصم 4 = 206") */
  cutDetail?: string;
}

export interface PieceCalculation {
  piece: PieceItem;
  // Dimensions breakdown (base + hajib = effective cutting dimension)
  baseWidth: number; // cm
  baseHeight: number; // cm
  hajibW: number; // cm
  hajibH: number; // cm
  effectiveWidth: number; // cm (W + hajibW)
  effectiveHeight: number; // cm (H + hajibH)

  // Client pricing
  clientAreaPerUnit: number; // m²
  totalClientArea: number; // m²
  unitPrice: number; // $
  totalPrice: number; // $

  // Workshop cuts per single unit
  profileCuts: ProfileCutEntry[];

  // Glass / Screen / Fiber details per single unit
  glassWidth?: number;
  glassHeight?: number;
  glassAreaPerUnit: number; // m²
  totalGlassArea: number; // m²

  screenWidth?: number;
  screenHeight?: number;
  screenAreaPerUnit: number; // m²
  totalScreenArea: number; // m²

  fiberWidth?: number;
  fiberHeight?: number;
  fiberAreaPerUnit: number; // m²
  totalFiberArea: number; // m²
  fiberCutLengthCm?: number; // length to cut from 280cm fiber sheet

  // Abajour specifics
  abajourCutWidth?: number;
  abajourSlatCount?: number;
  abajourFactoryAreaPerUnit?: number;
  abajourTotalFactoryArea?: number;
  abajourTotalFactoryCost?: number;

  // Resolved accessories for this piece (including per-piece overrides)
  resolvedAccessories: ResolvedPieceAccessory[];
  accessoriesCostPerUnit: number;
  totalAccessoriesCost: number;
}

export interface ResolvedPieceAccessory {
  accessoryId: string;
  name: string;
  unit: AccessoryUnit;
  price: number;
  qtyPerPiece: number;
  totalQty: number;
  totalCost: number;
  enabled: boolean;
  isOverridden: boolean;
  isCustom: boolean;
  calcMode?: AccessoryConfig['calcMode'];
}

export interface KitchenCalculation {
  item: KitchenItem;
  effectiveMeasure: number; // meters or qty
  totalPrice: number;
  totalCost: number;
}

export interface AccordionCalculation {
  item: AccordionItem;
  slats: number;
  calcW: number;
  areaPerUnit: number;
  unitPrice: number;
  totalPrice: number;
  totalCost: number;
  outOfRange: boolean;
}

export interface ProfileMaterialSummary {
  profile: ProfileKey;
  label: string;
  barLength: number;
  totalCutCm: number;
  barsNeeded: number;
  ffdBarsCount: number;
  barsSaved: number;
  weight6mKg: number; // barsNeeded * barWeight6m
  netWeightKg: number; // totalCutCm * kgPerCm
  cost6m: number;
  costNet: number;
  cuttingPlan: CuttingPlanResult;
}

export interface AggregatedAccessoryLine {
  key: string; // accessoryId or custom key
  name: string;
  unit: AccessoryUnit;
  computedQty: number;
  effectiveQty: number;
  defaultUnitPrice: number;
  effectiveUnitPrice: number;
  totalCost: number;
  isOverriddenAtProject: boolean;
  hasPieceOverrides: boolean;
}

export interface ProjectSummary {
  pieceCalcs: PieceCalculation[];
  kitchenCalcs: KitchenCalculation[];
  accordionCalcs: AccordionCalculation[];

  // Revenue breakdown
  aluminumRevenue: number;
  abajourRevenue: number;
  kitchenRevenue: number;
  accordionRevenue: number;
  grandSubtotal: number;
  discount: number;
  netInvoiceTotal: number;

  // Payments
  totalPaid: number;
  remainingBalance: number; // الإجمالي الكلي - الخصم - مجموع الدفعات

  // Cutting & Materials
  profileSummaries: ProfileMaterialSummary[];
  fiberCuttingPlan: CuttingPlanResult;
  totalFiberSheetsNeeded: number;
  totalGlassArea: number;
  totalScreenArea: number;
  totalFiberArea: number;
  totalAluminumBars: number;
  totalAluminumBarsSaved: number;
  totalAluminumWeight6m: number;
  totalAluminumWeightNet: number;
  aluminumCost: number;
  abajourFactoryCost: number;
  accessoriesLines: AggregatedAccessoryLine[];
  accessoriesAndConsumablesCost: number;
  kitchenCost: number;
  accordionCost: number;

  // Overall Profitability
  estimatedTotalCost: number;
  netProfit: number;
  profitMarginPct: number;
}

export function safeNum(value: unknown, fallback = 0): number {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

function round4(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(4));
}

/**
 * Determine whether an AccessoryConfig applies to a given PieceCategory & SkylightMode.
 */
export function accessoryAppliesToPiece(
  acc: AccessoryConfig,
  piece: PieceItem
): boolean {
  if (piece.category === 'abajour') {
    return acc.targetType === 'abajour';
  }
  // Consumables computed via special area/sheet rules are handled cleanly
  if (acc.calcMode === 'glass_area') {
    return piece.category === 'window' || piece.category === 'door' || piece.category === 'skylight';
  }
  if (acc.calcMode === 'screen_area') {
    return piece.category === 'window';
  }
  if (acc.calcMode === 'fiber_sheets') {
    return piece.category === 'door' || piece.category === 'shed';
  }

  switch (acc.targetType) {
    case 'all':
      return true;
    case 'window':
      return piece.category === 'window';
    case 'door':
      return piece.category === 'door';
    case 'skylight':
      return piece.category === 'skylight';
    case 'shed':
      return piece.category === 'shed';
    case 'skylight_shed':
      // Fixed skylight doesn't use moving hinges/stay/latch by default
      if (piece.category === 'skylight' && piece.skylightMode === 'fixed') {
        return false;
      }
      return piece.category === 'skylight' || piece.category === 'shed';
    case 'abajour':
      return false;
    default:
      return false;
  }
}

/**
 * Calculate all dimensions, workshop deductions, pricing, and accessories for a single piece.
 */
export function calculatePiece(
  piece: PieceItem,
  config: AppConfig
): PieceCalculation {
  const f = config.formulas;
  const W = Math.max(0, safeNum(piece.width));
  const H = Math.max(0, safeNum(piece.height));
  const rawQty = Math.round(safeNum(piece.qty));
  const qty = rawQty > 0 ? rawQty : 1;
  const hW = Math.max(0, safeNum(piece.hajibW));
  const hH = Math.max(0, safeNum(piece.hajibH));
  const effW = round2(W + hW);
  const effH = round2(H + hH);
  const hasDimensions = W > 0 && H > 0;

  const fmtDim = (n: number) =>
    Number.isInteger(n) ? String(n) : String(round2(n));
  const makeDetail = (
    base: number,
    hajib: number,
    eff: number,
    finalLen: number,
    deductionNote?: string
  ): string => {
    const step1 = hajib > 0 ? `${fmtDim(base)} + ${fmtDim(hajib)} = ${fmtDim(eff)}` : fmtDim(eff);
    if (deductionNote) {
      return `${step1} (${deductionNote}) = ${fmtDim(finalLen)}`;
    }
    return step1;
  };

  const profileCuts: ProfileCutEntry[] = [];
  let clientAreaPerUnit = 0;
  let glassWidth: number | undefined;
  let glassHeight: number | undefined;
  let glassAreaPerUnit = 0;
  let screenWidth: number | undefined;
  let screenHeight: number | undefined;
  let screenAreaPerUnit = 0;
  let fiberWidth: number | undefined;
  let fiberHeight: number | undefined;
  let fiberAreaPerUnit = 0;
  let fiberCutLengthCm: number | undefined;

  let abajourCutWidth: number | undefined;
  let abajourSlatCount: number | undefined;
  let abajourFactoryAreaPerUnit: number | undefined;

  if (!hasDimensions) {
    if (piece.category === 'abajour') {
      abajourCutWidth = 0;
      abajourSlatCount = 0;
      abajourFactoryAreaPerUnit = 0;
    }
  } else if (piece.category === 'window') {
    // الأبعاد الفعلية للقص والتسعير: effW = W + حاجب العرض، effH = H + حاجب الارتفاع
    // مساحات التسعير للزبون - شباك: MAX(2, ((effW * effH) / 3 * 4) / 10000)
    const rawArea = (((effW * effH) / 3) * 4) / 10000;
    clientAreaPerUnit = Math.max(safeNum(f.minAreaWindow), rawArea);

    const maska = round2(Math.max(0, effH - f.windowHandleDeduction));
    const shinkal = round2(Math.max(0, effH - f.windowHookDeduction));
    const screenH = round2(Math.max(0, effH - f.windowScreenHDeduction));
    const kaab = round2(Math.max(0, (effW - f.windowBottomDeduction) / 2));
    const screenW = round2(Math.max(0, kaab + f.windowScreenWAdd));

    profileCuts.push(
      {
        profile: 'maska',
        length: maska,
        countPerPiece: 2,
        note: 'مسكة شباك',
        baseDimension: H,
        hajibAdded: hH,
        effectiveDimension: effH,
        axis: 'height',
        cutDetail: makeDetail(H, hH, effH, maska, `خصم ${fmtDim(f.windowHandleDeduction)}`),
      },
      {
        profile: 'shinkal',
        length: shinkal,
        countPerPiece: 2,
        note: 'شنكل شباك',
        baseDimension: H,
        hajibAdded: hH,
        effectiveDimension: effH,
        axis: 'height',
        cutDetail: makeDetail(H, hH, effH, shinkal, `خصم ${fmtDim(f.windowHookDeduction)}`),
      },
      {
        profile: 'mankhal',
        length: screenH,
        countPerPiece: 2,
        note: 'منخل ارتفاع',
        baseDimension: H,
        hajibAdded: hH,
        effectiveDimension: effH,
        axis: 'height',
        cutDetail: makeDetail(H, hH, effH, screenH, `خصم ${fmtDim(f.windowScreenHDeduction)}`),
      },
      {
        profile: 'kaab',
        length: kaab,
        countPerPiece: 4,
        note: 'كعب شباك',
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(W, hW, effW, kaab, `خصم ${fmtDim(f.windowBottomDeduction)} ثم ÷2`),
      },
      {
        profile: 'mankhal',
        length: screenW,
        countPerPiece: 2,
        note: 'منخل عرض',
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(W, hW, effW, screenW, `كعب + ${fmtDim(f.windowScreenWAdd)}`),
      },
      {
        profile: 'janb',
        length: effW,
        countPerPiece: 1,
        note: 'جنب عرض (علوي)',
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(W, hW, effW, effW),
      },
      {
        profile: 'janb',
        length: effH,
        countPerPiece: 2,
        note: 'جنب ارتفاع',
        baseDimension: H,
        hajibAdded: hH,
        effectiveDimension: effH,
        axis: 'height',
        cutDetail: makeDetail(H, hH, effH, effH),
      },
      {
        profile: 'suflia',
        length: effW,
        countPerPiece: 1,
        note: 'سفلية شباك',
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(W, hW, effW, effW),
      }
    );

    glassWidth = round2(Math.max(0, kaab + f.windowGlassWAdd));
    glassHeight = round2(Math.max(0, maska - f.windowGlassHDeduction));
    glassAreaPerUnit = ((glassWidth * glassHeight) / 10000) * 2;

    screenWidth = screenW;
    screenHeight = screenH;
    screenAreaPerUnit = (screenH * screenW) / 10000;
  } else if (piece.category === 'door') {
    // باب: MAX(2, (effW * effH) / 10000)
    const rawArea = (effW * effH) / 10000;
    clientAreaPerUnit = Math.max(f.minAreaDoor, rawArea);

    const leaves = Math.max(1, piece.doorLeavesCount || 1);
    const kaabCount = piece.doorKaabCount || 1;
    const darfaW = round2(Math.max(0, effW - f.doorLeafWDeduction));
    const darfaH = round2(Math.max(0, effH - f.doorLeafHDeduction));
    const kaab = round2(Math.max(0, darfaW - f.doorBottomDeduction));

    profileCuts.push(
      {
        profile: 'kader',
        length: effW,
        countPerPiece: 1,
        note: 'كادر عرض',
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(W, hW, effW, effW),
      },
      {
        profile: 'kader',
        length: effH,
        countPerPiece: 2,
        note: 'كادر ارتفاع',
        baseDimension: H,
        hajibAdded: hH,
        effectiveDimension: effH,
        axis: 'height',
        cutDetail: makeDetail(H, hH, effH, effH),
      },
      {
        profile: 'darfa',
        length: darfaW,
        countPerPiece: leaves,
        note: `درفة عرض (×${leaves})`,
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(W, hW, effW, darfaW, `خصم ${fmtDim(f.doorLeafWDeduction)}`),
      },
      {
        profile: 'darfa',
        length: darfaH,
        countPerPiece: 2,
        note: 'درفة ارتفاع',
        baseDimension: H,
        hajibAdded: hH,
        effectiveDimension: effH,
        axis: 'height',
        cutDetail: makeDetail(H, hH, effH, darfaH, `خصم ${fmtDim(f.doorLeafHDeduction)}`),
      },
      {
        profile: 'kaab',
        length: kaab,
        countPerPiece: kaabCount,
        note: `كعب باب (×${kaabCount})`,
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(
          W,
          hW,
          effW,
          kaab,
          `درفة عرض ${fmtDim(darfaW)} - ${fmtDim(f.doorBottomDeduction)}`
        ),
      }
    );

    fiberWidth = round2(Math.max(0, kaab + f.doorFiberWAdd));
    fiberHeight = round2(Math.max(0, f.doorFiberHeight));
    fiberAreaPerUnit = (fiberWidth * fiberHeight) / 10000;
    fiberCutLengthCm = fiberHeight;

    const glassDeduction =
      kaabCount === 1
        ? f.doorGlassHDeduction1
        : kaabCount === 2
        ? f.doorGlassHDeduction2
        : f.doorGlassHDeduction3;

    glassWidth = fiberWidth;
    glassHeight = round2(Math.max(0, darfaH - glassDeduction));
    glassAreaPerUnit = (glassHeight * fiberWidth) / 10000;
  } else if (piece.category === 'skylight') {
    // طاقة: MAX(0.5, (effW * effH) / 10000)
    const rawArea = (effW * effH) / 10000;
    clientAreaPerUnit = Math.max(f.minAreaSkylight, rawArea);

    profileCuts.push(
      {
        profile: 'kader',
        length: effW,
        countPerPiece: 2,
        note: 'كادر عرض',
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(W, hW, effW, effW),
      },
      {
        profile: 'kader',
        length: effH,
        countPerPiece: 2,
        note: 'كادر ارتفاع',
        baseDimension: H,
        hajibAdded: hH,
        effectiveDimension: effH,
        axis: 'height',
        cutDetail: makeDetail(H, hH, effH, effH),
      }
    );

    if (piece.skylightMode === 'moving') {
      const darfaW = round2(Math.max(0, effW - f.skylightLeafDeduction));
      const darfaH = round2(Math.max(0, effH - f.skylightLeafDeduction));
      profileCuts.push(
        {
          profile: 'darfa',
          length: darfaW,
          countPerPiece: 2,
          note: 'درفة عرض',
          baseDimension: W,
          hajibAdded: hW,
          effectiveDimension: effW,
          axis: 'width',
          cutDetail: makeDetail(W, hW, effW, darfaW, `خصم ${fmtDim(f.skylightLeafDeduction)}`),
        },
        {
          profile: 'darfa',
          length: darfaH,
          countPerPiece: 2,
          note: 'درفة ارتفاع',
          baseDimension: H,
          hajibAdded: hH,
          effectiveDimension: effH,
          axis: 'height',
          cutDetail: makeDetail(H, hH, effH, darfaH, `خصم ${fmtDim(f.skylightLeafDeduction)}`),
        }
      );
      glassWidth = round2(Math.max(0, darfaW - f.skylightGlassMovingDeduction));
      glassHeight = round2(Math.max(0, darfaH - f.skylightGlassMovingDeduction));
      glassAreaPerUnit = (glassWidth * glassHeight) / 10000;
    } else {
      const barklozW = round2(Math.max(0, effW - f.skylightFixedBarklozW));
      const barklozH = round2(Math.max(0, effH - f.skylightFixedBarklozH));
      profileCuts.push(
        {
          profile: 'barkloz',
          length: barklozW,
          countPerPiece: 2,
          note: 'بركلوز عرض',
          baseDimension: W,
          hajibAdded: hW,
          effectiveDimension: effW,
          axis: 'width',
          cutDetail: makeDetail(W, hW, effW, barklozW, `خصم ${fmtDim(f.skylightFixedBarklozW)}`),
        },
        {
          profile: 'barkloz',
          length: barklozH,
          countPerPiece: 2,
          note: 'بركلوز ارتفاع',
          baseDimension: H,
          hajibAdded: hH,
          effectiveDimension: effH,
          axis: 'height',
          cutDetail: makeDetail(H, hH, effH, barklozH, `خصم ${fmtDim(f.skylightFixedBarklozH)}`),
        }
      );
      glassWidth = round2(Math.max(0, effW - f.skylightFixedGlassW));
      glassHeight = round2(Math.max(0, effH - f.skylightFixedGlassH));
      glassAreaPerUnit = (glassWidth * glassHeight) / 10000;
    }
  } else if (piece.category === 'shed') {
    // سقيفة: MAX(1, (effW * effH) / 10000)
    const rawArea = (effW * effH) / 10000;
    clientAreaPerUnit = Math.max(f.minAreaShed, rawArea);

    const darfaW = round2(Math.max(0, effW - f.shedLeafDeduction));
    const darfaH = round2(Math.max(0, effH - f.shedLeafDeduction));

    profileCuts.push(
      {
        profile: 'kader',
        length: effW,
        countPerPiece: 2,
        note: 'كادر عرض',
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(W, hW, effW, effW),
      },
      {
        profile: 'kader',
        length: effH,
        countPerPiece: 2,
        note: 'كادر ارتفاع',
        baseDimension: H,
        hajibAdded: hH,
        effectiveDimension: effH,
        axis: 'height',
        cutDetail: makeDetail(H, hH, effH, effH),
      },
      {
        profile: 'darfa',
        length: darfaW,
        countPerPiece: 2,
        note: 'درفة عرض',
        baseDimension: W,
        hajibAdded: hW,
        effectiveDimension: effW,
        axis: 'width',
        cutDetail: makeDetail(W, hW, effW, darfaW, `خصم ${fmtDim(f.shedLeafDeduction)}`),
      },
      {
        profile: 'darfa',
        length: darfaH,
        countPerPiece: 2,
        note: 'درفة ارتفاع',
        baseDimension: H,
        hajibAdded: hH,
        effectiveDimension: effH,
        axis: 'height',
        cutDetail: makeDetail(H, hH, effH, darfaH, `خصم ${fmtDim(f.shedLeafDeduction)}`),
      }
    );

    fiberWidth = round2(Math.max(0, darfaW - f.shedFiberDeduction));
    fiberHeight = round2(Math.max(0, darfaH - f.shedFiberDeduction));
    fiberAreaPerUnit = (fiberWidth * fiberHeight) / 10000;
    fiberCutLengthCm = Math.max(fiberWidth, fiberHeight);
  } else if (piece.category === 'abajour') {
    const slatSize = Math.max(1, piece.slatSize || f.abajourDefaultSlatSize);
    abajourCutWidth = round2(Math.max(0, effW - f.abajourCutWidthDeduction));
    abajourSlatCount = Math.max(0, Math.round((effH + f.abajourHeightAdd) / slatSize));
    clientAreaPerUnit = ((effH + f.abajourClientHeightAdd) * effW) / 10000;
    abajourFactoryAreaPerUnit = (abajourSlatCount * slatSize * abajourCutWidth) / 10000;
  }

  const totalClientArea = clientAreaPerUnit * qty;
  const unitPrice = clientAreaPerUnit * Math.max(0, safeNum(piece.pricePerM2));
  const totalPrice = unitPrice * qty;

  // Resolve accessories (defaults + per-piece overrides + custom per-piece accessories)
  const overridesMap = new Map(
    (piece.accessoryOverrides || []).map((ov) => [ov.accessoryId, ov])
  );
  const resolvedAccessories: ResolvedPieceAccessory[] = [];

  for (const acc of config.accessories) {
    // Area/sheet bulk materials (glass, screen, fiber_sheet) are computed globally/at project level
    // UNLESS specifically overridden on the piece, OR we show non-bulk hardware per piece and include glass/screen/fiber separately in materials.
    // Even better: let's resolve ALL applicable accessories here (including glass/screen/fiber_sheet if enabled) so per-piece editing can override ANY item!
    if (!accessoryAppliesToPiece(acc, piece)) continue;

    const ov = overridesMap.get(acc.id);
    const enabled = ov?.enabled !== undefined ? ov.enabled : acc.enabled;
    const name = ov?.name !== undefined ? ov.name : acc.name;
    const price = Math.max(0, safeNum(ov?.price !== undefined ? ov.price : acc.price));
    const unit = ov?.unit !== undefined ? ov.unit : acc.unit;

    // Default qty per unit based on calcMode
    let baseQty = safeNum(acc.defaultQty);
    if (!hasDimensions) {
      baseQty = 0;
    } else if (acc.calcMode === 'glass_area') {
      baseQty = glassAreaPerUnit;
    } else if (acc.calcMode === 'screen_area') {
      baseQty = screenAreaPerUnit;
    } else if (acc.calcMode === 'fiber_sheets') {
      // Fiber sheets are packed via cutting stock at project level; per-piece estimate = proportional share
      baseQty = fiberCutLengthCm && config.cutting.fiberLength > 0
        ? fiberCutLengthCm / config.cutting.fiberLength
        : 0;
    } else if (acc.calcMode === 'brush_perimeter') {
      // Perimeter in meters for sliding window brush (approx 4 * effH + 4 * effW in m)
      baseQty = round2((2 * (effW + effH)) / 100) * 2;
    }

    const qtyPerPiece = Math.max(0, safeNum(ov?.qty !== undefined ? ov.qty : baseQty));
    const totalQty = enabled ? qtyPerPiece * qty : 0;
    const totalCost = enabled ? totalQty * price : 0;

    resolvedAccessories.push({
      accessoryId: acc.id,
      name,
      unit,
      price,
      qtyPerPiece: round4(qtyPerPiece),
      totalQty: round4(totalQty),
      totalCost: round2(totalCost),
      enabled,
      isOverridden: Boolean(ov),
      isCustom: false,
      calcMode: acc.calcMode,
    });
  }

  // Add custom per-piece accessories that don't exist in global config
  for (const ov of piece.accessoryOverrides || []) {
    if (ov.isCustom || !config.accessories.some((a) => a.id === ov.accessoryId)) {
      const enabled = ov.enabled !== false;
      const qtyPerPiece = ov.qty ?? 1;
      const price = ov.price ?? 0;
      const totalQty = enabled ? qtyPerPiece * qty : 0;
      resolvedAccessories.push({
        accessoryId: ov.accessoryId,
        name: ov.name || 'إكسسوار مخصص',
        unit: ov.unit || 'قطعة',
        price,
        qtyPerPiece: round4(qtyPerPiece),
        totalQty: round4(totalQty),
        totalCost: round2(totalQty * price),
        enabled,
        isOverridden: true,
        isCustom: true,
      });
    }
  }

  // Per-piece accessory cost (excluding fiber_sheet which is billed in whole sheets at project level unless overridden)
  const totalAccessoriesCost = resolvedAccessories.reduce((sum, a) => sum + a.totalCost, 0);

  return {
    piece,
    baseWidth: round2(W),
    baseHeight: round2(H),
    hajibW: round2(hW),
    hajibH: round2(hH),
    effectiveWidth: effW,
    effectiveHeight: effH,
    clientAreaPerUnit: round4(clientAreaPerUnit),
    totalClientArea: round4(totalClientArea),
    unitPrice: round2(unitPrice),
    totalPrice: round2(totalPrice),
    profileCuts,
    glassWidth,
    glassHeight,
    glassAreaPerUnit: round4(glassAreaPerUnit),
    totalGlassArea: round4(glassAreaPerUnit * qty),
    screenWidth,
    screenHeight,
    screenAreaPerUnit: round4(screenAreaPerUnit),
    totalScreenArea: round4(screenAreaPerUnit * qty),
    fiberWidth,
    fiberHeight,
    fiberAreaPerUnit: round4(fiberAreaPerUnit),
    totalFiberArea: round4(fiberAreaPerUnit * qty),
    fiberCutLengthCm,
    abajourCutWidth,
    abajourSlatCount,
    abajourFactoryAreaPerUnit:
      abajourFactoryAreaPerUnit !== undefined ? round4(abajourFactoryAreaPerUnit) : undefined,
    abajourTotalFactoryArea:
      abajourFactoryAreaPerUnit !== undefined
        ? round4(abajourFactoryAreaPerUnit * qty)
        : undefined,
    abajourTotalFactoryCost:
      abajourFactoryAreaPerUnit !== undefined
        ? round2(abajourFactoryAreaPerUnit * qty * Math.max(0, safeNum(piece.abajourCostPerM2)))
        : undefined,
    resolvedAccessories,
    accessoriesCostPerUnit: round2(totalAccessoriesCost / qty),
    totalAccessoriesCost: round2(totalAccessoriesCost),
  };
}

/**
 * Kitchen row calculation:
 * `upper` (فوق) and `lower` (تحت) -> (widthCm / 100) * unitPrice
 * `unit` (جرارات، اكسسوار، مفصلات، سكك، إضافات) -> qty * unitPrice
 */
export function calculateKitchenItem(item: KitchenItem): KitchenCalculation {
  const unitPrice = Math.max(0, safeNum(item.unitPrice));
  const costPrice = Math.max(0, safeNum(item.costPrice));
  if (item.category === 'upper' || item.category === 'lower') {
    const meters = Math.max(0, safeNum(item.widthCm)) / 100;
    return {
      item,
      effectiveMeasure: round2(meters),
      totalPrice: round2(meters * unitPrice),
      totalCost: round2(meters * costPrice),
    };
  }
  const qty = Math.max(0, safeNum(item.qty));
  return {
    item,
    effectiveMeasure: qty,
    totalPrice: round2(qty * unitPrice),
    totalCost: round2(qty * costPrice),
  };
}

/**
 * Lookup exact Accordion slat count and calculated billing width (CALC_W).
 */
export function lookupAccordionSpecs(
  width: number,
  openings: 1 | 2
): { slats: number; calcW: number; outOfRange: boolean } {
  const safeW = Math.max(0, safeNum(width));
  if (safeW <= 0) {
    return { slats: 0, calcW: 0, outOfRange: false };
  }

  const table = openings === 1 ? ACCORDION_ONE_OPENING : ACCORDION_TWO_OPENINGS;
  const w = Math.round(safeW);

  let matchedSlats: number | null = null;
  let outOfRange = false;

  for (const [slats, minW, maxW] of table) {
    if (w >= minW && w <= maxW) {
      matchedSlats = slats;
      break;
    }
  }

  if (matchedSlats === null) {
    outOfRange = true;
    if (w < table[0][1]) {
      matchedSlats = table[0][0];
    } else {
      matchedSlats = table[table.length - 1][0];
    }
  }

  const calcPair = ACCORDION_CALC_W[matchedSlats];
  const calcW =
    (openings === 1 ? calcPair?.[0] : calcPair?.[1]) ?? Math.max(safeW, 65);

  return { slats: matchedSlats, calcW, outOfRange };
}

/**
 * Calculate Accordion door pricing using the exact formula:
 * Price = (CALC_W * H / 10000) * pricePerM2 + (openings * openingPrice) + singleLock + doubleLock
 */
export function calculateAccordionItem(item: AccordionItem): AccordionCalculation {
  const safeW = Math.max(0, safeNum(item.width));
  const H = Math.max(0, safeNum(item.height));
  const rawQty = Math.round(safeNum(item.qty));
  const qty = rawQty > 0 ? rawQty : 1;

  if (safeW <= 0 || H <= 0) {
    return {
      item,
      slats: 0,
      calcW: 0,
      areaPerUnit: 0,
      unitPrice: 0,
      totalPrice: 0,
      totalCost: 0,
      outOfRange: false,
    };
  }

  const { slats, calcW, outOfRange } = lookupAccordionSpecs(safeW, item.openings);
  const areaPerUnit = (calcW * H) / 10000;

  const unitPrice =
    areaPerUnit * Math.max(0, safeNum(item.pricePerM2)) +
    item.openings * Math.max(0, safeNum(item.openingPrice)) +
    Math.max(0, safeNum(item.singleLockPrice)) +
    Math.max(0, safeNum(item.doubleLockPrice));

  const unitCost = areaPerUnit * Math.max(0, safeNum(item.costPerM2));

  return {
    item,
    slats,
    calcW,
    areaPerUnit: round4(areaPerUnit),
    unitPrice: round2(unitPrice),
    totalPrice: round2(unitPrice * qty),
    totalCost: round2(unitCost * qty),
    outOfRange,
  };
}

/**
 * Full Project Summary: calculates every piece, kitchen row, accordion row,
 * 1D cutting-stock optimization per profile + fiber sheets, weights, costs, profit & balance.
 */
export function calculateProjectSummary(
  project: Project,
  config: AppConfig
): ProjectSummary {
  const pieceCalcs = project.pieces.map((p) => calculatePiece(p, config));
  const kitchenCalcs = project.kitchenItems.map(calculateKitchenItem);
  const accordionCalcs = project.accordionItems.map(calculateAccordionItem);

  let aluminumRevenue = 0;
  let abajourRevenue = 0;
  let abajourFactoryCost = 0;
  let totalGlassArea = 0;
  let totalScreenArea = 0;
  let totalFiberArea = 0;

  // Gather 1D cutting requests per aluminum profile + fiber sheets
  const profileRequests: Record<ProfileKey, CutRequest[]> = {
    janb: [],
    suflia: [],
    maska: [],
    shinkal: [],
    mankhal: [],
    kaab: [],
    kader: [],
    darfa: [],
    barkloz: [],
  };
  const fiberRequests: CutRequest[] = [];

  for (const pc of pieceCalcs) {
    const qty = Math.max(1, Math.round(pc.piece.qty || 1));
    if (pc.piece.category === 'abajour') {
      abajourRevenue += pc.totalPrice;
      abajourFactoryCost += pc.abajourTotalFactoryCost || 0;
    } else {
      aluminumRevenue += pc.totalPrice;
    }

    totalGlassArea += pc.totalGlassArea;
    totalScreenArea += pc.totalScreenArea;
    totalFiberArea += pc.totalFiberArea;

    for (const cut of pc.profileCuts) {
      const totalCuts = cut.countPerPiece * qty;
      for (let i = 0; i < totalCuts; i++) {
        profileRequests[cut.profile].push({
          id: `${pc.piece.id}_${cut.profile}_${cut.length}_${i}`,
          length: cut.length,
          label: cut.note,
          pieceLabel: pc.piece.label,
          baseDimension: cut.baseDimension,
          hajibAdded: cut.hajibAdded,
          effectiveDimension: cut.effectiveDimension,
          cutDetail: cut.cutDetail,
        });
      }
    }

    if (pc.fiberCutLengthCm && pc.fiberCutLengthCm > 0) {
      for (let i = 0; i < qty; i++) {
        fiberRequests.push({
          id: `${pc.piece.id}_fiber_${i}`,
          length: pc.fiberCutLengthCm,
          label: `فايبر (${pc.fiberWidth}×${pc.fiberHeight})`,
          pieceLabel: pc.piece.label,
        });
      }
    }
  }

  // Aluminum color price per kg & weight system
  const colorObj =
    config.aluminumColors.find((c) => c.id === project.aluminumColorId) ||
    config.aluminumColors[0];
  const pricePerKg = colorObj?.pricePerKg ?? 7.0;

  const weightSys =
    config.weightSystems.find((w) => w.id === project.weightSystemId) ||
    config.weightSystems[0];

  // Optimize 1D cutting-stock for each profile separately
  const profileSummaries: ProfileMaterialSummary[] = PROFILE_KEYS.map((key) => {
    const barLen =
      key === 'suflia' ? config.cutting.sillLength : config.cutting.barLength;
    const plan = optimizeCuttingStock(
      profileRequests[key],
      barLen,
      config.cutting.kerf,
      config.cutting.minReusableOffcut
    );
    const barWeight6m = config.barWeights6m[key] ?? 0;
    // Scale bar weight proportionally if barLen != 600 (e.g. sill 625cm)
    const scaledBarWeight = barWeight6m * (barLen / 600);
    const weight6mKg = round2(plan.totalBars * scaledBarWeight);
    const netWeightKg = round2(plan.totalCutLength * (weightSys?.kgPerCm[key] ?? 0));

    return {
      profile: key,
      label: PROFILE_LABELS[key],
      barLength: barLen,
      totalCutCm: plan.totalCutLength,
      barsNeeded: plan.totalBars,
      ffdBarsCount: plan.ffdBarsCount,
      barsSaved: plan.barsSaved,
      weight6mKg,
      netWeightKg,
      cost6m: round2(weight6mKg * pricePerKg),
      costNet: round2(netWeightKg * pricePerKg),
      cuttingPlan: plan,
    };
  });

  // Optimize fiber cutting stock
  const fiberCuttingPlan = optimizeCuttingStock(
    fiberRequests,
    config.cutting.fiberLength,
    config.cutting.kerf,
    config.cutting.minReusableOffcut
  );
  const totalFiberSheetsNeeded = fiberCuttingPlan.totalBars;

  const totalAluminumBars = profileSummaries.reduce((s, p) => s + p.barsNeeded, 0);
  const totalAluminumBarsSaved = profileSummaries.reduce((s, p) => s + p.barsSaved, 0);
  const totalAluminumWeight6m = round2(
    profileSummaries.reduce((s, p) => s + p.weight6mKg, 0)
  );
  const totalAluminumWeightNet = round2(
    profileSummaries.reduce((s, p) => s + p.netWeightKg, 0)
  );
  const aluminumCost = round2(
    project.weightPricingMode === 'net_cm'
      ? profileSummaries.reduce((s, p) => s + p.costNet, 0)
      : profileSummaries.reduce((s, p) => s + p.cost6m, 0)
  );

  // Aggregate accessories & consumables across all pieces (preserving per-piece custom prices/names!)
  const accMap = new Map<
    string,
    {
      key: string;
      name: string;
      unit: AccessoryUnit;
      qty: number;
      cost: number;
      defaultPrice: number;
      hasPieceOverrides: boolean;
      calcMode?: AccessoryConfig['calcMode'];
    }
  >();

  for (const pc of pieceCalcs) {
    for (const acc of pc.resolvedAccessories) {
      if (!acc.enabled) continue;
      // Group overridden items with custom name or price separately so exact per-piece customization is transparent!
      const isDistinctVariant =
        acc.isCustom ||
        (acc.isOverridden &&
          (acc.name !==
            config.accessories.find((g) => g.id === acc.accessoryId)?.name ||
            acc.price !==
              config.accessories.find((g) => g.id === acc.accessoryId)?.price));

      const mapKey = isDistinctVariant
        ? `${acc.accessoryId}__${acc.name}__${acc.price}`
        : acc.accessoryId;

      const existing = accMap.get(mapKey);
      if (existing) {
        existing.qty += acc.totalQty;
        existing.cost += acc.totalCost;
        if (acc.isOverridden) existing.hasPieceOverrides = true;
      } else {
        accMap.set(mapKey, {
          key: mapKey,
          name: acc.name,
          unit: acc.unit,
          qty: acc.totalQty,
          cost: acc.totalCost,
          defaultPrice: acc.price,
          hasPieceOverrides: acc.isOverridden,
          calcMode: acc.calcMode,
        });
      }
    }
  }

  // For fiber_sheet (non-overridden), use exact whole sheets from the 1D fiber cutting optimizer!
  const fiberLine = accMap.get('fiber_sheet');
  if (fiberLine && !fiberLine.hasPieceOverrides) {
    fiberLine.qty = totalFiberSheetsNeeded;
    fiberLine.cost = round2(totalFiberSheetsNeeded * fiberLine.defaultPrice);
  }

  const accessoriesLines: AggregatedAccessoryLine[] = Array.from(accMap.values())
    .filter((entry) => entry.qty > 0 || project.materialOverrides?.[entry.key])
    .map((entry) => {
      const matOv = project.materialOverrides?.[entry.key];
      const computedQty = round2(entry.qty);
      const effectiveQty =
        matOv?.qty !== undefined ? matOv.qty : computedQty;
      const effectiveUnitPrice =
        matOv?.unitPrice !== undefined ? matOv.unitPrice : entry.defaultPrice;
      const totalCost = round2(effectiveQty * effectiveUnitPrice);

      return {
        key: entry.key,
        name: entry.name,
        unit: entry.unit,
        computedQty,
        effectiveQty,
        defaultUnitPrice: entry.defaultPrice,
        effectiveUnitPrice,
        totalCost,
        isOverriddenAtProject: Boolean(
          matOv && (matOv.qty !== undefined || matOv.unitPrice !== undefined)
        ),
        hasPieceOverrides: entry.hasPieceOverrides,
      };
    });

  const accessoriesAndConsumablesCost = round2(
    accessoriesLines.reduce((s, a) => s + a.totalCost, 0)
  );

  const kitchenRevenue = round2(
    kitchenCalcs.reduce((s, k) => s + k.totalPrice, 0)
  );
  const kitchenCost = round2(kitchenCalcs.reduce((s, k) => s + k.totalCost, 0));

  const accordionRevenue = round2(
    accordionCalcs.reduce((s, a) => s + a.totalPrice, 0)
  );
  const accordionCost = round2(
    accordionCalcs.reduce((s, a) => s + a.totalCost, 0)
  );

  const grandSubtotal = round2(
    aluminumRevenue + abajourRevenue + kitchenRevenue + accordionRevenue
  );
  const discount = Math.max(0, safeNum(project.discount));
  const netInvoiceTotal = round2(Math.max(0, grandSubtotal - discount));

  const totalPaid = round2(
    project.payments.reduce((s, p) => s + Math.max(0, safeNum(p.amount)), 0)
  );
  // المتبقي على الزبون = الإجمالي الكلي - الخصم - مجموع الدفعات
  const remainingBalance = round2(grandSubtotal - discount - totalPaid);

  const estimatedTotalCost = round2(
    aluminumCost +
      abajourFactoryCost +
      accessoriesAndConsumablesCost +
      kitchenCost +
      accordionCost
  );

  const netProfit = round2(netInvoiceTotal - estimatedTotalCost);
  const profitMarginPct =
    netInvoiceTotal > 0 ? round2((netProfit / netInvoiceTotal) * 100) : 0;

  return {
    pieceCalcs,
    kitchenCalcs,
    accordionCalcs,
    aluminumRevenue: round2(aluminumRevenue),
    abajourRevenue: round2(abajourRevenue),
    kitchenRevenue,
    accordionRevenue,
    grandSubtotal,
    discount,
    netInvoiceTotal,
    totalPaid,
    remainingBalance,
    profileSummaries,
    fiberCuttingPlan,
    totalFiberSheetsNeeded,
    totalGlassArea: round2(totalGlassArea),
    totalScreenArea: round2(totalScreenArea),
    totalFiberArea: round2(totalFiberArea),
    totalAluminumBars,
    totalAluminumBarsSaved,
    totalAluminumWeight6m,
    totalAluminumWeightNet,
    aluminumCost,
    abajourFactoryCost: round2(abajourFactoryCost),
    accessoriesLines,
    accessoriesAndConsumablesCost,
    kitchenCost,
    accordionCost,
    estimatedTotalCost,
    netProfit,
    profitMarginPct,
  };
}
