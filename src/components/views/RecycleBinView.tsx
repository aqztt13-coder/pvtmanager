import { RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  RecycleBinEntry,
  RecycleEntityType,
} from '../../types/domain.ts';
import {
  formatIraqiDateTime,
  translateTargetType,
} from '../../utils/formatters.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface RecycleBinViewProps {
  session: AuthenticatedSession;
}

export function RecycleBinView({ session }: RecycleBinViewProps) {
  const { showToast } = useToast();
  const [allItems, setAllItems] = useState<RecycleBinEntry[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | RecycleEntityType>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [restoreTarget, setRestoreTarget] = useState<RecycleBinEntry | null>(
    null
  );
  const [purgeTarget, setPurgeTarget] = useState<RecycleBinEntry | null>(null);
  const [busy, setBusy] = useState(false);

  const canRestore = session.permissions.includes('recycle_bin.restore');
  const canPurge = session.permissions.includes('recycle_bin.purge');

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await pvtApi.listRecycleBin();
      setAllItems(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل سلة المحذوفات.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems]);

  const filtered = allItems.filter((item) => {
    if (typeFilter !== 'all' && item.entity_type !== typeFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  async function handleRestore() {
    if (!restoreTarget) return;
    setBusy(true);
    try {
      await pvtApi.restoreRecycleItem(
        restoreTarget.entity_type,
        restoreTarget.id
      );
      showToast('success', 'تمت استعادة السجل بنجاح');
      setRestoreTarget(null);
      await fetchItems();
    } catch (err) {
      showToast(
        'error',
        'تعذر استعادة السجل',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setBusy(false);
    }
  }

  async function handlePurge() {
    if (!purgeTarget) return;
    setBusy(true);
    try {
      await pvtApi.purgeRecycleItem(purgeTarget.entity_type, purgeTarget.id);
      showToast('success', 'تم الحذف النهائي للسجل من قاعدة البيانات');
      setPurgeTarget(null);
      await fetchItems();
    } catch (err) {
      showToast(
        'error',
        'تعذر الحذف النهائي',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setBusy(false);
    }
  }

  const columns: DataTableColumn<RecycleBinEntry>[] = [
    {
      key: 'title',
      header: 'السجل',
      render: (row) => (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-slate-900 dark:text-white">
              {row.title}
            </p>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {translateTargetType(row.entity_type)}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {row.subtitle}
          </p>
        </div>
      ),
    },
    {
      key: 'deleted_at',
      header: 'تاريخ النقل للسلة',
      render: (row) => (
        <span className="text-xs text-slate-600 tabular-nums dark:text-slate-300">
          {formatIraqiDateTime(row.deleted_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'الإجراءات',
      align: 'left',
      render: (row) => (
        <div className="flex items-center justify-end gap-2">
          {canRestore ? (
            <button
              type="button"
              onClick={() => setRestoreTarget(row)}
              aria-label={`استعادة ${row.title}`}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>استعادة</span>
            </button>
          ) : null}
          {canPurge ? (
            <button
              type="button"
              onClick={() => setPurgeTarget(row)}
              aria-label={`حذف نهائي ${row.title}`}
              className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>حذف نهائي</span>
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={paged}
        rowKey={(row) => `${row.entity_type}-${row.id}`}
        loading={loading}
        error={error}
        onRetry={() => void fetchItems()}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="بحث في السجلات المحذوفة..."
        page={page}
        pageSize={pageSize}
        total={filtered.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        filters={
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'all' | RecycleEntityType);
              setPage(1);
            }}
            aria-label="تصفية نوع السجل"
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">جميع السجلات</option>
            <option value="user">حسابات المستخدمين</option>
            <option value="lookup_value">القوائم المرجعية</option>
            <option value="field">الحقول النفطية</option>
            <option value="well">الآبار</option>
            <option value="cylinder">أسطوانات الفحص</option>
            <option value="sample">العينات النفطية والغازية</option>
            <option value="pvt_analysis">تحاليل PVT</option>
            <option value="employee">ملفات الموظفين</option>
            <option value="employee_document">وثائق الملف الرقمي</option>
            <option value="official_holiday">العطل الرسمية</option>
            <option value="equipment">الأجهزة المختبرية</option>
            <option value="inventory_item">أصناف المخزون</option>
            <option value="correspondence">المراسلات الرسمية</option>
            <option value="archive_report">أرشيف التقارير</option>
            <option value="daily_operation">العمليات اليومية</option>
            <option value="meeting">الاجتماعات والمحاضر</option>
            <option value="task">المهام والمتابعة</option>
            <option value="safety_record">سجلات السلامة</option>
          </select>
        }
        emptyTitle="سلة المحذوفات فارغة"
        emptyDescription="لا توجد سجلات محذوفة مؤقتاً في الوقت الحالي."
      />

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
        onConfirm={() => void handleRestore()}
        title="استعادة السجل"
        message={`هل تريد استعادة (${restoreTarget?.title}) وإعادته للعمل داخل النظام؟`}
        confirmLabel="استعادة الآن"
        variant="primary"
        loading={busy}
      />

      <ConfirmDialog
        open={Boolean(purgeTarget)}
        onClose={() => setPurgeTarget(null)}
        onConfirm={() => void handlePurge()}
        title="تحذير: حذف نهائي لا يمكن التراجع عنه"
        message={`سيتم مسح (${purgeTarget?.title}) نهائياً من قاعدة البيانات المحلية. هل أنت متأكد؟`}
        confirmLabel="حذف نهائي"
        variant="danger"
        loading={busy}
      />
    </div>
  );
}
