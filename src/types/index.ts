export type PieceCategory = 'window' | 'door' | 'skylight' | 'shed' | 'abajour';
export type SkylightMode = 'moving' | 'fixed';
export type ProfileKey =
  | 'janb'
  | 'suflia'
  | 'maska'
  | 'shinkal'
  | 'mankhal'
  | 'kaab'
  | 'kader'
  | 'darfa'
  | 'barkloz';

export type AccessoryUnit = 'قطعة' | 'م²' | 'متر' | 'لوح' | 'طقم' | 'عبوة';
export type AccessoryTarget =
  | 'all'
  | 'window'
  | 'door'
  | 'skylight'
  | 'shed'
  | 'skylight_shed'
  | 'abajour';

export interface AccessoryConfig {
  id: string;
  name: string;
  price: number;
  unit: AccessoryUnit;
  targetType: AccessoryTarget;
  defaultQty: number;
  enabled: boolean;
  /** Optional formula hint for auto-computed area/length consumables */
  calcMode?: 'fixed_per_piece' | 'glass_area' | 'screen_area' | 'fiber_sheets' | 'brush_perimeter' | 'door_hinges';
}

export interface PieceAccessoryOverride {
  accessoryId: string;
  name?: string;
  price?: number;
  qty?: number;
  enabled?: boolean;
  unit?: AccessoryUnit;
  isCustom?: boolean;
}

export interface DeductionFormulas {
  // Minimum client pricing areas (m²)
  minAreaWindow: number;
  minAreaDoor: number;
  minAreaShed: number;
  minAreaSkylight: number;

  // Window deductions (cm)
  windowHandleDeduction: number; // H - 4
  windowHookDeduction: number; // H - 4
  windowScreenHDeduction: number; // H - 4
  windowBottomDeduction: number; // (W - 20.5) / 2
  windowScreenWAdd: number; // kaab + 12
  windowGlassWAdd: number; // kaab + 1.7
  windowGlassHDeduction: number; // maska - 10.3

  // Door deductions (cm)
  doorLeafWDeduction: number; // W - 3.6
  doorLeafHDeduction: number; // H - 2.5
  doorBottomDeduction: number; // darfaW - 13
  doorFiberWAdd: number; // kaab + 2
  doorFiberHeight: number; // 130
  doorGlassHDeduction1: number; // darfaH - 10.5 (1 kaab)
  doorGlassHDeduction2: number; // darfaH - 79.5 (2 kaabs)
  doorGlassHDeduction3: number; // darfaH - 148.5 (3 kaabs)

  // Skylight deductions (cm)
  skylightLeafDeduction: number; // W - 3.6, H - 3.6
  skylightGlassMovingDeduction: number; // darfa - 11
  skylightFixedBarklozW: number; // W - 3
  skylightFixedBarklozH: number; // H - 6
  skylightFixedGlassW: number; // W - 4.4
  skylightFixedGlassH: number; // H - 3.8

  // Shed deductions (cm)
  shedLeafDeduction: number; // W - 3.6, H - 3.6
  shedFiberDeduction: number; // darfa - 11

  // Abajour deductions (cm)
  abajourCutWidthDeduction: number; // W - 2.5
  abajourHeightAdd: number; // H + 5
  abajourDefaultSlatSize: number; // 4.5
  abajourClientHeightAdd: number; // H + 35
}

export interface AluminumColor {
  id: string;
  name: string;
  pricePerKg: number;
  swatchHex?: string;
}

export interface WeightSystem {
  id: string;
  name: string;
  /** Net weight per cm (kg/cm) for each profile */
  kgPerCm: Record<ProfileKey, number>;
}

export interface CuttingSettings {
  barLength: number; // default 600 cm
  sillLength: number; // 600 or 625 cm
  kerf: number; // default 1 cm
  fiberLength: number; // default 280 cm
  minReusableOffcut: number; // default 50 cm
  /** Use workshop offcut inventory (Best-Fit) before cutting new full bars */
  useOffcutsFirst?: boolean;
  /** Display/input unit for offcut lengths ('cm' | 'mm') */
  offcutUnit?: 'cm' | 'mm';
}

export interface AluminumOffcut {
  id: string;
  profile: ProfileKey;
  /** Profile series / aluminum type (e.g. 'مدار', 'مسالكو', or custom text) */
  aluminumType?: string;
  /** Matches AluminumColor.id or preset id, or 'custom:<label>' / '' if unspecified */
  colorId: string;
  /** Human-readable color label (e.g. 'شامبيه', 'جوزي', or custom color name) */
  colorName?: string;
  /** Always stored internally in cm for consistency with cutting stock */
  lengthCm: number;
  qty: number;
  /** Optional storage location note in the workshop */
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkshopInfo {
  name: string;
  logoDataUrl: string;
  phone: string;
  whatsapp: string;
  address: string;
  invoiceNotes: string;
  showSyp: boolean;
  sypExchangeRate: number;
}

export type GlassUnit = 'cm' | 'mm';
export type GlassRoundingMode =
  | 'exact'
  | 'ceil_0.1'
  | 'ceil_0.5'
  | 'nearest_0.1'
  | 'nearest_0.5';
export type GlassSourceType = 'window' | 'door' | 'skylight' | 'custom';

export interface GlassTypeConfig {
  id: string;
  name: string;
  pricePerM2: number;
  notes?: string;
}

export interface GlassOrderItem {
  id: string;
  sourceType: GlassSourceType;
  linkedPieceId?: string;
  label: string;
  /** Stored internally in cm to stay consistent with project pieces and avoid rounding drift */
  width: number;
  /** Stored internally in cm to stay consistent with project pieces and avoid rounding drift */
  height: number;
  qty: number;
  glassTypeId: string;
  /** Optional manual price override per m² for this specific row */
  priceOverride?: number;
  notes?: string;
}

export interface AppConfig {
  accessories: AccessoryConfig[];
  formulas: DeductionFormulas;
  aluminumTypes: string[];
  aluminumColors: AluminumColor[];
  abajourTypes: string[];
  barWeights6m: Record<ProfileKey, number>;
  weightSystems: WeightSystem[];
  cutting: CuttingSettings;
  workshop: WorkshopInfo;
  glassTypes?: GlassTypeConfig[];
  glassRounding?: GlassRoundingMode;
  glassCurrency?: string;
}

export interface PieceItem {
  id: string;
  label: string;
  category: PieceCategory;
  width: number; // cm
  height: number; // cm
  qty: number;
  pricePerM2: number; // client selling price per m²
  hajibW: number; // حاجب عرض (cm)
  hajibH: number; // حاجب ارتفاع (cm)
  // Door specific
  doorLeavesCount: number; // عدد الدرف (default 2)
  doorKaabCount: 1 | 2 | 3; // عدد الكعوب (1, 2, or 3)
  // Skylight specific
  skylightMode: SkylightMode; // متحرك أو ثابت
  // Abajour specific
  abajourType: string;
  slatSize: number; // default 4.5 cm
  abajourCostPerM2: number; // factory cost per m²
  // Optional per-piece aluminum type & color overrides (fallback to project defaults)
  aluminumType?: string;
  aluminumColorId?: string;
  aluminumColorName?: string;
  // Per-piece accessory overrides
  accessoryOverrides: PieceAccessoryOverride[];
  notes?: string;
}

export interface KitchenItem {
  id: string;
  name: string;
  category: 'upper' | 'lower' | 'unit'; // فوق / تحت / بنود بالعدد
  widthCm: number; // used for upper/lower
  qty: number; // used for unit items
  unitPrice: number; // $/m for upper/lower, $/unit for unit items
  costPrice: number; // estimated workshop cost per meter or per unit
  notes?: string;
}

export interface AccordionItem {
  id: string;
  label: string;
  width: number; // cm
  height: number; // cm
  openings: 1 | 2;
  pricePerM2: number;
  openingPrice: number;
  singleLockPrice: number;
  doubleLockPrice: number;
  costPerM2: number;
  qty: number;
  notes?: string;
}

export interface PaymentRecord {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  method: 'نقدي' | 'حوالة' | 'شيك' | 'أخرى';
  notes: string;
}

export interface MaterialOverride {
  unitPrice?: number;
  qty?: number;
}

export interface Project {
  id: string;
  name: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  createdAt: string;
  updatedAt: string;
  aluminumType: string;
  aluminumColorId: string;
  weightSystemId: string;
  abajourType: string;
  weightPricingMode: 'bars_6m' | 'net_cm'; // how aluminum cost is calculated
  discount: number;
  notes: string;
  pieces: PieceItem[];
  kitchenItems: KitchenItem[];
  accordionItems: AccordionItem[];
  payments: PaymentRecord[];
  /** Optional direct overrides in Tab 5 (Materials & Cost) */
  materialOverrides: Record<string, MaterialOverride>;
  /** Independent glass factory order items & display unit (optional for backward compatibility) */
  glassUnit?: GlassUnit;
  glassItems?: GlassOrderItem[];
  /** Timestamp when cutting plan offcuts were last applied to workshop inventory */
  offcutsAppliedAt?: string | null;
}

export interface AppData {
  version: number;
  config: AppConfig;
  projects: Project[];
  activeProjectId: string | null;
  /** Workshop-wide aluminum offcuts inventory (optional for backward compatibility) */
  offcuts?: AluminumOffcut[];
}

export type MainTabId =
  | 'measurements'
  | 'kitchen'
  | 'workshop'
  | 'glass'
  | 'cutting'
  | 'offcuts'
  | 'materials'
  | 'invoice';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

export interface CloudSyncSettings {
  enabled: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  workspaceKey: string;
  lastSyncedAt: string | null;
}

export type UserRole = 'admin' | 'user';

export interface AuthUser {
  id: string;
  email: string;
  workshopName: string;
  role?: UserRole;
  isActive?: boolean;
  tokenVersion?: number;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  isOnline?: boolean;
  lastSeen?: string | null;
  tokenVersion: number;
  lastSignInAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Duration in days for cached offline login session (null = until manual sign-out) */
export type SessionDurationDays = 7 | 30 | 90 | null;

export interface OfflineSessionRecord {
  version: 1;
  user: AuthUser;
  /** SHA-256 hex fingerprint of user identity + session creation time (never a password or raw token) */
  sessionFingerprint: string;
  /** Server-side token version captured at verification time for force-logout enforcement */
  tokenVersion?: number;
  durationDays: SessionDurationDays;
  createdAt: string;
  lastVerifiedAt: string;
  expiresAt: string | null;
  /** Set true when server rejects/disables account on reconnect while keeping local drafts safe */
  needsReauth?: boolean;
  reauthReason?: string;
}

export type SyncStatus =
  | 'disabled'
  | 'synced'
  | 'syncing'
  | 'offline_pending'
  | 'error';

export interface BackupMeta {
  firstUsedAt: string;
  lastBackupAt: string | null;
  reminderDismissedUntil: string | null;
}

