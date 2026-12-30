import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import {
  validateResetPasswordForm,
  validateSignInForm,
  validateSignUpForm,
} from '../storage/authLogic';
import {
  sendPasswordResetEmail,
  signInWithEmail,
  signUpWithEmail,
} from '../storage/cloudSync';
import {
  loadSessionDurationPreference,
  saveSessionDurationPreference,
  SESSION_DURATION_OPTIONS,
} from '../storage/offlineSession';
import type { AuthUser, SessionDurationDays } from '../types';

type AuthView = 'signin' | 'signup' | 'reset';

interface AuthScreenProps {
  isOnline?: boolean;
  forcedLogoutMessage?: string | null;
  onAuthenticated: (user: AuthUser, durationDays: SessionDurationDays) => void;
}

export function AuthScreen({
  isOnline = true,
  forcedLogoutMessage = null,
  onAuthenticated,
}: AuthScreenProps) {
  const [view, setView] = useState<AuthView>('signin');
  const [sessionDuration, setSessionDuration] = useState<SessionDurationDays>(
    () => loadSessionDurationPreference()
  );

  const handleDurationChange = (next: SessionDurationDays) => {
    setSessionDuration(next);
    saveSessionDurationPreference(next);
  };

  // Sign In state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Sign Up state
  const [workshopName, setWorkshopName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirm, setSignupConfirm] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [showSignupConfirm, setShowSignupConfirm] = useState(false);

  // Reset Password state
  const [resetEmail, setResetEmail] = useState('');

  // Feedback state
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [confirmationSentEmail, setConfirmationSentEmail] = useState<string | null>(
    null
  );

  const switchView = (next: AuthView) => {
    setView(next);
    setErrorMessage(null);
    setErrorDetail(null);
    setSuccessMessage(null);
    setConfirmationSentEmail(null);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorDetail(null);
    setSuccessMessage(null);

    const validationError = validateSignInForm(loginEmail, loginPassword);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    if (!isOnline) {
      setErrorMessage(
        'يتطلب تسجيل الدخول لأول مرة (أو بعد تسجيل الخروج) اتصالاً بالإنترنت للتحقق من حسابك.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await signInWithEmail(loginEmail, loginPassword);
      if (!result.ok) {
        setErrorMessage(result.error ?? 'تعذر تسجيل الدخول.');
        setErrorDetail(result.errorDetail ?? null);
        return;
      }
      if (result.user) {
        saveSessionDurationPreference(sessionDuration);
        onAuthenticated(result.user, sessionDuration);
      }
    } catch (err) {
      console.error('[AuthScreen] Unexpected sign-in error:', err);
      setErrorMessage('تعذر الاتصال بالخادم. يرجى المحاولة مرة أخرى.');
      setErrorDetail(err instanceof Error ? err.message : null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorDetail(null);
    setSuccessMessage(null);
    setConfirmationSentEmail(null);

    const validationError = validateSignUpForm(
      workshopName,
      signupEmail,
      signupPassword,
      signupConfirm
    );
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    if (!isOnline) {
      setErrorMessage(
        'يتطلب إنشاء حساب جديد اتصالاً بالإنترنت للتحقق والتسجيل.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUpWithEmail(
        workshopName,
        signupEmail,
        signupPassword
      );
      if (!result.ok) {
        setErrorMessage(result.error ?? 'تعذر إنشاء الحساب.');
        setErrorDetail(result.errorDetail ?? null);
        return;
      }

      if (result.needsEmailConfirmation) {
        setConfirmationSentEmail(signupEmail.trim());
        setSuccessMessage(
          result.message ??
            'تم إنشاء الحساب بنجاح! يرجى فتح بريدك الإلكتروني لتأكيد الحساب ثم تسجيل الدخول.'
        );
        setSignupPassword('');
        setSignupConfirm('');
        return;
      }

      if (result.user) {
        saveSessionDurationPreference(sessionDuration);
        onAuthenticated(result.user, sessionDuration);
      }
    } catch (err) {
      console.error('[AuthScreen] Unexpected sign-up error:', err);
      setErrorMessage('تعذر إنشاء الحساب. تحقق من اتصالك بالإنترنت.');
      setErrorDetail(err instanceof Error ? err.message : null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorDetail(null);
    setSuccessMessage(null);

    const validationError = validateResetPasswordForm(resetEmail);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const result = await sendPasswordResetEmail(resetEmail);
      if (!result.ok) {
        setErrorMessage(result.error ?? 'تعذر إرسال رابط إعادة التعيين.');
        setErrorDetail(result.errorDetail ?? null);
        return;
      }
      setSuccessMessage(
        result.message ??
          'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.'
      );
    } catch (err) {
      console.error('[AuthScreen] Unexpected password-reset error:', err);
      setErrorMessage('تعذر الاتصال بالخادم. يرجى المحاولة لاحقاً.');
      setErrorDetail(err instanceof Error ? err.message : null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900 grid grid-cols-1 lg:grid-cols-12">
      {/* Right (RTL Start) Architectural Brand & Privacy Panel */}
      <aside className="lg:col-span-5 bg-slate-900 text-white px-6 py-8 sm:px-10 lg:px-12 lg:py-14 flex flex-col justify-between relative overflow-hidden">
        {/* Subtle precision architectural grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #f59e0b 1px, transparent 1px), linear-gradient(to bottom, #f59e0b 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        <div className="relative z-10 space-y-8">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <Wrench className="w-6 h-6" />
            </div>
            <div>
              <div className="text-base sm:text-lg font-bold tracking-tight text-white">
                منظومة ورشة الألمنيوم والمطابخ
              </div>
              <div className="text-xs text-slate-400">
                إدارة المقاسات · القص الذكي · الفواتير والأرباح
              </div>
            </div>
          </div>

          <div className="space-y-4 max-w-md">
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold leading-tight text-white [text-wrap:balance]">
              حساب خاص وآمن لإدارة ورشتك من أي جهاز
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              سجّل الدخول أو أنشئ حساباً جديداً لورشتك لتحفظ مشاريعك، قياساتك، أسعارك،
              وفواتير زبائنك بخصوصية تامة ومزامنة تلقائية بين الجوال والكمبيوتر.
            </p>
          </div>

          <div className="hidden lg:grid grid-cols-1 gap-5 pt-4 border-t border-slate-800">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 text-amber-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  خصوصية تامة وعزل كامل للبيانات
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  كل حساب معزول بالكامل سحابياً ومحلياً ولا يمكن لأي مستخدم آخر الاطلاع
                  على مشاريعك أو أسعارك.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 text-amber-400 flex items-center justify-center shrink-0">
                <Cloud className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  مزامنة لحظية بين الجوال والكمبيوتر
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  خذ المقاسات في الموقع من جوالك، وافتح الفاتورة وتفصيل القص الذكي
                  مباشرة على حاسوب الورشة.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 text-amber-400 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  حماية الأجهزة المشتركة عند تسجيل الخروج
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  تُمسح الجلسة والبيانات النشطة من الذاكرة فور تسجيل الخروج لحماية
                  معلومات عملائك.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 hidden lg:block pt-8 border-t border-slate-800/80 text-xs text-slate-400">
          جميع بيانات ورشتك ومشاريعك محمية ومعزولة بالكامل لحسابك الشخصي فقط
        </div>
      </aside>

      {/* Left (RTL End) Authentication Form Panel */}
      <main className="lg:col-span-7 flex flex-col items-center justify-center px-4 py-8 sm:px-8 lg:px-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          {/* Mode Switcher (Sign In / Sign Up) */}
          {view !== 'reset' ? (
            <div className="space-y-4">
              <div
                role="tablist"
                aria-label="وضع الحساب"
                className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'signin'}
                  onClick={() => switchView('signin')}
                  className={`py-2.5 px-3 text-sm font-bold rounded-lg transition-colors whitespace-nowrap ${
                    view === 'signin'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'signup'}
                  onClick={() => switchView('signup')}
                  className={`py-2.5 px-3 text-sm font-bold rounded-lg transition-colors whitespace-nowrap ${
                    view === 'signup'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  إنشاء حساب جديد
                </button>
              </div>

              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  {view === 'signin'
                    ? 'مرحباً بعودتك'
                    : 'أنشئ حساب ورشتك الخاص'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  {view === 'signin'
                    ? 'أدخل بريدك الإلكتروني وكلمة المرور للوصول إلى مشاريعك الخاصة.'
                    : 'سجّل بيانات ورشتك للبدء بحفظ ومزامنة مشاريعك بخصوصية كاملة.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => switchView('signin')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 transition-colors"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>العودة إلى تسجيل الدخول</span>
              </button>
              <h2 className="text-xl font-extrabold text-slate-900 pt-1">
                استعادة كلمة المرور
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                أدخل بريدك الإلكتروني المسجّل وسنرسل لك رابطاً آمناً لإعادة تعيين كلمة
                المرور.
              </p>
            </div>
          )}

          {/* Forced Logout / Suspended Notice */}
          {forcedLogoutMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-300 text-xs sm:text-sm text-red-950 font-semibold leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{forcedLogoutMessage}</span>
            </div>
          )}

          {/* Offline Notice on First Login / After Sign-Out */}
          {!isOnline && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs sm:text-sm text-amber-950 font-semibold leading-relaxed"
            >
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                أنت غير متصل بالإنترنت حالياً. يتطلب أول تسجيل دخول (أو الدخول بعد
                تسجيل الخروج) اتصالاً بالإنترنت للتحقق من حسابك، وبعدها يمكنك العمل
                دون اتصال بالكامل.
              </span>
            </div>
          )}

          {/* Error Banner */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800 font-semibold leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1">
                <div>{errorMessage}</div>
                {errorDetail && (
                  <div
                    dir="ltr"
                    className="text-[11px] font-mono-num font-medium text-red-700/90 text-left break-words bg-red-100/70 rounded-md px-2 py-1"
                  >
                    {errorDetail}
                  </div>
                )}
                {view === 'signin' &&
                  errorDetail?.toLowerCase().includes('invalid_credentials') && (
                    <div className="flex flex-wrap items-center gap-2 pt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSignupEmail(loginEmail.trim());
                          switchView('signup');
                        }}
                        className="text-[11px] font-bold text-slate-900 bg-white border border-red-200 hover:bg-red-100 px-2.5 py-1 rounded-lg transition-colors"
                      >
                        إنشاء حساب بهذا البريد
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(loginEmail.trim());
                          switchView('reset');
                        }}
                        className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 px-2.5 py-1 rounded-lg transition-colors"
                      >
                        إعادة تعيين كلمة المرور
                      </button>
                    </div>
                  )}
              </div>
            </div>
          )}

          {/* Success / Email Confirmation Banner */}
          {successMessage && (
            <div
              role="status"
              className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 space-y-3"
            >
              <div className="flex items-start gap-2.5 font-semibold leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
              {confirmationSentEmail && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-emerald-200/80">
                  <span className="text-xs text-emerald-700 font-mono-num" dir="ltr">
                    {confirmationSentEmail}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginEmail(confirmationSentEmail);
                      switchView('signin');
                    }}
                    className="text-xs font-bold text-slate-900 bg-white border border-emerald-300 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap"
                  >
                    الذهاب لتسجيل الدخول
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Sign In Form */}
          {view === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="auth-login-email"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  البريد الإلكتروني
                </label>
                <div className="relative">
                  <input
                    id="auth-login-email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pr-10 pl-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl font-mono-num text-left placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                  />
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-login-password"
                    className="block text-xs font-bold text-slate-700"
                  >
                    كلمة المرور
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(loginEmail);
                      switchView('reset');
                    }}
                    className="text-xs font-semibold text-amber-700 hover:text-amber-800 hover:underline transition-colors"
                  >
                    نسيت كلمة المرور؟
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="auth-login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pr-10 pl-10 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-left placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((s) => !s)}
                    aria-label={
                      showLoginPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
                    }
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-1">
                <label
                  htmlFor="auth-session-duration"
                  className="block text-xs font-bold text-slate-600 mb-1.5"
                >
                  مدة حفظ الجلسة للعمل بدون إنترنت
                </label>
                <select
                  id="auth-session-duration"
                  value={sessionDuration === null ? 'manual' : String(sessionDuration)}
                  onChange={(e) => {
                    const val = e.target.value;
                    handleDurationChange(
                      val === 'manual' ? null : (Number(val) as SessionDurationDays)
                    );
                  }}
                  className="w-full px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  {SESSION_DURATION_OPTIONS.map((opt) => (
                    <option
                      key={opt.value === null ? 'manual' : String(opt.value)}
                      value={opt.value === null ? 'manual' : String(opt.value)}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  لا يتم حفظ كلمة المرور على جهازك أبداً — تُحفظ فقط جلسة مشفّرة للفتح بدون إنترنت.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 flex items-center justify-center gap-2 text-sm font-extrabold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 rounded-xl transition-colors"
              >
                {submitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                <span>{submitting ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول'}</span>
              </button>
            </form>
          )}

          {/* Sign Up Form */}
          {view === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="auth-signup-name"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  اسم الورشة أو المستخدم
                </label>
                <div className="relative">
                  <input
                    id="auth-signup-name"
                    type="text"
                    autoComplete="organization"
                    value={workshopName}
                    onChange={(e) => setWorkshopName(e.target.value)}
                    placeholder="مثال: ورشة الإتقان للألمنيوم والمطابخ"
                    className="w-full pr-10 pl-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                  />
                  <Building2 className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-signup-email"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  البريد الإلكتروني
                </label>
                <div className="relative">
                  <input
                    id="auth-signup-email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pr-10 pl-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl font-mono-num text-left placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                  />
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-signup-password"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    id="auth-signup-password"
                    type={showSignupPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="new-password"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    placeholder="6 أحرف على الأقل"
                    className="w-full pr-10 pl-10 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-left placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowSignupPassword((s) => !s)}
                    aria-label={
                      showSignupPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
                    }
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                  >
                    {showSignupPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-signup-confirm"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  تأكيد كلمة المرور
                </label>
                <div className="relative">
                  <input
                    id="auth-signup-confirm"
                    type={showSignupConfirm ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="new-password"
                    value={signupConfirm}
                    onChange={(e) => setSignupConfirm(e.target.value)}
                    placeholder="أعد كتابة كلمة المرور"
                    className="w-full pr-10 pl-10 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-left placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                  />
                  <KeyRound className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowSignupConfirm((s) => !s)}
                    aria-label={
                      showSignupConfirm
                        ? 'إخفاء تأكيد كلمة المرور'
                        : 'إظهار تأكيد كلمة المرور'
                    }
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                  >
                    {showSignupConfirm ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 flex items-center justify-center gap-2 text-sm font-extrabold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 rounded-xl transition-colors"
              >
                {submitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                <span>{submitting ? 'جاري إنشاء الحساب...' : 'إنشاء حساب جديد'}</span>
              </button>
            </form>
          )}

          {/* Reset Password Form */}
          {view === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="auth-reset-email"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  البريد الإلكتروني المسجّل
                </label>
                <div className="relative">
                  <input
                    id="auth-reset-email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pr-10 pl-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl font-mono-num text-left placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                  />
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 flex items-center justify-center gap-2 text-sm font-extrabold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 rounded-xl transition-colors"
              >
                {submitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                <span>
                  {submitting
                    ? 'جاري الإرسال...'
                    : 'إرسال رابط إعادة تعيين كلمة المرور'}
                </span>
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
