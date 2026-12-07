import { getAppliedMigrationsCount } from '../db/migrator.js';
import { getCorrespondenceAlertsSummary } from './correspondenceService.js';
import { getExpiringCylindersSummary } from './cylindersService.js';
import { getEmployeeDocsAlertsSummary } from './employeeFilesService.js';
import { getEquipmentAlertsSummary } from './equipmentService.js';
import { getInventoryAlertsSummary } from './inventoryService.js';
import { getMeetingsTasksAlertsSummary } from './meetingsTasksService.js';
import { assertPermission } from './rbacService.js';
import { getSafetyAlertsSummary } from './safetyService.js';
function buildRecentMonthKeys(count = 6) {
    const keys = [];
    const now = new Date();
    for (let i = count - 1; i >= 0; i--) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
        keys.push(d.toISOString().slice(0, 7));
    }
    return keys;
}
export function getDashboardSummary(db, paths, logger, token) {
    const ctx = assertPermission(db, token, 'dashboard.view');
    const has = (perm) => ctx.permissions.includes(perm);
    const countActive = (table) => db.prepare(`SELECT COUNT(*) AS total FROM ${table} WHERE deleted_at IS NULL`).get().total;
    const countDeleted = (table) => db
        .prepare(`SELECT COUNT(*) AS total FROM ${table} WHERE deleted_at IS NOT NULL`)
        .get().total;
    let activeUsersCount = null;
    let inactiveUsersCount = null;
    if (has('users.view')) {
        const userCounts = db
            .prepare(`
        SELECT
          SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS activeCount,
          SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS inactiveCount
        FROM users
        WHERE deleted_at IS NULL
      `)
            .get();
        activeUsersCount = userCounts.activeCount ?? 0;
        inactiveUsersCount = userCounts.inactiveCount ?? 0;
    }
    const lookupsByCategory = {
        leave_types: 0,
        reservoir_formations: 0,
        document_types: 0,
        field_names: 0,
        sample_statuses: 0,
        sample_types: 0,
        employee_doc_types: 0,
        inventory_categories: 0,
        departments: 0,
        operation_types: 0,
    };
    let lookupsTotalCount = null;
    if (has('lookups.view')) {
        const lookupRows = db
            .prepare(`
        SELECT category, COUNT(*) AS cnt
        FROM lookup_values
        WHERE deleted_at IS NULL
        GROUP BY category
      `)
            .all();
        let sumLookups = 0;
        for (const row of lookupRows) {
            lookupsByCategory[row.category] = row.cnt;
            sumLookups += row.cnt;
        }
        lookupsTotalCount = sumLookups;
    }
    const fieldsCount = has('fields.view') ? countActive('fields') : null;
    const wellsCount = has('wells.view') ? countActive('wells') : null;
    const samplesCount = has('samples.view') ? countActive('samples') : null;
    const pendingQcSamplesCount = has('samples.view')
        ? db
            .prepare(`SELECT COUNT(*) AS total FROM samples WHERE deleted_at IS NULL AND qc_status = 'pending'`)
            .get().total
        : null;
    const canCylinders = has('cylinders.view');
    const cylindersCount = canCylinders ? countActive('cylinders') : null;
    const { expired: expiredCylinders, expiringSoon: expiringSoonCylinders } = canCylinders
        ? getExpiringCylindersSummary(db)
        : { expired: [], expiringSoon: [] };
    const pvtAnalysesCount = has('pvt.view') ? countActive('pvt_analyses') : null;
    const canEmployees = has('employees.view');
    const employeesCount = canEmployees ? countActive('employees') : null;
    const empDocsAlerts = canEmployees
        ? getEmployeeDocsAlertsSummary(db)
        : { expiredCount: 0, expiringSoonCount: 0, missingEmployeesCount: 0 };
    let pendingLeavesCount = null;
    let activeLeavesTodayCount = null;
    let expiringLeavesCount = null;
    if (canEmployees) {
        const todayIso = new Date().toISOString().slice(0, 10);
        const in7DaysIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
            .toISOString()
            .slice(0, 10);
        pendingLeavesCount = db
            .prepare(`
          SELECT COUNT(*) AS total
          FROM employee_leaves el
          JOIN employees e ON e.id = el.employee_id
          WHERE e.deleted_at IS NULL AND el.status = 'pending'
        `)
            .get().total;
        activeLeavesTodayCount = db
            .prepare(`
          SELECT COUNT(*) AS total
          FROM employee_leaves el
          JOIN employees e ON e.id = el.employee_id
          WHERE e.deleted_at IS NULL
            AND el.status = 'approved'
            AND substr(el.start_date, 1, 10) <= ?
            AND substr(el.end_date, 1, 10) >= ?
        `)
            .get(todayIso, todayIso).total;
        expiringLeavesCount = db
            .prepare(`
          SELECT COUNT(*) AS total
          FROM employee_leaves el
          JOIN employees e ON e.id = el.employee_id
          WHERE e.deleted_at IS NULL
            AND el.status = 'approved'
            AND substr(el.end_date, 1, 10) >= ?
            AND substr(el.end_date, 1, 10) <= ?
        `)
            .get(todayIso, in7DaysIso).total;
    }
    const canEquipment = has('equipment.view');
    const equipmentCount = canEquipment ? countActive('equipment') : null;
    const equipAlerts = canEquipment
        ? getEquipmentAlertsSummary(db)
        : { overdueCount: 0, dueSoonCount: 0, totalAlertsCount: 0, alertAssets: [] };
    const canInventory = has('inventory.view');
    const inventoryItemsCount = canInventory ? countActive('inventory_items') : null;
    const invAlerts = canInventory
        ? getInventoryAlertsSummary(db)
        : { lowStockCount: 0, expiringCount: 0, totalAlertsCount: 0 };
    const canCorr = has('correspondence.view');
    const corrAlerts = canCorr
        ? getCorrespondenceAlertsSummary(db)
        : { openCount: 0, overdueCount: 0, overdueRefs: [] };
    let incomingCorrespondenceCount = null;
    let outgoingCorrespondenceCount = null;
    if (canCorr) {
        const corrTypeCounts = db
            .prepare(`
        SELECT
          SUM(CASE WHEN corr_type = 'incoming' THEN 1 ELSE 0 END) AS incomingCount,
          SUM(CASE WHEN corr_type = 'outgoing' THEN 1 ELSE 0 END) AS outgoingCount
        FROM correspondence
        WHERE deleted_at IS NULL
      `)
            .get();
        incomingCorrespondenceCount = corrTypeCounts.incomingCount ?? 0;
        outgoingCorrespondenceCount = corrTypeCounts.outgoingCount ?? 0;
    }
    const reportsArchiveCount = has('reports_archive.view')
        ? countActive('reports_archive')
        : null;
    const dailyOperationsCount = has('operations.view')
        ? countActive('daily_operations')
        : null;
    const canMt = has('meetings_tasks.view');
    const mtAlerts = canMt
        ? getMeetingsTasksAlertsSummary(db)
        : {
            upcomingMeetingsCount: 0,
            openTasksCount: 0,
            overdueTasksCount: 0,
            overdueTaskTitles: [],
        };
    const canSafety = has('safety.view');
    const safetyAlerts = canSafety
        ? getSafetyAlertsSummary(db)
        : { openCount: 0, criticalOrHighOpenCount: 0 };
    const recycleTotalRaw = countDeleted('users') +
        countDeleted('lookup_values') +
        countDeleted('fields') +
        countDeleted('wells') +
        countDeleted('cylinders') +
        countDeleted('samples') +
        countDeleted('pvt_analyses') +
        countDeleted('employees') +
        countDeleted('official_holidays') +
        countDeleted('employee_digital_documents') +
        countDeleted('equipment') +
        countDeleted('inventory_items') +
        countDeleted('correspondence') +
        countDeleted('reports_archive') +
        countDeleted('daily_operations') +
        countDeleted('meetings') +
        countDeleted('tasks') +
        countDeleted('safety_records');
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const canAudit = has('audit.view');
    const auditLogs24hCount = canAudit
        ? db
            .prepare(`SELECT COUNT(*) AS total FROM audit_logs WHERE created_at >= ?`)
            .get(since24h).total
        : null;
    const failedLogins24hCount = canAudit
        ? db
            .prepare(`SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'LOGIN_FAILED' AND created_at >= ?`)
            .get(since24h).total
        : null;
    const recentAudits = canAudit
        ? db
            .prepare(`
          SELECT id, user_id, username_snapshot, action, target_type, target_id, details_json, created_at
          FROM audit_logs
          ORDER BY id DESC
          LIMIT 6
        `)
            .all()
        : [];
    const recentOperations = has('operations.view')
        ? db
            .prepare(`
          SELECT *
          FROM daily_operations
          WHERE deleted_at IS NULL
          ORDER BY operation_date DESC, id DESC
          LIMIT 5
        `)
            .all()
        : [];
    const recentCorrespondence = canCorr
        ? db
            .prepare(`
          SELECT *,
            CASE
              WHEN follow_up_status != 'closed' AND due_date IS NOT NULL AND due_date != '' AND substr(due_date, 1, 10) < date('now')
              THEN 1 ELSE 0
            END AS is_overdue_num
          FROM correspondence
          WHERE deleted_at IS NULL
          ORDER BY corr_date DESC, id DESC
          LIMIT 5
        `)
            .all().map((row) => ({
            ...row,
            is_overdue: row.is_overdue_num === 1,
        }))
        : [];
    const samplesByType = has('samples.view')
        ? db
            .prepare(`
          SELECT sample_type_label AS label, COUNT(*) AS count
          FROM samples
          WHERE deleted_at IS NULL
          GROUP BY sample_type_label
          ORDER BY count DESC
          LIMIT 6
        `)
            .all()
        : [];
    const CORR_LABELS = {
        incoming: 'واردة',
        outgoing: 'صادرة',
        internal_memo: 'مذكرة داخلية',
        official_letter: 'كتاب رسمي',
    };
    const correspondenceByType = canCorr
        ? db
            .prepare(`
            SELECT corr_type, COUNT(*) AS count
            FROM correspondence
            WHERE deleted_at IS NULL
            GROUP BY corr_type
            ORDER BY count DESC
          `)
            .all().map((r) => ({
            label: CORR_LABELS[r.corr_type] ?? r.corr_type,
            count: r.count,
        }))
        : [];
    const TASK_STATUS_LABELS = {
        pending: 'قيد الانتظار',
        in_progress: 'قيد التنفيذ',
        completed: 'منجزة',
        cancelled: 'ملغاة',
    };
    const tasksByStatus = canMt
        ? db
            .prepare(`
            SELECT status, COUNT(*) AS count
            FROM tasks
            WHERE deleted_at IS NULL
            GROUP BY status
          `)
            .all().map((r) => ({
            label: TASK_STATUS_LABELS[r.status] ?? r.status,
            count: r.count,
        }))
        : [];
    const monthKeys = buildRecentMonthKeys(6);
    const sampleMonthMap = new Map();
    if (has('samples.view')) {
        const rows = db
            .prepare(`
        SELECT substr(COALESCE(NULLIF(sampling_date, ''), created_at), 1, 7) AS m, COUNT(*) AS cnt
        FROM samples
        WHERE deleted_at IS NULL
        GROUP BY m
      `)
            .all();
        for (const r of rows)
            sampleMonthMap.set(r.m, r.cnt);
    }
    const analysisMonthMap = new Map();
    if (has('pvt.view')) {
        const rows = db
            .prepare(`
        SELECT substr(COALESCE(NULLIF(test_date, ''), created_at), 1, 7) AS m, COUNT(*) AS cnt
        FROM pvt_analyses
        WHERE deleted_at IS NULL
        GROUP BY m
      `)
            .all();
        for (const r of rows)
            analysisMonthMap.set(r.m, r.cnt);
    }
    const operationMonthMap = new Map();
    if (has('operations.view')) {
        const rows = db
            .prepare(`
        SELECT substr(COALESCE(NULLIF(operation_date, ''), created_at), 1, 7) AS m, COUNT(*) AS cnt
        FROM daily_operations
        WHERE deleted_at IS NULL
        GROUP BY m
      `)
            .all();
        for (const r of rows)
            operationMonthMap.set(r.m, r.cnt);
    }
    const monthlyActivity = monthKeys.map((month) => ({
        month,
        samples: sampleMonthMap.get(month) ?? 0,
        analyses: analysisMonthMap.get(month) ?? 0,
        operations: operationMonthMap.get(month) ?? 0,
    }));
    const notifications = [];
    const nowIso = new Date().toISOString();
    if (expiredCylinders.length > 0 && canCylinders) {
        notifications.push({
            id: 'hydro-expired-cylinders',
            severity: 'alert',
            title: 'تنبيه سلامة: أسطوانات منتهية الفحص الهيدروستاتيكي',
            description: `توجد ${expiredCylinders.length} أسطوانة انتهت صلاحية فحصها الهيدروستاتيكي (${expiredCylinders.slice(0, 3).map((c) => c.cylinder_code).join('، ')}). يجب إيقاف استخدامها وإعادة فحصها فوراً.`,
            created_at: nowIso,
            targetSection: 'cylinders',
            targetRecordId: expiredCylinders[0]?.id,
        });
    }
    if (expiringSoonCylinders.length > 0 && canCylinders) {
        notifications.push({
            id: 'hydro-expiring-soon',
            severity: 'warning',
            title: 'تذكير فحص هيدروستاتيكي قريب الانتهاء',
            description: `توجد ${expiringSoonCylinders.length} أسطوانة تقترب صلاحية فحصها الهيدروستاتيكي من الانتهاء.`,
            created_at: nowIso,
            targetSection: 'cylinders',
            targetRecordId: expiringSoonCylinders[0]?.id,
        });
    }
    if (equipAlerts.totalAlertsCount > 0 && canEquipment) {
        notifications.push({
            id: 'equipment-maint-cal-alerts',
            severity: equipAlerts.overdueCount > 0 ? 'alert' : 'warning',
            title: 'تنبيهات صيانة ومعايرة الأجهزة المختبرية',
            description: `يوجد ${equipAlerts.overdueCount} جهاز متجاوز لموعد الصيانة/المعايرة و ${equipAlerts.dueSoonCount} جهاز يستحق قريباً (${equipAlerts.alertAssets.slice(0, 3).join('، ')}).`,
            created_at: nowIso,
            targetSection: 'equipment',
        });
    }
    if (invAlerts.totalAlertsCount > 0 && canInventory) {
        notifications.push({
            id: 'inventory-alerts',
            severity: invAlerts.expiringCount > 0 ? 'alert' : 'warning',
            title: 'تنبيهات المخزون والمواد الكيميائية',
            description: `تم رصد ${invAlerts.lowStockCount} صنف عند الحد الأدنى للخزن و ${invAlerts.expiringCount} صنف منتهي أو قريب الانتهاء.`,
            created_at: nowIso,
            targetSection: 'inventory',
        });
    }
    if (canEmployees &&
        (empDocsAlerts.expiredCount > 0 ||
            empDocsAlerts.expiringSoonCount > 0 ||
            empDocsAlerts.missingEmployeesCount > 0)) {
        notifications.push({
            id: 'hr-digital-file-alerts',
            severity: empDocsAlerts.expiredCount > 0 ? 'alert' : 'warning',
            title: 'تنبيهات الملف الرقمي للموظفين',
            description: `يوجد ${empDocsAlerts.missingEmployeesCount} موظف تنقصه وثائق إلزامية، و ${empDocsAlerts.expiredCount} وثيقة منتهية و ${empDocsAlerts.expiringSoonCount} قريبة الانتهاء.`,
            created_at: nowIso,
            targetSection: 'employees',
            targetSubTab: 'directory',
        });
    }
    if (canEmployees &&
        ((pendingLeavesCount ?? 0) > 0 || (expiringLeavesCount ?? 0) > 0)) {
        notifications.push({
            id: 'hr-leaves-pending-expiring',
            severity: (pendingLeavesCount ?? 0) > 0 ? 'warning' : 'info',
            title: 'متابعة الإجازات والطلبات الإدارية',
            description: `يوجد ${pendingLeavesCount ?? 0} طلب إجازة قيد الاعتماد و ${expiringLeavesCount ?? 0} إجازة تنتهي خلال 7 أيام.`,
            created_at: nowIso,
            targetSection: 'employees',
            targetSubTab: 'leaves',
        });
    }
    if ((pendingQcSamplesCount ?? 0) > 0 && has('samples.qc')) {
        notifications.push({
            id: 'samples-pending-qc',
            severity: 'info',
            title: 'عينات بانتظار فحص الصلاحية والتمثيل (QC)',
            description: `توجد ${pendingQcSamplesCount} عينة مسجلة بانتظار إكمال فحص التسرب وضغط الفتح قبل البدء بتحاليل PVT.`,
            created_at: nowIso,
            targetSection: 'samples',
        });
    }
    if ((failedLogins24hCount ?? 0) > 0 && canAudit) {
        notifications.push({
            id: 'failed-logins-24h',
            severity: 'alert',
            title: 'تنبيه أمني: محاولات دخول غير ناجحة',
            description: `تم رصد ${failedLogins24hCount} محاولة دخول فاشلة خلال آخر 24 ساعة في سجل التدقيق.`,
            created_at: nowIso,
            targetSection: 'audit',
        });
    }
    if (corrAlerts.overdueCount > 0 && canCorr) {
        notifications.push({
            id: 'correspondence-overdue',
            severity: 'alert',
            title: 'مراسلات متجاوزة لموعد المتابعة',
            description: `توجد ${corrAlerts.overdueCount} مراسلة مفتوحة تجاوزت تاريخ الاستحقاق (${corrAlerts.overdueRefs.slice(0, 3).join('، ')}).`,
            created_at: nowIso,
            targetSection: 'correspondence',
        });
    }
    if (mtAlerts.overdueTasksCount > 0 && canMt) {
        notifications.push({
            id: 'tasks-overdue',
            severity: 'warning',
            title: 'مهام متأخرة عن موعد الإنجاز',
            description: `توجد ${mtAlerts.overdueTasksCount} مهمة متأخرة عن تاريخ التسليم المحدد (${mtAlerts.overdueTaskTitles.slice(0, 2).join('، ')}).`,
            created_at: nowIso,
            targetSection: 'meetings_tasks',
            targetSubTab: 'tasks',
        });
    }
    if (safetyAlerts.criticalOrHighOpenCount > 0 && canSafety) {
        notifications.push({
            id: 'safety-critical-open',
            severity: 'alert',
            title: 'تنبيهات سلامة مختبرية مفتوحة',
            description: `توجد ${safetyAlerts.criticalOrHighOpenCount} حالة سلامة ذات أولوية عالية أو حرجة بانتظار الإغلاق والمعالجة التصحيحية.`,
            created_at: nowIso,
            targetSection: 'safety',
        });
    }
    if (recycleTotalRaw > 0 && has('recycle_bin.view')) {
        notifications.push({
            id: 'recycle-bin-pending',
            severity: 'warning',
            title: 'عناصر في سلة المحذوفات',
            description: `يوجد ${recycleTotalRaw} سجل محذوف مؤقتاً بانتظار المراجعة أو الاستعادة.`,
            created_at: nowIso,
            targetSection: 'recycle',
        });
    }
    return {
        activeUsersCount,
        inactiveUsersCount,
        lookupsTotalCount,
        lookupsByCategory,
        recycleBinCount: has('recycle_bin.view') ? recycleTotalRaw : null,
        auditLogs24hCount,
        failedLogins24hCount,
        fieldsCount,
        wellsCount,
        samplesCount,
        cylindersCount,
        expiredCylindersCount: canCylinders ? expiredCylinders.length : null,
        expiringSoonCylindersCount: canCylinders ? expiringSoonCylinders.length : null,
        pvtAnalysesCount,
        pendingQcSamplesCount,
        employeesCount,
        pendingLeavesCount,
        activeLeavesTodayCount,
        expiringLeavesCount,
        expiredEmpDocsCount: canEmployees ? empDocsAlerts.expiredCount : null,
        expiringEmpDocsCount: canEmployees ? empDocsAlerts.expiringSoonCount : null,
        missingEmpDocsEmployeesCount: canEmployees ? empDocsAlerts.missingEmployeesCount : null,
        equipmentCount,
        equipmentAlertsCount: canEquipment ? equipAlerts.totalAlertsCount : null,
        inventoryItemsCount,
        inventoryAlertsCount: canInventory ? invAlerts.totalAlertsCount : null,
        openCorrespondenceCount: canCorr ? corrAlerts.openCount : null,
        overdueCorrespondenceCount: canCorr ? corrAlerts.overdueCount : null,
        incomingCorrespondenceCount,
        outgoingCorrespondenceCount,
        reportsArchiveCount,
        dailyOperationsCount,
        upcomingMeetingsCount: canMt ? mtAlerts.upcomingMeetingsCount : null,
        openTasksCount: canMt ? mtAlerts.openTasksCount : null,
        overdueTasksCount: canMt ? mtAlerts.overdueTasksCount : null,
        openSafetyRecordsCount: canSafety ? safetyAlerts.openCount : null,
        criticalSafetyCount: canSafety ? safetyAlerts.criticalOrHighOpenCount : null,
        recentAudits,
        recentOperations,
        recentCorrespondence,
        charts: {
            samplesByType,
            correspondenceByType,
            tasksByStatus,
            monthlyActivity,
        },
        notifications,
        dbPath: paths.dbPath,
        attachmentsDir: paths.attachmentsDir,
        errorLogPath: logger.getErrorLogPath(),
        appliedMigrationsCount: getAppliedMigrationsCount(db),
    };
}
