import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiClientError, pvtApi } from '../../api/client.ts';
import type { AuthenticatedSession, BootStatus } from '../../types/domain.ts';
import { DEFAULT_DIVISION_CREST } from '../../utils/formatters.ts';

interface FirstRunSetupScreenProps {
  bootStatus: BootStatus;
  onCompleted: (session: AuthenticatedSession) => void;
}

export function FirstRunSetupScreen({
  bootStatus,
  onCompleted,
}: FirstRunSetupScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [divisionName, setDivisionName] = useState(
    bootStatus.divisionName || 'شعبة الموائع المكمنية (PVT)'
  );
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const logoSrc = bootStatus.logoDataUrl || DEFAULT_DIVISION_CREST;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg('كلمة المرور وتأكيد كلمة المرور غير متطابقتين.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await pvtApi.firstRunSetup({
        username: username.trim(),
        password,
        confirmPassword,
        fullName: fullName.trim(),
        divisionName: divisionName.trim(),
      });
      onCompleted(session);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('تعذر إتمام التهيئة الأولية. يرجى المحاولة مجدداً.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-8 text-slate-900 dark:bg-[#08111E] dark:text-slate-100 flex items-center justify-center">
      <div className="w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#0F1D32] grid grid-cols-1 lg:grid-cols-12">
        {/* Institutional Identity Panel */}
        <div className="lg:col-span-5 bg-[#0B1F3A] text-white p-8 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <img
                src={logoSrc}
                alt="شعار شعبة الموائع المكمنية"
                referrerPolicy="no-referrer"
                className="h-16 w-16 rounded-xl border border-[#C89B3C]/40 object-cover bg-[#08111E]"
              />
              <div>
                <p className="text-xs font-semibold text-[#C89B3C]">
                  التشغيل الأول للنظام
                </p>
                <h1 className="text-lg font-bold leading-snug text-white">
                  نظام الإدارة المتكامل لشعبة الموائع المكمنية (PVT)
                </h1>
              </div>
            </div>

            <div className="border-t border-white/10 pt-5 space-y-3 text-sm text-slate-200 leading-relaxed">
              <p className="font-semibold text-[#C89B3C]">
                {bootStatus.organizationName}
              </p>
              <p>
                قاعدة البيانات المحلية خالية من الحسابات حالياً. يرجى إنشاء حساب
                المدير الرئيسي لبدء تشغيل النظام وتأمين الوصول إلى بيانات الشعبة.
              </p>
            </div>
          </div>

          <div className="mt-8 space-y-2.5 border-t border-white/10 pt-5 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#C89B3C] shrink-0" />
              <span>تشفير كلمات المرور بخوارزمية scrypt المحصنة</span>
            </div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#C89B3C] shrink-0" />
              <span>تخزين محلي مستقل 100% دون اتصال بالإنترنت</span>
            </div>
          </div>
        </div>

        {/* Setup Form */}
        <div className="lg:col-span-7 p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-[#0B1F3A] dark:text-white">
              إعداد حساب المدير الأول
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              يُمنح هذا الحساب صلاحيات الإدارة الكاملة ولا تظهر هذه الشاشة مجدداً
              بعد الحفظ.
            </p>
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300"
            >
              {errorMsg}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="setup-full-name"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                الاسم الكامل للمدير
              </label>
              <input
                id="setup-full-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: د. مهند كريم الجبوري"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B1F3A] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-[#C89B3C] dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="setup-division"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                اسم الشعبة / الجهة الرسمية
              </label>
              <input
                id="setup-division"
                type="text"
                required
                value={divisionName}
                onChange={(e) => setDivisionName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B1F3A] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-[#C89B3C] dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="setup-username"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                اسم المستخدم (أحرف إنجليزية وأرقام)
              </label>
              <input
                id="setup-username"
                type="text"
                dir="ltr"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="pvt_manager"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-left text-sm font-mono-tabular text-slate-900 focus:border-[#0B1F3A] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-[#C89B3C] dark:focus:bg-slate-900"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="setup-password"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    id="setup-password"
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

              <div>
                <label
                  htmlFor="setup-confirm-password"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  تأكيد كلمة المرور
                </label>
                <input
                  id="setup-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-left text-sm text-slate-900 focus:border-[#0B1F3A] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-[#C89B3C]"
                />
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              متطلبات الأمان: 8 خانات كحد أدنى تحتوي على حروف إنجليزية وأرقام.
            </p>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#0B1F3A] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#14335C] disabled:opacity-60 dark:bg-[#C89B3C] dark:text-[#08111E] dark:hover:bg-[#d8ad4d]"
              >
                {submitting
                  ? 'جاري تهيئة النظام وإنشاء الحساب...'
                  : 'اعتماد حساب المدير والدخول للنظام'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
