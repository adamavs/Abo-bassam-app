import { PROFILE_KEYS, PROFILE_LABELS } from '../config/defaults';
import type {
  AluminumColor,
  AluminumOffcut,
  AppConfig,
  ProfileKey,
  Project,
} from '../types';
import type { ProjectSummary } from './calculations';
import {
  optimizeCuttingStock,
  type CutRequest,
  type CuttingPlanResult,
  type PackedCut,
} from './cuttingStock';

export type OffcutUnit = 'cm' | 'mm';

export interface OffcutColorOption {
  id: string;
  name: string;
  swatchHex: string;
  normalizedKey: string;
}

/**
 * Ready color presets requested for workshop offcuts & strict matching.
 * Merged seamlessly with `config.aluminumColors` (so `حليبي`, `برونز`, etc. stay included).
 */
export const COMMON_OFFCUT_COLOR_PRESETS: Array<{
  id: string;
  name: string;
  swatchHex: string;
}> = [
  { id: 'champagne', name: 'شامبيه', swatchHex: '#D8C3A5' },
  { id: 'walnut', name: 'جوزي', swatchHex: '#6F4E37' },
  { id: 'white', name: 'أبيض', swatchHex: '#FFFFFF' },
  { id: 'black', name: 'أسود', swatchHex: '#1E293B' },
  { id: 'silver', name: 'فضي', swatchHex: '#CBD5E1' },
  { id: 'gray', name: 'رصاصي', swatchHex: '#64748B' },
];

const COLOR_ALIAS_TO_KEY = new Map<string, string>([
  ['champagne', 'champagne'],
  ['شامبيه', 'champagne'],
  ['شامبين', 'champagne'],
  ['walnut', 'walnut'],
  ['جوزي', 'walnut'],
  ['بني جوزي', 'walnut'],
  ['white', 'white'],
  ['أبيض', 'white'],
  ['ابيض', 'white'],
  ['black', 'black'],
  ['أسود', 'black'],
  ['اسود', 'black'],
  ['silver', 'silver'],
  ['فضي', 'silver'],
  ['ألمنيوم فضي', 'silver'],
  ['gray', 'gray'],
  ['grey', 'gray'],
  ['رصاصي', 'gray'],
  ['رمادي', 'gray'],
  ['milky', 'milky'],
  ['حليبي', 'milky'],
  ['bronze', 'bronze'],
  ['برونز', 'bronze'],
  ['برونزي', 'bronze'],
]);

const DEFAULT_SWATCH_BY_KEY = new Map<string, string>([
  ['champagne', '#D8C3A5'],
  ['walnut', '#6F4E37'],
  ['white', '#FFFFFF'],
  ['black', '#1E293B'],
  ['silver', '#CBD5E1'],
  ['gray', '#64748B'],
  ['milky', '#F8FAFC'],
  ['bronze', '#8B5A2B'],
]);

const SCALE = 10; // 0.1 cm precision integer math

function toScaled(cm: number): number {
  return Math.round(cm * SCALE);
}

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

function collapseSpaces(val: string): string {
  return val.trim().replace(/\s+/g, ' ');
}

/**
 * Canonical normalized key for aluminum type/series (e.g. 'مدار', 'مسالكو', custom text).
 */
export function normalizeTypeKey(val?: string | null): string {
  if (!val) return '';
  return collapseSpaces(val).toLowerCase();
}

/**
 * Canonical normalized key for color matching so `'champagne'` === `'شامبيه'`,
 * `'gray'` === `'رصاصي'`, and custom names match strictly by trimmed lowercase text.
 */
export function normalizeColorKey(
  colorId?: string | null,
  colorName?: string | null,
  colorList?: AluminumColor[]
): string {
  const rawId = collapseSpaces(colorId ?? '');
  const rawName = collapseSpaces(colorName ?? '');

  if (rawId.startsWith('custom:')) {
    const customLabel = collapseSpaces(rawId.slice('custom:'.length));
    const alias = COLOR_ALIAS_TO_KEY.get(customLabel.toLowerCase());
    return alias ?? customLabel.toLowerCase();
  }

  const lowerId = rawId.toLowerCase();
  const lowerName = rawName.toLowerCase();

  if (lowerId) {
    const aliasFromId = COLOR_ALIAS_TO_KEY.get(lowerId);
    if (aliasFromId) return aliasFromId;
    if (colorList) {
      const found = colorList.find((c) => c.id.trim().toLowerCase() === lowerId);
      if (found) {
        const aliasFromFound = COLOR_ALIAS_TO_KEY.get(
          collapseSpaces(found.name).toLowerCase()
        );
        if (aliasFromFound) return aliasFromFound;
        return lowerId;
      }
    }
    return lowerId;
  }

  if (lowerName) {
    const aliasFromName = COLOR_ALIAS_TO_KEY.get(lowerName);
    if (aliasFromName) return aliasFromName;
    if (colorList) {
      const found = colorList.find(
        (c) => collapseSpaces(c.name).toLowerCase() === lowerName
      );
      if (found) {
        return normalizeColorKey(found.id, found.name);
      }
    }
    return lowerName;
  }

  return '';
}

/**
 * Human-readable Arabic color name for display and grouping.
 */
export function resolveColorLabel(
  colorId?: string | null,
  colorName?: string | null,
  colorList?: AluminumColor[]
): string {
  const cleanName = collapseSpaces(colorName ?? '');
  if (cleanName) return cleanName;

  const cleanId = collapseSpaces(colorId ?? '');
  if (!cleanId) return '';

  if (cleanId.startsWith('custom:')) {
    return collapseSpaces(cleanId.slice('custom:'.length));
  }

  const fromConfig = colorList?.find((c) => c.id === cleanId);
  if (fromConfig?.name) return collapseSpaces(fromConfig.name);

  const fromPreset = COMMON_OFFCUT_COLOR_PRESETS.find((c) => c.id === cleanId);
  if (fromPreset?.name) return fromPreset.name;

  const norm = normalizeColorKey(cleanId, cleanName, colorList);
  const presetByKey = COMMON_OFFCUT_COLOR_PRESETS.find((c) => c.id === norm);
  if (presetByKey) return presetByKey.name;
  if (norm === 'milky') return 'حليبي';
  if (norm === 'bronze') return 'برونز';

  return cleanId;
}

export function resolveColorSwatch(
  colorId?: string | null,
  colorName?: string | null,
  colorList?: AluminumColor[]
): string {
  const cleanId = collapseSpaces(colorId ?? '');
  const fromConfig = colorList?.find(
    (c) =>
      c.id === cleanId ||
      (colorName &&
        collapseSpaces(c.name).toLowerCase() ===
          collapseSpaces(colorName).toLowerCase())
  );
  if (fromConfig?.swatchHex) return fromConfig.swatchHex;

  const key = normalizeColorKey(colorId, colorName, colorList);
  return DEFAULT_SWATCH_BY_KEY.get(key) ?? '#CBD5E1';
}

/**
 * Builds deduplicated color options combining requested ready presets,
 * `config.aluminumColors`, and any custom colors already saved in inventory.
 */
export function getMergedColorOptions(
  colorList?: AluminumColor[],
  offcuts?: AluminumOffcut[]
): OffcutColorOption[] {
  const seenKeys = new Set<string>();
  const options: OffcutColorOption[] = [];

  const pushOption = (id: string, name: string, swatchHex: string) => {
    const norm = normalizeColorKey(id, name, colorList);
    if (!norm || seenKeys.has(norm)) return;
    seenKeys.add(norm);
    options.push({
      id,
      name: collapseSpaces(name),
      swatchHex,
      normalizedKey: norm,
    });
  };

  for (const preset of COMMON_OFFCUT_COLOR_PRESETS) {
    const matchingCfg = colorList?.find(
      (c) => normalizeColorKey(c.id, c.name, colorList) === preset.id
    );
    pushOption(
      matchingCfg?.id ?? preset.id,
      matchingCfg?.name ?? preset.name,
      matchingCfg?.swatchHex ?? preset.swatchHex
    );
  }

  for (const cfg of colorList ?? []) {
    pushOption(cfg.id, cfg.name, cfg.swatchHex ?? '#CBD5E1');
  }

  for (const o of offcuts ?? []) {
    const label = resolveColorLabel(o.colorId, o.colorName, colorList);
    if (!label) continue;
    const id = o.colorId?.trim() || `custom:${label}`;
    pushOption(id, label, resolveColorSwatch(id, label, colorList));
  }

  return options;
}

/**
 * Builds deduplicated aluminum type options combining `config.aluminumTypes`,
 * common series (`مدار`, `مسالكو`), and any custom types already saved in inventory.
 */
export function getMergedTypeOptions(
  configTypes?: string[],
  offcuts?: AluminumOffcut[]
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushType = (raw?: string | null) => {
    const clean = collapseSpaces(raw ?? '');
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };

  for (const t of configTypes ?? []) pushType(t);
  for (const o of offcuts ?? []) pushType(o.aluminumType);

  return result;
}

export function convertLengthToCm(value: number, unit: OffcutUnit): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return unit === 'mm' ? round2(value / 10) : round2(value);
}

export function convertLengthFromCm(cm: number, unit: OffcutUnit): number {
  if (!Number.isFinite(cm) || cm <= 0) return 0;
  return unit === 'mm' ? round2(cm * 10) : round2(cm);
}

export function formatOffcutLength(cm: number, unit: OffcutUnit): string {
  const val = convertLengthFromCm(cm, unit);
  const formatted = Number.isInteger(val) ? String(val) : String(round2(val));
  return `${formatted} ${unit === 'mm' ? 'ملم' : 'سم'}`;
}

export interface UsedOffcutBar {
  instanceId: string;
  offcutId: string;
  profile: ProfileKey;
  aluminumType?: string;
  colorId: string;
  colorName?: string;
  originalLength: number; // cm
  note?: string;
  cuts: PackedCut[];
  usedLength: number; // cm
  kerfLoss: number; // cm
  remainingLength: number; // cm
  reusableOffcut: number; // >= minReusableOffcut ? remainingLength : 0
  actualWaste: number; // 0 < remainingLength < minReusableOffcut ? remainingLength : 0
  utilizationPct: number; // 0..100
}

export interface ProfileOffcutCuttingPlan {
  profile: ProfileKey;
  label: string;
  barLength: number;
  usedOffcuts: UsedOffcutBar[];
  newBarsPlan: CuttingPlanResult;
  baselinePlan: CuttingPlanResult;
  offcutCutsCount: number;
  newCutsCount: number;
  newBarsNeeded: number;
  baselineBarsNeeded: number;
  newBarsSavedByOffcuts: number;
  totalUsedFromOffcutsCm: number;
  totalReusableFromOffcutsCm: number;
  totalWasteFromOffcutsCm: number;
  totalReusableAllCm: number;
  totalWasteAllCm: number;
}

export interface ProjectOffcutPlanSummary {
  profiles: ProfileOffcutCuttingPlan[];
  totalUsedOffcutPieces: number;
  totalOffcutCutsCount: number;
  totalNewBarsNeeded: number;
  totalBaselineBarsNeeded: number;
  totalNewBarsSavedByOffcuts: number;
  totalReusableRemainingCm: number;
  totalActualWasteCm: number;
  totalMatchingOffcutsAvailable: number;
}

interface OffcutInstance {
  instanceId: string;
  offcutId: string;
  profile: ProfileKey;
  aluminumType: string;
  colorId: string;
  colorName: string;
  originalLength: number;
  effCapacity: number; // scaled (length + kerf)
  remEff: number; // scaled remaining effective length
  note?: string;
  cuts: CutRequest[];
}

export interface ProjectCutDefaults {
  aluminumType?: string;
  colorId?: string;
  colorName?: string;
  colorList?: AluminumColor[];
}

/**
 * Extracts raw 1D cut requests per profile directly from a ProjectSummary,
 * attaching each cut's resolved (aluminumType, colorId, colorName) from the
 * piece override or falling back to project defaults.
 */
export function extractProfileCutRequests(
  summary: ProjectSummary,
  defaults?: ProjectCutDefaults
): Record<ProfileKey, CutRequest[]> {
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

  const defType = collapseSpaces(defaults?.aluminumType ?? '');
  const defColorId = collapseSpaces(defaults?.colorId ?? '');
  const defColorName = resolveColorLabel(
    defColorId,
    defaults?.colorName,
    defaults?.colorList
  );

  for (const pc of summary.pieceCalcs) {
    const qty = Math.max(1, Math.round(pc.piece.qty || 1));
    const pieceType = collapseSpaces(pc.piece.aluminumType ?? '') || defType;
    const hasPieceColorOverride = Boolean(
      collapseSpaces(pc.piece.aluminumColorId ?? '') ||
        collapseSpaces(pc.piece.aluminumColorName ?? '')
    );
    const pieceColorId = hasPieceColorOverride
      ? collapseSpaces(pc.piece.aluminumColorId ?? '') ||
        `custom:${collapseSpaces(pc.piece.aluminumColorName ?? '')}`
      : defColorId;
    const pieceColorName = hasPieceColorOverride
      ? resolveColorLabel(
          pc.piece.aluminumColorId,
          pc.piece.aluminumColorName,
          defaults?.colorList
        )
      : defColorName;

    for (const cut of pc.profileCuts) {
      const totalCuts = cut.countPerPiece * qty;
      for (let i = 0; i < totalCuts; i++) {
        profileRequests[cut.profile].push({
          id: `${pc.piece.id}_${cut.profile}_${cut.length}_${i}`,
          length: cut.length,
          label: cut.note,
          pieceLabel: pc.piece.label,
          aluminumType: pieceType,
          colorId: pieceColorId,
          colorName: pieceColorName,
          baseDimension: cut.baseDimension,
          hajibAdded: cut.hajibAdded,
          effectiveDimension: cut.effectiveDimension,
          cutDetail: cut.cutDetail,
        });
      }
    }
  }

  return profileRequests;
}

export interface MatchOptions {
  aluminumType?: string;
  colorName?: string;
  colorList?: AluminumColor[];
}

/**
 * Strict matching rule:
 * 1. Exact `profile` match (`janb`, `suflia`, etc.).
 * 2. Positive `lengthCm` and `qty >= 1`.
 * 3. Exact normalized `color` match (e.g. `شامبيه` NEVER matches `جوزي` or empty color).
 * 4. When `options.aluminumType` is provided, exact normalized `aluminumType` match
 *    (e.g. `مدار` NEVER matches `مسالكو` or untyped `''`).
 */
export function doesOffcutMatch(
  offcut: Pick<
    AluminumOffcut,
    'profile' | 'aluminumType' | 'colorId' | 'colorName' | 'lengthCm' | 'qty'
  >,
  profile: ProfileKey,
  requestedColorId: string,
  options?: MatchOptions
): boolean {
  if (offcut.profile !== profile) return false;
  if (!Number.isFinite(offcut.lengthCm) || offcut.lengthCm <= 0) return false;
  if (!Number.isFinite(offcut.qty) || offcut.qty <= 0) return false;

  const offcutColorKey = normalizeColorKey(
    offcut.colorId,
    offcut.colorName,
    options?.colorList
  );
  const reqColorKey = normalizeColorKey(
    requestedColorId,
    options?.colorName,
    options?.colorList
  );
  if (offcutColorKey !== reqColorKey) return false;

  if (options && options.aluminumType !== undefined) {
    const offcutTypeKey = normalizeTypeKey(offcut.aluminumType);
    const reqTypeKey = normalizeTypeKey(options.aluminumType);
    if (offcutTypeKey !== reqTypeKey) return false;
  }

  return true;
}

/**
 * Strict sanitizer ensuring only real, valid inventory offcuts are ever read
 * or consumed by the cutting engine and UI.
 */
export function sanitizeOffcuts(raw: unknown): AluminumOffcut[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const valid: AluminumOffcut[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Partial<AluminumOffcut>;
    if (typeof o.id !== 'string' || !o.id.trim()) continue;
    if (!PROFILE_KEYS.includes(o.profile as ProfileKey)) continue;
    const lengthCm = Number(o.lengthCm);
    const qty = Math.floor(Number(o.qty));
    if (!Number.isFinite(lengthCm) || lengthCm <= 0) continue;
    if (!Number.isFinite(qty) || qty < 1) continue;
    valid.push({
      id: o.id,
      profile: o.profile as ProfileKey,
      aluminumType:
        typeof o.aluminumType === 'string' ? collapseSpaces(o.aluminumType) : '',
      colorId: typeof o.colorId === 'string' ? o.colorId.trim() : '',
      colorName:
        typeof o.colorName === 'string' ? collapseSpaces(o.colorName) : '',
      lengthCm: round2(lengthCm),
      qty,
      note: typeof o.note === 'string' ? o.note : '',
      createdAt:
        typeof o.createdAt === 'string' && o.createdAt
          ? o.createdAt
          : new Date().toISOString(),
      updatedAt:
        typeof o.updatedAt === 'string' && o.updatedAt
          ? o.updatedAt
          : new Date().toISOString(),
    });
  }
  return valid;
}

/**
 * Best-Fit Offcut Consumption + Exact Cutting-Stock Optimization for remaining cuts.
 *
 * Strictly requires BOTH exact `aluminumType` AND exact `color` match between
 * each `CutRequest` and any candidate workshop offcut.
 * Example: `(مدار - شامبيه)` NEVER consumes `(مدار - جوزي)` or `(مسالكو - شامبيه)`.
 */
export function optimizeProfileWithOffcuts(params: {
  requests: CutRequest[];
  profile: ProfileKey;
  colorId: string;
  aluminumType?: string;
  colorName?: string;
  colorList?: AluminumColor[];
  offcuts: AluminumOffcut[];
  barLength: number;
  kerf: number;
  minReusableOffcut: number;
  useOffcutsFirst: boolean;
  baselinePlan?: CuttingPlanResult;
}): ProfileOffcutCuttingPlan {
  const {
    requests,
    profile,
    colorId,
    aluminumType,
    colorName,
    colorList,
    offcuts,
    barLength,
    kerf,
    minReusableOffcut,
    useOffcutsFirst,
  } = params;

  const safeBarLength = Math.max(10, barLength);
  const safeKerf = Math.max(0, kerf);
  const safeMinOffcut = Math.max(0, minReusableOffcut);
  const validOffcuts = sanitizeOffcuts(offcuts);

  const baselinePlan =
    params.baselinePlan ??
    optimizeCuttingStock(requests, safeBarLength, safeKerf, safeMinOffcut);

  if (!useOffcutsFirst || requests.length === 0 || validOffcuts.length === 0) {
    return {
      profile,
      label: PROFILE_LABELS[profile],
      barLength: safeBarLength,
      usedOffcuts: [],
      newBarsPlan: baselinePlan,
      baselinePlan,
      offcutCutsCount: 0,
      newCutsCount: requests.length,
      newBarsNeeded: baselinePlan.totalBars,
      baselineBarsNeeded: baselinePlan.totalBars,
      newBarsSavedByOffcuts: 0,
      totalUsedFromOffcutsCm: 0,
      totalReusableFromOffcutsCm: 0,
      totalWasteFromOffcutsCm: 0,
      totalReusableAllCm: baselinePlan.totalReusableOffcut,
      totalWasteAllCm: baselinePlan.totalActualWaste,
    };
  }

  // Resolve the exact (type, color) for each cut request
  const resolveReqSpec = (req: CutRequest) => {
    const reqType =
      req.aluminumType !== undefined ? req.aluminumType : aluminumType;
    const reqColorId = req.colorId !== undefined ? req.colorId : colorId;
    const reqColorName =
      req.colorName !== undefined ? req.colorName : colorName;
    return {
      reqType,
      reqColorId,
      reqColorName,
    };
  };

  // Build candidate instances strictly matching profile and ANY active request (type + color)
  const instances: OffcutInstance[] = [];
  for (const offcut of validOffcuts) {
    if (offcut.profile !== profile) continue;
    const matchesAnyReq = requests.some((req) => {
      const spec = resolveReqSpec(req);
      return doesOffcutMatch(offcut, profile, spec.reqColorId, {
        aluminumType: spec.reqType,
        colorName: spec.reqColorName,
        colorList,
      });
    });
    if (!matchesAnyReq) continue;

    const count = Math.floor(offcut.qty);
    const effCap = toScaled(offcut.lengthCm + safeKerf);
    const resolvedName = resolveColorLabel(
      offcut.colorId,
      offcut.colorName,
      colorList
    );
    for (let i = 0; i < count; i++) {
      instances.push({
        instanceId: `${offcut.id}__${i}`,
        offcutId: offcut.id,
        profile: offcut.profile,
        aluminumType: collapseSpaces(offcut.aluminumType ?? ''),
        colorId: offcut.colorId ?? '',
        colorName: resolvedName,
        originalLength: round2(offcut.lengthCm),
        effCapacity: effCap,
        remEff: effCap,
        note: offcut.note,
        cuts: [],
      });
    }
  }

  if (instances.length === 0) {
    return {
      profile,
      label: PROFILE_LABELS[profile],
      barLength: safeBarLength,
      usedOffcuts: [],
      newBarsPlan: baselinePlan,
      baselinePlan,
      offcutCutsCount: 0,
      newCutsCount: requests.length,
      newBarsNeeded: baselinePlan.totalBars,
      baselineBarsNeeded: baselinePlan.totalBars,
      newBarsSavedByOffcuts: 0,
      totalUsedFromOffcutsCm: 0,
      totalReusableFromOffcutsCm: 0,
      totalWasteFromOffcutsCm: 0,
      totalReusableAllCm: baselinePlan.totalReusableOffcut,
      totalWasteAllCm: baselinePlan.totalActualWaste,
    };
  }

  // Separate valid cuts and oversized cuts (never silently drop oversized cuts)
  const sortedValid: CutRequest[] = [];
  const remainingForNewBars: CutRequest[] = [];

  for (const req of requests) {
    if (!Number.isFinite(req.length) || req.length <= 0) continue;
    if (req.length > safeBarLength + 1e-6) {
      remainingForNewBars.push(req);
    } else {
      sortedValid.push(req);
    }
  }

  // Sort cuts largest-first so big cuts get priority on matching offcuts
  sortedValid.sort((a, b) => b.length - a.length);

  let offcutCutsCount = 0;

  for (const req of sortedValid) {
    const spec = resolveReqSpec(req);
    const effLen = toScaled(req.length + safeKerf);
    let bestIdx = -1;
    let bestRemAfter = Number.POSITIVE_INFINITY;
    let bestIsOpened = false;

    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      // Strict per-cut check: BOTH aluminumType AND color must match exactly!
      if (
        !doesOffcutMatch(
          {
            profile: inst.profile,
            aluminumType: inst.aluminumType,
            colorId: inst.colorId,
            colorName: inst.colorName,
            lengthCm: inst.originalLength,
            qty: 1,
          },
          profile,
          spec.reqColorId,
          {
            aluminumType: spec.reqType,
            colorName: spec.reqColorName,
            colorList,
          }
        )
      ) {
        continue;
      }

      const remAfter = inst.remEff - effLen;
      if (remAfter < 0) continue;
      const isOpened = inst.cuts.length > 0;
      if (
        remAfter < bestRemAfter ||
        (remAfter === bestRemAfter && isOpened && !bestIsOpened)
      ) {
        bestRemAfter = remAfter;
        bestIdx = i;
        bestIsOpened = isOpened;
      }
    }

    if (bestIdx >= 0) {
      instances[bestIdx].cuts.push(req);
      instances[bestIdx].remEff -= effLen;
      offcutCutsCount++;
    } else {
      remainingForNewBars.push(req);
    }
  }

  // Build detailed UsedOffcutBar list (only instances actually cut)
  const usedOffcuts: UsedOffcutBar[] = [];
  let totalUsedFromOffcutsCm = 0;
  let totalReusableFromOffcutsCm = 0;
  let totalWasteFromOffcutsCm = 0;

  for (const inst of instances) {
    if (inst.cuts.length === 0) continue;
    const sortedCuts = [...inst.cuts].sort((a, b) => b.length - a.length);
    const usedLength = round2(sortedCuts.reduce((s, c) => s + c.length, 0));
    const minKerf = Math.max(0, sortedCuts.length - 1) * safeKerf;
    const rawSpaceAfterCuts = Math.max(0, inst.originalLength - usedLength - minKerf);
    const extraCutKerf = rawSpaceAfterCuts > safeKerf ? safeKerf : rawSpaceAfterCuts;
    const kerfLoss = round2(minKerf + extraCutKerf);
    const remainingLength = round2(
      Math.max(0, inst.originalLength - usedLength - kerfLoss)
    );
    const reusableOffcut =
      remainingLength >= safeMinOffcut ? remainingLength : 0;
    const actualWaste =
      remainingLength > 0 && remainingLength < safeMinOffcut ? remainingLength : 0;
    const utilizationPct =
      inst.originalLength > 0
        ? Number(Math.min(100, (usedLength / inst.originalLength) * 100).toFixed(1))
        : 0;

    totalUsedFromOffcutsCm += usedLength;
    totalReusableFromOffcutsCm += reusableOffcut;
    totalWasteFromOffcutsCm += actualWaste;

    usedOffcuts.push({
      instanceId: inst.instanceId,
      offcutId: inst.offcutId,
      profile: inst.profile,
      aluminumType: inst.aluminumType,
      colorId: inst.colorId,
      colorName: inst.colorName,
      originalLength: inst.originalLength,
      note: inst.note,
      cuts: sortedCuts.map((c) => ({
        id: c.id,
        length: round2(c.length),
        label: c.label,
        pieceLabel: c.pieceLabel,
        aluminumType: c.aluminumType,
        colorId: c.colorId,
        colorName: c.colorName,
        baseDimension: c.baseDimension,
        hajibAdded: c.hajibAdded,
        effectiveDimension: c.effectiveDimension,
        cutDetail: c.cutDetail,
      })),
      usedLength,
      kerfLoss,
      remainingLength,
      reusableOffcut,
      actualWaste,
      utilizationPct,
    });
  }

  // Sort used offcuts shortest-first for clean workshop reading
  usedOffcuts.sort((a, b) => a.originalLength - b.originalLength);

  // Optimize only the remaining cuts from brand-new full bars
  const newBarsPlan =
    offcutCutsCount === 0
      ? baselinePlan
      : optimizeCuttingStock(
          remainingForNewBars,
          safeBarLength,
          safeKerf,
          safeMinOffcut
        );

  const newBarsSavedByOffcuts = Math.max(
    0,
    baselinePlan.totalBars - newBarsPlan.totalBars
  );

  return {
    profile,
    label: PROFILE_LABELS[profile],
    barLength: safeBarLength,
    usedOffcuts,
    newBarsPlan,
    baselinePlan,
    offcutCutsCount,
    newCutsCount: remainingForNewBars.length,
    newBarsNeeded: newBarsPlan.totalBars,
    baselineBarsNeeded: baselinePlan.totalBars,
    newBarsSavedByOffcuts,
    totalUsedFromOffcutsCm: round2(totalUsedFromOffcutsCm),
    totalReusableFromOffcutsCm: round2(totalReusableFromOffcutsCm),
    totalWasteFromOffcutsCm: round2(totalWasteFromOffcutsCm),
    totalReusableAllCm: round2(
      totalReusableFromOffcutsCm + newBarsPlan.totalReusableOffcut
    ),
    totalWasteAllCm: round2(
      totalWasteFromOffcutsCm + newBarsPlan.totalActualWaste
    ),
  };
}

/**
 * Computes offcut-aware cutting plans across all active aluminum profiles of a project,
 * enforcing strict `(aluminumType + color)` matching for every piece/cut.
 */
export function computeProjectOffcutPlans(
  project: Project,
  summary: ProjectSummary,
  config: AppConfig,
  offcuts: AluminumOffcut[],
  useOffcutsFirst: boolean
): ProjectOffcutPlanSummary {
  const projectType = collapseSpaces(project.aluminumType ?? '');
  const colorId = collapseSpaces(project.aluminumColorId ?? '');
  const colorList = config.aluminumColors;
  const projectColorName = resolveColorLabel(colorId, undefined, colorList);

  const requestsByProfile = extractProfileCutRequests(summary, {
    aluminumType: projectType,
    colorId,
    colorName: projectColorName,
    colorList,
  });

  const validOffcuts = sanitizeOffcuts(offcuts);
  const effectiveUseOffcuts = useOffcutsFirst && validOffcuts.length > 0;

  const profiles: ProfileOffcutCuttingPlan[] = PROFILE_KEYS.map((key) => {
    const existingSummary = summary.profileSummaries.find((p) => p.profile === key);
    const barLength =
      existingSummary?.barLength ??
      (key === 'suflia' ? config.cutting.sillLength : config.cutting.barLength);
    return optimizeProfileWithOffcuts({
      requests: requestsByProfile[key],
      profile: key,
      aluminumType: projectType,
      colorId,
      colorName: projectColorName,
      colorList,
      offcuts: validOffcuts,
      barLength,
      kerf: config.cutting.kerf,
      minReusableOffcut: config.cutting.minReusableOffcut,
      useOffcutsFirst: effectiveUseOffcuts,
      baselinePlan: existingSummary?.cuttingPlan,
    });
  });

  const totalUsedOffcutPieces =
    validOffcuts.length === 0
      ? 0
      : profiles.reduce((s, p) => s + p.usedOffcuts.length, 0);
  const totalOffcutCutsCount =
    validOffcuts.length === 0
      ? 0
      : profiles.reduce((s, p) => s + p.offcutCutsCount, 0);
  const totalNewBarsNeeded = profiles.reduce((s, p) => s + p.newBarsNeeded, 0);
  const totalBaselineBarsNeeded = profiles.reduce(
    (s, p) => s + p.baselineBarsNeeded,
    0
  );
  const totalNewBarsSavedByOffcuts =
    validOffcuts.length === 0
      ? 0
      : Math.max(0, totalBaselineBarsNeeded - totalNewBarsNeeded);
  const totalReusableRemainingCm = round2(
    profiles.reduce((s, p) => s + p.totalReusableAllCm, 0) +
      summary.fiberCuttingPlan.totalReusableOffcut
  );
  const totalActualWasteCm = round2(
    profiles.reduce((s, p) => s + p.totalWasteAllCm, 0) +
      summary.fiberCuttingPlan.totalActualWaste
  );

  // Collect all active (typeKey, colorKey) specs used by pieces in this project (or default project spec)
  const activeSpecs: Array<{ typeKey: string; colorKey: string }> = [];
  const seenSpec = new Set<string>();
  const addSpec = (t?: string, cId?: string, cName?: string) => {
    const tk = normalizeTypeKey(t);
    const ck = normalizeColorKey(cId, cName, colorList);
    const sig = `${tk}||${ck}`;
    if (!seenSpec.has(sig)) {
      seenSpec.add(sig);
      activeSpecs.push({ typeKey: tk, colorKey: ck });
    }
  };

  if (summary.pieceCalcs.length === 0) {
    addSpec(projectType, colorId, projectColorName);
  } else {
    for (const pc of summary.pieceCalcs) {
      const pieceType = collapseSpaces(pc.piece.aluminumType ?? '') || projectType;
      const hasPieceColor = Boolean(
        collapseSpaces(pc.piece.aluminumColorId ?? '') ||
          collapseSpaces(pc.piece.aluminumColorName ?? '')
      );
      const pColorId = hasPieceColor
        ? collapseSpaces(pc.piece.aluminumColorId ?? '')
        : colorId;
      const pColorName = hasPieceColor
        ? pc.piece.aluminumColorName
        : projectColorName;
      addSpec(pieceType, pColorId, pColorName);
    }
  }

  const totalMatchingOffcutsAvailable = validOffcuts
    .filter((o) => {
      if (o.qty <= 0) return false;
      const oTypeKey = normalizeTypeKey(o.aluminumType);
      const oColorKey = normalizeColorKey(o.colorId, o.colorName, colorList);
      return activeSpecs.some(
        (sp) => sp.typeKey === oTypeKey && sp.colorKey === oColorKey
      );
    })
    .reduce((s, o) => s + Math.floor(o.qty), 0);

  return {
    profiles,
    totalUsedOffcutPieces,
    totalOffcutCutsCount,
    totalNewBarsNeeded,
    totalBaselineBarsNeeded,
    totalNewBarsSavedByOffcuts,
    totalReusableRemainingCm,
    totalActualWasteCm,
    totalMatchingOffcutsAvailable,
  };
}

export interface ApplyCuttingResult {
  nextOffcuts: AluminumOffcut[];
  deletedOffcutIds: string[];
  consumedInstancesCount: number;
  returnedShortenedCount: number;
  addedFromNewBarsCount: number;
}

export interface SendLeftoversResult {
  nextOffcuts: AluminumOffcut[];
  addedShortenedCount: number;
  addedFromNewBarsCount: number;
  totalAddedCount: number;
}

function upsertOffcutRecord(
  working: Map<string, AluminumOffcut>,
  profile: ProfileKey,
  aluminumType: string,
  offcutColorId: string,
  offcutColorName: string,
  lengthCm: number,
  note: string,
  idFactory: (prefix: string) => string,
  nowIso: string,
  colorList?: AluminumColor[]
): void {
  const cleanLen = round2(lengthCm);
  const cleanType = collapseSpaces(aluminumType ?? '');
  const cleanColorId = (offcutColorId ?? '').trim();
  const cleanColorName = collapseSpaces(offcutColorName ?? '');
  const cleanNote = note.trim();

  const targetTypeKey = normalizeTypeKey(cleanType);
  const targetColorKey = normalizeColorKey(cleanColorId, cleanColorName, colorList);

  // Merge strictly if (profile, aluminumType, color, lengthCm, note) ALL match identically
  for (const existing of working.values()) {
    if (
      existing.profile === profile &&
      normalizeTypeKey(existing.aluminumType) === targetTypeKey &&
      normalizeColorKey(existing.colorId, existing.colorName, colorList) ===
        targetColorKey &&
      Math.abs(existing.lengthCm - cleanLen) < 0.05 &&
      (existing.note ?? '').trim() === cleanNote
    ) {
      existing.qty += 1;
      existing.updatedAt = nowIso;
      return;
    }
  }

  const newId = idFactory('offcut');
  working.set(newId, {
    id: newId,
    profile,
    aluminumType: cleanType,
    colorId: cleanColorId,
    colorName: cleanColorName,
    lengthCm: cleanLen,
    qty: 1,
    note: cleanNote,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

/**
 * Deducts consumed inventory offcuts for an approved cutting plan (deletes record when qty reaches 0).
 *
 * IMPORTANT: By default, NO leftovers (from new bars or shortened offcuts) are automatically
 * added to inventory. Leftovers are only saved if the user explicitly triggers
 * `sendLeftoversToOffcuts` via the manual button or passes explicit opt-in flags.
 */
export function applyCuttingPlanToOffcuts(params: {
  currentOffcuts: AluminumOffcut[];
  planSummary: ProjectOffcutPlanSummary;
  colorId: string;
  aluminumType?: string;
  colorName?: string;
  colorList?: AluminumColor[];
  projectName: string;
  minReusableOffcut: number;
  /** Defaults to false — never auto-add remainders from consumed offcuts */
  includeShortenedOffcutLeftovers?: boolean;
  /** Defaults to false — never auto-add remainders from brand-new full bars */
  includeNewBarLeftovers?: boolean;
  idFactory?: (prefix: string) => string;
  nowIso?: string;
}): ApplyCuttingResult {
  const {
    currentOffcuts,
    planSummary,
    colorId,
    aluminumType = '',
    colorName = '',
    colorList,
    projectName,
    minReusableOffcut,
    includeShortenedOffcutLeftovers = false,
    includeNewBarLeftovers = false,
    idFactory = (prefix) =>
      `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    nowIso = new Date().toISOString(),
  } = params;

  const working = new Map<string, AluminumOffcut>();
  for (const o of sanitizeOffcuts(currentOffcuts)) {
    working.set(o.id, { ...o });
  }

  const deletedOffcutIds: string[] = [];
  let consumedInstancesCount = 0;
  let returnedShortenedCount = 0;
  let addedFromNewBarsCount = 0;

  for (const profPlan of planSummary.profiles) {
    // 1. Deduct consumed inventory offcuts ONLY
    for (const used of profPlan.usedOffcuts) {
      const existing = working.get(used.offcutId);
      if (!existing) continue;
      consumedInstancesCount++;
      const sourceNote = used.note ?? existing.note ?? '';
      const sourceType = used.aluminumType ?? existing.aluminumType ?? '';
      const sourceColorName = used.colorName ?? existing.colorName ?? '';
      existing.qty = Math.floor(existing.qty) - 1;
      existing.updatedAt = nowIso;
      if (existing.qty <= 0) {
        working.delete(used.offcutId);
        deletedOffcutIds.push(used.offcutId);
      }

      if (
        includeShortenedOffcutLeftovers &&
        used.remainingLength >= minReusableOffcut &&
        used.remainingLength > 0
      ) {
        upsertOffcutRecord(
          working,
          used.profile,
          sourceType,
          used.colorId,
          sourceColorName,
          used.remainingLength,
          sourceNote,
          idFactory,
          nowIso,
          colorList
        );
        returnedShortenedCount++;
      }
    }

    // 2. Only add brand-new bar leftovers when explicitly opted in by user action
    if (includeNewBarLeftovers) {
      const newBarNote = projectName.trim()
        ? `متبقي من قص: ${projectName.trim()}`
        : 'متبقي من قص جديد';
      for (const bar of profPlan.newBarsPlan.bars) {
        if (bar.reusableOffcut >= minReusableOffcut && bar.reusableOffcut > 0) {
          const barType =
            collapseSpaces(bar.cuts[0]?.aluminumType ?? '') || aluminumType;
          const barColorId =
            collapseSpaces(bar.cuts[0]?.colorId ?? '') || colorId;
          const barColorName =
            collapseSpaces(bar.cuts[0]?.colorName ?? '') ||
            resolveColorLabel(barColorId, colorName, colorList);
          upsertOffcutRecord(
            working,
            profPlan.profile,
            barType,
            barColorId,
            barColorName,
            bar.reusableOffcut,
            newBarNote,
            idFactory,
            nowIso,
            colorList
          );
          addedFromNewBarsCount++;
        }
      }
    }
  }

  return {
    nextOffcuts: sortOffcuts(Array.from(working.values())),
    deletedOffcutIds,
    consumedInstancesCount,
    returnedShortenedCount,
    addedFromNewBarsCount,
  };
}

/**
 * Explicit manual action triggered ONLY when the user clicks
 * "إرسال هذه البواقي إلى المخزون" and confirms.
 * Never called automatically during cutting calculations.
 */
export function sendLeftoversToOffcuts(params: {
  currentOffcuts: AluminumOffcut[];
  planSummary: ProjectOffcutPlanSummary;
  colorId: string;
  aluminumType?: string;
  colorName?: string;
  colorList?: AluminumColor[];
  projectName: string;
  minReusableOffcut: number;
  includeShortenedOffcutLeftovers?: boolean;
  includeNewBarLeftovers?: boolean;
  idFactory?: (prefix: string) => string;
  nowIso?: string;
}): SendLeftoversResult {
  const {
    currentOffcuts,
    planSummary,
    colorId,
    aluminumType = '',
    colorName = '',
    colorList,
    projectName,
    minReusableOffcut,
    includeShortenedOffcutLeftovers = true,
    includeNewBarLeftovers = true,
    idFactory = (prefix) =>
      `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    nowIso = new Date().toISOString(),
  } = params;

  const working = new Map<string, AluminumOffcut>();
  for (const o of sanitizeOffcuts(currentOffcuts)) {
    working.set(o.id, { ...o });
  }

  let addedShortenedCount = 0;
  let addedFromNewBarsCount = 0;

  const newBarNote = projectName.trim()
    ? `متبقي من قص: ${projectName.trim()}`
    : 'متبقي من قص جديد';

  for (const profPlan of planSummary.profiles) {
    if (includeShortenedOffcutLeftovers) {
      for (const used of profPlan.usedOffcuts) {
        if (used.remainingLength >= minReusableOffcut && used.remainingLength > 0) {
          upsertOffcutRecord(
            working,
            used.profile,
            used.aluminumType ?? aluminumType,
            used.colorId,
            used.colorName ??
              resolveColorLabel(used.colorId, colorName, colorList),
            used.remainingLength,
            used.note ?? '',
            idFactory,
            nowIso,
            colorList
          );
          addedShortenedCount++;
        }
      }
    }

    if (includeNewBarLeftovers) {
      for (const bar of profPlan.newBarsPlan.bars) {
        if (bar.reusableOffcut >= minReusableOffcut && bar.reusableOffcut > 0) {
          const barType =
            collapseSpaces(bar.cuts[0]?.aluminumType ?? '') || aluminumType;
          const barColorId =
            collapseSpaces(bar.cuts[0]?.colorId ?? '') || colorId;
          const barColorName =
            collapseSpaces(bar.cuts[0]?.colorName ?? '') ||
            resolveColorLabel(barColorId, colorName, colorList);
          upsertOffcutRecord(
            working,
            profPlan.profile,
            barType,
            barColorId,
            barColorName,
            bar.reusableOffcut,
            newBarNote,
            idFactory,
            nowIso,
            colorList
          );
          addedFromNewBarsCount++;
        }
      }
    }
  }

  return {
    nextOffcuts: sortOffcuts(Array.from(working.values())),
    addedShortenedCount,
    addedFromNewBarsCount,
    totalAddedCount: addedShortenedCount + addedFromNewBarsCount,
  };
}

/**
 * Sorts offcuts by (aluminumType → colorName/colorId → profile order → ascending lengthCm).
 */
export function sortOffcuts(offcuts: AluminumOffcut[]): AluminumOffcut[] {
  const rank = new Map<ProfileKey, number>(
    PROFILE_KEYS.map((k, idx) => [k, idx])
  );
  return [...offcuts].sort((a, b) => {
    const typeA = collapseSpaces(a.aluminumType ?? '');
    const typeB = collapseSpaces(b.aluminumType ?? '');
    if (typeA !== typeB) {
      if (!typeA) return 1;
      if (!typeB) return -1;
      return typeA.localeCompare(typeB, 'ar');
    }

    const colA = resolveColorLabel(a.colorId, a.colorName);
    const colB = resolveColorLabel(b.colorId, b.colorName);
    if (colA !== colB) {
      if (!colA) return 1;
      if (!colB) return -1;
      return colA.localeCompare(colB, 'ar');
    }

    const ra = rank.get(a.profile) ?? 99;
    const rb = rank.get(b.profile) ?? 99;
    if (ra !== rb) return ra - rb;
    return a.lengthCm - b.lengthCm;
  });
}

export function validateOffcutForm(input: {
  profile: string;
  aluminumType?: string;
  colorValue?: string;
  lengthValue: string;
  qtyValue: string;
  unit: OffcutUnit;
}): string | null {
  if (input.aluminumType !== undefined && !collapseSpaces(input.aluminumType)) {
    return 'يرجى تحديد نوع الألمنيوم / المقطع (مثل: مدار أو مسالكو أو نوع مخصص).';
  }
  if (input.colorValue !== undefined && !collapseSpaces(input.colorValue)) {
    return 'يرجى اختيار لون الفضلة أو كتابة لون مخصص.';
  }
  if (!PROFILE_KEYS.includes(input.profile as ProfileKey)) {
    return 'يرجى اختيار نوع القطعة / السحبة.';
  }
  const len = Number(input.lengthValue);
  if (!Number.isFinite(len) || len <= 0) {
    return `يرجى إدخال طول صحيح أكبر من صفر (${input.unit === 'mm' ? 'ملم' : 'سم'}).`;
  }
  const lenCm = convertLengthToCm(len, input.unit);
  if (lenCm > 1200) {
    return 'طول الفضلة يبدو كبيراً جداً. تأكد من وحدة القياس (سم أو ملم).';
  }
  const qty = Number(input.qtyValue);
  if (!Number.isInteger(qty) || qty < 1) {
    return 'الكمية يجب أن تكون عدداً صحيحاً لا يقل عن 1.';
  }
  return null;
}
