import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';

// Only existing operational fields belong here. Medical content, ownership,
// authentication, access status, roles, and calculated financial values use
// their own services. Account access changes must go through the server.
const adminRoles = new Set(['admin', 'super_admin']);
const textField = (key, label, extra = {}) => ({ key, label, type: 'text', maxLength: 180, ...extra });
const numberField = (key, label, extra = {}) => ({ key, label, type: 'number', min: 0, max: 1000000, step: 1, ...extra });
const checkboxField = (key, label, defaultValue = false) => ({ key, label, type: 'checkbox', defaultValue });
const selectField = (key, label, options, extra = {}) => ({ key, label, type: 'select', options, required: true, ...extra });
const columns = (items) => items.map(([key, label]) => ({ key, label }));
const priorityOptions = [['normal', 'عادية'], ['urgent', 'عاجلة']];
const yesNo = (value) => value ? 'نعم' : 'لا';
const own = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);

export const ADMIN_RESOURCES = {
  profiles: {
    label: 'المستخدمون', singular: 'المستخدم', key: 'id',
    fields: [
      textField('full_name', 'الاسم الكامل', { required: true, maxLength: 160 }),
      textField('city', 'المدينة', { maxLength: 120 }),
      textField('bio', 'النبذة التعريفية', { type: 'textarea', maxLength: 1500 }),
      textField('birth_date', 'تاريخ الميلاد', { type: 'date' }),
      selectField('gender', 'الجنس', [['male', 'ذكر'], ['female', 'أنثى']], { required: false }),
    ],
    columns: columns([['full_name', 'الاسم'], ['role', 'الدور'], ['phone', 'جوال التواصل'], ['city', 'المدينة'], ['account_status', 'حالة الحساب'], ['created_at', 'تاريخ التسجيل']]),
  },
  doctor_profiles: {
    label: 'الكادر الطبي', singular: 'الطبيب', key: 'user_id',
    fields: [
      selectField('availability', 'حالة التوفر', [['available', 'متاح'], ['busy', 'مشغول'], ['offline', 'غير متاح']]),
      checkboxField('accepts_instant', 'استقبال الاستشارات الفورية', true),
      checkboxField('is_verified', 'توثيق الملف المهني'),
      numberField('consultation_fee', 'رسوم الاستشارة', { step: 0.01, required: true }),
      textField('currency', 'رمز العملة', { maxLength: 3, required: true, hint: 'رمز من ثلاثة أحرف، مثل SAR أو YER.' }),
      numberField('years_experience', 'سنوات الخبرة', { max: 100 }),
      numberField('wait_minutes', 'مدة الانتظار بالدقائق', { max: 10080 }),
      textField('clinic_name', 'اسم العيادة', { maxLength: 240 }),
      textField('facility_address', 'عنوان المنشأة', { maxLength: 600 }),
      textField('city', 'المدينة', { maxLength: 120 }),
      textField('license_number', 'رقم الترخيص', { maxLength: 120 }),
    ],
    columns: columns([['user_id', 'معرّف الطبيب'], ['full_name', 'اسم الطبيب'], ['specialty_text', 'التخصص'], ['clinic_name', 'العيادة'], ['city', 'المدينة'], ['availability', 'التوفر'], ['is_verified', 'موثق'], ['consultation_fee', 'رسوم الاستشارة'], ['currency', 'العملة'], ['years_experience', 'سنوات الخبرة']]),
  },
  pharmacies: {
    label: 'الصيدليات', singular: 'الصيدلية', key: 'id',
    fields: [
      textField('name', 'اسم الصيدلية', { maxLength: 240, required: true }),
      textField('address', 'العنوان', { maxLength: 600 }),
      textField('phone', 'جوال التواصل', { maxLength: 30 }),
      textField('license_number', 'رقم الترخيص', { maxLength: 120 }),
      checkboxField('is_open', 'الصيدلية مفتوحة', true),
      checkboxField('always_open', 'العمل على مدار الساعة'),
      textField('opening_time', 'وقت الافتتاح', { type: 'time' }),
      textField('closing_time', 'وقت الإغلاق', { type: 'time' }),
      checkboxField('delivery_enabled', 'خدمة التوصيل', true),
      checkboxField('pickup_enabled', 'الاستلام من الصيدلية', true),
      numberField('delivery_fee', 'رسوم التوصيل', { step: 0.01, required: true }),
      numberField('min_order', 'الحد الأدنى للطلب', { step: 0.01, required: true }),
      numberField('preparation_minutes', 'مدة التجهيز بالدقائق', { min: 1, max: 10080, required: true }),
      checkboxField('payment_cash', 'قبول الدفع النقدي', true),
      checkboxField('payment_card', 'قبول الدفع بالبطاقة', true),
      checkboxField('payment_wallet', 'قبول الدفع بالمحفظة', true),
      checkboxField('payment_transfer', 'قبول التحويل البنكي', true),
    ],
    columns: columns([['name', 'الصيدلية'], ['address', 'العنوان'], ['phone', 'جوال التواصل'], ['is_open', 'مفتوحة'], ['delivery_enabled', 'خدمة التوصيل'], ['pickup_enabled', 'الاستلام من الصيدلية']]),
  },
  consultations: {
    label: 'الاستشارات', singular: 'الاستشارة', key: 'id',
    fields: [
      selectField('status', 'حالة الاستشارة', [['new', 'جديدة'], ['waiting', 'بانتظار الرد'], ['in_progress', 'قيد المتابعة'], ['completed', 'مكتملة'], ['cancelled', 'ملغاة']], {
        hint: 'إكمال الاستشارة أو إلغاؤها يغلق إرسال رسائل المتابعة لها.',
      }),
      selectField('priority', 'الأولوية', priorityOptions),
      checkboxField('is_pinned', 'تثبيت الاستشارة'),
      checkboxField('is_archived', 'أرشفة الاستشارة'),
    ],
    columns: columns([['consultation_number', 'رقم الاستشارة'], ['patient_name', 'صاحب الاستشارة'], ['status', 'الحالة'], ['priority', 'الأولوية'], ['created_at', 'تاريخ التسجيل']]),
  },
  appointments: {
    label: 'المواعيد', singular: 'الموعد', key: 'id',
    fields: [selectField('status', 'حالة الموعد', [['pending', 'بانتظار التأكيد'], ['confirmed', 'مؤكد'], ['completed', 'مكتمل'], ['cancelled', 'ملغي']])],
    columns: columns([['booking_number', 'رقم الحجز'], ['patient_name', 'صاحب الموعد'], ['status', 'الحالة'], ['scheduled_date', 'التاريخ'], ['scheduled_time', 'الوقت'], ['created_at', 'تاريخ التسجيل']]),
  },
  nutrition_requests: {
    label: 'طلبات التغذية', singular: 'طلب التغذية', key: 'id',
    fields: [selectField('status', 'حالة الطلب', [['new', 'جديد'], ['completed', 'مكتمل']], {
      hint: 'يمكن إكمال الطلب بعد حفظ رد اختصاصي التغذية. يبقى المحتوى الطبي محفوظًا كما هو.',
    })],
    columns: columns([['request_number', 'رقم الطلب'], ['status', 'الحالة'], ['request_type', 'نوع الطلب'], ['created_at', 'تاريخ التسجيل']]),
  },
  labs: {
    label: 'المختبرات', singular: 'المختبر', key: 'id',
    fields: [
      textField('name', 'اسم المختبر', { maxLength: 240, required: true }),
      textField('address', 'العنوان', { maxLength: 600 }),
      textField('city', 'المدينة', { maxLength: 120 }),
      textField('phone', 'جوال التواصل', { maxLength: 30 }),
      textField('result_eta_text', 'المدة المتوقعة للنتائج', { maxLength: 240 }),
      checkboxField('is_active', 'إتاحة المختبر للحجز'),
      checkboxField('home_service', 'خدمة الزيارة المنزلية'),
    ],
    columns: columns([['name', 'المختبر'], ['city', 'المدينة'], ['address', 'العنوان'], ['phone', 'جوال التواصل'], ['is_active', 'متاح للحجز'], ['home_service', 'خدمة منزلية']]),
  },
  pharmacy_orders: {
    label: 'طلبات الصيدلية', singular: 'طلب الصيدلية', key: 'id',
    fields: [
      selectField('status', 'حالة الطلب', [['new', 'جديد'], ['reviewing', 'قيد المراجعة'], ['preparing', 'قيد التجهيز'], ['ready', 'جاهز للاستلام'], ['delivering', 'قيد التوصيل'], ['completed', 'مكتمل'], ['cancelled', 'ملغي']]),
      selectField('priority', 'الأولوية', priorityOptions),
      selectField('fulfillment_method', 'طريقة الاستلام', [['pickup', 'استلام من الصيدلية'], ['delivery', 'توصيل']], {
        hint: 'تغيير طريقة الاستلام لا يعدّل رسوم الطلب المحفوظة.',
      }),
      textField('courier_name', 'اسم مندوب التوصيل', { maxLength: 160 }),
      numberField('eta_minutes', 'الوقت المتوقع بالدقائق', { max: 10080 }),
      textField('notes', 'ملاحظات الطلب', { type: 'textarea', maxLength: 3000 }),
    ],
    columns: columns([['order_number', 'رقم الطلب'], ['customer_name', 'العميل'], ['status', 'الحالة'], ['priority', 'الأولوية'], ['fulfillment_method', 'الاستلام'], ['courier_name', 'المندوب'], ['eta_minutes', 'الوقت المتوقع بالدقائق'], ['created_at', 'تاريخ التسجيل']]),
  },
};

function managementError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function resourceFor(table) {
  if (!own(ADMIN_RESOURCES, table)) throw managementError('ADMIN_RESOURCE', 'هذا القسم غير متاح للتعديل.');
  return ADMIN_RESOURCES[table];
}

export function getRecordId(table, row) {
  return row?.[resourceFor(table).key] ?? null;
}

export function getRecordTitle(table, row = {}) {
  const resource = resourceFor(table);
  if (table === 'profiles') return row.full_name || 'مستخدم بدون اسم';
  if (table === 'doctor_profiles') return row.full_name || row.doctor_name || row.clinic_name || 'ملف طبيب';
  if (table === 'pharmacies' || table === 'labs') return row.name || resource.singular;
  if (table === 'consultations') return row.consultation_number || row.patient_name || resource.singular;
  if (table === 'appointments') return row.booking_number || row.patient_name || resource.singular;
  if (table === 'nutrition_requests') return row.request_number || resource.singular;
  return row.order_number || row.customer_name || resource.singular;
}

export function getEditableFields(table, row = {}, user) {
  const resource = resourceFor(table);
  if (!user?.id || !adminRoles.has(user.role)) return [];
  if (table === 'profiles' && user.role === 'admin' && row.id !== user.id && adminRoles.has(row.role)) return [];
  return resource.fields.filter((field) => (
    own(row, field.key) && !(table === 'profiles' && field.key === 'account_status' && row.id === user.id)
  )).map((field) => {
    // Retain legacy states without allowing them as a newly chosen value.
    const current = row[field.key];
    if (field.type === 'select' && current != null && current !== '' && !field.options.some(([value]) => value === current)) {
      return { ...field, options: [...field.options, [current, `الحالة الحالية (${current})`]] };
    }
    return { ...field };
  });
}

function initialFieldValue(field, value) {
  if (field.type === 'checkbox') return value == null ? Boolean(field.defaultValue) : Boolean(value);
  if (value == null) return '';
  if (field.type === 'time') return String(value).slice(0, 5);
  if (field.type === 'date') return String(value).slice(0, 10);
  return String(value);
}

export function getInitialValues(table, row = {}, user) {
  return Object.fromEntries(getEditableFields(table, row, user).map((field) => [field.key, initialFieldValue(field, row[field.key])]));
}

function unchangedInput(field, before, input) {
  const initial = initialFieldValue(field, before);
  if (field.type === 'checkbox') return input === initial;
  return input != null && String(input) === initial;
}

function normalizedValue(field, input) {
  if (field.type === 'checkbox') {
    if (typeof input !== 'boolean') throw managementError('ADMIN_VALIDATION', `اختر قيمة صحيحة لحقل «${field.label}».`);
    return input;
  }
  if (input != null && !['string', 'number'].includes(typeof input)) throw managementError('ADMIN_VALIDATION', `قيمة «${field.label}» غير صالحة.`);
  const value = String(input ?? '').trim();
  if (!value) {
    if (field.required) throw managementError('ADMIN_VALIDATION', `حقل «${field.label}» مطلوب.`);
    return null;
  }
  if (field.type === 'number') {
    const number = Number(value);
    if (!Number.isFinite(number) || (field.min != null && number < field.min) || (field.max != null && number > field.max)) {
      throw managementError('ADMIN_VALIDATION', `أدخل رقمًا لحقل «${field.label}» بين ${field.min ?? 0} و${field.max ?? 'الحد المسموح'}.`);
    }
    if (field.step === 1 && !Number.isInteger(number)) throw managementError('ADMIN_VALIDATION', `حقل «${field.label}» يقبل الأعداد الصحيحة فقط.`);
    if (field.step === 0.01 && Math.abs(number * 100 - Math.round(number * 100)) > 0.000001) throw managementError('ADMIN_VALIDATION', `حقل «${field.label}» يقبل منزلتين عشريتين فقط.`);
    return number;
  }
  if (field.type === 'select') {
    if (!field.options.some(([option]) => option === value)) throw managementError('ADMIN_VALIDATION', `اختر قيمة معتمدة لحقل «${field.label}».`);
    return value;
  }
  if (field.type === 'date') {
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
    if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw managementError('ADMIN_VALIDATION', `أدخل تاريخًا صحيحًا لحقل «${field.label}».`);
    if (field.key === 'birth_date') {
      const today = new Date();
      const currentDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      if (value > currentDate) throw managementError('ADMIN_VALIDATION', 'أدخل تاريخ ميلاد صحيحًا لا يقع في المستقبل.');
    }
    return value;
  }
  if (field.type === 'time') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw managementError('ADMIN_VALIDATION', `أدخل وقتًا صحيحًا لحقل «${field.label}».`);
    return value;
  }
  if (field.maxLength && value.length > field.maxLength) throw managementError('ADMIN_VALIDATION', `حقل «${field.label}» لا يتجاوز ${field.maxLength} حرفًا.`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw managementError('ADMIN_VALIDATION', `حقل «${field.label}» يحتوي على رموز غير صالحة.`);
  if (field.key === 'currency') {
    if (!/^[a-z]{3}$/i.test(value)) throw managementError('ADMIN_VALIDATION', 'رمز العملة يجب أن يتكون من ثلاثة أحرف إنجليزية.');
    return value.toUpperCase();
  }
  if (field.key === 'phone') {
    const digits = value.replace(/\D/g, '');
    if (!/^\+?[\d\s().-]{7,30}$/.test(value) || digits.length < 7 || digits.length > 15) throw managementError('ADMIN_VALIDATION', 'أدخل رقم تواصل صحيحًا.');
  }
  return value;
}

export function buildAdminPatch(table, original, values, user) {
  const resource = resourceFor(table);
  if (!original || !getRecordId(table, original)) throw managementError('ADMIN_RECORD', 'تعذر تحديد السجل المطلوب. أعد تحميل القائمة.');
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw managementError('ADMIN_VALIDATION', 'بيانات التعديل غير صالحة.');
  const editable = new Set(getEditableFields(table, original, user).map((field) => field.key));
  if (!editable.size) throw managementError('ADMIN_PERMISSION', 'هذا الحساب لا يملك صلاحية تعديل هذا السجل.');
  const patch = {};
  for (const key of Object.keys(values)) {
    if (!editable.has(key)) throw managementError('ADMIN_PERMISSION', 'يتضمن التعديل حقلًا غير مسموح بتغييره.');
    // Use the canonical config here, not retained-only options from the form.
    const field = resource.fields.find((item) => item.key === key);
    if (unchangedInput(field, original[key], values[key])) continue;
    const value = normalizedValue(field, values[key]);
    if (value !== original[key]) patch[key] = value;
  }
  if (table === 'nutrition_requests' && patch.status === 'completed' && !String(original.response_text || '').trim()) {
    throw managementError('ADMIN_VALIDATION', 'لا يمكن إكمال طلب التغذية قبل حفظ رد الاختصاصي.');
  }
  return patch;
}

function friendlyManagementError(error) {
  if (String(error?.code || '').startsWith('ADMIN_')) return error;
  const code = String(error?.code || '');
  const text = String(error?.message || '');
  if (code === 'PGRST116') return managementError('ADMIN_CONFLICT', 'تغير السجل أو لم تعد لديك صلاحية تعديله. حدّث البيانات وافتحه من جديد.');
  if (code === '42501' || /permission|row-level security|not allowed/i.test(text)) return managementError('ADMIN_PERMISSION', 'لا تسمح صلاحيات قاعدة البيانات بحفظ هذا التعديل. لم يُعتمد التغيير.');
  if (/jwt|not authenticated|session/i.test(text)) return managementError('ADMIN_SESSION', 'انتهت جلسة الدخول أو تغيّر الحساب. سجّل الدخول مجددًا.');
  if (code === '23514' || code === '22P02' || code === '23502') return managementError('ADMIN_CONSTRAINT', 'رفضت قاعدة البيانات إحدى القيم أو الحالات المختارة. راجع الحقول ثم أعد المحاولة.');
  if (code === '23505') return managementError('ADMIN_CONSTRAINT', 'توجد بيانات مسجلة بالقيمة نفسها. راجع الحقول ثم أعد المحاولة.');
  if (['42P01', '42703', 'PGRST204', 'PGRST205'].includes(code)) return managementError('ADMIN_SCHEMA', 'هذا المصدر أو أحد حقوله غير متاح في قاعدة البيانات الحالية. لم يُحفظ التعديل.');
  if (/Failed to fetch|NetworkError|network|fetch failed|timeout/i.test(text)) return managementError('ADMIN_NETWORK', 'تعذر التأكد من الحفظ بسبب الاتصال. حدّث السجل للتحقق قبل إعادة المحاولة.');
  return managementError('ADMIN_SAVE', 'تعذر التأكد من حفظ التعديل. حدّث السجل ثم أعد المحاولة.');
}

function assertSameUser(id) {
  if (getCurrentUser()?.id !== id) throw managementError('ADMIN_SESSION', 'تغيّر الحساب أثناء العمل. افتح السجل من جديد بعد تسجيل الدخول.');
}

export async function updateAdminRecord({ table, original, values }) {
  try {
    const resource = resourceFor(table);
    const id = getRecordId(table, original);
    if (!id) throw managementError('ADMIN_RECORD', 'السجل غير متاح للتعديل.');
    const cachedId = getCurrentUser()?.id;
    if (!cachedId) throw managementError('ADMIN_SESSION', 'سجّل الدخول بحساب الإدارة أولًا.');
    const auth = await supabase.auth.getUser();
    if (auth.error) throw auth.error;
    if (!auth.data?.user?.id || auth.data.user.id !== cachedId) throw managementError('ADMIN_SESSION', 'تغيّرت جلسة الدخول. أعد تحميل الصفحة.');
    const actorResult = await supabase.from('profiles').select('id,role,account_status').eq('id', cachedId).single();
    if (actorResult.error) throw actorResult.error;
    const actor = actorResult.data;
    if (!actor || actor.id !== cachedId || !adminRoles.has(actor.role) || (actor.account_status || 'active') !== 'active') throw managementError('ADMIN_PERMISSION', 'يلزم حساب إدارة نشط لحفظ التعديلات.');
    assertSameUser(cachedId);
    const patch = buildAdminPatch(table, original, values, actor);
    // Recheck the current target's permissions and nutrition response, without
    // using fresh values to overwrite the original edit's concurrency baseline.
    const currentResult = await supabase.from(table).select('*').eq(resource.key, id).single();
    if (currentResult.error) throw currentResult.error;
    const current = currentResult.data;
    if (!current) throw managementError('ADMIN_CONFLICT', 'السجل غير متاح الآن. أعد تحميل القائمة.');
    const allowed = new Set(getEditableFields(table, current, actor).map((field) => field.key));
    if (Object.keys(patch).some((key) => !allowed.has(key))) throw managementError('ADMIN_PERMISSION', 'تغيّرت صلاحية تعديل هذا السجل. أعد تحميله قبل المتابعة.');
    if (table === 'nutrition_requests' && patch.status === 'completed' && !String(current.response_text || '').trim()) throw managementError('ADMIN_VALIDATION', 'لا يمكن إكمال طلب التغذية قبل حفظ رد الاختصاصي.');
    assertSameUser(cachedId);
    if (!Object.keys(patch).length) return current;
    let query = supabase.from(table).update(patch).eq(resource.key, id);
    if (own(original, 'updated_at')) {
      query = original.updated_at == null ? query.is('updated_at', null) : query.eq('updated_at', original.updated_at);
    }
    for (const key of Object.keys(patch)) {
      const before = original[key];
      query = before == null ? query.is(key, null) : query.eq(key, before);
    }
    if (table === 'profiles' && own(original, 'role')) query = original.role == null ? query.is('role', null) : query.eq('role', original.role);
    const saved = await query.select('*').single();
    if (saved.error) throw saved.error;
    if (!saved.data || saved.data[resource.key] !== id) throw managementError('ADMIN_CONFLICT', 'لم تؤكد قاعدة البيانات حفظ السجل. حدّث البيانات قبل إعادة المحاولة.');
    assertSameUser(cachedId);
    return saved.data;
  } catch (error) {
    throw friendlyManagementError(error);
  }
}

const exportLabels = {
  role: { patient: 'مريض', doctor: 'طبيب', pharmacist: 'صيدلي', admin: 'إدارة', super_admin: 'مدير النظام' },
  account_status: { active: 'نشط', inactive: 'غير نشط' },
  priority: { normal: 'عادية', urgent: 'عاجلة' },
  availability: { available: 'متاح', busy: 'مشغول', offline: 'غير متاح' },
  status: { new: 'جديد', waiting: 'بانتظار الرد', pending: 'بانتظار التأكيد', confirmed: 'مؤكد', reviewing: 'قيد المراجعة', in_progress: 'قيد المتابعة', preparing: 'قيد التجهيز', ready: 'جاهز', delivering: 'قيد التوصيل', completed: 'مكتمل', cancelled: 'ملغي', transferred: 'محول' },
  fulfillment_method: { pickup: 'استلام من الصيدلية', delivery: 'توصيل' },
  request_type: { human: 'اختصاصي' },
};

function csvCell(value) {
  let text = value == null ? '' : typeof value === 'boolean' ? yesNo(value) : String(value);
  // Spreadsheet apps can ignore leading whitespace/control characters before
  // formula prefixes, even when the CSV field itself is quoted.
  if (/^[\s\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060\ufeff]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function makeAdminCsv(table, rows = []) {
  const resource = resourceFor(table);
  const body = [
    resource.columns.map((column) => column.label),
    ...rows.map((row) => resource.columns.map(({ key }) => {
      const value = row?.[key];
      if (value != null && typeof value === 'object') return '';
      const labels = exportLabels[key];
      return labels && own(labels, value) ? labels[value] : value;
    })),
  ];
  return `\uFEFF${body.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}
