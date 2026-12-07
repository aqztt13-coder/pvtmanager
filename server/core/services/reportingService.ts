import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import type { SqliteDb } from '../db/connection.ts';
import type { DataPaths } from '../paths.ts';
import {
  AppServiceError,
  type ExcelExportResult,
  type PermissionCode,
  type ReportDatasetType,
  type ReportGenerateInput,
  type ReportHtmlPreviewResponse,
} from '../types.ts';
import { recordAuditLog } from './auditService.ts';
import { assertPermission } from './rbacService.ts';
import { getPublicBranding } from './settingsService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATASET_REQUIRED_PERMISSION: Record<ReportDatasetType, PermissionCode> = {
  employees: 'employees.view',
  leaves: 'employees.view',
  samples: 'samples.view',
  pvt_analyses: 'pvt.view',
  equipment: 'equipment.view',
  inventory: 'inventory.view',
  correspondence: 'correspondence.view',
  reports_archive: 'reports_archive.view',
  daily_operations: 'operations.view',
  tasks: 'meetings_tasks.view',
  safety: 'safety.view',
};

const DATASET_TITLES_AR: Record<ReportDatasetType, string> = {
  employees: 'التقرير الرسمي لملاكات الموظفين والشؤون الإدارية',
  leaves: 'التقرير الرسمي لسجل إجازات الموظفين',
  samples: 'التقرير الرسمي لسجل العينات النفطية والغازية',
  pvt_analyses: 'التقرير الفني لتحاليل الموائع المكمنية (PVT)',
  equipment: 'التقرير الرسمي للأجهزة المختبرية وحالة الصيانة والمعايرة',
  inventory: 'التقرير الرسمي لجرد المخزون والمواد الكيميائية',
  correspondence: 'التقرير الرسمي لسجل المراسلات والكتب الرسمية',
  reports_archive: 'التقرير الرسمي لفهرس أرشيف التقارير الفنية',
  daily_operations: 'التقرير الرسمي لسجل العمليات اليومية المختبرية',
  tasks: 'التقرير الرسمي لمتابعة المهام والتكليفات',
  safety: 'التقرير الرسمي لإحصائيات السلامة المختبرية (HSE)',
};

let cachedFontFaceCss: string | null = null;

function resolveNodeModuleFile(relativeFile: string): string | null {
  const resourcesPath =
    (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath ||
    process.cwd();
  const candidates = [
    path.resolve(process.cwd(), 'node_modules', relativeFile),
    path.resolve(__dirname, '..', '..', '..', 'node_modules', relativeFile),
    path.resolve(__dirname, '..', '..', '..', '..', 'node_modules', relativeFile),
    path.resolve(resourcesPath, 'app.asar', 'node_modules', relativeFile),
    path.resolve(resourcesPath, 'node_modules', relativeFile),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function getEmbeddedArabicFontCss(): string {
  if (cachedFontFaceCss !== null) {
    return cachedFontFaceCss;
  }

  const fontSpecs: Array<{
    family: string;
    weight: number;
    file: string;
  }> = [
    {
      family: 'Cairo',
      weight: 400,
      file: '@fontsource/cairo/files/cairo-arabic-400-normal.woff2',
    },
    {
      family: 'Cairo',
      weight: 600,
      file: '@fontsource/cairo/files/cairo-arabic-600-normal.woff2',
    },
    {
      family: 'Cairo',
      weight: 700,
      file: '@fontsource/cairo/files/cairo-arabic-700-normal.woff2',
    },
    {
      family: 'Cairo',
      weight: 400,
      file: '@fontsource/cairo/files/cairo-latin-400-normal.woff2',
    },
    {
      family: 'Cairo',
      weight: 700,
      file: '@fontsource/cairo/files/cairo-latin-700-normal.woff2',
    },
    {
      family: 'IBM Plex Mono',
      weight: 400,
      file: '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2',
    },
  ];

  const rules: string[] = [];
  for (const spec of fontSpecs) {
    const resolved = resolveNodeModuleFile(spec.file);
    if (!resolved) continue;
    try {
      const b64 = fs.readFileSync(resolved).toString('base64');
      rules.push(`
@font-face {
  font-family: '${spec.family}';
  font-style: normal;
  font-weight: ${spec.weight};
  font-display: swap;
  src: url('data:font/woff2;base64,${b64}') format('woff2');
}`);
    } catch {
      // Skip unreadable font
    }
  }

  cachedFontFaceCss = rules.join('\n');
  return cachedFontFaceCss;
}

function escapeHtml(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeLike(val: string): string {
  return `%${val.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

function sanitizeExcelCell(val: unknown): string | number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  const s = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function formatIraqiDateStamp(date = new Date()): string {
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

function buildReportNumber(dataset: ReportDatasetType): string {
  const code = dataset.slice(0, 3).toUpperCase();
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const seq = String(Math.floor(100 + Math.random() * 900));
  return `PVT-${code}-${stamp}-${seq}`;
}

interface DatasetQueryResult {
  columns: Array<{ header: string; width: number; numeric?: boolean }>;
  rows: Array<Array<string | number>>;
  summaryFacts: Array<{ label: string; value: string }>;
}

function queryReportDataset(
  db: SqliteDb,
  dataset: ReportDatasetType,
  searchRaw?: string,
  dateFromRaw?: string,
  dateToRaw?: string
): DatasetQueryResult {
  const search = (searchRaw ?? '').trim();
  const dateFrom = (dateFromRaw ?? '').trim();
  const dateTo = (dateToRaw ?? '').trim();

  if (dataset === 'employees') {
    const where: string[] = ['deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(employee_code LIKE ? ESCAPE '\\' OR full_name LIKE ? ESCAPE '\\' OR department LIKE ? ESCAPE '\\' OR job_title LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p, p);
    }
    if (dateFrom) {
      where.push(`substr(COALESCE(NULLIF(hire_date, ''), created_at), 1, 10) >= ?`);
      bind.push(dateFrom);
    }
    if (dateTo) {
      where.push(`substr(COALESCE(NULLIF(hire_date, ''), created_at), 1, 10) <= ?`);
      bind.push(dateTo);
    }
    const rows = db
      .prepare(
        `SELECT employee_code, full_name, job_title, department, specialty, hire_date, employment_status, annual_leave_balance FROM employees WHERE ${where.join(' AND ')} ORDER BY full_name ASC`
      )
      .all(...bind) as Array<{
      employee_code: string;
      full_name: string;
      job_title: string;
      department: string;
      specialty: string;
      hire_date: string;
      employment_status: string;
      annual_leave_balance: number;
    }>;

    const statusMap: Record<string, string> = {
      active: 'في الخدمة',
      on_leave: 'في إجازة',
      seconded: 'منسب',
      retired: 'متقاعد',
      terminated: 'منفك',
    };
    const activeCount = rows.filter((r) => r.employment_status === 'active').length;

    return {
      columns: [
        { header: 'الرقم الوظيفي', width: 16 },
        { header: 'الاسم الرباعي', width: 28 },
        { header: 'العنوان الوظيفي', width: 22 },
        { header: 'القسم / الشعبة', width: 22 },
        { header: 'التخصص', width: 18 },
        { header: 'تاريخ التعيين', width: 14 },
        { header: 'الحالة الوظيفية', width: 14 },
        { header: 'رصيد السنوية', width: 13, numeric: true },
      ],
      rows: rows.map((r) => [
        r.employee_code,
        r.full_name,
        r.job_title || '—',
        r.department || '—',
        r.specialty || '—',
        r.hire_date || '—',
        statusMap[r.employment_status] ?? r.employment_status,
        r.annual_leave_balance ?? 0,
      ]),
      summaryFacts: [
        { label: 'إجمالي الموظفين', value: String(rows.length) },
        { label: 'في الخدمة الفعلي', value: String(activeCount) },
      ],
    };
  }

  if (dataset === 'leaves') {
    const where: string[] = ['e.deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(e.full_name LIKE ? ESCAPE '\\' OR e.employee_code LIKE ? ESCAPE '\\' OR el.leave_type_label LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p);
    }
    if (dateFrom) {
      where.push(`substr(el.start_date, 1, 10) >= ?`);
      bind.push(dateFrom);
    }
    if (dateTo) {
      where.push(`substr(el.start_date, 1, 10) <= ?`);
      bind.push(dateTo);
    }
    const rows = db
      .prepare(
        `
        SELECT e.employee_code, e.full_name, el.leave_type_label, el.start_date, el.end_date, el.duration_days, el.status, el.approved_by_name
        FROM employee_leaves el
        JOIN employees e ON e.id = el.employee_id
        WHERE ${where.join(' AND ')}
        ORDER BY el.start_date DESC
      `
      )
      .all(...bind) as Array<{
      employee_code: string;
      full_name: string;
      leave_type_label: string;
      start_date: string;
      end_date: string;
      duration_days: number;
      status: string;
      approved_by_name: string;
    }>;

    const statusMap: Record<string, string> = {
      approved: 'معتمدة',
      pending: 'قيد الاعتماد',
      rejected: 'مرفوضة',
      cancelled: 'ملغاة',
    };

    return {
      columns: [
        { header: 'الرقم الوظيفي', width: 15 },
        { header: 'اسم الموظف', width: 26 },
        { header: 'نوع الإجازة', width: 18 },
        { header: 'من تاريخ', width: 14 },
        { header: 'إلى تاريخ', width: 14 },
        { header: 'المدة (يوم)', width: 12, numeric: true },
        { header: 'الحالة', width: 14 },
        { header: 'جهة الموافقة', width: 20 },
      ],
      rows: rows.map((r) => [
        r.employee_code,
        r.full_name,
        r.leave_type_label,
        r.start_date,
        r.end_date,
        r.duration_days,
        statusMap[r.status] ?? r.status,
        r.approved_by_name || '—',
      ]),
      summaryFacts: [
        { label: 'إجمالي الإجازات', value: String(rows.length) },
        {
          label: 'قيد الاعتماد',
          value: String(rows.filter((r) => r.status === 'pending').length),
        },
      ],
    };
  }

  if (dataset === 'samples') {
    const where: string[] = ['s.deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(s.sample_number LIKE ? ESCAPE '\\' OR s.sample_type_label LIKE ? ESCAPE '\\' OR COALESCE(f.name,'') LIKE ? ESCAPE '\\' OR COALESCE(w.well_name,'') LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p, p);
    }
    if (dateFrom) {
      where.push(`substr(COALESCE(NULLIF(s.sampling_date, ''), s.created_at), 1, 10) >= ?`);
      bind.push(dateFrom);
    }
    if (dateTo) {
      where.push(`substr(COALESCE(NULLIF(s.sampling_date, ''), s.created_at), 1, 10) <= ?`);
      bind.push(dateTo);
    }
    const rows = db
      .prepare(
        `
        SELECT s.sample_number, s.sample_type_label, f.name AS field_name, w.well_name, s.formation,
               s.sampling_date, s.sample_pressure, s.sample_pressure_unit, s.cylinder_number, s.qc_status, s.status_code
        FROM samples s
        LEFT JOIN fields f ON f.id = s.field_id
        LEFT JOIN wells w ON w.id = s.well_id
        WHERE ${where.join(' AND ')}
        ORDER BY s.id DESC
      `
      )
      .all(...bind) as Array<{
      sample_number: string;
      sample_type_label: string;
      field_name: string | null;
      well_name: string | null;
      formation: string;
      sampling_date: string;
      sample_pressure: number | null;
      sample_pressure_unit: string;
      cylinder_number: string;
      qc_status: string;
      status_code: string;
    }>;

    const qcMap: Record<string, string> = {
      passed: 'صالحة (Passed)',
      failed: 'مرفوضة (Failed)',
      pending: 'قيد الفحص',
    };

    return {
      columns: [
        { header: 'رقم العينة', width: 16 },
        { header: 'نوع العينة', width: 20 },
        { header: 'الحقل', width: 18 },
        { header: 'البئر', width: 16 },
        { header: 'التكوين', width: 16 },
        { header: 'تاريخ السحب', width: 14 },
        { header: 'الضغط', width: 14 },
        { header: 'رقم الأسطوانة', width: 16 },
        { header: 'فحص الصلاحية', width: 16 },
      ],
      rows: rows.map((r) => [
        r.sample_number,
        r.sample_type_label,
        r.field_name || '—',
        r.well_name || '—',
        r.formation || '—',
        r.sampling_date || '—',
        r.sample_pressure !== null ? `${r.sample_pressure} ${r.sample_pressure_unit}` : '—',
        r.cylinder_number || '—',
        qcMap[r.qc_status] ?? r.qc_status,
      ]),
      summaryFacts: [
        { label: 'إجمالي العينات', value: String(rows.length) },
        {
          label: 'اجتازت QC',
          value: String(rows.filter((r) => r.qc_status === 'passed').length),
        },
      ],
    };
  }

  if (dataset === 'pvt_analyses') {
    const where: string[] = ['p.deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(p.analysis_number LIKE ? ESCAPE '\\' OR p.analysis_type LIKE ? ESCAPE '\\' OR COALESCE(s.sample_number,'') LIKE ? ESCAPE '\\' OR p.tester_name LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p, p);
    }
    if (dateFrom) {
      where.push(`substr(p.test_date, 1, 10) >= ?`);
      bind.push(dateFrom);
    }
    if (dateTo) {
      where.push(`substr(p.test_date, 1, 10) <= ?`);
      bind.push(dateTo);
    }
    const rows = db
      .prepare(
        `
        SELECT p.analysis_number, p.analysis_type, s.sample_number, w.well_name, p.test_date,
               p.reservoir_temperature, p.reservoir_temperature_unit,
               p.saturation_pressure, p.saturation_pressure_unit,
               p.api_gravity, p.tester_name
        FROM pvt_analyses p
        LEFT JOIN samples s ON s.id = p.sample_id
        LEFT JOIN wells w ON w.id = p.well_id
        WHERE ${where.join(' AND ')}
        ORDER BY p.test_date DESC, p.id DESC
      `
      )
      .all(...bind) as Array<{
      analysis_number: string;
      analysis_type: string;
      sample_number: string | null;
      well_name: string | null;
      test_date: string;
      reservoir_temperature: number | null;
      reservoir_temperature_unit: string;
      saturation_pressure: number | null;
      saturation_pressure_unit: string;
      api_gravity: number | null;
      tester_name: string;
    }>;

    return {
      columns: [
        { header: 'رقم التحليل', width: 16 },
        { header: 'نوع الفحص', width: 12 },
        { header: 'رقم العينة', width: 16 },
        { header: 'البئر', width: 16 },
        { header: 'تاريخ الفحص', width: 14 },
        { header: 'حرارة المكمن', width: 14 },
        { header: 'ضغط التشبع (Pb)', width: 16 },
        { header: 'API', width: 10, numeric: true },
        { header: 'المهندس الفاحص', width: 20 },
      ],
      rows: rows.map((r) => [
        r.analysis_number,
        r.analysis_type,
        r.sample_number || '—',
        r.well_name || '—',
        r.test_date,
        r.reservoir_temperature !== null
          ? `${r.reservoir_temperature} °${r.reservoir_temperature_unit}`
          : '—',
        r.saturation_pressure !== null
          ? `${r.saturation_pressure} ${r.saturation_pressure_unit}`
          : '—',
        r.api_gravity !== null ? r.api_gravity : '—',
        r.tester_name || '—',
      ]),
      summaryFacts: [{ label: 'إجمالي التحاليل', value: String(rows.length) }],
    };
  }

  if (dataset === 'equipment') {
    const where: string[] = ['deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(asset_id LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR manufacturer LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p, p);
    }
    const rows = db
      .prepare(
        `SELECT asset_id, name, manufacturer, model, serial_number, location, operational_status, next_maintenance_date, next_calibration_date, responsible_name FROM equipment WHERE ${where.join(' AND ')} ORDER BY asset_id ASC`
      )
      .all(...bind) as Array<{
      asset_id: string;
      name: string;
      manufacturer: string;
      model: string;
      serial_number: string;
      location: string;
      operational_status: string;
      next_maintenance_date: string | null;
      next_calibration_date: string | null;
      responsible_name: string;
    }>;

    const statusMap: Record<string, string> = {
      operational: 'يعمل',
      maintenance: 'تحت الصيانة',
      calibration_due: 'مستحق المعايرة',
      out_of_service: 'خارج الخدمة',
      retired: 'مشطوب',
    };

    return {
      columns: [
        { header: 'الرمز المختبري', width: 15 },
        { header: 'اسم الجهاز', width: 26 },
        { header: 'الشركة / الموديل', width: 22 },
        { header: 'الرقم التسلسلي', width: 16 },
        { header: 'الموقع', width: 18 },
        { header: 'الحالة التشغيلية', width: 16 },
        { header: 'الصيانة القادمة', width: 14 },
        { header: 'المعايرة القادمة', width: 14 },
      ],
      rows: rows.map((r) => [
        r.asset_id,
        r.name,
        [r.manufacturer, r.model].filter(Boolean).join(' / ') || '—',
        r.serial_number || '—',
        r.location || '—',
        statusMap[r.operational_status] ?? r.operational_status,
        r.next_maintenance_date || '—',
        r.next_calibration_date || '—',
      ]),
      summaryFacts: [
        { label: 'إجمالي الأجهزة', value: String(rows.length) },
        {
          label: 'تعمل بكفاءة',
          value: String(rows.filter((r) => r.operational_status === 'operational').length),
        },
      ],
    };
  }

  if (dataset === 'inventory') {
    const where: string[] = ['deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(item_code LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR category_label LIKE ? ESCAPE '\\' OR storage_location LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p, p);
    }
    const rows = db
      .prepare(
        `SELECT item_code, name, category_label, current_quantity, unit_of_measure, min_stock_threshold, storage_location, expiry_date, is_chemical FROM inventory_items WHERE ${where.join(' AND ')} ORDER BY name ASC`
      )
      .all(...bind) as Array<{
      item_code: string;
      name: string;
      category_label: string;
      current_quantity: number;
      unit_of_measure: string;
      min_stock_threshold: number;
      storage_location: string;
      expiry_date: string | null;
      is_chemical: number;
    }>;

    return {
      columns: [
        { header: 'رمز المادة', width: 15 },
        { header: 'اسم الصنف', width: 26 },
        { header: 'التصنيف', width: 18 },
        { header: 'الكمية الحالية', width: 13, numeric: true },
        { header: 'الوحدة', width: 12 },
        { header: 'الحد الأدنى', width: 12, numeric: true },
        { header: 'موقع الخزن', width: 18 },
        { header: 'تاريخ النفاذ', width: 14 },
      ],
      rows: rows.map((r) => [
        r.item_code,
        r.name,
        r.category_label,
        r.current_quantity,
        r.unit_of_measure,
        r.min_stock_threshold,
        r.storage_location || '—',
        r.expiry_date || '—',
      ]),
      summaryFacts: [
        { label: 'إجمالي الأصناف', value: String(rows.length) },
        {
          label: 'دون الحد الأدنى',
          value: String(
            rows.filter((r) => r.current_quantity <= r.min_stock_threshold).length
          ),
        },
      ],
    };
  }

  if (dataset === 'correspondence') {
    const where: string[] = ['deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(reference_number LIKE ? ESCAPE '\\' OR subject LIKE ? ESCAPE '\\' OR sender LIKE ? ESCAPE '\\' OR receiver LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p, p);
    }
    if (dateFrom) {
      where.push(`substr(corr_date, 1, 10) >= ?`);
      bind.push(dateFrom);
    }
    if (dateTo) {
      where.push(`substr(corr_date, 1, 10) <= ?`);
      bind.push(dateTo);
    }
    const rows = db
      .prepare(
        `SELECT reference_number, corr_date, corr_type, subject, sender, receiver, priority, follow_up_status, due_date FROM correspondence WHERE ${where.join(' AND ')} ORDER BY corr_date DESC, id DESC`
      )
      .all(...bind) as Array<{
      reference_number: string;
      corr_date: string;
      corr_type: string;
      subject: string;
      sender: string;
      receiver: string;
      priority: string;
      follow_up_status: string;
      due_date: string | null;
    }>;

    const typeMap: Record<string, string> = {
      incoming: 'واردة',
      outgoing: 'صادرة',
      internal_memo: 'مذكرة داخلية',
      official_letter: 'كتاب رسمي',
    };
    const statusMap: Record<string, string> = {
      open: 'مفتوحة',
      in_progress: 'قيد المتابعة',
      pending_reply: 'بانتظار الرد',
      closed: 'مغلقة',
    };

    return {
      columns: [
        { header: 'العدد / المرجع', width: 16 },
        { header: 'التاريخ', width: 13 },
        { header: 'النوع', width: 14 },
        { header: 'الموضوع', width: 32 },
        { header: 'الجهة المرسلة', width: 20 },
        { header: 'الجهة المستلمة', width: 20 },
        { header: 'حالة المتابعة', width: 14 },
        { header: 'الاستحقاق', width: 13 },
      ],
      rows: rows.map((r) => [
        r.reference_number,
        r.corr_date,
        typeMap[r.corr_type] ?? r.corr_type,
        r.subject,
        r.sender,
        r.receiver,
        statusMap[r.follow_up_status] ?? r.follow_up_status,
        r.due_date || '—',
      ]),
      summaryFacts: [
        { label: 'إجمالي المراسلات', value: String(rows.length) },
        {
          label: 'مفتوحة / قيد المتابعة',
          value: String(rows.filter((r) => r.follow_up_status !== 'closed').length),
        },
      ],
    };
  }

  if (dataset === 'reports_archive') {
    const where: string[] = ['deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(reference_number LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' OR author LIKE ? ESCAPE '\\' OR keywords LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p, p);
    }
    if (dateFrom) {
      where.push(`substr(report_date, 1, 10) >= ?`);
      bind.push(dateFrom);
    }
    if (dateTo) {
      where.push(`substr(report_date, 1, 10) <= ?`);
      bind.push(dateTo);
    }
    const rows = db
      .prepare(
        `SELECT reference_number, title, report_category, report_date, entity_section, author, keywords FROM reports_archive WHERE ${where.join(' AND ')} ORDER BY report_date DESC, id DESC`
      )
      .all(...bind) as Array<{
      reference_number: string;
      title: string;
      report_category: string;
      report_date: string;
      entity_section: string;
      author: string;
      keywords: string;
    }>;

    return {
      columns: [
        { header: 'الرقم المرجعي', width: 16 },
        { header: 'عنوان التقرير', width: 30 },
        { header: 'التصنيف', width: 14 },
        { header: 'التاريخ', width: 13 },
        { header: 'القسم / الجهة', width: 20 },
        { header: 'المعد', width: 20 },
        { header: 'الكلمات المفتاحية', width: 22 },
      ],
      rows: rows.map((r) => [
        r.reference_number,
        r.title,
        r.report_category === 'comprehensive' ? 'تقرير متكامل' : 'تقرير خاص',
        r.report_date,
        r.entity_section || '—',
        r.author || '—',
        r.keywords || '—',
      ]),
      summaryFacts: [{ label: 'إجمالي التقارير المؤرشفة', value: String(rows.length) }],
    };
  }

  if (dataset === 'daily_operations') {
    const where: string[] = ['deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(operation_type_label LIKE ? ESCAPE '\\' OR work_description LIKE ? ESCAPE '\\' OR responsible_employee_name LIKE ? ESCAPE '\\' OR section LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p, p);
    }
    if (dateFrom) {
      where.push(`substr(operation_date, 1, 10) >= ?`);
      bind.push(dateFrom);
    }
    if (dateTo) {
      where.push(`substr(operation_date, 1, 10) <= ?`);
      bind.push(dateTo);
    }
    const rows = db
      .prepare(
        `SELECT operation_date, operation_type_label, work_description, responsible_employee_name, section, execution_time, status FROM daily_operations WHERE ${where.join(' AND ')} ORDER BY operation_date DESC, id DESC`
      )
      .all(...bind) as Array<{
      operation_date: string;
      operation_type_label: string;
      work_description: string;
      responsible_employee_name: string;
      section: string;
      execution_time: string;
      status: string;
    }>;

    const statusMap: Record<string, string> = {
      completed: 'منجزة',
      in_progress: 'قيد التنفيذ',
      pending: 'معلقة',
      cancelled: 'ملغاة',
    };

    return {
      columns: [
        { header: 'التاريخ', width: 13 },
        { header: 'نوع العملية', width: 20 },
        { header: 'وصف العمل المنجز', width: 38 },
        { header: 'الموظف المسؤول', width: 22 },
        { header: 'القسم', width: 16 },
        { header: 'الوقت', width: 10 },
        { header: 'الحالة', width: 12 },
      ],
      rows: rows.map((r) => [
        r.operation_date,
        r.operation_type_label,
        r.work_description,
        r.responsible_employee_name || '—',
        r.section || '—',
        r.execution_time || '—',
        statusMap[r.status] ?? r.status,
      ]),
      summaryFacts: [
        { label: 'إجمالي العمليات', value: String(rows.length) },
        {
          label: 'المنجزة',
          value: String(rows.filter((r) => r.status === 'completed').length),
        },
      ],
    };
  }

  if (dataset === 'tasks') {
    const where: string[] = ['t.deleted_at IS NULL'];
    const bind: Array<string> = [];
    if (search) {
      const p = escapeLike(search);
      where.push(
        `(t.title LIKE ? ESCAPE '\\' OR t.description LIKE ? ESCAPE '\\' OR t.assigned_group_name LIKE ? ESCAPE '\\' OR COALESCE(e.full_name,'') LIKE ? ESCAPE '\\')`
      );
      bind.push(p, p, p, p);
    }
    if (dateFrom) {
      where.push(`substr(t.due_date, 1, 10) >= ?`);
      bind.push(dateFrom);
    }
    if (dateTo) {
      where.push(`substr(t.due_date, 1, 10) <= ?`);
      bind.push(dateTo);
    }
    const rows = db
      .prepare(
        `
        SELECT t.title, t.assigned_to_type, e.full_name AS employee_name, t.assigned_group_name,
               t.priority, t.start_date, t.due_date, t.status, t.progress_percent
        FROM tasks t
        LEFT JOIN employees e ON e.id = t.assigned_employee_id
        WHERE ${where.join(' AND ')}
        ORDER BY t.due_date ASC
      `
      )
      .all(...bind) as Array<{
      title: string;
      assigned_to_type: string;
      employee_name: string | null;
      assigned_group_name: string;
      priority: string;
      start_date: string;
      due_date: string;
      status: string;
      progress_percent: number;
    }>;

    const prioMap: Record<string, string> = {
      low: 'منخفضة',
      medium: 'متوسطة',
      high: 'عالية',
      urgent: 'عاجلة',
    };
    const statusMap: Record<string, string> = {
      pending: 'قيد الانتظار',
      in_progress: 'قيد التنفيذ',
      completed: 'منجزة',
      cancelled: 'ملغاة',
    };

    return {
      columns: [
        { header: 'عنوان المهمة', width: 32 },
        { header: 'المكلف', width: 22 },
        { header: 'الأولوية', width: 12 },
        { header: 'تاريخ البدء', width: 13 },
        { header: 'تاريخ الاستحقاق', width: 14 },
        { header: 'الحالة', width: 14 },
        { header: 'الإنجاز %', width: 12, numeric: true },
      ],
      rows: rows.map((r) => [
        r.title,
        r.assigned_to_type === 'employee'
          ? r.employee_name || '—'
          : r.assigned_group_name || 'فريق عمل',
        prioMap[r.priority] ?? r.priority,
        r.start_date || '—',
        r.due_date,
        statusMap[r.status] ?? r.status,
        r.progress_percent,
      ]),
      summaryFacts: [
        { label: 'إجمالي المهام', value: String(rows.length) },
        {
          label: 'المنجزة',
          value: String(rows.filter((r) => r.status === 'completed').length),
        },
      ],
    };
  }

  // safety
  const where: string[] = ['deleted_at IS NULL'];
  const bind: Array<string> = [];
  if (search) {
    const p = escapeLike(search);
    where.push(
      `(description LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\' OR responsible_person LIKE ? ESCAPE '\\' OR corrective_actions LIKE ? ESCAPE '\\')`
    );
    bind.push(p, p, p, p);
  }
  if (dateFrom) {
    where.push(`substr(record_date, 1, 10) >= ?`);
    bind.push(dateFrom);
  }
  if (dateTo) {
    where.push(`substr(record_date, 1, 10) <= ?`);
    bind.push(dateTo);
  }
  const rows = db
    .prepare(
      `SELECT record_type, severity, record_date, location, description, responsible_person, corrective_actions, status FROM safety_records WHERE ${where.join(' AND ')} ORDER BY record_date DESC, id DESC`
    )
    .all(...bind) as Array<{
    record_type: string;
    severity: string;
    record_date: string;
    location: string;
    description: string;
    responsible_person: string;
    corrective_actions: string;
    status: string;
  }>;

  const typeMap: Record<string, string> = {
    incident: 'حادثة / بلاغ',
    inspection: 'جولة تفتيشية',
    procedure: 'إجراء سلامة',
    drill: 'تمرين إخلاء / طوارئ',
  };
  const sevMap: Record<string, string> = {
    low: 'منخفضة',
    medium: 'متوسطة',
    high: 'عالية',
    critical: 'حرجة',
  };
  const statusMap: Record<string, string> = {
    open: 'مفتوحة',
    in_progress: 'قيد المعالجة',
    closed: 'مغلقة',
  };

  return {
    columns: [
      { header: 'النوع', width: 16 },
      { header: 'الخطورة', width: 12 },
      { header: 'التاريخ', width: 13 },
      { header: 'الموقع', width: 18 },
      { header: 'الوصف', width: 32 },
      { header: 'الإجراءات التصحيحية', width: 28 },
      { header: 'المسؤول', width: 18 },
      { header: 'الحالة', width: 12 },
    ],
    rows: rows.map((r) => [
      typeMap[r.record_type] ?? r.record_type,
      sevMap[r.severity] ?? r.severity,
      r.record_date,
      r.location || '—',
      r.description,
      r.corrective_actions || '—',
      r.responsible_person || '—',
      statusMap[r.status] ?? r.status,
    ]),
    summaryFacts: [
      { label: 'إجمالي سجلات HSE', value: String(rows.length) },
      {
        label: 'مفتوحة',
        value: String(rows.filter((r) => r.status !== 'closed').length),
      },
    ],
  };
}

export function buildOfficialReportHtml(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: ReportGenerateInput
): ReportHtmlPreviewResponse {
  const ctx = assertPermission(db, token, 'reports_export.view');
  const requiredPerm = DATASET_REQUIRED_PERMISSION[input.dataset];
  if (!requiredPerm) {
    throw new AppServiceError('نوع التقرير المحدد غير مدعوم.', 400, 'INVALID_DATASET');
  }
  assertPermission(db, token, requiredPerm);

  const branding = getPublicBranding(db, paths);
  const companyName =
    input.header?.companyName?.trim() || branding.companyName;
  const authorityName =
    input.header?.authorityName?.trim() || branding.authorityName;
  const organizationName =
    input.header?.organizationName?.trim() || branding.organizationName;
  const divisionName =
    input.header?.divisionName?.trim() || branding.divisionName;
  const reportSubtitle =
    input.header?.reportSubtitle?.trim() || branding.reportHeaderSubtitle;
  const reportTitle =
    input.header?.reportTitle?.trim() || DATASET_TITLES_AR[input.dataset];
  const reportNumber =
    input.header?.reportNumber?.trim() || buildReportNumber(input.dataset);
  const preparedBy =
    input.header?.preparedBy?.trim() || ctx.user.full_name;
  const notes = (input.header?.notes ?? '').trim();
  const orientation: 'portrait' | 'landscape' =
    input.orientation === 'landscape' ? 'landscape' : 'portrait';

  const result = queryReportDataset(
    db,
    input.dataset,
    input.search,
    input.dateFrom,
    input.dateTo
  );

  const fontCss = getEmbeddedArabicFontCss();
  const logoHtml = branding.logoDataUrl
    ? `<img src="${branding.logoDataUrl}" alt="شعار المؤسسة" class="logo-img" />`
    : `<div class="logo-fallback">PVT</div>`;

  const headerCells = result.columns
    .map((c) => `<th>${escapeHtml(c.header)}</th>`)
    .join('');

  const bodyRows =
    result.rows.length > 0
      ? result.rows
          .map(
            (row, idx) =>
              `<tr>
                <td class="num-cell">${idx + 1}</td>
                ${row
                  .map((cell, ci) => {
                    const isNum = result.columns[ci]?.numeric;
                    return `<td class="${isNum ? 'num-cell' : ''}">${escapeHtml(cell)}</td>`;
                  })
                  .join('')}
              </tr>`
          )
          .join('\n')
      : `<tr><td colspan="${result.columns.length + 1}" class="empty-row">لا توجد سجلات مطابقة لمعايير التصفية المحددة.</td></tr>`;

  const dateStamp = formatIraqiDateStamp(new Date());
  const dateRangeText =
    input.dateFrom || input.dateTo
      ? `${input.dateFrom || '...'} ← ${input.dateTo || '...'}`
      : 'كافة الفترات';

  const summaryHtml = result.summaryFacts
    .map(
      (f) =>
        `<div class="fact-item"><span class="fact-label">${escapeHtml(f.label)}:</span> <strong class="fact-val">${escapeHtml(f.value)}</strong></div>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(reportTitle)}</title>
<style>
${fontCss}
@page {
  size: A4 ${orientation};
  margin: 14mm 12mm 16mm 12mm;
}
* {
  box-sizing: border-box;
}
body {
  font-family: 'Cairo', 'Tahoma', 'Arial', sans-serif;
  direction: rtl;
  color: #0f172a;
  background: #ffffff;
  margin: 0;
  padding: 0;
  font-size: 11px;
  line-height: 1.5;
}
.report-page {
  width: 100%;
  padding: 8px 4px;
}
.official-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 3px solid #0B1F3A;
  padding-bottom: 12px;
  margin-bottom: 12px;
}
.header-org {
  flex: 1;
}
.company-line {
  font-size: 14px;
  font-weight: 700;
  color: #0B1F3A;
  margin: 0 0 2px 0;
}
.authority-line {
  font-size: 12px;
  font-weight: 600;
  color: #1e3a5f;
  margin: 0 0 2px 0;
}
.division-line {
  font-size: 11px;
  color: #475569;
  margin: 0;
}
.header-logo {
  width: 68px;
  height: 68px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  overflow: hidden;
  background: #f8fafc;
  flex-shrink: 0;
}
.logo-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.logo-fallback {
  font-family: 'IBM Plex Mono', monospace;
  font-weight: 700;
  font-size: 18px;
  color: #0B1F3A;
  border-bottom: 3px solid #C89B3C;
}
.header-meta {
  text-align: left;
  min-width: 190px;
  font-size: 10.5px;
  color: #334155;
}
.meta-row {
  margin-bottom: 3px;
}
.mono {
  font-family: 'IBM Plex Mono', monospace;
  font-variant-numeric: tabular-nums;
  direction: ltr;
  display: inline-block;
}
.title-banner {
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-right: 4px solid #C89B3C;
  border-radius: 8px;
  padding: 10px 14px;
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.report-title {
  font-size: 15px;
  font-weight: 700;
  color: #0B1F3A;
  margin: 0 0 2px 0;
}
.report-subtitle {
  font-size: 11px;
  color: #475569;
  margin: 0;
}
.facts-row {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}
.fact-item {
  font-size: 11px;
  color: #334155;
}
.fact-val {
  color: #0B1F3A;
  font-variant-numeric: tabular-nums;
}
table.data-table {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 14px;
}
table.data-table thead th {
  background: #0B1F3A;
  color: #ffffff;
  font-weight: 600;
  padding: 7px 6px;
  border: 1px solid #0B1F3A;
  text-align: right;
  font-size: 10.5px;
  white-space: nowrap;
}
table.data-table tbody td {
  padding: 6px;
  border: 1px solid #cbd5e1;
  text-align: right;
  font-size: 10.5px;
  vertical-align: top;
}
table.data-table tbody tr:nth-child(even) {
  background: #f8fafc;
}
.num-cell {
  font-variant-numeric: tabular-nums;
  text-align: center !important;
  white-space: nowrap;
}
.empty-row {
  text-align: center !important;
  padding: 20px !important;
  color: #64748b;
}
.notes-box {
  border: 1px dashed #94a3b8;
  border-radius: 6px;
  padding: 8px 12px;
  margin-bottom: 16px;
  background: #fffbeb;
  font-size: 10.5px;
}
.signatures {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  margin-top: 22px;
  padding-top: 12px;
  border-top: 1px solid #cbd5e1;
  page-break-inside: avoid;
}
.sig-box {
  text-align: center;
  font-size: 10.5px;
  color: #334155;
}
.sig-line {
  margin-top: 28px;
  border-top: 1px dashed #64748b;
  padding-top: 4px;
}
.footer-stamp {
  margin-top: 12px;
  font-size: 9.5px;
  color: #64748b;
  display: flex;
  justify-content: space-between;
}
</style>
</head>
<body>
  <div class="report-page">
    <header class="official-header">
      <div class="header-logo">${logoHtml}</div>
      <div class="header-org">
        <p class="company-line">${escapeHtml(companyName)}</p>
        <p class="authority-line">${escapeHtml(authorityName)} — ${escapeHtml(organizationName)}</p>
        <p class="division-line">${escapeHtml(divisionName)}</p>
      </div>
      <div class="header-meta">
        <div class="meta-row"><strong>رقم التقرير:</strong> <span class="mono">${escapeHtml(reportNumber)}</span></div>
        <div class="meta-row"><strong>تاريخ الإصدار:</strong> ${escapeHtml(dateStamp)}</div>
        <div class="meta-row"><strong>النطاق الزمني:</strong> ${escapeHtml(dateRangeText)}</div>
        <div class="meta-row"><strong>منظم التقرير:</strong> ${escapeHtml(preparedBy)}</div>
      </div>
    </header>

    <section class="title-banner">
      <div>
        <h1 class="report-title">${escapeHtml(reportTitle)}</h1>
        <p class="report-subtitle">${escapeHtml(reportSubtitle)}</p>
      </div>
      <div class="facts-row">${summaryHtml}</div>
    </section>

    <table class="data-table">
      <thead>
        <tr>
          <th style="width:36px;text-align:center">#</th>
          ${headerCells}
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
      </tbody>
    </table>

    ${notes ? `<div class="notes-box"><strong>ملاحظات رسمية:</strong> ${escapeHtml(notes)}</div>` : ''}

    <footer class="signatures">
      <div class="sig-box">
        <div>منظم التقرير</div>
        <div class="sig-line">${escapeHtml(preparedBy)}</div>
      </div>
      <div class="sig-box">
        <div>تدقيق الجودة المختبرية</div>
        <div class="sig-line">التوقيع والختم</div>
      </div>
      <div class="sig-box">
        <div>مصادقة مدير الشعبة</div>
        <div class="sig-line">الاعتماد الرسمي</div>
      </div>
    </footer>

    <div class="footer-stamp">
      <span>نظام الإدارة المتكامل لشعبة الموائع المكمنية (PVT)</span>
      <span>النسخة الرسمية المطبوعة · ${escapeHtml(reportNumber)}</span>
    </div>
  </div>
</body>
</html>`;

  const stamp = new Date().toISOString().slice(0, 10);
  return {
    title: reportTitle,
    reportNumber,
    rowCount: result.rows.length,
    html,
    suggestedFilename: `PVT-${input.dataset}-${stamp}.pdf`,
    orientation,
  };
}

export function recordPdfExportAudit(
  db: SqliteDb,
  token: string | undefined,
  dataset: ReportDatasetType,
  reportNumber: string,
  rowCount: number
): void {
  const ctx = assertPermission(db, token, 'reports_export.export');
  recordAuditLog(db, {
    userId: ctx.user.id,
    usernameSnapshot: ctx.user.username,
    action: 'REPORT_EXPORTED',
    targetType: 'report_export',
    targetId: reportNumber,
    details: { dataset, format: 'pdf', rowCount },
  });
}

export async function exportModuleExcel(
  db: SqliteDb,
  paths: DataPaths,
  token: string | undefined,
  input: ReportGenerateInput
): Promise<ExcelExportResult> {
  const ctx = assertPermission(db, token, 'reports_export.export');
  const requiredPerm = DATASET_REQUIRED_PERMISSION[input.dataset];
  if (!requiredPerm) {
    throw new AppServiceError('نوع البيانات المطلوب غير مدعوم.', 400, 'INVALID_DATASET');
  }
  assertPermission(db, token, requiredPerm);

  const branding = getPublicBranding(db, paths);
  const reportTitle =
    input.header?.reportTitle?.trim() || DATASET_TITLES_AR[input.dataset];
  const companyName =
    input.header?.companyName?.trim() || branding.companyName;
  const authorityName =
    input.header?.authorityName?.trim() || branding.authorityName;
  const divisionName =
    input.header?.divisionName?.trim() || branding.divisionName;

  const data = queryReportDataset(
    db,
    input.dataset,
    input.search,
    input.dateFrom,
    input.dateTo
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = ctx.user.full_name;
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('التقرير الرسمي', {
    views: [{ rightToLeft: true }],
  });

  const totalCols = data.columns.length + 1;
  sheet.mergeCells(1, 1, 1, totalCols);
  sheet.getCell(1, 1).value = `${companyName} — ${authorityName}`;
  sheet.getCell(1, 1).font = { name: 'Cairo', size: 12, bold: true, color: { argb: 'FF0B1F3A' } };
  sheet.getCell(1, 1).alignment = { horizontal: 'center', vertical: 'middle' };

  sheet.mergeCells(2, 1, 2, totalCols);
  sheet.getCell(2, 1).value = `${reportTitle} (${divisionName})`;
  sheet.getCell(2, 1).font = { name: 'Cairo', size: 11, bold: true, color: { argb: 'FF1E3A5F' } };
  sheet.getCell(2, 1).alignment = { horizontal: 'center', vertical: 'middle' };

  sheet.mergeCells(3, 1, 3, totalCols);
  sheet.getCell(3, 1).value = `تاريخ الإصدار: ${formatIraqiDateStamp()} | منظم التقرير: ${ctx.user.full_name}`;
  sheet.getCell(3, 1).font = { name: 'Cairo', size: 9, color: { argb: 'FF475569' } };
  sheet.getCell(3, 1).alignment = { horizontal: 'center', vertical: 'middle' };

  const headerRow = sheet.getRow(5);
  headerRow.values = ['#', ...data.columns.map((c) => c.header)];
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0B1F3A' },
    };
    cell.font = { name: 'Cairo', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0B1F3A' } },
      bottom: { style: 'thin', color: { argb: 'FFC89B3C' } },
      left: { style: 'thin', color: { argb: 'FF1E3A5F' } },
      right: { style: 'thin', color: { argb: 'FF1E3A5F' } },
    };
  });

  data.rows.forEach((rowVals, idx) => {
    const r = sheet.getRow(6 + idx);
    r.values = [idx + 1, ...rowVals.map(sanitizeExcelCell)];
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Cairo', size: 10, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        horizontal: colNum === 1 || data.columns[colNum - 2]?.numeric ? 'center' : 'right',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
      if (idx % 2 === 1) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      }
    });
  });

  sheet.getColumn(1).width = 7;
  data.columns.forEach((col, i) => {
    sheet.getColumn(i + 2).width = col.width;
  });

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `PVT-${input.dataset}-${stamp}.xlsx`;

  recordAuditLog(db, {
    userId: ctx.user.id,
    usernameSnapshot: ctx.user.username,
    action: 'EXCEL_EXPORTED',
    targetType: 'report_export',
    targetId: filename,
    details: { dataset: input.dataset, rowCount: data.rows.length },
  });

  return {
    filename,
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    base64Data: buffer.toString('base64'),
    rowCount: data.rows.length,
  };
}
