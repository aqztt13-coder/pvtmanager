import { FileDown, Printer, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  ReportGenerateInput,
  ReportHtmlPreviewResponse,
} from '../../types/domain.ts';
import { downloadBase64File } from '../../utils/formatters.ts';
import { useToast } from '../ui/ToastProvider.tsx';

interface PdfPreviewModalProps {
  open: boolean;
  onClose: () => void;
  preview: ReportHtmlPreviewResponse | null;
  reportInput: ReportGenerateInput | null;
  canExport?: boolean;
}

export function PdfPreviewModal({
  open,
  onClose,
  preview,
  reportInput,
  canExport = true,
}: PdfPreviewModalProps) {
  const { showToast } = useToast();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printing, setPrinting] = useState(false);

  if (!open || !preview) return null;

  async function handlePrint() {
    if (!preview || !reportInput) return;
    setPrinting(true);
    try {
      if (pvtApi.isElectronDesktop()) {
        const printed = await pvtApi.printOfficialReportHtml(preview.html);
        if (printed) {
          showToast('success', 'تم إرسال التقرير إلى الطابعة بنجاح');
        }
      } else {
        const win = iframeRef.current?.contentWindow;
        if (win) {
          win.focus();
          win.print();
        } else {
          window.print();
        }
        await pvtApi.recordPdfAudit(
          reportInput.dataset,
          preview.reportNumber,
          preview.rowCount
        );
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر تنفيذ الطباعة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setPrinting(false);
    }
  }

  async function handleExportPdf() {
    if (!preview || !reportInput) return;
    setExportingPdf(true);
    try {
      const pdfResult = await pvtApi.exportOfficialPdf(reportInput);
      if (pdfResult) {
        downloadBase64File(
          pdfResult.filename,
          pdfResult.mimeType,
          pdfResult.base64Data
        );
        showToast('success', `تم إنشاء وحفظ ملف PDF: ${pdfResult.filename}`);
      } else {
        const win = iframeRef.current?.contentWindow;
        if (win) {
          win.focus();
          win.print();
        }
        await pvtApi.recordPdfAudit(
          reportInput.dataset,
          preview.reportNumber,
          preview.rowCount
        );
        showToast(
          'info',
          'اختر "حفظ بتنسيق PDF" من نافذة الطباعة لحفظ نسخة التقرير'
        );
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر تصدير ملف PDF',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-preview-modal-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <h3
              id="pdf-preview-modal-title"
              className="truncate text-sm font-bold text-[#0B1F3A] sm:text-base dark:text-white"
            >
              معاينة التقرير الرسمي قبل الطباعة — {preview.title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              الرقم المرجعي: <span dir="ltr" className="font-mono-tabular">{preview.reportNumber}</span>
              {' · '}
              عدد السجلات: {preview.rowCount}
              {' · '}
              الاتجاه: {preview.orientation === 'landscape' ? 'أفقي (Landscape)' : 'عمودي (Portrait)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={printing}
              onClick={() => void handlePrint()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Printer className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
              <span>{printing ? 'جاري التحضير...' : 'طباعة التقرير'}</span>
            </button>

            {canExport ? (
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportPdf()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E] whitespace-nowrap"
              >
                <FileDown className="h-4 w-4" />
                <span>{exportingPdf ? 'جاري إنشاء PDF...' : 'حفظ / تصدير PDF'}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المعاينة"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Rendered A4 Arabic RTL Preview */}
        <div className="flex-1 overflow-hidden bg-slate-100 p-3 sm:p-5 dark:bg-slate-950">
          <iframe
            ref={iframeRef}
            srcDoc={preview.html}
            sandbox="allow-modals allow-same-origin"
            title={`معاينة ${preview.title}`}
            className="h-[68vh] w-full rounded-lg border border-slate-300 bg-white shadow-sm dark:border-slate-700"
          />
        </div>
      </div>
    </div>
  );
}
