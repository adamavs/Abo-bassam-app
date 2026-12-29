import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  OFFLINE_SESSION_STORAGE_KEY,
  clearOfflineSession,
  computeExpiresAt,
  createOfflineSessionRecord,
  isAccountInvalidError,
  isNetworkAuthError,
  isOfflineSessionExpired,
  loadOfflineSession,
  loadSessionDurationPreference,
  saveOfflineSession,
  saveSessionDurationPreference,
} from './offlineSession';

function createMockLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
}

describe('offlineSession', () => {
  let mockStorage: ReturnType<typeof createMockLocalStorage>;

  beforeEach(() => {
    mockStorage = createMockLocalStorage();
    (globalThis as Record<string, unknown>).window = {
      localStorage: mockStorage,
    };
  });

  it('computes expiry accurately for 7, 30, 90 days and manual logout (null)', () => {
    const baseMs = Date.parse('2026-01-01T00:00:00.000Z');
    const msDay = 24 * 60 * 60 * 1000;

    assert.equal(
      computeExpiresAt(7, baseMs),
      new Date(baseMs + 7 * msDay).toISOString()
    );
    assert.equal(
      computeExpiresAt(30, baseMs),
      new Date(baseMs + 30 * msDay).toISOString()
    );
    assert.equal(
      computeExpiresAt(90, baseMs),
      new Date(baseMs + 90 * msDay).toISOString()
    );
    assert.equal(computeExpiresAt(null, baseMs), null);
  });

  it('detects expired vs active offline sessions including manual-only sessions', async () => {
    const createdAt = '2026-01-01T00:00:00.000Z';
    const baseMs = Date.parse(createdAt);
    const msDay = 24 * 60 * 60 * 1000;

    const sevenDaySession = await createOfflineSessionRecord(
      { id: 'u1', email: 'test@example.com', workshopName: 'ورشة النور' },
      7,
      createdAt
    );

    assert.equal(isOfflineSessionExpired(sevenDaySession, baseMs + 6 * msDay), false);
    assert.equal(isOfflineSessionExpired(sevenDaySession, baseMs + 7 * msDay), true);

    const manualSession = await createOfflineSessionRecord(
      { id: 'u1', email: 'test@example.com', workshopName: 'ورشة النور' },
      null,
      createdAt
    );
    assert.equal(isOfflineSessionExpired(manualSession, baseMs + 3650 * msDay), false);
    assert.equal(isOfflineSessionExpired(null, baseMs), true);
  });

  it('creates a fingerprinted session record without storing any password field', async () => {
    const userWithExtra = {
      id: 'user-123',
      email: 'Workshop@Example.com',
      workshopName: 'ورشة البسام',
      password: 'should-never-be-saved',
    } as {
      id: string;
      email: string;
      workshopName: string;
      password: string;
    };

    const record = await createOfflineSessionRecord(
      userWithExtra,
      30,
      '2026-02-01T10:00:00.000Z'
    );

    assert.ok(record.sessionFingerprint.length >= 16);
    assert.equal(record.user.id, 'user-123');
    assert.equal(record.user.workshopName, 'ورشة البسام');
    assert.equal('password' in (record as unknown as Record<string, unknown>), false);
    assert.equal('password' in (record.user as unknown as Record<string, unknown>), false);

    saveOfflineSession(record);
    const raw = mockStorage.getItem(OFFLINE_SESSION_STORAGE_KEY) ?? '';
    assert.equal(raw.includes('should-never-be-saved'), false);
    assert.equal(raw.includes('password'), false);
  });

  it('persists, reloads (including needsReauth flag), and clears offline sessions', async () => {
    const record = await createOfflineSessionRecord(
      { id: 'u-99', email: 'a@b.com', workshopName: 'ورشة' },
      30,
      '2026-03-01T00:00:00.000Z'
    );
    record.needsReauth = true;
    record.reauthReason = 'انتهت جلسة الخادم';

    saveOfflineSession(record);
    const loaded = loadOfflineSession();
    assert.ok(loaded);
    assert.equal(loaded.user.id, 'u-99');
    assert.equal(loaded.needsReauth, true);
    assert.equal(loaded.reauthReason, 'انتهت جلسة الخادم');

    clearOfflineSession();
    assert.equal(loadOfflineSession(), null);
  });

  it('saves and restores session duration preferences including null (manual)', () => {
    assert.equal(loadSessionDurationPreference(), 30);
    saveSessionDurationPreference(90);
    assert.equal(loadSessionDurationPreference(), 90);
    saveSessionDurationPreference(null);
    assert.equal(loadSessionDurationPreference(), null);
    saveSessionDurationPreference(7);
    assert.equal(loadSessionDurationPreference(), 7);
  });

  it('classifies network errors separately from invalidated/revoked account errors', () => {
    assert.equal(
      isNetworkAuthError({ message: 'Failed to fetch', name: 'TypeError' }),
      true
    );
    assert.equal(
      isNetworkAuthError({ message: 'AuthRetryableFetchError: timeout' }),
      true
    );
    assert.equal(
      isAccountInvalidError({ message: 'Failed to fetch', name: 'TypeError' }),
      false
    );

    assert.equal(isAccountInvalidError({ status: 401, message: 'Unauthorized' }), true);
    assert.equal(isAccountInvalidError({ status: 403, message: 'Forbidden' }), true);
    assert.equal(
      isAccountInvalidError({ code: 'user_banned', message: 'User is banned' }),
      true
    );
    assert.equal(
      isAccountInvalidError({ message: 'Invalid Refresh Token: Refresh Token Not Found' }),
      true
    );
    assert.equal(
      isAccountInvalidError({ status: 500, message: 'Internal Server Error' }),
      false
    );
  });
});
