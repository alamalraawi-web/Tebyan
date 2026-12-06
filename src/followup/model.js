// Shared route/status definitions. No patient records or demonstration data.
export const SERVICES = Object.freeze(Object.assign(Object.create(null), {
  order: { label: 'طلبات الصيدلية', table: 'pharmacy_orders', owner: 'customer_user_id', code: 'order_number' },
  consultation: { label: 'الاستشارات', table: 'consultations', owner: 'patient_user_id', code: 'consultation_number' },
  appointment: { label: 'المواعيد', table: 'appointments', owner: 'patient_user_id', code: 'booking_number' },
  search: { label: 'مراجعة الدواء والصور', table: 'medicine_search_requests', owner: 'user_id', code: 'request_number' },
  nutrition: { label: 'طلبات التغذية', table: 'nutrition_requests', owner: 'user_id', code: 'request_number' },
  record: { label: 'السجل الصحي', table: 'medical_records', owner: 'patient_user_id', code: 'id' },
  conversation: { label: 'محادثات الصيدلية', table: 'pharmacy_conversations', owner: 'customer_user_id', code: 'conversation_number' },
  prescription: { label: 'الوصفات', table: 'prescriptions', owner: 'customer_user_id', code: 'prescription_number' },
}));
export const STATUS = Object.freeze(Object.assign(Object.create(null), {
  new: 'جديد', draft: 'مسودة', pending: 'بانتظار المراجعة', waiting: 'بانتظار ردك',
  confirmed: 'مؤكد', in_progress: 'قيد المتابعة', active: 'قيد المتابعة', preparing: 'قيد التجهيز',
  ready: 'جاهز للاستلام', delivering: 'قيد التوصيل', out_for_delivery: 'قيد التوصيل',
  completed: 'مكتمل', delivered: 'تم التسليم', cancelled: 'ملغي', rejected: 'مرفوض',
  transferred: 'بحاجة إلى إحالة', reviewing: 'قيد المراجعة', approved: 'معتمد',
  clarification: 'مطلوب توضيح', responded: 'تم الرد', answered: 'تم الرد', searched: 'تم البحث',
  ordered: 'تم إرسال طلب الشراء', open: 'مفتوح', closed: 'مغلق', submitted: 'تم الإرسال',
  available: 'متوفر', unavailable: 'غير متوفر', out: 'نفد المخزون', low: 'كمية منخفضة', expired: 'منتهي الصلاحية',
  unpaid: 'غير مدفوع', paid: 'مدفوع', failed: 'تعذر الإكمال',
}));
export function statusLabel(value) { return STATUS[value] || value || 'مسجل'; }
export function isUuid(value) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || '')); }
export function followupHref(kind, id) { return SERVICES[kind] && isUuid(id) ? `/main/follow-up/${kind}/${id}` : '/main/follow-up'; }
export function safeHref(value, fallback = '/main/follow-up') {
  if (typeof value !== 'string' || !/^\/(main|doctor|pharmacy|home|clinic|laboratory|admin)(\/|\?|#|$)/.test(value) || /[\\\u0000-\u001f]/.test(value)) return fallback;
  return value;
}
export function dateLabel(value) {
  if (!value) return '—'; const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' });
}
export function serviceTitle(kind, row) {
  return row.topic || row.title || row.medicine_name || row.goal || SERVICES[kind]?.label || 'متابعة الطلب';
}
// Preserve drafts and valid same-account snapshots on a temporary network error,
// but never keep showing a record after the server or session denies access.
export function isFollowupAccessError(error) {
  const code=String(error?.code||'');
  const message=String(error?.message||error||'');
  return ['SESSION_CHANGED','FOLLOWUP_NOT_ALLOWED','42501','PGRST301','PGRST302','PGRST303'].includes(code)
    || /SESSION_CHANGED|NO_SESSION|JWT|not authenticated|permission denied|row.level security|Not allowed|لا تملك صلاحية|لا توجد صيدلية مرتبطة|غير مصرح|ليس لديك صلاحية/i.test(message);
}
export function friendlyError(error) {
  const text = String(error?.message || error || '');
  if (/PGRST202|PGRST205|42883|42P01/.test(String(error?.code)) || /tibyan_.*(schema cache|does not exist)/i.test(text))
    return 'يلزم تشغيل ملف database/01_followup_notifications.sql في Supabase أولاً، ثم إعادة المحاولة.';
  if (/JWT|not authenticated|NO_SESSION|SESSION_CHANGED/i.test(text)) return 'انتهت جلسة الدخول. سجّل الدخول مجددًا.';
  if (/Failed to fetch|NetworkError|network|fetch failed/i.test(text)) return 'تعذر الاتصال. تحقق من الإنترنت ثم أعد المحاولة.';
  if (/closed/i.test(text)) return 'هذه الاستشارة مغلقة. أنشئ استشارة جديدة للمتابعة.';
  if (/Not allowed|42501|permission|row-level security/i.test(`${error?.code || ''} ${text}`)) return 'لا توجد صلاحية لهذا السجل، أو يحتاج تحديث قاعدة البيانات إلى المراجعة.';
  return text || 'تعذر إتمام العملية. أعد المحاولة.';
}
export function announceRefresh() { if (typeof window !== 'undefined') window.dispatchEvent(new Event('tibyan:data-refresh')); }
export function mutationFailed(error) { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('tibyan:save-error', { detail: friendlyError(error) })); }
