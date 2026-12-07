import { Eye, EyeOff, Lock, Moon, Sun } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type { AuthenticatedSession, BootStatus } from '../../types/domain.ts';
import { DEFAULT_DIVISION_CREST } from '../../utils/formatters.ts';

interface LoginScreenProps {
  bootStatus: BootStatus;
  isDark: boolean;
  onToggleTheme: () => void;
  onLoggedIn: (session: AuthenticatedSession) => void;
}

export function LoginScreen({
  bootStatus,
  isDark,
  onToggleTheme,
  onLoggedIn,
}: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const session = await pvtApi.login(username.trim(), password);
      onLoggedIn(session);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('تعذر تسجيل الدخول. يرجى التحقق من البيانات.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-8 text-slate-900 dark:bg-[#08111E] dark:text-slate-100 flex flex-col items-center justify-center relative">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={isDark ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
        className="absolute top-5 left-5 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        {isDark ? <Sun className="h-4 w-4 text-[#C89B3C]" /> : <Moon className="h-4 w-4 text-[#0B1F3A]" />}
        <span>{isDark ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
      </button>

      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#0F1D32]">
        <div className="bg-[#0B1F3A] px-7 py-6 text-center text-white">
          <img
            src={logoSrc}
            alt="شعار شعبة الموائع المكمنية"
            referrerPolicy="no-referrer"
            className="mx-auto mb-3 h-20 w-20 rounded-xl border border-[#C89B3C]/50 object-cover bg-[#08111E]"
          />
          <h1 className="text-lg font-bold text-white">
            نظام الإدارة المتكامل لشعبة الموائع المكمنية (PVT)
          </h1>
          <p className="mt-1 text-xs font-medium text-[#C89B3C]">
            {bootStatus.divisionName}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-300">
            {bootStatus.organizationName}
          </p>
        </div>

        <div className="p-7">
          {errorMsg ? (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300"
            >
              {errorMsg}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                اسم المستخدم
              </label>
              <input
                id="login-username"
                type="text"
                dir="ltr"
                required
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="اسم المستخدم"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-left text-sm font-mono-tabular text-slate-900 focus:border-[#0B1F3A] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-[#C89B3C] dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                كلمة المرور
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2.5 pr-3.5 pl-10 text-left text-sm text-slate-900 focus:border-[#0B1F3A] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-[#C89B3C] dark:focus:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
                  }
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E] dark:hover:bg-[#d8ad4d]"
            >
              <Lock className="h-4 w-4" />
              <span>{submitting ? 'جاري التحقق...' : 'تسجيل الدخول'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
