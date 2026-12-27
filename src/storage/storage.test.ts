import assert from 'node:assert/strict';
import test from 'node:test';
import type { BackupMeta, Project } from '../types';
import {
  getUserDisplayName,
  getUserScopedDbName,
  getUserScopedStorageKey,
  translateAuthError,
  validateResetPasswordForm,
  validateSignInForm,
  validateSignUpForm,
} from './authLogic';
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

  assert.equal(shouldShowBackupReminder(meta, false, false, day7), false);
  assert.equal(shouldShowBackupReminder(meta, true, true, day7), false);
  assert.equal(shouldShowBackupReminder(meta, true, false, day6), false);
  assert.equal(shouldShowBackupReminder(meta, true, false, day7), true);
  assert.equal(getDaysSinceLastBackup(meta, day7), 7);

  const backedUpMeta: BackupMeta = {
    ...meta,
    lastBackupAt: new Date(day7).toISOString(),
  };
  assert.equal(
    shouldShowBackupReminder(backedUpMeta, true, false, day7 + 1000),
    false
  );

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

test('mergeProjectsByTimestamp merges local and remote user-scoped projects using last-write-wins and tombstones', () => {
  const localP1 = makeProject('p1', 'مشروع محلي أحدث', '2026-02-10T12:00:00.000Z');
  const localP2 = makeProject('p2', 'مشروع محلي أقدم', '2026-02-01T12:00:00.000Z');
  const localP3 = makeProject('p3', 'مشروع محلي فقط', '2026-02-05T12:00:00.000Z');

  const remoteRows: RemoteProjectRow[] = [
    {
      id: 'p1',
      user_id: 'user-uuid-1',
      name: 'مشروع سحابي أقدم',
      payload: makeProject('p1', 'مشروع سحابي أقدم', '2026-02-09T12:00:00.000Z'),
      updated_at: '2026-02-09T12:00:00.000Z',
      deleted: false,
    },
    {
      id: 'p2',
      user_id: 'user-uuid-1',
      name: 'مشروع سحابي أحدث',
      payload: makeProject('p2', 'مشروع سحابي أحدث', '2026-02-12T12:00:00.000Z'),
      updated_at: '2026-02-12T12:00:00.000Z',
      deleted: false,
    },
    {
      id: 'p4',
      user_id: 'user-uuid-1',
      name: 'مشروع سحابي فقط',
      payload: makeProject('p4', 'مشروع سحابي فقط', '2026-02-08T12:00:00.000Z'),
      updated_at: '2026-02-08T12:00:00.000Z',
      deleted: false,
    },
    {
      id: 'p5',
      user_id: 'user-uuid-1',
      name: 'مشروع محذوف محلياً',
      payload: makeProject('p5', 'مشروع محذوف محلياً', '2026-02-07T12:00:00.000Z'),
      updated_at: '2026-02-07T12:00:00.000Z',
      deleted: false,
    },
  ];

  const result = mergeProjectsByTimestamp([localP1, localP2, localP3], remoteRows, ['p5']);

  assert.deepEqual(
    result.mergedProjects.map((p) => p.id),
    ['p2', 'p1', 'p4', 'p3']
  );
  assert.equal(result.mergedProjects.find((p) => p.id === 'p1')?.name, 'مشروع محلي أحدث');
  assert.equal(result.mergedProjects.find((p) => p.id === 'p2')?.name, 'مشروع سحابي أحدث');
  assert.deepEqual(
    result.toUpload.map((p) => p.id).sort(),
    ['p1', 'p3']
  );
  assert.deepEqual(result.tombstonesToPush, ['p5']);
});

test('resolveEffectiveCredentials prefers user settings and auto-enables when env vars are set', () => {
  const defaultNoEnv = createDefaultCloudSyncSettings();
  assert.equal(defaultNoEnv.enabled, false);

  const defaultWithEnv = createDefaultCloudSyncSettings(
    '  https://env.supabase.co  ',
    '  env-anon-key  '
  );
  assert.equal(defaultWithEnv.enabled, true);

  const fromEnv = resolveEffectiveCredentials(
    defaultNoEnv,
    'https://env.supabase.co',
    'env-anon-key'
  );
  assert.equal(fromEnv.url, 'https://env.supabase.co');
  assert.equal(fromEnv.anonKey, 'env-anon-key');
  assert.equal(fromEnv.urlSource, 'env');
  assert.equal(fromEnv.keySource, 'env');

  const override = resolveEffectiveCredentials(
    {
      ...defaultNoEnv,
      supabaseUrl: '  "https://custom.supabase.co///"  ',
      supabaseAnonKey: "  'custom-key' \n ",
    },
    'https://env.supabase.co',
    'env-anon-key'
  );
  assert.equal(override.url, 'https://custom.supabase.co');
  assert.equal(override.anonKey, 'custom-key');
  assert.equal(override.urlSource, 'settings');
  assert.equal(override.keySource, 'settings');
});

test('Per-user IndexedDB and localStorage scoping isolates every account strictly by user_id', () => {
  const dbA = getUserScopedDbName('11111111-aaaa-bbbb-cccc-000000000001');
  const dbB = getUserScopedDbName('22222222-aaaa-bbbb-cccc-000000000002');
  assert.notEqual(dbA, dbB);
  assert.ok(dbA.startsWith('AluWorkshopProDB_'));

  const keyA = getUserScopedStorageKey('user-a', 'appData');
  const keyB = getUserScopedStorageKey('user-b', 'appData');
  assert.notEqual(keyA, keyB);

  assert.throws(() => getUserScopedDbName(''), /userId/);
  assert.throws(() => getUserScopedStorageKey('   ', 'appData'), /userId/);
});

test('Auth validation and Arabic error translation handle login, signup, reset, and Supabase error states', () => {
  assert.ok(validateSignInForm('', '123456')?.includes('البريد'));
  assert.ok(validateSignInForm('bad-email', '123456')?.includes('صيغة'));
  assert.ok(validateSignInForm('a@b.com', '')?.includes('كلمة المرور'));
  assert.equal(validateSignInForm('a@b.com', '123456'), null);

  assert.ok(validateSignUpForm('', 'a@b.com', '123456', '123456')?.includes('الورشة'));
  assert.ok(validateSignUpForm('ورشة النور', 'a@b.com', '123', '123')?.includes('6 أحرف'));
  assert.ok(validateSignUpForm('ورشة النور', 'a@b.com', '123456', '654321')?.includes('متطابقتين'));
  assert.equal(validateSignUpForm('ورشة النور', 'a@b.com', '123456', '123456'), null);

  assert.ok(validateResetPasswordForm('not-an-email')?.includes('صيغة'));
  assert.equal(validateResetPasswordForm('owner@workshop.com'), null);

  assert.ok(translateAuthError({ message: 'Invalid login credentials' }).includes('غير صحيحة'));
  assert.ok(translateAuthError({ message: 'User already registered' }).includes('مسجل مسبقاً'));
  assert.ok(translateAuthError({ message: 'Password should be at least 6 characters' }).includes('ضعيفة'));
  assert.ok(translateAuthError({ message: 'Email not confirmed' }).includes('تأكيد'));
  assert.ok(translateAuthError({ message: 'Failed to fetch' }).includes('الإنترنت'));

  assert.equal(
    getUserDisplayName({ id: '1', email: 'ali@shop.com', workshopName: 'ورشة علي' }),
    'ورشة علي'
  );
  assert.equal(
    getUserDisplayName({ id: '1', email: 'ali@shop.com', workshopName: '' }),
    'ali'
  );
});
