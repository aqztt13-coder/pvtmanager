import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from './db/connection.ts';
import { getAppliedMigrationsCount, runMigrations } from './db/migrator.ts';
import { FileLogger } from './logger.ts';
import { resolveDataPaths } from './paths.ts';
import {
  hashPassword,
  hashSessionToken,
  isPathWithinDirectory,
  normalizeBoundedInteger,
  resolveConfinedPath,
  validateLogoUpload,
  validatePasswordStrength,
  validateSafeStorageDirectory,
  sanitizeHtmlForOfflinePrint,
  verifyPassword,
  verifyPasswordOrDummy,
} from './security.ts';
import { queryAuditLogs } from './services/auditService.ts';
import { createLanSampleShareToken, verifyLanSampleShareToken } from './services/lanServerService.ts';
import {
  authorizedAdminReset,
  getBootStatus,
  getSessionState,
  lockCurrentSession,
  loginWithCredentials,
  performFirstRunSetup,
  unlockCurrentSession,
} from './services/authService.ts';
import {
  createLookupValue,
  listLookups,
  softDeleteLookupValue,
} from './services/lookupsService.ts';
import {
  listRecycleBinItems,
  purgeRecycleBinItem,
  restoreRecycleBinItem,
} from './services/recycleBinService.ts';
import { clearOrganizationLogo, getSystemSettings, updateSystemSettings, uploadOrganizationLogo } from './services/settingsService.ts';
import {
  createUser,
  setUserPermissionOverrides,
  updateRolePermissions,
} from './services/usersService.ts';
import { AppServiceError } from './types.ts';

function createTempSandbox() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-test-'));
  const paths = resolveDataPaths(tempDir);
  const logger = new FileLogger(paths.dataDir);
  const db = openDatabase(paths.dbPath);
  runMigrations(db, logger);
  return { tempDir, paths, logger, db };
}

test('scrypt password hashing, strength check, path confinement, and upload magic-byte validation', async () => {
  const hashed = await hashPassword('OilGas2026');
  assert.equal(hashed.split('$').slice(0, 4).join('$'), 'scrypt$65536$8$1');
  assert.equal(await verifyPassword('OilGas2026', hashed), true);
  assert.equal(await verifyPassword('WrongPass1', hashed), false);
  assert.equal(await verifyPasswordOrDummy('WrongPass1'), false);

  const legacySalt = 'a'.repeat(32);
  const legacyDigest = crypto.scryptSync('LegacyOil2026', legacySalt, 64, {
    N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024,
  }).toString('hex');
  const legacyHash = ['scrypt', legacySalt, legacyDigest].join(String.fromCharCode(36));
  assert.equal(await verifyPassword('LegacyOil2026', legacyHash), true);
  assert.equal(normalizeBoundedInteger(Number.NaN, 15, 5, 100), 15);
  assert.equal(normalizeBoundedInteger(5000, 15, 5, 100), 100);
  assert.throws(() => validateSafeStorageDirectory('/etc/cron.d'), AppServiceError);
  assert.throws(() => validateSafeStorageDirectory(String.raw`\\\\server\\share`), AppServiceError);
  assert.throws(() => sanitizeHtmlForOfflinePrint('<script>alert(1)</script>'), AppServiceError);

  assert.throws(() => validatePasswordStrength('12345'), AppServiceError);
  assert.throws(() => validatePasswordStrength('onlyletters'), AppServiceError);
  assert.doesNotThrow(() => validatePasswordStrength('PvtLab2026'));

  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-confined-'));
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-outside-'));
  try {
    assert.throws(
      () => resolveConfinedPath(baseDir, '../etc/passwd'),
      AppServiceError
    );
    const safe = resolveConfinedPath(baseDir, 'logo.png');
    assert.equal(safe.startsWith(baseDir + path.sep), true);

    fs.symlinkSync(outsideDir, path.join(baseDir, 'escape-dir'), 'dir');
    assert.throws(
      () => resolveConfinedPath(baseDir, path.join('escape-dir', 'private.txt')),
      AppServiceError
    );
    fs.symlinkSync(path.join(outsideDir, 'missing.txt'), path.join(baseDir, 'dangling-link.txt'), 'file');
    assert.throws(
      () => resolveConfinedPath(baseDir, 'dangling-link.txt'),
      AppServiceError
    );
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  }

  // Valid PNG header bytes
  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
  ]).toString('base64');
  const validated = validateLogoUpload('crest.png', 'image/png', pngHeader);
  assert.equal(validated.extension, '.png');

  // Fake PNG extension with non-PNG payload must be rejected
  assert.throws(
    () =>
      validateLogoUpload(
        'fake.png',
        'image/png',
        Buffer.from('<script>alert(1)</script>').toString('base64')
      ),
    AppServiceError
  );
});

test('application resource path allow-list blocks traversal outside the packaged directory', async () => {
  const root = path.resolve('/tmp/pvt-app/dist');
  assert.equal(isPathWithinDirectory(root, path.join(root, 'index.html')), true);
  assert.equal(isPathWithinDirectory(root, path.join(root, 'assets', 'app.js')), true);
  assert.equal(isPathWithinDirectory(root, path.resolve(root, '..', 'secret.txt')), false);
  assert.equal(isPathWithinDirectory(root, path.resolve(root, '..', 'dist-evil', 'secret.txt')), false);
});

test('LAN sample share URLs require a database-backed HMAC token', async () => {
  const { tempDir, db } = createTempSandbox();
  try {
    const sampleNumber = 'PVT-LAN-2026-001';
    const token = createLanSampleShareToken(db, sampleNumber);
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal(verifyLanSampleShareToken(db, sampleNumber, token), true);
    assert.equal(verifyLanSampleShareToken(db, 'PVT-LAN-2026-002', token), false);
    assert.equal(verifyLanSampleShareToken(db, sampleNumber, 'guess'), false);
    assert.equal(verifyLanSampleShareToken(db, sampleNumber, token.slice(1) + '0'), false);
    const beforeUnknownCheck = db.prepare("SELECT COUNT(*) AS total FROM system_settings WHERE key GLOB 'lan_share_nonce_*'").get() as { total: number };
    assert.equal(verifyLanSampleShareToken(db, 'PVT-LAN-UNKNOWN-999', 'a'.repeat(64)), false);
    const afterUnknownCheck = db.prepare("SELECT COUNT(*) AS total FROM system_settings WHERE key GLOB 'lan_share_nonce_*'").get() as { total: number };
    assert.equal(afterUnknownCheck.total, beforeUnknownCheck.total);
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('SQLite migrations are idempotent and start with zero users for First-Run Setup', async () => {
  const { tempDir, paths, db } = createTempSandbox();
  try {
    assert.equal(getAppliedMigrationsCount(db), 7);
    assert.equal(runMigrations(db), 0); // Second run applies 0

    const boot = getBootStatus(db, paths);
    assert.equal(boot.needsFirstRunSetup, true);

    // First-run setup creates the first Manager and blocks subsequent setup calls
    const managerSession = await performFirstRunSetup(db, {
      username: 'pvt_admin',
      password: 'StrongPassword99',
      confirmPassword: 'StrongPassword99',
      fullName: 'المهندس مهند كريم',
      divisionName: 'شعبة الموائع المكمنية (PVT)',
    });

    assert.equal(managerSession.user.role_code, 'manager');
    const storedSession = db.prepare('SELECT token FROM sessions WHERE user_id = ?')
      .get(managerSession.user.id) as { token: string };
    assert.equal(storedSession.token, hashSessionToken(managerSession.token));
    assert.equal(getSessionState(db, managerSession.token).token, managerSession.token);
    assert.equal(getBootStatus(db, paths).needsFirstRunSetup, false);
    const assertGenericLoginFailure = (error: unknown) =>
      error instanceof AppServiceError &&
      error.code === 'INVALID_CREDENTIALS' &&
      error.message === 'اسم المستخدم أو كلمة المرور غير صحيحة.';
    await assert.rejects(
      () => loginWithCredentials(db, 'unknown_user', 'WrongPassword2026'),
      assertGenericLoginFailure
    );
    await assert.rejects(
      () => loginWithCredentials(db, 'pvt_admin', 'WrongPassword2026'),
      assertGenericLoginFailure
    );

    await assert.rejects(
      () =>
        performFirstRunSetup(db, {
          username: 'second_admin',
          password: 'StrongPassword99',
          confirmPassword: 'StrongPassword99',
          fullName: 'ثاني',
          divisionName: 'شعبة',
        }),
      AppServiceError
    );
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('changing the active data directory is blocked until a safe data migration exists', async () => {
  const { tempDir, paths, db } = createTempSandbox();
  try {
    const manager = await performFirstRunSetup(db, {
      username: 'data_path_mgr',
      password: 'DataPathPassword2026',
      confirmPassword: 'DataPathPassword2026',
      fullName: 'مدير اختبار مسار البيانات',
      divisionName: 'شعبة الموائع المكمنية',
    });
    const requestedDir = path.join(tempDir, 'new-data-location');
    assert.throws(
      () => updateSystemSettings(db, paths, manager.token, {
        organization_name: 'قسم المختبرات',
        division_name: 'شعبة الموائع المكمنية',
        report_header_subtitle: 'ترويسة الاختبار',
        auto_lock_minutes: 15,
        data_dir: requestedDir,
      }),
      (err: unknown) => err instanceof AppServiceError && err.code === 'DATA_DIR_MIGRATION_REQUIRED'
    );
    assert.equal(fs.existsSync(paths.configPointerPath), false);
    assert.equal(fs.existsSync(path.join(requestedDir, 'pvt_admin.db')), false);
    const total = (db.prepare('SELECT COUNT(*) AS total FROM users').get() as { total: number }).total;
    assert.equal(total, 1);
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('logo replacement commits the new reference before deleting the old file', async () => {
  const { tempDir, paths, db } = createTempSandbox();
  try {
    const manager = await performFirstRunSetup(db, {
      username: 'logo_tx_mgr',
      password: 'LogoTransaction2026',
      confirmPassword: 'LogoTransaction2026',
      fullName: 'مدير اختبار الشعار',
      divisionName: 'شعبة الموائع المكمنية',
    });
    const pngData = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]).toString('base64');

    uploadOrganizationLogo(db, paths, manager.token, {
      filename: 'first.png',
      mimeType: 'image/png',
      base64Data: pngData,
    });
    const originalName = (db.prepare(
      "SELECT value FROM system_settings WHERE key = 'logo_filename'"
    ).get() as { value: string }).value;
    const originalPath = path.join(paths.brandingDir, originalName);
    assert.equal(fs.existsSync(originalPath), true);

    db.exec(`
      CREATE TRIGGER fail_logo_reference_update
      BEFORE UPDATE ON system_settings
      WHEN OLD.key = 'logo_filename'
      BEGIN
        SELECT RAISE(ABORT, 'intentional logo update failure');
      END;
    `);

    assert.throws(() => uploadOrganizationLogo(db, paths, manager.token, {
      filename: 'second.png',
      mimeType: 'image/png',
      base64Data: pngData,
    }));

    const stillReferenced = (db.prepare(
      "SELECT value FROM system_settings WHERE key = 'logo_filename'"
    ).get() as { value: string }).value;
    assert.equal(stillReferenced, originalName);
    assert.equal(fs.existsSync(originalPath), true);
    assert.equal(fs.readdirSync(paths.brandingDir).length, 1);

    db.exec('DROP TRIGGER fail_logo_reference_update');
    clearOrganizationLogo(db, paths, manager.token);
    assert.equal(getSystemSettings(db, paths, manager.token).logo_filename, '');
    assert.equal(fs.existsSync(originalPath), false);
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('RBAC enforcement, per-user overrides, soft delete, recycle bin, auto-lock, and audit logs', async () => {
  const { tempDir, paths, db } = createTempSandbox();
  try {
    const managerSession = await performFirstRunSetup(db, {
      username: 'boss_mgr',
      password: 'ManagerPass2026',
      confirmPassword: 'ManagerPass2026',
      fullName: 'مدير الشعبة',
      divisionName: 'شعبة الموائع المكمنية',
    });

    // Manager creates Engineer & Viewer
    const engineer = await createUser(db, managerSession.token, {
      username: 'eng_ali',
      password: 'Engineer2026',
      full_name: 'علي حسن',
      role_code: 'engineer',
      division_name: 'شعبة الموائع المكمنية',
      job_title: 'مهندس فحوصات',
    });

    const engineerSession = await loginWithCredentials(db, 'eng_ali', 'Engineer2026');
    assert.equal(engineerSession.user.role_code, 'engineer');

    // Engineer is blocked at backend/IPC layer from Manager-only actions
    await assert.rejects(
      () =>
        createUser(db, engineerSession.token, {
          username: 'unauth_user',
          password: 'Password123',
          full_name: 'غير مصرح',
          role_code: 'viewer',
          division_name: 'شعبة',
          job_title: 'مراقب',
        }),
      (err: unknown) => err instanceof AppServiceError && err.statusCode === 403
    );

    assert.throws(
      () =>
        updateSystemSettings(db, paths, engineerSession.token, {
          organization_name: 'تعديل غير مصرح',
          division_name: 'شعبة',
          report_header_subtitle: 'ترويسة',
          auto_lock_minutes: 10,
        }),
      (err: unknown) => err instanceof AppServiceError && err.statusCode === 403
    );

    // Grant Engineer temporary audit.view override, verify it works, then revoke
    setUserPermissionOverrides(db, managerSession.token, engineer.id, [
      { permission_code: 'audit.view', effect: 'grant' },
    ]);
    const reAuthEng = await loginWithCredentials(db, 'eng_ali', 'Engineer2026');
    assert.equal(reAuthEng.permissions.includes('audit.view'), true);

    // Manager cannot lock themselves out of core admin permissions
    updateRolePermissions(db, managerSession.token, 'manager', ['dashboard.view']);
    const refreshedMgr = await loginWithCredentials(db, 'boss_mgr', 'ManagerPass2026');
    assert.equal(refreshedMgr.permissions.includes('roles.manage'), true);
    assert.equal(refreshedMgr.permissions.includes('settings.manage'), true);

    // Restore full permissions for subsequent manager test flows
    updateRolePermissions(db, refreshedMgr.token, 'manager', [
      'dashboard.view',
      'users.view',
      'users.create',
      'users.update',
      'users.delete',
      'roles.view',
      'roles.manage',
      'lookups.view',
      'lookups.create',
      'lookups.update',
      'lookups.delete',
      'audit.view',
      'recycle_bin.view',
      'recycle_bin.restore',
      'recycle_bin.purge',
      'settings.view',
      'settings.manage',
    ]);
    const fullMgr = await loginWithCredentials(db, 'boss_mgr', 'ManagerPass2026');

    // Lookup create -> soft delete -> recycle bin restore -> soft delete -> permanent purge
    const createdLookup = createLookupValue(db, fullMgr.token, {
      category: 'reservoir_formations',
      code: 'SADI',
      label_ar: 'تكوين السعدي',
      label_en: 'Sadi Formation',
      sort_order: 99,
      is_active: true,
    });
    softDeleteLookupValue(db, refreshedMgr.token, createdLookup.id);

    const activeLookupsAfterDelete = listLookups(db, refreshedMgr.token, {
      category: 'reservoir_formations',
    });
    assert.equal(
      activeLookupsAfterDelete.items.some((i) => i.code === 'SADI'),
      false
    );

    const bin = listRecycleBinItems(db, refreshedMgr.token);
    assert.equal(bin.length, 1);
    assert.equal(bin[0].entity_type, 'lookup_value');

    restoreRecycleBinItem(db, refreshedMgr.token, 'lookup_value', createdLookup.id);
    assert.equal(listRecycleBinItems(db, refreshedMgr.token).length, 0);

    softDeleteLookupValue(db, refreshedMgr.token, createdLookup.id);
    purgeRecycleBinItem(db, refreshedMgr.token, 'lookup_value', createdLookup.id);
    assert.equal(listRecycleBinItems(db, refreshedMgr.token).length, 0);

    // Auto-lock & unlock flow
    lockCurrentSession(db, refreshedMgr.token);
    assert.throws(
      () => listRecycleBinItems(db, refreshedMgr.token),
      (err: unknown) => err instanceof AppServiceError && err.statusCode === 423
    );
    await assert.rejects(
      () => unlockCurrentSession(db, refreshedMgr.token, 'WrongPassword1'),
      AppServiceError
    );
    const unlocked = await unlockCurrentSession(db, refreshedMgr.token, 'ManagerPass2026');
    assert.equal(unlocked.is_locked, false);

    // Audit log recorded all operations
    const audits = queryAuditLogs(db, { pageSize: 50 });
    assert.equal(audits.total >= 8, true);

    // Administrative reset requires a recent password and explicit confirmation phrase.
    await assert.rejects(
      () => authorizedAdminReset(db, refreshedMgr.token, 'ManagerPass2026', 'WRONG_PHRASE'),
      AppServiceError
    );
    await authorizedAdminReset(db, refreshedMgr.token, 'ManagerPass2026', 'RESET_PVT_SYSTEM');
    assert.equal(getBootStatus(db, paths).needsFirstRunSetup, true);
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
);
  assert.equal(await verifyPassword('LegacyOil2026', legacyHash), true);
  assert.equal(normalizeBoundedInteger(Number.NaN, 15, 5, 100), 15);
  assert.equal(normalizeBoundedInteger(5000, 15, 5, 100), 100);
  assert.throws(() => validateSafeStorageDirectory('/etc/cron.d'), AppServiceError);
  assert.throws(() => validateSafeStorageDirectory(String.raw`\\\\server\\share`), AppServiceError);
  assert.throws(() => sanitizeHtmlForOfflinePrint('<script>alert(1)</script>'), AppServiceError);

  assert.throws(() => validatePasswordStrength('12345'), AppServiceError);
  assert.throws(() => validatePasswordStrength('onlyletters'), AppServiceError);
  assert.doesNotThrow(() => validatePasswordStrength('PvtLab2026'));

  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-confined-'));
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-outside-'));
  try {
    assert.throws(
      () => resolveConfinedPath(baseDir, '../etc/passwd'),
      AppServiceError
    );
    const safe = resolveConfinedPath(baseDir, 'logo.png');
    assert.equal(safe.startsWith(baseDir + path.sep), true);

    fs.symlinkSync(outsideDir, path.join(baseDir, 'escape-dir'), 'dir');
    assert.throws(
      () => resolveConfinedPath(baseDir, path.join('escape-dir', 'private.txt')),
      AppServiceError
    );
    fs.symlinkSync(path.join(outsideDir, 'missing.txt'), path.join(baseDir, 'dangling-link.txt'), 'file');
    assert.throws(
      () => resolveConfinedPath(baseDir, 'dangling-link.txt'),
      AppServiceError
    );
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  }

  // Valid PNG header bytes
  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
  ]).toString('base64');
  const validated = validateLogoUpload('crest.png', 'image/png', pngHeader);
  assert.equal(validated.extension, '.png');

  // Fake PNG extension with non-PNG payload must be rejected
  assert.throws(
    () =>
      validateLogoUpload(
        'fake.png',
        'image/png',
        Buffer.from('<script>alert(1)</script>').toString('base64')
      ),
    AppServiceError
  );
});

test('application resource path allow-list blocks traversal outside the packaged directory', async () => {
  const root = path.resolve('/tmp/pvt-app/dist');
  assert.equal(isPathWithinDirectory(root, path.join(root, 'index.html')), true);
  assert.equal(isPathWithinDirectory(root, path.join(root, 'assets', 'app.js')), true);
  assert.equal(isPathWithinDirectory(root, path.resolve(root, '..', 'secret.txt')), false);
  assert.equal(isPathWithinDirectory(root, path.resolve(root, '..', 'dist-evil', 'secret.txt')), false);
});

test('LAN sample share URLs require a database-backed HMAC token', async () => {
  const { tempDir, db } = createTempSandbox();
  try {
    const sampleNumber = 'PVT-LAN-2026-001';
    const token = createLanSampleShareToken(db, sampleNumber);
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal(verifyLanSampleShareToken(db, sampleNumber, token), true);
    assert.equal(verifyLanSampleShareToken(db, 'PVT-LAN-2026-002', token), false);
    assert.equal(verifyLanSampleShareToken(db, sampleNumber, 'guess'), false);
    assert.equal(verifyLanSampleShareToken(db, sampleNumber, token.slice(1) + '0'), false);
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('SQLite migrations are idempotent and start with zero users for First-Run Setup', async () => {
  const { tempDir, paths, db } = createTempSandbox();
  try {
    assert.equal(getAppliedMigrationsCount(db), 7);
    assert.equal(runMigrations(db), 0); // Second run applies 0

    const boot = getBootStatus(db, paths);
    assert.equal(boot.needsFirstRunSetup, true);

    // First-run setup creates the first Manager and blocks subsequent setup calls
    const managerSession = await performFirstRunSetup(db, {
      username: 'pvt_admin',
      password: 'StrongPassword99',
      confirmPassword: 'StrongPassword99',
      fullName: 'المهندس مهند كريم',
      divisionName: 'شعبة الموائع المكمنية (PVT)',
    });

    assert.equal(managerSession.user.role_code, 'manager');
    const storedSession = db.prepare('SELECT token FROM sessions WHERE user_id = ?')
      .get(managerSession.user.id) as { token: string };
    assert.equal(storedSession.token, hashSessionToken(managerSession.token));
    assert.equal(getSessionState(db, managerSession.token).token, managerSession.token);
    assert.equal(getBootStatus(db, paths).needsFirstRunSetup, false);

    await assert.rejects(
      () =>
        performFirstRunSetup(db, {
          username: 'second_admin',
          password: 'StrongPassword99',
          confirmPassword: 'StrongPassword99',
          fullName: 'ثاني',
          divisionName: 'شعبة',
        }),
      AppServiceError
    );
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('changing the active data directory is blocked until a safe data migration exists', async () => {
  const { tempDir, paths, db } = createTempSandbox();
  try {
    const manager = await performFirstRunSetup(db, {
      username: 'data_path_mgr',
      password: 'DataPathPassword2026',
      confirmPassword: 'DataPathPassword2026',
      fullName: 'مدير اختبار مسار البيانات',
      divisionName: 'شعبة الموائع المكمنية',
    });
    const requestedDir = path.join(tempDir, 'new-data-location');
    assert.throws(
      () => updateSystemSettings(db, paths, manager.token, {
        organization_name: 'قسم المختبرات',
        division_name: 'شعبة الموائع المكمنية',
        report_header_subtitle: 'ترويسة الاختبار',
        auto_lock_minutes: 15,
        data_dir: requestedDir,
      }),
      (err: unknown) => err instanceof AppServiceError && err.code === 'DATA_DIR_MIGRATION_REQUIRED'
    );
    assert.equal(fs.existsSync(paths.configPointerPath), false);
    assert.equal(fs.existsSync(path.join(requestedDir, 'pvt_admin.db')), false);
    const total = (db.prepare('SELECT COUNT(*) AS total FROM users').get() as { total: number }).total;
    assert.equal(total, 1);
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('logo replacement commits the new reference before deleting the old file', async () => {
  const { tempDir, paths, db } = createTempSandbox();
  try {
    const manager = await performFirstRunSetup(db, {
      username: 'logo_tx_mgr',
      password: 'LogoTransaction2026',
      confirmPassword: 'LogoTransaction2026',
      fullName: 'مدير اختبار الشعار',
      divisionName: 'شعبة الموائع المكمنية',
    });
    const pngData = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]).toString('base64');

    uploadOrganizationLogo(db, paths, manager.token, {
      filename: 'first.png',
      mimeType: 'image/png',
      base64Data: pngData,
    });
    const originalName = (db.prepare(
      "SELECT value FROM system_settings WHERE key = 'logo_filename'"
    ).get() as { value: string }).value;
    const originalPath = path.join(paths.brandingDir, originalName);
    assert.equal(fs.existsSync(originalPath), true);

    db.exec(`
      CREATE TRIGGER fail_logo_reference_update
      BEFORE UPDATE ON system_settings
      WHEN OLD.key = 'logo_filename'
      BEGIN
        SELECT RAISE(ABORT, 'intentional logo update failure');
      END;
    `);

    assert.throws(() => uploadOrganizationLogo(db, paths, manager.token, {
      filename: 'second.png',
      mimeType: 'image/png',
      base64Data: pngData,
    }));

    const stillReferenced = (db.prepare(
      "SELECT value FROM system_settings WHERE key = 'logo_filename'"
    ).get() as { value: string }).value;
    assert.equal(stillReferenced, originalName);
    assert.equal(fs.existsSync(originalPath), true);
    assert.equal(fs.readdirSync(paths.brandingDir).length, 1);

    db.exec('DROP TRIGGER fail_logo_reference_update');
    clearOrganizationLogo(db, paths, manager.token);
    assert.equal(getSystemSettings(db, paths, manager.token).logo_filename, '');
    assert.equal(fs.existsSync(originalPath), false);
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('RBAC enforcement, per-user overrides, soft delete, recycle bin, auto-lock, and audit logs', async () => {
  const { tempDir, paths, db } = createTempSandbox();
  try {
    const managerSession = await performFirstRunSetup(db, {
      username: 'boss_mgr',
      password: 'ManagerPass2026',
      confirmPassword: 'ManagerPass2026',
      fullName: 'مدير الشعبة',
      divisionName: 'شعبة الموائع المكمنية',
    });

    // Manager creates Engineer & Viewer
    const engineer = await createUser(db, managerSession.token, {
      username: 'eng_ali',
      password: 'Engineer2026',
      full_name: 'علي حسن',
      role_code: 'engineer',
      division_name: 'شعبة الموائع المكمنية',
      job_title: 'مهندس فحوصات',
    });

    const engineerSession = await loginWithCredentials(db, 'eng_ali', 'Engineer2026');
    assert.equal(engineerSession.user.role_code, 'engineer');

    // Engineer is blocked at backend/IPC layer from Manager-only actions
    await assert.rejects(
      () =>
        createUser(db, engineerSession.token, {
          username: 'unauth_user',
          password: 'Password123',
          full_name: 'غير مصرح',
          role_code: 'viewer',
          division_name: 'شعبة',
          job_title: 'مراقب',
        }),
      (err: unknown) => err instanceof AppServiceError && err.statusCode === 403
    );

    assert.throws(
      () =>
        updateSystemSettings(db, paths, engineerSession.token, {
          organization_name: 'تعديل غير مصرح',
          division_name: 'شعبة',
          report_header_subtitle: 'ترويسة',
          auto_lock_minutes: 10,
        }),
      (err: unknown) => err instanceof AppServiceError && err.statusCode === 403
    );

    // Grant Engineer temporary audit.view override, verify it works, then revoke
    setUserPermissionOverrides(db, managerSession.token, engineer.id, [
      { permission_code: 'audit.view', effect: 'grant' },
    ]);
    const reAuthEng = await loginWithCredentials(db, 'eng_ali', 'Engineer2026');
    assert.equal(reAuthEng.permissions.includes('audit.view'), true);

    // Manager cannot lock themselves out of core admin permissions
    updateRolePermissions(db, managerSession.token, 'manager', ['dashboard.view']);
    const refreshedMgr = await loginWithCredentials(db, 'boss_mgr', 'ManagerPass2026');
    assert.equal(refreshedMgr.permissions.includes('roles.manage'), true);
    assert.equal(refreshedMgr.permissions.includes('settings.manage'), true);

    // Restore full permissions for subsequent manager test flows
    updateRolePermissions(db, refreshedMgr.token, 'manager', [
      'dashboard.view',
      'users.view',
      'users.create',
      'users.update',
      'users.delete',
      'roles.view',
      'roles.manage',
      'lookups.view',
      'lookups.create',
      'lookups.update',
      'lookups.delete',
      'audit.view',
      'recycle_bin.view',
      'recycle_bin.restore',
      'recycle_bin.purge',
      'settings.view',
      'settings.manage',
    ]);
    const fullMgr = await loginWithCredentials(db, 'boss_mgr', 'ManagerPass2026');

    // Lookup create -> soft delete -> recycle bin restore -> soft delete -> permanent purge
    const createdLookup = createLookupValue(db, fullMgr.token, {
      category: 'reservoir_formations',
      code: 'SADI',
      label_ar: 'تكوين السعدي',
      label_en: 'Sadi Formation',
      sort_order: 99,
      is_active: true,
    });
    softDeleteLookupValue(db, refreshedMgr.token, createdLookup.id);

    const activeLookupsAfterDelete = listLookups(db, refreshedMgr.token, {
      category: 'reservoir_formations',
    });
    assert.equal(
      activeLookupsAfterDelete.items.some((i) => i.code === 'SADI'),
      false
    );

    const bin = listRecycleBinItems(db, refreshedMgr.token);
    assert.equal(bin.length, 1);
    assert.equal(bin[0].entity_type, 'lookup_value');

    restoreRecycleBinItem(db, refreshedMgr.token, 'lookup_value', createdLookup.id);
    assert.equal(listRecycleBinItems(db, refreshedMgr.token).length, 0);

    softDeleteLookupValue(db, refreshedMgr.token, createdLookup.id);
    purgeRecycleBinItem(db, refreshedMgr.token, 'lookup_value', createdLookup.id);
    assert.equal(listRecycleBinItems(db, refreshedMgr.token).length, 0);

    // Auto-lock & unlock flow
    lockCurrentSession(db, refreshedMgr.token);
    assert.throws(
      () => listRecycleBinItems(db, refreshedMgr.token),
      (err: unknown) => err instanceof AppServiceError && err.statusCode === 423
    );
    await assert.rejects(
      () => unlockCurrentSession(db, refreshedMgr.token, 'WrongPassword1'),
      AppServiceError
    );
    const unlocked = await unlockCurrentSession(db, refreshedMgr.token, 'ManagerPass2026');
    assert.equal(unlocked.is_locked, false);

    // Audit log recorded all operations
    const audits = queryAuditLogs(db, { pageSize: 50 });
    assert.equal(audits.total >= 8, true);

    // Administrative reset requires a recent password and explicit confirmation phrase.
    await assert.rejects(
      () => authorizedAdminReset(db, refreshedMgr.token, 'ManagerPass2026', 'WRONG_PHRASE'),
      AppServiceError
    );
    await authorizedAdminReset(db, refreshedMgr.token, 'ManagerPass2026', 'RESET_PVT_SYSTEM');
    assert.equal(getBootStatus(db, paths).needsFirstRunSetup, true);
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
