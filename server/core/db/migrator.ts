import type { FileLogger } from '../logger.ts';
import type { SqliteDb } from './connection.ts';
import {
  migration001InitialSchema,
  type Migration,
} from './migrations/001_initial_schema.ts';
import { migration002SeedCoreTaxonomy } from './migrations/002_seed_core_taxonomy.ts';
import { migration003Phase2LabCore } from './migrations/003_phase2_lab_core.ts';
import { migration004Phase3HrEquipInvImport } from './migrations/004_phase3_hr_equip_inv_import.ts';
import { migration005Phase4CorrArchiveOpsSafety } from './migrations/005_phase4_corr_archive_ops_safety.ts';
import { migration006Phase5BackupReporting } from './migrations/006_phase5_backup_reporting.ts';
import { migration007HashSessionTokens } from './migrations/007_hash_session_tokens.ts';

const MIGRATIONS: Migration[] = [
  migration001InitialSchema,
  migration002SeedCoreTaxonomy,
  migration003Phase2LabCore,
  migration004Phase3HrEquipInvImport,
  migration005Phase4CorrArchiveOpsSafety,
  migration006Phase5BackupReporting,
  migration007HashSessionTokens,
];

export function runMigrations(db: SqliteDb, logger?: FileLogger): number {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare(`SELECT version FROM schema_migrations ORDER BY version ASC`)
    .all() as Array<{ version: number }>;
  const appliedSet = new Set(appliedRows.map((row) => row.version));

  let newlyApplied = 0;

  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) {
      continue;
    }

    const executeMigration = db.transaction(() => {
      migration.up(db);
      db.prepare(
        `INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)`
      ).run(migration.version, migration.name, new Date().toISOString());
    });

    try {
      executeMigration();
      newlyApplied += 1;
      logger?.info('db.migrator', `Applied migration ${migration.name}`);
    } catch (error) {
      logger?.error('db.migrator', `Failed migration ${migration.name}`, error);
      throw error;
    }
  }

  return newlyApplied;
}

export function getAppliedMigrationsCount(db: SqliteDb): number {
  const row = db
    .prepare(`SELECT COUNT(*) as total FROM schema_migrations`)
    .get() as { total: number };
  return row.total;
}
