export type RoleCode = 'manager' | 'engineer' | 'viewer';

export type PermissionCode =
  | 'dashboard.view'
  | 'users.view'
  | 'users.create'
  | 'users.update'
  | 'users.delete'
  | 'roles.view'
  | 'roles.manage'
  | 'lookups.view'
  | 'lookups.create'
  | 'lookups.update'
  | 'lookups.delete'
  | 'audit.view'
  | 'recycle_bin.view'
  | 'recycle_bin.restore'
  | 'recycle_bin.purge'
  | 'settings.view'
  | 'settings.manage'
  | 'fields.view'
  | 'fields.create'
  | 'fields.update'
  | 'fields.delete'
  | 'wells.view'
  | 'wells.create'
  | 'wells.update'
  | 'wells.delete'
  | 'cylinders.view'
  | 'cylinders.create'
  | 'cylinders.update'
  | 'cylinders.delete'
  | 'samples.view'
  | 'samples.create'
  | 'samples.update'
  | 'samples.delete'
  | 'samples.custody'
  | 'samples.qc'
  | 'pvt.view'
  | 'pvt.create'
  | 'pvt.update'
  | 'pvt.delete'
  | 'employees.view'
  | 'employees.create'
  | 'employees.update'
  | 'employees.delete'
  | 'employees.reports'
  | 'employee_files.manage_permissions'
  | 'equipment.view'
  | 'equipment.create'
  | 'equipment.update'
  | 'equipment.delete'
  | 'equipment.maintenance'
  | 'inventory.view'
  | 'inventory.create'
  | 'inventory.update'
  | 'inventory.delete'
  | 'inventory.transactions'
  | 'bulk_import.execute'
  | 'correspondence.view'
  | 'correspondence.create'
  | 'correspondence.update'
  | 'correspondence.delete'
  | 'reports_archive.view'
  | 'reports_archive.create'
  | 'reports_archive.update'
  | 'reports_archive.delete'
  | 'operations.view'
  | 'operations.create'
  | 'operations.update'
  | 'operations.delete'
  | 'meetings_tasks.view'
  | 'meetings_tasks.create'
  | 'meetings_tasks.update'
  | 'meetings_tasks.delete'
  | 'safety.view'
  | 'safety.create'
  | 'safety.update'
  | 'safety.delete'
  | 'reports_export.view'
  | 'reports_export.export'
  | 'backup.view'
  | 'backup.manage';

export type LookupCategory =
  | 'leave_types'
  | 'reservoir_formations'
  | 'document_types'
  | 'field_names'
  | 'sample_statuses'
  | 'sample_types'
  | 'employee_doc_types'
  | 'inventory_categories'
  | 'departments'
  | 'operation_types';

export type PressureUnit = 'psi' | 'bar';
export type TempUnit = 'F' | 'C';
export type VolumeUnit = 'cc' | 'bbl';
export type DensityUnit = 'g/cc' | 'kg/m3';

export type CylinderType = 'bottom_hole' | 'shipping' | 'separator' | 'general';
export type CylinderStatus = 'available' | 'in_use' | 'maintenance' | 'retired';
export type HydroTestState = 'valid' | 'expiring_soon' | 'expired';

export type CustodyStage =
  | 'received'
  | 'moved_to_lab'
  | 'transferred'
  | 'returned_to_field'
  | 'disposed';

export type QcState = 'pending' | 'passed' | 'failed';
export type PvtAnalysisType = 'CME' | 'DLE' | 'CCE' | 'CVD' | 'CMD';

export type EmploymentStatus =
  | 'active'
  | 'on_leave'
  | 'seconded'
  | 'retired'
  | 'terminated';
export type EmployeeTransferType =
  | 'transfer'
  | 'promotion'
  | 'status_change'
  | 'assignment';
export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'late'
  | 'excused'
  | 'official_mission';
export type LeaveStatus = 'approved' | 'pending' | 'rejected' | 'cancelled';
export type CourseStatus = 'completed' | 'in_progress' | 'scheduled';
export type HolidayType = 'national' | 'religious' | 'sectoral' | 'local';
export type DocExpiryState = 'valid' | 'expiring_soon' | 'expired' | 'no_expiry';
export type EmployeeFileAction =
  | 'view'
  | 'add'
  | 'edit'
  | 'delete'
  | 'download'
  | 'print';
export type EmployeeScopeMode = 'all' | 'specific_employees' | 'departments';
export type DocTypeScopeMode = 'all' | 'specific_types';

export type EquipmentOperationalStatus =
  | 'operational'
  | 'maintenance'
  | 'calibration_due'
  | 'out_of_service'
  | 'retired';
export type MaintenanceRecordType =
  | 'periodic_maintenance'
  | 'emergency_maintenance'
  | 'calibration';
export type FaultSeverity = 'low' | 'medium' | 'high' | 'critical';
export type FaultResolutionStatus = 'open' | 'investigating' | 'resolved';
export type EquipmentAttachmentCategory =
  | 'manual'
  | 'certificate'
  | 'inspection'
  | 'other';
export type EquipmentAlertState = 'ok' | 'due_soon' | 'overdue';

export type HazardClass = 'flammable' | 'toxic' | 'high_pressure' | 'corrosive';
export type InventoryTransactionType = 'stock_in' | 'stock_out' | 'return';
export type BulkImportEntityType =
  | 'employees'
  | 'fields_wells'
  | 'equipment'
  | 'inventory';

export type CorrespondenceType =
  | 'incoming'
  | 'outgoing'
  | 'internal_memo'
  | 'official_letter';
export type CorrespondencePriority = 'normal' | 'urgent' | 'confidential';
export type CorrespondenceStatus =
  | 'open'
  | 'in_progress'
  | 'pending_reply'
  | 'closed';

export type ReportCategory = 'comprehensive' | 'special';
export type OperationStatus =
  | 'completed'
  | 'in_progress'
  | 'pending'
  | 'cancelled';

export type TaskAssignedToType = 'employee' | 'group';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type SafetyRecordType =
  | 'incident'
  | 'inspection'
  | 'procedure'
  | 'drill';
export type SafetySeverity = 'low' | 'medium' | 'high' | 'critical';
export type SafetyStatus = 'open' | 'in_progress' | 'closed';

export type ScannerColorMode = 'color' | 'grayscale' | 'bw';
export type ScannerOutputFormat = 'pdf' | 'png' | 'jpg';

export type RecycleEntityType =
  | 'user'
  | 'lookup_value'
  | 'field'
  | 'well'
  | 'cylinder'
  | 'sample'
  | 'pvt_analysis'
  | 'employee'
  | 'official_holiday'
  | 'employee_document'
  | 'equipment'
  | 'inventory_item'
  | 'correspondence'
  | 'archive_report'
  | 'daily_operation'
  | 'meeting'
  | 'task'
  | 'safety_record';

export interface RoleRecord {
  id: number;
  code: RoleCode;
  name_ar: string;
  description_ar: string;
  is_system: number;
  created_at: string;
  updated_at: string;
  permissions: PermissionCode[];
}

export interface PermissionRecord {
  id: number;
  code: PermissionCode;
  module_ar: string;
  action_ar: string;
  description_ar: string;
}

export interface UserSummary {
  id: number;
  username: string;
  full_name: string;
  role_id: number;
  role_code: RoleCode;
  role_name_ar: string;
  division_name: string;
  job_title: string;
  is_active: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface UserPermissionOverride {
  permission_id: number;
  permission_code: PermissionCode;
  effect: 'grant' | 'revoke';
}

export interface AuthenticatedSession {
  token: string;
  user: UserSummary;
  permissions: PermissionCode[];
  is_locked: boolean;
  auto_lock_minutes: number;
}

export interface BootStatus {
  needsFirstRunSetup: boolean;
  companyName: string;
  authorityName: string;
  organizationName: string;
  divisionName: string;
  reportHeaderSubtitle: string;
  logoDataUrl: string | null;
  autoLockMinutes: number;
}

export interface LookupValueRecord {
  id: number;
  category: LookupCategory;
  code: string;
  label_ar: string;
  label_en: string;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface AuditLogRecord {
  id: number;
  user_id: number | null;
  username_snapshot: string;
  action: string;
  target_type: string;
  target_id: string;
  details_json: string;
  created_at: string;
}

export interface RecycleBinEntry {
  entity_type: RecycleEntityType;
  id: number;
  title: string;
  subtitle: string;
  deleted_at: string;
}

export interface SystemSettingsPayload {
  company_name: string;
  authority_name: string;
  organization_name: string;
  division_name: string;
  report_header_subtitle: string;
  auto_lock_minutes: number;
  data_dir: string;
  logo_filename: string;
  logo_data_url: string | null;
  lan_server_enabled: boolean;
  lan_server_port: number;
  lan_shared_folder_url: string;
  hydro_alert_days: number;
  lan_urls: string[];
  backup_auto_enabled: boolean;
  backup_interval_hours: number;
  backup_target_dir: string;
  backup_retention_count: number;
  last_auto_backup_at: string;
}

export interface DashboardNotification {
  id: string;
  severity: 'info' | 'warning' | 'alert';
  title: string;
  description: string;
  created_at: string;
  targetSection?: string;
  targetRecordId?: number;
  targetSubTab?: string;
}

export interface DashboardChartsData {
  samplesByType: Array<{ label: string; count: number }>;
  correspondenceByType: Array<{ label: string; count: number }>;
  tasksByStatus: Array<{ label: string; count: number }>;
  monthlyActivity: Array<{
    month: string;
    samples: number;
    analyses: number;
    operations: number;
  }>;
}

export interface DashboardSummary {
  activeUsersCount: number | null;
  inactiveUsersCount: number | null;
  lookupsTotalCount: number | null;
  lookupsByCategory: Record<LookupCategory, number>;
  recycleBinCount: number | null;
  auditLogs24hCount: number | null;
  failedLogins24hCount: number | null;
  fieldsCount: number | null;
  wellsCount: number | null;
  samplesCount: number | null;
  cylindersCount: number | null;
  expiredCylindersCount: number | null;
  expiringSoonCylindersCount: number | null;
  pvtAnalysesCount: number | null;
  pendingQcSamplesCount: number | null;
  employeesCount: number | null;
  pendingLeavesCount: number | null;
  activeLeavesTodayCount: number | null;
  expiringLeavesCount: number | null;
  expiredEmpDocsCount: number | null;
  expiringEmpDocsCount: number | null;
  missingEmpDocsEmployeesCount: number | null;
  equipmentCount: number | null;
  equipmentAlertsCount: number | null;
  inventoryItemsCount: number | null;
  inventoryAlertsCount: number | null;
  openCorrespondenceCount: number | null;
  overdueCorrespondenceCount: number | null;
  incomingCorrespondenceCount: number | null;
  outgoingCorrespondenceCount: number | null;
  reportsArchiveCount: number | null;
  dailyOperationsCount: number | null;
  upcomingMeetingsCount: number | null;
  openTasksCount: number | null;
  overdueTasksCount: number | null;
  openSafetyRecordsCount: number | null;
  criticalSafetyCount: number | null;
  recentAudits: AuditLogRecord[];
  recentOperations: DailyOperationRecord[];
  recentCorrespondence: CorrespondenceRecord[];
  charts: DashboardChartsData;
  notifications: DashboardNotification[];
  dbPath: string;
  attachmentsDir: string;
  errorLogPath: string;
  appliedMigrationsCount: number;
}

export interface FieldRecord {
  id: number;
  name: string;
  code: string;
  location: string;
  description: string;
  notes: string;
  wells_count?: number;
  samples_count?: number;
  analyses_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface WellRecord {
  id: number;
  field_id: number;
  field_name?: string;
  field_code?: string;
  well_name: string;
  well_code: string;
  well_type: string;
  formation: string;
  status: string;
  additional_info: string;
  samples_count?: number;
  analyses_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CylinderRecord {
  id: number;
  cylinder_code: string;
  serial_number: string;
  cylinder_type: CylinderType;
  capacity_value: number | null;
  capacity_unit: VolumeUnit;
  working_pressure: number | null;
  working_pressure_unit: PressureUnit;
  last_hydro_test_date: string | null;
  hydro_test_expiry_date: string;
  status: CylinderStatus;
  notes: string;
  hydro_state: HydroTestState;
  days_until_expiry: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SampleRecord {
  id: number;
  sample_number: string;
  sample_type_code: string;
  sample_type_label: string;
  field_id: number;
  field_name?: string;
  field_code?: string;
  well_id: number;
  well_name?: string;
  well_code?: string;
  formation: string;
  source: string;
  sampling_date: string;
  receipt_date: string;
  sample_pressure: number | null;
  sample_pressure_unit: PressureUnit;
  sample_temperature: number | null;
  sample_temperature_unit: TempUnit;
  opening_pressure: number | null;
  opening_pressure_unit: PressureUnit;
  saturation_pressure: number | null;
  saturation_pressure_unit: PressureUnit;
  volume: number | null;
  volume_unit: VolumeUnit;
  choke_size: string;
  cylinder_id: number | null;
  cylinder_number: string;
  cylinder_hydro_state?: HydroTestState | null;
  receiver_name: string;
  status_code: string;
  notes: string;
  qc_status: QcState;
  qc_leak_check: QcState;
  qc_pressure_check: QcState;
  qc_checked_by: string;
  qc_checked_at: string | null;
  qc_notes: string;
  qr_enabled: number;
  qr_payload_json: string;
  attachments_count?: number;
  analyses_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SampleCustodyLog {
  id: number;
  sample_id: number;
  stage: CustodyStage;
  from_location: string;
  to_location: string;
  responsible_person: string;
  transfer_timestamp: string;
  notes: string;
  recorded_by: number | null;
  recorded_by_username?: string;
  created_at: string;
}

export interface PvtStageMeasurement {
  stage_no: number;
  pressure: number | null;
  pressure_unit: PressureUnit;
  temperature: number | null;
  temperature_unit: TempUnit;
  liquid_volume: number | null;
  gas_volume: number | null;
  total_volume: number | null;
  volume_unit: VolumeUnit;
  relative_volume: number | null;
  oil_fvf_bo: number | null;
  solution_gor_rs: number | null;
  z_factor: number | null;
  density: number | null;
  viscosity_cp: number | null;
  notes: string;
}

export interface PvtAnalysisRecord {
  id: number;
  analysis_number: string;
  sample_id: number;
  sample_number?: string;
  field_id: number;
  field_name?: string;
  well_id: number;
  well_name?: string;
  analysis_type: PvtAnalysisType;
  test_date: string;
  reservoir_temperature: number | null;
  reservoir_temperature_unit: TempUnit;
  initial_pressure: number | null;
  initial_pressure_unit: PressureUnit;
  saturation_pressure: number | null;
  saturation_pressure_unit: PressureUnit;
  sample_volume: number | null;
  sample_volume_unit: VolumeUnit;
  density: number | null;
  density_unit: DensityUnit;
  api_gravity: number | null;
  measurements_json: string;
  measurements?: PvtStageMeasurement[];
  tester_name: string;
  notes: string;
  attachments_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface LabAttachmentRecord {
  id: number;
  entity_type: 'sample' | 'pvt_analysis';
  entity_id: number;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: number | null;
  uploaded_by_name?: string;
  uploaded_at: string;
}

export interface SelfContainedSampleQrPayload {
  sys: 'PVT-LAB-IRAQ';
  v: 2;
  sample_number: string;
  sample_type_code: string;
  sample_type: string;
  field: string;
  well: string;
  formation: string;
  source: string;
  sampling_date: string;
  receipt_date: string;
  pressure: string;
  temperature: string;
  opening_pressure: string;
  volume: string;
  choke_size: string;
  cylinder: string;
  tester: string;
  qc_status: string;
  lan_pdf_url?: string;
}

export interface LogEntry {
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  scope: string;
  message: string;
  details?: string;
}

export interface EmployeeRecord {
  id: number;
  employee_code: string;
  full_name: string;
  job_title: string;
  department: string;
  specialty: string;
  academic_qualification: string;
  hire_date: string;
  employment_status: EmploymentStatus;
  phone: string;
  email: string;
  address: string;
  annual_leave_balance: number;
  sick_leave_balance: number;
  notes: string;
  docs_count?: number;
  missing_docs_count?: number;
  expiring_docs_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface EmployeeTransferRecord {
  id: number;
  employee_id: number;
  transfer_type: EmployeeTransferType;
  from_department: string;
  to_department: string;
  from_job_title: string;
  to_job_title: string;
  previous_status: string;
  new_status: string;
  effective_date: string;
  order_number: string;
  notes: string;
  recorded_by: number | null;
  recorded_by_username?: string;
  created_at: string;
}

export interface EmployeeAttendanceRecord {
  id: number;
  employee_id: number;
  employee_name?: string;
  employee_code?: string;
  department?: string;
  attendance_date: string;
  status: AttendanceStatus;
  check_in_time: string;
  check_out_time: string;
  notes: string;
  recorded_by: number | null;
  created_at: string;
}

export interface EmployeeLeaveRecord {
  id: number;
  employee_id: number;
  employee_name?: string;
  employee_code?: string;
  department?: string;
  leave_type_code: string;
  leave_type_label: string;
  start_date: string;
  end_date: string;
  duration_days: number;
  status: LeaveStatus;
  reason: string;
  approved_by_name: string;
  recorded_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeCourseRecord {
  id: number;
  employee_id: number;
  employee_name?: string;
  employee_code?: string;
  department?: string;
  course_title: string;
  provider: string;
  location: string;
  start_date: string;
  end_date: string;
  duration_hours: number;
  certificate_status: CourseStatus;
  grade_or_result: string;
  notes: string;
  recorded_by: number | null;
  created_at: string;
}

export interface OfficialHolidayRecord {
  id: number;
  title: string;
  holiday_date: string;
  end_date: string;
  holiday_type: HolidayType;
  notes: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface EmployeeDocRequirementRecord {
  doc_type_code: string;
  label_ar: string;
  is_required: number;
  updated_at: string;
}

export interface EmployeeDigitalDocumentRecord {
  id: number;
  employee_id: number;
  employee_name?: string;
  employee_code?: string;
  department?: string;
  doc_type_code: string;
  doc_type_label: string;
  derived_document_name: string;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  size_bytes: number;
  issue_date: string;
  expiry_date: string | null;
  expiry_state: DocExpiryState;
  days_until_expiry: number | null;
  notes: string;
  uploaded_by: number | null;
  uploaded_by_name?: string;
  uploaded_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface EmployeeFilePermissionPolicy {
  user_id: number;
  username?: string;
  full_name?: string;
  role_code?: RoleCode;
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
  updated_by: number | null;
  updated_at: string;
}

export interface EmployeeDigitalFileSummary {
  documents: EmployeeDigitalDocumentRecord[];
  requirements: Array<{
    doc_type_code: string;
    label_ar: string;
    is_required: boolean;
    uploaded: boolean;
    has_valid_doc: boolean;
  }>;
  missingRequiredTypes: Array<{ doc_type_code: string; label_ar: string }>;
  expiringCount: number;
  expiredCount: number;
  effectivePermissions: {
    can_view: boolean;
    can_add: boolean;
    can_edit: boolean;
    can_delete: boolean;
    can_download: boolean;
    can_print: boolean;
    employee_allowed: boolean;
    allowed_doc_types: string[] | 'all';
  };
}

export interface EquipmentRecord {
  id: number;
  asset_id: string;
  name: string;
  manufacturer: string;
  model: string;
  serial_number: string;
  purchase_date: string;
  commissioning_date: string;
  location: string;
  operational_status: EquipmentOperationalStatus;
  responsible_employee_id: number | null;
  responsible_name: string;
  responsible_section: string;
  next_maintenance_date: string | null;
  next_calibration_date: string | null;
  maintenance_alert_state: EquipmentAlertState;
  calibration_alert_state: EquipmentAlertState;
  days_until_maintenance: number | null;
  days_until_calibration: number | null;
  open_faults_count?: number;
  attachments_count?: number;
  notes: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface EquipmentMaintenanceRecord {
  id: number;
  equipment_id: number;
  record_type: MaintenanceRecordType;
  execution_date: string;
  next_due_date: string | null;
  executing_party: string;
  responsible_person: string;
  work_description: string;
  inspection_results: string;
  post_service_status: EquipmentOperationalStatus;
  cost: number | null;
  cost_currency: string;
  notes: string;
  recorded_by: number | null;
  created_at: string;
}

export interface EquipmentTransferRecord {
  id: number;
  equipment_id: number;
  from_location: string;
  to_location: string;
  transfer_date: string;
  responsible_person: string;
  notes: string;
  recorded_by: number | null;
  created_at: string;
}

export interface EquipmentFaultRecord {
  id: number;
  equipment_id: number;
  fault_date: string;
  severity: FaultSeverity;
  title: string;
  description: string;
  resolution_status: FaultResolutionStatus;
  resolved_date: string | null;
  action_taken: string;
  reported_by: string;
  recorded_by: number | null;
  created_at: string;
}

export interface EquipmentSparePartRecord {
  id: number;
  equipment_id: number;
  part_name: string;
  part_number: string;
  quantity: number;
  unit: string;
  last_replaced_date: string | null;
  supplier: string;
  notes: string;
  recorded_by: number | null;
  created_at: string;
}

export interface EquipmentAttachmentRecord {
  id: number;
  equipment_id: number;
  maintenance_id: number | null;
  attachment_category: EquipmentAttachmentCategory;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: number | null;
  uploaded_by_name?: string;
  uploaded_at: string;
}

export interface InventoryItemRecord {
  id: number;
  item_code: string;
  name: string;
  category_code: string;
  category_label: string;
  current_quantity: number;
  unit_of_measure: string;
  min_stock_threshold: number;
  storage_location: string;
  receipt_date: string;
  expiry_date: string | null;
  supplier: string;
  is_chemical: number;
  hazard_classifications: HazardClass[];
  sds_original_filename: string;
  sds_stored_filename: string;
  sds_mime_type: string;
  sds_size_bytes: number;
  low_stock_alert: boolean;
  expiry_alert_state: DocExpiryState;
  days_until_expiry: number | null;
  notes: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface InventoryTransactionRecord {
  id: number;
  item_id: number;
  item_code?: string;
  item_name?: string;
  transaction_type: InventoryTransactionType;
  quantity: number;
  balance_before: number;
  balance_after: number;
  transaction_date: string;
  performed_by_name: string;
  reference_no: string;
  notes: string;
  recorded_by: number | null;
  created_at: string;
}

export interface BulkImportRowError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface BulkImportValidationResult {
  entityType: BulkImportEntityType;
  totalRows: number;
  validRowsCount: number;
  errors: BulkImportRowError[];
  previewRows: Array<Record<string, string | number | boolean | null>>;
  canCommit: boolean;
}

export interface BulkImportExecuteResult {
  entityType: BulkImportEntityType;
  importedCount: number;
  secondaryImportedCount: number;
  message: string;
}

export interface WiaScannerDevice {
  id: string;
  name: string;
  manufacturer: string;
}

export interface WiaCapabilitiesResponse {
  platform: string;
  wiaSupported: boolean;
  scanners: WiaScannerDevice[];
  messageAr: string;
}

export interface WiaScanResult {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}

export interface CorrespondenceRecord {
  id: number;
  reference_number: string;
  corr_date: string;
  corr_type: CorrespondenceType;
  subject: string;
  sender: string;
  receiver: string;
  priority: CorrespondencePriority;
  responsible_section: string;
  follow_up_status: CorrespondenceStatus;
  due_date: string | null;
  is_overdue: boolean;
  notes: string;
  linked_employee_id: number | null;
  linked_employee_name?: string;
  linked_equipment_id: number | null;
  linked_equipment_name?: string;
  linked_report_id: number | null;
  linked_report_title?: string;
  attachments_count?: number;
  logs_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CorrespondenceLogRecord {
  id: number;
  correspondence_id: number;
  action_title: string;
  status_snapshot: CorrespondenceStatus;
  action_by: string;
  notes: string;
  action_at: string;
  recorded_by: number | null;
}

export interface CorrespondenceAttachmentRecord {
  id: number;
  correspondence_id: number;
  source_kind: 'upload' | 'wia_scan';
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: number | null;
  uploaded_by_name?: string;
  uploaded_at: string;
}

export interface ArchiveReportRecord {
  id: number;
  title: string;
  reference_number: string;
  report_category: ReportCategory;
  report_date: string;
  entity_section: string;
  author: string;
  subject: string;
  keywords: string;
  notes: string;
  linked_sample_id: number | null;
  linked_sample_number?: string;
  linked_well_id: number | null;
  linked_well_name?: string;
  linked_employee_id: number | null;
  linked_employee_name?: string;
  attachments_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ArchiveReportAttachmentRecord {
  id: number;
  report_id: number;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: number | null;
  uploaded_by_name?: string;
  uploaded_at: string;
}

export interface DailyOperationRecord {
  id: number;
  operation_date: string;
  operation_type_code: string;
  operation_type_label: string;
  work_description: string;
  responsible_employee_id: number | null;
  responsible_employee_name: string;
  section: string;
  execution_time: string;
  status: OperationStatus;
  notes: string;
  attachments_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DailyOperationAttachmentRecord {
  id: number;
  operation_id: number;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: number | null;
  uploaded_by_name?: string;
  uploaded_at: string;
}

export interface MeetingRecord {
  id: number;
  title: string;
  meeting_datetime: string;
  location: string;
  organizer: string;
  participants: string;
  agenda: string;
  minutes: string;
  decisions: string;
  attachments_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface MeetingAttachmentRecord {
  id: number;
  meeting_id: number;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: number | null;
  uploaded_by_name?: string;
  uploaded_at: string;
}

export interface TaskRecord {
  id: number;
  title: string;
  description: string;
  assigned_to_type: TaskAssignedToType;
  assigned_employee_id: number | null;
  assigned_employee_name?: string;
  assigned_group_name: string;
  priority: TaskPriority;
  start_date: string;
  due_date: string;
  status: TaskStatus;
  progress_percent: number;
  is_overdue: boolean;
  notes: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SafetyRecord {
  id: number;
  record_type: SafetyRecordType;
  severity: SafetySeverity;
  record_date: string;
  location: string;
  description: string;
  responsible_person: string;
  corrective_actions: string;
  status: SafetyStatus;
  notes: string;
  attachments_count?: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SafetyAttachmentRecord {
  id: number;
  safety_record_id: number;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: number | null;
  uploaded_by_name?: string;
  uploaded_at: string;
}

export type GlobalSearchCategory =
  | 'all'
  | 'employees'
  | 'samples'
  | 'fields'
  | 'wells'
  | 'pvt_analyses'
  | 'correspondence'
  | 'reports_archive'
  | 'equipment'
  | 'inventory'
  | 'tasks'
  | 'daily_operations'
  | 'employee_documents';

export interface GlobalSearchResultItem {
  category: Exclude<GlobalSearchCategory, 'all'>;
  categoryLabel: string;
  recordId: number;
  title: string;
  subtitle: string;
  date: string;
  targetSection: string;
  targetSubTab?: string;
}

export interface GlobalSearchResponse {
  query: string;
  totalCount: number;
  results: GlobalSearchResultItem[];
  searchedCategories: Exclude<GlobalSearchCategory, 'all'>[];
}

export type ReportDatasetType =
  | 'employees'
  | 'leaves'
  | 'samples'
  | 'pvt_analyses'
  | 'equipment'
  | 'inventory'
  | 'correspondence'
  | 'reports_archive'
  | 'daily_operations'
  | 'tasks'
  | 'safety';

export interface ReportHeaderOverrides {
  companyName?: string;
  authorityName?: string;
  organizationName?: string;
  divisionName?: string;
  reportTitle?: string;
  reportSubtitle?: string;
  reportNumber?: string;
  preparedBy?: string;
  notes?: string;
}

export interface ReportGenerateInput {
  dataset: ReportDatasetType;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  orientation?: 'portrait' | 'landscape';
  header?: ReportHeaderOverrides;
}

export interface ReportHtmlPreviewResponse {
  title: string;
  reportNumber: string;
  rowCount: number;
  html: string;
  suggestedFilename: string;
  orientation: 'portrait' | 'landscape';
}

export interface ReportPdfResult {
  filename: string;
  mimeType: 'application/pdf';
  base64Data: string;
}

export interface ExcelExportResult {
  filename: string;
  mimeType: string;
  base64Data: string;
  rowCount: number;
}

export interface BackupHistoryRecord {
  id: number;
  filename: string;
  archive_path: string;
  backup_type: 'manual' | 'auto';
  size_bytes: number;
  db_sha256: string;
  manifest_sha256: string;
  files_count: number;
  status: 'completed' | 'failed' | 'verified' | 'restored';
  notes: string;
  created_by: number | null;
  created_by_name?: string;
  created_at: string;
  exists_on_disk?: boolean;
}

export interface BackupIntegrityResult {
  valid: boolean;
  archiveFilename: string;
  sqliteIntegrityCheck: string;
  appliedMigrationsCount: number;
  manifestCreatedAt: string;
  filesChecked: number;
  dbSizeBytes: number;
  totalArchiveBytes: number;
  dbSha256Match: boolean;
  issues: string[];
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
