import type { IpcMain } from 'electron';
import type { SqliteDb } from '../../server/core/db/connection.ts';
import type { FileLogger } from '../../server/core/logger.ts';
import type { DataPaths } from '../../server/core/paths.ts';
import {
  deleteLabAttachment,
  listAttachments,
  readLabAttachmentFile,
  uploadLabAttachment,
} from '../../server/core/services/attachmentsService.ts';
import { queryAuditLogs, type AuditQueryParams } from '../../server/core/services/auditService.ts';
import {
  authorizedAdminReset,
  getBootStatus,
  getSessionState,
  lockCurrentSession,
  loginWithCredentials,
  logoutCurrentSession,
  performFirstRunSetup,
  touchSessionActivity,
  unlockCurrentSession,
} from '../../server/core/services/authService.ts';
import {
  executeBulkImportFile,
  generateBulkImportTemplate,
  validateBulkImportFile,
} from '../../server/core/services/bulkImportService.ts';
import {
  createCylinder,
  listCylinders,
  softDeleteCylinder,
  updateCylinder,
  type CylindersQueryParams,
} from '../../server/core/services/cylindersService.ts';
import { getDashboardSummary } from '../../server/core/services/dashboardService.ts';
import {
  listAllUserFilePermissionPolicies,
  listEmployeeDocRequirements,
  readEmployeeDocumentFile,
  setEmployeeDocRequirement,
  setUserFilePermissionPolicy,
  softDeleteEmployeeDocument,
  updateEmployeeDocument,
  uploadEmployeeDocument,
} from '../../server/core/services/employeeFilesService.ts';
import {
  createEmployee,
  createEmployeeCourse,
  createEmployeeLeave,
  createOfficialHoliday,
  getEmployeeDetail,
  getHrReportsData,
  listAttendance,
  listEmployeeCourses,
  listEmployeeLeaves,
  listEmployees,
  listOfficialHolidays,
  recordEmployeeTransfer,
  softDeleteEmployee,
  softDeleteOfficialHoliday,
  updateEmployee,
  updateEmployeeLeaveStatus,
  upsertAttendanceRecord,
  type EmployeesQueryParams,
} from '../../server/core/services/employeesService.ts';
import {
  addEquipmentMaintenance,
  addEquipmentSparePart,
  addEquipmentTransfer,
  createEquipment,
  createEquipmentFault,
  deleteEquipmentAttachment,
  getEquipmentDetail,
  listEquipment,
  readEquipmentAttachmentFile,
  softDeleteEquipment,
  updateEquipment,
  updateEquipmentFaultStatus,
  uploadEquipmentAttachment,
  type EquipmentQueryParams,
} from '../../server/core/services/equipmentService.ts';
import {
  createField,
  createWell,
  getFieldDetail,
  getWellDetail,
  listFields,
  listWells,
  softDeleteField,
  softDeleteWell,
  updateField,
  updateWell,
  type FieldsQueryParams,
  type WellsQueryParams,
} from '../../server/core/services/fieldsWellsService.ts';
import {
  createInventoryItem,
  getInventoryItemDetail,
  listInventoryItems,
  listRecentInventoryTransactions,
  readInventorySdsFile,
  recordInventoryTransaction,
  softDeleteInventoryItem,
  updateInventoryItem,
  uploadInventorySds,
  type InventoryQueryParams,
} from '../../server/core/services/inventoryService.ts';
import { syncLanServerWithSettings } from '../../server/core/services/lanServerService.ts';
import {
  createLookupValue,
  listLookups,
  softDeleteLookupValue,
  updateLookupValue,
  type LookupQueryParams,
} from '../../server/core/services/lookupsService.ts';
import {
  comparePvtAnalyses,
  createPvtAnalysis,
  getPvtAnalysisDetail,
  listPvtAnalyses,
  softDeletePvtAnalysis,
  updatePvtAnalysis,
  type PvtQueryParams,
  type UpsertPvtInput,
} from '../../server/core/services/pvtService.ts';
import { assertPermission } from '../../server/core/services/rbacService.ts';
import {
  listRecycleBinItems,
  purgeRecycleBinItem,
  restoreRecycleBinItem,
} from '../../server/core/services/recycleBinService.ts';
import {
  addCustodyTransfer,
  createSample,
  getSampleDetail,
  listSamples,
  lookupSampleByQrScan,
  recordSampleQcCheck,
  softDeleteSample,
  toggleSampleQr,
  updateSample,
  type SamplesQueryParams,
  type UpsertSampleInput,
} from '../../server/core/services/samplesService.ts';
import {
  clearOrganizationLogo,
  getRecentErrorLogs,
  getSystemSettings,
  updateSystemSettings,
  uploadOrganizationLogo,
} from '../../server/core/services/settingsService.ts';
import {
  addCorrespondenceActionLog,
  createCorrespondence,
  deleteCorrespondenceAttachment,
  getCorrespondenceDetail,
  listCorrespondence,
  readCorrespondenceAttachment,
  softDeleteCorrespondence,
  updateCorrespondence,
  uploadCorrespondenceAttachment,
  type CorrespondenceQueryParams,
} from '../../server/core/services/correspondenceService.ts';
import {
  listWiaScanners,
  scanFromWiaDevice,
} from '../../server/core/services/scannerService.ts';
import {
  createArchiveReport,
  deleteArchiveReportAttachment,
  getArchiveReportDetail,
  listArchiveReports,
  readArchiveReportAttachment,
  softDeleteArchiveReport,
  updateArchiveReport,
  uploadArchiveReportAttachment,
  type ArchiveReportsQueryParams,
} from '../../server/core/services/reportsArchiveService.ts';
import {
  createDailyOperation,
  deleteOperationAttachment,
  getDailyOperationDetail,
  listDailyOperations,
  readOperationAttachment,
  softDeleteDailyOperation,
  updateDailyOperation,
  uploadOperationAttachment,
  type OperationsQueryParams,
} from '../../server/core/services/operationsService.ts';
import {
  createMeeting,
  createTask,
  deleteMeetingAttachment,
  getMeetingDetail,
  listMeetings,
  listTasks,
  readMeetingAttachment,
  softDeleteMeeting,
  softDeleteTask,
  updateMeeting,
  updateTask,
  uploadMeetingAttachment,
} from '../../server/core/services/meetingsTasksService.ts';
import {
  createSafetyRecord,
  deleteSafetyAttachment,
  getSafetyRecordDetail,
  listSafetyRecords,
  readSafetyAttachment,
  softDeleteSafetyRecord,
  updateSafetyRecord,
  uploadSafetyAttachment,
  type SafetyQueryParams,
} from '../../server/core/services/safetyService.ts';
import {
  createBackupArchive,
  listBackups,
  restoreBackupArchive,
  verifyBackupArchive,
  type DbHolder,
} from '../../server/core/services/backupService.ts';
import {
  buildOfficialReportHtml,
  exportModuleExcel,
  recordPdfExportAudit,
} from '../../server/core/services/reportingService.ts';
import { globalSearch } from '../../server/core/services/searchService.ts';
import {
  createUser,
  getRolesAndPermissionsMatrix,
  getUserPermissionOverrides,
  listUsers,
  setUserPermissionOverrides,
  softDeleteUser,
  updateRolePermissions,
  updateUser,
  type UsersQueryParams,
} from '../../server/core/services/usersService.ts';
import {
  AppServiceError,
  type BulkImportEntityType,
  type GlobalSearchCategory,
  type LeaveStatus,
  type LookupCategory,
  type PermissionCode,
  type RecycleEntityType,
  type ReportDatasetType,
  type ReportGenerateInput,
  type RoleCode,
} from '../../server/core/types.ts';

interface IpcEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message: string; code: string; statusCode: number };
}

function wrapHandler<TArgs extends unknown[], TResult>(
  logger: FileLogger,
  channel: string,
  fn: (...args: TArgs) => TResult | Promise<TResult>
) {
  return async (_event: unknown, ...args: TArgs): Promise<IpcEnvelope<TResult>> => {
    try {
      const data = await fn(...args);
      return { ok: true, data };
    } catch (error) {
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

export function registerIpcHandlers(
  ipcMain: IpcMain,
  dbOrHolder: SqliteDb | DbHolder,
  paths: DataPaths,
  logger: FileLogger,
  hooks?: {
    onSettingsChanged?: () => void;
    onRestored?: () => void;
  }
): void {
  const dbHolder: DbHolder =
    'current' in dbOrHolder ? dbOrHolder : { current: dbOrHolder };
  const getDb = (): SqliteDb => dbHolder.current;

  ipcMain.handle(
    'auth:bootStatus',
    wrapHandler(logger, 'auth:bootStatus', () => getBootStatus(getDb(), paths))
  );
  ipcMain.handle(
    'auth:firstRunSetup',
    wrapHandler(logger, 'auth:firstRunSetup', (payload: Parameters<typeof performFirstRunSetup>[1]) =>
      performFirstRunSetup(getDb(), payload)
    )
  );
  ipcMain.handle(
    'auth:login',
    wrapHandler(logger, 'auth:login', (payload: { username: string; password: string }) =>
      loginWithCredentials(getDb(), payload.username, payload.password)
    )
  );
  ipcMain.handle(
    'auth:session',
    wrapHandler(logger, 'auth:session', (token: string) => getSessionState(getDb(), token))
  );
  ipcMain.handle(
    'auth:heartbeat',
    wrapHandler(logger, 'auth:heartbeat', (token: string) => touchSessionActivity(getDb(), token))
  );
  ipcMain.handle(
    'auth:lock',
    wrapHandler(logger, 'auth:lock', (token: string) => lockCurrentSession(getDb(), token))
  );
  ipcMain.handle(
    'auth:unlock',
    wrapHandler(logger, 'auth:unlock', (token: string, password: string) =>
      unlockCurrentSession(getDb(), token, password)
    )
  );
  ipcMain.handle(
    'auth:logout',
    wrapHandler(logger, 'auth:logout', (token: string) => logoutCurrentSession(getDb(), token))
  );
  ipcMain.handle(
    'auth:adminReset',
    wrapHandler(logger, 'auth:adminReset', (token: string, currentPassword: string, confirmationPhrase: string) =>
      authorizedAdminReset(getDb(), token, currentPassword, confirmationPhrase)
    )
  );

  ipcMain.handle(
    'dashboard:summary',
    wrapHandler(logger, 'dashboard:summary', (token: string) =>
      getDashboardSummary(getDb(), paths, logger, token)
    )
  );

  ipcMain.handle(
    'users:list',
    wrapHandler(logger, 'users:list', (token: string, params: UsersQueryParams) =>
      listUsers(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'users:create',
    wrapHandler(logger, 'users:create', (token: string, payload: Parameters<typeof createUser>[2]) =>
      createUser(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'users:update',
    wrapHandler(
      logger,
      'users:update',
      (token: string, userId: number, payload: Parameters<typeof updateUser>[3]) =>
        updateUser(getDb(), token, userId, payload)
    )
  );
  ipcMain.handle(
    'users:softDelete',
    wrapHandler(logger, 'users:softDelete', (token: string, userId: number) =>
      softDeleteUser(getDb(), token, userId)
    )
  );
  ipcMain.handle(
    'users:getOverrides',
    wrapHandler(logger, 'users:getOverrides', (token: string, userId: number) =>
      getUserPermissionOverrides(getDb(), token, userId)
    )
  );
  ipcMain.handle(
    'users:setOverrides',
    wrapHandler(
      logger,
      'users:setOverrides',
      (
        token: string,
        userId: number,
        overrides: Array<{ permission_code: PermissionCode; effect: 'grant' | 'revoke' }>
      ) => setUserPermissionOverrides(getDb(), token, userId, overrides)
    )
  );

  ipcMain.handle(
    'roles:matrix',
    wrapHandler(logger, 'roles:matrix', (token: string) =>
      getRolesAndPermissionsMatrix(getDb(), token)
    )
  );
  ipcMain.handle(
    'roles:update',
    wrapHandler(
      logger,
      'roles:update',
      (token: string, roleCode: RoleCode, permissions: PermissionCode[]) =>
        updateRolePermissions(getDb(), token, roleCode, permissions)
    )
  );

  ipcMain.handle(
    'lookups:list',
    wrapHandler(logger, 'lookups:list', (token: string, params: LookupQueryParams) =>
      listLookups(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'lookups:create',
    wrapHandler(
      logger,
      'lookups:create',
      (
        token: string,
        payload: {
          category: LookupCategory;
          code: string;
          label_ar: string;
          label_en?: string;
          sort_order?: number;
          is_active?: boolean;
        }
      ) => createLookupValue(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'lookups:update',
    wrapHandler(
      logger,
      'lookups:update',
      (token: string, id: number, payload: Parameters<typeof updateLookupValue>[3]) =>
        updateLookupValue(getDb(), token, id, payload)
    )
  );
  ipcMain.handle(
    'lookups:softDelete',
    wrapHandler(logger, 'lookups:softDelete', (token: string, id: number) =>
      softDeleteLookupValue(getDb(), token, id)
    )
  );

  ipcMain.handle(
    'audit:list',
    wrapHandler(logger, 'audit:list', (token: string, params: AuditQueryParams) => {
      assertPermission(getDb(), token, 'audit.view');
      return queryAuditLogs(getDb(), params);
    })
  );

  ipcMain.handle(
    'recycle:list',
    wrapHandler(logger, 'recycle:list', (token: string) =>
      listRecycleBinItems(getDb(), token)
    )
  );
  ipcMain.handle(
    'recycle:restore',
    wrapHandler(
      logger,
      'recycle:restore',
      (token: string, entityType: RecycleEntityType, id: number) =>
        restoreRecycleBinItem(getDb(), token, entityType, id)
    )
  );
  ipcMain.handle(
    'recycle:purge',
    wrapHandler(
      logger,
      'recycle:purge',
      (token: string, entityType: RecycleEntityType, id: number) =>
        purgeRecycleBinItem(getDb(), token, entityType, id, paths)
    )
  );

  ipcMain.handle(
    'settings:get',
    wrapHandler(logger, 'settings:get', (token: string) =>
      getSystemSettings(getDb(), paths, token)
    )
  );
  ipcMain.handle(
    'settings:update',
    wrapHandler(
      logger,
      'settings:update',
      (token: string, payload: Parameters<typeof updateSystemSettings>[3]) => {
        const result = updateSystemSettings(getDb(), paths, token, payload);
        syncLanServerWithSettings(getDb(), paths, logger);
        hooks?.onSettingsChanged?.();
        return getSystemSettings(getDb(), paths, token) || result;
      }
    )
  );
  ipcMain.handle(
    'settings:uploadLogo',
    wrapHandler(
      logger,
      'settings:uploadLogo',
      (
        token: string,
        payload: { filename: string; mimeType: string; base64Data: string }
      ) => uploadOrganizationLogo(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'settings:clearLogo',
    wrapHandler(logger, 'settings:clearLogo', (token: string) =>
      clearOrganizationLogo(getDb(), paths, token)
    )
  );
  ipcMain.handle(
    'settings:errorLogs',
    wrapHandler(logger, 'settings:errorLogs', (token: string) =>
      getRecentErrorLogs(getDb(), logger, token)
    )
  );

  // Phase 2: Fields & Wells
  ipcMain.handle(
    'fields:list',
    wrapHandler(logger, 'fields:list', (token: string, params: FieldsQueryParams) =>
      listFields(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'fields:detail',
    wrapHandler(logger, 'fields:detail', (token: string, fieldId: number) =>
      getFieldDetail(getDb(), token, fieldId)
    )
  );
  ipcMain.handle(
    'fields:create',
    wrapHandler(logger, 'fields:create', (token: string, payload: Parameters<typeof createField>[2]) =>
      createField(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'fields:update',
    wrapHandler(
      logger,
      'fields:update',
      (token: string, fieldId: number, payload: Parameters<typeof updateField>[3]) =>
        updateField(getDb(), token, fieldId, payload)
    )
  );
  ipcMain.handle(
    'fields:softDelete',
    wrapHandler(logger, 'fields:softDelete', (token: string, fieldId: number) =>
      softDeleteField(getDb(), token, fieldId)
    )
  );

  ipcMain.handle(
    'wells:list',
    wrapHandler(logger, 'wells:list', (token: string, params: WellsQueryParams) =>
      listWells(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'wells:detail',
    wrapHandler(logger, 'wells:detail', (token: string, wellId: number) =>
      getWellDetail(getDb(), token, wellId)
    )
  );
  ipcMain.handle(
    'wells:create',
    wrapHandler(logger, 'wells:create', (token: string, payload: Parameters<typeof createWell>[2]) =>
      createWell(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'wells:update',
    wrapHandler(
      logger,
      'wells:update',
      (token: string, wellId: number, payload: Parameters<typeof updateWell>[3]) =>
        updateWell(getDb(), token, wellId, payload)
    )
  );
  ipcMain.handle(
    'wells:softDelete',
    wrapHandler(logger, 'wells:softDelete', (token: string, wellId: number) =>
      softDeleteWell(getDb(), token, wellId)
    )
  );

  // Phase 2: Cylinders
  ipcMain.handle(
    'cylinders:list',
    wrapHandler(logger, 'cylinders:list', (token: string, params: CylindersQueryParams) =>
      listCylinders(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'cylinders:create',
    wrapHandler(logger, 'cylinders:create', (token: string, payload: Parameters<typeof createCylinder>[2]) =>
      createCylinder(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'cylinders:update',
    wrapHandler(
      logger,
      'cylinders:update',
      (token: string, id: number, payload: Parameters<typeof updateCylinder>[3]) =>
        updateCylinder(getDb(), token, id, payload)
    )
  );
  ipcMain.handle(
    'cylinders:softDelete',
    wrapHandler(logger, 'cylinders:softDelete', (token: string, id: number) =>
      softDeleteCylinder(getDb(), token, id)
    )
  );

  // Phase 2: Samples, Chain of Custody, QC & QR
  ipcMain.handle(
    'samples:list',
    wrapHandler(logger, 'samples:list', (token: string, params: SamplesQueryParams) =>
      listSamples(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'samples:detail',
    wrapHandler(logger, 'samples:detail', (token: string, sampleId: number) =>
      getSampleDetail(getDb(), token, sampleId)
    )
  );
  ipcMain.handle(
    'samples:create',
    wrapHandler(logger, 'samples:create', (token: string, payload: UpsertSampleInput) =>
      createSample(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'samples:update',
    wrapHandler(
      logger,
      'samples:update',
      (token: string, sampleId: number, payload: UpsertSampleInput) =>
        updateSample(getDb(), token, sampleId, payload)
    )
  );
  ipcMain.handle(
    'samples:softDelete',
    wrapHandler(logger, 'samples:softDelete', (token: string, sampleId: number) =>
      softDeleteSample(getDb(), token, sampleId)
    )
  );
  ipcMain.handle(
    'samples:addCustody',
    wrapHandler(
      logger,
      'samples:addCustody',
      (token: string, sampleId: number, payload: Parameters<typeof addCustodyTransfer>[3]) =>
        addCustodyTransfer(getDb(), token, sampleId, payload)
    )
  );
  ipcMain.handle(
    'samples:recordQc',
    wrapHandler(
      logger,
      'samples:recordQc',
      (token: string, sampleId: number, payload: Parameters<typeof recordSampleQcCheck>[3]) =>
        recordSampleQcCheck(getDb(), token, sampleId, payload)
    )
  );
  ipcMain.handle(
    'samples:toggleQr',
    wrapHandler(logger, 'samples:toggleQr', (token: string, sampleId: number, enabled: boolean) =>
      toggleSampleQr(getDb(), token, sampleId, enabled)
    )
  );
  ipcMain.handle(
    'samples:qrLookup',
    wrapHandler(logger, 'samples:qrLookup', (token: string, rawText: string) =>
      lookupSampleByQrScan(getDb(), token, rawText)
    )
  );

  // Phase 2: PVT Analyses
  ipcMain.handle(
    'pvt:list',
    wrapHandler(logger, 'pvt:list', (token: string, params: PvtQueryParams) =>
      listPvtAnalyses(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'pvt:detail',
    wrapHandler(logger, 'pvt:detail', (token: string, analysisId: number) =>
      getPvtAnalysisDetail(getDb(), token, analysisId)
    )
  );
  ipcMain.handle(
    'pvt:compare',
    wrapHandler(logger, 'pvt:compare', (token: string, ids: number[]) =>
      comparePvtAnalyses(getDb(), token, ids)
    )
  );
  ipcMain.handle(
    'pvt:create',
    wrapHandler(logger, 'pvt:create', (token: string, payload: UpsertPvtInput) =>
      createPvtAnalysis(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'pvt:update',
    wrapHandler(
      logger,
      'pvt:update',
      (token: string, analysisId: number, payload: UpsertPvtInput) =>
        updatePvtAnalysis(getDb(), token, analysisId, payload)
    )
  );
  ipcMain.handle(
    'pvt:softDelete',
    wrapHandler(logger, 'pvt:softDelete', (token: string, analysisId: number) =>
      softDeletePvtAnalysis(getDb(), token, analysisId)
    )
  );

  // Phase 2: Lab Attachments
  ipcMain.handle(
    'attachments:list',
    wrapHandler(
      logger,
      'attachments:list',
      (token: string, entityType: 'sample' | 'pvt_analysis', entityId: number) =>
        listAttachments(getDb(), token, entityType, entityId)
    )
  );
  ipcMain.handle(
    'attachments:upload',
    wrapHandler(
      logger,
      'attachments:upload',
      (token: string, payload: Parameters<typeof uploadLabAttachment>[3]) =>
        uploadLabAttachment(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'attachments:download',
    wrapHandler(logger, 'attachments:download', (token: string, attachmentId: number) => {
      const { record, buffer } = readLabAttachmentFile(getDb(), paths, token, attachmentId);
      return {
        record,
        base64Data: buffer.toString('base64'),
      };
    })
  );
  ipcMain.handle(
    'attachments:delete',
    wrapHandler(logger, 'attachments:delete', (token: string, attachmentId: number) =>
      deleteLabAttachment(getDb(), paths, token, attachmentId)
    )
  );

  // Phase 3: Employees & HR
  ipcMain.handle(
    'employees:list',
    wrapHandler(logger, 'employees:list', (token: string, params: EmployeesQueryParams) =>
      listEmployees(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'employees:reports',
    wrapHandler(
      logger,
      'employees:reports',
      (token: string, filters: { department?: string; status?: string }) =>
        getHrReportsData(getDb(), token, filters)
    )
  );
  ipcMain.handle(
    'employees:detail',
    wrapHandler(logger, 'employees:detail', (token: string, employeeId: number) =>
      getEmployeeDetail(getDb(), token, employeeId)
    )
  );
  ipcMain.handle(
    'employees:create',
    wrapHandler(logger, 'employees:create', (token: string, payload: Parameters<typeof createEmployee>[2]) =>
      createEmployee(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'employees:update',
    wrapHandler(
      logger,
      'employees:update',
      (token: string, employeeId: number, payload: Parameters<typeof updateEmployee>[3]) =>
        updateEmployee(getDb(), token, employeeId, payload)
    )
  );
  ipcMain.handle(
    'employees:softDelete',
    wrapHandler(logger, 'employees:softDelete', (token: string, employeeId: number) =>
      softDeleteEmployee(getDb(), token, employeeId)
    )
  );
  ipcMain.handle(
    'employees:recordTransfer',
    wrapHandler(
      logger,
      'employees:recordTransfer',
      (token: string, employeeId: number, payload: Parameters<typeof recordEmployeeTransfer>[3]) =>
        recordEmployeeTransfer(getDb(), token, employeeId, payload)
    )
  );
  ipcMain.handle(
    'hr:attendanceList',
    wrapHandler(
      logger,
      'hr:attendanceList',
      (token: string, params: { date?: string; employeeId?: number }) =>
        listAttendance(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'hr:attendanceUpsert',
    wrapHandler(logger, 'hr:attendanceUpsert', (token: string, payload: Parameters<typeof upsertAttendanceRecord>[2]) =>
      upsertAttendanceRecord(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'hr:leavesList',
    wrapHandler(
      logger,
      'hr:leavesList',
      (token: string, params: { employeeId?: number; status?: string }) =>
        listEmployeeLeaves(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'hr:leavesCreate',
    wrapHandler(logger, 'hr:leavesCreate', (token: string, payload: Parameters<typeof createEmployeeLeave>[2]) =>
      createEmployeeLeave(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'hr:leavesUpdateStatus',
    wrapHandler(logger, 'hr:leavesUpdateStatus', (token: string, leaveId: number, status: LeaveStatus) =>
      updateEmployeeLeaveStatus(getDb(), token, leaveId, status)
    )
  );
  ipcMain.handle(
    'hr:coursesList',
    wrapHandler(logger, 'hr:coursesList', (token: string, employeeId?: number) =>
      listEmployeeCourses(getDb(), token, employeeId)
    )
  );
  ipcMain.handle(
    'hr:coursesCreate',
    wrapHandler(logger, 'hr:coursesCreate', (token: string, payload: Parameters<typeof createEmployeeCourse>[2]) =>
      createEmployeeCourse(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'hr:holidaysList',
    wrapHandler(logger, 'hr:holidaysList', (token: string) => listOfficialHolidays(getDb(), token))
  );
  ipcMain.handle(
    'hr:holidaysCreate',
    wrapHandler(logger, 'hr:holidaysCreate', (token: string, payload: Parameters<typeof createOfficialHoliday>[2]) =>
      createOfficialHoliday(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'hr:holidaysSoftDelete',
    wrapHandler(logger, 'hr:holidaysSoftDelete', (token: string, holidayId: number) =>
      softDeleteOfficialHoliday(getDb(), token, holidayId)
    )
  );

  // Phase 3: Employee Digital File & 2D Permissions
  ipcMain.handle(
    'hr:docRequirementsList',
    wrapHandler(logger, 'hr:docRequirementsList', (token: string) =>
      listEmployeeDocRequirements(getDb(), token)
    )
  );
  ipcMain.handle(
    'hr:docRequirementSet',
    wrapHandler(logger, 'hr:docRequirementSet', (token: string, code: string, isRequired: boolean) =>
      setEmployeeDocRequirement(getDb(), token, code, isRequired)
    )
  );
  ipcMain.handle(
    'hr:filePermissionsList',
    wrapHandler(logger, 'hr:filePermissionsList', (token: string) =>
      listAllUserFilePermissionPolicies(getDb(), token)
    )
  );
  ipcMain.handle(
    'hr:filePermissionSet',
    wrapHandler(
      logger,
      'hr:filePermissionSet',
      (token: string, userId: number, payload: Parameters<typeof setUserFilePermissionPolicy>[3]) =>
        setUserFilePermissionPolicy(getDb(), token, userId, payload)
    )
  );
  ipcMain.handle(
    'hr:documentsUpload',
    wrapHandler(logger, 'hr:documentsUpload', (token: string, payload: Parameters<typeof uploadEmployeeDocument>[3]) =>
      uploadEmployeeDocument(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'hr:documentsUpdate',
    wrapHandler(
      logger,
      'hr:documentsUpdate',
      (token: string, docId: number, payload: Parameters<typeof updateEmployeeDocument>[3]) =>
        updateEmployeeDocument(getDb(), token, docId, payload)
    )
  );
  ipcMain.handle(
    'hr:documentsFile',
    wrapHandler(
      logger,
      'hr:documentsFile',
      (token: string, docId: number, mode: 'view' | 'download' | 'print') => {
        const { record, buffer } = readEmployeeDocumentFile(getDb(), paths, token, docId, mode);
        return { record, base64Data: buffer.toString('base64') };
      }
    )
  );
  ipcMain.handle(
    'hr:documentsSoftDelete',
    wrapHandler(logger, 'hr:documentsSoftDelete', (token: string, docId: number) =>
      softDeleteEmployeeDocument(getDb(), token, docId)
    )
  );

  // Phase 3: Equipment
  ipcMain.handle(
    'equipment:list',
    wrapHandler(logger, 'equipment:list', (token: string, params: EquipmentQueryParams) =>
      listEquipment(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'equipment:detail',
    wrapHandler(logger, 'equipment:detail', (token: string, equipmentId: number) =>
      getEquipmentDetail(getDb(), token, equipmentId)
    )
  );
  ipcMain.handle(
    'equipment:create',
    wrapHandler(logger, 'equipment:create', (token: string, payload: Parameters<typeof createEquipment>[2]) =>
      createEquipment(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'equipment:update',
    wrapHandler(
      logger,
      'equipment:update',
      (token: string, equipmentId: number, payload: Parameters<typeof updateEquipment>[3]) =>
        updateEquipment(getDb(), token, equipmentId, payload)
    )
  );
  ipcMain.handle(
    'equipment:softDelete',
    wrapHandler(logger, 'equipment:softDelete', (token: string, equipmentId: number) =>
      softDeleteEquipment(getDb(), token, equipmentId)
    )
  );
  ipcMain.handle(
    'equipment:addMaintenance',
    wrapHandler(
      logger,
      'equipment:addMaintenance',
      (token: string, equipmentId: number, payload: Parameters<typeof addEquipmentMaintenance>[3]) =>
        addEquipmentMaintenance(getDb(), token, equipmentId, payload)
    )
  );
  ipcMain.handle(
    'equipment:addTransfer',
    wrapHandler(
      logger,
      'equipment:addTransfer',
      (token: string, equipmentId: number, payload: Parameters<typeof addEquipmentTransfer>[3]) =>
        addEquipmentTransfer(getDb(), token, equipmentId, payload)
    )
  );
  ipcMain.handle(
    'equipment:addFault',
    wrapHandler(
      logger,
      'equipment:addFault',
      (token: string, equipmentId: number, payload: Parameters<typeof createEquipmentFault>[3]) =>
        createEquipmentFault(getDb(), token, equipmentId, payload)
    )
  );
  ipcMain.handle(
    'equipment:updateFaultStatus',
    wrapHandler(
      logger,
      'equipment:updateFaultStatus',
      (token: string, faultId: number, payload: Parameters<typeof updateEquipmentFaultStatus>[3]) =>
        updateEquipmentFaultStatus(getDb(), token, faultId, payload)
    )
  );
  ipcMain.handle(
    'equipment:addSparePart',
    wrapHandler(
      logger,
      'equipment:addSparePart',
      (token: string, equipmentId: number, payload: Parameters<typeof addEquipmentSparePart>[3]) =>
        addEquipmentSparePart(getDb(), token, equipmentId, payload)
    )
  );
  ipcMain.handle(
    'equipment:uploadAttachment',
    wrapHandler(
      logger,
      'equipment:uploadAttachment',
      (token: string, payload: Parameters<typeof uploadEquipmentAttachment>[3]) =>
        uploadEquipmentAttachment(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'equipment:downloadAttachment',
    wrapHandler(logger, 'equipment:downloadAttachment', (token: string, attachmentId: number) => {
      const { record, buffer } = readEquipmentAttachmentFile(getDb(), paths, token, attachmentId);
      return { record, base64Data: buffer.toString('base64') };
    })
  );
  ipcMain.handle(
    'equipment:deleteAttachment',
    wrapHandler(logger, 'equipment:deleteAttachment', (token: string, attachmentId: number) =>
      deleteEquipmentAttachment(getDb(), paths, token, attachmentId)
    )
  );

  // Phase 3: Inventory & Chemical SDS
  ipcMain.handle(
    'inventory:list',
    wrapHandler(logger, 'inventory:list', (token: string, params: InventoryQueryParams) =>
      listInventoryItems(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'inventory:transactionsList',
    wrapHandler(logger, 'inventory:transactionsList', (token: string) =>
      listRecentInventoryTransactions(getDb(), token)
    )
  );
  ipcMain.handle(
    'inventory:detail',
    wrapHandler(logger, 'inventory:detail', (token: string, itemId: number) =>
      getInventoryItemDetail(getDb(), token, itemId)
    )
  );
  ipcMain.handle(
    'inventory:create',
    wrapHandler(logger, 'inventory:create', (token: string, payload: Parameters<typeof createInventoryItem>[2]) =>
      createInventoryItem(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'inventory:update',
    wrapHandler(
      logger,
      'inventory:update',
      (token: string, itemId: number, payload: Parameters<typeof updateInventoryItem>[3]) =>
        updateInventoryItem(getDb(), token, itemId, payload)
    )
  );
  ipcMain.handle(
    'inventory:softDelete',
    wrapHandler(logger, 'inventory:softDelete', (token: string, itemId: number) =>
      softDeleteInventoryItem(getDb(), token, itemId)
    )
  );
  ipcMain.handle(
    'inventory:recordTx',
    wrapHandler(
      logger,
      'inventory:recordTx',
      (token: string, itemId: number, payload: Parameters<typeof recordInventoryTransaction>[3]) =>
        recordInventoryTransaction(getDb(), token, itemId, payload)
    )
  );
  ipcMain.handle(
    'inventory:uploadSds',
    wrapHandler(
      logger,
      'inventory:uploadSds',
      (token: string, itemId: number, payload: Parameters<typeof uploadInventorySds>[4]) =>
        uploadInventorySds(getDb(), paths, token, itemId, payload)
    )
  );
  ipcMain.handle(
    'inventory:downloadSds',
    wrapHandler(logger, 'inventory:downloadSds', (token: string, itemId: number) => {
      const { item, buffer } = readInventorySdsFile(getDb(), paths, token, itemId);
      return { item, base64Data: buffer.toString('base64') };
    })
  );

  // Phase 3: Excel Bulk Import
  ipcMain.handle(
    'bulkImport:template',
    wrapHandler(logger, 'bulkImport:template', async (token: string, entityType: BulkImportEntityType) => {
      const { filename, buffer } = await generateBulkImportTemplate(getDb(), token, entityType);
      return { filename, base64Data: buffer.toString('base64') };
    })
  );
  ipcMain.handle(
    'bulkImport:validate',
    wrapHandler(
      logger,
      'bulkImport:validate',
      (token: string, entityType: BulkImportEntityType, base64Data: string) =>
        validateBulkImportFile(getDb(), token, entityType, base64Data)
    )
  );
  ipcMain.handle(
    'bulkImport:execute',
    wrapHandler(
      logger,
      'bulkImport:execute',
      (token: string, entityType: BulkImportEntityType, base64Data: string) =>
        executeBulkImportFile(getDb(), token, entityType, base64Data)
    )
  );

  // Phase 4: WIA Scanner & Correspondence
  ipcMain.handle(
    'scanner:capabilities',
    wrapHandler(logger, 'scanner:capabilities', (token: string) => listWiaScanners(getDb(), token))
  );
  ipcMain.handle(
    'scanner:scan',
    wrapHandler(
      logger,
      'scanner:scan',
      (token: string, payload: Parameters<typeof scanFromWiaDevice>[3]) =>
        scanFromWiaDevice(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'correspondence:list',
    wrapHandler(logger, 'correspondence:list', (token: string, params: CorrespondenceQueryParams) =>
      listCorrespondence(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'correspondence:detail',
    wrapHandler(logger, 'correspondence:detail', (token: string, id: number) =>
      getCorrespondenceDetail(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'correspondence:create',
    wrapHandler(
      logger,
      'correspondence:create',
      (token: string, payload: Parameters<typeof createCorrespondence>[2]) =>
        createCorrespondence(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'correspondence:update',
    wrapHandler(
      logger,
      'correspondence:update',
      (token: string, id: number, payload: Parameters<typeof updateCorrespondence>[3]) =>
        updateCorrespondence(getDb(), token, id, payload)
    )
  );
  ipcMain.handle(
    'correspondence:softDelete',
    wrapHandler(logger, 'correspondence:softDelete', (token: string, id: number) =>
      softDeleteCorrespondence(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'correspondence:addLog',
    wrapHandler(
      logger,
      'correspondence:addLog',
      (token: string, id: number, payload: Parameters<typeof addCorrespondenceActionLog>[3]) =>
        addCorrespondenceActionLog(getDb(), token, id, payload)
    )
  );
  ipcMain.handle(
    'correspondence:uploadAttachment',
    wrapHandler(
      logger,
      'correspondence:uploadAttachment',
      (token: string, payload: Parameters<typeof uploadCorrespondenceAttachment>[3]) =>
        uploadCorrespondenceAttachment(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'correspondence:readAttachment',
    wrapHandler(logger, 'correspondence:readAttachment', (token: string, attachmentId: number) =>
      readCorrespondenceAttachment(getDb(), paths, token, attachmentId)
    )
  );
  ipcMain.handle(
    'correspondence:deleteAttachment',
    wrapHandler(logger, 'correspondence:deleteAttachment', (token: string, attachmentId: number) =>
      deleteCorrespondenceAttachment(getDb(), paths, token, attachmentId)
    )
  );

  // Phase 4: Reports Archive
  ipcMain.handle(
    'reportsArchive:list',
    wrapHandler(logger, 'reportsArchive:list', (token: string, params: ArchiveReportsQueryParams) =>
      listArchiveReports(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'reportsArchive:detail',
    wrapHandler(logger, 'reportsArchive:detail', (token: string, id: number) =>
      getArchiveReportDetail(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'reportsArchive:create',
    wrapHandler(
      logger,
      'reportsArchive:create',
      (token: string, payload: Parameters<typeof createArchiveReport>[2]) =>
        createArchiveReport(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'reportsArchive:update',
    wrapHandler(
      logger,
      'reportsArchive:update',
      (token: string, id: number, payload: Parameters<typeof updateArchiveReport>[3]) =>
        updateArchiveReport(getDb(), token, id, payload)
    )
  );
  ipcMain.handle(
    'reportsArchive:softDelete',
    wrapHandler(logger, 'reportsArchive:softDelete', (token: string, id: number) =>
      softDeleteArchiveReport(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'reportsArchive:uploadAttachment',
    wrapHandler(
      logger,
      'reportsArchive:uploadAttachment',
      (token: string, payload: Parameters<typeof uploadArchiveReportAttachment>[3]) =>
        uploadArchiveReportAttachment(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'reportsArchive:readAttachment',
    wrapHandler(logger, 'reportsArchive:readAttachment', (token: string, attachmentId: number) =>
      readArchiveReportAttachment(getDb(), paths, token, attachmentId)
    )
  );
  ipcMain.handle(
    'reportsArchive:deleteAttachment',
    wrapHandler(logger, 'reportsArchive:deleteAttachment', (token: string, attachmentId: number) =>
      deleteArchiveReportAttachment(getDb(), paths, token, attachmentId)
    )
  );

  // Phase 4: Daily Operations
  ipcMain.handle(
    'operations:list',
    wrapHandler(logger, 'operations:list', (token: string, params: OperationsQueryParams) =>
      listDailyOperations(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'operations:detail',
    wrapHandler(logger, 'operations:detail', (token: string, id: number) =>
      getDailyOperationDetail(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'operations:create',
    wrapHandler(
      logger,
      'operations:create',
      (token: string, payload: Parameters<typeof createDailyOperation>[2]) =>
        createDailyOperation(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'operations:update',
    wrapHandler(
      logger,
      'operations:update',
      (token: string, id: number, payload: Parameters<typeof updateDailyOperation>[3]) =>
        updateDailyOperation(getDb(), token, id, payload)
    )
  );
  ipcMain.handle(
    'operations:softDelete',
    wrapHandler(logger, 'operations:softDelete', (token: string, id: number) =>
      softDeleteDailyOperation(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'operations:uploadAttachment',
    wrapHandler(
      logger,
      'operations:uploadAttachment',
      (token: string, payload: Parameters<typeof uploadOperationAttachment>[3]) =>
        uploadOperationAttachment(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'operations:readAttachment',
    wrapHandler(logger, 'operations:readAttachment', (token: string, attachmentId: number) =>
      readOperationAttachment(getDb(), paths, token, attachmentId)
    )
  );
  ipcMain.handle(
    'operations:deleteAttachment',
    wrapHandler(logger, 'operations:deleteAttachment', (token: string, attachmentId: number) =>
      deleteOperationAttachment(getDb(), paths, token, attachmentId)
    )
  );

  // Phase 4: Meetings & Tasks
  ipcMain.handle(
    'meetings:list',
    wrapHandler(logger, 'meetings:list', (token: string, params: Parameters<typeof listMeetings>[2]) =>
      listMeetings(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'meetings:detail',
    wrapHandler(logger, 'meetings:detail', (token: string, id: number) =>
      getMeetingDetail(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'meetings:create',
    wrapHandler(
      logger,
      'meetings:create',
      (token: string, payload: Parameters<typeof createMeeting>[2]) =>
        createMeeting(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'meetings:update',
    wrapHandler(
      logger,
      'meetings:update',
      (token: string, id: number, payload: Parameters<typeof updateMeeting>[3]) =>
        updateMeeting(getDb(), token, id, payload)
    )
  );
  ipcMain.handle(
    'meetings:softDelete',
    wrapHandler(logger, 'meetings:softDelete', (token: string, id: number) =>
      softDeleteMeeting(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'meetings:uploadAttachment',
    wrapHandler(
      logger,
      'meetings:uploadAttachment',
      (token: string, payload: Parameters<typeof uploadMeetingAttachment>[3]) =>
        uploadMeetingAttachment(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'meetings:readAttachment',
    wrapHandler(logger, 'meetings:readAttachment', (token: string, attachmentId: number) =>
      readMeetingAttachment(getDb(), paths, token, attachmentId)
    )
  );
  ipcMain.handle(
    'meetings:deleteAttachment',
    wrapHandler(logger, 'meetings:deleteAttachment', (token: string, attachmentId: number) =>
      deleteMeetingAttachment(getDb(), paths, token, attachmentId)
    )
  );

  ipcMain.handle(
    'tasks:list',
    wrapHandler(logger, 'tasks:list', (token: string, params: Parameters<typeof listTasks>[2]) =>
      listTasks(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'tasks:create',
    wrapHandler(logger, 'tasks:create', (token: string, payload: Parameters<typeof createTask>[2]) =>
      createTask(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'tasks:update',
    wrapHandler(
      logger,
      'tasks:update',
      (token: string, id: number, payload: Parameters<typeof updateTask>[3]) =>
        updateTask(getDb(), token, id, payload)
    )
  );
  ipcMain.handle(
    'tasks:softDelete',
    wrapHandler(logger, 'tasks:softDelete', (token: string, id: number) =>
      softDeleteTask(getDb(), token, id)
    )
  );

  // Phase 4: Safety Records
  ipcMain.handle(
    'safety:list',
    wrapHandler(logger, 'safety:list', (token: string, params: SafetyQueryParams) =>
      listSafetyRecords(getDb(), token, params)
    )
  );
  ipcMain.handle(
    'safety:detail',
    wrapHandler(logger, 'safety:detail', (token: string, id: number) =>
      getSafetyRecordDetail(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'safety:create',
    wrapHandler(
      logger,
      'safety:create',
      (token: string, payload: Parameters<typeof createSafetyRecord>[2]) =>
        createSafetyRecord(getDb(), token, payload)
    )
  );
  ipcMain.handle(
    'safety:update',
    wrapHandler(
      logger,
      'safety:update',
      (token: string, id: number, payload: Parameters<typeof updateSafetyRecord>[3]) =>
        updateSafetyRecord(getDb(), token, id, payload)
    )
  );
  ipcMain.handle(
    'safety:softDelete',
    wrapHandler(logger, 'safety:softDelete', (token: string, id: number) =>
      softDeleteSafetyRecord(getDb(), token, id)
    )
  );
  ipcMain.handle(
    'safety:uploadAttachment',
    wrapHandler(
      logger,
      'safety:uploadAttachment',
      (token: string, payload: Parameters<typeof uploadSafetyAttachment>[3]) =>
        uploadSafetyAttachment(getDb(), paths, token, payload)
    )
  );
  ipcMain.handle(
    'safety:readAttachment',
    wrapHandler(logger, 'safety:readAttachment', (token: string, attachmentId: number) =>
      readSafetyAttachment(getDb(), paths, token, attachmentId)
    )
  );
  ipcMain.handle(
    'safety:deleteAttachment',
    wrapHandler(logger, 'safety:deleteAttachment', (token: string, attachmentId: number) =>
      deleteSafetyAttachment(getDb(), paths, token, attachmentId)
    )
  );

  // Phase 5: Global Search, Official Reporting & Backup/Restore
  ipcMain.handle(
    'search:global',
    wrapHandler(
      logger,
      'search:global',
      (
        token: string,
        query: string,
        category?: GlobalSearchCategory,
        limitPerCategory?: number
      ) => globalSearch(getDb(), token, query, category, limitPerCategory)
    )
  );
  ipcMain.handle(
    'reports:previewHtml',
    wrapHandler(logger, 'reports:previewHtml', (token: string, input: ReportGenerateInput) =>
      buildOfficialReportHtml(getDb(), paths, token, input)
    )
  );
  ipcMain.handle(
    'reports:exportExcel',
    wrapHandler(logger, 'reports:exportExcel', (token: string, input: ReportGenerateInput) =>
      exportModuleExcel(getDb(), paths, token, input)
    )
  );
  ipcMain.handle(
    'reports:recordPdfAudit',
    wrapHandler(
      logger,
      'reports:recordPdfAudit',
      (token: string, dataset: ReportDatasetType, reportNumber: string, rowCount: number) => {
        recordPdfExportAudit(getDb(), token, dataset, reportNumber, rowCount);
        return { success: true };
      }
    )
  );
  ipcMain.handle(
    'backups:list',
    wrapHandler(logger, 'backups:list', (token: string) =>
      listBackups(getDb(), paths, token)
    )
  );
  ipcMain.handle(
    'backups:create',
    wrapHandler(
      logger,
      'backups:create',
      (
        token: string,
        options?: { targetDir?: string; notes?: string }
      ) =>
        createBackupArchive(getDb(), paths, { token }, {
          backupType: 'manual',
          targetDir: options?.targetDir,
          notes: options?.notes,
        })
    )
  );
  ipcMain.handle(
    'backups:verify',
    wrapHandler(
      logger,
      'backups:verify',
      (
        token: string,
        target: {
          backupId?: number;
          archivePath?: string;
          archiveBase64?: string;
          filename?: string;
        }
      ) => verifyBackupArchive(getDb(), paths, token, target)
    )
  );
  ipcMain.handle(
    'backups:restore',
    wrapHandler(
      logger,
      'backups:restore',
      async (
        token: string,
        input: {
          backupId?: number;
          archivePath?: string;
          archiveBase64?: string;
          filename?: string;
          confirmPhrase: string;
        }
      ) => {
        const res = await restoreBackupArchive(dbHolder, paths, token, input);
        hooks?.onRestored?.();
        return res;
      }
    )
  );
}
