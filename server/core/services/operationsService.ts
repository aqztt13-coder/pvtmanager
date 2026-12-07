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
  type DailyOperationAttachmentRecord,
  type DailyOperationRecord,
  type OperationStatus,
  type PaginatedResult,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

const VALID_STATUSES: OperationStatus[] = [
  'completed',
  'in_progress',
  'pending',
  'cancelled',
];

export interface OperationsQueryParams {
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  employeeId?: number | 'all';
  operationTypeCode?: string | 'all';
  status?: OperationStatus | 'all';
  page?: number;
  pageSize?: number;
}

export function listDailyOperations(
  db: SqliteDb,
  token: string | undefined,
  params: OperationsQueryParams = {}
): PaginatedResult<DailyOperationRecord> {
  assertPermission(db, token, 'operations.view');

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 15, 5, 100);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['o.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.dateFrom && params.dateFrom.trim() !== '') {
    where.push('o.operation_date >= ?');
    bind.push(params.dateFrom.trim());
  }
  if (params.dateTo && params.dateTo.trim() !== '') {
    where.push('o.operation_date <= ?');
    bind.push(params.dateTo.trim());
  }
  if (params.employeeId && params.employeeId !== 'all') {
    where.push('o.responsible_employee_id = ?');
    bind.push(Number(params.employeeId));
  }
  if (params.operationTypeCode && params.operationTypeCode !== 'all') {
    where.push('o.operation_type_code = ?');
    bind.push(params.operationTypeCode);
  }
  if (params.status && params.status !== 'all') {
    where.push('o.status = ?');
    bind.push(params.status);
  }
  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(
      `(o.work_description LIKE ? OR o.operation_type_label LIKE ? OR o.responsible_employee_name LIKE ? OR o.section LIKE ? OR o.notes LIKE ?)`
    );
    bind.push(p, p, p, p, p);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM daily_operations o ${whereSql}`)
    .get(...bind) as { total: number };

  const items = db
    .prepare(
      `
      SELECT
        o.*,
        (SELECT COUNT(*) FROM daily_operation_attachments oa WHERE oa.operation_id = o.id) AS attachments_count
      FROM daily_operations o
      ${whereSql}
      ORDER BY o.operation_date DESC, o.id DESC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as DailyOperationRecord[];

  return { items, total: totalRow.total, page, pageSize };
}

export function getDailyOperationDetail(
  db: SqliteDb,
  token: string | undefined,
  id: number
): {
  operation: DailyOperationRecord;
  attachments: DailyOperationAttachmentRecord[];
} {
  assertPermission(db, token, 'operations.view');
  const operation = db
    .prepare(
      `
      SELECT
        o.*,
        (SELECT COUNT(*) FROM daily_operation_attachments oa WHERE oa.operation_id = o.id) AS attachments_count
      FROM daily_operations o
      WHERE o.id = ? AND o.deleted_at IS NULL
    `
    )
    .get(id) as DailyOperationRecord | undefined;

  if (!operation) {
    throw new AppServiceError('سجل العملية اليومية غير موجود.', 404, 'OPERATION_NOT_FOUND');
  }

  const attachments = db
    .prepare(
      `
      SELECT oa.*, u.full_name AS uploaded_by_name
      FROM daily_operation_attachments oa
      LEFT JOIN users u ON u.id = oa.uploaded_by
      WHERE oa.operation_id = ?
      ORDER BY oa.id DESC
    `
    )
    .all(id) as DailyOperationAttachmentRecord[];

  return { operation, attachments };
}

function resolveOperationTypeLabel(
  db: SqliteDb,
  code: string,
  fallbackLabel?: string
): string {
  const row = db
    .prepare(
      `SELECT label_ar FROM lookup_values WHERE category = 'operation_types' AND code = ? AND deleted_at IS NULL`
    )
    .get(code) as { label_ar: string } | undefined;
  return row?.label_ar || (fallbackLabel ?? '').trim() || code;
}

function resolveEmployeeSnapshot(
  db: SqliteDb,
  employeeId: number | null | undefined,
  fallbackName?: string
): { employeeId: number | null; employeeName: string; section: string } {
  if (employeeId) {
    const emp = db
      .prepare(`SELECT id, full_name, department FROM employees WHERE id = ? AND deleted_at IS NULL`)
      .get(employeeId) as { id: number; full_name: string; department: string } | undefined;
    if (emp) {
      return { employeeId: emp.id, employeeName: emp.full_name, section: emp.department };
    }
  }
  return {
    employeeId: null,
    employeeName: (fallbackName ?? '').trim().slice(0, 140),
    section: '',
  };
}

export function createDailyOperation(
  db: SqliteDb,
  token: string | undefined,
  input: {
    operation_date: string;
    operation_type_code: string;
    operation_type_label?: string;
    work_description: string;
    responsible_employee_id?: number | null;
    responsible_employee_name?: string;
    section?: string;
    execution_time?: string;
    status?: OperationStatus;
    notes?: string;
  }
): DailyOperationRecord {
  const ctx = assertPermission(db, token, 'operations.create');

  const opDate = validateNonEmptyText(input.operation_date, 'تاريخ العملية', 8, 30);
  const typeCode = validateNonEmptyText(input.operation_type_code, 'نوع العملية', 2, 60);
  const workDesc = validateNonEmptyText(input.work_description, 'وصف العمل المنجز', 3, 1000);
  const status: OperationStatus = VALID_STATUSES.includes(input.status as OperationStatus)
    ? (input.status as OperationStatus)
    : 'completed';

  const typeLabel = resolveOperationTypeLabel(db, typeCode, input.operation_type_label);
  const empSnap = resolveEmployeeSnapshot(
    db,
    input.responsible_employee_id,
    input.responsible_employee_name
  );
  const section = (input.section ?? '').trim().slice(0, 120) || empSnap.section;
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO daily_operations (
          operation_date, operation_type_code, operation_type_label, work_description,
          responsible_employee_id, responsible_employee_name, section, execution_time,
          status, notes, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        opDate,
        typeCode,
        typeLabel,
        workDesc,
        empSnap.employeeId,
        empSnap.employeeName,
        section,
        (input.execution_time ?? '').trim().slice(0, 40),
        status,
        (input.notes ?? '').trim().slice(0, 2000),
        ctx.user.id,
        now,
        now
      );

    const newId = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'DAILY_OPERATION_CREATED',
      targetType: 'daily_operation',
      targetId: String(newId),
      details: { operation_date: opDate, type: typeLabel },
    });
    return newId;
  })();

  return getDailyOperationDetail(db, token, insertedId).operation;
}

export function updateDailyOperation(
  db: SqliteDb,
  token: string | undefined,
  id: number,
  input: {
    operation_date: string;
    operation_type_code: string;
    operation_type_label?: string;
    work_description: string;
    responsible_employee_id?: number | null;
    responsible_employee_name?: string;
    section?: string;
    execution_time?: string;
    status: OperationStatus;
    notes?: string;
  }
): DailyOperationRecord {
  const ctx = assertPermission(db, token, 'operations.update');
  const existing = db
    .prepare(`SELECT id FROM daily_operations WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as { id: number } | undefined;
  if (!existing) {
    throw new AppServiceError('سجل العملية اليومية غير موجود.', 404, 'OPERATION_NOT_FOUND');
  }

  const opDate = validateNonEmptyText(input.operation_date, 'تاريخ العملية', 8, 30);
  const typeCode = validateNonEmptyText(input.operation_type_code, 'نوع العملية', 2, 60);
  const workDesc = validateNonEmptyText(input.work_description, 'وصف العمل المنجز', 3, 1000);
  if (!VALID_STATUSES.includes(input.status)) {
    throw new AppServiceError('حالة العملية غير صالحة.', 400, 'INVALID_STATUS');
  }

  const typeLabel = resolveOperationTypeLabel(db, typeCode, input.operation_type_label);
  const empSnap = resolveEmployeeSnapshot(
    db,
    input.responsible_employee_id,
    input.responsible_employee_name
  );
  const section = (input.section ?? '').trim().slice(0, 120) || empSnap.section;
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `
      UPDATE daily_operations SET
        operation_date = ?, operation_type_code = ?, operation_type_label = ?,
        work_description = ?, responsible_employee_id = ?, responsible_employee_name = ?,
        section = ?, execution_time = ?, status = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      opDate,
      typeCode,
      typeLabel,
      workDesc,
      empSnap.employeeId,
      empSnap.employeeName,
      section,
      (input.execution_time ?? '').trim().slice(0, 40),
      input.status,
      (input.notes ?? '').trim().slice(0, 2000),
      now,
      id
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'DAILY_OPERATION_UPDATED',
      targetType: 'daily_operation',
      targetId: String(id),
      details: { operation_date: opDate, status: input.status },
    });
  })();

  return getDailyOperationDetail(db, token, id).operation;
}

export function softDeleteDailyOperation(
  db: SqliteDb,
  token: string | undefined,
  id: number
): void {
  const ctx = assertPermission(db, token, 'operations.delete');
  const existing = db
    .prepare(
      `SELECT id, operation_type_label, operation_date FROM daily_operations WHERE id = ? AND deleted_at IS NULL`
    )
    .get(id) as
    | { id: number; operation_type_label: string; operation_date: string }
    | undefined;
  if (!existing) {
    throw new AppServiceError('سجل العملية اليومية غير موجود.', 404, 'OPERATION_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE daily_operations SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      id
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'DAILY_OPERATION_SOFT_DELETED',
      targetType: 'daily_operation',
      targetId: String(id),
      details: { type: existing.operation_type_label, date: existing.operation_date },
    });
  })();
}

export function uploadOperationAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: {
    operation_id: number;
    filename: string;
    mimeType: string;
    base64: string;
  }
): DailyOperationAttachmentRecord {
  const ctx = assertPermission(db, token, 'operations.update');
  const op = db
    .prepare(`SELECT id FROM daily_operations WHERE id = ? AND deleted_at IS NULL`)
    .get(input.operation_id) as { id: number } | undefined;
  if (!op) {
    throw new AppServiceError('العملية غير موجودة.', 404, 'OPERATION_NOT_FOUND');
  }

  const validated = validateLabAttachmentUpload(input.filename, input.mimeType, input.base64);
  const storedName = `op_${input.operation_id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${validated.extension}`;
  const destPath = resolveConfinedPath(paths.operationsFilesDir, storedName);

  fs.writeFileSync(destPath, validated.buffer);
  const now = new Date().toISOString();

  const attId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO daily_operation_attachments (
          operation_id, original_filename, stored_filename, mime_type, size_bytes, uploaded_by, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        input.operation_id,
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
      action: 'DAILY_OPERATION_ATTACHMENT_UPLOADED',
      targetType: 'daily_operation',
      targetId: String(input.operation_id),
      details: { filename: validated.safeOriginalName },
    });

    return Number(res.lastInsertRowid);
  })();

  return db
    .prepare(
      `
      SELECT oa.*, u.full_name AS uploaded_by_name
      FROM daily_operation_attachments oa
      LEFT JOIN users u ON u.id = oa.uploaded_by
      WHERE oa.id = ?
    `
    )
    .get(attId) as DailyOperationAttachmentRecord;
}

export function readOperationAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): { filename: string; mimeType: string; base64: string } {
  assertPermission(db, token, 'operations.view');
  const row = db
    .prepare(
      `
      SELECT oa.*
      FROM daily_operation_attachments oa
      JOIN daily_operations o ON o.id = oa.operation_id
      WHERE oa.id = ? AND o.deleted_at IS NULL
    `
    )
    .get(attachmentId) as DailyOperationAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }
  const filePath = resolveConfinedPath(paths.operationsFilesDir, path.basename(row.stored_filename));
  if (!fs.existsSync(filePath)) {
    throw new AppServiceError('الملف غير موجود على القرص.', 404, 'FILE_MISSING');
  }
  const buf = fs.readFileSync(filePath);
  return {
    filename: row.original_filename,
    mimeType: row.mime_type,
    base64: buf.toString('base64'),
  };
}

export function deleteOperationAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): void {
  const ctx = assertPermission(db, token, 'operations.update');
  const row = db
    .prepare(
      `
      SELECT oa.*
      FROM daily_operation_attachments oa
      JOIN daily_operations o ON o.id = oa.operation_id
      WHERE oa.id = ? AND o.deleted_at IS NULL
    `
    )
    .get(attachmentId) as DailyOperationAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }
  const filePath = resolveConfinedPath(paths.operationsFilesDir, path.basename(row.stored_filename));

  db.transaction(() => {
    db.prepare(`DELETE FROM daily_operation_attachments WHERE id = ?`).run(attachmentId);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'DAILY_OPERATION_ATTACHMENT_DELETED',
      targetType: 'daily_operation',
      targetId: String(row.operation_id),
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
