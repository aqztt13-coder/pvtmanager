import type { SqliteDb } from '../db/connection.ts';
import { hashSessionToken } from '../security.ts';
import {
  AppServiceError,
  type PermissionCode,
  type UserSummary,
} from '../types.ts';

export interface ActiveSessionContext {
  token: string;
  user: UserSummary;
  permissions: PermissionCode[];
  isLocked: boolean;
  autoLockMinutes: number;
}

export function computeUserEffectivePermissions(
  db: SqliteDb,
  userId: number,
  roleId: number
): PermissionCode[] {
  const baseRows = db
    .prepare(
      `
      SELECT p.code
      FROM role_permissions rp
      JOIN permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = ?
    `
    )
    .all(roleId) as Array<{ code: PermissionCode }>;

  const effective = new Set<PermissionCode>(baseRows.map((r) => r.code));

  const overrideRows = db
    .prepare(
      `
      SELECT p.code, up.effect
      FROM user_permissions up
      JOIN permissions p ON p.id = up.permission_id
      WHERE up.user_id = ?
    `
    )
    .all(userId) as Array<{ code: PermissionCode; effect: 'grant' | 'revoke' }>;

  for (const row of overrideRows) {
    if (row.effect === 'grant') {
      effective.add(row.code);
    } else if (row.effect === 'revoke') {
      effective.delete(row.code);
    }
  }

  return Array.from(effective);
}

export function getAutoLockMinutes(db: SqliteDb): number {
  const row = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'auto_lock_minutes'`)
    .get() as { value: string } | undefined;
  const parsed = row ? Number.parseInt(row.value, 10) : 15;
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 240) {
    return 15;
  }
  return parsed;
}

export function resolveSessionContext(
  db: SqliteDb,
  token: string | undefined | null,
  options: { allowLocked?: boolean } = {}
): ActiveSessionContext {
  if (!token || typeof token !== 'string' || token.trim() === '') {
    throw new AppServiceError(
      'يرجى تسجيل الدخول للمتابعة.',
      401,
      'UNAUTHENTICATED'
    );
  }

  const row = db
    .prepare(
      `
      SELECT
        s.token,
        s.expires_at,
        s.last_activity_at,
        s.is_locked,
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
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      JOIN roles r ON r.id = u.role_id
      WHERE s.token = ?
    `
    )
    .get(hashSessionToken(token.trim())) as
    | (UserSummary & {
        token: string;
        expires_at: string;
        last_activity_at: string;
        is_locked: number;
      })
    | undefined;

  if (!row) {
    throw new AppServiceError(
      'انتهت صلاحية الجلسة أو أنها غير صالحة.',
      401,
      'INVALID_SESSION'
    );
  }

  if (row.deleted_at !== null || row.is_active !== 1) {
    db.prepare(`DELETE FROM sessions WHERE token = ?`).run(row.token);
    throw new AppServiceError(
      'الحساب معطل أو محذوف. تم إنهاء الجلسة.',
      403,
      'ACCOUNT_DISABLED'
    );
  }

  const nowMs = Date.now();
  if (Date.parse(row.expires_at) < nowMs) {
    db.prepare(`DELETE FROM sessions WHERE token = ?`).run(row.token);
    throw new AppServiceError(
      'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.',
      401,
      'SESSION_EXPIRED'
    );
  }

  const autoLockMinutes = getAutoLockMinutes(db);
  const idleMs = nowMs - Date.parse(row.last_activity_at);
  let isLocked = row.is_locked === 1;

  if (!isLocked && idleMs >= autoLockMinutes * 60 * 1000) {
    db.prepare(`UPDATE sessions SET is_locked = 1 WHERE token = ?`).run(row.token);
    isLocked = true;
  }

  if (isLocked && !options.allowLocked) {
    throw new AppServiceError(
      'الجلسة مقفلة بسبب انتهاء مهلة عدم النشاط. يرجى إدخال كلمة المرور لفتح القفل.',
      423,
      'SESSION_LOCKED'
    );
  }

  const permissions = computeUserEffectivePermissions(db, row.id, row.role_id);

  const user: UserSummary = {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    role_id: row.role_id,
    role_code: row.role_code,
    role_name_ar: row.role_name_ar,
    division_name: row.division_name,
    job_title: row.job_title,
    is_active: row.is_active,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };

  return {
    token: row.token,
    user,
    permissions,
    isLocked,
    autoLockMinutes,
  };
}

export function assertAnyPermission(
  db: SqliteDb,
  token: string | undefined | null,
  requiredPermissions: PermissionCode[]
): ActiveSessionContext {
  const ctx = resolveSessionContext(db, token, { allowLocked: false });
  if (!requiredPermissions.some((permission) => ctx.permissions.includes(permission))) {
    throw new AppServiceError('ليس لديك الصلاحية الكافية لتنفيذ هذا الإجراء.', 403, 'FORBIDDEN');
  }
  return ctx;
}

export function assertPermission(
  db: SqliteDb,
  token: string | undefined | null,
  requiredPermission: PermissionCode
): ActiveSessionContext {
  return assertAnyPermission(db, token, [requiredPermission]);
}
