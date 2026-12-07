import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SqliteDb } from '../db/connection.ts';
import type { FileLogger } from '../logger.ts';
import {
  type DataPaths,
} from '../paths.ts';
import {
  resolveConfinedPath,
  validateLogoUpload,
  validateNonEmptyText,
  validateSafeStorageDirectory,
} from '../security.ts';
import {
  AppServiceError,
  type SystemSettingsPayload,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

function computeLanUrls(port: number): string[] {
  const tlsEnabled = Boolean(
    process.env.PVT_LAN_TLS_CERT_FILE && process.env.PVT_LAN_TLS_KEY_FILE
  );
  const protocol = tlsEnabled ? 'https' : 'http';
  const configuredHost = process.env.PVT_LAN_BIND_HOST?.trim();
  const ifaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        addresses.push(info.address);
      }
    }
  }

  if (configuredHost && configuredHost !== '0.0.0.0' && configuredHost !== '::') {
    return [`${protocol}://${configuredHost}:${port}`];
  }
  if (configuredHost === '0.0.0.0' || configuredHost === '::') {
    return (addresses.length ? addresses : ['127.0.0.1'])
      .map((address) => `${protocol}://${address}:${port}`);
  }
  const defaultHost = addresses[0] ?? '127.0.0.1';
  return [`${protocol}://${defaultHost}:${port}`];
}

function readSettingsMap(db: SqliteDb): Record<string, string> {
  const rows = db
    .prepare(`SELECT key, value FROM system_settings`)
    .all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

export function getLogoDataUrl(
  brandingDir: string,
  logoFilename: string
): string | null {
  if (!logoFilename || logoFilename.trim() === '') {
    return null;
  }
  try {
    const filePath = resolveConfinedPath(brandingDir, path.basename(logoFilename));
    if (!fs.existsSync(filePath)) {
      return null;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';
    const data = fs.readFileSync(filePath);
    return `data:${mime};base64,${data.toString('base64')}`;
  } catch {
    return null;
  }
}

export function getPublicBranding(
  db: SqliteDb,
  paths: DataPaths
): {
  companyName: string;
  authorityName: string;
  organizationName: string;
  divisionName: string;
  reportHeaderSubtitle: string;
  logoDataUrl: string | null;
  autoLockMinutes: number;
} {
  const map = readSettingsMap(db);
  const autoLockParsed = Number.parseInt(map.auto_lock_minutes ?? '15', 10);
  const autoLockMinutes =
    Number.isFinite(autoLockParsed) && autoLockParsed >= 1 && autoLockParsed <= 240
      ? autoLockParsed
      : 15;

  return {
    companyName:
      map.company_name || 'شركة نفط البصرة / قطاع النفط والغاز العراقي',
    authorityName: map.authority_name || 'هيئة المختبرات والسيطرة النوعية',
    organizationName:
      map.organization_name || 'قسم المختبرات والسيطرة النوعية - قطاع النفط والغاز العراقي',
    divisionName: map.division_name || 'شعبة الموائع المكمنية (PVT)',
    reportHeaderSubtitle:
      map.report_header_subtitle || 'المختبر المركزي لتحليل الموائع المكمنية وضمان الجودة',
    logoDataUrl: getLogoDataUrl(paths.brandingDir, map.logo_filename ?? ''),
    autoLockMinutes,
  };
}

export function getSystemSettings(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined
): SystemSettingsPayload {
  assertPermission(db, token, 'settings.view');
  const map = readSettingsMap(db);
  const autoLockParsed = Number.parseInt(map.auto_lock_minutes ?? '15', 10);
  const lanPortParsed = Number.parseInt(map.lan_server_port ?? '4872', 10);
  const lanPort =
    Number.isFinite(lanPortParsed) && lanPortParsed >= 1024 && lanPortParsed <= 65535
      ? lanPortParsed
      : 4872;
  const hydroAlertParsed = Number.parseInt(map.hydro_alert_days ?? '30', 10);
  const hydroAlertDays =
    Number.isFinite(hydroAlertParsed) && hydroAlertParsed >= 1 && hydroAlertParsed <= 365
      ? hydroAlertParsed
      : 30;
  const lanEnabled = map.lan_server_enabled === '1';

  const backupIntervalParsed = Number.parseInt(map.backup_interval_hours ?? '24', 10);
  const backupIntervalHours =
    Number.isFinite(backupIntervalParsed) &&
    backupIntervalParsed >= 1 &&
    backupIntervalParsed <= 720
      ? backupIntervalParsed
      : 24;
  const backupRetentionParsed = Number.parseInt(
    map.backup_retention_count ?? '10',
    10
  );
  const backupRetentionCount =
    Number.isFinite(backupRetentionParsed) &&
    backupRetentionParsed >= 1 &&
    backupRetentionParsed <= 100
      ? backupRetentionParsed
      : 10;

  return {
    company_name: map.company_name ?? 'شركة نفط البصرة / قطاع النفط والغاز العراقي',
    authority_name: map.authority_name ?? 'هيئة المختبرات والسيطرة النوعية',
    organization_name: map.organization_name ?? '',
    division_name: map.division_name ?? '',
    report_header_subtitle: map.report_header_subtitle ?? '',
    auto_lock_minutes: Number.isFinite(autoLockParsed) ? autoLockParsed : 15,
    data_dir: paths.dataDir,
    logo_filename: map.logo_filename ?? '',
    logo_data_url: getLogoDataUrl(paths.brandingDir, map.logo_filename ?? ''),
    lan_server_enabled: lanEnabled,
    lan_server_port: lanPort,
    lan_shared_folder_url: map.lan_shared_folder_url ?? '',
    hydro_alert_days: hydroAlertDays,
    lan_urls: lanEnabled ? computeLanUrls(lanPort) : [],
    backup_auto_enabled: map.backup_auto_enabled === '1',
    backup_interval_hours: backupIntervalHours,
    backup_target_dir: map.backup_target_dir ?? '',
    backup_retention_count: backupRetentionCount,
    last_auto_backup_at: map.last_auto_backup_at ?? '',
  };
}

export function updateSystemSettings(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: {
    company_name?: string;
    authority_name?: string;
    organization_name: string;
    division_name: string;
    report_header_subtitle: string;
    auto_lock_minutes: number;
    data_dir?: string;
    lan_server_enabled?: boolean;
    lan_server_port?: number;
    lan_shared_folder_url?: string;
    hydro_alert_days?: number;
    backup_auto_enabled?: boolean;
    backup_interval_hours?: number;
    backup_target_dir?: string;
    backup_retention_count?: number;
  }
): SystemSettingsPayload {
  const ctx = assertPermission(db, token, 'settings.manage');

  const currentMap = readSettingsMap(db);
  const companyName = validateNonEmptyText(
    input.company_name ?? currentMap.company_name ?? 'شركة نفط البصرة / قطاع النفط والغاز العراقي',
    'اسم الشركة',
    2,
    180
  );
  const authorityName = validateNonEmptyText(
    input.authority_name ?? currentMap.authority_name ?? 'هيئة المختبرات والسيطرة النوعية',
    'اسم الهيئة / الإدارة',
    2,
    180
  );
  const orgName = validateNonEmptyText(
    input.organization_name,
    'اسم الجهة / القسم',
    3,
    180
  );
  const divName = validateNonEmptyText(
    input.division_name,
    'اسم الشعبة',
    3,
    180
  );
  const subtitle = validateNonEmptyText(
    input.report_header_subtitle,
    'الترويسة الرسمية للتقارير',
    3,
    220
  );

  const autoLock = Math.floor(Number(input.auto_lock_minutes));
  if (!Number.isFinite(autoLock) || autoLock < 1 || autoLock > 240) {
    throw new AppServiceError(
      'مدة القفل التلقائي يجب أن تكون بين 1 و 240 دقيقة.',
      400,
      'INVALID_AUTO_LOCK'
    );
  }

  const lanEnabled =
    input.lan_server_enabled !== undefined
      ? Boolean(input.lan_server_enabled)
      : currentMap.lan_server_enabled === '1';

  const lanPortRaw =
    input.lan_server_port !== undefined
      ? Math.floor(Number(input.lan_server_port))
      : Number.parseInt(currentMap.lan_server_port ?? '4872', 10) || 4872;
  if (!Number.isFinite(lanPortRaw) || lanPortRaw < 1024 || lanPortRaw > 65535) {
    throw new AppServiceError(
      'منفذ خادم الشبكة المحلية (LAN) يجب أن يكون بين 1024 و 65535.',
      400,
      'INVALID_LAN_PORT'
    );
  }

  const hydroAlertRaw =
    input.hydro_alert_days !== undefined
      ? Math.floor(Number(input.hydro_alert_days))
      : Number.parseInt(currentMap.hydro_alert_days ?? '30', 10) || 30;
  if (!Number.isFinite(hydroAlertRaw) || hydroAlertRaw < 1 || hydroAlertRaw > 365) {
    throw new AppServiceError(
      'نافذة تنبيه الفحص الهيدروستاتيكي يجب أن تكون بين 1 و 365 يوماً.',
      400,
      'INVALID_HYDRO_ALERT_DAYS'
    );
  }

  const lanSharedUrl =
    input.lan_shared_folder_url !== undefined
      ? input.lan_shared_folder_url.trim().slice(0, 300)
      : currentMap.lan_shared_folder_url ?? '';

  const backupAutoEnabled =
    input.backup_auto_enabled !== undefined
      ? Boolean(input.backup_auto_enabled)
      : currentMap.backup_auto_enabled === '1';

  const backupIntervalRaw =
    input.backup_interval_hours !== undefined
      ? Math.floor(Number(input.backup_interval_hours))
      : Number.parseInt(currentMap.backup_interval_hours ?? '24', 10) || 24;
  if (!Number.isFinite(backupIntervalRaw) || backupIntervalRaw < 1 || backupIntervalRaw > 720) {
    throw new AppServiceError(
      'الفاصل الزمني للنسخ الاحتياطي التلقائي يجب أن يكون بين 1 و 720 ساعة.',
      400,
      'INVALID_BACKUP_INTERVAL'
    );
  }

  const backupRetentionRaw =
    input.backup_retention_count !== undefined
      ? Math.floor(Number(input.backup_retention_count))
      : Number.parseInt(currentMap.backup_retention_count ?? '10', 10) || 10;
  if (!Number.isFinite(backupRetentionRaw) || backupRetentionRaw < 1 || backupRetentionRaw > 100) {
    throw new AppServiceError(
      'عدد النسخ التلقائية المحتفظ بها يجب أن يكون بين 1 و 100 نسخة.',
      400,
      'INVALID_BACKUP_RETENTION'
    );
  }

  let backupTargetDir =
    input.backup_target_dir !== undefined
      ? input.backup_target_dir.trim()
      : currentMap.backup_target_dir ?? '';
  if (backupTargetDir !== '') {
    const resolvedBackupDir = validateSafeStorageDirectory(
      backupTargetDir,
      'مجلد حفظ النسخ الاحتياطي التلقائي'
    );
    try {
      fs.mkdirSync(resolvedBackupDir, { recursive: true });
      fs.accessSync(resolvedBackupDir, fs.constants.W_OK);
      backupTargetDir = resolvedBackupDir;
    } catch {
      throw new AppServiceError(
        'تعذر الوصول إلى مجلد حفظ النسخ الاحتياطي التلقائي أو الكتابة فيه.',
        400,
        'INVALID_BACKUP_DIR'
      );
    }
  }

  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO system_settings (key, value, updated_at, updated_by)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by
  `);

  if (input.data_dir && input.data_dir.trim() !== '') {
    const candidate = validateSafeStorageDirectory(
      input.data_dir.trim(),
      'مجلد البيانات'
    );
    if (candidate !== paths.dataDir) {
      throw new AppServiceError(
        'تم إيقاف تغيير مسار البيانات مؤقتاً لحماية قاعدة البيانات والمرفقات. يجب تنفيذ نقل موثوق يشمل SQLite والمرفقات وإعادة تشغيل التطبيق قبل تفعيل هذا الخيار.',
        409,
        'DATA_DIR_MIGRATION_REQUIRED'
      );
    }
  }
  const nextDataDir = paths.dataDir;

  const tx = db.transaction(() => {
    upsert.run('company_name', companyName, now, ctx.user.id);
    upsert.run('authority_name', authorityName, now, ctx.user.id);
    upsert.run('organization_name', orgName, now, ctx.user.id);
    upsert.run('division_name', divName, now, ctx.user.id);
    upsert.run('report_header_subtitle', subtitle, now, ctx.user.id);
    upsert.run('auto_lock_minutes', String(autoLock), now, ctx.user.id);
    upsert.run('lan_server_enabled', lanEnabled ? '1' : '0', now, ctx.user.id);
    upsert.run('lan_server_port', String(lanPortRaw), now, ctx.user.id);
    upsert.run('lan_shared_folder_url', lanSharedUrl, now, ctx.user.id);
    upsert.run('hydro_alert_days', String(hydroAlertRaw), now, ctx.user.id);
    upsert.run('backup_auto_enabled', backupAutoEnabled ? '1' : '0', now, ctx.user.id);
    upsert.run('backup_interval_hours', String(backupIntervalRaw), now, ctx.user.id);
    upsert.run('backup_target_dir', backupTargetDir, now, ctx.user.id);
    upsert.run('backup_retention_count', String(backupRetentionRaw), now, ctx.user.id);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'SETTINGS_UPDATED',
      targetType: 'system_settings',
      targetId: 'global',
      details: {
        company_name: companyName,
        authority_name: authorityName,
        organization_name: orgName,
        division_name: divName,
        auto_lock_minutes: autoLock,
        lan_server_enabled: lanEnabled,
        lan_server_port: lanPortRaw,
        hydro_alert_days: hydroAlertRaw,
        backup_auto_enabled: backupAutoEnabled,
        backup_interval_hours: backupIntervalRaw,
        configured_data_dir: nextDataDir,
      },
    });
  });

  tx();

  const updated = getSystemSettings(db, paths, token);
  return {
    ...updated,
    data_dir: nextDataDir,
  };
}

export function uploadOrganizationLogo(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  payload: { filename: string; mimeType: string; base64Data: string }
): SystemSettingsPayload {
  const ctx = assertPermission(db, token, 'settings.manage');
  const validated = validateLogoUpload(payload.filename, payload.mimeType, payload.base64Data);
  const previousRow = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'logo_filename'`)
    .get() as { value: string } | undefined;

  const safeFileName = 'official-logo-' + Date.now() + '-' +
    crypto.randomBytes(4).toString('hex') + validated.extension;
  const targetPath = resolveConfinedPath(paths.brandingDir, safeFileName);
  fs.writeFileSync(targetPath, validated.buffer);

  try {
    const now = new Date().toISOString();
    db.transaction(() => {
      db.prepare(`
        INSERT INTO system_settings (key, value, updated_at, updated_by)
        VALUES ('logo_filename', ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value = excluded.value,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by
      `).run(safeFileName, now, ctx.user.id);

      recordAuditLog(db, {
        userId: ctx.user.id,
        usernameSnapshot: ctx.user.username,
        action: 'LOGO_UPDATED',
        targetType: 'system_settings',
        targetId: 'logo_filename',
        details: { filename: safeFileName, mimeType: validated.mimeType },
      });
    })();
  } catch (error) {
    try {
      fs.unlinkSync(targetPath);
    } catch {
      // Ignore cleanup failure; the active DB reference remains unchanged.
    }
    throw error;
  }

  // Delete the previous file only after the new DB reference has committed.
  if (previousRow?.value) {
    try {
      const oldPath = resolveConfinedPath(paths.brandingDir, path.basename(previousRow.value));
      if (oldPath !== targetPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    } catch {
      // A stale unreferenced logo is harmless; never roll back a committed reference.
    }
  }

  return getSystemSettings(db, paths, token);
}
export function clearOrganizationLogo(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined
): SystemSettingsPayload {
  const ctx = assertPermission(db, token, 'settings.manage');
  const previousRow = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'logo_filename'`)
    .get() as { value: string } | undefined;

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`
      INSERT INTO system_settings (key, value, updated_at, updated_by)
      VALUES ('logo_filename', '', ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = '',
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by
    `).run(now, ctx.user.id);

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'LOGO_RESET',
      targetType: 'system_settings',
      targetId: 'logo_filename',
    });
  })();

  // The database no longer references this file; remove it only after commit.
  if (previousRow?.value) {
    try {
      const oldPath = resolveConfinedPath(paths.brandingDir, path.basename(previousRow.value));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    } catch {
      // Ignore cleanup failure; the system safely falls back to its default logo.
    }
  }

  return getSystemSettings(db, paths, token);
}

export function getRecentErrorLogs(
  db: SqliteDb,
  logger: FileLogger,
  token: string | undefined
) {
  assertPermission(db, token, 'settings.view');
  return logger.readRecentLines(40);
}
