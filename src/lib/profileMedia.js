import { supabase } from './supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';

export const PROFILE_MEDIA_BUCKET = 'avatars';
export const PROFILE_MEDIA_SOURCE_LIMIT = 12 * 1024 * 1024;
export const PROFILE_MEDIA_UPLOAD_LIMIT = 5 * 1024 * 1024;
export const PROFILE_MEDIA_URL_LIFETIME = 60 * 60;

const INPUT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp']);
const ERROR_MESSAGES = Object.freeze({
  PROFILE_MEDIA_BUCKET_MISSING: 'خدمة صور الحساب غير مهيأة حاليًا أو لا يمكن الوصول إليها. تعذّر إكمال العملية؛ حاول لاحقًا أو تواصل مع إدارة تبيان.',
  PROFILE_MEDIA_FORBIDDEN: 'لا تتوفر صلاحية الوصول إلى صور حسابك. أعد تسجيل الدخول، وإذا استمرت المشكلة تواصل مع إدارة تبيان.',
  PROFILE_MEDIA_NOT_FOUND: 'تعذر العثور على الصورة المحفوظة أو الوصول إليها. يمكنك إعادة رفعها.',
  PROFILE_MEDIA_INVALID: 'اختر صورة JPG أو PNG أو WebP صالحة. يمكن أيضًا استخدام GIF أو BMP المدعومة في المتصفح.',
  PROFILE_MEDIA_TOO_LARGE: 'الصورة أكبر من الحد المسموح. اختر صورة لا تتجاوز 12 ميجابايت وبأبعاد أصغر.',
  PROFILE_MEDIA_DECODE_FAILED: 'تعذرت قراءة الصورة. جرّب حفظها بصيغة JPG أو PNG ثم أعد اختيارها.',
  PROFILE_MEDIA_TIMEOUT: 'استغرق تجهيز الصورة وقتًا طويلًا. جرّب صورة أصغر وأعد المحاولة.',
  PROFILE_MEDIA_SAVE_UNCONFIRMED: 'تعذر تأكيد حفظ الصورة في حسابك. أعد فتح الإعدادات للتحقق، وإذا استمرت المشكلة تواصل مع إدارة تبيان.',
  PROFILE_MEDIA_REMOVE_UNCONFIRMED: 'تعذر تأكيد حذف الصورة من التخزين. أعد المحاولة لاحقًا.',
  PROFILE_MEDIA_STILL_REFERENCED: 'الصورة ما زالت مستخدمة في حسابك. حدّث الإعدادات قبل محاولة حذفها من التخزين.',
  PROFILE_MEDIA_UNAVAILABLE: 'تعذر إكمال عملية الصورة. تحقق من الاتصال ثم أعد المحاولة.',
  SESSION_CHANGED: 'تغيّرت جلسة الدخول. أعد فتح الإعدادات قبل المتابعة.',
});

function mediaError(code, cause) {
  const error = new Error(ERROR_MESSAGES[code] || ERROR_MESSAGES.PROFILE_MEDIA_UNAVAILABLE);
  error.code = code;
  if (cause) error.cause = cause;
  return error;
}

export function normalizeProfileMediaError(error) {
  if (error && Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, error.code)) {
    return error.message === ERROR_MESSAGES[error.code] ? error : mediaError(error.code, error);
  }
  const code = String(error?.code || error?.error || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();
  const status = Number(error?.statusCode || error?.status || error?.httpStatusCode || 0);
  if (message === 'session_changed' || code === 'invalidjwt' || status === 401) return mediaError('SESSION_CHANGED', error);
  // A generic 404 can mean a missing object or missing permissions, not a missing bucket.
  if (code === 'nosuchbucket' || /bucket[^.]*not found|bucket[^.]*does not exist/.test(message)) return mediaError('PROFILE_MEDIA_BUCKET_MISSING', error);
  if (code === 'entitytoolarge' || status === 413 || /maximum allowed size|exceeded.*size/.test(message)) return mediaError('PROFILE_MEDIA_TOO_LARGE', error);
  if (code === 'invalidmimetype' || /mime.*not supported|mime.*not allowed/.test(message)) return mediaError('PROFILE_MEDIA_INVALID', error);
  if (code === 'accessdenied' || code === '42501' || status === 403 || /row.level security|permission denied|unauthori[sz]ed/.test(message)) return mediaError('PROFILE_MEDIA_FORBIDDEN', error);
  if (code === 'nosuchkey' || status === 404 || /object not found|resource not found/.test(message)) return mediaError('PROFILE_MEDIA_NOT_FOUND', error);
  return mediaError('PROFILE_MEDIA_UNAVAILABLE', error);
}

export function getProfileMediaErrorMessage(error) {
  return normalizeProfileMediaError(error).message;
}

async function assertAccount(userId) {
  if (!userId || getCurrentUser()?.id !== userId) throw mediaError('SESSION_CHANGED');
  const { data, error } = await supabase.auth.getSession();
  if (error) throw normalizeProfileMediaError(error);
  if (data?.session?.user?.id !== userId || getCurrentUser()?.id !== userId) throw mediaError('SESSION_CHANGED');
}

function ownPath(path, userId) {
  if (typeof path !== 'string' || !path.startsWith(`${userId}/`) ||
      path.split('/').some(part => !part || part === '.' || part === '..') ||
      /[?#\u0000-\u001f\u007f\\]/.test(path)) {
    throw mediaError('PROFILE_MEDIA_FORBIDDEN');
  }
  return path;
}

function prepareImage(file, kind) {
  if (!file || !INPUT_TYPES.has(file.type) || !Number.isFinite(file.size) || file.size <= 0) {
    return Promise.reject(mediaError('PROFILE_MEDIA_INVALID'));
  }
  if (file.size > PROFILE_MEDIA_SOURCE_LIMIT) return Promise.reject(mediaError('PROFILE_MEDIA_TOO_LARGE'));
  if (kind !== 'avatar' && kind !== 'cover') return Promise.reject(mediaError('PROFILE_MEDIA_INVALID'));

  return new Promise((resolve, reject) => {
    let objectUrl;
    let image;
    let settled = false;
    const timer = setTimeout(() => finish(mediaError('PROFILE_MEDIA_TIMEOUT')), 30000);
    function finish(error, blob) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (image) { image.onload = null; image.onerror = null; }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (error) reject(error); else resolve(blob);
    }
    try {
      objectUrl = URL.createObjectURL(file);
      image = new Image();
      image.onerror = () => finish(mediaError('PROFILE_MEDIA_DECODE_FAILED'));
      image.onload = () => {
        if (settled) return;
        try {
          const width = image.naturalWidth || image.width;
          const height = image.naturalHeight || image.height;
          if (!width || !height) return finish(mediaError('PROFILE_MEDIA_DECODE_FAILED'));
          if (width * height > 50000000) return finish(mediaError('PROFILE_MEDIA_TOO_LARGE'));
          const scale = Math.min(1, (kind === 'cover' ? 1500 : 640) / width, (kind === 'cover' ? 650 : 640) / height);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          const context = canvas.getContext('2d');
          if (!context) return finish(mediaError('PROFILE_MEDIA_DECODE_FAILED'));
          // JPEG has no alpha channel; preserve transparent artwork against white.
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(blob => {
            if (!blob || blob.type !== 'image/jpeg' || !blob.size) return finish(mediaError('PROFILE_MEDIA_DECODE_FAILED'));
            if (blob.size > PROFILE_MEDIA_UPLOAD_LIMIT) return finish(mediaError('PROFILE_MEDIA_TOO_LARGE'));
            finish(null, blob);
          }, 'image/jpeg', kind === 'cover' ? 0.78 : 0.84);
        } catch (error) { finish(mediaError('PROFILE_MEDIA_DECODE_FAILED', error)); }
      };
      image.src = objectUrl;
    } catch (error) { finish(mediaError('PROFILE_MEDIA_DECODE_FAILED', error)); }
  });
}

export async function getProfileMediaUrl(path, { userId } = {}) {
  if (path == null || path === '') return '';
  try {
    await assertAccount(userId);
    ownPath(path, userId);
    const { data, error } = await supabase.storage.from(PROFILE_MEDIA_BUCKET).createSignedUrl(path, PROFILE_MEDIA_URL_LIFETIME);
    if (error) throw error;
    await assertAccount(userId);
    if (!data?.signedUrl || !/^https?:\/\//i.test(data.signedUrl)) throw mediaError('PROFILE_MEDIA_UNAVAILABLE');
    return data.signedUrl;
  } catch (error) { throw normalizeProfileMediaError(error); }
}

export async function uploadProfileMedia(file, { userId, kind } = {}) {
  try {
    await assertAccount(userId);
    const blob = await prepareImage(file, kind);
    await assertAccount(userId);
    const random = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const path = ownPath(`${userId}/${kind}-${random}.jpg`, userId);
    const { error } = await supabase.storage.from(PROFILE_MEDIA_BUCKET).upload(path, blob, {
      contentType: 'image/jpeg', cacheControl: '3600', upsert: false,
    });
    if (error) throw error;
    await assertAccount(userId);
    const url = await getProfileMediaUrl(path, { userId });
    // The caller commits this path only after a usable signed URL is available.
    // Keep objects after ambiguous failures; they may already be referenced.
    return { path, url };
  } catch (error) { throw normalizeProfileMediaError(error); }
}

export async function removeProfileMedia(path, { userId } = {}) {
  if (!path) return true;
  try {
    await assertAccount(userId);
    ownPath(path, userId);
    // A cleanup retry must not rely on an old browser cache after another device
    // has linked this file again or reused it for the other profile image.
    const profileResult = await supabase.from('profiles').select('id,avatar_path,cover_path').eq('id', userId).single();
    if (profileResult.error) throw profileResult.error;
    await assertAccount(userId);
    if (profileResult.data?.id !== userId) throw mediaError('SESSION_CHANGED');
    if (profileResult.data.avatar_path === path || profileResult.data.cover_path === path) {
      throw mediaError('PROFILE_MEDIA_STILL_REFERENCED');
    }
    const { data, error } = await supabase.storage.from(PROFILE_MEDIA_BUCKET).remove([path]);
    if (error) throw error;
    await assertAccount(userId);
    if (!Array.isArray(data) || !data.some(item => item?.name === path || item?.path === path)) {
      // An empty result can also be caused by a policy hiding the target row.
      throw mediaError('PROFILE_MEDIA_REMOVE_UNCONFIRMED');
    }
    return true;
  } catch (error) { throw normalizeProfileMediaError(error); }
}
