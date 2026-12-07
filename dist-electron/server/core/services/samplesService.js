import { buildSampleQrPayload, parseScannedQrCode } from '../qrPayload.js';
import { validateNonEmptyText } from '../security.js';
import { AppServiceError, } from '../types.js';
import { computeCylinderHydroState } from '../units.js';
import { recordAuditLog } from './auditService.js';
import { getHydroAlertWindowDays } from './cylindersService.js';
import { buildLanBaseUrls } from './lanServerService.js';
import { assertPermission } from './rbacService.js';
const AUTO_QR_TYPES = new Set(['BOTTOM_HOLE', 'SHIPPING_BOTTLE']);
const VALID_CUSTODY_STAGES = [
    'received',
    'moved_to_lab',
    'transferred',
    'returned_to_field',
    'disposed',
];
const VALID_QC_STATES = ['pending', 'passed', 'failed'];
function parseOptionalNumeric(value, labelAr) {
    if (value === null || value === undefined || value === '')
        return null;
    const n = Number(value);
    if (!Number.isFinite(n)) {
        throw new AppServiceError(`القيمة الرقمية في حقل (${labelAr}) غير صالحة.`, 400, 'INVALID_NUMERIC');
    }
    return n;
}
function getOptionalLanPdfUrl(db, sampleNumber) {
    const rows = db
        .prepare(`SELECT key, value FROM system_settings WHERE key IN ('lan_server_enabled', 'lan_server_port')`)
        .all();
    const map = new Map(rows.map((r) => [r.key, r.value]));
    if (map.get('lan_server_enabled') !== '1') {
        return undefined;
    }
    const port = Number.parseInt(map.get('lan_server_port') ?? '4872', 10) || 4872;
    const baseUrls = buildLanBaseUrls(port);
    return `${baseUrls[0]}/lan/sample/${encodeURIComponent(sampleNumber)}`;
}
function resolveSampleTypeLabel(db, codeInput) {
    const code = validateNonEmptyText(codeInput, 'نوع العينة', 2, 40).toUpperCase();
    const row = db
        .prepare(`SELECT code, label_ar FROM lookup_values WHERE category = 'sample_types' AND code = ? AND deleted_at IS NULL`)
        .get(code);
    if (row) {
        return { code: row.code, label: row.label_ar };
    }
    const fallbackMap = {
        BOTTOM_HOLE: 'عينات قاع البئر',
        SEPARATOR: 'عينات الفواصل',
        SHIPPING_BOTTLE: 'أسطوانات الشحن',
        OIL_SAMPLE: 'عينات النفط',
        GAS_SAMPLE: 'عينات الغاز',
    };
    if (fallbackMap[code]) {
        return { code, label: fallbackMap[code] };
    }
    throw new AppServiceError('نوع العينة المحدد غير مسجل في القوائم المرجعية.', 400, 'INVALID_SAMPLE_TYPE');
}
function fetchEnrichedSampleRow(db, sampleId) {
    const alertDays = getHydroAlertWindowDays(db);
    const row = db
        .prepare(`
      SELECT
        s.*,
        f.name AS field_name,
        f.code AS field_code,
        w.well_name,
        w.well_code,
        c.hydro_test_expiry_date AS cylinder_expiry_date,
        (SELECT COUNT(*) FROM lab_attachments a WHERE a.entity_type = 'sample' AND a.entity_id = s.id) AS attachments_count,
        (SELECT COUNT(*) FROM pvt_analyses p WHERE p.sample_id = s.id AND p.deleted_at IS NULL) AS analyses_count
      FROM samples s
      JOIN fields f ON f.id = s.field_id
      JOIN wells w ON w.id = s.well_id
      LEFT JOIN cylinders c ON c.id = s.cylinder_id AND c.deleted_at IS NULL
      WHERE s.id = ?
    `)
        .get(sampleId);
    if (!row)
        return undefined;
    const hydroState = row.cylinder_expiry_date
        ? computeCylinderHydroState(row.cylinder_expiry_date, alertDays).hydro_state
        : null;
    const { cylinder_expiry_date: _ignored, ...clean } = row;
    return {
        ...clean,
        cylinder_hydro_state: hydroState,
    };
}
function refreshSampleQrPayload(db, sampleId) {
    const sample = fetchEnrichedSampleRow(db, sampleId);
    if (!sample)
        return;
    const lanUrl = getOptionalLanPdfUrl(db, sample.sample_number);
    const payloadJson = sample.qr_enabled === 1
        ? JSON.stringify(buildSampleQrPayload(sample, lanUrl))
        : '';
    db.prepare(`UPDATE samples SET qr_payload_json = ? WHERE id = ?`).run(payloadJson, sampleId);
}
export function listSamples(db, token, params) {
    assertPermission(db, token, 'samples.view');
    const alertDays = getHydroAlertWindowDays(db);
    const page = Math.max(1, Math.floor(params.page ?? 1));
    const pageSize = Math.min(100, Math.max(5, Math.floor(params.pageSize ?? 15)));
    const offset = (page - 1) * pageSize;
    const where = ['s.deleted_at IS NULL'];
    const bind = [];
    if (params.sampleTypeCode && params.sampleTypeCode !== 'all') {
        where.push('s.sample_type_code = ?');
        bind.push(params.sampleTypeCode);
    }
    if (params.fieldId && Number.isFinite(params.fieldId)) {
        where.push('s.field_id = ?');
        bind.push(params.fieldId);
    }
    if (params.wellId && Number.isFinite(params.wellId)) {
        where.push('s.well_id = ?');
        bind.push(params.wellId);
    }
    if (params.qcStatus && params.qcStatus !== 'all') {
        where.push('s.qc_status = ?');
        bind.push(params.qcStatus);
    }
    if (params.search && params.search.trim() !== '') {
        const p = `%${params.search.trim()}%`;
        where.push(`(s.sample_number LIKE ? OR f.name LIKE ? OR w.well_name LIKE ? OR s.cylinder_number LIKE ? OR s.receiver_name LIKE ? OR s.formation LIKE ?)`);
        bind.push(p, p, p, p, p, p);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const totalRow = db
        .prepare(`
      SELECT COUNT(*) AS total
      FROM samples s
      JOIN fields f ON f.id = s.field_id
      JOIN wells w ON w.id = s.well_id
      ${whereSql}
    `)
        .get(...bind);
    const rows = db
        .prepare(`
      SELECT
        s.*,
        f.name AS field_name,
        f.code AS field_code,
        w.well_name,
        w.well_code,
        c.hydro_test_expiry_date AS cylinder_expiry_date,
        (SELECT COUNT(*) FROM lab_attachments a WHERE a.entity_type = 'sample' AND a.entity_id = s.id) AS attachments_count,
        (SELECT COUNT(*) FROM pvt_analyses p WHERE p.sample_id = s.id AND p.deleted_at IS NULL) AS analyses_count
      FROM samples s
      JOIN fields f ON f.id = s.field_id
      JOIN wells w ON w.id = s.well_id
      LEFT JOIN cylinders c ON c.id = s.cylinder_id AND c.deleted_at IS NULL
      ${whereSql}
      ORDER BY s.id DESC
      LIMIT ? OFFSET ?
    `)
        .all(...bind, pageSize, offset);
    const items = rows.map((row) => {
        const hydroState = row.cylinder_expiry_date
            ? computeCylinderHydroState(row.cylinder_expiry_date, alertDays).hydro_state
            : null;
        const { cylinder_expiry_date: _ignored, ...clean } = row;
        return {
            ...clean,
            cylinder_hydro_state: hydroState,
        };
    });
    return { items, total: totalRow.total, page, pageSize };
}
export function getSampleDetail(db, token, sampleId) {
    assertPermission(db, token, 'samples.view');
    const sample = fetchEnrichedSampleRow(db, sampleId);
    if (!sample || sample.deleted_at !== null) {
        throw new AppServiceError('العينة المطلوبة غير موجودة.', 404, 'SAMPLE_NOT_FOUND');
    }
    const custodyLogs = db
        .prepare(`
      SELECT l.*, COALESCE(u.username, '') AS recorded_by_username
      FROM sample_custody_logs l
      LEFT JOIN users u ON u.id = l.recorded_by
      WHERE l.sample_id = ?
      ORDER BY l.transfer_timestamp DESC, l.id DESC
    `)
        .all(sampleId);
    const attachments = db
        .prepare(`
      SELECT a.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM lab_attachments a
      LEFT JOIN users u ON u.id = a.uploaded_by
      WHERE a.entity_type = 'sample' AND a.entity_id = ?
      ORDER BY a.id DESC
    `)
        .all(sampleId);
    const analyses = db
        .prepare(`
      SELECT p.*, s.sample_number, f.name AS field_name, w.well_name
      FROM pvt_analyses p
      JOIN samples s ON s.id = p.sample_id
      JOIN fields f ON f.id = p.field_id
      JOIN wells w ON w.id = p.well_id
      WHERE p.sample_id = ? AND p.deleted_at IS NULL
      ORDER BY p.test_date DESC, p.id DESC
    `)
        .all(sampleId);
    return { sample, custodyLogs, attachments, analyses };
}
function validateFieldWellPair(db, fieldId, wellId) {
    const well = db
        .prepare(`SELECT id, field_id FROM wells WHERE id = ? AND deleted_at IS NULL`)
        .get(wellId);
    if (!well) {
        throw new AppServiceError('البئر المحدد غير موجود.', 404, 'WELL_NOT_FOUND');
    }
    if (well.field_id !== fieldId) {
        throw new AppServiceError('البئر المحدد لا يتبع الحقل المختار.', 400, 'FIELD_WELL_MISMATCH');
    }
}
export function createSample(db, token, input) {
    const ctx = assertPermission(db, token, 'samples.create');
    const sampleNumber = validateNonEmptyText(input.sample_number, 'رقم العينة', 2, 60).toUpperCase();
    const { code: sampleTypeCode, label: sampleTypeLabel } = resolveSampleTypeLabel(db, input.sample_type_code);
    const fieldId = Math.floor(Number(input.field_id));
    const wellId = Math.floor(Number(input.well_id));
    validateFieldWellPair(db, fieldId, wellId);
    const dup = db
        .prepare(`SELECT id FROM samples WHERE sample_number = ? COLLATE NOCASE`)
        .get(sampleNumber);
    if (dup) {
        throw new AppServiceError('يوجد عينة مسجلة بنفس رقم العينة (أو في سلة المحذوفات). يُمنع تكرار أرقام العينات.', 409, 'DUPLICATE_SAMPLE_NUMBER');
    }
    let cylinderId = null;
    let cylinderNumber = (input.cylinder_number ?? '').trim().slice(0, 80);
    if (input.cylinder_id !== null && input.cylinder_id !== undefined && Number(input.cylinder_id) > 0) {
        const cyl = db
            .prepare(`SELECT id, cylinder_code FROM cylinders WHERE id = ? AND deleted_at IS NULL`)
            .get(Number(input.cylinder_id));
        if (!cyl) {
            throw new AppServiceError('الأسطوانة المحددة غير موجودة.', 404, 'CYLINDER_NOT_FOUND');
        }
        cylinderId = cyl.id;
        if (!cylinderNumber) {
            cylinderNumber = cyl.cylinder_code;
        }
    }
    const samplePressure = parseOptionalNumeric(input.sample_pressure, 'ضغط العينة');
    const samplePressureUnit = input.sample_pressure_unit === 'bar' ? 'bar' : 'psi';
    const sampleTemp = parseOptionalNumeric(input.sample_temperature, 'درجة الحرارة');
    const sampleTempUnit = input.sample_temperature_unit === 'C' ? 'C' : 'F';
    const openingPressure = parseOptionalNumeric(input.opening_pressure, 'ضغط الفتح');
    const openingPressureUnit = input.opening_pressure_unit === 'bar' ? 'bar' : 'psi';
    const satPressure = parseOptionalNumeric(input.saturation_pressure, 'ضغط التشبع');
    const satPressureUnit = input.saturation_pressure_unit === 'bar' ? 'bar' : 'psi';
    const volume = parseOptionalNumeric(input.volume, 'الحجم');
    const volumeUnit = input.volume_unit === 'bbl' ? 'bbl' : 'cc';
    const qrEnabled = AUTO_QR_TYPES.has(sampleTypeCode) || input.qr_enabled === true ? 1 : 0;
    const now = new Date().toISOString();
    const receiverName = (input.receiver_name ?? '').trim().slice(0, 120);
    const receiptDate = (input.receipt_date ?? '').trim().slice(0, 40);
    const insertedId = db.transaction(() => {
        const res = db
            .prepare(`
        INSERT INTO samples (
          sample_number, sample_type_code, sample_type_label, field_id, well_id,
          formation, source, sampling_date, receipt_date,
          sample_pressure, sample_pressure_unit,
          sample_temperature, sample_temperature_unit,
          opening_pressure, opening_pressure_unit,
          saturation_pressure, saturation_pressure_unit,
          volume, volume_unit, choke_size, cylinder_id, cylinder_number,
          receiver_name, status_code, notes,
          qr_enabled, qr_payload_json, created_by, created_at, updated_at, deleted_at
        ) VALUES (
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?,
          ?, '', ?, ?, ?, NULL
        )
      `)
            .run(sampleNumber, sampleTypeCode, sampleTypeLabel, fieldId, wellId, (input.formation ?? '').trim().slice(0, 120), (input.source ?? '').trim().slice(0, 120), (input.sampling_date ?? '').trim().slice(0, 40), receiptDate, samplePressure, samplePressureUnit, sampleTemp, sampleTempUnit, openingPressure, openingPressureUnit, satPressure, satPressureUnit, volume, volumeUnit, (input.choke_size ?? '').trim().slice(0, 60), cylinderId, cylinderNumber, receiverName, (input.status_code ?? 'RECEIVED').trim().slice(0, 40) || 'RECEIVED', (input.notes ?? '').trim().slice(0, 1500), qrEnabled, ctx.user.id, now, now);
        const id = Number(res.lastInsertRowid);
        // Record initial Chain of Custody entry
        db.prepare(`
      INSERT INTO sample_custody_logs (
        sample_id, stage, from_location, to_location, responsible_person,
        transfer_timestamp, notes, recorded_by, created_at
      ) VALUES (?, 'received', ?, 'استلام المختبر', ?, ?, 'تسجيل الاستلام الأولي للعينة في النظام', ?, ?)
    `).run(id, (input.source ?? '').trim().slice(0, 120) || 'الموقع الحقلي', receiverName || ctx.user.full_name, receiptDate ? `${receiptDate}T08:00:00.000Z` : now, ctx.user.id, now);
        refreshSampleQrPayload(db, id);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'SAMPLE_CREATED',
            targetType: 'sample',
            targetId: String(id),
            details: {
                sample_number: sampleNumber,
                sample_type_code: sampleTypeCode,
                qr_enabled: Boolean(qrEnabled),
            },
        });
        return id;
    })();
    return fetchEnrichedSampleRow(db, insertedId);
}
export function updateSample(db, token, sampleId, input) {
    const ctx = assertPermission(db, token, 'samples.update');
    const existing = db
        .prepare(`SELECT * FROM samples WHERE id = ? AND deleted_at IS NULL`)
        .get(sampleId);
    if (!existing) {
        throw new AppServiceError('العينة المطلوبة غير موجودة.', 404, 'SAMPLE_NOT_FOUND');
    }
    const sampleNumber = validateNonEmptyText(input.sample_number, 'رقم العينة', 2, 60).toUpperCase();
    const { code: sampleTypeCode, label: sampleTypeLabel } = resolveSampleTypeLabel(db, input.sample_type_code);
    const fieldId = Math.floor(Number(input.field_id));
    const wellId = Math.floor(Number(input.well_id));
    validateFieldWellPair(db, fieldId, wellId);
    const dup = db
        .prepare(`SELECT id FROM samples WHERE sample_number = ? COLLATE NOCASE AND id != ?`)
        .get(sampleNumber, sampleId);
    if (dup) {
        throw new AppServiceError('توجد عينة أخرى مسجلة بنفس رقم العينة.', 409, 'DUPLICATE_SAMPLE_NUMBER');
    }
    let cylinderId = null;
    let cylinderNumber = (input.cylinder_number ?? '').trim().slice(0, 80);
    if (input.cylinder_id !== null && input.cylinder_id !== undefined && Number(input.cylinder_id) > 0) {
        const cyl = db
            .prepare(`SELECT id, cylinder_code FROM cylinders WHERE id = ? AND deleted_at IS NULL`)
            .get(Number(input.cylinder_id));
        if (!cyl) {
            throw new AppServiceError('الأسطوانة المحددة غير موجودة.', 404, 'CYLINDER_NOT_FOUND');
        }
        cylinderId = cyl.id;
        if (!cylinderNumber) {
            cylinderNumber = cyl.cylinder_code;
        }
    }
    const samplePressure = parseOptionalNumeric(input.sample_pressure, 'ضغط العينة');
    const samplePressureUnit = input.sample_pressure_unit === 'bar' ? 'bar' : 'psi';
    const sampleTemp = parseOptionalNumeric(input.sample_temperature, 'درجة الحرارة');
    const sampleTempUnit = input.sample_temperature_unit === 'C' ? 'C' : 'F';
    const openingPressure = parseOptionalNumeric(input.opening_pressure, 'ضغط الفتح');
    const openingPressureUnit = input.opening_pressure_unit === 'bar' ? 'bar' : 'psi';
    const satPressure = parseOptionalNumeric(input.saturation_pressure, 'ضغط التشبع');
    const satPressureUnit = input.saturation_pressure_unit === 'bar' ? 'bar' : 'psi';
    const volume = parseOptionalNumeric(input.volume, 'الحجم');
    const volumeUnit = input.volume_unit === 'bbl' ? 'bbl' : 'cc';
    const qrEnabled = AUTO_QR_TYPES.has(sampleTypeCode) || input.qr_enabled === true ? 1 : 0;
    const now = new Date().toISOString();
    db.transaction(() => {
        db.prepare(`
      UPDATE samples
      SET sample_number = ?, sample_type_code = ?, sample_type_label = ?,
          field_id = ?, well_id = ?, formation = ?, source = ?,
          sampling_date = ?, receipt_date = ?,
          sample_pressure = ?, sample_pressure_unit = ?,
          sample_temperature = ?, sample_temperature_unit = ?,
          opening_pressure = ?, opening_pressure_unit = ?,
          saturation_pressure = ?, saturation_pressure_unit = ?,
          volume = ?, volume_unit = ?, choke_size = ?,
          cylinder_id = ?, cylinder_number = ?, receiver_name = ?,
          status_code = ?, notes = ?, qr_enabled = ?, updated_at = ?
      WHERE id = ?
    `).run(sampleNumber, sampleTypeCode, sampleTypeLabel, fieldId, wellId, (input.formation ?? '').trim().slice(0, 120), (input.source ?? '').trim().slice(0, 120), (input.sampling_date ?? '').trim().slice(0, 40), (input.receipt_date ?? '').trim().slice(0, 40), samplePressure, samplePressureUnit, sampleTemp, sampleTempUnit, openingPressure, openingPressureUnit, satPressure, satPressureUnit, volume, volumeUnit, (input.choke_size ?? '').trim().slice(0, 60), cylinderId, cylinderNumber, (input.receiver_name ?? '').trim().slice(0, 120), (input.status_code ?? existing.status_code).trim().slice(0, 40), (input.notes ?? '').trim().slice(0, 1500), qrEnabled, now, sampleId);
        refreshSampleQrPayload(db, sampleId);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'SAMPLE_UPDATED',
            targetType: 'sample',
            targetId: String(sampleId),
            details: { sample_number: sampleNumber, sample_type_code: sampleTypeCode },
        });
    })();
    return fetchEnrichedSampleRow(db, sampleId);
}
export function softDeleteSample(db, token, sampleId) {
    const ctx = assertPermission(db, token, 'samples.delete');
    const existing = db
        .prepare(`SELECT * FROM samples WHERE id = ? AND deleted_at IS NULL`)
        .get(sampleId);
    if (!existing) {
        throw new AppServiceError('العينة المطلوبة غير موجودة.', 404, 'SAMPLE_NOT_FOUND');
    }
    const activeAnalysis = db
        .prepare(`SELECT id FROM pvt_analyses WHERE sample_id = ? AND deleted_at IS NULL LIMIT 1`)
        .get(sampleId);
    if (activeAnalysis) {
        throw new AppServiceError('لا يمكن حذف العينة لوجود تحاليل PVT نشطة مرتبطة بها.', 409, 'SAMPLE_HAS_ANALYSES');
    }
    const now = new Date().toISOString();
    db.transaction(() => {
        db.prepare(`UPDATE samples SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(now, now, sampleId);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'SAMPLE_SOFT_DELETED',
            targetType: 'sample',
            targetId: String(sampleId),
            details: { sample_number: existing.sample_number },
        });
    })();
}
export function addCustodyTransfer(db, token, sampleId, input) {
    const ctx = assertPermission(db, token, 'samples.custody');
    const sample = db
        .prepare(`SELECT id, sample_number FROM samples WHERE id = ? AND deleted_at IS NULL`)
        .get(sampleId);
    if (!sample) {
        throw new AppServiceError('العينة المطلوبة غير موجودة.', 404, 'SAMPLE_NOT_FOUND');
    }
    if (!VALID_CUSTODY_STAGES.includes(input.stage)) {
        throw new AppServiceError('مرحلة سلسلة الحيازة غير صالحة.', 400, 'INVALID_CUSTODY_STAGE');
    }
    const responsible = validateNonEmptyText(input.responsible_person, 'الشخص المسؤول', 2, 120);
    const fromLocation = (input.from_location ?? '').trim().slice(0, 150);
    const toLocation = (input.to_location ?? '').trim().slice(0, 150);
    const notes = (input.notes ?? '').trim().slice(0, 600);
    const now = new Date().toISOString();
    const transferTs = input.transfer_timestamp && input.transfer_timestamp.trim() !== ''
        ? input.transfer_timestamp.trim().slice(0, 40)
        : now;
    const insertedId = db.transaction(() => {
        const res = db
            .prepare(`
        INSERT INTO sample_custody_logs (
          sample_id, stage, from_location, to_location, responsible_person,
          transfer_timestamp, notes, recorded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
            .run(sampleId, input.stage, fromLocation, toLocation, responsible, transferTs, notes, ctx.user.id, now);
        db.prepare(`UPDATE samples SET updated_at = ? WHERE id = ?`).run(now, sampleId);
        const id = Number(res.lastInsertRowid);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'SAMPLE_CUSTODY_ADDED',
            targetType: 'sample',
            targetId: String(sampleId),
            details: {
                sample_number: sample.sample_number,
                stage: input.stage,
                responsible_person: responsible,
                to_location: toLocation,
            },
        });
        return id;
    })();
    return db
        .prepare(`
      SELECT l.*, COALESCE(u.username, '') AS recorded_by_username
      FROM sample_custody_logs l
      LEFT JOIN users u ON u.id = l.recorded_by
      WHERE l.id = ?
    `)
        .get(insertedId);
}
export function recordSampleQcCheck(db, token, sampleId, input) {
    const ctx = assertPermission(db, token, 'samples.qc');
    const existing = db
        .prepare(`SELECT id, sample_number FROM samples WHERE id = ? AND deleted_at IS NULL`)
        .get(sampleId);
    if (!existing) {
        throw new AppServiceError('العينة المطلوبة غير موجودة.', 404, 'SAMPLE_NOT_FOUND');
    }
    if (!VALID_QC_STATES.includes(input.qc_status) ||
        !VALID_QC_STATES.includes(input.qc_leak_check) ||
        !VALID_QC_STATES.includes(input.qc_pressure_check)) {
        throw new AppServiceError('حالة فحص الجودة غير صالحة.', 400, 'INVALID_QC_STATE');
    }
    const checkedBy = (input.qc_checked_by ?? ctx.user.full_name).trim().slice(0, 120) || ctx.user.full_name;
    const qcNotes = (input.qc_notes ?? '').trim().slice(0, 1000);
    const now = new Date().toISOString();
    db.transaction(() => {
        db.prepare(`
      UPDATE samples
      SET qc_status = ?, qc_leak_check = ?, qc_pressure_check = ?,
          qc_checked_by = ?, qc_checked_at = ?, qc_notes = ?, updated_at = ?
      WHERE id = ?
    `).run(input.qc_status, input.qc_leak_check, input.qc_pressure_check, checkedBy, now, qcNotes, now, sampleId);
        refreshSampleQrPayload(db, sampleId);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'SAMPLE_QC_UPDATED',
            targetType: 'sample',
            targetId: String(sampleId),
            details: {
                sample_number: existing.sample_number,
                qc_status: input.qc_status,
                qc_leak_check: input.qc_leak_check,
                qc_pressure_check: input.qc_pressure_check,
            },
        });
    })();
    return fetchEnrichedSampleRow(db, sampleId);
}
export function toggleSampleQr(db, token, sampleId, enabled) {
    const ctx = assertPermission(db, token, 'samples.update');
    const existing = db
        .prepare(`SELECT id, sample_number FROM samples WHERE id = ? AND deleted_at IS NULL`)
        .get(sampleId);
    if (!existing) {
        throw new AppServiceError('العينة المطلوبة غير موجودة.', 404, 'SAMPLE_NOT_FOUND');
    }
    const now = new Date().toISOString();
    db.transaction(() => {
        db.prepare(`UPDATE samples SET qr_enabled = ?, updated_at = ? WHERE id = ?`).run(enabled ? 1 : 0, now, sampleId);
        refreshSampleQrPayload(db, sampleId);
        recordAuditLog(db, {
            userId: ctx.user.id,
            usernameSnapshot: ctx.user.username,
            action: 'SAMPLE_QR_TOGGLED',
            targetType: 'sample',
            targetId: String(sampleId),
            details: { sample_number: existing.sample_number, qr_enabled: enabled },
        });
    })();
    return fetchEnrichedSampleRow(db, sampleId);
}
export function lookupSampleByQrScan(db, token, rawScanText) {
    assertPermission(db, token, 'samples.view');
    const parsed = parseScannedQrCode(rawScanText);
    if (!parsed.sampleNumber) {
        return { matchedSample: null, parsed };
    }
    const row = db
        .prepare(`SELECT id FROM samples WHERE sample_number = ? COLLATE NOCASE AND deleted_at IS NULL`)
        .get(parsed.sampleNumber);
    if (!row) {
        return { matchedSample: null, parsed };
    }
    return {
        matchedSample: fetchEnrichedSampleRow(db, row.id) ?? null,
        parsed,
    };
}
