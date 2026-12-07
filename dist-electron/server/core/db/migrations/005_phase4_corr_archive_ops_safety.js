export const migration005Phase4CorrArchiveOpsSafety = {
    version: 5,
    name: '005_phase4_corr_archive_ops_safety',
    up(db) {
        const now = new Date().toISOString();
        // 0. Expand lookup_values CHECK constraint to include operation_types
        db.exec(`
      CREATE TABLE lookup_values_v5 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL CHECK (
          category IN (
            'leave_types',
            'reservoir_formations',
            'document_types',
            'field_names',
            'sample_statuses',
            'sample_types',
            'employee_doc_types',
            'inventory_categories',
            'departments',
            'operation_types'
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

      INSERT INTO lookup_values_v5 (
        id, category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at
      )
      SELECT
        id, category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at
      FROM lookup_values;

      DROP TABLE lookup_values;
      ALTER TABLE lookup_values_v5 RENAME TO lookup_values;
      CREATE INDEX IF NOT EXISTS idx_lookup_category_deleted ON lookup_values(category, deleted_at);
    `);
        db.exec(`
      CREATE TABLE IF NOT EXISTS reports_archive (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        reference_number TEXT NOT NULL UNIQUE,
        report_category TEXT NOT NULL CHECK (report_category IN ('comprehensive', 'special')),
        report_date TEXT NOT NULL,
        entity_section TEXT NOT NULL DEFAULT '',
        author TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT '',
        keywords TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        linked_sample_id INTEGER REFERENCES samples(id) ON DELETE SET NULL,
        linked_well_id INTEGER REFERENCES wells(id) ON DELETE SET NULL,
        linked_employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_reports_archive_deleted ON reports_archive(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_reports_archive_category ON reports_archive(report_category);
      CREATE INDEX IF NOT EXISTS idx_reports_archive_date ON reports_archive(report_date);

      CREATE TABLE IF NOT EXISTS report_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        report_id INTEGER NOT NULL REFERENCES reports_archive(id) ON DELETE CASCADE,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        uploaded_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_report_attachments_report ON report_attachments(report_id);

      CREATE TABLE IF NOT EXISTS correspondence (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reference_number TEXT NOT NULL UNIQUE,
        corr_date TEXT NOT NULL,
        corr_type TEXT NOT NULL CHECK (corr_type IN ('incoming', 'outgoing', 'internal_memo', 'official_letter')),
        subject TEXT NOT NULL,
        sender TEXT NOT NULL,
        receiver TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent', 'confidential')),
        responsible_section TEXT NOT NULL DEFAULT '',
        follow_up_status TEXT NOT NULL DEFAULT 'open' CHECK (follow_up_status IN ('open', 'in_progress', 'pending_reply', 'closed')),
        due_date TEXT,
        notes TEXT NOT NULL DEFAULT '',
        linked_employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        linked_equipment_id INTEGER REFERENCES equipment(id) ON DELETE SET NULL,
        linked_report_id INTEGER REFERENCES reports_archive(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_correspondence_deleted ON correspondence(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_correspondence_status ON correspondence(follow_up_status);
      CREATE INDEX IF NOT EXISTS idx_correspondence_due_date ON correspondence(due_date);

      CREATE TABLE IF NOT EXISTS correspondence_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        correspondence_id INTEGER NOT NULL REFERENCES correspondence(id) ON DELETE CASCADE,
        action_title TEXT NOT NULL,
        status_snapshot TEXT NOT NULL CHECK (status_snapshot IN ('open', 'in_progress', 'pending_reply', 'closed')),
        action_by TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        action_at TEXT NOT NULL,
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_corr_logs_corr ON correspondence_logs(correspondence_id);

      CREATE TABLE IF NOT EXISTS correspondence_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        correspondence_id INTEGER NOT NULL REFERENCES correspondence(id) ON DELETE CASCADE,
        source_kind TEXT NOT NULL DEFAULT 'upload' CHECK (source_kind IN ('upload', 'wia_scan')),
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        uploaded_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_corr_attachments_corr ON correspondence_attachments(correspondence_id);

      CREATE TABLE IF NOT EXISTS daily_operations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operation_date TEXT NOT NULL,
        operation_type_code TEXT NOT NULL,
        operation_type_label TEXT NOT NULL,
        work_description TEXT NOT NULL,
        responsible_employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        responsible_employee_name TEXT NOT NULL DEFAULT '',
        section TEXT NOT NULL DEFAULT '',
        execution_time TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'in_progress', 'pending', 'cancelled')),
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_daily_operations_deleted ON daily_operations(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_daily_operations_date ON daily_operations(operation_date);

      CREATE TABLE IF NOT EXISTS daily_operation_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operation_id INTEGER NOT NULL REFERENCES daily_operations(id) ON DELETE CASCADE,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        uploaded_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_daily_op_att_op ON daily_operation_attachments(operation_id);

      CREATE TABLE IF NOT EXISTS meetings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        meeting_datetime TEXT NOT NULL,
        location TEXT NOT NULL DEFAULT '',
        organizer TEXT NOT NULL DEFAULT '',
        participants TEXT NOT NULL DEFAULT '',
        agenda TEXT NOT NULL DEFAULT '',
        minutes TEXT NOT NULL DEFAULT '',
        decisions TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_meetings_deleted ON meetings(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_meetings_dt ON meetings(meeting_datetime);

      CREATE TABLE IF NOT EXISTS meeting_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        uploaded_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_meeting_att_meeting ON meeting_attachments(meeting_id);

      CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        assigned_to_type TEXT NOT NULL DEFAULT 'employee' CHECK (assigned_to_type IN ('employee', 'group')),
        assigned_employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        assigned_group_name TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
        start_date TEXT NOT NULL DEFAULT '',
        due_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
        progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_deleted ON tasks(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);

      CREATE TABLE IF NOT EXISTS safety_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        record_type TEXT NOT NULL CHECK (record_type IN ('incident', 'inspection', 'procedure', 'drill')),
        severity TEXT NOT NULL DEFAULT 'low' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
        record_date TEXT NOT NULL,
        location TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL,
        responsible_person TEXT NOT NULL DEFAULT '',
        corrective_actions TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'closed')),
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_safety_deleted ON safety_records(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_safety_status ON safety_records(status);

      CREATE TABLE IF NOT EXISTS safety_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        safety_record_id INTEGER NOT NULL REFERENCES safety_records(id) ON DELETE CASCADE,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        uploaded_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_safety_att_rec ON safety_attachments(safety_record_id);
    `);
        const insertPerm = db.prepare(`
      INSERT OR IGNORE INTO permissions (code, module_ar, action_ar, description_ar)
      VALUES (?, ?, ?, ?)
    `);
        const newPermissions = [
            ['correspondence.view', 'المراسلات والمسح الضوئي', 'عرض', 'عرض الكتب الرسمية والمراسلات وسجل المتابعة'],
            ['correspondence.create', 'المراسلات والمسح الضوئي', 'إضافة', 'تسجيل المراسلات ومسح الوثائق ضوئياً'],
            ['correspondence.update', 'المراسلات والمسح الضوئي', 'تعديل', 'تحديث حالة المتابعة وإضافة إجراءات'],
            ['correspondence.delete', 'المراسلات والمسح الضوئي', 'حذف', 'نقل المراسلات إلى سلة المحذوفات'],
            ['reports_archive.view', 'أرشيف التقارير', 'عرض', 'استعراض ومعاينة أرشيف التقارير الفنية'],
            ['reports_archive.create', 'أرشيف التقارير', 'إضافة', 'أرشفة التقارير المتكاملة والخاصة'],
            ['reports_archive.update', 'أرشيف التقارير', 'تعديل', 'تحديث بيانات ومرفقات التقارير المؤرشفة'],
            ['reports_archive.delete', 'أرشيف التقارير', 'حذف', 'نقل التقارير المؤرشفة لسلة المحذوفات'],
            ['operations.view', 'العمليات اليومية', 'عرض', 'عرض سجل العمليات والأنشطة اليومية'],
            ['operations.create', 'العمليات اليومية', 'إضافة', 'تسجيل نشاط أو عملية مختبرية يومية'],
            ['operations.update', 'العمليات اليومية', 'تعديل', 'تحديث تفاصيل العملية اليومية'],
            ['operations.delete', 'العمليات اليومية', 'حذف', 'نقل سجل العملية اليومية لسلة المحذوفات'],
            ['meetings_tasks.view', 'الاجتماعات والمهام', 'عرض', 'عرض جدول الاجتماعات والمحاضر والمهام'],
            ['meetings_tasks.create', 'الاجتماعات والمهام', 'إضافة', 'توثيق اجتماع جديد أو إسناد مهمة'],
            ['meetings_tasks.update', 'الاجتماعات والمهام', 'تعديل', 'تحديث محاضر الاجتماعات ونسبة إنجاز المهام'],
            ['meetings_tasks.delete', 'الاجتماعات والمهام', 'حذف', 'نقل الاجتماعات أو المهام لسلة المحذوفات'],
            ['safety.view', 'سجلات السلامة', 'عرض', 'عرض حوادث وفحوصات وإجراءات السلامة'],
            ['safety.create', 'سجلات السلامة', 'إضافة', 'تسجيل حادثة أو فحص سلامة مختبرية'],
            ['safety.update', 'سجلات السلامة', 'تعديل', 'تحديث الإجراءات التصحيحية وحالة السلامة'],
            ['safety.delete', 'سجلات السلامة', 'حذف', 'نقل سجل السلامة لسلة المحذوفات'],
        ];
        for (const p of newPermissions) {
            insertPerm.run(...p);
        }
        const roleRows = db.prepare(`SELECT id, code FROM roles`).all();
        const roleMap = new Map(roleRows.map((r) => [r.code, r.id]));
        const permRows = db.prepare(`SELECT id, code FROM permissions`).all();
        const permMap = new Map(permRows.map((p) => [p.code, p.id]));
        const grantRolePerm = db.prepare(`
      INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)
    `);
        const managerId = roleMap.get('manager');
        const engineerId = roleMap.get('engineer');
        const viewerId = roleMap.get('viewer');
        for (const [code] of newPermissions) {
            const pid = permMap.get(code);
            if (!pid)
                continue;
            if (managerId)
                grantRolePerm.run(managerId, pid);
            if (engineerId && !code.endsWith('.delete')) {
                grantRolePerm.run(engineerId, pid);
            }
            if (viewerId && code.endsWith('.view')) {
                grantRolePerm.run(viewerId, pid);
            }
        }
        const insertLookup = db.prepare(`
      INSERT OR IGNORE INTO lookup_values (
        category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, NULL)
    `);
        const operationTypes = [
            ['PVT_ANALYSIS', 'إجراء تحليل مخبري (PVT)', 'PVT Laboratory Analysis', 1],
            ['SAMPLE_RECEIPT', 'استلام وفحص عينات', 'Sample Receipt & QC', 2],
            ['CALIBRATION', 'معايرة وصيانة أجهزة', 'Equipment Calibration & Maintenance', 3],
            ['REPORTING', 'إعداد ومراجعة التقارير الفنية', 'Technical Reporting', 4],
            ['FIELD_SAMPLING', 'مهمة أخذ عينات حقلية', 'Field Sampling Mission', 5],
            ['SAFETY_INSPECTION', 'فحص سلامة وتدقيق جودة', 'Safety & QC Inspection', 6],
            ['ADMIN_COORDINATION', 'متابعة إدارية ومراسلات', 'Administrative Coordination', 7],
        ];
        for (const [code, labelAr, labelEn, order] of operationTypes) {
            insertLookup.run('operation_types', code, labelAr, labelEn, order, now, now);
        }
    },
};
