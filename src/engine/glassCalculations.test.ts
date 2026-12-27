import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultConfig } from '../config/defaults';
import { createSampleProject } from '../config/sampleProject';
import { mergeConfig, parseBackupJson } from '../utils/storage';
import { calculateProjectSummary } from './calculations';
import {
  applyGlassRounding,
  buildGlassItemsFromProjectPieces,
  buildGlassOrderCsv,
  buildGlassOrderWhatsAppText,
  calculateGlassLine,
  calculateGlassOrderSummary,
  formatGlassMoney,
  fromDisplayDimension,
  toDisplayDimension,
} from './glassCalculations';
import type { GlassOrderItem, Project } from '../types';

function approx(actual: number, expected: number, eps = 0.001, msg?: string) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg ?? 'Value mismatch'}: expected ${expected}, got ${actual}`
  );
}

test('Glass area rounding modes handle boundaries accurately', () => {
  assert.equal(applyGlassRounding(1.234, 'exact'), 1.234);
  assert.equal(applyGlassRounding(1.0, 'ceil_0.1'), 1.0);
  assert.equal(applyGlassRounding(1.0000000000000002, 'ceil_0.1'), 1.0);
  assert.equal(applyGlassRounding(1.23, 'ceil_0.1'), 1.3);
  assert.equal(applyGlassRounding(1.23, 'ceil_0.5'), 1.5);
  assert.equal(applyGlassRounding(1.5, 'ceil_0.5'), 1.5);
  assert.equal(applyGlassRounding(1.23, 'nearest_0.1'), 1.2);
  assert.equal(applyGlassRounding(1.26, 'nearest_0.1'), 1.3);
  assert.equal(applyGlassRounding(1.24, 'nearest_0.5'), 1.0);
  assert.equal(applyGlassRounding(1.26, 'nearest_0.5'), 1.5);
});

test('Unit conversions between cm and mm stay lossless', () => {
  assert.equal(toDisplayDimension(66.45, 'cm'), 66.45);
  assert.equal(toDisplayDimension(66.45, 'mm'), 664.5);
  assert.equal(fromDisplayDimension(664.5, 'mm'), 66.45);
  assert.equal(fromDisplayDimension(1057, 'mm'), 105.7);
});

test('Glass line calculation supports type pricing, manual override, and rounding', () => {
  const config = createDefaultConfig();
  const glassTypes = config.glassTypes ?? [];
  const item: GlassOrderItem = {
    id: 'g1',
    sourceType: 'window',
    label: 'شباك صالون',
    width: 100, // cm
    height: 123, // cm -> 1.23 m² per pane
    qty: 2, // 2.46 m² raw
    glassTypeId: 'glass_reflective', // $9.5/m²
  };

  const exactLine = calculateGlassLine(item, glassTypes, 'exact');
  approx(exactLine.rawAreaM2, 2.46);
  approx(exactLine.effectiveAreaM2, 2.46);
  assert.equal(exactLine.isRounded, false);
  approx(exactLine.effectiveUnitPrice, 9.5);
  approx(exactLine.lineTotal, 23.37, 0.01);

  const roundedLine = calculateGlassLine(item, glassTypes, 'ceil_0.5');
  approx(roundedLine.rawAreaM2, 2.46);
  approx(roundedLine.effectiveAreaM2, 2.5);
  assert.equal(roundedLine.isRounded, true);
  approx(roundedLine.lineTotal, 23.75, 0.01);

  const overrideLine = calculateGlassLine(
    { ...item, priceOverride: 12 },
    glassTypes,
    'exact'
  );
  assert.equal(overrideLine.isPriceOverridden, true);
  approx(overrideLine.effectiveUnitPrice, 12);
  approx(overrideLine.lineTotal, 29.52, 0.01);
});

test('Importing glass items from project pieces creates 2 panes per window and skips duplicates', () => {
  const config = createDefaultConfig();
  const project = createSampleProject();
  const summary = calculateProjectSummary(project, config);

  const firstImport = buildGlassItemsFromProjectPieces(
    summary,
    'glass_double',
    []
  );
  // Sample project has: 2 windows (pc_1, pc_2), 1 door (pc_3), 1 skylight (pc_4), 1 shed (pc_5 - no glass), 1 abajour (pc_6 - no glass)
  assert.equal(firstImport.length, 4);

  const win1 = firstImport.find((i) => i.linkedPieceId === 'pc_1');
  assert.ok(win1);
  assert.equal(win1.sourceType, 'window');
  assert.equal(win1.qty, 4); // piece qty 2 * 2 panes

  const door = firstImport.find((i) => i.linkedPieceId === 'pc_3');
  assert.ok(door);
  assert.equal(door.sourceType, 'door');
  assert.equal(door.qty, 1);

  const secondImport = buildGlassItemsFromProjectPieces(
    summary,
    'glass_double',
    firstImport
  );
  assert.equal(secondImport.length, 0);
});

test('Glass summary, WhatsApp export, and CSV export respect includePrices toggle', () => {
  const config = {
    ...createDefaultConfig(),
    glassRounding: 'ceil_0.1' as const,
    glassCurrency: 'ر.س',
  };
  const project: Project = {
    ...createSampleProject(),
    glassUnit: 'mm',
    glassItems: [
      {
        id: 'g1',
        sourceType: 'window',
        label: 'شباك 1',
        width: 100,
        height: 100,
        qty: 2,
        glassTypeId: 'glass_clear', // 5.5
      },
      {
        id: 'g2',
        sourceType: 'door',
        label: 'باب 1',
        width: 75,
        height: 150,
        qty: 1,
        glassTypeId: 'glass_securit', // 22
      },
    ],
  };

  const glassSummary = calculateGlassOrderSummary(project, config);
  assert.equal(glassSummary.totalPanes, 3);
  assert.equal(glassSummary.byType.length, 2);
  // 2.00 + ceil_0.1(1.125 = 1.2) = 3.2 m²
  approx(glassSummary.totalEffectiveAreaM2, 3.2);
  approx(glassSummary.totalRawAreaM2, 3.125);
  approx(glassSummary.totalCost, 2 * 5.5 + 1.2 * 22, 0.01);

  assert.equal(formatGlassMoney(37.4, 'ر.س'), '37.40 ر.س');
  assert.equal(formatGlassMoney(37.4, '$'), '$37.40');

  const waWithPrices = buildGlassOrderWhatsAppText(project, glassSummary, config, true);
  assert.ok(waWithPrices.includes('1,000×1,000 ملم'));
  assert.ok(waWithPrices.includes('إجمالي تكلفة البلور'));

  const waNoPrices = buildGlassOrderWhatsAppText(project, glassSummary, config, false);
  assert.ok(waNoPrices.includes('بدون أسعار'));
  assert.ok(!waNoPrices.includes('إجمالي تكلفة البلور'));
  assert.ok(!waNoPrices.includes('السعر/م²'));

  const csvWithPrices = buildGlassOrderCsv(project, glassSummary, config, true);
  assert.ok(csvWithPrices.includes('سعر الم² (ر.س)'));

  const csvNoPrices = buildGlassOrderCsv(project, glassSummary, config, false);
  assert.ok(!csvNoPrices.includes('سعر الم²'));
});

test('Legacy config and project backup JSON merge cleanly with default glass settings', () => {
  const legacyConfig = createDefaultConfig();
  delete legacyConfig.glassTypes;
  delete legacyConfig.glassRounding;
  delete legacyConfig.glassCurrency;

  const merged = mergeConfig(legacyConfig);
  assert.ok(Array.isArray(merged.glassTypes) && merged.glassTypes.length >= 5);
  assert.equal(merged.glassRounding, 'exact');
  assert.equal(merged.glassCurrency, '$');

  const legacyProject = createSampleProject();
  delete legacyProject.glassItems;
  delete legacyProject.glassUnit;
  const parsed = parseBackupJson(JSON.stringify(legacyProject));
  assert.equal(parsed.kind, 'project');
  assert.equal(parsed.project?.glassUnit, 'cm');
  assert.deepEqual(parsed.project?.glassItems, []);
});
