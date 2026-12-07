import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { openDatabase, type SqliteDb } from '../db/connection.ts';
import { getAppliedMigrationsCount, runMigrations } from '../db/migrator.ts';
import { validateSafeStorageDirectory } from '../security.ts';
import type { FileLogger } from '../logger.ts';
import { resolveDataPaths, type DataPaths } from '../paths.ts';
import {
  AppServiceError,
  type BackupHistoryRecord,
  type BackupIntegrityResult,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';

export interface DbHolder {
  current: SqliteDb;
}

interface BackupManifestFile {
  relativePath: string;
  sizeBytes: number;
  sha256: string;
}

interface BackupManifest {
  formatVersion: 1;
  createdAt: string;
  backupType: 'manual' | 'auto';
  appliedMigrationsCount: number;
  db: {
    relativePath: string;
    sizeBytes: number;
    sha256: string;
  };
  attachments: BackupManifestFile[];
}

const MAX_ARCHIVE_BYTES = 250 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 500 * 1024 * 1024;

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function isSafeArchiveEntryPath(entryName: string): boolean {
  if (!entryName || entryName.includes('\0')) return false;
  const normalized = entryName.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) return false;
  const segments = normalized.split('/');
  if (segments.some((s) => s === '..')) return false;
  return true;
}

function walkFilesRecursively(baseDir: string): string[] {
  if (!fs.existsSync(baseDir)) return [];
  const results: string[] = [];
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(baseDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFilesRecursively(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

export function listBackups(
  db: SqliteDb,
  _paths: DataPaths,
  token: string | undefined
): BackupHistoryRecord[] {
  assertPermission(db, token, 'backup.view');
  const rows = db
    .prepare(
      `
      SELECT b.*, u.full_name AS created_by_name
      FROM backup_history b
      LEFT JOIN users u ON u.id = b.created_by
      ORDER BY b.id DESC
      LIMIT 100
    `
    )
    .all() as BackupHistoryRecord[];

  return rows.map((row) => ({
    ...row,
    exists_on_disk: fs.existsSync(row.archive_path),
  }));
}

function readBackupSettings(db: SqliteDb): {
  autoEnabled: boolean;
  intervalHours: number;
  targetDir: string;
  retentionCount: number;
  lastAutoBackupAt: string;
} {
  const rows = db
    .prepare(
      `
      SELECT key, value FROM system_settings
      WHERE key IN (
        'backup_auto_enabled',
        'backup_interval_hours',
        'backup_target_dir',
        'backup_retention_count',
        'last_auto_backup_at'
      )
    `
    )
    .all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;

  const interval = Math.min(
    720,
    Math.max(1, Number.parseInt(map.backup_interval_hours ?? '24', 10) || 24)
  );
  const retention = Math.min(
    100,
    Math.max(1, Number.parseInt(map.backup_retention_count ?? '10', 10) || 10)
  );

  return {
    autoEnabled: map.backup_auto_enabled === '1',
    intervalHours: interval,
    targetDir: (map.backup_target_dir ?? '').trim(),
    retentionCount: retention,
    lastAutoBackupAt: (map.last_auto_backup_at ?? '').trim(),
  };
}

export async function createBackupArchive(
  db: SqliteDb,
  paths: DataPaths,
  auth: { token?: string; internalSystem?: boolean },
  options?: {
    backupType?: 'manual' | 'auto';
    targetDir?: string;
    notes?: string;
  }
): Promise<BackupHistoryRecord> {
  let actorId: number | null = null;
  let actorUsername = 'system_scheduler';

  if (!auth.internalSystem) {
    const ctx = assertPermission(db, auth.token, 'backup.manage');
    actorId = ctx.user.id;
    actorUsername = ctx.user.username;
  }

  const backupType = options?.backupType === 'auto' ? 'auto' : 'manual';
  const settings = readBackupSettings(db);
  // A request cannot choose an arbitrary filesystem destination. The only accepted
  // destination is the one configured by the manager through the native directory picker.
  const configuredDir = settings.targetDir
    ? validateSafeStorageDirectory(settings.targetDir, 'مجلد النسخ الاحتياطي')
    : path.resolve(paths.backupsDir);
  if (
    options?.targetDir &&
    options.targetDir.trim() !== '' &&
    path.resolve(options.targetDir.trim()) !== configuredDir
  ) {
    throw new AppServiceError(
      'وجهة النسخ الاحتياطي يجب أن تكون محددة مسبقاً من إعدادات النظام.',
      403,
      'BACKUP_TARGET_NOT_ALLOWED'
    );
  }
  const chosenDir = configuredDir;

  try {
    fs.mkdirSync(chosenDir, { recursive: true });
    fs.accessSync(chosenDir, fs.constants.W_OK);
  } catch {
    throw new AppServiceError(
      'تعذر الوصول إلى مجلد حفظ النسخة الاحتياطية أو الكتابة فيه.',
      400,
      'INVALID_BACKUP_DIR'
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const stamp = nowIso.replace(/[:.]/g, '-').slice(0, 19);
  const filename = `PVT-Backup-${backupType}-${stamp}.zip`;
  const finalPath = path.join(chosenDir, filename);
  const tempWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-backup-work-'));
  const tempDbPath = path.join(tempWorkDir, 'pvt_admin.db');
  const tempZipPath = path.join(chosenDir, `.${filename}.tmp`);

  try {
    // 1. Atomic online SQLite snapshot via better-sqlite3 backup API
    await db.backup(tempDbPath);
    const dbBuf = fs.readFileSync(tempDbPath);
    const dbSha = sha256Buffer(dbBuf);

    // 2. Collect all files in attachmentsDir
    const zip = new JSZip();
    zip.file('db/pvt_admin.db', dbBuf);

    const attachmentFiles = walkFilesRecursively(paths.attachmentsDir);
    const manifestAttachments: BackupManifestFile[] = [];

    for (const absFile of attachmentFiles) {
      const relPosix = path
        .relative(paths.attachmentsDir, absFile)
        .split(path.sep)
        .join('/');
      if (!isSafeArchiveEntryPath(relPosix)) continue;
      const buf = fs.readFileSync(absFile);
      manifestAttachments.push({
        relativePath: `attachments/${relPosix}`,
        sizeBytes: buf.length,
        sha256: sha256Buffer(buf),
      });
      zip.file(`attachments/${relPosix}`, buf);
    }

    const manifest: BackupManifest = {
      formatVersion: 1,
      createdAt: nowIso,
      backupType,
      appliedMigrationsCount: getAppliedMigrationsCount(db),
      db: {
        relativePath: 'db/pvt_admin.db',
        sizeBytes: dbBuf.length,
        sha256: dbSha,
      },
      attachments: manifestAttachments,
    };

    const manifestJson = JSON.stringify(manifest, null, 2);
    const manifestSha = sha256Buffer(Buffer.from(manifestJson, 'utf8'));
    zip.file('manifest.json', manifestJson);

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    fs.writeFileSync(tempZipPath, zipBuffer);
    fs.renameSync(tempZipPath, finalPath);

    const filesCount = 1 + manifestAttachments.length;
    const notes = (options?.notes ?? '').trim().slice(0, 400);

    const insertedId = db.transaction(() => {
      const res = db
        .prepare(
          `
          INSERT INTO backup_history (
            filename, archive_path, backup_type, size_bytes,
            db_sha256, manifest_sha256, files_count, status,
            notes, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)
        `
        )
        .run(
          filename,
          finalPath,
          backupType,
          zipBuffer.length,
          dbSha,
          manifestSha,
          filesCount,
          notes,
          actorId,
          nowIso
        );

      if (backupType === 'auto') {
        db.prepare(
          `
          INSERT INTO system_settings (key, value, updated_at, updated_by)
          VALUES ('last_auto_backup_at', ?, ?, NULL)
          ON CONFLICT(key) DO UPDATE SET
            value = excluded.value,
            updated_at = excluded.updated_at
        `
        ).run(nowIso, nowIso);
      }

      recordAuditLog(db, {
        userId: actorId,
        usernameSnapshot: actorUsername,
        action: backupType === 'auto' ? 'AUTO_BACKUP_CREATED' : 'BACKUP_CREATED',
        targetType: 'backup_history',
        targetId: String(res.lastInsertRowid),
        details: {
          filename,
          size_bytes: zipBuffer.length,
          files_count: filesCount,
        },
      });

      return Number(res.lastInsertRowid);
    })();

    // Prune older automatic backups beyond retention count
    if (backupType === 'auto') {
      const autoRows = db
        .prepare(
          `SELECT id, archive_path FROM backup_history WHERE backup_type = 'auto' ORDER BY id DESC`
        )
        .all() as Array<{ id: number; archive_path: string }>;
      const toRemove = autoRows.slice(settings.retentionCount);
      for (const old of toRemove) {
        try {
          if (fs.existsSync(old.archive_path)) {
            fs.unlinkSync(old.archive_path);
          }
        } catch {
          // Ignore file cleanup errors
        }
      }
    }

    const row = db
      .prepare(
        `
        SELECT b.*, u.full_name AS created_by_name
        FROM backup_history b
        LEFT JOIN users u ON u.id = b.created_by
        WHERE b.id = ?
      `
      )
      .get(insertedId) as BackupHistoryRecord;

    return {
      ...row,
      exists_on_disk: fs.existsSync(row.archive_path),
    };
  } finally {
    fs.rmSync(tempWorkDir, { recursive: true, force: true });
    if (fs.existsSync(tempZipPath)) {
      try {
        fs.unlinkSync(tempZipPath);
      } catch {
        // Ignore
      }
    }
  }
}

async function inspectAndStageArchive(
  archiveBuffer: Buffer,
  archiveFilename: string,
  stageDir: string
): Promise<{
  result: BackupIntegrityResult;
  manifest: BackupManifest | null;
  stagedDbPath: string;
  stagedAttachmentsDir: string;
}> {
  const issues: string[] = [];
  if (archiveBuffer.length === 0) {
    throw new AppServiceError('ملف النسخة الاحتياطية فارغ.', 400, 'EMPTY_BACKUP');
  }
  if (archiveBuffer.length > MAX_ARCHIVE_BYTES) {
    throw new AppServiceError(
      'حجم ملف النسخة الاحتياطية يتجاوز الحد الأقصى المسموح به.',
      400,
      'BACKUP_TOO_LARGE'
    );
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(archiveBuffer);
  } catch {
    return {
      result: {
        valid: false,
        archiveFilename,
        sqliteIntegrityCheck: 'failed',
        appliedMigrationsCount: 0,
        manifestCreatedAt: '',
        filesChecked: 0,
        dbSizeBytes: 0,
        totalArchiveBytes: archiveBuffer.length,
        dbSha256Match: false,
        issues: ['ملف الأرشيف تالف أو ليس بصيغة ZIP صالحة.'],
      },
      manifest: null,
      stagedDbPath: '',
      stagedAttachmentsDir: '',
    };
  }

  // Validate ZIP entry paths against ZIP-slip traversal
  let totalUncompressed = 0;
  for (const [entryName, entry] of Object.entries(zip.files)) {
    if (!isSafeArchiveEntryPath(entryName)) {
      issues.push(`مسار غير آمن داخل الأرشيف: ${entryName}`);
    }
    if (!entry.dir) {
      const uncompressedSize = (
        entry as unknown as { _data?: { uncompressedSize?: number } }
      )._data?.uncompressedSize;
      if (typeof uncompressedSize === 'number' && uncompressedSize > 0) {
        totalUncompressed += uncompressedSize;
      }
    }
  }
  if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
    issues.push('تجاوز إجمالي حجم الملفات المستخرجة الحد المسموح به.');
  }

  const manifestEntry = zip.file('manifest.json');
  if (!manifestEntry) {
    issues.push('ملف البيان التعريفي manifest.json مفقود من النسخة الاحتياطية.');
  }
  const dbEntry = zip.file('db/pvt_admin.db');
  if (!dbEntry) {
    issues.push('ملف قاعدة البيانات db/pvt_admin.db مفقود من النسخة الاحتياطية.');
  }

  if (issues.length > 0 || !manifestEntry || !dbEntry) {
    return {
      result: {
        valid: false,
        archiveFilename,
        sqliteIntegrityCheck: 'not_checked',
        appliedMigrationsCount: 0,
        manifestCreatedAt: '',
        filesChecked: 0,
        dbSizeBytes: 0,
        totalArchiveBytes: archiveBuffer.length,
        dbSha256Match: false,
        issues,
      },
      manifest: null,
      stagedDbPath: '',
      stagedAttachmentsDir: '',
    };
  }

  let manifest: BackupManifest;
  try {
    manifest = JSON.parse(await manifestEntry.async('string')) as BackupManifest;
  } catch {
    return {
      result: {
        valid: false,
        archiveFilename,
        sqliteIntegrityCheck: 'not_checked',
        appliedMigrationsCount: 0,
        manifestCreatedAt: '',
        filesChecked: 0,
        dbSizeBytes: 0,
        totalArchiveBytes: archiveBuffer.length,
        dbSha256Match: false,
        issues: ['تعذر قراءة بيانات manifest.json داخل النسخة الاحتياطية.'],
      },
      manifest: null,
      stagedDbPath: '',
      stagedAttachmentsDir: '',
    };
  }

  const dbBuf = await dbEntry.async('nodebuffer');
  const actualDbSha = sha256Buffer(dbBuf);
  const dbShaMatch =
    Boolean(manifest.db?.sha256) && manifest.db.sha256 === actualDbSha;
  if (!dbShaMatch) {
    issues.push('عدم تطابق بصمة التحقق SHA-256 لقاعدة البيانات.');
  }

  const stagedDbPath = path.join(stageDir, 'pvt_admin.db');
  const stagedAttachmentsDir = path.join(stageDir, 'attachments');
  fs.mkdirSync(stagedAttachmentsDir, { recursive: true });
  fs.writeFileSync(stagedDbPath, dbBuf);

  let filesChecked = 1;
  for (const item of manifest.attachments ?? []) {
    if (!isSafeArchiveEntryPath(item.relativePath) || !item.relativePath.startsWith('attachments/')) {
      issues.push(`مسار مرفق غير صالح في البيان: ${item.relativePath}`);
      continue;
    }
    const zipItem = zip.file(item.relativePath);
    if (!zipItem) {
      issues.push(`ملف مرفق مفقود من الأرشيف: ${item.relativePath}`);
      continue;
    }
    const buf = await zipItem.async('nodebuffer');
    const actualSha = sha256Buffer(buf);
    if (actualSha !== item.sha256) {
      issues.push(`فشل التحقق من سلامة المرفق (SHA-256): ${item.relativePath}`);
      continue;
    }
    const relInsideAtt = item.relativePath.slice('attachments/'.length);
    const outPath = path.join(stagedAttachmentsDir, ...relInsideAtt.split('/'));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    filesChecked++;
  }

  // Verify SQLite integrity_check on extracted snapshot
  let sqliteIntegrityCheck = 'failed';
  let appliedMigrationsCount = 0;
  try {
    const tempDb = new (await import('better-sqlite3')).default(stagedDbPath, {
      readonly: true,
    });
    try {
      const checkRow = tempDb.pragma('integrity_check', { simple: true }) as string;
      sqliteIntegrityCheck = String(checkRow ?? 'failed');
      if (sqliteIntegrityCheck !== 'ok') {
        issues.push(`فشل فحص سلامة SQLite: ${sqliteIntegrityCheck}`);
      }
      const migRow = tempDb
        .prepare(`SELECT COUNT(*) AS cnt FROM schema_migrations`)
        .get() as { cnt: number };
      appliedMigrationsCount = migRow?.cnt ?? 0;
      if (appliedMigrationsCount < 1) {
        issues.push('قاعدة البيانات لا تحتوي على سجل ترحيلات صالح.');
      }
    } finally {
      tempDb.close();
    }
  } catch (err) {
    issues.push(
      `تعذر فتح قاعدة البيانات المستخرجة للتحقق: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`
    );
  }

  return {
    result: {
      valid: issues.length === 0,
      archiveFilename,
      sqliteIntegrityCheck,
      appliedMigrationsCount,
      manifestCreatedAt: manifest.createdAt || '',
      filesChecked,
      dbSizeBytes: dbBuf.length,
      totalArchiveBytes: archiveBuffer.length,
      dbSha256Match: dbShaMatch,
      issues,
    },
    manifest,
    stagedDbPath,
    stagedAttachmentsDir,
  };
}

function loadArchiveBufferFromTarget(
  db: SqliteDb,
  target: {
    backupId?: number;
    archivePath?: string;
    archiveBase64?: string;
    filename?: string;
  }
): { buffer: Buffer; filename: string; backupId?: number } {
  if (typeof target.backupId === 'number' && target.backupId > 0) {
    const row = db
      .prepare(`SELECT id, filename, archive_path FROM backup_history WHERE id = ?`)
      .get(target.backupId) as
      | { id: number; filename: string; archive_path: string }
      | undefined;
    if (!row) {
      throw new AppServiceError(
        'سجل النسخة الاحتياطية غير موجود.',
        404,
        'BACKUP_NOT_FOUND'
      );
    }
    if (!fs.existsSync(row.archive_path)) {
      throw new AppServiceError(
        'ملف النسخة الاحتياطية غير موجود على القرص.',
        404,
        'BACKUP_FILE_MISSING'
      );
    }
    return {
      buffer: fs.readFileSync(row.archive_path),
      filename: row.filename,
      backupId: row.id,
    };
  }

  if (target.archivePath && target.archivePath.trim() !== '') {
    const resolved = path.resolve(target.archivePath.trim());
    if (!fs.existsSync(resolved)) {
      throw new AppServiceError(
        'ملف النسخة الاحتياطية المحدد غير موجود.',
        404,
        'BACKUP_FILE_MISSING'
      );
    }
    return {
      buffer: fs.readFileSync(resolved),
      filename: path.basename(resolved),
    };
  }

  if (target.archiveBase64 && target.archiveBase64.trim() !== '') {
    const cleaned = target.archiveBase64.includes(',')
      ? target.archiveBase64.split(',').pop()!
      : target.archiveBase64;
    return {
      buffer: Buffer.from(cleaned, 'base64'),
      filename: target.filename || 'uploaded-backup.zip',
    };
  }

  throw new AppServiceError(
    'يرجى تحديد نسخة احتياطية من السجل أو اختيار ملف ZIP للفحص.',
    400,
    'BACKUP_TARGET_REQUIRED'
  );
}

export async function verifyBackupArchive(
  db: SqliteDb,
  _paths: DataPaths,
  token: string | undefined,
  target: {
    backupId?: number;
    archivePath?: string;
    archiveBase64?: string;
    filename?: string;
  }
): Promise<BackupIntegrityResult> {
  const ctx = assertPermission(db, token, 'backup.view');
  const loaded = loadArchiveBufferFromTarget(db, target);
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-verify-'));
  try {
    const inspected = await inspectAndStageArchive(
      loaded.buffer,
      loaded.filename,
      stageDir
    );

    if (loaded.backupId && inspected.result.valid) {
      db.prepare(
        `UPDATE backup_history SET status = CASE WHEN status = 'completed' THEN 'verified' ELSE status END WHERE id = ?`
      ).run(loaded.backupId);
    }

    recordAuditLog(db, {
      userId: ctx.user.id,
      usernameSnapshot: ctx.user.username,
      action: 'BACKUP_VERIFIED',
      targetType: 'backup_history',
      targetId: loaded.backupId ? String(loaded.backupId) : loaded.filename,
      details: {
        valid: inspected.result.valid,
        filesChecked: inspected.result.filesChecked,
        issues: inspected.result.issues,
      },
    });

    return inspected.result;
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

export async function restoreBackupArchive(
  dbHolder: DbHolder,
  paths: DataPaths,
  token: string | undefined,
  input: {
    backupId?: number;
    archivePath?: string;
    archiveBase64?: string;
    filename?: string;
    confirmPhrase: string;
  }
): Promise<{ success: boolean; restoredFilesCount: number; message: string }> {
  const ctx = assertPermission(dbHolder.current, token, 'backup.manage');
  if (ctx.user.role_code !== 'manager') {
    throw new AppServiceError(
      'استعادة النسخة الاحتياطية متاحة لمدير الشعبة فقط.',
      403,
      'MANAGER_ONLY_RESTORE'
    );
  }
  if (input.confirmPhrase !== 'CONFIRM_RESTORE') {
    throw new AppServiceError(
      'يرجى إدخال عبارة التأكيد المطلوبة للمتابعة في استعادة البيانات.',
      400,
      'RESTORE_CONFIRMATION_REQUIRED'
    );
  }

  const loaded = loadArchiveBufferFromTarget(dbHolder.current, input);
  // Keep staged and final files on the same volume so directory/file renames remain atomic.
  const stageDir = fs.mkdtempSync(path.join(paths.dataDir, '.pvt-restore-stage-'));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  fs.mkdirSync(paths.backupsDir, { recursive: true });
  const rollbackDir = fs.mkdtempSync(path.join(paths.backupsDir, `pre-restore-${stamp}-`));
  const rollbackDbSnapshot = path.join(rollbackDir, 'pre-restore-snapshot.db');
  const rollbackAttachmentsSnapshot = path.join(rollbackDir, 'pre-restore-attachments');
  const previousDbPath = path.join(rollbackDir, 'previous-live.db');
  const previousAttachmentsPath = path.join(rollbackDir, 'previous-live-attachments');
  const previousWalPath = path.join(rollbackDir, 'previous-live.db-wal');
  const previousShmPath = path.join(rollbackDir, 'previous-live.db-shm');
  const stagedLiveDbPath = path.join(paths.dataDir, `.pvt-restore-${stamp}.db`);
  const stagedLiveAttachmentsPath = path.join(paths.dataDir, `.pvt-restore-${stamp}-attachments`);

  let liveDbClosed = false;
  let liveDbMoved = false;
  let liveAttachmentsMoved = false;
  let newDbInstalled = false;
  let newAttachmentsInstalled = false;
  let reopenedDb = false;

  try {
    const inspected = await inspectAndStageArchive(loaded.buffer, loaded.filename, stageDir);
    if (!inspected.result.valid) {
      throw new AppServiceError(
        `تعذر استعادة النسخة الاحتياطية لفشل فحص السلامة: ${inspected.result.issues.join(' | ')}`,
        400,
        'BACKUP_INTEGRITY_FAILED'
      );
    }

    // Independent rollback copies are complete before the live files are touched.
    await dbHolder.current.backup(rollbackDbSnapshot);
    if (fs.existsSync(paths.attachmentsDir)) {
      fs.cpSync(paths.attachmentsDir, rollbackAttachmentsSnapshot, {
        recursive: true,
        errorOnExist: true,
      });
    } else {
      fs.mkdirSync(rollbackAttachmentsSnapshot, { recursive: true });
    }

    // Prepare all replacement files before closing the live database.
    fs.copyFileSync(inspected.stagedDbPath, stagedLiveDbPath);
    fs.cpSync(inspected.stagedAttachmentsDir, stagedLiveAttachmentsPath, {
      recursive: true,
      errorOnExist: true,
    });

    dbHolder.current.close();
    liveDbClosed = true;

    for (const [sidecar, savedSidecar] of [
      [`${paths.dbPath}-wal`, previousWalPath],
      [`${paths.dbPath}-shm`, previousShmPath],
    ] as const) {
      if (fs.existsSync(sidecar)) fs.renameSync(sidecar, savedSidecar);
    }

    fs.renameSync(paths.dbPath, previousDbPath);
    liveDbMoved = true;

    if (fs.existsSync(paths.attachmentsDir)) {
      fs.renameSync(paths.attachmentsDir, previousAttachmentsPath);
      liveAttachmentsMoved = true;
    }

    fs.renameSync(stagedLiveDbPath, paths.dbPath);
    newDbInstalled = true;
    fs.renameSync(stagedLiveAttachmentsPath, paths.attachmentsDir);
    newAttachmentsInstalled = true;

    dbHolder.current = openDatabase(paths.dbPath);
    reopenedDb = true;
    runMigrations(dbHolder.current);
    resolveDataPaths(paths.dataDir);

    if (loaded.backupId) {
      try {
        dbHolder.current
          .prepare(`UPDATE backup_history SET status = 'restored' WHERE id = ?`)
          .run(loaded.backupId);
      } catch {
        // The restored snapshot may predate its own backup-history entry.
      }
    }

    const restoredActor = dbHolder.current
      .prepare(`SELECT id FROM users WHERE id = ? AND deleted_at IS NULL`)
      .get(ctx.user.id) as { id: number } | undefined;
    recordAuditLog(dbHolder.current, {
      userId: restoredActor ? ctx.user.id : null,
      usernameSnapshot: ctx.user.username,
      action: 'BACKUP_RESTORED',
      targetType: 'backup_history',
      targetId: loaded.backupId ? String(loaded.backupId) : loaded.filename,
      details: {
        filename: loaded.filename,
        restoredFilesCount: inspected.result.filesChecked,
        rollbackDirectory: path.basename(rollbackDir),
      },
    });

    return {
      success: true,
      restoredFilesCount: inspected.result.filesChecked,
      message: 'تمت استعادة قاعدة البيانات والمرفقات بعد التحقق من سلامتهما. حُفظت نسخة رجوع كاملة قبل الاستبدال.',
    };
  } catch (error) {
    // A failed swap must restore the prior database and the prior attachment tree together.
    try {
      if (reopenedDb) {
        try { dbHolder.current.close(); } catch { /* continue rollback */ }
      }
      if (newDbInstalled && fs.existsSync(paths.dbPath)) {
        fs.rmSync(paths.dbPath, { force: true });
      }
      if (newAttachmentsInstalled && fs.existsSync(paths.attachmentsDir)) {
        fs.rmSync(paths.attachmentsDir, { recursive: true, force: true });
      }
      if (liveDbMoved && fs.existsSync(previousDbPath)) {
        fs.renameSync(previousDbPath, paths.dbPath);
      }
      if (liveAttachmentsMoved && fs.existsSync(previousAttachmentsPath)) {
        fs.renameSync(previousAttachmentsPath, paths.attachmentsDir);
      } else if (!fs.existsSync(paths.attachmentsDir) && fs.existsSync(rollbackAttachmentsSnapshot)) {
        fs.cpSync(rollbackAttachmentsSnapshot, paths.attachmentsDir, { recursive: true });
      }
      if (fs.existsSync(previousWalPath)) {
        fs.renameSync(previousWalPath, `${paths.dbPath}-wal`);
      }
      if (fs.existsSync(previousShmPath)) {
        fs.renameSync(previousShmPath, `${paths.dbPath}-shm`);
      }
      if (liveDbClosed) {
        if (!fs.existsSync(paths.dbPath) && fs.existsSync(rollbackDbSnapshot)) {
          fs.copyFileSync(rollbackDbSnapshot, paths.dbPath);
        }
        dbHolder.current = openDatabase(paths.dbPath);
        reopenedDb = true;
      }
    } catch (rollbackError) {
      throw new AppServiceError(
        `فشلت الاستعادة وفشل التراجع التلقائي أيضاً. احتفظ بمجلد الرجوع ولا تحذفه: ${rollbackDir}. تفاصيل التراجع: ${rollbackError instanceof Error ? rollbackError.message : 'خطأ غير معروف'}`,
        500,
        'RESTORE_ROLLBACK_FAILED'
      );
    }
    throw error;
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
    if (fs.existsSync(stagedLiveDbPath)) fs.rmSync(stagedLiveDbPath, { force: true });
    if (fs.existsSync(stagedLiveAttachmentsPath)) {
      fs.rmSync(stagedLiveAttachmentsPath, { recursive: true, force: true });
    }
  }
}

let schedulerTimer: NodeJS.Timeout | null = null;
let autoBackupInFlight = false;

export function syncBackupScheduler(
  dbHolder: DbHolder,
  paths: DataPaths,
  logger: FileLogger
): void {
  stopBackupScheduler();

  const tick = async () => {
    if (autoBackupInFlight) return;
    try {
      const settings = readBackupSettings(dbHolder.current);
      if (!settings.autoEnabled) return;

      const intervalMs = settings.intervalHours * 60 * 60 * 1000;
      const lastMs = settings.lastAutoBackupAt
        ? Date.parse(settings.lastAutoBackupAt)
        : 0;
      if (Number.isFinite(lastMs) && lastMs > 0 && Date.now() - lastMs < intervalMs) {
        return;
      }

      autoBackupInFlight = true;
      await createBackupArchive(
        dbHolder.current,
        paths,
        { internalSystem: true },
        {
          backupType: 'auto',
          targetDir: settings.targetDir || undefined,
          notes: 'نسخة احتياطية مجدولة تلقائياً',
        }
      );
      logger.info('backup.scheduler', 'Scheduled automatic backup completed successfully.');
    } catch (err) {
      logger.error('backup.scheduler', 'Scheduled automatic backup failed', err);
    } finally {
      autoBackupInFlight = false;
    }
  };

  schedulerTimer = setInterval(() => {
    void tick();
  }, 60 * 1000);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}

export function stopBackupScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
