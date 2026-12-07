import { Download, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { base64ToBlob, downloadBase64File } from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';

export interface PreviewAttachmentPayload {
  filename: string;
  mimeType: string;
  base64: string;
}

interface AttachmentPreviewModalProps {
  attachment: PreviewAttachmentPayload | null;
  onClose: () => void;
}

export function AttachmentPreviewModal({
  attachment,
  onClose,
}: AttachmentPreviewModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!attachment) {
      setObjectUrl(null);
      return;
    }
    const mime = attachment.mimeType.toLowerCase();
    if (mime === 'application/pdf' || mime.startsWith('image/')) {
      const blob = base64ToBlob(attachment.base64, attachment.mimeType);
      const url = URL.createObjectURL(blob);
      setObjectUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    }
    setObjectUrl(null);
    return undefined;
  }, [attachment]);

  if (!attachment) return null;

  const isPdf = attachment.mimeType.toLowerCase() === 'application/pdf';
  const isImage = attachment.mimeType.toLowerCase().startsWith('image/');

  return (
    <Modal
      open={Boolean(attachment)}
      onClose={onClose}
      title={`معاينة المرفق: ${attachment.filename}`}
      subtitle={attachment.mimeType}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() =>
              downloadBase64File(
                attachment.filename,
                attachment.mimeType,
                attachment.base64
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#13325b] dark:bg-[#C89B3C] dark:text-[#08111E]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>تنزيل الملف</span>
          </button>
        </div>

        {isPdf && objectUrl ? (
          <iframe
            src={objectUrl}
            title={attachment.filename}
            className="h-[68vh] w-full rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-950"
          />
        ) : isImage && objectUrl ? (
          <div className="flex max-h-[68vh] items-center justify-center overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-3 dark:border-slate-700 dark:bg-slate-950">
            <img
              src={objectUrl}
              alt={attachment.filename}
              className="max-h-[64vh] max-w-full rounded object-contain"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-950/60">
            <FileText className="h-10 w-10 text-slate-400" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              المعاينة المضمنة غير مدعومة لهذا النوع من الملفات ({attachment.mimeType})
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              يمكنك تنزيل الملف وفتحه بالبرنامج المحلي المناسب (مثل Word أو Excel).
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
