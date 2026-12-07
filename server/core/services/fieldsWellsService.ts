import type { SqliteDb } from '../db/connection.ts';
import {
  normalizeBoundedInteger,
validateNonEmptyText } from '../security.ts';
import {
  AppServiceError,
  type FieldRecord,
  type PaginatedResult,
  type PvtAnalysisRecord,
  type SampleRecord,
  type WellRecord,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

function validateEntityCode(raw: string, labelAr: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9._-]{2,40}$/.test(cleaned)) {
    throw new AppServiceError(
      `حقل (${labelAr}) يجب أن يتكون من 2 إلى 40 حرفاً إنجليزياً أو أرقاماً أو الرموز (. _ -).`,
      400,
      'INVALID_CODE'
    );
  }
  return cleaned;
}

export interface FieldsQueryParams {
  search?: string;
  page?: number;
  pageSize?: number;
}

export function listFields(
  db: SqliteDb,
  token: string | undefined,
  params: FieldsQueryParams
): PaginatedResult<FieldRecord> {
  assertPermission(db, token, 'fields.view');

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 20, 5, 100);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['f.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(`(f.name LIKE ? OR f.code LIKE ? OR f.location LIKE ?)`);
    bind.push(p, p, p);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM fields f ${whereSql}`)
    .get(...bind) as { total: number };

  const items = db
    .prepare(
      `
      SELECT
        f.*,
        (SELECT COUNT(*) FROM wells w WHERE w.field_id = f.id AND w.deleted_at IS NULL) AS wells_count,
        (SELECT COUNT(*) FROM samples s WHERE s.field_id = f.id AND s.deleted_at IS NULL) AS samples_count,
        (SELECT COUNT(*) FROM pvt_analyses p WHERE p.field_id = f.id AND p.deleted_at IS NULL) AS analyses_count
      FROM fields f
      ${whereSql}
      ORDER BY f.name ASC, f.id DESC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as FieldRecord[];

  return { items, total: totalRow.total, page, pageSize };
}

export function getFieldDetail(
  db: SqliteDb,
  token: string | undefined,
  fieldId: number
): {
  field: FieldRecord;
  wells: WellRecord[];
  samples: SampleRecord[];
  analyses: PvtAnalysisRecord[];
} {
  assertPermission(db, token, 'fields.view');

  const field = db
    .prepare(`SELECT * FROM fields WHERE id = ? AND deleted_at IS NULL`)
    .get(fieldId) as FieldRecord | undefined;
  if (!field) {
    throw new AppServiceError('الحقل المطلوب غير موجود.', 404, 'FIELD_NOT_FOUND');
  }

  const wells = db
    .prepare(
      `
      SELECT w.*, f.name AS field_name, f.code AS field_code,
             (SELECT COUNT(*) FROM samples s WHERE s.well_id = w.id AND s.deleted_at IS NULL) AS samples_count,
             (SELECT COUNT(*) FROM pvt_analyses p WHERE p.well_id = w.id AND p.deleted_at IS NULL) AS analyses_count
      FROM wells w
      JOIN fields f ON f.id = w.field_id
      WHERE w.field_id = ? AND w.deleted_at IS NULL
      ORDER BY w.well_name ASC
    `
    )
    .all(fieldId) as WellRecord[];

  const samples = db
    .prepare(
      `
      SELECT s.*, f.name AS field_name, f.code AS field_code, w.well_name, w.well_code
      FROM samples s
      JOIN fields f ON f.id = s.field_id
      JOIN wells w ON w.id = s.well_id
      WHERE s.field_id = ? AND s.deleted_at IS NULL
      ORDER BY s.id DESC
    `
    )
    .all(fieldId) as SampleRecord[];

  const analyses = db
    .prepare(
      `
      SELECT p.*, s.sample_number, f.name AS field_name, w.well_name
      FROM pvt_analyses p
      JOIN samples s ON s.id = p.sample_id
      JOIN fields f ON f.id = p.field_id
      JOIN wells w ON w.id = p.well_id
      WHERE p.field_id = ? AND p.deleted_at IS NULL
      ORDER BY p.test_date DESC, p.id DESC
    `
    )
    .all(fieldId) as PvtAnalysisRecord[];

  return { field, wells, samples, analyses };
}

export function createField(
  db: SqliteDb,
  token: string | undefined,
  input: {
    name: string;
    code: string;
    location?: string;
    description?: string;
    notes?: string;
  }
): FieldRecord {
  const ctx = assertPermission(db, token, 'fields.create');
  const name = validateNonEmptyText(input.name, 'اسم الحقل', 2, 120);
  const code = validateEntityCode(input.code ?? '', 'رمز الحقل');
  const location = (input.location ?? '').trim().slice(0, 180);
  const description = (input.description ?? '').trim().slice(0, 500);
  const notes = (input.notes ?? '').trim().slice(0, 1000);

  const dup = db
    .prepare(`SELECT id FROM fields WHERE code = ? COLLATE NOCASE`)
    .get(code) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد حقل مسجل بنفس الرمز (أو في سلة المحذوفات).',
      409,
      'DUPLICATE_FIELD_CODE'
    );
  }

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO fields (
          name, code, location, description, notes, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(name, code, location, description, notes, ctx.user.id, now, now);

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'FIELD_CREATED',
      targetType: 'field',
      targetId: String(id),
      details: { name, code },
    });
    return id;
  })();

  return db.prepare(`SELECT * FROM fields WHERE id = ?`).get(insertedId) as FieldRecord;
}

export function updateField(
  db: SqliteDb,
  token: string | undefined,
  fieldId: number,
  input: {
    name: string;
    code: string;
    location?: string;
    description?: string;
    notes?: string;
  }
): FieldRecord {
  const ctx = assertPermission(db, token, 'fields.update');
  const existing = db
    .prepare(`SELECT * FROM fields WHERE id = ? AND deleted_at IS NULL`)
    .get(fieldId) as FieldRecord | undefined;
  if (!existing) {
    throw new AppServiceError('الحقل المطلوب غير موجود.', 404, 'FIELD_NOT_FOUND');
  }

  const name = validateNonEmptyText(input.name, 'اسم الحقل', 2, 120);
  const code = validateEntityCode(input.code ?? '', 'رمز الحقل');
  const location = (input.location ?? '').trim().slice(0, 180);
  const description = (input.description ?? '').trim().slice(0, 500);
  const notes = (input.notes ?? '').trim().slice(0, 1000);

  const dup = db
    .prepare(`SELECT id FROM fields WHERE code = ? COLLATE NOCASE AND id != ?`)
    .get(code, fieldId) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد حقل آخر مسجل بنفس الرمز.',
      409,
      'DUPLICATE_FIELD_CODE'
    );
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `
      UPDATE fields
      SET name = ?, code = ?, location = ?, description = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(name, code, location, description, notes, now, fieldId);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'FIELD_UPDATED',
      targetType: 'field',
      targetId: String(fieldId),
      details: { name, code },
    });
  })();

  return db.prepare(`SELECT * FROM fields WHERE id = ?`).get(fieldId) as FieldRecord;
}

export function softDeleteField(
  db: SqliteDb,
  token: string | undefined,
  fieldId: number
): void {
  const ctx = assertPermission(db, token, 'fields.delete');
  const existing = db
    .prepare(`SELECT * FROM fields WHERE id = ? AND deleted_at IS NULL`)
    .get(fieldId) as FieldRecord | undefined;
  if (!existing) {
    throw new AppServiceError('الحقل المطلوب غير موجود.', 404, 'FIELD_NOT_FOUND');
  }

  const activeWell = db
    .prepare(`SELECT id FROM wells WHERE field_id = ? AND deleted_at IS NULL LIMIT 1`)
    .get(fieldId) as { id: number } | undefined;
  if (activeWell) {
    throw new AppServiceError(
      'لا يمكن حذف الحقل لوجود آبار نشطة مرتبطة به. يرجى نقل أو حذف الآبار أولاً.',
      409,
      'FIELD_HAS_WELLS'
    );
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE fields SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      fieldId
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'FIELD_SOFT_DELETED',
      targetType: 'field',
      targetId: String(fieldId),
      details: { name: existing.name, code: existing.code },
    });
  })();
}

export interface WellsQueryParams {
  fieldId?: number;
  search?: string;
  page?: number;
  pageSize?: number;
}

export function listWells(
  db: SqliteDb,
  token: string | undefined,
  params: WellsQueryParams
): PaginatedResult<WellRecord> {
  assertPermission(db, token, 'wells.view');

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 20, 5, 100);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['w.deleted_at IS NULL', 'f.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.fieldId && Number.isFinite(params.fieldId)) {
    where.push('w.field_id = ?');
    bind.push(params.fieldId);
  }

  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(
      `(w.well_name LIKE ? OR w.well_code LIKE ? OR f.name LIKE ? OR w.formation LIKE ?)`
    );
    bind.push(p, p, p, p);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;

  const totalRow = db
    .prepare(
      `
      SELECT COUNT(*) AS total
      FROM wells w
      JOIN fields f ON f.id = w.field_id
      ${whereSql}
    `
    )
    .get(...bind) as { total: number };

  const items = db
    .prepare(
      `
      SELECT
        w.*,
        f.name AS field_name,
        f.code AS field_code,
        (SELECT COUNT(*) FROM samples s WHERE s.well_id = w.id AND s.deleted_at IS NULL) AS samples_count,
        (SELECT COUNT(*) FROM pvt_analyses p WHERE p.well_id = w.id AND p.deleted_at IS NULL) AS analyses_count
      FROM wells w
      JOIN fields f ON f.id = w.field_id
      ${whereSql}
      ORDER BY f.name ASC, w.well_name ASC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as WellRecord[];

  return { items, total: totalRow.total, page, pageSize };
}

export function getWellDetail(
  db: SqliteDb,
  token: string | undefined,
  wellId: number
): {
  well: WellRecord;
  samples: SampleRecord[];
  analyses: PvtAnalysisRecord[];
} {
  assertPermission(db, token, 'wells.view');

  const well = db
    .prepare(
      `
      SELECT w.*, f.name AS field_name, f.code AS field_code
      FROM wells w
      JOIN fields f ON f.id = w.field_id
      WHERE w.id = ? AND w.deleted_at IS NULL
    `
    )
    .get(wellId) as WellRecord | undefined;
  if (!well) {
    throw new AppServiceError('البئر المطلوب غير موجود.', 404, 'WELL_NOT_FOUND');
  }

  const samples = db
    .prepare(
      `
      SELECT s.*, f.name AS field_name, f.code AS field_code, w.well_name, w.well_code
      FROM samples s
      JOIN fields f ON f.id = s.field_id
      JOIN wells w ON w.id = s.well_id
      WHERE s.well_id = ? AND s.deleted_at IS NULL
      ORDER BY s.id DESC
    `
    )
    .all(wellId) as SampleRecord[];

  const analyses = db
    .prepare(
      `
      SELECT p.*, s.sample_number, f.name AS field_name, w.well_name
      FROM pvt_analyses p
      JOIN samples s ON s.id = p.sample_id
      JOIN fields f ON f.id = p.field_id
      JOIN wells w ON w.id = p.well_id
      WHERE p.well_id = ? AND p.deleted_at IS NULL
      ORDER BY p.test_date DESC, p.id DESC
    `
    )
    .all(wellId) as PvtAnalysisRecord[];

  return { well, samples, analyses };
}

export function createWell(
  db: SqliteDb,
  token: string | undefined,
  input: {
    field_id: number;
    well_name: string;
    well_code: string;
    well_type?: string;
    formation?: string;
    status?: string;
    additional_info?: string;
  }
): WellRecord {
  const ctx = assertPermission(db, token, 'wells.create');
  const fieldId = Math.floor(Number(input.field_id));
  const field = db
    .prepare(`SELECT id, name FROM fields WHERE id = ? AND deleted_at IS NULL`)
    .get(fieldId) as { id: number; name: string } | undefined;
  if (!field) {
    throw new AppServiceError('الحقل المحدد غير موجود.', 404, 'FIELD_NOT_FOUND');
  }

  const wellName = validateNonEmptyText(input.well_name, 'اسم / رقم البئر', 1, 120);
  const wellCode = validateEntityCode(input.well_code ?? '', 'رمز البئر');
  const wellType = (input.well_type ?? '').trim().slice(0, 80);
  const formation = (input.formation ?? '').trim().slice(0, 120);
  const status = (input.status ?? '').trim().slice(0, 80);
  const additionalInfo = (input.additional_info ?? '').trim().slice(0, 1000);

  const dup = db
    .prepare(`SELECT id FROM wells WHERE well_code = ? COLLATE NOCASE`)
    .get(wellCode) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد بئر مسجل بنفس الرمز (أو في سلة المحذوفات).',
      409,
      'DUPLICATE_WELL_CODE'
    );
  }

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO wells (
          field_id, well_name, well_code, well_type, formation, status,
          additional_info, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        fieldId,
        wellName,
        wellCode,
        wellType,
        formation,
        status,
        additionalInfo,
        ctx.user.id,
        now,
        now
      );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'WELL_CREATED',
      targetType: 'well',
      targetId: String(id),
      details: { field_id: fieldId, well_name: wellName, well_code: wellCode },
    });
    return id;
  })();

  return db
    .prepare(
      `
      SELECT w.*, f.name AS field_name, f.code AS field_code
      FROM wells w JOIN fields f ON f.id = w.field_id
      WHERE w.id = ?
    `
    )
    .get(insertedId) as WellRecord;
}

export function updateWell(
  db: SqliteDb,
  token: string | undefined,
  wellId: number,
  input: {
    field_id: number;
    well_name: string;
    well_code: string;
    well_type?: string;
    formation?: string;
    status?: string;
    additional_info?: string;
  }
): WellRecord {
  const ctx = assertPermission(db, token, 'wells.update');
  const existing = db
    .prepare(`SELECT * FROM wells WHERE id = ? AND deleted_at IS NULL`)
    .get(wellId) as WellRecord | undefined;
  if (!existing) {
    throw new AppServiceError('البئر المطلوب غير موجود.', 404, 'WELL_NOT_FOUND');
  }

  const fieldId = Math.floor(Number(input.field_id));
  const field = db
    .prepare(`SELECT id FROM fields WHERE id = ? AND deleted_at IS NULL`)
    .get(fieldId) as { id: number } | undefined;
  if (!field) {
    throw new AppServiceError('الحقل المحدد غير موجود.', 404, 'FIELD_NOT_FOUND');
  }

  const wellName = validateNonEmptyText(input.well_name, 'اسم / رقم البئر', 1, 120);
  const wellCode = validateEntityCode(input.well_code ?? '', 'رمز البئر');
  const wellType = (input.well_type ?? '').trim().slice(0, 80);
  const formation = (input.formation ?? '').trim().slice(0, 120);
  const status = (input.status ?? '').trim().slice(0, 80);
  const additionalInfo = (input.additional_info ?? '').trim().slice(0, 1000);

  const dup = db
    .prepare(`SELECT id FROM wells WHERE well_code = ? COLLATE NOCASE AND id != ?`)
    .get(wellCode, wellId) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد بئر آخر مسجل بنفس الرمز.',
      409,
      'DUPLICATE_WELL_CODE'
    );
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `
      UPDATE wells
      SET field_id = ?, well_name = ?, well_code = ?, well_type = ?, formation = ?,
          status = ?, additional_info = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      fieldId,
      wellName,
      wellCode,
      wellType,
      formation,
      status,
      additionalInfo,
      now,
      wellId
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'WELL_UPDATED',
      targetType: 'well',
      targetId: String(wellId),
      details: { field_id: fieldId, well_name: wellName, well_code: wellCode },
    });
  })();

  return db
    .prepare(
      `
      SELECT w.*, f.name AS field_name, f.code AS field_code
      FROM wells w JOIN fields f ON f.id = w.field_id
      WHERE w.id = ?
    `
    )
    .get(wellId) as WellRecord;
}

export function softDeleteWell(
  db: SqliteDb,
  token: string | undefined,
  wellId: number
): void {
  const ctx = assertPermission(db, token, 'wells.delete');
  const existing = db
    .prepare(`SELECT * FROM wells WHERE id = ? AND deleted_at IS NULL`)
    .get(wellId) as WellRecord | undefined;
  if (!existing) {
    throw new AppServiceError('البئر المطلوب غير موجود.', 404, 'WELL_NOT_FOUND');
  }

  const activeSample = db
    .prepare(`SELECT id FROM samples WHERE well_id = ? AND deleted_at IS NULL LIMIT 1`)
    .get(wellId) as { id: number } | undefined;
  if (activeSample) {
    throw new AppServiceError(
      'لا يمكن حذف البئر لوجود عينات نشطة مرتبطة به. يرجى أرشفة أو حذف العينات أولاً.',
      409,
      'WELL_HAS_SAMPLES'
    );
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE wells SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      wellId
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'WELL_SOFT_DELETED',
      targetType: 'well',
      targetId: String(wellId),
      details: { well_name: existing.well_name, well_code: existing.well_code },
    });
  })();
}
