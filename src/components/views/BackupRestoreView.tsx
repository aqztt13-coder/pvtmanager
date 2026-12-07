import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Clock,
  FolderOpen,
  HardDriveDownload,
  RefreshCw,
  Save,
  ShieldCheck,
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
  BackupHistoryRecord,
  BackupIntegrityResult,
  SystemSettingsPayload,
} from '../../types/domain.ts';
import {
  formatBytesSize,
  formatIraqiDateTime,
  readFileAsBase64,
} from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';

interface BackupRestoreViewProps {
  session: AuthenticatedSession;
  onRestored: () => Promise<void>;
}

const BACKUP_TYPE_LABELS: Record<'manual' | 'auto', string> = {
  manual: 'نسخة يدوية',
  auto: 'نسخة مجدولة تلقائياً',
};

const BACKUP_STATUS_LABELS: Record<BackupHistoryRecord['status'], string> = {
  completed: 'مكتملة',
  verified: 'تم التحقق من سلامتها',
  restored: 'تمت الاستعادة منها',
  failed: 'فشلت',
};

export function BackupRestoreView({
  session,
  onRestored,
}: BackupRestoreViewProps) {
  const { showToast } = useToast();
  const externalZipRef = useRef<HTMLInputElement | null>(null);

  const canManageBackups = session.permissions.includes('backup.manage');
  const isManager =
    session.user.role_code === 'manager' &&
    session.permissions.includes('backup.manage');
  const canViewSettings = session.permissions.includes('settings.view');
  const canManageSettings =
    canViewSettings && session.permissions.includes('settings.manage');

  const [history, setHistory] = useState<BackupHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Manual backup creation
  const [manualDir, setManualDir] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [creating, setCreating] = useState(false);

  // Scheduled auto-backup config
  const [loadedSettings, setLoadedSettings] =
    useState<SystemSettingsPayload | null>(null);
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [intervalHours, setIntervalHours] = useState(24);
  const [autoTargetDir, setAutoTargetDir] = useState('');
  const [retentionCount, setRetentionCount] = useState(10);
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Verification modal state
  const [verifying, setVerifying] = useState(false);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [verifyResult, setVerifyResult] =
    useState<BackupIntegrityResult | null>(null);

  // Restore modal state
  const [restoreTarget, setRestoreTarget] = useState<{
    backupId?: number;
    archivePath?: string;
    archiveBase64?: string;
    filename: string;
  } | null>(null);
  const [restoreIntegrity, setRestoreIntegrity] =
    useState<BackupIntegrityResult | null>(null);
  const [restoreAck, setRestoreAck] = useState(false);
  const [restorePhrase, setRestorePhrase] = useState('');
  const [restoring, setRestoring] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [backupsRes, settingsRes] = await Promise.all([
        pvtApi.listBackups(),
        canViewSettings ? pvtApi.getSettings() : Promise.resolve(null),
      ]);
      setHistory(backupsRes);
      if (settingsRes) {
        setLoadedSettings(settingsRes);
        setAutoEnabled(settingsRes.backup_auto_enabled);
        setIntervalHours(settingsRes.backup_interval_hours);
        setAutoTargetDir(settingsRes.backup_target_dir);
        setRetentionCount(settingsRes.backup_retention_count);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'تعذر تحميل سجل النسخ الاحتياطية.'
      );
    } finally {
      setLoading(false);
    }
  }, [canViewSettings]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handlePickManualDir() {
    try {
      const picked = await pvtApi.pickDirectory();
      if (picked) setManualDir(picked);
    } catch (err) {
      showToast(
        'error',
        'تعذر اختيار مجلد النسخ الاحتياطي',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handlePickAutoDir() {
    try {
      const picked = await pvtApi.pickDirectory();
      if (picked) setAutoTargetDir(picked);
    } catch (err) {
      showToast(
        'error',
        'تعذر اختيار مجلد النسخ الاحتياطي التلقائي',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleCreateBackup(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await pvtApi.createBackup({
        targetDir: manualDir.trim() || undefined,
        notes: manualNotes.trim() || undefined,
      });
      setManualNotes('');
      showToast('success', `تم إنشاء النسخة الاحتياطية بنجاح: ${created.filename}`);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'فشل إنشاء النسخة الاحتياطية',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveSchedule(e: FormEvent) {
    e.preventDefault();
    if (!loadedSettings || !canManageSettings) return;
    setSavingSchedule(true);
    try {
      const updated = await pvtApi.updateSettings({
        company_name: loadedSettings.company_name,
        authority_name: loadedSettings.authority_name,
        organization_name: loadedSettings.organization_name,
        division_name: loadedSettings.division_name,
        report_header_subtitle: loadedSettings.report_header_subtitle,
        auto_lock_minutes: loadedSettings.auto_lock_minutes,
        data_dir: loadedSettings.data_dir,
        lan_server_enabled: loadedSettings.lan_server_enabled,
        lan_server_port: loadedSettings.lan_server_port,
        lan_shared_folder_url: loadedSettings.lan_shared_folder_url,
        hydro_alert_days: loadedSettings.hydro_alert_days,
        backup_auto_enabled: autoEnabled,
        backup_interval_hours: intervalHours,
        backup_target_dir: autoTargetDir,
        backup_retention_count: retentionCount,
      });
      setLoadedSettings(updated);
      showToast('success', 'تم حفظ إعدادات النسخ الاحتياطي التلقائي المجدول');
    } catch (err) {
      showToast(
        'error',
        'تعذر حفظ إعدادات الجدولة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleVerifyTarget(target: {
    backupId?: number;
    archivePath?: string;
    archiveBase64?: string;
    filename?: string;
  }) {
    setVerifying(true);
    try {
      const result = await pvtApi.verifyBackup(target);
      setVerifyResult(result);
      setVerifyModalOpen(true);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'تعذر فحص سلامة الأرشيف',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setVerifying(false);
    }
  }

  async function handleOpenRestoreModal(target: {
    backupId?: number;
    archivePath?: string;
    archiveBase64?: string;
    filename: string;
  }) {
    setVerifying(true);
    try {
      const check = await pvtApi.verifyBackup({
        backupId: target.backupId,
        archivePath: target.archivePath,
        archiveBase64: target.archiveBase64,
        filename: target.filename,
      });
      setRestoreTarget(target);
      setRestoreIntegrity(check);
      setRestoreAck(false);
      setRestorePhrase('');
    } catch (err) {
      showToast(
        'error',
        'تعذر فحص النسخة الاحتياطية قبل الاستعادة',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setVerifying(false);
    }
  }

  async function handlePickExternalZipDesktop(mode: 'verify' | 'restore') {
    try {
      const path = await pvtApi.pickBackupFile();
      if (!path) return;
      const filename = path.split(/[/\\]/).pop() || path;
      if (mode === 'verify') {
        await handleVerifyTarget({ archivePath: path, filename });
      } else {
        await handleOpenRestoreModal({ archivePath: path, filename });
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر اختيار ملف النسخة الاحتياطية',
        err instanceof ApiClientError ? err.message : undefined
      );
    }
  }

  async function handleExternalZipFileChange(
    e: ChangeEvent<HTMLInputElement>,
    mode: 'verify' | 'restore'
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const encoded = await readFileAsBase64(file);
      if (mode === 'verify') {
        await handleVerifyTarget({
          archiveBase64: encoded.base64,
          filename: encoded.filename,
        });
      } else {
        await handleOpenRestoreModal({
          archiveBase64: encoded.base64,
          filename: encoded.filename,
        });
      }
    } catch (err) {
      showToast(
        'error',
        'تعذر قراءة ملف النسخة الاحتياطية',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      if (externalZipRef.current) externalZipRef.current.value = '';
    }
  }

  const [externalMode, setExternalMode] = useState<'verify' | 'restore'>('verify');

  async function handleConfirmRestore(e: FormEvent) {
    e.preventDefault();
    if (!restoreTarget) return;
    if (!restoreIntegrity?.valid) {
      showToast('error', 'لا يمكن استعادة نسخة احتياطية لم تجتز فحص السلامة.');
      return;
    }
    if (!restoreAck || restorePhrase.trim() !== 'CONFIRM_RESTORE') {
      showToast('error', 'يرجى تأكيد فهم المخاطر وكتابة عبارة CONFIRM_RESTORE بدقة.');
      return;
    }

    setRestoring(true);
    try {
      const res = await pvtApi.restoreBackup({
        backupId: restoreTarget.backupId,
        archivePath: restoreTarget.archivePath,
        archiveBase64: restoreTarget.archiveBase64,
        filename: restoreTarget.filename,
        confirmPhrase: restorePhrase.trim(),
      });
      setRestoreTarget(null);
      setRestoreIntegrity(null);
      setRestorePhrase('');
      showToast('success', res.message || 'تمت استعادة البيانات بنجاح');
      await onRestored();
      await loadData();
    } catch (err) {
      showToast(
        'error',
        'فشلت عملية استعادة البيانات',
        err instanceof ApiClientError ? err.message : undefined
      );
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Action & Schedule Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Manual Backup Card */}
        <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <HardDriveDownload className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
            <h2 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
              إنشاء نسخة احتياطية شاملة (ZIP + SHA-256)
            </h2>
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            تتضمن النسخة الاحتياطية لقطة متسقة من قاعدة بيانات SQLite وكامل مجلد المرفقات والوثائق والشعارات مع ملف تحقق بالبصمة الرقمية SHA-256.
          </p>

          {canManageBackups ? (
            <form onSubmit={handleCreateBackup} className="space-y-3">
              <div>
                <label
                  htmlFor="manual-backup-dir"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  مجلد الحفظ (اختياري — يُحفظ في مجلد النسخ الافتراضي عند الترك فارغاً)
                </label>
                <div className="flex gap-2">
                  <input
                    id="manual-backup-dir"
                    type="text"
                    dir="ltr"
                    value={manualDir}
                    onChange={(e) => setManualDir(e.target.value)}
                    placeholder="المسار الافتراضي للنسخ الاحتياطية"
                    className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-xs font-mono-tabular text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {pvtApi.isElectronDesktop() ? (
                    <button
                      type="button"
                      onClick={() => void handlePickManualDir()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <FolderOpen className="h-4 w-4" />
                      <span>اختيار مجلد</span>
                    </button>
                  ) : null}
                </div>
              </div>

              <div>
                <label
                  htmlFor="manual-backup-notes"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  ملاحظات النسخة الاحتياطية
                </label>
                <input
                  id="manual-backup-notes"
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="مثال: نسخة شهرية قبل تحديث المختبر"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={externalZipRef}
                    type="file"
                    accept=".zip"
                    onChange={(e) => void handleExternalZipFileChange(e, externalMode)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => {
                      if (pvtApi.isElectronDesktop()) {
                        void handlePickExternalZipDesktop('verify');
                      } else {
                        setExternalMode('verify');
                        externalZipRef.current?.click();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>فحص ملف ZIP خارجي</span>
                  </button>

                  {isManager ? (
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => {
                        if (pvtApi.isElectronDesktop()) {
                          void handlePickExternalZipDesktop('restore');
                        } else {
                          setExternalMode('restore');
                          externalZipRef.current?.click();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300 whitespace-nowrap"
                    >
                      <Upload className="h-4 w-4" />
                      <span>استعادة من ملف خارجي</span>
                    </button>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E] whitespace-nowrap"
                >
                  <HardDriveDownload className="h-4 w-4" />
                  <span>{creating ? 'جاري النسخ...' : 'إنشاء نسخة احتياطية الآن'}</span>
                </button>
              </div>
            </form>
          ) : (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              صلاحية إنشاء أو استعادة النسخ الاحتياطية محصورة بالمدير والمخولين. يمكنك عرض سجل النسخ وفحص سلامتها.
            </p>
          )}
        </section>

        {/* Scheduled Auto-Backup Card */}
        <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#0B1F3A] dark:text-[#C89B3C]" />
              <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                جدولة النسخ الاحتياطي التلقائي
              </h3>
            </div>
            {loadedSettings?.last_auto_backup_at ? (
              <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                آخر نسخة تلقائية: {formatIraqiDateTime(loadedSettings.last_auto_backup_at)}
              </span>
            ) : null}
          </div>

          {canViewSettings && loadedSettings ? (
            <form onSubmit={handleSaveSchedule} className="space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  disabled={!canManageSettings}
                  checked={autoEnabled}
                  onChange={(e) => setAutoEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>تفعيل النسخ الاحتياطي التلقائي المجدول في الخلفية</span>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="backup-interval-hours"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    التكرار كل (ساعة)
                  </label>
                  <input
                    id="backup-interval-hours"
                    type="number"
                    min={1}
                    max={720}
                    disabled={!canManageSettings}
                    value={intervalHours}
                    onChange={(e) => setIntervalHours(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs tabular-nums text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="backup-retention-count"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    الحد الأقصى للنسخ التلقائية المحتفظ بها
                  </label>
                  <input
                    id="backup-retention-count"
                    type="number"
                    min={1}
                    max={100}
                    disabled={!canManageSettings}
                    value={retentionCount}
                    onChange={(e) => setRetentionCount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs tabular-nums text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auto-backup-dir"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  مجلد حفظ النسخ التلقائية (اختياري)
                </label>
                <div className="flex gap-2">
                  <input
                    id="auto-backup-dir"
                    type="text"
                    dir="ltr"
                    disabled={!canManageSettings}
                    value={autoTargetDir}
                    onChange={(e) => setAutoTargetDir(e.target.value)}
                    placeholder="مجلد backups داخل مسار البيانات"
                    className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left text-xs font-mono-tabular text-slate-900 focus:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {pvtApi.isElectronDesktop() && canManageSettings ? (
                    <button
                      type="button"
                      onClick={() => void handlePickAutoDir()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <FolderOpen className="h-4 w-4" />
                      <span>استعراض</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {canManageSettings ? (
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={savingSchedule}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E] whitespace-nowrap"
                  >
                    <Save className="h-4 w-4" />
                    <span>
                      {savingSchedule ? 'جاري الحفظ...' : 'حفظ إعدادات الجدولة'}
                    </span>
                  </button>
                </div>
              ) : null}
            </form>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              إعدادات جدولة النسخ التلقائي متاحة لحسابات إدارة النظام فقط.
            </p>
          )}
        </section>
      </div>

      {/* Backup History Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
              سجل النسخ الاحتياطية المسجلة
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              يتم فحص سلامة الأرشيف (بصمة SHA-256 وفحص SQLite integrity_check) قبل السماح بأي استعادة.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>تحديث السجل</span>
          </button>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            جاري تحميل سجل النسخ الاحتياطية...
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-center text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        ) : history.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            لا توجد نسخ احتياطية مسجلة حتى الآن. أنشئ أول نسخة احتياطية لضمان أمان بيانات الشعبة.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950/70 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5 text-right font-bold">اسم الملف</th>
                  <th className="px-3 py-2.5 text-right font-bold">النوع</th>
                  <th className="px-3 py-2.5 text-right font-bold">الحجم</th>
                  <th className="px-3 py-2.5 text-right font-bold">المرفقات</th>
                  <th className="px-3 py-2.5 text-right font-bold">بصمة القاعدة (SHA-256)</th>
                  <th className="px-3 py-2.5 text-right font-bold">الحالة</th>
                  <th className="px-3 py-2.5 text-right font-bold">التاريخ</th>
                  <th className="px-3 py-2.5 text-right font-bold">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
                {history.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-2.5 font-mono-tabular" dir="ltr">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {item.filename}
                      </span>
                      {!item.exists_on_disk ? (
                        <span className="mr-2 text-[11px] font-sans text-red-600 dark:text-red-400">
                          (غير موجود على القرص)
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                      {BACKUP_TYPE_LABELS[item.backup_type]}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-700 dark:text-slate-300">
                      {formatBytesSize(item.size_bytes)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-700 dark:text-slate-300">
                      {item.files_count} ملف
                    </td>
                    <td
                      className="px-3 py-2.5 font-mono-tabular text-slate-500 dark:text-slate-400"
                      dir="ltr"
                      title={item.db_sha256}
                    >
                      {item.db_sha256 ? `${item.db_sha256.slice(0, 14)}…` : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`font-semibold ${
                          item.status === 'failed'
                            ? 'text-red-600 dark:text-red-400'
                            : item.status === 'verified' ||
                                item.status === 'restored'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-[#0B1F3A] dark:text-[#C89B3C]'
                        }`}
                      >
                        {BACKUP_STATUS_LABELS[item.status]}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-500 dark:text-slate-400">
                      {formatIraqiDateTime(item.created_at)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={verifying || !item.exists_on_disk}
                          onClick={() =>
                            void handleVerifyTarget({
                              backupId: item.id,
                              filename: item.filename,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>فحص السلامة</span>
                        </button>

                        {isManager ? (
                          <button
                            type="button"
                            disabled={verifying || !item.exists_on_disk}
                            onClick={() =>
                              void handleOpenRestoreModal({
                                backupId: item.id,
                                filename: item.filename,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 whitespace-nowrap"
                          >
                            <ArchiveRestore className="h-3.5 w-3.5" />
                            <span>استعادة</span>
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Integrity Verification Result Modal */}
      <Modal
        open={verifyModalOpen && Boolean(verifyResult)}
        onClose={() => setVerifyModalOpen(false)}
        title="نتيجة فحص سلامة النسخة الاحتياطية"
        maxWidthClass="max-w-lg"
      >
        {verifyResult ? (
          <div className="space-y-4 text-xs">
            <div
              className={`flex items-start gap-3 rounded-lg border p-3.5 ${
                verifyResult.valid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200'
              }`}
            >
              {verifyResult.valid ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
              )}
              <div>
                <p className="font-bold">
                  {verifyResult.valid
                    ? 'النسخة الاحتياطية سليمة وصالحة للاستعادة بالكامل'
                    : 'فشل فحص سلامة النسخة الاحتياطية'}
                </p>
                <p className="mt-0.5 font-mono-tabular" dir="ltr">
                  {verifyResult.archiveFilename}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <div>
                <span className="text-slate-500">فحص SQLite (integrity_check):</span>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-white" dir="ltr">
                  {verifyResult.sqliteIntegrityCheck}
                </p>
              </div>
              <div>
                <span className="text-slate-500">تطابق بصمة SHA-256:</span>
                <p className="font-bold text-slate-900 dark:text-white">
                  {verifyResult.dbSha256Match ? 'متطابقة 100%' : 'غير متطابقة'}
                </p>
              </div>
              <div>
                <span className="text-slate-500">الترحيلات المطبقة:</span>
                <p className="font-bold tabular-nums text-slate-900 dark:text-white">
                  {verifyResult.appliedMigrationsCount}
                </p>
              </div>
              <div>
                <span className="text-slate-500">المرفقات المفحوصة:</span>
                <p className="font-bold tabular-nums text-slate-900 dark:text-white">
                  {verifyResult.filesChecked} ملف
                </p>
              </div>
            </div>

            {verifyResult.issues.length > 0 ? (
              <ul className="space-y-1 rounded-lg border border-red-200 bg-red-50/70 p-3 text-red-700 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300">
                {verifyResult.issues.map((issue, i) => (
                  <li key={i}>• {issue}</li>
                ))}
              </ul>
            ) : null}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setVerifyModalOpen(false)}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-white dark:bg-[#C89B3C] dark:text-[#08111E]"
              >
                إغلاق
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Manager-Confirmed Restore Modal */}
      <Modal
        open={Boolean(restoreTarget)}
        onClose={() => {
          if (!restoring) setRestoreTarget(null);
        }}
        title="تأكيد استعادة النظام من نسخة احتياطية"
        maxWidthClass="max-w-lg"
      >
        {restoreTarget && restoreIntegrity ? (
          <form onSubmit={handleConfirmRestore} className="space-y-4 text-xs">
            <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-bold">تنبيه إداري هام قبل الاستعادة</p>
                <p className="leading-relaxed">
                  سيتم استبدال قاعدة البيانات الحالية ومجلد المرفقات بمحتويات الأرشيف{' '}
                  <span dir="ltr" className="font-mono-tabular font-bold">
                    {restoreTarget.filename}
                  </span>
                  ، مع إنشاء لقطة أمان تلقائية للوضع الحالي قبل الاستبدال.
                </p>
              </div>
            </div>

            <div
              className={`rounded-lg border p-3 ${
                restoreIntegrity.valid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200'
              }`}
            >
              <p className="font-bold">
                حالة فحص السلامة:{' '}
                {restoreIntegrity.valid
                  ? `سليمة (${restoreIntegrity.sqliteIntegrityCheck} · ${restoreIntegrity.filesChecked} ملف)`
                  : 'غير صالحة للاستعادة'}
              </p>
              {restoreIntegrity.issues.length > 0 ? (
                <p className="mt-1">{restoreIntegrity.issues.join(' | ')}</p>
              ) : null}
            </div>

            <label className="flex items-start gap-2 font-semibold text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={restoreAck}
                onChange={(e) => setRestoreAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
              <span>
                أقر بأنني المدير المخول وأدرك أن البيانات المسجلة بعد تاريخ هذه النسخة سيتم استبدالها.
              </span>
            </label>

            <div>
              <label
                htmlFor="restore-confirm-phrase"
                className="mb-1.5 block font-semibold text-slate-700 dark:text-slate-300"
              >
                اكتب العبارة التالية للتأكيد:{' '}
                <span dir="ltr" className="font-mono-tabular font-bold text-red-600 dark:text-red-400">
                  CONFIRM_RESTORE
                </span>
              </label>
              <input
                id="restore-confirm-phrase"
                type="text"
                dir="ltr"
                required
                value={restorePhrase}
                onChange={(e) => setRestorePhrase(e.target.value)}
                placeholder="CONFIRM_RESTORE"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-left font-mono-tabular text-sm text-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setRestoreTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 font-semibold dark:border-slate-700"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={
                  restoring ||
                  !restoreIntegrity.valid ||
                  !restoreAck ||
                  restorePhrase.trim() !== 'CONFIRM_RESTORE'
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <ArchiveRestore className="h-4 w-4" />
                <span>{restoring ? 'جاري الاستعادة...' : 'تأكيد استعادة البيانات'}</span>
              </button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
