import { deleteLabAttachment, listAttachments, readLabAttachmentFile, uploadLabAttachment, } from '../../server/core/services/attachmentsService.js';
import { queryAuditLogs } from '../../server/core/services/auditService.js';
import { authorizedAdminReset, getBootStatus, getSessionState, lockCurrentSession, loginWithCredentials, logoutCurrentSession, performFirstRunSetup, touchSessionActivity, unlockCurrentSession, } from '../../server/core/services/authService.js';
import { executeBulkImportFile, generateBulkImportTemplate, validateBulkImportFile, } from '../../server/core/services/bulkImportService.js';
import { createCylinder, listCylinders, softDeleteCylinder, updateCylinder, } from '../../server/core/services/cylindersService.js';
import { getDashboardSummary } from '../../server/core/services/dashboardService.js';
import { listAllUserFilePermissionPolicies, listEmployeeDocRequirements, readEmployeeDocumentFile, setEmployeeDocRequirement, setUserFilePermissionPolicy, softDeleteEmployeeDocument, updateEmployeeDocument, uploadEmployeeDocument, } from '../../server/core/services/employeeFilesService.js';
import { createEmployee, createEmployeeCourse, createEmployeeLeave, createOfficialHoliday, getEmployeeDetail, getHrReportsData, listAttendance, listEmployeeCourses, listEmployeeLeaves, listEmployees, listOfficialHolidays, recordEmployeeTransfer, softDeleteEmployee, softDeleteOfficialHoliday, updateEmployee, updateEmployeeLeaveStatus, upsertAttendanceRecord, } from '../../server/core/services/employeesService.js';
import { addEquipmentMaintenance, addEquipmentSparePart, addEquipmentTransfer, createEquipment, createEquipmentFault, deleteEquipmentAttachment, getEquipmentDetail, listEquipment, readEquipmentAttachmentFile, softDeleteEquipment, updateEquipment, updateEquipmentFaultStatus, uploadEquipmentAttachment, } from '../../server/core/services/equipmentService.js';
import { createField, createWell, getFieldDetail, getWellDetail, listFields, listWells, softDeleteField, softDeleteWell, updateField, updateWell, } from '../../server/core/services/fieldsWellsService.js';
import { createInventoryItem, getInventoryItemDetail, listInventoryItems, listRecentInventoryTransactions, readInventorySdsFile, recordInventoryTransaction, softDeleteInventoryItem, updateInventoryItem, uploadInventorySds, } from '../../server/core/services/inventoryService.js';
import { syncLanServerWithSettings } from '../../server/core/services/lanServerService.js';
import { createLookupValue, listLookups, softDeleteLookupValue, updateLookupValue, } from '../../server/core/services/lookupsService.js';
import { comparePvtAnalyses, createPvtAnalysis, getPvtAnalysisDetail, listPvtAnalyses, softDeletePvtAnalysis, updatePvtAnalysis, } from '../../server/core/services/pvtService.js';
import { assertPermission } from '../../server/core/services/rbacService.js';
import { listRecycleBinItems, purgeRecycleBinItem, restoreRecycleBinItem, } from '../../server/core/services/recycleBinService.js';
import { addCustodyTransfer, createSample, getSampleDetail, listSamples, lookupSampleByQrScan, recordSampleQcCheck, softDeleteSample, toggleSampleQr, updateSample, } from '../../server/core/services/samplesService.js';
import { clearOrganizationLogo, getRecentErrorLogs, getSystemSettings, updateSystemSettings, uploadOrganizationLogo, } from '../../server/core/services/settingsService.js';
import { addCorrespondenceActionLog, createCorrespondence, deleteCorrespondenceAttachment, getCorrespondenceDetail, listCorrespondence, readCorrespondenceAttachment, softDeleteCorrespondence, updateCorrespondence, uploadCorrespondenceAttachment, } from '../../server/core/services/correspondenceService.js';
import { listWiaScanners, scanFromWiaDevice, } from '../../server/core/services/scannerService.js';
import { createArchiveReport, deleteArchiveReportAttachment, getArchiveReportDetail, listArchiveReports, readArchiveReportAttachment, softDeleteArchiveReport, updateArchiveReport, uploadArchiveReportAttachment, } from '../../server/core/services/reportsArchiveService.js';
import { createDailyOperation, deleteOperationAttachment, getDailyOperationDetail, listDailyOperations, readOperationAttachment, softDeleteDailyOperation, updateDailyOperation, uploadOperationAttachment, } from '../../server/core/services/operationsService.js';
import { createMeeting, createTask, deleteMeetingAttachment, getMeetingDetail, listMeetings, listTasks, readMeetingAttachment, softDeleteMeeting, softDeleteTask, updateMeeting, updateTask, uploadMeetingAttachment, } from '../../server/core/services/meetingsTasksService.js';
import { createSafetyRecord, deleteSafetyAttachment, getSafetyRecordDetail, listSafetyRecords, readSafetyAttachment, softDeleteSafetyRecord, updateSafetyRecord, uploadSafetyAttachment, } from '../../server/core/services/safetyService.js';
import { createBackupArchive, listBackups, restoreBackupArchive, verifyBackupArchive, } from '../../server/core/services/backupService.js';
import { buildOfficialReportHtml, exportModuleExcel, recordPdfExportAudit, } from '../../server/core/services/reportingService.js';
import { globalSearch } from '../../server/core/services/searchService.js';
import { createUser, getRolesAndPermissionsMatrix, getUserPermissionOverrides, listUsers, setUserPermissionOverrides, softDeleteUser, updateRolePermissions, updateUser, } from '../../server/core/services/usersService.js';
import { AppServiceError, } from '../../server/core/types.js';
function wrapHandler(logger, channel, fn) {
    return async (_event, ...args) => {
        try {
            const data = await fn(...args);
            return { ok: true, data };
        }
        catch (error) {
            if (error instanceof AppServiceError) {
                return {
                    ok: false,
                    error: {
                        message: error.message,
                        code: error.code,
                        statusCode: error.statusCode,
                    },
                };
            }
            logger.error(`ipc.${channel}`, 'Unexpected IPC error', error);
            return {
                ok: false,
                error: {
                    message: 'حدث خطأ غير متوقع أثناء معالجة الطلب.',
                    code: 'INTERNAL_ERROR',
                    statusCode: 500,
                },
            };
        }
    };
}
export function registerIpcHandlers(ipcMain, dbOrHolder, paths, logger, hooks) {
    const dbHolder = 'current' in dbOrHolder ? dbOrHolder : { current: dbOrHolder };
    const getDb = () => dbHolder.current;
    ipcMain.handle('auth:bootStatus', wrapHandler(logger, 'auth:bootStatus', () => getBootStatus(getDb(), paths)));
    ipcMain.handle('auth:firstRunSetup', wrapHandler(logger, 'auth:firstRunSetup', (payload) => performFirstRunSetup(getDb(), payload)));
    ipcMain.handle('auth:login', wrapHandler(logger, 'auth:login', (payload) => loginWithCredentials(getDb(), payload.username, payload.password)));
    ipcMain.handle('auth:session', wrapHandler(logger, 'auth:session', (token) => getSessionState(getDb(), token)));
    ipcMain.handle('auth:heartbeat', wrapHandler(logger, 'auth:heartbeat', (token) => touchSessionActivity(getDb(), token)));
    ipcMain.handle('auth:lock', wrapHandler(logger, 'auth:lock', (token) => lockCurrentSession(getDb(), token)));
    ipcMain.handle('auth:unlock', wrapHandler(logger, 'auth:unlock', (token, password) => unlockCurrentSession(getDb(), token, password)));
    ipcMain.handle('auth:logout', wrapHandler(logger, 'auth:logout', (token) => logoutCurrentSession(getDb(), token)));
    ipcMain.handle('auth:adminReset', wrapHandler(logger, 'auth:adminReset', (token, currentPassword) => authorizedAdminReset(getDb(), token, currentPassword)));
    ipcMain.handle('dashboard:summary', wrapHandler(logger, 'dashboard:summary', (token) => getDashboardSummary(getDb(), paths, logger, token)));
    ipcMain.handle('users:list', wrapHandler(logger, 'users:list', (token, params) => listUsers(getDb(), token, params)));
    ipcMain.handle('users:create', wrapHandler(logger, 'users:create', (token, payload) => createUser(getDb(), token, payload)));
    ipcMain.handle('users:update', wrapHandler(logger, 'users:update', (token, userId, payload) => updateUser(getDb(), token, userId, payload)));
    ipcMain.handle('users:softDelete', wrapHandler(logger, 'users:softDelete', (token, userId) => softDeleteUser(getDb(), token, userId)));
    ipcMain.handle('users:getOverrides', wrapHandler(logger, 'users:getOverrides', (token, userId) => getUserPermissionOverrides(getDb(), token, userId)));
    ipcMain.handle('users:setOverrides', wrapHandler(logger, 'users:setOverrides', (token, userId, overrides) => setUserPermissionOverrides(getDb(), token, userId, overrides)));
    ipcMain.handle('roles:matrix', wrapHandler(logger, 'roles:matrix', (token) => getRolesAndPermissionsMatrix(getDb(), token)));
    ipcMain.handle('roles:update', wrapHandler(logger, 'roles:update', (token, roleCode, permissions) => updateRolePermissions(getDb(), token, roleCode, permissions)));
    ipcMain.handle('lookups:list', wrapHandler(logger, 'lookups:list', (token, params) => listLookups(getDb(), token, params)));
    ipcMain.handle('lookups:create', wrapHandler(logger, 'lookups:create', (token, payload) => createLookupValue(getDb(), token, payload)));
    ipcMain.handle('lookups:update', wrapHandler(logger, 'lookups:update', (token, id, payload) => updateLookupValue(getDb(), token, id, payload)));
    ipcMain.handle('lookups:softDelete', wrapHandler(logger, 'lookups:softDelete', (token, id) => softDeleteLookupValue(getDb(), token, id)));
    ipcMain.handle('audit:list', wrapHandler(logger, 'audit:list', (token, params) => {
        assertPermission(getDb(), token, 'audit.view');
        return queryAuditLogs(getDb(), params);
    }));
    ipcMain.handle('recycle:list', wrapHandler(logger, 'recycle:list', (token) => listRecycleBinItems(getDb(), token)));
    ipcMain.handle('recycle:restore', wrapHandler(logger, 'recycle:restore', (token, entityType, id) => restoreRecycleBinItem(getDb(), token, entityType, id)));
    ipcMain.handle('recycle:purge', wrapHandler(logger, 'recycle:purge', (token, entityType, id) => purgeRecycleBinItem(getDb(), token, entityType, id, paths)));
    ipcMain.handle('settings:get', wrapHandler(logger, 'settings:get', (token) => getSystemSettings(getDb(), paths, token)));
    ipcMain.handle('settings:update', wrapHandler(logger, 'settings:update', (token, payload) => {
        const result = updateSystemSettings(getDb(), paths, token, payload);
        syncLanServerWithSettings(getDb(), paths, logger);
        hooks?.onSettingsChanged?.();
        return getSystemSettings(getDb(), paths, token) || result;
    }));
    ipcMain.handle('settings:uploadLogo', wrapHandler(logger, 'settings:uploadLogo', (token, payload) => uploadOrganizationLogo(getDb(), paths, token, payload)));
    ipcMain.handle('settings:clearLogo', wrapHandler(logger, 'settings:clearLogo', (token) => clearOrganizationLogo(getDb(), paths, token)));
    ipcMain.handle('settings:errorLogs', wrapHandler(logger, 'settings:errorLogs', (token) => getRecentErrorLogs(getDb(), logger, token)));
    // Phase 2: Fields & Wells
    ipcMain.handle('fields:list', wrapHandler(logger, 'fields:list', (token, params) => listFields(getDb(), token, params)));
    ipcMain.handle('fields:detail', wrapHandler(logger, 'fields:detail', (token, fieldId) => getFieldDetail(getDb(), token, fieldId)));
    ipcMain.handle('fields:create', wrapHandler(logger, 'fields:create', (token, payload) => createField(getDb(), token, payload)));
    ipcMain.handle('fields:update', wrapHandler(logger, 'fields:update', (token, fieldId, payload) => updateField(getDb(), token, fieldId, payload)));
    ipcMain.handle('fields:softDelete', wrapHandler(logger, 'fields:softDelete', (token, fieldId) => softDeleteField(getDb(), token, fieldId)));
    ipcMain.handle('wells:list', wrapHandler(logger, 'wells:list', (token, params) => listWells(getDb(), token, params)));
    ipcMain.handle('wells:detail', wrapHandler(logger, 'wells:detail', (token, wellId) => getWellDetail(getDb(), token, wellId)));
    ipcMain.handle('wells:create', wrapHandler(logger, 'wells:create', (token, payload) => createWell(getDb(), token, payload)));
    ipcMain.handle('wells:update', wrapHandler(logger, 'wells:update', (token, wellId, payload) => updateWell(getDb(), token, wellId, payload)));
    ipcMain.handle('wells:softDelete', wrapHandler(logger, 'wells:softDelete', (token, wellId) => softDeleteWell(getDb(), token, wellId)));
    // Phase 2: Cylinders
    ipcMain.handle('cylinders:list', wrapHandler(logger, 'cylinders:list', (token, params) => listCylinders(getDb(), token, params)));
    ipcMain.handle('cylinders:create', wrapHandler(logger, 'cylinders:create', (token, payload) => createCylinder(getDb(), token, payload)));
    ipcMain.handle('cylinders:update', wrapHandler(logger, 'cylinders:update', (token, id, payload) => updateCylinder(getDb(), token, id, payload)));
    ipcMain.handle('cylinders:softDelete', wrapHandler(logger, 'cylinders:softDelete', (token, id) => softDeleteCylinder(getDb(), token, id)));
    // Phase 2: Samples, Chain of Custody, QC & QR
    ipcMain.handle('samples:list', wrapHandler(logger, 'samples:list', (token, params) => listSamples(getDb(), token, params)));
    ipcMain.handle('samples:detail', wrapHandler(logger, 'samples:detail', (token, sampleId) => getSampleDetail(getDb(), token, sampleId)));
    ipcMain.handle('samples:create', wrapHandler(logger, 'samples:create', (token, payload) => createSample(getDb(), token, payload)));
    ipcMain.handle('samples:update', wrapHandler(logger, 'samples:update', (token, sampleId, payload) => updateSample(getDb(), token, sampleId, payload)));
    ipcMain.handle('samples:softDelete', wrapHandler(logger, 'samples:softDelete', (token, sampleId) => softDeleteSample(getDb(), token, sampleId)));
    ipcMain.handle('samples:addCustody', wrapHandler(logger, 'samples:addCustody', (token, sampleId, payload) => addCustodyTransfer(getDb(), token, sampleId, payload)));
    ipcMain.handle('samples:recordQc', wrapHandler(logger, 'samples:recordQc', (token, sampleId, payload) => recordSampleQcCheck(getDb(), token, sampleId, payload)));
    ipcMain.handle('samples:toggleQr', wrapHandler(logger, 'samples:toggleQr', (token, sampleId, enabled) => toggleSampleQr(getDb(), token, sampleId, enabled)));
    ipcMain.handle('samples:qrLookup', wrapHandler(logger, 'samples:qrLookup', (token, rawText) => lookupSampleByQrScan(getDb(), token, rawText)));
    // Phase 2: PVT Analyses
    ipcMain.handle('pvt:list', wrapHandler(logger, 'pvt:list', (token, params) => listPvtAnalyses(getDb(), token, params)));
    ipcMain.handle('pvt:detail', wrapHandler(logger, 'pvt:detail', (token, analysisId) => getPvtAnalysisDetail(getDb(), token, analysisId)));
    ipcMain.handle('pvt:compare', wrapHandler(logger, 'pvt:compare', (token, ids) => comparePvtAnalyses(getDb(), token, ids)));
    ipcMain.handle('pvt:create', wrapHandler(logger, 'pvt:create', (token, payload) => createPvtAnalysis(getDb(), token, payload)));
    ipcMain.handle('pvt:update', wrapHandler(logger, 'pvt:update', (token, analysisId, payload) => updatePvtAnalysis(getDb(), token, analysisId, payload)));
    ipcMain.handle('pvt:softDelete', wrapHandler(logger, 'pvt:softDelete', (token, analysisId) => softDeletePvtAnalysis(getDb(), token, analysisId)));
    // Phase 2: Lab Attachments
    ipcMain.handle('attachments:list', wrapHandler(logger, 'attachments:list', (token, entityType, entityId) => listAttachments(getDb(), token, entityType, entityId)));
    ipcMain.handle('attachments:upload', wrapHandler(logger, 'attachments:upload', (token, payload) => uploadLabAttachment(getDb(), paths, token, payload)));
    ipcMain.handle('attachments:download', wrapHandler(logger, 'attachments:download', (token, attachmentId) => {
        const { record, buffer } = readLabAttachmentFile(getDb(), paths, token, attachmentId);
        return {
            record,
            base64Data: buffer.toString('base64'),
        };
    }));
    ipcMain.handle('attachments:delete', wrapHandler(logger, 'attachments:delete', (token, attachmentId) => deleteLabAttachment(getDb(), paths, token, attachmentId)));
    // Phase 3: Employees & HR
    ipcMain.handle('employees:list', wrapHandler(logger, 'employees:list', (token, params) => listEmployees(getDb(), token, params)));
    ipcMain.handle('employees:reports', wrapHandler(logger, 'employees:reports', (token, filters) => getHrReportsData(getDb(), token, filters)));
    ipcMain.handle('employees:detail', wrapHandler(logger, 'employees:detail', (token, employeeId) => getEmployeeDetail(getDb(), token, employeeId)));
    ipcMain.handle('employees:create', wrapHandler(logger, 'employees:create', (token, payload) => createEmployee(getDb(), token, payload)));
    ipcMain.handle('employees:update', wrapHandler(logger, 'employees:update', (token, employeeId, payload) => updateEmployee(getDb(), token, employeeId, payload)));
    ipcMain.handle('employees:softDelete', wrapHandler(logger, 'employees:softDelete', (token, employeeId) => softDeleteEmployee(getDb(), token, employeeId)));
    ipcMain.handle('employees:recordTransfer', wrapHandler(logger, 'employees:recordTransfer', (token, employeeId, payload) => recordEmployeeTransfer(getDb(), token, employeeId, payload)));
    ipcMain.handle('hr:attendanceList', wrapHandler(logger, 'hr:attendanceList', (token, params) => listAttendance(getDb(), token, params)));
    ipcMain.handle('hr:attendanceUpsert', wrapHandler(logger, 'hr:attendanceUpsert', (token, payload) => upsertAttendanceRecord(getDb(), token, payload)));
    ipcMain.handle('hr:leavesList', wrapHandler(logger, 'hr:leavesList', (token, params) => listEmployeeLeaves(getDb(), token, params)));
    ipcMain.handle('hr:leavesCreate', wrapHandler(logger, 'hr:leavesCreate', (token, payload) => createEmployeeLeave(getDb(), token, payload)));
    ipcMain.handle('hr:leavesUpdateStatus', wrapHandler(logger, 'hr:leavesUpdateStatus', (token, leaveId, status) => updateEmployeeLeaveStatus(getDb(), token, leaveId, status)));
    ipcMain.handle('hr:coursesList', wrapHandler(logger, 'hr:coursesList', (token, employeeId) => listEmployeeCourses(getDb(), token, employeeId)));
    ipcMain.handle('hr:coursesCreate', wrapHandler(logger, 'hr:coursesCreate', (token, payload) => createEmployeeCourse(getDb(), token, payload)));
    ipcMain.handle('hr:holidaysList', wrapHandler(logger, 'hr:holidaysList', (token) => listOfficialHolidays(getDb(), token)));
    ipcMain.handle('hr:holidaysCreate', wrapHandler(logger, 'hr:holidaysCreate', (token, payload) => createOfficialHoliday(getDb(), token, payload)));
    ipcMain.handle('hr:holidaysSoftDelete', wrapHandler(logger, 'hr:holidaysSoftDelete', (token, holidayId) => softDeleteOfficialHoliday(getDb(), token, holidayId)));
    // Phase 3: Employee Digital File & 2D Permissions
    ipcMain.handle('hr:docRequirementsList', wrapHandler(logger, 'hr:docRequirementsList', (token) => listEmployeeDocRequirements(getDb(), token)));
    ipcMain.handle('hr:docRequirementSet', wrapHandler(logger, 'hr:docRequirementSet', (token, code, isRequired) => setEmployeeDocRequirement(getDb(), token, code, isRequired)));
    ipcMain.handle('hr:filePermissionsList', wrapHandler(logger, 'hr:filePermissionsList', (token) => listAllUserFilePermissionPolicies(getDb(), token)));
    ipcMain.handle('hr:filePermissionSet', wrapHandler(logger, 'hr:filePermissionSet', (token, userId, payload) => setUserFilePermissionPolicy(getDb(), token, userId, payload)));
    ipcMain.handle('hr:documentsUpload', wrapHandler(logger, 'hr:documentsUpload', (token, payload) => uploadEmployeeDocument(getDb(), paths, token, payload)));
    ipcMain.handle('hr:documentsUpdate', wrapHandler(logger, 'hr:documentsUpdate', (token, docId, payload) => updateEmployeeDocument(getDb(), token, docId, payload)));
    ipcMain.handle('hr:documentsFile', wrapHandler(logger, 'hr:documentsFile', (token, docId, mode) => {
        const { record, buffer } = readEmployeeDocumentFile(getDb(), paths, token, docId, mode);
        return { record, base64Data: buffer.toString('base64') };
    }));
    ipcMain.handle('hr:documentsSoftDelete', wrapHandler(logger, 'hr:documentsSoftDelete', (token, docId) => softDeleteEmployeeDocument(getDb(), token, docId)));
    // Phase 3: Equipment
    ipcMain.handle('equipment:list', wrapHandler(logger, 'equipment:list', (token, params) => listEquipment(getDb(), token, params)));
    ipcMain.handle('equipment:detail', wrapHandler(logger, 'equipment:detail', (token, equipmentId) => getEquipmentDetail(getDb(), token, equipmentId)));
    ipcMain.handle('equipment:create', wrapHandler(logger, 'equipment:create', (token, payload) => createEquipment(getDb(), token, payload)));
    ipcMain.handle('equipment:update', wrapHandler(logger, 'equipment:update', (token, equipmentId, payload) => updateEquipment(getDb(), token, equipmentId, payload)));
    ipcMain.handle('equipment:softDelete', wrapHandler(logger, 'equipment:softDelete', (token, equipmentId) => softDeleteEquipment(getDb(), token, equipmentId)));
    ipcMain.handle('equipment:addMaintenance', wrapHandler(logger, 'equipment:addMaintenance', (token, equipmentId, payload) => addEquipmentMaintenance(getDb(), token, equipmentId, payload)));
    ipcMain.handle('equipment:addTransfer', wrapHandler(logger, 'equipment:addTransfer', (token, equipmentId, payload) => addEquipmentTransfer(getDb(), token, equipmentId, payload)));
    ipcMain.handle('equipment:addFault', wrapHandler(logger, 'equipment:addFault', (token, equipmentId, payload) => createEquipmentFault(getDb(), token, equipmentId, payload)));
    ipcMain.handle('equipment:updateFaultStatus', wrapHandler(logger, 'equipment:updateFaultStatus', (token, faultId, payload) => updateEquipmentFaultStatus(getDb(), token, faultId, payload)));
    ipcMain.handle('equipment:addSparePart', wrapHandler(logger, 'equipment:addSparePart', (token, equipmentId, payload) => addEquipmentSparePart(getDb(), token, equipmentId, payload)));
    ipcMain.handle('equipment:uploadAttachment', wrapHandler(logger, 'equipment:uploadAttachment', (token, payload) => uploadEquipmentAttachment(getDb(), paths, token, payload)));
    ipcMain.handle('equipment:downloadAttachment', wrapHandler(logger, 'equipment:downloadAttachment', (token, attachmentId) => {
        const { record, buffer } = readEquipmentAttachmentFile(getDb(), paths, token, attachmentId);
        return { record, base64Data: buffer.toString('base64') };
    }));
    ipcMain.handle('equipment:deleteAttachment', wrapHandler(logger, 'equipment:deleteAttachment', (token, attachmentId) => deleteEquipmentAttachment(getDb(), paths, token, attachmentId)));
    // Phase 3: Inventory & Chemical SDS
    ipcMain.handle('inventory:list', wrapHandler(logger, 'inventory:list', (token, params) => listInventoryItems(getDb(), token, params)));
    ipcMain.handle('inventory:transactionsList', wrapHandler(logger, 'inventory:transactionsList', (token) => listRecentInventoryTransactions(getDb(), token)));
    ipcMain.handle('inventory:detail', wrapHandler(logger, 'inventory:detail', (token, itemId) => getInventoryItemDetail(getDb(), token, itemId)));
    ipcMain.handle('inventory:create', wrapHandler(logger, 'inventory:create', (token, payload) => createInventoryItem(getDb(), token, payload)));
    ipcMain.handle('inventory:update', wrapHandler(logger, 'inventory:update', (token, itemId, payload) => updateInventoryItem(getDb(), token, itemId, payload)));
    ipcMain.handle('inventory:softDelete', wrapHandler(logger, 'inventory:softDelete', (token, itemId) => softDeleteInventoryItem(getDb(), token, itemId)));
    ipcMain.handle('inventory:recordTx', wrapHandler(logger, 'inventory:recordTx', (token, itemId, payload) => recordInventoryTransaction(getDb(), token, itemId, payload)));
    ipcMain.handle('inventory:uploadSds', wrapHandler(logger, 'inventory:uploadSds', (token, itemId, payload) => uploadInventorySds(getDb(), paths, token, itemId, payload)));
    ipcMain.handle('inventory:downloadSds', wrapHandler(logger, 'inventory:downloadSds', (token, itemId) => {
        const { item, buffer } = readInventorySdsFile(getDb(), paths, token, itemId);
        return { item, base64Data: buffer.toString('base64') };
    }));
    // Phase 3: Excel Bulk Import
    ipcMain.handle('bulkImport:template', wrapHandler(logger, 'bulkImport:template', async (token, entityType) => {
        const { filename, buffer } = await generateBulkImportTemplate(getDb(), token, entityType);
        return { filename, base64Data: buffer.toString('base64') };
    }));
    ipcMain.handle('bulkImport:validate', wrapHandler(logger, 'bulkImport:validate', (token, entityType, base64Data) => validateBulkImportFile(getDb(), token, entityType, base64Data)));
    ipcMain.handle('bulkImport:execute', wrapHandler(logger, 'bulkImport:execute', (token, entityType, base64Data) => executeBulkImportFile(getDb(), token, entityType, base64Data)));
    // Phase 4: WIA Scanner & Correspondence
    ipcMain.handle('scanner:capabilities', wrapHandler(logger, 'scanner:capabilities', (token) => listWiaScanners(getDb(), token)));
    ipcMain.handle('scanner:scan', wrapHandler(logger, 'scanner:scan', (token, payload) => scanFromWiaDevice(getDb(), paths, token, payload)));
    ipcMain.handle('correspondence:list', wrapHandler(logger, 'correspondence:list', (token, params) => listCorrespondence(getDb(), token, params)));
    ipcMain.handle('correspondence:detail', wrapHandler(logger, 'correspondence:detail', (token, id) => getCorrespondenceDetail(getDb(), token, id)));
    ipcMain.handle('correspondence:create', wrapHandler(logger, 'correspondence:create', (token, payload) => createCorrespondence(getDb(), token, payload)));
    ipcMain.handle('correspondence:update', wrapHandler(logger, 'correspondence:update', (token, id, payload) => updateCorrespondence(getDb(), token, id, payload)));
    ipcMain.handle('correspondence:softDelete', wrapHandler(logger, 'correspondence:softDelete', (token, id) => softDeleteCorrespondence(getDb(), token, id)));
    ipcMain.handle('correspondence:addLog', wrapHandler(logger, 'correspondence:addLog', (token, id, payload) => addCorrespondenceActionLog(getDb(), token, id, payload)));
    ipcMain.handle('correspondence:uploadAttachment', wrapHandler(logger, 'correspondence:uploadAttachment', (token, payload) => uploadCorrespondenceAttachment(getDb(), paths, token, payload)));
    ipcMain.handle('correspondence:readAttachment', wrapHandler(logger, 'correspondence:readAttachment', (token, attachmentId) => readCorrespondenceAttachment(getDb(), paths, token, attachmentId)));
    ipcMain.handle('correspondence:deleteAttachment', wrapHandler(logger, 'correspondence:deleteAttachment', (token, attachmentId) => deleteCorrespondenceAttachment(getDb(), paths, token, attachmentId)));
    // Phase 4: Reports Archive
    ipcMain.handle('reportsArchive:list', wrapHandler(logger, 'reportsArchive:list', (token, params) => listArchiveReports(getDb(), token, params)));
    ipcMain.handle('reportsArchive:detail', wrapHandler(logger, 'reportsArchive:detail', (token, id) => getArchiveReportDetail(getDb(), token, id)));
    ipcMain.handle('reportsArchive:create', wrapHandler(logger, 'reportsArchive:create', (token, payload) => createArchiveReport(getDb(), token, payload)));
    ipcMain.handle('reportsArchive:update', wrapHandler(logger, 'reportsArchive:update', (token, id, payload) => updateArchiveReport(getDb(), token, id, payload)));
    ipcMain.handle('reportsArchive:softDelete', wrapHandler(logger, 'reportsArchive:softDelete', (token, id) => softDeleteArchiveReport(getDb(), token, id)));
    ipcMain.handle('reportsArchive:uploadAttachment', wrapHandler(logger, 'reportsArchive:uploadAttachment', (token, payload) => uploadArchiveReportAttachment(getDb(), paths, token, payload)));
    ipcMain.handle('reportsArchive:readAttachment', wrapHandler(logger, 'reportsArchive:readAttachment', (token, attachmentId) => readArchiveReportAttachment(getDb(), paths, token, attachmentId)));
    ipcMain.handle('reportsArchive:deleteAttachment', wrapHandler(logger, 'reportsArchive:deleteAttachment', (token, attachmentId) => deleteArchiveReportAttachment(getDb(), paths, token, attachmentId)));
    // Phase 4: Daily Operations
    ipcMain.handle('operations:list', wrapHandler(logger, 'operations:list', (token, params) => listDailyOperations(getDb(), token, params)));
    ipcMain.handle('operations:detail', wrapHandler(logger, 'operations:detail', (token, id) => getDailyOperationDetail(getDb(), token, id)));
    ipcMain.handle('operations:create', wrapHandler(logger, 'operations:create', (token, payload) => createDailyOperation(getDb(), token, payload)));
    ipcMain.handle('operations:update', wrapHandler(logger, 'operations:update', (token, id, payload) => updateDailyOperation(getDb(), token, id, payload)));
    ipcMain.handle('operations:softDelete', wrapHandler(logger, 'operations:softDelete', (token, id) => softDeleteDailyOperation(getDb(), token, id)));
    ipcMain.handle('operations:uploadAttachment', wrapHandler(logger, 'operations:uploadAttachment', (token, payload) => uploadOperationAttachment(getDb(), paths, token, payload)));
    ipcMain.handle('operations:readAttachment', wrapHandler(logger, 'operations:readAttachment', (token, attachmentId) => readOperationAttachment(getDb(), paths, token, attachmentId)));
    ipcMain.handle('operations:deleteAttachment', wrapHandler(logger, 'operations:deleteAttachment', (token, attachmentId) => deleteOperationAttachment(getDb(), paths, token, attachmentId)));
    // Phase 4: Meetings & Tasks
    ipcMain.handle('meetings:list', wrapHandler(logger, 'meetings:list', (token, params) => listMeetings(getDb(), token, params)));
    ipcMain.handle('meetings:detail', wrapHandler(logger, 'meetings:detail', (token, id) => getMeetingDetail(getDb(), token, id)));
    ipcMain.handle('meetings:create', wrapHandler(logger, 'meetings:create', (token, payload) => createMeeting(getDb(), token, payload)));
    ipcMain.handle('meetings:update', wrapHandler(logger, 'meetings:update', (token, id, payload) => updateMeeting(getDb(), token, id, payload)));
    ipcMain.handle('meetings:softDelete', wrapHandler(logger, 'meetings:softDelete', (token, id) => softDeleteMeeting(getDb(), token, id)));
    ipcMain.handle('meetings:uploadAttachment', wrapHandler(logger, 'meetings:uploadAttachment', (token, payload) => uploadMeetingAttachment(getDb(), paths, token, payload)));
    ipcMain.handle('meetings:readAttachment', wrapHandler(logger, 'meetings:readAttachment', (token, attachmentId) => readMeetingAttachment(getDb(), paths, token, attachmentId)));
    ipcMain.handle('meetings:deleteAttachment', wrapHandler(logger, 'meetings:deleteAttachment', (token, attachmentId) => deleteMeetingAttachment(getDb(), paths, token, attachmentId)));
    ipcMain.handle('tasks:list', wrapHandler(logger, 'tasks:list', (token, params) => listTasks(getDb(), token, params)));
    ipcMain.handle('tasks:create', wrapHandler(logger, 'tasks:create', (token, payload) => createTask(getDb(), token, payload)));
    ipcMain.handle('tasks:update', wrapHandler(logger, 'tasks:update', (token, id, payload) => updateTask(getDb(), token, id, payload)));
    ipcMain.handle('tasks:softDelete', wrapHandler(logger, 'tasks:softDelete', (token, id) => softDeleteTask(getDb(), token, id)));
    // Phase 4: Safety Records
    ipcMain.handle('safety:list', wrapHandler(logger, 'safety:list', (token, params) => listSafetyRecords(getDb(), token, params)));
    ipcMain.handle('safety:detail', wrapHandler(logger, 'safety:detail', (token, id) => getSafetyRecordDetail(getDb(), token, id)));
    ipcMain.handle('safety:create', wrapHandler(logger, 'safety:create', (token, payload) => createSafetyRecord(getDb(), token, payload)));
    ipcMain.handle('safety:update', wrapHandler(logger, 'safety:update', (token, id, payload) => updateSafetyRecord(getDb(), token, id, payload)));
    ipcMain.handle('safety:softDelete', wrapHandler(logger, 'safety:softDelete', (token, id) => softDeleteSafetyRecord(getDb(), token, id)));
    ipcMain.handle('safety:uploadAttachment', wrapHandler(logger, 'safety:uploadAttachment', (token, payload) => uploadSafetyAttachment(getDb(), paths, token, payload)));
    ipcMain.handle('safety:readAttachment', wrapHandler(logger, 'safety:readAttachment', (token, attachmentId) => readSafetyAttachment(getDb(), paths, token, attachmentId)));
    ipcMain.handle('safety:deleteAttachment', wrapHandler(logger, 'safety:deleteAttachment', (token, attachmentId) => deleteSafetyAttachment(getDb(), paths, token, attachmentId)));
    // Phase 5: Global Search, Official Reporting & Backup/Restore
    ipcMain.handle('search:global', wrapHandler(logger, 'search:global', (token, query, category, limitPerCategory) => globalSearch(getDb(), token, query, category, limitPerCategory)));
    ipcMain.handle('reports:previewHtml', wrapHandler(logger, 'reports:previewHtml', (token, input) => buildOfficialReportHtml(getDb(), paths, token, input)));
    ipcMain.handle('reports:exportExcel', wrapHandler(logger, 'reports:exportExcel', (token, input) => exportModuleExcel(getDb(), paths, token, input)));
    ipcMain.handle('reports:recordPdfAudit', wrapHandler(logger, 'reports:recordPdfAudit', (token, dataset, reportNumber, rowCount) => {
        recordPdfExportAudit(getDb(), token, dataset, reportNumber, rowCount);
        return { success: true };
    }));
    ipcMain.handle('backups:list', wrapHandler(logger, 'backups:list', (token) => listBackups(getDb(), paths, token)));
    ipcMain.handle('backups:create', wrapHandler(logger, 'backups:create', (token, options) => createBackupArchive(getDb(), paths, { token }, {
        backupType: 'manual',
        targetDir: options?.targetDir,
        notes: options?.notes,
    })));
    ipcMain.handle('backups:verify', wrapHandler(logger, 'backups:verify', (token, target) => verifyBackupArchive(getDb(), paths, token, target)));
    ipcMain.handle('backups:restore', wrapHandler(logger, 'backups:restore', async (token, input) => {
        const res = await restoreBackupArchive(dbHolder, paths, token, input);
        hooks?.onRestored?.();
        return res;
    }));
}
