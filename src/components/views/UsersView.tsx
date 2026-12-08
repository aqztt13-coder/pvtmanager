import { Edit3, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  PermissionCode,
  PermissionRecord,
  RoleCode,
  RoleRecord,
  UserPermissionOverride,
  UserSummary,
} from '../../types/domain.ts';
import { formatIraqiDateTime } from '../../utils/formatters.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { RolesMatrixView } from './RolesMatrixView.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface UsersViewProps {
  session: AuthenticatedSession;
}

export function UsersView({ session }: UsersViewProps) {
  const { showToast } = useToast();
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>(
    'all'
  );
  const [sortBy, setSortBy] = useState('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserSummary | null>(null);
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formFullName, setFormFullName] = useState('');
  const [formRole, setFormRole] = useState<RoleCode>('engineer');
  const [formDivision, setFormDivision] = useState(session.user.division_name);
  const [formJobTitle, setFormJobTitle] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [savingForm, setSavingForm] = useState(false);

  // Soft Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<UserSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Per-User Permission Overrides Modal
  const [permTarget, setPermTarget] = useState<UserSummary | null>(null);
  const [rolesMatrix, setRolesMatrix] = useState<{
    roles: RoleRecord[];
    allPermissions: PermissionRecord[];
  } | null>(null);
  const [overridesMap, setOverridesMap] = useState<
    Record<string, 'inherit' | 'grant' | 'revoke'>
  >({});
  const [savingPerms, setSavingPerms] = useState(false);

  const canViewUsers = session.permissions.includes('users.view');
  const canCreate = session.permissions.includes('users.create');
  const canUpdate = session.permissions.includes('users.update');
  const canDelete = session.permissions.includes('users.delete');
  const canManageRoles = session.permissions.includes('roles.manage');
  const canViewRoles = session.permissions.includes('roles.view') || canManageRoles;
  const canDelegateRoleManagement = session.user.role_code === 'manager';

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listUsers({
        search,
        roleCode: roleFilter,
        status: statusFilter,
        sortBy,
        sortDir,
        page,
        pageSize,
      });
      setUsers(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل قائمة المستخدمين.'
      );
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, roleFilter, search, sortBy, sortDir, statusFilter]);

  useEffect(() => {
    if (canViewUsers) void fetchUsers();
  }, [fetchUsers, canViewUsers]);

  function openCreateModal() {
    setEditingUser(null);
    setFormUsername('');
    setFormPassword('');
    setFormFullName('');
    setFormRole('engineer');
    setFormDivision(session.user.division_name);
    setFormJobTitle('');
    setFormActive(true);
    setFormOpen(true);
  }

  function openEditModal(user: UserSummary) {
    setEditingUser(user);
    setFormUsername(user.username);
    setFormPassword('');
    setFormFullName(user.full_name);
    setFormRole(user.role_code);
    setFormDivision(user.division_name);
    setFormJobTitle(user.job_title);
    setFormActive(user.is_active === 1);
    setFormOpen(true);
  }

  async function handleSaveUser(e: FormEvent) {
    e.preventDefault();
    setSavingForm(true);
    try {
      if (editingUser) {
        await pvtApi.updateUser(editingUser.id, {
          full_name: formFullName,
          role_code: formRole,
          division_name: formDivision,
          job_title: formJobTitle,
          is_active: formActive,
          new_password: formPassword.trim() ? formPassword : undefined,
        });
        showToast('success', 'تم تحديث بيانات المستخدم بنجاح');
      } else {
        await pvtApi.createUser({
          username: formUsername,
          password: formPassword,
          full_name: formFullName,
          role_code: formRole,
          division_name: formDivision,
          job_title: formJobTitle,
          is_active: formActive,
        });
        showToast('success', 'تم إنشاء حساب المستخدم بنجاح');
      }
      setFormOpen(false);
      await fetchUsers();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ بيانات المستخدم',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingForm(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await pvtApi.softDeleteUser(deleteTarget.id);
      showToast('success', 'تم نقل المستخدم إلى سلة المحذوفات');
      setDeleteTarget(null);
      await fetchUsers();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف المستخدم',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  async function openOverridesModal(user: UserSummary) {
    setPermTarget(user);
    try {
      const [matrix, overrides] = await Promise.all([
        pvtApi.getRolesMatrix(),
        pvtApi.getUserPermissionOverrides(user.id),
      ]);
      setRolesMatrix(matrix);
      const map: Record<string, 'inherit' | 'grant' | 'revoke'> = {};
      for (const perm of matrix.allPermissions) {
        map[perm.code] = 'inherit';
      }
      for (const ov of overrides as UserPermissionOverride[]) {
        map[ov.permission_code] = ov.effect;
      }
      setOverridesMap(map);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل صلاحيات المستخدم',
        err instanceof ApiClientError ? err.message : undefined
      );
      setPermTarget(null);
    }
  }

  async function handleSaveOverrides() {
    if (!permTarget) return;
    setSavingPerms(true);
    try {
      const payload = Object.entries(overridesMap)
        .filter(([, effect]) => effect !== 'inherit')
        .map(([permission_code, effect]) => ({
          permission_code: permission_code as PermissionCode,
          effect: effect as 'grant' | 'revoke',
        }));
      await pvtApi.setUserPermissionOverrides(permTarget.id, payload);
      showToast('success', 'تم حفظ صلاحيات المستخدم المخصصة');
      setPermTarget(null);
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ الصلاحيات',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingPerms(false);
    }
  }

  function handleSortChange(col: string) {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  }

  const columns: DataTableColumn<UserSummary>[] = [
    {
      key: 'full_name',
      header: 'الاسم الكامل',
      sortable: true,
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">
            {row.full_name}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {row.job_title || row.division_name}
          </p>
        </div>
      ),
    },
    {
      key: 'username',
      header: 'اسم المستخدم',
      sortable: true,
      render: (row) => (
        <span dir="ltr" className="font-mono-tabular text-xs font-medium">
          {row.username}
        </span>
      ),
    },
    {
      key: 'role_name_ar',
      header: 'الدور الوظيفي',
      sortable: true,
      render: (row) => (
        <span className="font-medium text-[#0B1F3A] dark:text-[#C89B3C]">
          {row.role_name_ar}
        </span>
      ),
    },
    {
      key: 'is_active',
      header: 'الحالة',
      render: (row) => (
        <span
          className={`text-xs font-semibold ${
            row.is_active === 1
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-amber-700 dark:text-amber-400'
          }`}
        >
          {row.is_active === 1 ? 'نشط' : 'معطل'}
        </span>
      ),
    },
    {
      key: 'last_login_at',
      header: 'آخر دخول',
      render: (row) => (
        <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {formatIraqiDateTime(row.last_login_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'الإجراءات',
      align: 'left',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {canUpdate ? (
            <>
              <button
                type="button"
                onClick={() => openEditModal(row)}
                aria-label={`تعديل ${row.full_name}`}
                className="rounded-md border border-slate-200 p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              {session.permissions.includes('roles.view') ? (
                <button
                  type="button"
                  onClick={() => void openOverridesModal(row)}
                  aria-label={`صلاحيات ${row.full_name}`}
                  className="rounded-md border border-slate-200 p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </>
          ) : null}
          {canDelete && row.id !== session.user.id ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`حذف ${row.full_name}`}
              className="rounded-md border border-slate-200 p-1.5 text-red-600 transition-colors hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  const targetRolePermissions = permTarget
    ? rolesMatrix?.roles.find((r) => r.code === permTarget.role_code)
        ?.permissions ?? []
    : [];

  return (
    <div className="space-y-4">
      {canViewRoles ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <details>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-[#0B1F3A] dark:text-white">
              <span>مصفوفة الأدوار والصلاحيات</span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {canManageRoles ? 'إدارة الصلاحيات حسب الوحدة' : 'عرض الصلاحيات'}
              </span>
            </summary>
            <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
              <RolesMatrixView session={session} />
            </div>
          </details>
        </section>
      ) : null}

      {canViewUsers ? (
      <DataTable
        columns={columns}
        data={users}
        rowKey={(row) => row.id}
        loading={loading}
        error={error}
        onRetry={() => void fetchUsers()}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="ابحث بالاسم أو اسم المستخدم أو المسمى الوظيفي..."
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={handleSortChange}
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              aria-label="تصفية حسب الدور"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">جميع الأدوار</option>
              <option value="manager">مدير</option>
              <option value="engineer">مهندس</option>
              <option value="viewer">مطلع</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(
                  e.target.value as 'all' | 'active' | 'inactive'
                );
                setPage(1);
              }}
              aria-label="تصفية حسب الحالة"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">جميع الحالات</option>
              <option value="active">نشط فقط</option>
              <option value="inactive">معطل فقط</option>
            </select>
          </div>
        }
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E] dark:hover:bg-[#d8ad4d] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة مستخدم</span>
            </button>
          ) : null
        }
      />
      ) : null}

      {/* Create/Edit User Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingUser ? 'تعديل بيانات المستخدم' : 'إضافة مستخدم جديد'}
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="user-form-fullname"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                الاسم الكامل
              </label>
              <input
                id="user-form-fullname"
                type="text"
                required
                value={formFullName}
                onChange={(e) => setFormFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="user-form-username"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                اسم المستخدم
              </label>
              <input
                id="user-form-username"
                type="text"
                dir="ltr"
                required
                disabled={Boolean(editingUser)}
                value={formUsername}
                onChange={(e) => setFormUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="user-form-role"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                الدور الوظيفي
              </label>
              <select
                id="user-form-role"
                value={formRole}
                onChange={(e) => setFormRole(e.target.value as RoleCode)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="manager">مدير</option>
                <option value="engineer">مهندس</option>
                <option value="viewer">مطلع</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="user-form-jobtitle"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                العنوان الوظيفي
              </label>
              <input
                id="user-form-jobtitle"
                type="text"
                value={formJobTitle}
                onChange={(e) => setFormJobTitle(e.target.value)}
                placeholder="مثال: مهندس مختبر موائع"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="user-form-division"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              الشعبة / القسم
            </label>
            <input
              id="user-form-division"
              type="text"
              required
              value={formDivision}
              onChange={(e) => setFormDivision(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="user-form-password"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {editingUser
                ? 'كلمة المرور الجديدة (اتركها فارغة للإبقاء على الحالية)'
                : 'كلمة المرور (8 خانات: حروف إنجليزية وأرقام)'}
            </label>
            <input
              id="user-form-password"
              type="password"
              dir="ltr"
              required={!editingUser}
              value={formPassword}
              onChange={(e) => setFormPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={formActive}
              onChange={(e) => setFormActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>الحساب نشط ويُسمح له بتسجيل الدخول</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingForm}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {savingForm ? 'جاري الحفظ...' : 'حفظ البيانات'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Per-User Permission Overrides Modal */}
      <Modal
        open={Boolean(permTarget)}
        onClose={() => setPermTarget(null)}
        title={`تخصيص الصلاحيات: ${permTarget?.full_name ?? ''}`}
        subtitle={`الدور الأساسي: ${permTarget?.role_name_ar ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        {rolesMatrix ? (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              يرث المستخدم صلاحيات دوره تلقائياً، ويمكنك منح صلاحية إضافية أو
              سحبها بشكل استثنائي لهذا الحساب. تخويل إدارة مصفوفة الأدوار
              (roles.manage) متاح للمدير حصراً، ولا يستطيع المخوّل منح هذا التخويل لمستخدم آخر.
            </p>
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {rolesMatrix.allPermissions.map((perm) => {
                const roleHas = targetRolePermissions.includes(perm.code);
                const val = overridesMap[perm.code] ?? 'inherit';
                const roleManagementLocked =
                  perm.code === 'roles.manage' &&
                  (!canDelegateRoleManagement || permTarget?.role_code === 'manager');
                return (
                  <div
                    key={perm.code}
                    className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {perm.module_ar} — {perm.action_ar}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {perm.description_ar} (افتراضي الدور:{' '}
                        {roleHas ? 'ممنوح' : 'غير ممنوح'})
                      </p>
                    </div>
                    <select
                      disabled={roleManagementLocked}
                      value={val}
                      onChange={(e) =>
                        setOverridesMap((prev) => ({
                          ...prev,
                          [perm.code]: e.target.value as
                            | 'inherit'
                            | 'grant'
                            | 'revoke',
                        }))
                      }
                      className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="inherit">
                        افتراضي الدور ({roleHas ? 'مسموح' : 'مقيد'})
                      </option>
                      <option value="grant">منح استثنائي</option>
                      <option value="revoke">سحب استثنائي</option>
                    </select>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPermTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                إغلاق
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={() => void handleSaveOverrides()}
                className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
              >
                {savingPerms ? 'جاري الحفظ...' : 'حفظ التخصيصات'}
              </button>
            </div>
          </div>
        ) : (
          <p className="py-6 text-center text-xs text-slate-500">
            جاري تحميل المصفوفة...
          </p>
        )}
      </Modal>

      {/* Soft Delete Confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="نقل المستخدم إلى سلة المحذوفات"
        message={`هل تريد نقل حساب (${deleteTarget?.full_name}) إلى سلة المحذوفات؟ سيتم إنهاء جلساته النشطة فوراً ويمكن للمدير استعادته لاحقاً.`}
        confirmLabel="نقل للسلة"
        variant="warning"
        loading={deleting}
      />
    </div>
  );
}
