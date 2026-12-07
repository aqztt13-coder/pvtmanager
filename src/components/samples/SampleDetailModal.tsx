import {
  CheckCircle2,
  Download,
  FlaskConical,
  Paperclip,
  QrCode,
  ShieldCheck,
  Trash2,
  Truck,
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
  CustodyStage,
  LabAttachmentRecord,
  PvtAnalysisRecord,
  QcState,
  SampleCustodyLog,
  SampleRecord,
} from '../../types/domain.ts';
import {
  CUSTODY_STAGE_LABELS,
  formatBytesSize,
  formatConvertedMeasurement,
  formatIraqiDateTime,
  PVT_TYPE_LABELS,
  QC_STATE_LABELS,
} from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface SampleDetailModalProps {
  open: boolean;
  onClose: () => void;
  sampleId: number | null;
  session: AuthenticatedSession;
  onUpdated: () => Promise<void>;
  onOpenQr: (sample: SampleRecord) => void;
}

type DisplayUnitSystem = 'original' | 'field' | 'metric';

export function SampleDetailModal({
  open,
  onClose,
  sampleId,
  session,
  onUpdated,
  onOpenQr,
}: SampleDetailModalProps) {
  const { showToast } = useToast();
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const [sample, setSample] = useState<SampleRecord | null>(null);
  const [custodyLogs, setCustodyLogs] = useState<SampleCustodyLog[]>([]);
  const [attachments, setAttachments] = useState<LabAttachmentRecord[]>([]);
  const [analyses, setAnalyses] = useState<PvtAnalysisRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [unitSystem, setUnitSystem] = useState<DisplayUnitSystem>('original');

  // QC Form
  const [qcStatus, setQcStatus] = useState<QcState>('pending');
  const [qcLeak, setQcLeak] = useState<QcState>('pending');
  const [qcPressure, setQcPressure] = useState<QcState>('pending');
  const [qcCheckedBy, setQcCheckedBy] = useState('');
  const [qcNotes, setQcNotes] = useState('');
  const [savingQc, setSavingQc] = useState(false);

  // Custody Form
  const [cStage, setCStage] = useState<CustodyStage>('moved_to_lab');
  const [cFrom, setCFrom] = useState('');
  const [cTo, setCTo] = useState('');
  const [cResponsible, setCResponsible] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [savingCustody, setSavingCustody] = useState(false);

  const [uploading, setUploading] = useState(false);

  const canQc = session.permissions.includes('samples.qc');
  const canCustody = session.permissions.includes('samples.custody');
  const canUpdate = session.permissions.includes('samples.update');

  const loadDetail = useCallback(async () => {
    if (!sampleId) return;
    setLoading(true);
    try {
      const res = await pvtApi.getSampleDetail(sampleId);
      setSample(res.sample);
      setCustodyLogs(res.custodyLogs);
      setAttachments(res.attachments);
      setAnalyses(res.analyses);
      setQcStatus(res.sample.qc_status);
      setQcLeak(res.sample.qc_leak_check);
      setQcPressure(res.sample.qc_pressure_check);
      setQcCheckedBy(res.sample.qc_checked_by || session.user.full_name);
      setQcNotes(res.sample.qc_notes || '');
      setCResponsible(session.user.full_name);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل تفاصيل العينة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [sampleId, session.user.full_name, showToast]);

  useEffect(() => {
    if (open && sampleId) {
      void loadDetail();
    }
  }, [open, sampleId, loadDetail]);

  async function handleSaveQc(e: FormEvent) {
    e.preventDefault();
    if (!sample) return;
    setSavingQc(true);
    try {
      await pvtApi.recordSampleQc(sample.id, {
        qc_status: qcStatus,
        qc_leak_check: qcLeak,
        qc_pressure_check: qcPressure,
        qc_checked_by: qcCheckedBy,
        qc_notes: qcNotes,
      });
      showToast('success', 'تم حفظ نتائج فحص صلاحية العينة (QC)');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ فحص الصلاحية',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingQc(false);
    }
  }

  async function handleAddCustody(e: FormEvent) {
    e.preventDefault();
    if (!sample) return;
    setSavingCustody(true);
    try {
      await pvtApi.addCustodyTransfer(sample.id, {
        stage: cStage,
        from_location: cFrom,
        to_location: cTo,
        responsible_person: cResponsible,
        notes: cNotes,
      });
      setCFrom('');
      setCTo('');
      setCNotes('');
      showToast('success', 'تم توثيق حركة سلسلة الحيازة بنجاح');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر توثيق حركة الحيازة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingCustody(false);
    }
  }

  async function handleUploadFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !sample) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('error', 'الحد الأقصى لحجم المرفق 10 ميجابايت');
      return;
    }
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = typeof reader.result === 'string' ? reader.result : '';
        await pvtApi.uploadAttachment({
          entity_type: 'sample',
          entity_id: sample.id,
          filename: file.name,
          mimeType: file.type,
          base64Data,
        });
        showToast('success', 'تم رفع المرفق بنجاح');
        await Promise.all([loadDetail(), onUpdated()]);
      } catch (err) {
        showToast(
          'error',
          'تعذر رفع المرفق',
          err instanceof ApiClientError ? err.message : undefined
        );
      } finally {
        setUploading(false);
        if (attachmentInputRef.current) attachmentInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleDownloadAttachment(att: LabAttachmentRecord) {
    try {
      const { base64Data, record } = await pvtApi.downloadAttachment(att.id);
      const byteString = atob(base64Data);
      const bytes = new Uint8Array(byteString.length);
      for (let i = 0; i < byteString.length; i++) {
        bytes[i] = byteString.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: record.mime_type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = record.original_filename;
      a.click();
      URL.revokeObjectURL(url);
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
      await pvtApi.deleteAttachment(attId);
      showToast('info', 'تم حذف المرفق');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف المرفق',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  const targetPressure =
    unitSystem === 'field' ? 'psi' : unitSystem === 'metric' ? 'bar' : undefined;
  const targetTemp =
    unitSystem === 'field' ? 'F' : unitSystem === 'metric' ? 'C' : undefined;
  const targetVol =
    unitSystem === 'field' ? 'bbl' : unitSystem === 'metric' ? 'cc' : undefined;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={sample ? `بطاقة العينة: ${sample.sample_number}` : 'تفاصيل العينة'}
      maxWidthClass="max-w-5xl"
    >
      {loading || !sample ? (
        <div className="py-10 text-center text-xs text-slate-500">
          جاري تحميل ملف العينة وسلسلة الحيازة...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header Actions + Unit Converter Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                {sample.sample_type_label}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {sample.field_name} / {sample.well_name}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setUnitSystem('original')}
                  className={`rounded px-2.5 py-1 font-semibold ${
                    unitSystem === 'original'
                      ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  الوحدات الأصلية
                </button>
                <button
                  type="button"
                  onClick={() => setUnitSystem('field')}
                  className={`rounded px-2.5 py-1 font-semibold ${
                    unitSystem === 'field'
                      ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  حقلية (psi / °F)
                </button>
                <button
                  type="button"
                  onClick={() => setUnitSystem('metric')}
                  className={`rounded px-2.5 py-1 font-semibold ${
                    unitSystem === 'metric'
                      ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  مترية (bar / °C)
                </button>
              </div>

              <button
                type="button"
                onClick={() => onOpenQr(sample)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E]"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>رمز QR والملصق</span>
              </button>
            </div>
          </div>

          {/* Technical Parameters Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">ضغط العينة</p>
              <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                {formatConvertedMeasurement(
                  sample.sample_pressure,
                  sample.sample_pressure_unit,
                  targetPressure
                )}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">درجة الحرارة</p>
              <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                {formatConvertedMeasurement(
                  sample.sample_temperature,
                  sample.sample_temperature_unit,
                  targetTemp
                )}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">ضغط الفتح</p>
              <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                {formatConvertedMeasurement(
                  sample.opening_pressure,
                  sample.opening_pressure_unit,
                  targetPressure
                )}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">الحجم</p>
              <p dir="ltr" className="mt-1 font-mono-tabular text-sm font-bold text-slate-900 dark:text-white">
                {formatConvertedMeasurement(
                  sample.volume,
                  sample.volume_unit,
                  targetVol,
                  4
                )}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">التكوين / المصدر</p>
              <p className="mt-1 text-xs font-bold text-slate-900 dark:text-white">
                {sample.formation || '—'} · {sample.source || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">مقاس الخانق (Choke Size)</p>
              <p dir="ltr" className="mt-1 font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                {sample.choke_size || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">الأسطوانة / الماسك</p>
              <p dir="ltr" className="mt-1 font-mono-tabular text-xs font-bold text-slate-900 dark:text-white">
                {sample.cylinder_number || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] text-slate-500">المستلم / الفاحص</p>
              <p className="mt-1 text-xs font-bold text-slate-900 dark:text-white">
                {sample.receiver_name || '—'}
              </p>
            </div>
          </div>

          {/* Two-column QC Check & Chain of Custody */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* QC Validity Section */}
            <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                  <ShieldCheck className="h-4 w-4" />
                  فحص صلاحية وتمثيل العينة (QC Check)
                </h4>
                <span
                  className={`text-xs font-bold ${
                    sample.qc_status === 'passed'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : sample.qc_status === 'failed'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {QC_STATE_LABELS[sample.qc_status]}
                </span>
              </div>

              <form onSubmit={handleSaveQc} className="space-y-3 text-xs">
                <div>
                  <label htmlFor="qc-leak" className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                    فحص التسرب (Leak Check)
                  </label>
                  <select
                    id="qc-leak"
                    disabled={!canQc}
                    value={qcLeak}
                    onChange={(e) => setQcLeak(e.target.value as QcState)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="pending">بانتظار الفحص</option>
                    <option value="passed">سليم - لا يوجد تسرب</option>
                    <option value="failed">فاشل - يوجد تسرب</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="qc-press" className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                    ضغط الفتح مقابل ضغط التشبع
                  </label>
                  <select
                    id="qc-press"
                    disabled={!canQc}
                    value={qcPressure}
                    onChange={(e) => setQcPressure(e.target.value as QcState)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="pending">بانتظار الفحص</option>
                    <option value="passed">مطابق وممثل</option>
                    <option value="failed">غير مطابق (تغير طور)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="qc-final" className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                    القرار النهائي للصلاحية قبل تحاليل PVT
                  </label>
                  <select
                    id="qc-final"
                    disabled={!canQc}
                    value={qcStatus}
                    onChange={(e) => setQcStatus(e.target.value as QcState)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="pending">بانتظار الفحص</option>
                    <option value="passed">صالح ومعتمد للتحليل</option>
                    <option value="failed">مرفوض / غير ممثل</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="qc-by" className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                    اسم الفاحص المسؤول
                  </label>
                  <input
                    id="qc-by"
                    type="text"
                    disabled={!canQc}
                    value={qcCheckedBy}
                    onChange={(e) => setQcCheckedBy(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="qc-notes" className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                    ملاحظات الجودة (QC)
                  </label>
                  <textarea
                    id="qc-notes"
                    rows={2}
                    disabled={!canQc}
                    value={qcNotes}
                    onChange={(e) => setQcNotes(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                  />
                </div>

                {canQc ? (
                  <button
                    type="submit"
                    disabled={savingQc}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{savingQc ? 'جاري الحفظ...' : 'اعتماد نتائج فحص QC'}</span>
                  </button>
                ) : null}
              </form>
            </section>

            {/* Chain of Custody Section */}
            <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                <Truck className="h-4 w-4" />
                سلسلة الحيازة والتسليم (Chain of Custody)
              </h4>

              {canCustody ? (
                <form
                  onSubmit={handleAddCustody}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <select
                    aria-label="مرحلة الحيازة"
                    value={cStage}
                    onChange={(e) => setCStage(e.target.value as CustodyStage)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {Object.entries(CUSTODY_STAGE_LABELS).map(([val, lbl]) => (
                      <option key={val} value={val}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    aria-label="الشخص المسؤول"
                    value={cResponsible}
                    onChange={(e) => setCResponsible(e.target.value)}
                    placeholder="اسم المستلم / المسؤول"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
                  />
                  <input
                    type="text"
                    aria-label="من موقع"
                    value={cFrom}
                    onChange={(e) => setCFrom(e.target.value)}
                    placeholder="من موقع (مثال: غرفة الاستلام)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
                  />
                  <input
                    type="text"
                    aria-label="إلى موقع"
                    value={cTo}
                    onChange={(e) => setCTo(e.target.value)}
                    placeholder="إلى موقع (مثال: مختبر PVT - وحدة 2)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
                  />
                  <input
                    type="text"
                    aria-label="ملاحظات الحركة"
                    value={cNotes}
                    onChange={(e) => setCNotes(e.target.value)}
                    placeholder="ملاحظات النقل أو الختم..."
                    className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={savingCustody}
                    className="sm:col-span-2 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                  >
                    {savingCustody ? 'جاري التوثيق...' : 'تسجيل حركة حيازة جديدة'}
                  </button>
                </form>
              ) : null}

              <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                {custodyLogs.length === 0 ? (
                  <p className="py-6 text-center text-slate-500">لا توجد حركات حيازة مسجلة.</p>
                ) : (
                  custodyLogs.map((log) => (
                    <div key={log.id} className="p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                          {CUSTODY_STAGE_LABELS[log.stage]}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatIraqiDateTime(log.transfer_timestamp)}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">
                        {log.from_location || '—'} ← {log.to_location || '—'} · المسؤول:{' '}
                        <strong>{log.responsible_person}</strong>
                      </p>
                      {log.notes ? (
                        <p className="text-[11px] text-slate-500">{log.notes}</p>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Attachments & Linked PVT Analyses */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                  <Paperclip className="h-4 w-4" />
                  مرفقات العينة ({attachments.length})
                </h4>
                {canUpdate ? (
                  <>
                    <input
                      ref={attachmentInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.docx,.csv,.txt"
                      onChange={(e) => void handleUploadFile(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => attachmentInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{uploading ? 'جاري الرفع...' : 'إرفاق ملف'}</span>
                    </button>
                  </>
                ) : null}
              </div>

              {attachments.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">لا توجد مرفقات.</p>
              ) : (
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                  {attachments.map((att) => (
                    <div key={att.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">
                          {att.original_filename}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {formatBytesSize(att.size_bytes)} · {att.uploaded_by_name}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDownloadAttachment(att)}
                          aria-label={`تنزيل ${att.original_filename}`}
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {canUpdate ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteAttachment(att.id)}
                            aria-label={`حذف ${att.original_filename}`}
                            className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                <FlaskConical className="h-4 w-4" />
                سجل تحاليل PVT المرتبطة ({analyses.length})
              </h4>
              {analyses.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  لم يتم ربط تحاليل PVT بهذه العينة بعد.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                  {analyses.map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div>
                        <span dir="ltr" className="font-mono-tabular font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                          {a.analysis_number}
                        </span>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          {PVT_TYPE_LABELS[a.analysis_type]}
                        </p>
                      </div>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {a.test_date}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </Modal>
  );
}
