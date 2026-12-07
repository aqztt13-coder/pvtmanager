import { CheckSquare, FileCheck2, Save, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  DocTypeScopeMode,
  EmployeeDocRequirementRecord,
  EmployeeFilePermissionPolicy,
  EmployeeRecord,
  EmployeeScopeMode,
  LookupValueRecord,
} from '../../types/domain.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface FilePermissionsMatrixModalProps {
  open: boolean;
  onClose: () => void;
  employees: EmployeeRecord[];
  departments: LookupValueRecord[];
  docTypes: LookupValueRecord[];
  onUpdated: () => Promise<void>;
}

export function FilePermissionsMatrixModal({
  open,
  onClose,
  employees,
  departments,
  docTypes,
  onUpdated,
}: FilePermissionsMatrixModalProps) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'matrix' | 'requirements'>('matrix');
  const [loading, setLoading] = useState(false);
  const [policies, setPolicies] = useState<EmployeeFilePermissionPolicy[]>([]);
  const [requirements, setRequirements] = useState<
    EmployeeDocRequirementRecord[]
  >([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pols, reqs] = await Promise.all([
        pvtApi.listFilePermissionPolicies(),
        pvtApi.listDocRequirements(),
      ]);
      setPolicies(pols);
      setRequirements(reqs);
      const nonManager = pols.find((p) => p.role_code !== 'manager');
      setSelectedUserId((prev) =>
        prev && pols.some((p) => p.user_id === prev)
          ? prev
          : nonManager?.user_id ?? pols[0]?.user_id ?? null
      );
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل مصفوفة صلاحيات الملف الرقمي',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (open) {
      void loadData();
    }
  }, [open, loadData]);

  const activePolicy =
    policies.find((p) => p.user_id === selectedUserId) ?? null;

  function patchActivePolicy(
    patch: Partial<EmployeeFilePermissionPolicy>
  ): void {
    if (!activePolicy) return;
    setPolicies((prev) =>
      prev.map((p) =>
        p.user_id === activePolicy.user_id ? { ...p, ...patch } : p
      )
    );
  }

  function toggleArrayNumber(arr: number[], id: number): number[] {
    return arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
  }

  function toggleArrayString(arr: string[], val: string): string[] {
    return arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];
  }

  async function handleSavePolicy() {
    if (!activePolicy || activePolicy.role_code === 'manager') return;
    setSaving(true);
    try {
      const updated = await pvtApi.setFilePermissionPolicy(
        activePolicy.user_id,
        {
          can_view: activePolicy.can_view,
          can_add: activePolicy.can_add,
          can_edit: activePolicy.can_edit,
          can_delete: activePolicy.can_delete,
          can_download: activePolicy.can_download,
          can_print: activePolicy.can_print,
          employee_scope_mode: activePolicy.employee_scope_mode,
          allowed_employee_ids: activePolicy.allowed_employee_ids,
          allowed_departments: activePolicy.allowed_departments,
          doc_type_scope_mode: activePolicy.doc_type_scope_mode,
          allowed_doc_types: activePolicy.allowed_doc_types,
        }
      );
      setPolicies((prev) =>
        prev.map((p) => (p.user_id === updated.user_id ? updated : p))
      );
      showToast('success', 'تم حفظ مصفوفة الصلاحيات ثنائية الأبعاد بنجاح');
      await onUpdated();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ الصلاحيات',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleRequired(code: string, isRequired: boolean) {
    try {
      const updated = await pvtApi.setDocRequirement(code, isRequired);
      setRequirements(updated);
      showToast('success', 'تم تحديث متطلبات الوثائق الإلزامية');
      await onUpdated();
    } catch (err) {
      showToast(
        'error',
        'تعذر تحديث الإلزامية',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="صلاحيات الملف الرقمي ثنائية الأبعاد والوثائق الإلزامية"
      subtitle="يتحكم المدير العام بصلاحيات الإجراءات ونطاق الموظفين وأنواع الوثائق المسموح بها لكل مستخدم"
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="flex gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('matrix')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subTab === 'matrix'
                ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            مصفوفة الصلاحيات ثنائية الأبعاد (2D)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('requirements')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subTab === 'requirements'
                ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            الوثائق الإلزامية في الملف الرقمي
          </button>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            جاري تحميل البيانات...
          </div>
        ) : subTab === 'matrix' ? (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                اختر حساب المستخدم:
              </label>
              <select
                value={selectedUserId ?? ''}
                onChange={(e) => setSelectedUserId(Number(e.target.value))}
                aria-label="اختيار المستخدم لإدارة صلاحيات الملف الرقمي"
                className="min-w-[260px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
              >
                {policies.map((p) => (
                  <option key={p.user_id} value={p.user_id}>
                    {p.full_name} ({p.username}) —{' '}
                    {p.role_code === 'manager'
                      ? 'مدير (صلاحية شاملة)'
                      : p.role_code === 'engineer'
                        ? 'مهندس'
                        : 'مشاهد'}
                  </option>
                ))}
              </select>
            </div>

            {activePolicy ? (
              activePolicy.role_code === 'manager' ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                  يمتلك حساب المدير العام صلاحيات كاملة غير قابلة للتقييد على جميع الملفات الرقمية وأنواع الوثائق.
                </div>
              ) : (
                <div className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  {/* Dimension 1: Actions */}
                  <div>
                    <h4 className="mb-2 flex items-center gap-1.5 font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                      <CheckSquare className="h-4 w-4" />
                      البُعد الأول: صلاحيات الإجراءات (Actions)
                    </h4>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
                      {(
                        [
                          ['can_view', 'عرض'],
                          ['can_add', 'إضافة'],
                          ['can_edit', 'تعديل'],
                          ['can_delete', 'حذف'],
                          ['can_download', 'تنزيل'],
                          ['can_print', 'طباعة'],
                        ] as const
                      ).map(([field, label]) => (
                        <label
                          key={field}
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-semibold dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(activePolicy[field])}
                            onChange={(e) =>
                              patchActivePolicy({ [field]: e.target.checked })
                            }
                            className="h-4 w-4 accent-[#0B1F3A]"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Dimension 2A: Employee Scope */}
                  <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <h4 className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                      البُعد الثاني (أ): نطاق الوصول إلى الموظفين / الأقسام
                    </h4>
                    <div className="flex flex-wrap gap-3">
                      {(
                        [
                          ['all', 'جميع الموظفين'],
                          ['departments', 'أقسام / شعب محددة'],
                          ['specific_employees', 'موظفين محددين بالاسم'],
                        ] as const
                      ).map(([mode, label]) => (
                        <label
                          key={mode}
                          className="flex cursor-pointer items-center gap-1.5 font-medium"
                        >
                          <input
                            type="radio"
                            name="empScopeMode"
                            checked={activePolicy.employee_scope_mode === mode}
                            onChange={() =>
                              patchActivePolicy({
                                employee_scope_mode: mode as EmployeeScopeMode,
                              })
                            }
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>

                    {activePolicy.employee_scope_mode === 'departments' ? (
                      <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/50">
                        {departments.map((dept) => (
                          <label
                            key={dept.code}
                            className="flex cursor-pointer items-center gap-2"
                          >
                            <input
                              type="checkbox"
                              checked={activePolicy.allowed_departments.includes(
                                dept.label_ar
                              )}
                              onChange={() =>
                                patchActivePolicy({
                                  allowed_departments: toggleArrayString(
                                    activePolicy.allowed_departments,
                                    dept.label_ar
                                  ),
                                })
                              }
                            />
                            <span>{dept.label_ar}</span>
                          </label>
                        ))}
                      </div>
                    ) : null}

                    {activePolicy.employee_scope_mode === 'specific_employees' ? (
                      <div className="grid max-h-40 grid-cols-1 gap-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/50">
                        {employees.length === 0 ? (
                          <p className="text-slate-500">
                            لا يوجد موظفون مسجلون حالياً.
                          </p>
                        ) : (
                          employees.map((emp) => (
                            <label
                              key={emp.id}
                              className="flex cursor-pointer items-center gap-2"
                            >
                              <input
                                type="checkbox"
                                checked={activePolicy.allowed_employee_ids.includes(
                                  emp.id
                                )}
                                onChange={() =>
                                  patchActivePolicy({
                                    allowed_employee_ids: toggleArrayNumber(
                                      activePolicy.allowed_employee_ids,
                                      emp.id
                                    ),
                                  })
                                }
                              />
                              <span>
                                {emp.full_name} ({emp.employee_code})
                              </span>
                            </label>
                          ))
                        )}
                      </div>
                    ) : null}
                  </div>

                  {/* Dimension 2B: Document Types Scope */}
                  <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <h4 className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                      البُعد الثاني (ب): نطاق أنواع الوثائق المسموح بها
                    </h4>
                    <div className="flex flex-wrap gap-3">
                      {(
                        [
                          ['all', 'جميع أنواع الوثائق'],
                          ['specific_types', 'أنواع وثائق محددة فقط'],
                        ] as const
                      ).map(([mode, label]) => (
                        <label
                          key={mode}
                          className="flex cursor-pointer items-center gap-1.5 font-medium"
                        >
                          <input
                            type="radio"
                            name="docScopeMode"
                            checked={activePolicy.doc_type_scope_mode === mode}
                            onChange={() =>
                              patchActivePolicy({
                                doc_type_scope_mode: mode as DocTypeScopeMode,
                              })
                            }
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>

                    {activePolicy.doc_type_scope_mode === 'specific_types' ? (
                      <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/50">
                        {docTypes.map((dt) => (
                          <label
                            key={dt.code}
                            className="flex cursor-pointer items-center gap-2"
                          >
                            <input
                              type="checkbox"
                              checked={activePolicy.allowed_doc_types.includes(
                                dt.code
                              )}
                              onChange={() =>
                                patchActivePolicy({
                                  allowed_doc_types: toggleArrayString(
                                    activePolicy.allowed_doc_types,
                                    dt.code
                                  ),
                                })
                              }
                            />
                            <span>{dt.label_ar}</span>
                          </label>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSavePolicy()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#13325c] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E]"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>
                        {saving ? 'جاري الحفظ...' : 'حفظ سياسة المستخدم'}
                      </span>
                    </button>
                  </div>
                </div>
              )
            ) : null}
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            <p className="text-slate-600 dark:text-slate-400">
              حدد الوثائق الإلزامية التي تظهر تلقائياً في متابعة اكتمال الملف الرقمي لكل موظف:
            </p>
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {requirements.map((req) => (
                <div
                  key={req.doc_type_code}
                  className="flex items-center justify-between px-4 py-3"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {req.label_ar}
                    </p>
                    <p
                      dir="ltr"
                      className="font-mono-tabular text-[11px] text-slate-500"
                    >
                      {req.doc_type_code}
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={req.is_required === 1}
                      onChange={(e) =>
                        void handleToggleRequired(
                          req.doc_type_code,
                          e.target.checked
                        )
                      }
                      className="h-4 w-4 accent-[#0B1F3A]"
                    />
                    <span>
                      {req.is_required === 1 ? 'وثيقة إلزامية' : 'اختيارية'}
                    </span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
