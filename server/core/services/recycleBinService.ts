import fs from 'node:fs';
import path from 'node:path';
import type { SqliteDb } from '../db/connection.ts';
import type { DataPaths } from '../paths.ts';
import { resolveConfinedPath } from '../security.ts';
import {
  AppServiceError,
  type RecycleBinEntry,
  type RecycleEntityType,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

const CATEGORY_AR: Record<string, string> = {
  leave_types: 'أنواع الإجازات',
  reservoir_formations: 'التكوينات المكمنية',
  document_types: 'أنواع الوثائق',
  field_names: 'أسماء الحقول',
  sample_statuses: 'حالات العينات',
  sample_types: 'أنواع العينات',
  employee_doc_types: 'أنواع وثائق الموظفين',
  inventory_categories: 'تصنيفات المخزون',
  departments: 'الأقسام والشعب',
  operation_types: 'أنواع العمليات اليومية',
};

export function listRecycleBinItems(
  db: SqliteDb,
  token: string | undefined
): RecycleBinEntry[] {
  assertPermission(db, token, 'recycle_bin.view');

  const deletedUsers = db
    .prepare(
      `
      SELECT u.id, u.full_name, u.username, r.name_ar AS role_name_ar, u.deleted_at
      FROM users u
      JOIN roles r ON r.id = u.role_id
      WHERE u.deleted_at IS NOT NULL
    `
    )
    .all() as Array<{
    id: number;
    full_name: string;
    username: string;
    role_name_ar: string;
    deleted_at: string;
  }>;

  const deletedLookups = db
    .prepare(
      `SELECT id, category, code, label_ar, deleted_at FROM lookup_values WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    category: string;
    code: string;
    label_ar: string;
    deleted_at: string;
  }>;

  const deletedFields = db
    .prepare(
      `SELECT id, name, code, location, deleted_at FROM fields WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    name: string;
    code: string;
    location: string;
    deleted_at: string;
  }>;

  const deletedWells = db
    .prepare(
      `
      SELECT w.id, w.well_name, w.well_code, f.name AS field_name, w.deleted_at
      FROM wells w JOIN fields f ON f.id = w.field_id
      WHERE w.deleted_at IS NOT NULL
    `
    )
    .all() as Array<{
    id: number;
    well_name: string;
    well_code: string;
    field_name: string;
    deleted_at: string;
  }>;

  const deletedCylinders = db
    .prepare(
      `SELECT id, cylinder_code, hydro_test_expiry_date, deleted_at FROM cylinders WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    cylinder_code: string;
    hydro_test_expiry_date: string;
    deleted_at: string;
  }>;

  const deletedSamples = db
    .prepare(
      `
      SELECT s.id, s.sample_number, s.sample_type_label, f.name AS field_name, w.well_name, s.deleted_at
      FROM samples s JOIN fields f ON f.id = s.field_id JOIN wells w ON w.id = s.well_id
      WHERE s.deleted_at IS NOT NULL
    `
    )
    .all() as Array<{
    id: number;
    sample_number: string;
    sample_type_label: string;
    field_name: string;
    well_name: string;
    deleted_at: string;
  }>;

  const deletedPvt = db
    .prepare(
      `
      SELECT p.id, p.analysis_number, p.analysis_type, s.sample_number, p.deleted_at
      FROM pvt_analyses p JOIN samples s ON s.id = p.sample_id
      WHERE p.deleted_at IS NOT NULL
    `
    )
    .all() as Array<{
    id: number;
    analysis_number: string;
    analysis_type: string;
    sample_number: string;
    deleted_at: string;
  }>;

  const deletedEmployees = db
    .prepare(
      `SELECT id, full_name, employee_code, department, deleted_at FROM employees WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    full_name: string;
    employee_code: string;
    department: string;
    deleted_at: string;
  }>;

  const deletedHolidays = db
    .prepare(
      `SELECT id, title, holiday_date, deleted_at FROM official_holidays WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    title: string;
    holiday_date: string;
    deleted_at: string;
  }>;

  const deletedEmpDocs = db
    .prepare(
      `
      SELECT d.id, d.derived_document_name, d.doc_type_label, e.full_name AS employee_name, d.deleted_at
      FROM employee_digital_documents d JOIN employees e ON e.id = d.employee_id
      WHERE d.deleted_at IS NOT NULL
    `
    )
    .all() as Array<{
    id: number;
    derived_document_name: string;
    doc_type_label: string;
    employee_name: string;
    deleted_at: string;
  }>;

  const deletedEquipment = db
    .prepare(
      `SELECT id, name, asset_id, location, deleted_at FROM equipment WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    name: string;
    asset_id: string;
    location: string;
    deleted_at: string;
  }>;

  const deletedInventory = db
    .prepare(
      `SELECT id, name, item_code, category_label, deleted_at FROM inventory_items WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    name: string;
    item_code: string;
    category_label: string;
    deleted_at: string;
  }>;

  const deletedCorr = db
    .prepare(
      `SELECT id, reference_number, subject, corr_type, deleted_at FROM correspondence WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    reference_number: string;
    subject: string;
    corr_type: string;
    deleted_at: string;
  }>;

  const deletedArchiveReports = db
    .prepare(
      `SELECT id, title, reference_number, report_category, deleted_at FROM reports_archive WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    title: string;
    reference_number: string;
    report_category: string;
    deleted_at: string;
  }>;

  const deletedOperations = db
    .prepare(
      `SELECT id, operation_type_label, operation_date, work_description, deleted_at FROM daily_operations WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    operation_type_label: string;
    operation_date: string;
    work_description: string;
    deleted_at: string;
  }>;

  const deletedMeetings = db
    .prepare(
      `SELECT id, title, meeting_datetime, location, deleted_at FROM meetings WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    title: string;
    meeting_datetime: string;
    location: string;
    deleted_at: string;
  }>;

  const deletedTasks = db
    .prepare(
      `SELECT id, title, due_date, priority, deleted_at FROM tasks WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    title: string;
    due_date: string;
    priority: string;
    deleted_at: string;
  }>;

  const deletedSafety = db
    .prepare(
      `SELECT id, record_type, record_date, location, deleted_at FROM safety_records WHERE deleted_at IS NOT NULL`
    )
    .all() as Array<{
    id: number;
    record_type: string;
    record_date: string;
    location: string;
    deleted_at: string;
  }>;

  const entries: RecycleBinEntry[] = [
    ...deletedUsers.map((u) => ({
      entity_type: 'user' as const,
      id: u.id,
      title: `${u.full_name} (${u.username})`,
      subtitle: `حساب مستخدم · الدور: ${u.role_name_ar}`,
      deleted_at: u.deleted_at,
    })),
    ...deletedLookups.map((l) => ({
      entity_type: 'lookup_value' as const,
      id: l.id,
      title: l.label_ar,
      subtitle: `قائمة مرجعية (${CATEGORY_AR[l.category] ?? l.category}) · الرمز: ${l.code}`,
      deleted_at: l.deleted_at,
    })),
    ...deletedFields.map((f) => ({
      entity_type: 'field' as const,
      id: f.id,
      title: `${f.name} (${f.code})`,
      subtitle: `حقل نفطي/غازي${f.location ? ` · ${f.location}` : ''}`,
      deleted_at: f.deleted_at,
    })),
    ...deletedWells.map((w) => ({
      entity_type: 'well' as const,
      id: w.id,
      title: `${w.well_name} (${w.well_code})`,
      subtitle: `بئر · الحقل: ${w.field_name}`,
      deleted_at: w.deleted_at,
    })),
    ...deletedCylinders.map((c) => ({
      entity_type: 'cylinder' as const,
      id: c.id,
      title: `أسطوانة ${c.cylinder_code}`,
      subtitle: `أسطوانة فحص · انتهاء الهيدروستاتيك: ${c.hydro_test_expiry_date}`,
      deleted_at: c.deleted_at,
    })),
    ...deletedSamples.map((s) => ({
      entity_type: 'sample' as const,
      id: s.id,
      title: `عينة ${s.sample_number}`,
      subtitle: `${s.sample_type_label} · ${s.field_name} / ${s.well_name}`,
      deleted_at: s.deleted_at,
    })),
    ...deletedPvt.map((p) => ({
      entity_type: 'pvt_analysis' as const,
      id: p.id,
      title: `تحليل ${p.analysis_number} (${p.analysis_type})`,
      subtitle: `تحليل PVT · العينة: ${p.sample_number}`,
      deleted_at: p.deleted_at,
    })),
    ...deletedEmployees.map((e) => ({
      entity_type: 'employee' as const,
      id: e.id,
      title: `${e.full_name} (${e.employee_code})`,
      subtitle: `موظف${e.department ? ` · ${e.department}` : ''}`,
      deleted_at: e.deleted_at,
    })),
    ...deletedHolidays.map((h) => ({
      entity_type: 'official_holiday' as const,
      id: h.id,
      title: h.title,
      subtitle: `عطلة رسمية · التاريخ: ${h.holiday_date}`,
      deleted_at: h.deleted_at,
    })),
    ...deletedEmpDocs.map((d) => ({
      entity_type: 'employee_document' as const,
      id: d.id,
      title: d.derived_document_name,
      subtitle: `وثيقة رقمية (${d.doc_type_label}) · الموظف: ${d.employee_name}`,
      deleted_at: d.deleted_at,
    })),
    ...deletedEquipment.map((eq) => ({
      entity_type: 'equipment' as const,
      id: eq.id,
      title: `${eq.name} (${eq.asset_id})`,
      subtitle: `جهاز مختبري${eq.location ? ` · ${eq.location}` : ''}`,
      deleted_at: eq.deleted_at,
    })),
    ...deletedInventory.map((inv) => ({
      entity_type: 'inventory_item' as const,
      id: inv.id,
      title: `${inv.name} (${inv.item_code})`,
      subtitle: `صنف مخزني · ${inv.category_label}`,
      deleted_at: inv.deleted_at,
    })),
    ...deletedCorr.map((c) => ({
      entity_type: 'correspondence' as const,
      id: c.id,
      title: `${c.subject} (${c.reference_number})`,
      subtitle: `مراسلة إدارية · النوع: ${c.corr_type}`,
      deleted_at: c.deleted_at,
    })),
    ...deletedArchiveReports.map((r) => ({
      entity_type: 'archive_report' as const,
      id: r.id,
      title: `${r.title} (${r.reference_number})`,
      subtitle: `تقرير مؤرشف · التصنيف: ${r.report_category === 'comprehensive' ? 'تقرير متكامل' : 'تقرير خاص'}`,
      deleted_at: r.deleted_at,
    })),
    ...deletedOperations.map((o) => ({
      entity_type: 'daily_operation' as const,
      id: o.id,
      title: `${o.operation_type_label} — ${o.operation_date}`,
      subtitle: `عملية يومية · ${o.work_description.slice(0, 60)}`,
      deleted_at: o.deleted_at,
    })),
    ...deletedMeetings.map((m) => ({
      entity_type: 'meeting' as const,
      id: m.id,
      title: m.title,
      subtitle: `اجتماع · ${m.meeting_datetime}${m.location ? ` · ${m.location}` : ''}`,
      deleted_at: m.deleted_at,
    })),
    ...deletedTasks.map((t) => ({
      entity_type: 'task' as const,
      id: t.id,
      title: t.title,
      subtitle: `مهمة · الاستحقاق: ${t.due_date}`,
      deleted_at: t.deleted_at,
    })),
    ...deletedSafety.map((s) => ({
      entity_type: 'safety_record' as const,
      id: s.id,
      title: `سجل سلامة (${s.record_type}) — ${s.record_date}`,
      subtitle: `سجل سلامة${s.location ? ` · ${s.location}` : ''}`,
      deleted_at: s.deleted_at,
    })),
  ];

  entries.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
  return entries;
}

export function restoreRecycleBinItem(
  db: SqliteDb,
  token: string | undefined,
  entityType: RecycleEntityType,
  id: number
): void {
  const ctx = assertPermission(db, token, 'recycle_bin.restore');
  const now = new Date().toISOString();

  const restoreSimple = (table: string, targetType: string, labelCol: string) => {
    const row = db
      .prepare(`SELECT id, ${labelCol} AS label FROM ${table} WHERE id = ? AND deleted_at IS NOT NULL`)
      .get(id) as { id: number; label: string } | undefined;
    if (!row) {
      throw new AppServiceError(
        'السجل غير موجود في سلة المحذوفات.',
        404,
        'ITEM_NOT_FOUND'
      );
    }

    db.transaction(() => {
      db.prepare(`UPDATE ${table} SET deleted_at = NULL, updated_at = ? WHERE id = ?`).run(
        now,
        id
      );
      recordAuditLog(db, {
        userId: ctx.user.id,
        usernameSnapshot: ctx.user.username,
        action: 'RECYCLE_RESTORED',
        targetType,
        targetId: String(id),
        details: { label: row.label },
      });
    })();
  };

  switch (entityType) {
    case 'user':
      restoreSimple('users', 'user', 'username');
      return;
    case 'lookup_value':
      restoreSimple('lookup_values', 'lookup_value', 'label_ar');
      return;
    case 'field':
      restoreSimple('fields', 'field', 'name');
      return;
    case 'cylinder':
      restoreSimple('cylinders', 'cylinder', 'cylinder_code');
      return;
    case 'employee':
      restoreSimple('employees', 'employee', 'full_name');
      return;
    case 'official_holiday':
      restoreSimple('official_holidays', 'official_holiday', 'title');
      return;
    case 'equipment':
      restoreSimple('equipment', 'equipment', 'asset_id');
      return;
    case 'inventory_item':
      restoreSimple('inventory_items', 'inventory_item', 'item_code');
      return;
    case 'correspondence':
      restoreSimple('correspondence', 'correspondence', 'reference_number');
      return;
    case 'archive_report':
      restoreSimple('reports_archive', 'archive_report', 'reference_number');
      return;
    case 'daily_operation':
      restoreSimple('daily_operations', 'daily_operation', 'operation_type_label');
      return;
    case 'meeting':
      restoreSimple('meetings', 'meeting', 'title');
      return;
    case 'task':
      restoreSimple('tasks', 'task', 'title');
      return;
    case 'safety_record':
      restoreSimple('safety_records', 'safety_record', 'record_type');
      return;
    case 'employee_document': {
      const doc = db
        .prepare(
          `SELECT id, employee_id, derived_document_name FROM employee_digital_documents WHERE id = ? AND deleted_at IS NOT NULL`
        )
        .get(id) as
        | { id: number; employee_id: number; derived_document_name: string }
        | undefined;
      if (!doc) {
        throw new AppServiceError('السجل غير موجود في سلة المحذوفات.', 404, 'ITEM_NOT_FOUND');
      }
      const parentEmp = db
        .prepare(`SELECT id FROM employees WHERE id = ? AND deleted_at IS NULL`)
        .get(doc.employee_id) as { id: number } | undefined;
      if (!parentEmp) {
        throw new AppServiceError(
          'لا يمكن استعادة الوثيقة لأن سجل الموظف محذوف. استعد الموظف أولاً.',
          409,
          'PARENT_DELETED'
        );
      }
      restoreSimple('employee_digital_documents', 'employee_document', 'derived_document_name');
      return;
    }
    case 'well': {
      const well = db
        .prepare(`SELECT id, field_id, well_code FROM wells WHERE id = ? AND deleted_at IS NOT NULL`)
        .get(id) as { id: number; field_id: number; well_code: string } | undefined;
      if (!well) {
        throw new AppServiceError('السجل غير موجود في سلة المحذوفات.', 404, 'ITEM_NOT_FOUND');
      }
      const parentField = db
        .prepare(`SELECT id FROM fields WHERE id = ? AND deleted_at IS NULL`)
        .get(well.field_id) as { id: number } | undefined;
      if (!parentField) {
        throw new AppServiceError(
          'لا يمكن استعادة البئر لأن الحقل التابع له محذوف. استعد الحقل أولاً.',
          409,
          'PARENT_DELETED'
        );
      }
      restoreSimple('wells', 'well', 'well_code');
      return;
    }
    case 'sample': {
      const sample = db
        .prepare(`SELECT id, field_id, well_id, sample_number FROM samples WHERE id = ? AND deleted_at IS NOT NULL`)
        .get(id) as { id: number; field_id: number; well_id: number; sample_number: string } | undefined;
      if (!sample) {
        throw new AppServiceError('السجل غير موجود في سلة المحذوفات.', 404, 'ITEM_NOT_FOUND');
      }
      const parentWell = db
        .prepare(`SELECT id FROM wells WHERE id = ? AND deleted_at IS NULL`)
        .get(sample.well_id) as { id: number } | undefined;
      if (!parentWell) {
        throw new AppServiceError(
          'لا يمكن استعادة العينة لأن البئر التابع لها محذوف. استعد البئر أولاً.',
          409,
          'PARENT_DELETED'
        );
      }
      restoreSimple('samples', 'sample', 'sample_number');
      return;
    }
    case 'pvt_analysis': {
      const pvt = db
        .prepare(`SELECT id, sample_id, analysis_number FROM pvt_analyses WHERE id = ? AND deleted_at IS NOT NULL`)
        .get(id) as { id: number; sample_id: number; analysis_number: string } | undefined;
      if (!pvt) {
        throw new AppServiceError('السجل غير موجود في سلة المحذوفات.', 404, 'ITEM_NOT_FOUND');
      }
      const parentSample = db
        .prepare(`SELECT id FROM samples WHERE id = ? AND deleted_at IS NULL`)
        .get(pvt.sample_id) as { id: number } | undefined;
      if (!parentSample) {
        throw new AppServiceError(
          'لا يمكن استعادة التحليل لأن العينة المرتبطة به محذوفة. استعد العينة أولاً.',
          409,
          'PARENT_DELETED'
        );
      }
      restoreSimple('pvt_analyses', 'pvt_analysis', 'analysis_number');
      return;
    }
    default:
      throw new AppServiceError('نوع السجل غير مدعوم.', 400, 'INVALID_ENTITY_TYPE');
  }
}

export function purgeRecycleBinItem(
  db: SqliteDb,
  token: string | undefined,
  entityType: RecycleEntityType,
  id: number,
  paths?: DataPaths
): void {
  const ctx = assertPermission(db, token, 'recycle_bin.purge');

  const tableMap: Record<RecycleEntityType, { table: string; labelCol: string }> = {
    user: { table: 'users', labelCol: 'username' },
    lookup_value: { table: 'lookup_values', labelCol: 'label_ar' },
    field: { table: 'fields', labelCol: 'name' },
    well: { table: 'wells', labelCol: 'well_code' },
    cylinder: { table: 'cylinders', labelCol: 'cylinder_code' },
    sample: { table: 'samples', labelCol: 'sample_number' },
    pvt_analysis: { table: 'pvt_analyses', labelCol: 'analysis_number' },
    employee: { table: 'employees', labelCol: 'full_name' },
    official_holiday: { table: 'official_holidays', labelCol: 'title' },
    employee_document: {
      table: 'employee_digital_documents',
      labelCol: 'derived_document_name',
    },
    equipment: { table: 'equipment', labelCol: 'asset_id' },
    inventory_item: { table: 'inventory_items', labelCol: 'item_code' },
    correspondence: { table: 'correspondence', labelCol: 'reference_number' },
    archive_report: { table: 'reports_archive', labelCol: 'reference_number' },
    daily_operation: { table: 'daily_operations', labelCol: 'operation_type_label' },
    meeting: { table: 'meetings', labelCol: 'title' },
    task: { table: 'tasks', labelCol: 'title' },
    safety_record: { table: 'safety_records', labelCol: 'record_type' },
  };

  const config = tableMap[entityType];
  if (!config) {
    throw new AppServiceError('نوع السجل غير مدعوم.', 400, 'INVALID_ENTITY_TYPE');
  }

  const row = db
    .prepare(
      `SELECT id, ${config.labelCol} AS label FROM ${config.table} WHERE id = ? AND deleted_at IS NOT NULL`
    )
    .get(id) as { id: number; label: string } | undefined;
  if (!row) {
    throw new AppServiceError('السجل غير موجود في سلة المحذوفات.', 404, 'ITEM_NOT_FOUND');
  }

  // Gather files to unlink upon successful purge
  const filesToUnlink: string[] = [];
  if (paths) {
    if (entityType === 'sample' || entityType === 'pvt_analysis') {
      const attRows = db
        .prepare(`SELECT stored_filename FROM lab_attachments WHERE entity_type = ? AND entity_id = ?`)
        .all(entityType, id) as Array<{ stored_filename: string }>;
      for (const a of attRows) {
        filesToUnlink.push(resolveConfinedPath(paths.labAttachmentsDir, path.basename(a.stored_filename)));
      }
    } else if (entityType === 'employee_document') {
      const d = db
        .prepare(`SELECT stored_filename FROM employee_digital_documents WHERE id = ?`)
        .get(id) as { stored_filename: string } | undefined;
      if (d?.stored_filename) {
        filesToUnlink.push(resolveConfinedPath(paths.hrFilesDir, path.basename(d.stored_filename)));
      }
    } else if (entityType === 'employee') {
      const docs = db
        .prepare(`SELECT stored_filename FROM employee_digital_documents WHERE employee_id = ?`)
        .all(id) as Array<{ stored_filename: string }>;
      for (const d of docs) {
        filesToUnlink.push(resolveConfinedPath(paths.hrFilesDir, path.basename(d.stored_filename)));
      }
    } else if (entityType === 'equipment') {
      const atts = db
        .prepare(`SELECT stored_filename FROM equipment_attachments WHERE equipment_id = ?`)
        .all(id) as Array<{ stored_filename: string }>;
      for (const a of atts) {
        filesToUnlink.push(resolveConfinedPath(paths.equipmentFilesDir, path.basename(a.stored_filename)));
      }
    } else if (entityType === 'inventory_item') {
      const inv = db
        .prepare(`SELECT sds_stored_filename FROM inventory_items WHERE id = ?`)
        .get(id) as { sds_stored_filename: string } | undefined;
      if (inv?.sds_stored_filename) {
        filesToUnlink.push(
          resolveConfinedPath(paths.inventorySdsDir, path.basename(inv.sds_stored_filename))
        );
      }
    } else if (entityType === 'correspondence') {
      const atts = db
        .prepare(`SELECT stored_filename FROM correspondence_attachments WHERE correspondence_id = ?`)
        .all(id) as Array<{ stored_filename: string }>;
      for (const a of atts) {
        filesToUnlink.push(
          resolveConfinedPath(paths.correspondenceFilesDir, path.basename(a.stored_filename))
        );
      }
    } else if (entityType === 'archive_report') {
      const atts = db
        .prepare(`SELECT stored_filename FROM report_attachments WHERE report_id = ?`)
        .all(id) as Array<{ stored_filename: string }>;
      for (const a of atts) {
        filesToUnlink.push(
          resolveConfinedPath(paths.reportsArchiveDir, path.basename(a.stored_filename))
        );
      }
    } else if (entityType === 'daily_operation') {
      const atts = db
        .prepare(`SELECT stored_filename FROM daily_operation_attachments WHERE operation_id = ?`)
        .all(id) as Array<{ stored_filename: string }>;
      for (const a of atts) {
        filesToUnlink.push(
          resolveConfinedPath(paths.operationsFilesDir, path.basename(a.stored_filename))
        );
      }
    } else if (entityType === 'meeting') {
      const atts = db
        .prepare(`SELECT stored_filename FROM meeting_attachments WHERE meeting_id = ?`)
        .all(id) as Array<{ stored_filename: string }>;
      for (const a of atts) {
        filesToUnlink.push(
          resolveConfinedPath(paths.meetingsFilesDir, path.basename(a.stored_filename))
        );
      }
    } else if (entityType === 'safety_record') {
      const atts = db
        .prepare(`SELECT stored_filename FROM safety_attachments WHERE safety_record_id = ?`)
        .all(id) as Array<{ stored_filename: string }>;
      for (const a of atts) {
        filesToUnlink.push(
          resolveConfinedPath(paths.safetyFilesDir, path.basename(a.stored_filename))
        );
      }
    }
  }

  try {
    db.transaction(() => {
      if (entityType === 'sample' || entityType === 'pvt_analysis') {
        db.prepare(
          `DELETE FROM lab_attachments WHERE entity_type = ? AND entity_id = ?`
        ).run(entityType, id);
      }
      db.prepare(
        `DELETE FROM ${config.table} WHERE id = ? AND deleted_at IS NOT NULL`
      ).run(id);
      recordAuditLog(db, {
        userId: ctx.user.id,
        usernameSnapshot: ctx.user.username,
        action: 'RECYCLE_PURGED',
        targetType: entityType,
        targetId: String(id),
        details: { label: row.label },
      });
    })();

    for (const fPath of filesToUnlink) {
      if (fs.existsSync(fPath)) {
        try {
          fs.unlinkSync(fPath);
        } catch {
          // ignore unlink failure
        }
      }
    }
  } catch {
    throw new AppServiceError(
      'لا يمكن الحذف النهائي لوجود سجلات فرعية مرتبطة بهذا السجل. احذف السجلات الفرعية نهائياً أولاً.',
      409,
      'PURGE_CONFLICT'
    );
  }
}
