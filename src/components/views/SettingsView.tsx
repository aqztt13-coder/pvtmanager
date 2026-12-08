import {
  AlertOctagon,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import { BackupRestoreView } from './BackupRestoreView.tsx';
import type {
  AuthenticatedSession,
  LogEntry,
  SystemSettingsPayload,
} from '../../types/domain.ts';
import {
  DEFAULT_DIVISION_CREST,
  formatIraqiDateTime,
} from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface SettingsViewProps {
  session: AuthenticatedSession;
  onSettingsUpdated: () => Promise<void>;
  onAdminResetCompleted: () => Promise<void>;
  onBackupRestored: () => Promise<void>;
}

export function SettingsView({
  session,
  onSettingsUpdated,
  onAdminResetCompleted,
  onBackupRestored,
}: SettingsViewProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [settings, setSettings] = useState<SystemSettingsPayload | null>(null);
  const [orgName, setOrgName] = useState('');
  const [divName, setDivName] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState(15);
  const [hydroAlertDays, setHydroAlertDays] = useState(30);
  const [errorLogs, setErrorLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Authorized Admin Reset Modal
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmation, setResetConfirmation] = useState('');
  const [resetting, setResetting] = useState(false);

  const canViewSettings = session.permissions.includes('settings.view');
  const canManage = session.permissions.includes('settings.manage');
  const isManager = session.user.role_code === 'manager';

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      if (!canViewSettings) {
        setSettings(null);
        setErrorLogs([]);
        return;
      }
      const [s, logs] = await Promise.all([
        pvtApi.getSettings(),
        pvtApi.getErrorLogs(),
      ]);
      setSettings(s);
      setOrgName(s.organization_name);
      setDivName(s.division_name);
      setAutoLockMinutes(s.auto_lock_minutes);
      setHydroAlertDays(s.hydro_alert_days);
      setErrorLogs(logs);
    } catch (err) {
      showToast(
        'error',
        'تعذر تحميل إعدادات النظام',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setLoading(false);
    }
  }, [canViewSettings, showToast]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await pvtApi.updateSettings({
        organization_name: orgName,
        division_name: divName,
        report_header_subtitle: settings?.report_header_subtitle ?? '',
        auto_lock_minutes: autoLockMinutes,
        data_dir: settings?.data_dir ?? '',
        hydro_alert_days: hydroAlertDays,
        backup_auto_enabled: settings?.backup_auto_enabled,
        backup_interval_hours: settings?.backup_interval_hours,
        backup_target_dir: settings?.backup_target_dir,
        backup_retention_count: settings?.backup_retention_count,
      });
      setSettings(updated);
      await onSettingsUpdated();
      showToast('success', 'تم حفظ إعدادات النظام بنجاح');
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ الإعدادات',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('error', 'حجم الشعار يجب أن لا يتجاوز 2 ميجابايت');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const updated = await pvtApi.uploadLogo({
          filename: file.name,
          mimeType: file.type,
          base64Data: result,
        });
        setSettings(updated);
        await onSettingsUpdated();
        showToast('success', 'تم تحديث الشعار الرسمي للشعبة');
      } catch (err) {
        showToast(
          'error',
          'فشل رفع الشعار',
          err instanceof ApiClientError ? err.message : undefined
        );
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleClearLogo() {
    try {
      const updated = await pvtApi.clearLogo();
      setSettings(updated);
      await onSettingsUpdated();
      showToast('info', 'تمت استعادة الشعار المؤسسي الافتراضي');
    } catch (err) {
      showToast(
        'error',
        'تعذر استعادة الشعار الافتراضي',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleAdminReset(e: FormEvent) {
    e.preventDefault();
    setResetting(true);
    try {
      await pvtApi.adminReset(resetPassword, resetConfirmation);
      setResetModalOpen(false);
      setResetPassword('');
      setResetConfirmation('');
      showToast('info', 'تمت إعادة التهيئة الإدارية بنجاح');
      await onAdminResetCompleted();
    } catch (err) {
      showToast(
        'error',
        'تعذر تنفيذ إعادة التهيئة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setResetting(false);
    }
  }

  if (loading) {
    return (
      <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
    );
  }

  if (!canViewSettings) {
    return (
      <div className="space-y-4">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
            النسخ الاحتياطي والاستعادة
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            الوصول إلى أدوات النسخ الاحتياطي وفق الصلاحيات الممنوحة لحسابك.
          </p>
        </section>
        {session.permissions.includes('backup.view') ? (
          <BackupRestoreView session={session} onRestored={onBackupRestored} />
        ) : null}
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-5 text-center text-sm text-red-700 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-300">
        تعذر تحميل إعدادات النظام. أعد فتح الصفحة أو تحقق من سجل الأخطاء.
      </div>
    );
  }

  const previewLogo = settings.logo_data_url || DEFAULT_DIVISION_CREST;

  return (
    <div className="space-y-6">
      {/* Identity preview */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
              الهوية الرسمية للقسم والشعبة
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              معاينة بيانات الهوية التي تظهر في الترويسات الرسمية.
            </p>
          </div>
          {canManage ? (
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleLogoChange(e)}
                className="hidden"
                id="official-logo-upload"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>تغيير الشعار</span>
              </button>
              {settings.logo_data_url ? (
                <button
                  type="button"
                  onClick={() => void handleClearLogo()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>الشعار الافتراضي</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex flex-col items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-6 py-4 sm:flex-row dark:border-slate-800 dark:bg-slate-950/60">
          <div className="text-center sm:text-right">
            <p className="text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
              {orgName || 'اسم القسم'}
            </p>
            <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">
              {divName || 'اسم الشعبة'}
            </p>
          </div>
          <img
            src={previewLogo}
            alt="الشعار الرسمي للقسم"
            referrerPolicy="no-referrer"
            className="h-16 w-16 rounded-xl border border-[#C89B3C]/50 object-cover bg-[#0B1F3A]"
          />
        </div>
      </section>

      <form onSubmit={handleSaveSettings} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">إعدادات الهوية</h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">يقتصر تعريف الهوية على اسم القسم واسم الشعبة.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-org-name" className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">اسم القسم</label>
            <input id="settings-org-name" type="text" required minLength={3} maxLength={180} disabled={!canManage} value={orgName} onChange={(e) => setOrgName(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900" />
          </div>
          <div>
            <label htmlFor="settings-div-name" className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">اسم الشعبة</label>
            <input id="settings-div-name" type="text" required minLength={3} maxLength={180} disabled={!canManage} value={divName} onChange={(e) => setDivName(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900" />
          </div>
        </div>
        {canManage ? <div className="flex justify-end"><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E]"><Save className="h-4 w-4" /><span>{saving ? 'جاري الحفظ...' : 'حفظ الهوية'}</span></button></div> : null}
      </form>

      <form onSubmit={handleSaveSettings} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">إعدادات تشغيل النظام</h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">إعدادات القفل التلقائي وتنبيهات فحص الأسطوانات.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-autolock" className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">مهلة القفل التلقائي (بالدقائق)</label>
            <input id="settings-autolock" type="number" min={1} max={240} required disabled={!canManage} value={autoLockMinutes} onChange={(e) => setAutoLockMinutes(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm tabular-nums text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900" />
          </div>
          <div>
            <label htmlFor="settings-hydro-days" className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">التنبيه المسبق لفحص الأسطوانات (أيام)</label>
            <input id="settings-hydro-days" type="number" min={1} max={365} required disabled={!canManage} value={hydroAlertDays} onChange={(e) => setHydroAlertDays(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm tabular-nums text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900" />
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">موقع قاعدة البيانات والمرفقات الحالي</p>
          <p dir="ltr" className="mt-1 break-all text-left text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">{settings.data_dir}</p>
        </div>
        {canManage ? <div className="flex justify-end"><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E]"><Save className="h-4 w-4" /><span>{saving ? 'جاري الحفظ...' : 'حفظ إعدادات التشغيل'}</span></button></div> : null}
      </form>

      {/* Error Log File Viewer */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
            سجل أحداث وأخطاء النظام المحلي
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            آخر {errorLogs.length} {errorLogs.length >= 3 && errorLogs.length <= 10 ? 'أسطر' : 'سطراً'}
          </span>
        </div>
        {errorLogs.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            لا توجد سجلات أخطاء مسجلة.
          </p>
        ) : (
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
            {errorLogs.map((entry, idx) => (
              <div
                key={`${entry.timestamp}-${idx}`}
                className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div dir="ltr" className="min-w-0 text-left font-mono-tabular">
                  <span
                    className={`mr-2 font-bold ${
                      entry.level === 'ERROR'
                        ? 'text-red-600 dark:text-red-400'
                        : entry.level === 'WARN'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    [{entry.level}]
                  </span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {entry.message}
                  </span>
                </div>
                <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">
                  {formatIraqiDateTime(entry.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {session.permissions.includes('backup.view') ? (
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">النسخ الاحتياطي والاستعادة</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              إنشاء النسخ الاحتياطية وفحص سلامتها واستعادة البيانات من الأرشيفات المعتمدة.
            </p>
          </div>
          <BackupRestoreView session={session} onRestored={onBackupRestored} />
        </section>
      ) : null}

      {/* Authorized Administrative Reset (Manager Only) */}
      {isManager ? (
        <section className="rounded-xl border border-red-200 bg-red-50/50 p-5 dark:border-red-900/60 dark:bg-red-950/20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
              <div>
                <h3 className="text-sm font-bold text-red-800 dark:text-red-300">
                  إعادة التهيئة الإدارية المصرح بها
                </h3>
                <p className="mt-0.5 text-xs text-red-700/90 dark:text-red-300/80">
                  يؤدي هذا الإجراء إلى مسح حسابات المستخدمين فقط وإعادة عرض شاشة
                  التشغيل الأول لإعداد مدير جديد مع الاحتفاظ بالقوائم المرجعية
                  وسجل التدقيق.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setResetModalOpen(true)}
              className="rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-200 whitespace-nowrap shrink-0"
            >
              إعادة تهيئة حسابات النظام
            </button>
          </div>
        </section>
      ) : null}

      <Modal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="تأكيد إعادة التهيئة الإدارية"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAdminReset} className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            لأغراض الأمان، يرجى إدخال كلمة مرور المدير الحالية لتأكيد إعادة تهيئة
            حسابات المستخدمين والعودة لشاشة الإعداد الأولي.
          </p>
          <div>
            <label htmlFor="settings-reset-pwd" className="mb-1.5 block text-xs font-semibold">
              كلمة مرور المدير الحالية
            </label>
            <input
              id="settings-reset-pwd"
              type="password"
              dir="ltr"
              required
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-left text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>
          <div>
            <label htmlFor="settings-reset-confirm" className="mb-1.5 block text-xs font-semibold">
              عبارة التأكيد
            </label>
            <input
              id="settings-reset-confirm"
              type="text"
              dir="ltr"
              required
              value={resetConfirmation}
              onChange={(e) => setResetConfirmation(e.target.value)}
              placeholder="RESET_PVT_SYSTEM"
              autoComplete="off"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-left text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={resetting}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {resetting ? 'جاري التنفيذ...' : 'تأكيد إعادة التهيئة'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
