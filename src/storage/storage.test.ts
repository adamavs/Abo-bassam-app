import assert from 'node:assert/strict';
import test from 'node:test';
import type { BackupMeta, Project } from '../types';
import {
  createDefaultCloudSyncSettings,
  getDaysSinceLastBackup,
  mergeProjectsByTimestamp,
  resolveEffectiveCredentials,
  shouldShowBackupReminder,
  type RemoteProjectRow,
} from './syncLogic';

function makeProject(id: string, name: string, updatedAt: string): Project {
  return {
    id,
    name,
    customerName: 'عميل',
    customerPhone: '',
    customerAddress: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt,
    aluminumType: 'ألمنيوم رويال',
    aluminumColorId: 'clr_white',
    weightSystemId: 'ws_royal_std',
    abajourType: 'أبجور ألمنيوم معزول',
    weightPricingMode: 'bars_6m',
    discount: 0,
    notes: '',
    pieces: [],
    kitchenItems: [],
    accordionItems: [],
    payments: [],
    materialOverrides: {},
  };
}

test('shouldShowBackupReminder respects 7-day threshold, cloud sync toggle, empty state, and snooze', () => {
  const day0 = Date.parse('2026-01-01T00:00:00.000Z');
  const day6 = Date.parse('2026-01-07T00:00:00.000Z') - 1000;
  const day7 = Date.parse('2026-01-08T00:00:00.000Z');

  const meta: BackupMeta = {
    firstUsedAt: new Date(day0).toISOString(),
    lastBackupAt: null,
    reminderDismissedUntil: null,
  };

  // Never show when empty (0 projects)
  assert.equal(shouldShowBackupReminder(meta, false, false, day7), false);

  // Never show when Cloud Sync is enabled
  assert.equal(shouldShowBackupReminder(meta, true, true, day7), false);

  // Do not show before 7 full days
  assert.equal(shouldShowBackupReminder(meta, true, false, day6), false);

  // Show at >= 7 days when local-only and has projects
  assert.equal(shouldShowBackupReminder(meta, true, false, day7), true);
  assert.equal(getDaysSinceLastBackup(meta, day7), 7);

  // Exporting a backup resets the clock
  const backedUpMeta: BackupMeta = {
    ...meta,
    lastBackupAt: new Date(day7).toISOString(),
  };
  assert.equal(shouldShowBackupReminder(backedUpMeta, true, false, day7 + 1000), false);

  // Snoozing hides reminder until snooze expires
  const snoozedMeta: BackupMeta = {
    ...meta,
    reminderDismissedUntil: new Date(day7 + 86400000).toISOString(),
  };
  assert.equal(shouldShowBackupReminder(snoozedMeta, true, false, day7), false);
  assert.equal(
    shouldShowBackupReminder(snoozedMeta, true, false, day7 + 86400001),
    true
  );
});

test('mergeProjectsByTimestamp merges local and remote projects using last-write-wins and tombstones', () => {
  const localP1 = makeProject('p1', 'مشروع محلي أحدث', '2026-02-10T12:00:00.000Z');
  const localP2 = makeProject('p2', 'مشروع محلي أقدم', '2026-02-01T12:00:00.000Z');
  const localP3 = makeProject('p3', 'مشروع محلي فقط', '2026-02-05T12:00:00.000Z');

  const remoteRows: RemoteProjectRow[] = [
    {
      id: 'p1',
      workspace_key: 'ws1',
      name: 'مشروع سحابي أقدم',
      payload: makeProject('p1', 'مشروع سحابي أقدم', '2026-02-09T12:00:00.000Z'),
      updated_at: '2026-02-09T12:00:00.000Z',
      deleted: false,
    },
    {
      id: 'p2',
      workspace_key: 'ws1',
      name: 'مشروع سحابي أحدث',
      payload: makeProject('p2', 'مشروع سحابي أحدث', '2026-02-12T12:00:00.000Z'),
      updated_at: '2026-02-12T12:00:00.000Z',
      deleted: false,
    },
    {
      id: 'p4',
      workspace_key: 'ws1',
      name: 'مشروع سحابي فقط',
      payload: makeProject('p4', 'مشروع سحابي فقط', '2026-02-08T12:00:00.000Z'),
      updated_at: '2026-02-08T12:00:00.000Z',
      deleted: false,
    },
    {
      id: 'p5',
      workspace_key: 'ws1',
      name: 'مشروع محذوف محلياً',
      payload: makeProject('p5', 'مشروع محذوف محلياً', '2026-02-07T12:00:00.000Z'),
      updated_at: '2026-02-07T12:00:00.000Z',
      deleted: false,
    },
  ];

  const result = mergeProjectsByTimestamp([localP1, localP2, localP3], remoteRows, ['p5']);

  // Expected merged projects: p2 (remote newest), p1 (local newest), p4 (remote only), p3 (local only)
  assert.deepEqual(
    result.mergedProjects.map((p) => p.id),
    ['p2', 'p1', 'p4', 'p3']
  );
  assert.equal(result.mergedProjects.find((p) => p.id === 'p1')?.name, 'مشروع محلي أحدث');
  assert.equal(result.mergedProjects.find((p) => p.id === 'p2')?.name, 'مشروع سحابي أحدث');

  // Local newer (p1) and local-only (p3) should be uploaded
  assert.deepEqual(
    result.toUpload.map((p) => p.id).sort(),
    ['p1', 'p3']
  );

  // Locally deleted p5 must be pushed as tombstone
  assert.deepEqual(result.tombstonesToPush, ['p5']);
});

test('resolveEffectiveCredentials prefers user settings, defaults workspaceKey to Abo_bassam, and auto-enables when env vars are set', () => {
  const defaultNoEnv = createDefaultCloudSyncSettings();
  assert.equal(defaultNoEnv.workspaceKey, 'Abo_bassam');
  assert.equal(defaultNoEnv.enabled, false);

  const defaultWithEnv = createDefaultCloudSyncSettings(
    '  https://env.supabase.co  ',
    '  env-anon-key  '
  );
  assert.equal(defaultWithEnv.workspaceKey, 'Abo_bassam');
  assert.equal(defaultWithEnv.enabled, true);

  const defaultPartialEnv = createDefaultCloudSyncSettings(
    'https://env.supabase.co',
    '   '
  );
  assert.equal(defaultPartialEnv.enabled, false);

  const fromEnv = resolveEffectiveCredentials(
    defaultNoEnv,
    'https://env.supabase.co',
    'env-anon-key'
  );
  assert.equal(fromEnv.url, 'https://env.supabase.co');
  assert.equal(fromEnv.anonKey, 'env-anon-key');
  assert.equal(fromEnv.urlSource, 'env');
  assert.equal(fromEnv.keySource, 'env');
  assert.equal(fromEnv.workspaceKey, 'Abo_bassam');

  const override = resolveEffectiveCredentials(
    {
      ...defaultNoEnv,
      supabaseUrl: '  "https://custom.supabase.co///"  ',
      supabaseAnonKey: "  'custom-key' \n ",
      workspaceKey: '  my_shop  ',
    },
    'https://env.supabase.co',
    'env-anon-key'
  );
  assert.equal(override.url, 'https://custom.supabase.co');
  assert.equal(override.anonKey, 'custom-key');
  assert.equal(override.urlSource, 'settings');
  assert.equal(override.keySource, 'settings');
  assert.equal(override.workspaceKey, 'my_shop');

  const malformed = resolveEffectiveCredentials(
    undefined,
    '  "https://env-spaced.supabase.co/" ',
    '  env-spaced-key  '
  );
  assert.equal(malformed.url, 'https://env-spaced.supabase.co');
  assert.equal(malformed.anonKey, 'env-spaced-key');
  assert.equal(malformed.workspaceKey, 'Abo_bassam');
});
