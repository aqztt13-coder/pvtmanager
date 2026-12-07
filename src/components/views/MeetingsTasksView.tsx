import {
  AlertTriangle,
  CalendarDays,
  CheckSquare,
  Eye,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  BootStatus,
  EmployeeRecord,
  MeetingRecord,
  TaskAssignedToType,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../../types/domain.ts';
import {
  formatIraqiDate,
  formatIraqiDateTime,
  TASK_ASSIGNED_TO_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
} from '../../utils/formatters.ts';
import { MeetingDetailModal } from '../meetings/MeetingDetailModal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { DataTable, type DataTableColumn } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface MeetingsTasksViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  focusRequest?: { recordId?: number; subTab?: string; nonce: number } | null;
}

type ActiveSubTab = 'meetings' | 'tasks';

export function MeetingsTasksView({
  session,
  bootStatus,
  focusRequest,
}: MeetingsTasksViewProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<ActiveSubTab>('meetings');

  const canCreate = session.permissions.includes('meetings_tasks.create');
  const canUpdate = session.permissions.includes('meetings_tasks.update');
  const canDelete = session.permissions.includes('meetings_tasks.delete');

  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);

  // Meetings state
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [mTotal, setMTotal] = useState(0);
  const [mPage, setMPage] = useState(1);
  const [mPageSize, setMPageSize] = useState(15);
  const [mSearch, setMSearch] = useState('');
  const [mLoading, setMLoading] = useState(true);
  const [mError, setMError] = useState<string | null>(null);
  const [meetingDetailId, setMeetingDetailId] = useState<number | null>(null);

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.subTab === 'tasks' || focusRequest.subTab === 'meetings') {
      setActiveTab(focusRequest.subTab);
    }
    if (focusRequest.subTab === 'tasks' && !focusRequest.recordId) {
      setTOverdueOnly(true);
    }
    if (focusRequest.subTab !== 'tasks' && focusRequest.recordId) {
      setMeetingDetailId(focusRequest.recordId);
    }
  }, [focusRequest?.nonce, focusRequest?.recordId, focusRequest?.subTab]);

  const [meetingFormOpen, setMeetingFormOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<MeetingRecord | null>(
    null
  );
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [mTitle, setMTitle] = useState('');
  const [mDatetime, setMDatetime] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [mLocation, setMLocation] = useState('');
  const [mOrganizer, setMOrganizer] = useState(session.user.full_name);
  const [mParticipants, setMParticipants] = useState('');
  const [mAgenda, setMAgenda] = useState('');
  const [mMinutes, setMMinutes] = useState('');
  const [mDecisions, setMDecisions] = useState('');
  const [deleteMeetingTarget, setDeleteMeetingTarget] =
    useState<MeetingRecord | null>(null);

  // Tasks state
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [tTotal, setTTotal] = useState(0);
  const [tPage, setTPage] = useState(1);
  const [tPageSize, setTPageSize] = useState(15);
  const [tSearch, setTSearch] = useState('');
  const [tStatusFilter, setTStatusFilter] = useState<TaskStatus | 'all'>('all');
  const [tPriorityFilter, setTPriorityFilter] = useState<TaskPriority | 'all'>(
    'all'
  );
  const [tOverdueOnly, setTOverdueOnly] = useState(false);
  const [tLoading, setTLoading] = useState(true);
  const [tError, setTError] = useState<string | null>(null);

  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  const [tTitle, setTTitle] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tAssignedType, setTAssignedType] =
    useState<TaskAssignedToType>('employee');
  const [tAssignedEmpId, setTAssignedEmpId] = useState('');
  const [tAssignedGroup, setTAssignedGroup] = useState('');
  const [tPriority, setTPriority] = useState<TaskPriority>('medium');
  const [tStartDate, setTStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [tDueDate, setTDueDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [tStatus, setTStatus] = useState<TaskStatus>('pending');
  const [tProgress, setTProgress] = useState(0);
  const [tNotes, setTNotes] = useState('');
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<TaskRecord | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const loadEmployees = useCallback(async () => {
    try {
      const res = await pvtApi.listEmployees({ pageSize: 200 });
      setEmployees(res.items);
    } catch {
      // Ignore if HR view is restricted
    }
  }, []);

  const loadMeetings = useCallback(async () => {
    setMLoading(true);
    setMError(null);
    try {
      const res = await pvtApi.listMeetings({
        search: mSearch.trim() || undefined,
        page: mPage,
        pageSize: mPageSize,
      });
      setMeetings(res.items);
      setMTotal(res.total);
    } catch (err) {
      setMError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل سجل الاجتماعات.'
      );
    } finally {
      setMLoading(false);
    }
  }, [mSearch, mPage, mPageSize]);

  const loadTasks = useCallback(async () => {
    setTLoading(true);
    setTError(null);
    try {
      const res = await pvtApi.listTasks({
        search: tSearch.trim() || undefined,
        status: tStatusFilter,
        priority: tPriorityFilter,
        overdueOnly: tOverdueOnly,
        page: tPage,
        pageSize: tPageSize,
      });
      setTasks(res.items);
      setTTotal(res.total);
    } catch (err) {
      setTError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل سجل المهام.'
      );
    } finally {
      setTLoading(false);
    }
  }, [tSearch, tStatusFilter, tPriorityFilter, tOverdueOnly, tPage, tPageSize]);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  useEffect(() => {
    void loadMeetings();
  }, [loadMeetings]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  function openCreateMeeting() {
    setEditingMeeting(null);
    setMTitle('');
    setMDatetime(new Date().toISOString().slice(0, 16));
    setMLocation('');
    setMOrganizer(session.user.full_name);
    setMParticipants('');
    setMAgenda('');
    setMMinutes('');
    setMDecisions('');
    setMeetingFormOpen(true);
  }

  function openEditMeeting(row: MeetingRecord) {
    setEditingMeeting(row);
    setMTitle(row.title);
    setMDatetime(row.meeting_datetime.slice(0, 16));
    setMLocation(row.location);
    setMOrganizer(row.organizer);
    setMParticipants(row.participants);
    setMAgenda(row.agenda);
    setMMinutes(row.minutes);
    setMDecisions(row.decisions);
    setMeetingFormOpen(true);
  }

  async function handleSaveMeeting(e: FormEvent) {
    e.preventDefault();
    setSavingMeeting(true);
    try {
      const payload = {
        title: mTitle.trim(),
        meeting_datetime: mDatetime,
        location: mLocation.trim(),
        organizer: mOrganizer.trim(),
        participants: mParticipants.trim(),
        agenda: mAgenda.trim(),
        minutes: mMinutes.trim(),
        decisions: mDecisions.trim(),
      };
      if (editingMeeting) {
        await pvtApi.updateMeeting(editingMeeting.id, payload);
        showToast('success', 'تم تحديث بيانات الاجتماع');
      } else {
        const created = await pvtApi.createMeeting(payload);
        showToast('success', 'تم توثيق الاجتماع بنجاح');
        setMeetingDetailId(created.id);
      }
      setMeetingFormOpen(false);
      await loadMeetings();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ الاجتماع',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingMeeting(false);
    }
  }

  function openCreateTask() {
    setEditingTask(null);
    setTTitle('');
    setTDesc('');
    setTAssignedType('employee');
    setTAssignedEmpId(employees[0] ? String(employees[0].id) : '');
    setTAssignedGroup('');
    setTPriority('medium');
    setTStartDate(new Date().toISOString().slice(0, 10));
    setTDueDate(new Date().toISOString().slice(0, 10));
    setTStatus('pending');
    setTProgress(0);
    setTNotes('');
    setTaskFormOpen(true);
  }

  function openEditTask(row: TaskRecord) {
    setEditingTask(row);
    setTTitle(row.title);
    setTDesc(row.description);
    setTAssignedType(row.assigned_to_type);
    setTAssignedEmpId(
      row.assigned_employee_id ? String(row.assigned_employee_id) : ''
    );
    setTAssignedGroup(row.assigned_group_name);
    setTPriority(row.priority);
    setTStartDate(row.start_date);
    setTDueDate(row.due_date);
    setTStatus(row.status);
    setTProgress(row.progress_percent);
    setTNotes(row.notes);
    setTaskFormOpen(true);
  }

  async function handleSaveTask(e: FormEvent) {
    e.preventDefault();
    setSavingTask(true);
    try {
      const payload = {
        title: tTitle.trim(),
        description: tDesc.trim(),
        assigned_to_type: tAssignedType,
        assigned_employee_id:
          tAssignedType === 'employee' && tAssignedEmpId
            ? Number(tAssignedEmpId)
            : null,
        assigned_group_name:
          tAssignedType === 'group' ? tAssignedGroup.trim() : '',
        priority: tPriority,
        start_date: tStartDate,
        due_date: tDueDate,
        status: tStatus,
        progress_percent: tStatus === 'completed' ? 100 : tProgress,
        notes: tNotes.trim(),
      };
      if (editingTask) {
        await pvtApi.updateTask(editingTask.id, payload);
        showToast('success', 'تم تحديث المهمة');
      } else {
        await pvtApi.createTask(payload);
        showToast('success', 'تم إسناد المهمة بنجاح');
      }
      setTaskFormOpen(false);
      await loadTasks();
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ المهمة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingTask(false);
    }
  }

  async function handleQuickCompleteTask(task: TaskRecord) {
    try {
      await pvtApi.updateTask(task.id, {
        title: task.title,
        description: task.description,
        assigned_to_type: task.assigned_to_type,
        assigned_employee_id: task.assigned_employee_id,
        assigned_group_name: task.assigned_group_name,
        priority: task.priority,
        start_date: task.start_date,
        due_date: task.due_date,
        status: 'completed',
        progress_percent: 100,
        notes: task.notes,
      });
      showToast('success', 'تم إغلاق المهمة بنسبة إنجاز 100%');
      await loadTasks();
    } catch (err) {
      showToast(
        'error',
        'تعذر تحديث المهمة',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleDeleteConfirm() {
    setDeleting(true);
    try {
      if (deleteMeetingTarget) {
        await pvtApi.softDeleteMeeting(deleteMeetingTarget.id);
        setDeleteMeetingTarget(null);
        showToast('success', 'تم نقل الاجتماع إلى سلة المحذوفات');
        await loadMeetings();
      } else if (deleteTaskTarget) {
        await pvtApi.softDeleteTask(deleteTaskTarget.id);
        setDeleteTaskTarget(null);
        showToast('success', 'تم نقل المهمة إلى سلة المحذوفات');
        await loadTasks();
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر الحذف',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  const meetingColumns: DataTableColumn<MeetingRecord>[] = [
    {
      key: 'meeting_datetime',
      header: 'الموعد والمكان',
      render: (row) => (
        <div className="text-xs">
          <p className="font-bold text-[#0B1F3A] tabular-nums dark:text-[#C89B3C]">
            {formatIraqiDateTime(row.meeting_datetime)}
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            {row.location || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'عنوان الاجتماع والمنظم',
      render: (row) => (
        <div className="max-w-sm">
          <p className="truncate font-semibold text-slate-900 dark:text-white">
            {row.title}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            المنظم: {row.organizer || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'decisions',
      header: 'القرارات والمرفقات',
      render: (row) => (
        <div className="max-w-xs text-xs">
          <p className="truncate text-slate-700 dark:text-slate-300">
            {row.decisions || row.agenda || '—'}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            مرفقات: {row.attachments_count ?? 0}
          </p>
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
            onClick={() => setMeetingDetailId(row.id)}
            aria-label={`عرض محضر ${row.title}`}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>المحضر</span>
          </button>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEditMeeting(row)}
              aria-label={`تعديل ${row.title}`}
              className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteMeetingTarget(row)}
              aria-label={`حذف ${row.title}`}
              className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  const taskColumns: DataTableColumn<TaskRecord>[] = [
    {
      key: 'title',
      header: 'المهمة والتكليف',
      render: (row) => (
        <div className="max-w-sm">
          <p className="truncate font-semibold text-slate-900 dark:text-white">
            {row.title}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            المكلف:{' '}
            {row.assigned_to_type === 'employee'
              ? row.assigned_employee_name || 'موظف'
              : row.assigned_group_name || 'فريق العمل'}
          </p>
        </div>
      ),
    },
    {
      key: 'due_date',
      header: 'الأولوية والاستحقاق',
      render: (row) => (
        <div className="text-xs space-y-1">
          <span
            className={`inline-block rounded px-2 py-0.5 font-semibold ${
              row.priority === 'urgent'
                ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                : row.priority === 'high'
                  ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {TASK_PRIORITY_LABELS[row.priority]}
          </span>
          <p
            className={`tabular-nums ${
              row.is_overdue
                ? 'flex items-center gap-1 font-bold text-red-600 dark:text-red-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {row.is_overdue ? <AlertTriangle className="h-3 w-3" /> : null}
            <span>استحقاق: {formatIraqiDate(row.due_date)}</span>
          </p>
        </div>
      ),
    },
    {
      key: 'progress_percent',
      header: 'الحالة ونسبة الإنجاز',
      render: (row) => (
        <div className="w-40 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {TASK_STATUS_LABELS[row.status]}
            </span>
            <span className="font-bold text-[#0B1F3A] tabular-nums dark:text-[#C89B3C]">
              {row.progress_percent}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full rounded-full ${
                row.status === 'completed'
                  ? 'bg-emerald-600'
                  : row.is_overdue
                    ? 'bg-red-600'
                    : 'bg-[#0B1F3A] dark:bg-[#C89B3C]'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, row.progress_percent))}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'الإجراءات',
      align: 'left',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {canUpdate && row.status !== 'completed' ? (
            <button
              type="button"
              onClick={() => void handleQuickCompleteTask(row)}
              aria-label={`إكمال ${row.title}`}
              className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              إنجاز 100%
            </button>
          ) : null}
          {canUpdate ? (
            <button
              type="button"
              onClick={() => openEditTask(row)}
              aria-label={`تعديل ${row.title}`}
              className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTaskTarget(row)}
              aria-label={`حذف ${row.title}`}
              className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Sub-navigation Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('meetings')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === 'meetings'
                ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <CalendarDays className="h-4 w-4" />
            <span>الاجتماعات والمحاضر ({mTotal})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tasks')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === 'tasks'
                ? 'bg-[#0B1F3A] text-white dark:bg-[#C89B3C] dark:text-[#08111E]'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <CheckSquare className="h-4 w-4" />
            <span>المهام والمتابعة ({tTotal})</span>
          </button>
        </div>
      </div>

      {activeTab === 'meetings' ? (
        <DataTable
          columns={meetingColumns}
          data={meetings}
          rowKey={(row) => row.id}
          loading={mLoading}
          error={mError}
          onRetry={() => void loadMeetings()}
          searchValue={mSearch}
          onSearchChange={(val) => {
            setMSearch(val);
            setMPage(1);
          }}
          searchPlaceholder="بحث في عنوان الاجتماع، المشاركين، أو القرارات..."
          page={mPage}
          pageSize={mPageSize}
          total={mTotal}
          onPageChange={setMPage}
          onPageSizeChange={(size) => {
            setMPageSize(size);
            setMPage(1);
          }}
          actions={
            canCreate ? (
              <button
                type="button"
                onClick={openCreateMeeting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#13325b] dark:bg-[#C89B3C] dark:text-[#08111E]"
              >
                <Plus className="h-4 w-4" />
                <span>توثيق اجتماع</span>
              </button>
            ) : null
          }
          emptyTitle="لا توجد اجتماعات موثقة"
          emptyDescription="أضف اجتماعات الشعبة مع جدول الأعمال، المحضر، القرارات، والمرفقات."
        />
      ) : (
        <DataTable
          columns={taskColumns}
          data={tasks}
          rowKey={(row) => row.id}
          loading={tLoading}
          error={tError}
          onRetry={() => void loadTasks()}
          searchValue={tSearch}
          onSearchChange={(val) => {
            setTSearch(val);
            setTPage(1);
          }}
          searchPlaceholder="بحث في عنوان المهمة أو الجهة المكلفة..."
          page={tPage}
          pageSize={tPageSize}
          total={tTotal}
          onPageChange={setTPage}
          onPageSizeChange={(size) => {
            setTPageSize(size);
            setTPage(1);
          }}
          filters={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={tStatusFilter}
                onChange={(e) => {
                  setTStatusFilter(e.target.value as TaskStatus | 'all');
                  setTPage(1);
                }}
                aria-label="تصفية حالة المهمة"
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="all">كل الحالات</option>
                {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {TASK_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
              <select
                value={tPriorityFilter}
                onChange={(e) => {
                  setTPriorityFilter(e.target.value as TaskPriority | 'all');
                  setTPage(1);
                }}
                aria-label="تصفية أولوية المهمة"
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="all">كل الأولويات</option>
                {(Object.keys(TASK_PRIORITY_LABELS) as TaskPriority[]).map(
                  (p) => (
                    <option key={p} value={p}>
                      {TASK_PRIORITY_LABELS[p]}
                    </option>
                  )
                )}
              </select>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                <input
                  type="checkbox"
                  checked={tOverdueOnly}
                  onChange={(e) => {
                    setTOverdueOnly(e.target.checked);
                    setTPage(1);
                  }}
                />
                <span>المتأخرة فقط</span>
              </label>
            </div>
          }
          actions={
            canCreate ? (
              <button
                type="button"
                onClick={openCreateTask}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#13325b] dark:bg-[#C89B3C] dark:text-[#08111E]"
              >
                <Plus className="h-4 w-4" />
                <span>إسناد مهمة جديدة</span>
              </button>
            ) : null
          }
          emptyTitle="لا توجد مهام مسجلة"
          emptyDescription="أضف المهام المسندة للموظفين أو فرق العمل وتابع نسب الإنجاز وتواريخ الاستحقاق."
        />
      )}

      {/* Meeting Create/Edit Modal */}
      <Modal
        open={meetingFormOpen}
        onClose={() => setMeetingFormOpen(false)}
        title={editingMeeting ? 'تعديل بيانات الاجتماع' : 'توثيق اجتماع جديد'}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={(e) => void handleSaveMeeting(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">
                عنوان الاجتماع *
              </label>
              <input
                type="text"
                required
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                التاريخ والوقت *
              </label>
              <input
                type="datetime-local"
                required
                value={mDatetime}
                onChange={(e) => setMDatetime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">
                مكان الانعقاد
              </label>
              <input
                type="text"
                value={mLocation}
                onChange={(e) => setMLocation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                الجهة المنظمة / رئيس الاجتماع
              </label>
              <input
                type="text"
                value={mOrganizer}
                onChange={(e) => setMOrganizer(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              المشاركون والحضور
            </label>
            <textarea
              rows={2}
              value={mParticipants}
              onChange={(e) => setMParticipants(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              جدول الأعمال
            </label>
            <textarea
              rows={2}
              value={mAgenda}
              onChange={(e) => setMAgenda(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              محضر الاجتماع والمناقشات
            </label>
            <textarea
              rows={3}
              value={mMinutes}
              onChange={(e) => setMMinutes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              القرارات والتوصيات
            </label>
            <textarea
              rows={2}
              value={mDecisions}
              onChange={(e) => setMDecisions(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setMeetingFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingMeeting}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {savingMeeting ? 'جاري الحفظ...' : 'حفظ الاجتماع'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Task Create/Edit Modal */}
      <Modal
        open={taskFormOpen}
        onClose={() => setTaskFormOpen(false)}
        title={editingTask ? 'تعديل المهمة ونسبة الإنجاز' : 'إسناد مهمة جديدة'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSaveTask(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">
              عنوان المهمة *
            </label>
            <input
              type="text"
              required
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              تفاصيل ووصف المهمة
            </label>
            <textarea
              rows={2}
              value={tDesc}
              onChange={(e) => setTDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">
                نوع التكليف
              </label>
              <select
                value={tAssignedType}
                onChange={(e) =>
                  setTAssignedType(e.target.value as TaskAssignedToType)
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="employee">
                  {TASK_ASSIGNED_TO_LABELS.employee}
                </option>
                <option value="group">{TASK_ASSIGNED_TO_LABELS.group}</option>
              </select>
            </div>
            <div>
              {tAssignedType === 'employee' ? (
                <>
                  <label className="mb-1 block text-xs font-semibold">
                    الموظف المكلف
                  </label>
                  <select
                    value={tAssignedEmpId}
                    onChange={(e) => setTAssignedEmpId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="">اختر الموظف...</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name} ({emp.employee_code})
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <>
                  <label className="mb-1 block text-xs font-semibold">
                    اسم الشعبة أو فريق العمل *
                  </label>
                  <input
                    type="text"
                    required
                    value={tAssignedGroup}
                    onChange={(e) => setTAssignedGroup(e.target.value)}
                    placeholder="مثال: فريق فحوصات PVT / وحدة الصيانة"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold">الأولوية</label>
              <select
                value={tPriority}
                onChange={(e) => setTPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {(Object.keys(TASK_PRIORITY_LABELS) as TaskPriority[]).map(
                  (p) => (
                    <option key={p} value={p}>
                      {TASK_PRIORITY_LABELS[p]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                تاريخ البدء
              </label>
              <input
                type="date"
                value={tStartDate}
                onChange={(e) => setTStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                تاريخ الاستحقاق *
              </label>
              <input
                type="date"
                required
                value={tDueDate}
                onChange={(e) => setTDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">الحالة</label>
              <select
                value={tStatus}
                onChange={(e) => {
                  const next = e.target.value as TaskStatus;
                  setTStatus(next);
                  if (next === 'completed') setTProgress(100);
                }}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {TASK_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-semibold">
              <label>نسبة الإنجاز الحالية</label>
              <span className="tabular-nums text-[#0B1F3A] dark:text-[#C89B3C]">
                {tProgress}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={tProgress}
              onChange={(e) => setTProgress(Number(e.target.value))}
              className="w-full accent-[#0B1F3A] dark:accent-[#C89B3C]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">ملاحظات</label>
            <input
              type="text"
              value={tNotes}
              onChange={(e) => setTNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTaskFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingTask}
              className="rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              {savingTask ? 'جاري الحفظ...' : 'حفظ المهمة'}
            </button>
          </div>
        </form>
      </Modal>

      <MeetingDetailModal
        open={meetingDetailId !== null}
        onClose={() => setMeetingDetailId(null)}
        meetingId={meetingDetailId}
        session={session}
        bootStatus={bootStatus}
        onUpdated={loadMeetings}
      />

      <ConfirmDialog
        open={Boolean(deleteMeetingTarget || deleteTaskTarget)}
        onClose={() => {
          setDeleteMeetingTarget(null);
          setDeleteTaskTarget(null);
        }}
        onConfirm={() => void handleDeleteConfirm()}
        title="نقل إلى سلة المحذوفات"
        message={
          deleteMeetingTarget
            ? `هل تريد نقل الاجتماع (${deleteMeetingTarget.title}) إلى سلة المحذوفات؟`
            : `هل تريد نقل المهمة (${deleteTaskTarget?.title ?? ''}) إلى سلة المحذوفات؟`
        }
        confirmLabel="نقل للسلة"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
