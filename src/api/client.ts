import type {
  ArchiveReportAttachmentRecord,
  ArchiveReportRecord,
  AttendanceStatus,
  AuditLogRecord,
  AuthenticatedSession,
  BootStatus,
  BulkImportEntityType,
  BulkImportExecuteResult,
  BulkImportValidationResult,
  CorrespondenceAttachmentRecord,
  CorrespondenceLogRecord,
  CorrespondencePriority,
  CorrespondenceRecord,
  CorrespondenceStatus,
  CorrespondenceType,
  CourseStatus,
  CustodyStage,
  CylinderRecord,
  CylinderStatus,
  CylinderType,
  DailyOperationAttachmentRecord,
  DailyOperationRecord,
  DashboardSummary,
  DensityUnit,
  EmployeeAttendanceRecord,
  EmployeeCourseRecord,
  EmployeeDigitalDocumentRecord,
  EmployeeDigitalFileSummary,
  EmployeeDocRequirementRecord,
  EmployeeFilePermissionPolicy,
  EmployeeLeaveRecord,
  EmployeeRecord,
  EmployeeScopeMode,
  EmployeeTransferRecord,
  EmployeeTransferType,
  EmploymentStatus,
  EquipmentAttachmentCategory,
  EquipmentAttachmentRecord,
  EquipmentFaultRecord,
  EquipmentMaintenanceRecord,
  EquipmentOperationalStatus,
  EquipmentRecord,
  EquipmentSparePartRecord,
  EquipmentTransferRecord,
  FaultResolutionStatus,
  FaultSeverity,
  FieldRecord,
  HazardClass,
  HolidayType,
  InventoryItemRecord,
  InventoryTransactionRecord,
  InventoryTransactionType,
  LabAttachmentRecord,
  LeaveStatus,
  LogEntry,
  LookupCategory,
  LookupValueRecord,
  MaintenanceRecordType,
  MeetingAttachmentRecord,
  MeetingRecord,
  OfficialHolidayRecord,
  OperationStatus,
  PaginatedResult,
  PermissionCode,
  PermissionRecord,
  PressureUnit,
  PvtAnalysisRecord,
  PvtAnalysisType,
  PvtStageMeasurement,
  QcState,
  RecycleBinEntry,
  RecycleEntityType,
  ReportCategory,
  RoleCode,
  RoleRecord,
  SafetyAttachmentRecord,
  SafetyRecord,
  SafetyRecordType,
  SafetySeverity,
  SafetyStatus,
  SampleCustodyLog,
  SampleRecord,
  ScannerColorMode,
  ScannerOutputFormat,
  SelfContainedSampleQrPayload,
  TaskAssignedToType,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  WiaCapabilitiesResponse,
  WiaScanResult,
  SystemSettingsPayload,
  TempUnit,
  UserPermissionOverride,
  UserSummary,
  VolumeUnit,
  WellRecord,
  DocTypeScopeMode,
  BackupHistoryRecord,
  BackupIntegrityResult,
  ExcelExportResult,
  GlobalSearchCategory,
  GlobalSearchResponse,
  ReportDatasetType,
  ReportGenerateInput,
  ReportHtmlPreviewResponse,
  ReportPdfResult,
} from '../types/domain.ts';

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 400, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface IpcEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message: string; code: string; statusCode: number };
}

interface ElectronPvtBridge {
  isElectron?: boolean;
  bootStatus: () => Promise<IpcEnvelope<BootStatus>>;
  firstRunSetup: (payload: unknown) => Promise<IpcEnvelope<AuthenticatedSession>>;
  login: (payload: unknown) => Promise<IpcEnvelope<AuthenticatedSession>>;
  session: (token: string) => Promise<IpcEnvelope<AuthenticatedSession>>;
  heartbeat: (
    token: string
  ) => Promise<IpcEnvelope<{ is_locked: boolean; auto_lock_minutes: number }>>;
  lock: (token: string) => Promise<IpcEnvelope<{ is_locked: boolean }>>;
  unlock: (
    token: string,
    password: string
  ) => Promise<IpcEnvelope<AuthenticatedSession>>;
  logout: (token: string) => Promise<IpcEnvelope<void>>;
  adminReset: (
    token: string,
    currentPassword: string,
    confirmationPhrase: string
  ) => Promise<IpcEnvelope<void>>;
  dashboardSummary: (token: string) => Promise<IpcEnvelope<DashboardSummary>>;
  usersList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<UserSummary>>>;
  usersCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<UserSummary>>;
  usersUpdate: (
    token: string,
    userId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<UserSummary>>;
  usersSoftDelete: (token: string, userId: number) => Promise<IpcEnvelope<void>>;
  usersGetOverrides: (
    token: string,
    userId: number
  ) => Promise<IpcEnvelope<UserPermissionOverride[]>>;
  usersSetOverrides: (
    token: string,
    userId: number,
    overrides: unknown
  ) => Promise<IpcEnvelope<UserPermissionOverride[]>>;
  rolesMatrix: (
    token: string
  ) => Promise<
    IpcEnvelope<{ roles: RoleRecord[]; allPermissions: PermissionRecord[] }>
  >;
  rolesUpdate: (
    token: string,
    roleCode: RoleCode,
    permissions: PermissionCode[]
  ) => Promise<IpcEnvelope<void>>;
  lookupsList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<LookupValueRecord>>>;
  lookupsCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<LookupValueRecord>>;
  lookupsUpdate: (
    token: string,
    id: number,
    payload: unknown
  ) => Promise<IpcEnvelope<LookupValueRecord>>;
  lookupsSoftDelete: (token: string, id: number) => Promise<IpcEnvelope<void>>;
  auditList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<AuditLogRecord>>>;
  recycleList: (token: string) => Promise<IpcEnvelope<RecycleBinEntry[]>>;
  recycleRestore: (
    token: string,
    entityType: RecycleEntityType,
    id: number
  ) => Promise<IpcEnvelope<void>>;
  recyclePurge: (
    token: string,
    entityType: RecycleEntityType,
    id: number
  ) => Promise<IpcEnvelope<void>>;
  settingsGet: (token: string) => Promise<IpcEnvelope<SystemSettingsPayload>>;
  settingsUpdate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<SystemSettingsPayload>>;
  settingsUploadLogo: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<SystemSettingsPayload>>;
  settingsClearLogo: (
    token: string
  ) => Promise<IpcEnvelope<SystemSettingsPayload>>;
  settingsErrorLogs: (token: string) => Promise<IpcEnvelope<LogEntry[]>>;
  pickDirectory: (token: string) => Promise<IpcEnvelope<string | null>>;

  // Phase 2
  fieldsList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<FieldRecord>>>;
  fieldsDetail: (
    token: string,
    fieldId: number
  ) => Promise<
    IpcEnvelope<{
      field: FieldRecord;
      wells: WellRecord[];
      samples: SampleRecord[];
      analyses: PvtAnalysisRecord[];
    }>
  >;
  fieldsCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<FieldRecord>>;
  fieldsUpdate: (
    token: string,
    fieldId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<FieldRecord>>;
  fieldsSoftDelete: (token: string, fieldId: number) => Promise<IpcEnvelope<void>>;

  wellsList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<WellRecord>>>;
  wellsDetail: (
    token: string,
    wellId: number
  ) => Promise<
    IpcEnvelope<{
      well: WellRecord;
      samples: SampleRecord[];
      analyses: PvtAnalysisRecord[];
    }>
  >;
  wellsCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<WellRecord>>;
  wellsUpdate: (
    token: string,
    wellId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<WellRecord>>;
  wellsSoftDelete: (token: string, wellId: number) => Promise<IpcEnvelope<void>>;

  cylindersList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<CylinderRecord>>>;
  cylindersCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<CylinderRecord>>;
  cylindersUpdate: (
    token: string,
    id: number,
    payload: unknown
  ) => Promise<IpcEnvelope<CylinderRecord>>;
  cylindersSoftDelete: (token: string, id: number) => Promise<IpcEnvelope<void>>;

  samplesList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<SampleRecord>>>;
  samplesDetail: (
    token: string,
    sampleId: number
  ) => Promise<
    IpcEnvelope<{
      sample: SampleRecord;
      custodyLogs: SampleCustodyLog[];
      attachments: LabAttachmentRecord[];
      analyses: PvtAnalysisRecord[];
    }>
  >;
  samplesCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<SampleRecord>>;
  samplesUpdate: (
    token: string,
    sampleId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<SampleRecord>>;
  samplesSoftDelete: (token: string, sampleId: number) => Promise<IpcEnvelope<void>>;
  samplesAddCustody: (
    token: string,
    sampleId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<SampleCustodyLog>>;
  samplesRecordQc: (
    token: string,
    sampleId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<SampleRecord>>;
  samplesToggleQr: (
    token: string,
    sampleId: number,
    enabled: boolean
  ) => Promise<IpcEnvelope<SampleRecord>>;
  samplesQrLookup: (
    token: string,
    rawText: string
  ) => Promise<
    IpcEnvelope<{
      matchedSample: SampleRecord | null;
      parsed: {
        sampleNumber: string | null;
        offlinePayload: SelfContainedSampleQrPayload | null;
        rawText: string;
      };
    }>
  >;

  pvtList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<PvtAnalysisRecord>>>;
  pvtDetail: (
    token: string,
    analysisId: number
  ) => Promise<
    IpcEnvelope<{
      analysis: PvtAnalysisRecord;
      attachments: LabAttachmentRecord[];
    }>
  >;
  pvtCompare: (
    token: string,
    ids: number[]
  ) => Promise<IpcEnvelope<PvtAnalysisRecord[]>>;
  pvtCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<PvtAnalysisRecord>>;
  pvtUpdate: (
    token: string,
    analysisId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<PvtAnalysisRecord>>;
  pvtSoftDelete: (token: string, analysisId: number) => Promise<IpcEnvelope<void>>;

  attachmentsList: (
    token: string,
    entityType: 'sample' | 'pvt_analysis',
    entityId: number
  ) => Promise<IpcEnvelope<LabAttachmentRecord[]>>;
  attachmentsUpload: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<LabAttachmentRecord>>;
  attachmentsDownload: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<{ record: LabAttachmentRecord; base64Data: string }>>;
  attachmentsDelete: (token: string, attachmentId: number) => Promise<IpcEnvelope<void>>;

  // Phase 3: Employees & HR
  employeesList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<EmployeeRecord>>>;
  employeesReports: (
    token: string,
    filters: unknown
  ) => Promise<
    IpcEnvelope<{
      employees: EmployeeRecord[];
      leaves: EmployeeLeaveRecord[];
      courses: EmployeeCourseRecord[];
      holidays: OfficialHolidayRecord[];
    }>
  >;
  employeesDetail: (
    token: string,
    employeeId: number
  ) => Promise<
    IpcEnvelope<{
      employee: EmployeeRecord;
      transfers: EmployeeTransferRecord[];
      attendance: EmployeeAttendanceRecord[];
      leaves: EmployeeLeaveRecord[];
      courses: EmployeeCourseRecord[];
      digitalFile: EmployeeDigitalFileSummary;
    }>
  >;
  employeesCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<EmployeeRecord>>;
  employeesUpdate: (
    token: string,
    employeeId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EmployeeRecord>>;
  employeesSoftDelete: (token: string, employeeId: number) => Promise<IpcEnvelope<void>>;
  employeesRecordTransfer: (
    token: string,
    employeeId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EmployeeTransferRecord>>;
  hrAttendanceList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<EmployeeAttendanceRecord[]>>;
  hrAttendanceUpsert: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<EmployeeAttendanceRecord>>;
  hrLeavesList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<EmployeeLeaveRecord[]>>;
  hrLeavesCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<EmployeeLeaveRecord>>;
  hrLeavesUpdateStatus: (
    token: string,
    leaveId: number,
    status: LeaveStatus
  ) => Promise<IpcEnvelope<EmployeeLeaveRecord>>;
  hrCoursesList: (
    token: string,
    employeeId?: number
  ) => Promise<IpcEnvelope<EmployeeCourseRecord[]>>;
  hrCoursesCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<EmployeeCourseRecord>>;
  hrHolidaysList: (token: string) => Promise<IpcEnvelope<OfficialHolidayRecord[]>>;
  hrHolidaysCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<OfficialHolidayRecord>>;
  hrHolidaysSoftDelete: (token: string, holidayId: number) => Promise<IpcEnvelope<void>>;

  // Phase 3: Employee Digital File & 2D Permissions
  hrDocRequirementsList: (
    token: string
  ) => Promise<IpcEnvelope<EmployeeDocRequirementRecord[]>>;
  hrDocRequirementSet: (
    token: string,
    code: string,
    isRequired: boolean
  ) => Promise<IpcEnvelope<EmployeeDocRequirementRecord[]>>;
  hrFilePermissionsList: (
    token: string
  ) => Promise<IpcEnvelope<EmployeeFilePermissionPolicy[]>>;
  hrFilePermissionSet: (
    token: string,
    userId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EmployeeFilePermissionPolicy>>;
  hrDocumentsUpload: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<EmployeeDigitalDocumentRecord>>;
  hrDocumentsUpdate: (
    token: string,
    docId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EmployeeDigitalDocumentRecord>>;
  hrDocumentsFile: (
    token: string,
    docId: number,
    mode: 'view' | 'download' | 'print'
  ) => Promise<
    IpcEnvelope<{ record: EmployeeDigitalDocumentRecord; base64Data: string }>
  >;
  hrDocumentsSoftDelete: (token: string, docId: number) => Promise<IpcEnvelope<void>>;

  // Phase 3: Equipment
  equipmentList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<EquipmentRecord>>>;
  equipmentDetail: (
    token: string,
    equipmentId: number
  ) => Promise<
    IpcEnvelope<{
      equipment: EquipmentRecord;
      maintenance: EquipmentMaintenanceRecord[];
      transfers: EquipmentTransferRecord[];
      faults: EquipmentFaultRecord[];
      spareParts: EquipmentSparePartRecord[];
      attachments: EquipmentAttachmentRecord[];
    }>
  >;
  equipmentCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<EquipmentRecord>>;
  equipmentUpdate: (
    token: string,
    equipmentId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EquipmentRecord>>;
  equipmentSoftDelete: (token: string, equipmentId: number) => Promise<IpcEnvelope<void>>;
  equipmentAddMaintenance: (
    token: string,
    equipmentId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EquipmentMaintenanceRecord>>;
  equipmentAddTransfer: (
    token: string,
    equipmentId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EquipmentTransferRecord>>;
  equipmentAddFault: (
    token: string,
    equipmentId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EquipmentFaultRecord>>;
  equipmentUpdateFaultStatus: (
    token: string,
    faultId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EquipmentFaultRecord>>;
  equipmentAddSparePart: (
    token: string,
    equipmentId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<EquipmentSparePartRecord>>;
  equipmentUploadAttachment: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<EquipmentAttachmentRecord>>;
  equipmentDownloadAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<{ record: EquipmentAttachmentRecord; base64Data: string }>>;
  equipmentDeleteAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<void>>;

  // Phase 3: Inventory & Chemical SDS
  inventoryList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<InventoryItemRecord>>>;
  inventoryTransactionsList: (
    token: string
  ) => Promise<IpcEnvelope<InventoryTransactionRecord[]>>;
  inventoryDetail: (
    token: string,
    itemId: number
  ) => Promise<
    IpcEnvelope<{
      item: InventoryItemRecord;
      transactions: InventoryTransactionRecord[];
    }>
  >;
  inventoryCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<InventoryItemRecord>>;
  inventoryUpdate: (
    token: string,
    itemId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<InventoryItemRecord>>;
  inventorySoftDelete: (token: string, itemId: number) => Promise<IpcEnvelope<void>>;
  inventoryRecordTx: (
    token: string,
    itemId: number,
    payload: unknown
  ) => Promise<
    IpcEnvelope<{
      item: InventoryItemRecord;
      transaction: InventoryTransactionRecord;
    }>
  >;
  inventoryUploadSds: (
    token: string,
    itemId: number,
    payload: unknown
  ) => Promise<IpcEnvelope<InventoryItemRecord>>;
  inventoryDownloadSds: (
    token: string,
    itemId: number
  ) => Promise<IpcEnvelope<{ item: InventoryItemRecord; base64Data: string }>>;

  // Phase 3: Excel Bulk Import
  bulkImportTemplate: (
    token: string,
    entityType: BulkImportEntityType
  ) => Promise<IpcEnvelope<{ filename: string; base64Data: string }>>;
  bulkImportValidate: (
    token: string,
    entityType: BulkImportEntityType,
    base64Data: string
  ) => Promise<IpcEnvelope<BulkImportValidationResult>>;
  bulkImportExecute: (
    token: string,
    entityType: BulkImportEntityType,
    base64Data: string
  ) => Promise<IpcEnvelope<BulkImportExecuteResult>>;

  // Phase 4: WIA Scanner & Correspondence
  scannerCapabilities: (token: string) => Promise<IpcEnvelope<WiaCapabilitiesResponse>>;
  scannerScan: (token: string, payload: unknown) => Promise<IpcEnvelope<WiaScanResult>>;

  correspondenceList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<CorrespondenceRecord>>>;
  correspondenceDetail: (
    token: string,
    id: number
  ) => Promise<
    IpcEnvelope<{
      correspondence: CorrespondenceRecord;
      logs: CorrespondenceLogRecord[];
      attachments: CorrespondenceAttachmentRecord[];
    }>
  >;
  correspondenceCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<CorrespondenceRecord>>;
  correspondenceUpdate: (
    token: string,
    id: number,
    payload: unknown
  ) => Promise<IpcEnvelope<CorrespondenceRecord>>;
  correspondenceSoftDelete: (token: string, id: number) => Promise<IpcEnvelope<void>>;
  correspondenceAddLog: (
    token: string,
    id: number,
    payload: unknown
  ) => Promise<IpcEnvelope<CorrespondenceLogRecord>>;
  correspondenceUploadAttachment: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<CorrespondenceAttachmentRecord>>;
  correspondenceReadAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<{ filename: string; mimeType: string; base64: string }>>;
  correspondenceDeleteAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<void>>;

  // Phase 4: Reports Archive
  reportsArchiveList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<ArchiveReportRecord>>>;
  reportsArchiveDetail: (
    token: string,
    id: number
  ) => Promise<
    IpcEnvelope<{
      report: ArchiveReportRecord;
      attachments: ArchiveReportAttachmentRecord[];
    }>
  >;
  reportsArchiveCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<ArchiveReportRecord>>;
  reportsArchiveUpdate: (
    token: string,
    id: number,
    payload: unknown
  ) => Promise<IpcEnvelope<ArchiveReportRecord>>;
  reportsArchiveSoftDelete: (token: string, id: number) => Promise<IpcEnvelope<void>>;
  reportsArchiveUploadAttachment: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<ArchiveReportAttachmentRecord>>;
  reportsArchiveReadAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<{ filename: string; mimeType: string; base64: string }>>;
  reportsArchiveDeleteAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<void>>;

  // Phase 4: Daily Operations
  operationsList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<DailyOperationRecord>>>;
  operationsDetail: (
    token: string,
    id: number
  ) => Promise<
    IpcEnvelope<{
      operation: DailyOperationRecord;
      attachments: DailyOperationAttachmentRecord[];
    }>
  >;
  operationsCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<DailyOperationRecord>>;
  operationsUpdate: (
    token: string,
    id: number,
    payload: unknown
  ) => Promise<IpcEnvelope<DailyOperationRecord>>;
  operationsSoftDelete: (token: string, id: number) => Promise<IpcEnvelope<void>>;
  operationsUploadAttachment: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<DailyOperationAttachmentRecord>>;
  operationsReadAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<{ filename: string; mimeType: string; base64: string }>>;
  operationsDeleteAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<void>>;

  // Phase 4: Meetings & Tasks
  meetingsList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<MeetingRecord>>>;
  meetingsDetail: (
    token: string,
    id: number
  ) => Promise<
    IpcEnvelope<{
      meeting: MeetingRecord;
      attachments: MeetingAttachmentRecord[];
    }>
  >;
  meetingsCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<MeetingRecord>>;
  meetingsUpdate: (
    token: string,
    id: number,
    payload: unknown
  ) => Promise<IpcEnvelope<MeetingRecord>>;
  meetingsSoftDelete: (token: string, id: number) => Promise<IpcEnvelope<void>>;
  meetingsUploadAttachment: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<MeetingAttachmentRecord>>;
  meetingsReadAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<{ filename: string; mimeType: string; base64: string }>>;
  meetingsDeleteAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<void>>;

  tasksList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<TaskRecord>>>;
  tasksCreate: (token: string, payload: unknown) => Promise<IpcEnvelope<TaskRecord>>;
  tasksUpdate: (
    token: string,
    id: number,
    payload: unknown
  ) => Promise<IpcEnvelope<TaskRecord>>;
  tasksSoftDelete: (token: string, id: number) => Promise<IpcEnvelope<void>>;

  // Phase 4: Safety Records
  safetyList: (
    token: string,
    params: unknown
  ) => Promise<IpcEnvelope<PaginatedResult<SafetyRecord>>>;
  safetyDetail: (
    token: string,
    id: number
  ) => Promise<
    IpcEnvelope<{
      record: SafetyRecord;
      attachments: SafetyAttachmentRecord[];
    }>
  >;
  safetyCreate: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<SafetyRecord>>;
  safetyUpdate: (
    token: string,
    id: number,
    payload: unknown
  ) => Promise<IpcEnvelope<SafetyRecord>>;
  safetySoftDelete: (token: string, id: number) => Promise<IpcEnvelope<void>>;
  safetyUploadAttachment: (
    token: string,
    payload: unknown
  ) => Promise<IpcEnvelope<SafetyAttachmentRecord>>;
  safetyReadAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<{ filename: string; mimeType: string; base64: string }>>;
  safetyDeleteAttachment: (
    token: string,
    attachmentId: number
  ) => Promise<IpcEnvelope<void>>;

  // Phase 5 bridges
  pickBackupFile: (token: string) => Promise<IpcEnvelope<string | null>>;
  globalSearch: (
    token: string,
    query: string,
    category?: GlobalSearchCategory,
    limitPerCategory?: number
  ) => Promise<IpcEnvelope<GlobalSearchResponse>>;
  reportsPreviewHtml: (
    token: string,
    input: ReportGenerateInput
  ) => Promise<IpcEnvelope<ReportHtmlPreviewResponse>>;
  reportsRenderPdf: (
    token: string,
    input: ReportGenerateInput
  ) => Promise<IpcEnvelope<ReportPdfResult>>;
  reportsPrintHtml: (
    token: string,
    html: string
  ) => Promise<IpcEnvelope<{ printed: boolean }>>;
  reportsExportExcel: (
    token: string,
    input: ReportGenerateInput
  ) => Promise<IpcEnvelope<ExcelExportResult>>;
  backupsList: (token: string) => Promise<IpcEnvelope<BackupHistoryRecord[]>>;
  backupsCreate: (
    token: string,
    options?: { targetDir?: string; notes?: string }
  ) => Promise<IpcEnvelope<BackupHistoryRecord>>;
  backupsVerify: (
    token: string,
    target: {
      backupId?: number;
      archivePath?: string;
      archiveBase64?: string;
      filename?: string;
    }
  ) => Promise<IpcEnvelope<BackupIntegrityResult>>;
  backupsRestore: (
    token: string,
    payload: {
      backupId?: number;
      archivePath?: string;
      archiveBase64?: string;
      filename?: string;
      confirmPhrase: string;
    }
  ) => Promise<
    IpcEnvelope<{ success: boolean; restoredFilesCount: number; message: string }>
  >;
}

declare global {
  interface Window {
    pvtDesktop?: ElectronPvtBridge;
  }
}

// In-memory session token (never persisted in localStorage/sessionStorage)
let activeToken: string | null = null;

export function setSessionToken(token: string | null): void {
  activeToken = token;
}

export function getSessionToken(): string | null {
  return activeToken;
}

function unwrapIpc<T>(envelope: IpcEnvelope<T>): T {
  if (!envelope.ok) {
    throw new ApiClientError(
      envelope.error?.message || 'حدث خطأ أثناء الاتصال بالنظام.',
      envelope.error?.statusCode ?? 500,
      envelope.error?.code ?? 'IPC_ERROR'
    );
  }
  return envelope.data as T;
}

async function httpRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }

  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const text = await response.text();
  let parsed: unknown = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = {};
    }
  }

  if (!response.ok) {
    const errObj = parsed as { message?: string; code?: string };
    throw new ApiClientError(
      errObj.message || 'تعذر تنفيذ الطلب.',
      response.status,
      errObj.code || 'HTTP_ERROR'
    );
  }

  return parsed as T;
}

function getElectronBridge(): ElectronPvtBridge | null {
  if (typeof window !== 'undefined' && window.pvtDesktop?.isElectron) {
    return window.pvtDesktop;
  }
  return null;
}

function toQueryString(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      qs.set(k, String(v));
    }
  }
  const built = qs.toString();
  return built ? `?${built}` : '';
}

export const pvtApi = {
  isElectronDesktop(): boolean {
    return Boolean(getElectronBridge());
  },

  async getBootStatus(): Promise<BootStatus> {
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.bootStatus());
    return httpRequest<BootStatus>('/auth/boot-status');
  },

  async firstRunSetup(payload: {
    username: string;
    password: string;
    confirmPassword: string;
    fullName: string;
    divisionName: string;
  }): Promise<AuthenticatedSession> {
    const bridge = getElectronBridge();
    const session = bridge
      ? unwrapIpc(await bridge.firstRunSetup(payload))
      : await httpRequest<AuthenticatedSession>('/auth/first-run-setup', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
    setSessionToken(session.token);
    return session;
  },

  async login(
    username: string,
    password: string
  ): Promise<AuthenticatedSession> {
    const bridge = getElectronBridge();
    const session = bridge
      ? unwrapIpc(await bridge.login({ username, password }))
      : await httpRequest<AuthenticatedSession>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
    setSessionToken(session.token);
    return session;
  },

  async getSession(): Promise<AuthenticatedSession> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.session(token));
    return httpRequest<AuthenticatedSession>('/auth/session');
  },

  async heartbeat(): Promise<{ is_locked: boolean; auto_lock_minutes: number }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.heartbeat(token));
    return httpRequest('/auth/heartbeat', { method: 'POST' });
  },

  async lockSession(): Promise<{ is_locked: boolean }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.lock(token));
    return httpRequest('/auth/lock', { method: 'POST' });
  },

  async unlockSession(password: string): Promise<AuthenticatedSession> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.unlock(token, password));
    return httpRequest<AuthenticatedSession>('/auth/unlock', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  async logout(): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    try {
      if (bridge) {
        unwrapIpc(await bridge.logout(token));
      } else if (token) {
        await httpRequest('/auth/logout', { method: 'POST' });
      }
    } finally {
      setSessionToken(null);
    }
  },

  async adminReset(currentPassword: string, confirmationPhrase: string): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.adminReset(token, currentPassword, confirmationPhrase));
    } else {
      await httpRequest('/auth/admin-reset', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, confirmationPhrase }),
      });
    }
    setSessionToken(null);
  },

  async getDashboardSummary(): Promise<DashboardSummary> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.dashboardSummary(token));
    return httpRequest<DashboardSummary>('/dashboard/summary');
  },

  async listUsers(params: {
    search?: string;
    roleCode?: string;
    status?: 'all' | 'active' | 'inactive';
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<UserSummary>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.usersList(token, params));
    return httpRequest<PaginatedResult<UserSummary>>(
      `/users${toQueryString(params)}`
    );
  },

  async createUser(payload: {
    username: string;
    password: string;
    full_name: string;
    role_code: RoleCode;
    division_name: string;
    job_title: string;
    is_active: boolean;
  }): Promise<UserSummary> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.usersCreate(token, payload));
    return httpRequest<UserSummary>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateUser(
    userId: number,
    payload: {
      full_name: string;
      role_code: RoleCode;
      division_name: string;
      job_title: string;
      is_active: boolean;
      new_password?: string;
    }
  ): Promise<UserSummary> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.usersUpdate(token, userId, payload));
    return httpRequest<UserSummary>(`/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteUser(userId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.usersSoftDelete(token, userId));
      return;
    }
    await httpRequest(`/users/${userId}`, { method: 'DELETE' });
  },

  async getUserPermissionOverrides(
    userId: number
  ): Promise<UserPermissionOverride[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.usersGetOverrides(token, userId));
    return httpRequest<UserPermissionOverride[]>(
      `/users/${userId}/permissions`
    );
  },

  async setUserPermissionOverrides(
    userId: number,
    overrides: Array<{
      permission_code: PermissionCode;
      effect: 'grant' | 'revoke';
    }>
  ): Promise<UserPermissionOverride[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.usersSetOverrides(token, userId, overrides)
      );
    return httpRequest<UserPermissionOverride[]>(
      `/users/${userId}/permissions`,
      {
        method: 'PUT',
        body: JSON.stringify({ overrides }),
      }
    );
  },

  async getRolesMatrix(): Promise<{
    roles: RoleRecord[];
    allPermissions: PermissionRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.rolesMatrix(token));
    return httpRequest('/roles');
  },

  async updateRolePermissions(
    roleCode: RoleCode,
    permissions: PermissionCode[]
  ): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.rolesUpdate(token, roleCode, permissions));
      return;
    }
    await httpRequest(`/roles/${roleCode}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions }),
    });
  },

  async listLookups(params: {
    category?: LookupCategory | 'all';
    search?: string;
    status?: 'all' | 'active' | 'inactive';
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<LookupValueRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.lookupsList(token, params));
    return httpRequest<PaginatedResult<LookupValueRecord>>(
      `/lookups${toQueryString(params)}`
    );
  },

  async createLookup(payload: {
    category: LookupCategory;
    code: string;
    label_ar: string;
    label_en?: string;
    sort_order?: number;
    is_active: boolean;
  }): Promise<LookupValueRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.lookupsCreate(token, payload));
    return httpRequest<LookupValueRecord>('/lookups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateLookup(
    id: number,
    payload: {
      label_ar: string;
      label_en?: string;
      sort_order?: number;
      is_active: boolean;
    }
  ): Promise<LookupValueRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.lookupsUpdate(token, id, payload));
    return httpRequest<LookupValueRecord>(`/lookups/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteLookup(id: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.lookupsSoftDelete(token, id));
      return;
    }
    await httpRequest(`/lookups/${id}`, { method: 'DELETE' });
  },

  async listAuditLogs(params: {
    search?: string;
    action?: string;
    sortDir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<AuditLogRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.auditList(token, params));
    return httpRequest<PaginatedResult<AuditLogRecord>>(
      `/audit-logs${toQueryString(params)}`
    );
  },

  async listRecycleBin(): Promise<RecycleBinEntry[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.recycleList(token));
    return httpRequest<RecycleBinEntry[]>('/recycle-bin');
  },

  async restoreRecycleItem(
    entityType: RecycleEntityType,
    id: number
  ): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.recycleRestore(token, entityType, id));
      return;
    }
    await httpRequest(`/recycle-bin/${entityType}/${id}/restore`, {
      method: 'POST',
    });
  },

  async purgeRecycleItem(
    entityType: RecycleEntityType,
    id: number
  ): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.recyclePurge(token, entityType, id));
      return;
    }
    await httpRequest(`/recycle-bin/${entityType}/${id}`, {
      method: 'DELETE',
    });
  },

  async getSettings(): Promise<SystemSettingsPayload> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.settingsGet(token));
    return httpRequest<SystemSettingsPayload>('/settings');
  },

  async updateSettings(payload: {
    company_name?: string;
    authority_name?: string;
    organization_name: string;
    division_name: string;
    report_header_subtitle: string;
    auto_lock_minutes: number;
    data_dir?: string;
    lan_server_enabled?: boolean;
    lan_server_port?: number;
    lan_shared_folder_url?: string;
    hydro_alert_days?: number;
    backup_auto_enabled?: boolean;
    backup_interval_hours?: number;
    backup_target_dir?: string;
    backup_retention_count?: number;
  }): Promise<SystemSettingsPayload> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.settingsUpdate(token, payload));
    return httpRequest<SystemSettingsPayload>('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async uploadLogo(payload: {
    filename: string;
    mimeType: string;
    base64Data: string;
  }): Promise<SystemSettingsPayload> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.settingsUploadLogo(token, payload));
    return httpRequest<SystemSettingsPayload>('/settings/logo', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async clearLogo(): Promise<SystemSettingsPayload> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.settingsClearLogo(token));
    return httpRequest<SystemSettingsPayload>('/settings/logo', {
      method: 'DELETE',
    });
  },

  async getErrorLogs(): Promise<LogEntry[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.settingsErrorLogs(token));
    return httpRequest<LogEntry[]>('/settings/error-logs');
  },

  async pickDirectory(): Promise<string | null> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.pickDirectory(token));
    return null;
  },

  // Phase 2: Fields & Wells
  async listFields(params: {
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<FieldRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.fieldsList(token, params));
    return httpRequest<PaginatedResult<FieldRecord>>(
      `/fields${toQueryString(params)}`
    );
  },

  async getFieldDetail(fieldId: number): Promise<{
    field: FieldRecord;
    wells: WellRecord[];
    samples: SampleRecord[];
    analyses: PvtAnalysisRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.fieldsDetail(token, fieldId));
    return httpRequest(`/fields/${fieldId}`);
  },

  async createField(payload: {
    name: string;
    code: string;
    location?: string;
    description?: string;
    notes?: string;
  }): Promise<FieldRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.fieldsCreate(token, payload));
    return httpRequest<FieldRecord>('/fields', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateField(
    fieldId: number,
    payload: {
      name: string;
      code: string;
      location?: string;
      description?: string;
      notes?: string;
    }
  ): Promise<FieldRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.fieldsUpdate(token, fieldId, payload));
    return httpRequest<FieldRecord>(`/fields/${fieldId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteField(fieldId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.fieldsSoftDelete(token, fieldId));
      return;
    }
    await httpRequest(`/fields/${fieldId}`, { method: 'DELETE' });
  },

  async listWells(params: {
    fieldId?: number;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<WellRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.wellsList(token, params));
    return httpRequest<PaginatedResult<WellRecord>>(
      `/wells${toQueryString(params)}`
    );
  },

  async getWellDetail(wellId: number): Promise<{
    well: WellRecord;
    samples: SampleRecord[];
    analyses: PvtAnalysisRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.wellsDetail(token, wellId));
    return httpRequest(`/wells/${wellId}`);
  },

  async createWell(payload: {
    field_id: number;
    well_name: string;
    well_code: string;
    well_type?: string;
    formation?: string;
    status?: string;
    additional_info?: string;
  }): Promise<WellRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.wellsCreate(token, payload));
    return httpRequest<WellRecord>('/wells', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateWell(
    wellId: number,
    payload: {
      field_id: number;
      well_name: string;
      well_code: string;
      well_type?: string;
      formation?: string;
      status?: string;
      additional_info?: string;
    }
  ): Promise<WellRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.wellsUpdate(token, wellId, payload));
    return httpRequest<WellRecord>(`/wells/${wellId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteWell(wellId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.wellsSoftDelete(token, wellId));
      return;
    }
    await httpRequest(`/wells/${wellId}`, { method: 'DELETE' });
  },

  // Phase 2: Cylinders
  async listCylinders(params: {
    search?: string;
    hydroFilter?: 'all' | 'expired' | 'expiring_soon' | 'valid';
    status?: CylinderStatus | 'all';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<CylinderRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.cylindersList(token, params));
    return httpRequest<PaginatedResult<CylinderRecord>>(
      `/cylinders${toQueryString(params)}`
    );
  },

  async createCylinder(payload: {
    cylinder_code: string;
    serial_number?: string;
    cylinder_type: CylinderType;
    capacity_value?: number | null;
    capacity_unit?: VolumeUnit;
    working_pressure?: number | null;
    working_pressure_unit?: PressureUnit;
    last_hydro_test_date?: string | null;
    hydro_test_expiry_date: string;
    status?: CylinderStatus;
    notes?: string;
  }): Promise<CylinderRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.cylindersCreate(token, payload));
    return httpRequest<CylinderRecord>('/cylinders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateCylinder(
    id: number,
    payload: {
      cylinder_code: string;
      serial_number?: string;
      cylinder_type: CylinderType;
      capacity_value?: number | null;
      capacity_unit?: VolumeUnit;
      working_pressure?: number | null;
      working_pressure_unit?: PressureUnit;
      last_hydro_test_date?: string | null;
      hydro_test_expiry_date: string;
      status?: CylinderStatus;
      notes?: string;
    }
  ): Promise<CylinderRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.cylindersUpdate(token, id, payload));
    return httpRequest<CylinderRecord>(`/cylinders/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteCylinder(id: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.cylindersSoftDelete(token, id));
      return;
    }
    await httpRequest(`/cylinders/${id}`, { method: 'DELETE' });
  },

  // Phase 2: Samples, Custody, QC & QR
  async listSamples(params: {
    search?: string;
    sampleTypeCode?: string;
    fieldId?: number;
    wellId?: number;
    qcStatus?: QcState | 'all';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<SampleRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.samplesList(token, params));
    return httpRequest<PaginatedResult<SampleRecord>>(
      `/samples${toQueryString(params)}`
    );
  },

  async getSampleDetail(sampleId: number): Promise<{
    sample: SampleRecord;
    custodyLogs: SampleCustodyLog[];
    attachments: LabAttachmentRecord[];
    analyses: PvtAnalysisRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.samplesDetail(token, sampleId));
    return httpRequest(`/samples/${sampleId}`);
  },

  async createSample(payload: {
    sample_number: string;
    sample_type_code: string;
    field_id: number;
    well_id: number;
    formation?: string;
    source?: string;
    sampling_date?: string;
    receipt_date?: string;
    sample_pressure?: number | null;
    sample_pressure_unit?: PressureUnit;
    sample_temperature?: number | null;
    sample_temperature_unit?: TempUnit;
    opening_pressure?: number | null;
    opening_pressure_unit?: PressureUnit;
    saturation_pressure?: number | null;
    saturation_pressure_unit?: PressureUnit;
    volume?: number | null;
    volume_unit?: VolumeUnit;
    choke_size?: string;
    cylinder_id?: number | null;
    cylinder_number?: string;
    receiver_name?: string;
    status_code?: string;
    notes?: string;
    qr_enabled?: boolean;
  }): Promise<SampleRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.samplesCreate(token, payload));
    return httpRequest<SampleRecord>('/samples', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateSample(
    sampleId: number,
    payload: {
      sample_number: string;
      sample_type_code: string;
      field_id: number;
      well_id: number;
      formation?: string;
      source?: string;
      sampling_date?: string;
      receipt_date?: string;
      sample_pressure?: number | null;
      sample_pressure_unit?: PressureUnit;
      sample_temperature?: number | null;
      sample_temperature_unit?: TempUnit;
      opening_pressure?: number | null;
      opening_pressure_unit?: PressureUnit;
      saturation_pressure?: number | null;
      saturation_pressure_unit?: PressureUnit;
      volume?: number | null;
      volume_unit?: VolumeUnit;
      choke_size?: string;
      cylinder_id?: number | null;
      cylinder_number?: string;
      receiver_name?: string;
      status_code?: string;
      notes?: string;
      qr_enabled?: boolean;
    }
  ): Promise<SampleRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.samplesUpdate(token, sampleId, payload));
    return httpRequest<SampleRecord>(`/samples/${sampleId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteSample(sampleId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.samplesSoftDelete(token, sampleId));
      return;
    }
    await httpRequest(`/samples/${sampleId}`, { method: 'DELETE' });
  },

  async addCustodyTransfer(
    sampleId: number,
    payload: {
      stage: CustodyStage;
      from_location?: string;
      to_location?: string;
      responsible_person: string;
      transfer_timestamp?: string;
      notes?: string;
    }
  ): Promise<SampleCustodyLog> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.samplesAddCustody(token, sampleId, payload));
    return httpRequest<SampleCustodyLog>(`/samples/${sampleId}/custody`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async recordSampleQc(
    sampleId: number,
    payload: {
      qc_status: QcState;
      qc_leak_check: QcState;
      qc_pressure_check: QcState;
      qc_checked_by?: string;
      qc_notes?: string;
    }
  ): Promise<SampleRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.samplesRecordQc(token, sampleId, payload));
    return httpRequest<SampleRecord>(`/samples/${sampleId}/qc`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async toggleSampleQr(
    sampleId: number,
    enabled: boolean
  ): Promise<SampleRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.samplesToggleQr(token, sampleId, enabled));
    return httpRequest<SampleRecord>(`/samples/${sampleId}/qr`, {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    });
  },

  async lookupSampleByQrScan(rawText: string): Promise<{
    matchedSample: SampleRecord | null;
    parsed: {
      sampleNumber: string | null;
      offlinePayload: SelfContainedSampleQrPayload | null;
      rawText: string;
    };
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.samplesQrLookup(token, rawText));
    return httpRequest('/samples/qr-lookup', {
      method: 'POST',
      body: JSON.stringify({ rawText }),
    });
  },

  // Phase 2: PVT Analyses
  async listPvtAnalyses(params: {
    search?: string;
    analysisType?: PvtAnalysisType | 'all';
    sampleId?: number;
    fieldId?: number;
    wellId?: number;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<PvtAnalysisRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.pvtList(token, params));
    return httpRequest<PaginatedResult<PvtAnalysisRecord>>(
      `/pvt-analyses${toQueryString(params)}`
    );
  },

  async getPvtDetail(analysisId: number): Promise<{
    analysis: PvtAnalysisRecord;
    attachments: LabAttachmentRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.pvtDetail(token, analysisId));
    return httpRequest(`/pvt-analyses/${analysisId}`);
  },

  async comparePvtAnalyses(ids: number[]): Promise<PvtAnalysisRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.pvtCompare(token, ids));
    return httpRequest<PvtAnalysisRecord[]>('/pvt-analyses/compare', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },

  async createPvtAnalysis(payload: {
    analysis_number: string;
    sample_id: number;
    analysis_type: PvtAnalysisType;
    test_date: string;
    reservoir_temperature?: number | null;
    reservoir_temperature_unit?: TempUnit;
    initial_pressure?: number | null;
    initial_pressure_unit?: PressureUnit;
    saturation_pressure?: number | null;
    saturation_pressure_unit?: PressureUnit;
    sample_volume?: number | null;
    sample_volume_unit?: VolumeUnit;
    density?: number | null;
    density_unit?: DensityUnit;
    api_gravity?: number | null;
    measurements?: PvtStageMeasurement[];
    tester_name?: string;
    notes?: string;
  }): Promise<PvtAnalysisRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.pvtCreate(token, payload));
    return httpRequest<PvtAnalysisRecord>('/pvt-analyses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updatePvtAnalysis(
    analysisId: number,
    payload: {
      analysis_number: string;
      sample_id: number;
      analysis_type: PvtAnalysisType;
      test_date: string;
      reservoir_temperature?: number | null;
      reservoir_temperature_unit?: TempUnit;
      initial_pressure?: number | null;
      initial_pressure_unit?: PressureUnit;
      saturation_pressure?: number | null;
      saturation_pressure_unit?: PressureUnit;
      sample_volume?: number | null;
      sample_volume_unit?: VolumeUnit;
      density?: number | null;
      density_unit?: DensityUnit;
      api_gravity?: number | null;
      measurements?: PvtStageMeasurement[];
      tester_name?: string;
      notes?: string;
    }
  ): Promise<PvtAnalysisRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.pvtUpdate(token, analysisId, payload));
    return httpRequest<PvtAnalysisRecord>(`/pvt-analyses/${analysisId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeletePvtAnalysis(analysisId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.pvtSoftDelete(token, analysisId));
      return;
    }
    await httpRequest(`/pvt-analyses/${analysisId}`, { method: 'DELETE' });
  },

  // Phase 2: Lab Attachments
  async listAttachments(
    entityType: 'sample' | 'pvt_analysis',
    entityId: number
  ): Promise<LabAttachmentRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.attachmentsList(token, entityType, entityId)
      );
    return httpRequest<LabAttachmentRecord[]>(
      `/attachments${toQueryString({ entityType, entityId })}`
    );
  },

  async uploadAttachment(payload: {
    entity_type: 'sample' | 'pvt_analysis';
    entity_id: number;
    filename: string;
    mimeType: string;
    base64Data: string;
  }): Promise<LabAttachmentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.attachmentsUpload(token, payload));
    return httpRequest<LabAttachmentRecord>('/attachments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async downloadAttachment(
    attachmentId: number
  ): Promise<{ record: LabAttachmentRecord; base64Data: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.attachmentsDownload(token, attachmentId));
    return httpRequest(`/attachments/${attachmentId}/download`);
  },

  async deleteAttachment(attachmentId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.attachmentsDelete(token, attachmentId));
      return;
    }
    await httpRequest(`/attachments/${attachmentId}`, { method: 'DELETE' });
  },

  // Phase 3: Employees & HR
  async listEmployees(params: {
    search?: string;
    department?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<EmployeeRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.employeesList(token, params));
    return httpRequest<PaginatedResult<EmployeeRecord>>(
      `/employees${toQueryString(params)}`
    );
  },

  async getHrReports(filters: {
    department?: string;
    status?: string;
  } = {}): Promise<{
    employees: EmployeeRecord[];
    leaves: EmployeeLeaveRecord[];
    courses: EmployeeCourseRecord[];
    holidays: OfficialHolidayRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.employeesReports(token, filters));
    return httpRequest(`/employees/reports${toQueryString(filters)}`);
  },

  async getEmployeeDetail(employeeId: number): Promise<{
    employee: EmployeeRecord;
    transfers: EmployeeTransferRecord[];
    attendance: EmployeeAttendanceRecord[];
    leaves: EmployeeLeaveRecord[];
    courses: EmployeeCourseRecord[];
    digitalFile: EmployeeDigitalFileSummary;
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.employeesDetail(token, employeeId));
    return httpRequest(`/employees/${employeeId}`);
  },

  async createEmployee(payload: {
    employee_code: string;
    full_name: string;
    job_title?: string;
    department?: string;
    specialty?: string;
    academic_qualification?: string;
    hire_date?: string;
    employment_status?: EmploymentStatus;
    phone?: string;
    email?: string;
    address?: string;
    annual_leave_balance?: number;
    sick_leave_balance?: number;
    notes?: string;
  }): Promise<EmployeeRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.employeesCreate(token, payload));
    return httpRequest<EmployeeRecord>('/employees', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateEmployee(
    employeeId: number,
    payload: {
      employee_code: string;
      full_name: string;
      job_title?: string;
      department?: string;
      specialty?: string;
      academic_qualification?: string;
      hire_date?: string;
      employment_status?: EmploymentStatus;
      phone?: string;
      email?: string;
      address?: string;
      annual_leave_balance?: number;
      sick_leave_balance?: number;
      notes?: string;
    }
  ): Promise<EmployeeRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.employeesUpdate(token, employeeId, payload));
    return httpRequest<EmployeeRecord>(`/employees/${employeeId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteEmployee(employeeId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.employeesSoftDelete(token, employeeId));
      return;
    }
    await httpRequest(`/employees/${employeeId}`, { method: 'DELETE' });
  },

  async recordEmployeeTransfer(
    employeeId: number,
    payload: {
      transfer_type: EmployeeTransferType;
      to_department?: string;
      to_job_title?: string;
      new_status?: EmploymentStatus;
      effective_date: string;
      order_number?: string;
      notes?: string;
    }
  ): Promise<EmployeeTransferRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.employeesRecordTransfer(token, employeeId, payload)
      );
    return httpRequest<EmployeeTransferRecord>(
      `/employees/${employeeId}/transfers`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async listAttendance(params: {
    date?: string;
    employeeId?: number;
  } = {}): Promise<EmployeeAttendanceRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrAttendanceList(token, params));
    return httpRequest<EmployeeAttendanceRecord[]>(
      `/hr/attendance${toQueryString(params)}`
    );
  },

  async upsertAttendanceRecord(payload: {
    employee_id: number;
    attendance_date: string;
    status: AttendanceStatus;
    check_in_time?: string;
    check_out_time?: string;
    notes?: string;
  }): Promise<EmployeeAttendanceRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrAttendanceUpsert(token, payload));
    return httpRequest<EmployeeAttendanceRecord>('/hr/attendance', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listEmployeeLeaves(params: {
    employeeId?: number;
    status?: string;
  } = {}): Promise<EmployeeLeaveRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrLeavesList(token, params));
    return httpRequest<EmployeeLeaveRecord[]>(
      `/hr/leaves${toQueryString(params)}`
    );
  },

  async createEmployeeLeave(payload: {
    employee_id: number;
    leave_type_code: string;
    start_date: string;
    end_date: string;
    duration_days?: number;
    status?: LeaveStatus;
    reason?: string;
    approved_by_name?: string;
  }): Promise<EmployeeLeaveRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrLeavesCreate(token, payload));
    return httpRequest<EmployeeLeaveRecord>('/hr/leaves', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateEmployeeLeaveStatus(
    leaveId: number,
    status: LeaveStatus
  ): Promise<EmployeeLeaveRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.hrLeavesUpdateStatus(token, leaveId, status));
    return httpRequest<EmployeeLeaveRecord>(`/hr/leaves/${leaveId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
  },

  async listEmployeeCourses(employeeId?: number): Promise<EmployeeCourseRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrCoursesList(token, employeeId));
    return httpRequest<EmployeeCourseRecord[]>(
      `/hr/courses${toQueryString({ employeeId })}`
    );
  },

  async createEmployeeCourse(payload: {
    employee_id: number;
    course_title: string;
    provider?: string;
    location?: string;
    start_date: string;
    end_date?: string;
    duration_hours?: number;
    certificate_status?: CourseStatus;
    grade_or_result?: string;
    notes?: string;
  }): Promise<EmployeeCourseRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrCoursesCreate(token, payload));
    return httpRequest<EmployeeCourseRecord>('/hr/courses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listOfficialHolidays(): Promise<OfficialHolidayRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrHolidaysList(token));
    return httpRequest<OfficialHolidayRecord[]>('/hr/holidays');
  },

  async createOfficialHoliday(payload: {
    title: string;
    holiday_date: string;
    end_date?: string;
    holiday_type?: HolidayType;
    notes?: string;
  }): Promise<OfficialHolidayRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrHolidaysCreate(token, payload));
    return httpRequest<OfficialHolidayRecord>('/hr/holidays', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteOfficialHoliday(holidayId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.hrHolidaysSoftDelete(token, holidayId));
      return;
    }
    await httpRequest(`/hr/holidays/${holidayId}`, { method: 'DELETE' });
  },

  // Phase 3: Employee Digital File & 2D Permissions
  async listDocRequirements(): Promise<EmployeeDocRequirementRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrDocRequirementsList(token));
    return httpRequest<EmployeeDocRequirementRecord[]>('/hr/doc-requirements');
  },

  async setDocRequirement(
    code: string,
    isRequired: boolean
  ): Promise<EmployeeDocRequirementRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.hrDocRequirementSet(token, code, isRequired));
    return httpRequest<EmployeeDocRequirementRecord[]>(
      `/hr/doc-requirements/${encodeURIComponent(code)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ is_required: isRequired }),
      }
    );
  },

  async listFilePermissionPolicies(): Promise<EmployeeFilePermissionPolicy[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrFilePermissionsList(token));
    return httpRequest<EmployeeFilePermissionPolicy[]>('/hr/file-permissions');
  },

  async setFilePermissionPolicy(
    userId: number,
    payload: {
      can_view: boolean;
      can_add: boolean;
      can_edit: boolean;
      can_delete: boolean;
      can_download: boolean;
      can_print: boolean;
      employee_scope_mode: EmployeeScopeMode;
      allowed_employee_ids: number[];
      allowed_departments: string[];
      doc_type_scope_mode: DocTypeScopeMode;
      allowed_doc_types: string[];
    }
  ): Promise<EmployeeFilePermissionPolicy> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.hrFilePermissionSet(token, userId, payload));
    return httpRequest<EmployeeFilePermissionPolicy>(
      `/hr/file-permissions/${userId}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  async uploadEmployeeDocument(payload: {
    employee_id: number;
    doc_type_code: string;
    issue_date?: string;
    expiry_date?: string | null;
    notes?: string;
    filename: string;
    mimeType: string;
    base64Data: string;
  }): Promise<EmployeeDigitalDocumentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrDocumentsUpload(token, payload));
    return httpRequest<EmployeeDigitalDocumentRecord>('/hr/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateEmployeeDocument(
    docId: number,
    payload: {
      issue_date?: string;
      expiry_date?: string | null;
      notes?: string;
    }
  ): Promise<EmployeeDigitalDocumentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.hrDocumentsUpdate(token, docId, payload));
    return httpRequest<EmployeeDigitalDocumentRecord>(`/hr/documents/${docId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async readEmployeeDocumentFile(
    docId: number,
    mode: 'view' | 'download' | 'print'
  ): Promise<{ record: EmployeeDigitalDocumentRecord; base64Data: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.hrDocumentsFile(token, docId, mode));
    return httpRequest(`/hr/documents/${docId}/file?mode=${mode}`);
  },

  async softDeleteEmployeeDocument(docId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.hrDocumentsSoftDelete(token, docId));
      return;
    }
    await httpRequest(`/hr/documents/${docId}`, { method: 'DELETE' });
  },

  // Phase 3: Equipment
  async listEquipment(params: {
    search?: string;
    status?: string;
    alertOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<EquipmentRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.equipmentList(token, params));
    return httpRequest<PaginatedResult<EquipmentRecord>>(
      `/equipment${toQueryString({
        ...params,
        alertOnly: params.alertOnly ? 'true' : undefined,
      })}`
    );
  },

  async getEquipmentDetail(equipmentId: number): Promise<{
    equipment: EquipmentRecord;
    maintenance: EquipmentMaintenanceRecord[];
    transfers: EquipmentTransferRecord[];
    faults: EquipmentFaultRecord[];
    spareParts: EquipmentSparePartRecord[];
    attachments: EquipmentAttachmentRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.equipmentDetail(token, equipmentId));
    return httpRequest(`/equipment/${equipmentId}`);
  },

  async createEquipment(payload: {
    asset_id: string;
    name: string;
    manufacturer?: string;
    model?: string;
    serial_number?: string;
    purchase_date?: string;
    commissioning_date?: string;
    location?: string;
    operational_status?: EquipmentOperationalStatus;
    responsible_employee_id?: number | null;
    responsible_name?: string;
    responsible_section?: string;
    next_maintenance_date?: string | null;
    next_calibration_date?: string | null;
    notes?: string;
  }): Promise<EquipmentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.equipmentCreate(token, payload));
    return httpRequest<EquipmentRecord>('/equipment', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateEquipment(
    equipmentId: number,
    payload: {
      asset_id: string;
      name: string;
      manufacturer?: string;
      model?: string;
      serial_number?: string;
      purchase_date?: string;
      commissioning_date?: string;
      location?: string;
      operational_status?: EquipmentOperationalStatus;
      responsible_employee_id?: number | null;
      responsible_name?: string;
      responsible_section?: string;
      next_maintenance_date?: string | null;
      next_calibration_date?: string | null;
      notes?: string;
    }
  ): Promise<EquipmentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.equipmentUpdate(token, equipmentId, payload));
    return httpRequest<EquipmentRecord>(`/equipment/${equipmentId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteEquipment(equipmentId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.equipmentSoftDelete(token, equipmentId));
      return;
    }
    await httpRequest(`/equipment/${equipmentId}`, { method: 'DELETE' });
  },

  async addEquipmentMaintenance(
    equipmentId: number,
    payload: {
      record_type: MaintenanceRecordType;
      execution_date: string;
      next_due_date?: string | null;
      executing_party?: string;
      responsible_person?: string;
      work_description: string;
      inspection_results?: string;
      post_service_status?: EquipmentOperationalStatus;
      cost?: number | null;
      cost_currency?: string;
      notes?: string;
    }
  ): Promise<EquipmentMaintenanceRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.equipmentAddMaintenance(token, equipmentId, payload)
      );
    return httpRequest<EquipmentMaintenanceRecord>(
      `/equipment/${equipmentId}/maintenance`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async addEquipmentTransfer(
    equipmentId: number,
    payload: {
      to_location: string;
      transfer_date: string;
      responsible_person?: string;
      notes?: string;
    }
  ): Promise<EquipmentTransferRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.equipmentAddTransfer(token, equipmentId, payload)
      );
    return httpRequest<EquipmentTransferRecord>(
      `/equipment/${equipmentId}/transfers`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async createEquipmentFault(
    equipmentId: number,
    payload: {
      fault_date: string;
      severity?: FaultSeverity;
      title: string;
      description?: string;
      reported_by?: string;
    }
  ): Promise<EquipmentFaultRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.equipmentAddFault(token, equipmentId, payload)
      );
    return httpRequest<EquipmentFaultRecord>(
      `/equipment/${equipmentId}/faults`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async updateEquipmentFaultStatus(
    faultId: number,
    payload: {
      resolution_status: FaultResolutionStatus;
      resolved_date?: string | null;
      action_taken?: string;
    }
  ): Promise<EquipmentFaultRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.equipmentUpdateFaultStatus(token, faultId, payload)
      );
    return httpRequest<EquipmentFaultRecord>(`/equipment/faults/${faultId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async addEquipmentSparePart(
    equipmentId: number,
    payload: {
      part_name: string;
      part_number?: string;
      quantity?: number;
      unit?: string;
      last_replaced_date?: string | null;
      supplier?: string;
      notes?: string;
    }
  ): Promise<EquipmentSparePartRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.equipmentAddSparePart(token, equipmentId, payload)
      );
    return httpRequest<EquipmentSparePartRecord>(
      `/equipment/${equipmentId}/spare-parts`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async uploadEquipmentAttachment(payload: {
    equipment_id: number;
    maintenance_id?: number | null;
    attachment_category?: EquipmentAttachmentCategory;
    filename: string;
    mimeType: string;
    base64Data: string;
  }): Promise<EquipmentAttachmentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.equipmentUploadAttachment(token, payload));
    return httpRequest<EquipmentAttachmentRecord>(
      `/equipment/${payload.equipment_id}/attachments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async downloadEquipmentAttachment(
    attachmentId: number
  ): Promise<{ record: EquipmentAttachmentRecord; base64Data: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.equipmentDownloadAttachment(token, attachmentId)
      );
    return httpRequest(`/equipment/attachments/${attachmentId}/download`);
  },

  async deleteEquipmentAttachment(attachmentId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.equipmentDeleteAttachment(token, attachmentId));
      return;
    }
    await httpRequest(`/equipment/attachments/${attachmentId}`, {
      method: 'DELETE',
    });
  },

  // Phase 3: Inventory & Chemical SDS
  async listInventoryItems(params: {
    search?: string;
    categoryCode?: string;
    chemicalOnly?: boolean;
    alertsOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<InventoryItemRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.inventoryList(token, params));
    return httpRequest<PaginatedResult<InventoryItemRecord>>(
      `/inventory${toQueryString({
        search: params.search,
        categoryCode: params.categoryCode,
        chemicalOnly: params.chemicalOnly ? 'true' : undefined,
        alertsOnly: params.alertsOnly ? 'true' : undefined,
        page: params.page,
        pageSize: params.pageSize,
      })}`
    );
  },

  async listRecentInventoryTransactions(): Promise<InventoryTransactionRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.inventoryTransactionsList(token));
    return httpRequest<InventoryTransactionRecord[]>('/inventory/transactions');
  },

  async getInventoryItemDetail(itemId: number): Promise<{
    item: InventoryItemRecord;
    transactions: InventoryTransactionRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.inventoryDetail(token, itemId));
    return httpRequest(`/inventory/${itemId}`);
  },

  async createInventoryItem(payload: {
    item_code: string;
    name: string;
    category_code: string;
    current_quantity?: number;
    unit_of_measure?: string;
    min_stock_threshold?: number;
    storage_location?: string;
    receipt_date?: string;
    expiry_date?: string | null;
    supplier?: string;
    is_chemical?: boolean;
    hazard_classifications?: HazardClass[];
    notes?: string;
  }): Promise<InventoryItemRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.inventoryCreate(token, payload));
    return httpRequest<InventoryItemRecord>('/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateInventoryItem(
    itemId: number,
    payload: {
      item_code: string;
      name: string;
      category_code: string;
      unit_of_measure?: string;
      min_stock_threshold?: number;
      storage_location?: string;
      receipt_date?: string;
      expiry_date?: string | null;
      supplier?: string;
      is_chemical?: boolean;
      hazard_classifications?: HazardClass[];
      notes?: string;
    }
  ): Promise<InventoryItemRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.inventoryUpdate(token, itemId, payload));
    return httpRequest<InventoryItemRecord>(`/inventory/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteInventoryItem(itemId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.inventorySoftDelete(token, itemId));
      return;
    }
    await httpRequest(`/inventory/${itemId}`, { method: 'DELETE' });
  },

  async recordInventoryTransaction(
    itemId: number,
    payload: {
      transaction_type: InventoryTransactionType;
      quantity: number;
      transaction_date?: string;
      performed_by_name?: string;
      reference_no?: string;
      notes?: string;
    }
  ): Promise<{
    item: InventoryItemRecord;
    transaction: InventoryTransactionRecord;
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.inventoryRecordTx(token, itemId, payload));
    return httpRequest(`/inventory/${itemId}/transactions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async uploadInventorySds(
    itemId: number,
    payload: {
      filename: string;
      mimeType: string;
      base64Data: string;
    }
  ): Promise<InventoryItemRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.inventoryUploadSds(token, itemId, payload));
    return httpRequest<InventoryItemRecord>(`/inventory/${itemId}/sds`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async downloadInventorySds(
    itemId: number
  ): Promise<{ item: InventoryItemRecord; base64Data: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.inventoryDownloadSds(token, itemId));
    return httpRequest(`/inventory/${itemId}/sds`);
  },

  // Phase 3: Excel Bulk Import
  async downloadBulkImportTemplate(
    entityType: BulkImportEntityType
  ): Promise<{ filename: string; base64Data: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.bulkImportTemplate(token, entityType));
    return httpRequest(`/bulk-import/template/${entityType}`);
  },

  async validateBulkImport(
    entityType: BulkImportEntityType,
    base64Data: string
  ): Promise<BulkImportValidationResult> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.bulkImportValidate(token, entityType, base64Data)
      );
    return httpRequest<BulkImportValidationResult>('/bulk-import/validate', {
      method: 'POST',
      body: JSON.stringify({ entityType, base64Data }),
    });
  },

  async executeBulkImport(
    entityType: BulkImportEntityType,
    base64Data: string
  ): Promise<BulkImportExecuteResult> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.bulkImportExecute(token, entityType, base64Data)
      );
    return httpRequest<BulkImportExecuteResult>('/bulk-import/execute', {
      method: 'POST',
      body: JSON.stringify({ entityType, base64Data }),
    });
  },

  // Phase 4: WIA Scanner & Correspondence
  async getScannerCapabilities(): Promise<WiaCapabilitiesResponse> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.scannerCapabilities(token));
    return httpRequest<WiaCapabilitiesResponse>('/scanner/capabilities');
  },

  async scanFromWia(payload: {
    deviceId?: string;
    dpi?: number;
    colorMode?: ScannerColorMode;
    outputFormat?: ScannerOutputFormat;
  }): Promise<WiaScanResult> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.scannerScan(token, payload));
    return httpRequest<WiaScanResult>('/scanner/scan', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listCorrespondence(params: {
    search?: string;
    corrType?: CorrespondenceType | 'all';
    status?: CorrespondenceStatus | 'all';
    priority?: CorrespondencePriority | 'all';
    overdueOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<CorrespondenceRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.correspondenceList(token, params));
    return httpRequest<PaginatedResult<CorrespondenceRecord>>(
      `/correspondence${toQueryString({
        ...params,
        overdueOnly: params.overdueOnly ? 'true' : undefined,
      })}`
    );
  },

  async getCorrespondenceDetail(id: number): Promise<{
    correspondence: CorrespondenceRecord;
    logs: CorrespondenceLogRecord[];
    attachments: CorrespondenceAttachmentRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.correspondenceDetail(token, id));
    return httpRequest(`/correspondence/${id}`);
  },

  async createCorrespondence(payload: {
    reference_number: string;
    corr_date: string;
    corr_type: CorrespondenceType;
    subject: string;
    sender: string;
    receiver: string;
    priority?: CorrespondencePriority;
    responsible_section?: string;
    follow_up_status?: CorrespondenceStatus;
    due_date?: string | null;
    notes?: string;
    linked_employee_id?: number | null;
    linked_equipment_id?: number | null;
    linked_report_id?: number | null;
  }): Promise<CorrespondenceRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.correspondenceCreate(token, payload));
    return httpRequest<CorrespondenceRecord>('/correspondence', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateCorrespondence(
    id: number,
    payload: {
      reference_number: string;
      corr_date: string;
      corr_type: CorrespondenceType;
      subject: string;
      sender: string;
      receiver: string;
      priority: CorrespondencePriority;
      responsible_section?: string;
      follow_up_status: CorrespondenceStatus;
      due_date?: string | null;
      notes?: string;
      linked_employee_id?: number | null;
      linked_equipment_id?: number | null;
      linked_report_id?: number | null;
    }
  ): Promise<CorrespondenceRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.correspondenceUpdate(token, id, payload));
    return httpRequest<CorrespondenceRecord>(`/correspondence/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteCorrespondence(id: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.correspondenceSoftDelete(token, id));
      return;
    }
    await httpRequest(`/correspondence/${id}`, { method: 'DELETE' });
  },

  async addCorrespondenceLog(
    id: number,
    payload: {
      action_title: string;
      follow_up_status: CorrespondenceStatus;
      action_by?: string;
      notes?: string;
    }
  ): Promise<CorrespondenceLogRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.correspondenceAddLog(token, id, payload));
    return httpRequest<CorrespondenceLogRecord>(`/correspondence/${id}/logs`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async uploadCorrespondenceAttachment(
    correspondenceId: number,
    payload: {
      source_kind?: 'upload' | 'wia_scan';
      filename: string;
      mimeType: string;
      base64: string;
    }
  ): Promise<CorrespondenceAttachmentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.correspondenceUploadAttachment(token, {
          ...payload,
          correspondence_id: correspondenceId,
        })
      );
    return httpRequest<CorrespondenceAttachmentRecord>(
      `/correspondence/${correspondenceId}/attachments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async readCorrespondenceAttachment(
    attachmentId: number
  ): Promise<{ filename: string; mimeType: string; base64: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.correspondenceReadAttachment(token, attachmentId)
      );
    return httpRequest(`/correspondence/attachments/${attachmentId}`);
  },

  async deleteCorrespondenceAttachment(attachmentId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(
        await bridge.correspondenceDeleteAttachment(token, attachmentId)
      );
      return;
    }
    await httpRequest(`/correspondence/attachments/${attachmentId}`, {
      method: 'DELETE',
    });
  },

  // Phase 4: Reports Archive
  async listArchiveReports(params: {
    search?: string;
    category?: ReportCategory | 'all';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<ArchiveReportRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.reportsArchiveList(token, params));
    return httpRequest<PaginatedResult<ArchiveReportRecord>>(
      `/reports-archive${toQueryString(params)}`
    );
  },

  async getArchiveReportDetail(id: number): Promise<{
    report: ArchiveReportRecord;
    attachments: ArchiveReportAttachmentRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.reportsArchiveDetail(token, id));
    return httpRequest(`/reports-archive/${id}`);
  },

  async createArchiveReport(payload: {
    title: string;
    reference_number: string;
    report_category: ReportCategory;
    report_date: string;
    entity_section?: string;
    author?: string;
    subject?: string;
    keywords?: string;
    notes?: string;
    linked_sample_id?: number | null;
    linked_well_id?: number | null;
    linked_employee_id?: number | null;
  }): Promise<ArchiveReportRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.reportsArchiveCreate(token, payload));
    return httpRequest<ArchiveReportRecord>('/reports-archive', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateArchiveReport(
    id: number,
    payload: {
      title: string;
      reference_number: string;
      report_category: ReportCategory;
      report_date: string;
      entity_section?: string;
      author?: string;
      subject?: string;
      keywords?: string;
      notes?: string;
      linked_sample_id?: number | null;
      linked_well_id?: number | null;
      linked_employee_id?: number | null;
    }
  ): Promise<ArchiveReportRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.reportsArchiveUpdate(token, id, payload));
    return httpRequest<ArchiveReportRecord>(`/reports-archive/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteArchiveReport(id: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.reportsArchiveSoftDelete(token, id));
      return;
    }
    await httpRequest(`/reports-archive/${id}`, { method: 'DELETE' });
  },

  async uploadArchiveReportAttachment(
    reportId: number,
    payload: { filename: string; mimeType: string; base64: string }
  ): Promise<ArchiveReportAttachmentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.reportsArchiveUploadAttachment(token, {
          ...payload,
          report_id: reportId,
        })
      );
    return httpRequest<ArchiveReportAttachmentRecord>(
      `/reports-archive/${reportId}/attachments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async readArchiveReportAttachment(
    attachmentId: number
  ): Promise<{ filename: string; mimeType: string; base64: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.reportsArchiveReadAttachment(token, attachmentId)
      );
    return httpRequest(`/reports-archive/attachments/${attachmentId}`);
  },

  async deleteArchiveReportAttachment(attachmentId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(
        await bridge.reportsArchiveDeleteAttachment(token, attachmentId)
      );
      return;
    }
    await httpRequest(`/reports-archive/attachments/${attachmentId}`, {
      method: 'DELETE',
    });
  },

  // Phase 4: Daily Operations
  async listDailyOperations(params: {
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    employeeId?: number | 'all';
    operationTypeCode?: string | 'all';
    status?: OperationStatus | 'all';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<DailyOperationRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.operationsList(token, params));
    return httpRequest<PaginatedResult<DailyOperationRecord>>(
      `/operations${toQueryString({
        ...params,
        employeeId: params.employeeId === 'all' ? undefined : params.employeeId,
      })}`
    );
  },

  async getDailyOperationDetail(id: number): Promise<{
    operation: DailyOperationRecord;
    attachments: DailyOperationAttachmentRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.operationsDetail(token, id));
    return httpRequest(`/operations/${id}`);
  },

  async createDailyOperation(payload: {
    operation_date: string;
    operation_type_code: string;
    operation_type_label?: string;
    work_description: string;
    responsible_employee_id?: number | null;
    responsible_employee_name?: string;
    section?: string;
    execution_time?: string;
    status?: OperationStatus;
    notes?: string;
  }): Promise<DailyOperationRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.operationsCreate(token, payload));
    return httpRequest<DailyOperationRecord>('/operations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateDailyOperation(
    id: number,
    payload: {
      operation_date: string;
      operation_type_code: string;
      operation_type_label?: string;
      work_description: string;
      responsible_employee_id?: number | null;
      responsible_employee_name?: string;
      section?: string;
      execution_time?: string;
      status: OperationStatus;
      notes?: string;
    }
  ): Promise<DailyOperationRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.operationsUpdate(token, id, payload));
    return httpRequest<DailyOperationRecord>(`/operations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteDailyOperation(id: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.operationsSoftDelete(token, id));
      return;
    }
    await httpRequest(`/operations/${id}`, { method: 'DELETE' });
  },

  async uploadOperationAttachment(
    operationId: number,
    payload: { filename: string; mimeType: string; base64: string }
  ): Promise<DailyOperationAttachmentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.operationsUploadAttachment(token, {
          ...payload,
          operation_id: operationId,
        })
      );
    return httpRequest<DailyOperationAttachmentRecord>(
      `/operations/${operationId}/attachments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async readOperationAttachment(
    attachmentId: number
  ): Promise<{ filename: string; mimeType: string; base64: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.operationsReadAttachment(token, attachmentId)
      );
    return httpRequest(`/operations/attachments/${attachmentId}`);
  },

  async deleteOperationAttachment(attachmentId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.operationsDeleteAttachment(token, attachmentId));
      return;
    }
    await httpRequest(`/operations/attachments/${attachmentId}`, {
      method: 'DELETE',
    });
  },

  // Phase 4: Meetings & Tasks
  async listMeetings(params: {
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<MeetingRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.meetingsList(token, params));
    return httpRequest<PaginatedResult<MeetingRecord>>(
      `/meetings${toQueryString(params)}`
    );
  },

  async getMeetingDetail(id: number): Promise<{
    meeting: MeetingRecord;
    attachments: MeetingAttachmentRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.meetingsDetail(token, id));
    return httpRequest(`/meetings/${id}`);
  },

  async createMeeting(payload: {
    title: string;
    meeting_datetime: string;
    location?: string;
    organizer?: string;
    participants?: string;
    agenda?: string;
    minutes?: string;
    decisions?: string;
  }): Promise<MeetingRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.meetingsCreate(token, payload));
    return httpRequest<MeetingRecord>('/meetings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateMeeting(
    id: number,
    payload: {
      title: string;
      meeting_datetime: string;
      location?: string;
      organizer?: string;
      participants?: string;
      agenda?: string;
      minutes?: string;
      decisions?: string;
    }
  ): Promise<MeetingRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.meetingsUpdate(token, id, payload));
    return httpRequest<MeetingRecord>(`/meetings/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteMeeting(id: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.meetingsSoftDelete(token, id));
      return;
    }
    await httpRequest(`/meetings/${id}`, { method: 'DELETE' });
  },

  async uploadMeetingAttachment(
    meetingId: number,
    payload: { filename: string; mimeType: string; base64: string }
  ): Promise<MeetingAttachmentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.meetingsUploadAttachment(token, {
          ...payload,
          meeting_id: meetingId,
        })
      );
    return httpRequest<MeetingAttachmentRecord>(
      `/meetings/${meetingId}/attachments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async readMeetingAttachment(
    attachmentId: number
  ): Promise<{ filename: string; mimeType: string; base64: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.meetingsReadAttachment(token, attachmentId));
    return httpRequest(`/meetings/attachments/${attachmentId}`);
  },

  async deleteMeetingAttachment(attachmentId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.meetingsDeleteAttachment(token, attachmentId));
      return;
    }
    await httpRequest(`/meetings/attachments/${attachmentId}`, {
      method: 'DELETE',
    });
  },

  async listTasks(params: {
    search?: string;
    status?: TaskStatus | 'all';
    priority?: TaskPriority | 'all';
    overdueOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<TaskRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.tasksList(token, params));
    return httpRequest<PaginatedResult<TaskRecord>>(
      `/tasks${toQueryString({
        ...params,
        overdueOnly: params.overdueOnly ? 'true' : undefined,
      })}`
    );
  },

  async createTask(payload: {
    title: string;
    description?: string;
    assigned_to_type: TaskAssignedToType;
    assigned_employee_id?: number | null;
    assigned_group_name?: string;
    priority?: TaskPriority;
    start_date?: string;
    due_date: string;
    status?: TaskStatus;
    progress_percent?: number;
    notes?: string;
  }): Promise<TaskRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.tasksCreate(token, payload));
    return httpRequest<TaskRecord>('/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateTask(
    id: number,
    payload: {
      title: string;
      description?: string;
      assigned_to_type: TaskAssignedToType;
      assigned_employee_id?: number | null;
      assigned_group_name?: string;
      priority: TaskPriority;
      start_date?: string;
      due_date: string;
      status: TaskStatus;
      progress_percent: number;
      notes?: string;
    }
  ): Promise<TaskRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.tasksUpdate(token, id, payload));
    return httpRequest<TaskRecord>(`/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteTask(id: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.tasksSoftDelete(token, id));
      return;
    }
    await httpRequest(`/tasks/${id}`, { method: 'DELETE' });
  },

  // Phase 4: Safety Records
  async listSafetyRecords(params: {
    search?: string;
    recordType?: SafetyRecordType | 'all';
    severity?: SafetySeverity | 'all';
    status?: SafetyStatus | 'all';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<SafetyRecord>> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.safetyList(token, params));
    return httpRequest<PaginatedResult<SafetyRecord>>(
      `/safety${toQueryString(params)}`
    );
  },

  async getSafetyRecordDetail(id: number): Promise<{
    record: SafetyRecord;
    attachments: SafetyAttachmentRecord[];
  }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.safetyDetail(token, id));
    return httpRequest(`/safety/${id}`);
  },

  async createSafetyRecord(payload: {
    record_type: SafetyRecordType;
    severity?: SafetySeverity;
    record_date: string;
    location?: string;
    description: string;
    responsible_person?: string;
    corrective_actions?: string;
    status?: SafetyStatus;
    notes?: string;
  }): Promise<SafetyRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.safetyCreate(token, payload));
    return httpRequest<SafetyRecord>('/safety', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateSafetyRecord(
    id: number,
    payload: {
      record_type: SafetyRecordType;
      severity: SafetySeverity;
      record_date: string;
      location?: string;
      description: string;
      responsible_person?: string;
      corrective_actions?: string;
      status: SafetyStatus;
      notes?: string;
    }
  ): Promise<SafetyRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.safetyUpdate(token, id, payload));
    return httpRequest<SafetyRecord>(`/safety/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async softDeleteSafetyRecord(id: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.safetySoftDelete(token, id));
      return;
    }
    await httpRequest(`/safety/${id}`, { method: 'DELETE' });
  },

  async uploadSafetyAttachment(
    safetyRecordId: number,
    payload: { filename: string; mimeType: string; base64: string }
  ): Promise<SafetyAttachmentRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(
        await bridge.safetyUploadAttachment(token, {
          ...payload,
          safety_record_id: safetyRecordId,
        })
      );
    return httpRequest<SafetyAttachmentRecord>(
      `/safety/${safetyRecordId}/attachments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async readSafetyAttachment(
    attachmentId: number
  ): Promise<{ filename: string; mimeType: string; base64: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge)
      return unwrapIpc(await bridge.safetyReadAttachment(token, attachmentId));
    return httpRequest(`/safety/attachments/${attachmentId}`);
  },

  async deleteSafetyAttachment(attachmentId: number): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      unwrapIpc(await bridge.safetyDeleteAttachment(token, attachmentId));
      return;
    }
    await httpRequest(`/safety/attachments/${attachmentId}`, {
      method: 'DELETE',
    });
  },

  // Phase 5: Global Search, Official Reporting & Backup/Restore
  async pickBackupFile(): Promise<string | null> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.pickBackupFile(token));
    return null;
  },

  async globalSearch(
    query: string,
    category: GlobalSearchCategory = 'all',
    limitPerCategory = 8
  ): Promise<GlobalSearchResponse> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      return unwrapIpc(
        await bridge.globalSearch(token, query, category, limitPerCategory)
      );
    }
    return httpRequest<GlobalSearchResponse>(
      `/search${toQueryString({
        q: query,
        category,
        limit: limitPerCategory,
      })}`
    );
  },

  async previewOfficialReport(
    input: ReportGenerateInput
  ): Promise<ReportHtmlPreviewResponse> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      return unwrapIpc(await bridge.reportsPreviewHtml(token, input));
    }
    return httpRequest<ReportHtmlPreviewResponse>('/reports/preview', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async exportOfficialPdf(
    input: ReportGenerateInput
  ): Promise<ReportPdfResult | null> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      return unwrapIpc(await bridge.reportsRenderPdf(token, input));
    }
    return null;
  },

  async printOfficialReportHtml(html: string): Promise<boolean> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      const res = unwrapIpc(await bridge.reportsPrintHtml(token, html));
      return Boolean(res.printed);
    }
    return false;
  },

  async recordPdfAudit(
    dataset: ReportDatasetType,
    reportNumber: string,
    rowCount: number
  ): Promise<void> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return;
    await httpRequest('/reports/pdf-audit', {
      method: 'POST',
      body: JSON.stringify({ dataset, reportNumber, rowCount }),
    });
  },

  async exportModuleExcel(
    input: ReportGenerateInput
  ): Promise<ExcelExportResult> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) {
      return unwrapIpc(await bridge.reportsExportExcel(token, input));
    }
    return httpRequest<ExcelExportResult>('/reports/excel', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async listBackups(): Promise<BackupHistoryRecord[]> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.backupsList(token));
    return httpRequest<BackupHistoryRecord[]>('/backups');
  },

  async createBackup(options?: {
    targetDir?: string;
    notes?: string;
  }): Promise<BackupHistoryRecord> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.backupsCreate(token, options));
    return httpRequest<BackupHistoryRecord>('/backups', {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    });
  },

  async verifyBackup(target: {
    backupId?: number;
    archivePath?: string;
    archiveBase64?: string;
    filename?: string;
  }): Promise<BackupIntegrityResult> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.backupsVerify(token, target));
    return httpRequest<BackupIntegrityResult>('/backups/verify', {
      method: 'POST',
      body: JSON.stringify(target),
    });
  },

  async restoreBackup(payload: {
    backupId?: number;
    archivePath?: string;
    archiveBase64?: string;
    filename?: string;
    confirmPhrase: string;
  }): Promise<{ success: boolean; restoredFilesCount: number; message: string }> {
    const token = getSessionToken() ?? '';
    const bridge = getElectronBridge();
    if (bridge) return unwrapIpc(await bridge.backupsRestore(token, payload));
    return httpRequest('/backups/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
