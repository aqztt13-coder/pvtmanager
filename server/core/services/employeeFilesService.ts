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
  type DocExpiryState,
  type DocTypeScopeMode,
  type EmployeeDigitalDocumentRecord,
  type EmployeeDigitalFileSummary,
  type EmployeeDocRequirementRecord,
  type EmployeeFileAction,
  type EmployeeFilePermissionPolicy,
  type EmployeeScopeMode,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission, resolveSessionContext, type ActiveSessionContext } from './rbacService.ts';

export const DOC_ALERT_DAYS = 30;

export function computeDaysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  const todayIso = new Date().toISOString().slice(0, 10);
  const targetMs = Date.parse(`${dateStr}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(targetMs) || !Number.isFinite(todayMs)) {
    return null;
  }
  return Math.round((targetMs - todayMs) / (24 * 60 * 60 * 1000));
}

export function computeDocExpiryState(expiryDate: string | null | undefined): {
  expiry_state: DocExpiryState;
  days_until_expiry: number | null;
} {
  const days = computeDaysUntil(expiryDate);
  if (days === null) {
    return { expiry_state: 'no_expiry', days_until_expiry: null };
  }
  if (days < 0) {
    return { expiry_state: 'expired', days_until_expiry: days };
  }
  if (days <= DOC_ALERT_DAYS) {
    return { expiry_state: 'expiring_soon', days_until_expiry: days };
  }
  return { expiry_state: 'valid', days_until_expiry: days };
}

function parseJsonArray<T>(raw: string | undefined, fallback: T[]): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

interface RawFilePermRow {
  user_id: number;
  can_view: number;
  can_add: number;
  can_edit: number;
  can_delete: number;
  can_download: number;
  can_print: number;
  employee_scope_mode: EmployeeScopeMode;
  allowed_employee_ids_json: string;
  allowed_departments_json: string;
  doc_type_scope_mode: DocTypeScopeMode;
  allowed_doc_types_json: string;
  updated_by: number | null;
  updated_at: string;
}

export function getUserFilePermissionPolicy(
  db: SqliteDb,
  token: string | undefined,
  targetUserId: number
): EmployeeFilePermissionPolicy {
  assertPermission(db, token, 'employee_files.manage_permissions');

  const userRow = db
    .prepare(
      `
      SELECT u.id, u.username, u.full_name, r.code AS role_code
      FROM users u
      JOIN roles r ON r.id = u.role_id
      WHERE u.id = ? AND u.deleted_at IS NULL
    `
    )
    .get(targetUserId) as
    | { id: number; username: string; full_name: string; role_code: 'manager' | 'engineer' | 'viewer' }
    | undefined;
  if (!userRow) {
    throw new AppServiceError('المستخدم المطلوب غير موجود.', 404, 'USER_NOT_FOUND');
  }

  if (userRow.role_code === 'manager') {
    return {
      user_id: userRow.id,
      username: userRow.username,
      full_name: userRow.full_name,
      role_code: userRow.role_code,
      can_view: true,
      can_add: true,
      can_edit: true,
      can_delete: true,
      can_download: true,
      can_print: true,
      employee_scope_mode: 'all',
      allowed_employee_ids: [],
      allowed_departments: [],
      doc_type_scope_mode: 'all',
      allowed_doc_types: [],
      updated_by: null,
      updated_at: new Date().toISOString(),
    };
  }

  const row = db
    .prepare(`SELECT * FROM employee_file_permissions WHERE user_id = ?`)
    .get(targetUserId) as RawFilePermRow | undefined;

  if (!row) {
    return {
      user_id: userRow.id,
      username: userRow.username,
      full_name: userRow.full_name,
      role_code: userRow.role_code,
      can_view: false,
      can_add: false,
      can_edit: false,
      can_delete: false,
      can_download: false,
      can_print: false,
      employee_scope_mode: 'all',
      allowed_employee_ids: [],
      allowed_departments: [],
      doc_type_scope_mode: 'all',
      allowed_doc_types: [],
      updated_by: null,
      updated_at: '',
    };
  }

  return {
    user_id: userRow.id,
    username: userRow.username,
    full_name: userRow.full_name,
    role_code: userRow.role_code,
    can_view: row.can_view === 1,
    can_add: row.can_add === 1,
    can_edit: row.can_edit === 1,
    can_delete: row.can_delete === 1,
    can_download: row.can_download === 1,
    can_print: row.can_print === 1,
    employee_scope_mode: row.employee_scope_mode,
    allowed_employee_ids: parseJsonArray<number>(row.allowed_employee_ids_json, []),
    allowed_departments: parseJsonArray<string>(row.allowed_departments_json, []),
    doc_type_scope_mode: row.doc_type_scope_mode,
    allowed_doc_types: parseJsonArray<string>(row.allowed_doc_types_json, []),
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}

export function listAllUserFilePermissionPolicies(
  db: SqliteDb,
  token: string | undefined
): EmployeeFilePermissionPolicy[] {
  assertPermission(db, token, 'employee_files.manage_permissions');
  const users = db
    .prepare(
      `
      SELECT u.id
      FROM users u
      WHERE u.deleted_at IS NULL
      ORDER BY u.id ASC
    `
    )
    .all() as Array<{ id: number }>;

  return users.map((u) => getUserFilePermissionPolicy(db, token, u.id));
}

export function setUserFilePermissionPolicy(
  db: SqliteDb,
  token: string | undefined,
  targetUserId: number,
  input: {
    can_view: boolean;
    can_add: boolean;
    can_edit: boolean;
    can_delete: boolean;
    can_download: boolean;
    can_print: boolean;
    employee_scope_mode: EmployeeScopeMode;
    allowed_employee_ids: number[];
    allowed_departments: string[];
    doc_type_scope_mode: DocTypeScopeMode;
    allowed_doc_types: string[];
  }
): EmployeeFilePermissionPolicy {
  const ctx = assertPermission(db, token, 'employee_files.manage_permissions');

  const userRow = db
    .prepare(
      `
      SELECT u.id, u.username, r.code AS role_code
      FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.id = ? AND u.deleted_at IS NULL
    `
    )
    .get(targetUserId) as { id: number; username: string; role_code: string } | undefined;
  if (!userRow) {
    throw new AppServiceError('المستخدم المطلوب غير موجود.', 404, 'USER_NOT_FOUND');
  }
  if (userRow.role_code === 'manager') {
    throw new AppServiceError(
      'يمتلك المدير العام صلاحيات كاملة دائماً على الملفات الرقمية ولا يمكن تقييدها.',
      400,
      'CANNOT_RESTRICT_MANAGER'
    );
  }

  const empScopeModes: EmployeeScopeMode[] = ['all', 'specific_employees', 'departments'];
  if (!empScopeModes.includes(input.employee_scope_mode)) {
    throw new AppServiceError('نطاق الموظفين غير صالح.', 400, 'INVALID_SCOPE');
  }
  const docScopeModes: DocTypeScopeMode[] = ['all', 'specific_types'];
  if (!docScopeModes.includes(input.doc_type_scope_mode)) {
    throw new AppServiceError('نطاق أنواع الوثائق غير صالح.', 400, 'INVALID_SCOPE');
  }

  const cleanEmpIds = Array.from(
    new Set(
      (input.allowed_employee_ids ?? [])
        .map((id) => Math.floor(Number(id)))
        .filter((id) => Number.isFinite(id) && id > 0)
    )
  );
  const cleanDepts = Array.from(
    new Set(
      (input.allowed_departments ?? [])
        .map((d) => String(d).trim())
        .filter((d) => d.length > 0)
    )
  );
  const cleanDocTypes = Array.from(
    new Set(
      (input.allowed_doc_types ?? [])
        .map((c) => String(c).trim())
        .filter((c) => c.length > 0)
    )
  );

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `
      INSERT INTO employee_file_permissions (
        user_id, can_view, can_add, can_edit, can_delete, can_download, can_print,
        employee_scope_mode, allowed_employee_ids_json, allowed_departments_json,
        doc_type_scope_mode, allowed_doc_types_json, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        can_view = excluded.can_view,
        can_add = excluded.can_add,
        can_edit = excluded.can_edit,
        can_delete = excluded.can_delete,
        can_download = excluded.can_download,
        can_print = excluded.can_print,
        employee_scope_mode = excluded.employee_scope_mode,
        allowed_employee_ids_json = excluded.allowed_employee_ids_json,
        allowed_departments_json = excluded.allowed_departments_json,
        doc_type_scope_mode = excluded.doc_type_scope_mode,
        allowed_doc_types_json = excluded.allowed_doc_types_json,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `
    ).run(
      targetUserId,
      input.can_view ? 1 : 0,
      input.can_add ? 1 : 0,
      input.can_edit ? 1 : 0,
      input.can_delete ? 1 : 0,
      input.can_download ? 1 : 0,
      input.can_print ? 1 : 0,
      input.employee_scope_mode,
      JSON.stringify(cleanEmpIds),
      JSON.stringify(cleanDepts),
      input.doc_type_scope_mode,
      JSON.stringify(cleanDocTypes),
      ctx.user.id,
      now
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMPLOYEE_FILE_PERMS_UPDATED',
      targetType: 'user',
      targetId: String(targetUserId),
      details: {
        target_username: userRow.username,
        employee_scope_mode: input.employee_scope_mode,
        doc_type_scope_mode: input.doc_type_scope_mode,
        can_view: input.can_view,
        can_add: input.can_add,
        can_edit: input.can_edit,
        can_delete: input.can_delete,
        can_download: input.can_download,
        can_print: input.can_print,
      },
    });
  })();

  return getUserFilePermissionPolicy(db, token, targetUserId);
}

export function resolveEffectiveUserPolicy(
  db: SqliteDb,
  ctx: ActiveSessionContext
): {
  isManager: boolean;
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_download: boolean;
  can_print: boolean;
  employee_scope_mode: EmployeeScopeMode;
  allowed_employee_ids: number[];
  allowed_departments: string[];
  doc_type_scope_mode: DocTypeScopeMode;
  allowed_doc_types: string[];
} {
  if (ctx.user.role_code === 'manager') {
    return {
      isManager: true,
      can_view: true,
      can_add: true,
      can_edit: true,
      can_delete: true,
      can_download: true,
      can_print: true,
      employee_scope_mode: 'all',
      allowed_employee_ids: [],
      allowed_departments: [],
      doc_type_scope_mode: 'all',
      allowed_doc_types: [],
    };
  }

  const row = db
    .prepare(`SELECT * FROM employee_file_permissions WHERE user_id = ?`)
    .get(ctx.user.id) as RawFilePermRow | undefined;

  if (!row) {
    return {
      isManager: false,
      can_view: false,
      can_add: false,
      can_edit: false,
      can_delete: false,
      can_download: false,
      can_print: false,
      employee_scope_mode: 'specific_employees',
      allowed_employee_ids: [],
      allowed_departments: [],
      doc_type_scope_mode: 'specific_types',
      allowed_doc_types: [],
    };
  }

  return {
    isManager: false,
    can_view: row.can_view === 1,
    can_add: row.can_add === 1,
    can_edit: row.can_edit === 1,
    can_delete: row.can_delete === 1,
    can_download: row.can_download === 1,
    can_print: row.can_print === 1,
    employee_scope_mode: row.employee_scope_mode,
    allowed_employee_ids: parseJsonArray<number>(row.allowed_employee_ids_json, []),
    allowed_departments: parseJsonArray<string>(row.allowed_departments_json, []),
    doc_type_scope_mode: row.doc_type_scope_mode,
    allowed_doc_types: parseJsonArray<string>(row.allowed_doc_types_json, []),
  };
}

export function isEmployeeInPolicyScope(
  policy: ReturnType<typeof resolveEffectiveUserPolicy>,
  employeeId: number,
  employeeDepartment: string
): boolean {
  if (policy.isManager || policy.employee_scope_mode === 'all') {
    return true;
  }
  if (policy.employee_scope_mode === 'specific_employees') {
    return policy.allowed_employee_ids.includes(employeeId);
  }
  if (policy.employee_scope_mode === 'departments') {
    return policy.allowed_departments.includes(employeeDepartment);
  }
  return false;
}

export function isDocTypeInPolicyScope(
  policy: ReturnType<typeof resolveEffectiveUserPolicy>,
  docTypeCode: string
): boolean {
  if (policy.isManager || policy.doc_type_scope_mode === 'all') {
    return true;
  }
  return policy.allowed_doc_types.includes(docTypeCode);
}

export function assertDigitalFileAccess(
  db: SqliteDb,
  token: string | undefined,
  params: {
    action: EmployeeFileAction;
    employeeId: number;
    employeeDepartment: string;
    docTypeCode?: string;
  }
): ActiveSessionContext {
  const ctx = resolveSessionContext(db, token, { allowLocked: false });
  const policy = resolveEffectiveUserPolicy(db, ctx);

  if (policy.isManager) {
    return ctx;
  }

  if (!ctx.permissions.includes('employees.view')) {
    throw new AppServiceError(
      'ليس لديك صلاحية الوصول إلى وحدة الموظفين والملفات الرقمية.',
      403,
      'FORBIDDEN'
    );
  }

  const actionAllowedMap: Record<EmployeeFileAction, boolean> = {
    view: policy.can_view,
    add: policy.can_add,
    edit: policy.can_edit,
    delete: policy.can_delete,
    download: policy.can_download,
    print: policy.can_print,
  };

  if (!actionAllowedMap[params.action]) {
    throw new AppServiceError(
      'ليس لديك صلاحية تنفيذ هذا الإجراء على الملف الرقمي للموظف.',
      403,
      'DIGITAL_FILE_ACTION_FORBIDDEN'
    );
  }

  if (!isEmployeeInPolicyScope(policy, params.employeeId, params.employeeDepartment)) {
    throw new AppServiceError(
      'هذا الموظف خارج نطاق صلاحياتك في الملف الرقمي.',
      403,
      'DIGITAL_FILE_EMPLOYEE_SCOPE_FORBIDDEN'
    );
  }

  if (
    params.docTypeCode &&
    !isDocTypeInPolicyScope(policy, params.docTypeCode)
  ) {
    throw new AppServiceError(
      'هذا النوع من الوثائق خارج نطاق صلاحياتك.',
      403,
      'DIGITAL_FILE_DOCTYPE_SCOPE_FORBIDDEN'
    );
  }

  return ctx;
}

export function listEmployeeDocRequirements(
  db: SqliteDb,
  token: string | undefined
): EmployeeDocRequirementRecord[] {
  assertPermission(db, token, 'employees.view');
  return db
    .prepare(
      `
      SELECT
        lv.code AS doc_type_code,
        lv.label_ar,
        COALESCE(req.is_required, 0) AS is_required,
        COALESCE(req.updated_at, lv.updated_at) AS updated_at
      FROM lookup_values lv
      LEFT JOIN employee_doc_requirements req ON req.doc_type_code = lv.code
      WHERE lv.category = 'employee_doc_types' AND lv.deleted_at IS NULL AND lv.is_active = 1
      ORDER BY lv.sort_order ASC, lv.id ASC
    `
    )
    .all() as EmployeeDocRequirementRecord[];
}

export function setEmployeeDocRequirement(
  db: SqliteDb,
  token: string | undefined,
  docTypeCode: string,
  isRequired: boolean
): EmployeeDocRequirementRecord[] {
  const ctx = assertPermission(db, token, 'employee_files.manage_permissions');
  const code = docTypeCode.trim();
  const exists = db
    .prepare(
      `SELECT code, label_ar FROM lookup_values WHERE category = 'employee_doc_types' AND code = ? AND deleted_at IS NULL`
    )
    .get(code) as { code: string; label_ar: string } | undefined;
  if (!exists) {
    throw new AppServiceError('نوع الوثيقة المحدد غير موجود.', 404, 'DOC_TYPE_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `
      INSERT INTO employee_doc_requirements (doc_type_code, is_required, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(doc_type_code) DO UPDATE SET
        is_required = excluded.is_required,
        updated_at = excluded.updated_at
    `
    ).run(code, isRequired ? 1 : 0, now);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'DOC_REQUIREMENT_UPDATED',
      targetType: 'employee_doc_requirement',
      targetId: code,
      details: { label_ar: exists.label_ar, is_required: isRequired },
    });
  })();

  return listEmployeeDocRequirements(db, token);
}

export function getEmployeeDigitalFileSummary(
  db: SqliteDb,
  token: string | undefined,
  employeeId: number
): EmployeeDigitalFileSummary {
  const ctx = assertPermission(db, token, 'employees.view');
  const emp = db
    .prepare(`SELECT id, full_name, department FROM employees WHERE id = ? AND deleted_at IS NULL`)
    .get(employeeId) as { id: number; full_name: string; department: string } | undefined;
  if (!emp) {
    throw new AppServiceError('الموظف المطلوب غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
  }

  const policy = resolveEffectiveUserPolicy(db, ctx);
  const employeeAllowed = isEmployeeInPolicyScope(policy, emp.id, emp.department);

  const reqRows = db
    .prepare(
      `
      SELECT lv.code AS doc_type_code, lv.label_ar, COALESCE(req.is_required, 0) AS is_required
      FROM lookup_values lv
      LEFT JOIN employee_doc_requirements req ON req.doc_type_code = lv.code
      WHERE lv.category = 'employee_doc_types' AND lv.deleted_at IS NULL AND lv.is_active = 1
      ORDER BY lv.sort_order ASC, lv.id ASC
    `
    )
    .all() as Array<{ doc_type_code: string; label_ar: string; is_required: number }>;

  const allEmpDocs = db
    .prepare(
      `
      SELECT d.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM employee_digital_documents d
      LEFT JOIN users u ON u.id = d.uploaded_by
      WHERE d.employee_id = ? AND d.deleted_at IS NULL
      ORDER BY d.id DESC
    `
    )
    .all(employeeId) as Array<
    Omit<EmployeeDigitalDocumentRecord, 'expiry_state' | 'days_until_expiry'>
  >;

  const enrichedAll: EmployeeDigitalDocumentRecord[] = allEmpDocs.map((doc) => {
    const exp = computeDocExpiryState(doc.expiry_date);
    return {
      ...doc,
      expiry_state: exp.expiry_state,
      days_until_expiry: exp.days_until_expiry,
    };
  });

  // Strict 2D filtering: hide documents if user cannot view, or employee is out of scope, or doc type is out of scope
  const canViewEmployeeFiles = policy.can_view && employeeAllowed;
  const visibleDocs = canViewEmployeeFiles
    ? enrichedAll.filter((d) => isDocTypeInPolicyScope(policy, d.doc_type_code))
    : [];

  // Missing required tracker strictly scoped to visible documents and permitted doc types
  const visibleDocTypeCodes = new Set(visibleDocs.map((d) => d.doc_type_code));
  const validDocTypeCodes = new Set(
    visibleDocs
      .filter((d) => d.expiry_state !== 'expired')
      .map((d) => d.doc_type_code)
  );

  const visibleReqRows = canViewEmployeeFiles
    ? reqRows.filter((r) => isDocTypeInPolicyScope(policy, r.doc_type_code))
    : [];

  const requirements = visibleReqRows.map((r) => ({
    doc_type_code: r.doc_type_code,
    label_ar: r.label_ar,
    is_required: r.is_required === 1,
    uploaded: visibleDocTypeCodes.has(r.doc_type_code),
    has_valid_doc: validDocTypeCodes.has(r.doc_type_code),
  }));

  const missingRequiredTypes = canViewEmployeeFiles
    ? requirements
        .filter((r) => r.is_required && !r.uploaded)
        .map((r) => ({ doc_type_code: r.doc_type_code, label_ar: r.label_ar }))
    : [];

  const expiringCount = visibleDocs.filter((d) => d.expiry_state === 'expiring_soon').length;
  const expiredCount = visibleDocs.filter((d) => d.expiry_state === 'expired').length;

  return {
    documents: visibleDocs,
    requirements,
    missingRequiredTypes,
    expiringCount,
    expiredCount,
    effectivePermissions: {
      can_view: policy.can_view && employeeAllowed,
      can_add: policy.can_add && employeeAllowed,
      can_edit: policy.can_edit && employeeAllowed,
      can_delete: policy.can_delete && employeeAllowed,
      can_download: policy.can_download && employeeAllowed,
      can_print: policy.can_print && employeeAllowed,
      employee_allowed: employeeAllowed,
      allowed_doc_types:
        policy.isManager || policy.doc_type_scope_mode === 'all'
          ? 'all'
          : policy.allowed_doc_types,
    },
  };
}

export function uploadEmployeeDocument(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: {
    employee_id: number;
    doc_type_code: string;
    issue_date?: string;
    expiry_date?: string | null;
    notes?: string;
    filename: string;
    mimeType: string;
    base64Data: string;
  }
): EmployeeDigitalDocumentRecord {
  const employeeId = Math.floor(Number(input.employee_id));
  const emp = db
    .prepare(`SELECT id, full_name, department FROM employees WHERE id = ? AND deleted_at IS NULL`)
    .get(employeeId) as { id: number; full_name: string; department: string } | undefined;
  if (!emp) {
    throw new AppServiceError('الموظف المطلوب غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
  }

  const docTypeCode = (input.doc_type_code ?? '').trim();
  const docTypeRow = db
    .prepare(
      `SELECT code, label_ar FROM lookup_values WHERE category = 'employee_doc_types' AND code = ? AND deleted_at IS NULL AND is_active = 1`
    )
    .get(docTypeCode) as { code: string; label_ar: string } | undefined;
  if (!docTypeRow) {
    throw new AppServiceError('نوع الوثيقة المختار غير صالح أو غير نشط.', 400, 'INVALID_DOC_TYPE');
  }

  const ctx = assertDigitalFileAccess(db, token, {
    action: 'add',
    employeeId: emp.id,
    employeeDepartment: emp.department,
    docTypeCode,
  });

  const issueDate = (input.issue_date ?? '').trim();
  if (issueDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
    throw new AppServiceError('صيغة تاريخ الإصدار غير صالحة (YYYY-MM-DD).', 400, 'INVALID_DATE');
  }
  const expiryDate =
    input.expiry_date && input.expiry_date.trim() !== ''
      ? input.expiry_date.trim()
      : null;
  if (expiryDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
    throw new AppServiceError('صيغة تاريخ الانتهاء غير صالحة (YYYY-MM-DD).', 400, 'INVALID_DATE');
  }

  const validated = validateLabAttachmentUpload(
    input.filename,
    input.mimeType,
    input.base64Data
  );

  // Auto-derive document name strictly from document type (+ employee + sequence) without user input
  const existingCount = (
    db
      .prepare(
        `
        SELECT COUNT(*) AS total
        FROM employee_digital_documents
        WHERE employee_id = ? AND doc_type_code = ? AND deleted_at IS NULL
      `
      )
      .get(emp.id, docTypeCode) as { total: number }
  ).total;
  const seqSuffix = existingCount > 0 ? ` (${existingCount + 1})` : '';
  const derivedDocumentName = `${docTypeRow.label_ar} - ${emp.full_name}${seqSuffix}`;

  const safeStoredName = `emp-${emp.id}-${docTypeCode.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${validated.extension}`;
  const targetPath = resolveConfinedPath(paths.hrFilesDir, safeStoredName);
  fs.writeFileSync(targetPath, validated.buffer);

  const notes = (input.notes ?? '').trim().slice(0, 600);
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO employee_digital_documents (
          employee_id, doc_type_code, doc_type_label, derived_document_name,
          original_filename, stored_filename, mime_type, size_bytes,
          issue_date, expiry_date, notes, uploaded_by, uploaded_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        emp.id,
        docTypeCode,
        docTypeRow.label_ar,
        derivedDocumentName,
        validated.safeOriginalName,
        safeStoredName,
        validated.mimeType,
        validated.buffer.length,
        issueDate,
        expiryDate,
        notes,
        ctx.user.id,
        now,
        now
      );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMP_DOC_UPLOADED',
      targetType: 'employee_document',
      targetId: String(id),
      details: {
        employee_id: emp.id,
        employee_name: emp.full_name,
        doc_type_code: docTypeCode,
        derived_document_name: derivedDocumentName,
      },
    });
    return id;
  })();

  const created = db
    .prepare(
      `
      SELECT d.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM employee_digital_documents d
      LEFT JOIN users u ON u.id = d.uploaded_by
      WHERE d.id = ?
    `
    )
    .get(insertedId) as Omit<
    EmployeeDigitalDocumentRecord,
    'expiry_state' | 'days_until_expiry'
  >;

  return {
    ...created,
    ...computeDocExpiryState(created.expiry_date),
  };
}

export function updateEmployeeDocument(
  db: SqliteDb,
  token: string | undefined,
  docId: number,
  input: {
    issue_date?: string;
    expiry_date?: string | null;
    notes?: string;
  }
): EmployeeDigitalDocumentRecord {
  const row = db
    .prepare(
      `
      SELECT d.*, e.department
      FROM employee_digital_documents d
      JOIN employees e ON e.id = d.employee_id
      WHERE d.id = ? AND d.deleted_at IS NULL AND e.deleted_at IS NULL
    `
    )
    .get(docId) as
    | (Omit<EmployeeDigitalDocumentRecord, 'expiry_state' | 'days_until_expiry'> & {
        department: string;
      })
    | undefined;
  if (!row) {
    throw new AppServiceError('الوثيقة المطلوبة غير موجودة.', 404, 'DOCUMENT_NOT_FOUND');
  }

  const ctx = assertDigitalFileAccess(db, token, {
    action: 'edit',
    employeeId: row.employee_id,
    employeeDepartment: row.department,
    docTypeCode: row.doc_type_code,
  });

  const issueDate = (input.issue_date ?? '').trim();
  if (issueDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
    throw new AppServiceError('صيغة تاريخ الإصدار غير صالحة (YYYY-MM-DD).', 400, 'INVALID_DATE');
  }
  const expiryDate =
    input.expiry_date && input.expiry_date.trim() !== ''
      ? input.expiry_date.trim()
      : null;
  if (expiryDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
    throw new AppServiceError('صيغة تاريخ الانتهاء غير صالحة (YYYY-MM-DD).', 400, 'INVALID_DATE');
  }
  const notes = (input.notes ?? '').trim().slice(0, 600);
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `
      UPDATE employee_digital_documents
      SET issue_date = ?, expiry_date = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(issueDate, expiryDate, notes, now, docId);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMP_DOC_UPDATED',
      targetType: 'employee_document',
      targetId: String(docId),
      details: {
        employee_id: row.employee_id,
        derived_document_name: row.derived_document_name,
        expiry_date: expiryDate,
      },
    });
  })();

  const updated = db
    .prepare(
      `
      SELECT d.*, COALESCE(u.full_name, u.username, 'النظام') AS uploaded_by_name
      FROM employee_digital_documents d
      LEFT JOIN users u ON u.id = d.uploaded_by
      WHERE d.id = ?
    `
    )
    .get(docId) as Omit<
    EmployeeDigitalDocumentRecord,
    'expiry_state' | 'days_until_expiry'
  >;

  return {
    ...updated,
    ...computeDocExpiryState(updated.expiry_date),
  };
}

export function readEmployeeDocumentFile(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  docId: number,
  mode: 'view' | 'download' | 'print' = 'view'
): { record: EmployeeDigitalDocumentRecord; buffer: Buffer } {
  const row = db
    .prepare(
      `
      SELECT d.*, e.department
      FROM employee_digital_documents d
      JOIN employees e ON e.id = d.employee_id
      WHERE d.id = ? AND d.deleted_at IS NULL AND e.deleted_at IS NULL
    `
    )
    .get(docId) as
    | (Omit<EmployeeDigitalDocumentRecord, 'expiry_state' | 'days_until_expiry'> & {
        department: string;
      })
    | undefined;
  if (!row) {
    throw new AppServiceError('الوثيقة المطلوبة غير موجودة.', 404, 'DOCUMENT_NOT_FOUND');
  }

  const ctx = assertDigitalFileAccess(db, token, {
    action: mode,
    employeeId: row.employee_id,
    employeeDepartment: row.department,
    docTypeCode: row.doc_type_code,
  });

  const safePath = resolveConfinedPath(
    paths.hrFilesDir,
    path.basename(row.stored_filename)
  );
  if (!fs.existsSync(safePath)) {
    throw new AppServiceError('ملف الوثيقة مفقود على القرص.', 404, 'FILE_MISSING');
  }

  if (mode === 'download' || mode === 'print') {
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: mode === 'download' ? 'EMP_DOC_DOWNLOADED' : 'EMP_DOC_PRINTED',
      targetType: 'employee_document',
      targetId: String(docId),
      details: {
        employee_id: row.employee_id,
        derived_document_name: row.derived_document_name,
      },
    });
  }

  const { department: _dept, ...docFields } = row;
  return {
    record: {
      ...docFields,
      ...computeDocExpiryState(docFields.expiry_date),
    },
    buffer: fs.readFileSync(safePath),
  };
}

export function softDeleteEmployeeDocument(
  db: SqliteDb,
  token: string | undefined,
  docId: number
): void {
  const row = db
    .prepare(
      `
      SELECT d.*, e.department
      FROM employee_digital_documents d
      JOIN employees e ON e.id = d.employee_id
      WHERE d.id = ? AND d.deleted_at IS NULL AND e.deleted_at IS NULL
    `
    )
    .get(docId) as
    | (Omit<EmployeeDigitalDocumentRecord, 'expiry_state' | 'days_until_expiry'> & {
        department: string;
      })
    | undefined;
  if (!row) {
    throw new AppServiceError('الوثيقة المطلوبة غير موجودة.', 404, 'DOCUMENT_NOT_FOUND');
  }

  const ctx = assertDigitalFileAccess(db, token, {
    action: 'delete',
    employeeId: row.employee_id,
    employeeDepartment: row.department,
    docTypeCode: row.doc_type_code,
  });

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `UPDATE employee_digital_documents SET deleted_at = ?, updated_at = ? WHERE id = ?`
    ).run(now, now, docId);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMP_DOC_SOFT_DELETED',
      targetType: 'employee_document',
      targetId: String(docId),
      details: {
        employee_id: row.employee_id,
        derived_document_name: row.derived_document_name,
      },
    });
  })();
}

export function getEmployeeDocsAlertsSummary(
  db: SqliteDb,
  ctx?: ActiveSessionContext
): {
  expiredCount: number;
  expiringSoonCount: number;
  missingEmployeesCount: number;
} {
  const policy = ctx ? resolveEffectiveUserPolicy(db, ctx) : null;
  if (policy && !policy.can_view) {
    return { expiredCount: 0, expiringSoonCount: 0, missingEmployeesCount: 0 };
  }

  const docs = db
    .prepare(
      `
      SELECT d.employee_id, d.doc_type_code, d.expiry_date, e.department
      FROM employee_digital_documents d
      JOIN employees e ON e.id = d.employee_id
      WHERE d.deleted_at IS NULL AND e.deleted_at IS NULL AND d.expiry_date IS NOT NULL
    `
    )
    .all() as Array<{
    employee_id: number;
    doc_type_code: string;
    expiry_date: string | null;
    department: string;
  }>;

  let expiredCount = 0;
  let expiringSoonCount = 0;
  for (const d of docs) {
    if (
      policy &&
      (!isEmployeeInPolicyScope(policy, d.employee_id, d.department) ||
        !isDocTypeInPolicyScope(policy, d.doc_type_code))
    ) {
      continue;
    }
    const state = computeDocExpiryState(d.expiry_date).expiry_state;
    if (state === 'expired') expiredCount++;
    else if (state === 'expiring_soon') expiringSoonCount++;
  }

  const requiredRowsRaw = db
    .prepare(
      `
      SELECT req.doc_type_code
      FROM employee_doc_requirements req
      JOIN lookup_values lv ON lv.code = req.doc_type_code AND lv.category = 'employee_doc_types'
      WHERE req.is_required = 1 AND lv.deleted_at IS NULL AND lv.is_active = 1
    `
    )
    .all() as Array<{ doc_type_code: string }>;

  const requiredRows = policy
    ? requiredRowsRaw.filter((r) => isDocTypeInPolicyScope(policy, r.doc_type_code))
    : requiredRowsRaw;

  let missingEmployeesCount = 0;
  if (requiredRows.length > 0) {
    const activeEmpsRaw = db
      .prepare(
        `SELECT id, department FROM employees WHERE deleted_at IS NULL AND employment_status != 'terminated'`
      )
      .all() as Array<{ id: number; department: string }>;

    const activeEmps = policy
      ? activeEmpsRaw.filter((emp) =>
          isEmployeeInPolicyScope(policy, emp.id, emp.department)
        )
      : activeEmpsRaw;

    const docTypePairs = db
      .prepare(
        `
        SELECT DISTINCT employee_id, doc_type_code
        FROM employee_digital_documents
        WHERE deleted_at IS NULL
      `
      )
      .all() as Array<{ employee_id: number; doc_type_code: string }>;

    const map = new Map<number, Set<string>>();
    for (const pair of docTypePairs) {
      let set = map.get(pair.employee_id);
      if (!set) {
        set = new Set();
        map.set(pair.employee_id, set);
      }
      set.add(pair.doc_type_code);
    }

    for (const emp of activeEmps) {
      const empSet = map.get(emp.id);
      if (!empSet || requiredRows.some((r) => !empSet.has(r.doc_type_code))) {
        missingEmployeesCount++;
      }
    }
  }

  return { expiredCount, expiringSoonCount, missingEmployeesCount };
}
