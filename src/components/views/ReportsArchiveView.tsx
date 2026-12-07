import { Eye, FileArchive, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  ArchiveReportRecord,
  AuthenticatedSession,
  BootStatus,
  EmployeeRecord,
  ReportCategory,
  SampleRecord,
  WellRecord,
} from '../../types/domain.ts';
import {
  formatIraqiDate,
  REPORT_CATEGORY_LABELS,
} from '../../utils/formatters.ts';
import { ArchiveReportDetailModal } from '../reports/ArchiveReportDetailModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface ReportsArchiveViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

export function ReportsArchiveView({
  session,
  bootStatus,
  focusRequest,
}: ReportsArchiveViewProps) {
  const { showToast } = useToast();

  const [items, setItems] = useState<ArchiveReportRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ReportCategory | 'all'>(
    'all'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Link options
  const [samples, setSamples] = useState<SampleRecord[]>([]);
  const [wells, setWells] = useState<WellRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);

  // Detail & Form
  const [detailId, setDetailId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    if (!focusRequest?.recordId) return;
    setDetailId(focusRequest.recordId);
  }, [focusRequest?.nonce, focusRequest?.recordId]);
  const [editing, setEditing] = useState<ArchiveReportRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [reportCategory, setReportCategory] =
    useState<ReportCategory>('comprehensive');
  const [reportDate, setReportDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [entitySection, setEntitySection] = useState('');
  const [author, setAuthor] = useState('');
  const [subject, setSubject] = useState('');
  const [keywords, setKeywords] = useState('');
  const [linkedSampleId, setLinkedSampleId] = useState('');
  const [linkedWellId, setLinkedWellId] = useState('');
  const [linkedEmployeeId, setLinkedEmployeeId] = useState('');
  const [notes, setNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<ArchiveReportRecord | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const canCreate = session.permissions.includes('reports_archive.create');
  const canUpdate = session.permissions.includes('reports_archive.update');
  const canDelete = session.permissions.includes('reports_archive.delete');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listArchiveReports({
        search: search.trim() || undefined,
        category: categoryFilter,
        page,
        pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل أرشيف التقارير.'
      );
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, page, pageSize]);

  const loadLinkOptions = useCallback(async () => {
    const [smpRes, wellRes, empRes] = await Promise.allSettled([
      pvtApi.listSamples({ pageSize: 200 }),
      pvtApi.listWells({ pageSize: 200 }),
      pvtApi.listEmployees({ pageSize: 200 }),
    ]);
    if (smpRes.status === 'fulfilled') setSamples(smpRes.value.items);
    if (wellRes.status === 'fulfilled') setWells(wellRes.value.items);
    if (empRes.status === 'fulfilled') setEmployees(empRes.value.items);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    void loadLinkOptions();
  }, [loadLinkOptions]);

  function openCreateModal() {
    setEditing(null);
    setTitle('');
    setReferenceNumber('');
    setReportCategory('comprehensive');
    setReportDate(new Date().toISOString().slice(0, 10));
    setEntitySection('');
    setAuthor(session.user.full_name);
    setSubject('');
    setKeywords('');
    setLinkedSampleId('');
    setLinkedWellId('');
    setLinkedEmployeeId('');
    setNotes('');
    setFormOpen(true);
  }

  function openEditModal(row: ArchiveReportRecord) {
    setEditing(row);
    setTitle(row.title);
    setReferenceNumber(row.reference_number);
    setReportCategory(row.report_category);
    setReportDate(row.report_date);
    setEntitySection(row.entity_section);
    setAuthor(row.author);
    setSubject(row.subject);
    setKeywords(row.keywords);
    setLinkedSampleId(
      row.linked_sample_id ? String(row.linked_sample_id) : ''
    );
    setLinkedWellId(row.linked_well_id ? String(row.linked_well_id) : '');
    setLinkedEmployeeId(
      row.linked_employee_id ? String(row.linked_employee_id) : ''
    );
    setNotes(row.notes);
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        reference_number: referenceNumber.trim(),
        report_category: reportCategory,
        report_date: reportDate,
        entity_section: entitySection.trim(),
        author: author.trim(),
        subject: subject.trim(),
        keywords: keywords.trim(),
        linked_sample_id: linkedSampleId ? Number(linkedSampleId) : null,
        linked_well_id: linkedWellId ? Number(linkedWellId) : null,
        linked_employee_id: linkedEmployeeId ? Number(linkedEmployeeId) : null,
        notes: notes.trim(),
      };
      if (editing) {
        await pvtApi.updateArchiveReport(editing.id, payload);
        showToast('success', 'تم تحديث بيانات التقرير بنجاح');
      } else {
        const created = await pvtApi.createArchiveReport(payload);
        showToast('success', 'تمت أرشفة التقرير بنجاح');
        setDetailId(created.id);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ التقرير',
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
      await pvtApi.softDeleteArchiveReport(deleteTarget.id);
      showToast('success', 'تم نقل التقرير إلى سلة المحذوفات');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف التقرير',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const columns: DataTableColumn<ArchiveReportRecord>[] = [
    {
      key: 'reference_number',
      header: 'الرقم المرجعي',
      render: (row) => (
        <div>
          <p
            dir="ltr"
            className="font-mono-tabular text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C] text-right"
          >
            {row.reference_number}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {formatIraqiDate(row.report_date)}
          </p>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'عنوان التقرير والموضوع',
      render: (row) => (
        <div className="max-w-sm">
          <p className="truncate font-semibold text-slate-900 dark:text-white">
            {row.title}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {row.subject || row.keywords || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'report_category',
      header: 'التصنيف والجهة',
      render: (row) => (
        <div className="text-xs">
          <span
            className={`inline-block rounded px-2 py-0.5 font-semibold ${
              row.report_category === 'comprehensive'
                ? 'bg-[#0B1F3A]/10 text-[#0B1F3A] dark:bg-[#C89B3C]/20 dark:text-[#C89B3C]'
                : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            {REPORT_CATEGORY_LABELS[row.report_category]}
          </span>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            {row.entity_section || row.author || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'attachments',
      header: 'الملفات / الروابط',
      render: (row) => (
        <div className="text-xs text-slate-600 tabular-nums dark:text-slate-300">
          <span>ملفات: {row.attachments_count ?? 0}</span>
          {row.linked_sample_number ? (
            <p className="text-[11px] text-slate-500">
              عينة: {row.linked_sample_number}
            </p>
          ) : null}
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
            aria-label={`فتح التقرير ${row.title}`}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>معاينة / ملفات</span>
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEditModal(row)}
              aria-label={`تعديل ${row.title}`}
              className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`حذف ${row.title}`}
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
      {/* Category Switch Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'جميع التقارير المؤرشفة' },
              { id: 'comprehensive', label: REPORT_CATEGORY_LABELS.comprehensive },
              { id: 'special', label: REPORT_CATEGORY_LABELS.special },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setCategoryFilter(tab.id);
                setPage(1);
              }}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                categoryFilter === tab.id
                  ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
          <FileArchive className="h-4 w-4 text-[#C89B3C]" />
          <span>إجمالي المؤرشف: {total}</span>
        </div>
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
        searchPlaceholder="بحث بالكلمات المفتاحية، العنوان، الرقم، أو المؤلف..."
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#13325b] dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              <Plus className="h-4 w-4" />
              <span>أرشفة تقرير جديد</span>
            </button>
          ) : null
        }
        emptyTitle="لا توجد تقارير مؤرشفة"
        emptyDescription="أضف التقارير المتكاملة أو التقارير الخاصة مع إمكانية ربطها بالعينات والآبار ومعاينة ملفات PDF والصور مباشرة."
      />

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'تعديل التقرير المؤرشف' : 'أرشفة تقرير جديد'}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                عنوان التقرير *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الرقم المرجعي *
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="REP-2026-001"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-right dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                تصنيف التقرير *
              </label>
              <select
                value={reportCategory}
                onChange={(e) =>
                  setReportCategory(e.target.value as ReportCategory)
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="comprehensive">
                  {REPORT_CATEGORY_LABELS.comprehensive}
                </option>
                <option value="special">{REPORT_CATEGORY_LABELS.special}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                تاريخ التقرير *
              </label>
              <input
                type="date"
                required
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الجهة / القسم
              </label>
              <input
                type="text"
                value={entitySection}
                onChange={(e) => setEntitySection(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                المعد / المؤلف
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                الكلمات المفتاحية (مفصولة بفاصلة)
              </label>
              <input
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="ضغط تشبع، DLE، رملية..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              الموضوع والملخص التنفيذي
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                ربط بعينة (اختياري)
              </label>
              <select
                value={linkedSampleId}
                onChange={(e) => setLinkedSampleId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">بدون ربط</option>
                {samples.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sample_number} ({s.well_name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                ربط ببئر (اختياري)
              </label>
              <select
                value={linkedWellId}
                onChange={(e) => setLinkedWellId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">بدون ربط</option>
                {wells.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.well_name} ({w.well_code})
                  </option>
                ))}
              </select>
            </div>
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
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              ملاحظات إضافية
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
              {saving ? 'جاري الحفظ...' : editing ? 'حفظ التعديلات' : 'حفظ التقرير'}
            </button>
          </div>
        </form>
      </Modal>

      <ArchiveReportDetailModal
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        reportId={detailId}
        session={session}
        bootStatus={bootStatus}
        onUpdated={loadData}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="نقل التقرير إلى سلة المحذوفات"
        message={`هل تريد نقل التقرير (${deleteTarget?.title}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
