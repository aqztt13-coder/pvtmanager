import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Eye,
  Flame,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  InventoryItemRecord,
  InventoryTransactionRecord,
  InventoryTransactionType,
} from '../../types/domain.ts';
import {
  DOC_EXPIRY_LABELS,
  formatBytesSize,
  formatIraqiDate,
  HAZARD_CLASS_LABELS,
  INVENTORY_TX_TYPE_LABELS,
} from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface InventoryDetailModalProps {
  open: boolean;
  onClose: () => void;
  itemId: number | null;
  session: AuthenticatedSession;
  onUpdated: () => Promise<void>;
}

function base64ToBlobUrl(base64Data: string, mimeType: string): string {
  const byteString = atob(base64Data);
  const bytes = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) {
    bytes[i] = byteString.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export function InventoryDetailModal({
  open,
  onClose,
  itemId,
  session,
  onUpdated,
}: InventoryDetailModalProps) {
  const { showToast } = useToast();
  const sdsInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [item, setItem] = useState<InventoryItemRecord | null>(null);
  const [transactions, setTransactions] = useState<
    InventoryTransactionRecord[]
  >([]);

  // Stock transaction form
  const [txType, setTxType] = useState<InventoryTransactionType>('stock_out');
  const [txQty, setTxQty] = useState('');
  const [txDate, setTxDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [txRef, setTxRef] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // SDS upload & preview
  const [uploadingSds, setUploadingSds] = useState(false);
  const [sdsPreview, setSdsPreview] = useState<{
    filename: string;
    mimeType: string;
    objectUrl: string;
  } | null>(null);

  const canTx = session.permissions.includes('inventory.transactions');
  const canUpdate = session.permissions.includes('inventory.update');

  const loadDetail = useCallback(async () => {
    if (!itemId) return;
    setLoading(true);
    try {
      const res = await pvtApi.getInventoryItemDetail(itemId);
      setItem(res.item);
      setTransactions(res.transactions);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل تفاصيل الصنف المخزني',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [itemId, showToast]);

  useEffect(() => {
    if (open && itemId) {
      void loadDetail();
    }
  }, [open, itemId, loadDetail]);

  useEffect(() => {
    return () => {
      if (sdsPreview?.objectUrl) URL.revokeObjectURL(sdsPreview.objectUrl);
    };
  }, [sdsPreview]);

  async function handleRecordTx(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    const qtyNum = Number(txQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      showToast('warning', 'يرجى إدخال كمية صحيحة أكبر من صفر');
      return;
    }
    if (txType === 'stock_out' && qtyNum > item.current_quantity) {
      showToast(
        'error',
        `لا يمكن صرف كمية أكبر من الرصيد الحالي (${item.current_quantity} ${item.unit_of_measure})`
      );
      return;
    }
    setSavingTx(true);
    try {
      await pvtApi.recordInventoryTransaction(item.id, {
        transaction_type: txType,
        quantity: qtyNum,
        transaction_date: txDate,
        reference_no: txRef,
        notes: txNotes,
      });
      setTxQty('');
      setTxRef('');
      setTxNotes('');
      showToast('success', 'تم تثبيت الحركة المخزنية وتحديث الرصيد');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر تسجيل الحركة المخزنية',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingTx(false);
    }
  }

  function handleSdsUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !item) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('error', 'الحد الأقصى لحجم صحيفة السلامة 10 ميجابايت');
      return;
    }
    setUploadingSds(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = typeof reader.result === 'string' ? reader.result : '';
        await pvtApi.uploadInventorySds(item.id, {
          filename: file.name,
          mimeType: file.type,
          base64Data,
        });
        showToast('success', 'تم رفع صحيفة السلامة (SDS/MSDS) بنجاح');
        await Promise.all([loadDetail(), onUpdated()]);
      } catch (err) {
        showToast(
          'error',
          'تعذر رفع صحيفة السلامة',
          err instanceof ApiClientError ? err.message : undefined
        );
      } finally {
        setUploadingSds(false);
        if (sdsInputRef.current) sdsInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleOpenSds(previewOnly: boolean) {
    if (!item) return;
    try {
      const res = await pvtApi.downloadInventorySds(item.id);
      const url = base64ToBlobUrl(res.base64Data, res.item.sds_mime_type);
      if (previewOnly) {
        if (sdsPreview?.objectUrl) URL.revokeObjectURL(sdsPreview.objectUrl);
        setSdsPreview({
          filename: res.item.sds_original_filename,
          mimeType: res.item.sds_mime_type,
          objectUrl: url,
        });
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = res.item.sds_original_filename;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر فتح صحيفة السلامة',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={item ? item.name : 'تفاصيل الصنف المخزني'}
        subtitle={
          item ? `${item.item_code} · ${item.category_label}` : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {loading || !item ? (
          <div className="py-12 text-center text-xs text-slate-500">
            جاري تحميل بيانات المخزون...
          </div>
        ) : (
          <div className="space-y-5 text-xs">
            {/* Overview Strip */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <span className="text-slate-500">الكمية الحالية</span>
                <p
                  className={`mt-0.5 text-base font-extrabold tabular-nums ${
                    item.low_stock_alert
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-[#0B1F3A] dark:text-white'
                  }`}
                >
                  {item.current_quantity} {item.unit_of_measure}
                </p>
              </div>
              <div>
                <span className="text-slate-500">الحد الأدنى للتنبيه</span>
                <p className="mt-0.5 font-bold tabular-nums">
                  {item.min_stock_threshold} {item.unit_of_measure}
                </p>
              </div>
              <div>
                <span className="text-slate-500">موقع التخزين</span>
                <p className="mt-0.5 font-semibold">
                  {item.storage_location || '—'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">الصلاحية</span>
                <p className="mt-0.5 tabular-nums font-semibold">
                  {formatIraqiDate(item.expiry_date)} (
                  {DOC_EXPIRY_LABELS[item.expiry_alert_state]})
                </p>
              </div>
            </div>

            {/* Chemical Safety & SDS Section */}
            {item.is_chemical === 1 ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-800/60 dark:bg-amber-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-300">
                    <ShieldAlert className="h-4 w-4" />
                    <span>السلامة الكيميائية وصحيفة بيانات السلامة (SDS/MSDS)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {item.hazard_classifications.length === 0 ? (
                      <span className="rounded bg-white/80 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        مادة كيميائية عامة
                      </span>
                    ) : (
                      item.hazard_classifications.map((hc) => (
                        <span
                          key={hc}
                          className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800 dark:bg-red-950/60 dark:text-red-300"
                        >
                          <Flame className="h-3 w-3" />
                          {HAZARD_CLASS_LABELS[hc]}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white p-3 dark:border-amber-900/40 dark:bg-slate-900">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      {item.sds_original_filename
                        ? `ملف SDS المرفق: ${item.sds_original_filename} (${formatBytesSize(item.sds_size_bytes)})`
                        : 'لم يتم إرفاق صحيفة السلامة (SDS/MSDS) بعد'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {item.sds_stored_filename ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleOpenSds(true)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-semibold"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          معاينة SDS
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleOpenSds(false)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-semibold"
                        >
                          <Download className="h-3.5 w-3.5" />
                          تنزيل SDS
                        </button>
                      </>
                    ) : null}
                    {canUpdate ? (
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0B1F3A] px-3 py-1 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {uploadingSds ? 'جاري الرفع...' : 'رفع / تحديث SDS'}
                        </span>
                        <input
                          ref={sdsInputRef}
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp"
                          onChange={handleSdsUpload}
                          className="hidden"
                        />
                      </label>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Stock In / Stock Out / Return Form */}
            {canTx ? (
              <form
                onSubmit={(e) => void handleRecordTx(e)}
                className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
              >
                <h4 className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                  تسجيل حركة مخزنية (إدخال / صرف / إرجاع)
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                  <div>
                    <label className="mb-1 block font-semibold">
                      نوع الحركة
                    </label>
                    <select
                      value={txType}
                      onChange={(e) =>
                        setTxType(e.target.value as InventoryTransactionType)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    >
                      {Object.entries(INVENTORY_TX_TYPE_LABELS).map(
                        ([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">
                      الكمية ({item.unit_of_measure}) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={txQty}
                      onChange={(e) => setTxQty(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 tabular-nums dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">التاريخ</label>
                    <input
                      type="date"
                      value={txDate}
                      onChange={(e) => setTxDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">
                      رقم المستند / الطلب
                    </label>
                    <input
                      type="text"
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      placeholder="REQ-204"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={savingTx}
                      className="w-full rounded-lg bg-[#0B1F3A] py-1.5 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                    >
                      {savingTx ? 'جاري التثبيت...' : 'تثبيت الحركة'}
                    </button>
                  </div>
                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      value={txNotes}
                      onChange={(e) => setTxNotes(e.target.value)}
                      placeholder="ملاحظات الحركة أو الجهة المستفيدة..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>
                {item.low_stock_alert ? (
                  <p className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    تنبيه: الرصيد الحالي وصل أو انخفض عن الحد الأدنى المقرر!
                  </p>
                ) : null}
              </form>
            ) : null}

            {/* Transactions Ledger */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-700 dark:text-slate-300">
                سجل حركات الصنف ({transactions.length})
              </h4>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full border-collapse text-right">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                      <th className="p-2.5">التاريخ</th>
                      <th className="p-2.5">نوع الحركة</th>
                      <th className="p-2.5">الكمية</th>
                      <th className="p-2.5">الرصيد قبل ← بعد</th>
                      <th className="p-2.5">المرجع والمنفذ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {transactions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-6 text-center text-slate-500"
                        >
                          لا توجد حركات مخزنية مسجلة.
                        </td>
                      </tr>
                    ) : (
                      transactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="p-2.5 tabular-nums">
                            {formatIraqiDate(tx.transaction_date)}
                          </td>
                          <td className="p-2.5">
                            <span
                              className={`inline-flex items-center gap-1 font-bold ${
                                tx.transaction_type === 'stock_out'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {tx.transaction_type === 'stock_out' ? (
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowDownLeft className="h-3.5 w-3.5" />
                              )}
                              {INVENTORY_TX_TYPE_LABELS[tx.transaction_type]}
                            </span>
                          </td>
                          <td className="p-2.5 font-bold tabular-nums">
                            {tx.quantity} {item.unit_of_measure}
                          </td>
                          <td className="p-2.5 font-mono-tabular" dir="ltr">
                            {tx.balance_before} → {tx.balance_after}
                          </td>
                          <td className="p-2.5">
                            {tx.reference_no || '—'} ·{' '}
                            {tx.performed_by_name || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(sdsPreview)}
        onClose={() => {
          if (sdsPreview?.objectUrl) URL.revokeObjectURL(sdsPreview.objectUrl);
          setSdsPreview(null);
        }}
        title={`صحيفة السلامة (SDS): ${sdsPreview?.filename || ''}`}
        maxWidthClass="max-w-4xl"
      >
        {sdsPreview ? (
          sdsPreview.mimeType === 'application/pdf' ? (
            <iframe
              src={sdsPreview.objectUrl}
              title={sdsPreview.filename}
              className="h-[65vh] w-full rounded-lg border border-slate-200"
            />
          ) : (
            <div className="flex justify-center">
              <img
                src={sdsPreview.objectUrl}
                alt={sdsPreview.filename}
                className="max-h-[65vh] rounded-lg object-contain"
              />
            </div>
          )
        ) : null}
      </Modal>
    </>
  );
}
