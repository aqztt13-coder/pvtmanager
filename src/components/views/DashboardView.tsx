import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarCheck2,
  ClipboardCheck,
  Cylinder,
  Database,
  FileArchive,
  FileSpreadsheet,
  FlaskConical,
  FolderOpen,
  HardDrive,
  HardDriveDownload,
  Mail,
  PackageCheck,
  Printer,
  ShieldAlert,
  ShieldCheck,
  TestTubes,
  Trash2,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type {
  AuthenticatedSession,
  BootStatus,
  DashboardNotification,
  DashboardSummary,
  LookupCategory,
} from '../../types/domain.ts';
import {
  CORR_STATUS_LABELS,
  CORR_TYPE_LABELS,
  DEFAULT_DIVISION_CREST,
  formatIraqiDate,
  formatIraqiDateTime,
  LOOKUP_CATEGORY_LABELS,
  OPERATION_STATUS_LABELS,
  translateAuditAction,
} from '../../utils/formatters.ts';
import type { NavSectionId } from '../layout/AppShell.tsx';

export interface DeepLinkTarget {
  section: NavSectionId;
  recordId?: number;
  subTab?: string;
}

interface DashboardViewProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  onNavigate: (section: NavSectionId) => void;
  onNavigateTarget: (target: DeepLinkTarget) => void;
  onNotificationsLoaded: (summary: DashboardSummary) => void;
}

function normalizeSection(raw: string | undefined): NavSectionId {
  if (!raw) return 'dashboard';
  if (raw === 'recycle_bin') return 'recycle';
  if (raw === 'pvt_analyses') return 'pvt';
  return raw as NavSectionId;
}

function HorizontalBarChart({
  title,
  items,
  barColor,
}: {
  title: string;
  items: Array<{ label: string; count: number }>;
  barColor: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.count));
  const total = items.reduce((acc, i) => acc + i.count, 0);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
          {title}
        </h3>
        <span className="text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
          الإجمالي: {total}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          لا توجد بيانات مسجلة لعرض المخطط حتى الآن.
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const pct = Math.max(4, Math.round((item.count / max) * 100));
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-semibold text-slate-700 dark:text-slate-300">
                    {item.label}
                  </span>
                  <span className="shrink-0 font-bold text-slate-900 tabular-nums dark:text-white">
                    {item.count}
                  </span>
                </div>
                <svg
                  className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                  viewBox="0 0 100 6"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <rect
                    x={100 - pct}
                    y={0}
                    width={pct}
                    height={6}
                    rx={3}
                    fill={barColor}
                  />
                </svg>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MonthlyActivitySvgChart({
  data,
  showSamples,
  showAnalyses,
  showOperations,
}: {
  data: Array<{
    month: string;
    samples: number;
    analyses: number;
    operations: number;
  }>;
  showSamples: boolean;
  showAnalyses: boolean;
  showOperations: boolean;
}) {
  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [
      showSamples ? d.samples : 0,
      showAnalyses ? d.analyses : 0,
      showOperations ? d.operations : 0,
    ])
  );

  const width = 560;
  const height = 180;
  const padLeft = 24;
  const padRight = 24;
  const padTop = 16;
  const padBottom = 28;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const groupW = innerW / Math.max(1, data.length);
  const barW = Math.min(14, (groupW - 14) / 3);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
          النشاط المخبري والتشغيلي خلال آخر 6 أشهر
        </h3>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          {showSamples ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#0B1F3A] dark:bg-[#60A5FA]" />
              العينات
            </span>
          ) : null}
          {showAnalyses ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#C89B3C]" />
              تحاليل PVT
            </span>
          ) : null}
          {showOperations ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#059669]" />
              العمليات اليومية
            </span>
          ) : null}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-44 text-slate-500 dark:text-slate-400"
        role="img"
        aria-label="مخطط النشاط الشهري"
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padTop + innerH * (1 - ratio);
          return (
            <line
              key={ratio}
              x1={padLeft}
              x2={width - padRight}
              y1={y}
              y2={y}
              stroke="currentColor"
              strokeOpacity={0.14}
              strokeDasharray="3 3"
            />
          );
        })}

        {data.map((d, idx) => {
          const cx = padLeft + idx * groupW + groupW / 2;
          const series: Array<{ val: number; color: string }> = [];
          if (showSamples) series.push({ val: d.samples, color: '#0B1F3A' });
          if (showAnalyses) series.push({ val: d.analyses, color: '#C89B3C' });
          if (showOperations) series.push({ val: d.operations, color: '#059669' });
          const totalGroupW = series.length * (barW + 3) - 3;
          const startX = cx - totalGroupW / 2;

          return (
            <g key={d.month}>
              {series.map((s, sIdx) => {
                const barH = Math.max(2, (s.val / maxVal) * innerH);
                const x = startX + sIdx * (barW + 3);
                const y = padTop + innerH - barH;
                return (
                  <rect
                    key={sIdx}
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={2}
                    fill={s.color}
                  >
                    <title>{`${d.month}: ${s.val}`}</title>
                  </rect>
                );
              })}
              <text
                x={cx}
                y={height - 8}
                textAnchor="middle"
                fontSize={10}
                fill="currentColor"
              >
                {d.month}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function DashboardView({
  session,
  bootStatus,
  onNavigate,
  onNavigateTarget,
  onNotificationsLoaded,
}: DashboardViewProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await pvtApi.getDashboardSummary();
      setSummary(data);
      onNotificationsLoaded(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل ملخص لوحة التحكم.'
      );
    } finally {
      setLoading(false);
    }
  }, [onNotificationsLoaded]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  if (loading && !summary) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-6 text-center dark:border-red-900/60 dark:bg-slate-900">
        <p className="text-sm font-semibold text-red-600 dark:text-red-400">
          {error}
        </p>
        <button
          type="button"
          onClick={() => void loadSummary()}
          className="mt-3 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (!summary) return null;

  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;
  const has = (p: AuthenticatedSession['permissions'][number]) =>
    session.permissions.includes(p);

  const canUsers = has('users.view');
  const canLookups = has('lookups.view');
  const canAudit = has('audit.view');
  const canRecycle = has('recycle_bin.view');
  const canFields = has('fields.view');
  const canSamples = has('samples.view');
  const canCylinders = has('cylinders.view');
  const canPvt = has('pvt.view');
  const canEmployees = has('employees.view');
  const canEquipment = has('equipment.view');
  const canInventory = has('inventory.view');
  const canBulkImport = has('bulk_import.execute');
  const canCorrespondence = has('correspondence.view');
  const canReportsArchive = has('reports_archive.view');
  const canOperations = has('operations.view');
  const canMeetingsTasks = has('meetings_tasks.view');
  const canSafety = has('safety.view');
  const canReporting = has('reports_export.view');
  const canBackup = has('backup.view');
  const canSettings = has('settings.view');
  const lookupCategoryCount = Object.keys(LOOKUP_CATEGORY_LABELS).length;

  function openNotification(note: DashboardNotification) {
    onNavigateTarget({
      section: normalizeSection(note.targetSection),
      recordId: note.targetRecordId,
      subTab: note.targetSubTab,
    });
  }

  // Permission-filtered KPI Cards
  const kpiCards: Array<{
    key: string;
    title: string;
    value: string | number;
    subtext: string;
    highlight?: 'danger' | 'warning';
    icon: typeof Users;
    actionLabel?: string;
    onAction?: () => void;
  }> = [];

  if (summary.employeesCount !== null && canEmployees) {
    kpiCards.push({
      key: 'employees',
      title: 'الموظفون والملف الرقمي',
      value: summary.employeesCount,
      subtext: `إجازات اليوم: ${summary.activeLeavesTodayCount ?? 0} · طلبات معلقة: ${summary.pendingLeavesCount ?? 0}`,
      highlight:
        (summary.expiredEmpDocsCount ?? 0) > 0 ||
        (summary.missingEmpDocsEmployeesCount ?? 0) > 0
          ? 'warning'
          : undefined,
      icon: UserCheck,
      actionLabel: 'إدارة الموظفين',
      onAction: () => onNavigate('employees'),
    });
  }

  if (summary.samplesCount !== null && canSamples) {
    kpiCards.push({
      key: 'samples',
      title: 'العينات النفطية والغازية',
      value: summary.samplesCount,
      subtext: `بانتظار فحص QC: ${summary.pendingQcSamplesCount ?? 0}`,
      highlight: (summary.pendingQcSamplesCount ?? 0) > 0 ? 'warning' : undefined,
      icon: TestTubes,
      actionLabel: 'إدارة العينات',
      onAction: () => onNavigate('samples'),
    });
  }

  if (summary.pvtAnalysesCount !== null && canPvt) {
    kpiCards.push({
      key: 'pvt',
      title: 'تحاليل الموائع المكمنية (PVT)',
      value: summary.pvtAnalysesCount,
      subtext: 'CME · DLE · CCE · CVD · CMD',
      icon: FlaskConical,
      actionLabel: 'سجل التحاليل',
      onAction: () => onNavigate('pvt'),
    });
  }

  if (summary.fieldsCount !== null && canFields) {
    kpiCards.push({
      key: 'fields',
      title: 'الحقول والآبار النفطية',
      value: `${summary.fieldsCount} / ${summary.wellsCount ?? 0}`,
      subtext: 'حقل · بئر مسجل',
      icon: Building2,
      actionLabel: 'فتح السجل',
      onAction: () => onNavigate('fields_wells'),
    });
  }

  if (summary.cylindersCount !== null && canCylinders) {
    kpiCards.push({
      key: 'cylinders',
      title: 'أسطوانات الفحص (Hydro-test)',
      value: summary.cylindersCount,
      subtext: `منتهية: ${summary.expiredCylindersCount ?? 0} · قريبة: ${summary.expiringSoonCylindersCount ?? 0}`,
      highlight:
        (summary.expiredCylindersCount ?? 0) > 0
          ? 'danger'
          : (summary.expiringSoonCylindersCount ?? 0) > 0
            ? 'warning'
            : undefined,
      icon: Cylinder,
      actionLabel: 'الأسطوانات',
      onAction: () => onNavigate('cylinders'),
    });
  }

  if (summary.equipmentCount !== null && canEquipment) {
    kpiCards.push({
      key: 'equipment',
      title: 'الأجهزة والصيانة والمعايرة',
      value: summary.equipmentCount,
      subtext: `تنبيهات الصيانة/الأعطال: ${summary.equipmentAlertsCount ?? 0}`,
      highlight: (summary.equipmentAlertsCount ?? 0) > 0 ? 'warning' : undefined,
      icon: Wrench,
      actionLabel: 'سجل الأجهزة',
      onAction: () => onNavigate('equipment'),
    });
  }

  if (summary.inventoryItemsCount !== null && canInventory) {
    kpiCards.push({
      key: 'inventory',
      title: 'المخزون والمواد الكيميائية',
      value: summary.inventoryItemsCount,
      subtext: `تنبيهات نقص/صلاحية: ${summary.inventoryAlertsCount ?? 0}`,
      highlight: (summary.inventoryAlertsCount ?? 0) > 0 ? 'danger' : undefined,
      icon: PackageCheck,
      actionLabel: 'فتح المخزون',
      onAction: () => onNavigate('inventory'),
    });
  }

  if (summary.openCorrespondenceCount !== null && canCorrespondence) {
    kpiCards.push({
      key: 'correspondence',
      title: 'المراسلات المفتوحة (واردة / صادرة)',
      value: summary.openCorrespondenceCount,
      subtext: `واردة: ${summary.incomingCorrespondenceCount ?? 0} · صادرة: ${summary.outgoingCorrespondenceCount ?? 0} · متأخرة: ${summary.overdueCorrespondenceCount ?? 0}`,
      highlight:
        (summary.overdueCorrespondenceCount ?? 0) > 0 ? 'danger' : undefined,
      icon: Mail,
      actionLabel: 'فتح المراسلات',
      onAction: () => onNavigate('correspondence'),
    });
  }

  if (summary.reportsArchiveCount !== null && canReportsArchive) {
    kpiCards.push({
      key: 'reports_archive',
      title: 'أرشيف التقارير',
      value: summary.reportsArchiveCount,
      subtext: 'تقارير متكاملة وخاصة مؤرشفة',
      icon: FileArchive,
      actionLabel: 'الأرشيف',
      onAction: () => onNavigate('reports_archive'),
    });
  }

  if (summary.dailyOperationsCount !== null && canOperations) {
    kpiCards.push({
      key: 'operations',
      title: 'سجل العمليات اليومية',
      value: summary.dailyOperationsCount,
      subtext: 'الأنشطة التشغيلية للشعبة',
      icon: ClipboardCheck,
      actionLabel: 'عرض السجل',
      onAction: () => onNavigate('daily_operations'),
    });
  }

  if (summary.openTasksCount !== null && canMeetingsTasks) {
    kpiCards.push({
      key: 'tasks',
      title: 'الاجتماعات والمهام',
      value: `${summary.upcomingMeetingsCount ?? 0} / ${summary.openTasksCount}`,
      subtext: `مهام مفتوحة · متأخرة: ${summary.overdueTasksCount ?? 0}`,
      highlight: (summary.overdueTasksCount ?? 0) > 0 ? 'danger' : undefined,
      icon: CalendarCheck2,
      actionLabel: 'المتابعة',
      onAction: () => onNavigate('meetings_tasks'),
    });
  }

  if (summary.openSafetyRecordsCount !== null && canSafety) {
    kpiCards.push({
      key: 'safety',
      title: 'السلامة المهنية (HSE)',
      value: summary.openSafetyRecordsCount,
      subtext: `حالات حرجة/عالية: ${summary.criticalSafetyCount ?? 0}`,
      highlight: (summary.criticalSafetyCount ?? 0) > 0 ? 'danger' : undefined,
      icon: ShieldAlert,
      actionLabel: 'سجل السلامة',
      onAction: () => onNavigate('safety'),
    });
  }

  if (summary.activeUsersCount !== null && canUsers) {
    kpiCards.push({
      key: 'users',
      title: 'المستخدمون النشطون',
      value: summary.activeUsersCount,
      subtext: `معطلون: ${summary.inactiveUsersCount ?? 0}`,
      icon: Users,
      actionLabel: 'إدارة الحسابات',
      onAction: () => onNavigate('users'),
    });
  }

  if (summary.lookupsTotalCount !== null && canLookups) {
    kpiCards.push({
      key: 'lookups',
      title: 'القوائم المرجعية',
      value: summary.lookupsTotalCount,
      subtext: `${lookupCategoryCount} تصنيفات تشغيلية`,
      icon: Database,
      actionLabel: 'فتح القوائم',
      onAction: () => onNavigate('lookups'),
    });
  }

  if (summary.auditLogs24hCount !== null && canAudit) {
    kpiCards.push({
      key: 'audit',
      title: 'أحداث التدقيق (24 ساعة)',
      value: summary.auditLogs24hCount,
      subtext: `محاولات دخول فاشلة: ${summary.failedLogins24hCount ?? 0}`,
      highlight: (summary.failedLogins24hCount ?? 0) > 0 ? 'warning' : undefined,
      icon: Activity,
      actionLabel: 'مراجعة السجل',
      onAction: () => onNavigate('audit'),
    });
  }

  if (summary.recycleBinCount !== null && canRecycle) {
    kpiCards.push({
      key: 'recycle',
      title: 'سلة المحذوفات',
      value: summary.recycleBinCount,
      subtext: 'حذف ناعم قابل للاستعادة',
      icon: Trash2,
      actionLabel: 'عرض السلة',
      onAction: () => onNavigate('recycle'),
    });
  }

  const quickActions: Array<{
    id: NavSectionId;
    label: string;
    icon: typeof Printer;
  }> = [];
  if (canSamples) quickActions.push({ id: 'samples', label: 'تسجيل عينة جديدة', icon: TestTubes });
  if (canPvt) quickActions.push({ id: 'pvt', label: 'إدارة تحاليل PVT', icon: FlaskConical });
  if (canCorrespondence) quickActions.push({ id: 'correspondence', label: 'مراسلة ومسح ضوئي', icon: Mail });
  if (canOperations) quickActions.push({ id: 'daily_operations', label: 'سجل العمليات اليومية', icon: ClipboardCheck });
  if (canEmployees) quickActions.push({ id: 'employees', label: 'شؤون الموظفين', icon: UserCheck });
  if (canReporting) quickActions.push({ id: 'reporting', label: 'مركز التقارير (PDF/Excel)', icon: Printer });
  if (canBulkImport) quickActions.push({ id: 'bulk_import', label: 'استيراد جماعي Excel', icon: FileSpreadsheet });
  if (canBackup) quickActions.push({ id: 'backup', label: 'النسخ الاحتياطي والاستعادة', icon: HardDriveDownload });

  return (
    <div className="space-y-6">
      {/* Institutional Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <img
            src={logoSrc}
            alt="شعار شعبة الموائع المكمنية"
            referrerPolicy="no-referrer"
            className="h-14 w-14 rounded-xl border border-[#C89B3C]/40 object-cover bg-[#0B1F3A]"
          />
          <div>
            <p className="text-[11px] font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
              {bootStatus.companyName} · {bootStatus.authorityName}
            </p>
            <h2 className="text-base font-bold text-[#0B1F3A] sm:text-lg dark:text-white">
              {bootStatus.divisionName}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {bootStatus.organizationName} · {bootStatus.reportHeaderSubtitle}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
          <span>مهلة القفل التلقائي: {session.auto_lock_minutes} دقيقة</span>
          <span aria-hidden="true">·</span>
          <span>ترحيلات قاعدة البيانات: {summary.appliedMigrationsCount}</span>
        </div>
      </section>

      {/* Permission-Filtered Quick Actions */}
      {quickActions.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="mb-3 text-xs font-bold text-[#0B1F3A] dark:text-white">
            اختصارات الوصول السريع
          </p>
          <div className="flex flex-wrap gap-2">
            {quickActions.map((qa) => {
              const Icon = qa.icon;
              return (
                <button
                  key={qa.id}
                  type="button"
                  onClick={() => onNavigate(qa.id)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0B1F3A] hover:bg-[#0B1F3A] hover:text-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-[#C89B3C] dark:hover:bg-[#C89B3C] dark:hover:text-[#08111E] whitespace-nowrap"
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{qa.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Role-Based KPI Grid */}
      {kpiCards.length > 0 ? (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.key}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {card.title}
                  </span>
                  <Icon className="h-4 w-4 shrink-0 text-[#0B1F3A] dark:text-[#C89B3C]" />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                  {card.value}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span
                    className={`tabular-nums ${
                      card.highlight === 'danger'
                        ? 'font-bold text-red-600 dark:text-red-400'
                        : card.highlight === 'warning'
                          ? 'font-semibold text-amber-600 dark:text-amber-400'
                          : ''
                    }`}
                  >
                    {card.subtext}
                  </span>
                  {card.actionLabel && card.onAction ? (
                    <button
                      type="button"
                      onClick={card.onAction}
                      className="shrink-0 font-semibold text-[#0B1F3A] hover:underline dark:text-[#C89B3C]"
                    >
                      {card.actionLabel}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </section>
      ) : null}

      {/* Statistical Charts Row */}
      {(canSamples || canPvt || canOperations || canCorrespondence || canMeetingsTasks) ? (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {(canSamples || canPvt || canOperations) ? (
            <div className="lg:col-span-6">
              <MonthlyActivitySvgChart
                data={summary.charts.monthlyActivity}
                showSamples={canSamples}
                showAnalyses={canPvt}
                showOperations={canOperations}
              />
            </div>
          ) : null}

          {canSamples ? (
            <div className="lg:col-span-3">
              <HorizontalBarChart
                title="توزيع العينات حسب النوع"
                items={summary.charts.samplesByType}
                barColor="#0B1F3A"
              />
            </div>
          ) : null}

          {canCorrespondence ? (
            <div className="lg:col-span-3">
              <HorizontalBarChart
                title="توزيع المراسلات"
                items={summary.charts.correspondenceByType}
                barColor="#C89B3C"
              />
            </div>
          ) : canMeetingsTasks ? (
            <div className="lg:col-span-3">
              <HorizontalBarChart
                title="حالة المهام المسندة"
                items={summary.charts.tasksByStatus}
                barColor="#059669"
              />
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Active Alerts + Recent Operations & Correspondence */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Active Alerts Panel */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-[#C89B3C]" />
              <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                مركز التنبيهات النشطة
              </h3>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums dark:text-slate-400">
              {summary.notifications.length} تنبيه
            </span>
          </div>

          {summary.notifications.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              جميع السجلات والتراخيص والفحوصات ضمن الوضع السليم حالياً.
            </div>
          ) : (
            <ul className="space-y-2.5 max-h-80 overflow-y-auto">
              {summary.notifications.map((note) => (
                <li key={note.id}>
                  <button
                    type="button"
                    onClick={() => openNotification(note)}
                    className="flex w-full items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-right transition-colors hover:border-[#0B1F3A] hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-[#C89B3C] dark:hover:bg-slate-800/60"
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-bold ${
                          note.severity === 'alert'
                            ? 'text-red-600 dark:text-red-400'
                            : note.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[#0B1F3A] dark:text-[#C89B3C]'
                        }`}
                      >
                        {note.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {note.description}
                      </p>
                    </div>
                    <ArrowLeft className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Operations & Latest Correspondence */}
        <section className="lg:col-span-7 space-y-6">
          {canOperations ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  أحدث العمليات اليومية المسجلة
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('daily_operations')}
                  className="text-xs font-semibold text-[#0B1F3A] hover:underline dark:text-[#C89B3C]"
                >
                  عرض الكل
                </button>
              </div>
              {summary.recentOperations.length === 0 ? (
                <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد عمليات يومية مسجلة حتى الآن.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {summary.recentOperations.map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() =>
                        onNavigateTarget({
                          section: 'daily_operations',
                          recordId: op.id,
                        })
                      }
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-right text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">
                          {op.operation_type_label}: {op.work_description}
                        </p>
                        <p className="truncate text-slate-500 dark:text-slate-400">
                          {op.responsible_employee_name || '—'} ·{' '}
                          {OPERATION_STATUS_LABELS[op.status]}
                        </p>
                      </div>
                      <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                        {formatIraqiDate(op.operation_date)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {canCorrespondence ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  أحدث المراسلات الرسمية
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('correspondence')}
                  className="text-xs font-semibold text-[#0B1F3A] hover:underline dark:text-[#C89B3C]"
                >
                  عرض الكل
                </button>
              </div>
              {summary.recentCorrespondence.length === 0 ? (
                <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد مراسلات مسجلة حتى الآن.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {summary.recentCorrespondence.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        onNavigateTarget({
                          section: 'correspondence',
                          recordId: c.id,
                        })
                      }
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-right text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">
                          {c.reference_number} — {c.subject}
                        </p>
                        <p className="truncate text-slate-500 dark:text-slate-400">
                          {CORR_TYPE_LABELS[c.corr_type]} ·{' '}
                          {CORR_STATUS_LABELS[c.follow_up_status]} · {c.sender} ← {c.receiver}
                        </p>
                      </div>
                      <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                        {formatIraqiDate(c.corr_date)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {!canOperations && !canCorrespondence ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#0B1F3A] dark:text-[#C89B3C]" />
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  صلاحيات جلستك الحالية
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                تم تسجيل دخولك بدور ({session.user.role_name_ar}). يتم عرض المؤشرات والتنبيهات في هذه اللوحة وفق الوحدات المصرح لك بها فقط.
              </p>
            </div>
          ) : null}
        </section>
      </div>

      {/* Lookups & Audit Logs (Only for Authorized Roles) */}
      {(canLookups || canAudit) ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {canLookups ? (
            <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  توزيع القوائم المرجعية المعتمدة
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('lookups')}
                  className="text-xs font-semibold text-[#0B1F3A] hover:underline dark:text-[#C89B3C]"
                >
                  تعديل
                </button>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {(Object.keys(LOOKUP_CATEGORY_LABELS) as Array<LookupCategory>).map(
                  (cat) => (
                    <div
                      key={cat}
                      className="flex items-center justify-between py-2 text-xs"
                    >
                      <span className="text-slate-700 dark:text-slate-300">
                        {LOOKUP_CATEGORY_LABELS[cat]}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums dark:text-white">
                        {summary.lookupsByCategory[cat] ?? 0} عنصر
                      </span>
                    </div>
                  )
                )}
              </div>
            </section>
          ) : null}

          {canAudit ? (
            <section
              className={`${canLookups ? 'lg:col-span-7' : 'lg:col-span-12'} rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900`}
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  آخر العمليات المسجلة في سجل التدقيق
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('audit')}
                  className="text-xs font-semibold text-[#0B1F3A] hover:underline dark:text-[#C89B3C]"
                >
                  عرض الكل
                </button>
              </div>
              {summary.recentAudits.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد أحداث تدقيق مسجلة بعد.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {summary.recentAudits.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-4 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {translateAuditAction(log.action)}
                        </p>
                        <p className="truncate text-slate-500 dark:text-slate-400">
                          المستخدم:{' '}
                          <span className="font-mono-tabular" dir="ltr">
                            {log.username_snapshot}
                          </span>
                        </p>
                      </div>
                      <span className="shrink-0 text-slate-500 tabular-nums dark:text-slate-400">
                        {formatIraqiDateTime(log.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : null}
        </div>
      ) : null}

      {/* Offline Data Separation Info (Settings/Backup Authorized Users) */}
      {(canSettings || canBackup) ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
            <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
              مسارات حفظ البيانات المحلية (منفصلة عن ملفات التنصيب)
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                قاعدة البيانات (SQLite)
              </p>
              <p
                dir="ltr"
                className="mt-1 truncate font-mono-tabular text-slate-600 dark:text-slate-400"
                title={summary.dbPath}
              >
                {summary.dbPath}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <FolderOpen className="h-3.5 w-3.5" />
                مجلد المرفقات والشعارات
              </p>
              <p
                dir="ltr"
                className="mt-1 truncate font-mono-tabular text-slate-600 dark:text-slate-400"
                title={summary.attachmentsDir}
              >
                {summary.attachmentsDir}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                ملف سجل الأخطاء
              </p>
              <p
                dir="ltr"
                className="mt-1 truncate font-mono-tabular text-slate-600 dark:text-slate-400"
                title={summary.errorLogPath}
              >
                {summary.errorLogPath}
              </p>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
