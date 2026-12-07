export const migration002SeedCoreTaxonomy = {
    version: 2,
    name: '002_seed_core_taxonomy',
    up(db) {
        const now = new Date().toISOString();
        const insertRole = db.prepare(`
      INSERT INTO roles (code, name_ar, description_ar, is_system, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, ?)
    `);
        insertRole.run('manager', 'مدير', 'صلاحيات الإدارة الكاملة للنظام والمستخدمين والإعدادات وسلة المحذوفات', now, now);
        insertRole.run('engineer', 'مهندس', 'صلاحيات العمل المختبري وإدارة القوائم المرجعية والتقارير وفق التخصيص', now, now);
        insertRole.run('viewer', 'مطلع', 'صلاحيات القراءة والاطلاع على البيانات المصرح بها فقط', now, now);
        const permissions = [
            ['dashboard.view', 'لوحة التحكم', 'عرض', 'عرض ملخص حالة النظام والنشاطات'],
            ['users.view', 'المستخدمون', 'عرض', 'استعراض قائمة المستخدمين وبياناتهم'],
            ['users.create', 'المستخدمون', 'إضافة', 'إنشاء حسابات مستخدمين جديدة'],
            ['users.update', 'المستخدمون', 'تعديل', 'تعديل بيانات المستخدمين وتخصيص صلاحياتهم'],
            ['users.delete', 'المستخدمون', 'حذف ناعم', 'نقل المستخدمين إلى سلة المحذوفات'],
            ['roles.view', 'الأدوار والصلاحيات', 'عرض', 'عرض مصفوفة صلاحيات الأدوار الأساسية'],
            ['roles.manage', 'الأدوار والصلاحيات', 'تعديل', 'تخصيص صلاحيات الأدوار الأساسية'],
            ['lookups.view', 'القوائم المرجعية', 'عرض', 'استعراض القوائم المرجعية والبيانات القياسية'],
            ['lookups.create', 'القوائم المرجعية', 'إضافة', 'إضافة عناصر جديدة إلى القوائم المرجعية'],
            ['lookups.update', 'القوائم المرجعية', 'تعديل', 'تعديل وتفعيل عناصر القوائم المرجعية'],
            ['lookups.delete', 'القوائم المرجعية', 'حذف ناعم', 'نقل عناصر القوائم المرجعية إلى سلة المحذوفات'],
            ['audit.view', 'سجل التدقيق', 'عرض', 'مراجعة سجل العمليات الإدارية والأمنية'],
            ['recycle_bin.view', 'سلة المحذوفات', 'عرض', 'استعراض السجلات المحذوفة مؤقتاً'],
            ['recycle_bin.restore', 'سلة المحذوفات', 'استعادة', 'استعادة السجلات من سلة المحذوفات'],
            ['recycle_bin.purge', 'سلة المحذوفات', 'حذف نهائي', 'الحذف النهائي للسجلات من قاعدة البيانات'],
            ['settings.view', 'إعدادات النظام', 'عرض', 'عرض إعدادات الشعبة ومسار البيانات والأمان'],
            ['settings.manage', 'إعدادات النظام', 'تعديل', 'تعديل إعدادات النظام والشعار ومسار التخزين'],
        ];
        const insertPerm = db.prepare(`
      INSERT INTO permissions (code, module_ar, action_ar, description_ar)
      VALUES (?, ?, ?, ?)
    `);
        for (const perm of permissions) {
            insertPerm.run(...perm);
        }
        const roleRows = db.prepare(`SELECT id, code FROM roles`).all();
        const permRows = db.prepare(`SELECT id, code FROM permissions`).all();
        const roleMap = new Map(roleRows.map((r) => [r.code, r.id]));
        const permMap = new Map(permRows.map((p) => [p.code, p.id]));
        const insertRolePerm = db.prepare(`
      INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)
    `);
        // Manager receives all permissions
        const managerId = roleMap.get('manager');
        for (const perm of permRows) {
            insertRolePerm.run(managerId, perm.id);
        }
        // Engineer default permissions
        const engineerId = roleMap.get('engineer');
        const engineerDefaults = [
            'dashboard.view',
            'lookups.view',
            'lookups.create',
            'lookups.update',
        ];
        for (const code of engineerDefaults) {
            const pid = permMap.get(code);
            if (pid)
                insertRolePerm.run(engineerId, pid);
        }
        // Viewer default permissions
        const viewerId = roleMap.get('viewer');
        const viewerDefaults = ['dashboard.view', 'lookups.view'];
        for (const code of viewerDefaults) {
            const pid = permMap.get(code);
            if (pid)
                insertRolePerm.run(viewerId, pid);
        }
        // Core system settings (non-secret defaults)
        const insertSetting = db.prepare(`
      INSERT INTO system_settings (key, value, updated_at, updated_by)
      VALUES (?, ?, ?, NULL)
    `);
        insertSetting.run('organization_name', 'قسم المختبرات والسيطرة النوعية - قطاع النفط والغاز العراقي', now);
        insertSetting.run('division_name', 'شعبة الموائع المكمنية (PVT)', now);
        insertSetting.run('report_header_subtitle', 'المختبر المركزي لتحليل الموائع المكمنية وضمان الجودة', now);
        insertSetting.run('auto_lock_minutes', '15', now);
        insertSetting.run('logo_filename', '', now);
        // Essential Iraqi Oil & Gas Sector domain lookups (no mock users/records)
        const lookups = [
            ['leave_types', 'ANNUAL', 'إجازة اعتيادية', 'Ordinary Leave', 1],
            ['leave_types', 'SICK', 'إجازة مرضية', 'Sick Leave', 2],
            ['leave_types', 'HOURLY', 'إجازة زمنية', 'Hourly Leave', 3],
            ['leave_types', 'OFFICIAL_DUTY', 'إيفاد رسمي', 'Official Dispatch', 4],
            ['leave_types', 'STUDY', 'إجازة دراسية', 'Study Leave', 5],
            ['reservoir_formations', 'MISHRIF', 'تكوين المشرف', 'Mishrif Formation', 1],
            ['reservoir_formations', 'ZUBAIR', 'تكوين الزبير', 'Zubair Formation', 2],
            ['reservoir_formations', 'YAMAMA', 'تكوين اليمامة', 'Yamama Formation', 3],
            ['reservoir_formations', 'NAHR_UMR', 'تكوين نهر عمر', 'Nahr Umr Formation', 4],
            ['reservoir_formations', 'KHASIB', 'تكوين الخصيب', 'Khasib Formation', 5],
            ['document_types', 'PVT_REPORT', 'تقرير فحص PVT', 'PVT Analysis Report', 1],
            ['document_types', 'OUTGOING_LETTER', 'كتاب رسمي صادر', 'Outgoing Official Letter', 2],
            ['document_types', 'INCOMING_LETTER', 'كتاب رسمي وارد', 'Incoming Official Letter', 3],
            ['document_types', 'CALIBRATION_CERT', 'شهادة معايرة', 'Calibration Certificate', 4],
            ['document_types', 'SAMPLE_RECEIPT', 'محضر استلام عينة', 'Sample Custody Receipt', 5],
            ['field_names', 'RUMAILA', 'حقل الرميلة', 'Rumaila Field', 1],
            ['field_names', 'WEST_QURNA', 'حقل غرب القرنة', 'West Qurna Field', 2],
            ['field_names', 'MAJNOON', 'حقل مجنون', 'Majnoon Field', 3],
            ['field_names', 'HALFAYA', 'حقل الحلفاية', 'Halfaya Field', 4],
            ['field_names', 'KIRKUK', 'حقل كركوك', 'Kirkuk Field', 5],
            ['sample_statuses', 'RECEIVED', 'مستلمة في المختبر', 'Received at Lab', 1],
            ['sample_statuses', 'IN_ANALYSIS', 'قيد الفحص المختبري', 'Under Analysis', 2],
            ['sample_statuses', 'COMPLETED', 'مكتملة التحليل', 'Analysis Completed', 3],
            ['sample_statuses', 'APPROVED', 'معتمدة ومؤرشفة', 'Approved & Archived', 4],
            ['sample_statuses', 'REJECTED', 'غير مطابقة للمواصفات', 'Non-Conforming', 5],
        ];
        const insertLookup = db.prepare(`
      INSERT INTO lookup_values (category, code, label_ar, label_en, sort_order, is_active, created_at, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, NULL)
    `);
        for (const [category, code, labelAr, labelEn, order] of lookups) {
            insertLookup.run(category, code, labelAr, labelEn, order, now, now);
        }
    },
};
