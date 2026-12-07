import type { SqliteDb } from '../db/connection.ts';
import {
  normalizeBoundedInteger,
validateNonEmptyText } from '../security.ts';
import {
  AppServiceError,
  type CylinderRecord,
  type CylinderStatus,
  type CylinderType,
  type PaginatedResult,
  type PressureUnit,
  type VolumeUnit,
} from '../types.ts';
import { computeCylinderHydroState } from '../units.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

const VALID_CYLINDER_TYPES: CylinderType[] = [
  'bottom_hole',
  'shipping',
  'separator',
  'general',
];
const VALID_CYLINDER_STATUSES: CylinderStatus[] = [
  'available',
  'in_use',
  'maintenance',
  'retired',
];

export function getHydroAlertWindowDays(db: SqliteDb): number {
  const row = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'hydro_alert_days'`)
    .get() as { value: string } | undefined;
  const parsed = row ? Number.parseInt(row.value, 10) : 30;
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 365 ? parsed : 30;
}

function enrichCylinder(
  row: Omit<CylinderRecord, 'hydro_state' | 'days_until_expiry'>,
  alertDays: number
): CylinderRecord {
  const hydro = computeCylinderHydroState(row.hydro_test_expiry_date, alertDays);
  return {
    ...row,
    hydro_state: hydro.hydro_state,
    days_until_expiry: hydro.days_until_expiry,
  };
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) {
    throw new AppServiceError('القيمة الرقمية المدخلة غير صالحة.', 400, 'INVALID_NUMBER');
  }
  return n;
}

function validateIsoDateString(val: unknown, labelAr: string): string {
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    throw new AppServiceError(
      `حقل (${labelAr}) يجب أن يكون بصيغة تاريخ صالحة (YYYY-MM-DD).`,
      400,
      'INVALID_DATE'
    );
  }
  return val.trim();
}

export interface CylindersQueryParams {
  search?: string;
  hydroFilter?: 'all' | 'expired' | 'expiring_soon' | 'valid';
  status?: CylinderStatus | 'all';
  page?: number;
  pageSize?: number;
}

export function listCylinders(
  db: SqliteDb,
  token: string | undefined,
  params: CylindersQueryParams
): PaginatedResult<CylinderRecord> {
  assertPermission(db, token, 'cylinders.view');

  const alertDays = getHydroAlertWindowDays(db);
  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 20, 5, 100);

  const where: string[] = ['deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.status && params.status !== 'all') {
    where.push('status = ?');
    bind.push(params.status);
  }

  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(`(cylinder_code LIKE ? OR serial_number LIKE ? OR notes LIKE ?)`);
    bind.push(p, p, p);
  }

  const rows = db
    .prepare(
      `
      SELECT * FROM cylinders
      WHERE ${where.join(' AND ')}
      ORDER BY hydro_test_expiry_date ASC, id DESC
    `
    )
    .all(...bind) as Array<Omit<CylinderRecord, 'hydro_state' | 'days_until_expiry'>>;

  let enriched = rows.map((r) => enrichCylinder(r, alertDays));

  if (params.hydroFilter && params.hydroFilter !== 'all') {
    enriched = enriched.filter((c) => c.hydro_state === params.hydroFilter);
  }

  const total = enriched.length;
  const offset = (page - 1) * pageSize;
  const items = enriched.slice(offset, offset + pageSize);

  return { items, total, page, pageSize };
}

export function createCylinder(
  db: SqliteDb,
  token: string | undefined,
  input: {
    cylinder_code: string;
    serial_number?: string;
    cylinder_type: CylinderType;
    capacity_value?: number | null;
    capacity_unit?: VolumeUnit;
    working_pressure?: number | null;
    working_pressure_unit?: PressureUnit;
    last_hydro_test_date?: string | null;
    hydro_test_expiry_date: string;
    status?: CylinderStatus;
    notes?: string;
  }
): CylinderRecord {
  const ctx = assertPermission(db, token, 'cylinders.create');
  const code = validateNonEmptyText(input.cylinder_code, 'رمز / رقم الأسطوانة', 2, 60).toUpperCase();
  const serial = (input.serial_number ?? '').trim().slice(0, 80);
  const cType: CylinderType = VALID_CYLINDER_TYPES.includes(input.cylinder_type)
    ? input.cylinder_type
    : 'bottom_hole';
  const cStatus: CylinderStatus =
    input.status && VALID_CYLINDER_STATUSES.includes(input.status)
      ? input.status
      : 'available';

  const capacityValue = parseOptionalNumber(input.capacity_value);
  const capacityUnit: VolumeUnit = input.capacity_unit === 'bbl' ? 'bbl' : 'cc';
  const workingPressure = parseOptionalNumber(input.working_pressure);
  const workingPressureUnit: PressureUnit =
    input.working_pressure_unit === 'bar' ? 'bar' : 'psi';
  const lastHydro =
    input.last_hydro_test_date && input.last_hydro_test_date.trim() !== ''
      ? validateIsoDateString(input.last_hydro_test_date, 'تاريخ آخر فحص هيدروستاتيكي')
      : null;
  const expiryHydro = validateIsoDateString(
    input.hydro_test_expiry_date,
    'تاريخ انتهاء الفحص الهيدروستاتيكي'
  );
  const notes = (input.notes ?? '').trim().slice(0, 1000);

  const dup = db
    .prepare(`SELECT id FROM cylinders WHERE cylinder_code = ? COLLATE NOCASE`)
    .get(code) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'توجد أسطوانة مسجلة بنفس الرمز (أو في سلة المحذوفات).',
      409,
      'DUPLICATE_CYLINDER'
    );
  }

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO cylinders (
          cylinder_code, serial_number, cylinder_type, capacity_value, capacity_unit,
          working_pressure, working_pressure_unit, last_hydro_test_date,
          hydro_test_expiry_date, status, notes, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        code,
        serial,
        cType,
        capacityValue,
        capacityUnit,
        workingPressure,
        workingPressureUnit,
        lastHydro,
        expiryHydro,
        cStatus,
        notes,
        ctx.user.id,
        now,
        now
      );
    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'CYLINDER_CREATED',
      targetType: 'cylinder',
      targetId: String(id),
      details: { cylinder_code: code, hydro_test_expiry_date: expiryHydro },
    });
    return id;
  })();

  const created = db
    .prepare(`SELECT * FROM cylinders WHERE id = ?`)
    .get(insertedId) as Omit<CylinderRecord, 'hydro_state' | 'days_until_expiry'>;
  return enrichCylinder(created, getHydroAlertWindowDays(db));
}

export function updateCylinder(
  db: SqliteDb,
  token: string | undefined,
  cylinderId: number,
  input: {
    cylinder_code: string;
    serial_number?: string;
    cylinder_type: CylinderType;
    capacity_value?: number | null;
    capacity_unit?: VolumeUnit;
    working_pressure?: number | null;
    working_pressure_unit?: PressureUnit;
    last_hydro_test_date?: string | null;
    hydro_test_expiry_date: string;
    status?: CylinderStatus;
    notes?: string;
  }
): CylinderRecord {
  const ctx = assertPermission(db, token, 'cylinders.update');
  const existing = db
    .prepare(`SELECT * FROM cylinders WHERE id = ? AND deleted_at IS NULL`)
    .get(cylinderId) as CylinderRecord | undefined;
  if (!existing) {
    throw new AppServiceError('الأسطوانة المطلوبة غير موجودة.', 404, 'CYLINDER_NOT_FOUND');
  }

  const code = validateNonEmptyText(input.cylinder_code, 'رمز / رقم الأسطوانة', 2, 60).toUpperCase();
  const serial = (input.serial_number ?? '').trim().slice(0, 80);
  const cType: CylinderType = VALID_CYLINDER_TYPES.includes(input.cylinder_type)
    ? input.cylinder_type
    : existing.cylinder_type;
  const cStatus: CylinderStatus =
    input.status && VALID_CYLINDER_STATUSES.includes(input.status)
      ? input.status
      : existing.status;

  const capacityValue = parseOptionalNumber(input.capacity_value);
  const capacityUnit: VolumeUnit = input.capacity_unit === 'bbl' ? 'bbl' : 'cc';
  const workingPressure = parseOptionalNumber(input.working_pressure);
  const workingPressureUnit: PressureUnit =
    input.working_pressure_unit === 'bar' ? 'bar' : 'psi';
  const lastHydro =
    input.last_hydro_test_date && input.last_hydro_test_date.trim() !== ''
      ? validateIsoDateString(input.last_hydro_test_date, 'تاريخ آخر فحص هيدروستاتيكي')
      : null;
  const expiryHydro = validateIsoDateString(
    input.hydro_test_expiry_date,
    'تاريخ انتهاء الفحص الهيدروستاتيكي'
  );
  const notes = (input.notes ?? '').trim().slice(0, 1000);

  const dup = db
    .prepare(`SELECT id FROM cylinders WHERE cylinder_code = ? COLLATE NOCASE AND id != ?`)
    .get(code, cylinderId) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'توجد أسطوانة أخرى مسجلة بنفس الرمز.',
      409,
      'DUPLICATE_CYLINDER'
    );
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `
      UPDATE cylinders
      SET cylinder_code = ?, serial_number = ?, cylinder_type = ?, capacity_value = ?,
          capacity_unit = ?, working_pressure = ?, working_pressure_unit = ?,
          last_hydro_test_date = ?, hydro_test_expiry_date = ?, status = ?, notes = ?,
          updated_at = ?
      WHERE id = ?
    `
    ).run(
      code,
      serial,
      cType,
      capacityValue,
      capacityUnit,
      workingPressure,
      workingPressureUnit,
      lastHydro,
      expiryHydro,
      cStatus,
      notes,
      now,
      cylinderId
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'CYLINDER_UPDATED',
      targetType: 'cylinder',
      targetId: String(cylinderId),
      details: { cylinder_code: code, hydro_test_expiry_date: expiryHydro, status: cStatus },
    });
  })();

  const updated = db
    .prepare(`SELECT * FROM cylinders WHERE id = ?`)
    .get(cylinderId) as Omit<CylinderRecord, 'hydro_state' | 'days_until_expiry'>;
  return enrichCylinder(updated, getHydroAlertWindowDays(db));
}

export function softDeleteCylinder(
  db: SqliteDb,
  token: string | undefined,
  cylinderId: number
): void {
  const ctx = assertPermission(db, token, 'cylinders.delete');
  const existing = db
    .prepare(`SELECT * FROM cylinders WHERE id = ? AND deleted_at IS NULL`)
    .get(cylinderId) as CylinderRecord | undefined;
  if (!existing) {
    throw new AppServiceError('الأسطوانة المطلوبة غير موجودة.', 404, 'CYLINDER_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE cylinders SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      cylinderId
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'CYLINDER_SOFT_DELETED',
      targetType: 'cylinder',
      targetId: String(cylinderId),
      details: { cylinder_code: existing.cylinder_code },
    });
  })();
}

export function getExpiringCylindersSummary(db: SqliteDb): {
  expired: CylinderRecord[];
  expiringSoon: CylinderRecord[];
} {
  const alertDays = getHydroAlertWindowDays(db);
  const rows = db
    .prepare(`SELECT * FROM cylinders WHERE deleted_at IS NULL AND status != 'retired'`)
    .all() as Array<Omit<CylinderRecord, 'hydro_state' | 'days_until_expiry'>>;
  const enriched = rows.map((r) => enrichCylinder(r, alertDays));
  return {
    expired: enriched.filter((c) => c.hydro_state === 'expired'),
    expiringSoon: enriched.filter((c) => c.hydro_state === 'expiring_soon'),
  };
}
