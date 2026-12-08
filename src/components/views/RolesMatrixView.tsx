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
  'reports_export.view',
  'reports_export.export',
  'backup.view',
  'backup.manage',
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
        manager: new Set(), engineer: new Set(), viewer: new Set(),
      };
      for (const role of data.roles) nextDraft[role.code] = new Set(role.permissions);
      setDraft(nextDraft);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'تعذر تحميل مصفوفة الأدوار والصلاحيات.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadMatrix(); }, [loadMatrix]);

  const permissionGroups = Array.from(permissions.reduce((groups, permission) => {
    const items = groups.get(permission.module_ar) ?? [];
    items.push(permission);
    groups.set(permission.module_ar, items);
    return groups;
  }, new Map<string, PermissionRecord[]>()).entries());

  function togglePermission(roleCode: RoleCode, permCode: PermissionCode) {
    if (!canManage) return;
    if ((roleCode === 'manager' && PROTECTED_MANAGER_PERMS.has(permCode)) ||
        (permCode === 'roles.manage' && roleCode !== 'manager')) return;
    setDraft((prev) => {
      const nextSet = new Set(prev[roleCode]);
      if (nextSet.has(permCode)) nextSet.delete(permCode);
      else nextSet.add(permCode);
      return { ...prev, [roleCode]: nextSet };
    });
  }

  async function saveRole(role: RoleRecord) {
    setSavingRole(role.code);
    try {
      await pvtApi.updateRolePermissions(role.code, Array.from(draft[role.code]));
      showToast('success', `تم حفظ صلاحيات دور (${role.name_ar}) بنجاح`);
      await loadMatrix();
    } catch (err) {
      showToast('error', 'تعذر حفظ صلاحيات الدور', err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSavingRole(null);
    }
  }

  if (loading) return <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />;
  if (error) return <div className="rounded-xl border border-red-200 bg-white p-6 text-center dark:border-red-900/60 dark:bg-slate-900"><p className="text-sm font-semibold text-red-600 dark:text-red-400">{error}</p></div>;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0B1F3A] dark:text-[#C89B3C]" />
          <div>
            <p className="font-bold text-slate-900 dark:text-white">إدارة الصلاحيات حسب الوحدات الرئيسية</p>
            <p className="mt-0.5">افتح عنوان الوحدة لعرض إجراءاتها. الصلاحيات الأساسية للمدير محمية، وتخويل إدارة هذه المصفوفة يكون لمستخدم محدد بواسطة المدير فقط.</p>
          </div>
        </div>
        {canManage ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            {roles.map(role => (
              <button key={role.code} type="button" disabled={savingRole === role.code} onClick={() => void saveRole(role)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#14335C] disabled:opacity-50 dark:bg-[#C89B3C] dark:text-[#08111E]">
                <Save className="h-3.5 w-3.5" />
                <span>{savingRole === role.code ? 'جاري الحفظ...' : `حفظ دور ${role.name_ar}`}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-2">
        {permissionGroups.map(([moduleName, modulePermissions]) => (
          <details key={moduleName} className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <summary className="flex cursor-pointer list-none flex-col gap-2 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-950/40 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-white">{moduleName}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{modulePermissions.length} صلاحية</span>
              </div>
              <div className="flex flex-wrap gap-2 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {roles.map(role => {
                  const granted = modulePermissions.filter(permission => draft[role.code]?.has(permission.code)).length;
                  return <span key={role.code} className="rounded-md bg-slate-100 px-2 py-1 dark:bg-slate-800">{role.name_ar}: {granted}/{modulePermissions.length}</span>;
                })}
              </div>
            </summary>
            <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800">
              <table className="w-full border-collapse text-right text-xs">
                <thead><tr className="bg-slate-50 dark:bg-slate-950/60">
                  <th className="px-4 py-2.5 font-bold text-slate-700 dark:text-slate-200">الإجراء</th>
                  {roles.map(role => <th key={role.code} className="px-4 py-2.5 text-center font-bold text-[#0B1F3A] dark:text-[#C89B3C]">{role.name_ar}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {modulePermissions.map(permission => (
                    <tr key={permission.code} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900 dark:text-white">{permission.action_ar}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{permission.description_ar}</p>
                      </td>
                      {roles.map(role => {
                        const checked = draft[role.code]?.has(permission.code) ?? false;
                        const locked = !canManage ||
                          (role.code === 'manager' && PROTECTED_MANAGER_PERMS.has(permission.code)) ||
                          (permission.code === 'roles.manage' && role.code !== 'manager');
                        return <td key={role.code} className="px-4 py-2.5 text-center">
                          <input type="checkbox" checked={checked} disabled={locked}
                            onChange={() => togglePermission(role.code, permission.code)}
                            aria-label={`${moduleName} ${permission.action_ar} لدور ${role.name_ar}`}
                            className="h-4 w-4 rounded border-slate-300 text-[#0B1F3A] disabled:opacity-60" />
                        </td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
