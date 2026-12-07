import { Printer } from 'lucide-react';
import type { BootStatus, PvtAnalysisRecord } from '../../types/domain.ts';
import {
  DEFAULT_DIVISION_CREST,
  formatConvertedMeasurement,
  PVT_TYPE_LABELS,
} from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';

interface PvtReportModalProps {
  open: boolean;
  onClose: () => void;
  analysis: PvtAnalysisRecord | null;
  bootStatus: BootStatus;
}

export function PvtReportModal({
  open,
  onClose,
  analysis,
  bootStatus,
}: PvtReportModalProps) {
  if (!open || !analysis) return null;

  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;
  const stages = analysis.measurements ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`التقرير المختبري الرسمي: ${analysis.analysis_number}`}
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        <div className="no-print flex justify-end">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] dark:bg-[#C89B3C] dark:text-[#08111E]"
          >
            <Printer className="h-4 w-4" />
            <span>طباعة التقرير الرسمي / حفظ PDF</span>
          </button>
        </div>

        <div className="print-surface rounded-xl border border-slate-300 bg-white p-6 text-slate-900 space-y-5">
          {/* Official Division Header */}
          <div className="flex items-center justify-between border-b-2 border-[#0B1F3A] pb-4 gap-4">
            <div>
              <p className="text-xs font-bold text-[#0B1F3A]">
                {bootStatus.organizationName}
              </p>
              <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                {bootStatus.divisionName}
              </h2>
              <p className="text-xs text-slate-600">{bootStatus.reportHeaderSubtitle}</p>
            </div>
            <img
              src={logoSrc}
              alt="الشعار الرسمي"
              className="h-16 w-16 rounded-xl border border-[#C89B3C] object-cover bg-[#0B1F3A]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2.5 rounded-lg border border-slate-200">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              تقرير تحليل الموائع المكمنية — {PVT_TYPE_LABELS[analysis.analysis_type]}
            </h3>
            <span dir="ltr" className="font-mono-tabular text-sm font-bold text-[#0B1F3A]">
              {analysis.analysis_number}
            </span>
          </div>

          {/* Core Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">رقم العينة</p>
              <p dir="ltr" className="font-mono-tabular font-bold mt-0.5">
                {analysis.sample_number}
              </p>
            </div>
            <div className="rounded border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">الحقل / البئر</p>
              <p className="font-bold mt-0.5">
                {analysis.field_name} / {analysis.well_name}
              </p>
            </div>
            <div className="rounded border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">تاريخ الفحص</p>
              <p dir="ltr" className="font-mono-tabular font-bold mt-0.5">
                {analysis.test_date}
              </p>
            </div>
            <div className="rounded border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">المهندس / الفاحص</p>
              <p className="font-bold mt-0.5">{analysis.tester_name || '—'}</p>
            </div>

            <div className="rounded border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">حرارة المكمن</p>
              <p dir="ltr" className="font-mono-tabular font-bold mt-0.5">
                {formatConvertedMeasurement(
                  analysis.reservoir_temperature,
                  analysis.reservoir_temperature_unit
                )}
              </p>
            </div>
            <div className="rounded border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">الضغط الابتدائي</p>
              <p dir="ltr" className="font-mono-tabular font-bold mt-0.5">
                {formatConvertedMeasurement(
                  analysis.initial_pressure,
                  analysis.initial_pressure_unit
                )}
              </p>
            </div>
            <div className="rounded border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">ضغط التشبع</p>
              <p dir="ltr" className="font-mono-tabular font-bold mt-0.5">
                {formatConvertedMeasurement(
                  analysis.saturation_pressure,
                  analysis.saturation_pressure_unit
                )}
              </p>
            </div>
            <div className="rounded border border-slate-200 p-2.5">
              <p className="text-[11px] text-slate-500">الكثافة / API Gravity</p>
              <p dir="ltr" className="font-mono-tabular font-bold mt-0.5">
                {formatConvertedMeasurement(analysis.density, analysis.density_unit, undefined, 4)} ·{' '}
                {analysis.api_gravity !== null ? `${analysis.api_gravity} API` : '—'}
              </p>
            </div>
          </div>

          {/* Multi-Stage Lab Table */}
          <div>
            <h4 className="mb-2 text-xs font-bold text-[#0B1F3A]">
              جدول القراءات المختبرية متعددة المراحل ({stages.length})
            </h4>
            <div className="overflow-x-auto border border-slate-300 rounded">
              <table className="min-w-full divide-y divide-slate-200 text-[11px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-2 py-2 text-right font-bold">#</th>
                    <th className="px-2 py-2 text-right font-bold">الضغط</th>
                    <th className="px-2 py-2 text-right font-bold">الحرارة</th>
                    <th className="px-2 py-2 text-right font-bold">حجم السائل</th>
                    <th className="px-2 py-2 text-right font-bold">حجم الغاز</th>
                    <th className="px-2 py-2 text-right font-bold">الحجم الكلي</th>
                    <th className="px-2 py-2 text-right font-bold">Vrel</th>
                    <th className="px-2 py-2 text-right font-bold">Bo</th>
                    <th className="px-2 py-2 text-right font-bold">Rs</th>
                    <th className="px-2 py-2 text-right font-bold">Z</th>
                    <th className="px-2 py-2 text-right font-bold">اللزوجة (cP)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {stages.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-3 py-4 text-center text-slate-500">
                        لا توجد قراءات مراحل مدخلة في هذا التحليل.
                      </td>
                    </tr>
                  ) : (
                    stages.map((st, idx) => (
                      <tr key={idx}>
                        <td className="px-2 py-1.5 font-bold tabular-nums">{st.stage_no}</td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.pressure !== null ? `${st.pressure} ${st.pressure_unit}` : '—'}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.temperature !== null ? `${st.temperature} °${st.temperature_unit}` : '—'}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.liquid_volume ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.gas_volume ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.total_volume ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.relative_volume ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.oil_fvf_bo ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.solution_gor_rs ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.z_factor ?? '—'}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 font-mono-tabular text-right">
                          {st.viscosity_cp ?? '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {analysis.notes ? (
            <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-bold text-slate-700">الملاحظات الفنية:</p>
              <p className="mt-1 text-slate-600">{analysis.notes}</p>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-8 pt-6 text-xs text-slate-600 border-t border-slate-200">
            <div>
              <p className="font-bold">مهندس التحليل المختبري:</p>
              <p className="mt-4 border-b border-dashed border-slate-400 pb-1">
                {analysis.tester_name || '................................'}
              </p>
            </div>
            <div>
              <p className="font-bold">اعتماد مسؤول شعبة الموائع المكمنية (PVT):</p>
              <p className="mt-4 border-b border-dashed border-slate-400 pb-1">
                ................................
              </p>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
