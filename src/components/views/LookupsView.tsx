import { Edit3, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  LookupCategory,
  LookupValueRecord,
} from '../../types/domain.ts';
import {
  formatIraqiDate,
  LOOKUP_CATEGORY_LABELS,
} from '../../utils/formatters.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface LookupsViewProps {
  session: AuthenticatedSession;
}

const CATEGORIES = Object.keys(LOOKUP_CATEGORY_LABELS) as LookupCategory[];

export function LookupsView({ session }: LookupsViewProps) {
  const { showToast } = useToast();
  const [activeCategory, setActiveCategory] =
    useState<LookupCategory>('reservoir_formations');
  const [items, setItems] = useState<LookupValueRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>(
    'all'
  );
  const [sortBy, setSortBy] = useState('sort_order');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LookupValueRecord | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formLabelAr, setFormLabelAr] = useState('');
  const [formLabelEn, setFormLabelEn] = useState('');
  const [formSortOrder, setFormSortOrder] = useState(10);
  const [formActive, setFormActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Soft delete
  const [deleteTarget, setDeleteTarget] = useState<LookupValueRecord | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const canCreate = session.permissions.includes('lookups.create');
  const canUpdate = session.permissions.includes('lookups.update');
  const canDelete = session.permissions.includes('lookups.delete');

  const fetchLookups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listLookups({
        category: activeCategory,
        search,
        status: statusFilter,
        sortBy,
        sortDir,
        page,
        pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل القوائم المرجعية.'
      );
    } finally {
      setLoading(false);
    }
  }, [activeCategory, page, pageSize, search, sortBy, sortDir, statusFilter]);

  useEffect(() => {
    void fetchLookups();
  }, [fetchLookups]);

  function openCreate() {
    setEditing(null);
    setFormCode('');
    setFormLabelAr('');
    setFormLabelEn('');
    setFormSortOrder((total + 1) * 1);
    setFormActive(true);
    setModalOpen(true);
  }

  function openEdit(item: LookupValueRecord) {
    setEditing(item);
    setFormCode(item.code);
    setFormLabelAr(item.label_ar);
    setFormLabelEn(item.label_en);
    setFormSortOrder(item.sort_order);
    setFormActive(item.is_active === 1);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await pvtApi.updateLookup(editing.id, {
          label_ar: formLabelAr,
          label_en: formLabelEn,
          sort_order: formSortOrder,
          is_active: formActive,
        });
        showToast('success', 'تم تحديث العنصر المرجعي بنجاح');
      } else {
        await pvtApi.createLookup({
          category: activeCategory,
          code: formCode,
          label_ar: formLabelAr,
          label_en: formLabelEn,
          sort_order: formSortOrder,
          is_active: formActive,
        });
        showToast('success', 'تمت إضافة العنصر للقائمة المرجعية');
      }
      setModalOpen(false);
      await fetchLookups();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ العنصر',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await pvtApi.softDeleteLookup(deleteTarget.id);
      showToast('success', 'تم نقل العنصر إلى سلة المحذوفات');
      setDeleteTarget(null);
      await fetchLookups();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف العنصر',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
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

  const columns: DataTableColumn<LookupValueRecord>[] = [
    {
      key: 'sort_order',
      header: 'الترتيب',
      sortable: true,
      render: (row) => (
        <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-400">
          {row.sort_order}
        </span>
      ),
    },
    {
      key: 'label_ar',
      header: 'التسمية بالعربية',
      sortable: true,
      render: (row) => (
        <span className="font-semibold text-slate-900 dark:text-white">
          {row.label_ar}
        </span>
      ),
    },
    {
      key: 'label_en',
      header: 'التسمية بالإنجليزية',
      render: (row) => (
        <span dir="ltr" className="text-xs text-slate-600 dark:text-slate-300">
          {row.label_en || '—'}
        </span>
      ),
    },
    {
      key: 'code',
      header: 'الرمز القياسي',
      sortable: true,
      render: (row) => (
        <span
          dir="ltr"
          className="font-mono-tabular text-xs font-medium text-[#0B1F3A] dark:text-[#C89B3C]"
        >
          {row.code}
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
          {row.is_active === 1 ? 'مفعل' : 'معطل'}
        </span>
      ),
    },
    {
      key: 'updated_at',
      header: 'آخر تحديث',
      sortable: true,
      render: (row) => (
        <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {formatIraqiDate(row.updated_at)}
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
            <button
              type="button"
              onClick={() => openEdit(row)}
              aria-label={`تعديل ${row.label_ar}`}
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#0B1F3A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`حذف ${row.label_ar}`}
              className="rounded-md border border-slate-200 p-1.5 text-red-600 transition-colors hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Category Segmented Tabs */}
      <div
        role="tablist"
        aria-label="تصنيفات القوائم المرجعية"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900"
      >
        {CATEGORIES.map((cat) => {
          const active = cat === activeCategory;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveCategory(cat);
                setPage(1);
              }}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {LOOKUP_CATEGORY_LABELS[cat]}
            </button>
          );
        })}
      </div>

      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        loading={loading}
        error={error}
        onRetry={() => void fetchLookups()}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder={`بحث في ${LOOKUP_CATEGORY_LABELS[activeCategory]}...`}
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
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
              setPage(1);
            }}
            aria-label="تصفية الحالة"
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">جميع الحالات</option>
            <option value="active">مفعل فقط</option>
            <option value="inactive">معطل فقط</option>
          </select>
        }
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E] dark:hover:bg-[#d8ad4d] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة عنصر</span>
            </button>
          ) : null
        }
      />

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `تعديل عنصر (${LOOKUP_CATEGORY_LABELS[activeCategory]})`
            : `إضافة عنصر جديد (${LOOKUP_CATEGORY_LABELS[activeCategory]})`
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="lookup-form-code"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                الرمز القياسي (إنجليزي)
              </label>
              <input
                id="lookup-form-code"
                type="text"
                dir="ltr"
                required
                disabled={Boolean(editing)}
                value={formCode}
                onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                placeholder="MISHRIF_RES"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm font-mono-tabular text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="lookup-form-order"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                ترتيب العرض
              </label>
              <input
                id="lookup-form-order"
                type="number"
                value={formSortOrder}
                onChange={(e) => setFormSortOrder(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="lookup-form-label-ar"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              التسمية بالعربية
            </label>
            <input
              id="lookup-form-label-ar"
              type="text"
              required
              value={formLabelAr}
              onChange={(e) => setFormLabelAr(e.target.value)}
              placeholder="مثال: تكوين المشرف"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="lookup-form-label-en"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              التسمية بالإنجليزية (اختياري)
            </label>
            <input
              id="lookup-form-label-en"
              type="text"
              dir="ltr"
              value={formLabelEn}
              onChange={(e) => setFormLabelEn(e.target.value)}
              placeholder="Mishrif Formation"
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
            <span>العنصر مفعل ومتاح في القوائم المنسدلة</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {saving ? 'جاري الحفظ...' : 'حفظ العنصر'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Soft Delete Confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="نقل العنصر إلى سلة المحذوفات"
        message={`هل تريد نقل (${deleteTarget?.label_ar}) إلى سلة المحذوفات؟ لن يظهر في القوائم المنسدلة ويمكن استعادته من سلة المحذوفات.`}
        confirmLabel="نقل للسلة"
        variant="warning"
        loading={deleting}
      />
    </div>
  );
}
