import { AppServiceError, } from '../types.js';
export function computeUserEffectivePermissions(db, userId, roleId) {
    const baseRows = db
        .prepare(`
      SELECT p.code
      FROM role_permissions rp
      JOIN permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = ?
    `)
        .all(roleId);
    const effective = new Set(baseRows.map((r) => r.code));
    const overrideRows = db
        .prepare(`
      SELECT p.code, up.effect
      FROM user_permissions up
      JOIN permissions p ON p.id = up.permission_id
      WHERE up.user_id = ?
    `)
        .all(userId);
    for (const row of overrideRows) {
        if (row.effect === 'grant') {
            effective.add(row.code);
        }
        else if (row.effect === 'revoke') {
            effective.delete(row.code);
        }
    }
    return Array.from(effective);
}
export function getAutoLockMinutes(db) {
    const row = db
        .prepare(`SELECT value FROM system_settings WHERE key = 'auto_lock_minutes'`)
        .get();
    const parsed = row ? Number.parseInt(row.value, 10) : 15;
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 240) {
        return 15;
    }
    return parsed;
}
export function resolveSessionContext(db, token, options = {}) {
    if (!token || typeof token !== 'string' || token.trim() === '') {
        throw new AppServiceError('يرجى تسجيل الدخول للمتابعة.', 401, 'UNAUTHENTICATED');
    }
    const row = db
        .prepare(`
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
    `)
        .get(token.trim());
    if (!row) {
        throw new AppServiceError('انتهت صلاحية الجلسة أو أنها غير صالحة.', 401, 'INVALID_SESSION');
    }
    if (row.deleted_at !== null || row.is_active !== 1) {
        db.prepare(`DELETE FROM sessions WHERE token = ?`).run(row.token);
        throw new AppServiceError('الحساب معطل أو محذوف. تم إنهاء الجلسة.', 403, 'ACCOUNT_DISABLED');
    }
    const nowMs = Date.now();
    if (Date.parse(row.expires_at) < nowMs) {
        db.prepare(`DELETE FROM sessions WHERE token = ?`).run(row.token);
        throw new AppServiceError('انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.', 401, 'SESSION_EXPIRED');
    }
    const autoLockMinutes = getAutoLockMinutes(db);
    const idleMs = nowMs - Date.parse(row.last_activity_at);
    let isLocked = row.is_locked === 1;
    if (!isLocked && idleMs >= autoLockMinutes * 60 * 1000) {
        db.prepare(`UPDATE sessions SET is_locked = 1 WHERE token = ?`).run(row.token);
        isLocked = true;
    }
    if (isLocked && !options.allowLocked) {
        throw new AppServiceError('الجلسة مقفلة بسبب انتهاء مهلة عدم النشاط. يرجى إدخال كلمة المرور لفتح القفل.', 423, 'SESSION_LOCKED');
    }
    const permissions = computeUserEffectivePermissions(db, row.id, row.role_id);
    const user = {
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
export function assertPermission(db, token, requiredPermission) {
    const ctx = resolveSessionContext(db, token, { allowLocked: false });
    if (!ctx.permissions.includes(requiredPermission)) {
        throw new AppServiceError('ليس لديك الصلاحية الكافية لتنفيذ هذا الإجراء.', 403, 'FORBIDDEN');
    }
    return ctx;
}
