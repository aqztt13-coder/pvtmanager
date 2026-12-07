export const migration003Phase2LabCore = {
    version: 3,
    name: '003_phase2_lab_core',
    up(db) {
        const now = new Date().toISOString();
        // 1. Expand lookup_values CHECK constraint to support 'sample_types'
        db.exec(`
      CREATE TABLE lookup_values_v3 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL CHECK (
          category IN (
            'leave_types',
            'reservoir_formations',
            'document_types',
            'field_names',
            'sample_statuses',
            'sample_types'
          )
        ),
        code TEXT NOT NULL,
        label_ar TEXT NOT NULL,
        label_en TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        UNIQUE (category, code)
      );

      INSERT INTO lookup_values_v3 (
        id, category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at
      )
      SELECT
        id, category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at
      FROM lookup_values;

      DROP TABLE lookup_values;
      ALTER TABLE lookup_values_v3 RENAME TO lookup_values;
      CREATE INDEX IF NOT EXISTS idx_lookup_category_deleted ON lookup_values(category, deleted_at);
    `);
        // 2. Seed mandatory sample types taxonomy (empty operational tables still start clean)
        const sampleTypes = [
            ['BOTTOM_HOLE', 'عينات قاع البئر', 'Bottom Hole Samples', 1],
            ['SEPARATOR', 'عينات الفواصل', 'Separator Samples', 2],
            ['SHIPPING_BOTTLE', 'أسطوانات الشحن', 'Shipping Bottles', 3],
            ['OIL_SAMPLE', 'عينات النفط', 'Oil Samples', 4],
            ['GAS_SAMPLE', 'عينات الغاز', 'Gas Samples', 5],
        ];
        const insertLookup = db.prepare(`
      INSERT OR IGNORE INTO lookup_values (
        category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at
      ) VALUES ('sample_types', ?, ?, ?, ?, 1, ?, ?, NULL)
    `);
        for (const [code, labelAr, labelEn, order] of sampleTypes) {
            insertLookup.run(code, labelAr, labelEn, order, now, now);
        }
        // 3. Seed Phase 2 laboratory permissions and assign to roles
        const phase2Permissions = [
            ['fields.view', 'الحقول والآبار', 'عرض الحقول', 'استعراض سجل الحقول النفطية والغازية وتفاصيلها'],
            ['fields.create', 'الحقول والآبار', 'إضافة حقل', 'إنشاء سجلات حقول جديدة'],
            ['fields.update', 'الحقول والآبار', 'تعديل حقل', 'تعديل بيانات الحقول المسجلة'],
            ['fields.delete', 'الحقول والآبار', 'حذف حقل', 'نقل الحقل إلى سلة المحذوفات'],
            ['wells.view', 'الحقول والآبار', 'عرض الآبار', 'استعراض سجل الآبار وربطها بالحقول'],
            ['wells.create', 'الحقول والآبار', 'إضافة بئر', 'إنشاء سجلات آبار جديدة'],
            ['wells.update', 'الحقول والآبار', 'تعديل بئر', 'تعديل بيانات الآبار وتصنيفاتها'],
            ['wells.delete', 'الحقول والآبار', 'حذف بئر', 'نقل البئر إلى سلة المحذوفات'],
            ['cylinders.view', 'أسطوانات الفحص', 'عرض', 'استعراض سجل أسطوانات أخذ العينات والشحن ومواعيد الفحص الهيدروستاتيكي'],
            ['cylinders.create', 'أسطوانات الفحص', 'إضافة', 'تسجيل أسطوانات أخذ عينات وشحن جديدة'],
            ['cylinders.update', 'أسطوانات الفحص', 'تعديل', 'تحديث بيانات الأسطوانات وتواريخ الفحص الهيدروستاتيكي'],
            ['cylinders.delete', 'أسطوانات الفحص', 'حذف ناعم', 'نقل الأسطوانات إلى سلة المحذوفات'],
            ['samples.view', 'العينات النفطية والغازية', 'عرض', 'استعراض العينات وسجل الحيازة ورموز QR'],
            ['samples.create', 'العينات النفطية والغازية', 'إضافة', 'تسجيل عينات نفطية وغازية جديدة وتوليد QR'],
            ['samples.update', 'العينات النفطية والغازية', 'تعديل', 'تعديل بيانات العينات وإدارة مرفقاتها'],
            ['samples.delete', 'العينات النفطية والغازية', 'حذف ناعم', 'نقل العينات إلى سلة المحذوفات'],
            ['samples.custody', 'العينات النفطية والغازية', 'توثيق سلسلة الحيازة', 'تسجيل حركات استلام ونقل وتسليم العينات'],
            ['samples.qc', 'العينات النفطية والغازية', 'فحص الصلاحية والتمثيل', 'اعتماد أو رفض فحص جودة وتمثيل العينة قبل التحليل'],
            ['pvt.view', 'تحاليل المختبر (PVT)', 'عرض', 'استعراض تحاليل PVT ونتائجها ومقارنتها وطباعتها'],
            ['pvt.create', 'تحاليل المختبر (PVT)', 'إضافة', 'إدخال تحاليل PVT وجداول المراحل المختبرية'],
            ['pvt.update', 'تحاليل المختبر (PVT)', 'تعديل', 'تحديث نتائج تحاليل PVT ومرفقاتها'],
            ['pvt.delete', 'تحاليل المختبر (PVT)', 'حذف ناعم', 'نقل تحاليل PVT إلى سلة المحذوفات'],
        ];
        const insertPerm = db.prepare(`
      INSERT OR IGNORE INTO permissions (code, module_ar, action_ar, description_ar)
      VALUES (?, ?, ?, ?)
    `);
        for (const perm of phase2Permissions) {
            insertPerm.run(...perm);
        }
        const roleRows = db.prepare(`SELECT id, code FROM roles`).all();
        const permRows = db.prepare(`SELECT id, code FROM permissions`).all();
        const roleMap = new Map(roleRows.map((r) => [r.code, r.id]));
        const permMap = new Map(permRows.map((p) => [p.code, p.id]));
        const insertRolePerm = db.prepare(`
      INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)
    `);
        const managerId = roleMap.get('manager');
        if (managerId) {
            for (const [code] of phase2Permissions) {
                const pid = permMap.get(code);
                if (pid)
                    insertRolePerm.run(managerId, pid);
            }
        }
        const engineerId = roleMap.get('engineer');
        if (engineerId) {
            const engineerPhase2 = [
                'fields.view',
                'fields.create',
                'fields.update',
                'wells.view',
                'wells.create',
                'wells.update',
                'cylinders.view',
                'cylinders.create',
                'cylinders.update',
                'samples.view',
                'samples.create',
                'samples.update',
                'samples.custody',
                'samples.qc',
                'pvt.view',
                'pvt.create',
                'pvt.update',
            ];
            for (const code of engineerPhase2) {
                const pid = permMap.get(code);
                if (pid)
                    insertRolePerm.run(engineerId, pid);
            }
        }
        const viewerId = roleMap.get('viewer');
        if (viewerId) {
            const viewerPhase2 = [
                'fields.view',
                'wells.view',
                'cylinders.view',
                'samples.view',
                'pvt.view',
            ];
            for (const code of viewerPhase2) {
                const pid = permMap.get(code);
                if (pid)
                    insertRolePerm.run(viewerId, pid);
            }
        }
        // 4. Phase 2 system settings defaults (LAN PDF Access & Hydro-test alert window)
        const insertSetting = db.prepare(`
      INSERT OR IGNORE INTO system_settings (key, value, updated_at, updated_by)
      VALUES (?, ?, ?, NULL)
    `);
        insertSetting.run('lan_server_enabled', '0', now);
        insertSetting.run('lan_server_port', '4872', now);
        insertSetting.run('lan_shared_folder_url', '', now);
        insertSetting.run('hydro_alert_days', '30', now);
        // 5. Phase 2 operational tables (100% empty on creation — zero mock data)
        db.exec(`
      CREATE TABLE IF NOT EXISTS fields (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        location TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS wells (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        field_id INTEGER NOT NULL,
        well_name TEXT NOT NULL,
        well_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        well_type TEXT NOT NULL DEFAULT '',
        formation TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT '',
        additional_info TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE RESTRICT,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS cylinders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cylinder_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        serial_number TEXT NOT NULL DEFAULT '',
        cylinder_type TEXT NOT NULL DEFAULT 'bottom_hole' CHECK (
          cylinder_type IN ('bottom_hole', 'shipping', 'separator', 'general')
        ),
        capacity_value REAL NULL,
        capacity_unit TEXT NOT NULL DEFAULT 'cc' CHECK (capacity_unit IN ('cc', 'bbl')),
        working_pressure REAL NULL,
        working_pressure_unit TEXT NOT NULL DEFAULT 'psi' CHECK (working_pressure_unit IN ('psi', 'bar')),
        last_hydro_test_date TEXT NULL,
        hydro_test_expiry_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'available' CHECK (
          status IN ('available', 'in_use', 'maintenance', 'retired')
        ),
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS samples (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sample_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
        sample_type_code TEXT NOT NULL,
        sample_type_label TEXT NOT NULL,
        field_id INTEGER NOT NULL,
        well_id INTEGER NOT NULL,
        formation TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT '',
        sampling_date TEXT NOT NULL DEFAULT '',
        receipt_date TEXT NOT NULL DEFAULT '',
        sample_pressure REAL NULL,
        sample_pressure_unit TEXT NOT NULL DEFAULT 'psi' CHECK (sample_pressure_unit IN ('psi', 'bar')),
        sample_temperature REAL NULL,
        sample_temperature_unit TEXT NOT NULL DEFAULT 'F' CHECK (sample_temperature_unit IN ('F', 'C')),
        opening_pressure REAL NULL,
        opening_pressure_unit TEXT NOT NULL DEFAULT 'psi' CHECK (opening_pressure_unit IN ('psi', 'bar')),
        saturation_pressure REAL NULL,
        saturation_pressure_unit TEXT NOT NULL DEFAULT 'psi' CHECK (saturation_pressure_unit IN ('psi', 'bar')),
        volume REAL NULL,
        volume_unit TEXT NOT NULL DEFAULT 'cc' CHECK (volume_unit IN ('cc', 'bbl')),
        choke_size TEXT NOT NULL DEFAULT '',
        cylinder_id INTEGER NULL,
        cylinder_number TEXT NOT NULL DEFAULT '',
        receiver_name TEXT NOT NULL DEFAULT '',
        status_code TEXT NOT NULL DEFAULT 'RECEIVED',
        notes TEXT NOT NULL DEFAULT '',
        qc_status TEXT NOT NULL DEFAULT 'pending' CHECK (qc_status IN ('pending', 'passed', 'failed')),
        qc_leak_check TEXT NOT NULL DEFAULT 'pending' CHECK (qc_leak_check IN ('pending', 'passed', 'failed')),
        qc_pressure_check TEXT NOT NULL DEFAULT 'pending' CHECK (qc_pressure_check IN ('pending', 'passed', 'failed')),
        qc_checked_by TEXT NOT NULL DEFAULT '',
        qc_checked_at TEXT NULL,
        qc_notes TEXT NOT NULL DEFAULT '',
        qr_enabled INTEGER NOT NULL DEFAULT 0,
        qr_payload_json TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE RESTRICT,
        FOREIGN KEY (well_id) REFERENCES wells(id) ON DELETE RESTRICT,
        FOREIGN KEY (cylinder_id) REFERENCES cylinders(id) ON DELETE SET NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS sample_custody_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sample_id INTEGER NOT NULL,
        stage TEXT NOT NULL CHECK (
          stage IN ('received', 'moved_to_lab', 'transferred', 'returned_to_field', 'disposed')
        ),
        from_location TEXT NOT NULL DEFAULT '',
        to_location TEXT NOT NULL DEFAULT '',
        responsible_person TEXT NOT NULL,
        transfer_timestamp TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (sample_id) REFERENCES samples(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS pvt_analyses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        analysis_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
        sample_id INTEGER NOT NULL,
        field_id INTEGER NOT NULL,
        well_id INTEGER NOT NULL,
        analysis_type TEXT NOT NULL CHECK (analysis_type IN ('CME', 'DLE', 'CCE', 'CVD', 'CMD')),
        test_date TEXT NOT NULL,
        reservoir_temperature REAL NULL,
        reservoir_temperature_unit TEXT NOT NULL DEFAULT 'F' CHECK (reservoir_temperature_unit IN ('F', 'C')),
        initial_pressure REAL NULL,
        initial_pressure_unit TEXT NOT NULL DEFAULT 'psi' CHECK (initial_pressure_unit IN ('psi', 'bar')),
        saturation_pressure REAL NULL,
        saturation_pressure_unit TEXT NOT NULL DEFAULT 'psi' CHECK (saturation_pressure_unit IN ('psi', 'bar')),
        sample_volume REAL NULL,
        sample_volume_unit TEXT NOT NULL DEFAULT 'cc' CHECK (sample_volume_unit IN ('cc', 'bbl')),
        density REAL NULL,
        density_unit TEXT NOT NULL DEFAULT 'g/cc' CHECK (density_unit IN ('g/cc', 'kg/m3')),
        api_gravity REAL NULL,
        measurements_json TEXT NOT NULL DEFAULT '[]',
        tester_name TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (sample_id) REFERENCES samples(id) ON DELETE RESTRICT,
        FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE RESTRICT,
        FOREIGN KEY (well_id) REFERENCES wells(id) ON DELETE RESTRICT,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS lab_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL CHECK (entity_type IN ('sample', 'pvt_analysis')),
        entity_id INTEGER NOT NULL,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by INTEGER NULL,
        uploaded_at TEXT NOT NULL,
        FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_fields_deleted ON fields(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_wells_field_deleted ON wells(field_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_cylinders_expiry_deleted ON cylinders(hydro_test_expiry_date, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_samples_well_deleted ON samples(well_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_samples_field_deleted ON samples(field_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_samples_type_deleted ON samples(sample_type_code, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_custody_sample ON sample_custody_logs(sample_id, transfer_timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_pvt_sample_deleted ON pvt_analyses(sample_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_pvt_well_deleted ON pvt_analyses(well_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_lab_attachments_entity ON lab_attachments(entity_type, entity_id);
    `);
    },
};
