import { Save, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  PermissionCode,
  PermissionRecord,
  RoleCode,
  RoleRecord,
} from '../../types/domain.ts';
import { useToast } from '../ui/ToastProvider.tsx';

interface RolesMatrixViewProps {
  session: AuthenticatedSession;
}

const PROTECTED_MANAGER_PERMS = new Set<PermissionCode>([
  'dashboard.view',
  'users.view',
  'users.update',
  'roles.view',
  'roles.manage',
  'settings.view',
  'settings.manage',
]);

export function RolesMatrixView({ session }: RolesMatrixViewProps) {
  const { showToast } = useToast();
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [permissions, setPermissions] = useState<PermissionRecord[]>([]);
  const [draft, setDraft] = useState<Record<RoleCode, Set<PermissionCode>>>({
    manager: new Set(),
    engineer: new Set(),
    viewer: new Set(),
  });
  const [loading, setLoading] = useState(true);
  const [savingRole, setSavingRole] = useState<RoleCode | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canManage = session.permissions.includes('roles.manage');

  const loadMatrix = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await pvtApi.getRolesMatrix();
      setRoles(data.roles);
      setPermissions(data.allPermissions);
      const nextDraft: Record<RoleCode, Set<PermissionCode>> = {
        manager: new Set(),
        engineer: new Set(),
        viewer: new Set(),
      };
      for (const role of data.roles) {
        nextDraft[role.code] = new Set(role.permissions);
      }
      setDraft(nextDraft);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل مصفوفة الأدوار والصلاحيات.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatrix();
  }, [loadMatrix]);

  function togglePermission(roleCode: RoleCode, permCode: PermissionCode) {
    if (!canManage) return;
    if (roleCode === 'manager' && PROTECTED_MANAGER_PERMS.has(permCode)) {
      return;
    }
    setDraft((prev) => {
      const nextSet = new Set(prev[roleCode]);
      if (nextSet.has(permCode)) {
        nextSet.delete(permCode);
      } else {
        nextSet.add(permCode);
      }
      return { ...prev, [roleCode]: nextSet };
    });
  }

  async function saveRole(role: RoleRecord) {
    setSavingRole(role.code);
    try {
      await pvtApi.updateRolePermissions(
        role.code,
        Array.from(draft[role.code])
      );
      showToast('success', `تم حفظ صلاحيات دور (${role.name_ar}) بنجاح`);
      await loadMatrix();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ صلاحيات الدور',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingRole(null);
    }
  }

  if (loading) {
    return (
      <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-6 text-center dark:border-red-900/60 dark:bg-slate-900">
        <p className="text-sm font-semibold text-red-600 dark:text-red-400">
          {error}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0B1F3A] dark:text-[#C89B3C]" />
        <div>
          <p className="font-bold text-slate-900 dark:text-white">
            حوكمة الصلاحيات على مستوى نواة النظام
          </p>
          <p className="mt-0.5">
            يتم فرض جميع الصلاحيات مباشرة داخل طبقة العمليات الرئيسية في النظام
            وليس في الواجهة فقط. الصلاحيات الإدارية الجوهرية لدور (مدير) محمية
            تلقائياً لمنع فقدان الوصول الإداري.
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-right text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60">
                <th className="px-4 py-3 text-xs font-bold text-slate-700 dark:text-slate-200">
                  الوحدة / الصلاحية
                </th>
                {roles.map((role) => (
                  <th
                    key={role.code}
                    className="px-4 py-3 text-center text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]"
                  >
                    <div>{role.name_ar}</div>
                    {canManage ? (
                      <button
                        type="button"
                        disabled={savingRole === role.code}
                        onClick={() => void saveRole(role)}
                        className="mt-2 inline-flex items-center gap-1 rounded-md bg-[#0B1F3A] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#14335C] disabled:opacity-50 dark:bg-[#C89B3C] dark:text-[#08111E]"
                      >
                        <Save className="h-3 w-3" />
                        <span>
                          {savingRole === role.code ? 'حفظ...' : 'حفظ الدور'}
                        </span>
                      </button>
                    ) : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {permissions.map((perm) => (
                <tr
                  key={perm.code}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {perm.module_ar} · {perm.action_ar}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {perm.description_ar}
                    </p>
                  </td>
                  {roles.map((role) => {
                    const checked = draft[role.code]?.has(perm.code) ?? false;
                    const locked =
                      !canManage ||
                      (role.code === 'manager' &&
                        PROTECTED_MANAGER_PERMS.has(perm.code));
                    return (
                      <td key={role.code} className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked}
                          onChange={() =>
                            togglePermission(role.code, perm.code)
                          }
                          aria-label={`${perm.module_ar} ${perm.action_ar} لدور ${role.name_ar}`}
                          className="h-4 w-4 rounded border-slate-300 text-[#0B1F3A] disabled:opacity-60"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
