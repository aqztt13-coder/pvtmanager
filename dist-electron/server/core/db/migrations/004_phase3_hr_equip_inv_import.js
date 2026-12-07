export const migration004Phase3HrEquipInvImport = {
    version: 4,
    name: '004_phase3_hr_equip_inv_import',
    up(db) {
        const now = new Date().toISOString();
        // 1. Expand lookup_values CHECK constraint to support Phase 3 categories
        db.exec(`
      CREATE TABLE lookup_values_v4 (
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
            'departments'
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

      INSERT INTO lookup_values_v4 (
        id, category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at
      )
      SELECT
        id, category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at
      FROM lookup_values;

      DROP TABLE lookup_values;
      ALTER TABLE lookup_values_v4 RENAME TO lookup_values;
      CREATE INDEX IF NOT EXISTS idx_lookup_category_deleted ON lookup_values(category, deleted_at);
    `);
        // 2. Seed Phase 3 reference taxonomy (zero mock operational records)
        const phase3Lookups = [
            // Employee digital document types
            ['employee_doc_types', 'NATIONAL_ID', 'البطاقة الوطنية الموحدة', 'National ID Card', 1],
            ['employee_doc_types', 'JOB_ORDER', 'أمر التعيين والمباشرة', 'Appointment & Onboarding Order', 2],
            ['employee_doc_types', 'GRADUATION_CERT', 'وثيقة التخرج / المؤهل العلمي', 'Academic Qualification Certificate', 3],
            ['employee_doc_types', 'MEDICAL_FIT', 'الفحص الطبي والسلامة المهنية', 'Medical & HSE Fitness Certificate', 4],
            ['employee_doc_types', 'TRAINING_CERT', 'شهادة دورة تدريبية', 'Training Course Certificate', 5],
            ['employee_doc_types', 'DISPATCH_ORDER', 'أمر إيفاد رسمي', 'Official Dispatch Order', 6],
            ['employee_doc_types', 'PROMOTION_ORDER', 'أمر علاوة / ترفيع', 'Promotion / Increment Order', 7],
            ['employee_doc_types', 'PASSPORT', 'جواز السفر', 'Passport', 8],
            ['employee_doc_types', 'CLEARANCE_CERT', 'براءة ذمة / شهادة خدمة', 'Service & Clearance Certificate', 9],
            // Inventory categories
            ['inventory_categories', 'CHEMICALS', 'مواد كيميائية ومذيبات', 'Chemicals & Solvents', 1],
            ['inventory_categories', 'GASES', 'غازات معايرة وتشغيل', 'Calibration & Carrier Gases', 2],
            ['inventory_categories', 'GLASSWARE', 'زجاجيات وأدوات قياس', 'Lab Glassware & Instruments', 3],
            ['inventory_categories', 'SPARE_PARTS', 'قطع غيار أجهزة PVT', 'Equipment Spare Parts', 4],
            ['inventory_categories', 'CONSUMABLES', 'مستلزمات استهلاكية عامة', 'General Lab Consumables', 5],
            // Departments / Divisions
            ['departments', 'PVT_LAB', 'مختبر الموائع المكمنية (PVT)', 'PVT Laboratory', 1],
            ['departments', 'SAMPLING_TEAM', 'فريق أخذ العينات الحقلية', 'Field Sampling Team', 2],
            ['departments', 'QUALITY_CONTROL', 'وحدة السيطرة النوعية', 'Quality Control Unit', 3],
            ['departments', 'MAINTENANCE_UNIT', 'وحدة الصيانة والمعايرة', 'Maintenance & Calibration Unit', 4],
            ['departments', 'ADMIN_HR', 'الشؤون الإدارية والأفراد', 'Administration & HR', 5],
        ];
        const insertLookup = db.prepare(`
      INSERT OR IGNORE INTO lookup_values (
        category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, NULL)
    `);
        for (const [category, code, labelAr, labelEn, order] of phase3Lookups) {
            insertLookup.run(category, code, labelAr, labelEn, order, now, now);
        }
        // Required document types configuration table (tracks mandatory docs per employee)
        db.exec(`
      CREATE TABLE IF NOT EXISTS employee_doc_requirements (
        doc_type_code TEXT PRIMARY KEY,
        is_required INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );
    `);
        const insertReq = db.prepare(`
      INSERT OR IGNORE INTO employee_doc_requirements (doc_type_code, is_required, updated_at)
      VALUES (?, ?, ?)
    `);
        insertReq.run('NATIONAL_ID', 1, now);
        insertReq.run('JOB_ORDER', 1, now);
        insertReq.run('GRADUATION_CERT', 1, now);
        insertReq.run('MEDICAL_FIT', 1, now);
        insertReq.run('TRAINING_CERT', 0, now);
        insertReq.run('DISPATCH_ORDER', 0, now);
        insertReq.run('PROMOTION_ORDER', 0, now);
        insertReq.run('PASSPORT', 0, now);
        insertReq.run('CLEARANCE_CERT', 0, now);
        // 3. Seed Phase 3 permissions and assign to roles
        const phase3Permissions = [
            ['employees.view', 'شؤون الموظفين', 'عرض', 'استعراض سجل الموظفين والدوام والإجازات والدورات والعطل'],
            ['employees.create', 'شؤون الموظفين', 'إضافة', 'تسجيل موظفين جدد وإدخال حركات الدوام والإجازات والدورات'],
            ['employees.update', 'شؤون الموظفين', 'تعديل', 'تعديل بيانات الموظفين والتنقلات وتحديث حالة الإجازات'],
            ['employees.delete', 'شؤون الموظفين', 'حذف ناعم', 'نقل سجلات الموظفين والعطل إلى سلة المحذوفات'],
            ['employees.reports', 'شؤون الموظفين', 'تقارير وطباعة', 'طباعة وتصدير تقارير الموظفين والإجازات والدورات'],
            ['employee_files.manage_permissions', 'الملف الرقمي للموظف', 'إدارة الصلاحيات ثنائية الأبعاد', 'تحديد صلاحيات الإجراءات ونطاق الموظفين وأنواع الوثائق لكل مستخدم'],
            ['equipment.view', 'الأجهزة والصيانة', 'عرض', 'استعراض سجل الأجهزة المختبرية وبطاقات التعريف وسجل الصيانة'],
            ['equipment.create', 'الأجهزة والصيانة', 'إضافة', 'تسجيل أجهزة مختبرية جديدة'],
            ['equipment.update', 'الأجهزة والصيانة', 'تعديل', 'تعديل بيانات الأجهزة ورفع مرفقاتها'],
            ['equipment.delete', 'الأجهزة والصيانة', 'حذف ناعم', 'نقل الأجهزة إلى سلة المحذوفات'],
            ['equipment.maintenance', 'الأجهزة والصيانة', 'الصيانة والمعايرة والأعطال', 'توثيق الصيانة الدورية والمعايرة والمناقلات والأعطال وقطع الغيار'],
            ['inventory.view', 'المخزون والمستلزمات', 'عرض', 'استعراض أصناف المخزون وحركات الإدخال والصرف وصحائف السلامة SDS'],
            ['inventory.create', 'المخزون والمستلزمات', 'إضافة', 'إضافة أصناف مخزنية ومواد كيميائية جديدة'],
            ['inventory.update', 'المخزون والمستلزمات', 'تعديل', 'تعديل بيانات الأصناف وتصنيف المخاطر وصحائف SDS'],
            ['inventory.delete', 'المخزون والمستلزمات', 'حذف ناعم', 'نقل أصناف المخزون إلى سلة المحذوفات'],
            ['inventory.transactions', 'المخزون والمستلزمات', 'حركات الإدخال والصرف', 'تنفيذ حركات إدخال وصرف وإرجاع المواد المخزنية'],
            ['bulk_import.execute', 'الاستيراد الجماعي (Excel)', 'تنفيذ الاستيراد', 'استيراد بيانات الموظفين والحقول والآبار والأجهزة والمخزون من ملفات Excel'],
        ];
        const insertPerm = db.prepare(`
      INSERT OR IGNORE INTO permissions (code, module_ar, action_ar, description_ar)
      VALUES (?, ?, ?, ?)
    `);
        for (const perm of phase3Permissions) {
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
            for (const [code] of phase3Permissions) {
                const pid = permMap.get(code);
                if (pid)
                    insertRolePerm.run(managerId, pid);
            }
        }
        const engineerId = roleMap.get('engineer');
        if (engineerId) {
            const engineerPhase3 = [
                'employees.view',
                'equipment.view',
                'equipment.create',
                'equipment.update',
                'equipment.maintenance',
                'inventory.view',
                'inventory.create',
                'inventory.update',
                'inventory.transactions',
            ];
            for (const code of engineerPhase3) {
                const pid = permMap.get(code);
                if (pid)
                    insertRolePerm.run(engineerId, pid);
            }
        }
        const viewerId = roleMap.get('viewer');
        if (viewerId) {
            const viewerPhase3 = [
                'employees.view',
                'equipment.view',
                'inventory.view',
            ];
            for (const code of viewerPhase3) {
                const pid = permMap.get(code);
                if (pid)
                    insertRolePerm.run(viewerId, pid);
            }
        }
        // 4. Phase 3 Operational Tables (100% empty on creation — zero mock records)
        db.exec(`
      CREATE TABLE IF NOT EXISTS employees (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        full_name TEXT NOT NULL,
        job_title TEXT NOT NULL DEFAULT '',
        department TEXT NOT NULL DEFAULT '',
        specialty TEXT NOT NULL DEFAULT '',
        academic_qualification TEXT NOT NULL DEFAULT '',
        hire_date TEXT NOT NULL DEFAULT '',
        employment_status TEXT NOT NULL DEFAULT 'active' CHECK (
          employment_status IN ('active', 'on_leave', 'seconded', 'retired', 'terminated')
        ),
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        annual_leave_balance REAL NOT NULL DEFAULT 30,
        sick_leave_balance REAL NOT NULL DEFAULT 15,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS employee_transfers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id INTEGER NOT NULL,
        transfer_type TEXT NOT NULL CHECK (
          transfer_type IN ('transfer', 'promotion', 'status_change', 'assignment')
        ),
        from_department TEXT NOT NULL DEFAULT '',
        to_department TEXT NOT NULL DEFAULT '',
        from_job_title TEXT NOT NULL DEFAULT '',
        to_job_title TEXT NOT NULL DEFAULT '',
        previous_status TEXT NOT NULL DEFAULT '',
        new_status TEXT NOT NULL DEFAULT '',
        effective_date TEXT NOT NULL,
        order_number TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS employee_attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id INTEGER NOT NULL,
        attendance_date TEXT NOT NULL,
        status TEXT NOT NULL CHECK (
          status IN ('present', 'absent', 'late', 'excused', 'official_mission')
        ),
        check_in_time TEXT NOT NULL DEFAULT '',
        check_out_time TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        UNIQUE (employee_id, attendance_date),
        FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS employee_leaves (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id INTEGER NOT NULL,
        leave_type_code TEXT NOT NULL,
        leave_type_label TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        duration_days REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'approved' CHECK (
          status IN ('approved', 'pending', 'rejected', 'cancelled')
        ),
        reason TEXT NOT NULL DEFAULT '',
        approved_by_name TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS employee_courses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id INTEGER NOT NULL,
        course_title TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL DEFAULT '',
        duration_hours REAL NOT NULL DEFAULT 0,
        certificate_status TEXT NOT NULL DEFAULT 'completed' CHECK (
          certificate_status IN ('completed', 'in_progress', 'scheduled')
        ),
        grade_or_result TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS official_holidays (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        holiday_date TEXT NOT NULL,
        end_date TEXT NOT NULL DEFAULT '',
        holiday_type TEXT NOT NULL DEFAULT 'national' CHECK (
          holiday_type IN ('national', 'religious', 'sectoral', 'local')
        ),
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS employee_digital_documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id INTEGER NOT NULL,
        doc_type_code TEXT NOT NULL,
        doc_type_label TEXT NOT NULL,
        derived_document_name TEXT NOT NULL,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        issue_date TEXT NOT NULL DEFAULT '',
        expiry_date TEXT NULL,
        notes TEXT NOT NULL DEFAULT '',
        uploaded_by INTEGER NULL,
        uploaded_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
        FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS employee_file_permissions (
        user_id INTEGER PRIMARY KEY,
        can_view INTEGER NOT NULL DEFAULT 0,
        can_add INTEGER NOT NULL DEFAULT 0,
        can_edit INTEGER NOT NULL DEFAULT 0,
        can_delete INTEGER NOT NULL DEFAULT 0,
        can_download INTEGER NOT NULL DEFAULT 0,
        can_print INTEGER NOT NULL DEFAULT 0,
        employee_scope_mode TEXT NOT NULL DEFAULT 'all' CHECK (
          employee_scope_mode IN ('all', 'specific_employees', 'departments')
        ),
        allowed_employee_ids_json TEXT NOT NULL DEFAULT '[]',
        allowed_departments_json TEXT NOT NULL DEFAULT '[]',
        doc_type_scope_mode TEXT NOT NULL DEFAULT 'all' CHECK (
          doc_type_scope_mode IN ('all', 'specific_types')
        ),
        allowed_doc_types_json TEXT NOT NULL DEFAULT '[]',
        updated_by INTEGER NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS equipment (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        asset_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        manufacturer TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        serial_number TEXT NOT NULL DEFAULT '',
        purchase_date TEXT NOT NULL DEFAULT '',
        commissioning_date TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        operational_status TEXT NOT NULL DEFAULT 'operational' CHECK (
          operational_status IN ('operational', 'maintenance', 'calibration_due', 'out_of_service', 'retired')
        ),
        responsible_employee_id INTEGER NULL,
        responsible_name TEXT NOT NULL DEFAULT '',
        responsible_section TEXT NOT NULL DEFAULT '',
        next_maintenance_date TEXT NULL,
        next_calibration_date TEXT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (responsible_employee_id) REFERENCES employees(id) ON DELETE SET NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS equipment_maintenance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        equipment_id INTEGER NOT NULL,
        record_type TEXT NOT NULL CHECK (
          record_type IN ('periodic_maintenance', 'emergency_maintenance', 'calibration')
        ),
        execution_date TEXT NOT NULL,
        next_due_date TEXT NULL,
        executing_party TEXT NOT NULL DEFAULT '',
        responsible_person TEXT NOT NULL DEFAULT '',
        work_description TEXT NOT NULL DEFAULT '',
        inspection_results TEXT NOT NULL DEFAULT '',
        post_service_status TEXT NOT NULL DEFAULT 'operational',
        cost REAL NULL,
        cost_currency TEXT NOT NULL DEFAULT 'IQD',
        notes TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (equipment_id) REFERENCES equipment(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS equipment_transfers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        equipment_id INTEGER NOT NULL,
        from_location TEXT NOT NULL DEFAULT '',
        to_location TEXT NOT NULL,
        transfer_date TEXT NOT NULL,
        responsible_person TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (equipment_id) REFERENCES equipment(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS equipment_faults (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        equipment_id INTEGER NOT NULL,
        fault_date TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'medium' CHECK (
          severity IN ('low', 'medium', 'high', 'critical')
        ),
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        resolution_status TEXT NOT NULL DEFAULT 'open' CHECK (
          resolution_status IN ('open', 'investigating', 'resolved')
        ),
        resolved_date TEXT NULL,
        action_taken TEXT NOT NULL DEFAULT '',
        reported_by TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (equipment_id) REFERENCES equipment(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS equipment_spare_parts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        equipment_id INTEGER NOT NULL,
        part_name TEXT NOT NULL,
        part_number TEXT NOT NULL DEFAULT '',
        quantity REAL NOT NULL DEFAULT 1,
        unit TEXT NOT NULL DEFAULT 'قطعة',
        last_replaced_date TEXT NULL,
        supplier TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (equipment_id) REFERENCES equipment(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS equipment_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        equipment_id INTEGER NOT NULL,
        maintenance_id INTEGER NULL,
        attachment_category TEXT NOT NULL DEFAULT 'other' CHECK (
          attachment_category IN ('manual', 'certificate', 'inspection', 'other')
        ),
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_by INTEGER NULL,
        uploaded_at TEXT NOT NULL,
        FOREIGN KEY (equipment_id) REFERENCES equipment(id) ON DELETE CASCADE,
        FOREIGN KEY (maintenance_id) REFERENCES equipment_maintenance(id) ON DELETE SET NULL,
        FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS inventory_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        category_code TEXT NOT NULL,
        category_label TEXT NOT NULL,
        current_quantity REAL NOT NULL DEFAULT 0,
        unit_of_measure TEXT NOT NULL DEFAULT 'وحدة',
        min_stock_threshold REAL NOT NULL DEFAULT 0,
        storage_location TEXT NOT NULL DEFAULT '',
        receipt_date TEXT NOT NULL DEFAULT '',
        expiry_date TEXT NULL,
        supplier TEXT NOT NULL DEFAULT '',
        is_chemical INTEGER NOT NULL DEFAULT 0,
        hazard_classifications_json TEXT NOT NULL DEFAULT '[]',
        sds_original_filename TEXT NOT NULL DEFAULT '',
        sds_stored_filename TEXT NOT NULL DEFAULT '',
        sds_mime_type TEXT NOT NULL DEFAULT '',
        sds_size_bytes INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS inventory_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_id INTEGER NOT NULL,
        transaction_type TEXT NOT NULL CHECK (
          transaction_type IN ('stock_in', 'stock_out', 'return')
        ),
        quantity REAL NOT NULL,
        balance_before REAL NOT NULL,
        balance_after REAL NOT NULL,
        transaction_date TEXT NOT NULL,
        performed_by_name TEXT NOT NULL DEFAULT '',
        reference_no TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (item_id) REFERENCES inventory_items(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_employees_deleted ON employees(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_employees_dept ON employees(department, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_emp_transfers_emp ON employee_transfers(employee_id, effective_date DESC);
      CREATE INDEX IF NOT EXISTS idx_emp_att_emp_date ON employee_attendance(employee_id, attendance_date DESC);
      CREATE INDEX IF NOT EXISTS idx_emp_leaves_emp ON employee_leaves(employee_id, start_date DESC);
      CREATE INDEX IF NOT EXISTS idx_emp_courses_emp ON employee_courses(employee_id, start_date DESC);
      CREATE INDEX IF NOT EXISTS idx_holidays_date ON official_holidays(holiday_date, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_emp_docs_emp_deleted ON employee_digital_documents(employee_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_emp_docs_expiry ON employee_digital_documents(expiry_date, deleted_at);

      CREATE INDEX IF NOT EXISTS idx_equipment_deleted ON equipment(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_equip_maint_eq ON equipment_maintenance(equipment_id, execution_date DESC);
      CREATE INDEX IF NOT EXISTS idx_equip_trans_eq ON equipment_transfers(equipment_id, transfer_date DESC);
      CREATE INDEX IF NOT EXISTS idx_equip_faults_eq ON equipment_faults(equipment_id, fault_date DESC);
      CREATE INDEX IF NOT EXISTS idx_equip_parts_eq ON equipment_spare_parts(equipment_id);
      CREATE INDEX IF NOT EXISTS idx_equip_att_eq ON equipment_attachments(equipment_id);

      CREATE INDEX IF NOT EXISTS idx_inventory_deleted ON inventory_items(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_inventory_expiry ON inventory_items(expiry_date, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_inv_tx_item ON inventory_transactions(item_id, transaction_date DESC);
    `);
    },
};
