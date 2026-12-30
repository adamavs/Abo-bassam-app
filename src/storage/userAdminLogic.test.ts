import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AdminUserRecord } from '../types';
import {
  ACCOUNT_BANNED_MESSAGE,
  canDeleteUser,
  canDemoteUser,
  canSuspendUser,
  countActiveAdmins,
  formatLastSeenArabic,
  isAdminUser,
  isPrimaryAdminEmail,
  isSessionRevokedByAdmin,
  isUserCurrentlyOnline,
  normalizeUserRole,
  PRIMARY_ADMIN_EMAIL,
  validateAdminCreateUserForm,
  validateAdminEditUserForm,
} from './userAdminLogic';

function makeUser(overrides: Partial<AdminUserRecord> = {}): AdminUserRecord {
  return {
    id: 'u-1',
    email: 'worker@example.com',
    fullName: 'ورشة',
    role: 'user',
    isActive: true,
    isOnline: false,
    lastSeen: null,
    tokenVersion: 1,
    lastSignInAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('userAdminLogic', () => {
  it('locks sole admin access strictly to shadi999.986@gmail.com and blocks role spoofing', () => {
    assert.equal(PRIMARY_ADMIN_EMAIL, 'shadi999.986@gmail.com');
    assert.equal(isPrimaryAdminEmail('  SHADI999.986@GMAIL.COM  '), true);
    assert.equal(isPrimaryAdminEmail('shadi999@gmail.com'), false);
    assert.equal(isPrimaryAdminEmail('other@gmail.com'), false);

    assert.equal(normalizeUserRole('user', 'shadi999.986@gmail.com'), 'admin');
    assert.equal(normalizeUserRole(undefined, 'Shadi999.986@gmail.com'), 'admin');
    // Forged role: 'admin' from localStorage or metadata must never elevate another account
    assert.equal(normalizeUserRole('admin', 'worker@example.com'), 'user');
    assert.equal(normalizeUserRole('admin', 'shadi999@gmail.com'), 'user');
    assert.equal(isAdminUser({ email: 'shadi999.986@gmail.com', role: 'user' }), true);
    assert.equal(isAdminUser({ email: 'shadi999@gmail.com', role: 'admin' }), false);
    assert.equal(isAdminUser({ email: 'worker@example.com', role: 'admin' }), false);
  });

  it('prevents demoting, suspending, or deleting the sole primary admin account', () => {
    const usersList = [
      makeUser({
        id: 'primary',
        email: 'shadi999.986@gmail.com',
        role: 'admin',
        isActive: true,
      }),
      makeUser({
        id: 'u-2',
        email: 'staff@example.com',
        role: 'user',
        isActive: true,
      }),
    ];

    assert.equal(countActiveAdmins(usersList), 1);
    assert.equal(canDemoteUser(usersList, 'primary').allowed, false);
    assert.equal(canSuspendUser(usersList, 'primary', 'u-2').allowed, false);
    assert.equal(canDeleteUser(usersList, 'primary', 'u-2').allowed, false);

    // Regular users can be suspended/kicked by the admin
    assert.equal(canSuspendUser(usersList, 'u-2', 'primary').allowed, true);
    assert.equal(canDeleteUser(usersList, 'u-2', 'primary').allowed, true);
    // Self-suspend & self-delete remain blocked
    assert.equal(canSuspendUser(usersList, 'u-2', 'u-2').allowed, false);
    assert.equal(canDeleteUser(usersList, 'u-2', 'u-2').allowed, false);
  });

  it('detects revoked sessions and returns exact Arabic ban message', () => {
    assert.equal(
      isSessionRevokedByAdmin(1, { isActive: true, tokenVersion: 1 }).revoked,
      false
    );
    assert.equal(
      isSessionRevokedByAdmin(2, { isActive: true, tokenVersion: 2 }).revoked,
      false
    );

    const suspended = isSessionRevokedByAdmin(1, {
      isActive: false,
      tokenVersion: 1,
    });
    assert.equal(suspended.revoked, true);
    assert.equal(suspended.reason, ACCOUNT_BANNED_MESSAGE);
    assert.equal(suspended.reason, 'تم إيقاف حسابك من قبل الإدارة');

    const forceLoggedOut = isSessionRevokedByAdmin(1, {
      isActive: true,
      tokenVersion: 2,
    });
    assert.equal(forceLoggedOut.revoked, true);
    assert.ok(forceLoggedOut.reason?.includes('تسجيل خروج إجباري'));
  });

  it('evaluates live online/offline presence using Realtime Presence and 75s heartbeat', () => {
    const now = Date.parse('2026-12-30T12:00:00.000Z');
    const presence = new Set(['u-live']);

    const liveUser = makeUser({ id: 'u-live', isOnline: false, lastSeen: null });
    assert.equal(isUserCurrentlyOnline(liveUser, presence, now), true);

    const recentHeartbeat = makeUser({
      id: 'u-hb',
      isOnline: true,
      lastSeen: '2026-12-30T11:59:15.000Z', // 45s ago
    });
    assert.equal(isUserCurrentlyOnline(recentHeartbeat, presence, now), true);

    const staleHeartbeat = makeUser({
      id: 'u-stale',
      isOnline: true,
      lastSeen: '2026-12-30T11:57:00.000Z', // 3m ago
    });
    assert.equal(isUserCurrentlyOnline(staleHeartbeat, presence, now), false);

    const bannedUser = makeUser({
      id: 'u-live',
      isActive: false,
      isOnline: true,
      lastSeen: '2026-12-30T11:59:55.000Z',
    });
    assert.equal(isUserCurrentlyOnline(bannedUser, presence, now), false);

    assert.equal(formatLastSeenArabic('2026-12-30T11:59:40.000Z', now), 'الآن');
    assert.equal(formatLastSeenArabic('2026-12-30T11:58:00.000Z', now), 'منذ دقيقتين');
    assert.equal(formatLastSeenArabic(null, now), 'لم يتصل بعد');
  });

  it('validates admin create and edit user forms properly', () => {
    assert.ok(validateAdminCreateUserForm('', 'a@b.com', '123456', 'user'));
    assert.ok(validateAdminCreateUserForm('أحمد', 'invalid-email', '123456', 'user'));
    assert.ok(validateAdminCreateUserForm('أحمد', 'a@b.com', '123', 'user'));
    assert.equal(validateAdminCreateUserForm('أحمد', 'a@b.com', '123456', 'user'), null);

    assert.ok(validateAdminEditUserForm('', 'user'));
    assert.equal(validateAdminEditUserForm('ورشة النور', 'user'), null);
  });
});
