import { Eye } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type { AuditLogRecord } from '../../types/domain.ts';
import {
  AUDIT_ACTION_LABELS,
  formatIraqiDateTime,
  translateAuditAction,
  translateTargetType,
} from '../../utils/formatters.ts';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';

export function AuditLogsView() {
  const [items, setItems] = useState<AuditLogRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLogRecord | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listAuditLogs({
        search,
        action: actionFilter,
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
          : 'تعذر تحميل سجل التدقيق.'
      );
    } finally {
      setLoading(false);
    }
  }, [actionFilter, page, pageSize, search, sortDir]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const columns: DataTableColumn<AuditLogRecord>[] = [
    {
      key: 'id',
      header: 'التوقيت',
      sortable: true,
      render: (row) => (
        <span className="text-xs text-slate-600 tabular-nums dark:text-slate-300">
          {formatIraqiDateTime(row.created_at)}
        </span>
      ),
    },
    {
      key: 'username_snapshot',
      header: 'المستخدم',
      render: (row) => (
        <span dir="ltr" className="font-mono-tabular text-xs font-semibold">
          {row.username_snapshot}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'نوع العملية',
      render: (row) => (
        <span
          className={`text-xs font-semibold ${
            row.action.includes('FAILED') || row.action.includes('PURGE')
              ? 'text-red-600 dark:text-red-400'
              : row.action.includes('DELETE') || row.action.includes('LOCK')
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-[#0B1F3A] dark:text-[#C89B3C]'
          }`}
        >
          {translateAuditAction(row.action)}
        </span>
      ),
    },
    {
      key: 'target_type',
      header: 'الهدف',
      render: (row) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {translateTargetType(row.target_type)}
          {row.target_id ? ` · ${row.target_id}` : ''}
        </span>
      ),
    },
    {
      key: 'details',
      header: 'التفاصيل',
      align: 'left',
      render: (row) => (
        <button
          type="button"
          onClick={() => setSelectedLog(row)}
          aria-label={`عرض تفاصيل الحدث ${row.id}`}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>التفاصيل</span>
        </button>
      ),
    },
  ];

  let parsedDetails: Record<string, unknown> | null = null;
  if (selectedLog) {
    try {
      parsedDetails = JSON.parse(selectedLog.details_json) as Record<
        string,
        unknown
      >;
    } catch {
      parsedDetails = null;
    }
  }

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        loading={loading}
        error={error}
        onRetry={() => void fetchLogs()}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="ابحث باسم المستخدم أو رقم السجل أو التفاصيل..."
        sortBy="id"
        sortDir={sortDir}
        onSortChange={() => {
          setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
          setPage(1);
        }}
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
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            aria-label="تصفية حسب نوع العملية"
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="ALL">جميع العمليات</option>
            {Object.entries(AUDIT_ACTION_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        }
      />

      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="تفاصيل سجل التدقيق"
        subtitle={
          selectedLog ? formatIraqiDateTime(selectedLog.created_at) : undefined
        }
      >
        {selectedLog ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <p className="text-slate-500">المستخدم المنفذ</p>
                <p
                  dir="ltr"
                  className="mt-0.5 text-right font-mono-tabular font-semibold"
                >
                  {selectedLog.username_snapshot}
                </p>
              </div>
              <div>
                <p className="text-slate-500">العملية</p>
                <p className="mt-0.5 font-semibold">
                  {translateAuditAction(selectedLog.action)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">الهدف</p>
                <p className="mt-0.5 font-semibold">
                  {translateTargetType(selectedLog.target_type)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">المعرّف</p>
                <p
                  dir="ltr"
                  className="mt-0.5 text-right font-mono-tabular font-semibold"
                >
                  {selectedLog.target_id || '—'}
                </p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 font-semibold text-slate-700 dark:text-slate-300">
                البيانات المسجلة
              </p>
              <pre
                dir="ltr"
                className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-3 text-left text-[11px] font-mono-tabular text-slate-100 dark:border-slate-800"
              >
                {parsedDetails
                  ? JSON.stringify(parsedDetails, null, 2)
                  : selectedLog.details_json}
              </pre>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
