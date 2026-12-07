import {
  CalendarDays,
  Clock,
  Edit3,
  FileBarChart2,
  FolderLock,
  GraduationCap,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AttendanceStatus,
  AuthenticatedSession,
  BootStatus,
  CourseStatus,
  EmployeeAttendanceRecord,
  EmployeeCourseRecord,
  EmployeeLeaveRecord,
  EmployeeRecord,
  EmploymentStatus,
  HolidayType,
  LeaveStatus,
  LookupValueRecord,
  OfficialHolidayRecord,
} from '../../types/domain.ts';
import {
  ATTENDANCE_STATUS_LABELS,
  COURSE_STATUS_LABELS,
  EMPLOYMENT_STATUS_LABELS,
  formatIraqiDate,
  HOLIDAY_TYPE_LABELS,
  LEAVE_STATUS_LABELS,
} from '../../utils/formatters.ts';
import { EmployeeDetailModal } from '../hr/EmployeeDetailModal.tsx';
import { FilePermissionsMatrixModal } from '../hr/FilePermissionsMatrixModal.tsx';
import { HrReportsModal } from '../hr/HrReportsModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface EmployeesViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

type HrTab = 'directory' | 'attendance' | 'leaves' | 'courses' | 'holidays';

export function EmployeesView({ session, bootStatus, focusRequest }: EmployeesViewProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<HrTab>('directory');

  // Employees list state
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [allEmployees, setAllEmployees] = useState<EmployeeRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Lookups
  const [departments, setDepartments] = useState<LookupValueRecord[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LookupValueRecord[]>([]);
  const [docTypes, setDocTypes] = useState<LookupValueRecord[]>([]);

  // Sub-modules lists
  const [attendanceDateFilter, setAttendanceDateFilter] = useState('');
  const [attendanceList, setAttendanceList] = useState<
    EmployeeAttendanceRecord[]
  >([]);
  const [leavesList, setLeavesList] = useState<EmployeeLeaveRecord[]>([]);
  const [leaveStatusFilter, setLeaveStatusFilter] = useState('');
  const [coursesList, setCoursesList] = useState<EmployeeCourseRecord[]>([]);
  const [holidaysList, setHolidaysList] = useState<OfficialHolidayRecord[]>([]);

  // Modals
  const [detailEmployeeId, setDetailEmployeeId] = useState<number | null>(null);
  const [permsModalOpen, setPermsModalOpen] = useState(false);
  const [reportsModalOpen, setReportsModalOpen] = useState(false);

  useEffect(() => {
    if (!focusRequest) return;
    if (
      focusRequest.subTab === 'directory' ||
      focusRequest.subTab === 'attendance' ||
      focusRequest.subTab === 'leaves' ||
      focusRequest.subTab === 'courses' ||
      focusRequest.subTab === 'holidays'
    ) {
      setActiveTab(focusRequest.subTab);
    } else if (focusRequest.subTab === 'digital_file') {
      setActiveTab('directory');
    }
    if (focusRequest.recordId) {
      setDetailEmployeeId(focusRequest.recordId);
    }
  }, [focusRequest?.nonce, focusRequest?.recordId, focusRequest?.subTab]);

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeRecord | null>(
    null
  );
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [empTitle, setEmpTitle] = useState('');
  const [empDept, setEmpDept] = useState('');
  const [empSpecialty, setEmpSpecialty] = useState('');
  const [empQual, setEmpQual] = useState('');
  const [empHireDate, setEmpHireDate] = useState('');
  const [empStatus, setEmpStatus] = useState<EmploymentStatus>('active');
  const [empPhone, setEmpPhone] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empAddress, setEmpAddress] = useState('');
  const [empAnnualBal, setEmpAnnualBal] = useState('30');
  const [empSickBal, setEmpSickBal] = useState('15');
  const [empNotes, setEmpNotes] = useState('');
  const [savingEmp, setSavingEmp] = useState(false);

  const [deleteEmpTarget, setDeleteEmpTarget] = useState<EmployeeRecord | null>(
    null
  );
  const [deleteHolidayTarget, setDeleteHolidayTarget] =
    useState<OfficialHolidayRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Quick Attendance Form
  const [attEmpId, setAttEmpId] = useState('');
  const [attDate, setAttDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('present');
  const [attIn, setAttIn] = useState('08:00');
  const [attOut, setAttOut] = useState('14:30');
  const [attNotes, setAttNotes] = useState('');

  // Quick Leave Form
  const [lvEmpId, setLvEmpId] = useState('');
  const [lvTypeCode, setLvTypeCode] = useState('ANNUAL');
  const [lvStart, setLvStart] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [lvEnd, setLvEnd] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [lvStatus, setLvStatus] = useState<LeaveStatus>('approved');
  const [lvReason, setLvReason] = useState('');

  // Quick Course Form
  const [crEmpId, setCrEmpId] = useState('');
  const [crTitle, setCrTitle] = useState('');
  const [crProvider, setCrProvider] = useState('');
  const [crLocation, setCrLocation] = useState('');
  const [crStart, setCrStart] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [crHours, setCrHours] = useState('24');
  const [crStatus, setCrStatus] = useState<CourseStatus>('completed');

  // Holiday Form
  const [holTitle, setHolTitle] = useState('');
  const [holDate, setHolDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [holEndDate, setHolEndDate] = useState('');
  const [holType, setHolType] = useState<HolidayType>('national');
  const [holNotes, setHolNotes] = useState('');

  const canCreate = session.permissions.includes('employees.create');
  const canUpdate = session.permissions.includes('employees.update');
  const canDelete = session.permissions.includes('employees.delete');
  const canReports = session.permissions.includes('employees.reports');
  const canManageFilePerms = session.permissions.includes(
    'employee_files.manage_permissions'
  );

  const loadLookups = useCallback(async () => {
    try {
      const [deptsRes, leavesRes, docsRes, empAllRes] = await Promise.all([
        pvtApi.listLookups({
          category: 'departments',
          status: 'active',
          pageSize: 100,
        }),
        pvtApi.listLookups({
          category: 'leave_types',
          status: 'active',
          pageSize: 100,
        }),
        pvtApi.listLookups({
          category: 'employee_doc_types',
          status: 'active',
          pageSize: 100,
        }),
        pvtApi.listEmployees({ page: 1, pageSize: 200 }),
      ]);
      setDepartments(deptsRes.items);
      setLeaveTypes(leavesRes.items);
      setDocTypes(docsRes.items);
      setAllEmployees(empAllRes.items);
      if (leavesRes.items.length > 0 && !lvTypeCode) {
        setLvTypeCode(leavesRes.items[0].code);
      }
      if (empAllRes.items.length > 0) {
        const firstId = String(empAllRes.items[0].id);
        setAttEmpId((p) => p || firstId);
        setLvEmpId((p) => p || firstId);
        setCrEmpId((p) => p || firstId);
      }
    } catch {
      // Non-critical lookup prefill
    }
  }, [lvTypeCode]);

  const fetchEmployees = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pvtApi.listEmployees({
        search: search || undefined,
        department: deptFilter || undefined,
        status: statusFilter || undefined,
        page,
        pageSize,
      });
      setEmployees(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'تعذر تحميل سجل الموظفين.'
      );
    } finally {
      setLoading(false);
    }
  }, [deptFilter, page, pageSize, search, statusFilter]);

  const fetchSubModules = useCallback(async () => {
    try {
      if (activeTab === 'attendance') {
        const data = await pvtApi.listAttendance({
          date: attendanceDateFilter || undefined,
        });
        setAttendanceList(data);
      } else if (activeTab === 'leaves') {
        const data = await pvtApi.listEmployeeLeaves({
          status: leaveStatusFilter || undefined,
        });
        setLeavesList(data);
      } else if (activeTab === 'courses') {
        const data = await pvtApi.listEmployeeCourses();
        setCoursesList(data);
      } else if (activeTab === 'holidays') {
        const data = await pvtApi.listOfficialHolidays();
        setHolidaysList(data);
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل بيانات التبويب',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }, [activeTab, attendanceDateFilter, leaveStatusFilter, showToast]);

  useEffect(() => {
    void loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    void fetchEmployees();
  }, [fetchEmployees]);

  useEffect(() => {
    if (activeTab !== 'directory') {
      void fetchSubModules();
    }
  }, [activeTab, fetchSubModules]);

  function openCreateEmployee() {
    setEditingEmployee(null);
    setEmpCode('');
    setEmpName('');
    setEmpTitle('');
    setEmpDept(departments[0]?.label_ar ?? '');
    setEmpSpecialty('');
    setEmpQual('');
    setEmpHireDate('');
    setEmpStatus('active');
    setEmpPhone('');
    setEmpEmail('');
    setEmpAddress('');
    setEmpAnnualBal('30');
    setEmpSickBal('15');
    setEmpNotes('');
    setEmpModalOpen(true);
  }

  function openEditEmployee(emp: EmployeeRecord) {
    setEditingEmployee(emp);
    setEmpCode(emp.employee_code);
    setEmpName(emp.full_name);
    setEmpTitle(emp.job_title);
    setEmpDept(emp.department);
    setEmpSpecialty(emp.specialty);
    setEmpQual(emp.academic_qualification);
    setEmpHireDate(emp.hire_date);
    setEmpStatus(emp.employment_status);
    setEmpPhone(emp.phone);
    setEmpEmail(emp.email);
    setEmpAddress(emp.address);
    setEmpAnnualBal(String(emp.annual_leave_balance));
    setEmpSickBal(String(emp.sick_leave_balance));
    setEmpNotes(emp.notes);
    setEmpModalOpen(true);
  }

  async function handleSaveEmployee(e: FormEvent) {
    e.preventDefault();
    setSavingEmp(true);
    try {
      const payload = {
        employee_code: empCode,
        full_name: empName,
        job_title: empTitle,
        department: empDept,
        specialty: empSpecialty,
        academic_qualification: empQual,
        hire_date: empHireDate,
        employment_status: empStatus,
        phone: empPhone,
        email: empEmail,
        address: empAddress,
        annual_leave_balance: Number(empAnnualBal) || 0,
        sick_leave_balance: Number(empSickBal) || 0,
        notes: empNotes,
      };
      if (editingEmployee) {
        await pvtApi.updateEmployee(editingEmployee.id, payload);
        showToast('success', 'تم تحديث بيانات الموظف');
      } else {
        await pvtApi.createEmployee(payload);
        showToast('success', 'تمت إضافة الموظف بنجاح');
      }
      setEmpModalOpen(false);
      await Promise.all([fetchEmployees(), loadLookups()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ بيانات الموظف',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingEmp(false);
    }
  }

  async function handleConfirmDeleteEmployee() {
    if (!deleteEmpTarget) return;
    setDeleting(true);
    try {
      await pvtApi.softDeleteEmployee(deleteEmpTarget.id);
      setDeleteEmpTarget(null);
      showToast('info', 'تم نقل ملف الموظف إلى سلة المحذوفات');
      await Promise.all([fetchEmployees(), loadLookups()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف الموظف',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  async function handleSubmitAttendance(e: FormEvent) {
    e.preventDefault();
    if (!attEmpId) return;
    try {
      await pvtApi.upsertAttendanceRecord({
        employee_id: Number(attEmpId),
        attendance_date: attDate,
        status: attStatus,
        check_in_time: attIn,
        check_out_time: attOut,
        notes: attNotes,
      });
      setAttNotes('');
      showToast('success', 'تم تثبيت الحضور بنجاح');
      await fetchSubModules();
    } catch (err) {
      showToast(
        'error',
        'تعذر تثبيت الدوام',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleSubmitLeave(e: FormEvent) {
    e.preventDefault();
    if (!lvEmpId) return;
    try {
      await pvtApi.createEmployeeLeave({
        employee_id: Number(lvEmpId),
        leave_type_code: lvTypeCode,
        start_date: lvStart,
        end_date: lvEnd,
        status: lvStatus,
        reason: lvReason,
      });
      setLvReason('');
      showToast('success', 'تم تسجيل الإجازة وتحديث رصيد الموظف');
      await Promise.all([fetchSubModules(), fetchEmployees()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر تسجيل الإجازة',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleLeaveStatusChange(leaveId: number, status: LeaveStatus) {
    try {
      await pvtApi.updateEmployeeLeaveStatus(leaveId, status);
      showToast('success', 'تم تحديث حالة الإجازة');
      await Promise.all([fetchSubModules(), fetchEmployees()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحديث حالة الإجازة',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleSubmitCourse(e: FormEvent) {
    e.preventDefault();
    if (!crEmpId) return;
    try {
      await pvtApi.createEmployeeCourse({
        employee_id: Number(crEmpId),
        course_title: crTitle,
        provider: crProvider,
        location: crLocation,
        start_date: crStart,
        duration_hours: Number(crHours) || 0,
        certificate_status: crStatus,
      });
      setCrTitle('');
      setCrProvider('');
      setCrLocation('');
      showToast('success', 'تم توثيق الدورة التدريبية');
      await fetchSubModules();
    } catch (err) {
      showToast(
        'error',
        'تعذر تسجيل الدورة',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleSubmitHoliday(e: FormEvent) {
    e.preventDefault();
    try {
      await pvtApi.createOfficialHoliday({
        title: holTitle,
        holiday_date: holDate,
        end_date: holEndDate,
        holiday_type: holType,
        notes: holNotes,
      });
      setHolTitle('');
      setHolEndDate('');
      setHolNotes('');
      showToast('success', 'تمت إضافة العطلة الرسمية');
      await fetchSubModules();
    } catch (err) {
      showToast(
        'error',
        'تعذر إضافة العطلة',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleConfirmDeleteHoliday() {
    if (!deleteHolidayTarget) return;
    setDeleting(true);
    try {
      await pvtApi.softDeleteOfficialHoliday(deleteHolidayTarget.id);
      setDeleteHolidayTarget(null);
      showToast('info', 'تم نقل العطلة إلى سلة المحذوفات');
      await fetchSubModules();
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف العطلة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const columns: DataTableColumn<EmployeeRecord>[] = [
    {
      key: 'employee_code',
      header: 'الرقم الوظيفي',
      render: (row) => (
        <span dir="ltr" className="font-mono-tabular font-bold text-slate-900 dark:text-white">
          {row.employee_code}
        </span>
      ),
    },
    {
      key: 'full_name',
      header: 'الاسم الرباعي والعنوان',
      render: (row) => (
        <div>
          <p className="font-bold text-slate-900 dark:text-white">
            {row.full_name}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {row.job_title || '—'} · {row.department || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'employment_status',
      header: 'الحالة والأرصدة',
      render: (row) => (
        <div className="space-y-0.5 text-xs">
          <span className="inline-block rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
            {EMPLOYMENT_STATUS_LABELS[row.employment_status]}
          </span>
          <p className="text-[11px] text-slate-500 tabular-nums">
            اعتيادية: {row.annual_leave_balance} · مرضية: {row.sick_leave_balance}
          </p>
        </div>
      ),
    },
    {
      key: 'digital_file',
      header: 'الملف الرقمي',
      render: (row) => (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-800 tabular-nums dark:bg-blue-950/50 dark:text-blue-300">
            وثائق: {row.docs_count ?? 0}
          </span>
          {(row.missing_docs_count ?? 0) > 0 ? (
            <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-800 tabular-nums dark:bg-amber-950/60 dark:text-amber-300">
              نقص: {row.missing_docs_count}
            </span>
          ) : null}
          {(row.expiring_docs_count ?? 0) > 0 ? (
            <span className="rounded bg-red-100 px-2 py-0.5 font-bold text-red-700 tabular-nums dark:bg-red-950/60 dark:text-red-300">
              منتهية/قريبة: {row.expiring_docs_count}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'الإجراءات',
      align: 'left',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setDetailEmployeeId(row.id)}
            className="inline-flex items-center gap-1 rounded-md border border-[#0B1F3A]/30 bg-[#0B1F3A]/5 px-2.5 py-1 text-xs font-semibold text-[#0B1F3A] hover:bg-[#0B1F3A]/10 dark:border-[#C89B3C]/40 dark:bg-[#C89B3C]/10 dark:text-[#C89B3C]"
          >
            <FolderLock className="h-3.5 w-3.5" />
            <span>الملف الرقمي</span>
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEditEmployee(row)}
              aria-label={`تعديل ${row.full_name}`}
              className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteEmpTarget(row)}
              aria-label={`حذف ${row.full_name}`}
              className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Toolbar & Sub-Module Tabs */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['directory', 'سجل الموظفين', UserCheck],
              ['attendance', 'الدوام والغياب', Clock],
              ['leaves', 'الإجازات والأرصدة', CalendarDays],
              ['courses', 'الدورات التدريبية', GraduationCap],
              ['holidays', 'العطل الرسمية', Sun],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                activeTab === id
                  ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReports ? (
            <button
              type="button"
              onClick={() => setReportsModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <FileBarChart2 className="h-3.5 w-3.5" />
              <span>تقارير الموظفين</span>
            </button>
          ) : null}
          {canManageFilePerms ? (
            <button
              type="button"
              onClick={() => setPermsModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C89B3C]/60 bg-[#C89B3C]/10 px-3 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-[#C89B3C]/20 dark:text-[#C89B3C]"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>صلاحيات الملف الرقمي (2D)</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Tab 1: Employees Directory */}
      {activeTab === 'directory' ? (
        <DataTable
          columns={columns}
          data={employees}
          rowKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={() => void fetchEmployees()}
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="بحث بالاسم الرباعي أو الرقم الوظيفي أو التخصص..."
          filters={
            <div className="flex flex-wrap gap-2">
              <select
                value={deptFilter}
                onChange={(e) => {
                  setDeptFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="تصفية حسب القسم"
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="">جميع الأقسام والشعب</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.label_ar}>
                    {d.label_ar}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="تصفية حسب الحالة الوظيفية"
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="">جميع الحالات الوظيفية</option>
                {Object.entries(EMPLOYMENT_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          }
          actions={
            canCreate ? (
              <button
                type="button"
                onClick={openCreateEmployee}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#13325c] dark:bg-[#C89B3C] dark:text-[#08111E]"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة موظف</span>
              </button>
            ) : null
          }
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          emptyTitle="لا يوجد موظفون مسجلون"
          emptyDescription="ابدأ بإضافة بيانات الموظفين أو استخدم الاستيراد الجماعي من Excel."
        />
      ) : null}

      {/* Tab 2: Attendance */}
      {activeTab === 'attendance' ? (
        <div className="space-y-4">
          {canCreate ? (
            <form
              onSubmit={(e) => void handleSubmitAttendance(e)}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold">الموظف *</label>
                <select
                  required
                  value={attEmpId}
                  onChange={(e) => setAttEmpId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">اختر الموظف...</option>
                  {allEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.employee_code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">التاريخ *</label>
                <input
                  type="date"
                  required
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">حالة الدوام</label>
                <select
                  value={attStatus}
                  onChange={(e) =>
                    setAttStatus(e.target.value as AttendanceStatus)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  {Object.entries(ATTENDANCE_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">
                  الدخول / الخروج
                </label>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={attIn}
                    onChange={(e) => setAttIn(e.target.value)}
                    placeholder="08:00"
                    className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    value={attOut}
                    onChange={(e) => setAttOut(e.target.value)}
                    placeholder="14:30"
                    className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#0B1F3A] py-2 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                >
                  تثبيت الدوام
                </button>
              </div>
            </form>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                سجل الحضور والغياب اليومي
              </h3>
              <input
                type="date"
                value={attendanceDateFilter}
                onChange={(e) => setAttendanceDateFilter(e.target.value)}
                aria-label="تصفية الدوام حسب التاريخ"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="overflow-x-auto text-xs">
              <table className="w-full border-collapse text-right">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                    <th className="p-2.5">التاريخ</th>
                    <th className="p-2.5">الموظف</th>
                    <th className="p-2.5">القسم</th>
                    <th className="p-2.5">الحالة</th>
                    <th className="p-2.5">الدخول / الخروج</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {attendanceList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        لا توجد سجلات حضور مسجلة.
                      </td>
                    </tr>
                  ) : (
                    attendanceList.map((a) => (
                      <tr key={a.id}>
                        <td className="p-2.5 tabular-nums">
                          {formatIraqiDate(a.attendance_date)}
                        </td>
                        <td className="p-2.5 font-semibold">
                          {a.employee_name} ({a.employee_code})
                        </td>
                        <td className="p-2.5">{a.department || '—'}</td>
                        <td className="p-2.5 font-semibold">
                          {ATTENDANCE_STATUS_LABELS[a.status]}
                        </td>
                        <td className="p-2.5 font-mono-tabular" dir="ltr">
                          {a.check_in_time || '—'} / {a.check_out_time || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 3: Leaves */}
      {activeTab === 'leaves' ? (
        <div className="space-y-4">
          {canCreate ? (
            <form
              onSubmit={(e) => void handleSubmitLeave(e)}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold">الموظف *</label>
                <select
                  required
                  value={lvEmpId}
                  onChange={(e) => setLvEmpId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">اختر الموظف...</option>
                  {allEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} (اعتيادية: {emp.annual_leave_balance})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">نوع الإجازة</label>
                <select
                  value={lvTypeCode}
                  onChange={(e) => setLvTypeCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  {leaveTypes.map((lt) => (
                    <option key={lt.code} value={lt.code}>
                      {lt.label_ar}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">من تاريخ *</label>
                <input
                  type="date"
                  required
                  value={lvStart}
                  onChange={(e) => setLvStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">إلى تاريخ *</label>
                <input
                  type="date"
                  required
                  value={lvEnd}
                  onChange={(e) => setLvEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#0B1F3A] py-2 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                >
                  تسجيل الإجازة
                </button>
              </div>
              <div className="sm:col-span-4">
                <input
                  type="text"
                  value={lvReason}
                  onChange={(e) => setLvReason(e.target.value)}
                  placeholder="سبب الإجازة أو رقم الأمر الإداري..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <select
                  value={lvStatus}
                  onChange={(e) => setLvStatus(e.target.value as LeaveStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                >
                  {Object.entries(LEAVE_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </form>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                سجل الإجازات والأرصدة
              </h3>
              <select
                value={leaveStatusFilter}
                onChange={(e) => setLeaveStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">جميع الحالات</option>
                {Object.entries(LEAVE_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto text-xs">
              <table className="w-full border-collapse text-right">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                    <th className="p-2.5">الموظف</th>
                    <th className="p-2.5">النوع</th>
                    <th className="p-2.5">الفترة</th>
                    <th className="p-2.5">المدة</th>
                    <th className="p-2.5">الحالة</th>
                    {canUpdate ? <th className="p-2.5">إجراء</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {leavesList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        لا توجد إجازات مسجلة.
                      </td>
                    </tr>
                  ) : (
                    leavesList.map((lv) => (
                      <tr key={lv.id}>
                        <td className="p-2.5 font-semibold">
                          {lv.employee_name} ({lv.employee_code})
                        </td>
                        <td className="p-2.5">{lv.leave_type_label}</td>
                        <td className="p-2.5 tabular-nums">
                          {formatIraqiDate(lv.start_date)} –{' '}
                          {formatIraqiDate(lv.end_date)}
                        </td>
                        <td className="p-2.5 tabular-nums font-semibold">
                          {lv.duration_days} يوم
                        </td>
                        <td className="p-2.5">
                          {LEAVE_STATUS_LABELS[lv.status]}
                        </td>
                        {canUpdate ? (
                          <td className="p-2.5">
                            <div className="flex gap-1.5">
                              {lv.status !== 'approved' ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleLeaveStatusChange(
                                      lv.id,
                                      'approved'
                                    )
                                  }
                                  className="rounded border border-emerald-300 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                                >
                                  موافقة
                                </button>
                              ) : null}
                              {lv.status === 'approved' ||
                              lv.status === 'pending' ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleLeaveStatusChange(
                                      lv.id,
                                      'cancelled'
                                    )
                                  }
                                  className="rounded border border-red-300 px-2 py-0.5 text-[11px] font-semibold text-red-700"
                                >
                                  إلغاء
                                </button>
                              ) : null}
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 4: Training Courses */}
      {activeTab === 'courses' ? (
        <div className="space-y-4">
          {canCreate ? (
            <form
              onSubmit={(e) => void handleSubmitCourse(e)}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold">الموظف *</label>
                <select
                  required
                  value={crEmpId}
                  onChange={(e) => setCrEmpId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">اختر الموظف...</option>
                  {allEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.employee_code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold">
                  عنوان الدورة التدريبية *
                </label>
                <input
                  type="text"
                  required
                  value={crTitle}
                  onChange={(e) => setCrTitle(e.target.value)}
                  placeholder="مثال: فحوصات PVT المتقدمة والسلامة المختبرية"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">
                  الجهة المنظمة
                </label>
                <input
                  type="text"
                  value={crProvider}
                  onChange={(e) => setCrProvider(e.target.value)}
                  placeholder="معهد التدريب النفطي"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#0B1F3A] py-2 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                >
                  حفظ الدورة
                </button>
              </div>
              <div>
                <input
                  type="date"
                  required
                  value={crStart}
                  onChange={(e) => setCrStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <input
                  type="number"
                  min="0"
                  value={crHours}
                  onChange={(e) => setCrHours(e.target.value)}
                  placeholder="الساعات"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={crLocation}
                  onChange={(e) => setCrLocation(e.target.value)}
                  placeholder="موقع الانعقاد (بغداد / البصرة / داخلي)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <select
                  value={crStatus}
                  onChange={(e) => setCrStatus(e.target.value as CourseStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                >
                  {Object.entries(COURSE_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </form>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-bold text-[#0B1F3A] dark:text-white">
              سجل الدورات التدريبية والتطوير
            </h3>
            <div className="overflow-x-auto text-xs">
              <table className="w-full border-collapse text-right">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                    <th className="p-2.5">الموظف</th>
                    <th className="p-2.5">عنوان الدورة</th>
                    <th className="p-2.5">الجهة المنظمة</th>
                    <th className="p-2.5">تاريخ البدء</th>
                    <th className="p-2.5">الساعات</th>
                    <th className="p-2.5">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {coursesList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        لا توجد دورات تدريبية مسجلة.
                      </td>
                    </tr>
                  ) : (
                    coursesList.map((c) => (
                      <tr key={c.id}>
                        <td className="p-2.5 font-semibold">
                          {c.employee_name} ({c.employee_code})
                        </td>
                        <td className="p-2.5 font-bold">{c.course_title}</td>
                        <td className="p-2.5">{c.provider || '—'}</td>
                        <td className="p-2.5 tabular-nums">
                          {formatIraqiDate(c.start_date)}
                        </td>
                        <td className="p-2.5 tabular-nums">
                          {c.duration_hours} ساعة
                        </td>
                        <td className="p-2.5">
                          {COURSE_STATUS_LABELS[c.certificate_status]}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 5: Official Holidays */}
      {activeTab === 'holidays' ? (
        <div className="space-y-4">
          {canCreate ? (
            <form
              onSubmit={(e) => void handleSubmitHoliday(e)}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold">
                  مسمى العطلة الرسمية *
                </label>
                <input
                  type="text"
                  required
                  value={holTitle}
                  onChange={(e) => setHolTitle(e.target.value)}
                  placeholder="مثال: عطلة العيد الوطني"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">تاريخ البدء *</label>
                <input
                  type="date"
                  required
                  value={holDate}
                  onChange={(e) => setHolDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">تاريخ الانتهاء</label>
                <input
                  type="date"
                  value={holEndDate}
                  onChange={(e) => setHolEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">النوع</label>
                <select
                  value={holType}
                  onChange={(e) => setHolType(e.target.value as HolidayType)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  {Object.entries(HOLIDAY_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#0B1F3A] py-2 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                >
                  إضافة العطلة
                </button>
              </div>
            </form>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-bold text-[#0B1F3A] dark:text-white">
              تقويم العطل والمناسبات الرسمية
            </h3>
            <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
              {holidaysList.length === 0 ? (
                <p className="py-8 text-center text-slate-500">
                  لا توجد عطل رسمية مضافة حالياً.
                </p>
              ) : (
                holidaysList.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">
                        {h.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {HOLIDAY_TYPE_LABELS[h.holiday_type]} ·{' '}
                        {formatIraqiDate(h.holiday_date)}
                        {h.end_date ? ` إلى ${formatIraqiDate(h.end_date)}` : ''}
                      </p>
                    </div>
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={() => setDeleteHolidayTarget(h)}
                        aria-label={`حذف ${h.title}`}
                        className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Create / Edit Employee Modal */}
      <Modal
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        title={editingEmployee ? 'تعديل بيانات الموظف' : 'إضافة موظف جديد'}
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={(e) => void handleSaveEmployee(e)}
          className="space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold">
                الرقم الوظيفي (فريد) *
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={empCode}
                onChange={(e) => setEmpCode(e.target.value)}
                placeholder="EMP-1001"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-tabular dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">
                الاسم الرباعي واللقب *
              </label>
              <input
                type="text"
                required
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="الاسم الكامل للموظف"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">العنوان الوظيفي</label>
              <input
                type="text"
                value={empTitle}
                onChange={(e) => setEmpTitle(e.target.value)}
                placeholder="مهندس موائع مكمنية / كيميائي أقدم"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">القسم / الشعبة</label>
              <select
                value={empDept}
                onChange={(e) => setEmpDept(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">اختر القسم / الشعبة...</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.label_ar}>
                    {d.label_ar}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">التخصص</label>
              <input
                type="text"
                value={empSpecialty}
                onChange={(e) => setEmpSpecialty(e.target.value)}
                placeholder="هندسة نفط / كيمياء"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">التحصيل الدراسي</label>
              <input
                type="text"
                value={empQual}
                onChange={(e) => setEmpQual(e.target.value)}
                placeholder="بكالوريوس / ماجستير"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">تاريخ التعيين</label>
              <input
                type="date"
                value={empHireDate}
                onChange={(e) => setEmpHireDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">الحالة الوظيفية</label>
              <select
                value={empStatus}
                onChange={(e) =>
                  setEmpStatus(e.target.value as EmploymentStatus)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                {Object.entries(EMPLOYMENT_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">رقم الهاتف</label>
              <input
                type="text"
                dir="ltr"
                value={empPhone}
                onChange={(e) => setEmpPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-tabular dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">
                البريد الإلكتروني الداخلي
              </label>
              <input
                type="email"
                dir="ltr"
                value={empEmail}
                onChange={(e) => setEmpEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-tabular dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">
                رصيد الإجازات الاعتيادية (يوم)
              </label>
              <input
                type="number"
                min="0"
                value={empAnnualBal}
                onChange={(e) => setEmpAnnualBal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">
                رصيد الإجازات المرضية (يوم)
              </label>
              <input
                type="number"
                min="0"
                value={empSickBal}
                onChange={(e) => setEmpSickBal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold">العنوان والسكن</label>
              <input
                type="text"
                value={empAddress}
                onChange={(e) => setEmpAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold">ملاحظات إدارية</label>
              <textarea
                rows={2}
                value={empNotes}
                onChange={(e) => setEmpNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEmpModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingEmp}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 font-semibold text-white hover:bg-[#13325c] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {savingEmp ? 'جاري الحفظ...' : 'حفظ البيانات'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modals */}
      <EmployeeDetailModal
        open={Boolean(detailEmployeeId)}
        onClose={() => setDetailEmployeeId(null)}
        employeeId={detailEmployeeId}
        session={session}
        departments={departments}
        leaveTypes={leaveTypes}
        docTypes={docTypes}
        onUpdated={async () => {
          await fetchEmployees();
        }}
      />

      {canManageFilePerms ? (
        <FilePermissionsMatrixModal
          open={permsModalOpen}
          onClose={() => setPermsModalOpen(false)}
          employees={allEmployees}
          departments={departments}
          docTypes={docTypes}
          onUpdated={async () => {
            await fetchEmployees();
          }}
        />
      ) : null}

      {canReports ? (
        <HrReportsModal
          open={reportsModalOpen}
          onClose={() => setReportsModalOpen(false)}
          bootStatus={bootStatus}
          departments={departments}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteEmpTarget)}
        onClose={() => setDeleteEmpTarget(null)}
        onConfirm={() => void handleConfirmDeleteEmployee()}
        title="نقل ملف الموظف إلى سلة المحذوفات"
        message={`هل تريد نقل ملف الموظف (${deleteEmpTarget?.full_name}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="danger"
        loading={deleting}
      />

      <ConfirmDialog
        open={Boolean(deleteHolidayTarget)}
        onClose={() => setDeleteHolidayTarget(null)}
        onConfirm={() => void handleConfirmDeleteHoliday()}
        title="حذف عطلة رسمية"
        message={`هل تريد نقل (${deleteHolidayTarget?.title}) إلى سلة المحذوفات؟`}
        confirmLabel="نقل للسلة"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
