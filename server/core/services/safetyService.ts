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
  type PaginatedResult,
  type SafetyAttachmentRecord,
  type SafetyRecord,
  type SafetyRecordType,
  type SafetySeverity,
  type SafetyStatus,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

const VALID_TYPES: SafetyRecordType[] = ['incident', 'inspection', 'procedure', 'drill'];
const VALID_SEVERITIES: SafetySeverity[] = ['low', 'medium', 'high', 'critical'];
const VALID_STATUSES: SafetyStatus[] = ['open', 'in_progress', 'closed'];

export interface SafetyQueryParams {
  search?: string;
  recordType?: SafetyRecordType | 'all';
  severity?: SafetySeverity | 'all';
  status?: SafetyStatus | 'all';
  page?: number;
  pageSize?: number;
}

export function listSafetyRecords(
  db: SqliteDb,
  token: string | undefined,
  params: SafetyQueryParams = {}
): PaginatedResult<SafetyRecord> {
  assertPermission(db, token, 'safety.view');

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 15, 5, 100);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['s.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.recordType && params.recordType !== 'all') {
    where.push('s.record_type = ?');
    bind.push(params.recordType);
  }
  if (params.severity && params.severity !== 'all') {
    where.push('s.severity = ?');
    bind.push(params.severity);
  }
  if (params.status && params.status !== 'all') {
    where.push('s.status = ?');
    bind.push(params.status);
  }
  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(
      `(s.location LIKE ? OR s.description LIKE ? OR s.responsible_person LIKE ? OR s.corrective_actions LIKE ?)`
    );
    bind.push(p, p, p, p);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM safety_records s ${whereSql}`)
    .get(...bind) as { total: number };

  const items = db
    .prepare(
      `
      SELECT
        s.*,
        (SELECT COUNT(*) FROM safety_attachments sa WHERE sa.safety_record_id = s.id) AS attachments_count
      FROM safety_records s
      ${whereSql}
      ORDER BY s.record_date DESC, s.id DESC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as SafetyRecord[];

  return { items, total: totalRow.total, page, pageSize };
}

export function getSafetyRecordDetail(
  db: SqliteDb,
  token: string | undefined,
  id: number
): { record: SafetyRecord; attachments: SafetyAttachmentRecord[] } {
  assertPermission(db, token, 'safety.view');
  const record = db
    .prepare(
      `
      SELECT
        s.*,
        (SELECT COUNT(*) FROM safety_attachments sa WHERE sa.safety_record_id = s.id) AS attachments_count
      FROM safety_records s
      WHERE s.id = ? AND s.deleted_at IS NULL
    `
    )
    .get(id) as SafetyRecord | undefined;

  if (!record) {
    throw new AppServiceError('سجل السلامة غير موجود.', 404, 'SAFETY_RECORD_NOT_FOUND');
  }

  const attachments = db
    .prepare(
      `
      SELECT sa.*, u.full_name AS uploaded_by_name
      FROM safety_attachments sa
      LEFT JOIN users u ON u.id = sa.uploaded_by
      WHERE sa.safety_record_id = ?
      ORDER BY sa.id DESC
    `
    )
    .all(id) as SafetyAttachmentRecord[];

  return { record, attachments };
}

export function createSafetyRecord(
  db: SqliteDb,
  token: string | undefined,
  input: {
    record_type: SafetyRecordType;
    severity?: SafetySeverity;
    record_date: string;
    location?: string;
    description: string;
    responsible_person?: string;
    corrective_actions?: string;
    status?: SafetyStatus;
    notes?: string;
  }
): SafetyRecord {
  const ctx = assertPermission(db, token, 'safety.create');
  if (!VALID_TYPES.includes(input.record_type)) {
    throw new AppServiceError('نوع سجل السلامة غير صالح.', 400, 'INVALID_SAFETY_TYPE');
  }
  const severity: SafetySeverity = VALID_SEVERITIES.includes(input.severity as SafetySeverity)
    ? (input.severity as SafetySeverity)
    : 'low';
  const status: SafetyStatus = VALID_STATUSES.includes(input.status as SafetyStatus)
    ? (input.status as SafetyStatus)
    : 'open';

  const recordDate = validateNonEmptyText(input.record_date, 'التاريخ', 8, 30);
  const description = validateNonEmptyText(input.description, 'وصف الحالة / الإجراء', 3, 2000);
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO safety_records (
          record_type, severity, record_date, location, description,
          responsible_person, corrective_actions, status, notes,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        input.record_type,
        severity,
        recordDate,
        (input.location ?? '').trim().slice(0, 160),
        description,
        (input.responsible_person ?? '').trim().slice(0, 140),
        (input.corrective_actions ?? '').trim().slice(0, 2000),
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
      action: 'SAFETY_RECORD_CREATED',
      targetType: 'safety_record',
      targetId: String(newId),
      details: { record_type: input.record_type, severity, record_date: recordDate },
    });
    return newId;
  })();

  return getSafetyRecordDetail(db, token, insertedId).record;
}

export function updateSafetyRecord(
  db: SqliteDb,
  token: string | undefined,
  id: number,
  input: {
    record_type: SafetyRecordType;
    severity: SafetySeverity;
    record_date: string;
    location?: string;
    description: string;
    responsible_person?: string;
    corrective_actions?: string;
    status: SafetyStatus;
    notes?: string;
  }
): SafetyRecord {
  const ctx = assertPermission(db, token, 'safety.update');
  const existing = db
    .prepare(`SELECT id FROM safety_records WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as { id: number } | undefined;
  if (!existing) {
    throw new AppServiceError('سجل السلامة غير موجود.', 404, 'SAFETY_RECORD_NOT_FOUND');
  }

  if (!VALID_TYPES.includes(input.record_type)) {
    throw new AppServiceError('نوع سجل السلامة غير صالح.', 400, 'INVALID_SAFETY_TYPE');
  }
  if (!VALID_SEVERITIES.includes(input.severity)) {
    throw new AppServiceError('مستوى الخطورة غير صالح.', 400, 'INVALID_SEVERITY');
  }
  if (!VALID_STATUSES.includes(input.status)) {
    throw new AppServiceError('حالة السلامة غير صالحة.', 400, 'INVALID_STATUS');
  }

  const recordDate = validateNonEmptyText(input.record_date, 'التاريخ', 8, 30);
  const description = validateNonEmptyText(input.description, 'وصف الحالة / الإجراء', 3, 2000);
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `
      UPDATE safety_records SET
        record_type = ?, severity = ?, record_date = ?, location = ?,
        description = ?, responsible_person = ?, corrective_actions = ?,
        status = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      input.record_type,
      input.severity,
      recordDate,
      (input.location ?? '').trim().slice(0, 160),
      description,
      (input.responsible_person ?? '').trim().slice(0, 140),
      (input.corrective_actions ?? '').trim().slice(0, 2000),
      input.status,
      (input.notes ?? '').trim().slice(0, 2000),
      now,
      id
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'SAFETY_RECORD_UPDATED',
      targetType: 'safety_record',
      targetId: String(id),
      details: { status: input.status, severity: input.severity },
    });
  })();

  return getSafetyRecordDetail(db, token, id).record;
}

export function softDeleteSafetyRecord(
  db: SqliteDb,
  token: string | undefined,
  id: number
): void {
  const ctx = assertPermission(db, token, 'safety.delete');
  const existing = db
    .prepare(`SELECT id, record_type, record_date FROM safety_records WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as { id: number; record_type: string; record_date: string } | undefined;
  if (!existing) {
    throw new AppServiceError('سجل السلامة غير موجود.', 404, 'SAFETY_RECORD_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE safety_records SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      id
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'SAFETY_RECORD_SOFT_DELETED',
      targetType: 'safety_record',
      targetId: String(id),
      details: { record_type: existing.record_type, record_date: existing.record_date },
    });
  })();
}

export function uploadSafetyAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: {
    safety_record_id: number;
    filename: string;
    mimeType: string;
    base64: string;
  }
): SafetyAttachmentRecord {
  const ctx = assertPermission(db, token, 'safety.update');
  const rec = db
    .prepare(`SELECT id FROM safety_records WHERE id = ? AND deleted_at IS NULL`)
    .get(input.safety_record_id) as { id: number } | undefined;
  if (!rec) {
    throw new AppServiceError('سجل السلامة غير موجود.', 404, 'SAFETY_RECORD_NOT_FOUND');
  }

  const validated = validateLabAttachmentUpload(input.filename, input.mimeType, input.base64);
  const storedName = `saf_${input.safety_record_id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${validated.extension}`;
  const destPath = resolveConfinedPath(paths.safetyFilesDir, storedName);

  fs.writeFileSync(destPath, validated.buffer);
  const now = new Date().toISOString();

  const attId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO safety_attachments (
          safety_record_id, original_filename, stored_filename, mime_type, size_bytes, uploaded_by, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        input.safety_record_id,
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
      action: 'SAFETY_ATTACHMENT_UPLOADED',
      targetType: 'safety_record',
      targetId: String(input.safety_record_id),
      details: { filename: validated.safeOriginalName },
    });

    return Number(res.lastInsertRowid);
  })();

  return db
    .prepare(
      `
      SELECT sa.*, u.full_name AS uploaded_by_name
      FROM safety_attachments sa
      LEFT JOIN users u ON u.id = sa.uploaded_by
      WHERE sa.id = ?
    `
    )
    .get(attId) as SafetyAttachmentRecord;
}

export function readSafetyAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): { filename: string; mimeType: string; base64: string } {
  assertPermission(db, token, 'safety.view');
  const row = db
    .prepare(
      `
      SELECT sa.*
      FROM safety_attachments sa
      JOIN safety_records sr ON sr.id = sa.safety_record_id
      WHERE sa.id = ? AND sr.deleted_at IS NULL
    `
    )
    .get(attachmentId) as SafetyAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }
  const filePath = resolveConfinedPath(paths.safetyFilesDir, path.basename(row.stored_filename));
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

export function deleteSafetyAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): void {
  const ctx = assertPermission(db, token, 'safety.update');
  const row = db
    .prepare(
      `
      SELECT sa.*
      FROM safety_attachments sa
      JOIN safety_records sr ON sr.id = sa.safety_record_id
      WHERE sa.id = ? AND sr.deleted_at IS NULL
    `
    )
    .get(attachmentId) as SafetyAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }
  const filePath = resolveConfinedPath(paths.safetyFilesDir, path.basename(row.stored_filename));

  db.transaction(() => {
    db.prepare(`DELETE FROM safety_attachments WHERE id = ?`).run(attachmentId);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'SAFETY_ATTACHMENT_DELETED',
      targetType: 'safety_record',
      targetId: String(row.safety_record_id),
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

export function getSafetyAlertsSummary(db: SqliteDb): {
  openCount: number;
  criticalOrHighOpenCount: number;
} {
  const openRow = db
    .prepare(`SELECT COUNT(*) AS total FROM safety_records WHERE deleted_at IS NULL AND status != 'closed'`)
    .get() as { total: number };
  const critRow = db
    .prepare(
      `
      SELECT COUNT(*) AS total
      FROM safety_records
      WHERE deleted_at IS NULL
        AND status != 'closed'
        AND severity IN ('high', 'critical')
    `
    )
    .get() as { total: number };

  return {
    openCount: openRow.total,
    criticalOrHighOpenCount: critRow.total,
  };
}
