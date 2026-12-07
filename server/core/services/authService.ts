import type { SqliteDb } from '../db/connection.ts';
import type { DataPaths } from '../paths.ts';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPasswordOrDummy,
  validateNonEmptyText,
  validatePasswordStrength,
  validateUsername,
} from '../security.ts';
import {
  AppServiceError,
  type AuthenticatedSession,
  type BootStatus,
  type UserSummary,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import {
  computeUserEffectivePermissions,
  getAutoLockMinutes,
  resolveSessionContext,
} from './rbacService.ts';
import { getPublicBranding } from './settingsService.ts';

const SESSION_DURATION_MS = 12 * 60 * 60 * 1000; // 12 hours
const AUTH_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_AUTH_FAILURES = 5;
const MAX_RATE_LIMIT_KEYS = 5000;
const RATE_LIMIT_SWEEP_INTERVAL_MS = 60 * 1000;
let lastRateLimitSweepAt = 0;

const loginFailures = new Map<string, number[]>();
const unlockFailures = new Map<string, number[]>();
const adminResetFailures = new Map<string, number[]>();

function boundRateLimitStore(store: Map<string, number[]>, nowMs: number): void {
  if (nowMs - lastRateLimitSweepAt >= RATE_LIMIT_SWEEP_INTERVAL_MS) {
    for (const [key, attempts] of store) {
      const recent = pruneOldAttempts(attempts, nowMs);
      if (recent.length === 0) store.delete(key);
      else store.set(key, recent);
    }
    lastRateLimitSweepAt = nowMs;
  }
  while (store.size >= MAX_RATE_LIMIT_KEYS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

function pruneOldAttempts(attempts: number[], nowMs: number): number[] {
  return attempts.filter((ts) => nowMs - ts <= AUTH_WINDOW_MS);
}

function assertWithinRateLimit(
  store: Map<string, number[]>,
  key: string,
  errorMessage: string
): void {
  const nowMs = Date.now();
  const recent = pruneOldAttempts(store.get(key) ?? [], nowMs);
  if (recent.length > 0) {
    store.set(key, recent);
  } else {
    store.delete(key);
  }
  if (recent.length >= MAX_AUTH_FAILURES) {
    throw new AppServiceError(errorMessage, 429, 'RATE_LIMITED');
  }
}

function recordAuthFailure(store: Map<string, number[]>, key: string): void {
  const nowMs = Date.now();
  boundRateLimitStore(store, nowMs);
  const recent = pruneOldAttempts(store.get(key) ?? [], nowMs);
  recent.push(nowMs);
  store.set(key, recent);
}

export function clearAuthRateLimitsForTests(): void {
  loginFailures.clear();
  unlockFailures.clear();
  adminResetFailures.clear();
  lastRateLimitSweepAt = 0;
}

export function hasAnyUser(db: SqliteDb): boolean {
  const row = db.prepare(`SELECT COUNT(*) AS total FROM users`).get() as {
    total: number;
  };
  return row.total > 0;
}

export function getBootStatus(db: SqliteDb, paths: DataPaths): BootStatus {
  cleanupExpiredSessions(db);
  const branding = getPublicBranding(db, paths);
  return {
    needsFirstRunSetup: !hasAnyUser(db),
    ...branding,
  };
}

function getUserSummaryById(db: SqliteDb, userId: number): UserSummary {
  const user = db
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
      WHERE u.id = ?
    `
    )
    .get(userId) as UserSummary | undefined;

  if (!user) {
    throw new AppServiceError('المستخدم غير موجود.', 404, 'USER_NOT_FOUND');
  }
  return user;
}

function cleanupExpiredSessions(db: SqliteDb): void {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
}

function createSessionForUser(
  db: SqliteDb,
  user: UserSummary
): AuthenticatedSession {
  cleanupExpiredSessions(db);
  const token = generateSessionToken();
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(now.getTime() + SESSION_DURATION_MS).toISOString();

  db.prepare(
    `
    INSERT INTO sessions (token, user_id, created_at, last_activity_at, expires_at, is_locked)
    VALUES (?, ?, ?, ?, ?, 0)
  `
  ).run(hashSessionToken(token), user.id, nowIso, nowIso, expiresIso);

  const permissions = computeUserEffectivePermissions(db, user.id, user.role_id);

  return {
    token,
    user,
    permissions,
    is_locked: false,
    auto_lock_minutes: getAutoLockMinutes(db),
  };
}

export async function performFirstRunSetup(
  db: SqliteDb,
  input: {
    username: string;
    password: string;
    confirmPassword: string;
    fullName: string;
    divisionName: string;
  }
): Promise<AuthenticatedSession> {
  const username = validateUsername(input.username ?? '');
  validatePasswordStrength(input.password ?? '');
  if (input.password !== input.confirmPassword) {
    throw new AppServiceError(
      'كلمة المرور وتأكيد كلمة المرور غير متطابقتين.',
      400,
      'PASSWORD_MISMATCH'
    );
  }
  const fullName = validateNonEmptyText(input.fullName, 'الاسم الكامل للمدير', 3, 120);
  const divisionName = validateNonEmptyText(
    input.divisionName,
    'اسم الشعبة / الجهة',
    3,
    180
  );

  const passwordHash = await hashPassword(input.password);
  const now = new Date().toISOString();

  const createdUserId = db.transaction(() => {
    const existingCount = db
      .prepare(`SELECT COUNT(*) AS total FROM users`)
      .get() as { total: number };
    if (existingCount.total > 0) {
      throw new AppServiceError(
        'تم إكمال التهيئة الأولية مسبقاً. يرجى تسجيل الدخول.',
        409,
        'SETUP_ALREADY_COMPLETED'
      );
    }

    const managerRole = db
      .prepare(`SELECT id FROM roles WHERE code = 'manager'`)
      .get() as { id: number } | undefined;
    if (!managerRole) {
      throw new AppServiceError(
        'لم يتم العثور على دور المدير في قاعدة البيانات.',
        500,
        'ROLE_MISSING'
      );
    }

    const insertResult = db
      .prepare(
        `
        INSERT INTO users (
          username, password_hash, full_name, role_id, division_name, job_title,
          is_active, last_login_at, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, 'مدير الشعبة', 1, ?, ?, ?, NULL)
      `
      )
      .run(
        username,
        passwordHash,
        fullName,
        managerRole.id,
        divisionName,
        now,
        now,
        now
      );

    const newUserId = Number(insertResult.lastInsertRowid);

    db.prepare(
      `
      INSERT INTO system_settings (key, value, updated_at, updated_by)
      VALUES ('division_name', ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by
    `
    ).run(divisionName, now, newUserId);

    recordAuditLog(db, {
      userId: newUserId,
      usernameSnapshot: username,
      action: 'FIRST_RUN_SETUP',
      targetType: 'system',
      targetId: String(newUserId),
      details: {
        full_name: fullName,
        division_name: divisionName,
        role: 'manager',
      },
    });

    return newUserId;
  })();

  const user = getUserSummaryById(db, createdUserId);
  return createSessionForUser(db, user);
}

export async function loginWithCredentials(
  db: SqliteDb,
  usernameInput: string,
  passwordInput: string,
  clientAddress = 'local'
): Promise<AuthenticatedSession> {
  const username = (usernameInput ?? '').trim();
  if (!username || typeof passwordInput !== 'string' || passwordInput === '') {
    throw new AppServiceError(
      'يرجى إدخال اسم المستخدم وكلمة المرور.',
      400,
      'MISSING_CREDENTIALS'
    );
  }

  const normalizedAddress = (clientAddress || 'local').slice(0, 100);
  const rateKey = `${normalizedAddress}|${username.toLowerCase().slice(0, 32)}`;
  const ipRateKey = `ip:${normalizedAddress}`;
  const rateMessage = 'تم تجاوز الحد المسموح لمحاولات تسجيل الدخول من هذا الجهاز. يرجى الانتظار 5 دقائق.';
  assertWithinRateLimit(loginFailures, rateKey, rateMessage);
  assertWithinRateLimit(loginFailures, ipRateKey, rateMessage);

  const row = db
    .prepare(
      `
      SELECT id, username, password_hash, is_active, deleted_at
      FROM users
      WHERE username = ? COLLATE NOCASE
    `
    )
    .get(username) as
    | {
        id: number;
        username: string;
        password_hash: string;
        is_active: number;
        deleted_at: string | null;
      }
    | undefined;

  // Always perform a password KDF, including for unknown/deleted accounts, to reduce enumeration timing leaks.
  const passwordValid = await verifyPasswordOrDummy(passwordInput, row?.password_hash);
  if (!row || row.deleted_at !== null || !passwordValid || row.is_active !== 1) {
    recordAuthFailure(loginFailures, rateKey);
    recordAuthFailure(loginFailures, ipRateKey);
    const attempts = loginFailures.get(ipRateKey)?.length ?? 1;
    if (attempts >= 3) {
      const delayMs = Math.min(15000, 500 * (2 ** (attempts - 3)));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    recordAuditLog(db, {
      userId: row && row.deleted_at === null ? row.id : null,
      usernameSnapshot: username,
      action: 'LOGIN_FAILED',
      targetType: 'session',
      targetId: username,
      details: { reason: 'INVALID_CREDENTIALS' },
    });
    throw new AppServiceError(
      'اسم المستخدم أو كلمة المرور غير صحيحة.',
      401,
      'INVALID_CREDENTIALS'
    );
  }

  // Upgrade legacy N=16384 hashes after a successful authentication.
  if (row.password_hash.split('$').length === 3) {
    const upgradedHash = await hashPassword(passwordInput);
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .run(upgradedHash, new Date().toISOString(), row.id);
  }

  loginFailures.delete(rateKey);
  loginFailures.delete(ipRateKey);
  const now = new Date().toISOString();
  db.prepare(`UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?`).run(
    now,
    now,
    row.id
  );

  recordAuditLog(db, {
    userId: row.id,
    usernameSnapshot: row.username,
    action: 'LOGIN_SUCCESS',
    targetType: 'session',
    targetId: String(row.id),
  });

  const user = getUserSummaryById(db, row.id);
  return createSessionForUser(db, user);
}

export function getSessionState(
  db: SqliteDb,
  token: string | undefined
): AuthenticatedSession {
  const ctx = resolveSessionContext(db, token, { allowLocked: true });
  return {
    token: token ?? '',
    user: ctx.user,
    permissions: ctx.permissions,
    is_locked: ctx.isLocked,
    auto_lock_minutes: ctx.autoLockMinutes,
  };
}

export function touchSessionActivity(
  db: SqliteDb,
  token: string | undefined
): { is_locked: boolean; auto_lock_minutes: number } {
  const ctx = resolveSessionContext(db, token, { allowLocked: true });
  if (!ctx.isLocked) {
    db.prepare(`UPDATE sessions SET last_activity_at = ? WHERE token = ?`).run(
      new Date().toISOString(),
      ctx.token
    );
  }
  return {
    is_locked: ctx.isLocked,
    auto_lock_minutes: ctx.autoLockMinutes,
  };
}

export function lockCurrentSession(
  db: SqliteDb,
  token: string | undefined
): { is_locked: boolean } {
  const ctx = resolveSessionContext(db, token, { allowLocked: true });
  if (!ctx.isLocked) {
    db.prepare(`UPDATE sessions SET is_locked = 1 WHERE token = ?`).run(ctx.token);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'SESSION_LOCKED',
      targetType: 'session',
      targetId: String(ctx.user.id),
    });
  }
  return { is_locked: true };
}

export async function unlockCurrentSession(
  db: SqliteDb,
  token: string | undefined,
  passwordInput: string
): Promise<AuthenticatedSession> {
  const ctx = resolveSessionContext(db, token, { allowLocked: true });
  if (typeof passwordInput !== 'string' || passwordInput === '') {
    throw new AppServiceError('يرجى إدخال كلمة المرور لفتح القفل.', 400, 'MISSING_PASSWORD');
  }

  assertWithinRateLimit(
    unlockFailures,
    ctx.token,
    'تم تجاوز الحد المسموح لمحاولات فتح القفل الفاشلة. يرجى الانتظار 5 دقائق.'
  );

  const userRow = db
    .prepare(`SELECT password_hash FROM users WHERE id = ?`)
    .get(ctx.user.id) as { password_hash: string } | undefined;

  if (!userRow || !(await verifyPasswordOrDummy(passwordInput, userRow.password_hash))) {
    recordAuthFailure(unlockFailures, ctx.token);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'UNLOCK_FAILED',
      targetType: 'session',
      targetId: String(ctx.user.id),
    });
    throw new AppServiceError(
      'كلمة المرور غير صحيحة. تعذر فتح قفل الجلسة.',
      401,
      'INVALID_PASSWORD'
    );
  }

  unlockFailures.delete(ctx.token);
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE sessions SET is_locked = 0, last_activity_at = ? WHERE token = ?`
  ).run(now, ctx.token);

  recordAuditLog(db, {
    userId: ctx.user.id,
    usernameSnapshot: ctx.user.username,
    action: 'SESSION_UNLOCKED',
    targetType: 'session',
    targetId: String(ctx.user.id),
  });

  return {
    token: token ?? '',
    user: ctx.user,
    permissions: ctx.permissions,
    is_locked: false,
    auto_lock_minutes: ctx.autoLockMinutes,
  };
}

export function logoutCurrentSession(
  db: SqliteDb,
  token: string | undefined
): void {
  if (!token) return;
  try {
    const ctx = resolveSessionContext(db, token, { allowLocked: true });
    db.prepare(`DELETE FROM sessions WHERE token = ?`).run(ctx.token);
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'LOGOUT',
      targetType: 'session',
      targetId: String(ctx.user.id),
    });
  } catch {
    db.prepare(`DELETE FROM sessions WHERE token = ?`).run(hashSessionToken(token));
  }
}

export async function authorizedAdminReset(
  db: SqliteDb,
  token: string | undefined,
  currentPassword: string,
  confirmationPhrase: string
): Promise<void> {
  const ctx = resolveSessionContext(db, token, { allowLocked: false });
  if (ctx.user.role_code !== 'manager') {
    throw new AppServiceError(
      'إعادة التهيئة الإدارية متاحة للمدير فقط.',
      403,
      'FORBIDDEN'
    );
  }

  const rateKey = String(ctx.user.id);
  assertWithinRateLimit(adminResetFailures, rateKey, 'تم تجاوز محاولات إعادة التهيئة. حاول بعد خمس دقائق.');
  const row = db
    .prepare(`SELECT password_hash FROM users WHERE id = ?`)
    .get(ctx.user.id) as { password_hash: string } | undefined;

  if (!row || !(await verifyPasswordOrDummy(currentPassword ?? '', row.password_hash))) {
    recordAuthFailure(adminResetFailures, rateKey);
    throw new AppServiceError(
      'كلمة مرور المدير غير صحيحة. تم رفض إعادة التهيئة.',
      401,
      'INVALID_PASSWORD'
    );
  }

  if (confirmationPhrase !== 'RESET_PVT_SYSTEM') {
    recordAuthFailure(adminResetFailures, rateKey);
    throw new AppServiceError(
      'عبارة التأكيد غير صحيحة. اكتب RESET_PVT_SYSTEM لإتمام العملية.',
      400,
      'RESET_CONFIRMATION_REQUIRED'
    );
  }
  adminResetFailures.delete(rateKey);

  db.transaction(() => {
    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'ADMIN_RESET_TRIGGERED',
      targetType: 'system',
      targetId: 'users',
      details: { initiated_by: ctx.user.username },
    });
    db.prepare(`DELETE FROM sessions`).run();
    db.prepare(`DELETE FROM user_permissions`).run();
    db.prepare(`DELETE FROM users`).run();
  })();
}
