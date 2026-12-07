import { migration001InitialSchema, } from './migrations/001_initial_schema.js';
import { migration002SeedCoreTaxonomy } from './migrations/002_seed_core_taxonomy.js';
import { migration003Phase2LabCore } from './migrations/003_phase2_lab_core.js';
import { migration004Phase3HrEquipInvImport } from './migrations/004_phase3_hr_equip_inv_import.js';
import { migration005Phase4CorrArchiveOpsSafety } from './migrations/005_phase4_corr_archive_ops_safety.js';
import { migration006Phase5BackupReporting } from './migrations/006_phase5_backup_reporting.js';
const MIGRATIONS = [
    migration001InitialSchema,
    migration002SeedCoreTaxonomy,
    migration003Phase2LabCore,
    migration004Phase3HrEquipInvImport,
    migration005Phase4CorrArchiveOpsSafety,
    migration006Phase5BackupReporting,
];
export function runMigrations(db, logger) {
    db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
    const appliedRows = db
        .prepare(`SELECT version FROM schema_migrations ORDER BY version ASC`)
        .all();
    const appliedSet = new Set(appliedRows.map((row) => row.version));
    let newlyApplied = 0;
    for (const migration of MIGRATIONS) {
        if (appliedSet.has(migration.version)) {
            continue;
        }
        const executeMigration = db.transaction(() => {
            migration.up(db);
            db.prepare(`INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)`).run(migration.version, migration.name, new Date().toISOString());
        });
        try {
            executeMigration();
            newlyApplied += 1;
            logger?.info('db.migrator', `Applied migration ${migration.name}`);
        }
        catch (error) {
            logger?.error('db.migrator', `Failed migration ${migration.name}`, error);
            throw error;
        }
    }
    return newlyApplied;
}
export function getAppliedMigrationsCount(db) {
    const row = db
        .prepare(`SELECT COUNT(*) as total FROM schema_migrations`)
        .get();
    return row.total;
}
