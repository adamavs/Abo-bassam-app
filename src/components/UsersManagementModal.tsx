import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  adminCreateUser,
  adminListUsers,
  adminRevokeUserSessions,
  adminSendPasswordReset,
  adminSetUserActive,
  adminUpdateUserProfile,
} from '../storage/adminUsers';
import {
  canSuspendUser,
  formatArabicDateTime,
  formatLastSeenArabic,
  isPrimaryAdminEmail,
  isUserCurrentlyOnline,
  PRIMARY_ADMIN_EMAIL,
} from '../storage/userAdminLogic';
import type {
  AdminUserRecord,
  AuthUser,
  CloudSyncSettings,
  ToastMessage,
  UserRole,
} from '../types';

interface UsersManagementModalProps {
  open: boolean;
  currentUser: AuthUser;
  cloudSync: CloudSyncSettings;
  isOnline: boolean;
  serverAdminVerified: boolean;
  onlinePresenceIds: ReadonlySet<string>;
  realtimeTick?: number;
  onClose: () => void;
  onNotify: (msg: string, type?: ToastMessage['type']) => void;
  onSelfUpdated?: (patch: Partial<AuthUser>) => void;
}

type RoleFilter = 'all' | UserRole;
type StatusFilter = 'all' | 'active' | 'suspended' | 'online';

export function UsersManagementModal({
  open,
  currentUser,
  cloudSync,
  isOnline,
  serverAdminVerified,
  onlinePresenceIds,
  realtimeTick = 0,
  onClose,
  onNotify,
  onSelfUpdated,
}: UsersManagementModalProps) {
  // Strictly requires BOTH the immutable admin email AND fresh in-memory server is_admin() verification
  const authorized = isPrimaryAdminEmail(currentUser.email) && serverAdminVerified;

  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missingSchema, setMissingSchema] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Create form state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit form state
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Confirmation dialog state
  const [pendingAction, setPendingAction] = useState<{
    type: 'suspend' | 'revoke';
    user: AdminUserRecord;
  } | null>(null);

  const loadUsers = useCallback(async () => {
    if (!authorized) return;
    if (!isOnline) {
      setError('يتطلب عرض وإدارة حسابات المستخدمين اتصالاً بالإنترنت.');
      return;
    }
    setLoading(true);
    setError(null);
    setMissingSchema(false);
    try {
      const res = await adminListUsers(cloudSync);
      if (!res.ok) {
        setError(res.error ?? 'تعذر تحميل قائمة المستخدمين.');
        setMissingSchema(Boolean(res.missingSchema));
        return;
      }
      setUsers(res.users);
    } finally {
      setLoading(false);
    }
  }, [authorized, isOnline, cloudSync]);

  useEffect(() => {
    if (open && authorized) {
      void loadUsers();
    }
  }, [open, authorized, realtimeTick, loadUsers]);

  // Keep relative last_seen labels and 75s online staleness fresh while panel is open
  useEffect(() => {
    if (!open || !authorized) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [open, authorized]);

  const stats = useMemo(() => {
    const total = users.length;
    const onlineCount = users.filter((u) =>
      isUserCurrentlyOnline(u, onlinePresenceIds, nowMs)
    ).length;
    const activeCount = users.filter((u) => u.isActive).length;
    const suspendedCount = total - activeCount;
    return { total, onlineCount, activeCount, suspendedCount };
  }, [users, onlinePresenceIds, nowMs]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.isActive) return false;
      if (statusFilter === 'suspended' && u.isActive) return false;
      if (
        statusFilter === 'online' &&
        !isUserCurrentlyOnline(u, onlinePresenceIds, nowMs)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter, onlinePresenceIds, nowMs]);

  if (!open) return null;

  // Defense-in-depth route guard: never render user management UI to non-admins
  if (!authorized) {
    return (
      <div
        className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="users-denied-title"
      >
        <div className="bg-white border border-red-200 rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4 text-center">
          <div className="w-12 h-12 rounded-xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 id="users-denied-title" className="text-lg font-extrabold text-slate-900">
            غير مصرح بالوصول
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            شاشة «إدارة المستخدمين» مخصصة فقط لحساب المدير الرئيسي ({PRIMARY_ADMIN_EMAIL}) بعد التحقق من الخادم.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors"
          >
            العودة للواجهة الرئيسية
          </button>
        </div>
      </div>
    );
  }

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!isOnline) {
      setCreateError('يتطلب إنشاء مستخدم جديد اتصالاً بالإنترنت.');
      return;
    }
    setCreating(true);
    try {
      const res = await adminCreateUser(
        {
          fullName: newName,
          email: newEmail,
          initialPassword: newPassword,
          role: 'user',
        },
        cloudSync
      );
      if (!res.ok) {
        setCreateError(res.error ?? 'تعذر إنشاء المستخدم.');
        if (res.missingSchema) setMissingSchema(true);
        return;
      }
      onNotify(res.message ?? 'تم إضافة المستخدم بنجاح.');
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setShowCreate(false);
      await loadUsers();
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (target: AdminUserRecord) => {
    setEditingUser(target);
    setEditName(target.fullName);
    setEditError(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);
    if (!isOnline) {
      setEditError('يتطلب تعديل بيانات المستخدم اتصالاً بالإنترنت.');
      return;
    }

    const effectiveRole: UserRole = isPrimaryAdminEmail(editingUser.email)
      ? 'admin'
      : 'user';

    setSavingEdit(true);
    try {
      const res = await adminUpdateUserProfile(
        editingUser.id,
        editName,
        effectiveRole,
        cloudSync
      );
      if (!res.ok) {
        setEditError(res.error ?? 'تعذر حفظ التعديلات.');
        return;
      }
      if (editingUser.id === currentUser.id) {
        onSelfUpdated?.({ workshopName: editName.trim(), role: effectiveRole });
      }
      onNotify(res.message ?? 'تم تحديث بيانات المستخدم بنجاح.');
      setEditingUser(null);
      await loadUsers();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (target: AdminUserRecord, nextActive: boolean) => {
    if (!nextActive) {
      const guard = canSuspendUser(users, target.id, currentUser.id);
      if (!guard.allowed) {
        onNotify(guard.reason ?? 'لا يمكن إيقاف هذا الحساب.', 'warning');
        return;
      }
    }
    setBusyUserId(target.id);
    try {
      const res = await adminSetUserActive(target.id, nextActive, cloudSync);
      if (!res.ok) {
        onNotify(res.error ?? 'تعذر تغيير حالة الحساب.', 'error');
        return;
      }
      onNotify(res.message ?? 'تم تحديث حالة الحساب.', nextActive ? 'success' : 'warning');
      await loadUsers();
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRevokeSessions = async (target: AdminUserRecord) => {
    setBusyUserId(target.id);
    try {
      const res = await adminRevokeUserSessions(target.id, cloudSync);
      if (!res.ok) {
        onNotify(res.error ?? 'تعذر إنهاء الجلسات.', 'error');
        return;
      }
      if (target.id === currentUser.id && typeof res.nextTokenVersion === 'number') {
        onSelfUpdated?.({ tokenVersion: res.nextTokenVersion });
      }
      onNotify(res.message ?? 'تم إنهاء جلسات المستخدم بنجاح.', 'info');
      await loadUsers();
    } finally {
      setBusyUserId(null);
    }
  };

  const handlePasswordReset = async (target: AdminUserRecord) => {
    if (!isOnline) {
      onNotify('يتطلب إرسال رابط إعادة التعيين اتصالاً بالإنترنت.', 'warning');
      return;
    }
    setBusyUserId(target.id);
    try {
      const res = await adminSendPasswordReset(target.email, cloudSync);
      if (!res.ok) {
        onNotify(res.error ?? 'تعذر إرسال رابط إعادة تعيين كلمة المرور.', 'error');
        return;
      }
      onNotify(res.message ?? 'تم إرسال رابط إعادة تعيين كلمة المرور بنجاح.');
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="users-mgmt-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="users-mgmt-title" className="text-base sm:text-lg font-extrabold truncate">
                إدارة المستخدمين والصلاحيات
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                لوحة محمية للمدير الرئيسي ({PRIMARY_ADMIN_EMAIL})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق إدارة المستخدمين"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] font-bold text-slate-500">إجمالي الحسابات</div>
              <div className="text-2xl font-extrabold font-mono-num text-slate-900 mt-1">
                {stats.total}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span>أونلاين الآن</span>
              </div>
              <div className="text-2xl font-extrabold font-mono-num text-emerald-700 mt-1">
                {stats.onlineCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] font-bold text-slate-700">حسابات مفعّلة</div>
              <div className="text-2xl font-extrabold font-mono-num text-slate-900 mt-1">
                {stats.activeCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <div className="text-[11px] font-bold text-red-700">موقوف / مطرود</div>
              <div className="text-2xl font-extrabold font-mono-num text-red-700 mt-1">
                {stats.suspendedCount}
              </div>
            </div>
          </div>

          {!isOnline && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs sm:text-sm text-amber-950 font-semibold"
            >
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                أنت في وضع الأوفلاين. يلزم توفر الإنترنت لجلب قائمة المستخدمين أو تنفيذ
                إجراءات الإيقاف والطرد الفوري على الخادم.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-900 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">{error}</div>
                {missingSchema && (
                  <p className="text-xs text-red-800">
                    افتح ملف <code className="font-mono-num bg-red-100 px-1.5 py-0.5 rounded">supabase_schema.sql</code>{' '}
                    في جذر المشروع، انسخ محتواه بالكامل ونفّذه في Supabase SQL Editor لتفعيل جدول{' '}
                    <code className="font-mono-num bg-red-100 px-1.5 py-0.5 rounded">user_access_control</code>{' '}
                    ودالة <code className="font-mono-num bg-red-100 px-1.5 py-0.5 rounded">is_admin()</code> وخدمة Realtime.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="بحث بالاسم أو البريد..."
                  className="w-full pr-9 pl-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
                aria-label="تصفية حسب الدور"
                className="px-3 py-2 text-xs font-bold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">كل الأدوار</option>
                <option value="admin">مدير (Admin)</option>
                <option value="user">مستخدم (User)</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                aria-label="تصفية حسب الحالة"
                className="px-3 py-2 text-xs font-bold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">كل الحالات</option>
                <option value="online">أونلاين الآن</option>
                <option value="active">مفعّل فقط</option>
                <option value="suspended">موقوف/مطرود فقط</option>
              </select>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadUsers()}
                disabled={loading || !isOnline}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowCreate((prev) => !prev);
                  setCreateError(null);
                }}
                disabled={!isOnline}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة مستخدم جديد</span>
              </button>
            </div>
          </div>

          {/* Create User Panel */}
          {showCreate && (
            <form
              onSubmit={handleCreateSubmit}
              className="bg-white border border-amber-300 rounded-xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <UserPlus className="w-4 h-4 text-amber-600" />
                  <span>إضافة حساب مستخدم جديد</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  إلغاء
                </button>
              </div>

              {createError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    الاسم / اسم الورشة
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="مثال: أحمد — ورشة السلام"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    البريد الإلكتروني
                  </label>
                  <input
                    type="email"
                    dir="ltr"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="user@example.com"
                    className="w-full px-3 py-2 text-sm font-mono-num text-left border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    كلمة المرور الأولية
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="6 أحرف على الأقل"
                    className="w-full px-3 py-2 text-sm text-left border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-slate-500">
                  تُنشأ الحسابات الجديدة بصلاحية مستخدم عادي فقط؛ حساب المدير الوحيد هو {PRIMARY_ADMIN_EMAIL}.
                </p>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {creating && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{creating ? 'جاري الإنشاء...' : 'حفظ وإضافة الحساب'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Users Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-slate-200 text-xs">
                    <th className="py-3 px-4 font-bold">اسم الورشة / المستخدم</th>
                    <th className="py-3 px-4 font-bold">البريد الإلكتروني</th>
                    <th className="py-3 px-3 font-bold text-center">حالة الاتصال وآخر ظهور</th>
                    <th className="py-3 px-3 font-bold text-center">حالة الحساب</th>
                    <th className="py-3 px-3 font-bold text-center">الدور</th>
                    <th className="py-3 px-4 font-bold text-center">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                  {loading && users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        <div className="inline-flex items-center gap-2 font-semibold">
                          <RefreshCw className="w-4 h-4 animate-spin text-amber-500" />
                          <span>جاري تحميل المستخدمين...</span>
                        </div>
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500 font-semibold">
                        لا توجد حسابات مطابقة للبحث الحالي.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const isPrimary = isPrimaryAdminEmail(u.email);
                      const isSelf = u.id === currentUser.id;
                      const isOnlineNow = isUserCurrentlyOnline(
                        u,
                        onlinePresenceIds,
                        nowMs
                      );
                      const lastSeenIso = u.lastSeen ?? u.lastSignInAt;
                      const suspendCheck = canSuspendUser(users, u.id, currentUser.id);
                      const isBusy = busyUserId === u.id;

                      return (
                        <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-4 font-bold text-slate-900">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{u.fullName || '—'}</span>
                              {isPrimary && (
                                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                  المدير الوحيد
                                </span>
                              )}
                              {isSelf && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                                  حسابك
                                </span>
                              )}
                            </div>
                          </td>
                          <td
                            dir="ltr"
                            className="py-3 px-4 text-left font-mono-num text-xs text-slate-700"
                          >
                            {u.email}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${
                                  isOnlineNow ? 'text-emerald-700' : 'text-slate-500'
                                }`}
                              >
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                    isOnlineNow
                                      ? 'bg-emerald-500 ring-2 ring-emerald-200'
                                      : 'bg-slate-400'
                                  }`}
                                />
                                <span>{isOnlineNow ? 'أونلاين' : 'أوفلاين'}</span>
                              </span>
                              <span
                                title={formatArabicDateTime(lastSeenIso)}
                                className="text-[11px] text-slate-500"
                              >
                                {isOnlineNow
                                  ? 'متصل الآن'
                                  : `آخر ظهور: ${formatLastSeenArabic(lastSeenIso, nowMs)}`}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${
                                u.isActive
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {u.isActive ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <UserX className="w-3 h-3" />
                              )}
                              <span>{u.isActive ? 'مفعّل' : 'موقوف/مطرود'}</span>
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                isPrimary
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {isPrimary && <Shield className="w-3 h-3" />}
                              <span>{isPrimary ? 'مدير' : 'مستخدم'}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-center gap-1 flex-wrap">
                              <button
                                type="button"
                                disabled={isBusy || !isOnline}
                                onClick={() => openEdit(u)}
                                title="تعديل اسم الورشة"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>تعديل</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy || !isOnline}
                                onClick={() => void handlePasswordReset(u)}
                                title="إرسال رابط إعادة تعيين كلمة المرور للبريد"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-blue-800 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 rounded-md transition-colors"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>إعادة تعيين</span>
                              </button>

                              {!isPrimary &&
                                (u.isActive ? (
                                  <button
                                    type="button"
                                    disabled={isBusy || !isOnline || !suspendCheck.allowed}
                                    title={
                                      suspendCheck.allowed
                                        ? 'إيقاف الحساب وطرد المستخدم فوراً عبر Realtime'
                                        : suspendCheck.reason
                                    }
                                    onClick={() => setPendingAction({ type: 'suspend', user: u })}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-extrabold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-md transition-colors"
                                  >
                                    <UserX className="w-3 h-3" />
                                    <span>إيقاف وطرد</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy || !isOnline}
                                    onClick={() => void handleToggleActive(u, true)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 disabled:opacity-50 rounded-md transition-colors"
                                  >
                                    <UserCheck className="w-3 h-3" />
                                    <span>إعادة تفعيل</span>
                                  </button>
                                ))}

                              <button
                                type="button"
                                disabled={isBusy || !isOnline}
                                onClick={() => setPendingAction({ type: 'revoke', user: u })}
                                title="تسجيل خروج إجباري من جميع الأجهزة"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 rounded-md transition-colors"
                              >
                                <LogOut className="w-3 h-3" />
                                <span>خروج إجباري</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-600 leading-relaxed flex items-start gap-2.5">
            <Shield className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
            <span>
              يتم تحديث حالة الاتصال وآخر ظهور (<strong className="font-mono-num">last_seen</strong>) كل 30 ثانية عبر{' '}
              <strong>Realtime Presence</strong> وجدول <strong className="font-mono-num">public.user_access_control</strong>.
              عند ضغط <strong>«إيقاف وطرد»</strong> يُحدَّث <strong className="font-mono-num">is_active = false</strong> وتُرسل
              إشارة فورية لإخراج المستخدم ومسح جلسته المحلية (وإذا كان أوفلاين يُمنع فور اتصاله بالإنترنت مع بقاء مسوداته المحلية محفوظة).
            </span>
          </div>
        </div>
      </div>

      {/* Edit User Sub-Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleEditSubmit}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                تعديل بيانات المستخدم
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div dir="ltr" className="text-xs font-mono-num text-slate-500 text-left">
              {editingUser.email}
            </div>

            {editError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
                {editError}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                الاسم / اسم الورشة
              </label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              {isPrimaryAdminEmail(editingUser.email)
                ? 'هذا هو حساب المدير الوحيد للنظام ولا يمكن تغيير صلاحيته أو إيقافه.'
                : `صلاحية هذا الحساب: مستخدم عادي (المدير الوحيد للنظام هو ${PRIMARY_ADMIN_EMAIL}).`}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 rounded-lg"
              >
                {savingEdit && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>حفظ التعديلات</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Sub-Modal for Suspend / Force Logout */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-extrabold text-slate-900">
              {pendingAction.type === 'suspend'
                ? 'تأكيد إيقاف وطرد المستخدم'
                : 'تأكيد تسجيل الخروج الإجباري'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {pendingAction.type === 'suspend'
                ? `هل تريد إيقاف وطرد «${pendingAction.user.fullName || pendingAction.user.email}»؟ سيتم ضبط is_active = false وإرسال إشارة خروج فورية لمسح جلسته المحلية الآن (أو فور عودته للإنترنت) مع حفظ مسوداته المحلية.`
                : `هل تريد إنهاء جميع جلسات «${pendingAction.user.fullName || pendingAction.user.email}» على كل الأجهزة؟ سيُلزَم بتسجيل الدخول مجدداً دون فقدان مسوداته المحلية.`}
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = pendingAction;
                  setPendingAction(null);
                  if (act.type === 'suspend') {
                    void handleToggleActive(act.user, false);
                  } else {
                    void handleRevokeSessions(act.user);
                  }
                }}
                className={`px-4 py-2 text-xs font-extrabold text-white rounded-lg ${
                  pendingAction.type === 'suspend'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {pendingAction.type === 'suspend' ? 'نعم، إيقاف وطرد' : 'نعم، إنهاء الجلسات'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
