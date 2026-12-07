import {
  Eye,
  FileSpreadsheet,
  FileText,
  Printer,
  Save,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  BootStatus,
  PermissionCode,
  ReportDatasetType,
  ReportGenerateInput,
  ReportHtmlPreviewResponse,
  SystemSettingsPayload,
} from '../../types/domain.ts';
import { downloadBase64File } from '../../utils/formatters.ts';
import { PdfPreviewModal } from '../common/PdfPreviewModal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface ReportingCenterViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  onSettingsUpdated: () => Promise<void>;
}

interface DatasetOption {
  id: ReportDatasetType;
  label: string;
  description: string;
  requiredPermission: PermissionCode;
  defaultOrientation: 'portrait' | 'landscape';
}

const DATASET_OPTIONS: DatasetOption[] = [
  {
    id: 'employees',
    label: 'سجل الموظفين والكوادر',
    description: 'قائمة الموظفين، الأرقام الوظيفية، العناوين، الأقسام وتواريخ التعيين.',
    requiredPermission: 'employees.view',
    defaultOrientation: 'landscape',
  },
  {
    id: 'leaves',
    label: 'سجل الإجازات الإدارية',
    description: 'طلبات الإجازات، التواريخ، المدة، وحالات الموافقة.',
    requiredPermission: 'employees.view',
    defaultOrientation: 'portrait',
  },
  {
    id: 'samples',
    label: 'سجل العينات النفطية والغازية',
    description: 'أرقام العينات، الحقول والآبار، الضغوط، الحجم، وحالة فحص الصلاحية (QC).',
    requiredPermission: 'samples.view',
    defaultOrientation: 'landscape',
  },
  {
    id: 'pvt_analyses',
    label: 'تحاليل الموائع المكمنية (PVT)',
    description: 'تحاليل CME/DLE/CCE/CVD/CMD وضغوط التشبع ودرجة API.',
    requiredPermission: 'pvt.view',
    defaultOrientation: 'landscape',
  },
  {
    id: 'equipment',
    label: 'الأجهزة المختبرية والصيانة والمعايرة',
    description: 'أرقام الأصول، المواقع، الحالة التشغيلية، ومواعيد الصيانة والمعايرة.',
    requiredPermission: 'equipment.view',
    defaultOrientation: 'landscape',
  },
  {
    id: 'inventory',
    label: 'المخزون والمواد الكيميائية',
    description: 'الأرصدة المخزنية، الحدود الدنيا للخزن، وتواريخ النفاذ.',
    requiredPermission: 'inventory.view',
    defaultOrientation: 'landscape',
  },
  {
    id: 'correspondence',
    label: 'المراسلات الرسمية',
    description: 'المراسلات الواردة والصادرة والمذكرات، جهات الإرسال، وحالة المتابعة.',
    requiredPermission: 'correspondence.view',
    defaultOrientation: 'landscape',
  },
  {
    id: 'reports_archive',
    label: 'أرشيف التقارير الفنية',
    description: 'التقارير المتكاملة والخاصة المؤرشفة، المعدين، والكلمات المفتاحية.',
    requiredPermission: 'reports_archive.view',
    defaultOrientation: 'portrait',
  },
  {
    id: 'daily_operations',
    label: 'سجل العمليات اليومية',
    description: 'الأنشطة اليومية، المسؤولين، أوقات التنفيذ، وحالة الإنجاز.',
    requiredPermission: 'operations.view',
    defaultOrientation: 'landscape',
  },
  {
    id: 'tasks',
    label: 'المهام والتكليفات',
    description: 'المهام المسندة للكوادر أو الشعب، الأولوية، نسب الإنجاز ومواعيد الاستحقاق.',
    requiredPermission: 'meetings_tasks.view',
    defaultOrientation: 'portrait',
  },
  {
    id: 'safety',
    label: 'سجلات السلامة المهنية (HSE)',
    description: 'الحوادث، الفحوصات، الإجراءات الوقائية ومستوى الخطورة.',
    requiredPermission: 'safety.view',
    defaultOrientation: 'landscape',
  },
];

export function ReportingCenterView({
  session,
  bootStatus,
  onSettingsUpdated,
}: ReportingCenterViewProps) {
  const { showToast } = useToast();

  const availableDatasets = useMemo(
    () =>
      DATASET_OPTIONS.filter((opt) =>
        session.permissions.includes(opt.requiredPermission)
      ),
    [session.permissions]
  );

  const canExport = session.permissions.includes('reports_export.export');
  const canViewSettings = session.permissions.includes('settings.view');
  const canManageSettings =
    canViewSettings && session.permissions.includes('settings.manage');

  const [dataset, setDataset] = useState<ReportDatasetType>(
    () => availableDatasets[0]?.id ?? 'samples'
  );
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(
    () => availableDatasets[0]?.defaultOrientation ?? 'landscape'
  );

  // Official Header Overrides
  const [loadedSettings, setLoadedSettings] =
    useState<SystemSettingsPayload | null>(null);
  const [companyName, setCompanyName] = useState(bootStatus.companyName || '');
  const [authorityName, setAuthorityName] = useState(
    bootStatus.authorityName || ''
  );
  const [organizationName, setOrganizationName] = useState(
    bootStatus.organizationName || ''
  );
  const [divisionName, setDivisionName] = useState(bootStatus.divisionName || '');
  const [reportTitle, setReportTitle] = useState('');
  const [reportSubtitle, setReportSubtitle] = useState(
    bootStatus.reportHeaderSubtitle || ''
  );
  const [reportNumber, setReportNumber] = useState('');
  const [preparedBy, setPreparedBy] = useState(session.user.full_name);
  const [notes, setNotes] = useState('');

  // Preview & Export states
  const [generatingPreview, setGeneratingPreview] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewData, setPreviewData] =
    useState<ReportHtmlPreviewResponse | null>(null);
  const [lastInput, setLastInput] = useState<ReportGenerateInput | null>(null);

  useEffect(() => {
    if (!canViewSettings) return;
    let cancelled = false;
    void pvtApi
      .getSettings()
      .then((s) => {
        if (cancelled) return;
        setLoadedSettings(s);
        setCompanyName(s.company_name);
        setAuthorityName(s.authority_name);
        setOrganizationName(s.organization_name);
        setDivisionName(s.division_name);
        setReportSubtitle(s.report_header_subtitle);
      })
      .catch(() => {
        // Keep bootStatus defaults
      });
    return () => {
      cancelled = true;
    };
  }, [canViewSettings]);

  function handleDatasetChange(next: ReportDatasetType) {
    setDataset(next);
    const found = availableDatasets.find((d) => d.id === next);
    if (found) {
      setOrientation(found.defaultOrientation);
    }
  }

  function buildInput(): ReportGenerateInput {
    return {
      dataset,
      search: search.trim() || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      orientation,
      header: {
        companyName: companyName.trim() || undefined,
        authorityName: authorityName.trim() || undefined,
        organizationName: organizationName.trim() || undefined,
        divisionName: divisionName.trim() || undefined,
        reportTitle: reportTitle.trim() || undefined,
        reportSubtitle: reportSubtitle.trim() || undefined,
        reportNumber: reportNumber.trim() || undefined,
        preparedBy: preparedBy.trim() || undefined,
        notes: notes.trim() || undefined,
      },
    };
  }

  async function handlePreviewReport() {
    if (availableDatasets.length === 0) return;
    setGeneratingPreview(true);
    const input = buildInput();
    try {
      const res = await pvtApi.previewOfficialReport(input);
      setLastInput(input);
      setPreviewData(res);
      setPreviewOpen(true);
    } catch (err) {
      showToast(
        'error',
        'تعذر توليد معاينة التقرير',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setGeneratingPreview(false);
    }
  }

  async function handleExportExcel() {
    if (availableDatasets.length === 0) return;
    setExportingExcel(true);
    const input = buildInput();
    try {
      const res = await pvtApi.exportModuleExcel(input);
      downloadBase64File(res.filename, res.mimeType, res.base64Data);
      showToast(
        'success',
        `تم تصدير ملف Excel بنجاح (${res.rowCount} سجل)`
      );
    } catch (err) {
      showToast(
        'error',
        'تعذر تصدير ملف Excel',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setExportingExcel(false);
    }
  }

  async function handleSaveDefaultHeader() {
    if (!canManageSettings || !loadedSettings) return;
    setSavingDefaults(true);
    try {
      const updated = await pvtApi.updateSettings({
        company_name: companyName,
        authority_name: authorityName,
        organization_name: organizationName,
        division_name: divisionName,
        report_header_subtitle: reportSubtitle,
        auto_lock_minutes: loadedSettings.auto_lock_minutes,
        data_dir: loadedSettings.data_dir,
        lan_server_enabled: loadedSettings.lan_server_enabled,
        lan_server_port: loadedSettings.lan_server_port,
        lan_shared_folder_url: loadedSettings.lan_shared_folder_url,
        hydro_alert_days: loadedSettings.hydro_alert_days,
        backup_auto_enabled: loadedSettings.backup_auto_enabled,
        backup_interval_hours: loadedSettings.backup_interval_hours,
        backup_target_dir: loadedSettings.backup_target_dir,
        backup_retention_count: loadedSettings.backup_retention_count,
      });
      setLoadedSettings(updated);
      await onSettingsUpdated();
      showToast('success', 'تم حفظ الترويسة الرسمية كإعداد افتراضي للتقارير');
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ الترويسة الافتراضية',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingDefaults(false);
    }
  }

  const activeDatasetMeta = availableDatasets.find((d) => d.id === dataset);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A] dark:text-white">
              مركز التقارير الرسمية والطباعة والتصدير الموحد
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              إصدار تقارير عربية رسمية بصيغة A4 (PDF) مع معاينة إلزامية قبل الطباعة، وتصدير جداول Excel (.xlsx) بالخطوط المضمنة دون اتصال.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={generatingPreview || availableDatasets.length === 0}
              onClick={() => void handlePreviewReport()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E] whitespace-nowrap"
            >
              <Eye className="h-4 w-4" />
              <span>
                {generatingPreview
                  ? 'جاري التوليد...'
                  : 'معاينة وطباعة التقرير (PDF)'}
              </span>
            </button>

            {canExport ? (
              <button
                type="button"
                disabled={exportingExcel || availableDatasets.length === 0}
                onClick={() => void handleExportExcel()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {exportingExcel ? 'جاري التصدير...' : 'تصدير Excel (.xlsx)'}
                </span>
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {availableDatasets.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          لا تتوفر وحدات تشغيلية مصرح لك بعرضها لإصدار التقارير ضمن صلاحيات حسابك الحالي.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Dataset & Filters Card */}
          <section className="lg:col-span-5 space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <FileText className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
              <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                نطاق البيانات والتصفية
              </h3>
            </div>

            <div>
              <label
                htmlFor="report-dataset-select"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                الوحدة / مصدر البيانات
              </label>
              <select
                id="report-dataset-select"
                value={dataset}
                onChange={(e) =>
                  handleDatasetChange(e.target.value as ReportDatasetType)
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {availableDatasets.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {activeDatasetMeta ? (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {activeDatasetMeta.description}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="report-search-filter"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                تصفية نصية (بحث اختياري)
              </label>
              <input
                id="report-search-filter"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="رقم، اسم، موقع، موضوع..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="report-date-from"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  من تاريخ
                </label>
                <input
                  id="report-date-from"
                  type="date"
                  dir="ltr"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="report-date-to"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  إلى تاريخ
                </label>
                <input
                  id="report-date-to"
                  type="date"
                  dir="ltr"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="report-orientation"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                اتجاه صفحة الطباعة (A4)
              </label>
              <select
                id="report-orientation"
                value={orientation}
                onChange={(e) =>
                  setOrientation(e.target.value as 'portrait' | 'landscape')
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="landscape">أفقي (Landscape) — مناسب للجداول الواسعة</option>
                <option value="portrait">عمودي (Portrait)</option>
              </select>
            </div>
          </section>

          {/* Official Header Customization Card */}
          <section className="lg:col-span-7 space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  تخصيص الترويسة الرسمية للتقرير الصادر
                </h3>
              </div>
              {canManageSettings && loadedSettings ? (
                <button
                  type="button"
                  disabled={savingDefaults}
                  onClick={() => void handleSaveDefaultHeader()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>
                    {savingDefaults ? 'جاري الحفظ...' : 'حفظ الترويسة كافتراضي'}
                  </span>
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="rpt-company-name"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  اسم الشركة / الوزارة
                </label>
                <input
                  id="rpt-company-name"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="rpt-authority-name"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  اسم الهيئة / الإدارة العامة
                </label>
                <input
                  id="rpt-authority-name"
                  type="text"
                  value={authorityName}
                  onChange={(e) => setAuthorityName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="rpt-org-name"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  اسم القسم / التشكيل
                </label>
                <input
                  id="rpt-org-name"
                  type="text"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="rpt-div-name"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  اسم الشعبة
                </label>
                <input
                  id="rpt-div-name"
                  type="text"
                  value={divisionName}
                  onChange={(e) => setDivisionName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="rpt-title"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  عنوان التقرير (اختياري)
                </label>
                <input
                  id="rpt-title"
                  type="text"
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  placeholder={activeDatasetMeta?.label ?? 'عنوان مخصص للتقرير'}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="rpt-subtitle"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  العنوان الفرعي للتقرير
                </label>
                <input
                  id="rpt-subtitle"
                  type="text"
                  value={reportSubtitle}
                  onChange={(e) => setReportSubtitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="rpt-number"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  الرقم المرجعي للتقرير (اختياري — يُولّد تلقائياً عند الترك)
                </label>
                <input
                  id="rpt-number"
                  type="text"
                  dir="ltr"
                  value={reportNumber}
                  onChange={(e) => setReportNumber(e.target.value)}
                  placeholder="PVT-RPT-..."
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-xs font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="rpt-prepared-by"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  اسم معد التقرير
                </label>
                <input
                  id="rpt-prepared-by"
                  type="text"
                  value={preparedBy}
                  onChange={(e) => setPreparedBy(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="rpt-notes"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                ملاحظات التقرير (تظهر أعلى الجدول في النسخة المطبوعة)
              </label>
              <textarea
                id="rpt-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات إدارية أو فنية مرفقة بالتقرير..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </section>
        </div>
      )}

      <PdfPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        preview={previewData}
        reportInput={lastInput}
        canExport={canExport}
      />
    </div>
  );
}
