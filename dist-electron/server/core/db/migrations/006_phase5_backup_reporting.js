export const migration006Phase5BackupReporting = {
    version: 6,
    name: '006_phase5_backup_reporting',
    up(db) {
        const now = new Date().toISOString();
        db.exec(`
      CREATE TABLE IF NOT EXISTS backup_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        filename TEXT NOT NULL,
        archive_path TEXT NOT NULL,
        backup_type TEXT NOT NULL CHECK (backup_type IN ('manual', 'auto')),
        size_bytes INTEGER NOT NULL DEFAULT 0,
        db_sha256 TEXT NOT NULL DEFAULT '',
        manifest_sha256 TEXT NOT NULL DEFAULT '',
        files_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed', 'verified', 'restored')),
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_backup_history_created ON backup_history(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_backup_history_type ON backup_history(backup_type);
    `);
        const insertSetting = db.prepare(`
      INSERT OR IGNORE INTO system_settings (key, value, updated_at, updated_by)
      VALUES (?, ?, ?, NULL)
    `);
        const defaultSettings = [
            ['company_name', 'شركة نفط البصرة / قطاع النفط والغاز العراقي'],
            ['authority_name', 'هيئة المختبرات والسيطرة النوعية'],
            ['backup_auto_enabled', '0'],
            ['backup_interval_hours', '24'],
            ['backup_target_dir', ''],
            ['backup_retention_count', '10'],
            ['last_auto_backup_at', ''],
        ];
        for (const [key, value] of defaultSettings) {
            insertSetting.run(key, value, now);
        }
        const insertPerm = db.prepare(`
      INSERT OR IGNORE INTO permissions (code, module_ar, action_ar, description_ar)
      VALUES (?, ?, ?, ?)
    `);
        const phase5Permissions = [
            [
                'reports_export.view',
                'التقارير والطباعة والتصدير',
                'عرض',
                'معاينة وطباعة التقارير الرسمية الموحدة',
            ],
            [
                'reports_export.export',
                'التقارير والطباعة والتصدير',
                'تصدير',
                'إنشاء ملفات PDF الرسمية وتصدير جداول Excel',
            ],
            [
                'backup.view',
                'النسخ الاحتياطي والاستعادة',
                'عرض',
                'عرض سجل النسخ الاحتياطية وفحص سلامتها',
            ],
            [
                'backup.manage',
                'النسخ الاحتياطي والاستعادة',
                'إدارة',
                'إنشاء نسخ احتياطية وضبط الجدولة واستعادة البيانات',
            ],
        ];
        for (const perm of phase5Permissions) {
            insertPerm.run(...perm);
        }
        const roleRows = db
            .prepare(`SELECT id, code FROM roles`)
            .all();
        const roleMap = new Map(roleRows.map((r) => [r.code, r.id]));
        const permRows = db
            .prepare(`SELECT id, code FROM permissions`)
            .all();
        const permMap = new Map(permRows.map((p) => [p.code, p.id]));
        const grantRolePerm = db.prepare(`
      INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)
    `);
        const managerId = roleMap.get('manager');
        const engineerId = roleMap.get('engineer');
        const viewerId = roleMap.get('viewer');
        for (const [code] of phase5Permissions) {
            const pid = permMap.get(code);
            if (!pid)
                continue;
            if (managerId)
                grantRolePerm.run(managerId, pid);
            if (engineerId && code.startsWith('reports_export.')) {
                grantRolePerm.run(engineerId, pid);
            }
            if (viewerId && code === 'reports_export.view') {
                grantRolePerm.run(viewerId, pid);
            }
        }
    },
};
