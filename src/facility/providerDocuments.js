import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';

const BUCKET = 'medical-documents';
const DOCUMENT_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };

export function validateProviderDocument(file) {
  if (!file || !Object.prototype.hasOwnProperty.call(DOCUMENT_TYPES, file.type) ||
      !Number.isFinite(file.size) || file.size <= 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('اختر ملف PDF أو JPG أو PNG بحجم لا يتجاوز 5 ميغابايت.');
  }
  return file;
}

async function assertActor(expectedUserId) {
  if (!expectedUserId || getCurrentUser()?.id !== expectedUserId) throw new Error('SESSION_CHANGED');
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (data?.session?.user?.id !== expectedUserId || getCurrentUser()?.id !== expectedUserId) {
    throw new Error('SESSION_CHANGED');
  }
}

export async function loadProviderDocuments(userId, expectedActorId) {
  await assertActor(expectedActorId);
  const actor = getCurrentUser();
  if (!userId || (userId !== actor.id && !['admin', 'super_admin'].includes(actor.role))) {
    throw new Error('DOCUMENT_NOT_ALLOWED');
  }
  const { data, error } = await supabase.from('provider_documents')
    .select('id,user_id,file_name,file_path,status,created_at')
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  await assertActor(expectedActorId);
  return data || [];
}

export async function uploadProviderDocument(userId, file) {
  validateProviderDocument(file);
  await assertActor(userId);
  const path = `${userId}/${globalThis.crypto.randomUUID()}.${DOCUMENT_TYPES[file.type]}`;
  const upload = await supabase.storage.from(BUCKET)
    .upload(path, file, { upsert: false, contentType: file.type });
  if (upload.error) throw upload.error;
  try {
    await assertActor(userId);
    const existing = await supabase.from('provider_documents')
      .select('id').eq('user_id', userId).eq('file_name', file.name)
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (existing.error) throw existing.error;
    await assertActor(userId);
    const fields = { file_path: path, status: 'pending_review' };
    const query = existing.data?.id
      ? supabase.from('provider_documents').update(fields).eq('id', existing.data.id).eq('user_id', userId)
      : supabase.from('provider_documents').insert({ ...fields, user_id: userId, document_type: 'verification', file_name: file.name });
    const saved = await query.select('id,user_id,file_name,file_path,status,created_at').single();
    if (saved.error) throw saved.error;
    if (!saved.data || saved.data.user_id !== userId || saved.data.file_path !== path) throw new Error('DOCUMENT_SAVE_UNCONFIRMED');
    await assertActor(userId);
    return saved.data;
  } catch (error) {
    // Keep the uploaded object on ambiguous failures: the record may already
    // reference it. Retrying is safe and never deletes an earlier document.
    throw error;
  }
}

export async function viewProviderDocument(path, expectedActorId) {
  if (typeof path !== 'string' || !path) throw new Error('DOCUMENT_NOT_AVAILABLE');
  await assertActor(expectedActorId);
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60);
  if (error) throw error;
  await assertActor(expectedActorId);
  if (!data?.signedUrl || !/^https?:\/\//i.test(data.signedUrl)) throw new Error('DOCUMENT_NOT_AVAILABLE');
  return data.signedUrl;
}

export function providerDocumentError(error) {
  const message = String(error?.message || '');
  if (message === 'SESSION_CHANGED') return 'تغيّرت جلسة الدخول. أعد فتح الصفحة قبل المتابعة.';
  if (message.startsWith('اختر ملف')) return message;
  if (message === 'DOCUMENT_NOT_ALLOWED' || error?.code === '42501') return 'لا تتوفر صلاحية الوصول إلى هذه الوثائق.';
  if (['42P01', 'PGRST205', 'PGRST202'].includes(error?.code)) return 'خدمة الوثائق غير متاحة حاليًا. تواصل مع إدارة تبيان.';
  if (message === 'DOCUMENT_SAVE_UNCONFIRMED') return 'تعذر تأكيد حفظ الوثيقة. حدّث القائمة للتحقق قبل إعادة الرفع.';
  return 'تعذر إكمال عملية الوثيقة. تحقق من الاتصال ثم أعد المحاولة.';
}
