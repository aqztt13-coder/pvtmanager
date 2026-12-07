import type { PvtAnalysisRecord } from '../../types/domain.ts';
import { formatConvertedMeasurement, PVT_TYPE_LABELS } from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';

interface PvtComparisonModalProps {
  open: boolean;
  onClose: () => void;
  analyses: PvtAnalysisRecord[];
}

export function PvtComparisonModal({
  open,
  onClose,
  analyses,
}: PvtComparisonModalProps) {
  if (!open || analyses.length === 0) return null;

  const maxStages = Math.max(
    0,
    ...analyses.map((a) => a.measurements?.length ?? 0)
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`المقارنة الجانبية لتحاليل PVT (${analyses.length} تحاليل)`}
      maxWidthClass="max-w-6xl"
    >
      <div className="space-y-6">
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
            <thead className="bg-slate-50 dark:bg-slate-950">
              <tr>
                <th className="px-4 py-3 text-right font-bold text-slate-600 dark:text-slate-300">
                  المعيار المخبري
                </th>
                {analyses.map((a) => (
                  <th
                    key={a.id}
                    className="px-4 py-3 text-right font-bold text-[#0B1F3A] dark:text-[#C89B3C]"
                  >
                    <span dir="ltr" className="font-mono-tabular">
                      {a.analysis_number}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-400">
                  نوع التحليل
                </td>
                {analyses.map((a) => (
                  <td key={a.id} className="px-4 py-2.5 font-semibold">
                    {PVT_TYPE_LABELS[a.analysis_type]}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-400">
                  العينة / الحقل / البئر
                </td>
                {analyses.map((a) => (
                  <td key={a.id} className="px-4 py-2.5">
                    <span dir="ltr" className="font-mono-tabular font-bold">
                      {a.sample_number}
                    </span>{' '}
                    · {a.field_name} / {a.well_name}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-400">
                  تاريخ التحليل
                </td>
                {analyses.map((a) => (
                  <td key={a.id} dir="ltr" className="px-4 py-2.5 font-mono-tabular text-right">
                    {a.test_date}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-400">
                  حرارة المكمن
                </td>
                {analyses.map((a) => (
                  <td key={a.id} dir="ltr" className="px-4 py-2.5 font-mono-tabular text-right">
                    {formatConvertedMeasurement(
                      a.reservoir_temperature,
                      a.reservoir_temperature_unit
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-400">
                  الضغط الابتدائي
                </td>
                {analyses.map((a) => (
                  <td key={a.id} dir="ltr" className="px-4 py-2.5 font-mono-tabular text-right">
                    {formatConvertedMeasurement(
                      a.initial_pressure,
                      a.initial_pressure_unit
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-400">
                  ضغط التشبع (Pb / Pd)
                </td>
                {analyses.map((a) => (
                  <td key={a.id} dir="ltr" className="px-4 py-2.5 font-mono-tabular font-bold text-[#0B1F3A] dark:text-[#C89B3C] text-right">
                    {formatConvertedMeasurement(
                      a.saturation_pressure,
                      a.saturation_pressure_unit
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-400">
                  الكثافة
                </td>
                {analyses.map((a) => (
                  <td key={a.id} dir="ltr" className="px-4 py-2.5 font-mono-tabular text-right">
                    {formatConvertedMeasurement(a.density, a.density_unit, undefined, 4)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-400">
                  معامل API Gravity
                </td>
                {analyses.map((a) => (
                  <td key={a.id} dir="ltr" className="px-4 py-2.5 font-mono-tabular font-bold text-right">
                    {a.api_gravity !== null ? `${a.api_gravity}°` : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600 dark:text-slate-400">
                  عدد مراحل القياس
                </td>
                {analyses.map((a) => (
                  <td key={a.id} className="px-4 py-2.5 tabular-nums">
                    {a.measurements?.length ?? 0} مرحلة
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {maxStages > 0 ? (
          <div>
            <h4 className="mb-2 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
              مقارنة قراءات المراحل (الضغط / الحجم النسبي / Bo / Rs)
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="min-w-full divide-y divide-slate-200 text-[11px] dark:divide-slate-800">
                <thead className="bg-slate-50 dark:bg-slate-950">
                  <tr>
                    <th className="px-3 py-2 text-right font-bold">المرحلة</th>
                    {analyses.map((a) => (
                      <th key={a.id} className="px-3 py-2 text-right font-bold" dir="ltr">
                        {a.analysis_number} (P | Vrel | Bo | Rs)
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {Array.from({ length: maxStages }).map((_, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-bold tabular-nums">#{idx + 1}</td>
                      {analyses.map((a) => {
                        const row = a.measurements?.[idx];
                        if (!row) {
                          return (
                            <td key={a.id} className="px-3 py-2 text-slate-400">
                              —
                            </td>
                          );
                        }
                        return (
                          <td
                            key={a.id}
                            dir="ltr"
                            className="px-3 py-2 font-mono-tabular text-left text-slate-800 dark:text-slate-200"
                          >
                            {row.pressure !== null ? `${row.pressure} ${row.pressure_unit}` : '—'} |{' '}
                            {row.relative_volume ?? '—'} | {row.oil_fvf_bo ?? '—'} |{' '}
                            {row.solution_gor_rs ?? '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
