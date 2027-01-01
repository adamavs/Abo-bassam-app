import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultConfig } from '../config/defaults';
import { mergeOffcutsByTimestamp, type RemoteOffcutRow } from '../storage/syncLogic';
import type { AluminumOffcut, PieceItem, Project } from '../types';
import { calculateProjectSummary } from './calculations';
import {
  applyCuttingPlanToOffcuts,
  computeProjectOffcutPlans,
  convertLengthFromCm,
  convertLengthToCm,
  doesOffcutMatch,
  formatOffcutLength,
  optimizeProfileWithOffcuts,
  sendLeftoversToOffcuts,
  sortOffcuts,
  validateOffcutForm,
  type ProjectOffcutPlanSummary,
} from './offcutsLogic';

function makeOffcut(overrides: Partial<AluminumOffcut> = {}): AluminumOffcut {
  const now = '2027-01-01T10:00:00.000Z';
  return {
    id: overrides.id ?? 'o1',
    profile: overrides.profile ?? 'janb',
    aluminumType: overrides.aluminumType ?? 'مدار',
    colorId: overrides.colorId ?? 'silver',
    colorName: overrides.colorName ?? '',
    lengthCm: overrides.lengthCm ?? 150,
    qty: overrides.qty ?? 1,
    note: overrides.note ?? '',
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
  };
}

test('unit conversion cm <-> mm and formatting', () => {
  assert.equal(convertLengthToCm(185, 'cm'), 185);
  assert.equal(convertLengthToCm(1850, 'mm'), 185);
  assert.equal(convertLengthToCm(1235, 'mm'), 123.5);
  assert.equal(convertLengthFromCm(185, 'cm'), 185);
  assert.equal(convertLengthFromCm(185, 'mm'), 1850);
  assert.equal(formatOffcutLength(120, 'cm'), '120 سم');
  assert.equal(formatOffcutLength(120, 'mm'), '1200 ملم');
});

test('doesOffcutMatch enforces exact profile and color match', () => {
  const o = makeOffcut({ profile: 'janb', colorId: 'silver', lengthCm: 150, qty: 2 });
  assert.equal(doesOffcutMatch(o, 'janb', 'silver'), true);
  assert.equal(doesOffcutMatch(o, 'maska', 'silver'), false);
  assert.equal(doesOffcutMatch(o, 'janb', 'champagne'), false);
  assert.equal(doesOffcutMatch(o, 'janb', ''), false);
  assert.equal(doesOffcutMatch(makeOffcut({ colorId: '' }), 'janb', ''), true);
  assert.equal(doesOffcutMatch(makeOffcut({ qty: 0 }), 'janb', 'silver'), false);
});

test('Best-Fit selects smallest suitable offcut and preserves larger offcut', () => {
  const offcuts: AluminumOffcut[] = [
    makeOffcut({ id: 'big', lengthCm: 250, qty: 1 }),
    makeOffcut({ id: 'small_fit', lengthCm: 110, qty: 1 }),
    makeOffcut({ id: 'too_short', lengthCm: 90, qty: 1 }),
  ];

  const plan = optimizeProfileWithOffcuts({
    requests: [{ id: 'c1', length: 100, label: 'جنب' }],
    profile: 'janb',
    colorId: 'silver',
    offcuts,
    barLength: 600,
    kerf: 1,
    minReusableOffcut: 50,
    useOffcutsFirst: true,
  });

  assert.equal(plan.usedOffcuts.length, 1);
  assert.equal(plan.usedOffcuts[0].offcutId, 'small_fit');
  assert.equal(plan.usedOffcuts[0].originalLength, 110);
  assert.equal(plan.newBarsNeeded, 0);
  assert.equal(plan.newBarsSavedByOffcuts, 1);
  assert.equal(plan.baselineBarsNeeded, 1);
});

test('Kerf math prevents 50+50 from fitting in 100cm when kerf=1, fits 49+49', () => {
  const offcut = makeOffcut({ id: 'o100', lengthCm: 100, qty: 1 });

  const tightFail = optimizeProfileWithOffcuts({
    requests: [
      { id: 'a', length: 50, label: 'A' },
      { id: 'b', length: 50, label: 'B' },
    ],
    profile: 'janb',
    colorId: 'silver',
    offcuts: [offcut],
    barLength: 600,
    kerf: 1,
    minReusableOffcut: 50,
    useOffcutsFirst: true,
  });

  assert.equal(tightFail.offcutCutsCount, 1);
  assert.equal(tightFail.newCutsCount, 1);
  assert.equal(tightFail.newBarsNeeded, 1);

  const exactFit = optimizeProfileWithOffcuts({
    requests: [
      { id: 'a', length: 49, label: 'A' },
      { id: 'b', length: 49, label: 'B' },
    ],
    profile: 'janb',
    colorId: 'silver',
    offcuts: [offcut],
    barLength: 600,
    kerf: 1,
    minReusableOffcut: 50,
    useOffcutsFirst: true,
  });

  assert.equal(exactFit.offcutCutsCount, 2);
  assert.equal(exactFit.newCutsCount, 0);
  assert.equal(exactFit.newBarsNeeded, 0);
  assert.equal(exactFit.usedOffcuts[0].kerfLoss, 2);
  assert.equal(exactFit.usedOffcuts[0].remainingLength, 0);
});

test('useOffcutsFirst=false ignores inventory offcuts', () => {
  const offcuts = [makeOffcut({ id: 'o1', lengthCm: 300, qty: 2 })];
  const plan = optimizeProfileWithOffcuts({
    requests: [{ id: 'c1', length: 120, label: 'جنب' }],
    profile: 'janb',
    colorId: 'silver',
    offcuts,
    barLength: 600,
    kerf: 1,
    minReusableOffcut: 50,
    useOffcutsFirst: false,
  });

  assert.equal(plan.usedOffcuts.length, 0);
  assert.equal(plan.newBarsNeeded, 1);
  assert.equal(plan.newBarsSavedByOffcuts, 0);
});

test('applyCuttingPlanToOffcuts deducts ONLY by default (never auto-adds leftovers), and sendLeftoversToOffcuts adds them manually', () => {
  const offcuts: AluminumOffcut[] = [
    makeOffcut({ id: 'consume_delete', lengthCm: 200, qty: 1, note: 'الرف 1' }),
    makeOffcut({ id: 'consume_dec', lengthCm: 105, qty: 2, note: 'الرف 2' }),
  ];

  const profPlan = optimizeProfileWithOffcuts({
    requests: [
      { id: 'c1', length: 120, label: 'قطعة 1' }, // goes into 200 -> leaves 79 >= 50
      { id: 'c2', length: 100, label: 'قطعة 2' }, // goes into 105 -> leaves 4 < 50 (waste)
      { id: 'c3', length: 400, label: 'قطعة كبيرة' }, // new bar 600 -> leaves 199 >= 50
    ],
    profile: 'janb',
    colorId: 'silver',
    offcuts,
    barLength: 600,
    kerf: 1,
    minReusableOffcut: 50,
    useOffcutsFirst: true,
  });

  const summary: ProjectOffcutPlanSummary = {
    profiles: [profPlan],
    totalUsedOffcutPieces: profPlan.usedOffcuts.length,
    totalOffcutCutsCount: profPlan.offcutCutsCount,
    totalNewBarsNeeded: profPlan.newBarsNeeded,
    totalBaselineBarsNeeded: profPlan.baselineBarsNeeded,
    totalNewBarsSavedByOffcuts: profPlan.newBarsSavedByOffcuts,
    totalReusableRemainingCm: profPlan.totalReusableAllCm,
    totalActualWasteCm: profPlan.totalWasteAllCm,
    totalMatchingOffcutsAvailable: 3,
  };

  let seq = 0;
  // 1. Default behavior: deduct ONLY — ZERO auto-added leftovers!
  const applied = applyCuttingPlanToOffcuts({
    currentOffcuts: offcuts,
    planSummary: summary,
    colorId: 'silver',
    projectName: 'فيلا أحمد',
    minReusableOffcut: 50,
    idFactory: (p) => `${p}_${++seq}`,
    nowIso: '2027-01-01T12:00:00.000Z',
  });

  assert.equal(applied.consumedInstancesCount, 2);
  assert.deepEqual(applied.deletedOffcutIds, ['consume_delete']);
  assert.equal(applied.returnedShortenedCount, 0);
  assert.equal(applied.addedFromNewBarsCount, 0);
  assert.equal(applied.nextOffcuts.length, 1);
  assert.equal(applied.nextOffcuts[0].id, 'consume_dec');
  assert.equal(applied.nextOffcuts[0].qty, 1);

  // 2. Starting from empty inventory: applyCuttingPlanToOffcuts leaves it []!
  const appliedOnEmpty = applyCuttingPlanToOffcuts({
    currentOffcuts: [],
    planSummary: summary,
    colorId: 'silver',
    projectName: 'فيلا أحمد',
    minReusableOffcut: 50,
    idFactory: (p) => `${p}_${++seq}`,
    nowIso: '2027-01-01T12:00:00.000Z',
  });
  assert.deepEqual(appliedOnEmpty.nextOffcuts, []);
  assert.equal(appliedOnEmpty.addedFromNewBarsCount, 0);
  assert.equal(appliedOnEmpty.returnedShortenedCount, 0);

  // 3. Explicit manual action: sendLeftoversToOffcuts adds reusable leftovers on demand
  const manual = sendLeftoversToOffcuts({
    currentOffcuts: applied.nextOffcuts,
    planSummary: summary,
    colorId: 'silver',
    projectName: 'فيلا أحمد',
    minReusableOffcut: 50,
    idFactory: (p) => `${p}_${++seq}`,
    nowIso: '2027-01-01T12:05:00.000Z',
  });
  assert.equal(manual.addedShortenedCount, 1);
  assert.equal(manual.addedFromNewBarsCount, 1);
  assert.equal(manual.totalAddedCount, 2);

  const returned79 = manual.nextOffcuts.find((o) => o.lengthCm === 79);
  assert.ok(returned79);
  assert.equal(returned79.note, 'الرف 1');

  const added199 = manual.nextOffcuts.find((o) => o.lengthCm === 199);
  assert.ok(added199);
  assert.equal(added199.note, 'متبقي من قص: فيلا أحمد');
});

test('validateOffcutForm and sortOffcuts behave accurately', () => {
  assert.ok(
    validateOffcutForm({ profile: 'janb', lengthValue: '0', qtyValue: '1', unit: 'cm' })
  );
  assert.ok(
    validateOffcutForm({ profile: 'janb', lengthValue: '100', qtyValue: '1.5', unit: 'cm' })
  );
  assert.equal(
    validateOffcutForm({ profile: 'janb', lengthValue: '1850', qtyValue: '3', unit: 'mm' }),
    null
  );

  const sorted = sortOffcuts([
    makeOffcut({ id: '1', profile: 'maska', lengthCm: 100 }),
    makeOffcut({ id: '2', profile: 'janb', lengthCm: 200 }),
    makeOffcut({ id: '3', profile: 'janb', lengthCm: 90 }),
  ]);
  assert.deepEqual(
    sorted.map((o) => o.id),
    ['3', '2', '1']
  );
});

test('mergeOffcutsByTimestamp handles upload, pull, LWW, and tombstones', () => {
  const local: AluminumOffcut[] = [
    makeOffcut({
      id: 'local_new',
      lengthCm: 120,
      updatedAt: '2027-01-01T10:00:00.000Z',
    }),
    makeOffcut({
      id: 'shared',
      lengthCm: 140,
      updatedAt: '2027-01-01T12:00:00.000Z',
    }),
    makeOffcut({
      id: 'older_local',
      lengthCm: 100,
      updatedAt: '2027-01-01T08:00:00.000Z',
    }),
    makeOffcut({
      id: 'to_delete',
      lengthCm: 80,
      updatedAt: '2027-01-01T08:00:00.000Z',
    }),
  ];

  const remote: RemoteOffcutRow[] = [
    {
      id: 'shared',
      user_id: 'u1',
      profile_key: 'janb',
      color_id: 'silver',
      length_cm: 135,
      qty: 1,
      note: '',
      payload: makeOffcut({
        id: 'shared',
        lengthCm: 135,
        updatedAt: '2027-01-01T11:00:00.000Z',
      }),
      updated_at: '2027-01-01T11:00:00.000Z',
      deleted: false,
    },
    {
      id: 'older_local',
      user_id: 'u1',
      profile_key: 'janb',
      color_id: 'silver',
      length_cm: 111,
      qty: 2,
      note: 'remote win',
      payload: makeOffcut({
        id: 'older_local',
        lengthCm: 111,
        qty: 2,
        note: 'remote win',
        updatedAt: '2027-01-01T13:00:00.000Z',
      }),
      updated_at: '2027-01-01T13:00:00.000Z',
      deleted: false,
    },
    {
      id: 'remote_only',
      user_id: 'u1',
      profile_key: 'maska',
      color_id: '',
      length_cm: 200,
      qty: 1,
      note: 'shelf',
      payload: null,
      updated_at: '2027-01-01T10:00:00.000Z',
      deleted: false,
    },
    {
      id: 'to_delete',
      user_id: 'u1',
      profile_key: 'janb',
      color_id: 'silver',
      length_cm: 80,
      qty: 1,
      note: '',
      payload: null,
      updated_at: '2027-01-01T09:00:00.000Z',
      deleted: false,
    },
  ];

  const res = mergeOffcutsByTimestamp(local, remote, ['to_delete']);

  assert.deepEqual(res.tombstonesToPush, ['to_delete']);
  assert.deepEqual(
    res.toUpload.map((o) => o.id).sort(),
    ['local_new', 'shared']
  );

  const byId = new Map(res.mergedOffcuts.map((o) => [o.id, o]));
  assert.equal(byId.has('to_delete'), false);
  assert.equal(byId.get('shared')?.lengthCm, 140);
  assert.equal(byId.get('older_local')?.lengthCm, 111);
  assert.equal(byId.get('older_local')?.qty, 2);
  assert.equal(byId.get('remote_only')?.profile, 'maska');
  assert.equal(byId.get('remote_only')?.lengthCm, 200);
});

test('Hajib width and height (150+7=157, 200+10=210) feed directly into cutting plan & Best-Fit offcuts', () => {
  const config = createDefaultConfig();
  const piece: PieceItem = {
    id: 'win_hajib',
    label: 'شباك مع حاجب',
    category: 'window',
    width: 150,
    height: 200,
    qty: 1,
    pricePerM2: 75,
    hajibW: 7,
    hajibH: 10,
    doorLeavesCount: 2,
    doorKaabCount: 1,
    skylightMode: 'moving',
    abajourType: 'مدار',
    slatSize: 4.5,
    abajourCostPerM2: 28,
    accessoryOverrides: [],
  };

  const project: Project = {
    id: 'p1',
    name: 'مشروع حاجب',
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    aluminumType: 'مدار',
    aluminumColorId: 'silver',
    weightSystemId: 'madar_barakat',
    abajourType: 'مدار',
    weightPricingMode: 'bars_6m',
    discount: 0,
    notes: '',
    pieces: [piece],
    kitchenItems: [],
    accordionItems: [],
    payments: [],
    materialOverrides: {},
  };

  const summary = calculateProjectSummary(project, config);
  const pc = summary.pieceCalcs[0];

  assert.equal(pc.baseWidth, 150);
  assert.equal(pc.hajibW, 7);
  assert.equal(pc.effectiveWidth, 157);
  assert.equal(pc.baseHeight, 200);
  assert.equal(pc.hajibH, 10);
  assert.equal(pc.effectiveHeight, 210);

  const sufliaCut = pc.profileCuts.find((c) => c.profile === 'suflia');
  assert.equal(sufliaCut?.length, 157);
  assert.equal(sufliaCut?.cutDetail, '150 + 7 = 157');

  const janbH = pc.profileCuts.find((c) => c.profile === 'janb' && c.axis === 'height');
  assert.equal(janbH?.length, 210);
  assert.equal(janbH?.cutDetail, '200 + 10 = 210');

  // Offcut of 155 MUST NOT match 157 (even though raw width is 150!)
  // Offcut of 157 MUST match 157 exactly!
  const offcuts: AluminumOffcut[] = [
    makeOffcut({ id: 'too_short_155', profile: 'suflia', colorId: 'silver', lengthCm: 155, qty: 1 }),
    makeOffcut({ id: 'exact_157', profile: 'suflia', colorId: 'silver', lengthCm: 157, qty: 1 }),
  ];

  const planSummary = computeProjectOffcutPlans(project, summary, config, offcuts, true);
  const sufliaPlan = planSummary.profiles.find((p) => p.profile === 'suflia');
  assert.ok(sufliaPlan);
  assert.equal(sufliaPlan.usedOffcuts.length, 1);
  assert.equal(sufliaPlan.usedOffcuts[0].offcutId, 'exact_157');
  assert.equal(sufliaPlan.usedOffcuts[0].cuts[0].length, 157);
  assert.equal(sufliaPlan.usedOffcuts[0].cuts[0].cutDetail, '150 + 7 = 157');
  assert.equal(sufliaPlan.newBarsNeeded, 0);
  assert.equal(sufliaPlan.newBarsSavedByOffcuts, 1);
});

test('authoritativeRemote purges stale local offcuts when Supabase returns empty, while preserving offline pending items', () => {
  const stale = makeOffcut({
    id: 'stale_local',
    lengthCm: 180,
    qty: 2,
    updatedAt: '2027-01-01T09:00:00.000Z',
  });
  const offlineAdded = makeOffcut({
    id: 'offline_new',
    lengthCm: 140,
    qty: 1,
    updatedAt: '2027-01-01T11:00:00.000Z',
  });

  // Case 1: Empty Supabase + no pending offline writes -> purge local completely
  const emptyRes = mergeOffcutsByTimestamp([stale], [], [], {
    authoritativeRemote: true,
    pendingUpsertIds: [],
  });
  assert.deepEqual(emptyRes.mergedOffcuts, []);
  assert.deepEqual(emptyRes.toUpload, []);
  assert.equal(emptyRes.clearedLocalBecauseRemoteEmpty, true);

  // Case 2: Empty Supabase + 1 genuine offline addition -> discard stale, keep & upload offlineAdded only
  const pendingRes = mergeOffcutsByTimestamp([stale, offlineAdded], [], [], {
    authoritativeRemote: true,
    pendingUpsertIds: ['offline_new'],
  });
  assert.deepEqual(
    pendingRes.mergedOffcuts.map((o) => o.id),
    ['offline_new']
  );
  assert.deepEqual(
    pendingRes.toUpload.map((o) => o.id),
    ['offline_new']
  );
  assert.equal(pendingRes.clearedLocalBecauseRemoteEmpty, false);

  // Case 3: Remote has 1 active row + local has stale row not on remote -> discard stale, keep remote only
  const remoteRow: RemoteOffcutRow = {
    id: 'remote_ok',
    user_id: 'u1',
    profile_key: 'janb',
    color_id: 'silver',
    length_cm: 120,
    qty: 1,
    note: '',
    payload: makeOffcut({ id: 'remote_ok', lengthCm: 120, qty: 1 }),
    updated_at: '2027-01-01T12:00:00.000Z',
    deleted: false,
  };
  const partialRes = mergeOffcutsByTimestamp([stale], [remoteRow], [], {
    authoritativeRemote: true,
    pendingUpsertIds: [],
  });
  assert.deepEqual(
    partialRes.mergedOffcuts.map((o) => o.id),
    ['remote_ok']
  );
  assert.deepEqual(partialRes.toUpload, []);
});

test('empty or invalid offcuts inventory forces 100% cutting from new bars with zero used offcuts', () => {
  const config = createDefaultConfig();
  const project: Project = {
    id: 'p_empty',
    name: 'مشروع بدون فضلات',
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    aluminumType: 'مدار',
    aluminumColorId: 'silver',
    weightSystemId: 'madar_barakat',
    abajourType: 'مدار',
    weightPricingMode: 'bars_6m',
    discount: 0,
    notes: '',
    pieces: [
      {
        id: 'w1',
        label: 'شباك 1',
        category: 'window',
        width: 150,
        height: 120,
        qty: 2,
        pricePerM2: 75,
        hajibW: 0,
        hajibH: 0,
        doorLeavesCount: 2,
        doorKaabCount: 1,
        skylightMode: 'moving',
        abajourType: 'مدار',
        slatSize: 4.5,
        abajourCostPerM2: 28,
        accessoryOverrides: [],
      },
    ],
    kitchenItems: [],
    accordionItems: [],
    payments: [],
    materialOverrides: {},
  };

  const summary = calculateProjectSummary(project, config);

  const emptyPlan = computeProjectOffcutPlans(project, summary, config, [], true);
  assert.equal(emptyPlan.totalUsedOffcutPieces, 0);
  assert.equal(emptyPlan.totalOffcutCutsCount, 0);
  assert.equal(emptyPlan.totalNewBarsSavedByOffcuts, 0);
  assert.equal(emptyPlan.totalMatchingOffcutsAvailable, 0);
  assert.equal(emptyPlan.totalNewBarsNeeded, emptyPlan.totalBaselineBarsNeeded);
  for (const prof of emptyPlan.profiles) {
    assert.equal(prof.usedOffcuts.length, 0);
    assert.equal(prof.offcutCutsCount, 0);
    assert.equal(prof.newBarsSavedByOffcuts, 0);
  }

  // Malformed entries (qty: 0, negative lengthCm) must also be completely ignored
  const invalidOffcuts: AluminumOffcut[] = [
    makeOffcut({ id: 'bad_qty', lengthCm: 200, qty: 0 }),
    makeOffcut({ id: 'bad_len', lengthCm: -10, qty: 3 }),
  ];
  const invalidPlan = computeProjectOffcutPlans(
    project,
    summary,
    config,
    invalidOffcuts,
    true
  );
  assert.equal(invalidPlan.totalUsedOffcutPieces, 0);
  assert.equal(invalidPlan.totalOffcutCutsCount, 0);
  assert.equal(invalidPlan.totalNewBarsSavedByOffcuts, 0);
  assert.equal(invalidPlan.totalMatchingOffcutsAvailable, 0);
  assert.equal(invalidPlan.totalNewBarsNeeded, invalidPlan.totalBaselineBarsNeeded);
});

test('strict Type + Color matching: (مدار - شامبيه) NEVER matches (مدار - جوزي), (مسالكو - شامبيه), or untyped', () => {
  const config = createDefaultConfig();

  const madarChampagne = makeOffcut({
    id: 'madar_champ',
    profile: 'suflia',
    aluminumType: 'مدار',
    colorId: 'champagne',
    colorName: 'شامبيه',
    lengthCm: 160,
    qty: 1,
  });
  const madarWalnut = makeOffcut({
    id: 'madar_walnut',
    profile: 'suflia',
    aluminumType: 'مدار',
    colorId: 'walnut',
    colorName: 'جوزي',
    lengthCm: 160,
    qty: 1,
  });
  const masalkoChampagne = makeOffcut({
    id: 'masalko_champ',
    profile: 'suflia',
    aluminumType: 'مسالكو',
    colorId: 'champagne',
    colorName: 'شامبيه',
    lengthCm: 160,
    qty: 1,
  });
  const untypedChampagne = makeOffcut({
    id: 'untyped_champ',
    profile: 'suflia',
    aluminumType: '',
    colorId: 'champagne',
    colorName: 'شامبيه',
    lengthCm: 160,
    qty: 1,
  });

  // Exact match
  assert.equal(
    doesOffcutMatch(madarChampagne, 'suflia', 'champagne', {
      aluminumType: 'مدار',
      colorList: config.aluminumColors,
    }),
    true
  );
  // Alias match: Arabic name vs English id
  assert.equal(
    doesOffcutMatch(madarChampagne, 'suflia', '', {
      aluminumType: 'مدار',
      colorName: 'شامبيه',
      colorList: config.aluminumColors,
    }),
    true
  );
  // Different color rejected
  assert.equal(
    doesOffcutMatch(madarWalnut, 'suflia', 'champagne', {
      aluminumType: 'مدار',
      colorList: config.aluminumColors,
    }),
    false
  );
  // Different aluminum type rejected
  assert.equal(
    doesOffcutMatch(masalkoChampagne, 'suflia', 'champagne', {
      aluminumType: 'مدار',
      colorList: config.aluminumColors,
    }),
    false
  );
  // Untyped legacy offcut rejected for typed request
  assert.equal(
    doesOffcutMatch(untypedChampagne, 'suflia', 'champagne', {
      aluminumType: 'مدار',
      colorList: config.aluminumColors,
    }),
    false
  );

  // Full engine check: only wrong offcuts present -> 0 offcuts used, cut from new bars
  const projectWrongOnly: Project = {
    id: 'p_strict',
    name: 'مشروع مطابقة صارمة',
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    aluminumType: 'مدار',
    aluminumColorId: 'champagne',
    weightSystemId: 'madar_barakat',
    abajourType: 'مدار',
    weightPricingMode: 'bars_6m',
    discount: 0,
    notes: '',
    pieces: [
      {
        id: 'w1',
        label: 'شباك مدار شامبيه',
        category: 'window',
        width: 150,
        height: 120,
        qty: 1,
        pricePerM2: 75,
        hajibW: 0,
        hajibH: 0,
        doorLeavesCount: 2,
        doorKaabCount: 1,
        skylightMode: 'moving',
        abajourType: 'مدار',
        slatSize: 4.5,
        abajourCostPerM2: 28,
        accessoryOverrides: [],
      },
    ],
    kitchenItems: [],
    accordionItems: [],
    payments: [],
    materialOverrides: {},
  };

  const sumWrong = calculateProjectSummary(projectWrongOnly, config);
  const planWrong = computeProjectOffcutPlans(
    projectWrongOnly,
    sumWrong,
    config,
    [madarWalnut, masalkoChampagne, untypedChampagne],
    true
  );
  assert.equal(planWrong.totalUsedOffcutPieces, 0);
  assert.equal(planWrong.totalMatchingOffcutsAvailable, 0);
  assert.equal(planWrong.totalNewBarsNeeded, planWrong.totalBaselineBarsNeeded);

  // Mixed-piece project: Piece 1 = (مدار - شامبيه), Piece 2 = (مسالكو - جوزي)
  const mixedProject: Project = {
    ...projectWrongOnly,
    pieces: [
      projectWrongOnly.pieces[0],
      {
        ...projectWrongOnly.pieces[0],
        id: 'w2',
        label: 'شباك مسالكو جوزي',
        width: 140,
        aluminumType: 'مسالكو',
        aluminumColorId: 'walnut',
        aluminumColorName: 'جوزي',
      },
    ],
  };
  const masalkoWalnut = makeOffcut({
    id: 'masalko_walnut',
    profile: 'suflia',
    aluminumType: 'مسالكو',
    colorId: 'walnut',
    colorName: 'جوزي',
    lengthCm: 145,
    qty: 1,
  });

  const sumMixed = calculateProjectSummary(mixedProject, config);
  const planMixed = computeProjectOffcutPlans(
    mixedProject,
    sumMixed,
    config,
    [madarChampagne, masalkoWalnut, madarWalnut, masalkoChampagne],
    true
  );
  const sufliaPlan = planMixed.profiles.find((p) => p.profile === 'suflia');
  assert.ok(sufliaPlan);
  assert.deepEqual(
    sufliaPlan.usedOffcuts.map((u) => u.offcutId).sort(),
    ['madar_champ', 'masalko_walnut']
  );
});

test('custom type & color match strictly and validateOffcutForm requires type and color when passed', () => {
  const customA = makeOffcut({
    id: 'cust_a',
    profile: 'janb',
    aluminumType: 'سحبة خاص',
    colorId: 'custom:خشبي غامق',
    colorName: 'خشبي غامق',
    lengthCm: 200,
    qty: 1,
  });

  assert.equal(
    doesOffcutMatch(customA, 'janb', 'custom:خشبي غامق', {
      aluminumType: 'سحبة خاص',
      colorName: 'خشبي غامق',
    }),
    true
  );
  assert.equal(
    doesOffcutMatch(customA, 'janb', 'custom:خشبي فاتح', {
      aluminumType: 'سحبة خاص',
      colorName: 'خشبي فاتح',
    }),
    false
  );
  assert.equal(
    doesOffcutMatch(customA, 'janb', 'custom:خشبي غامق', {
      aluminumType: 'مدار',
      colorName: 'خشبي غامق',
    }),
    false
  );

  assert.ok(
    validateOffcutForm({
      profile: 'janb',
      aluminumType: '',
      colorValue: 'شامبيه',
      lengthValue: '120',
      qtyValue: '1',
      unit: 'cm',
    })
  );
  assert.ok(
    validateOffcutForm({
      profile: 'janb',
      aluminumType: 'مدار',
      colorValue: '',
      lengthValue: '120',
      qtyValue: '1',
      unit: 'cm',
    })
  );
  assert.equal(
    validateOffcutForm({
      profile: 'janb',
      aluminumType: 'مدار',
      colorValue: 'شامبيه',
      lengthValue: '120',
      qtyValue: '1',
      unit: 'cm',
    }),
    null
  );
});
