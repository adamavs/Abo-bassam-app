export interface AuthUserProfile {
  id: string;
  email: string;
  workshopName: string;
}

export interface SupabaseAuthErrorLike {
  message?: string;
  status?: number;
  code?: string;
}

/**
 * Sanitizes a Supabase user_id (UUID) for safe use in IndexedDB database names
 * and localStorage keys so every account has strictly isolated local storage.
 */
export function sanitizeUserIdForStorage(userId: string): string {
  const clean = (userId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean) {
    throw new Error('A valid authenticated userId is required for local storage isolation.');
  }
  return clean;
}

export function getUserScopedDbName(userId: string): string {
  return `AluWorkshopProDB_${sanitizeUserIdForStorage(userId)}`;
}

export function getUserScopedStorageKey(userId: string, suffix: string): string {
  const safeSuffix = suffix.replace(/[^a-zA-Z0-9_-]/g, '');
  return `alu_workshop_v2_${sanitizeUserIdForStorage(userId)}_${safeSuffix}`;
}

export function getUserDisplayName(user: AuthUserProfile | null): string {
  if (!user) return '';
  if (user.workshopName && user.workshopName.trim()) {
    return user.workshopName.trim();
  }
  if (user.email) {
    const prefix = user.email.split('@')[0]?.trim();
    if (prefix) return prefix;
  }
  return 'حسابي';
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return SIMPLE_EMAIL_REGEX.test(email.trim());
}

export function validateSignInForm(email: string, password: string): string | null {
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    return 'يرجى إدخال البريد الإلكتروني.';
  }
  if (!isValidEmail(cleanEmail)) {
    return 'صيغة البريد الإلكتروني غير صحيحة.';
  }
  if (!password) {
    return 'يرجى إدخال كلمة المرور.';
  }
  return null;
}

export function validateSignUpForm(
  workshopName: string,
  email: string,
  password: string,
  confirmPassword: string
): string | null {
  if (!workshopName.trim()) {
    return 'يرجى إدخال اسم الورشة أو المستخدم.';
  }
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    return 'يرجى إدخال البريد الإلكتروني.';
  }
  if (!isValidEmail(cleanEmail)) {
    return 'صيغة البريد الإلكتروني غير صحيحة.';
  }
  if (password.length < 6) {
    return 'كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.';
  }
  if (password !== confirmPassword) {
    return 'كلمتا المرور غير متطابقتين.';
  }
  return null;
}

export function validateResetPasswordForm(email: string): string | null {
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    return 'يرجى إدخال البريد الإلكتروني المرتبط بحسابك.';
  }
  if (!isValidEmail(cleanEmail)) {
    return 'صيغة البريد الإلكتروني غير صحيحة.';
  }
  return null;
}

/**
 * Translates Supabase Auth error codes/messages into clear, user-friendly Arabic messages.
 */
export function translateAuthError(
  error: SupabaseAuthErrorLike | string | null | undefined
): string {
  if (!error) {
    return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
  }

  const rawMsg =
    typeof error === 'string'
      ? error
      : `${error.code ?? ''} ${error.message ?? ''}`;
  const lower = rawMsg.toLowerCase();
  const status = typeof error === 'object' ? error.status : undefined;

  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_credentials') ||
    lower.includes('invalid email or password')
  ) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة. تأكد من كلمة المرور أو اضغط «إنشاء حساب جديد» إذا لم تسجّل هذا البريد في مشروع Supabase الحالي بعد.';
  }

  if (
    lower.includes('email not confirmed') ||
    lower.includes('email_not_confirmed')
  ) {
    return 'لم يتم تأكيد البريد الإلكتروني بعد. يرجى فتح بريدك والضغط على رابط التفعيل ثم تسجيل الدخول.';
  }

  if (
    lower.includes('user already registered') ||
    lower.includes('already been registered') ||
    lower.includes('user_already_exists') ||
    lower.includes('email_exists')
  ) {
    return 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.';
  }

  if (
    lower.includes('weak_password') ||
    lower.includes('password should be at least') ||
    lower.includes('password is too short')
  ) {
    return 'كلمة المرور ضعيفة — يرجى اختيار كلمة مرور من 6 أحرف على الأقل.';
  }

  if (
    lower.includes('invalid email') ||
    lower.includes('unable to validate email') ||
    lower.includes('validation_failed')
  ) {
    return 'صيغة البريد الإلكتروني غير صالحة. يرجى التحقق والمحاولة مجدداً.';
  }

  if (
    status === 429 ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('for security purposes, you can only request this after')
  ) {
    return 'تم إرسال عدة محاولات متتالية. يرجى الانتظار دقيقة ثم المحاولة مجدداً.';
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('load failed') ||
    lower.includes('timeout') ||
    lower.includes('fetch')
  ) {
    return 'تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.';
  }

  if (
    lower.includes('signups not allowed') ||
    lower.includes('signup_disabled') ||
    lower.includes('email logins are disabled')
  ) {
    return 'تسجيل الحسابات عبر البريد الإلكتروني متوقف في إعدادات Supabase Auth.';
  }

  if (lower.includes('same_password') || lower.includes('different from the old password')) {
    return 'يرجى اختيار كلمة مرور جديدة مختلفة عن كلمة المرور السابقة.';
  }

  return 'تعذر إتمام العملية. يرجى التحقق من البيانات والمحاولة مرة أخرى.';
}
