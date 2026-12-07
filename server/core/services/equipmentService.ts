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
  type EquipmentAlertState,
  type EquipmentAttachmentCategory,
  type EquipmentAttachmentRecord,
  type EquipmentFaultRecord,
  type EquipmentMaintenanceRecord,
  type EquipmentOperationalStatus,
  type EquipmentRecord,
  type EquipmentSparePartRecord,
  type EquipmentTransferRecord,
  type FaultResolutionStatus,
  type FaultSeverity,
  type MaintenanceRecordType,
  type PaginatedResult,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { computeDaysUntil } from './employeeFilesService.ts';
import { assertPermission } from './rbacService.ts';

const VALID_STATUSES: EquipmentOperationalStatus[] = [
  'operational',
  'maintenance',
  'calibration_due',
  'out_of_service',
  'retired',
];
const VALID_MAINT_TYPES: MaintenanceRecordType[] = [
  'periodic_maintenance',
  'emergency_maintenance',
  'calibration',
];
const VALID_SEVERITIES: FaultSeverity[] = ['low', 'medium', 'high', 'critical'];
const VALID_FAULT_STATUS: FaultResolutionStatus[] = [
  'open',
  'investigating',
  'resolved',
];
const VALID_ATTACH_CATS: EquipmentAttachmentCategory[] = [
  'manual',
  'certificate',
  'inspection',
  'other',
];

const EQUIP_ALERT_DAYS = 30;

function computeAlertState(dateStr: string | null | undefined): {
  state: EquipmentAlertState;
  days: number | null;
} {
  const days = computeDaysUntil(dateStr);
  if (days === null) return { state: 'ok', days: null };
  if (days < 0) return { state: 'overdue', days };
  if (days <= EQUIP_ALERT_DAYS) return { state: 'due_soon', days };
  return { state: 'ok', days };
}

function validateAssetId(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9._-]{2,40}$/.test(cleaned)) {
    throw new AppServiceError(
      'رقم الأصل / رمز الجهاز يجب أن يتكون من 2 إلى 40 حرفاً إنجليزياً أو أرقاماً أو (. _ -).',
      400,
      'INVALID_ASSET_ID'
    );
  }
  return cleaned;
}

function validateOptionalDate(raw: string | null | undefined, labelAr: string): string {
  const clean = (raw ?? '').trim();
  if (clean === '') return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new AppServiceError(`صيغة (${labelAr}) غير صالحة (YYYY-MM-DD).`, 400, 'INVALID_DATE');
  }
  return clean;
}

function validateNullableDate(
  raw: string | null | undefined,
  labelAr: string
): string | null {
  const clean = (raw ?? '').trim();
  if (clean === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new AppServiceError(`صيغة (${labelAr}) غير صالحة (YYYY-MM-DD).`, 400, 'INVALID_DATE');
  }
  return clean;
}

type RawEquipmentRow = Omit<
  EquipmentRecord,
  | 'maintenance_alert_state'
  | 'calibration_alert_state'
  | 'days_until_maintenance'
  | 'days_until_calibration'
>;

function enrichEquipment(row: RawEquipmentRow): EquipmentRecord {
  const maint = computeAlertState(row.next_maintenance_date);
  const cal = computeAlertState(row.next_calibration_date);
  return {
    ...row,
    maintenance_alert_state: maint.state,
    calibration_alert_state: cal.state,
    days_until_maintenance: maint.days,
    days_until_calibration: cal.days,
  };
}

export interface EquipmentQueryParams {
  search?: string;
  status?: string;
  alertOnly?: boolean;
  page?: number;
  pageSize?: number;
}

export function listEquipment(
  db: SqliteDb,
  token: string | undefined,
  params: EquipmentQueryParams = {}
): PaginatedResult<EquipmentRecord> {
  assertPermission(db, token, 'equipment.view');

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 25, 5, 200);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['eq.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.status && params.status.trim() !== '') {
    where.push('eq.operational_status = ?');
    bind.push(params.status.trim());
  }
  if (params.search && params.search.trim() !== '') {
    const p = `%${params.search.trim()}%`;
    where.push(
      `(eq.name LIKE ? OR eq.asset_id LIKE ? OR eq.manufacturer LIKE ? OR eq.model LIKE ? OR eq.serial_number LIKE ? OR eq.location LIKE ?)`
    );
    bind.push(p, p, p, p, p, p);
  }

  const rows = db
    .prepare(
      `
      SELECT
        eq.*,
        (SELECT COUNT(*) FROM equipment_faults f WHERE f.equipment_id = eq.id AND f.resolution_status != 'resolved') AS open_faults_count,
        (SELECT COUNT(*) FROM equipment_attachments a WHERE a.equipment_id = eq.id) AS attachments_count
      FROM equipment eq
      WHERE ${where.join(' AND ')}
      ORDER BY eq.name ASC, eq.id DESC
    `
    )
    .all(...bind) as RawEquipmentRow[];

  let enriched = rows.map(enrichEquipment);
  if (params.alertOnly) {
    enriched = enriched.filter(
      (e) =>
        e.maintenance_alert_state !== 'ok' ||
        e.calibration_alert_state !== 'ok' ||
        (e.open_faults_count ?? 0) > 0
    );
  }

  const total = enriched.length;
  const items = enriched.slice(offset, offset + pageSize);
  return { items, total, page, pageSize };
}

export function getEquipmentDetail(
  db: SqliteDb,
  token: string | undefined,
  equipmentId: number
): {
  equipment: EquipmentRecord;
  maintenance: EquipmentMaintenanceRecord[];
  transfers: EquipmentTransferRecord[];
  faults: EquipmentFaultRecord[];
  spareParts: EquipmentSparePartRecord[];
  attachments: EquipmentAttachmentRecord[];
} {
  assertPermission(db, token, 'equipment.view');

  const row = db
    .prepare(
      `
      SELECT
        eq.*,
        (SELECT COUNT(*) FROM equipment_faults f WHERE f.equipment_id = eq.id AND f.resolution_status != 'resolved') AS open_faults_count,
        (SELECT COUNT(*) FROM equipment_attachments a WHERE a.equipment_id = eq.id) AS attachments_count
      FROM equipment eq
      WHERE eq.id = ? AND eq.deleted_at IS NULL
    `
    )
    .get(equipmentId) as RawEquipmentRow | undefined;
  if (!row) {
    throw new AppServiceError('الجهاز المطلوب غير موجود.', 404, 'EQUIPMENT_NOT_FOUND');
  }

  const maintenance = db
    .prepare(
      `SELECT * FROM equipment_maintenance WHERE equipment_id = ? ORDER BY execution_date DESC, id DESC`
    )
    .all(equipmentId) as EquipmentMaintenanceRecord[];

  const transfers = db
    .prepare(
      `SELECT * FROM equipment_transfers WHERE equipment_id = ? ORDER BY transfer_date DESC, id DESC`
    )
    .all(equipmentId) as EquipmentTransferRecord[];

  const faults = db
    .prepare(
      `SELECT * FROM equipment_faults WHERE equipment_id = ? ORDER BY fault_date DESC, id DESC`
    )
    .all(equipmentId) as EquipmentFaultRecord[];

  const spareParts = db
    .prepare(
      `SELECT * FROM equipment_spare_parts WHERE equipment_id = ? ORDER BY id DESC`
    )
    .all(equipmentId) as EquipmentSparePartRecord[];

  const attachments = db
    .prepare(
      `
      SELECT a.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM equipment_attachments a LEFT JOIN users u ON u.id = a.uploaded_by
      WHERE a.equipment_id = ? ORDER BY a.id DESC
    `
    )
    .all(equipmentId) as EquipmentAttachmentRecord[];

  return {
    equipment: enrichEquipment(row),
    maintenance,
    transfers,
    faults,
    spareParts,
    attachments,
  };
}

export function createEquipment(
  db: SqliteDb,
  token: string | undefined,
  input: {
    asset_id: string;
    name: string;
    manufacturer?: string;
    model?: string;
    serial_number?: string;
    purchase_date?: string;
    commissioning_date?: string;
    location?: string;
    operational_status?: EquipmentOperationalStatus;
    responsible_employee_id?: number | null;
    responsible_name?: string;
    responsible_section?: string;
    next_maintenance_date?: string | null;
    next_calibration_date?: string | null;
    notes?: string;
  }
): EquipmentRecord {
  const ctx = assertPermission(db, token, 'equipment.create');

  const assetId = validateAssetId(input.asset_id ?? '');
  const name = validateNonEmptyText(input.name, 'اسم الجهاز', 2, 160);
  const status: EquipmentOperationalStatus = input.operational_status ?? 'operational';
  if (!VALID_STATUSES.includes(status)) {
    throw new AppServiceError('الحالة التشغيلية غير صالحة.', 400, 'INVALID_STATUS');
  }

  const dup = db
    .prepare(`SELECT id FROM equipment WHERE asset_id = ? COLLATE NOCASE`)
    .get(assetId) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد جهاز مسجل بنفس رقم الأصل (أو في سلة المحذوفات).',
      409,
      'DUPLICATE_ASSET_ID'
    );
  }

  let respEmpId: number | null = null;
  let respName = (input.responsible_name ?? '').trim().slice(0, 120);
  let respSection = (input.responsible_section ?? '').trim().slice(0, 120);

  if (input.responsible_employee_id) {
    const empId = Math.floor(Number(input.responsible_employee_id));
    const emp = db
      .prepare(`SELECT id, full_name, department FROM employees WHERE id = ? AND deleted_at IS NULL`)
      .get(empId) as { id: number; full_name: string; department: string } | undefined;
    if (emp) {
      respEmpId = emp.id;
      if (!respName) respName = emp.full_name;
      if (!respSection) respSection = emp.department;
    }
  }

  const purchaseDate = validateOptionalDate(input.purchase_date, 'تاريخ الشراء');
  const commissioningDate = validateOptionalDate(input.commissioning_date, 'تاريخ التشغيل');
  const nextMaintDate = validateNullableDate(input.next_maintenance_date, 'موعد الصيانة القادم');
  const nextCalDate = validateNullableDate(input.next_calibration_date, 'موعد المعايرة القادم');

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO equipment (
          asset_id, name, manufacturer, model, serial_number,
          purchase_date, commissioning_date, location, operational_status,
          responsible_employee_id, responsible_name, responsible_section,
          next_maintenance_date, next_calibration_date, notes,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        assetId,
        name,
        (input.manufacturer ?? '').trim().slice(0, 120),
        (input.model ?? '').trim().slice(0, 120),
        (input.serial_number ?? '').trim().slice(0, 100),
        purchaseDate,
        commissioningDate,
        (input.location ?? '').trim().slice(0, 150),
        status,
        respEmpId,
        respName,
        respSection,
        nextMaintDate,
        nextCalDate,
        (input.notes ?? '').trim().slice(0, 1000),
        ctx.user.id,
        now,
        now
      );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EQUIPMENT_CREATED',
      targetType: 'equipment',
      targetId: String(id),
      details: { asset_id: assetId, name },
    });
    return id;
  })();

  const created = db
    .prepare(`SELECT * FROM equipment WHERE id = ?`)
    .get(insertedId) as RawEquipmentRow;
  return enrichEquipment(created);
}

export function updateEquipment(
  db: SqliteDb,
  token: string | undefined,
  equipmentId: number,
  input: {
    asset_id: string;
    name: string;
    manufacturer?: string;
    model?: string;
    serial_number?: string;
    purchase_date?: string;
    commissioning_date?: string;
    location?: string;
    operational_status?: EquipmentOperationalStatus;
    responsible_employee_id?: number | null;
    responsible_name?: string;
    responsible_section?: string;
    next_maintenance_date?: string | null;
    next_calibration_date?: string | null;
    notes?: string;
  }
): EquipmentRecord {
  const ctx = assertPermission(db, token, 'equipment.update');
  const existing = db
    .prepare(`SELECT * FROM equipment WHERE id = ? AND deleted_at IS NULL`)
    .get(equipmentId) as RawEquipmentRow | undefined;
  if (!existing) {
    throw new AppServiceError('الجهاز المطلوب غير موجود.', 404, 'EQUIPMENT_NOT_FOUND');
  }

  const assetId = validateAssetId(input.asset_id ?? '');
  const name = validateNonEmptyText(input.name, 'اسم الجهاز', 2, 160);
  const status: EquipmentOperationalStatus =
    input.operational_status ?? existing.operational_status;
  if (!VALID_STATUSES.includes(status)) {
    throw new AppServiceError('الحالة التشغيلية غير صالحة.', 400, 'INVALID_STATUS');
  }

  const dup = db
    .prepare(`SELECT id FROM equipment WHERE asset_id = ? COLLATE NOCASE AND id != ?`)
    .get(assetId, equipmentId) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError('يوجد جهاز آخر مسجل بنفس رقم الأصل.', 409, 'DUPLICATE_ASSET_ID');
  }

  let respEmpId: number | null = null;
  let respName = (input.responsible_name ?? '').trim().slice(0, 120);
  let respSection = (input.responsible_section ?? '').trim().slice(0, 120);
  if (input.responsible_employee_id) {
    const empId = Math.floor(Number(input.responsible_employee_id));
    const emp = db
      .prepare(`SELECT id, full_name, department FROM employees WHERE id = ? AND deleted_at IS NULL`)
      .get(empId) as { id: number; full_name: string; department: string } | undefined;
    if (emp) {
      respEmpId = emp.id;
      if (!respName) respName = emp.full_name;
      if (!respSection) respSection = emp.department;
    }
  }

  const purchaseDate = validateOptionalDate(input.purchase_date, 'تاريخ الشراء');
  const commissioningDate = validateOptionalDate(input.commissioning_date, 'تاريخ التشغيل');
  const nextMaintDate = validateNullableDate(input.next_maintenance_date, 'موعد الصيانة القادم');
  const nextCalDate = validateNullableDate(input.next_calibration_date, 'موعد المعايرة القادم');
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `
      UPDATE equipment
      SET asset_id = ?, name = ?, manufacturer = ?, model = ?, serial_number = ?,
          purchase_date = ?, commissioning_date = ?, location = ?, operational_status = ?,
          responsible_employee_id = ?, responsible_name = ?, responsible_section = ?,
          next_maintenance_date = ?, next_calibration_date = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      assetId,
      name,
      (input.manufacturer ?? '').trim().slice(0, 120),
      (input.model ?? '').trim().slice(0, 120),
      (input.serial_number ?? '').trim().slice(0, 100),
      purchaseDate,
      commissioningDate,
      (input.location ?? '').trim().slice(0, 150),
      status,
      respEmpId,
      respName,
      respSection,
      nextMaintDate,
      nextCalDate,
      (input.notes ?? '').trim().slice(0, 1000),
      now,
      equipmentId
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EQUIPMENT_UPDATED',
      targetType: 'equipment',
      targetId: String(equipmentId),
      details: { asset_id: assetId, name, status },
    });
  })();

  const updated = db
    .prepare(`SELECT * FROM equipment WHERE id = ?`)
    .get(equipmentId) as RawEquipmentRow;
  return enrichEquipment(updated);
}

export function softDeleteEquipment(
  db: SqliteDb,
  token: string | undefined,
  equipmentId: number
): void {
  const ctx = assertPermission(db, token, 'equipment.delete');
  const existing = db
    .prepare(`SELECT id, asset_id, name FROM equipment WHERE id = ? AND deleted_at IS NULL`)
    .get(equipmentId) as { id: number; asset_id: string; name: string } | undefined;
  if (!existing) {
    throw new AppServiceError('الجهاز المطلوب غير موجود.', 404, 'EQUIPMENT_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE equipment SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      equipmentId
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EQUIPMENT_SOFT_DELETED',
      targetType: 'equipment',
      targetId: String(equipmentId),
      details: { asset_id: existing.asset_id, name: existing.name },
    });
  })();
}

// --- Maintenance & Calibration ---

export function addEquipmentMaintenance(
  db: SqliteDb,
  token: string | undefined,
  equipmentId: number,
  input: {
    record_type: MaintenanceRecordType;
    execution_date: string;
    next_due_date?: string | null;
    executing_party?: string;
    responsible_person?: string;
    work_description: string;
    inspection_results?: string;
    post_service_status?: EquipmentOperationalStatus;
    cost?: number | null;
    cost_currency?: string;
    notes?: string;
  }
): EquipmentMaintenanceRecord {
  const ctx = assertPermission(db, token, 'equipment.maintenance');
  const eq = db
    .prepare(`SELECT id, asset_id, name, operational_status FROM equipment WHERE id = ? AND deleted_at IS NULL`)
    .get(equipmentId) as
    | { id: number; asset_id: string; name: string; operational_status: EquipmentOperationalStatus }
    | undefined;
  if (!eq) {
    throw new AppServiceError('الجهاز المطلوب غير موجود.', 404, 'EQUIPMENT_NOT_FOUND');
  }

  if (!VALID_MAINT_TYPES.includes(input.record_type)) {
    throw new AppServiceError('نوع عملية الصيانة/المعايرة غير صالح.', 400, 'INVALID_MAINT_TYPE');
  }
  const executionDate = validateOptionalDate(input.execution_date, 'تاريخ التنفيذ');
  if (!executionDate) {
    throw new AppServiceError('تاريخ التنفيذ مطلوب.', 400, 'INVALID_DATE');
  }
  const nextDueDate = validateNullableDate(input.next_due_date, 'تاريخ الاستحقاق القادم');
  const workDesc = validateNonEmptyText(input.work_description, 'وصف العمل المنجز', 2, 800);
  const postStatus: EquipmentOperationalStatus =
    input.post_service_status ?? 'operational';
  if (!VALID_STATUSES.includes(postStatus)) {
    throw new AppServiceError('الحالة بعد الخدمة غير صالحة.', 400, 'INVALID_STATUS');
  }

  const cost =
    input.cost !== undefined && input.cost !== null && `${input.cost}`.trim() !== ''
      ? Number(input.cost)
      : null;
  if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
    throw new AppServiceError('التكلفة يجب أن تكون رقماً موجباً.', 400, 'INVALID_COST');
  }

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO equipment_maintenance (
          equipment_id, record_type, execution_date, next_due_date,
          executing_party, responsible_person, work_description, inspection_results,
          post_service_status, cost, cost_currency, notes, recorded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        equipmentId,
        input.record_type,
        executionDate,
        nextDueDate,
        (input.executing_party ?? '').trim().slice(0, 140),
        (input.responsible_person ?? ctx.user.full_name).trim().slice(0, 120),
        workDesc,
        (input.inspection_results ?? '').trim().slice(0, 600),
        postStatus,
        cost,
        (input.cost_currency ?? 'IQD').trim().slice(0, 16),
        (input.notes ?? '').trim().slice(0, 600),
        ctx.user.id,
        now
      );

    // Sync equipment status & next due date
    if (input.record_type === 'calibration') {
      db.prepare(
        `UPDATE equipment SET next_calibration_date = COALESCE(?, next_calibration_date), operational_status = ?, updated_at = ? WHERE id = ?`
      ).run(nextDueDate, postStatus, now, equipmentId);
    } else {
      db.prepare(
        `UPDATE equipment SET next_maintenance_date = COALESCE(?, next_maintenance_date), operational_status = ?, updated_at = ? WHERE id = ?`
      ).run(nextDueDate, postStatus, now, equipmentId);
    }

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EQUIPMENT_MAINTENANCE_RECORDED',
      targetType: 'equipment',
      targetId: String(equipmentId),
      details: {
        asset_id: eq.asset_id,
        record_type: input.record_type,
        next_due_date: nextDueDate,
        post_service_status: postStatus,
      },
    });
    return id;
  })();

  return db
    .prepare(`SELECT * FROM equipment_maintenance WHERE id = ?`)
    .get(insertedId) as EquipmentMaintenanceRecord;
}

// --- Location Transfers ---

export function addEquipmentTransfer(
  db: SqliteDb,
  token: string | undefined,
  equipmentId: number,
  input: {
    to_location: string;
    transfer_date: string;
    responsible_person?: string;
    notes?: string;
  }
): EquipmentTransferRecord {
  const ctx = assertPermission(db, token, 'equipment.maintenance');
  const eq = db
    .prepare(`SELECT id, asset_id, location FROM equipment WHERE id = ? AND deleted_at IS NULL`)
    .get(equipmentId) as { id: number; asset_id: string; location: string } | undefined;
  if (!eq) {
    throw new AppServiceError('الجهاز المطلوب غير موجود.', 404, 'EQUIPMENT_NOT_FOUND');
  }

  const toLocation = validateNonEmptyText(input.to_location, 'الموقع الجديد', 2, 150);
  const transferDate = validateOptionalDate(input.transfer_date, 'تاريخ النقل');
  if (!transferDate) {
    throw new AppServiceError('تاريخ النقل مطلوب.', 400, 'INVALID_DATE');
  }
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO equipment_transfers (
          equipment_id, from_location, to_location, transfer_date, responsible_person, notes, recorded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        equipmentId,
        eq.location,
        toLocation,
        transferDate,
        (input.responsible_person ?? ctx.user.full_name).trim().slice(0, 120),
        (input.notes ?? '').trim().slice(0, 600),
        ctx.user.id,
        now
      );

    db.prepare(`UPDATE equipment SET location = ?, updated_at = ? WHERE id = ?`).run(
      toLocation,
      now,
      equipmentId
    );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EQUIPMENT_TRANSFER_RECORDED',
      targetType: 'equipment',
      targetId: String(equipmentId),
      details: { asset_id: eq.asset_id, from_location: eq.location, to_location: toLocation },
    });
    return id;
  })();

  return db
    .prepare(`SELECT * FROM equipment_transfers WHERE id = ?`)
    .get(insertedId) as EquipmentTransferRecord;
}

// --- Faults Log ---

export function createEquipmentFault(
  db: SqliteDb,
  token: string | undefined,
  equipmentId: number,
  input: {
    fault_date: string;
    severity?: FaultSeverity;
    title: string;
    description?: string;
    reported_by?: string;
  }
): EquipmentFaultRecord {
  const ctx = assertPermission(db, token, 'equipment.maintenance');
  const eq = db
    .prepare(`SELECT id, asset_id FROM equipment WHERE id = ? AND deleted_at IS NULL`)
    .get(equipmentId) as { id: number; asset_id: string } | undefined;
  if (!eq) {
    throw new AppServiceError('الجهاز المطلوب غير موجود.', 404, 'EQUIPMENT_NOT_FOUND');
  }

  const faultDate = validateOptionalDate(input.fault_date, 'تاريخ العطل');
  if (!faultDate) {
    throw new AppServiceError('تاريخ العطل مطلوب.', 400, 'INVALID_DATE');
  }
  const severity: FaultSeverity = input.severity ?? 'medium';
  if (!VALID_SEVERITIES.includes(severity)) {
    throw new AppServiceError('درجة خطورة العطل غير صالحة.', 400, 'INVALID_SEVERITY');
  }
  const title = validateNonEmptyText(input.title, 'عنوان العطل', 2, 160);
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO equipment_faults (
          equipment_id, fault_date, severity, title, description,
          resolution_status, resolved_date, action_taken, reported_by, recorded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, 'open', NULL, '', ?, ?, ?)
      `
      )
      .run(
        equipmentId,
        faultDate,
        severity,
        title,
        (input.description ?? '').trim().slice(0, 800),
        (input.reported_by ?? ctx.user.full_name).trim().slice(0, 120),
        ctx.user.id,
        now
      );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EQUIPMENT_FAULT_LOGGED',
      targetType: 'equipment',
      targetId: String(equipmentId),
      details: { asset_id: eq.asset_id, severity, title },
    });
    return id;
  })();

  return db
    .prepare(`SELECT * FROM equipment_faults WHERE id = ?`)
    .get(insertedId) as EquipmentFaultRecord;
}

export function updateEquipmentFaultStatus(
  db: SqliteDb,
  token: string | undefined,
  faultId: number,
  input: {
    resolution_status: FaultResolutionStatus;
    resolved_date?: string | null;
    action_taken?: string;
  }
): EquipmentFaultRecord {
  const ctx = assertPermission(db, token, 'equipment.maintenance');
  if (!VALID_FAULT_STATUS.includes(input.resolution_status)) {
    throw new AppServiceError('حالة معالجة العطل غير صالحة.', 400, 'INVALID_FAULT_STATUS');
  }
  const fault = db
    .prepare(
      `
      SELECT f.*
      FROM equipment_faults f
      JOIN equipment e ON e.id = f.equipment_id
      WHERE f.id = ? AND e.deleted_at IS NULL
    `
    )
    .get(faultId) as EquipmentFaultRecord | undefined;
  if (!fault) {
    throw new AppServiceError('سجل العطل غير موجود.', 404, 'FAULT_NOT_FOUND');
  }

  const resolvedDate =
    input.resolution_status === 'resolved'
      ? validateNullableDate(input.resolved_date, 'تاريخ الإصلاح') ??
        new Date().toISOString().slice(0, 10)
      : null;

  db.transaction(() => {
    db.prepare(
      `
      UPDATE equipment_faults
      SET resolution_status = ?, resolved_date = ?, action_taken = ?
      WHERE id = ?
    `
    ).run(
      input.resolution_status,
      resolvedDate,
      (input.action_taken ?? fault.action_taken).trim().slice(0, 800),
      faultId
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EQUIPMENT_FAULT_UPDATED',
      targetType: 'equipment_fault',
      targetId: String(faultId),
      details: { resolution_status: input.resolution_status },
    });
  })();

  return db
    .prepare(`SELECT * FROM equipment_faults WHERE id = ?`)
    .get(faultId) as EquipmentFaultRecord;
}

// --- Spare Parts ---

export function addEquipmentSparePart(
  db: SqliteDb,
  token: string | undefined,
  equipmentId: number,
  input: {
    part_name: string;
    part_number?: string;
    quantity?: number;
    unit?: string;
    last_replaced_date?: string | null;
    supplier?: string;
    notes?: string;
  }
): EquipmentSparePartRecord {
  const ctx = assertPermission(db, token, 'equipment.maintenance');
  const eq = db
    .prepare(`SELECT id, asset_id FROM equipment WHERE id = ? AND deleted_at IS NULL`)
    .get(equipmentId) as { id: number; asset_id: string } | undefined;
  if (!eq) {
    throw new AppServiceError('الجهاز المطلوب غير موجود.', 404, 'EQUIPMENT_NOT_FOUND');
  }

  const partName = validateNonEmptyText(input.part_name, 'اسم قطعة الغيار', 2, 160);
  const qty = Math.max(0, Number(input.quantity ?? 1) || 1);
  const lastReplaced = validateNullableDate(input.last_replaced_date, 'تاريخ الاستبدال');
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO equipment_spare_parts (
          equipment_id, part_name, part_number, quantity, unit,
          last_replaced_date, supplier, notes, recorded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        equipmentId,
        partName,
        (input.part_number ?? '').trim().slice(0, 80),
        qty,
        (input.unit ?? 'قطعة').trim().slice(0, 40),
        lastReplaced,
        (input.supplier ?? '').trim().slice(0, 140),
        (input.notes ?? '').trim().slice(0, 500),
        ctx.user.id,
        now
      );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EQUIPMENT_SPARE_PART_ADDED',
      targetType: 'equipment',
      targetId: String(equipmentId),
      details: { asset_id: eq.asset_id, part_name: partName, quantity: qty },
    });
    return id;
  })();

  return db
    .prepare(`SELECT * FROM equipment_spare_parts WHERE id = ?`)
    .get(insertedId) as EquipmentSparePartRecord;
}

// --- Equipment Attachments & Certificates ---

export function uploadEquipmentAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: {
    equipment_id: number;
    maintenance_id?: number | null;
    attachment_category?: EquipmentAttachmentCategory;
    filename: string;
    mimeType: string;
    base64Data: string;
  }
): EquipmentAttachmentRecord {
  const ctx = assertPermission(db, token, 'equipment.update');
  const eq = db
    .prepare(`SELECT id, asset_id FROM equipment WHERE id = ? AND deleted_at IS NULL`)
    .get(input.equipment_id) as { id: number; asset_id: string } | undefined;
  if (!eq) {
    throw new AppServiceError('الجهاز المطلوب غير موجود.', 404, 'EQUIPMENT_NOT_FOUND');
  }

  const category: EquipmentAttachmentCategory = input.attachment_category ?? 'other';
  if (!VALID_ATTACH_CATS.includes(category)) {
    throw new AppServiceError('تصنيف المرفق غير صالح.', 400, 'INVALID_CATEGORY');
  }

  const validated = validateLabAttachmentUpload(
    input.filename,
    input.mimeType,
    input.base64Data
  );
  const safeStoredName = `equip-${eq.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${validated.extension}`;
  const targetPath = resolveConfinedPath(paths.equipmentFilesDir, safeStoredName);
  fs.writeFileSync(targetPath, validated.buffer);

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO equipment_attachments (
          equipment_id, maintenance_id, attachment_category, original_filename,
          stored_filename, mime_type, size_bytes, uploaded_by, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        eq.id,
        input.maintenance_id ?? null,
        category,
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
      action: 'EQUIPMENT_ATTACHMENT_UPLOADED',
      targetType: 'equipment',
      targetId: String(eq.id),
      details: { filename: validated.safeOriginalName, category },
    });
    return id;
  })();

  return db
    .prepare(
      `
      SELECT a.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM equipment_attachments a LEFT JOIN users u ON u.id = a.uploaded_by
      WHERE a.id = ?
    `
    )
    .get(insertedId) as EquipmentAttachmentRecord;
}

export function readEquipmentAttachmentFile(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): { record: EquipmentAttachmentRecord; buffer: Buffer } {
  assertPermission(db, token, 'equipment.view');
  const row = db
    .prepare(
      `
      SELECT ea.*
      FROM equipment_attachments ea
      JOIN equipment e ON e.id = ea.equipment_id
      WHERE ea.id = ? AND e.deleted_at IS NULL
    `
    )
    .get(attachmentId) as EquipmentAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق المطلوب غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }
  const safePath = resolveConfinedPath(
    paths.equipmentFilesDir,
    path.basename(row.stored_filename)
  );
  if (!fs.existsSync(safePath)) {
    throw new AppServiceError('ملف المرفق مفقود على القرص.', 404, 'FILE_MISSING');
  }
  return { record: row, buffer: fs.readFileSync(safePath) };
}

export function deleteEquipmentAttachment(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  attachmentId: number
): void {
  const ctx = assertPermission(db, token, 'equipment.update');
  const row = db
    .prepare(
      `
      SELECT ea.*
      FROM equipment_attachments ea
      JOIN equipment e ON e.id = ea.equipment_id
      WHERE ea.id = ? AND e.deleted_at IS NULL
    `
    )
    .get(attachmentId) as EquipmentAttachmentRecord | undefined;
  if (!row) {
    throw new AppServiceError('المرفق المطلوب غير موجود.', 404, 'ATTACHMENT_NOT_FOUND');
  }

  const safePath = resolveConfinedPath(
    paths.equipmentFilesDir,
    path.basename(row.stored_filename)
  );
  if (fs.existsSync(safePath)) {
    try {
      fs.unlinkSync(safePath);
    } catch {
      // ignore unlink error
    }
  }

  db.transaction(() => {
    db.prepare(`DELETE FROM equipment_attachments WHERE id = ?`).run(attachmentId);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EQUIPMENT_ATTACHMENT_DELETED',
      targetType: 'equipment',
      targetId: String(row.equipment_id),
      details: { filename: row.original_filename },
    });
  })();
}

export function getEquipmentAlertsSummary(db: SqliteDb): {
  overdueCount: number;
  dueSoonCount: number;
  totalAlertsCount: number;
  alertAssets: string[];
} {
  const rows = db
    .prepare(
      `
      SELECT asset_id, next_maintenance_date, next_calibration_date, operational_status
      FROM equipment
      WHERE deleted_at IS NULL AND operational_status != 'retired'
    `
    )
    .all() as Array<{
    asset_id: string;
    next_maintenance_date: string | null;
    next_calibration_date: string | null;
    operational_status: string;
  }>;

  let overdueCount = 0;
  let dueSoonCount = 0;
  const alertAssets: string[] = [];

  for (const r of rows) {
    const m = computeAlertState(r.next_maintenance_date).state;
    const c = computeAlertState(r.next_calibration_date).state;
    if (m === 'overdue' || c === 'overdue') {
      overdueCount++;
      alertAssets.push(r.asset_id);
    } else if (m === 'due_soon' || c === 'due_soon') {
      dueSoonCount++;
      alertAssets.push(r.asset_id);
    }
  }

  return {
    overdueCount,
    dueSoonCount,
    totalAlertsCount: overdueCount + dueSoonCount,
    alertAssets,
  };
}
