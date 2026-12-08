import type { SqliteDb } from '../db/connection.ts';
import {
  normalizeBoundedInteger,
  escapeLikePattern,
  hashPassword,
  validateNonEmptyText,
  validatePasswordStrength,
  validateUsername,
} from '../security.ts';
import {
  AppServiceError,
  type PaginatedResult,
  type PermissionCode,
  type PermissionRecord,
  type RoleCode,
  type RoleRecord,
  type UserPermissionOverride,
  type UserSummary,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertAnyPermission, assertPermission } from './rbacService.ts';

export interface UsersQueryParams {
  search?: string;
  roleCode?: string;
  status?: 'all' | 'active' | 'inactive';
  sortBy?: 'full_name' | 'username' | 'role_name_ar' | 'created_at';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

const USER_SORT_COLUMN: Record<string, string> = {
  full_name: 'u.full_name',
  username: 'u.username',
  role_name_ar: 'r.name_ar',
  created_at: 'u.created_at',
};

export function listUsers(
  db: SqliteDb,
  token: string | undefined,
  params: UsersQueryParams
): PaginatedResult<UserSummary> {
  assertAnyPermission(db, token, ['users.view', 'roles.manage']);

  const page = normalizeBoundedInteger(params.page, 1, 1, 1000000);
  const pageSize = normalizeBoundedInteger(params.pageSize, 10, 5, 100);
  const offset = (page - 1) * pageSize;

  const sortCol = USER_SORT_COLUMN[params.sortBy ?? 'created_at'] ?? 'u.created_at';
  const sortDir = params.sortDir === 'asc' ? 'ASC' : 'DESC';

  const where: string[] = ['u.deleted_at IS NULL'];
  const bind: Array<string | number> = [];

  if (params.roleCode && params.roleCode !== 'all') {
    where.push('r.code = ?');
    bind.push(params.roleCode);
  }
  if (params.status === 'active') {
    where.push('u.is_active = 1');
  } else if (params.status === 'inactive') {
    where.push('u.is_active = 0');
  }

  if (params.search && params.search.trim() !== '') {
    const pattern = `%${escapeLikePattern(params.search.trim())}%`;
    where.push(
      `(u.username LIKE ? ESCAPE '\\' OR u.full_name LIKE ? ESCAPE '\\' OR u.job_title LIKE ? ESCAPE '\\' OR u.division_name LIKE ? ESCAPE '\\')`
    );
    bind.push(pattern, pattern, pattern, pattern);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;

  const totalRow = db
    .prepare(
      `
      SELECT COUNT(*) AS total
      FROM users u
      JOIN roles r ON r.id = u.role_id
      ${whereSql}
    `
    )
    .get(...bind) as { total: number };

  const items = db
    .prepare(
      `
      SELECT
        u.id,
        u.username,
        u.full_name,
        u.role_id,
        r.code AS role_code,
        r.name_ar AS role_name_ar,
        u.division_name,
        u.job_title,
        u.is_active,
        u.last_login_at,
        u.created_at,
        u.updated_at,
        u.deleted_at
      FROM users u
      JOIN roles r ON r.id = u.role_id
      ${whereSql}
      ORDER BY ${sortCol} ${sortDir}, u.id DESC
      LIMIT ? OFFSET ?
    `
    )
    .all(...bind, pageSize, offset) as UserSummary[];

  return { items, total: totalRow.total, page, pageSize };
}

export async function createUser(
  db: SqliteDb,
  token: string | undefined,
  input: {
    username: string;
    password: string;
    full_name: string;
    role_code: RoleCode;
    division_name: string;
    job_title: string;
    is_active?: boolean;
  }
): Promise<UserSummary> {
  const ctx = assertPermission(db, token, 'users.create');
  const username = validateUsername(input.username ?? '');
  validatePasswordStrength(input.password ?? '');
  const fullName = validateNonEmptyText(input.full_name, 'الاسم الكامل', 3, 120);
  const divisionName = validateNonEmptyText(
    input.division_name || ctx.user.division_name,
    'الشعبة / القسم',
    2,
    180
  );
  const jobTitle = (input.job_title ?? '').trim().slice(0, 120);

  const role = db
    .prepare(`SELECT id, code, name_ar FROM roles WHERE code = ?`)
    .get(input.role_code) as { id: number; code: RoleCode; name_ar: string } | undefined;
  if (!role) {
    throw new AppServiceError('الدور المحدد غير موجود.', 400, 'INVALID_ROLE');
  }

  const dup = db
    .prepare(`SELECT id FROM users WHERE username = ? COLLATE NOCASE`)
    .get(username) as { id: number } | undefined;
  if (dup) {
    throw new AppServiceError(
      'اسم المستخدم مستخدم مسبقاً (أو موجود في سلة المحذوفات).',
      409,
      'DUPLICATE_USERNAME'
    );
  }

  const now = new Date().toISOString();
  const passwordHash = await hashPassword(input.password);
  const isActive = input.is_active === false ? 0 : 1;

  const newId = db.transaction(() => {
    const res = db
      .prepare(
        `
        INSERT INTO users (
          username, password_hash, full_name, role_id, division_name, job_title,
          is_active, last_login_at, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL)
      `
      )
      .run(
        username,
        passwordHash,
        fullName,
        role.id,
        divisionName,
        jobTitle,
        isActive,
        now,
        now
      );

    const insertedId = Number(res.lastInsertRowid);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'USER_CREATED',
      targetType: 'user',
      targetId: String(insertedId),
      details: { username, full_name: fullName, role: role.code },
    });
    return insertedId;
  })();

  return db
    .prepare(
      `
      SELECT u.id, u.username, u.full_name, u.role_id, r.code AS role_code,
             r.name_ar AS role_name_ar, u.division_name, u.job_title,
             u.is_active, u.last_login_at, u.created_at, u.updated_at, u.deleted_at
      FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?
    `
    )
    .get(newId) as UserSummary;
}

export async function updateUser(
  db: SqliteDb,
  token: string | undefined,
  userId: number,
  input: {
    full_name: string;
    role_code: RoleCode;
    division_name: string;
    job_title: string;
    is_active: boolean;
    new_password?: string;
  }
): Promise<UserSummary> {
  const ctx = assertPermission(db, token, 'users.update');
  const existing = db
    .prepare(
      `
      SELECT u.id, u.username, u.role_id, r.code AS role_code, u.is_active, u.deleted_at
      FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.id = ?
    `
    )
    .get(userId) as
    | {
        id: number;
        username: string;
        role_id: number;
        role_code: RoleCode;
        is_active: number;
        deleted_at: string | null;
      }
    | undefined;

  if (!existing || existing.deleted_at !== null) {
    throw new AppServiceError('المستخدم غير موجود.', 404, 'USER_NOT_FOUND');
  }

  const targetRole = db
    .prepare(`SELECT id, code FROM roles WHERE code = ?`)
    .get(input.role_code) as { id: number; code: RoleCode } | undefined;
  if (!targetRole) {
    throw new AppServiceError('الدور المحدد غير صالح.', 400, 'INVALID_ROLE');
  }

  // Guard against disabling or demoting the last active Manager
  if (
    existing.role_code === 'manager' &&
    (targetRole.code !== 'manager' || !input.is_active)
  ) {
    const otherActiveManagers = db
      .prepare(
        `
        SELECT COUNT(*) AS total
        FROM users u
        JOIN roles r ON r.id = u.role_id
        WHERE r.code = 'manager' AND u.is_active = 1 AND u.deleted_at IS NULL AND u.id != ?
      `
      )
      .get(userId) as { total: number };
    if (otherActiveManagers.total === 0) {
      throw new AppServiceError(
        'لا يمكن تعطيل أو تغيير دور المدير النشط الوحيد في النظام.',
        400,
        'LAST_MANAGER_GUARD'
      );
    }
  }

  const fullName = validateNonEmptyText(input.full_name, 'الاسم الكامل', 3, 120);
  const divisionName = validateNonEmptyText(
    input.division_name,
    'الشعبة / القسم',
    2,
    180
  );
  const jobTitle = (input.job_title ?? '').trim().slice(0, 120);
  const isActive = input.is_active ? 1 : 0;
  const now = new Date().toISOString();

  let newHash: string | null = null;
  if (input.new_password && input.new_password.trim() !== '') {
    validatePasswordStrength(input.new_password);
    newHash = await hashPassword(input.new_password);
  }

  db.transaction(() => {
    if (newHash) {
      db.prepare(
        `
        UPDATE users
        SET full_name = ?, role_id = ?, division_name = ?, job_title = ?,
            is_active = ?, password_hash = ?, updated_at = ?
        WHERE id = ?
      `
      ).run(
        fullName,
        targetRole.id,
        divisionName,
        jobTitle,
        isActive,
        newHash,
        now,
        userId
      );
    } else {
      db.prepare(
        `
        UPDATE users
        SET full_name = ?, role_id = ?, division_name = ?, job_title = ?,
            is_active = ?, updated_at = ?
        WHERE id = ?
      `
      ).run(fullName, targetRole.id, divisionName, jobTitle, isActive, now, userId);
    }

    if (isActive === 0 || Boolean(newHash) || targetRole.id !== existing.role_id) {
      db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
    }

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'USER_UPDATED',
      targetType: 'user',
      targetId: String(userId),
      details: {
        target_username: existing.username,
        role: targetRole.code,
        is_active: Boolean(isActive),
        password_changed: Boolean(newHash),
      },
    });
  })();

  return db
    .prepare(
      `
      SELECT u.id, u.username, u.full_name, u.role_id, r.code AS role_code,
             r.name_ar AS role_name_ar, u.division_name, u.job_title,
             u.is_active, u.last_login_at, u.created_at, u.updated_at, u.deleted_at
      FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?
    `
    )
    .get(userId) as UserSummary;
}

export function softDeleteUser(
  db: SqliteDb,
  token: string | undefined,
  userId: number
): void {
  const ctx = assertPermission(db, token, 'users.delete');
  if (ctx.user.id === userId) {
    throw new AppServiceError(
      'لا يمكنك حذف حسابك النشط أثناء تسجيل الدخول.',
      400,
      'SELF_DELETE_BLOCKED'
    );
  }

  const target = db
    .prepare(
      `
      SELECT u.id, u.username, r.code AS role_code, u.deleted_at
      FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?
    `
    )
    .get(userId) as
    | { id: number; username: string; role_code: RoleCode; deleted_at: string | null }
    | undefined;

  if (!target || target.deleted_at !== null) {
    throw new AppServiceError('المستخدم غير موجود.', 404, 'USER_NOT_FOUND');
  }

  if (target.role_code === 'manager') {
    const otherManagers = db
      .prepare(
        `
        SELECT COUNT(*) AS total FROM users u
        JOIN roles r ON r.id = u.role_id
        WHERE r.code = 'manager' AND u.is_active = 1 AND u.deleted_at IS NULL AND u.id != ?
      `
      )
      .get(userId) as { total: number };
    if (otherManagers.total === 0) {
      throw new AppServiceError(
        'لا يمكن حذف المدير النشط الوحيد في النظام.',
        400,
        'LAST_MANAGER_GUARD'
      );
    }
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE users SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
      now,
      now,
      userId
    );
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'USER_SOFT_DELETED',
      targetType: 'user',
      targetId: String(userId),
      details: { target_username: target.username },
    });
  })();
}

export function getUserPermissionOverrides(
  db: SqliteDb,
  token: string | undefined,
  userId: number
): UserPermissionOverride[] {
  assertPermission(db, token, 'users.view');
  return db
    .prepare(
      `
      SELECT up.permission_id, p.code AS permission_code, up.effect
      FROM user_permissions up
      JOIN permissions p ON p.id = up.permission_id
      WHERE up.user_id = ?
    `
    )
    .all(userId) as UserPermissionOverride[];
}

export function setUserPermissionOverrides(
  db: SqliteDb,
  token: string | undefined,
  userId: number,
  overrides: Array<{ permission_code: PermissionCode; effect: 'grant' | 'revoke' }>
): UserPermissionOverride[] {
  const ctx = assertPermission(db, token, 'users.update');
  const target = db
    .prepare(`
      SELECT u.id, u.username, u.deleted_at, r.code AS role_code
      FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.id = ?
    `)
    .get(userId) as
    | { id: number; username: string; deleted_at: string | null; role_code: RoleCode }
    | undefined;

  if (!target || target.deleted_at !== null) {
    throw new AppServiceError('المستخدم غير موجود.', 404, 'USER_NOT_FOUND');
  }

  const permRows = db
    .prepare(`SELECT id, code FROM permissions`)
    .all() as Array<{ id: number; code: PermissionCode }>;
  const permMap = new Map(permRows.map((p) => [p.code, p.id]));

  const roleManagementChange = overrides.find((item) => item.permission_code === 'roles.manage');
  if (roleManagementChange && ctx.user.role_code !== 'manager') {
    throw new AppServiceError('تخويل إدارة مصفوفة الأدوار أو سحب هذا التخويل متاح للمدير حصراً.', 403, 'ROLE_MANAGEMENT_DELEGATION_MANAGER_ONLY');
  }
  const previousRoleManagement = db.prepare(`
    SELECT up.effect FROM user_permissions up
    JOIN permissions p ON p.id = up.permission_id
    WHERE up.user_id = ? AND p.code = 'roles.manage'
  `).get(userId) as { effect: 'grant' | 'revoke' } | undefined;
  const finalOverrides = overrides.filter((item) => item.permission_code !== 'roles.manage');
  if (target.role_code !== 'manager') {
    if (ctx.user.role_code === 'manager' && roleManagementChange) finalOverrides.push(roleManagementChange);
    else if (ctx.user.role_code !== 'manager' && previousRoleManagement) {
      finalOverrides.push({ permission_code: 'roles.manage', effect: previousRoleManagement.effect });
    }
  }

  db.transaction(() => {
    db.prepare(`DELETE FROM user_permissions WHERE user_id = ?`).run(userId);
    const insert = db.prepare(
      `INSERT INTO user_permissions (user_id, permission_id, effect) VALUES (?, ?, ?)`
    );
    for (const item of finalOverrides) {
      const pid = permMap.get(item.permission_code);
      if (!pid) continue;
      if (item.effect !== 'grant' && item.effect !== 'revoke') continue;
      insert.run(userId, pid, item.effect);
    }
    db.prepare(`DELETE FROM sessions WHERE user_id = ? AND token != ?`).run(
      userId,
      ctx.token
    );

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'USER_PERMISSIONS_UPDATED',
      targetType: 'user',
      targetId: String(userId),
      details: {
        target_username: target.username,
        overrides_count: overrides.length,
      },
    });
  })();

  return getUserPermissionOverrides(db, token, userId);
}

export function getRolesAndPermissionsMatrix(
  db: SqliteDb,
  token: string | undefined
): {
  roles: Array<RoleRecord & { permissions: PermissionCode[] }>;
  allPermissions: PermissionRecord[];
} {
  assertAnyPermission(db, token, ['roles.view', 'roles.manage']);
  const roles = db
    .prepare(`SELECT * FROM roles ORDER BY id ASC`)
    .all() as RoleRecord[];
  const allPermissions = db
    .prepare(`SELECT * FROM permissions ORDER BY id ASC`)
    .all() as PermissionRecord[];

  const rolePermRows = db
    .prepare(
      `
      SELECT rp.role_id, p.code
      FROM role_permissions rp
      JOIN permissions p ON p.id = rp.permission_id
    `
    )
    .all() as Array<{ role_id: number; code: PermissionCode }>;

  const grouped = new Map<number, PermissionCode[]>();
  for (const row of rolePermRows) {
    const arr = grouped.get(row.role_id) ?? [];
    arr.push(row.code);
    grouped.set(row.role_id, arr);
  }

  return {
    roles: roles.map((r) => ({
      ...r,
      permissions: grouped.get(r.id) ?? [],
    })),
    allPermissions,
  };
}

const PROTECTED_MANAGER_PERMS: PermissionCode[] = [
  'dashboard.view',
  'users.view',
  'users.update',
  'roles.view',
  'roles.manage',
  'settings.view',
  'settings.manage',
  'reports_export.view',
  'reports_export.export',
  'backup.view',
  'backup.manage',
];

export function updateRolePermissions(
  db: SqliteDb,
  token: string | undefined,
  roleCode: RoleCode,
  permissionCodes: PermissionCode[]
): void {
  const ctx = assertPermission(db, token, 'roles.manage');
  const role = db
    .prepare(`SELECT id, code, name_ar FROM roles WHERE code = ?`)
    .get(roleCode) as { id: number; code: RoleCode; name_ar: string } | undefined;

  if (!role) {
    throw new AppServiceError('الدور غير موجود.', 404, 'ROLE_NOT_FOUND');
  }

  const finalCodes = new Set<PermissionCode>(permissionCodes);
  if (role.code !== 'manager') finalCodes.delete('roles.manage');
  if (role.code === 'manager') {
    for (const required of PROTECTED_MANAGER_PERMS) {
      finalCodes.add(required);
    }
  }

  const allPerms = db
    .prepare(`SELECT id, code FROM permissions`)
    .all() as Array<{ id: number; code: PermissionCode }>;
  const permMap = new Map(allPerms.map((p) => [p.code, p.id]));

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`DELETE FROM role_permissions WHERE role_id = ?`).run(role.id);
    const insert = db.prepare(
      `INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)`
    );
    for (const code of finalCodes) {
      const pid = permMap.get(code);
      if (pid) insert.run(role.id, pid);
    }
    db.prepare(`UPDATE roles SET updated_at = ? WHERE id = ?`).run(now, role.id);
    db.prepare(
      `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role_id = ?) AND token != ?`
    ).run(role.id, ctx.token);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'ROLE_PERMISSIONS_UPDATED',
      targetType: 'role',
      targetId: role.code,
      details: {
        role_name_ar: role.name_ar,
        permissions_count: finalCodes.size,
      },
    });
  })();
}
