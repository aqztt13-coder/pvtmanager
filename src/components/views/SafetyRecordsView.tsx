import { Eye, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  BootStatus,
  SafetyRecord,
  SafetyRecordType,
  SafetySeverity,
  SafetyStatus,
} from '../../types/domain.ts';
import {
  formatIraqiDate,
  SAFETY_SEVERITY_LABELS,
  SAFETY_STATUS_LABELS,
  SAFETY_TYPE_LABELS,
} from '../../utils/formatters.ts';
import { SafetyDetailModal } from '../safety/SafetyDetailModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface SafetyRecordsViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

export function SafetyRecordsView({
  session,
  bootStatus,
  focusRequest,
}: SafetyRecordsViewProps) {
  const { showToast } = useToast();

  const [items, setItems] = useState<SafetyRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<SafetyRecordType | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState<SafetySeverity | 'all'>(
    'all'
  );
  const [statusFilter, setStatusFilter] = useState<SafetyStatus | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detailId, setDetailId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    if (!focusRequest?.recordId) return;
    setDetailId(focusRequest.recordId);
  }, [focusRequest?.nonce, focusRequest?.recordId]);
  const [editing, setEditing] = useState<SafetyRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [recordType, setRecordType] = useState<SafetyRecordType>('inspection');
  const [severity, setSeverity] = useState<SafetySeverity>('medium');
  const [recordDate, setRecordDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [responsiblePerson, setResponsiblePerson] = useState(
    session.user.full_name
  );
  const [correctiveActions, setCorrectiveActions] = useState('');
  const [status, setStatus] = useState<SafetyStatus>('open');
  const [notes, setNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<SafetyRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canCreate = session.permissions.includes('safety.create');
  const canUpdate = session.permissions.includes('safety.update');
  const canDelete = session.permissions.includes('safety.delete');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listSafetyRecords({
        search: search.trim() || undefined,
        recordType: typeFilter,
        severity: severityFilter,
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
          : 'تعذر تحميل سجلات السلامة.'
      );
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, severityFilter, statusFilter, page, pageSize]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openCreateModal() {
    setEditing(null);
    setRecordType('inspection');
    setSeverity('medium');
    setRecordDate(new Date().toISOString().slice(0, 10));
    setLocation('');
    setDescription('');
    setResponsiblePerson(session.user.full_name);
    setCorrectiveActions('');
    setStatus('open');
    setNotes('');
    setFormOpen(true);
  }

  function openEditModal(row: SafetyRecord) {
    setEditing(row);
    setRecordType(row.record_type);
    setSeverity(row.severity);
    setRecordDate(row.record_date);
    setLocation(row.location);
    setDescription(row.description);
    setResponsiblePerson(row.responsible_person);
    setCorrectiveActions(row.corrective_actions);
    setStatus(row.status);
    setNotes(row.notes);
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        record_type: recordType,
        severity,
        record_date: recordDate,
        location: location.trim(),
        description: description.trim(),
        responsible_person: responsiblePerson.trim(),
        corrective_actions: correctiveActions.trim(),
        status,
        notes: notes.trim(),
      };
      if (editing) {
        await pvtApi.updateSafetyRecord(editing.id, payload);
        showToast('success', 'تم تحديث سجل السلامة بنجاح');
      } else {
        const created = await pvtApi.createSafetyRecord(payload);
        showToast('success', 'تم تسجيل سجل السلامة بنجاح');
        setDetailId(created.id);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ سجل السلامة',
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
      await pvtApi.softDeleteSafetyRecord(deleteTarget.id);
      showToast('success', 'تم نقل سجل السلامة إلى سلة المحذوفات');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف السجل',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const openCount = items.filter((r) => r.status !== 'closed').length;
  const highCriticalCount = items.filter(
    (r) =>
      r.status !== 'closed' &&
      (r.severity === 'high' || r.severity === 'critical')
  ).length;

  const columns: DataTableColumn<SafetyRecord>[] = [
    {
      key: 'record_date',
      header: 'التاريخ والنوع',
      render: (row) => (
        <div className="text-xs">
          <p className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
            {SAFETY_TYPE_LABELS[row.record_type]}
          </p>
          <p className="text-slate-500 tabular-nums dark:text-slate-400">
            {formatIraqiDate(row.record_date)} · {row.location || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'description',
      header: 'الوصف والإجراء التصحيحي',
      render: (row) => (
        <div className="max-w-sm">
          <p className="truncate font-semibold text-slate-900 dark:text-white">
            {row.description}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            الإجراء: {row.corrective_actions || 'قيد التقييم'}
          </p>
        </div>
      ),
    },
    {
      key: 'severity',
      header: 'الخطورة والحالة',
      render: (row) => (
        <div className="space-y-1 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded px-2 py-0.5 font-semibold ${
                row.severity === 'critical'
                  ? 'bg-red-600 text-white'
                  : row.severity === 'high'
                    ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    : row.severity === 'medium'
                      ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {SAFETY_SEVERITY_LABELS[row.severity]}
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200">
              {SAFETY_STATUS_LABELS[row.status]}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            مرفقات: {row.attachments_count ?? 0} · المسؤول:{' '}
            {row.responsible_person || '—'}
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
            aria-label="عرض تفاصيل السلامة"
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>معاينة / صور</span>
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEditModal(row)}
              aria-label="تعديل سجل السلامة"
              className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label="حذف سجل السلامة"
              className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300"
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
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>إجمالي سجلات السلامة</span>
            <ShieldAlert className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
            {total}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            حالات مفتوحة / قيد المعالجة (بالصفحة)
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
            {openCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            بلاغات عالية أو حرجة مفتوحة
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              highCriticalCount > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {highCriticalCount}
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
        searchPlaceholder="بحث في الموقع، الوصف، أو الإجراءات التصحيحية..."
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
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as SafetyRecordType | 'all');
                setPage(1);
              }}
              aria-label="تصفية نوع سجل السلامة"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">كل الأنواع</option>
              {(Object.keys(SAFETY_TYPE_LABELS) as SafetyRecordType[]).map(
                (t) => (
                  <option key={t} value={t}>
                    {SAFETY_TYPE_LABELS[t]}
                  </option>
                )
              )}
            </select>
            <select
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value as SafetySeverity | 'all');
                setPage(1);
              }}
              aria-label="تصفية مستوى الخطورة"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">كل مستويات الخطورة</option>
              {(Object.keys(SAFETY_SEVERITY_LABELS) as SafetySeverity[]).map(
                (s) => (
                  <option key={s} value={s}>
                    {SAFETY_SEVERITY_LABELS[s]}
                  </option>
                )
              )}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as SafetyStatus | 'all');
                setPage(1);
              }}
              aria-label="تصفية الحالة"
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">كل الحالات</option>
              {(Object.keys(SAFETY_STATUS_LABELS) as SafetyStatus[]).map(
                (st) => (
                  <option key={st} value={st}>
                    {SAFETY_STATUS_LABELS[st]}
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
              <span>تسجيل بلاغ / فحص سلامة</span>
            </button>
          ) : null
        }
        emptyTitle="لا توجد سجلات سلامة"
        emptyDescription="سجل فحوصات السلامة الدورية، الحوادث، التمارين الوقائية، والإجراءات التصحيحية مع إمكانية إرفاق الصور."
      />

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'تعديل سجل السلامة' : 'إضافة سجل سلامة مهنية'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">
                نوع السجل *
              </label>
              <select
                value={recordType}
                onChange={(e) =>
                  setRecordType(e.target.value as SafetyRecordType)
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {(Object.keys(SAFETY_TYPE_LABELS) as SafetyRecordType[]).map(
                  (t) => (
                    <option key={t} value={t}>
                      {SAFETY_TYPE_LABELS[t]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                مستوى الخطورة
              </label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as SafetySeverity)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {(Object.keys(SAFETY_SEVERITY_LABELS) as SafetySeverity[]).map(
                  (s) => (
                    <option key={s} value={s}>
                      {SAFETY_SEVERITY_LABELS[s]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                التاريخ *
              </label>
              <input
                type="date"
                required
                value={recordDate}
                onChange={(e) => setRecordDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">الموقع</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="مختبر PVT / مخزن الغازات..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                المسؤول المتابع
              </label>
              <input
                type="text"
                value={responsiblePerson}
                onChange={(e) => setResponsiblePerson(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">الحالة</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SafetyStatus)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {(Object.keys(SAFETY_STATUS_LABELS) as SafetyStatus[]).map(
                  (st) => (
                    <option key={st} value={st}>
                      {SAFETY_STATUS_LABELS[st]}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              الوصف التفصيلي *
            </label>
            <textarea
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              الإجراءات التصحيحية والوقائية
            </label>
            <textarea
              rows={2}
              value={correctiveActions}
              onChange={(e) => setCorrectiveActions(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">ملاحظات</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {saving ? 'جاري الحفظ...' : 'حفظ السجل'}
            </button>
          </div>
        </form>
      </Modal>

      <SafetyDetailModal
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        safetyId={detailId}
        session={session}
        bootStatus={bootStatus}
        onUpdated={loadData}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="نقل سجل السلامة إلى سلة المحذوفات"
        message="هل تريد نقل هذا السجل إلى سلة المحذوفات؟"
        confirmLabel="نقل للسلة"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
