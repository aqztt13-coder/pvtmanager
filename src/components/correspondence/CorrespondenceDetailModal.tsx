import {
  Download,
  Eye,
  FilePlus2,
  Paperclip,
  Printer,
  ScanLine,
  Trash2,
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
  BootStatus,
  CorrespondenceAttachmentRecord,
  CorrespondenceLogRecord,
  CorrespondenceRecord,
  CorrespondenceStatus,
  ScannerColorMode,
  ScannerOutputFormat,
  WiaCapabilitiesResponse,
} from '../../types/domain.ts';
import {
  CORR_PRIORITY_LABELS,
  CORR_STATUS_LABELS,
  CORR_TYPE_LABELS,
  DEFAULT_DIVISION_CREST,
  downloadBase64File,
  formatBytesSize,
  formatIraqiDate,
  formatIraqiDateTime,
  readFileAsBase64,
} from '../../utils/formatters.ts';
import {
  AttachmentPreviewModal,
  type PreviewAttachmentPayload,
} from '../common/AttachmentPreviewModal.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface CorrespondenceDetailModalProps {
  open: boolean;
  onClose: () => void;
  correspondenceId: number | null;
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  onUpdated: () => Promise<void>;
}

export function CorrespondenceDetailModal({
  open,
  onClose,
  correspondenceId,
  session,
  bootStatus,
  onUpdated,
}: CorrespondenceDetailModalProps) {
  const { showToast } = useToast();
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const scanFallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [item, setItem] = useState<CorrespondenceRecord | null>(null);
  const [logs, setLogs] = useState<CorrespondenceLogRecord[]>([]);
  const [attachments, setAttachments] = useState<CorrespondenceAttachmentRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Action log form
  const [actionTitle, setActionTitle] = useState('');
  const [nextStatus, setNextStatus] = useState<CorrespondenceStatus>('in_progress');
  const [actionBy, setActionBy] = useState(session.user.full_name);
  const [actionNotes, setActionNotes] = useState('');
  const [savingLog, setSavingLog] = useState(false);

  // Upload & preview
  const [uploading, setUploading] = useState(false);
  const [previewPayload, setPreviewPayload] =
    useState<PreviewAttachmentPayload | null>(null);

  // WIA Scanner Modal
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerCaps, setScannerCaps] = useState<WiaCapabilitiesResponse | null>(
    null
  );
  const [loadingScanner, setLoadingScanner] = useState(false);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [dpi, setDpi] = useState(200);
  const [colorMode, setColorMode] = useState<ScannerColorMode>('color');
  const [outputFormat, setOutputFormat] = useState<ScannerOutputFormat>('pdf');
  const [scanning, setScanning] = useState(false);

  const canUpdate = session.permissions.includes('correspondence.update');

  const loadDetail = useCallback(async () => {
    if (!correspondenceId) return;
    setLoading(true);
    try {
      const res = await pvtApi.getCorrespondenceDetail(correspondenceId);
      setItem(res.correspondence);
      setLogs(res.logs);
      setAttachments(res.attachments);
      setNextStatus(res.correspondence.follow_up_status);
      setActionBy(session.user.full_name);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل تفاصيل المراسلة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [correspondenceId, session.user.full_name, showToast]);

  useEffect(() => {
    if (open && correspondenceId) {
      void loadDetail();
    }
  }, [open, correspondenceId, loadDetail]);

  async function handleAddLog(e: FormEvent) {
    e.preventDefault();
    if (!item || !actionTitle.trim()) return;
    setSavingLog(true);
    try {
      await pvtApi.addCorrespondenceLog(item.id, {
        action_title: actionTitle.trim(),
        follow_up_status: nextStatus,
        action_by: actionBy.trim() || session.user.full_name,
        notes: actionNotes.trim(),
      });
      setActionTitle('');
      setActionNotes('');
      showToast('success', 'تمت إضافة إجراء المتابعة وتحديث حالة المراسلة');
      await loadDetail();
      await onUpdated();
    } catch (err) {
      showToast(
        'error',
        'تعذر تسجيل إجراء المتابعة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingLog(false);
    }
  }

  async function handleFileSelected(
    e: ChangeEvent<HTMLInputElement>,
    sourceKind: 'upload' | 'wia_scan'
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !item) return;
    setUploading(true);
    try {
      const encoded = await readFileAsBase64(file);
      await pvtApi.uploadCorrespondenceAttachment(item.id, {
        source_kind: sourceKind,
        filename: encoded.filename,
        mimeType: encoded.mimeType,
        base64: encoded.base64,
      });
      showToast(
        'success',
        sourceKind === 'wia_scan'
          ? 'تم استيراد الوثيقة الممسوحة وإرفاقها بالمراسلة'
          : 'تم رفع المرفق بنجاح'
      );
      setScannerOpen(false);
      await loadDetail();
      await onUpdated();
    } catch (err) {
      showToast(
        'error',
        'تعذر إرفاق الملف',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleOpenScannerModal() {
    setScannerOpen(true);
    setLoadingScanner(true);
    try {
      const caps = await pvtApi.getScannerCapabilities();
      setScannerCaps(caps);
      if (caps.scanners.length > 0) {
        setSelectedDeviceId(caps.scanners[0].id);
      } else {
        setSelectedDeviceId('');
      }
    } catch (err) {
      setScannerCaps({
        platform: 'unknown',
        wiaSupported: false,
        scanners: [],
        messageAr:
          err instanceof ApiClientError
            ? err.message
            : 'تعذر فحص الماسحات الضوئية المحلية.',
      });
    } finally {
      setLoadingScanner(false);
    }
  }

  async function handleStartWiaScan() {
    if (!item) return;
    setScanning(true);
    try {
      const scanned = await pvtApi.scanFromWia({
        deviceId: selectedDeviceId || undefined,
        dpi,
        colorMode,
        outputFormat,
      });
      await pvtApi.uploadCorrespondenceAttachment(item.id, {
        source_kind: 'wia_scan',
        filename: scanned.filename,
        mimeType: scanned.mimeType,
        base64: scanned.base64,
      });
      showToast('success', 'تم المسح الضوئي وإرفاق الوثيقة بنجاح');
      setScannerOpen(false);
      await loadDetail();
      await onUpdated();
    } catch (err) {
      showToast(
        'error',
        'تعذر إتمام المسح الضوئي عبر WIA',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setScanning(false);
    }
  }

  async function handlePreviewAttachment(att: CorrespondenceAttachmentRecord) {
    try {
      const file = await pvtApi.readCorrespondenceAttachment(att.id);
      setPreviewPayload(file);
    } catch (err) {
      showToast(
        'error',
        'تعذر قراءة المرفق',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleDownloadAttachment(att: CorrespondenceAttachmentRecord) {
    try {
      const file = await pvtApi.readCorrespondenceAttachment(att.id);
      downloadBase64File(file.filename, file.mimeType, file.base64);
    } catch (err) {
      showToast(
        'error',
        'تعذر تنزيل المرفق',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleDeleteAttachment(attId: number) {
    try {
      await pvtApi.deleteCorrespondenceAttachment(attId);
      showToast('success', 'تم حذف المرفق');
      await loadDetail();
      await onUpdated();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف المرفق',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={
          item
            ? `بطاقة المراسلة: ${item.reference_number}`
            : 'تفاصيل المراسلة الرسمية'
        }
        subtitle={
          item
            ? `${CORR_TYPE_LABELS[item.corr_type]} · ${CORR_STATUS_LABELS[item.follow_up_status]}`
            : undefined
        }
        maxWidthClass="max-w-5xl"
      >
        {loading && !item ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            جاري تحميل بيانات المراسلة...
          </div>
        ) : item ? (
          <div className="space-y-6">
            {/* Printable Header & Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 no-print">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-slate-100 px-2.5 py-1 font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                  {CORR_TYPE_LABELS[item.corr_type]}
                </span>
                <span
                  className={`rounded-md px-2.5 py-1 font-semibold ${
                    item.priority === 'confidential'
                      ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                      : item.priority === 'urgent'
                        ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  الأولوية: {CORR_PRIORITY_LABELS[item.priority]}
                </span>
                {item.is_overdue ? (
                  <span className="rounded-md bg-red-600 px-2.5 py-1 font-bold text-white">
                    متأخرة عن الموعد
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canUpdate ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleOpenScannerModal()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#C89B3C] px-3 py-2 text-xs font-bold text-[#08111E] hover:bg-[#b88d31]"
                    >
                      <ScanLine className="h-4 w-4" />
                      <span>مسح ضوئي للوثيقة (WIA)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      disabled={uploading}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Upload className="h-4 w-4" />
                      <span>{uploading ? 'جاري الرفع...' : 'إرفاق ملف محلي'}</span>
                    </button>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
                      className="hidden"
                      onChange={(e) => void handleFileSelected(e, 'upload')}
                    />
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-2 text-xs font-bold text-white hover:bg-[#13325b] dark:bg-slate-800"
                >
                  <Printer className="h-4 w-4" />
                  <span>طباعة البطاقة</span>
                </button>
              </div>
            </div>

            {/* Printable Institutional Card */}
            <div className="print-surface rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/50 space-y-5">
              <div className="hidden print:flex items-center justify-between border-b border-slate-300 pb-3">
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
                      {bootStatus.divisionName} · بطاقة متابعة مراسلة رسمية
                    </p>
                  </div>
                </div>
                <div className="text-left text-xs tabular-nums">
                  <p>الرقم الإشاري: {item.reference_number}</p>
                  <p>التاريخ: {formatIraqiDate(item.corr_date)}</p>
                </div>
              </div>

              <div>
                <h3 className="text-base font-bold text-[#0B1F3A] dark:text-white">
                  {item.subject}
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      الرقم الإشاري:
                    </span>
                    <p
                      dir="ltr"
                      className="mt-0.5 font-mono-tabular font-bold text-slate-900 dark:text-white text-right"
                    >
                      {item.reference_number}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      تاريخ الكتاب:
                    </span>
                    <p className="mt-0.5 font-semibold text-slate-900 tabular-nums dark:text-white">
                      {formatIraqiDate(item.corr_date)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      الجهة المرسلة:
                    </span>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {item.sender}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      الجهة المستلمة:
                    </span>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {item.receiver}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      القسم المسؤول:
                    </span>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {item.responsible_section || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      حالة المتابعة:
                    </span>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {CORR_STATUS_LABELS[item.follow_up_status]}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      تاريخ الاستحقاق:
                    </span>
                    <p className="mt-0.5 font-semibold text-slate-900 tabular-nums dark:text-white">
                      {formatIraqiDate(item.due_date)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      الروابط التشغيلية:
                    </span>
                    <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                      {[
                        item.linked_employee_name
                          ? `موظف: ${item.linked_employee_name}`
                          : '',
                        item.linked_equipment_name
                          ? `جهاز: ${item.linked_equipment_name}`
                          : '',
                        item.linked_report_title
                          ? `تقرير: ${item.linked_report_title}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </p>
                  </div>
                </div>
                {item.notes ? (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                    <span className="font-bold text-slate-900 dark:text-white">
                      ملاحظات:
                    </span>{' '}
                    {item.notes}
                  </div>
                ) : null}
              </div>

              {/* Action History Log */}
              <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <h4 className="mb-3 text-sm font-bold text-[#0B1F3A] dark:text-white">
                  سجل الإجراءات والمتابعة ({logs.length})
                </h4>
                {logs.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    لا توجد حركات متابعة مسجلة بعد.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {logs.map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">
                            {log.action_title}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400">
                            الحالة: {CORR_STATUS_LABELS[log.status_snapshot]} · بواسطة:{' '}
                            {log.action_by}
                            {log.notes ? ` · ${log.notes}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0 text-slate-500 tabular-nums dark:text-slate-400">
                          {formatIraqiDateTime(log.action_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Add Follow-up Action Form */}
            {canUpdate ? (
              <form
                onSubmit={(e) => void handleAddLog(e)}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 no-print space-y-3"
              >
                <h4 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  إضافة إجراء متابعة جديد
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      وصف الإجراء المتخذ *
                    </label>
                    <input
                      type="text"
                      required
                      value={actionTitle}
                      onChange={(e) => setActionTitle(e.target.value)}
                      placeholder="مثال: إحالة إلى مختبر التحاليل لإعداد الجواب..."
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      الحالة الجديدة
                    </label>
                    <select
                      value={nextStatus}
                      onChange={(e) =>
                        setNextStatus(e.target.value as CorrespondenceStatus)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {(Object.keys(CORR_STATUS_LABELS) as CorrespondenceStatus[]).map(
                        (st) => (
                          <option key={st} value={st}>
                            {CORR_STATUS_LABELS[st]}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      القائم بالإجراء
                    </label>
                    <input
                      type="text"
                      value={actionBy}
                      onChange={(e) => setActionBy(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      ملاحظات المتابعة
                    </label>
                    <input
                      type="text"
                      value={actionNotes}
                      onChange={(e) => setActionNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingLog}
                    className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#13325b] disabled:opacity-50 dark:bg-[#C89B3C] dark:text-[#08111E]"
                  >
                    {savingLog ? 'جاري الحفظ...' : 'تسجيل الإجراء'}
                  </button>
                </div>
              </form>
            ) : null}

            {/* Attachments Section */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 no-print">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="flex items-center gap-2 text-sm font-bold text-[#0B1F3A] dark:text-white">
                  <Paperclip className="h-4 w-4 text-[#C89B3C]" />
                  <span>المرفقات والوثائق الممسوحة ضوئياً ({attachments.length})</span>
                </h4>
              </div>
              {attachments.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد ملفات أو صور ممسوحة مرفقة بهذه المراسلة بعد.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {attachments.map((att) => {
                    const canInlinePreview =
                      att.mime_type === 'application/pdf' ||
                      att.mime_type.startsWith('image/');
                    return (
                      <div
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900 dark:text-white">
                            {att.original_filename}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {att.source_kind === 'wia_scan'
                              ? 'مسح ضوئي (WIA)'
                              : 'ملف مرفوع'}{' '}
                            · {formatBytesSize(att.size_bytes)} ·{' '}
                            {formatIraqiDateTime(att.uploaded_at)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {canInlinePreview ? (
                            <button
                              type="button"
                              onClick={() => void handlePreviewAttachment(att)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>معاينة</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleDownloadAttachment(att)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>تنزيل</span>
                          </button>
                          {canUpdate ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAttachment(att.id)}
                              aria-label={`حذف المرفق ${att.original_filename}`}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* WIA Offline Scanner Modal */}
      <Modal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="المسح الضوئي المباشر (Windows WIA - بدون إنترنت)"
        subtitle="التقاط الوثائق مباشرة من الماسحة الضوئية أو استيراد صورة/ملف ممسوح محلياً"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          {loadingScanner ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              جاري فحص الماسحات الضوئية المتصلة عبر Windows WIA...
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <p className="font-semibold text-[#0B1F3A] dark:text-[#C89B3C]">
                  حالة خدمة WIA:
                </p>
                <p className="mt-1">
                  {scannerCaps?.messageAr ||
                    'لم يتم العثور على ماسحة ضوئية نشطة. يمكنك استخدام الاستيراد المحلي المباشر أدناه.'}
                </p>
              </div>

              {scannerCaps && scannerCaps.scanners.length > 0 ? (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      الماسحة الضوئية المتصلة
                    </label>
                    <select
                      value={selectedDeviceId}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {scannerCaps.scanners.map((sc) => (
                        <option key={sc.id} value={sc.id}>
                          {sc.name} ({sc.manufacturer})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        الدقة (DPI)
                      </label>
                      <select
                        value={dpi}
                        onChange={(e) => setDpi(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value={150}>150 DPI</option>
                        <option value={200}>200 DPI</option>
                        <option value={300}>300 DPI</option>
                        <option value={600}>600 DPI</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        نمط الألوان
                      </label>
                      <select
                        value={colorMode}
                        onChange={(e) =>
                          setColorMode(e.target.value as ScannerColorMode)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="color">ملون</option>
                        <option value="grayscale">تدرج رمادي</option>
                        <option value="bw">أبيض وأسود</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        صيغة الحفظ
                      </label>
                      <select
                        value={outputFormat}
                        onChange={(e) =>
                          setOutputFormat(e.target.value as ScannerOutputFormat)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="pdf">PDF مستند</option>
                        <option value="jpg">JPG صورة</option>
                        <option value="png">PNG صورة</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={scanning}
                    onClick={() => void handleStartWiaScan()}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#13325b] disabled:opacity-50 dark:bg-[#C89B3C] dark:text-[#08111E]"
                  >
                    <ScanLine className="h-4 w-4" />
                    <span>
                      {scanning ? 'جاري المسح الضوئي...' : 'بدء المسح الضوئي الآن'}
                    </span>
                  </button>
                </div>
              ) : null}

              {/* Immediate Offline Local File Fallback */}
              <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-2">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  بديل الاستيراد المحلي المباشر (ملف أو صورة ممسوحة مسبقاً)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  في حال عدم توفر ماسحة WIA متصلة، اختر ملف PDF أو صورة ممسوحة من مجلد محلي على الجهاز لإرفاقها فوراً دون الحاجة للاتصال.
                </p>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => scanFallbackInputRef.current?.click()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FilePlus2 className="h-4 w-4 text-[#C89B3C]" />
                  <span>
                    {uploading
                      ? 'جاري الاستيراد...'
                      : 'استيراد وثيقة ممسوحة من مجلد محلي'}
                  </span>
                </button>
                <input
                  ref={scanFallbackInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => void handleFileSelected(e, 'wia_scan')}
                />
              </div>
            </>
          )}
        </div>
      </Modal>

      <AttachmentPreviewModal
        attachment={previewPayload}
        onClose={() => setPreviewPayload(null)}
      />
    </>
  );
}
