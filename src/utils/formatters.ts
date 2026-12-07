import type {
  AttendanceStatus,
  BulkImportEntityType,
  CorrespondencePriority,
  CorrespondenceStatus,
  CorrespondenceType,
  CourseStatus,
  CustodyStage,
  CylinderStatus,
  CylinderType,
  DensityUnit,
  DocExpiryState,
  EmployeeTransferType,
  EmploymentStatus,
  EquipmentAttachmentCategory,
  EquipmentOperationalStatus,
  FaultResolutionStatus,
  FaultSeverity,
  HazardClass,
  HolidayType,
  HydroTestState,
  InventoryTransactionType,
  LeaveStatus,
  LookupCategory,
  MaintenanceRecordType,
  OperationStatus,
  PressureUnit,
  PvtAnalysisType,
  QcState,
  ReportCategory,
  SafetyRecordType,
  SafetySeverity,
  SafetyStatus,
  TaskAssignedToType,
  TaskPriority,
  TaskStatus,
  TempUnit,
  VolumeUnit,
} from '../types/domain.ts';

export const DEFAULT_DIVISION_CREST =
  '/src/assets/images/pvt_division_crest_1796627273909.jpg';

export function formatIraqiDate(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatIraqiDateTime(
  isoString: string | null | undefined
): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().replace('T', ' ').slice(0, 16);
  }
}

export function formatIraqiTodayHeader(): string {
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export const LOOKUP_CATEGORY_LABELS: Record<LookupCategory, string> = {
  sample_types: 'أنواع العينات',
  reservoir_formations: 'التكوينات المكمنية',
  field_names: 'أسماء الحقول',
  sample_statuses: 'حالات العينات',
  document_types: 'أنواع الوثائق العامة',
  leave_types: 'أنواع الإجازات',
  employee_doc_types: 'أنواع وثائق الموظفين',
  inventory_categories: 'تصنيفات المخزون',
  departments: 'الأقسام والشعب',
  operation_types: 'أنواع العمليات اليومية',
};

export const EMPLOYMENT_STATUS_LABELS: Record<EmploymentStatus, string> = {
  active: 'على رأس العمل',
  on_leave: 'في إجازة',
  seconded: 'منسب / إعارة',
  retired: 'متقاعد',
  terminated: 'منتهي الخدمة',
};

export const EMP_TRANSFER_TYPE_LABELS: Record<EmployeeTransferType, string> = {
  transfer: 'نقل بين الأقسام',
  promotion: 'ترفيع / علاوة',
  status_change: 'تغيير حالة وظيفية',
  assignment: 'تكليف بمهام',
};

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: 'حاضر',
  absent: 'غائب',
  late: 'متأخر',
  excused: 'إجازة / عذر رسمي',
  official_mission: 'واجب رسمي / إيفاد',
};

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  approved: 'موافق عليها',
  pending: 'قيد المراجعة',
  rejected: 'مرفوضة',
  cancelled: 'ملغاة',
};

export const COURSE_STATUS_LABELS: Record<CourseStatus, string> = {
  completed: 'منجزة بشهادة',
  in_progress: 'قيد التنفيذ',
  scheduled: 'مجدولة',
};

export const HOLIDAY_TYPE_LABELS: Record<HolidayType, string> = {
  national: 'عطلة وطنية',
  religious: 'مناسبة دينية',
  sectoral: 'عطلة قطاع النفط',
  local: 'عطلة محلية / إدارية',
};

export const DOC_EXPIRY_LABELS: Record<DocExpiryState, string> = {
  valid: 'سارية المفعول',
  expiring_soon: 'تنتهي قريباً',
  expired: 'منتهية الصلاحية',
  no_expiry: 'بدون تاريخ انتهاء',
};

export const EQUIP_STATUS_LABELS: Record<EquipmentOperationalStatus, string> = {
  operational: 'يعمل وبكفاءة',
  maintenance: 'تحت الصيانة',
  calibration_due: 'بحاجة للمعايرة',
  out_of_service: 'خارج الخدمة / عاطل',
  retired: 'مستبعد / مشطوب',
};

export const MAINT_TYPE_LABELS: Record<MaintenanceRecordType, string> = {
  periodic_maintenance: 'صيانة دورية وقائية',
  emergency_maintenance: 'صيانة طارئة / إصلاح',
  calibration: 'معايرة فنية (Calibration)',
};

export const FAULT_SEVERITY_LABELS: Record<FaultSeverity, string> = {
  low: 'بسيط',
  medium: 'متوسط',
  high: 'عالي',
  critical: 'حرج (يوقف التشغيل)',
};

export const FAULT_STATUS_LABELS: Record<FaultResolutionStatus, string> = {
  open: 'مفتوح',
  investigating: 'قيد الفحص',
  resolved: 'تم الإصلاح',
};

export const EQUIP_ATTACH_CATEGORY_LABELS: Record<EquipmentAttachmentCategory, string> = {
  manual: 'دليل التشغيل والصيانة',
  certificate: 'شهادة معايرة / فحص',
  inspection: 'تقرير فحص فني',
  other: 'مرفق عام',
};

export const HAZARD_CLASS_LABELS: Record<HazardClass, string> = {
  flammable: 'قابل للاشتعال',
  toxic: 'مادة سامة',
  high_pressure: 'تحت ضغط عالٍ',
  corrosive: 'مادة حارقة / آكلة',
};

export const INVENTORY_TX_TYPE_LABELS: Record<InventoryTransactionType, string> = {
  stock_in: 'إدخال مخزني (+)',
  stock_out: 'صرف مخزني (-)',
  return: 'إرجاع للمخزن (+)',
};

export const BULK_IMPORT_ENTITY_LABELS: Record<BulkImportEntityType, string> = {
  employees: 'بيانات الموظفين',
  fields_wells: 'الحقول والآبار النفطية',
  equipment: 'الأجهزة المختبرية',
  inventory: 'المخزون والمستلزمات الكيميائية',
};

export const CYLINDER_TYPE_LABELS: Record<CylinderType, string> = {
  bottom_hole: 'أسطوانة قاع بئر (Bottom Hole)',
  shipping: 'أسطوانة شحن (Shipping Bottle)',
  separator: 'أسطوانة فاصل (Separator)',
  general: 'أسطوانة مختبر عامة',
};

export const CYLINDER_STATUS_LABELS: Record<CylinderStatus, string> = {
  available: 'جاهزة ومتاحة',
  in_use: 'قيد الاستخدام',
  maintenance: 'تحت الصيانة / المعايرة',
  retired: 'خارجة عن الخدمة',
};

export const HYDRO_STATE_LABELS: Record<HydroTestState, string> = {
  valid: 'فحص ساري المفعول',
  expiring_soon: 'ينتهي قريباً',
  expired: 'منتهي الصلاحية',
};

export const CUSTODY_STAGE_LABELS: Record<CustodyStage, string> = {
  received: 'استلام العينة',
  moved_to_lab: 'نقل إلى المختبر',
  transferred: 'مناقلة بين المسؤولين',
  returned_to_field: 'إعادة إلى الحقل',
  disposed: 'تصريف / إتلاف نظامي',
};

export const QC_STATE_LABELS: Record<QcState, string> = {
  pending: 'بانتظار الفحص',
  passed: 'صالح ومطابق',
  failed: 'مرفوض / غير مطابق',
};

export const PVT_TYPE_LABELS: Record<PvtAnalysisType, string> = {
  CME: 'CME · التمدد بثبوت الكتلة',
  DLE: 'DLE · التحرر التفاضلي',
  CCE: 'CCE · التمدد بثبوت التركيب',
  CVD: 'CVD · الاستنزاف بثبوت الحجم',
  CMD: 'CMD · الاستنزاف بثبوت الكتلة',
};

export const CORR_TYPE_LABELS: Record<CorrespondenceType, string> = {
  incoming: 'واردة',
  outgoing: 'صادرة',
  internal_memo: 'مذكرة داخلية',
  official_letter: 'كتاب رسمي',
};

export const CORR_PRIORITY_LABELS: Record<CorrespondencePriority, string> = {
  normal: 'عادية',
  urgent: 'عاجلة',
  confidential: 'سرية',
};

export const CORR_STATUS_LABELS: Record<CorrespondenceStatus, string> = {
  open: 'مفتوحة',
  in_progress: 'قيد المتابعة',
  pending_reply: 'بانتظار الرد',
  closed: 'مغلقة / منجزة',
};

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  comprehensive: 'تقرير متكامل',
  special: 'تقرير خاص',
};

export const OPERATION_STATUS_LABELS: Record<OperationStatus, string> = {
  completed: 'منجزة',
  in_progress: 'قيد التنفيذ',
  pending: 'مؤجلة / بانتظار التنفيذ',
  cancelled: 'ملغاة',
};

export const TASK_ASSIGNED_TO_LABELS: Record<TaskAssignedToType, string> = {
  employee: 'موظف محدد',
  group: 'فريق / شعبة',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'منخفضة',
  medium: 'متوسطة',
  high: 'عالية',
  urgent: 'عاجلة',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'قيد الانتظار',
  in_progress: 'قيد التنفيذ',
  completed: 'مكتملة',
  cancelled: 'ملغاة',
};

export const SAFETY_TYPE_LABELS: Record<SafetyRecordType, string> = {
  incident: 'حادثة / بلاغ سلامة',
  inspection: 'فحص وتفتيش سلامة',
  procedure: 'إجراء وقائي / تعليمات',
  drill: 'تمرين ومناورة سلامة',
};

export const SAFETY_SEVERITY_LABELS: Record<SafetySeverity, string> = {
  low: 'منخفضة',
  medium: 'متوسطة',
  high: 'عالية',
  critical: 'حرجة',
};

export const SAFETY_STATUS_LABELS: Record<SafetyStatus, string> = {
  open: 'مفتوحة',
  in_progress: 'قيد المعالجة',
  closed: 'مغلقة',
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  FIRST_RUN_SETUP: 'التهيئة الأولية للنظام',
  LOGIN_SUCCESS: 'تسجيل دخول ناجح',
  LOGIN_FAILED: 'محاولة دخول فاشلة',
  LOGOUT: 'تسجيل خروج',
  SESSION_LOCKED: 'قفل الجلسة',
  SESSION_UNLOCKED: 'فتح قفل الجلسة',
  UNLOCK_FAILED: 'فشل فتح قفل الجلسة',
  ADMIN_RESET_TRIGGERED: 'إعادة تهيئة إدارية',
  USER_CREATED: 'إنشاء حساب مستخدم',
  USER_UPDATED: 'تحديث بيانات مستخدم',
  USER_SOFT_DELETED: 'نقل مستخدم لسلة المحذوفات',
  USER_PERMISSIONS_UPDATED: 'تخصيص صلاحيات مستخدم',
  ROLE_PERMISSIONS_UPDATED: 'تعديل صلاحيات دور',
  LOOKUP_CREATED: 'إضافة عنصر قائمة مرجعية',
  LOOKUP_UPDATED: 'تعديل عنصر قائمة مرجعية',
  LOOKUP_SOFT_DELETED: 'نقل عنصر مرجعي لسلة المحذوفات',
  RECYCLE_RESTORED: 'استعادة من سلة المحذوفات',
  RECYCLE_PURGED: 'حذف نهائي من النظام',
  SETTINGS_UPDATED: 'تحديث إعدادات النظام',
  LOGO_UPDATED: 'تحديث الشعار الرسمي',
  LOGO_RESET: 'استعادة الشعار الافتراضي',
  FIELD_CREATED: 'تسجيل حقل نفطي/غازي',
  FIELD_UPDATED: 'تحديث بيانات حقل',
  FIELD_SOFT_DELETED: 'نقل حقل لسلة المحذوفات',
  WELL_CREATED: 'تسجيل بئر جديد',
  WELL_UPDATED: 'تحديث بيانات بئر',
  WELL_SOFT_DELETED: 'نقل بئر لسلة المحذوفات',
  CYLINDER_CREATED: 'تسجيل أسطوانة فحص',
  CYLINDER_UPDATED: 'تحديث بيانات أسطوانة',
  CYLINDER_SOFT_DELETED: 'نقل أسطوانة لسلة المحذوفات',
  SAMPLE_CREATED: 'تسجيل عينة نفطية/غازية',
  SAMPLE_UPDATED: 'تحديث بيانات عينة',
  SAMPLE_SOFT_DELETED: 'نقل عينة لسلة المحذوفات',
  SAMPLE_CUSTODY_ADDED: 'توثيق حركة سلسلة حيازة',
  SAMPLE_QC_UPDATED: 'تحديث فحص صلاحية العينة (QC)',
  SAMPLE_QR_TOGGLED: 'تغيير حالة رمز QR للعينة',
  PVT_CREATED: 'تسجيل تحليل PVT مخبري',
  PVT_UPDATED: 'تحديث نتائج تحليل PVT',
  PVT_SOFT_DELETED: 'نقل تحليل PVT لسلة المحذوفات',
  ATTACHMENT_UPLOADED: 'رفع مرفق مخبري',
  ATTACHMENT_DELETED: 'حذف مرفق مخبري',
  EMPLOYEE_CREATED: 'إضافة ملف موظف',
  EMPLOYEE_UPDATED: 'تحديث بيانات موظف',
  EMPLOYEE_SOFT_DELETED: 'نقل موظف لسلة المحذوفات',
  EMPLOYEE_TRANSFER_RECORDED: 'توثيق حركة إدارية لموظف',
  ATTENDANCE_RECORDED: 'تثبيت حضور/غياب موظف',
  EMPLOYEE_LEAVE_RECORDED: 'تسجيل إجازة موظف',
  EMPLOYEE_LEAVE_STATUS_UPDATED: 'تحديث حالة إجازة',
  EMPLOYEE_COURSE_RECORDED: 'توثيق دورة تدريبية',
  HOLIDAY_CREATED: 'إضافة عطلة رسمية',
  HOLIDAY_SOFT_DELETED: 'نقل عطلة لسلة المحذوفات',
  EMPLOYEE_FILE_PERMS_UPDATED: 'تعديل صلاحيات الملف الرقمي ثنائية الأبعاد',
  DOC_REQUIREMENT_UPDATED: 'تحديث إلزامية نوع وثيقة',
  EMP_DOC_UPLOADED: 'رفع وثيقة للملف الرقمي',
  EMP_DOC_UPDATED: 'تحديث بيانات وثيقة موظف',
  EMP_DOC_DOWNLOADED: 'تنزيل وثيقة من الملف الرقمي',
  EMP_DOC_PRINTED: 'طباعة وثيقة من الملف الرقمي',
  EMP_DOC_SOFT_DELETED: 'نقل وثيقة موظف لسلة المحذوفات',
  EQUIPMENT_CREATED: 'تسجيل جهاز مختبري',
  EQUIPMENT_UPDATED: 'تحديث بيانات جهاز مختبري',
  EQUIPMENT_SOFT_DELETED: 'نقل جهاز لسلة المحذوفات',
  EQUIPMENT_MAINTENANCE_RECORDED: 'توثيق صيانة أو معايرة جهاز',
  EQUIPMENT_TRANSFER_RECORDED: 'نقل موقع جهاز مختبري',
  EQUIPMENT_FAULT_LOGGED: 'تسجيل عطل جهاز',
  EQUIPMENT_FAULT_UPDATED: 'تحديث حالة عطل جهاز',
  EQUIPMENT_SPARE_PART_ADDED: 'إضافة قطعة غيار لجهاز',
  EQUIPMENT_ATTACHMENT_UPLOADED: 'رفع شهادة/مرفق لجهاز',
  EQUIPMENT_ATTACHMENT_DELETED: 'حذف مرفق جهاز',
  INVENTORY_ITEM_CREATED: 'إضافة صنف مخزني',
  INVENTORY_ITEM_UPDATED: 'تحديث صنف مخزني',
  INVENTORY_ITEM_SOFT_DELETED: 'نقل صنف مخزني لسلة المحذوفات',
  INVENTORY_TX_RECORDED: 'تثبيت حركة مخزنية',
  INVENTORY_SDS_UPLOADED: 'رفع صحيفة سلامة (SDS)',
  BULK_IMPORT_EXECUTED: 'تنفيذ استيراد جماعي من Excel',
  CORRESPONDENCE_CREATED: 'تسجيل مراسلة رسمية',
  CORRESPONDENCE_UPDATED: 'تحديث بيانات مراسلة',
  CORRESPONDENCE_SOFT_DELETED: 'نقل مراسلة لسلة المحذوفات',
  CORRESPONDENCE_LOG_ADDED: 'إضافة إجراء متابعة لمراسلة',
  CORRESPONDENCE_ATTACHMENT_UPLOADED: 'إرفاق/مسح وثيقة لمراسلة',
  CORRESPONDENCE_ATTACHMENT_DELETED: 'حذف مرفق مراسلة',
  ARCHIVE_REPORT_CREATED: 'أرشفة تقرير جديد',
  ARCHIVE_REPORT_UPDATED: 'تحديث بيانات تقرير مؤرشف',
  ARCHIVE_REPORT_SOFT_DELETED: 'نقل تقرير مؤرشف لسلة المحذوفات',
  ARCHIVE_REPORT_ATTACHMENT_UPLOADED: 'رفع ملف تقرير للأرشيف',
  ARCHIVE_REPORT_ATTACHMENT_DELETED: 'حذف مرفق تقرير مؤرشف',
  DAILY_OPERATION_CREATED: 'تسجيل عملية يومية',
  DAILY_OPERATION_UPDATED: 'تحديث سجل عملية يومية',
  DAILY_OPERATION_SOFT_DELETED: 'نقل عملية يومية لسلة المحذوفات',
  DAILY_OPERATION_ATTACHMENT_UPLOADED: 'رفع مرفق عملية يومية',
  DAILY_OPERATION_ATTACHMENT_DELETED: 'حذف مرفق عملية يومية',
  MEETING_CREATED: 'توثيق اجتماع ومحضر',
  MEETING_UPDATED: 'تحديث بيانات اجتماع',
  MEETING_SOFT_DELETED: 'نقل اجتماع لسلة المحذوفات',
  MEETING_ATTACHMENT_UPLOADED: 'رفع مرفق اجتماع',
  MEETING_ATTACHMENT_DELETED: 'حذف مرفق اجتماع',
  TASK_CREATED: 'إسناد مهمة جديدة',
  TASK_UPDATED: 'تحديث حالة/تقدم مهمة',
  TASK_SOFT_DELETED: 'نقل مهمة لسلة المحذوفات',
  SAFETY_RECORD_CREATED: 'تسجيل سجل سلامة مهنية',
  SAFETY_RECORD_UPDATED: 'تحديث سجل سلامة مهنية',
  SAFETY_RECORD_SOFT_DELETED: 'نقل سجل سلامة لسلة المحذوفات',
  SAFETY_ATTACHMENT_UPLOADED: 'رفع مرفق سجل سلامة',
  SAFETY_ATTACHMENT_DELETED: 'حذف مرفق سجل سلامة',
  REPORT_EXPORTED: 'تصدير تقرير رسمي (PDF)',
  EXCEL_EXPORTED: 'تصدير جدول بيانات (Excel)',
  BACKUP_CREATED: 'إنشاء نسخة احتياطية يدوية',
  AUTO_BACKUP_CREATED: 'إنشاء نسخة احتياطية مجدولة تلقائياً',
  BACKUP_VERIFIED: 'فحص سلامة نسخة احتياطية',
  BACKUP_RESTORED: 'استعادة النظام من نسخة احتياطية',
};

export function translateAuditAction(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export const TARGET_TYPE_LABELS: Record<string, string> = {
  system: 'النظام',
  session: 'الجلسة',
  user: 'مستخدم',
  role: 'دور وظيفي',
  lookup_value: 'قائمة مرجعية',
  system_settings: 'الإعدادات',
  field: 'حقل',
  well: 'بئر',
  cylinder: 'أسطوانة فحص',
  sample: 'عينة',
  pvt_analysis: 'تحليل PVT',
  employee: 'موظف',
  employee_leave: 'إجازة موظف',
  employee_course: 'دورة تدريبية',
  official_holiday: 'عطلة رسمية',
  employee_document: 'وثيقة ملف رقمي',
  employee_doc_requirement: 'متطلب وثيقة إلزامي',
  equipment: 'جهاز مختبري',
  equipment_fault: 'عطل جهاز',
  inventory_item: 'صنف مخزني',
  employees: 'استيراد الموظفين',
  fields_wells: 'استيراد الحقول والآبار',
  inventory: 'استيراد المخزون',
  correspondence: 'المراسلات الرسمية',
  archive_report: 'أرشيف التقارير',
  daily_operation: 'العمليات اليومية',
  meeting: 'الاجتماعات',
  task: 'المهام',
  safety_record: 'سجلات السلامة',
  report_export: 'التقارير والتصدير',
  backup_history: 'النسخ الاحتياطي',
};

export function translateTargetType(targetType: string): string {
  return TARGET_TYPE_LABELS[targetType] ?? targetType;
}

const PSI_PER_BAR = 14.503773773;
const CC_PER_BBL = 158987.294928;

export function formatConvertedMeasurement(
  value: number | null | undefined,
  unit: PressureUnit | TempUnit | VolumeUnit | DensityUnit,
  targetUnit?: PressureUnit | TempUnit | VolumeUnit | DensityUnit,
  digits = 2
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  let out = value;
  const dest = targetUnit ?? unit;
  if (unit !== dest) {
    if (unit === 'psi' && dest === 'bar') out = value / PSI_PER_BAR;
    else if (unit === 'bar' && dest === 'psi') out = value * PSI_PER_BAR;
    else if (unit === 'F' && dest === 'C') out = ((value - 32) * 5) / 9;
    else if (unit === 'C' && dest === 'F') out = (value * 9) / 5 + 32;
    else if (unit === 'cc' && dest === 'bbl') out = value / CC_PER_BBL;
    else if (unit === 'bbl' && dest === 'cc') out = value * CC_PER_BBL;
    else if (unit === 'g/cc' && dest === 'kg/m3') out = value * 1000;
    else if (unit === 'kg/m3' && dest === 'g/cc') out = value / 1000;
  }
  const rounded = Number.isInteger(out) ? String(out) : out.toFixed(digits);
  const unitLabel = dest === 'F' || dest === 'C' ? `°${dest}` : dest;
  return `${rounded} ${unitLabel}`;
}

export function formatBytesSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function readFileAsBase64(file: File): Promise<{
  filename: string;
  mimeType: string;
  base64: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64,
      });
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف المختار.'));
    reader.readAsDataURL(file);
  });
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export function downloadBase64File(
  filename: string,
  mimeType: string,
  base64: string
): void {
  const blob = base64ToBlob(base64, mimeType);
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

