import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultConfig } from '../config/defaults';
import {
  calculateAccordionItem,
  calculateKitchenItem,
  calculatePiece,
  calculateProjectSummary,
  lookupAccordionSpecs,
} from './calculations';
import { optimizeCuttingStock } from './cuttingStock';
import type { AccordionItem, KitchenItem, PieceItem, Project } from '../types';

function approx(actual: number, expected: number, eps = 0.01, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg ?? 'Value mismatch'}: expected ${expected}, got ${actual}`
  );
}

test('Window client pricing area & workshop deductions match exact formulas', () => {
  const config = createDefaultConfig();
  const win: PieceItem = {
    id: 'w1',
    label: 'شباك 1',
    category: 'window',
    width: 150,
    height: 120,
    qty: 1,
    pricePerM2: 75,
    hajibW: 10,
    hajibH: 10,
    doorLeavesCount: 2,
    doorKaabCount: 1,
    skylightMode: 'moving',
    abajourType: 'مدار',
    slatSize: 4.5,
    abajourCostPerM2: 28,
    accessoryOverrides: [],
  };

  const res = calculatePiece(win, config);
  // ((150+10)*(120+10) / 3 * 4) / 10000 = (160*130 / 3 * 4) / 10000 = 2.77333...
  approx(res.clientAreaPerUnit, 2.7733, 0.001, 'Window client area');
  approx(res.totalPrice, 2.7733 * 75, 0.1, 'Window total price');

  // Check small window hits minAreaWindow = 2
  const smallWin = { ...win, width: 80, height: 80, hajibW: 0, hajibH: 0 };
  const smallRes = calculatePiece(smallWin, config);
  assert.equal(smallRes.clientAreaPerUnit, 2);

  // Effective dimensions after adding hajib: effW = 150 + 10 = 160, effH = 120 + 10 = 130
  assert.equal(res.effectiveWidth, 160);
  assert.equal(res.effectiveHeight, 130);
  // Deductions from effective dimensions:
  // maska = 130 - 4 = 126 (x2)
  // kaab = (160 - 20.5)/2 = 69.75 (x4)
  // screenW = 69.75 + 12 = 81.75 (x2)
  // glassW = 69.75 + 1.7 = 71.45
  // glassH = 126 - 10.3 = 115.7
  // glassArea = (71.45 * 115.7 / 10000) * 2 = 1.653353
  // screenArea = (126 * 81.75) / 10000 = 1.03005
  const maskaCut = res.profileCuts.find((c) => c.profile === 'maska');
  const kaabCut = res.profileCuts.find((c) => c.profile === 'kaab');
  const janbWidthCut = res.profileCuts.find((c) => c.profile === 'janb' && c.axis === 'width');
  const janbHeightCut = res.profileCuts.find((c) => c.profile === 'janb' && c.axis === 'height');
  const sufliaCut = res.profileCuts.find((c) => c.profile === 'suflia');
  assert.equal(maskaCut?.length, 126);
  assert.equal(maskaCut?.countPerPiece, 2);
  assert.equal(kaabCut?.length, 69.75);
  assert.equal(kaabCut?.countPerPiece, 4);
  assert.equal(janbWidthCut?.length, 160);
  assert.equal(janbHeightCut?.length, 130);
  assert.equal(sufliaCut?.length, 160);
  approx(res.glassWidth ?? 0, 71.45, 0.01);
  approx(res.glassHeight ?? 0, 115.7, 0.01);
  approx(res.glassAreaPerUnit, 1.6534, 0.001);
  approx(res.screenAreaPerUnit, 1.0301, 0.001);
});

test('Door deductions for 1, 2, and 3 kaabs and fiber/glass formulas', () => {
  const config = createDefaultConfig();
  const baseDoor: PieceItem = {
    id: 'd1',
    label: 'باب',
    category: 'door',
    width: 90,
    height: 210,
    qty: 1,
    pricePerM2: 100,
    hajibW: 0,
    hajibH: 0,
    doorLeavesCount: 1,
    doorKaabCount: 1,
    skylightMode: 'moving',
    abajourType: 'مدار',
    slatSize: 4.5,
    abajourCostPerM2: 28,
    accessoryOverrides: [],
  };

  // Area = max(2, 90*210/10000 = 1.89) = 2
  const r1 = calculatePiece(baseDoor, config);
  assert.equal(r1.clientAreaPerUnit, 2);

  // darfaW = 90 - 3.6 = 86.4, darfaH = 210 - 2.5 = 207.5
  // kaab = 86.4 - 13 = 73.4
  // fiberW = 73.4 + 2 = 75.4, fiberH = 130
  // glassH (1 kaab) = 207.5 - 10.5 = 197
  approx(r1.fiberWidth ?? 0, 75.4, 0.01);
  assert.equal(r1.fiberHeight, 130);
  approx(r1.glassHeight ?? 0, 197, 0.01);
  approx(r1.glassAreaPerUnit, (197 * 75.4) / 10000, 0.001);

  const r2 = calculatePiece({ ...baseDoor, doorKaabCount: 2 }, config);
  approx(r2.glassHeight ?? 0, 207.5 - 79.5, 0.01);

  const r3 = calculatePiece({ ...baseDoor, doorKaabCount: 3 }, config);
  approx(r3.glassHeight ?? 0, 207.5 - 148.5, 0.01);
});

test('Skylight (moving & fixed) and Shed formulas divide by 10000 accurately', () => {
  const config = createDefaultConfig();
  const movingSkylight: PieceItem = {
    id: 'sk1',
    label: 'طاقة متحركة',
    category: 'skylight',
    width: 60,
    height: 70,
    qty: 1,
    pricePerM2: 80,
    hajibW: 0,
    hajibH: 0,
    doorLeavesCount: 1,
    doorKaabCount: 1,
    skylightMode: 'moving',
    abajourType: 'مدار',
    slatSize: 4.5,
    abajourCostPerM2: 28,
    accessoryOverrides: [],
  };

  const rm = calculatePiece(movingSkylight, config);
  // minAreaSkylight = 0.5 (60*70/10000 = 0.42 < 0.5)
  assert.equal(rm.clientAreaPerUnit, 0.5);
  // darfaW = 56.4, darfaH = 66.4 -> glass = (45.4 * 55.4) / 10000 = 0.251516
  approx(rm.glassAreaPerUnit, (45.4 * 55.4) / 10000, 0.0005);

  const rf = calculatePiece({ ...movingSkylight, skylightMode: 'fixed' }, config);
  // barkloz W = 60 - 3 = 57, H = 70 - 6 = 64
  // glass = (60 - 4.4)*(70 - 3.8) / 10000 = 55.6 * 66.2 / 10000 = 0.368072
  const barkW = rf.profileCuts.find((c) => c.profile === 'barkloz' && c.note.includes('عرض'));
  const barkH = rf.profileCuts.find((c) => c.profile === 'barkloz' && c.note.includes('ارتفاع'));
  assert.equal(barkW?.length, 57);
  assert.equal(barkH?.length, 64);
  approx(rf.glassAreaPerUnit, (55.6 * 66.2) / 10000, 0.0005);

  const shed: PieceItem = { ...movingSkylight, id: 'sh1', category: 'shed', width: 80, height: 80 };
  const rs = calculatePiece(shed, config);
  assert.equal(rs.clientAreaPerUnit, 1); // minAreaShed = 1
  // darfa = 76.4 x 76.4 -> fiber = 65.4 * 65.4 / 10000 = 0.427716
  approx(rs.fiberAreaPerUnit, (65.4 * 65.4) / 10000, 0.0005);
});

test('Abajour cut width, slat count, client area, and factory area match formulas', () => {
  const config = createDefaultConfig();
  const ab: PieceItem = {
    id: 'ab1',
    label: 'أبجور 1',
    category: 'abajour',
    width: 200,
    height: 150,
    qty: 1,
    pricePerM2: 45,
    hajibW: 0,
    hajibH: 0,
    doorLeavesCount: 1,
    doorKaabCount: 1,
    skylightMode: 'moving',
    abajourType: 'مدار',
    slatSize: 4.5,
    abajourCostPerM2: 28,
    accessoryOverrides: [],
  };

  const res = calculatePiece(ab, config);
  assert.equal(res.abajourCutWidth, 197.5);
  // ROUND((150 + 5) / 4.5) = ROUND(34.444) = 34
  assert.equal(res.abajourSlatCount, 34);
  // clientArea = (150 + 35) * 200 / 10000 = 3.7
  approx(res.clientAreaPerUnit, 3.7, 0.001);
  // factoryArea = (34 * 4.5 * 197.5) / 10000 = 3.02175
  approx(res.abajourFactoryAreaPerUnit ?? 0, 3.02175, 0.001);
});

test('Kitchen calculations separate meter-based upper/lower from count-based units', () => {
  const upper: KitchenItem = {
    id: 'k1',
    name: 'فوق',
    category: 'upper',
    widthCm: 350,
    qty: 1,
    unitPrice: 120,
    costPrice: 70,
  };
  const drawers: KitchenItem = {
    id: 'k2',
    name: 'جرارات',
    category: 'unit',
    widthCm: 0,
    qty: 4,
    unitPrice: 25,
    costPrice: 15,
  };

  assert.equal(calculateKitchenItem(upper).totalPrice, 420);
  assert.equal(calculateKitchenItem(drawers).totalPrice, 100);
});

test('Accordion 1-opening and 2-opening lookup tables & exact price formula', () => {
  // 1 opening width=145 -> range [139..150] -> 10 slats -> CALC_W[10][0] = 150
  const spec1 = lookupAccordionSpecs(145, 1);
  assert.equal(spec1.slats, 10);
  assert.equal(spec1.calcW, 150);
  assert.equal(spec1.outOfRange, false);

  // 2 openings width=305 -> range [299..311] -> 21 slats -> CALC_W[21][1] = 311
  const spec2 = lookupAccordionSpecs(305, 2);
  assert.equal(spec2.slats, 21);
  assert.equal(spec2.calcW, 311);
  assert.equal(spec2.outOfRange, false);

  const accItem: AccordionItem = {
    id: 'a1',
    label: 'أكورديون',
    width: 145,
    height: 220,
    openings: 1,
    pricePerM2: 40,
    openingPrice: 10,
    singleLockPrice: 8,
    doubleLockPrice: 0,
    costPerM2: 24,
    qty: 2,
  };
  // unit = (150*220/10000)*40 + 1*10 + 8 + 0 = 3.3*40 + 18 = 132 + 18 = 150
  const calc = calculateAccordionItem(accItem);
  assert.equal(calc.unitPrice, 150);
  assert.equal(calc.totalPrice, 300);
});

test('Per-piece accessory override only changes that single piece and invoice balance is exact', () => {
  const config = createDefaultConfig();
  const doorA: PieceItem = {
    id: 'doorA',
    label: 'باب عادي',
    category: 'door',
    width: 90,
    height: 210,
    qty: 1,
    pricePerM2: 100,
    hajibW: 0,
    hajibH: 0,
    doorLeavesCount: 1,
    doorKaabCount: 1,
    skylightMode: 'moving',
    abajourType: 'مدار',
    slatSize: 4.5,
    abajourCostPerM2: 28,
    accessoryOverrides: [],
  };
  const doorB: PieceItem = {
    ...doorA,
    id: 'doorB',
    label: 'باب بمسكة إيطالي',
    accessoryOverrides: [
      { accessoryId: 'door_handle', name: 'مسكة إيطالي', price: 6.0, qty: 1, enabled: true },
    ],
  };

  const calcA = calculatePiece(doorA, config);
  const calcB = calculatePiece(doorB, config);

  const handleA = calcA.resolvedAccessories.find((a) => a.accessoryId === 'door_handle');
  const handleB = calcB.resolvedAccessories.find((a) => a.accessoryId === 'door_handle');
  assert.equal(handleA?.price, 2.2);
  assert.equal(handleB?.price, 6.0);
  assert.equal(handleB?.name, 'مسكة إيطالي');
  // Difference in accessory cost should be exactly 6.0 - 2.2 = 3.8
  approx(calcB.totalAccessoriesCost - calcA.totalAccessoriesCost, 3.8, 0.01);

  const project: Project = {
    id: 'p1',
    name: 'مشروع اختبار',
    customerName: 'عميل',
    customerPhone: '',
    customerAddress: '',
    createdAt: '',
    updatedAt: '',
    aluminumType: 'مدار',
    aluminumColorId: 'silver',
    weightSystemId: 'madar_barakat',
    abajourType: 'مدار',
    weightPricingMode: 'bars_6m',
    discount: 30,
    notes: '',
    pieces: [doorA, doorB],
    kitchenItems: [],
    accordionItems: [],
    payments: [{ id: 'pay1', date: '2026-01-01', amount: 150, method: 'نقدي', notes: '' }],
    materialOverrides: {},
  };

  const summary = calculateProjectSummary(project, config);
  // Each door = 2 m² * $100 = $200 => subtotal $400, discount $30 => net $370, paid $150 => remaining $220
  assert.equal(summary.grandSubtotal, 400);
  assert.equal(summary.netInvoiceTotal, 370);
  assert.equal(summary.remainingBalance, 220);
});

test('1D Cutting-Stock Branch-and-Bound saves bars over FFD, consolidates offcut, and warns on oversized pieces', () => {
  // Classic bin-packing instance where FFD uses 3 bars of 600 (kerf=0), while exact B&B uses 2 bars:
  // Bar 1: 250 + 200 + 150 = 600
  // Bar 2: 250 + 200 + 150 = 600
  // Wait: let's make FFD fail by adding 301? Let's construct an exact FFD=3, OPT=2 instance for capacity=600 (kerf=0):
  // Pieces: [330, 260, 260, 175, 175] -> sum = 1200!
  // FFD: Bin1=[330, 260] (rem 10), Bin2=[260, 175] (rem 165), Bin3=[175] => 3 bars!
  // Optimal B&B: Bin1=[330, 175]? No: [260+175+165]? Let's use:
  // [310, 260, 210, 150, 140, 130] -> sum = 1200!
  // FFD on 600:
  //   Bin1: 310 + 260 = 570 (rem 30)
  //   Bin2: 210 + 150 + 140 = 500 (rem 100)
  //   Bin3: 130 => 3 bars!
  // Exact B&B on 600:
  //   Bin1: 310 + 150 + 140 = 600!
  //   Bin2: 260 + 210 + 130 = 600! => 2 bars! (Saves 1 bar!)
  const reqs = [310, 260, 210, 150, 140, 130].map((len, i) => ({
    id: `c${i}`,
    length: len,
    label: `قطعة ${i + 1}`,
  }));

  const plan = optimizeCuttingStock(reqs, 600, 0, 50);
  assert.equal(plan.ffdBarsCount, 3);
  assert.equal(plan.totalBars, 2);
  assert.equal(plan.barsSaved, 1);
  assert.equal(plan.overallUtilizationPct, 100);

  // Max-Fill offcut consolidation test:
  // Pieces: [250, 200, 150, 250, 200] -> sum = 1050 (needs 2 bars of 600, kerf=0)
  // Bar 1 should fill to 600 (250+200+150=600, rem 0), Bar 2 has 250+200=450 -> rem 150cm (>=50 reusable!)
  const consolidationReqs = [250, 200, 150, 250, 200].map((len, i) => ({
    id: `m${i}`,
    length: len,
    label: `قطعة ${i + 1}`,
  }));
  const plan2 = optimizeCuttingStock(consolidationReqs, 600, 0, 50);
  assert.equal(plan2.totalBars, 2);
  assert.equal(plan2.bars[0].remainingLength, 0);
  assert.equal(plan2.bars[1].remainingLength, 150);
  assert.equal(plan2.bars[1].reusableOffcut, 150);
  assert.equal(plan2.totalActualWaste, 0);

  // Oversized piece warning test
  const overReqs = [
    { id: 'ok1', length: 200, label: 'طبيعي' },
    { id: 'big1', length: 650, label: 'أطول من القضيب' },
  ];
  const plan3 = optimizeCuttingStock(overReqs, 600, 1, 50);
  assert.equal(plan3.oversizedPieces.length, 1);
  assert.equal(plan3.oversizedPieces[0].length, 650);
  assert.equal(plan3.totalBars, 1);
});

test('Empty strings, zero dimensions, and NaN values safely calculate as 0 with zero NaN', () => {
  const config = createDefaultConfig();
  const emptyAsNum = '' as unknown as number;
  const blankPiece: PieceItem = {
    id: 'blank1',
    label: 'قطعة فارغة',
    category: 'window',
    width: emptyAsNum,
    height: emptyAsNum,
    qty: emptyAsNum,
    pricePerM2: emptyAsNum,
    hajibW: emptyAsNum,
    hajibH: emptyAsNum,
    doorLeavesCount: 1,
    doorKaabCount: 1,
    skylightMode: 'moving',
    abajourType: 'مدار',
    slatSize: emptyAsNum,
    abajourCostPerM2: emptyAsNum,
    accessoryOverrides: [],
  };

  const pCalc = calculatePiece(blankPiece, config);
  assert.equal(pCalc.clientAreaPerUnit, 0);
  assert.equal(pCalc.totalClientArea, 0);
  assert.equal(pCalc.totalPrice, 0);
  assert.equal(pCalc.totalAccessoriesCost, 0);
  assert.equal(pCalc.profileCuts.length, 0);
  assert.ok(Number.isFinite(pCalc.totalPrice));

  const blankKitchen: KitchenItem = {
    id: 'bk1',
    name: 'فوق',
    category: 'upper',
    widthCm: emptyAsNum,
    qty: emptyAsNum,
    unitPrice: emptyAsNum,
    costPrice: emptyAsNum,
  };
  const kCalc = calculateKitchenItem(blankKitchen);
  assert.equal(kCalc.totalPrice, 0);
  assert.equal(kCalc.totalCost, 0);
  assert.ok(Number.isFinite(kCalc.totalPrice));

  const blankAccordion: AccordionItem = {
    id: 'ba1',
    label: 'أكورديون فارغ',
    width: emptyAsNum,
    height: emptyAsNum,
    openings: 1,
    pricePerM2: emptyAsNum,
    openingPrice: emptyAsNum,
    singleLockPrice: emptyAsNum,
    doubleLockPrice: emptyAsNum,
    costPerM2: emptyAsNum,
    qty: emptyAsNum,
  };
  const aCalc = calculateAccordionItem(blankAccordion);
  assert.equal(aCalc.slats, 0);
  assert.equal(aCalc.totalPrice, 0);
  assert.equal(aCalc.outOfRange, false);
  assert.ok(Number.isFinite(aCalc.totalPrice));

  const blankProject: Project = {
    id: 'bp1',
    name: 'مشروع فارغ',
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    createdAt: '',
    updatedAt: '',
    aluminumType: 'مدار',
    aluminumColorId: 'silver',
    weightSystemId: 'madar_barakat',
    abajourType: 'مدار',
    weightPricingMode: 'bars_6m',
    discount: Number.NaN,
    notes: '',
    pieces: [blankPiece],
    kitchenItems: [blankKitchen],
    accordionItems: [blankAccordion],
    payments: [{ id: 'pay0', date: '2026-01-01', amount: emptyAsNum, method: 'نقدي', notes: '' }],
    materialOverrides: {},
  };

  const summary = calculateProjectSummary(blankProject, config);
  assert.equal(summary.grandSubtotal, 0);
  assert.equal(summary.netInvoiceTotal, 0);
  assert.equal(summary.totalPaid, 0);
  assert.equal(summary.remainingBalance, 0);
  assert.equal(summary.estimatedTotalCost, 0);
  assert.equal(summary.netProfit, 0);
  assert.ok(Number.isFinite(summary.profitMarginPct));
});

