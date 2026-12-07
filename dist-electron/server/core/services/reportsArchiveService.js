import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveConfinedPath, validateLabAttachmentUpload, validateNonEmptyText, } from '../security.js';
import { AppServiceError, } from '../types.js';
import { recordAuditLog } from './auditService.js';
import { assertPermission } from './rbacService.js';
const VALID_CATEGORIES = ['comprehensive', 'special'];
export function listArchiveReports(db, token, params = {}) {
    assertPermission(db, token, 'reports_archive.view');
    const page = Math.max(1, Math.floor(params.page ?? 1));
    const pageSize = Math.min(100, Math.max(5, Math.floor(params.pageSize ?? 15)));
    const offset = (page - 1) * pageSize;
    const where = ['r.deleted_at IS NULL'];
    const bind = [];
    if (params.category && params.category !== 'all') {
        where.push('r.report_category = ?');
        bind.push(params.category);
    }
    if (params.search && params.search.trim() !== '') {
        const p = `%${params.search.trim()}%`;
        where.push(`(r.title LIKE ? OR r.reference_number LIKE ? OR r.subject LIKE ? OR r.keywords LIKE ? OR r.author LIKE ? OR r.entity_section LIKE ?)`);
        bind.push(p, p, p, p, p, p);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const totalRow = db
        .prepare(`SELECT COUNT(*) AS total FROM reports_archive r ${whereSql}`)
        .get(...bind);
    const items = db
        .prepare(`
      SELECT
        r.*,
        s.sample_number AS linked_sample_number,
        w.well_name AS linked_well_name,
        e.full_name AS linked_employee_name,
        (SELECT COUNT(*) FROM report_attachments ra WHERE ra.report_id = r.id) AS attachments_count
      FROM reports_archive r
      LEFT JOIN samples s ON s.id = r.linked_sample_id AND s.deleted_at IS NULL
      LEFT JOIN wells w ON w.id = r.linked_well_id AND w.deleted_at IS NULL
      LEFT JOIN employees e ON e.id = r.linked_employee_id AND e.deleted_at IS NULL
      ${whereSql}
      ORDER BY r.report_date DESC, r.id DESC
      LIMIT ? OFFSET ?
    `)
        .all(...bind, pageSize, offset);
    return { items, total: totalRow.total, page, pageSize };
}
export function getArchiveReportDetail(db, token, id) {
    assertPermission(db, token, 'reports_archive.view');
    const report = db
        .prepare(`
      SELECT
        r.*,
        s.sample_number AS linked_sample_number,
        w.well_name AS linked_well_name,
        e.full_name AS linked_employee_name,
        (SELECT COUNT(*) FROM report_attachments ra WHERE ra.report_id = r.id) AS attachments_count
      FROM reports_archive r
      LEFT JOIN samples s ON s.id = r.linked_sample_id AND s.deleted_at IS NULL
      LEFT JOIN wells w ON w.id = r.linked_well_id AND w.deleted_at IS NULL
      LEFT JOIN employees e ON e.id = r.linked_employee_id AND e.deleted_at IS NULL
      WHERE r.id = ? AND r.deleted_at IS NULL
    `)
        .get(id);
    if (!report) {
        throw new AppServiceError('التقرير غير موجود في الأرشيف.', 404, 'REPORT_NOT_FOUND');
    }
    const attachments = db
        .prepare(`
      SELECT ra.*, u.full_name AS uploaded_by_name
      FROM report_attachments ra
      LEFT JOIN users u ON u.id = ra.uploaded_by
      WHERE ra.report_id = ?
      ORDER BY ra.id DESC
    `)
        .all(id);
    return { report, attachments };
}
export function createArchiveReport(db, token, input) {
    const ctx = assertPermission(db, token, 'reports_archive.create');
    const title = validateNonEmptyText(input.title, 'عنوان التقرير', 3, 220);
    const referenceNumber = validateNonEmptyText(input.reference_number, 'الرقم الإشاري للتقرير', 2, 80);
    const reportDate = validateNonEmptyText(input.report_date, 'تاريخ التقرير', 8, 30);
    if (!VALID_CATEGORIES.includes(input.report_category)) {
        throw new AppServiceError('تصنيف التقرير غير صالح.', 400, 'INVALID_REPORT_CATEGORY');
    }
    const dup = db
        .prepare(`SELECT id FROM reports_archive WHERE LOWER(reference_number) = LOWER(?)`)
        .get(referenceNumber);
    if (dup) {
        throw new AppServiceError('الرقم الإشاري مستخدم لتقرير آخر (أو في سلة المحذوفات).', 409, 'DUPLICATE_REFERENCE_NUMBER');
    }
    const now = new Date().toISOString();
    const insertedId = db.transaction(() => {
        const res = db
            .prepare(`
        INSERT INTO reports_archive (
          title, reference_number, report_category, report_date, entity_section,
          author, subject, keywords, notes,
          linked_sample_id, linked_well_id, linked_employee_id,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `)
            .run(title, referenceNumber, input.report_category, reportDate, (input.entity_section ?? '').trim().slice(0, 140), (input.author ?? '').trim().slice(0, 140), (input.subject ?? '').trim().slice(0, 300), (input.keywords ?? '').trim().slice(0, 400), (input.notes ?? '').trim().slice(0, 2000), input.linked_sample_id ?? null, input.linked_well_id ?? null, input.linked_employee_id ?? null, ctx.user.id, now, now);
        const newId = Number(res.lastInsertRowid);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'ARCHIVE_REPORT_CREATED',
            targetType: 'archive_report',
            targetId: String(newId),
            details: { title, reference_number: referenceNumber, category: input.report_category },
        });
        return newId;
    })();
    return getArchiveReportDetail(db, token, insertedId).report;
}
export function updateArchiveReport(db, token, id, input) {
    const ctx = assertPermission(db, token, 'reports_archive.update');
    const existing = db
        .prepare(`SELECT id FROM reports_archive WHERE id = ? AND deleted_at IS NULL`)
        .get(id);
    if (!existing) {
        throw new AppServiceError('التقرير غير موجود.', 404, 'REPORT_NOT_FOUND');
    }
    const title = validateNonEmptyText(input.title, 'عنوان التقرير', 3, 220);
    const referenceNumber = validateNonEmptyText(input.reference_number, 'الرقم الإشاري للتقرير', 2, 80);
    const reportDate = validateNonEmptyText(input.report_date, 'تاريخ التقرير', 8, 30);
    if (!VALID_CATEGORIES.includes(input.report_category)) {
        throw new AppServiceError('تصنيف التقرير غير صالح.', 400, 'INVALID_REPORT_CATEGORY');
    }
    const dup = db
        .prepare(`SELECT id FROM reports_archive WHERE LOWER(reference_number) = LOWER(?) AND id != ?`)
        .get(referenceNumber, id);
    if (dup) {
        throw new AppServiceError('الرقم الإشاري مستخدم لتقرير آخر.', 409, 'DUPLICATE_REFERENCE_NUMBER');
    }
    const now = new Date().toISOString();
    db.transaction(() => {
        db.prepare(`
      UPDATE reports_archive SET
        title = ?, reference_number = ?, report_category = ?, report_date = ?,
        entity_section = ?, author = ?, subject = ?, keywords = ?, notes = ?,
        linked_sample_id = ?, linked_well_id = ?, linked_employee_id = ?, updated_at = ?
      WHERE id = ?
    `).run(title, referenceNumber, input.report_category, reportDate, (input.entity_section ?? '').trim().slice(0, 140), (input.author ?? '').trim().slice(0, 140), (input.subject ?? '').trim().slice(0, 300), (input.keywords ?? '').trim().slice(0, 400), (input.notes ?? '').trim().slice(0, 2000), input.linked_sample_id ?? null, input.linked_well_id ?? null, input.linked_employee_id ?? null, now, id);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'ARCHIVE_REPORT_UPDATED',
            targetType: 'archive_report',
            targetId: String(id),
            details: { title, reference_number: referenceNumber },
        });
    })();
    return getArchiveReportDetail(db, token, id).report;
}
export function softDeleteArchiveReport(db, token, id) {
    const ctx = assertPermission(db, token, 'reports_archive.delete');
    const existing = db
        .prepare(`SELECT id, title, reference_number FROM reports_archive WHERE id = ? AND deleted_at IS NULL`)
        .get(id);
    if (!existing) {
        throw new AppServiceError('التقرير غير موجود.', 404, 'REPORT_NOT_FOUND');
    }
    const now = new Date().toISOString();
    db.transaction(() => {
        db.prepare(`UPDATE reports_archive SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(now, now, id);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'ARCHIVE_REPORT_SOFT_DELETED',
            targetType: 'archive_report',
            targetId: String(id),
            details: { title: existing.title, reference_number: existing.reference_number },
        });
    })();
}
export function uploadArchiveReportAttachment(db, paths, token, input) {
    const ctx = assertPermission(db, token, 'reports_archive.update');
    const report = db
        .prepare(`SELECT id FROM reports_archive WHERE id = ? AND deleted_at IS NULL`)
        .get(input.report_id);
    if (!report) {
        throw new AppServiceError('التقرير غير موجود.', 404, 'REPORT_NOT_FOUND');
    }
    const validated = validateLabAttachmentUpload(input.filename, input.mimeType, input.base64);
    const storedName = `rep_${input.report_id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${validated.extension}`;
    const destPath = resolveConfinedPath(paths.reportsArchiveDir, storedName);
    fs.writeFileSync(destPath, validated.buffer);
    const now = new Date().toISOString();
    const attId = db.transaction(() => {
        const res = db
            .prepare(`
        INSERT INTO report_attachments (
          report_id, original_filename, stored_filename, mime_type, size_bytes, uploaded_by, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
            .run(input.report_id, validated.safeOriginalName, storedName, validated.mimeType, validated.buffer.length, ctx.user.id, now);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'ARCHIVE_REPORT_FILE_UPLOADED',
            targetType: 'archive_report',
            targetId: String(input.report_id),
            details: { filename: validated.safeOriginalName },
        });
        return Number(res.lastInsertRowid);
    })();
    return db
        .prepare(`
      SELECT ra.*, u.full_name AS uploaded_by_name
      FROM report_attachments ra
      LEFT JOIN users u ON u.id = ra.uploaded_by
      WHERE ra.id = ?
    `)
        .get(attId);
}
export function readArchiveReportAttachment(db, paths, token, attachmentId) {
    assertPermission(db, token, 'reports_archive.view');
    const row = db
        .prepare(`SELECT * FROM report_attachments WHERE id = ?`)
        .get(attachmentId);
    if (!row) {
        throw new AppServiceError('ملف التقرير غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
    }
    const filePath = resolveConfinedPath(paths.reportsArchiveDir, path.basename(row.stored_filename));
    if (!fs.existsSync(filePath)) {
        throw new AppServiceError('ملف التقرير مفقود من القرص.', 404, 'FILE_MISSING');
    }
    const buf = fs.readFileSync(filePath);
    return {
        filename: row.original_filename,
        mimeType: row.mime_type,
        base64: buf.toString('base64'),
    };
}
export function deleteArchiveReportAttachment(db, paths, token, attachmentId) {
    const ctx = assertPermission(db, token, 'reports_archive.update');
    const row = db
        .prepare(`SELECT * FROM report_attachments WHERE id = ?`)
        .get(attachmentId);
    if (!row) {
        throw new AppServiceError('ملف التقرير غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
    }
    const filePath = resolveConfinedPath(paths.reportsArchiveDir, path.basename(row.stored_filename));
    db.transaction(() => {
        db.prepare(`DELETE FROM report_attachments WHERE id = ?`).run(attachmentId);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'ARCHIVE_REPORT_FILE_DELETED',
            targetType: 'archive_report',
            targetId: String(row.report_id),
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
