import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FolderLock,
  GraduationCap,
  Printer,
  Trash2,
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
  AttendanceStatus,
  AuthenticatedSession,
  CourseStatus,
  EmployeeAttendanceRecord,
  EmployeeCourseRecord,
  EmployeeDigitalDocumentRecord,
  EmployeeDigitalFileSummary,
  EmployeeLeaveRecord,
  EmployeeRecord,
  EmployeeTransferRecord,
  EmployeeTransferType,
  EmploymentStatus,
  LeaveStatus,
  LookupValueRecord,
} from '../../types/domain.ts';
import {
  ATTENDANCE_STATUS_LABELS,
  COURSE_STATUS_LABELS,
  DOC_EXPIRY_LABELS,
  EMP_TRANSFER_TYPE_LABELS,
  EMPLOYMENT_STATUS_LABELS,
  formatBytesSize,
  formatIraqiDate,
  LEAVE_STATUS_LABELS,
} from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface EmployeeDetailModalProps {
  open: boolean;
  onClose: () => void;
  employeeId: number | null;
  session: AuthenticatedSession;
  departments: LookupValueRecord[];
  leaveTypes: LookupValueRecord[];
  docTypes: LookupValueRecord[];
  onUpdated: () => Promise<void>;
}

type DetailTab = 'overview' | 'digital_file' | 'hr_records';

function base64ToBlobUrl(base64Data: string, mimeType: string): string {
  const byteString = atob(base64Data);
  const bytes = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) {
    bytes[i] = byteString.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function EmployeeDetailModal({
  open,
  onClose,
  employeeId,
  session,
  departments,
  leaveTypes,
  docTypes,
  onUpdated,
}: EmployeeDetailModalProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<DetailTab>('overview');
  const [loading, setLoading] = useState(false);
  const [employee, setEmployee] = useState<EmployeeRecord | null>(null);
  const [transfers, setTransfers] = useState<EmployeeTransferRecord[]>([]);
  const [attendance, setAttendance] = useState<EmployeeAttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<EmployeeLeaveRecord[]>([]);
  const [courses, setCourses] = useState<EmployeeCourseRecord[]>([]);
  const [digitalFile, setDigitalFile] = useState<EmployeeDigitalFileSummary | null>(
    null
  );

  // Transfer Form
  const [transferType, setTransferType] =
    useState<EmployeeTransferType>('transfer');
  const [toDepartment, setToDepartment] = useState('');
  const [toJobTitle, setToJobTitle] = useState('');
  const [newStatus, setNewStatus] = useState<EmploymentStatus>('active');
  const [transferDate, setTransferDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [orderNumber, setOrderNumber] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [savingTransfer, setSavingTransfer] = useState(false);

  // Digital File Upload Form (strictly NO manual doc name or number)
  const [uploadDocType, setUploadDocType] = useState('');
  const [uploadIssueDate, setUploadIssueDate] = useState('');
  const [uploadExpiryDate, setUploadExpiryDate] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    filename: string;
    mimeType: string;
    base64Data: string;
  } | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Edit Document Metadata Modal
  const [editDoc, setEditDoc] = useState<EmployeeDigitalDocumentRecord | null>(
    null
  );
  const [editDocIssue, setEditDocIssue] = useState('');
  const [editDocExpiry, setEditDocExpiry] = useState('');
  const [editDocNotes, setEditDocNotes] = useState('');
  const [savingDocEdit, setSavingDocEdit] = useState(false);

  // Preview / Print Document Modal
  const [previewDoc, setPreviewDoc] = useState<{
    record: EmployeeDigitalDocumentRecord;
    objectUrl: string;
    mode: 'view' | 'print';
  } | null>(null);

  // Quick HR Records Forms
  const [attDate, setAttDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('present');
  const [attIn, setAttIn] = useState('08:00');
  const [attOut, setAttOut] = useState('14:30');
  const [savingAtt, setSavingAtt] = useState(false);

  const [leaveTypeCode, setLeaveTypeCode] = useState('ANNUAL');
  const [leaveStart, setLeaveStart] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [leaveEnd, setLeaveEnd] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveStatus, setLeaveStatus] = useState<LeaveStatus>('approved');
  const [savingLeave, setSavingLeave] = useState(false);

  const [courseTitle, setCourseTitle] = useState('');
  const [courseProvider, setCourseProvider] = useState('');
  const [courseLocation, setCourseLocation] = useState('');
  const [courseStart, setCourseStart] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [courseEnd, setCourseEnd] = useState('');
  const [courseHours, setCourseHours] = useState('24');
  const [courseStatus, setCourseStatus] = useState<CourseStatus>('completed');
  const [savingCourse, setSavingCourse] = useState(false);

  const canCreateHr = session.permissions.includes('employees.create');
  const canUpdateHr = session.permissions.includes('employees.update');

  const loadDetail = useCallback(async () => {
    if (!employeeId) return;
    setLoading(true);
    try {
      const res = await pvtApi.getEmployeeDetail(employeeId);
      setEmployee(res.employee);
      setTransfers(res.transfers);
      setAttendance(res.attendance);
      setLeaves(res.leaves);
      setCourses(res.courses);
      setDigitalFile(res.digitalFile);
      setToDepartment(res.employee.department);
      setToJobTitle(res.employee.job_title);
      setNewStatus(res.employee.employment_status);

      const allowed = res.digitalFile.effectivePermissions.allowed_doc_types;
      const selectableTypes = docTypes.filter(
        (dt) => allowed === 'all' || allowed.includes(dt.code)
      );
      if (selectableTypes.length > 0) {
        setUploadDocType((prev) =>
          prev && selectableTypes.some((t) => t.code === prev)
            ? prev
            : selectableTypes[0].code
        );
      }
      if (leaveTypes.length > 0) {
        setLeaveTypeCode((prev) =>
          prev && leaveTypes.some((l) => l.code === prev)
            ? prev
            : leaveTypes[0].code
        );
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل ملف الموظف',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [docTypes, employeeId, leaveTypes, showToast]);

  useEffect(() => {
    if (open && employeeId) {
      setTab('overview');
      void loadDetail();
    }
  }, [open, employeeId, loadDetail]);

  useEffect(() => {
    return () => {
      if (previewDoc?.objectUrl) {
        URL.revokeObjectURL(previewDoc.objectUrl);
      }
    };
  }, [previewDoc]);

  async function handleRecordTransfer(e: FormEvent) {
    e.preventDefault();
    if (!employee) return;
    setSavingTransfer(true);
    try {
      await pvtApi.recordEmployeeTransfer(employee.id, {
        transfer_type: transferType,
        to_department: toDepartment,
        to_job_title: toJobTitle,
        new_status: newStatus,
        effective_date: transferDate,
        order_number: orderNumber,
        notes: transferNotes,
      });
      setOrderNumber('');
      setTransferNotes('');
      showToast('success', 'تم توثيق الحركة الإدارية وتحديث سجل الموظف');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر تسجيل الحركة الإدارية',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingTransfer(false);
    }
  }

  function handleSelectFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('error', 'الحد الأقصى لحجم الوثيقة 10 ميجابايت');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const base64Data = typeof reader.result === 'string' ? reader.result : '';
      setSelectedFile({
        filename: file.name,
        mimeType: file.type,
        base64Data,
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleUploadDocument(e: FormEvent) {
    e.preventDefault();
    if (!employee || !selectedFile || !uploadDocType) {
      showToast('warning', 'يرجى اختيار نوع الوثيقة وتحديد الملف المرفق');
      return;
    }
    setUploadingDoc(true);
    try {
      await pvtApi.uploadEmployeeDocument({
        employee_id: employee.id,
        doc_type_code: uploadDocType,
        issue_date: uploadIssueDate,
        expiry_date: uploadExpiryDate || null,
        notes: uploadNotes,
        filename: selectedFile.filename,
        mimeType: selectedFile.mimeType,
        base64Data: selectedFile.base64Data,
      });
      setSelectedFile(null);
      setUploadIssueDate('');
      setUploadExpiryDate('');
      setUploadNotes('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      showToast('success', 'تم رفع الوثيقة وتسميتها تلقائياً بنجاح');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر رفع الوثيقة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleReadDocument(
    doc: EmployeeDigitalDocumentRecord,
    mode: 'view' | 'download' | 'print'
  ) {
    try {
      const res = await pvtApi.readEmployeeDocumentFile(doc.id, mode);
      const url = base64ToBlobUrl(res.base64Data, res.record.mime_type);
      if (mode === 'download') {
        const a = document.createElement('a');
        a.href = url;
        a.download = res.record.original_filename;
        a.click();
        URL.revokeObjectURL(url);
        showToast('success', 'تم تنزيل الوثيقة');
      } else {
        if (previewDoc?.objectUrl) URL.revokeObjectURL(previewDoc.objectUrl);
        setPreviewDoc({ record: res.record, objectUrl: url, mode });
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر فتح الوثيقة',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleSaveDocEdit(e: FormEvent) {
    e.preventDefault();
    if (!editDoc) return;
    setSavingDocEdit(true);
    try {
      await pvtApi.updateEmployeeDocument(editDoc.id, {
        issue_date: editDocIssue,
        expiry_date: editDocExpiry || null,
        notes: editDocNotes,
      });
      setEditDoc(null);
      showToast('success', 'تم تحديث بيانات الوثيقة');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحديث بيانات الوثيقة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingDocEdit(false);
    }
  }

  async function handleSoftDeleteDoc(docId: number) {
    try {
      await pvtApi.softDeleteEmployeeDocument(docId);
      showToast('info', 'تم نقل الوثيقة إلى سلة المحذوفات');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر حذف الوثيقة',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleAddAttendance(e: FormEvent) {
    e.preventDefault();
    if (!employee) return;
    setSavingAtt(true);
    try {
      await pvtApi.upsertAttendanceRecord({
        employee_id: employee.id,
        attendance_date: attDate,
        status: attStatus,
        check_in_time: attIn,
        check_out_time: attOut,
      });
      showToast('success', 'تم تثبيت سجل الدوام');
      await loadDetail();
    } catch (err) {
      showToast(
        'error',
        'تعذر تثبيت سجل الدوام',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingAtt(false);
    }
  }

  async function handleAddLeave(e: FormEvent) {
    e.preventDefault();
    if (!employee) return;
    setSavingLeave(true);
    try {
      await pvtApi.createEmployeeLeave({
        employee_id: employee.id,
        leave_type_code: leaveTypeCode,
        start_date: leaveStart,
        end_date: leaveEnd,
        status: leaveStatus,
        reason: leaveReason,
      });
      setLeaveReason('');
      showToast('success', 'تم تسجيل الإجازة وتحديث الرصيد');
      await Promise.all([loadDetail(), onUpdated()]);
    } catch (err) {
      showToast(
        'error',
        'تعذر تسجيل الإجازة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingLeave(false);
    }
  }

  async function handleAddCourse(e: FormEvent) {
    e.preventDefault();
    if (!employee) return;
    setSavingCourse(true);
    try {
      await pvtApi.createEmployeeCourse({
        employee_id: employee.id,
        course_title: courseTitle,
        provider: courseProvider,
        location: courseLocation,
        start_date: courseStart,
        end_date: courseEnd,
        duration_hours: Number(courseHours) || 0,
        certificate_status: courseStatus,
      });
      setCourseTitle('');
      setCourseProvider('');
      setCourseLocation('');
      setCourseEnd('');
      showToast('success', 'تم توثيق الدورة التدريبية');
      await loadDetail();
    } catch (err) {
      showToast(
        'error',
        'تعذر توثيق الدورة التدريبية',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingCourse(false);
    }
  }

  const perms = digitalFile?.effectivePermissions;
  const selectableDocTypes = docTypes.filter(
    (dt) =>
      perms &&
      (perms.allowed_doc_types === 'all' ||
        perms.allowed_doc_types.includes(dt.code))
  );

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={employee ? employee.full_name : 'ملف الموظف'}
        subtitle={
          employee
            ? `${employee.employee_code} · ${employee.job_title || '—'} · ${employee.department || '—'}`
            : undefined
        }
        maxWidthClass="max-w-5xl"
      >
        {loading || !employee || !digitalFile ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            جاري تحميل بيانات الموظف والملف الرقمي...
          </div>
        ) : (
          <div className="space-y-5">
            {/* Section Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === 'overview'
                    ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                نظرة عامة والسجل الوظيفي ({transfers.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('digital_file')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === 'digital_file'
                    ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <FolderLock className="h-3.5 w-3.5" />
                <span>الملف الرقمي ({digitalFile.documents.length})</span>
                {digitalFile.missingRequiredTypes.length > 0 ||
                digitalFile.expiredCount > 0 ? (
                  <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                    {digitalFile.missingRequiredTypes.length +
                      digitalFile.expiredCount}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                onClick={() => setTab('hr_records')}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === 'hr_records'
                    ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                الدوام والإجازات والدورات ({leaves.length + courses.length})
              </button>
            </div>

            {/* Tab 1: Overview & Service History */}
            {tab === 'overview' ? (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <div>
                    <span className="text-slate-500">الرقم الوظيفي</span>
                    <p
                      dir="ltr"
                      className="mt-0.5 font-mono-tabular font-bold text-slate-900 dark:text-white"
                    >
                      {employee.employee_code}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">الحالة الوظيفية</span>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {EMPLOYMENT_STATUS_LABELS[employee.employment_status]}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">رصيد الإجازات الاعتيادية</span>
                    <p className="mt-0.5 font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                      {employee.annual_leave_balance} يوم
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">رصيد الإجازات المرضية</span>
                    <p className="mt-0.5 font-bold text-blue-700 tabular-nums dark:text-blue-400">
                      {employee.sick_leave_balance} يوم
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">التخصص</span>
                    <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                      {employee.specialty || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">التحصيل الدراسي</span>
                    <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                      {employee.academic_qualification || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">تاريخ التعيين</span>
                    <p className="mt-0.5 font-medium tabular-nums text-slate-800 dark:text-slate-200">
                      {formatIraqiDate(employee.hire_date)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">الهاتف / الاتصال</span>
                    <p
                      dir="ltr"
                      className="mt-0.5 font-mono-tabular font-medium text-slate-800 dark:text-slate-200"
                    >
                      {employee.phone || '—'}
                    </p>
                  </div>
                </div>

                {/* Record Job Transfer / Status Change */}
                {canUpdateHr ? (
                  <form
                    onSubmit={(e) => void handleRecordTransfer(e)}
                    className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <h3 className="flex items-center gap-2 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                      <ArrowRightLeft className="h-4 w-4" />
                      توثيق نقل / ترفيع / تغيير حالة وظيفية
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          نوع الحركة الإدارية
                        </label>
                        <select
                          value={transferType}
                          onChange={(e) =>
                            setTransferType(
                              e.target.value as EmployeeTransferType
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          {Object.entries(EMP_TRANSFER_TYPE_LABELS).map(
                            ([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          القسم / الشعبة الجديدة
                        </label>
                        <select
                          value={toDepartment}
                          onChange={(e) => setToDepartment(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value={employee.department}>
                            {employee.department || 'بدون تغيير'}
                          </option>
                          {departments
                            .filter((d) => d.label_ar !== employee.department)
                            .map((d) => (
                              <option key={d.id} value={d.label_ar}>
                                {d.label_ar}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          العنوان الوظيفي الجديد
                        </label>
                        <input
                          type="text"
                          value={toJobTitle}
                          onChange={(e) => setToJobTitle(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          الحالة الوظيفية الجديدة
                        </label>
                        <select
                          value={newStatus}
                          onChange={(e) =>
                            setNewStatus(e.target.value as EmploymentStatus)
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          {Object.entries(EMPLOYMENT_STATUS_LABELS).map(
                            ([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          تاريخ النفاذ
                        </label>
                        <input
                          type="date"
                          required
                          value={transferDate}
                          onChange={(e) => setTransferDate(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          رقم الأمر الإداري
                        </label>
                        <input
                          type="text"
                          value={orderNumber}
                          onChange={(e) => setOrderNumber(e.target.value)}
                          placeholder="مثال: م.ع/142"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingTransfer}
                        className="rounded-lg bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#13325c] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E]"
                      >
                        {savingTransfer
                          ? 'جاري الحفظ...'
                          : 'توثيق الحركة الإدارية'}
                      </button>
                    </div>
                  </form>
                ) : null}

                {/* Transfers History */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    سجل المناقلات والتغييرات الإدارية
                  </h4>
                  {transfers.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-300 py-5 text-center text-xs text-slate-500 dark:border-slate-700">
                      لا توجد حركات إدارية مسجلة لهذا الموظف بعد.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                      {transfers.map((tr) => (
                        <div
                          key={tr.id}
                          className="flex flex-wrap items-center justify-between gap-2 p-3"
                        >
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {EMP_TRANSFER_TYPE_LABELS[tr.transfer_type]} ·{' '}
                              {tr.to_department || '—'} ({tr.to_job_title || '—'})
                            </p>
                            <p className="text-[11px] text-slate-500">
                              أمر إداري: {tr.order_number || '—'} · الحالة:{' '}
                              {EMPLOYMENT_STATUS_LABELS[
                                tr.new_status as EmploymentStatus
                              ] ?? tr.new_status}
                            </p>
                          </div>
                          <span className="tabular-nums text-slate-600 dark:text-slate-400">
                            {formatIraqiDate(tr.effective_date)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* Tab 2: Employee Digital File with 2D Permissions & Auto-Derived Naming */}
            {tab === 'digital_file' ? (
              <div className="space-y-5">
                {!perms?.employee_allowed || !perms.can_view ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-center text-xs font-semibold text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                    ليس لديك صلاحية الاطلاع على الملف الرقمي لهذا الموظف وفق مصفوفة الصلاحيات ثنائية الأبعاد.
                  </div>
                ) : (
                  <>
                    {/* Missing Required Docs Tracker */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="flex items-center gap-2 text-xs font-bold text-[#0B1F3A] dark:text-white">
                          <FileCheck2 className="h-4 w-4 text-[#C89B3C]" />
                          متابعة الوثائق الإلزامية واكتمال الملف الرقمي
                        </h3>
                        {digitalFile.missingRequiredTypes.length > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            نقص {digitalFile.missingRequiredTypes.length} وثائق إلزامية
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            جميع الوثائق الإلزامية مكتملة
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                        {digitalFile.requirements.map((req) => (
                          <div
                            key={req.doc_type_code}
                            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                              req.uploaded
                                ? req.has_valid_doc
                                  ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/20'
                                  : 'border-red-200 bg-red-50/60 dark:border-red-900/50 dark:bg-red-950/20'
                                : req.is_required
                                  ? 'border-amber-300 bg-amber-50/80 dark:border-amber-800/60 dark:bg-amber-950/30'
                                  : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                            }`}
                          >
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                              {req.label_ar}
                              {req.is_required ? (
                                <span className="mr-1 text-[10px] font-bold text-red-600 dark:text-red-400">
                                  *إلزامي
                                </span>
                              ) : null}
                            </span>
                            <span className="text-[11px] font-semibold">
                              {req.uploaded
                                ? req.has_valid_doc
                                  ? 'مكتمل'
                                  : 'منتهية'
                                : req.is_required
                                  ? 'ناقص'
                                  : 'اختياري'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Auto-Derived Document Upload Form */}
                    {perms.can_add && selectableDocTypes.length > 0 ? (
                      <form
                        onSubmit={(e) => void handleUploadDocument(e)}
                        className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="flex items-center gap-2 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                            <Upload className="h-4 w-4" />
                            إضافة وثيقة إلى الملف الرقمي
                          </h3>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            يتم اشتقاق اسم الوثيقة تلقائياً من نوع الوثيقة المختار دون إدخال يدوي
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              نوع الوثيقة *
                            </label>
                            <select
                              required
                              aria-label="نوع الوثيقة"
                              value={uploadDocType}
                              onChange={(e) => setUploadDocType(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                            >
                              {selectableDocTypes.map((dt) => (
                                <option key={dt.code} value={dt.code}>
                                  {dt.label_ar}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              تاريخ الإصدار
                            </label>
                            <input
                              type="date"
                              value={uploadIssueDate}
                              onChange={(e) =>
                                setUploadIssueDate(e.target.value)
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              تاريخ الانتهاء (إن وجد)
                            </label>
                            <input
                              type="date"
                              value={uploadExpiryDate}
                              onChange={(e) =>
                                setUploadExpiryDate(e.target.value)
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              ملف الوثيقة (PDF / صورة) *
                            </label>
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg,.webp"
                              aria-label="اختيار ملف الوثيقة"
                              onChange={handleSelectFile}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <input
                            type="text"
                            value={uploadNotes}
                            onChange={(e) => setUploadNotes(e.target.value)}
                            placeholder="ملاحظات اختيارية حول الوثيقة..."
                            className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            type="submit"
                            disabled={uploadingDoc || !selectedFile}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#13325c] disabled:opacity-50 dark:bg-[#C89B3C] dark:text-[#08111E]"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>
                              {uploadingDoc ? 'جاري الرفع...' : 'رفع وحفظ الوثيقة'}
                            </span>
                          </button>
                        </div>
                      </form>
                    ) : null}

                    {/* Documents List */}
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        الوثائق المحفوظة ({digitalFile.documents.length})
                      </h4>
                      {digitalFile.documents.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500 dark:border-slate-700">
                          لا توجد وثائق مرفوعة أو مصرح بعرضها ضمن صلاحياتك الحالية.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                          {digitalFile.documents.map((doc) => (
                            <div
                              key={doc.id}
                              className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="font-bold text-slate-900 dark:text-white">
                                    {doc.derived_document_name}
                                  </p>
                                  <span
                                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                      doc.expiry_state === 'expired'
                                        ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                        : doc.expiry_state === 'expiring_soon'
                                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                          : doc.expiry_state === 'valid'
                                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                    }`}
                                  >
                                    {DOC_EXPIRY_LABELS[doc.expiry_state]}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {doc.doc_type_label} · {doc.original_filename}{' '}
                                  ({formatBytesSize(doc.size_bytes)}) · إصدار:{' '}
                                  {formatIraqiDate(doc.issue_date)} · انتهاء:{' '}
                                  {formatIraqiDate(doc.expiry_date)}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {perms.can_view ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleReadDocument(doc, 'view')
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    <span>معاينة</span>
                                  </button>
                                ) : null}
                                {perms.can_download ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleReadDocument(doc, 'download')
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                    <span>تنزيل</span>
                                  </button>
                                ) : null}
                                {perms.can_print ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleReadDocument(doc, 'print')
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                    <span>طباعة</span>
                                  </button>
                                ) : null}
                                {perms.can_edit ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditDoc(doc);
                                      setEditDocIssue(doc.issue_date);
                                      setEditDocExpiry(doc.expiry_date ?? '');
                                      setEditDocNotes(doc.notes);
                                    }}
                                    aria-label={`تعديل ${doc.derived_document_name}`}
                                    className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                                {perms.can_delete ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSoftDeleteDoc(doc.id)
                                    }
                                    aria-label={`حذف ${doc.derived_document_name}`}
                                    className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : null}

            {/* Tab 3: Attendance, Leaves & Courses */}
            {tab === 'hr_records' ? (
              <div className="space-y-5">
                {canCreateHr ? (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    {/* Quick Attendance */}
                    <form
                      onSubmit={(e) => void handleAddAttendance(e)}
                      className="space-y-2.5 rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800"
                    >
                      <h4 className="flex items-center gap-1.5 font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                        <Clock className="h-3.5 w-3.5" />
                        تثبيت الدوام
                      </h4>
                      <input
                        type="date"
                        required
                        value={attDate}
                        onChange={(e) => setAttDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                      />
                      <select
                        value={attStatus}
                        onChange={(e) =>
                          setAttStatus(e.target.value as AttendanceStatus)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                      >
                        {Object.entries(ATTENDANCE_STATUS_LABELS).map(
                          ([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          )
                        )}
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={attIn}
                          onChange={(e) => setAttIn(e.target.value)}
                          placeholder="دخول 08:00"
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                        <input
                          type="text"
                          value={attOut}
                          onChange={(e) => setAttOut(e.target.value)}
                          placeholder="خروج 14:30"
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={savingAtt}
                        className="w-full rounded-lg bg-[#0B1F3A] py-1.5 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                      >
                        حفظ الدوام
                      </button>
                    </form>

                    {/* Quick Leave */}
                    <form
                      onSubmit={(e) => void handleAddLeave(e)}
                      className="space-y-2.5 rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800"
                    >
                      <h4 className="flex items-center gap-1.5 font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                        <CalendarDays className="h-3.5 w-3.5" />
                        تسجيل إجازة
                      </h4>
                      <select
                        value={leaveTypeCode}
                        onChange={(e) => setLeaveTypeCode(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                      >
                        {leaveTypes.map((lt) => (
                          <option key={lt.code} value={lt.code}>
                            {lt.label_ar}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          required
                          value={leaveStart}
                          onChange={(e) => setLeaveStart(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                        <input
                          type="date"
                          required
                          value={leaveEnd}
                          onChange={(e) => setLeaveEnd(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <select
                        value={leaveStatus}
                        onChange={(e) =>
                          setLeaveStatus(e.target.value as LeaveStatus)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                      >
                        {Object.entries(LEAVE_STATUS_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={leaveReason}
                        onChange={(e) => setLeaveReason(e.target.value)}
                        placeholder="السبب / الملاحظات"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button
                        type="submit"
                        disabled={savingLeave}
                        className="w-full rounded-lg bg-[#0B1F3A] py-1.5 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                      >
                        تسجيل الإجازة
                      </button>
                    </form>

                    {/* Quick Course */}
                    <form
                      onSubmit={(e) => void handleAddCourse(e)}
                      className="space-y-2.5 rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800"
                    >
                      <h4 className="flex items-center gap-1.5 font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                        <GraduationCap className="h-3.5 w-3.5" />
                        توثيق دورة تدريبية
                      </h4>
                      <input
                        type="text"
                        required
                        value={courseTitle}
                        onChange={(e) => setCourseTitle(e.target.value)}
                        placeholder="عنوان الدورة *"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={courseProvider}
                          onChange={(e) => setCourseProvider(e.target.value)}
                          placeholder="الجهة المنظمة"
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                        <input
                          type="text"
                          value={courseLocation}
                          onChange={(e) => setCourseLocation(e.target.value)}
                          placeholder="المكان"
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          required
                          value={courseStart}
                          onChange={(e) => setCourseStart(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                        <input
                          type="number"
                          min="0"
                          value={courseHours}
                          onChange={(e) => setCourseHours(e.target.value)}
                          placeholder="الساعات"
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <select
                        value={courseStatus}
                        onChange={(e) =>
                          setCourseStatus(e.target.value as CourseStatus)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                      >
                        {Object.entries(COURSE_STATUS_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={savingCourse}
                        className="w-full rounded-lg bg-[#0B1F3A] py-1.5 font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                      >
                        حفظ الدورة
                      </button>
                    </form>
                  </div>
                ) : null}

                {/* Lists */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
                  <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <h5 className="mb-2 font-bold text-slate-800 dark:text-white">
                      آخر سجلات الدوام ({attendance.length})
                    </h5>
                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {attendance.length === 0 ? (
                        <p className="text-slate-500">لا توجد قيود دوام.</p>
                      ) : (
                        attendance.map((a) => (
                          <div
                            key={a.id}
                            className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5 dark:bg-slate-950/60"
                          >
                            <span className="tabular-nums">
                              {formatIraqiDate(a.attendance_date)}
                            </span>
                            <span className="font-semibold">
                              {ATTENDANCE_STATUS_LABELS[a.status]}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <h5 className="mb-2 font-bold text-slate-800 dark:text-white">
                      الإجازات ({leaves.length})
                    </h5>
                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {leaves.length === 0 ? (
                        <p className="text-slate-500">لا توجد إجازات مسجلة.</p>
                      ) : (
                        leaves.map((lv) => (
                          <div
                            key={lv.id}
                            className="rounded bg-slate-50 px-2.5 py-1.5 dark:bg-slate-950/60"
                          >
                            <div className="flex items-center justify-between font-semibold">
                              <span>{lv.leave_type_label}</span>
                              <span className="tabular-nums">
                                {lv.duration_days} يوم
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500">
                              {formatIraqiDate(lv.start_date)} –{' '}
                              {formatIraqiDate(lv.end_date)} ·{' '}
                              {LEAVE_STATUS_LABELS[lv.status]}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <h5 className="mb-2 font-bold text-slate-800 dark:text-white">
                      الدورات التدريبية ({courses.length})
                    </h5>
                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {courses.length === 0 ? (
                        <p className="text-slate-500">لا توجد دورات مسجلة.</p>
                      ) : (
                        courses.map((c) => (
                          <div
                            key={c.id}
                            className="rounded bg-slate-50 px-2.5 py-1.5 dark:bg-slate-950/60"
                          >
                            <p className="font-semibold">{c.course_title}</p>
                            <p className="text-[11px] text-slate-500">
                              {c.provider || '—'} · {c.duration_hours} ساعة ·{' '}
                              {COURSE_STATUS_LABELS[c.certificate_status]}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </Modal>

      {/* Edit Document Metadata Modal */}
      <Modal
        open={Boolean(editDoc)}
        onClose={() => setEditDoc(null)}
        title="تحديث بيانات الوثيقة"
        subtitle={editDoc?.derived_document_name}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSaveDocEdit(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              تاريخ الإصدار
            </label>
            <input
              type="date"
              value={editDocIssue}
              onChange={(e) => setEditDocIssue(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              تاريخ الانتهاء
            </label>
            <input
              type="date"
              value={editDocExpiry}
              onChange={(e) => setEditDocExpiry(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              ملاحظات
            </label>
            <textarea
              rows={2}
              value={editDocNotes}
              onChange={(e) => setEditDocNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditDoc(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingDocEdit}
              className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              حفظ التعديلات
            </button>
          </div>
        </form>
      </Modal>

      {/* Inline Preview & Print Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => {
          if (previewDoc?.objectUrl) URL.revokeObjectURL(previewDoc.objectUrl);
          setPreviewDoc(null);
        }}
        title={previewDoc?.record.derived_document_name || 'معاينة الوثيقة'}
        subtitle={previewDoc?.record.original_filename}
        maxWidthClass="max-w-4xl"
      >
        {previewDoc ? (
          <div className="space-y-4">
            <div className="print-surface rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2 text-xs dark:border-slate-800">
                <span className="font-bold text-[#0B1F3A] dark:text-white">
                  {previewDoc.record.derived_document_name}
                </span>
                <span className="text-slate-500">
                  {previewDoc.record.doc_type_label}
                </span>
              </div>
              {previewDoc.record.mime_type === 'application/pdf' ? (
                <iframe
                  src={previewDoc.objectUrl}
                  title={previewDoc.record.derived_document_name}
                  className="h-[62vh] w-full rounded-lg border border-slate-200"
                />
              ) : (
                <div className="flex justify-center">
                  <img
                    src={previewDoc.objectUrl}
                    alt={previewDoc.record.derived_document_name}
                    className="max-h-[62vh] rounded-lg object-contain"
                  />
                </div>
              )}
            </div>
            <div className="no-print flex justify-end gap-2">
              {previewDoc.mode === 'print' || perms?.can_print ? (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
                >
                  <Printer className="h-4 w-4" />
                  طباعة الآن
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
