import {
  Download,
  Eye,
  Paperclip,
  Printer,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  BootStatus,
  MeetingAttachmentRecord,
  MeetingRecord,
} from '../../types/domain.ts';
import {
  DEFAULT_DIVISION_CREST,
  downloadBase64File,
  formatBytesSize,
  formatIraqiDateTime,
  readFileAsBase64,
} from '../../utils/formatters.ts';
import {
  AttachmentPreviewModal,
  type PreviewAttachmentPayload,
} from '../common/AttachmentPreviewModal.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface MeetingDetailModalProps {
  open: boolean;
  onClose: () => void;
  meetingId: number | null;
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  onUpdated: () => Promise<void>;
}

export function MeetingDetailModal({
  open,
  onClose,
  meetingId,
  session,
  bootStatus,
  onUpdated,
}: MeetingDetailModalProps) {
  const { showToast } = useToast();
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const [meeting, setMeeting] = useState<MeetingRecord | null>(null);
  const [attachments, setAttachments] = useState<MeetingAttachmentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewPayload, setPreviewPayload] =
    useState<PreviewAttachmentPayload | null>(null);

  const canUpdate = session.permissions.includes('meetings_tasks.update');

  const loadDetail = useCallback(async () => {
    if (!meetingId) return;
    setLoading(true);
    try {
      const res = await pvtApi.getMeetingDetail(meetingId);
      setMeeting(res.meeting);
      setAttachments(res.attachments);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل محضر الاجتماع',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [meetingId, showToast]);

  useEffect(() => {
    if (open && meetingId) {
      void loadDetail();
    }
  }, [open, meetingId, loadDetail]);

  async function handleUploadFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !meeting) return;
    setUploading(true);
    try {
      const encoded = await readFileAsBase64(file);
      await pvtApi.uploadMeetingAttachment(meeting.id, encoded);
      showToast('success', 'تم رفع مرفق الاجتماع');
      await loadDetail();
      await onUpdated();
    } catch (err) {
      showToast(
        'error',
        'تعذر رفع المرفق',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setUploading(false);
    }
  }

  async function handlePreview(att: MeetingAttachmentRecord) {
    try {
      const file = await pvtApi.readMeetingAttachment(att.id);
      setPreviewPayload(file);
    } catch (err) {
      showToast(
        'error',
        'تعذر معاينة الملف',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleDownload(att: MeetingAttachmentRecord) {
    try {
      const file = await pvtApi.readMeetingAttachment(att.id);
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
      await pvtApi.deleteMeetingAttachment(attId);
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
        title={meeting ? meeting.title : 'تفاصيل ومحضر الاجتماع'}
        subtitle={
          meeting ? formatIraqiDateTime(meeting.meeting_datetime) : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {loading && !meeting ? (
          <div className="py-12 text-center text-sm text-slate-500">
            جاري تحميل بيانات الاجتماع...
          </div>
        ) : meeting ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-end gap-2 no-print">
              {canUpdate ? (
                <>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => uploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Upload className="h-4 w-4" />
                    <span>{uploading ? 'جاري الرفع...' : 'رفع مرفق'}</span>
                  </button>
                  <input
                    ref={uploadRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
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
                <span>طباعة محضر الاجتماع</span>
              </button>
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
                      {bootStatus.divisionName} · محضر اجتماع رسمي
                    </p>
                  </div>
                </div>
                <span className="text-xs tabular-nums">
                  {formatIraqiDateTime(meeting.meeting_datetime)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    التاريخ والوقت:
                  </span>
                  <p className="mt-0.5 font-semibold text-slate-900 tabular-nums dark:text-white">
                    {formatIraqiDateTime(meeting.meeting_datetime)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    المكان:
                  </span>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {meeting.location || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    الجهة المنظمة / رئيس الجلسة:
                  </span>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {meeting.organizer || '—'}
                  </p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="mb-1 font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                    المشاركون والحضور:
                  </p>
                  <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">
                    {meeting.participants || '—'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="mb-1 font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                    جدول الأعمال:
                  </p>
                  <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">
                    {meeting.agenda || '—'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="mb-1 font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                    محضر الاجتماع والمناقشات:
                  </p>
                  <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">
                    {meeting.minutes || '—'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="mb-1 font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                    القرارات والتوصيات المعتمدة:
                  </p>
                  <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">
                    {meeting.decisions || '—'}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 no-print">
              <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0B1F3A] dark:text-white">
                <Paperclip className="h-4 w-4 text-[#C89B3C]" />
                <span>المرفقات ({attachments.length})</span>
              </h4>
              {attachments.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد ملفات مرفقة بهذا الاجتماع.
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
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>معاينة</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleDownload(att)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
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
