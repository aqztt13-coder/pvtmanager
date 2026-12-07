import { Download, Printer } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  BootStatus,
  EmployeeCourseRecord,
  EmployeeLeaveRecord,
  EmployeeRecord,
  LookupValueRecord,
} from '../../types/domain.ts';
import {
  COURSE_STATUS_LABELS,
  DEFAULT_DIVISION_CREST,
  EMPLOYMENT_STATUS_LABELS,
  formatIraqiDate,
  LEAVE_STATUS_LABELS,
} from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface HrReportsModalProps {
  open: boolean;
  onClose: () => void;
  bootStatus: BootStatus;
  departments: LookupValueRecord[];
}

type ReportType = 'employees' | 'leaves' | 'courses';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function HrReportsModal({
  open,
  onClose,
  bootStatus,
  departments,
}: HrReportsModalProps) {
  const { showToast } = useToast();
  const [reportType, setReportType] = useState<ReportType>('employees');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [leaves, setLeaves] = useState<EmployeeLeaveRecord[]>([]);
  const [courses, setCourses] = useState<EmployeeCourseRecord[]>([]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await pvtApi.getHrReports({
        department: departmentFilter || undefined,
      });
      setEmployees(res.employees);
      setLeaves(res.leaves);
      setCourses(res.courses);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل بيانات التقارير',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [departmentFilter, showToast]);

  useEffect(() => {
    if (open) {
      void loadReports();
    }
  }, [open, loadReports]);

  function handleExportCsv() {
    let rows: string[][] = [];
    let filename = 'hr_report.csv';

    if (reportType === 'employees') {
      filename = 'pvt_employees_report.csv';
      rows = [
        [
          'الرقم الوظيفي',
          'الاسم الرباعي',
          'العنوان الوظيفي',
          'القسم / الشعبة',
          'التخصص',
          'تاريخ التعيين',
          'الحالة',
          'رصيد الاعتيادية',
          'رصيد المرضية',
        ],
        ...employees.map((e) => [
          e.employee_code,
          e.full_name,
          e.job_title,
          e.department,
          e.specialty,
          e.hire_date,
          EMPLOYMENT_STATUS_LABELS[e.employment_status],
          String(e.annual_leave_balance),
          String(e.sick_leave_balance),
        ]),
      ];
    } else if (reportType === 'leaves') {
      filename = 'pvt_leaves_report.csv';
      rows = [
        [
          'الرقم الوظيفي',
          'اسم الموظف',
          'نوع الإجازة',
          'من تاريخ',
          'إلى تاريخ',
          'المدة (أيام)',
          'الحالة',
          'السبب',
        ],
        ...leaves.map((l) => [
          l.employee_code ?? '',
          l.employee_name ?? '',
          l.leave_type_label,
          l.start_date,
          l.end_date,
          String(l.duration_days),
          LEAVE_STATUS_LABELS[l.status],
          l.reason,
        ]),
      ];
    } else {
      filename = 'pvt_courses_report.csv';
      rows = [
        [
          'الرقم الوظيفي',
          'اسم الموظف',
          'عنوان الدورة',
          'الجهة المنظمة',
          'تاريخ البدء',
          'عدد الساعات',
          'حالة الشهادة',
        ],
        ...courses.map((c) => [
          c.employee_code ?? '',
          c.employee_name ?? '',
          c.course_title,
          c.provider,
          c.start_date,
          String(c.duration_hours),
          COURSE_STATUS_LABELS[c.certificate_status],
        ]),
      ];
    }

    const csvBody = rows
      .map((line) => line.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\n');
    const blob = new Blob([`\uFEFF${csvBody}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'تم تصدير التقرير بصيغة CSV بنجاح');
  }

  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;
  const reportTitle =
    reportType === 'employees'
      ? 'كشف بيانات الموظفين والأرصدة'
      : reportType === 'leaves'
        ? 'سجل الإجازات الإدارية والمرضية'
        : 'سجل الدورات التدريبية والتطوير';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="تقارير شؤون الموظفين والإجازات والدورات"
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['employees', 'تقرير الموظفين'],
                ['leaves', 'تقرير الإجازات'],
                ['courses', 'تقرير الدورات'],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                onClick={() => setReportType(t)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  reportType === t
                    ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}

            {reportType === 'employees' ? (
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                aria-label="تصفية القسم في التقرير"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">جميع الأقسام</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.label_ar}>
                    {d.label_ar}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              تصدير CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              <Printer className="h-3.5 w-3.5" />
              طباعة التقرير
            </button>
          </div>
        </div>

        <div className="print-surface rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-950">
          <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <img
                src={logoSrc}
                alt="شعار المؤسسة"
                className="h-12 w-12 rounded-lg border border-[#C89B3C]/50 object-cover bg-[#0B1F3A]"
              />
              <div>
                <p className="font-bold text-[#0B1F3A] dark:text-white">
                  {bootStatus.organizationName}
                </p>
                <p className="text-[11px] text-slate-500">
                  {bootStatus.divisionName} · {reportTitle}
                </p>
              </div>
            </div>
            <span className="tabular-nums text-[11px] text-slate-500">
              تاريخ الإصدار: {formatIraqiDate(new Date().toISOString())}
            </span>
          </div>

          {loading ? (
            <p className="py-8 text-center text-slate-500">
              جاري تجهيز التقرير...
            </p>
          ) : reportType === 'employees' ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold dark:border-slate-800 dark:bg-slate-900">
                    <th className="p-2">الرقم الوظيفي</th>
                    <th className="p-2">الاسم الرباعي</th>
                    <th className="p-2">العنوان الوظيفي</th>
                    <th className="p-2">القسم</th>
                    <th className="p-2">التعيين</th>
                    <th className="p-2">الحالة</th>
                    <th className="p-2">الاعتيادية / المرضية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {employees.map((e) => (
                    <tr key={e.id}>
                      <td className="p-2 font-mono-tabular" dir="ltr">
                        {e.employee_code}
                      </td>
                      <td className="p-2 font-semibold">{e.full_name}</td>
                      <td className="p-2">{e.job_title || '—'}</td>
                      <td className="p-2">{e.department || '—'}</td>
                      <td className="p-2 tabular-nums">
                        {formatIraqiDate(e.hire_date)}
                      </td>
                      <td className="p-2">
                        {EMPLOYMENT_STATUS_LABELS[e.employment_status]}
                      </td>
                      <td className="p-2 tabular-nums">
                        {e.annual_leave_balance} / {e.sick_leave_balance} يوم
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : reportType === 'leaves' ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold dark:border-slate-800 dark:bg-slate-900">
                    <th className="p-2">الموظف</th>
                    <th className="p-2">نوع الإجازة</th>
                    <th className="p-2">من تاريخ</th>
                    <th className="p-2">إلى تاريخ</th>
                    <th className="p-2">المدة</th>
                    <th className="p-2">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {leaves.map((l) => (
                    <tr key={l.id}>
                      <td className="p-2 font-semibold">
                        {l.employee_name} ({l.employee_code})
                      </td>
                      <td className="p-2">{l.leave_type_label}</td>
                      <td className="p-2 tabular-nums">
                        {formatIraqiDate(l.start_date)}
                      </td>
                      <td className="p-2 tabular-nums">
                        {formatIraqiDate(l.end_date)}
                      </td>
                      <td className="p-2 tabular-nums">{l.duration_days} يوم</td>
                      <td className="p-2">{LEAVE_STATUS_LABELS[l.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold dark:border-slate-800 dark:bg-slate-900">
                    <th className="p-2">الموظف</th>
                    <th className="p-2">عنوان الدورة</th>
                    <th className="p-2">الجهة المنظمة</th>
                    <th className="p-2">تاريخ البدء</th>
                    <th className="p-2">الساعات</th>
                    <th className="p-2">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {courses.map((c) => (
                    <tr key={c.id}>
                      <td className="p-2 font-semibold">
                        {c.employee_name} ({c.employee_code})
                      </td>
                      <td className="p-2 font-semibold">{c.course_title}</td>
                      <td className="p-2">{c.provider || '—'}</td>
                      <td className="p-2 tabular-nums">
                        {formatIraqiDate(c.start_date)}
                      </td>
                      <td className="p-2 tabular-nums">
                        {c.duration_hours} ساعة
                      </td>
                      <td className="p-2">
                        {COURSE_STATUS_LABELS[c.certificate_status]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
