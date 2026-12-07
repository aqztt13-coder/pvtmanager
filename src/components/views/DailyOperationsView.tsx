import {
  ClipboardCheck,
  Eye,
  Pencil,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  BootStatus,
  DailyOperationRecord,
  EmployeeRecord,
  LookupValueRecord,
  OperationStatus,
} from '../../types/domain.ts';
import {
  DEFAULT_DIVISION_CREST,
  formatIraqiDate,
  OPERATION_STATUS_LABELS,
} from '../../utils/formatters.ts';
import { OperationDetailModal } from '../operations/OperationDetailModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface DailyOperationsViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

export function DailyOperationsView({
  session,
  bootStatus,
  focusRequest,
}: DailyOperationsViewProps) {
  const { showToast } = useToast();

  const [items, setItems] = useState<DailyOperationRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<OperationStatus | 'all'>(
    'all'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [opTypes, setOpTypes] = useState<LookupValueRecord[]>([]);

  const [detailId, setDetailId] = useState<number | null>(null);
  const [printOpen, setPrintOpen] = useState(false);

  useEffect(() => {
    if (!focusRequest?.recordId) return;
    setDetailId(focusRequest.recordId);
  }, [focusRequest?.nonce, focusRequest?.recordId]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DailyOperationRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [opDate, setOpDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [opTypeCode, setOpTypeCode] = useState('');
  const [workDescription, setWorkDescription] = useState('');
  const [respEmpId, setRespEmpId] = useState('');
  const [respEmpName, setRespEmpName] = useState(session.user.full_name);
  const [section, setSection] = useState('');
  const [executionTime, setExecutionTime] = useState('');
  const [status, setStatus] = useState<OperationStatus>('completed');
  const [notes, setNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<DailyOperationRecord | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const canCreate = session.permissions.includes('operations.create');
  const canUpdate = session.permissions.includes('operations.update');
  const canDelete = session.permissions.includes('operations.delete');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listDailyOperations({
        search: search.trim() || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        employeeId: employeeFilter === 'all' ? 'all' : Number(employeeFilter),
        operationTypeCode: typeFilter,
        status: statusFilter,
        page,
        pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل سجل العمليات اليومية.'
      );
    } finally {
      setLoading(false);
    }
  }, [
    search,
    dateFrom,
    dateTo,
    employeeFilter,
    typeFilter,
    statusFilter,
    page,
    pageSize,
  ]);

  const loadOptions = useCallback(async () => {
    const [empRes, lookupRes] = await Promise.allSettled([
      pvtApi.listEmployees({ pageSize: 200 }),
      pvtApi.listLookups({
        category: 'operation_types',
        status: 'active',
        pageSize: 100,
      }),
    ]);
    if (empRes.status === 'fulfilled') setEmployees(empRes.value.items);
    if (lookupRes.status === 'fulfilled') setOpTypes(lookupRes.value.items);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  function openCreateModal() {
    setEditing(null);
    setOpDate(new Date().toISOString().slice(0, 10));
    setOpTypeCode(opTypes[0]?.code ?? '');
    setWorkDescription('');
    setRespEmpId('');
    setRespEmpName(session.user.full_name);
    setSection(bootStatus.divisionName);
    setExecutionTime('');
    setStatus('completed');
    setNotes('');
    setFormOpen(true);
  }

  function openEditModal(row: DailyOperationRecord) {
    setEditing(row);
    setOpDate(row.operation_date);
    setOpTypeCode(row.operation_type_code);
    setWorkDescription(row.work_description);
    setRespEmpId(
      row.responsible_employee_id ? String(row.responsible_employee_id) : ''
    );
    setRespEmpName(row.responsible_employee_name);
    setSection(row.section);
    setExecutionTime(row.execution_time);
    setStatus(row.status);
    setNotes(row.notes);
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const selectedType = opTypes.find((t) => t.code === opTypeCode);
      const selectedEmp = employees.find((emp) => String(emp.id) === respEmpId);
      const payload = {
        operation_date: opDate,
        operation_type_code: opTypeCode || 'general_lab',
        operation_type_label: selectedType?.label_ar ?? opTypeCode,
        work_description: workDescription.trim(),
        responsible_employee_id: respEmpId ? Number(respEmpId) : null,
        responsible_employee_name:
          selectedEmp?.full_name ?? (respEmpName.trim() || session.user.full_name),
        section: section.trim(),
        execution_time: executionTime.trim(),
        status,
        notes: notes.trim(),
      };
      if (editing) {
        await pvtApi.updateDailyOperation(editing.id, payload);
        showToast('success', 'تم تحديث سجل العملية اليومية');
      } else {
        await pvtApi.createDailyOperation(payload);
        showToast('success', 'تم تسجيل العملية اليومية بنجاح');
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ العملية اليومية',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await pvtApi.softDeleteDailyOperation(deleteTarget.id);
      showToast('success', 'تم نقل العملية إلى سلة المحذوفات');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف العملية',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const columns: DataTableColumn<DailyOperationRecord>[] = [
    {
      key: 'operation_date',
      header: 'التاريخ والوقت',
      render: (row) => (
        <div className="text-xs tabular-nums">
          <p className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
            {formatIraqiDate(row.operation_date)}
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            {row.execution_time || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'operation_type_label',
      header: 'نوع العملية ووصف العمل',
      render: (row) => (
        <div className="max-w-md">
          <p className="font-semibold text-slate-900 dark:text-white">
            {row.operation_type_label}
          </p>
          <p className="truncate text-xs text-slate-600 dark:text-slate-400">
            {row.work_description}
          </p>
        </div>
      ),
    },
    {
      key: 'responsible_employee_name',
      header: 'المسؤول والشعبة',
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-900 dark:text-white">
            {row.responsible_employee_name || '—'}
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            {row.section || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'الحالة والمرفقات',
      render: (row) => (
        <div className="text-xs space-y-1">
          <span
            className={`inline-block rounded px-2 py-0.5 font-semibold ${
              row.status === 'completed'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : row.status === 'in_progress'
                  ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {OPERATION_STATUS_LABELS[row.status]}
          </span>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            مرفقات: {row.attachments_count ?? 0}
          </p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'الإجراءات',
      align: 'left',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setDetailId(row.id)}
            aria-label="عرض تفاصيل العملية"
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>التفاصيل</span>
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEditModal(row)}
              aria-label="تعديل العملية"
              className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label="حذف العملية"
              className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <ClipboardCheck className="h-5 w-5 text-[#C89B3C]" />
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
              سجل العمليات اليومية لشعبة الموائع المكمنية
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              توثيق الأنشطة التشغيلية والمختبرية اليومية · إجمالي السجلات: {total}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={items.length === 0}
          onClick={() => setPrintOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>طباعة ملخص الفترة</span>
        </button>
      </div>

      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        loading={loading}
        error={error}
        onRetry={() => void loadData()}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="بحث في وصف العمل أو اسم المنفذ..."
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
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="من تاريخ"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="إلى تاريخ"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            />
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="تصفية نوع العملية"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">جميع أنواع العمليات</option>
              {opTypes.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label_ar}
                </option>
              ))}
            </select>
            <select
              value={employeeFilter}
              onChange={(e) => {
                setEmployeeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="تصفية حسب الموظف"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">كل الموظفين</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as OperationStatus | 'all');
                setPage(1);
              }}
              aria-label="تصفية الحالة"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">كل الحالات</option>
              {(Object.keys(OPERATION_STATUS_LABELS) as OperationStatus[]).map(
                (st) => (
                  <option key={st} value={st}>
                    {OPERATION_STATUS_LABELS[st]}
                  </option>
                )
              )}
            </select>
          </div>
        }
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#13325b] dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              <Plus className="h-4 w-4" />
              <span>تسجيل عملية يومية</span>
            </button>
          ) : null
        }
        emptyTitle="لا توجد عمليات مسجلة"
        emptyDescription="قم بتوثيق الأنشطة اليومية من تشغيل الأجهزة، المعايرة، فحص العينات، أو أعمال الحقل."
      />

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'تعديل العملية اليومية' : 'تسجيل عملية يومية جديدة'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                تاريخ العملية *
              </label>
              <input
                type="date"
                required
                value={opDate}
                onChange={(e) => setOpDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                نوع العملية *
              </label>
              <select
                value={opTypeCode}
                onChange={(e) => setOpTypeCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {opTypes.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label_ar}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الحالة
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as OperationStatus)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {(
                  Object.keys(OPERATION_STATUS_LABELS) as OperationStatus[]
                ).map((st) => (
                  <option key={st} value={st}>
                    {OPERATION_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              وصف العمل المنفذ *
            </label>
            <textarea
              rows={3}
              required
              value={workDescription}
              onChange={(e) => setWorkDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الموظف المسؤول
              </label>
              <select
                value={respEmpId}
                onChange={(e) => {
                  setRespEmpId(e.target.value);
                  const emp = employees.find(
                    (em) => String(em.id) === e.target.value
                  );
                  if (emp) setRespEmpName(emp.full_name);
                }}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">إدخال اسم يدوي</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                اسم المنفذ
              </label>
              <input
                type="text"
                value={respEmpName}
                onChange={(e) => setRespEmpName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                وقت التنفيذ / المدة
              </label>
              <input
                type="text"
                value={executionTime}
                onChange={(e) => setExecutionTime(e.target.value)}
                placeholder="08:30 - 11:00"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الشعبة / الوحدة
              </label>
              <input
                type="text"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                ملاحظات
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white hover:bg-[#13325b] disabled:opacity-50 dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {saving ? 'جاري الحفظ...' : editing ? 'حفظ التعديلات' : 'تسجيل العملية'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Period Summary */}
      <Modal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title="طباعة ملخص العمليات اليومية"
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-4">
          <div className="flex justify-end no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              <Printer className="h-4 w-4" />
              <span>طباعة التقرير</span>
            </button>
          </div>
          <div className="print-surface rounded-xl border border-slate-200 bg-white p-5 text-slate-900 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-300 pb-3">
              <div className="flex items-center gap-3">
                <img
                  src={logoSrc}
                  alt="شعار الشعبة"
                  className="h-12 w-12 rounded-lg object-cover"
                />
                <div>
                  <p className="text-sm font-bold text-[#0B1F3A]">
                    {bootStatus.organizationName}
                  </p>
                  <p className="text-xs text-slate-600">
                    {bootStatus.divisionName} · تقرير العمليات اليومية
                  </p>
                </div>
              </div>
              <span className="text-xs tabular-nums">
                عدد العمليات: {items.length}
              </span>
            </div>
            <table className="w-full border-collapse text-right text-xs">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100">
                  <th className="p-2">التاريخ</th>
                  <th className="p-2">النوع</th>
                  <th className="p-2">وصف العمل</th>
                  <th className="p-2">المسؤول</th>
                  <th className="p-2">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((op) => (
                  <tr key={op.id}>
                    <td className="p-2 tabular-nums">
                      {formatIraqiDate(op.operation_date)}
                    </td>
                    <td className="p-2">{op.operation_type_label}</td>
                    <td className="p-2">{op.work_description}</td>
                    <td className="p-2">{op.responsible_employee_name}</td>
                    <td className="p-2">{OPERATION_STATUS_LABELS[op.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Modal>

      <OperationDetailModal
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        operationId={detailId}
        session={session}
        bootStatus={bootStatus}
        onUpdated={loadData}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="نقل العملية إلى سلة المحذوفات"
        message="هل تريد نقل هذا السجل إلى سلة المحذوفات؟"
        confirmLabel="نقل للسلة"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
