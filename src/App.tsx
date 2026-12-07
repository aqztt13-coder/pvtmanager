import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClientError, pvtApi, setSessionToken } from './api/client.ts';
import { AutoLockOverlay } from './components/auth/AutoLockOverlay.tsx';
import { FirstRunSetupScreen } from './components/auth/FirstRunSetupScreen.tsx';
import { LoginScreen } from './components/auth/LoginScreen.tsx';
import { GlobalSearchModal } from './components/common/GlobalSearchModal.tsx';
import { AppShell, type NavSectionId } from './components/layout/AppShell.tsx';
import { ToastProvider, useToast } from './components/ui/ToastProvider.tsx';
import { AuditLogsView } from './components/views/AuditLogsView.tsx';
import { BackupRestoreView } from './components/views/BackupRestoreView.tsx';
import { BulkImportView } from './components/views/BulkImportView.tsx';
import { CorrespondenceView } from './components/views/CorrespondenceView.tsx';
import { CylindersView } from './components/views/CylindersView.tsx';
import { DailyOperationsView } from './components/views/DailyOperationsView.tsx';
import { DashboardView, type DeepLinkTarget } from './components/views/DashboardView.tsx';
import { EmployeesView } from './components/views/EmployeesView.tsx';
import { EquipmentView } from './components/views/EquipmentView.tsx';
import { FieldsWellsView } from './components/views/FieldsWellsView.tsx';
import { InventoryView } from './components/views/InventoryView.tsx';
import { LookupsView } from './components/views/LookupsView.tsx';
import { MeetingsTasksView } from './components/views/MeetingsTasksView.tsx';
import { PvtAnalysesView } from './components/views/PvtAnalysesView.tsx';
import { RecycleBinView } from './components/views/RecycleBinView.tsx';
import { ReportingCenterView } from './components/views/ReportingCenterView.tsx';
import { ReportsArchiveView } from './components/views/ReportsArchiveView.tsx';
import { RolesMatrixView } from './components/views/RolesMatrixView.tsx';
import { SafetyRecordsView } from './components/views/SafetyRecordsView.tsx';
import { SamplesView } from './components/views/SamplesView.tsx';
import { SettingsView } from './components/views/SettingsView.tsx';
import { UsersView } from './components/views/UsersView.tsx';
import type {
  AuthenticatedSession,
  BootStatus,
  DashboardNotification,
  DashboardSummary,
} from './types/domain.ts';

function PvtApplication() {
  const { showToast } = useToast();
  const [bootStatus, setBootStatus] = useState<BootStatus | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [session, setSession] = useState<AuthenticatedSession | null>(null);
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{
    section: NavSectionId;
    recordId?: number;
    subTab?: string;
    nonce: number;
  } | null>(null);
  const [notifications, setNotifications] = useState<DashboardNotification[]>(
    []
  );
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('pvt-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const lastActivityRef = useRef<number>(Date.now());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('pvt-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [isDark]);

  const loadBootStatus = useCallback(async () => {
    setBootLoading(true);
    setBootError(null);
    try {
      const status = await pvtApi.getBootStatus();
      setBootStatus(status);
    } catch (err) {
      setBootError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر الاتصال بقاعدة البيانات المحلية.'
      );
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootStatus();
  }, [loadBootStatus]);

  const handleLockNow = useCallback(async () => {
    if (!session) return;
    try {
      await pvtApi.lockSession();
      setSession((prev) => (prev ? { ...prev, is_locked: true } : null));
    } catch {
      setSession((prev) => (prev ? { ...prev, is_locked: true } : null));
    }
  }, [session]);

  const handleLogout = useCallback(async () => {
    try {
      await pvtApi.logout();
    } finally {
      setSessionToken(null);
      setSession(null);
      setActiveSection('dashboard');
      setNotifications([]);
      await loadBootStatus();
    }
  }, [loadBootStatus]);

  // Activity tracking & configurable Auto-Lock enforcement
  useEffect(() => {
    if (!session || session.is_locked) return;

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    markActive();

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    for (const ev of events) {
      window.addEventListener(ev, markActive, { passive: true });
    }

    const timeoutMs = Math.max(1, session.auto_lock_minutes) * 60 * 1000;

    const checkInterval = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= timeoutMs) {
        void handleLockNow();
      } else {
        void pvtApi
          .heartbeat()
          .then((res) => {
            if (res.is_locked) {
              setSession((prev) =>
                prev ? { ...prev, is_locked: true } : null
              );
            }
          })
          .catch(() => {
            // Session expired or invalidated
          });
      }
    }, 30_000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, markActive);
      }
      window.clearInterval(checkInterval);
    };
  }, [session, handleLockNow]);

  const handleNotificationsLoaded = useCallback((summary: DashboardSummary) => {
    setNotifications(summary.notifications);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!session || session.is_locked) return;
    try {
      const summary = await pvtApi.getDashboardSummary();
      setNotifications(summary.notifications);
    } catch {
      // Ignore transient refresh failures
    }
  }, [session]);

  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications, activeSection]);

  const handleNavigateTarget = useCallback((target: DeepLinkTarget) => {
    const raw = target.section as string;
    const normalized: NavSectionId =
      raw === 'recycle_bin'
        ? 'recycle'
        : raw === 'pvt_analyses'
          ? 'pvt'
          : target.section;
    setActiveSection(normalized);
    setFocusRequest({
      section: normalized,
      recordId: target.recordId,
      subTab: target.subTab,
      nonce: Date.now(),
    });
  }, []);

  useEffect(() => {
    if (!session || session.is_locked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session]);

  if (bootLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-700 dark:bg-[#08111E] dark:text-slate-200">
        <div className="text-center space-y-2">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#0B1F3A] border-t-transparent dark:border-[#C89B3C] dark:border-t-transparent" />
          <p className="text-sm font-semibold">
            جاري تهيئة نظام شعبة الموائع المكمنية...
          </p>
        </div>
      </div>
    );
  }

  if (bootError || !bootStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 dark:bg-[#08111E]">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-lg dark:border-red-900/60 dark:bg-slate-900">
          <p className="text-sm font-bold text-red-600 dark:text-red-400">
            {bootError || 'تعذر تشغيل النظام.'}
          </p>
          <button
            type="button"
            onClick={() => void loadBootStatus()}
            className="mt-4 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  // First-Run Manager Setup when database has 0 users
  if (bootStatus.needsFirstRunSetup && !session) {
    return (
      <FirstRunSetupScreen
        bootStatus={bootStatus}
        onCompleted={async (newSession) => {
          setSession(newSession);
          await loadBootStatus();
          showToast(
            'success',
            'تم إعداد حساب المدير وتشغيل النظام بنجاح'
          );
        }}
      />
    );
  }

  // Login screen when users exist and no active session
  if (!session) {
    return (
      <LoginScreen
        bootStatus={bootStatus}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onLoggedIn={(newSession) => {
          lastActivityRef.current = Date.now();
          setSession(newSession);
          setActiveSection('dashboard');
        }}
      />
    );
  }

  const renderSection = () => {
    const viewFocus =
      focusRequest && focusRequest.section === activeSection ? focusRequest : null;

    switch (activeSection) {
      case 'dashboard':
        return (
          <DashboardView
            session={session}
            bootStatus={bootStatus}
            onNavigate={setActiveSection}
            onNavigateTarget={handleNavigateTarget}
            onNotificationsLoaded={handleNotificationsLoaded}
          />
        );
      case 'fields_wells':
        return <FieldsWellsView session={session} focusRequest={viewFocus} />;
      case 'samples':
        return (
          <SamplesView
            session={session}
            bootStatus={bootStatus}
            focusRequest={viewFocus}
          />
        );
      case 'cylinders':
        return <CylindersView session={session} focusRequest={viewFocus} />;
      case 'pvt':
        return (
          <PvtAnalysesView
            session={session}
            bootStatus={bootStatus}
            focusRequest={viewFocus}
          />
        );
      case 'employees':
        return (
          <EmployeesView
            session={session}
            bootStatus={bootStatus}
            focusRequest={viewFocus}
          />
        );
      case 'equipment':
        return (
          <EquipmentView
            session={session}
            bootStatus={bootStatus}
            focusRequest={viewFocus}
          />
        );
      case 'inventory':
        return <InventoryView session={session} focusRequest={viewFocus} />;
      case 'bulk_import':
        return <BulkImportView />;
      case 'correspondence':
        return (
          <CorrespondenceView
            session={session}
            bootStatus={bootStatus}
            focusRequest={viewFocus}
          />
        );
      case 'reports_archive':
        return (
          <ReportsArchiveView
            session={session}
            bootStatus={bootStatus}
            focusRequest={viewFocus}
          />
        );
      case 'daily_operations':
        return (
          <DailyOperationsView
            session={session}
            bootStatus={bootStatus}
            focusRequest={viewFocus}
          />
        );
      case 'meetings_tasks':
        return (
          <MeetingsTasksView
            session={session}
            bootStatus={bootStatus}
            focusRequest={viewFocus}
          />
        );
      case 'safety':
        return (
          <SafetyRecordsView
            session={session}
            bootStatus={bootStatus}
            focusRequest={viewFocus}
          />
        );
      case 'reporting':
        return (
          <ReportingCenterView
            session={session}
            bootStatus={bootStatus}
            onSettingsUpdated={async () => {
              await loadBootStatus();
            }}
          />
        );
      case 'backup':
        return (
          <BackupRestoreView
            session={session}
            onRestored={async () => {
              await loadBootStatus();
              try {
                const refreshed = await pvtApi.getSession();
                setSession(refreshed);
              } catch {
                setSessionToken(null);
                setSession(null);
                setActiveSection('dashboard');
                showToast(
                  'info',
                  'تمت استعادة قاعدة البيانات بنجاح. يرجى تسجيل الدخول بالحسابات المستعادة.'
                );
              }
            }}
          />
        );
      case 'users':
        return <UsersView session={session} />;
      case 'roles':
        return <RolesMatrixView session={session} />;
      case 'lookups':
        return <LookupsView session={session} />;
      case 'audit':
        return <AuditLogsView />;
      case 'recycle':
        return <RecycleBinView session={session} />;
      case 'settings':
        return (
          <SettingsView
            session={session}
            onSettingsUpdated={async () => {
              await loadBootStatus();
              try {
                const refreshed = await pvtApi.getSession();
                setSession(refreshed);
              } catch {
                // Keep existing session if refresh fails
              }
            }}
            onAdminResetCompleted={async () => {
              setSession(null);
              await loadBootStatus();
            }}
          />
        );
      default:
        return null;
    }
  };

  return (
    <>
      <AppShell
        session={session}
        bootStatus={bootStatus}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onNavigateTarget={handleNavigateTarget}
        onOpenSearch={() => setSearchModalOpen(true)}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onLockNow={() => void handleLockNow()}
        onLogout={() => void handleLogout()}
        notifications={notifications}
        onOpenNotifications={() => void refreshNotifications()}
      >
        {renderSection()}
      </AppShell>

      <GlobalSearchModal
        open={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        onNavigateTarget={handleNavigateTarget}
      />

      {session.is_locked ? (
        <AutoLockOverlay
          session={session}
          bootStatus={bootStatus}
          onUnlocked={(unlocked) => {
            lastActivityRef.current = Date.now();
            setSession(unlocked);
            showToast('info', 'تم فتح قفل الجلسة');
          }}
          onLogout={() => void handleLogout()}
        />
      ) : null}
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <PvtApplication />
    </ToastProvider>
  );
}
