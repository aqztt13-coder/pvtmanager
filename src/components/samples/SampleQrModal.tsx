import { Copy, ExternalLink, Printer, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import type {
  BootStatus,
  SampleRecord,
  SelfContainedSampleQrPayload,
} from '../../types/domain.ts';
import { DEFAULT_DIVISION_CREST, QC_STATE_LABELS } from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface SampleQrModalProps {
  open: boolean;
  onClose: () => void;
  sample: SampleRecord | null;
  bootStatus: BootStatus;
}

type PrintMode = 'qr_only' | 'full_label';
type LabelSize = '50x30' | '100x70' | 'a4';

export function SampleQrModal({
  open,
  onClose,
  sample,
  bootStatus,
}: SampleQrModalProps) {
  const { showToast } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [printMode, setPrintMode] = useState<PrintMode>('full_label');
  const [labelSize, setLabelSize] = useState<LabelSize>('100x70');

  const payloadObj: SelfContainedSampleQrPayload | null = useMemo(() => {
    if (!sample) return null;
    if (sample.qr_payload_json) {
      try {
        return JSON.parse(sample.qr_payload_json) as SelfContainedSampleQrPayload;
      } catch {
        // Fallback build
      }
    }
    return {
      sys: 'PVT-LAB-IRAQ',
      v: 2,
      sample_number: sample.sample_number,
      sample_type_code: sample.sample_type_code,
      sample_type: sample.sample_type_label,
      field: sample.field_name ?? '',
      well: sample.well_name ?? '',
      formation: sample.formation ?? '',
      source: sample.source ?? '',
      sampling_date: sample.sampling_date ?? '',
      receipt_date: sample.receipt_date ?? '',
      pressure:
        sample.sample_pressure !== null
          ? `${sample.sample_pressure} ${sample.sample_pressure_unit}`
          : '',
      temperature:
        sample.sample_temperature !== null
          ? `${sample.sample_temperature} ${sample.sample_temperature_unit}`
          : '',
      opening_pressure:
        sample.opening_pressure !== null
          ? `${sample.opening_pressure} ${sample.opening_pressure_unit}`
          : '',
      volume:
        sample.volume !== null ? `${sample.volume} ${sample.volume_unit}` : '',
      choke_size: sample.choke_size ?? '',
      cylinder: sample.cylinder_number ?? '',
      tester: sample.receiver_name ?? '',
      qc_status: sample.qc_status,
    };
  }, [sample]);

  const rawPayloadString = useMemo(
    () => (payloadObj ? JSON.stringify(payloadObj) : ''),
    [payloadObj]
  );

  useEffect(() => {
    if (!open || !rawPayloadString) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    void QRCode.toDataURL(rawPayloadString, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: {
        dark: '#0B1F3A',
        light: '#FFFFFF',
      },
    }).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [open, rawPayloadString]);

  if (!sample || !payloadObj) return null;

  const lanHtmlPath = payloadObj.lan_pdf_url ?? '';
  const lanPdfPath = (() => {
    if (!lanHtmlPath) return '';
    try {
      const url = new URL(lanHtmlPath);
      url.pathname = url.pathname.endsWith('/') ? url.pathname + 'pdf' : url.pathname + '/pdf';
      return url.toString();
    } catch {
      return '';
    }
  })();
  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;

  const sizeClass =
    labelSize === '50x30'
      ? 'max-w-[240px]'
      : labelSize === '100x70'
        ? 'max-w-[440px]'
        : 'max-w-full';

  async function handleCopyPayload() {
    try {
      await navigator.clipboard.writeText(rawPayloadString);
      showToast('success', 'تم نسخ حمولة QR المضمنة (JSON)');
    } catch {
      showToast('error', 'تعذر النسخ إلى الحافظة');
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`رمز QR وبطاقة العينة: ${sample.sample_number}`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-5">
        {/* Controls Toolbar (hidden on print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                وضع الطباعة
              </span>
              <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setPrintMode('qr_only')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${
                    printMode === 'qr_only'
                      ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  طباعة QR فقط
                </button>
                <button
                  type="button"
                  onClick={() => setPrintMode('full_label')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${
                    printMode === 'full_label'
                      ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  ملصق العينة الكامل
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="qr-label-size" className="mb-1 block text-[11px] font-semibold text-slate-500">
                مقاس الملصق
              </label>
              <select
                id="qr-label-size"
                value={labelSize}
                onChange={(e) => setLabelSize(e.target.value as LabelSize)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="50x30">ملصق صغير (50×30 مم)</option>
                <option value="100x70">ملصق أسطوانة (100×70 مم)</option>
                <option value="a4">صفحة كاملة (A4)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyPayload()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>نسخ بيانات QR</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>معاينة وطباعة</span>
            </button>
          </div>
        </div>

        {/* Printable Label Surface */}
        <div className="flex justify-center rounded-xl border border-dashed border-slate-300 bg-slate-100 p-6 dark:border-slate-700 dark:bg-slate-950/60">
          <div
            className={`print-surface w-full ${sizeClass} rounded-xl border-2 border-[#0B1F3A] bg-white p-4 text-slate-900 shadow-sm`}
          >
            {printMode === 'qr_only' ? (
              <div className="flex flex-col items-center text-center gap-2">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR ${sample.sample_number}`}
                    className={labelSize === '50x30' ? 'h-32 w-32' : 'h-44 w-44'}
                  />
                ) : null}
                <p dir="ltr" className="font-mono-tabular text-sm font-bold text-[#0B1F3A]">
                  {sample.sample_number}
                </p>
                <p className="text-[11px] font-semibold text-slate-600">
                  {sample.sample_type_label} · {sample.field_name} / {sample.well_name}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-300 pb-2 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={logoSrc}
                      alt="شعار الشعبة"
                      className="h-8 w-8 rounded border border-[#C89B3C] object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-bold text-[#0B1F3A]">
                        {bootStatus.divisionName}
                      </p>
                      <p className="truncate text-[10px] text-slate-600">
                        {sample.sample_type_label}
                      </p>
                    </div>
                  </div>
                  <span dir="ltr" className="font-mono-tabular text-sm font-bold text-[#0B1F3A] shrink-0">
                    {sample.sample_number}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR ${sample.sample_number}`}
                      className="h-32 w-32 shrink-0 rounded border border-slate-200 p-1"
                    />
                  ) : null}
                  <div className="grid flex-1 grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] w-full">
                    <div>
                      <span className="text-slate-500">الحقل / البئر: </span>
                      <span className="font-bold">
                        {sample.field_name} / {sample.well_name}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">التكوين: </span>
                      <span className="font-bold">{sample.formation || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">الضغط: </span>
                      <span dir="ltr" className="font-mono-tabular font-bold">
                        {payloadObj.pressure || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">الحرارة: </span>
                      <span dir="ltr" className="font-mono-tabular font-bold">
                        {payloadObj.temperature || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">ضغط الفتح: </span>
                      <span dir="ltr" className="font-mono-tabular font-bold">
                        {payloadObj.opening_pressure || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Choke: </span>
                      <span dir="ltr" className="font-mono-tabular font-bold">
                        {sample.choke_size || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">الأسطوانة: </span>
                      <span dir="ltr" className="font-mono-tabular font-bold">
                        {sample.cylinder_number || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">الفاحص: </span>
                      <span className="font-bold">{sample.receiver_name || '—'}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Offline Embedded Payload + LAN Access Links */}
        <div className="no-print grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
              <QrCode className="h-4 w-4" />
              البيانات المضمنة ذاتياً داخل الرمز (تعمل بدون قاعدة البيانات)
            </p>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-700 dark:text-slate-300">
              <span>النوع: {payloadObj.sample_type}</span>
              <span>التاريخ: {payloadObj.sampling_date || '—'}</span>
              <span>الضغط: {payloadObj.pressure || '—'}</span>
              <span>الحرارة: {payloadObj.temperature || '—'}</span>
              <span>ضغط الفتح: {payloadObj.opening_pressure || '—'}</span>
              <span>الحجم: {payloadObj.volume || '—'}</span>
              <span>الخانق: {payloadObj.choke_size || '—'}</span>
              <span>حالة QC: {QC_STATE_LABELS[sample.qc_status]}</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 space-y-2">
            <p className="text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
              وصول الشبكة المحلية (LAN PDF Access)
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              يمكن لمتصفحات الشبكة المحلية فتح بطاقة العينة أو تنزيل ملف PDF مباشرة عند تفعيل خادم LAN من الإعدادات.
            </p>
            {lanHtmlPath && lanPdfPath ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={lanHtmlPath}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>فتح صفحة LAN للعينة</span>
                </a>
                <a
                  href={lanPdfPath}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                >
                  <span>تنزيل ملف PDF</span>
                </a>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                فعّل خدمة LAN من الإعدادات ثم حدّث بيانات QR لإصدار رابط مشاركة آمن.
              </p>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
