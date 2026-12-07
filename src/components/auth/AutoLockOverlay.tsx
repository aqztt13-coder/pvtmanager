import { KeyRound, LogOut, ShieldAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type { AuthenticatedSession, BootStatus } from '../../types/domain.ts';
import { DEFAULT_DIVISION_CREST } from '../../utils/formatters.ts';

interface AutoLockOverlayProps {
  session: AuthenticatedSession;
  bootStatus: BootStatus;
  onUnlocked: (updatedSession: AuthenticatedSession) => void;
  onLogout: () => void;
}

export function AutoLockOverlay({
  session,
  bootStatus,
  onUnlocked,
  onLogout,
}: AutoLockOverlayProps) {
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;

  async function handleUnlock(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const unlocked = await pvtApi.unlockSession(password);
      setPassword('');
      onUnlocked(unlocked);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('تعذر فتح قفل الجلسة.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#08111E]/95 px-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="شاشة القفل التلقائي للجلسة"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-white text-slate-900 shadow-2xl dark:bg-[#0F1D32] dark:text-slate-100">
        <div className="bg-[#0B1F3A] px-6 py-5 text-center text-white">
          <img
            src={logoSrc}
            alt="شعار الشعبة"
            referrerPolicy="no-referrer"
            className="mx-auto mb-3 h-16 w-16 rounded-xl border border-[#C89B3C]/50 object-cover"
          />
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
            <ShieldAlert className="h-4 w-4" />
            <span>الجلسة مقفلة لحماية البيانات</span>
          </div>
          <h2 className="mt-1.5 text-lg font-bold text-white">
            {session.user.full_name}
          </h2>
          <p className="text-xs text-slate-300">
            {session.user.role_name_ar} ·{' '}
            <span className="font-mono-tabular" dir="ltr">
              {session.user.username}
            </span>
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-4 p-6">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            أدخل كلمة المرور الخاصة بك لاستئناف العمل دون فقدان سياق الجلسة
            الحالية.
          </p>

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
            >
              {errorMsg}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="unlock-password"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              كلمة المرور
            </label>
            <input
              id="unlock-password"
              type="password"
              dir="ltr"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-left text-sm text-slate-900 focus:border-[#0B1F3A] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-[#C89B3C] dark:focus:bg-slate-900"
            />
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E] dark:hover:bg-[#d8ad4d]"
            >
              <KeyRound className="h-4 w-4" />
              <span>{submitting ? 'جاري التحقق...' : 'فتح قفل الجلسة'}</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>تسجيل الخروج والتبديل لحساب آخر</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
