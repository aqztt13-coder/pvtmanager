import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from './db/connection.js';
import { getAppliedMigrationsCount, runMigrations } from './db/migrator.js';
import { FileLogger } from './logger.js';
import { resolveDataPaths } from './paths.js';
import { validateLabAttachmentUpload, wrapJpegAsPdfBuffer } from './security.js';
import { loginWithCredentials, performFirstRunSetup } from './services/authService.js';
import { addCorrespondenceActionLog, createCorrespondence, getCorrespondenceDetail, listCorrespondence, readCorrespondenceAttachment, softDeleteCorrespondence, uploadCorrespondenceAttachment, } from './services/correspondenceService.js';
import { getDashboardSummary } from './services/dashboardService.js';
import { createEmployee } from './services/employeesService.js';
import { listLookups } from './services/lookupsService.js';
import { createMeeting, createTask, getMeetingDetail, listMeetings, listTasks, softDeleteMeeting, softDeleteTask, updateTask, uploadMeetingAttachment, } from './services/meetingsTasksService.js';
import { createDailyOperation, getDailyOperationDetail, listDailyOperations, readOperationAttachment, softDeleteDailyOperation, uploadOperationAttachment, } from './services/operationsService.js';
import { listRecycleBinItems, purgeRecycleBinItem, restoreRecycleBinItem, } from './services/recycleBinService.js';
import { createArchiveReport, getArchiveReportDetail, listArchiveReports, readArchiveReportAttachment, softDeleteArchiveReport, uploadArchiveReportAttachment, } from './services/reportsArchiveService.js';
import { createSafetyRecord, getSafetyRecordDetail, listSafetyRecords, readSafetyAttachment, softDeleteSafetyRecord, uploadSafetyAttachment, } from './services/safetyService.js';
import { createUser } from './services/usersService.js';
import { AppServiceError } from './types.js';
// Minimal valid JPEG with SOF0 header (width=320, height=240, 3 components)
const SAMPLE_JPEG_BYTES = Buffer.from([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xf0, 0x01, 0x40, 0x03, 0x01,
    0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9,
]);
const SAMPLE_PDF_B64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'utf8').toString('base64');
const SAMPLE_PNG_B64 = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]).toString('base64');
const SAMPLE_OLE2_B64 = Buffer.from([
    0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00, 0x00, 0x00,
]).toString('base64');
function createTempSandbox() {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-phase4-test-'));
    const paths = resolveDataPaths(tempDir);
    const logger = new FileLogger(paths.dataDir);
    const db = openDatabase(paths.dbPath);
    runMigrations(db, logger);
    return { tempDir, paths, logger, db };
}
test('Phase 4 migration 005 starts clean, seeds operation_types, and validates JPEG-to-PDF & OLE2 magic bytes', () => {
    const { tempDir, paths, logger, db } = createTempSandbox();
    try {
        assert.equal(getAppliedMigrationsCount(db), 6);
        const manager = performFirstRunSetup(db, {
            username: 'phase4_mgr',
            password: 'ManagerPassword2026',
            confirmPassword: 'ManagerPassword2026',
            fullName: 'مدير الشعبة',
            divisionName: 'شعبة الموائع المكمنية',
        });
        const summary = getDashboardSummary(db, paths, logger, manager.token);
        assert.equal(summary.openCorrespondenceCount, 0);
        assert.equal(summary.reportsArchiveCount, 0);
        assert.equal(summary.dailyOperationsCount, 0);
        assert.equal(summary.openTasksCount, 0);
        assert.equal(summary.openSafetyRecordsCount, 0);
        const opTypes = listLookups(db, manager.token, {
            category: 'operation_types',
        });
        assert.equal(opTypes.items.length >= 6, true);
        // JPEG -> PDF wrapping
        const pdfBuf = wrapJpegAsPdfBuffer(SAMPLE_JPEG_BYTES);
        const pdfStr = pdfBuf.toString('latin1');
        assert.equal(pdfStr.startsWith('%PDF-1.4'), true);
        assert.equal(pdfStr.includes('/DCTDecode'), true);
        assert.equal(pdfStr.includes('/Width 320 /Height 240'), true);
        assert.equal(pdfStr.trim().endsWith('%%EOF'), true);
        assert.throws(() => wrapJpegAsPdfBuffer(Buffer.from('not-a-jpeg')), AppServiceError);
        // OLE2 (.doc/.xls) magic-byte acceptance & spoof rejection
        const docUpload = validateLabAttachmentUpload('report.doc', 'application/msword', SAMPLE_OLE2_B64);
        assert.equal(docUpload.extension, '.doc');
        const xlsUpload = validateLabAttachmentUpload('sheet.xls', 'application/vnd.ms-excel', SAMPLE_OLE2_B64);
        assert.equal(xlsUpload.extension, '.xls');
        assert.throws(() => validateLabAttachmentUpload('spoof.doc', 'application/msword', Buffer.from('<html>not a doc</html>').toString('base64')), AppServiceError);
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
test('Phase 4 end-to-end: Correspondence, WIA upload, Archive, Operations, Meetings/Tasks, Safety, RBAC & Recycle Bin', () => {
    const { tempDir, paths, logger, db } = createTempSandbox();
    try {
        const mgr = performFirstRunSetup(db, {
            username: 'pvt_mgr4',
            password: 'ManagerPassword2026',
            confirmPassword: 'ManagerPassword2026',
            fullName: 'مدير الشعبة',
            divisionName: 'شعبة الموائع المكمنية',
        });
        createUser(db, mgr.token, {
            username: 'viewer4',
            password: 'ViewerPassword2026',
            full_name: 'مراقب تقارير',
            role_code: 'viewer',
            division_name: 'شعبة الموائع المكمنية',
            job_title: 'مراقب',
        });
        const viewer = loginWithCredentials(db, 'viewer4', 'ViewerPassword2026');
        const emp = createEmployee(db, mgr.token, {
            employee_code: 'EMP-401',
            full_name: 'أحمد جبار عبد الله',
            job_title: 'مهندس مكامن',
            department: 'شعبة الموائع المكمنية',
        });
        // Viewer cannot create correspondence, reports, operations, tasks, or safety records
        assert.throws(() => createCorrespondence(db, viewer.token, {
            reference_number: 'DENIED-01',
            corr_date: '2026-05-01',
            corr_type: 'incoming',
            subject: 'اختبار صلاحية',
            sender: 'أ',
            receiver: 'ب',
        }), (err) => err instanceof AppServiceError && err.statusCode === 403);
        // 1. Archive Report linked to Employee
        const report = createArchiveReport(db, mgr.token, {
            title: 'التقرير السنوي المتكامل لحقل الرميلة',
            reference_number: 'REP-2026-100',
            report_category: 'comprehensive',
            report_date: '2026-05-10',
            entity_section: 'مختبر PVT',
            author: emp.full_name,
            subject: 'نتائج DLE و CME للآبار المنتجة',
            keywords: 'رميلة، تشبع، PVT',
            linked_employee_id: emp.id,
        });
        const repAtt = uploadArchiveReportAttachment(db, paths, mgr.token, {
            report_id: report.id,
            filename: 'annual_report.pdf',
            mimeType: 'application/pdf',
            base64: SAMPLE_PDF_B64,
        });
        const readRep = readArchiveReportAttachment(db, paths, viewer.token, repAtt.id);
        assert.equal(readRep.mimeType, 'application/pdf');
        assert.equal(listArchiveReports(db, viewer.token, { search: 'تشبع' }).total, 1);
        assert.equal(getArchiveReportDetail(db, viewer.token, report.id).attachments.length, 1);
        // 2. Correspondence + overdue detection + action log + WIA scanned PDF attachment
        const corr = createCorrespondence(db, mgr.token, {
            reference_number: 'CORR-2026-55',
            corr_date: '2025-01-10',
            corr_type: 'official_letter',
            subject: 'إرسال نتائج فحص عينات قاع البئر',
            sender: 'قسم المختبرات',
            receiver: 'هيئة الحقول',
            priority: 'urgent',
            due_date: '2025-01-20',
            follow_up_status: 'open',
            linked_employee_id: emp.id,
            linked_report_id: report.id,
        });
        assert.equal(corr.is_overdue, true);
        addCorrespondenceActionLog(db, mgr.token, corr.id, {
            action_title: 'إحالة إلى وحدة التحاليل لإرفاق الجدول',
            follow_up_status: 'in_progress',
            action_by: mgr.user.full_name,
        });
        const scanAtt = uploadCorrespondenceAttachment(db, paths, mgr.token, {
            correspondence_id: corr.id,
            source_kind: 'wia_scan',
            filename: 'scanned_letter.pdf',
            mimeType: 'application/pdf',
            base64: SAMPLE_PDF_B64,
        });
        assert.equal(scanAtt.source_kind, 'wia_scan');
        const corrDetail = getCorrespondenceDetail(db, viewer.token, corr.id);
        assert.equal(corrDetail.logs.length, 2);
        assert.equal(corrDetail.attachments.length, 1);
        assert.equal(readCorrespondenceAttachment(db, paths, viewer.token, scanAtt.id).filename, 'scanned_letter.pdf');
        assert.equal(listCorrespondence(db, viewer.token, { overdueOnly: true }).total, 1);
        // 3. Daily Operations + date range & employee filters + attachment
        const op = createDailyOperation(db, mgr.token, {
            operation_date: '2026-05-12',
            operation_type_code: 'pvt_testing',
            work_description: 'تشغيل خلية الضغط والحجم والحرارة لفحص عينة R-14',
            responsible_employee_id: emp.id,
            execution_time: '09:00 - 12:30',
            status: 'completed',
        });
        const opAtt = uploadOperationAttachment(db, paths, mgr.token, {
            operation_id: op.id,
            filename: 'daily_sheet.png',
            mimeType: 'image/png',
            base64: SAMPLE_PNG_B64,
        });
        assert.equal(listDailyOperations(db, viewer.token, {
            dateFrom: '2026-05-01',
            dateTo: '2026-05-31',
            employeeId: emp.id,
        }).total, 1);
        assert.equal(getDailyOperationDetail(db, viewer.token, op.id).attachments.length, 1);
        assert.equal(readOperationAttachment(db, paths, viewer.token, opAtt.id).mimeType, 'image/png');
        // 4. Meetings & Tasks (employee + group + overdue + auto 100% progress)
        const meeting = createMeeting(db, mgr.token, {
            title: 'اجتماع مراجعة معايرة أجهزة الضغط العالي',
            meeting_datetime: '2099-06-01T10:00',
            location: 'قاعة الاجتماعات',
            organizer: 'مدير الشعبة',
            decisions: 'اعتماد خطة المعايرة الفصلية',
        });
        uploadMeetingAttachment(db, paths, mgr.token, {
            meeting_id: meeting.id,
            filename: 'agenda.pdf',
            mimeType: 'application/pdf',
            base64: SAMPLE_PDF_B64,
        });
        assert.equal(listMeetings(db, viewer.token, {}).total, 1);
        assert.equal(getMeetingDetail(db, viewer.token, meeting.id).attachments.length, 1);
        const overdueTask = createTask(db, mgr.token, {
            title: 'جرد أسطوانات الشحن المنتهية',
            assigned_to_type: 'employee',
            assigned_employee_id: emp.id,
            priority: 'high',
            due_date: '2025-02-01',
            status: 'in_progress',
            progress_percent: 45,
        });
        assert.equal(overdueTask.is_overdue, true);
        const groupTask = createTask(db, mgr.token, {
            title: 'تحديث سجلات السلامة الأسبوعية',
            assigned_to_type: 'group',
            assigned_group_name: 'فريق الجودة والسلامة',
            due_date: '2099-07-01',
            status: 'pending',
            progress_percent: 20,
        });
        const completedTask = updateTask(db, mgr.token, groupTask.id, {
            title: groupTask.title,
            assigned_to_type: 'group',
            assigned_group_name: 'فريق الجودة والسلامة',
            priority: 'medium',
            due_date: '2099-07-01',
            status: 'completed',
            progress_percent: 20,
        });
        assert.equal(completedTask.progress_percent, 100);
        assert.equal(listTasks(db, viewer.token, { overdueOnly: true }).total, 1);
        // 5. Safety Record + critical alert + attachment
        const safety = createSafetyRecord(db, mgr.token, {
            record_type: 'incident',
            severity: 'critical',
            record_date: '2026-05-14',
            location: 'مختبر الضغط العالي',
            description: 'تسرب طفيف في صمام خط النيتروجين أثناء الاختبار',
            responsible_person: emp.full_name,
            corrective_actions: 'عزل الخط واستبدال الصمام فوراً',
            status: 'open',
        });
        const safetyAtt = uploadSafetyAttachment(db, paths, mgr.token, {
            safety_record_id: safety.id,
            filename: 'valve_photo.png',
            mimeType: 'image/png',
            base64: SAMPLE_PNG_B64,
        });
        assert.equal(listSafetyRecords(db, viewer.token, { severity: 'critical' }).total, 1);
        assert.equal(getSafetyRecordDetail(db, viewer.token, safety.id).attachments.length, 1);
        assert.equal(readSafetyAttachment(db, paths, viewer.token, safetyAtt.id).mimeType, 'image/png');
        // Dashboard KPIs & Notifications reflect Phase 4 alerts
        const dash = getDashboardSummary(db, paths, logger, mgr.token);
        assert.equal(dash.openCorrespondenceCount, 1);
        assert.equal(dash.overdueCorrespondenceCount, 1);
        assert.equal(dash.reportsArchiveCount, 1);
        assert.equal(dash.dailyOperationsCount, 1);
        assert.equal(dash.upcomingMeetingsCount, 1);
        assert.equal(dash.openTasksCount, 1);
        assert.equal(dash.overdueTasksCount, 1);
        assert.equal(dash.openSafetyRecordsCount, 1);
        assert.equal(dash.criticalSafetyCount, 1);
        assert.equal(dash.notifications.some((n) => n.id === 'correspondence-overdue'), true);
        assert.equal(dash.notifications.some((n) => n.id === 'tasks-overdue'), true);
        assert.equal(dash.notifications.some((n) => n.id === 'safety-critical-open'), true);
        // Soft-delete -> Recycle Bin -> Restore -> Purge with physical file unlinking
        const corrStoredPath = path.join(paths.correspondenceFilesDir, scanAtt.stored_filename);
        assert.equal(fs.existsSync(corrStoredPath), true);
        softDeleteCorrespondence(db, mgr.token, corr.id);
        softDeleteArchiveReport(db, mgr.token, report.id);
        softDeleteDailyOperation(db, mgr.token, op.id);
        softDeleteMeeting(db, mgr.token, meeting.id);
        softDeleteTask(db, mgr.token, overdueTask.id);
        softDeleteSafetyRecord(db, mgr.token, safety.id);
        const bin = listRecycleBinItems(db, mgr.token);
        assert.equal(bin.length, 6);
        restoreRecycleBinItem(db, mgr.token, 'safety_record', safety.id);
        assert.equal(listSafetyRecords(db, viewer.token, {}).total, 1);
        softDeleteSafetyRecord(db, mgr.token, safety.id);
        purgeRecycleBinItem(db, mgr.token, 'correspondence', corr.id, paths);
        assert.equal(fs.existsSync(corrStoredPath), false);
        purgeRecycleBinItem(db, mgr.token, 'archive_report', report.id, paths);
        purgeRecycleBinItem(db, mgr.token, 'daily_operation', op.id, paths);
        purgeRecycleBinItem(db, mgr.token, 'meeting', meeting.id, paths);
        purgeRecycleBinItem(db, mgr.token, 'task', overdueTask.id, paths);
        purgeRecycleBinItem(db, mgr.token, 'safety_record', safety.id, paths);
        assert.equal(listRecycleBinItems(db, mgr.token).length, 0);
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
