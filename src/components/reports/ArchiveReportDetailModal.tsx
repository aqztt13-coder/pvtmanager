import {
  Download,
  Eye,
  FileArchive,
  Paperclip,
  Printer,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  ArchiveReportAttachmentRecord,
  ArchiveReportRecord,
  AuthenticatedSession,
  BootStatus,
} from '../../types/domain.ts';
import {
  DEFAULT_DIVISION_CREST,
  downloadBase64File,
  formatBytesSize,
  formatIraqiDate,
  formatIraqiDateTime,
  readFileAsBase64,
  REPORT_CATEGORY_LABELS,
} from '../../utils/formatters.ts';
import {
  AttachmentPreviewModal,
  type PreviewAttachmentPayload,
} from '../common/AttachmentPreviewModal.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface ArchiveReportDetailModalProps {
  open: boolean;
  onClose: () => void;
  reportId: number | null;
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  onUpdated: () => Promise<void>;
}

export function ArchiveReportDetailModal({
  open,
  onClose,
  reportId,
  session,
  bootStatus,
  onUpdated,
}: ArchiveReportDetailModalProps) {
  const { showToast } = useToast();
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const [report, setReport] = useState<ArchiveReportRecord | null>(null);
  const [attachments, setAttachments] = useState<ArchiveReportAttachmentRecord[]>(
    []
  );
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewPayload, setPreviewPayload] =
    useState<PreviewAttachmentPayload | null>(null);

  const canUpdate = session.permissions.includes('reports_archive.update');

  const loadDetail = useCallback(async () => {
    if (!reportId) return;
    setLoading(true);
    try {
      const res = await pvtApi.getArchiveReportDetail(reportId);
      setReport(res.report);
      setAttachments(res.attachments);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل تفاصيل التقرير',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [reportId, showToast]);

  useEffect(() => {
    if (open && reportId) {
      void loadDetail();
    }
  }, [open, reportId, loadDetail]);

  async function handleUploadFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !report) return;
    setUploading(true);
    try {
      const encoded = await readFileAsBase64(file);
      await pvtApi.uploadArchiveReportAttachment(report.id, encoded);
      showToast('success', 'تم رفع ملف التقرير إلى الأرشيف');
      await loadDetail();
      await onUpdated();
    } catch (err) {
      showToast(
        'error',
        'تعذر رفع الملف',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setUploading(false);
    }
  }

  async function handlePreview(att: ArchiveReportAttachmentRecord) {
    try {
      const file = await pvtApi.readArchiveReportAttachment(att.id);
      setPreviewPayload(file);
    } catch (err) {
      showToast(
        'error',
        'تعذر معاينة الملف',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleDownload(att: ArchiveReportAttachmentRecord) {
    try {
      const file = await pvtApi.readArchiveReportAttachment(att.id);
      downloadBase64File(file.filename, file.mimeType, file.base64);
    } catch (err) {
      showToast(
        'error',
        'تعذر تنزيل الملف',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleDeleteAttachment(attId: number) {
    try {
      await pvtApi.deleteArchiveReportAttachment(attId);
      showToast('success', 'تم حذف الملف المرفق');
      await loadDetail();
      await onUpdated();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف الملف',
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
        title={report ? report.title : 'تفاصيل التقرير المؤرشف'}
        subtitle={
          report
            ? `${REPORT_CATEGORY_LABELS[report.report_category]} · ${report.reference_number}`
            : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {loading && !report ? (
          <div className="py-12 text-center text-sm text-slate-500">
            جاري تحميل بيانات التقرير...
          </div>
        ) : report ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 no-print">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-3 py-1 text-xs font-bold text-[#0B1F3A] dark:bg-slate-800 dark:text-[#C89B3C]">
                <FileArchive className="h-3.5 w-3.5" />
                <span>{REPORT_CATEGORY_LABELS[report.report_category]}</span>
              </span>
              <div className="flex items-center gap-2">
                {canUpdate ? (
                  <>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => uploadRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Upload className="h-4 w-4" />
                      <span>
                        {uploading ? 'جاري الرفع...' : 'رفع ملف التقرير'}
                      </span>
                    </button>
                    <input
                      ref={uploadRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={(e) => void handleUploadFile(e)}
                    />
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-2 text-xs font-bold text-white hover:bg-[#13325b] dark:bg-[#C89B3C] dark:text-[#08111E]"
                >
                  <Printer className="h-4 w-4" />
                  <span>طباعة بطاقة الأرشفة</span>
                </button>
              </div>
            </div>

            <div className="print-surface rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/50 space-y-4">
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
                      {bootStatus.divisionName} · بطاقة تقرير مؤرشف
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono-tabular">
                  {report.reference_number}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    الرقم المرجعي:
                  </span>
                  <p
                    dir="ltr"
                    className="mt-0.5 font-mono-tabular font-bold text-slate-900 dark:text-white text-right"
                  >
                    {report.reference_number}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    تاريخ التقرير:
                  </span>
                  <p className="mt-0.5 font-semibold text-slate-900 tabular-nums dark:text-white">
                    {formatIraqiDate(report.report_date)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    الجهة / القسم:
                  </span>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {report.entity_section || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    المعد / المؤلف:
                  </span>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {report.author || '—'}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    الموضوع:
                  </span>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {report.subject || '—'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 text-xs sm:grid-cols-2 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    الكلمات المفتاحية:
                  </span>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {report.keywords || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    الروابط المختبرية والإدارية:
                  </span>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {[
                      report.linked_sample_number
                        ? `عينة: ${report.linked_sample_number}`
                        : '',
                      report.linked_well_name
                        ? `بئر: ${report.linked_well_name}`
                        : '',
                      report.linked_employee_name
                        ? `موظف: ${report.linked_employee_name}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </p>
                </div>
              </div>

              {report.notes ? (
                <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <span className="font-bold">ملاحظات:</span> {report.notes}
                </div>
              ) : null}
            </div>

            {/* Report Attachments */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 no-print">
              <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0B1F3A] dark:text-white">
                <Paperclip className="h-4 w-4 text-[#C89B3C]" />
                <span>ملفات التقرير المرفقة ({attachments.length})</span>
              </h4>
              {attachments.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد ملفات مرفقة بهذا التقرير بعد. يدعم الأرشيف ملفات PDF و Word و Excel والصور.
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
                          <p className="text-slate-500 tabular-nums dark:text-slate-400">
                            {formatBytesSize(att.size_bytes)} ·{' '}
                            {formatIraqiDateTime(att.uploaded_at)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {canInlinePreview ? (
                            <button
                              type="button"
                              onClick={() => void handlePreview(att)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>معاينة</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleDownload(att)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>تنزيل</span>
                          </button>
                          {canUpdate ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAttachment(att.id)}
                              aria-label={`حذف ${att.original_filename}`}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300"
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

      <AttachmentPreviewModal
        attachment={previewPayload}
        onClose={() => setPreviewPayload(null)}
      />
    </>
  );
}
