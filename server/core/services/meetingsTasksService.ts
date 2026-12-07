import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SqliteDb } from '../db/connection.ts';
import type { DataPaths } from '../paths.ts';
import {
  normalizeBoundedInteger,
  resolveConfinedPath,
  validateLabAttachmentUpload,
  validateNonEmptyText,
} from '../security.ts';
import {
  AppServiceError,
  type MeetingAttachmentRecord,
  type MeetingRecord,
  type PaginatedResult,
  type TaskAssignedToType,
  type TaskPriority,
  type TaskRecord,
  type TaskStatus,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

const VALID_PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
const VALID_TASK_STATUSES: TaskStatus[] = ['pending', 'in_progress', 'completed', 'cancelled'];
const VALID_ASSIGNED_TYPES: TaskAssignedToType[] = ['employee', 'group'];

function isTaskOverdue(dueDate: string, status: TaskStatus): boolean {
  if (!dueDate || status === 'completed' || status === 'cancelled') return false;
  const today = new Date().toISOString().slice(0, 10);
  return dueDate.slice(0, 10) < today;
}

/* ==================== MEETINGS ==================== */

export function listMeetings(
  db: SqliteDb,
  token: string | undefined,
  params: { search?: string; page?: number; pageSize?: number } = {}
): PaginatedResult<MeetingRecord> {
  assertPermission(db, token, 'meetings_tasks.view');
  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 15, 5, 100);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['m.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(
      `(m.title LIKE ? OR m.location LIKE ? OR m.organizer LIKE ? OR m.participants LIKE ? OR m.decisions LIKE ?)`
    );
    bind.push(p, p, p, p, p);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM meetings m ${whereSql}`)
    .get(...bind) as { total: number };

  const items = db
    .prepare(
      `
      SELECT
        m.*,
        (SELECT COUNT(*) FROM meeting_attachments ma WHERE ma.meeting_id = m.id) AS attachments_count
      FROM meetings m
      ${whereSql}
      ORDER BY m.meeting_datetime DESC, m.id DESC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as MeetingRecord[];

  return { items, total: totalRow.total, page, pageSize };
}

export function getMeetingDetail(
  db: SqliteDb,
  token: string | undefined,
  id: number
): { meeting: MeetingRecord; attachments: MeetingAttachmentRecord[] } {
  assertPermission(db, token, 'meetings_tasks.view');
  const meeting = db
    .prepare(
      `
      SELECT
        m.*,
        (SELECT COUNT(*) FROM meeting_attachments ma WHERE ma.meeting_id = m.id) AS attachments_count
      FROM meetings m
      WHERE m.id = ? AND m.deleted_at IS NULL
    `
    )
    .get(id) as MeetingRecord | undefined;

  if (!meeting) {
    throw new AppServiceError('الاجتماع غير موجود.', 404, 'MEETING_NOT_FOUND');
  }

  const attachments = db
    .prepare(
      `
      SELECT ma.*, u.full_name AS uploaded_by_name
      FROM meeting_attachments ma
      LEFT JOIN users u ON u.id = ma.uploaded_by
      WHERE ma.meeting_id = ?
      ORDER BY ma.id DESC
    `
    )
    .all(id) as MeetingAttachmentRecord[];

  return { meeting, attachments };
}

export function createMeeting(
  db: SqliteDb,
  token: string | undefined,
  input: {
    title: string;
    meeting_datetime: string;
    location?: string;
    organizer?: string;
    participants?: string;
    agenda?: string;
    minutes?: string;
    decisions?: string;
  }
): MeetingRecord {
  const ctx = assertPermission(db, token, 'meetings_tasks.create');
  const title = validateNonEmptyText(input.title, 'عنوان الاجتماع', 3, 200);
  const dt = validateNonEmptyText(input.meeting_datetime, 'تاريخ ووقت الاجتماع', 8, 40);
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO meetings (
          title, meeting_datetime, location, organizer, participants,
          agenda, minutes, decisions, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        title,
        dt,
        (input.location ?? '').trim().slice(0, 160),
        (input.organizer ?? '').trim().slice(0, 140),
        (input.participants ?? '').trim().slice(0, 1000),
        (input.agenda ?? '').trim().slice(0, 2000),
        (input.minutes ?? '').trim().slice(0, 4000),
        (input.decisions ?? '').trim().slice(0, 3000),
        ctx.user.id,
        now,
        now
      );

    const newId = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'MEETING_CREATED',
      targetType: 'meeting',
      targetId: String(newId),
      details: { title, meeting_datetime: dt },
    });
    return newId;
  })();

  return getMeetingDetail(db, token, insertedId).meeting;
}

export function updateMeeting(
  db: SqliteDb,
  token: string | undefined,
  id: number,
  input: {
    title: string;
    meeting_datetime: string;
    location?: string;
    organizer?: string;
    participants?: string;
    agenda?: string;
    minutes?: string;
    decisions?: string;
  }
): MeetingRecord {
  const ctx = assertPermission(db, token, 'meetings_tasks.update');
  const existing = db
    .prepare(`SELECT id FROM meetings WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as { id: number } | undefined;
  if (!existing) {
    throw new AppServiceError('الاجتماع غير موجود.', 404, 'MEETING_NOT_FOUND');
  }

  const title = validateNonEmptyText(input.title, 'عنوان الاجتماع', 3, 200);
  const dt = validateNonEmptyText(input.meeting_datetime, 'تاريخ ووقت الاجتماع', 8, 40);
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `
      UPDATE meetings SET
        title = ?, meeting_datetime = ?, location = ?, organizer = ?,
        participants = ?, agenda = ?, minutes = ?, decisions = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      title,
      dt,
      (input.location ?? '').trim().slice(0, 160),
      (input.organizer ?? '').trim().slice(0, 140),
      (input.participants ?? '').trim().slice(0, 1000),
      (input.agenda ?? '').trim().slice(0, 2000),
      (input.minutes ?? '').trim().slice(0, 4000),
      (input.decisions ?? '').trim().slice(0, 3000),
      now,
      id
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'MEETING_UPDATED',
      targetType: 'meeting',
      targetId: String(id),
      details: { title },
    });
  })();

  return getMeetingDetail(db, token, id).meeting;
}

export function softDeleteMeeting(
  db: SqliteDb,
  token: string | undefined,
  id: number
): void {
  const ctx = assertPermission(db, token, 'meetings_tasks.delete');
  const existing = db
    .prepare(`SELECT id, title FROM meetings WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as { id: number; title: string } | undefined;
  if (!existing) {
    throw new AppServiceError('الاجتماع غير موجود.', 404, 'MEETING_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE meetings SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(now, now, id);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'MEETING_SOFT_DELETED',
      targetType: 'meeting',
      targetId: String(id),
      details: { title: existing.title },
    });
  })();
}

export function uploadMeetingAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: {
    meeting_id: number;
    filename: string;
    mimeType: string;
    base64: string;
  }
): MeetingAttachmentRecord {
  const ctx = assertPermission(db, token, 'meetings_tasks.update');
  const meeting = db
    .prepare(`SELECT id FROM meetings WHERE id = ? AND deleted_at IS NULL`)
    .get(input.meeting_id) as { id: number } | undefined;
  if (!meeting) {
    throw new AppServiceError('الاجتماع غير موجود.', 404, 'MEETING_NOT_FOUND');
  }

  const validated = validateLabAttachmentUpload(input.filename, input.mimeType, input.base64);
  const storedName = `mtg_${input.meeting_id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${validated.extension}`;
  const destPath = resolveConfinedPath(paths.meetingsFilesDir, storedName);

  fs.writeFileSync(destPath, validated.buffer);
  const now = new Date().toISOString();

  const attId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO meeting_attachments (
          meeting_id, original_filename, stored_filename, mime_type, size_bytes, uploaded_by, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        input.meeting_id,
        validated.safeOriginalName,
        storedName,
        validated.mimeType,
        validated.buffer.length,
        ctx.user.id,
        now
      );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'MEETING_ATTACHMENT_UPLOADED',
      targetType: 'meeting',
      targetId: String(input.meeting_id),
      details: { filename: validated.safeOriginalName },
    });

    return Number(res.lastInsertRowid);
  })();

  return db
    .prepare(
      `
      SELECT ma.*, u.full_name AS uploaded_by_name
      FROM meeting_attachments ma
      LEFT JOIN users u ON u.id = ma.uploaded_by
      WHERE ma.id = ?
    `
    )
    .get(attId) as MeetingAttachmentRecord;
}

export function readMeetingAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): { filename: string; mimeType: string; base64: string } {
  assertPermission(db, token, 'meetings_tasks.view');
  const row = db
    .prepare(
      `
      SELECT ma.*
      FROM meeting_attachments ma
      JOIN meetings m ON m.id = ma.meeting_id
      WHERE ma.id = ? AND m.deleted_at IS NULL
    `
    )
    .get(attachmentId) as MeetingAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }
  const filePath = resolveConfinedPath(paths.meetingsFilesDir, path.basename(row.stored_filename));
  if (!fs.existsSync(filePath)) {
    throw new AppServiceError('ملف المرفق غير موجود.', 404, 'FILE_MISSING');
  }
  const buf = fs.readFileSync(filePath);
  return {
    filename: row.original_filename,
    mimeType: row.mime_type,
    base64: buf.toString('base64'),
  };
}

export function deleteMeetingAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): void {
  const ctx = assertPermission(db, token, 'meetings_tasks.update');
  const row = db
    .prepare(
      `
      SELECT ma.*
      FROM meeting_attachments ma
      JOIN meetings m ON m.id = ma.meeting_id
      WHERE ma.id = ? AND m.deleted_at IS NULL
    `
    )
    .get(attachmentId) as MeetingAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }
  const filePath = resolveConfinedPath(paths.meetingsFilesDir, path.basename(row.stored_filename));

  db.transaction(() => {
    db.prepare(`DELETE FROM meeting_attachments WHERE id = ?`).run(attachmentId);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'MEETING_ATTACHMENT_DELETED',
      targetType: 'meeting',
      targetId: String(row.meeting_id),
      details: { filename: row.original_filename },
    });
  })();

  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // ignore
    }
  }
}

/* ==================== TASKS ==================== */

export function listTasks(
  db: SqliteDb,
  token: string | undefined,
  params: {
    search?: string;
    status?: TaskStatus | 'all';
    priority?: TaskPriority | 'all';
    overdueOnly?: boolean;
    page?: number;
    pageSize?: number;
  } = {}
): PaginatedResult<TaskRecord> {
  assertPermission(db, token, 'meetings_tasks.view');
  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 15, 5, 100);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['t.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.status && params.status !== 'all') {
    where.push('t.status = ?');
    bind.push(params.status);
  }
  if (params.priority && params.priority !== 'all') {
    where.push('t.priority = ?');
    bind.push(params.priority);
  }
  if (params.overdueOnly) {
    const today = new Date().toISOString().slice(0, 10);
    where.push(
      `t.due_date != '' AND substr(t.due_date, 1, 10) < ? AND t.status NOT IN ('completed', 'cancelled')`
    );
    bind.push(today);
  }
  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(`(t.title LIKE ? OR t.description LIKE ? OR t.assigned_group_name LIKE ? OR e.full_name LIKE ?)`);
    bind.push(p, p, p, p);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS total FROM tasks t LEFT JOIN employees e ON e.id = t.assigned_employee_id ${whereSql}`
    )
    .get(...bind) as { total: number };

  const rows = db
    .prepare(
      `
      SELECT
        t.*,
        e.full_name AS assigned_employee_name
      FROM tasks t
      LEFT JOIN employees e ON e.id = t.assigned_employee_id AND e.deleted_at IS NULL
      ${whereSql}
      ORDER BY
        CASE t.status WHEN 'completed' THEN 2 WHEN 'cancelled' THEN 3 ELSE 1 END ASC,
        t.due_date ASC,
        t.id DESC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as Array<Omit<TaskRecord, 'is_overdue'>>;

  const items: TaskRecord[] = rows.map((r) => ({
    ...r,
    is_overdue: isTaskOverdue(r.due_date, r.status),
  }));

  return { items, total: totalRow.total, page, pageSize };
}

export function createTask(
  db: SqliteDb,
  token: string | undefined,
  input: {
    title: string;
    description?: string;
    assigned_to_type: TaskAssignedToType;
    assigned_employee_id?: number | null;
    assigned_group_name?: string;
    priority?: TaskPriority;
    start_date?: string;
    due_date: string;
    status?: TaskStatus;
    progress_percent?: number;
    notes?: string;
  }
): TaskRecord {
  const ctx = assertPermission(db, token, 'meetings_tasks.create');
  const title = validateNonEmptyText(input.title, 'عنوان المهمة', 3, 200);
  const dueDate = validateNonEmptyText(input.due_date, 'تاريخ الاستحقاق', 8, 30);

  const assignedToType: TaskAssignedToType = VALID_ASSIGNED_TYPES.includes(input.assigned_to_type)
    ? input.assigned_to_type
    : 'employee';
  const priority: TaskPriority = VALID_PRIORITIES.includes(input.priority as TaskPriority)
    ? (input.priority as TaskPriority)
    : 'medium';
  const status: TaskStatus = VALID_TASK_STATUSES.includes(input.status as TaskStatus)
    ? (input.status as TaskStatus)
    : 'pending';

  let progress = Math.max(0, Math.min(100, Math.round(Number(input.progress_percent ?? 0))));
  if (status === 'completed') progress = 100;

  if (assignedToType === 'employee') {
    const empId = Math.floor(Number(input.assigned_employee_id));
    if (!Number.isFinite(empId) || empId <= 0) {
      throw new AppServiceError('يرجى تحديد الموظف المكلف بالمهمة.', 400, 'EMPLOYEE_REQUIRED');
    }
    const empRow = db
      .prepare(`SELECT id FROM employees WHERE id = ? AND deleted_at IS NULL`)
      .get(empId) as { id: number } | undefined;
    if (!empRow) {
      throw new AppServiceError('الموظف المكلف بالمهمة غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
    }
  }
  if (assignedToType === 'group' && !(input.assigned_group_name ?? '').trim()) {
    throw new AppServiceError('يرجى تحديد القسم أو فريق العمل المكلف.', 400, 'GROUP_REQUIRED');
  }

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO tasks (
          title, description, assigned_to_type, assigned_employee_id, assigned_group_name,
          priority, start_date, due_date, status, progress_percent, notes,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        title,
        (input.description ?? '').trim().slice(0, 2000),
        assignedToType,
        assignedToType === 'employee' ? input.assigned_employee_id ?? null : null,
        assignedToType === 'group' ? (input.assigned_group_name ?? '').trim().slice(0, 140) : '',
        priority,
        (input.start_date ?? '').trim() || now.slice(0, 10),
        dueDate,
        status,
        progress,
        (input.notes ?? '').trim().slice(0, 2000),
        ctx.user.id,
        now,
        now
      );

    const newId = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'TASK_CREATED',
      targetType: 'task',
      targetId: String(newId),
      details: { title, due_date: dueDate, priority },
    });
    return newId;
  })();

  const row = db
    .prepare(
      `
      SELECT t.*, e.full_name AS assigned_employee_name
      FROM tasks t
      LEFT JOIN employees e ON e.id = t.assigned_employee_id
      WHERE t.id = ?
    `
    )
    .get(insertedId) as Omit<TaskRecord, 'is_overdue'>;

  return { ...row, is_overdue: isTaskOverdue(row.due_date, row.status) };
}

export function updateTask(
  db: SqliteDb,
  token: string | undefined,
  id: number,
  input: {
    title: string;
    description?: string;
    assigned_to_type: TaskAssignedToType;
    assigned_employee_id?: number | null;
    assigned_group_name?: string;
    priority: TaskPriority;
    start_date?: string;
    due_date: string;
    status: TaskStatus;
    progress_percent: number;
    notes?: string;
  }
): TaskRecord {
  const ctx = assertPermission(db, token, 'meetings_tasks.update');
  const existing = db
    .prepare(`SELECT id FROM tasks WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as { id: number } | undefined;
  if (!existing) {
    throw new AppServiceError('المهمة غير موجودة.', 404, 'TASK_NOT_FOUND');
  }

  const title = validateNonEmptyText(input.title, 'عنوان المهمة', 3, 200);
  const dueDate = validateNonEmptyText(input.due_date, 'تاريخ الاستحقاق', 8, 30);

  if (!VALID_ASSIGNED_TYPES.includes(input.assigned_to_type)) {
    throw new AppServiceError('نوع التكليف غير صالح.', 400, 'INVALID_ASSIGN_TYPE');
  }
  if (!VALID_PRIORITIES.includes(input.priority)) {
    throw new AppServiceError('أولوية المهمة غير صالحة.', 400, 'INVALID_PRIORITY');
  }
  if (!VALID_TASK_STATUSES.includes(input.status)) {
    throw new AppServiceError('حالة المهمة غير صالحة.', 400, 'INVALID_STATUS');
  }
  if (input.assigned_to_type === 'employee') {
    const empId = Math.floor(Number(input.assigned_employee_id));
    if (!Number.isFinite(empId) || empId <= 0) {
      throw new AppServiceError('يرجى تحديد الموظف المكلف بالمهمة.', 400, 'EMPLOYEE_REQUIRED');
    }
    const empRow = db
      .prepare(`SELECT id FROM employees WHERE id = ? AND deleted_at IS NULL`)
      .get(empId) as { id: number } | undefined;
    if (!empRow) {
      throw new AppServiceError('الموظف المكلف بالمهمة غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
    }
  }
  if (input.assigned_to_type === 'group' && !(input.assigned_group_name ?? '').trim()) {
    throw new AppServiceError('يرجى تحديد القسم أو فريق العمل المكلف.', 400, 'GROUP_REQUIRED');
  }

  let progress = Math.max(0, Math.min(100, Math.round(Number(input.progress_percent))));
  if (input.status === 'completed') progress = 100;
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `
      UPDATE tasks SET
        title = ?, description = ?, assigned_to_type = ?,
        assigned_employee_id = ?, assigned_group_name = ?,
        priority = ?, start_date = ?, due_date = ?,
        status = ?, progress_percent = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      title,
      (input.description ?? '').trim().slice(0, 2000),
      input.assigned_to_type,
      input.assigned_to_type === 'employee' ? input.assigned_employee_id ?? null : null,
      input.assigned_to_type === 'group' ? (input.assigned_group_name ?? '').trim().slice(0, 140) : '',
      input.priority,
      (input.start_date ?? '').trim(),
      dueDate,
      input.status,
      progress,
      (input.notes ?? '').trim().slice(0, 2000),
      now,
      id
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'TASK_UPDATED',
      targetType: 'task',
      targetId: String(id),
      details: { title, status: input.status, progress_percent: progress },
    });
  })();

  const row = db
    .prepare(
      `
      SELECT t.*, e.full_name AS assigned_employee_name
      FROM tasks t
      LEFT JOIN employees e ON e.id = t.assigned_employee_id
      WHERE t.id = ?
    `
    )
    .get(id) as Omit<TaskRecord, 'is_overdue'>;

  return { ...row, is_overdue: isTaskOverdue(row.due_date, row.status) };
}

export function softDeleteTask(
  db: SqliteDb,
  token: string | undefined,
  id: number
): void {
  const ctx = assertPermission(db, token, 'meetings_tasks.delete');
  const existing = db
    .prepare(`SELECT id, title FROM tasks WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as { id: number; title: string } | undefined;
  if (!existing) {
    throw new AppServiceError('المهمة غير موجودة.', 404, 'TASK_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(now, now, id);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'TASK_SOFT_DELETED',
      targetType: 'task',
      targetId: String(id),
      details: { title: existing.title },
    });
  })();
}

export function getMeetingsTasksAlertsSummary(db: SqliteDb): {
  upcomingMeetingsCount: number;
  openTasksCount: number;
  overdueTasksCount: number;
  overdueTaskTitles: string[];
} {
  const today = new Date().toISOString().slice(0, 10);
  const meetingsRow = db
    .prepare(
      `SELECT COUNT(*) AS total FROM meetings WHERE deleted_at IS NULL AND substr(meeting_datetime, 1, 10) >= ?`
    )
    .get(today) as { total: number };

  const openTasksRow = db
    .prepare(
      `SELECT COUNT(*) AS total FROM tasks WHERE deleted_at IS NULL AND status NOT IN ('completed', 'cancelled')`
    )
    .get() as { total: number };

  const overdueRows = db
    .prepare(
      `
      SELECT title
      FROM tasks
      WHERE deleted_at IS NULL
        AND status NOT IN ('completed', 'cancelled')
        AND due_date != ''
        AND substr(due_date, 1, 10) < ?
      ORDER BY due_date ASC
    `
    )
    .all(today) as Array<{ title: string }>;

  return {
    upcomingMeetingsCount: meetingsRow.total,
    openTasksCount: openTasksRow.total,
    overdueTasksCount: overdueRows.length,
    overdueTaskTitles: overdueRows.map((r) => r.title),
  };
}
