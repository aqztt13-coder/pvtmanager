import {
  AlertOctagon,
  FolderOpen,
  Globe,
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
}

export function SettingsView({
  session,
  onSettingsUpdated,
  onAdminResetCompleted,
}: SettingsViewProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [settings, setSettings] = useState<SystemSettingsPayload | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [authorityName, setAuthorityName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [divName, setDivName] = useState('');
  const [reportSubtitle, setReportSubtitle] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState(15);
  const [dataDir, setDataDir] = useState('');
  const [lanEnabled, setLanEnabled] = useState(false);
  const [lanPort, setLanPort] = useState(4173);
  const [lanSharedFolderUrl, setLanSharedFolderUrl] = useState('');
  const [hydroAlertDays, setHydroAlertDays] = useState(30);
  const [errorLogs, setErrorLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Authorized Admin Reset Modal
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmation, setResetConfirmation] = useState('');
  const [resetting, setResetting] = useState(false);

  const canManage = session.permissions.includes('settings.manage');
  const isManager = session.user.role_code === 'manager';

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [s, logs] = await Promise.all([
        pvtApi.getSettings(),
        pvtApi.getErrorLogs(),
      ]);
      setSettings(s);
      setCompanyName(s.company_name);
      setAuthorityName(s.authority_name);
      setOrgName(s.organization_name);
      setDivName(s.division_name);
      setReportSubtitle(s.report_header_subtitle);
      setAutoLockMinutes(s.auto_lock_minutes);
      setDataDir(s.data_dir);
      setLanEnabled(s.lan_server_enabled);
      setLanPort(s.lan_server_port);
      setLanSharedFolderUrl(s.lan_shared_folder_url);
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
  }, [showToast]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await pvtApi.updateSettings({
        company_name: companyName,
        authority_name: authorityName,
        organization_name: orgName,
        division_name: divName,
        report_header_subtitle: reportSubtitle,
        auto_lock_minutes: autoLockMinutes,
        data_dir: dataDir,
        lan_server_enabled: lanEnabled,
        lan_server_port: lanPort,
        lan_shared_folder_url: lanSharedFolderUrl,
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

  async function handlePickFolder() {
    try {
      const picked = await pvtApi.pickDirectory();
      if (picked) {
        setDataDir(picked);
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر اختيار مجلد الحفظ',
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

  if (loading || !settings) {
    return (
      <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
    );
  }

  const previewLogo = settings.logo_data_url || DEFAULT_DIVISION_CREST;

  return (
    <div className="space-y-6">
      {/* Live Official Report Header Preview */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
            معاينة الترويسة الرسمية للتقارير الصادرة
          </h2>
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
                  <span>الافتراضي</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-6 py-4 sm:flex-row dark:border-slate-800 dark:bg-slate-950/60">
          <div className="text-center sm:text-right">
            <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              {companyName} · {authorityName}
            </p>
            <p className="mt-0.5 text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
              {orgName}
            </p>
            <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
              {divName}
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {reportSubtitle}
            </p>
          </div>
          <img
            src={previewLogo}
            alt="الشعار الرسمي في الترويسة"
            referrerPolicy="no-referrer"
            className="h-16 w-16 rounded-xl border border-[#C89B3C]/50 object-cover bg-[#0B1F3A]"
          />
        </div>
      </section>

      {/* General Settings Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
          إعدادات الهوية والأمان ومسار البيانات
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="settings-company-name"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              اسم الشركة / الوزارة
            </label>
            <input
              id="settings-company-name"
              type="text"
              required
              disabled={!canManage}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="settings-authority-name"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              اسم الهيئة / الإدارة العامة
            </label>
            <input
              id="settings-authority-name"
              type="text"
              required
              disabled={!canManage}
              value={authorityName}
              onChange={(e) => setAuthorityName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="settings-org-name"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              اسم الجهة / القسم الأعلى
            </label>
            <input
              id="settings-org-name"
              type="text"
              required
              disabled={!canManage}
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="settings-div-name"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              اسم الشعبة
            </label>
            <input
              id="settings-div-name"
              type="text"
              required
              disabled={!canManage}
              value={divName}
              onChange={(e) => setDivName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <label
              htmlFor="settings-report-subtitle"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              العنوان الفرعي للتقارير الرسمية
            </label>
            <input
              id="settings-report-subtitle"
              type="text"
              required
              disabled={!canManage}
              value={reportSubtitle}
              onChange={(e) => setReportSubtitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="settings-autolock"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              مهلة القفل التلقائي (بالدقائق)
            </label>
            <input
              id="settings-autolock"
              type="number"
              min={1}
              max={240}
              required
              disabled={!canManage}
              value={autoLockMinutes}
              onChange={(e) => setAutoLockMinutes(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm tabular-nums text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="settings-datadir"
            className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            مسار حفظ قاعدة البيانات والمرفقات (خارج مجلد التنصيب)
          </label>
          <div className="flex gap-2">
            <input
              id="settings-datadir"
              type="text"
              dir="ltr"
              disabled={!canManage}
              value={dataDir}
              onChange={(e) => setDataDir(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-left text-xs font-mono-tabular text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
            {pvtApi.isElectronDesktop() && canManage ? (
              <button
                type="button"
                onClick={() => void handlePickFolder()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <FolderOpen className="h-4 w-4" />
                <span>استعراض</span>
              </button>
            ) : null}
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            تغيير المسار يعتمد عند إعادة تشغيل التطبيق ويحمي بيانات الشعبة أثناء
            التحديثات.
          </p>
        </div>

        {/* Phase 2 LAN PDF Access & Hydro-test Alert Window */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
              <h4 className="text-xs font-bold text-[#0B1F3A] dark:text-[#C89B3C]">
                إعدادات الوصول عبر الشبكة المحلية (LAN PDF) وتنبيهات الأسطوانات
              </h4>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={lanEnabled}
                onChange={(e) => setLanEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>تفعيل خادم LAN لفتح بطاقات وملفات PDF للعينات</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label
                htmlFor="settings-lan-port"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                منفذ خادم الشبكة المحلية (LAN Port)
              </label>
              <input
                id="settings-lan-port"
                type="number"
                min={1024}
                max={65535}
                disabled={!canManage}
                value={lanPort}
                onChange={(e) => setLanPort(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="settings-hydro-days"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                التنبيه المسبق لفحص الأسطوانات (أيام)
              </label>
              <input
                id="settings-hydro-days"
                type="number"
                min={1}
                max={365}
                disabled={!canManage}
                value={hydroAlertDays}
                onChange={(e) => setHydroAlertDays(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="settings-shared-folder"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                مسار المجلد المشترك (اختياري)
              </label>
              <input
                id="settings-shared-folder"
                type="text"
                dir="ltr"
                disabled={!canManage}
                value={lanSharedFolderUrl}
                onChange={(e) => setLanSharedFolderUrl(e.target.value)}
                placeholder="\\\\PVT-SERVER\\SamplesPDF"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-mono-tabular text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:bg-slate-900"
              />
            </div>
          </div>

          {settings.lan_urls && settings.lan_urls.length > 0 ? (
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              <p className="font-semibold mb-1">روابط الوصول المحلية المتاحة عند التفعيل:</p>
              <div className="flex flex-wrap gap-2" dir="ltr">
                {settings.lan_urls.map((url) => (
                  <span
                    key={url}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono-tabular text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {url}/lan/sample/&lt;SAMPLE_NUMBER&gt;/pdf
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {canManage ? (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E]"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
            </button>
          </div>
        ) : null}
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
