import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { openDatabase } from './db/connection.js';
import { getAppliedMigrationsCount, runMigrations } from './db/migrator.js';
import { FileLogger } from './logger.js';
import { resolveDataPaths } from './paths.js';
import { loginWithCredentials, performFirstRunSetup } from './services/authService.js';
import { createBackupArchive, listBackups, restoreBackupArchive, verifyBackupArchive, } from './services/backupService.js';
import { createCorrespondence } from './services/correspondenceService.js';
import { createCylinder } from './services/cylindersService.js';
import { getDashboardSummary } from './services/dashboardService.js';
import { setUserFilePermissionPolicy, uploadEmployeeDocument, } from './services/employeeFilesService.js';
import { createEmployee } from './services/employeesService.js';
import { createField, createWell } from './services/fieldsWellsService.js';
import { createDailyOperation } from './services/operationsService.js';
import { buildOfficialReportHtml, exportModuleExcel, recordPdfExportAudit, } from './services/reportingService.js';
import { createSample } from './services/samplesService.js';
import { globalSearch } from './services/searchService.js';
import { getSystemSettings, updateSystemSettings } from './services/settingsService.js';
import { createUser, setUserPermissionOverrides } from './services/usersService.js';
import { AppServiceError } from './types.js';
const SAMPLE_PDF_B64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'utf8').toString('base64');
function createTempSandbox() {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-phase5-test-'));
    const paths = resolveDataPaths(tempDir);
    const logger = new FileLogger(paths.dataDir);
    const db = openDatabase(paths.dbPath);
    runMigrations(db, logger);
    return { tempDir, paths, logger, db };
}
test('Phase 5 migration 006 installs backup/reporting schema and seeds zero mock rows', () => {
    const { tempDir, paths, logger, db } = createTempSandbox();
    try {
        assert.equal(getAppliedMigrationsCount(db), 6);
        const manager = performFirstRunSetup(db, {
            username: 'phase5_mgr',
            password: 'ManagerPassword2026!',
            confirmPassword: 'ManagerPassword2026!',
            fullName: 'مدير الشعبة الخامس',
            divisionName: 'شعبة الموائع المكمنية (PVT)',
        });
        const settings = getSystemSettings(db, paths, manager.token);
        assert.equal(settings.company_name.length > 0, true);
        assert.equal(settings.authority_name.length > 0, true);
        assert.equal(settings.backup_auto_enabled, false);
        assert.equal(settings.backup_interval_hours, 24);
        assert.equal(settings.backup_retention_count, 10);
        assert.equal(listBackups(db, paths, manager.token).length, 0);
        const summary = getDashboardSummary(db, paths, logger, manager.token);
        assert.equal(summary.appliedMigrationsCount, 6);
        assert.equal(summary.employeesCount, 0);
        assert.equal(summary.samplesCount, 0);
        assert.equal(summary.notifications.length, 0);
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
test('Phase 5 Role-Based Dashboard & Global Search enforce RBAC and 2D HR file scope', () => {
    const { tempDir, paths, logger, db } = createTempSandbox();
    try {
        const manager = performFirstRunSetup(db, {
            username: 'mgr_rbac',
            password: 'ManagerPassword2026!',
            confirmPassword: 'ManagerPassword2026!',
            fullName: 'المدير العام',
            divisionName: 'شعبة الموائع المكمنية (PVT)',
        });
        // Create operational records for search, charts, and alerts
        const field = createField(db, manager.token, {
            name: 'حقل مجنون النفطي',
            code: 'MJN-01',
            location: 'البصرة',
        });
        const well = createWell(db, manager.token, {
            field_id: field.id,
            well_name: 'مجنون-44',
            well_code: 'MJN-W44',
            formation: 'مشرف',
        });
        const pastDate = '2020-01-01';
        const cyl = createCylinder(db, manager.token, {
            cylinder_code: 'CYL-EXP-01',
            cylinder_type: 'bottom_hole',
            hydro_test_expiry_date: pastDate,
        });
        const sample = createSample(db, manager.token, {
            sample_number: 'SMP-MJN-2026-009',
            sample_type_code: 'BOTTOM_HOLE',
            field_id: field.id,
            well_id: well.id,
            cylinder_id: cyl.id,
            sampling_date: '2026-05-10',
            receiver_name: 'المهندس علي',
        });
        createCorrespondence(db, manager.token, {
            reference_number: 'CORR-OVERDUE-101',
            corr_date: '2026-04-01',
            corr_type: 'incoming',
            subject: 'كتاب متابعة فحص العينة MJN',
            sender: 'قسم المكامن',
            receiver: 'شعبة PVT',
            follow_up_status: 'open',
            due_date: pastDate,
        });
        createDailyOperation(db, manager.token, {
            operation_date: '2026-05-11',
            operation_type_code: 'LAB_TEST',
            work_description: 'تجهيز خلية PVT لعينة مجنون',
            responsible_employee_name: 'علي حسن',
            status: 'completed',
        });
        const emp1 = createEmployee(db, manager.token, {
            employee_code: 'EMP-1001',
            full_name: 'حسين جاسم محمد كاظم',
            job_title: 'مهندس مكامن',
            department: 'شعبة الموائع المكمنية (PVT)',
        });
        const emp2 = createEmployee(db, manager.token, {
            employee_code: 'EMP-1002',
            full_name: 'سارة عادل ناصر كريم',
            job_title: 'كيميائية أقدم',
            department: 'قسم السيطرة النوعية',
        });
        uploadEmployeeDocument(db, paths, manager.token, {
            employee_id: emp1.id,
            doc_type_code: 'NATIONAL_ID',
            filename: 'id-hussein.pdf',
            mimeType: 'application/pdf',
            base64Data: SAMPLE_PDF_B64,
        });
        uploadEmployeeDocument(db, paths, manager.token, {
            employee_id: emp2.id,
            doc_type_code: 'PASSPORT',
            filename: 'passport-sara.pdf',
            mimeType: 'application/pdf',
            base64Data: SAMPLE_PDF_B64,
        });
        // Manager summary includes charts + deep-linked alerts
        const mgrSummary = getDashboardSummary(db, paths, logger, manager.token);
        assert.equal(mgrSummary.samplesCount, 1);
        assert.equal(mgrSummary.incomingCorrespondenceCount, 1);
        assert.equal(mgrSummary.charts.samplesByType.length, 1);
        assert.equal(mgrSummary.recentOperations.length, 1);
        assert.equal(mgrSummary.recentCorrespondence.length, 1);
        assert.equal(mgrSummary.notifications.some((n) => n.id === 'hydro-expired-cylinders' && n.targetSection === 'cylinders'), true);
        assert.equal(mgrSummary.notifications.some((n) => n.id === 'correspondence-overdue' && n.targetSection === 'correspondence'), true);
        // Create a viewer user and revoke samples.view & correspondence.view
        const viewerUser = createUser(db, manager.token, {
            username: 'restricted_viewer',
            password: 'ViewerPassword2026!',
            full_name: 'مراقب مقيد',
            role_code: 'viewer',
            division_name: 'شعبة PVT',
            job_title: 'مراقب',
            is_active: true,
        });
        setUserPermissionOverrides(db, manager.token, viewerUser.id, [
            { permission_code: 'samples.view', effect: 'revoke' },
            { permission_code: 'correspondence.view', effect: 'revoke' },
            { permission_code: 'employees.view', effect: 'grant' },
        ]);
        // Grant viewer 2D HR file access ONLY to emp1 + NATIONAL_ID
        setUserFilePermissionPolicy(db, manager.token, viewerUser.id, {
            can_view: true,
            can_add: false,
            can_edit: false,
            can_delete: false,
            can_download: false,
            can_print: false,
            employee_scope_mode: 'specific_employees',
            allowed_employee_ids: [emp1.id],
            allowed_departments: [],
            doc_type_scope_mode: 'specific_types',
            allowed_doc_types: ['NATIONAL_ID'],
        });
        const viewerSession = loginWithCredentials(db, 'restricted_viewer', 'ViewerPassword2026!');
        // Viewer dashboard hides unauthorized modules cleanly
        const viewerSummary = getDashboardSummary(db, paths, logger, viewerSession.token);
        assert.equal(viewerSummary.samplesCount, null);
        assert.equal(viewerSummary.openCorrespondenceCount, null);
        assert.equal(viewerSummary.employeesCount, 2);
        assert.equal(viewerSummary.recentCorrespondence.length, 0);
        assert.equal(viewerSummary.charts.samplesByType.length, 0);
        assert.equal(viewerSummary.notifications.some((n) => n.targetSection === 'correspondence'), false);
        // Global search respects module permissions & 2D HR scope
        const searchSamplesAsViewer = globalSearch(db, viewerSession.token, sample.sample_number, 'samples');
        assert.equal(searchSamplesAsViewer.totalCount, 0);
        const searchDocsAsViewer = globalSearch(db, viewerSession.token, '.pdf', 'employee_documents');
        assert.equal(searchDocsAsViewer.totalCount, 1);
        assert.equal(searchDocsAsViewer.results[0].recordId, emp1.id);
        const mgrFieldSearch = globalSearch(db, manager.token, 'مجنون', 'all');
        assert.equal(mgrFieldSearch.results.some((r) => r.category === 'samples'), true);
        assert.equal(mgrFieldSearch.results.some((r) => r.category === 'fields'), true);
        assert.equal(mgrFieldSearch.results.some((r) => r.category === 'wells'), true);
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
test('Phase 5 Official Arabic Reporting & RTL Excel Export sanitize content and enforce permissions', async () => {
    const { tempDir, paths, db } = createTempSandbox();
    try {
        const manager = performFirstRunSetup(db, {
            username: 'mgr_report',
            password: 'ManagerPassword2026!',
            confirmPassword: 'ManagerPassword2026!',
            fullName: 'مدير التقارير',
            divisionName: 'شعبة الموائع المكمنية (PVT)',
        });
        // Update branding company & authority names
        const current = getSystemSettings(db, paths, manager.token);
        updateSystemSettings(db, paths, manager.token, {
            company_name: 'شركة نفط البصرة',
            authority_name: 'هيئة البحث والتطوير النفطي',
            organization_name: current.organization_name,
            division_name: current.division_name,
            report_header_subtitle: current.report_header_subtitle,
            auto_lock_minutes: current.auto_lock_minutes,
        });
        // Inject potential XSS & Excel formula payload in employee fields
        createEmployee(db, manager.token, {
            employee_code: 'EMP-XSS-1',
            full_name: '=CMD("calc") <script>alert(1)</script>',
            job_title: 'مهندس فحص',
            department: 'شعبة PVT',
        });
        const preview = buildOfficialReportHtml(db, paths, manager.token, {
            dataset: 'employees',
            orientation: 'landscape',
            header: {
                reportNumber: 'PVT-2026-TEST-01',
                notes: '<b>ملاحظة تجريبية</b>',
            },
        });
        assert.equal(preview.reportNumber, 'PVT-2026-TEST-01');
        assert.equal(preview.rowCount, 1);
        assert.equal(preview.html.includes('dir="rtl"'), true);
        assert.equal(preview.html.includes('شركة نفط البصرة'), true);
        assert.equal(preview.html.includes('هيئة البحث والتطوير النفطي'), true);
        assert.equal(preview.html.includes('data:font/woff2;base64,'), true);
        // XSS payloads must be escaped
        assert.equal(preview.html.includes('<script>alert(1)</script>'), false);
        assert.equal(preview.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
        recordPdfExportAudit(db, manager.token, 'employees', preview.reportNumber, preview.rowCount);
        const excel = await exportModuleExcel(db, paths, manager.token, {
            dataset: 'employees',
        });
        assert.equal(excel.rowCount, 1);
        assert.equal(excel.filename.endsWith('.xlsx'), true);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(Buffer.from(excel.base64Data, 'base64'));
        const sheet = wb.getWorksheet('التقرير الرسمي');
        assert.ok(sheet);
        assert.equal(sheet.views[0]?.rightToLeft, true);
        // Formula neutralization check (cell 6,3 is full_name column)
        const exportedName = String(sheet.getRow(6).getCell(3).value ?? '');
        assert.equal(exportedName.startsWith("'="), true);
        // Viewer cannot export reports_export.export without grant
        const viewerUser = createUser(db, manager.token, {
            username: 'viewer_no_export',
            password: 'ViewerPassword2026!',
            full_name: 'مراقب',
            role_code: 'viewer',
            division_name: 'شعبة PVT',
            job_title: 'مراقب',
            is_active: true,
        });
        const viewerSession = loginWithCredentials(db, 'viewer_no_export', 'ViewerPassword2026!');
        await assert.rejects(() => exportModuleExcel(db, paths, viewerSession.token, {
            dataset: 'employees',
        }), AppServiceError);
        assert.equal(viewerUser.username, 'viewer_no_export');
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
test('Phase 5 ZIP Backup, Integrity Check (Tamper & Zip-Slip), and Manager-Confirmed Atomic Restore', async () => {
    const { tempDir, paths, db } = createTempSandbox();
    const holder = { current: db };
    try {
        const manager = performFirstRunSetup(db, {
            username: 'mgr_backup',
            password: 'ManagerPassword2026!',
            confirmPassword: 'ManagerPassword2026!',
            fullName: 'مدير النسخ الاحتياطي',
            divisionName: 'شعبة الموائع المكمنية (PVT)',
        });
        const eng = createUser(holder.current, manager.token, {
            username: 'eng_no_restore',
            password: 'EngineerPassword2026!',
            full_name: 'مهندس',
            role_code: 'engineer',
            division_name: 'شعبة PVT',
            job_title: 'مهندس',
            is_active: true,
        });
        setUserPermissionOverrides(holder.current, manager.token, eng.id, [
            { permission_code: 'backup.view', effect: 'grant' },
            { permission_code: 'backup.manage', effect: 'grant' },
        ]);
        const engSession = loginWithCredentials(holder.current, 'eng_no_restore', 'EngineerPassword2026!');
        const empOriginal = createEmployee(holder.current, manager.token, {
            employee_code: 'EMP-BKP-01',
            full_name: 'موظف محفوظ قبل النسخ',
            job_title: 'فني مختبر',
            department: 'شعبة PVT',
        });
        uploadEmployeeDocument(holder.current, paths, manager.token, {
            employee_id: empOriginal.id,
            doc_type_code: 'NATIONAL_ID',
            filename: 'backup-doc.pdf',
            mimeType: 'application/pdf',
            base64Data: SAMPLE_PDF_B64,
        });
        // 1. Create clean backup archive
        const backup = await createBackupArchive(holder.current, paths, { token: manager.token }, { notes: 'نسخة اختبارية كاملة' });
        assert.equal(fs.existsSync(backup.archive_path), true);
        assert.equal(backup.files_count >= 1, true);
        // 2. Verify clean archive
        const verified = await verifyBackupArchive(holder.current, paths, manager.token, {
            backupId: backup.id,
        });
        assert.equal(verified.valid, true);
        assert.equal(verified.sqliteIntegrityCheck, 'ok');
        assert.equal(verified.dbSha256Match, true);
        assert.equal(verified.appliedMigrationsCount, 6);
        // 3. Tamper detection (modify DB bytes inside a copy)
        const rawZip = await JSZip.loadAsync(fs.readFileSync(backup.archive_path));
        const dbFileKey = Object.keys(rawZip.files).find((k) => k.endsWith('.db'));
        assert.ok(dbFileKey);
        const corruptedZip = await JSZip.loadAsync(fs.readFileSync(backup.archive_path));
        corruptedZip.file(dbFileKey, Buffer.from('corrupted-sqlite-bytes'));
        const corruptedB64 = (await corruptedZip.generateAsync({ type: 'nodebuffer' })).toString('base64');
        const corruptCheck = await verifyBackupArchive(holder.current, paths, manager.token, {
            archiveBase64: corruptedB64,
            filename: 'corrupt.zip',
        });
        assert.equal(corruptCheck.valid, false);
        assert.equal(corruptCheck.dbSha256Match, false);
        // 4. Zip-Slip path traversal detection
        const zipSlipZip = await JSZip.loadAsync(fs.readFileSync(backup.archive_path));
        zipSlipZip.file('../evil-escape.txt', 'malicious');
        const zipSlipB64 = (await zipSlipZip.generateAsync({ type: 'nodebuffer' })).toString('base64');
        const zipSlipCheck = await verifyBackupArchive(holder.current, paths, manager.token, {
            archiveBase64: zipSlipB64,
            filename: 'zipslip.zip',
        });
        assert.equal(zipSlipCheck.valid, false);
        // 5. Mutate DB after backup, then verify guardrails & restore
        createEmployee(holder.current, manager.token, {
            employee_code: 'EMP-AFTER-BKP',
            full_name: 'موظف مضاف بعد النسخة',
            job_title: 'مهندس',
            department: 'شعبة PVT',
        });
        // Non-manager cannot restore even with backup.manage
        await assert.rejects(() => restoreBackupArchive(holder, paths, engSession.token, {
            backupId: backup.id,
            confirmPhrase: 'CONFIRM_RESTORE',
        }), AppServiceError);
        // Wrong confirmPhrase is rejected
        await assert.rejects(() => restoreBackupArchive(holder, paths, manager.token, {
            backupId: backup.id,
            confirmPhrase: 'WRONG_PHRASE',
        }), AppServiceError);
        // Manager restore with CONFIRM_RESTORE succeeds and reverts post-backup employee
        const restored = await restoreBackupArchive(holder, paths, manager.token, {
            backupId: backup.id,
            confirmPhrase: 'CONFIRM_RESTORE',
        });
        assert.equal(restored.success, true);
        const postRestoreRow = holder.current
            .prepare(`SELECT COUNT(*) AS cnt FROM employees WHERE employee_code = 'EMP-AFTER-BKP'`)
            .get();
        assert.equal(postRestoreRow.cnt, 0);
        const originalStillExists = holder.current
            .prepare(`SELECT COUNT(*) AS cnt FROM employees WHERE employee_code = 'EMP-BKP-01'`)
            .get();
        assert.equal(originalStillExists.cnt, 1);
    }
    finally {
        holder.current.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
