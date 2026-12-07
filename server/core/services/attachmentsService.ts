import fs from 'node:fs';
import path from 'node:path';
import type { SqliteDb } from '../db/connection.ts';
import type { DataPaths } from '../paths.ts';
import {
  resolveConfinedPath,
  validateLabAttachmentUpload,
} from '../security.ts';
import {
  AppServiceError,
  type LabAttachmentRecord,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

function assertEntityExists(
  db: SqliteDb,
  entityType: 'sample' | 'pvt_analysis',
  entityId: number
): void {
  const table = entityType === 'sample' ? 'samples' : 'pvt_analyses';
  const row = db
    .prepare(`SELECT id FROM ${table} WHERE id = ? AND deleted_at IS NULL`)
    .get(entityId) as { id: number } | undefined;
  if (!row) {
    throw new AppServiceError('السجل المرتبط بالمرفق غير موجود.', 404, 'ENTITY_NOT_FOUND');
  }
}

export function listAttachments(
  db: SqliteDb,
  token: string | undefined,
  entityType: 'sample' | 'pvt_analysis',
  entityId: number
): LabAttachmentRecord[] {
  assertPermission(db, token, entityType === 'sample' ? 'samples.view' : 'pvt.view');
  const table = entityType === 'sample' ? 'samples' : 'pvt_analyses';
  const parent = db
    .prepare(`SELECT id FROM ${table} WHERE id = ? AND deleted_at IS NULL`)
    .get(entityId) as { id: number } | undefined;
  if (!parent) {
    return [];
  }
  return db
    .prepare(
      `
      SELECT a.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM lab_attachments a
      LEFT JOIN users u ON u.id = a.uploaded_by
      WHERE a.entity_type = ? AND a.entity_id = ?
      ORDER BY a.id DESC
    `
    )
    .all(entityType, entityId) as LabAttachmentRecord[];
}

export function uploadLabAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: {
    entity_type: 'sample' | 'pvt_analysis';
    entity_id: number;
    filename: string;
    mimeType: string;
    base64Data: string;
  }
): LabAttachmentRecord {
  const perm = input.entity_type === 'sample' ? 'samples.update' : 'pvt.update';
  const ctx = assertPermission(db, token, perm);

  if (input.entity_type !== 'sample' && input.entity_type !== 'pvt_analysis') {
    throw new AppServiceError('نوع السجل المرفق غير صالح.', 400, 'INVALID_ENTITY');
  }
  const entityId = Math.floor(Number(input.entity_id));
  assertEntityExists(db, input.entity_type, entityId);

  const validated = validateLabAttachmentUpload(
    input.filename,
    input.mimeType,
    input.base64Data
  );

  const safeStoredName = `${input.entity_type}-${entityId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${validated.extension}`;
  const targetPath = resolveConfinedPath(paths.labAttachmentsDir, safeStoredName);
  fs.writeFileSync(targetPath, validated.buffer);

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO lab_attachments (
          entity_type, entity_id, original_filename, stored_filename,
          mime_type, size_bytes, uploaded_by, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        input.entity_type,
        entityId,
        validated.safeOriginalName,
        safeStoredName,
        validated.mimeType,
        validated.buffer.length,
        ctx.user.id,
        now
      );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'ATTACHMENT_UPLOADED',
      targetType: input.entity_type,
      targetId: String(entityId),
      details: {
        attachment_id: id,
        filename: validated.safeOriginalName,
        size_bytes: validated.buffer.length,
      },
    });
    return id;
  })();

  return db
    .prepare(
      `
      SELECT a.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM lab_attachments a
      LEFT JOIN users u ON u.id = a.uploaded_by
      WHERE a.id = ?
    `
    )
    .get(insertedId) as LabAttachmentRecord;
}

export function readLabAttachmentFile(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): { record: LabAttachmentRecord; buffer: Buffer } {
  const row = db
    .prepare(`SELECT * FROM lab_attachments WHERE id = ?`)
    .get(attachmentId) as LabAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق المطلوب غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }

  assertPermission(db, token, row.entity_type === 'sample' ? 'samples.view' : 'pvt.view');
  assertEntityExists(db, row.entity_type, row.entity_id);

  const safePath = resolveConfinedPath(
    paths.labAttachmentsDir,
    path.basename(row.stored_filename)
  );
  if (!fs.existsSync(safePath)) {
    throw new AppServiceError('ملف المرفق مفقود على القرص.', 404, 'FILE_MISSING');
  }
  return { record: row, buffer: fs.readFileSync(safePath) };
}

export function deleteLabAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): void {
  const row = db
    .prepare(`SELECT * FROM lab_attachments WHERE id = ?`)
    .get(attachmentId) as LabAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق المطلوب غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }

  const ctx = assertPermission(
    db,
    token,
    row.entity_type === 'sample' ? 'samples.update' : 'pvt.update'
  );
  assertEntityExists(db, row.entity_type, row.entity_id);

  const safePath = resolveConfinedPath(
    paths.labAttachmentsDir,
    path.basename(row.stored_filename)
  );
  if (fs.existsSync(safePath)) {
    try {
      fs.unlinkSync(safePath);
    } catch {
      // Ignore unlink failure
    }
  }

  db.transaction(() => {
    db.prepare(`DELETE FROM lab_attachments WHERE id = ?`).run(attachmentId);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'ATTACHMENT_DELETED',
      targetType: row.entity_type,
      targetId: String(row.entity_id),
      details: { attachment_id: attachmentId, filename: row.original_filename },
    });
  })();
}
