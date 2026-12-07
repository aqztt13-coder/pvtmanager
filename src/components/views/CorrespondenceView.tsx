import {
  AlertTriangle,
  Download,
  Eye,
  Mail,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  ArchiveReportRecord,
  AuthenticatedSession,
  BootStatus,
  CorrespondencePriority,
  CorrespondenceRecord,
  CorrespondenceStatus,
  CorrespondenceType,
  EmployeeRecord,
  EquipmentRecord,
} from '../../types/domain.ts';
import {
  CORR_PRIORITY_LABELS,
  CORR_STATUS_LABELS,
  CORR_TYPE_LABELS,
  formatIraqiDate,
  sanitizeCsvCell,
} from '../../utils/formatters.ts';
import { CorrespondenceDetailModal } from '../correspondence/CorrespondenceDetailModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface CorrespondenceViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

export function CorrespondenceView({
  session,
  bootStatus,
  focusRequest,
}: CorrespondenceViewProps) {
  const { showToast } = useToast();

  const [items, setItems] = useState<CorrespondenceRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [corrTypeFilter, setCorrTypeFilter] = useState<CorrespondenceType | 'all'>(
    'all'
  );
  const [statusFilter, setStatusFilter] = useState<CorrespondenceStatus | 'all'>(
    'all'
  );
  const [priorityFilter, setPriorityFilter] = useState<
    CorrespondencePriority | 'all'
  >('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reference options for linking
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [equipmentList, setEquipmentList] = useState<EquipmentRecord[]>([]);
  const [reports, setReports] = useState<ArchiveReportRecord[]>([]);

  // Detail modal
  const [detailId, setDetailId] = useState<number | null>(null);

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.recordId) {
      setDetailId(focusRequest.recordId);
    } else {
      setOverdueOnly(true);
    }
  }, [focusRequest?.nonce, focusRequest?.recordId]);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CorrespondenceRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [refNumber, setRefNumber] = useState('');
  const [corrDate, setCorrDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [corrType, setCorrType] = useState<CorrespondenceType>('incoming');
  const [subject, setSubject] = useState('');
  const [sender, setSender] = useState('');
  const [receiver, setReceiver] = useState('');
  const [priority, setPriority] = useState<CorrespondencePriority>('normal');
  const [responsibleSection, setResponsibleSection] = useState('');
  const [followUpStatus, setFollowUpStatus] =
    useState<CorrespondenceStatus>('open');
  const [dueDate, setDueDate] = useState('');
  const [linkedEmployeeId, setLinkedEmployeeId] = useState<string>('');
  const [linkedEquipmentId, setLinkedEquipmentId] = useState<string>('');
  const [linkedReportId, setLinkedReportId] = useState<string>('');
  const [notes, setNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<CorrespondenceRecord | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const canCreate = session.permissions.includes('correspondence.create');
  const canUpdate = session.permissions.includes('correspondence.update');
  const canDelete = session.permissions.includes('correspondence.delete');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listCorrespondence({
        search: search.trim() || undefined,
        corrType: corrTypeFilter,
        status: statusFilter,
        priority: priorityFilter,
        overdueOnly,
        page,
        pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل سجل المراسلات.'
      );
    } finally {
      setLoading(false);
    }
  }, [
    search,
    corrTypeFilter,
    statusFilter,
    priorityFilter,
    overdueOnly,
    page,
    pageSize,
  ]);

  const loadLinkOptions = useCallback(async () => {
    const [empRes, eqRes, repRes] = await Promise.allSettled([
      pvtApi.listEmployees({ pageSize: 200 }),
      pvtApi.listEquipment({ pageSize: 200 }),
      pvtApi.listArchiveReports({ pageSize: 200 }),
    ]);
    if (empRes.status === 'fulfilled') setEmployees(empRes.value.items);
    if (eqRes.status === 'fulfilled') setEquipmentList(eqRes.value.items);
    if (repRes.status === 'fulfilled') setReports(repRes.value.items);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    void loadLinkOptions();
  }, [loadLinkOptions]);

  function openCreateModal() {
    setEditing(null);
    setRefNumber('');
    setCorrDate(new Date().toISOString().slice(0, 10));
    setCorrType('incoming');
    setSubject('');
    setSender('');
    setReceiver('');
    setPriority('normal');
    setResponsibleSection('');
    setFollowUpStatus('open');
    setDueDate('');
    setLinkedEmployeeId('');
    setLinkedEquipmentId('');
    setLinkedReportId('');
    setNotes('');
    setFormOpen(true);
  }

  function openEditModal(row: CorrespondenceRecord) {
    setEditing(row);
    setRefNumber(row.reference_number);
    setCorrDate(row.corr_date);
    setCorrType(row.corr_type);
    setSubject(row.subject);
    setSender(row.sender);
    setReceiver(row.receiver);
    setPriority(row.priority);
    setResponsibleSection(row.responsible_section);
    setFollowUpStatus(row.follow_up_status);
    setDueDate(row.due_date ?? '');
    setLinkedEmployeeId(
      row.linked_employee_id ? String(row.linked_employee_id) : ''
    );
    setLinkedEquipmentId(
      row.linked_equipment_id ? String(row.linked_equipment_id) : ''
    );
    setLinkedReportId(row.linked_report_id ? String(row.linked_report_id) : '');
    setNotes(row.notes);
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        reference_number: refNumber.trim(),
        corr_date: corrDate,
        corr_type: corrType,
        subject: subject.trim(),
        sender: sender.trim(),
        receiver: receiver.trim(),
        priority,
        responsible_section: responsibleSection.trim(),
        follow_up_status: followUpStatus,
        due_date: dueDate.trim() || null,
        linked_employee_id: linkedEmployeeId ? Number(linkedEmployeeId) : null,
        linked_equipment_id: linkedEquipmentId ? Number(linkedEquipmentId) : null,
        linked_report_id: linkedReportId ? Number(linkedReportId) : null,
        notes: notes.trim(),
      };
      if (editing) {
        await pvtApi.updateCorrespondence(editing.id, payload);
        showToast('success', 'تم تحديث بيانات المراسلة بنجاح');
      } else {
        const created = await pvtApi.createCorrespondence(payload);
        showToast('success', 'تم تسجيل المراسلة بنجاح');
        setDetailId(created.id);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ المراسلة',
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
      await pvtApi.softDeleteCorrespondence(deleteTarget.id);
      showToast('success', 'تم نقل المراسلة إلى سلة المحذوفات');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف المراسلة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  function handleExportCsv() {
    const rows: string[][] = [
      [
        'الرقم الإشاري',
        'التاريخ',
        'النوع',
        'الموضوع',
        'المرسل',
        'المستلم',
        'الأولوية',
        'الحالة',
        'تاريخ الاستحقاق',
        'القسم المسؤول',
      ],
      ...items.map((r) => [
        r.reference_number,
        r.corr_date,
        CORR_TYPE_LABELS[r.corr_type],
        r.subject,
        r.sender,
        r.receiver,
        CORR_PRIORITY_LABELS[r.priority],
        CORR_STATUS_LABELS[r.follow_up_status],
        r.due_date ?? '',
        r.responsible_section,
      ]),
    ];
    const csv =
      '\uFEFF' + rows.map((row) => row.map(sanitizeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = `pvt_correspondence_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  const openCount = items.filter((i) => i.follow_up_status !== 'closed').length;
  const overdueCount = items.filter((i) => i.is_overdue).length;
  const urgentOrConfidential = items.filter(
    (i) => i.priority === 'urgent' || i.priority === 'confidential'
  ).length;

  const columns: DataTableColumn<CorrespondenceRecord>[] = [
    {
      key: 'reference_number',
      header: 'الرقم الإشاري',
      render: (row) => (
        <div>
          <p
            dir="ltr"
            className="font-mono-tabular text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C] text-right"
          >
            {row.reference_number}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {formatIraqiDate(row.corr_date)} · {CORR_TYPE_LABELS[row.corr_type]}
          </p>
        </div>
      ),
    },
    {
      key: 'subject',
      header: 'الموضوع والجهات',
      render: (row) => (
        <div className="max-w-sm">
          <p className="truncate font-semibold text-slate-900 dark:text-white">
            {row.subject}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            من: {row.sender} ← إلى: {row.receiver}
          </p>
        </div>
      ),
    },
    {
      key: 'priority',
      header: 'الأولوية والحالة',
      render: (row) => (
        <div className="space-y-1 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded px-2 py-0.5 font-semibold ${
                row.priority === 'confidential'
                  ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  : row.priority === 'urgent'
                    ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {CORR_PRIORITY_LABELS[row.priority]}
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200">
              {CORR_STATUS_LABELS[row.follow_up_status]}
            </span>
          </div>
          {row.is_overdue ? (
            <p className="flex items-center gap-1 font-bold text-red-600 dark:text-red-400 tabular-nums">
              <AlertTriangle className="h-3 w-3" />
              <span>متأخرة (استحقاق {formatIraqiDate(row.due_date)})</span>
            </p>
          ) : row.due_date ? (
            <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              الاستحقاق: {formatIraqiDate(row.due_date)}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'counts',
      header: 'المرفقات / الإجراءات',
      render: (row) => (
        <div className="text-xs text-slate-600 tabular-nums dark:text-slate-300">
          <span>مرفقات: {row.attachments_count ?? 0}</span>
          <span aria-hidden="true"> · </span>
          <span>متابعات: {row.logs_count ?? 0}</span>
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
            aria-label={`فتح تفاصيل المراسلة ${row.reference_number}`}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>فتح / مسح</span>
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEditModal(row)}
              aria-label={`تعديل ${row.reference_number}`}
              className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`حذف ${row.reference_number}`}
              className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>إجمالي المراسلات</span>
            <Mail className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
            {total}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            قيد المتابعة (بالصفحة)
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
            {openCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            متأخرة عن الموعد
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              overdueCount > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {overdueCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            عاجلة وسرية
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
            {urgentOrConfidential}
          </p>
        </div>
      </section>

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
        searchPlaceholder="بحث بالرقم الإشاري، الموضوع، أو الجهة..."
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
              value={corrTypeFilter}
              onChange={(e) => {
                setCorrTypeFilter(e.target.value as CorrespondenceType | 'all');
                setPage(1);
              }}
              aria-label="تصفية نوع المراسلة"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">جميع الأنواع</option>
              {(Object.keys(CORR_TYPE_LABELS) as CorrespondenceType[]).map(
                (t) => (
                  <option key={t} value={t}>
                    {CORR_TYPE_LABELS[t]}
                  </option>
                )
              )}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as CorrespondenceStatus | 'all');
                setPage(1);
              }}
              aria-label="تصفية حالة المتابعة"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">جميع الحالات</option>
              {(Object.keys(CORR_STATUS_LABELS) as CorrespondenceStatus[]).map(
                (s) => (
                  <option key={s} value={s}>
                    {CORR_STATUS_LABELS[s]}
                  </option>
                )
              )}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(
                  e.target.value as CorrespondencePriority | 'all'
                );
                setPage(1);
              }}
              aria-label="تصفية الأولوية"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">كل الأولويات</option>
              {(
                Object.keys(CORR_PRIORITY_LABELS) as CorrespondencePriority[]
              ).map((p) => (
                <option key={p} value={p}>
                  {CORR_PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={(e) => {
                  setOverdueOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-slate-300"
              />
              <span>المتأخرة فقط</span>
            </label>
          </div>
        }
        actions={
          <>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={items.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>تصدير CSV</span>
            </button>
            {canCreate ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#13325b] dark:bg-[#C89B3C] dark:text-[#08111E]"
              >
                <Plus className="h-4 w-4" />
                <span>تسجيل مراسلة</span>
              </button>
            ) : null}
          </>
        }
        emptyTitle="لا توجد مراسلات مسجلة"
        emptyDescription="ابدأ بتسجيل الكتب الرسمية والمذكرات الواردة والصادرة مع إمكانية المسح الضوئي المباشر للوثائق."
      />

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'تعديل بيانات المراسلة' : 'تسجيل مراسلة رسمية جديدة'}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الرقم الإشاري / رقم الكتاب *
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={refNumber}
                onChange={(e) => setRefNumber(e.target.value)}
                placeholder="PVT-2026-001"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-right dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                تاريخ المراسلة *
              </label>
              <input
                type="date"
                required
                value={corrDate}
                onChange={(e) => setCorrDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                نوع المراسلة *
              </label>
              <select
                value={corrType}
                onChange={(e) =>
                  setCorrType(e.target.value as CorrespondenceType)
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {(Object.keys(CORR_TYPE_LABELS) as CorrespondenceType[]).map(
                  (t) => (
                    <option key={t} value={t}>
                      {CORR_TYPE_LABELS[t]}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              موضوع المراسلة *
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="موضوع الكتاب الرسمي أو المذكرة..."
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الجهة المرسلة *
              </label>
              <input
                type="text"
                required
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الجهة المستلمة *
              </label>
              <input
                type="text"
                required
                value={receiver}
                onChange={(e) => setReceiver(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الأولوية
              </label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as CorrespondencePriority)
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {(
                  Object.keys(CORR_PRIORITY_LABELS) as CorrespondencePriority[]
                ).map((p) => (
                  <option key={p} value={p}>
                    {CORR_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                حالة المتابعة
              </label>
              <select
                value={followUpStatus}
                onChange={(e) =>
                  setFollowUpStatus(e.target.value as CorrespondenceStatus)
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {(Object.keys(CORR_STATUS_LABELS) as CorrespondenceStatus[]).map(
                  (s) => (
                    <option key={s} value={s}>
                      {CORR_STATUS_LABELS[s]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                القسم المسؤول
              </label>
              <input
                type="text"
                value={responsibleSection}
                onChange={(e) => setResponsibleSection(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                تاريخ الاستحقاق
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                ربط بموظف (اختياري)
              </label>
              <select
                value={linkedEmployeeId}
                onChange={(e) => setLinkedEmployeeId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">بدون ربط</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                ربط بجهاز مختبري (اختياري)
              </label>
              <select
                value={linkedEquipmentId}
                onChange={(e) => setLinkedEquipmentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">بدون ربط</option>
                {equipmentList.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.name} ({eq.asset_id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                ربط بتقرير مؤرشف (اختياري)
              </label>
              <select
                value={linkedReportId}
                onChange={(e) => setLinkedReportId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">بدون ربط</option>
                {reports.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.title} ({rep.reference_number})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              ملاحظات إدارية
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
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
              {saving ? 'جاري الحفظ...' : editing ? 'حفظ التعديلات' : 'تسجيل المراسلة'}
            </button>
          </div>
        </form>
      </Modal>

      <CorrespondenceDetailModal
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        correspondenceId={detailId}
        session={session}
        bootStatus={bootStatus}
        onUpdated={loadData}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="نقل المراسلة إلى سلة المحذوفات"
        message={`هل تريد نقل المراسلة (${deleteTarget?.reference_number}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
