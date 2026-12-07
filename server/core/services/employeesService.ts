import type { SqliteDb } from '../db/connection.ts';
import { escapeLikePattern, normalizeBoundedInteger, validateNonEmptyText } from '../security.ts';
import {
  AppServiceError,
  type AttendanceStatus,
  type CourseStatus,
  type EmployeeAttendanceRecord,
  type EmployeeCourseRecord,
  type EmployeeDigitalFileSummary,
  type EmployeeLeaveRecord,
  type EmployeeRecord,
  type EmployeeTransferRecord,
  type EmployeeTransferType,
  type EmploymentStatus,
  type HolidayType,
  type LeaveStatus,
  type OfficialHolidayRecord,
  type PaginatedResult,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import {
  computeDocExpiryState,
  getEmployeeDigitalFileSummary,
  isDocTypeInPolicyScope,
  isEmployeeInPolicyScope,
  resolveEffectiveUserPolicy,
} from './employeeFilesService.ts';
import { assertPermission } from './rbacService.ts';

const VALID_EMPLOYMENT_STATUS: EmploymentStatus[] = [
  'active',
  'on_leave',
  'seconded',
  'retired',
  'terminated',
];
const VALID_TRANSFER_TYPES: EmployeeTransferType[] = [
  'transfer',
  'promotion',
  'status_change',
  'assignment',
];
const VALID_ATTENDANCE_STATUS: AttendanceStatus[] = [
  'present',
  'absent',
  'late',
  'excused',
  'official_mission',
];
const VALID_LEAVE_STATUS: LeaveStatus[] = [
  'approved',
  'pending',
  'rejected',
  'cancelled',
];
const VALID_COURSE_STATUS: CourseStatus[] = [
  'completed',
  'in_progress',
  'scheduled',
];
const VALID_HOLIDAY_TYPES: HolidayType[] = [
  'national',
  'religious',
  'sectoral',
  'local',
];

function validateOptionalDate(raw: string | undefined, labelAr: string): string {
  const clean = (raw ?? '').trim();
  if (clean === '') return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new AppServiceError(
      `صيغة (${labelAr}) يجب أن تكون YYYY-MM-DD.`,
      400,
      'INVALID_DATE'
    );
  }
  return clean;
}

function validateRequiredDate(raw: string | undefined, labelAr: string): string {
  const clean = (raw ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new AppServiceError(
      `حقل (${labelAr}) مطلوب بصيغة تاريخ YYYY-MM-DD.`,
      400,
      'INVALID_DATE'
    );
  }
  return clean;
}

function validateEmployeeCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9._-]{2,40}$/.test(cleaned)) {
    throw new AppServiceError(
      'الرقم الوظيفي يجب أن يتكون من 2 إلى 40 حرفاً إنجليزياً أو أرقاماً أو الرموز (. _ -).',
      400,
      'INVALID_EMPLOYEE_CODE'
    );
  }
  return cleaned;
}

export interface EmployeesQueryParams {
  search?: string;
  department?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export function listEmployees(
  db: SqliteDb,
  token: string | undefined,
  params: EmployeesQueryParams = {}
): PaginatedResult<EmployeeRecord> {
  const ctx = assertPermission(db, token, 'employees.view');

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 25, 5, 200);
  const offset = (page - 1) * pageSize;

  const where: string[] = ['e.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.department && params.department.trim() !== '') {
    where.push('e.department = ?');
    bind.push(params.department.trim());
  }
  if (params.status && params.status.trim() !== '') {
    where.push('e.employment_status = ?');
    bind.push(params.status.trim());
  }
  if (params.search && params.search.trim() !== '') {
    const p = `%${escapeLikePattern(params.search.trim())}%`;
    where.push(
      `(e.full_name LIKE ? ESCAPE '\\' OR e.employee_code LIKE ? ESCAPE '\\' OR e.job_title LIKE ? ESCAPE '\\' OR e.department LIKE ? ESCAPE '\\' OR e.specialty LIKE ? ESCAPE '\\')`
    );
    bind.push(p, p, p, p, p);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM employees e ${whereSql}`)
    .get(...bind) as { total: number };

  const rows = db
    .prepare(
      `
      SELECT e.*
      FROM employees e
      ${whereSql}
      ORDER BY e.full_name ASC, e.id DESC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as EmployeeRecord[];

  const policy = resolveEffectiveUserPolicy(db, ctx);

  // Compute missing/expiring docs metrics strictly respecting 2D digital file permissions
  const requiredTypes = (
    db
      .prepare(
        `
        SELECT req.doc_type_code
        FROM employee_doc_requirements req
        JOIN lookup_values lv ON lv.code = req.doc_type_code AND lv.category = 'employee_doc_types'
        WHERE req.is_required = 1 AND lv.deleted_at IS NULL AND lv.is_active = 1
      `
      )
      .all() as Array<{ doc_type_code: string }>
  )
    .map((r) => r.doc_type_code)
    .filter((code) => isDocTypeInPolicyScope(policy, code));

  const items = rows.map((emp) => {
    if (!policy.can_view || !isEmployeeInPolicyScope(policy, emp.id, emp.department)) {
      return {
        ...emp,
        docs_count: 0,
        missing_docs_count: 0,
        expiring_docs_count: 0,
      };
    }

    const empDocs = (
      db
        .prepare(
          `SELECT doc_type_code, expiry_date FROM employee_digital_documents WHERE employee_id = ? AND deleted_at IS NULL`
        )
        .all(emp.id) as Array<{ doc_type_code: string; expiry_date: string | null }>
    ).filter((d) => isDocTypeInPolicyScope(policy, d.doc_type_code));

    const presentTypes = new Set(empDocs.map((d) => d.doc_type_code));
    const missingCount = requiredTypes.filter((c) => !presentTypes.has(c)).length;
    const expiringCount = empDocs.filter((d) => {
      const s = computeDocExpiryState(d.expiry_date).expiry_state;
      return s === 'expired' || s === 'expiring_soon';
    }).length;
    return {
      ...emp,
      docs_count: empDocs.length,
      missing_docs_count: missingCount,
      expiring_docs_count: expiringCount,
    };
  });

  return { items, total: totalRow.total, page, pageSize };
}

export function getEmployeeDetail(
  db: SqliteDb,
  token: string | undefined,
  employeeId: number
): {
  employee: EmployeeRecord;
  transfers: EmployeeTransferRecord[];
  attendance: EmployeeAttendanceRecord[];
  leaves: EmployeeLeaveRecord[];
  courses: EmployeeCourseRecord[];
  digitalFile: EmployeeDigitalFileSummary;
} {
  assertPermission(db, token, 'employees.view');

  const employee = db
    .prepare(`SELECT * FROM employees WHERE id = ? AND deleted_at IS NULL`)
    .get(employeeId) as EmployeeRecord | undefined;
  if (!employee) {
    throw new AppServiceError('الموظف المطلوب غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
  }

  const transfers = db
    .prepare(
      `
      SELECT t.*, u.username AS recorded_by_username
      FROM employee_transfers t
      LEFT JOIN users u ON u.id = t.recorded_by
      WHERE t.employee_id = ?
      ORDER BY t.effective_date DESC, t.id DESC
    `
    )
    .all(employeeId) as EmployeeTransferRecord[];

  const attendance = db
    .prepare(
      `
      SELECT a.*
      FROM employee_attendance a
      WHERE a.employee_id = ?
      ORDER BY a.attendance_date DESC, a.id DESC
      LIMIT 60
    `
    )
    .all(employeeId) as EmployeeAttendanceRecord[];

  const leaves = db
    .prepare(
      `
      SELECT l.*
      FROM employee_leaves l
      WHERE l.employee_id = ?
      ORDER BY l.start_date DESC, l.id DESC
    `
    )
    .all(employeeId) as EmployeeLeaveRecord[];

  const courses = db
    .prepare(
      `
      SELECT c.*
      FROM employee_courses c
      WHERE c.employee_id = ?
      ORDER BY c.start_date DESC, c.id DESC
    `
    )
    .all(employeeId) as EmployeeCourseRecord[];

  const digitalFile = getEmployeeDigitalFileSummary(db, token, employeeId);

  return {
    employee: {
      ...employee,
      docs_count: digitalFile.documents.length,
      missing_docs_count: digitalFile.missingRequiredTypes.length,
      expiring_docs_count: digitalFile.expiringCount + digitalFile.expiredCount,
    },
    transfers,
    attendance,
    leaves,
    courses,
    digitalFile,
  };
}

export function createEmployee(
  db: SqliteDb,
  token: string | undefined,
  input: {
    employee_code: string;
    full_name: string;
    job_title?: string;
    department?: string;
    specialty?: string;
    academic_qualification?: string;
    hire_date?: string;
    employment_status?: EmploymentStatus;
    phone?: string;
    email?: string;
    address?: string;
    annual_leave_balance?: number;
    sick_leave_balance?: number;
    notes?: string;
  }
): EmployeeRecord {
  const ctx = assertPermission(db, token, 'employees.create');

  const employeeCode = validateEmployeeCode(input.employee_code ?? '');
  const fullName = validateNonEmptyText(input.full_name, 'الاسم الرباعي للموظف', 3, 140);
  const jobTitle = (input.job_title ?? '').trim().slice(0, 120);
  const department = (input.department ?? '').trim().slice(0, 120);
  const specialty = (input.specialty ?? '').trim().slice(0, 120);
  const academicQualification = (input.academic_qualification ?? '').trim().slice(0, 120);
  const hireDate = validateOptionalDate(input.hire_date, 'تاريخ التعيين');
  const status: EmploymentStatus = input.employment_status ?? 'active';
  if (!VALID_EMPLOYMENT_STATUS.includes(status)) {
    throw new AppServiceError('الحالة الوظيفية غير صالحة.', 400, 'INVALID_STATUS');
  }
  const phone = (input.phone ?? '').trim().slice(0, 40);
  const email = (input.email ?? '').trim().slice(0, 120);
  const address = (input.address ?? '').trim().slice(0, 200);
  const annualBal = Number.isFinite(Number(input.annual_leave_balance))
    ? Math.max(0, Number(input.annual_leave_balance))
    : 30;
  const sickBal = Number.isFinite(Number(input.sick_leave_balance))
    ? Math.max(0, Number(input.sick_leave_balance))
    : 15;
  const notes = (input.notes ?? '').trim().slice(0, 1000);

  const dup = db
    .prepare(`SELECT id FROM employees WHERE employee_code = ? COLLATE NOCASE`)
    .get(employeeCode) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد موظف مسجل بنفس الرقم الوظيفي (أو في سلة المحذوفات).',
      409,
      'DUPLICATE_EMPLOYEE_CODE'
    );
  }

  const now = new Date().toISOString();
  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO employees (
          employee_code, full_name, job_title, department, specialty,
          academic_qualification, hire_date, employment_status, phone, email, address,
          annual_leave_balance, sick_leave_balance, notes,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(
        employeeCode,
        fullName,
        jobTitle,
        department,
        specialty,
        academicQualification,
        hireDate,
        status,
        phone,
        email,
        address,
        annualBal,
        sickBal,
        notes,
        ctx.user.id,
        now,
        now
      );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMPLOYEE_CREATED',
      targetType: 'employee',
      targetId: String(id),
      details: { employee_code: employeeCode, full_name: fullName, department },
    });
    return id;
  })();

  return db.prepare(`SELECT * FROM employees WHERE id = ?`).get(insertedId) as EmployeeRecord;
}

export function updateEmployee(
  db: SqliteDb,
  token: string | undefined,
  employeeId: number,
  input: {
    employee_code: string;
    full_name: string;
    job_title?: string;
    department?: string;
    specialty?: string;
    academic_qualification?: string;
    hire_date?: string;
    employment_status?: EmploymentStatus;
    phone?: string;
    email?: string;
    address?: string;
    annual_leave_balance?: number;
    sick_leave_balance?: number;
    notes?: string;
  }
): EmployeeRecord {
  const ctx = assertPermission(db, token, 'employees.update');
  const existing = db
    .prepare(`SELECT * FROM employees WHERE id = ? AND deleted_at IS NULL`)
    .get(employeeId) as EmployeeRecord | undefined;
  if (!existing) {
    throw new AppServiceError('الموظف المطلوب غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
  }

  const employeeCode = validateEmployeeCode(input.employee_code ?? '');
  const fullName = validateNonEmptyText(input.full_name, 'الاسم الرباعي للموظف', 3, 140);
  const jobTitle = (input.job_title ?? '').trim().slice(0, 120);
  const department = (input.department ?? '').trim().slice(0, 120);
  const specialty = (input.specialty ?? '').trim().slice(0, 120);
  const academicQualification = (input.academic_qualification ?? '').trim().slice(0, 120);
  const hireDate = validateOptionalDate(input.hire_date, 'تاريخ التعيين');
  const status: EmploymentStatus = input.employment_status ?? existing.employment_status;
  if (!VALID_EMPLOYMENT_STATUS.includes(status)) {
    throw new AppServiceError('الحالة الوظيفية غير صالحة.', 400, 'INVALID_STATUS');
  }
  const phone = (input.phone ?? '').trim().slice(0, 40);
  const email = (input.email ?? '').trim().slice(0, 120);
  const address = (input.address ?? '').trim().slice(0, 200);
  const annualBal = Number.isFinite(Number(input.annual_leave_balance))
    ? Math.max(0, Number(input.annual_leave_balance))
    : existing.annual_leave_balance;
  const sickBal = Number.isFinite(Number(input.sick_leave_balance))
    ? Math.max(0, Number(input.sick_leave_balance))
    : existing.sick_leave_balance;
  const notes = (input.notes ?? '').trim().slice(0, 1000);

  const dup = db
    .prepare(`SELECT id FROM employees WHERE employee_code = ? COLLATE NOCASE AND id != ?`)
    .get(employeeCode, employeeId) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'يوجد موظف آخر مسجل بنفس الرقم الوظيفي.',
      409,
      'DUPLICATE_EMPLOYEE_CODE'
    );
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `
      UPDATE employees
      SET employee_code = ?, full_name = ?, job_title = ?, department = ?, specialty = ?,
          academic_qualification = ?, hire_date = ?, employment_status = ?, phone = ?, email = ?,
          address = ?, annual_leave_balance = ?, sick_leave_balance = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(
      employeeCode,
      fullName,
      jobTitle,
      department,
      specialty,
      academicQualification,
      hireDate,
      status,
      phone,
      email,
      address,
      annualBal,
      sickBal,
      notes,
      now,
      employeeId
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMPLOYEE_UPDATED',
      targetType: 'employee',
      targetId: String(employeeId),
      details: { employee_code: employeeCode, full_name: fullName, department, status },
    });
  })();

  return db.prepare(`SELECT * FROM employees WHERE id = ?`).get(employeeId) as EmployeeRecord;
}

export function softDeleteEmployee(
  db: SqliteDb,
  token: string | undefined,
  employeeId: number
): void {
  const ctx = assertPermission(db, token, 'employees.delete');
  const existing = db
    .prepare(`SELECT * FROM employees WHERE id = ? AND deleted_at IS NULL`)
    .get(employeeId) as EmployeeRecord | undefined;
  if (!existing) {
    throw new AppServiceError('الموظف المطلوب غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE employees SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      employeeId
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMPLOYEE_SOFT_DELETED',
      targetType: 'employee',
      targetId: String(employeeId),
      details: { employee_code: existing.employee_code, full_name: existing.full_name },
    });
  })();
}

// --- Job Transfers & Status Changes ---

export function recordEmployeeTransfer(
  db: SqliteDb,
  token: string | undefined,
  employeeId: number,
  input: {
    transfer_type: EmployeeTransferType;
    to_department?: string;
    to_job_title?: string;
    new_status?: EmploymentStatus;
    effective_date: string;
    order_number?: string;
    notes?: string;
  }
): EmployeeTransferRecord {
  const ctx = assertPermission(db, token, 'employees.update');
  const emp = db
    .prepare(`SELECT * FROM employees WHERE id = ? AND deleted_at IS NULL`)
    .get(employeeId) as EmployeeRecord | undefined;
  if (!emp) {
    throw new AppServiceError('الموظف المطلوب غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
  }

  if (!VALID_TRANSFER_TYPES.includes(input.transfer_type)) {
    throw new AppServiceError('نوع الحركة الإدارية غير صالح.', 400, 'INVALID_TRANSFER_TYPE');
  }
  const effectiveDate = validateRequiredDate(input.effective_date, 'تاريخ النفاذ');
  const toDepartment = (input.to_department ?? emp.department).trim().slice(0, 120);
  const toJobTitle = (input.to_job_title ?? emp.job_title).trim().slice(0, 120);
  const newStatus: EmploymentStatus = input.new_status ?? emp.employment_status;
  if (!VALID_EMPLOYMENT_STATUS.includes(newStatus)) {
    throw new AppServiceError('الحالة الوظيفية الجديدة غير صالحة.', 400, 'INVALID_STATUS');
  }

  const orderNumber = (input.order_number ?? '').trim().slice(0, 80);
  const notes = (input.notes ?? '').trim().slice(0, 600);
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO employee_transfers (
          employee_id, transfer_type, from_department, to_department,
          from_job_title, to_job_title, previous_status, new_status,
          effective_date, order_number, notes, recorded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        employeeId,
        input.transfer_type,
        emp.department,
        toDepartment,
        emp.job_title,
        toJobTitle,
        emp.employment_status,
        newStatus,
        effectiveDate,
        orderNumber,
        notes,
        ctx.user.id,
        now
      );

    db.prepare(
      `
      UPDATE employees
      SET department = ?, job_title = ?, employment_status = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(toDepartment, toJobTitle, newStatus, now, employeeId);

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMPLOYEE_TRANSFER_RECORDED',
      targetType: 'employee',
      targetId: String(employeeId),
      details: {
        transfer_type: input.transfer_type,
        to_department: toDepartment,
        to_job_title: toJobTitle,
        new_status: newStatus,
      },
    });
    return id;
  })();

  return db
    .prepare(
      `
      SELECT t.*, u.username AS recorded_by_username
      FROM employee_transfers t LEFT JOIN users u ON u.id = t.recorded_by
      WHERE t.id = ?
    `
    )
    .get(insertedId) as EmployeeTransferRecord;
}

// --- Attendance & Absence ---

export function listAttendance(
  db: SqliteDb,
  token: string | undefined,
  params: { date?: string; employeeId?: number } = {}
): EmployeeAttendanceRecord[] {
  assertPermission(db, token, 'employees.view');

  const where: string[] = ['e.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    where.push('a.attendance_date = ?');
    bind.push(params.date);
  }
  if (params.employeeId && Number.isFinite(params.employeeId)) {
    where.push('a.employee_id = ?');
    bind.push(params.employeeId);
  }

  return db
    .prepare(
      `
      SELECT a.*, e.full_name AS employee_name, e.employee_code, e.department
      FROM employee_attendance a
      JOIN employees e ON e.id = a.employee_id
      WHERE ${where.join(' AND ')}
      ORDER BY a.attendance_date DESC, e.full_name ASC
      LIMIT 300
    `
    )
    .all(...bind) as EmployeeAttendanceRecord[];
}

export function upsertAttendanceRecord(
  db: SqliteDb,
  token: string | undefined,
  input: {
    employee_id: number;
    attendance_date: string;
    status: AttendanceStatus;
    check_in_time?: string;
    check_out_time?: string;
    notes?: string;
  }
): EmployeeAttendanceRecord {
  const ctx = assertPermission(db, token, 'employees.create');
  const employeeId = Math.floor(Number(input.employee_id));
  const emp = db
    .prepare(`SELECT id, full_name FROM employees WHERE id = ? AND deleted_at IS NULL`)
    .get(employeeId) as { id: number; full_name: string } | undefined;
  if (!emp) {
    throw new AppServiceError('الموظف المطلوب غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
  }

  const attendanceDate = validateRequiredDate(input.attendance_date, 'تاريخ الدوام');
  if (!VALID_ATTENDANCE_STATUS.includes(input.status)) {
    throw new AppServiceError('حالة الحضور غير صالحة.', 400, 'INVALID_ATTENDANCE_STATUS');
  }

  const checkIn = (input.check_in_time ?? '').trim().slice(0, 16);
  const checkOut = (input.check_out_time ?? '').trim().slice(0, 16);
  const notes = (input.notes ?? '').trim().slice(0, 400);
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `
      INSERT INTO employee_attendance (
        employee_id, attendance_date, status, check_in_time, check_out_time, notes, recorded_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(employee_id, attendance_date) DO UPDATE SET
        status = excluded.status,
        check_in_time = excluded.check_in_time,
        check_out_time = excluded.check_out_time,
        notes = excluded.notes,
        recorded_by = excluded.recorded_by
    `
    ).run(employeeId, attendanceDate, input.status, checkIn, checkOut, notes, ctx.user.id, now);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'ATTENDANCE_RECORDED',
      targetType: 'employee',
      targetId: String(employeeId),
      details: { attendance_date: attendanceDate, status: input.status, employee_name: emp.full_name },
    });
  })();

  return db
    .prepare(
      `
      SELECT a.*, e.full_name AS employee_name, e.employee_code, e.department
      FROM employee_attendance a
      JOIN employees e ON e.id = a.employee_id
      WHERE a.employee_id = ? AND a.attendance_date = ?
    `
    )
    .get(employeeId, attendanceDate) as EmployeeAttendanceRecord;
}

// --- Leaves Management ---

function computeDaysInclusive(startIso: string, endIso: string): number {
  const s = Date.parse(`${startIso}T00:00:00Z`);
  const e = Date.parse(`${endIso}T00:00:00Z`);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) {
    throw new AppServiceError(
      'تاريخ انتهاء الإجازة يجب أن يكون مساوياً أو بعد تاريخ البدء.',
      400,
      'INVALID_DATE_RANGE'
    );
  }
  return Math.round((e - s) / (24 * 60 * 60 * 1000)) + 1;
}

export function listEmployeeLeaves(
  db: SqliteDb,
  token: string | undefined,
  params: { employeeId?: number; status?: string } = {}
): EmployeeLeaveRecord[] {
  assertPermission(db, token, 'employees.view');

  const where: string[] = ['e.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.employeeId && Number.isFinite(params.employeeId)) {
    where.push('l.employee_id = ?');
    bind.push(params.employeeId);
  }
  if (params.status && params.status.trim() !== '') {
    where.push('l.status = ?');
    bind.push(params.status.trim());
  }

  return db
    .prepare(
      `
      SELECT l.*, e.full_name AS employee_name, e.employee_code, e.department
      FROM employee_leaves l
      JOIN employees e ON e.id = l.employee_id
      WHERE ${where.join(' AND ')}
      ORDER BY l.start_date DESC, l.id DESC
      LIMIT 300
    `
    )
    .all(...bind) as EmployeeLeaveRecord[];
}

export function createEmployeeLeave(
  db: SqliteDb,
  token: string | undefined,
  input: {
    employee_id: number;
    leave_type_code: string;
    start_date: string;
    end_date: string;
    duration_days?: number;
    status?: LeaveStatus;
    reason?: string;
    approved_by_name?: string;
  }
): EmployeeLeaveRecord {
  const ctx = assertPermission(db, token, 'employees.create');
  const employeeId = Math.floor(Number(input.employee_id));
  const emp = db
    .prepare(`SELECT * FROM employees WHERE id = ? AND deleted_at IS NULL`)
    .get(employeeId) as EmployeeRecord | undefined;
  if (!emp) {
    throw new AppServiceError('الموظف المطلوب غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
  }

  const leaveCode = (input.leave_type_code ?? '').trim();
  const leaveLookup = db
    .prepare(
      `SELECT code, label_ar FROM lookup_values WHERE category = 'leave_types' AND code = ? AND deleted_at IS NULL`
    )
    .get(leaveCode) as { code: string; label_ar: string } | undefined;
  const leaveLabel = leaveLookup ? leaveLookup.label_ar : leaveCode || 'إجازة اعتيادية';

  const startDate = validateRequiredDate(input.start_date, 'تاريخ بدء الإجازة');
  const endDate = validateRequiredDate(input.end_date, 'تاريخ انتهاء الإجازة');
  const computedDays = computeDaysInclusive(startDate, endDate);
  const durationDays =
    input.duration_days && Number(input.duration_days) > 0
      ? Number(input.duration_days)
      : computedDays;

  const status: LeaveStatus = input.status ?? 'approved';
  if (!VALID_LEAVE_STATUS.includes(status)) {
    throw new AppServiceError('حالة الإجازة غير صالحة.', 400, 'INVALID_LEAVE_STATUS');
  }

  const reason = (input.reason ?? '').trim().slice(0, 600);
  const approvedBy = (input.approved_by_name ?? ctx.user.full_name).trim().slice(0, 120);
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO employee_leaves (
          employee_id, leave_type_code, leave_type_label, start_date, end_date,
          duration_days, status, reason, approved_by_name, recorded_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        employeeId,
        leaveCode,
        leaveLabel,
        startDate,
        endDate,
        durationDays,
        status,
        reason,
        approvedBy,
        ctx.user.id,
        now,
        now
      );

    // Deduct balance immediately when approved for annual / sick leave types
    if (status === 'approved') {
      if (leaveCode === 'ANNUAL' || leaveLabel.includes('اعتيادية') || leaveLabel.includes('سنوية')) {
        db.prepare(
          `UPDATE employees SET annual_leave_balance = MAX(0, annual_leave_balance - ?), updated_at = ? WHERE id = ?`
        ).run(durationDays, now, employeeId);
      } else if (leaveCode === 'SICK' || leaveLabel.includes('مرضية')) {
        db.prepare(
          `UPDATE employees SET sick_leave_balance = MAX(0, sick_leave_balance - ?), updated_at = ? WHERE id = ?`
        ).run(durationDays, now, employeeId);
      }
    }

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMPLOYEE_LEAVE_RECORDED',
      targetType: 'employee_leave',
      targetId: String(id),
      details: {
        employee_id: employeeId,
        employee_name: emp.full_name,
        leave_type: leaveLabel,
        duration_days: durationDays,
        status,
      },
    });
    return id;
  })();

  return db
    .prepare(
      `
      SELECT l.*, e.full_name AS employee_name, e.employee_code, e.department
      FROM employee_leaves l JOIN employees e ON e.id = l.employee_id
      WHERE l.id = ?
    `
    )
    .get(insertedId) as EmployeeLeaveRecord;
}

export function updateEmployeeLeaveStatus(
  db: SqliteDb,
  token: string | undefined,
  leaveId: number,
  newStatus: LeaveStatus
): EmployeeLeaveRecord {
  const ctx = assertPermission(db, token, 'employees.update');
  if (!VALID_LEAVE_STATUS.includes(newStatus)) {
    throw new AppServiceError('حالة الإجازة غير صالحة.', 400, 'INVALID_LEAVE_STATUS');
  }

  const leave = db
    .prepare(
      `
      SELECT l.*
      FROM employee_leaves l
      JOIN employees e ON e.id = l.employee_id
      WHERE l.id = ? AND e.deleted_at IS NULL
    `
    )
    .get(leaveId) as EmployeeLeaveRecord | undefined;
  if (!leave) {
    throw new AppServiceError('سجل الإجازة غير موجود.', 404, 'LEAVE_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    if (leave.status !== 'approved' && newStatus === 'approved') {
      if (leave.leave_type_code === 'ANNUAL' || leave.leave_type_label.includes('اعتيادية')) {
        db.prepare(
          `UPDATE employees SET annual_leave_balance = MAX(0, annual_leave_balance - ?), updated_at = ? WHERE id = ?`
        ).run(leave.duration_days, now, leave.employee_id);
      } else if (leave.leave_type_code === 'SICK' || leave.leave_type_label.includes('مرضية')) {
        db.prepare(
          `UPDATE employees SET sick_leave_balance = MAX(0, sick_leave_balance - ?), updated_at = ? WHERE id = ?`
        ).run(leave.duration_days, now, leave.employee_id);
      }
    } else if (leave.status === 'approved' && (newStatus === 'cancelled' || newStatus === 'rejected')) {
      if (leave.leave_type_code === 'ANNUAL' || leave.leave_type_label.includes('اعتيادية')) {
        db.prepare(
          `UPDATE employees SET annual_leave_balance = annual_leave_balance + ?, updated_at = ? WHERE id = ?`
        ).run(leave.duration_days, now, leave.employee_id);
      } else if (leave.leave_type_code === 'SICK' || leave.leave_type_label.includes('مرضية')) {
        db.prepare(
          `UPDATE employees SET sick_leave_balance = sick_leave_balance + ?, updated_at = ? WHERE id = ?`
        ).run(leave.duration_days, now, leave.employee_id);
      }
    }

    db.prepare(`UPDATE employee_leaves SET status = ?, updated_at = ? WHERE id = ?`).run(
      newStatus,
      now,
      leaveId
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMPLOYEE_LEAVE_STATUS_UPDATED',
      targetType: 'employee_leave',
      targetId: String(leaveId),
      details: { previous: leave.status, next: newStatus },
    });
  })();

  return db
    .prepare(
      `
      SELECT l.*, e.full_name AS employee_name, e.employee_code, e.department
      FROM employee_leaves l JOIN employees e ON e.id = l.employee_id
      WHERE l.id = ?
    `
    )
    .get(leaveId) as EmployeeLeaveRecord;
}

// --- Training Courses ---

export function listEmployeeCourses(
  db: SqliteDb,
  token: string | undefined,
  employeeId?: number
): EmployeeCourseRecord[] {
  assertPermission(db, token, 'employees.view');
  const where = ['e.deleted_at IS NULL'];
  const bind: Array<string | number> = [];
  if (employeeId && Number.isFinite(employeeId)) {
    where.push('c.employee_id = ?');
    bind.push(employeeId);
  }
  return db
    .prepare(
      `
      SELECT c.*, e.full_name AS employee_name, e.employee_code, e.department
      FROM employee_courses c
      JOIN employees e ON e.id = c.employee_id
      WHERE ${where.join(' AND ')}
      ORDER BY c.start_date DESC, c.id DESC
      LIMIT 300
    `
    )
    .all(...bind) as EmployeeCourseRecord[];
}

export function createEmployeeCourse(
  db: SqliteDb,
  token: string | undefined,
  input: {
    employee_id: number;
    course_title: string;
    provider?: string;
    location?: string;
    start_date: string;
    end_date?: string;
    duration_hours?: number;
    certificate_status?: CourseStatus;
    grade_or_result?: string;
    notes?: string;
  }
): EmployeeCourseRecord {
  const ctx = assertPermission(db, token, 'employees.create');
  const employeeId = Math.floor(Number(input.employee_id));
  const emp = db
    .prepare(`SELECT id, full_name FROM employees WHERE id = ? AND deleted_at IS NULL`)
    .get(employeeId) as { id: number; full_name: string } | undefined;
  if (!emp) {
    throw new AppServiceError('الموظف المطلوب غير موجود.', 404, 'EMPLOYEE_NOT_FOUND');
  }

  const courseTitle = validateNonEmptyText(input.course_title, 'عنوان الدورة التدريبية', 2, 160);
  const startDate = validateRequiredDate(input.start_date, 'تاريخ بدء الدورة');
  const endDate = validateOptionalDate(input.end_date, 'تاريخ انتهاء الدورة');
  const provider = (input.provider ?? '').trim().slice(0, 140);
  const location = (input.location ?? '').trim().slice(0, 120);
  const durationHours = Math.max(0, Number(input.duration_hours ?? 0) || 0);
  const certStatus: CourseStatus = input.certificate_status ?? 'completed';
  if (!VALID_COURSE_STATUS.includes(certStatus)) {
    throw new AppServiceError('حالة الشهادة غير صالحة.', 400, 'INVALID_COURSE_STATUS');
  }
  const grade = (input.grade_or_result ?? '').trim().slice(0, 80);
  const notes = (input.notes ?? '').trim().slice(0, 600);
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO employee_courses (
          employee_id, course_title, provider, location, start_date, end_date,
          duration_hours, certificate_status, grade_or_result, notes, recorded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        employeeId,
        courseTitle,
        provider,
        location,
        startDate,
        endDate,
        durationHours,
        certStatus,
        grade,
        notes,
        ctx.user.id,
        now
      );

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'EMPLOYEE_COURSE_RECORDED',
      targetType: 'employee_course',
      targetId: String(id),
      details: { employee_id: employeeId, employee_name: emp.full_name, course_title: courseTitle },
    });
    return id;
  })();

  return db
    .prepare(
      `
      SELECT c.*, e.full_name AS employee_name, e.employee_code, e.department
      FROM employee_courses c JOIN employees e ON e.id = c.employee_id
      WHERE c.id = ?
    `
    )
    .get(insertedId) as EmployeeCourseRecord;
}

// --- Official Holidays ---

export function listOfficialHolidays(
  db: SqliteDb,
  token: string | undefined
): OfficialHolidayRecord[] {
  assertPermission(db, token, 'employees.view');
  return db
    .prepare(
      `SELECT * FROM official_holidays WHERE deleted_at IS NULL ORDER BY holiday_date DESC, id DESC`
    )
    .all() as OfficialHolidayRecord[];
}

export function createOfficialHoliday(
  db: SqliteDb,
  token: string | undefined,
  input: {
    title: string;
    holiday_date: string;
    end_date?: string;
    holiday_type?: HolidayType;
    notes?: string;
  }
): OfficialHolidayRecord {
  const ctx = assertPermission(db, token, 'employees.create');
  const title = validateNonEmptyText(input.title, 'عنوان العطلة الرسمية', 2, 140);
  const holidayDate = validateRequiredDate(input.holiday_date, 'تاريخ العطلة');
  const endDate = validateOptionalDate(input.end_date, 'تاريخ الانتهاء');
  const holidayType: HolidayType = input.holiday_type ?? 'national';
  if (!VALID_HOLIDAY_TYPES.includes(holidayType)) {
    throw new AppServiceError('نوع العطلة غير صالح.', 400, 'INVALID_HOLIDAY_TYPE');
  }
  const notes = (input.notes ?? '').trim().slice(0, 600);
  const now = new Date().toISOString();

  const insertedId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO official_holidays (
          title, holiday_date, end_date, holiday_type, notes, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `
      )
      .run(title, holidayDate, endDate, holidayType, notes, ctx.user.id, now, now);

    const id = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'HOLIDAY_CREATED',
      targetType: 'official_holiday',
      targetId: String(id),
      details: { title, holiday_date: holidayDate },
    });
    return id;
  })();

  return db
    .prepare(`SELECT * FROM official_holidays WHERE id = ?`)
    .get(insertedId) as OfficialHolidayRecord;
}

export function softDeleteOfficialHoliday(
  db: SqliteDb,
  token: string | undefined,
  holidayId: number
): void {
  const ctx = assertPermission(db, token, 'employees.delete');
  const existing = db
    .prepare(`SELECT * FROM official_holidays WHERE id = ? AND deleted_at IS NULL`)
    .get(holidayId) as OfficialHolidayRecord | undefined;
  if (!existing) {
    throw new AppServiceError('العطلة المطلوبة غير موجودة.', 404, 'HOLIDAY_NOT_FOUND');
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE official_holidays SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      holidayId
    );
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'HOLIDAY_SOFT_DELETED',
      targetType: 'official_holiday',
      targetId: String(holidayId),
      details: { title: existing.title },
    });
  })();
}

// --- Printable / Exportable HR Reports ---

export function getHrReportsData(
  db: SqliteDb,
  token: string | undefined,
  filters: { department?: string; status?: string } = {}
): {
  employees: EmployeeRecord[];
  leaves: EmployeeLeaveRecord[];
  courses: EmployeeCourseRecord[];
  holidays: OfficialHolidayRecord[];
} {
  assertPermission(db, token, 'employees.reports');

  const empRes = listEmployees(db, token, {
    department: filters.department,
    status: filters.status,
    page: 1,
    pageSize: 200,
  });

  const leaves = listEmployeeLeaves(db, token, {});
  const courses = listEmployeeCourses(db, token);
  const holidays = listOfficialHolidays(db, token);

  return {
    employees: empRes.items,
    leaves,
    courses,
    holidays,
  };
}
