import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser, normalizePhone } from '../auth/authStore.js';

const ENDPOINT = '/api/admin-accounts';

export const ADMIN_ACCOUNT_ROLES = { patient: 'مريض', doctor: 'طبيب', pharmacist: 'صيدلي', admin: 'مسؤول الإدارة', super_admin: 'مدير النظام' };
export const ADMIN_ACCOUNT_SPECIALTIES = ['الطب العام', 'طب الأسرة', 'الباطنة', 'الأطفال', 'القلب', 'العيون', 'الجلدية', 'العظام', 'النساء والولادة', 'الطب النفسي', 'الأسنان', 'المختبرات الطبية', 'مخ وأعصاب', 'أنف وأذن وحنجرة', 'أخرى'];

function accountError(code, message, extra = {}) {
  return Object.assign(new Error(message), { code, ...extra });
}

export function normalizeAccountDigits(value) {
  return String(value || '').replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) - (digit >= '۰' ? 1776 : 1632)));
}

export function normalizeAccountPhone(value) {
  return normalizePhone(normalizeAccountDigits(value));
}

export function validateAccountPin(pin, confirmation) {
  const normalized = normalizeAccountDigits(pin);
  if (!/^\d{6}$/.test(normalized)) throw accountError('INVALID_PIN', 'رمز الدخول يجب أن يتكوّن من 6 أرقام بالضبط.');
  if (normalized !== normalizeAccountDigits(confirmation)) throw accountError('PIN_MISMATCH', 'رمزا الدخول غير متطابقين.');
  return normalized;
}

export function buildCreateAccountFields(values, capabilities) {
  if (!capabilities?.create) throw accountError('FORBIDDEN', 'لا تتوفر صلاحية إنشاء الحسابات لهذا المستخدم.');
  const fullName = String(values.fullName || '').trim();
  const phone = normalizeAccountPhone(values.phone);
  const email = String(values.email || '').trim().toLowerCase();
  const role = String(values.role || '');
  if (fullName.length < 2 || fullName.length > 160) throw accountError('INVALID_NAME', 'أدخل الاسم الكامل، بين حرفين و160 حرفًا.');
  if (!/^\d{7,15}$/.test(phone)) throw accountError('INVALID_PHONE', 'أدخل رقم جوال صحيحًا، من 7 إلى 15 رقمًا.');
  if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) throw accountError('INVALID_EMAIL', 'أدخل البريد الإلكتروني الصحيح للتواصل.');
  if (!capabilities.createRoles?.includes(role)) throw accountError('INVALID_ROLE', 'اختر نوع حساب متاحًا ضمن صلاحياتك.');
  const result = { fullName, phone, email, role, pin: validateAccountPin(values.pin, values.confirmPin) };
  if (role === 'patient') {
    if (values.birthDate) {
      const parsed = new Date(`${values.birthDate}T00:00:00.000Z`);
      const today = new Date();
      const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(values.birthDate) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== values.birthDate || values.birthDate > localDate) throw accountError('INVALID_DATE', 'أدخل تاريخ ميلاد صحيحًا لا يتجاوز اليوم.');
      result.birthDate = values.birthDate;
    }
    if (values.gender) {
      if (!['male', 'female'].includes(values.gender)) throw accountError('INVALID_GENDER', 'اختر قيمة صحيحة للجنس.');
      result.gender = values.gender;
    }
  }
  if (role === 'doctor') {
    if (!ADMIN_ACCOUNT_SPECIALTIES.includes(values.specialty)) throw accountError('INVALID_SPECIALTY', 'اختر التخصص الطبي.');
    result.specialty = values.specialty;
    if (String(values.bio || '').trim()) result.bio = String(values.bio).trim().slice(0, 1500);
  }
  if (role === 'pharmacist' || (role === 'doctor' && values.specialty === 'المختبرات الطبية')) {
    const labName = String(values.labName || '').trim();
    const labAddress = String(values.labAddress || '').trim();
    if (!labName || !labAddress) throw accountError('INVALID_FACILITY', role === 'pharmacist' ? 'أدخل اسم الصيدلية وعنوانها.' : 'أدخل اسم المختبر وعنوانه.');
    result.labName = labName.slice(0, 180);
    result.labAddress = labAddress.slice(0, 600);
  }
  return result;
}

export function newAdminAccountRequestId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function requestAccounts(action, { method = 'GET', fields = {}, signal } = {}) {
  const actorId = getCurrentUser()?.id;
  if (!actorId) throw accountError('SESSION_REQUIRED', 'سجّل الدخول بحساب الإدارة أولًا.');
  const auth = await supabase.auth.getSession();
  const session = auth.data?.session;
  if (auth.error || !session?.access_token || session.user?.id !== actorId || getCurrentUser()?.id !== actorId) throw accountError('SESSION_CHANGED', 'تغيّرت جلسة الدخول. أعد تحميل الصفحة وسجّل الدخول مجددًا.');
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = globalThis.setTimeout(abort, 30000);
  const mutation = method === 'POST';
  try {
    const query = new URLSearchParams({ action, ...(!mutation ? fields : {}) });
    let response;
    try {
      response = await fetch(mutation ? ENDPOINT : `${ENDPOINT}?${query}`, {
        method,
        headers: { Accept: 'application/json', Authorization: `Bearer ${session.access_token}`, ...(mutation ? { 'Content-Type': 'application/json' } : {}) },
        credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: controller.signal,
        ...(mutation ? { body: JSON.stringify({ action, ...fields }) } : {}),
      });
    } catch {
      if (signal?.aborted) throw accountError('ABORTED', 'أُلغي تحميل بيانات الحساب.');
      throw accountError(mutation ? 'RESULT_UNKNOWN' : 'CONNECTION_FAILED', mutation ? 'تعذر تأكيد نتيجة العملية. تحقّق من اتصالك ثم أعد فحص النتيجة قبل إجراء تعديل جديد.' : 'تعذر الاتصال بخدمة إدارة الحسابات. أعد المحاولة.', { uncertain: mutation });
    }
    let body;
    try { body = await response.json(); }
    catch { throw accountError('SERVICE_UNAVAILABLE', 'خدمة إدارة الحسابات غير متاحة على هذه النسخة من الموقع.', { uncertain: mutation }); }
    if (getCurrentUser()?.id !== actorId) throw accountError('SESSION_CHANGED', 'تغيّرت جلسة الدخول. أعد تحميل الصفحة.');
    if (!response.ok || body?.ok !== true) {
      throw accountError(body?.code || 'ACCOUNT_OPERATION_FAILED', typeof body?.error === 'string' ? body.error : 'تعذر إتمام إجراء الحساب. أعد تحميل بياناته قبل المحاولة.', {
        status: response.status, account: body?.account || null, operationId: body?.operationId || null, retryable: body?.retryable === true,
      });
    }
    return body;
  } finally {
    globalThis.clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export function fetchAdminAccountCapabilities(options) {
  return requestAccounts('capabilities', options);
}

export function fetchAdminAccount(id, options = {}) {
  return requestAccounts('account', { ...options, fields: { id } });
}

export function submitAdminAccountOperation(operation) {
  const { action, ...fields } = operation;
  return requestAccounts(action, { method: 'POST', fields });
}
