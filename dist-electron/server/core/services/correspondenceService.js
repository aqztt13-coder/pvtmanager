import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveConfinedPath, validateLabAttachmentUpload, validateNonEmptyText, } from '../security.js';
import { AppServiceError, } from '../types.js';
import { recordAuditLog } from './auditService.js';
import { assertPermission } from './rbacService.js';
const VALID_TYPES = [
    'incoming',
    'outgoing',
    'internal_memo',
    'official_letter',
];
const VALID_PRIORITIES = ['normal', 'urgent', 'confidential'];
const VALID_STATUSES = [
    'open',
    'in_progress',
    'pending_reply',
    'closed',
];
function computeOverdue(dueDate, status) {
    if (!dueDate || status === 'closed')
        return false;
    const today = new Date().toISOString().slice(0, 10);
    return dueDate.slice(0, 10) < today;
}
export function listCorrespondence(db, token, params = {}) {
    assertPermission(db, token, 'correspondence.view');
    const page = Math.max(1, Math.floor(params.page ?? 1));
    const pageSize = Math.min(100, Math.max(5, Math.floor(params.pageSize ?? 15)));
    const offset = (page - 1) * pageSize;
    const where = ['c.deleted_at IS NULL'];
    const bind = [];
    if (params.corrType && params.corrType !== 'all') {
        where.push('c.corr_type = ?');
        bind.push(params.corrType);
    }
    if (params.status && params.status !== 'all') {
        where.push('c.follow_up_status = ?');
        bind.push(params.status);
    }
    if (params.priority && params.priority !== 'all') {
        where.push('c.priority = ?');
        bind.push(params.priority);
    }
    if (params.overdueOnly) {
        const today = new Date().toISOString().slice(0, 10);
        where.push(`c.due_date IS NOT NULL AND c.due_date != '' AND substr(c.due_date, 1, 10) < ? AND c.follow_up_status != 'closed'`);
        bind.push(today);
    }
    if (params.search && params.search.trim() !== '') {
        const p = `%${params.search.trim()}%`;
        where.push(`(c.reference_number LIKE ? OR c.subject LIKE ? OR c.sender LIKE ? OR c.receiver LIKE ? OR c.responsible_section LIKE ?)`);
        bind.push(p, p, p, p, p);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const totalRow = db
        .prepare(`SELECT COUNT(*) AS total FROM correspondence c ${whereSql}`)
        .get(...bind);
    const rows = db
        .prepare(`
      SELECT
        c.*,
        e.full_name AS linked_employee_name,
        eq.name AS linked_equipment_name,
        r.title AS linked_report_title,
        (SELECT COUNT(*) FROM correspondence_attachments ca WHERE ca.correspondence_id = c.id) AS attachments_count,
        (SELECT COUNT(*) FROM correspondence_logs cl WHERE cl.correspondence_id = c.id) AS logs_count
      FROM correspondence c
      LEFT JOIN employees e ON e.id = c.linked_employee_id AND e.deleted_at IS NULL
      LEFT JOIN equipment eq ON eq.id = c.linked_equipment_id AND eq.deleted_at IS NULL
      LEFT JOIN reports_archive r ON r.id = c.linked_report_id AND r.deleted_at IS NULL
      ${whereSql}
      ORDER BY c.corr_date DESC, c.id DESC
      LIMIT ? OFFSET ?
    `)
        .all(...bind, pageSize, offset);
    const items = rows.map((row) => ({
        ...row,
        is_overdue: computeOverdue(row.due_date, row.follow_up_status),
    }));
    return { items, total: totalRow.total, page, pageSize };
}
export function getCorrespondenceDetail(db, token, id) {
    assertPermission(db, token, 'correspondence.view');
    const row = db
        .prepare(`
      SELECT
        c.*,
        e.full_name AS linked_employee_name,
        eq.name AS linked_equipment_name,
        r.title AS linked_report_title,
        (SELECT COUNT(*) FROM correspondence_attachments ca WHERE ca.correspondence_id = c.id) AS attachments_count,
        (SELECT COUNT(*) FROM correspondence_logs cl WHERE cl.correspondence_id = c.id) AS logs_count
      FROM correspondence c
      LEFT JOIN employees e ON e.id = c.linked_employee_id AND e.deleted_at IS NULL
      LEFT JOIN equipment eq ON eq.id = c.linked_equipment_id AND eq.deleted_at IS NULL
      LEFT JOIN reports_archive r ON r.id = c.linked_report_id AND r.deleted_at IS NULL
      WHERE c.id = ? AND c.deleted_at IS NULL
    `)
        .get(id);
    if (!row) {
        throw new AppServiceError('المراسلة غير موجودة.', 404, 'CORRESPONDENCE_NOT_FOUND');
    }
    const logs = db
        .prepare(`SELECT * FROM correspondence_logs WHERE correspondence_id = ? ORDER BY action_at DESC, id DESC`)
        .all(id);
    const attachments = db
        .prepare(`
      SELECT ca.*, u.full_name AS uploaded_by_name
      FROM correspondence_attachments ca
      LEFT JOIN users u ON u.id = ca.uploaded_by
      WHERE ca.correspondence_id = ?
      ORDER BY ca.id DESC
    `)
        .all(id);
    return {
        correspondence: {
            ...row,
            is_overdue: computeOverdue(row.due_date, row.follow_up_status),
        },
        logs,
        attachments,
    };
}
export function createCorrespondence(db, token, input) {
    const ctx = assertPermission(db, token, 'correspondence.create');
    const referenceNumber = validateNonEmptyText(input.reference_number, 'الرقم الإشاري / الصادر والوارد', 2, 80);
    const corrDate = validateNonEmptyText(input.corr_date, 'تاريخ الكتاب', 8, 30);
    const subject = validateNonEmptyText(input.subject, 'الموضوع', 3, 240);
    const sender = validateNonEmptyText(input.sender, 'الجهة المرسلة', 2, 160);
    const receiver = validateNonEmptyText(input.receiver, 'الجهة المستلمة', 2, 160);
    if (!VALID_TYPES.includes(input.corr_type)) {
        throw new AppServiceError('نوع المراسلة غير صالح.', 400, 'INVALID_CORR_TYPE');
    }
    const priority = VALID_PRIORITIES.includes(input.priority)
        ? input.priority
        : 'normal';
    const status = VALID_STATUSES.includes(input.follow_up_status)
        ? input.follow_up_status
        : 'open';
    const dup = db
        .prepare(`SELECT id FROM correspondence WHERE LOWER(reference_number) = LOWER(?)`)
        .get(referenceNumber);
    if (dup) {
        throw new AppServiceError('الرقم الإشاري مسجل مسبقاً لمراسلة أخرى (أو في سلة المحذوفات).', 409, 'DUPLICATE_REFERENCE_NUMBER');
    }
    const now = new Date().toISOString();
    const dueDate = input.due_date && input.due_date.trim() !== '' ? input.due_date.trim() : null;
    const insertedId = db.transaction(() => {
        const res = db
            .prepare(`
        INSERT INTO correspondence (
          reference_number, corr_date, corr_type, subject, sender, receiver,
          priority, responsible_section, follow_up_status, due_date, notes,
          linked_employee_id, linked_equipment_id, linked_report_id,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `)
            .run(referenceNumber, corrDate, input.corr_type, subject, sender, receiver, priority, (input.responsible_section ?? '').trim().slice(0, 120), status, dueDate, (input.notes ?? '').trim().slice(0, 2000), input.linked_employee_id ?? null, input.linked_equipment_id ?? null, input.linked_report_id ?? null, ctx.user.id, now, now);
        const newId = Number(res.lastInsertRowid);
        db.prepare(`
      INSERT INTO correspondence_logs (
        correspondence_id, action_title, status_snapshot, action_by, notes, action_at, recorded_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(newId, 'تسجيل القيد الأولي للمراسلة', status, ctx.user.full_name, `تم قيد المراسلة برقم (${referenceNumber})`, now, ctx.user.id);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'CORRESPONDENCE_CREATED',
            targetType: 'correspondence',
            targetId: String(newId),
            details: { reference_number: referenceNumber, corr_type: input.corr_type, subject },
        });
        return newId;
    })();
    return getCorrespondenceDetail(db, token, insertedId).correspondence;
}
export function updateCorrespondence(db, token, id, input) {
    const ctx = assertPermission(db, token, 'correspondence.update');
    const existing = db
        .prepare(`SELECT * FROM correspondence WHERE id = ? AND deleted_at IS NULL`)
        .get(id);
    if (!existing) {
        throw new AppServiceError('المراسلة غير موجودة.', 404, 'CORRESPONDENCE_NOT_FOUND');
    }
    const referenceNumber = validateNonEmptyText(input.reference_number, 'الرقم الإشاري', 2, 80);
    const corrDate = validateNonEmptyText(input.corr_date, 'تاريخ الكتاب', 8, 30);
    const subject = validateNonEmptyText(input.subject, 'الموضوع', 3, 240);
    const sender = validateNonEmptyText(input.sender, 'الجهة المرسلة', 2, 160);
    const receiver = validateNonEmptyText(input.receiver, 'الجهة المستلمة', 2, 160);
    if (!VALID_TYPES.includes(input.corr_type)) {
        throw new AppServiceError('نوع المراسلة غير صالح.', 400, 'INVALID_CORR_TYPE');
    }
    if (!VALID_PRIORITIES.includes(input.priority)) {
        throw new AppServiceError('الأولوية غير صالحة.', 400, 'INVALID_PRIORITY');
    }
    if (!VALID_STATUSES.includes(input.follow_up_status)) {
        throw new AppServiceError('حالة المتابعة غير صالحة.', 400, 'INVALID_STATUS');
    }
    const dup = db
        .prepare(`SELECT id FROM correspondence WHERE LOWER(reference_number) = LOWER(?) AND id != ?`)
        .get(referenceNumber, id);
    if (dup) {
        throw new AppServiceError('الرقم الإشاري مستخدم لمراسلة أخرى.', 409, 'DUPLICATE_REFERENCE_NUMBER');
    }
    const now = new Date().toISOString();
    const dueDate = input.due_date && input.due_date.trim() !== '' ? input.due_date.trim() : null;
    db.transaction(() => {
        db.prepare(`
      UPDATE correspondence SET
        reference_number = ?, corr_date = ?, corr_type = ?, subject = ?,
        sender = ?, receiver = ?, priority = ?, responsible_section = ?,
        follow_up_status = ?, due_date = ?, notes = ?,
        linked_employee_id = ?, linked_equipment_id = ?, linked_report_id = ?,
        updated_at = ?
      WHERE id = ?
    `).run(referenceNumber, corrDate, input.corr_type, subject, sender, receiver, input.priority, (input.responsible_section ?? '').trim().slice(0, 120), input.follow_up_status, dueDate, (input.notes ?? '').trim().slice(0, 2000), input.linked_employee_id ?? null, input.linked_equipment_id ?? null, input.linked_report_id ?? null, now, id);
        if (existing.follow_up_status !== input.follow_up_status) {
            db.prepare(`
        INSERT INTO correspondence_logs (
          correspondence_id, action_title, status_snapshot, action_by, notes, action_at, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, 'تحديث حالة المتابعة', input.follow_up_status, ctx.user.full_name, `تم تغيير الحالة من (${existing.follow_up_status}) إلى (${input.follow_up_status})`, now, ctx.user.id);
        }
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'CORRESPONDENCE_UPDATED',
            targetType: 'correspondence',
            targetId: String(id),
            details: { reference_number: referenceNumber, follow_up_status: input.follow_up_status },
        });
    })();
    return getCorrespondenceDetail(db, token, id).correspondence;
}
export function addCorrespondenceActionLog(db, token, correspondenceId, input) {
    const ctx = assertPermission(db, token, 'correspondence.update');
    const corr = db
        .prepare(`SELECT id, reference_number FROM correspondence WHERE id = ? AND deleted_at IS NULL`)
        .get(correspondenceId);
    if (!corr) {
        throw new AppServiceError('المراسلة غير موجودة.', 404, 'CORRESPONDENCE_NOT_FOUND');
    }
    if (!VALID_STATUSES.includes(input.follow_up_status)) {
        throw new AppServiceError('حالة المتابعة غير صالحة.', 400, 'INVALID_STATUS');
    }
    const actionTitle = validateNonEmptyText(input.action_title, 'وصف الإجراء', 2, 180);
    const actionBy = (input.action_by ?? '').trim() || ctx.user.full_name;
    const now = new Date().toISOString();
    const logId = db.transaction(() => {
        const res = db
            .prepare(`
        INSERT INTO correspondence_logs (
          correspondence_id, action_title, status_snapshot, action_by, notes, action_at, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
            .run(correspondenceId, actionTitle, input.follow_up_status, actionBy, (input.notes ?? '').trim().slice(0, 1000), now, ctx.user.id);
        db.prepare(`UPDATE correspondence SET follow_up_status = ?, updated_at = ? WHERE id = ?`).run(input.follow_up_status, now, correspondenceId);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'CORRESPONDENCE_ACTION_LOGGED',
            targetType: 'correspondence',
            targetId: String(correspondenceId),
            details: { action_title: actionTitle, status: input.follow_up_status },
        });
        return Number(res.lastInsertRowid);
    })();
    return db
        .prepare(`SELECT * FROM correspondence_logs WHERE id = ?`)
        .get(logId);
}
export function softDeleteCorrespondence(db, token, id) {
    const ctx = assertPermission(db, token, 'correspondence.delete');
    const existing = db
        .prepare(`SELECT id, reference_number, subject FROM correspondence WHERE id = ? AND deleted_at IS NULL`)
        .get(id);
    if (!existing) {
        throw new AppServiceError('المراسلة غير موجودة.', 404, 'CORRESPONDENCE_NOT_FOUND');
    }
    const now = new Date().toISOString();
    db.transaction(() => {
        db.prepare(`UPDATE correspondence SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(now, now, id);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'CORRESPONDENCE_SOFT_DELETED',
            targetType: 'correspondence',
            targetId: String(id),
            details: { reference_number: existing.reference_number, subject: existing.subject },
        });
    })();
}
export function uploadCorrespondenceAttachment(db, paths, token, input) {
    const ctx = assertPermission(db, token, 'correspondence.update');
    const corr = db
        .prepare(`SELECT id FROM correspondence WHERE id = ? AND deleted_at IS NULL`)
        .get(input.correspondence_id);
    if (!corr) {
        throw new AppServiceError('المراسلة غير موجودة.', 404, 'CORRESPONDENCE_NOT_FOUND');
    }
    const validated = validateLabAttachmentUpload(input.filename, input.mimeType, input.base64);
    const sourceKind = input.source_kind === 'wia_scan' ? 'wia_scan' : 'upload';
    const storedName = `corr_${input.correspondence_id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${validated.extension}`;
    const destPath = resolveConfinedPath(paths.correspondenceFilesDir, storedName);
    fs.writeFileSync(destPath, validated.buffer);
    const now = new Date().toISOString();
    const attId = db.transaction(() => {
        const res = db
            .prepare(`
        INSERT INTO correspondence_attachments (
          correspondence_id, source_kind, original_filename, stored_filename,
          mime_type, size_bytes, uploaded_by, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
            .run(input.correspondence_id, sourceKind, validated.safeOriginalName, storedName, validated.mimeType, validated.buffer.length, ctx.user.id, now);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: sourceKind === 'wia_scan'
                ? 'CORRESPONDENCE_SCAN_ATTACHED'
                : 'CORRESPONDENCE_ATTACHMENT_UPLOADED',
            targetType: 'correspondence',
            targetId: String(input.correspondence_id),
            details: { filename: validated.safeOriginalName, source_kind: sourceKind },
        });
        return Number(res.lastInsertRowid);
    })();
    return db
        .prepare(`
      SELECT ca.*, u.full_name AS uploaded_by_name
      FROM correspondence_attachments ca
      LEFT JOIN users u ON u.id = ca.uploaded_by
      WHERE ca.id = ?
    `)
        .get(attId);
}
export function readCorrespondenceAttachment(db, paths, token, attachmentId) {
    assertPermission(db, token, 'correspondence.view');
    const row = db
        .prepare(`SELECT * FROM correspondence_attachments WHERE id = ?`)
        .get(attachmentId);
    if (!row) {
        throw new AppServiceError('المرفق غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
    }
    const filePath = resolveConfinedPath(paths.correspondenceFilesDir, path.basename(row.stored_filename));
    if (!fs.existsSync(filePath)) {
        throw new AppServiceError('ملف المرفق غير موجود على القرص.', 404, 'FILE_MISSING');
    }
    const buf = fs.readFileSync(filePath);
    return {
        filename: row.original_filename,
        mimeType: row.mime_type,
        base64: buf.toString('base64'),
    };
}
export function deleteCorrespondenceAttachment(db, paths, token, attachmentId) {
    const ctx = assertPermission(db, token, 'correspondence.update');
    const row = db
        .prepare(`SELECT * FROM correspondence_attachments WHERE id = ?`)
        .get(attachmentId);
    if (!row) {
        throw new AppServiceError('المرفق غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
    }
    const filePath = resolveConfinedPath(paths.correspondenceFilesDir, path.basename(row.stored_filename));
    db.transaction(() => {
        db.prepare(`DELETE FROM correspondence_attachments WHERE id = ?`).run(attachmentId);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'CORRESPONDENCE_ATTACHMENT_DELETED',
            targetType: 'correspondence',
            targetId: String(row.correspondence_id),
            details: { filename: row.original_filename },
        });
    })();
    if (fs.existsSync(filePath)) {
        try {
            fs.unlinkSync(filePath);
        }
        catch {
            // ignore
        }
    }
}
export function getCorrespondenceAlertsSummary(db) {
    const today = new Date().toISOString().slice(0, 10);
    const openRow = db
        .prepare(`SELECT COUNT(*) AS total FROM correspondence WHERE deleted_at IS NULL AND follow_up_status != 'closed'`)
        .get();
    const overdueRows = db
        .prepare(`
      SELECT reference_number
      FROM correspondence
      WHERE deleted_at IS NULL
        AND follow_up_status != 'closed'
        AND due_date IS NOT NULL
        AND due_date != ''
        AND substr(due_date, 1, 10) < ?
      ORDER BY due_date ASC
    `)
        .all(today);
    return {
        openCount: openRow.total,
        overdueCount: overdueRows.length,
        overdueRefs: overdueRows.map((r) => r.reference_number),
    };
}
