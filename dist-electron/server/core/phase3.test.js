import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { openDatabase } from './db/connection.js';
import { getAppliedMigrationsCount, runMigrations } from './db/migrator.js';
import { FileLogger } from './logger.js';
import { resolveDataPaths } from './paths.js';
import { loginWithCredentials, performFirstRunSetup } from './services/authService.js';
import { executeBulkImportFile, generateBulkImportTemplate, validateBulkImportFile, } from './services/bulkImportService.js';
import { getDashboardSummary } from './services/dashboardService.js';
import { getEmployeeDigitalFileSummary, getUserFilePermissionPolicy, listAllUserFilePermissionPolicies, listEmployeeDocRequirements, readEmployeeDocumentFile, setEmployeeDocRequirement, setUserFilePermissionPolicy, softDeleteEmployeeDocument, updateEmployeeDocument, uploadEmployeeDocument, } from './services/employeeFilesService.js';
import { createEmployee, createEmployeeCourse, createEmployeeLeave, createOfficialHoliday, getEmployeeDetail, getHrReportsData, listAttendance, listEmployeeCourses, listEmployeeLeaves, listEmployees, listOfficialHolidays, recordEmployeeTransfer, softDeleteEmployee, softDeleteOfficialHoliday, updateEmployeeLeaveStatus, upsertAttendanceRecord, } from './services/employeesService.js';
import { addEquipmentMaintenance, addEquipmentSparePart, addEquipmentTransfer, createEquipment, createEquipmentFault, deleteEquipmentAttachment, getEquipmentDetail, listEquipment, readEquipmentAttachmentFile, softDeleteEquipment, updateEquipmentFaultStatus, uploadEquipmentAttachment, } from './services/equipmentService.js';
import { listFields, listWells } from './services/fieldsWellsService.js';
import { createInventoryItem, getInventoryItemDetail, listInventoryItems, listRecentInventoryTransactions, readInventorySdsFile, recordInventoryTransaction, softDeleteInventoryItem, uploadInventorySds, } from './services/inventoryService.js';
import { listRecycleBinItems, purgeRecycleBinItem, restoreRecycleBinItem, } from './services/recycleBinService.js';
import { createUser } from './services/usersService.js';
import { AppServiceError } from './types.js';
function createTempSandbox() {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvt-phase3-test-'));
    const paths = resolveDataPaths(tempDir);
    const logger = new FileLogger(paths.dataDir);
    const db = openDatabase(paths.dbPath);
    runMigrations(db, logger);
    return { tempDir, paths, logger, db };
}
test('Phase 3 migration 004 starts with zero operational rows and seeds reference requirements/lookups', () => {
    const { tempDir, paths, db } = createTempSandbox();
    try {
        assert.equal(getAppliedMigrationsCount(db), 6);
        const manager = performFirstRunSetup(db, {
            username: 'phase3_mgr',
            password: 'Phase3Manager2026!',
            confirmPassword: 'Phase3Manager2026!',
            fullName: 'مدير الشعبة',
            divisionName: 'شعبة الموائع المكمنية',
        });
        assert.equal(listEmployees(db, manager.token, {}).total, 0);
        assert.equal(listOfficialHolidays(db, manager.token).length, 0);
        assert.equal(listEquipment(db, manager.token, {}).total, 0);
        assert.equal(listInventoryItems(db, manager.token, {}).total, 0);
        const docReqs = listEmployeeDocRequirements(db, manager.token);
        assert.equal(docReqs.length >= 5, true);
        assert.equal(docReqs.some((r) => r.is_required), true);
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
test('Phase 3 HR workflow: Employees, Transfers, Attendance, Leave Balances, Courses, Holidays, Reports & Digital File 2D Permissions', () => {
    const { tempDir, paths, logger, db } = createTempSandbox();
    try {
        const manager = performFirstRunSetup(db, {
            username: 'hr_mgr',
            password: 'HrManager2026!',
            confirmPassword: 'HrManager2026!',
            fullName: 'مدير الشعبة',
            divisionName: 'شعبة الموائع المكمنية (PVT)',
        });
        const engUser = createUser(db, manager.token, {
            username: 'hr_eng',
            password: 'HrEngineer2026!',
            full_name: 'المهندس سامر',
            role_code: 'engineer',
            division_name: 'شعبة الموائع المكمنية',
            job_title: 'مهندس مختبر',
        });
        const viewerUser = createUser(db, manager.token, {
            username: 'hr_view',
            password: 'HrViewer2026!',
            full_name: 'مطلع جودة',
            role_code: 'viewer',
            division_name: 'شعبة الموائع المكمنية',
            job_title: 'مراقب',
        });
        const engineer = loginWithCredentials(db, 'hr_eng', 'HrEngineer2026!');
        const viewer = loginWithCredentials(db, 'hr_view', 'HrViewer2026!');
        // Viewer & default Engineer cannot create employees (RBAC check)
        assert.throws(() => createEmployee(db, viewer.token, {
            employee_code: 'EMP-BLK',
            full_name: 'محاولة غير مصرحة',
        }), (err) => err instanceof AppServiceError && err.statusCode === 403);
        assert.throws(() => createEmployee(db, engineer.token, {
            employee_code: 'EMP-BLK2',
            full_name: 'محاولة مهندس غير مخول',
        }), (err) => err instanceof AppServiceError && err.statusCode === 403);
        const emp1 = createEmployee(db, manager.token, {
            employee_code: 'EMP-101',
            full_name: 'حيدر عبد الكريم جاسم محمد',
            job_title: 'مهندس فحوصات PVT',
            department: 'مختبر الموائع المكمنية (PVT)',
            specialty: 'هندسة نفط',
            academic_qualification: 'ماجستير',
            hire_date: '2021-03-15',
            annual_leave_balance: 30,
            sick_leave_balance: 15,
        });
        const emp2 = createEmployee(db, manager.token, {
            employee_code: 'EMP-102',
            full_name: 'زينب مهدي صالح علي',
            job_title: 'كيميائي أقدم',
            department: 'وحدة التحاليل الكيميائية',
            annual_leave_balance: 30,
            sick_leave_balance: 15,
        });
        // Duplicate employee_code rejected
        assert.throws(() => createEmployee(db, manager.token, {
            employee_code: 'emp-101',
            full_name: 'اسم مكرر بالرمز',
        }), (err) => err instanceof AppServiceError && err.statusCode === 409);
        // Job transfer updates employee department/title/status and adds transfer record
        const transfer = recordEmployeeTransfer(db, manager.token, emp1.id, {
            transfer_type: 'promotion',
            to_department: 'مختبر الموائع المكمنية (PVT)',
            to_job_title: 'رئيس مهندسين أقدم',
            new_status: 'active',
            effective_date: '2026-02-01',
            order_number: 'ORD-442',
        });
        assert.equal(transfer.to_job_title, 'رئيس مهندسين أقدم');
        assert.equal(getEmployeeDetail(db, manager.token, emp1.id).employee.job_title, 'رئيس مهندسين أقدم');
        // Attendance upsert
        const att = upsertAttendanceRecord(db, manager.token, {
            employee_id: emp1.id,
            attendance_date: '2026-06-15',
            status: 'present',
            check_in_time: '08:00',
            check_out_time: '15:00',
        });
        assert.equal(att.status, 'present');
        assert.equal(listAttendance(db, viewer.token, { employeeId: emp1.id }).length, 1);
        // Leaves automatically deduct annual balance on approval & restore on cancellation
        const annualLeave = createEmployeeLeave(db, manager.token, {
            employee_id: emp1.id,
            leave_type_code: 'ANNUAL',
            start_date: '2026-07-01',
            end_date: '2026-07-05',
            status: 'approved',
            reason: 'إجازة اعتيادية',
        });
        assert.equal(annualLeave.duration_days, 5);
        assert.equal(getEmployeeDetail(db, manager.token, emp1.id).employee.annual_leave_balance, 25);
        updateEmployeeLeaveStatus(db, manager.token, annualLeave.id, 'cancelled');
        assert.equal(getEmployeeDetail(db, manager.token, emp1.id).employee.annual_leave_balance, 30);
        assert.equal(listEmployeeLeaves(db, viewer.token, { employeeId: emp1.id }).length, 1);
        // Courses & Official Holidays
        createEmployeeCourse(db, manager.token, {
            employee_id: emp1.id,
            course_title: 'تشغيل منظومة DLE المتقدمة',
            provider: 'معهد التدريب النفطي',
            start_date: '2026-04-10',
            duration_hours: 30,
            certificate_status: 'completed',
        });
        assert.equal(listEmployeeCourses(db, viewer.token, emp1.id).length, 1);
        const holiday = createOfficialHoliday(db, manager.token, {
            title: 'عيد الفطر المبارك',
            holiday_date: '2026-03-30',
            holiday_type: 'religious',
        });
        assert.equal(listOfficialHolidays(db, viewer.token).length, 1);
        // HR Report data
        const reportData = getHrReportsData(db, manager.token, {});
        assert.equal(reportData.employees.length, 2);
        assert.equal(reportData.leaves.length, 1);
        assert.equal(reportData.courses.length, 1);
        // --- Employee Digital File: Auto-derived naming, checklist, expiry & strict 2D permissions ---
        const validPdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF').toString('base64');
        // Manager uploads expired NATIONAL_ID for emp1 (name derived automatically from doc type + employee name)
        const doc1 = uploadEmployeeDocument(db, paths, manager.token, {
            employee_id: emp1.id,
            doc_type_code: 'NATIONAL_ID',
            issue_date: '2020-01-01',
            expiry_date: '2024-01-01', // expired
            filename: 'id.pdf',
            mimeType: 'application/pdf',
            base64Data: validPdfBase64,
        });
        assert.equal(doc1.expiry_state, 'expired');
        assert.ok(doc1.derived_document_name.includes('البطاقة الوطنية الموحدة'));
        assert.ok(doc1.derived_document_name.includes(emp1.full_name));
        // Upload PASSPORT for emp1 (no expiry) and check missing required tracker updates
        const doc2 = uploadEmployeeDocument(db, paths, manager.token, {
            employee_id: emp1.id,
            doc_type_code: 'PASSPORT',
            filename: 'passport.pdf',
            mimeType: 'application/pdf',
            base64Data: validPdfBase64,
        });
        assert.equal(doc2.expiry_state, 'no_expiry');
        // Toggle MEDICAL_FIT requirement dynamically
        setEmployeeDocRequirement(db, manager.token, 'MEDICAL_FIT', true);
        const mgrSummary = getEmployeeDigitalFileSummary(db, manager.token, emp1.id);
        assert.equal(mgrSummary.missingRequiredTypes.some((m) => m.doc_type_code === 'MEDICAL_FIT'), true);
        assert.equal(mgrSummary.missingRequiredTypes.some((m) => m.doc_type_code === 'NATIONAL_ID'), false);
        // Non-manager defaults to NO digital file access until Manager configures 2D policy
        assert.throws(() => readEmployeeDocumentFile(db, paths, engineer.token, doc1.id, 'view'), (err) => err instanceof AppServiceError && err.statusCode === 403);
        const engDefaultSummary = getEmployeeDigitalFileSummary(db, engineer.token, emp1.id);
        assert.equal(engDefaultSummary.documents.length, 0);
        assert.equal(engDefaultSummary.effectivePermissions.can_view, false);
        // Configure 2D permission matrix for engineer:
        // Actions: view=true, add=true, edit=true, download=false, print=true, delete=false
        // Employee Scope: departments -> ['مختبر الموائع المكمنية (PVT)'] (allows emp1, blocks emp2)
        // Doc Type Scope: specific_types -> ['NATIONAL_ID', 'TRAINING_CERT'] (allows NATIONAL_ID, hides PASSPORT)
        setUserFilePermissionPolicy(db, manager.token, engUser.id, {
            can_view: true,
            can_add: true,
            can_edit: true,
            can_delete: false,
            can_download: false,
            can_print: true,
            employee_scope_mode: 'departments',
            allowed_employee_ids: [],
            allowed_departments: ['مختبر الموائع المكمنية (PVT)'],
            doc_type_scope_mode: 'specific_types',
            allowed_doc_types: ['NATIONAL_ID', 'TRAINING_CERT'],
        });
        assert.equal(listAllUserFilePermissionPolicies(db, manager.token).length, 3);
        assert.equal(getUserFilePermissionPolicy(db, manager.token, engUser.id).can_print, true);
        // Non-manager cannot manage 2D permissions matrix
        assert.throws(() => setUserFilePermissionPolicy(db, engineer.token, viewerUser.id, {
            can_view: true,
            can_add: false,
            can_edit: false,
            can_delete: false,
            can_download: false,
            can_print: false,
            employee_scope_mode: 'all',
            allowed_employee_ids: [],
            allowed_departments: [],
            doc_type_scope_mode: 'all',
            allowed_doc_types: [],
        }), (err) => err instanceof AppServiceError && err.statusCode === 403);
        // Engineer can view NATIONAL_ID on emp1, but PASSPORT is filtered out by Doc Type scope!
        const engEmp1Summary = getEmployeeDigitalFileSummary(db, engineer.token, emp1.id);
        assert.equal(engEmp1Summary.documents.length, 1);
        assert.equal(engEmp1Summary.documents[0].doc_type_code, 'NATIONAL_ID');
        assert.equal(engEmp1Summary.effectivePermissions.can_download, false);
        assert.equal(engEmp1Summary.effectivePermissions.can_print, true);
        // Engineer CAN view & print doc1 (NATIONAL_ID), but CANNOT download doc1 (`can_download: false`) or view doc2 (`PASSPORT`)
        assert.equal(readEmployeeDocumentFile(db, paths, engineer.token, doc1.id, 'view').buffer.length > 0, true);
        assert.equal(readEmployeeDocumentFile(db, paths, engineer.token, doc1.id, 'print').buffer.length > 0, true);
        assert.throws(() => readEmployeeDocumentFile(db, paths, engineer.token, doc1.id, 'download'), (err) => err instanceof AppServiceError && err.statusCode === 403);
        assert.throws(() => readEmployeeDocumentFile(db, paths, engineer.token, doc2.id, 'view'), (err) => err instanceof AppServiceError && err.statusCode === 403);
        // Engineer CANNOT add PASSPORT (outside doc_type scope) or upload for emp2 (outside department scope)
        assert.throws(() => uploadEmployeeDocument(db, paths, engineer.token, {
            employee_id: emp1.id,
            doc_type_code: 'PASSPORT',
            filename: 'blocked.pdf',
            mimeType: 'application/pdf',
            base64Data: validPdfBase64,
        }), (err) => err instanceof AppServiceError && err.statusCode === 403);
        assert.throws(() => uploadEmployeeDocument(db, paths, engineer.token, {
            employee_id: emp2.id,
            doc_type_code: 'NATIONAL_ID',
            filename: 'blocked-dept.pdf',
            mimeType: 'application/pdf',
            base64Data: validPdfBase64,
        }), (err) => err instanceof AppServiceError && err.statusCode === 403);
        // Engineer CAN add TRAINING_CERT on emp1 and edit NATIONAL_ID dates, but CANNOT delete (`can_delete: false`)
        const doc3 = uploadEmployeeDocument(db, paths, engineer.token, {
            employee_id: emp1.id,
            doc_type_code: 'TRAINING_CERT',
            filename: 'cert.pdf',
            mimeType: 'application/pdf',
            base64Data: validPdfBase64,
        });
        assert.ok(doc3.derived_document_name.includes(emp1.full_name));
        const updatedDoc1 = updateEmployeeDocument(db, engineer.token, doc1.id, {
            issue_date: '2026-01-01',
            expiry_date: '2035-01-01',
            notes: 'مجددة',
        });
        assert.equal(updatedDoc1.expiry_state, 'valid');
        assert.throws(() => softDeleteEmployeeDocument(db, engineer.token, doc3.id), (err) => err instanceof AppServiceError && err.statusCode === 403);
        // Dashboard HR alerts count missing mandatory docs across employees
        const dash = getDashboardSummary(db, paths, logger, manager.token);
        assert.equal(dash.employeesCount, 2);
        assert.ok((dash.missingEmpDocsEmployeesCount ?? 0) >= 1);
        // Soft-delete document, holiday, and employee -> Recycle Bin restore + purge disk cleanup
        softDeleteEmployeeDocument(db, manager.token, doc3.id);
        softDeleteOfficialHoliday(db, manager.token, holiday.id);
        softDeleteEmployee(db, manager.token, emp2.id);
        const bin = listRecycleBinItems(db, manager.token);
        assert.equal(bin.length, 3);
        restoreRecycleBinItem(db, manager.token, 'official_holiday', holiday.id);
        restoreRecycleBinItem(db, manager.token, 'employee', emp2.id);
        assert.equal(listRecycleBinItems(db, manager.token).length, 1);
        const diskPathBeforePurge = path.join(paths.hrFilesDir, doc3.stored_filename);
        assert.equal(fs.existsSync(diskPathBeforePurge), true);
        purgeRecycleBinItem(db, manager.token, 'employee_document', doc3.id, paths);
        assert.equal(fs.existsSync(diskPathBeforePurge), false);
        assert.equal(listRecycleBinItems(db, manager.token).length, 0);
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
test('Phase 3 Equipment & Inventory workflows: Maintenance/Calibration alerts, Transfers, Faults, Stock ledger negative-block, Chemical SDS & Recycle Bin', () => {
    const { tempDir, paths, logger, db } = createTempSandbox();
    try {
        const manager = performFirstRunSetup(db, {
            username: 'lab_ops_mgr',
            password: 'LabOpsManager2026!',
            confirmPassword: 'LabOpsManager2026!',
            fullName: 'مدير الشعبة',
            divisionName: 'شعبة الموائع المكمنية',
        });
        const emp = createEmployee(db, manager.token, {
            employee_code: 'EMP-200',
            full_name: 'أحمد قاسم هادي',
            department: 'مختبر PVT',
        });
        // --- Equipment Registry & Sub-modules ---
        const eq = createEquipment(db, manager.token, {
            asset_id: 'EQ-PVT-01',
            name: 'جهاز قياس اللزوجة والضغط العالي (Viscometer)',
            manufacturer: 'Vinci Technologies',
            model: 'PVT-3000',
            serial_number: 'VNC-88412',
            location: 'قاعة الفحوصات الرئيسية',
            responsible_employee_id: emp.id,
            next_maintenance_date: '2024-05-01', // overdue
            next_calibration_date: '2035-01-01',
        });
        assert.equal(eq.maintenance_alert_state, 'overdue');
        assert.equal(eq.responsible_name, emp.full_name);
        // Maintenance updates next_maintenance_date & operational_status
        addEquipmentMaintenance(db, manager.token, eq.id, {
            record_type: 'periodic_maintenance',
            execution_date: '2026-06-01',
            next_due_date: '2035-06-01',
            executing_party: 'شعبة الصيانة المركزية',
            work_description: 'تنظيف الحجرة وتبديل حلقات الإحكام',
            post_service_status: 'operational',
            cost: 250000,
        });
        addEquipmentTransfer(db, manager.token, eq.id, {
            to_location: 'مختبر اللزوجة والكثافة',
            transfer_date: '2026-06-02',
        });
        const fault = createEquipmentFault(db, manager.token, eq.id, {
            fault_date: '2026-06-03',
            severity: 'high',
            title: 'تذبذب قراءة محول الضغط',
        });
        updateEquipmentFaultStatus(db, manager.token, fault.id, {
            resolution_status: 'resolved',
            resolved_date: '2026-06-04',
            action_taken: 'إعادة توصيل الكابل والمعايرة',
        });
        addEquipmentSparePart(db, manager.token, eq.id, {
            part_name: 'طقم حلقات Viton للضغط العالي',
            part_number: 'VT-15K',
            quantity: 4,
            unit: 'طقم',
        });
        const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF').toString('base64');
        const eqAtt = uploadEquipmentAttachment(db, paths, manager.token, {
            equipment_id: eq.id,
            attachment_category: 'certificate',
            filename: 'calib-2026.pdf',
            mimeType: 'application/pdf',
            base64Data: validPdf,
        });
        assert.equal(readEquipmentAttachmentFile(db, paths, manager.token, eqAtt.id).buffer.toString('utf8').startsWith('%PDF-'), true);
        const eqDetail = getEquipmentDetail(db, manager.token, eq.id);
        assert.equal(eqDetail.equipment.location, 'مختبر اللزوجة والكثافة');
        assert.equal(eqDetail.equipment.maintenance_alert_state, 'ok');
        assert.equal(eqDetail.maintenance.length, 1);
        assert.equal(eqDetail.transfers.length, 1);
        assert.equal(eqDetail.faults[0].resolution_status, 'resolved');
        assert.equal(eqDetail.spareParts.length, 1);
        assert.equal(eqDetail.attachments.length, 1);
        deleteEquipmentAttachment(db, paths, manager.token, eqAtt.id);
        assert.equal(getEquipmentDetail(db, manager.token, eq.id).attachments.length, 0);
        // --- Inventory & Chemical Safety ---
        const chemItem = createInventoryItem(db, manager.token, {
            item_code: 'CHEM-TOL-01',
            name: 'تولوين مختبري عالي النقاوة (Toluene)',
            category_code: 'CHEMICALS',
            current_quantity: 20,
            unit_of_measure: 'لتر',
            min_stock_threshold: 10,
            storage_location: 'خزانة المذيبات القابلة للاشتعال',
            expiry_date: '2024-01-01', // expired alert
            is_chemical: true,
            hazard_classifications: ['flammable', 'toxic'],
        });
        assert.equal(chemItem.is_chemical, 1);
        assert.equal(chemItem.expiry_alert_state, 'expired');
        assert.equal(chemItem.low_stock_alert, false);
        // Stock out 15 leaves 5 -> triggers low_stock_alert (<= 10)
        const afterOut = recordInventoryTransaction(db, manager.token, chemItem.id, {
            transaction_type: 'stock_out',
            quantity: 15,
            reference_no: 'LAB-REQ-99',
        });
        assert.equal(afterOut.item.current_quantity, 5);
        assert.equal(afterOut.item.low_stock_alert, true);
        // Prevent negative stock when stock_out exceeds current_quantity
        assert.throws(() => recordInventoryTransaction(db, manager.token, chemItem.id, {
            transaction_type: 'stock_out',
            quantity: 10,
        }), (err) => err instanceof AppServiceError && err.statusCode === 400);
        // Stock return restores balance
        const afterReturn = recordInventoryTransaction(db, manager.token, chemItem.id, {
            transaction_type: 'return',
            quantity: 8,
        });
        assert.equal(afterReturn.item.current_quantity, 13);
        assert.equal(listRecentInventoryTransactions(db, manager.token).length, 3);
        // SDS Upload & Read (confined in inventorySdsDir)
        const afterSds = uploadInventorySds(db, paths, manager.token, chemItem.id, {
            filename: 'toluene-sds.pdf',
            mimeType: 'application/pdf',
            base64Data: validPdf,
        });
        assert.equal(afterSds.sds_original_filename, 'toluene-sds.pdf');
        assert.equal(readInventorySdsFile(db, paths, manager.token, chemItem.id).buffer.toString('utf8').startsWith('%PDF-'), true);
        assert.equal(getInventoryItemDetail(db, manager.token, chemItem.id).transactions.length, 3);
        // Dashboard checks inventory alerts
        const dash = getDashboardSummary(db, paths, logger, manager.token);
        assert.equal(dash.equipmentCount, 1);
        assert.equal(dash.inventoryItemsCount, 1);
        assert.equal(dash.inventoryAlertsCount, 1);
        // Soft delete & restore equipment & inventory
        softDeleteEquipment(db, manager.token, eq.id);
        softDeleteInventoryItem(db, manager.token, chemItem.id);
        assert.equal(listRecycleBinItems(db, manager.token).length, 2);
        restoreRecycleBinItem(db, manager.token, 'equipment', eq.id);
        restoreRecycleBinItem(db, manager.token, 'inventory_item', chemItem.id);
        assert.equal(listRecycleBinItems(db, manager.token).length, 0);
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
async function buildWorkbookBase64(headers, rows) {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('البيانات');
    sheet.addRow(headers);
    for (const r of rows) {
        sheet.addRow(r);
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return buf.toString('base64');
}
test('Phase 3 Excel Bulk Import: Template download, row-level Arabic validation errors, and atomic commit across all 4 entities', async () => {
    const { tempDir, db } = createTempSandbox();
    try {
        const manager = performFirstRunSetup(db, {
            username: 'bulk_mgr',
            password: 'BulkManager2026!',
            confirmPassword: 'BulkManager2026!',
            fullName: 'مدير الشعبة',
            divisionName: 'شعبة الموائع المكمنية',
        });
        // 1. Download templates for all 4 entities and verify valid XLSX signature
        for (const entityType of ['employees', 'fields_wells', 'equipment', 'inventory']) {
            const tpl = await generateBulkImportTemplate(db, manager.token, entityType);
            assert.ok(tpl.filename.endsWith('.xlsx'));
            assert.equal(tpl.buffer[0], 0x50);
            assert.equal(tpl.buffer[1], 0x4b);
        }
        // 2. Invalid Employees Excel returns Arabic per-row errors and blocks executeBulkImportFile
        const invalidEmpXlsx = await buildWorkbookBase64(['الرقم الوظيفي *', 'الاسم الرباعي *', 'تاريخ التعيين'], [
            ['BAD CODE', 'أ', 'not-a-date'],
            ['EMP-OK1', 'علي حسن كاظم محمد', '2024-01-10'],
        ]);
        const valInvalid = await validateBulkImportFile(db, manager.token, 'employees', invalidEmpXlsx);
        assert.equal(valInvalid.canCommit, false);
        assert.equal(valInvalid.errors.length >= 3, true);
        assert.equal(valInvalid.errors[0].rowNumber, 2);
        await assert.rejects(() => executeBulkImportFile(db, manager.token, 'employees', invalidEmpXlsx), (err) => err instanceof AppServiceError && err.statusCode === 400);
        // Atomic guarantee: valid row EMP-OK1 was NOT inserted because workbook had errors
        assert.equal(listEmployees(db, manager.token, {}).total, 0);
        // 3. Valid Employees Bulk Import
        const validEmpXlsx = await buildWorkbookBase64([
            'الرقم الوظيفي *',
            'الاسم الرباعي *',
            'العنوان الوظيفي',
            'القسم / الشعبة',
            'تاريخ التعيين',
            'الحالة الوظيفية',
        ], [
            ['EMP-B01', 'كريم فاضل حسن عبود', 'مهندس مكامن', 'مختبر PVT', '2022-05-01', 'على رأس العمل'],
            ['EMP-B02', 'نور الهدى طارق جابر', 'كيميائية', 'المختبر الكيميائي', '2023-09-12', 'active'],
        ]);
        const empExec = await executeBulkImportFile(db, manager.token, 'employees', validEmpXlsx);
        assert.equal(empExec.importedCount, 2);
        assert.equal(listEmployees(db, manager.token, {}).total, 2);
        // 4. Valid Fields & Wells Bulk Import (creates parent fields automatically without duplicates)
        const validFwXlsx = await buildWorkbookBase64(['رمز الحقل *', 'اسم الحقل *', 'موقع الحقل', 'رمز البئر *', 'اسم / رقم البئر *', 'التكوين المكمني'], [
            ['ZBR-01', 'حقل الزبير', 'البصرة', 'ZB-101', 'بئر ZB-101', 'المشرف'],
            ['ZBR-01', 'حقل الزبير', 'البصرة', 'ZB-102', 'بئر ZB-102', 'الزبير'],
        ]);
        const fwExec = await executeBulkImportFile(db, manager.token, 'fields_wells', validFwXlsx);
        assert.equal(fwExec.importedCount, 2);
        assert.equal(fwExec.secondaryImportedCount, 1);
        assert.equal(listFields(db, manager.token, {}).total, 1);
        assert.equal(listWells(db, manager.token, {}).total, 2);
        // 5. Valid Equipment Bulk Import
        const validEqXlsx = await buildWorkbookBase64(['رقم الأصل *', 'اسم الجهاز *', 'الشركة المصنعة', 'الموقع / المختبر', 'الحالة التشغيلية'], [
            ['AST-901', 'خلية توازن الطور (PVT Cell)', 'Chandler', 'قاعة PVT-1', 'operational'],
        ]);
        const eqExec = await executeBulkImportFile(db, manager.token, 'equipment', validEqXlsx);
        assert.equal(eqExec.importedCount, 1);
        assert.equal(listEquipment(db, manager.token, {}).total, 1);
        // 6. Valid Inventory Bulk Import (with chemicals & hazards)
        const validInvXlsx = await buildWorkbookBase64([
            'رمز الصنف *',
            'اسم الصنف / المادة *',
            'رمز التصنيف',
            'الكمية الحالية',
            'وحدة القياس',
            'الحد الأدنى للتنبيه',
            'مادة كيميائية؟',
            'تصنيف المخاطر',
        ], [
            ['INV-N2', 'غاز النيتروجين عالي النقاوة', 'GASES', 6, 'أسطوانة', 2, 'نعم', 'ضغط عالٍ'],
            ['INV-HEP', 'هيبتان قياسي (n-Heptane)', 'CHEMICALS', 15, 'لتر', 5, 'true', 'flammable, toxic'],
        ]);
        const invExec = await executeBulkImportFile(db, manager.token, 'inventory', validInvXlsx);
        assert.equal(invExec.importedCount, 2);
        assert.equal(listInventoryItems(db, manager.token, {}).total, 2);
    }
    finally {
        db.close();
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
