import { contextBridge, ipcRenderer } from 'electron';

function invokeChannel<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args) as Promise<T>;
}

contextBridge.exposeInMainWorld('pvtDesktop', {
  isElectron: true,
  bootStatus: () => invokeChannel('auth:bootStatus'),
  firstRunSetup: (payload: unknown) => invokeChannel('auth:firstRunSetup', payload),
  login: (payload: unknown) => invokeChannel('auth:login', payload),
  session: (token: string) => invokeChannel('auth:session', token),
  heartbeat: (token: string) => invokeChannel('auth:heartbeat', token),
  lock: (token: string) => invokeChannel('auth:lock', token),
  unlock: (token: string, password: string) =>
    invokeChannel('auth:unlock', token, password),
  logout: (token: string) => invokeChannel('auth:logout', token),
  adminReset: (token: string, currentPassword: string, confirmationPhrase: string) =>
    invokeChannel('auth:adminReset', token, currentPassword, confirmationPhrase),

  dashboardSummary: (token: string) => invokeChannel('dashboard:summary', token),

  usersList: (token: string, params: unknown) =>
    invokeChannel('users:list', token, params),
  usersCreate: (token: string, payload: unknown) =>
    invokeChannel('users:create', token, payload),
  usersUpdate: (token: string, userId: number, payload: unknown) =>
    invokeChannel('users:update', token, userId, payload),
  usersSoftDelete: (token: string, userId: number) =>
    invokeChannel('users:softDelete', token, userId),
  usersGetOverrides: (token: string, userId: number) =>
    invokeChannel('users:getOverrides', token, userId),
  usersSetOverrides: (token: string, userId: number, overrides: unknown) =>
    invokeChannel('users:setOverrides', token, userId, overrides),

  rolesMatrix: (token: string) => invokeChannel('roles:matrix', token),
  rolesUpdate: (token: string, roleCode: string, permissions: string[]) =>
    invokeChannel('roles:update', token, roleCode, permissions),

  lookupsList: (token: string, params: unknown) =>
    invokeChannel('lookups:list', token, params),
  lookupsCreate: (token: string, payload: unknown) =>
    invokeChannel('lookups:create', token, payload),
  lookupsUpdate: (token: string, id: number, payload: unknown) =>
    invokeChannel('lookups:update', token, id, payload),
  lookupsSoftDelete: (token: string, id: number) =>
    invokeChannel('lookups:softDelete', token, id),

  auditList: (token: string, params: unknown) =>
    invokeChannel('audit:list', token, params),

  recycleList: (token: string) => invokeChannel('recycle:list', token),
  recycleRestore: (token: string, entityType: string, id: number) =>
    invokeChannel('recycle:restore', token, entityType, id),
  recyclePurge: (token: string, entityType: string, id: number) =>
    invokeChannel('recycle:purge', token, entityType, id),

  settingsGet: (token: string) => invokeChannel('settings:get', token),
  settingsUpdate: (token: string, payload: unknown) =>
    invokeChannel('settings:update', token, payload),
  settingsUploadLogo: (token: string, payload: unknown) =>
    invokeChannel('settings:uploadLogo', token, payload),
  settingsClearLogo: (token: string) => invokeChannel('settings:clearLogo', token),
  settingsErrorLogs: (token: string) => invokeChannel('settings:errorLogs', token),
  pickDirectory: (token: string) =>
    invokeChannel('system:pickDirectory', token),

  // Phase 2 bridges
  fieldsList: (token: string, params: unknown) =>
    invokeChannel('fields:list', token, params),
  fieldsDetail: (token: string, fieldId: number) =>
    invokeChannel('fields:detail', token, fieldId),
  fieldsCreate: (token: string, payload: unknown) =>
    invokeChannel('fields:create', token, payload),
  fieldsUpdate: (token: string, fieldId: number, payload: unknown) =>
    invokeChannel('fields:update', token, fieldId, payload),
  fieldsSoftDelete: (token: string, fieldId: number) =>
    invokeChannel('fields:softDelete', token, fieldId),

  wellsList: (token: string, params: unknown) =>
    invokeChannel('wells:list', token, params),
  wellsDetail: (token: string, wellId: number) =>
    invokeChannel('wells:detail', token, wellId),
  wellsCreate: (token: string, payload: unknown) =>
    invokeChannel('wells:create', token, payload),
  wellsUpdate: (token: string, wellId: number, payload: unknown) =>
    invokeChannel('wells:update', token, wellId, payload),
  wellsSoftDelete: (token: string, wellId: number) =>
    invokeChannel('wells:softDelete', token, wellId),

  cylindersList: (token: string, params: unknown) =>
    invokeChannel('cylinders:list', token, params),
  cylindersCreate: (token: string, payload: unknown) =>
    invokeChannel('cylinders:create', token, payload),
  cylindersUpdate: (token: string, id: number, payload: unknown) =>
    invokeChannel('cylinders:update', token, id, payload),
  cylindersSoftDelete: (token: string, id: number) =>
    invokeChannel('cylinders:softDelete', token, id),

  samplesList: (token: string, params: unknown) =>
    invokeChannel('samples:list', token, params),
  samplesDetail: (token: string, sampleId: number) =>
    invokeChannel('samples:detail', token, sampleId),
  samplesCreate: (token: string, payload: unknown) =>
    invokeChannel('samples:create', token, payload),
  samplesUpdate: (token: string, sampleId: number, payload: unknown) =>
    invokeChannel('samples:update', token, sampleId, payload),
  samplesSoftDelete: (token: string, sampleId: number) =>
    invokeChannel('samples:softDelete', token, sampleId),
  samplesAddCustody: (token: string, sampleId: number, payload: unknown) =>
    invokeChannel('samples:addCustody', token, sampleId, payload),
  samplesRecordQc: (token: string, sampleId: number, payload: unknown) =>
    invokeChannel('samples:recordQc', token, sampleId, payload),
  samplesToggleQr: (token: string, sampleId: number, enabled: boolean) =>
    invokeChannel('samples:toggleQr', token, sampleId, enabled),
  samplesQrLookup: (token: string, rawText: string) =>
    invokeChannel('samples:qrLookup', token, rawText),

  pvtList: (token: string, params: unknown) =>
    invokeChannel('pvt:list', token, params),
  pvtDetail: (token: string, analysisId: number) =>
    invokeChannel('pvt:detail', token, analysisId),
  pvtCompare: (token: string, ids: number[]) =>
    invokeChannel('pvt:compare', token, ids),
  pvtCreate: (token: string, payload: unknown) =>
    invokeChannel('pvt:create', token, payload),
  pvtUpdate: (token: string, analysisId: number, payload: unknown) =>
    invokeChannel('pvt:update', token, analysisId, payload),
  pvtSoftDelete: (token: string, analysisId: number) =>
    invokeChannel('pvt:softDelete', token, analysisId),

  attachmentsList: (token: string, entityType: string, entityId: number) =>
    invokeChannel('attachments:list', token, entityType, entityId),
  attachmentsUpload: (token: string, payload: unknown) =>
    invokeChannel('attachments:upload', token, payload),
  attachmentsDownload: (token: string, attachmentId: number) =>
    invokeChannel('attachments:download', token, attachmentId),
  attachmentsDelete: (token: string, attachmentId: number) =>
    invokeChannel('attachments:delete', token, attachmentId),

  // Phase 3 bridges
  employeesList: (token: string, params: unknown) =>
    invokeChannel('employees:list', token, params),
  employeesReports: (token: string, filters: unknown) =>
    invokeChannel('employees:reports', token, filters),
  employeesDetail: (token: string, employeeId: number) =>
    invokeChannel('employees:detail', token, employeeId),
  employeesCreate: (token: string, payload: unknown) =>
    invokeChannel('employees:create', token, payload),
  employeesUpdate: (token: string, employeeId: number, payload: unknown) =>
    invokeChannel('employees:update', token, employeeId, payload),
  employeesSoftDelete: (token: string, employeeId: number) =>
    invokeChannel('employees:softDelete', token, employeeId),
  employeesRecordTransfer: (token: string, employeeId: number, payload: unknown) =>
    invokeChannel('employees:recordTransfer', token, employeeId, payload),
  hrAttendanceList: (token: string, params: unknown) =>
    invokeChannel('hr:attendanceList', token, params),
  hrAttendanceUpsert: (token: string, payload: unknown) =>
    invokeChannel('hr:attendanceUpsert', token, payload),
  hrLeavesList: (token: string, params: unknown) =>
    invokeChannel('hr:leavesList', token, params),
  hrLeavesCreate: (token: string, payload: unknown) =>
    invokeChannel('hr:leavesCreate', token, payload),
  hrLeavesUpdateStatus: (token: string, leaveId: number, status: string) =>
    invokeChannel('hr:leavesUpdateStatus', token, leaveId, status),
  hrCoursesList: (token: string, employeeId?: number) =>
    invokeChannel('hr:coursesList', token, employeeId),
  hrCoursesCreate: (token: string, payload: unknown) =>
    invokeChannel('hr:coursesCreate', token, payload),
  hrHolidaysList: (token: string) => invokeChannel('hr:holidaysList', token),
  hrHolidaysCreate: (token: string, payload: unknown) =>
    invokeChannel('hr:holidaysCreate', token, payload),
  hrHolidaysSoftDelete: (token: string, holidayId: number) =>
    invokeChannel('hr:holidaysSoftDelete', token, holidayId),

  hrDocRequirementsList: (token: string) =>
    invokeChannel('hr:docRequirementsList', token),
  hrDocRequirementSet: (token: string, code: string, isRequired: boolean) =>
    invokeChannel('hr:docRequirementSet', token, code, isRequired),
  hrFilePermissionsList: (token: string) =>
    invokeChannel('hr:filePermissionsList', token),
  hrFilePermissionSet: (token: string, userId: number, payload: unknown) =>
    invokeChannel('hr:filePermissionSet', token, userId, payload),
  hrDocumentsUpload: (token: string, payload: unknown) =>
    invokeChannel('hr:documentsUpload', token, payload),
  hrDocumentsUpdate: (token: string, docId: number, payload: unknown) =>
    invokeChannel('hr:documentsUpdate', token, docId, payload),
  hrDocumentsFile: (token: string, docId: number, mode: string) =>
    invokeChannel('hr:documentsFile', token, docId, mode),
  hrDocumentsSoftDelete: (token: string, docId: number) =>
    invokeChannel('hr:documentsSoftDelete', token, docId),

  equipmentList: (token: string, params: unknown) =>
    invokeChannel('equipment:list', token, params),
  equipmentDetail: (token: string, equipmentId: number) =>
    invokeChannel('equipment:detail', token, equipmentId),
  equipmentCreate: (token: string, payload: unknown) =>
    invokeChannel('equipment:create', token, payload),
  equipmentUpdate: (token: string, equipmentId: number, payload: unknown) =>
    invokeChannel('equipment:update', token, equipmentId, payload),
  equipmentSoftDelete: (token: string, equipmentId: number) =>
    invokeChannel('equipment:softDelete', token, equipmentId),
  equipmentAddMaintenance: (token: string, equipmentId: number, payload: unknown) =>
    invokeChannel('equipment:addMaintenance', token, equipmentId, payload),
  equipmentAddTransfer: (token: string, equipmentId: number, payload: unknown) =>
    invokeChannel('equipment:addTransfer', token, equipmentId, payload),
  equipmentAddFault: (token: string, equipmentId: number, payload: unknown) =>
    invokeChannel('equipment:addFault', token, equipmentId, payload),
  equipmentUpdateFaultStatus: (token: string, faultId: number, payload: unknown) =>
    invokeChannel('equipment:updateFaultStatus', token, faultId, payload),
  equipmentAddSparePart: (token: string, equipmentId: number, payload: unknown) =>
    invokeChannel('equipment:addSparePart', token, equipmentId, payload),
  equipmentUploadAttachment: (token: string, payload: unknown) =>
    invokeChannel('equipment:uploadAttachment', token, payload),
  equipmentDownloadAttachment: (token: string, attachmentId: number) =>
    invokeChannel('equipment:downloadAttachment', token, attachmentId),
  equipmentDeleteAttachment: (token: string, attachmentId: number) =>
    invokeChannel('equipment:deleteAttachment', token, attachmentId),

  inventoryList: (token: string, params: unknown) =>
    invokeChannel('inventory:list', token, params),
  inventoryTransactionsList: (token: string) =>
    invokeChannel('inventory:transactionsList', token),
  inventoryDetail: (token: string, itemId: number) =>
    invokeChannel('inventory:detail', token, itemId),
  inventoryCreate: (token: string, payload: unknown) =>
    invokeChannel('inventory:create', token, payload),
  inventoryUpdate: (token: string, itemId: number, payload: unknown) =>
    invokeChannel('inventory:update', token, itemId, payload),
  inventorySoftDelete: (token: string, itemId: number) =>
    invokeChannel('inventory:softDelete', token, itemId),
  inventoryRecordTx: (token: string, itemId: number, payload: unknown) =>
    invokeChannel('inventory:recordTx', token, itemId, payload),
  inventoryUploadSds: (token: string, itemId: number, payload: unknown) =>
    invokeChannel('inventory:uploadSds', token, itemId, payload),
  inventoryDownloadSds: (token: string, itemId: number) =>
    invokeChannel('inventory:downloadSds', token, itemId),

  bulkImportTemplate: (token: string, entityType: string) =>
    invokeChannel('bulkImport:template', token, entityType),
  bulkImportValidate: (token: string, entityType: string, base64Data: string) =>
    invokeChannel('bulkImport:validate', token, entityType, base64Data),
  bulkImportExecute: (token: string, entityType: string, base64Data: string) =>
    invokeChannel('bulkImport:execute', token, entityType, base64Data),

  // Phase 4 bridges
  scannerCapabilities: (token: string) => invokeChannel('scanner:capabilities', token),
  scannerScan: (token: string, payload: unknown) => invokeChannel('scanner:scan', token, payload),

  correspondenceList: (token: string, params: unknown) =>
    invokeChannel('correspondence:list', token, params),
  correspondenceDetail: (token: string, id: number) =>
    invokeChannel('correspondence:detail', token, id),
  correspondenceCreate: (token: string, payload: unknown) =>
    invokeChannel('correspondence:create', token, payload),
  correspondenceUpdate: (token: string, id: number, payload: unknown) =>
    invokeChannel('correspondence:update', token, id, payload),
  correspondenceSoftDelete: (token: string, id: number) =>
    invokeChannel('correspondence:softDelete', token, id),
  correspondenceAddLog: (token: string, id: number, payload: unknown) =>
    invokeChannel('correspondence:addLog', token, id, payload),
  correspondenceUploadAttachment: (token: string, payload: unknown) =>
    invokeChannel('correspondence:uploadAttachment', token, payload),
  correspondenceReadAttachment: (token: string, attachmentId: number) =>
    invokeChannel('correspondence:readAttachment', token, attachmentId),
  correspondenceDeleteAttachment: (token: string, attachmentId: number) =>
    invokeChannel('correspondence:deleteAttachment', token, attachmentId),

  reportsArchiveList: (token: string, params: unknown) =>
    invokeChannel('reportsArchive:list', token, params),
  reportsArchiveDetail: (token: string, id: number) =>
    invokeChannel('reportsArchive:detail', token, id),
  reportsArchiveCreate: (token: string, payload: unknown) =>
    invokeChannel('reportsArchive:create', token, payload),
  reportsArchiveUpdate: (token: string, id: number, payload: unknown) =>
    invokeChannel('reportsArchive:update', token, id, payload),
  reportsArchiveSoftDelete: (token: string, id: number) =>
    invokeChannel('reportsArchive:softDelete', token, id),
  reportsArchiveUploadAttachment: (token: string, payload: unknown) =>
    invokeChannel('reportsArchive:uploadAttachment', token, payload),
  reportsArchiveReadAttachment: (token: string, attachmentId: number) =>
    invokeChannel('reportsArchive:readAttachment', token, attachmentId),
  reportsArchiveDeleteAttachment: (token: string, attachmentId: number) =>
    invokeChannel('reportsArchive:deleteAttachment', token, attachmentId),

  operationsList: (token: string, params: unknown) =>
    invokeChannel('operations:list', token, params),
  operationsDetail: (token: string, id: number) =>
    invokeChannel('operations:detail', token, id),
  operationsCreate: (token: string, payload: unknown) =>
    invokeChannel('operations:create', token, payload),
  operationsUpdate: (token: string, id: number, payload: unknown) =>
    invokeChannel('operations:update', token, id, payload),
  operationsSoftDelete: (token: string, id: number) =>
    invokeChannel('operations:softDelete', token, id),
  operationsUploadAttachment: (token: string, payload: unknown) =>
    invokeChannel('operations:uploadAttachment', token, payload),
  operationsReadAttachment: (token: string, attachmentId: number) =>
    invokeChannel('operations:readAttachment', token, attachmentId),
  operationsDeleteAttachment: (token: string, attachmentId: number) =>
    invokeChannel('operations:deleteAttachment', token, attachmentId),

  meetingsList: (token: string, params: unknown) =>
    invokeChannel('meetings:list', token, params),
  meetingsDetail: (token: string, id: number) =>
    invokeChannel('meetings:detail', token, id),
  meetingsCreate: (token: string, payload: unknown) =>
    invokeChannel('meetings:create', token, payload),
  meetingsUpdate: (token: string, id: number, payload: unknown) =>
    invokeChannel('meetings:update', token, id, payload),
  meetingsSoftDelete: (token: string, id: number) =>
    invokeChannel('meetings:softDelete', token, id),
  meetingsUploadAttachment: (token: string, payload: unknown) =>
    invokeChannel('meetings:uploadAttachment', token, payload),
  meetingsReadAttachment: (token: string, attachmentId: number) =>
    invokeChannel('meetings:readAttachment', token, attachmentId),
  meetingsDeleteAttachment: (token: string, attachmentId: number) =>
    invokeChannel('meetings:deleteAttachment', token, attachmentId),

  tasksList: (token: string, params: unknown) =>
    invokeChannel('tasks:list', token, params),
  tasksCreate: (token: string, payload: unknown) =>
    invokeChannel('tasks:create', token, payload),
  tasksUpdate: (token: string, id: number, payload: unknown) =>
    invokeChannel('tasks:update', token, id, payload),
  tasksSoftDelete: (token: string, id: number) =>
    invokeChannel('tasks:softDelete', token, id),

  safetyList: (token: string, params: unknown) =>
    invokeChannel('safety:list', token, params),
  safetyDetail: (token: string, id: number) =>
    invokeChannel('safety:detail', token, id),
  safetyCreate: (token: string, payload: unknown) =>
    invokeChannel('safety:create', token, payload),
  safetyUpdate: (token: string, id: number, payload: unknown) =>
    invokeChannel('safety:update', token, id, payload),
  safetySoftDelete: (token: string, id: number) =>
    invokeChannel('safety:softDelete', token, id),
  safetyUploadAttachment: (token: string, payload: unknown) =>
    invokeChannel('safety:uploadAttachment', token, payload),
  safetyReadAttachment: (token: string, attachmentId: number) =>
    invokeChannel('safety:readAttachment', token, attachmentId),
  safetyDeleteAttachment: (token: string, attachmentId: number) =>
    invokeChannel('safety:deleteAttachment', token, attachmentId),

  // Phase 5 bridges
  pickBackupFile: (token: string) =>
    invokeChannel('system:pickBackupFile', token),
  globalSearch: (
    token: string,
    query: string,
    category?: string,
    limitPerCategory?: number
  ) => invokeChannel('search:global', token, query, category, limitPerCategory),
  reportsPreviewHtml: (token: string, input: unknown) =>
    invokeChannel('reports:previewHtml', token, input),
  reportsRenderPdf: (token: string, input: unknown) =>
    invokeChannel('reports:renderPdf', token, input),
  reportsPrintHtml: (token: string, html: string) =>
    invokeChannel('reports:printHtml', token, html),
  reportsExportExcel: (token: string, input: unknown) =>
    invokeChannel('reports:exportExcel', token, input),
  backupsList: (token: string) => invokeChannel('backups:list', token),
  backupsCreate: (token: string, options?: unknown) =>
    invokeChannel('backups:create', token, options),
  backupsVerify: (token: string, target: unknown) =>
    invokeChannel('backups:verify', token, target),
  backupsRestore: (token: string, payload: unknown) =>
    invokeChannel('backups:restore', token, payload),
});
