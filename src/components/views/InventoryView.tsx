import {
  AlertTriangle,
  ArrowLeftRight,
  Edit3,
  Flame,
  PackageCheck,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  HazardClass,
  InventoryItemRecord,
  InventoryTransactionRecord,
  LookupValueRecord,
} from '../../types/domain.ts';
import {
  DOC_EXPIRY_LABELS,
  formatIraqiDate,
  HAZARD_CLASS_LABELS,
  INVENTORY_TX_TYPE_LABELS,
} from '../../utils/formatters.ts';
import { InventoryDetailModal } from '../inventory/InventoryDetailModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface InventoryViewProps {
  session: AuthenticatedSession;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

export function InventoryView({ session, focusRequest }: InventoryViewProps) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'items' | 'transactions'>('items');

  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [recentTxs, setRecentTxs] = useState<InventoryTransactionRecord[]>([]);
  const [categories, setCategories] = useState<LookupValueRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [chemicalOnly, setChemicalOnly] = useState(false);
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InventoryItemRecord | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!focusRequest) return;
    setSubTab('items');
    if (focusRequest.recordId) {
      setDetailId(focusRequest.recordId);
    } else {
      setAlertsOnly(true);
    }
  }, [focusRequest?.nonce, focusRequest?.recordId]);

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItemRecord | null>(null);
  const [itemCode, setItemCode] = useState('');
  const [name, setName] = useState('');
  const [categoryCode, setCategoryCode] = useState('');
  const [initialQty, setInitialQty] = useState('0');
  const [unit, setUnit] = useState('لتر');
  const [minThreshold, setMinThreshold] = useState('5');
  const [storageLoc, setStorageLoc] = useState('');
  const [receiptDate, setReceiptDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [supplier, setSupplier] = useState('');
  const [isChemical, setIsChemical] = useState(false);
  const [hazards, setHazards] = useState<HazardClass[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const canCreate = session.permissions.includes('inventory.create');
  const canUpdate = session.permissions.includes('inventory.update');
  const canDelete = session.permissions.includes('inventory.delete');

  const loadCategories = useCallback(async () => {
    try {
      const res = await pvtApi.listLookups({
        category: 'inventory_categories',
        status: 'active',
        pageSize: 100,
      });
      setCategories(res.items);
      if (res.items.length > 0 && !categoryCode) {
        setCategoryCode(res.items[0].code);
      }
    } catch {
      // ignore
    }
  }, [categoryCode]);

  const fetchInventory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listInventoryItems({
        search: search || undefined,
        categoryCode: categoryFilter || undefined,
        chemicalOnly,
        alertsOnly,
        page,
        pageSize,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل بيانات المخزون.'
      );
    } finally {
      setLoading(false);
    }
  }, [alertsOnly, categoryFilter, chemicalOnly, page, pageSize, search]);

  const fetchRecentTxs = useCallback(async () => {
    try {
      const txs = await pvtApi.listRecentInventoryTransactions();
      setRecentTxs(txs);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل حركات المخزون',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }, [showToast]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    void fetchInventory();
  }, [fetchInventory]);

  useEffect(() => {
    if (subTab === 'transactions') {
      void fetchRecentTxs();
    }
  }, [subTab, fetchRecentTxs]);

  function openCreateModal() {
    setEditing(null);
    setItemCode('');
    setName('');
    setCategoryCode(categories[0]?.code ?? '');
    setInitialQty('0');
    setUnit('لتر');
    setMinThreshold('5');
    setStorageLoc('');
    setReceiptDate('');
    setExpiryDate('');
    setSupplier('');
    setIsChemical(false);
    setHazards([]);
    setNotes('');
    setModalOpen(true);
  }

  function openEditModal(item: InventoryItemRecord) {
    setEditing(item);
    setItemCode(item.item_code);
    setName(item.name);
    setCategoryCode(item.category_code);
    setInitialQty(String(item.current_quantity));
    setUnit(item.unit_of_measure);
    setMinThreshold(String(item.min_stock_threshold));
    setStorageLoc(item.storage_location);
    setReceiptDate(item.receipt_date);
    setExpiryDate(item.expiry_date ?? '');
    setSupplier(item.supplier);
    setIsChemical(item.is_chemical === 1);
    setHazards(item.hazard_classifications);
    setNotes(item.notes);
    setModalOpen(true);
  }

  function toggleHazard(hc: HazardClass) {
    setHazards((prev) =>
      prev.includes(hc) ? prev.filter((x) => x !== hc) : [...prev, hc]
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await pvtApi.updateInventoryItem(editing.id, {
          item_code: itemCode,
          name,
          category_code: categoryCode,
          unit_of_measure: unit,
          min_stock_threshold: Number(minThreshold) || 0,
          storage_location: storageLoc,
          receipt_date: receiptDate,
          expiry_date: expiryDate || null,
          supplier,
          is_chemical: isChemical,
          hazard_classifications: hazards,
          notes,
        });
        showToast('success', 'تم تحديث الصنف المخزني');
      } else {
        await pvtApi.createInventoryItem({
          item_code: itemCode,
          name,
          category_code: categoryCode,
          current_quantity: Number(initialQty) || 0,
          unit_of_measure: unit,
          min_stock_threshold: Number(minThreshold) || 0,
          storage_location: storageLoc,
          receipt_date: receiptDate,
          expiry_date: expiryDate || null,
          supplier,
          is_chemical: isChemical,
          hazard_classifications: hazards,
          notes,
        });
        showToast('success', 'تمت إضافة الصنف المخزني');
      }
      setModalOpen(false);
      await fetchInventory();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ الصنف المخزني',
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
      await pvtApi.softDeleteInventoryItem(deleteTarget.id);
      setDeleteTarget(null);
      showToast('info', 'تم نقل الصنف إلى سلة المحذوفات');
      await fetchInventory();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف الصنف',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const columns: DataTableColumn<InventoryItemRecord>[] = [
    {
      key: 'item_code',
      header: 'رمز الصنف',
      render: (row) => (
        <span dir="ltr" className="font-mono-tabular font-bold text-slate-900 dark:text-white">
          {row.item_code}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'اسم المادة / الصنف',
      render: (row) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-bold text-slate-900 dark:text-white">
              {row.name}
            </p>
            {row.is_chemical === 1 ? (
              <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <Flame className="h-3 w-3" />
                كيميائي
              </span>
            ) : null}
          </div>
          <p className="text-xs text-slate-500">
            {row.category_label} · التخزين: {row.storage_location || '—'}
          </p>
          {row.hazard_classifications.length > 0 ? (
            <div className="mt-1 flex flex-wrap gap-1">
              {row.hazard_classifications.map((hc) => (
                <span
                  key={hc}
                  className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300"
                >
                  {HAZARD_CLASS_LABELS[hc]}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'quantity',
      header: 'الرصيد والحد الأدنى',
      render: (row) => (
        <div className="text-xs">
          <p
            className={`font-extrabold tabular-nums ${
              row.low_stock_alert
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {row.current_quantity} {row.unit_of_measure}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            الحد الأدنى: {row.min_stock_threshold}
            {row.low_stock_alert ? ' · نقص مخزون!' : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'expiry',
      header: 'الصلاحية و SDS',
      render: (row) => (
        <div className="space-y-1 text-xs">
          <span
            className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
              row.expiry_alert_state === 'expired'
                ? 'bg-red-100 text-red-700'
                : row.expiry_alert_state === 'expiring_soon'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {row.expiry_date
              ? `${formatIraqiDate(row.expiry_date)} (${DOC_EXPIRY_LABELS[row.expiry_alert_state]})`
              : 'بدون انتهاء'}
          </span>
          {row.is_chemical === 1 ? (
            <p className="text-[11px] text-slate-500">
              SDS: {row.sds_stored_filename ? 'مرفق' : 'غير مرفق'}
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
            className="inline-flex items-center gap-1 rounded-md border border-[#0B1F3A]/30 bg-[#0B1F3A]/5 px-2.5 py-1 text-xs font-semibold text-[#0B1F3A] dark:border-[#C89B3C]/40 dark:bg-[#C89B3C]/10 dark:text-[#C89B3C]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>الحركات / SDS</span>
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEditModal(row)}
              aria-label={`تعديل ${row.name}`}
              className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`حذف ${row.name}`}
              className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400"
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
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setSubTab('items')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            subTab === 'items'
              ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          <PackageCheck className="h-3.5 w-3.5" />
          <span>سجل المخزون والمواد الكيميائية</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('transactions')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
            subTab === 'transactions'
              ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          <span>دفتر الحركات المخزنية الأخير</span>
        </button>
      </div>

      {subTab === 'items' ? (
        <DataTable
          columns={columns}
          data={items}
          rowKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={() => void fetchInventory()}
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="بحث باسم المادة أو الرمز المخزني أو المورد..."
          filters={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="تصفية التصنيف"
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">جميع التصنيفات</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.code}>
                    {c.label_ar}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setChemicalOnly((p) => !p);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold ${
                  chemicalOnly
                    ? 'border-[#C89B3C] bg-[#C89B3C]/15 text-[#0B1F3A] dark:text-[#C89B3C]'
                    : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                <span>المواد الكيميائية</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAlertsOnly((p) => !p);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold ${
                  alertsOnly
                    ? 'border-red-500 bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                    : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>نقص / صلاحية فقط</span>
              </button>
            </div>
          }
          actions={
            canCreate ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#13325c] dark:bg-[#C89B3C] dark:text-[#08111E]"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة صنف مخزني</span>
              </button>
            ) : null
          }
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          emptyTitle="لا توجد أصناف مخزنية مسجلة"
          emptyDescription="أضف المستلزمات المختبرية أو المواد الكيميائية أو استوردها عبر Excel."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-bold text-[#0B1F3A] dark:text-white">
            أحدث الحركات المخزنية المسجلة
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-right">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                  <th className="p-2.5">التاريخ</th>
                  <th className="p-2.5">الصنف</th>
                  <th className="p-2.5">الحركة</th>
                  <th className="p-2.5">الكمية</th>
                  <th className="p-2.5">الرصيد قبل ← بعد</th>
                  <th className="p-2.5">المنفذ / المرجع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentTxs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      لا توجد حركات مخزنية مسجلة بعد.
                    </td>
                  </tr>
                ) : (
                  recentTxs.map((tx) => (
                    <tr key={tx.id}>
                      <td className="p-2.5 tabular-nums">
                        {formatIraqiDate(tx.transaction_date)}
                      </td>
                      <td className="p-2.5 font-semibold">
                        {tx.item_name} ({tx.item_code})
                      </td>
                      <td className="p-2.5 font-bold">
                        {INVENTORY_TX_TYPE_LABELS[tx.transaction_type]}
                      </td>
                      <td className="p-2.5 tabular-nums font-bold">
                        {tx.quantity}
                      </td>
                      <td className="p-2.5 font-mono-tabular" dir="ltr">
                        {tx.balance_before} → {tx.balance_after}
                      </td>
                      <td className="p-2.5">
                        {tx.performed_by_name} · {tx.reference_no || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Item Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'تعديل الصنف المخزني' : 'إضافة صنف مخزني / مادة كيميائية'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold">
                رمز الصنف (Item Code) *
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={itemCode}
                onChange={(e) => setItemCode(e.target.value)}
                placeholder="INV-CHM-01"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-tabular dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">اسم الصنف *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="تولوين نقي عالي النقاوة"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">التصنيف *</label>
              <select
                required
                value={categoryCode}
                onChange={(e) => setCategoryCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.code}>
                    {c.label_ar}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">وحدة القياس</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="لتر / أسطوانة / عبوة"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            {!editing ? (
              <div>
                <label className="mb-1 block font-semibold">
                  الكمية الافتتاحية
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={initialQty}
                  onChange={(e) => setInitialQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            ) : null}
            <div>
              <label className="mb-1 block font-semibold">
                الحد الأدنى للتنبيه
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={minThreshold}
                onChange={(e) => setMinThreshold(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">موقع التخزين</label>
              <input
                type="text"
                value={storageLoc}
                onChange={(e) => setStorageLoc(e.target.value)}
                placeholder="خزانة المواد الكيميائية B"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">المورد</label>
              <input
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">تاريخ الاستلام</label>
              <input
                type="date"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">
                تاريخ انتهاء الصلاحية
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {/* Chemical Safety Toggle & Hazards */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <label className="flex cursor-pointer items-center gap-2 font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
              <input
                type="checkbox"
                checked={isChemical}
                onChange={(e) => setIsChemical(e.target.checked)}
                className="h-4 w-4 accent-[#0B1F3A]"
              />
              <span>مادة كيميائية / غاز مضغوط (تتطلب تصنيف مخاطر و SDS)</span>
            </label>
            {isChemical ? (
              <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
                {(Object.entries(HAZARD_CLASS_LABELS) as [HazardClass, string][]).map(
                  ([hc, label]) => (
                    <label
                      key={hc}
                      className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <input
                        type="checkbox"
                        checked={hazards.includes(hc)}
                        onChange={() => toggleHazard(hc)}
                      />
                      <span>{label}</span>
                    </label>
                  )
                )}
              </div>
            ) : null}
          </div>

          <div>
            <label className="mb-1 block font-semibold">ملاحظات</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {saving ? 'جاري الحفظ...' : 'حفظ الصنف'}
            </button>
          </div>
        </form>
      </Modal>

      <InventoryDetailModal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        itemId={detailId}
        session={session}
        onUpdated={fetchInventory}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="نقل الصنف إلى سلة المحذوفات"
        message={`هل تريد نقل (${deleteTarget?.name}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
