import fs from 'node:fs';
import path from 'node:path';
import { resolveConfinedPath, validateLabAttachmentUpload, } from '../security.js';
import { AppServiceError, } from '../types.js';
import { recordAuditLog } from './auditService.js';
import { assertPermission } from './rbacService.js';
function assertEntityExists(db, entityType, entityId) {
    const table = entityType === 'sample' ? 'samples' : 'pvt_analyses';
    const row = db
        .prepare(`SELECT id FROM ${table} WHERE id = ? AND deleted_at IS NULL`)
        .get(entityId);
    if (!row) {
        throw new AppServiceError('السجل المرتبط بالمرفق غير موجود.', 404, 'ENTITY_NOT_FOUND');
    }
}
export function listAttachments(db, token, entityType, entityId) {
    assertPermission(db, token, entityType === 'sample' ? 'samples.view' : 'pvt.view');
    return db
        .prepare(`
      SELECT a.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM lab_attachments a
      LEFT JOIN users u ON u.id = a.uploaded_by
      WHERE a.entity_type = ? AND a.entity_id = ?
      ORDER BY a.id DESC
    `)
        .all(entityType, entityId);
}
export function uploadLabAttachment(db, paths, token, input) {
    const perm = input.entity_type === 'sample' ? 'samples.update' : 'pvt.update';
    const ctx = assertPermission(db, token, perm);
    if (input.entity_type !== 'sample' && input.entity_type !== 'pvt_analysis') {
        throw new AppServiceError('نوع السجل المرفق غير صالح.', 400, 'INVALID_ENTITY');
    }
    const entityId = Math.floor(Number(input.entity_id));
    assertEntityExists(db, input.entity_type, entityId);
    const validated = validateLabAttachmentUpload(input.filename, input.mimeType, input.base64Data);
    const safeStoredName = `${input.entity_type}-${entityId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${validated.extension}`;
    const targetPath = resolveConfinedPath(paths.labAttachmentsDir, safeStoredName);
    fs.writeFileSync(targetPath, validated.buffer);
    const now = new Date().toISOString();
    const insertedId = db.transaction(() => {
        const res = db
            .prepare(`
        INSERT INTO lab_attachments (
          entity_type, entity_id, original_filename, stored_filename,
          mime_type, size_bytes, uploaded_by, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
            .run(input.entity_type, entityId, validated.safeOriginalName, safeStoredName, validated.mimeType, validated.buffer.length, ctx.user.id, now);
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
        .prepare(`
      SELECT a.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM lab_attachments a
      LEFT JOIN users u ON u.id = a.uploaded_by
      WHERE a.id = ?
    `)
        .get(insertedId);
}
export function readLabAttachmentFile(db, paths, token, attachmentId) {
    const row = db
        .prepare(`SELECT * FROM lab_attachments WHERE id = ?`)
        .get(attachmentId);
    if (!row) {
        throw new AppServiceError('المرفق المطلوب غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
    }
    assertPermission(db, token, row.entity_type === 'sample' ? 'samples.view' : 'pvt.view');
    const safePath = resolveConfinedPath(paths.labAttachmentsDir, path.basename(row.stored_filename));
    if (!fs.existsSync(safePath)) {
        throw new AppServiceError('ملف المرفق مفقود على القرص.', 404, 'FILE_MISSING');
    }
    return { record: row, buffer: fs.readFileSync(safePath) };
}
export function deleteLabAttachment(db, paths, token, attachmentId) {
    const row = db
        .prepare(`SELECT * FROM lab_attachments WHERE id = ?`)
        .get(attachmentId);
    if (!row) {
        throw new AppServiceError('المرفق المطلوب غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
    }
    const ctx = assertPermission(db, token, row.entity_type === 'sample' ? 'samples.update' : 'pvt.update');
    const safePath = resolveConfinedPath(paths.labAttachmentsDir, path.basename(row.stored_filename));
    if (fs.existsSync(safePath)) {
        try {
            fs.unlinkSync(safePath);
        }
        catch {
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
