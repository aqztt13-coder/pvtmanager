import type { SqliteDb } from '../db/connection.ts';
import {
  normalizeBoundedInteger,
validateNonEmptyText } from '../security.ts';
import {
  AppServiceError,
  type DensityUnit,
  type LabAttachmentRecord,
  type PaginatedResult,
  type PressureUnit,
  type PvtAnalysisRecord,
  type PvtAnalysisType,
  type PvtStageMeasurement,
  type TempUnit,
  type VolumeUnit,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

const VALID_PVT_TYPES: PvtAnalysisType[] = ['CME', 'DLE', 'CCE', 'CVD', 'CMD'];

function parseOptionalNumber(val: unknown, labelAr: string): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) {
    throw new AppServiceError(
      `القيمة المدخلة في (${labelAr}) يجب أن تكون رقماً صالحاً.`,
      400,
      'INVALID_NUMERIC'
    );
  }
  return n;
}

function validateMeasurements(rawRows: unknown): PvtStageMeasurement[] {
  if (!Array.isArray(rawRows)) {
    return [];
  }
  return rawRows.map((item, idx) => {
    const r = (item ?? {}) as Record<string, unknown>;
    return {
      stage_no:
        Number.isFinite(Number(r.stage_no)) && Number(r.stage_no) > 0
          ? Math.floor(Number(r.stage_no))
          : idx + 1,
      pressure: parseOptionalNumber(r.pressure, `ضغط المرحلة ${idx + 1}`),
      pressure_unit: r.pressure_unit === 'bar' ? 'bar' : 'psi',
      temperature: parseOptionalNumber(r.temperature, `حرارة المرحلة ${idx + 1}`),
      temperature_unit: r.temperature_unit === 'C' ? 'C' : 'F',
      liquid_volume: parseOptionalNumber(r.liquid_volume, `حجم السائل ${idx + 1}`),
      gas_volume: parseOptionalNumber(r.gas_volume, `حجم الغاز ${idx + 1}`),
      total_volume: parseOptionalNumber(r.total_volume, `الحجم الكلي ${idx + 1}`),
      volume_unit: r.volume_unit === 'bbl' ? 'bbl' : 'cc',
      relative_volume: parseOptionalNumber(r.relative_volume, `الحجم النسبي ${idx + 1}`),
      oil_fvf_bo: parseOptionalNumber(r.oil_fvf_bo, `معامل التكوين Bo ${idx + 1}`),
      solution_gor_rs: parseOptionalNumber(r.solution_gor_rs, `نسبة الغاز المذاب Rs ${idx + 1}`),
      z_factor: parseOptionalNumber(r.z_factor, `معامل الانضغاطية Z ${idx + 1}`),
      density: parseOptionalNumber(r.density, `الكثافة ${idx + 1}`),
      viscosity_cp: parseOptionalNumber(r.viscosity_cp, `اللزوجة ${idx + 1}`),
      notes: typeof r.notes === 'string' ? r.notes.trim().slice(0, 300) : '',
    };
  });
}

function hydrateAnalysisRow(
  row: PvtAnalysisRecord
): PvtAnalysisRecord {
  let measurements: PvtStageMeasurement[] = [];
  try {
    measurements = JSON.parse(row.measurements_json) as PvtStageMeasurement[];
  } catch {
    measurements = [];
  }
  return {
    ...row,
    measurements,
  };
}

export interface PvtQueryParams {
  search?: string;
  analysisType?: PvtAnalysisType | 'all';
  sampleId?: number;
  fieldId?: number;
  wellId?: number;
  page?: number;
  pageSize?: number;
}

export function listPvtAnalyses(
  db: SqliteDb,
  token: string | undefined,
  params: PvtQueryParams
): PaginatedResult<PvtAnalysisRecord> {
  assertPermission(db, token, 'pvt.view');

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 15, 5, 100);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['p.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.analysisType && params.analysisType !== 'all') {
    where.push('p.analysis_type = ?');
    bind.push(params.analysisType);
  }
  if (params.sampleId && Number.isFinite(params.sampleId)) {
    where.push('p.sample_id = ?');
    bind.push(params.sampleId);
  }
  if (params.fieldId && Number.isFinite(params.fieldId)) {
    where.push('p.field_id = ?');
    bind.push(params.fieldId);
  }
  if (params.wellId && Number.isFinite(params.wellId)) {
    where.push('p.well_id = ?');
    bind.push(params.wellId);
  }
  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(
      `(p.analysis_number LIKE ? OR s.sample_number LIKE ? OR f.name LIKE ? OR w.well_name LIKE ? OR p.tester_name LIKE ?)`
    );
    bind.push(p, p, p, p, p);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;

  const totalRow = db
    .prepare(
      `
      SELECT COUNT(*) AS total
      FROM pvt_analyses p
      JOIN samples s ON s.id = p.sample_id
      JOIN fields f ON f.id = p.field_id
      JOIN wells w ON w.id = p.well_id
      ${whereSql}
    `
    )
    .get(...bind) as { total: number };

  const rows = db
    .prepare(
      `
      SELECT
        p.*,
        s.sample_number,
        f.name AS field_name,
        w.well_name,
        (SELECT COUNT(*) FROM lab_attachments a WHERE a.entity_type = 'pvt_analysis' AND a.entity_id = p.id) AS attachments_count
      FROM pvt_analyses p
      JOIN samples s ON s.id = p.sample_id
      JOIN fields f ON f.id = p.field_id
      JOIN wells w ON w.id = p.well_id
      ${whereSql}
      ORDER BY p.test_date DESC, p.id DESC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as PvtAnalysisRecord[];

  return {
    items: rows.map(hydrateAnalysisRow),
    total: totalRow.total,
    page,
    pageSize,
  };
}

export function getPvtAnalysisDetail(
  db: SqliteDb,
  token: string | undefined,
  analysisId: number
): {
  analysis: PvtAnalysisRecord;
  attachments: LabAttachmentRecord[];
} {
  assertPermission(db, token, 'pvt.view');

  const row = db
    .prepare(
      `
      SELECT
        p.*,
        s.sample_number,
        f.name AS field_name,
        w.well_name,
        (SELECT COUNT(*) FROM lab_attachments a WHERE a.entity_type = 'pvt_analysis' AND a.entity_id = p.id) AS attachments_count
      FROM pvt_analyses p
      JOIN samples s ON s.id = p.sample_id
      JOIN fields f ON f.id = p.field_id
      JOIN wells w ON w.id = p.well_id
      WHERE p.id = ? AND p.deleted_at IS NULL
    `
    )
    .get(analysisId) as PvtAnalysisRecord | undefined;

  if (!row) {
    throw new AppServiceError('تحليل PVT المطلوب غير موجود.', 404, 'PVT_NOT_FOUND');
  }

  const attachments = db
    .prepare(
      `
      SELECT a.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM lab_attachments a
      LEFT JOIN users u ON u.id = a.uploaded_by
      WHERE a.entity_type = 'pvt_analysis' AND a.entity_id = ?
      ORDER BY a.id DESC
    `
    )
    .all(analysisId) as LabAttachmentRecord[];

  return {
    analysis: hydrateAnalysisRow(row),
    attachments,
  };
}

export function comparePvtAnalyses(
  db: SqliteDb,
  token: string | undefined,
  analysisIds: number[]
): PvtAnalysisRecord[] {
  assertPermission(db, token, 'pvt.view');
  const cleanIds = Array.from(
    new Set(analysisIds.map((id) => Math.floor(Number(id))).filter((id) => Number.isFinite(id) && id > 0))
  ).slice(0, 4);

  if (cleanIds.length < 2) {
    throw new AppServiceError(
      'يرجى تحديد تحليلين على الأقل لإجراء المقارنة.',
      400,
      'COMPARE_MIN_TWO'
    );
  }

  const placeholders = cleanIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `
      SELECT
        p.*,
        s.sample_number,
        f.name AS field_name,
        w.well_name
      FROM pvt_analyses p
      JOIN samples s ON s.id = p.sample_id
      JOIN fields f ON f.id = p.field_id
      JOIN wells w ON w.id = p.well_id
      WHERE p.id IN (${placeholders}) AND p.deleted_at IS NULL
      ORDER BY p.test_date DESC, p.id DESC
    `
    )
    .all(...cleanIds) as PvtAnalysisRecord[];

  return rows.map(hydrateAnalysisRow);
}

export interface UpsertPvtInput {
  analysis_number: string;
  sample_id: number;
  analysis_type: PvtAnalysisType;
  test_date: string;
  reservoir_temperature?: number | null;
  reservoir_temperature_unit?: TempUnit;
  initial_pressure?: number | null;
  initial_pressure_unit?: PressureUnit;
  saturation_pressure?: number | null;
  saturation_pressure_unit?: PressureUnit;
  sample_volume?: number | null;
  sample_volume_unit?: VolumeUnit;
  density?: number | null;
  density_unit?: DensityUnit;
  api_gravity?: number | null;
  measurements?: PvtStageMeasurement[];
  tester_name?: string;
  notes?: string;
}

export function createPvtAnalysis(
  db: SqliteDb,
  token: string | undefined,
  input: UpsertPvtInput
): PvtAnalysisRecord {
  const ctx = assertPermission(db, token, 'pvt.create');

  const analysisNumber = validateNonEmptyText(
    input.analysis_number,
    'رقم التحليل',
    2,
    60
  ).toUpperCase();

  if (!VALID_PVT_TYPES.includes(input.analysis_type)) {
    throw new AppServiceError(
      'نوع تحليل PVT غير مدعوم. الأنواع المعتمدة: CME, DLE, CCE, CVD, CMD.',
      400,
      'INVALID_PVT_TYPE'
    );
  }

  const testDate = validateNonEmptyText(input.test_date, 'تاريخ التحليل', 8, 30);

  const sampleId = Math.floor(Number(input.sample_id));
  const sample = db
    .prepare(
      `SELECT id, field_id, well_id FROM samples WHERE id = ? AND deleted_at IS NULL`
    )
    .get(sampleId) as { id: number; field_id: number; well_id: number } | undefined;
  if (!sample) {
    throw new AppServiceError('العينة المرتبطة غير موجودة.', 404, 'SAMPLE_NOT_FOUND');
  }

  const dup = db
    .prepare(`SELECT id FROM pvt_analyses WHERE analysis_number = ? COLLATE NOCASE`)
    .get(analysisNumber) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد تحليل PVT مسجل بنفس الرقم (أو في سلة المحذوفات).',
      409,
      'DUPLICATE_ANALYSIS_NUMBER'
    );
  }

  const resTemp = parseOptionalNumber(input.reservoir_temperature, 'درجة حرارة المكمن');
  const resTempUnit: TempUnit = input.reservoir_temperature_unit === 'C' ? 'C' : 'F';
  const initPress = parseOptionalNumber(input.initial_pressure, 'الضغط الابتدائي');
  const initPressUnit: PressureUnit = input.initial_pressure_unit === 'bar' ? 'bar' : 'psi';
  const satPress = parseOptionalNumber(input.saturation_pressure, 'ضغط التشبع');
  const satPressUnit: PressureUnit = input.saturation_pressure_unit === 'bar' ? 'bar' : 'psi';
  const sampleVol = parseOptionalNumber(input.sample_volume, 'حجم العينة');
  const sampleVolUnit: VolumeUnit = input.sample_volume_unit === 'bbl' ? 'bbl' : 'cc';
  const density = parseOptionalNumber(input.density, 'الكثافة');
  const densityUnit: DensityUnit = input.density_unit === 'kg/m3' ? 'kg/m3' : 'g/cc';
  const apiGravity = parseOptionalNumber(input.api_gravity, 'درجة API');
  const measurements = validateMeasurements(input.measurements ?? []);
  const testerName = (input.tester_name ?? '').trim().slice(0, 120);
  const notes = (input.notes ?? '').trim().slice(0, 2000);

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO pvt_analyses (
          analysis_number, sample_id, field_id, well_id, analysis_type, test_date,
          reservoir_temperature, reservoir_temperature_unit,
          initial_pressure, initial_pressure_unit,
          saturation_pressure, saturation_pressure_unit,
          sample_volume, sample_volume_unit,
          density, density_unit, api_gravity,
          measurements_json, tester_name, notes,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?, ?,
          ?, ?, ?,
          ?, ?, ?, NULL
        )
      `
      )
      .run(
        analysisNumber,
        sample.id,
        sample.field_id,
        sample.well_id,
        input.analysis_type,
        testDate,
        resTemp,
        resTempUnit,
        initPress,
        initPressUnit,
        satPress,
        satPressUnit,
        sampleVol,
        sampleVolUnit,
        density,
        densityUnit,
        apiGravity,
        JSON.stringify(measurements),
        testerName,
        notes,
        ctx.user.id,
        now,
        now
      );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'PVT_CREATED',
      targetType: 'pvt_analysis',
      targetId: String(id),
      details: {
        analysis_number: analysisNumber,
        analysis_type: input.analysis_type,
        sample_id: sample.id,
        stages_count: measurements.length,
      },
    });
    return id;
  })();

  return getPvtAnalysisDetail(db, token, insertedId).analysis;
}

export function updatePvtAnalysis(
  db: SqliteDb,
  token: string | undefined,
  analysisId: number,
  input: UpsertPvtInput
): PvtAnalysisRecord {
  const ctx = assertPermission(db, token, 'pvt.update');
  const existing = db
    .prepare(`SELECT * FROM pvt_analyses WHERE id = ? AND deleted_at IS NULL`)
    .get(analysisId) as PvtAnalysisRecord | undefined;
  if (!existing) {
    throw new AppServiceError('تحليل PVT المطلوب غير موجود.', 404, 'PVT_NOT_FOUND');
  }

  const analysisNumber = validateNonEmptyText(
    input.analysis_number,
    'رقم التحليل',
    2,
    60
  ).toUpperCase();

  if (!VALID_PVT_TYPES.includes(input.analysis_type)) {
    throw new AppServiceError('نوع تحليل PVT غير مدعوم.', 400, 'INVALID_PVT_TYPE');
  }

  const testDate = validateNonEmptyText(input.test_date, 'تاريخ التحليل', 8, 30);

  const sampleId = Math.floor(Number(input.sample_id));
  const sample = db
    .prepare(
      `SELECT id, field_id, well_id FROM samples WHERE id = ? AND deleted_at IS NULL`
    )
    .get(sampleId) as { id: number; field_id: number; well_id: number } | undefined;
  if (!sample) {
    throw new AppServiceError('العينة المرتبطة غير موجودة.', 404, 'SAMPLE_NOT_FOUND');
  }

  const dup = db
    .prepare(`SELECT id FROM pvt_analyses WHERE analysis_number = ? COLLATE NOCASE AND id != ?`)
    .get(analysisNumber, analysisId) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد تحليل PVT آخر مسجل بنفس الرقم.',
      409,
      'DUPLICATE_ANALYSIS_NUMBER'
    );
  }

  const resTemp = parseOptionalNumber(input.reservoir_temperature, 'درجة حرارة المكمن');
  const resTempUnit: TempUnit = input.reservoir_temperature_unit === 'C' ? 'C' : 'F';
  const initPress = parseOptionalNumber(input.initial_pressure, 'الضغط الابتدائي');
  const initPressUnit: PressureUnit = input.initial_pressure_unit === 'bar' ? 'bar' : 'psi';
  const satPress = parseOptionalNumber(input.saturation_pressure, 'ضغط التشبع');
  const satPressUnit: PressureUnit = input.saturation_pressure_unit === 'bar' ? 'bar' : 'psi';
  const sampleVol = parseOptionalNumber(input.sample_volume, 'حجم العينة');
  const sampleVolUnit: VolumeUnit = input.sample_volume_unit === 'bbl' ? 'bbl' : 'cc';
  const density = parseOptionalNumber(input.density, 'الكثافة');
  const densityUnit: DensityUnit = input.density_unit === 'kg/m3' ? 'kg/m3' : 'g/cc';
  const apiGravity = parseOptionalNumber(input.api_gravity, 'درجة API');
  const measurements = validateMeasurements(input.measurements ?? []);
  const testerName = (input.tester_name ?? '').trim().slice(0, 120);
  const notes = (input.notes ?? '').trim().slice(0, 2000);

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `
      UPDATE pvt_analyses
      SET analysis_number = ?, sample_id = ?, field_id = ?, well_id = ?,
          analysis_type = ?, test_date = ?,
          reservoir_temperature = ?, reservoir_temperature_unit = ?,
          initial_pressure = ?, initial_pressure_unit = ?,
          saturation_pressure = ?, saturation_pressure_unit = ?,
          sample_volume = ?, sample_volume_unit = ?,
          density = ?, density_unit = ?, api_gravity = ?,
          measurements_json = ?, tester_name = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      analysisNumber,
      sample.id,
      sample.field_id,
      sample.well_id,
      input.analysis_type,
      testDate,
      resTemp,
      resTempUnit,
      initPress,
      initPressUnit,
      satPress,
      satPressUnit,
      sampleVol,
      sampleVolUnit,
      density,
      densityUnit,
      apiGravity,
      JSON.stringify(measurements),
      testerName,
      notes,
      now,
      analysisId
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'PVT_UPDATED',
      targetType: 'pvt_analysis',
      targetId: String(analysisId),
      details: {
        analysis_number: analysisNumber,
        analysis_type: input.analysis_type,
        stages_count: measurements.length,
      },
    });
  })();

  return getPvtAnalysisDetail(db, token, analysisId).analysis;
}

export function softDeletePvtAnalysis(
  db: SqliteDb,
  token: string | undefined,
  analysisId: number
): void {
  const ctx = assertPermission(db, token, 'pvt.delete');
  const existing = db
    .prepare(`SELECT * FROM pvt_analyses WHERE id = ? AND deleted_at IS NULL`)
    .get(analysisId) as PvtAnalysisRecord | undefined;
  if (!existing) {
    throw new AppServiceError('تحليل PVT المطلوب غير موجود.', 404, 'PVT_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE pvt_analyses SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      analysisId
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'PVT_SOFT_DELETED',
      targetType: 'pvt_analysis',
      targetId: String(analysisId),
      details: { analysis_number: existing.analysis_number },
    });
  })();
}
