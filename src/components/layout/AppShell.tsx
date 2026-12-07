import {
  Bell,
  Building2,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Cylinder,
  Database,
  FileArchive,
  FileSpreadsheet,
  FlaskConical,
  HardDriveDownload,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  Moon,
  PackageCheck,
  Printer,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sun,
  TestTubes,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type {
  AuthenticatedSession,
  BootStatus,
  DashboardNotification,
  PermissionCode,
} from '../../types/domain.ts';
import {
  DEFAULT_DIVISION_CREST,
  formatIraqiTodayHeader,
} from '../../utils/formatters.ts';

export type NavSectionId =
  | 'dashboard'
  | 'fields_wells'
  | 'samples'
  | 'cylinders'
  | 'pvt'
  | 'employees'
  | 'equipment'
  | 'inventory'
  | 'bulk_import'
  | 'correspondence'
  | 'reports_archive'
  | 'daily_operations'
  | 'meetings_tasks'
  | 'safety'
  | 'reporting'
  | 'backup'
  | 'users'
  | 'roles'
  | 'lookups'
  | 'audit'
  | 'recycle'
  | 'settings';

interface NavItem {
  id: NavSectionId;
  label: string;
  requiredPermission: PermissionCode;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'لوحة التحكم',
    requiredPermission: 'dashboard.view',
    icon: LayoutDashboard,
  },
  {
    id: 'fields_wells',
    label: 'الحقول والآبار',
    requiredPermission: 'fields.view',
    icon: Building2,
  },
  {
    id: 'samples',
    label: 'العينات النفطية والغازية',
    requiredPermission: 'samples.view',
    icon: TestTubes,
  },
  {
    id: 'cylinders',
    label: 'أسطوانات الفحص',
    requiredPermission: 'cylinders.view',
    icon: Cylinder,
  },
  {
    id: 'pvt',
    label: 'تحاليل ونتائج PVT',
    requiredPermission: 'pvt.view',
    icon: FlaskConical,
  },
  {
    id: 'employees',
    label: 'شؤون الموظفين والملف الرقمي',
    requiredPermission: 'employees.view',
    icon: UserCheck,
  },
  {
    id: 'equipment',
    label: 'الأجهزة والصيانة والمعايرة',
    requiredPermission: 'equipment.view',
    icon: Wrench,
  },
  {
    id: 'inventory',
    label: 'المخزون والمواد الكيميائية',
    requiredPermission: 'inventory.view',
    icon: PackageCheck,
  },
  {
    id: 'bulk_import',
    label: 'الاستيراد الجماعي (Excel)',
    requiredPermission: 'bulk_import.execute',
    icon: FileSpreadsheet,
  },
  {
    id: 'correspondence',
    label: 'المراسلات والمسح الضوئي',
    requiredPermission: 'correspondence.view',
    icon: Mail,
  },
  {
    id: 'reports_archive',
    label: 'أرشيف التقارير',
    requiredPermission: 'reports_archive.view',
    icon: FileArchive,
  },
  {
    id: 'daily_operations',
    label: 'سجل العمليات اليومية',
    requiredPermission: 'operations.view',
    icon: ClipboardCheck,
  },
  {
    id: 'meetings_tasks',
    label: 'الاجتماعات والمهام',
    requiredPermission: 'meetings_tasks.view',
    icon: CalendarCheck2,
  },
  {
    id: 'safety',
    label: 'سجلات السلامة (HSE)',
    requiredPermission: 'safety.view',
    icon: ShieldAlert,
  },
  {
    id: 'reporting',
    label: 'التقارير والتصدير',
    requiredPermission: 'reports_export.view',
    icon: Printer,
  },
  {
    id: 'backup',
    label: 'النسخ الاحتياطي والاستعادة',
    requiredPermission: 'backup.view',
    icon: HardDriveDownload,
  },
  {
    id: 'users',
    label: 'المستخدمون والصلاحيات',
    requiredPermission: 'users.view',
    icon: Users,
  },
  {
    id: 'roles',
    label: 'مصفوفة الأدوار',
    requiredPermission: 'roles.view',
    icon: Shield,
  },
  {
    id: 'lookups',
    label: 'القوائم المرجعية',
    requiredPermission: 'lookups.view',
    icon: Database,
  },
  {
    id: 'audit',
    label: 'سجل التدقيق',
    requiredPermission: 'audit.view',
    icon: ClipboardList,
  },
  {
    id: 'recycle',
    label: 'سلة المحذوفات',
    requiredPermission: 'recycle_bin.view',
    icon: Trash2,
  },
  {
    id: 'settings',
    label: 'إعدادات النظام',
    requiredPermission: 'settings.view',
    icon: Settings,
  },
];

interface AppShellProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  onNavigateTarget: (target: {
    section: NavSectionId;
    recordId?: number;
    subTab?: string;
  }) => void;
  onOpenSearch: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onLockNow: () => void;
  onLogout: () => void;
  notifications: DashboardNotification[];
  onOpenNotifications?: () => void;
  children: ReactNode;
}

export function AppShell({
  session,
  bootStatus,
  activeSection,
  onSelectSection,
  onNavigateTarget,
  onOpenSearch,
  isDark,
  onToggleTheme,
  onLockNow,
  onLogout,
  notifications,
  onOpenNotifications,
  children,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const visibleNavItems = NAV_ITEMS.filter((item) =>
    session.permissions.includes(item.requiredPermission)
  );
  const activeNav =
    visibleNavItems.find((item) => item.id === activeSection) ?? visibleNavItems[0];

  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;
  const todayLabel = formatIraqiTodayHeader();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#08111E] dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      ) : null}

      {/* Collapsible RTL Sidebar */}
      <aside
        className={`fixed inset-y-0 right-0 z-40 flex flex-col border-l border-slate-200 bg-[#0B1F3A] text-white transition-transform duration-200 lg:static lg:translate-x-0 dark:border-slate-800 ${
          mobileMenuOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        } ${sidebarCollapsed ? 'lg:w-[76px]' : 'w-64'}`}
      >
        {/* Brand Block */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={logoSrc}
              alt="شعار الشعبة"
              referrerPolicy="no-referrer"
              className="h-10 w-10 shrink-0 rounded-lg border border-[#C89B3C]/50 object-cover bg-[#08111E]"
            />
            {!sidebarCollapsed ? (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">
                  نظام شعبة PVT
                </p>
                <p className="truncate text-[11px] text-[#C89B3C]">
                  {bootStatus.divisionName}
                </p>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="إغلاق القائمة الجانبية"
            className="rounded-md p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="التنقل الرئيسي" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  setMobileMenuOpen(false);
                }}
                title={sidebarCollapsed ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#C89B3C] text-[#08111E] font-bold'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                {!sidebarCollapsed ? (
                  <span className="truncate">{item.label}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Collapse Button (Desktop) */}
        <div className="hidden border-t border-white/10 p-3 lg:block">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={
              sidebarCollapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية'
            }
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
          >
            {sidebarCollapsed ? (
              <ChevronLeft className="h-4 w-4" />
            ) : (
              <>
                <ChevronRight className="h-4 w-4" />
                <span>طي القائمة</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3 sm:px-6 dark:border-slate-800 dark:bg-[#0F1D32]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة الجانبية"
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-[#0B1F3A] sm:text-lg dark:text-white">
                {activeNav?.label ?? 'لوحة التحكم'}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block tabular-nums dark:text-slate-400">
                {todayLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="البحث الشامل"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5 text-[#0B1F3A] dark:text-[#C89B3C]" />
              <span className="hidden md:inline">بحث شامل</span>
              <span
                dir="ltr"
                className="hidden lg:inline font-mono-tabular text-[10px] text-slate-400"
              >
                Ctrl+K
              </span>
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notificationsOpen;
                  setNotificationsOpen(next);
                  if (next) {
                    onOpenNotifications?.();
                  }
                }}
                aria-label="الإشعارات والتنبيهات"
                aria-expanded={notificationsOpen}
                className="relative rounded-lg border border-slate-200 p-2 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4" />
                {notifications.length > 0 ? (
                  <span className="absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-md bg-amber-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {notifications.length}
                  </span>
                ) : null}
              </button>

              {notificationsOpen ? (
                <div className="absolute left-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-900 z-30">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                    <span className="text-xs font-bold text-[#0B1F3A] dark:text-white">
                      تنبيهات النظام
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      aria-label="إغلاق قائمة الإشعارات"
                      className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400"
                    >
                      إغلاق
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      لا توجد تنبيهات أمنية أو إدارية حالياً.
                    </p>
                  ) : (
                    <ul className="space-y-2 max-h-72 overflow-y-auto">
                      {notifications.map((note) => (
                        <li key={note.id}>
                          <button
                            type="button"
                            onClick={() => {
                              const rawSec = note.targetSection || 'dashboard';
                              const sec =
                                rawSec === 'recycle_bin'
                                  ? 'recycle'
                                  : rawSec === 'pvt_analyses'
                                    ? 'pvt'
                                    : (rawSec as NavSectionId);
                              onNavigateTarget({
                                section: sec,
                                recordId: note.targetRecordId,
                                subTab: note.targetSubTab,
                              });
                              setNotificationsOpen(false);
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-right text-xs transition-colors hover:border-[#0B1F3A] hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-[#C89B3C] dark:hover:bg-slate-800/60"
                          >
                            <p
                              className={`font-semibold ${
                                note.severity === 'alert'
                                  ? 'text-red-600 dark:text-red-400'
                                  : note.severity === 'warning'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-[#0B1F3A] dark:text-slate-200'
                              }`}
                            >
                              {note.title}
                            </p>
                            <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                              {note.description}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-[#C89B3C]" />
              ) : (
                <Moon className="h-4 w-4 text-[#0B1F3A]" />
              )}
            </button>

            {/* Manual Lock */}
            <button
              type="button"
              onClick={onLockNow}
              aria-label="قفل الجلسة الآن"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-[#C89B3C]" />
              <span className="hidden md:inline">قفل</span>
            </button>

            {/* Current User & Logout */}
            <div className="flex items-center gap-2 border-r border-slate-200 pr-3 dark:border-slate-700">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {session.user.full_name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {session.user.role_name_ar}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="تسجيل الخروج"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-red-50 hover:text-red-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-red-950/60 dark:hover:text-red-300 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">خروج</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
