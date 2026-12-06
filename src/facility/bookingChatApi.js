import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';

export const FACILITY_CHAT_BUCKET = 'facility-chat-attachments';
export const FACILITY_CHAT_LIMIT = 60;
export const FACILITY_CHAT_MAX_BYTES = 10 * 1024 * 1024;
export const FACILITY_CHAT_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,audio/webm,audio/ogg,audio/mpeg,audio/mp4';
const EXTENSIONS = Object.freeze(Object.assign(Object.create(null), {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf',
  'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a',
}));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function assertActor(userId) {
  if (!userId || getCurrentUser()?.id !== userId) throw new Error('SESSION_CHANGED');
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (data?.session?.user?.id !== userId || getCurrentUser()?.id !== userId) throw new Error('SESSION_CHANGED');
}

function checkedBookingId(value) {
  const id = String(value ?? '');
  if (!id || id.length > 160 || /[\u0000-\u001f\u007f]/.test(id)) throw new Error('FACILITY_CHAT_INVALID_BOOKING');
  return id;
}

function checkedMessage(row, bookingId) {
  if (!row || !UUID.test(String(row.id || '')) || String(row.booking_id) !== bookingId
    || !UUID.test(String(row.sender_user_id || '')) || !['patient', 'facility'].includes(row.sender_role)
    || typeof row.body !== 'string' || Number.isNaN(Date.parse(row.created_at))) {
    throw new Error('FACILITY_CHAT_INVALID_RESPONSE');
  }
  return row;
}

export function validateFacilityChatFile(file) {
  if (!file) return null;
  const mime = String(file.type || '').split(';')[0].trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(EXTENSIONS, mime) || !Number.isFinite(file.size)
    || file.size < 1 || file.size > FACILITY_CHAT_MAX_BYTES) {
    throw new Error('اختر صورة JPG أو PNG أو WebP أو PDF أو ملفًا صوتيًا؛ الحد الأقصى 10 ميجابايت.');
  }
  return {
    mime, extension: EXTENSIONS[mime], size: file.size,
    name: String(file.name || 'مرفق').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 240) || 'مرفق',
  };
}

export async function listFacilityChat(bookingId, { before = null, userId = getCurrentUser()?.id } = {}) {
  const id = checkedBookingId(bookingId);
  if (before && (!UUID.test(String(before.id || '')) || Number.isNaN(Date.parse(before.created_at)))) {
    throw new Error('FACILITY_CHAT_INVALID_CURSOR');
  }
  await assertActor(userId);
  const { data, error } = await supabase.rpc('tibyan_facility_chat_list_v1', {
    p_booking_id: id, p_before_created_at: before?.created_at || null, p_before_id: before?.id || null, p_limit: FACILITY_CHAT_LIMIT,
  });
  await assertActor(userId);
  if (error) throw error;
  if (!data || !Array.isArray(data.messages) || typeof data.has_more !== 'boolean' || data.messages.length > FACILITY_CHAT_LIMIT) {
    throw new Error('FACILITY_CHAT_INVALID_RESPONSE');
  }
  return { messages: data.messages.map(row => checkedMessage(row, id)), hasMore: data.has_more };
}

export async function sendFacilityChat(bookingId, messageId, body, file = null, userId = getCurrentUser()?.id) {
  const id = checkedBookingId(bookingId);
  const text = String(body || '');
  if (!UUID.test(String(messageId || '')) || text.length > 5000 || (!text.trim() && !file)) {
    throw new Error('FACILITY_CHAT_INVALID_MESSAGE');
  }
  const metadata = validateFacilityChatFile(file);
  await assertActor(userId);
  let path = null;
  if (metadata) {
    path = `${userId}/${messageId.toLowerCase()}/attachment.${metadata.extension}`;
    const upload = await supabase.storage.from(FACILITY_CHAT_BUCKET).upload(path, file, { upsert: false, contentType: metadata.mime });
    await assertActor(userId);
    const duplicate = upload.error && (Number(upload.error.statusCode) === 409 || /already exists|duplicate/i.test(String(upload.error.message || '')));
    if (upload.error && !duplicate) throw upload.error;
  }
  await assertActor(userId);
  const { data, error } = await supabase.rpc('tibyan_facility_chat_send_v1', {
    p_booking_id: id, p_message_id: messageId, p_body: text,
    p_file_path: path, p_file_name: metadata?.name || null, p_file_mime: metadata?.mime || null, p_file_size: metadata?.size || null,
  });
  await assertActor(userId);
  if (error) throw error;
  const saved = checkedMessage(data, id);
  if (saved.id.toLowerCase() !== messageId.toLowerCase() || saved.sender_user_id !== userId
    || saved.body !== text || (saved.file_path || null) !== path) throw new Error('FACILITY_CHAT_SAVE_UNCONFIRMED');
  return saved;
}

export async function markFacilityChatRead(bookingId, messageIds, userId = getCurrentUser()?.id) {
  const id = checkedBookingId(bookingId);
  const ids = [...new Set(messageIds || [])];
  if (ids.length > 100 || ids.some(value => !UUID.test(String(value)))) throw new Error('FACILITY_CHAT_INVALID_MESSAGE');
  if (!ids.length) return 0;
  await assertActor(userId);
  const { data, error } = await supabase.rpc('tibyan_facility_chat_read_v1', { p_booking_id: id, p_message_ids: ids });
  await assertActor(userId);
  if (error) throw error;
  if (!Number.isInteger(data) || data < 0 || data > ids.length) throw new Error('FACILITY_CHAT_INVALID_RESPONSE');
  return data;
}

export function facilityChatError(error) {
  const message = String(error?.message || error || '');
  const code = String(error?.code || '');
  if (message === 'SESSION_CHANGED' || /JWT|NO_SESSION|not authenticated/i.test(message)) return 'تغيّرت جلسة الدخول. أعد فتح المحادثة من حسابك.';
  if (/PGRST202|PGRST205|42P01|42883/.test(code) || /bucket.*not found|bucket.*does not exist/i.test(message)) {
    return 'خدمة محادثات المنشآت غير مفعلة حاليًا. تواصل مع إدارة تبيان لتفعيلها ثم أعد المحاولة.';
  }
  if (/FACILITY_CHAT_NOT_ALLOWED/.test(message) || code === '42501' || /row.level security|permission denied/i.test(message)) return 'لا تتوفر صلاحية لهذه المحادثة أو مرفقاتها. حدّث الصفحة وتحقق من الحساب.';
  if (/FACILITY_CHAT_RETRY_CONFLICT/.test(message)) return 'تغيّر محتوى محاولة الإرسال السابقة. حدّث المحادثة للتحقق منها قبل إرسال رسالة جديدة.';
  if (/FACILITY_CHAT_SAVE_UNCONFIRMED/.test(message)) return 'تعذر تأكيد حفظ الرسالة. حدّث المحادثة أو أعد الإرسال دون تغيير النص لتجنب التكرار.';
  if (/FACILITY_CHAT_INVALID_MESSAGE/.test(message)) return 'اكتب رسالة أو اختر مرفقًا، واجعل الرسالة مع الاقتباس ضمن 5000 حرف.';
  if (/FACILITY_CHAT_INVALID_ATTACHMENT|FACILITY_CHAT_ATTACHMENT_MISSING/.test(message)) return 'تعذر التحقق من المرفق. اختر ملفًا صالحًا وأعد المحاولة.';
  if (/FACILITY_CHAT_INVALID/.test(message)) return 'تعذر قراءة بيانات المحادثة كاملة. حدّث الصفحة وأعد المحاولة.';
  if (/Failed to fetch|NetworkError|network|fetch failed/i.test(message)) return 'تعذر الاتصال. احتفظنا برسالتك؛ تحقق من الإنترنت وأعد المحاولة.';
  if (/^اختر صورة/.test(message)) return message;
  return 'تعذر إكمال العملية. احتفظنا برسالتك؛ أعد المحاولة بعد التحقق من الاتصال.';
}
