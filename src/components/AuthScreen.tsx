import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Cloud,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import {
  validateResetPasswordForm,
  validateSignInForm,
  validateSignUpForm,
} from '../storage/authLogic';
import {
  getEffectiveSupabaseCredentials,
  isValidHttpUrl,
  loadGlobalSupabaseConnection,
  saveGlobalSupabaseConnection,
  sendPasswordResetEmail,
  signInWithEmail,
  signUpWithEmail,
} from '../storage/cloudSync';
import type { AuthUser } from '../types';

type AuthView = 'signin' | 'signup' | 'reset';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
  onConnectionSaved?: () => void;
}

export function AuthScreen({
  onAuthenticated,
  onConnectionSaved,
}: AuthScreenProps) {
  const [view, setView] = useState<AuthView>('signin');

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
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [confirmationSentEmail, setConfirmationSentEmail] = useState<string | null>(
    null
  );

  // Optional Supabase server config drawer (only needed if env vars are absent)
  const initialCreds = getEffectiveSupabaseCredentials();
  const isConfiguredInitially = Boolean(initialCreds.url && initialCreds.anonKey);
  const [serverConfigured, setServerConfigured] = useState(isConfiguredInitially);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const savedConn = loadGlobalSupabaseConnection();
  const [supabaseUrlInput, setSupabaseUrlInput] = useState(savedConn.url);
  const [supabaseKeyInput, setSupabaseKeyInput] = useState(savedConn.anonKey);
  const [showAnonKey, setShowAnonKey] = useState(false);

  const switchView = (next: AuthView) => {
    setView(next);
    setErrorMessage(null);
    setSuccessMessage(null);
    setConfirmationSentEmail(null);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const validationError = validateSignInForm(loginEmail, loginPassword);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const result = await signInWithEmail(loginEmail, loginPassword);
      if (!result.ok) {
        setErrorMessage(result.error ?? 'تعذر تسجيل الدخول.');
        return;
      }
      if (result.user) {
        onAuthenticated(result.user);
      }
    } catch {
      setErrorMessage('تعذر الاتصال بالخادم. يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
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

    setSubmitting(true);
    try {
      const result = await signUpWithEmail(
        workshopName,
        signupEmail,
        signupPassword
      );
      if (!result.ok) {
        setErrorMessage(result.error ?? 'تعذر إنشاء الحساب.');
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
        onAuthenticated(result.user);
      }
    } catch {
      setErrorMessage('تعذر إنشاء الحساب. تحقق من اتصالك بالإنترنت.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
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
        return;
      }
      setSuccessMessage(
        result.message ??
          'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.'
      );
    } catch {
      setErrorMessage('تعذر الاتصال بالخادم. يرجى المحاولة لاحقاً.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveServerConfig = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const cleanUrl = supabaseUrlInput.trim();
    const cleanKey = supabaseKeyInput.trim();
    if (!cleanUrl || !cleanKey) {
      setErrorMessage('يرجى إدخال رابط Supabase URL والمفتاح العام Anon Key.');
      return;
    }
    if (!isValidHttpUrl(cleanUrl)) {
      setErrorMessage('صيغة رابط Supabase URL غير صالحة (يجب أن يبدأ بـ https://).');
      return;
    }
    saveGlobalSupabaseConnection(cleanUrl, cleanKey);
    setServerConfigured(true);
    setShowServerConfig(false);
    setSuccessMessage('تم حفظ إعدادات الاتصال بخادم Supabase بنجاح. يمكنك تسجيل الدخول الآن.');
    onConnectionSaved?.();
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
          محمي بنظام مصادقة Supabase Auth وسياسات أمان الصفوف الصارمة (RLS)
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

          {/* Error Banner */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800 font-semibold leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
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

          {/* Supabase Connection Configuration Disclosure (shown gracefully if env vars not set) */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            {!serverConfigured && (
              <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                <Database className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold">إعداد خادم الحسابات (Supabase)</div>
                  <p className="text-amber-800/90 leading-relaxed">
                    أضف <span dir="ltr" className="font-mono-num">VITE_SUPABASE_URL</span>{' '}
                    و<span dir="ltr" className="font-mono-num">VITE_SUPABASE_ANON_KEY</span>{' '}
                    في متغيرات البيئة أو أدخلهما أدناه لتفعيل تسجيل الدخول والمزامنة.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowServerConfig((s) => !s)}
              className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors py-1"
            >
              <Database className="w-3.5 h-3.5" />
              <span>
                {showServerConfig
                  ? 'إخفاء إعدادات خادم Supabase'
                  : serverConfigured
                    ? 'إعدادات الاتصال بخادم Supabase'
                    : 'إدخال بيانات خادم Supabase يدوياً'}
              </span>
            </button>

            {showServerConfig && (
              <form
                onSubmit={handleSaveServerConfig}
                className="space-y-3 pt-2 border-t border-slate-100"
              >
                <div>
                  <label
                    htmlFor="auth-supabase-url"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    رابط المشروع (Supabase URL)
                  </label>
                  <input
                    id="auth-supabase-url"
                    type="url"
                    dir="ltr"
                    value={supabaseUrlInput}
                    onChange={(e) => setSupabaseUrlInput(e.target.value)}
                    placeholder="https://xxxxxxxxxxxx.supabase.co"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono-num text-left placeholder:text-slate-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-supabase-key"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    المفتاح العام (Anon Key)
                  </label>
                  <div className="relative">
                    <input
                      id="auth-supabase-key"
                      type={showAnonKey ? 'text' : 'password'}
                      dir="ltr"
                      value={supabaseKeyInput}
                      onChange={(e) => setSupabaseKeyInput(e.target.value)}
                      placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono-num text-left placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAnonKey((s) => !s)}
                      aria-label={showAnonKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                      className="absolute left-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showAnonKey ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 px-3 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                >
                  حفظ إعدادات الخادم
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
