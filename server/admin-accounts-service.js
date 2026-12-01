import { createHash, createHmac, randomUUID } from 'node:crypto';

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;
const PUBLIC_ROLES = new Set(['patient', 'doctor', 'pharmacist']);
const ADMIN_ROLES = new Set(['admin', 'super_admin']);
const BAN_DURATION = '876000h';
const owns = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);

export class AdminAccountsError extends Error {
  constructor(code, message, status = 400, extra = {}) {
    super(message);
    this.name = 'AdminAccountsError';
    this.code = code;
    this.status = status;
    this.retryable = false;
    Object.assign(this, extra);
  }
}

const fail = (code, message, status = 400, extra) => { throw new AdminAccountsError(code, message, status, extra); };

export function accountError(error) {
  if (error instanceof AdminAccountsError) return error;
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  if (/ADMIN_OPERATION_BUSY/.test(message)) return new AdminAccountsError('OPERATION_BUSY', 'توجد عملية جارية لهذا الحساب. أعد المحاولة بالطلب نفسه بعد قليل.', 409, { retryable: true });
  if (/ADMIN_OPERATION_UNCERTAIN|ADMIN_LEASE_LOST/.test(message)) return new AdminAccountsError('OPERATION_UNCERTAIN', 'تحتاج العملية السابقة إلى التحقق. أعد محاولة الطلب الأصلي نفسه؛ لم يُسمح بعملية متعارضة.', 409, { retryable: true });
  if (/ADMIN_REQUEST_CONFLICT|ADMIN_TARGET_CONFLICT/.test(message) || code === '23505') return new AdminAccountsError('REQUEST_CONFLICT', 'معرّف الطلب مستخدم لعملية مختلفة. حدّث البيانات وراجع العملية من جديد.', 409);
  if (/ADMIN_ROOT_UNAVAILABLE|ADMIN_ACTOR_UNAVAILABLE|ADMIN_SERVICE_ONLY/.test(message)) return new AdminAccountsError('ADMIN_ACCESS_DENIED', 'لم يعد حساب الإدارة مخولًا بهذه العملية.', 403);
  if (/ADMIN_PROTECTED_TARGET|ADMIN_INVALID_ROLE/.test(message)) return new AdminAccountsError('PROTECTED_ACCOUNT', 'هذا الحساب أو تغيير الدور محمي من هذه العملية.', 403);
  if (['PGRST202', 'PGRST205', '42P01', '42883', '42703'].includes(code) || /tibyan_admin_.*(schema cache|does not exist)/i.test(message)) return new AdminAccountsError('ADMIN_SETUP_REQUIRED', 'يلزم تفعيل ملف database/02_admin_accounts.sql في قاعدة البيانات قبل استخدام إدارة الحسابات.', 503);
  if (['23514', '23502', '22P02'].includes(code)) return new AdminAccountsError('DATABASE_CONSTRAINT', 'رفضت قاعدة البيانات إحدى قيم الحساب. راجع إعدادات الحقول والحالات المسموحة.', 409);
  if (code === '42501' || /row-level security|permission denied/i.test(message)) return new AdminAccountsError('DATABASE_PERMISSION', 'لا تسمح صلاحيات قاعدة البيانات بإتمام هذه العملية.', 403);
  if (error?.status === 429 || /rate.?limit|too many requests/i.test(message)) return new AdminAccountsError('RATE_LIMIT', 'وصلت العمليات إلى الحد المؤقت. أعد المحاولة بالطلب نفسه بعد قليل.', 429, { retryable: true });
  if (/already.*registered|already.*exists|email_exists|user_already_exists/i.test(`${code} ${message}`)) return new AdminAccountsError('PHONE_EXISTS', 'رقم الدخول مسجل مسبقًا. افتح الحساب الموجود لإدارته.', 409);
  if (/weak_password|password.*(weak|require|length)/i.test(`${code} ${message}`)) return new AdminAccountsError('PIN_POLICY', 'إعدادات المصادقة الحالية لا تقبل رمز الدخول المطلوب. راجع سياسة كلمات المرور لتوافق نظام الدخول ذي الستة أرقام.', 409);
  if (/fetch|network|timeout|abort|ECONN|ENOTFOUND/i.test(`${code} ${message}`) || Number(error?.status) >= 500) return new AdminAccountsError('OPERATION_UNCERTAIN', 'تعذر التأكد من نتيجة العملية بسبب الاتصال. أعد المحاولة بالطلب نفسه للتحقق دون تكرار الإنشاء.', 503, { retryable: true });
  return new AdminAccountsError('ACCOUNT_OPERATION_FAILED', 'تعذر إتمام عملية الحساب. لم تُعلن العملية ناجحة؛ راجع حالة الحساب قبل إعادة المحاولة.', 500);
}

async function unwrap(query) {
  const response = await query;
  if (response?.error) throw response.error;
  return response?.data ?? null;
}

function identifier(value, label = 'معرّف الحساب') {
  if (typeof value !== 'string' || !UUID.test(value)) fail('INVALID_REQUEST', `${label} غير صالح.`);
  return value.toLowerCase();
}

function stringValue(value, label, max, required = false) {
  if (value == null && !required) return '';
  if (typeof value !== 'string') fail('INVALID_REQUEST', `أدخل قيمة صحيحة لحقل ${label}.`);
  const text = value.trim();
  if ((required && !text) || text.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) fail('INVALID_REQUEST', `راجع حقل ${label}؛ الحد الأقصى ${max} حرفًا.`);
  return text;
}

function normalizedPhone(value) {
  let phone = stringValue(value, 'رقم الجوال', 30, true).replace(/\D/g, '');
  if (phone.startsWith('00')) phone = phone.slice(2);
  if (!/^\d{7,15}$/.test(phone)) fail('INVALID_REQUEST', 'رقم الجوال يجب أن يتكون من 7 إلى 15 رقمًا.');
  return phone;
}

function validPin(value) {
  if (typeof value !== 'string' || !/^\d{6}$/.test(value)) fail('INVALID_REQUEST', 'رمز الدخول يجب أن يتكون من ستة أرقام بالضبط.');
  return value;
}

function validateRequest(body, now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('INVALID_REQUEST', 'بيانات الطلب غير صالحة.');
  const common = ['action', 'requestId', 'expected'];
  const extras = {
    create: ['fullName', 'phone', 'email', 'pin', 'role', 'birthDate', 'gender', 'specialty', 'labName', 'labAddress', 'bio'],
    set_pin: ['targetId', 'pin'], set_status: ['targetId', 'status'], set_role: ['targetId', 'role'],
  };
  if (!owns(extras, body.action)) fail('INVALID_REQUEST', 'عملية الحساب المطلوبة غير مدعومة.');
  if (Object.keys(body).some((key) => !common.includes(key) && !extras[body.action].includes(key))) fail('INVALID_REQUEST', 'يتضمن الطلب حقولًا غير مسموح بها.');
  const request = { action: body.action, requestId: identifier(body.requestId, 'معرّف العملية'), expected: body.expected };
  if (typeof request.expected !== 'string' || !HASH.test(request.expected)) fail('INVALID_REQUEST', 'حدّث بيانات الحساب قبل تنفيذ العملية.');
  if (request.action !== 'create') request.targetId = identifier(body.targetId);
  if (request.action === 'set_pin') request.pin = validPin(body.pin);
  if (request.action === 'set_status') {
    if (!['active', 'inactive'].includes(body.status)) fail('INVALID_REQUEST', 'حالة الحساب المطلوبة غير صالحة.');
    request.status = body.status;
  }
  if (request.action === 'set_role') {
    if (!['patient', 'admin'].includes(body.role)) fail('INVALID_REQUEST', 'هذه الأداة تدعم دور المستخدم أو مسؤول الإدارة فقط.');
    request.role = body.role;
  }
  if (request.action === 'create') {
    if (!PUBLIC_ROLES.has(body.role)) fail('INVALID_REQUEST', 'يمكن إنشاء حساب مريض أو طبيب أو صيدلي فقط.');
    Object.assign(request, {
      role: body.role, phone: normalizedPhone(body.phone), pin: validPin(body.pin),
      fullName: stringValue(body.fullName, 'الاسم', 160, true),
      email: stringValue(body.email, 'البريد الإلكتروني', 254, true).toLowerCase(),
      birthDate: stringValue(body.birthDate, 'تاريخ الميلاد', 10),
      gender: stringValue(body.gender, 'الجنس', 10),
      specialty: stringValue(body.specialty, 'التخصص', 180, body.role === 'doctor'),
      labName: stringValue(body.labName, 'اسم المنشأة', 240),
      labAddress: stringValue(body.labAddress, 'عنوان المنشأة', 600),
      bio: stringValue(body.bio, 'النبذة', 1500),
    });
    if (!/^\S+@\S+\.\S+$/.test(request.email)) fail('INVALID_REQUEST', 'أدخل بريد تواصل صحيحًا.');
    if (request.gender && !['male', 'female'].includes(request.gender)) fail('INVALID_REQUEST', 'قيمة الجنس غير صالحة.');
    if (request.birthDate) {
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(request.birthDate) ? new Date(`${request.birthDate}T00:00:00Z`) : null;
      if (!parsed || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== request.birthDate || request.birthDate > new Date(now()).toISOString().slice(0, 10)) fail('INVALID_REQUEST', 'تاريخ الميلاد غير صالح أو يقع في المستقبل.');
    }
    if ((request.role === 'pharmacist' || request.specialty === 'المختبرات الطبية') && (!request.labName || !request.labAddress)) fail('INVALID_REQUEST', 'أدخل اسم المنشأة وعنوانها لهذا النوع من الحسابات.');
  }
  return request;
}

function isBanned(user, now) {
  if (!user?.banned_until) return false;
  const until = new Date(user.banned_until).getTime();
  return !Number.isFinite(until) || until > now();
}

function activeStatus(profile) { return profile?.account_status || 'active'; }

export function createAdminAccountsService({ client, rootId, fingerprintSecret, now = Date.now }) {
  if (!client || typeof rootId !== 'string' || !UUID.test(rootId) || typeof fingerprintSecret !== 'string' || fingerprintSecret.length < 20) {
    fail('ADMIN_SETUP_REQUIRED', 'إدارة الحسابات تحتاج إعداد مفاتيح الخادم ومعرّف مدير النظام الأساسي.', 503);
  }
  rootId = rootId.toLowerCase();
  const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  // A keyed fingerprint supports retries without storing a recoverable hash of
  // a six-digit PIN, the PIN itself, or any plaintext request body.
  const fingerprint = (value) => createHmac('sha256', fingerprintSecret).update(JSON.stringify(value)).digest('hex');

  async function authorize(token) {
    if (typeof token !== 'string' || !token || token.length > 16000) fail('AUTH_REQUIRED', 'سجّل الدخول بحساب إدارة مخول أولًا.', 401);
    let auth;
    try { auth = await unwrap(client.auth.getUser(token)); }
    catch { fail('AUTH_REQUIRED', 'انتهت جلسة الدخول أو تعذر التحقق منها.', 401); }
    if (!auth?.user?.id) fail('AUTH_REQUIRED', 'جلسة الحساب غير صالحة لهذه العملية.', 401);
    const verified = await unwrap(client.auth.admin.getUserById(auth.user.id));
    const user = verified?.user;
    if (!user || user.id !== auth.user.id || isBanned(user, now)) fail('AUTH_REQUIRED', 'جلسة الحساب غير صالحة لهذه العملية.', 401);
    const profile = await unwrap(client.from('profiles').select('*').eq('id', user.id).maybeSingle());
    const root = user.id === rootId ? profile : await unwrap(client.from('profiles').select('id,role,account_status').eq('id', rootId).maybeSingle());
    if (!root || !ADMIN_ROLES.has(root.role) || activeStatus(root) !== 'active') fail('ADMIN_SETUP_REQUIRED', 'معرّف مدير النظام الأساسي يجب أن يشير إلى حساب إدارة نشط بدور admin أو super_admin. راجع إعداد الخادم.', 503);
    if (user.id !== rootId) {
      const rootAuth = await unwrap(client.auth.admin.getUserById(rootId));
      if (!rootAuth?.user || isBanned(rootAuth.user, now)) fail('ADMIN_SETUP_REQUIRED', 'حساب مدير النظام الأساسي غير متاح للمصادقة. راجع إعداد الخادم.', 503);
    }
    if (!profile || !ADMIN_ROLES.has(profile.role) || activeStatus(profile) !== 'active') fail('ADMIN_ACCESS_DENIED', 'هذا الحساب غير مخول بإدارة الحسابات.', 403);
    // Bootstrap authority belongs only to the configured UUID. Its existing
    // administrative role is preserved so legacy role-based policies keep working.
    const isRoot = user.id === rootId;
    const metadata = user.app_metadata || {};
    if (!isRoot && (metadata.tibyan_admin_role !== profile.role || metadata.tibyan_admin_granted_by !== rootId)) {
      fail('ADMIN_GRANT_REQUIRED', 'يلزم تفعيل صلاحية هذا المسؤول من حساب مدير النظام الأساسي أولًا.', 403);
    }
    return { id: user.id, role: profile.role, fullName: profile.full_name || 'مسؤول الإدارة', isRoot, profile, auth: user, root };
  }

  async function ready() {
    const result = await unwrap(client.rpc('tibyan_admin_accounts_ready'));
    if (!result?.ready || result.version !== 2) fail('ADMIN_SETUP_REQUIRED', 'إصدار إعداد إدارة الحسابات في قاعدة البيانات غير متوافق. فعّل النسخة المرفقة من database/02_admin_accounts.sql (الإصدار 2) ثم أعد المحاولة.', 503);
  }

  function actorSnapshot(actor) {
    return hash([rootId, actor.id, actor.role, activeStatus(actor.profile), actor.profile.updated_at || null,
      actor.auth.updated_at || null, actor.auth.app_metadata?.tibyan_admin_role || null,
      actor.auth.app_metadata?.tibyan_admin_granted_by || null, actor.root.role, activeStatus(actor.root)]);
  }

  async function targetData(id) {
    const authPromise = client.auth.admin.getUserById(id).then((response) => {
      if (response.error && Number(response.error.status) !== 404 && response.error.code !== 'user_not_found') throw response.error;
      return response.data?.user || null;
    });
    const [profile, auth, doctor, pharmacy, staff, activeStaff, patient] = await Promise.all([
      unwrap(client.from('profiles').select('*').eq('id', id).maybeSingle()), authPromise,
      unwrap(client.from('doctor_profiles').select('user_id').eq('user_id', id).limit(1).maybeSingle()),
      unwrap(client.from('pharmacies').select('id').eq('owner_user_id', id).limit(1).maybeSingle()),
      unwrap(client.from('pharmacy_staff').select('pharmacy_id').eq('user_id', id).limit(1).maybeSingle()),
      unwrap(client.from('pharmacy_staff').select('pharmacy_id').eq('user_id', id).eq('is_active', true).limit(1).maybeSingle()),
      unwrap(client.from('patient_profiles').select('user_id').eq('user_id', id).limit(1).maybeSingle()),
    ]);
    if (!profile && !auth) fail('ACCOUNT_NOT_FOUND', 'الحساب المطلوب غير موجود.', 404);
    return { id, profile, auth, doctor, pharmacy, staff, activeStaff, patient };
  }

  function snapshot(actor, target) {
    return hash([actorSnapshot(actor), target.id, target.profile?.role || null,
      target.profile ? activeStatus(target.profile) : null, target.profile?.updated_at || null,
      target.profile?.phone || null, target.auth?.email || null, target.auth?.updated_at || null,
      target.auth?.banned_until || null, target.auth?.app_metadata?.tibyan_admin_role || null,
      target.auth?.app_metadata?.tibyan_admin_granted_by || null,
      target.auth?.app_metadata?.tibyan_admin_creation_state || null,
      Boolean(target.doctor), Boolean(target.pharmacy), Boolean(target.staff), Boolean(target.activeStaff), Boolean(target.patient)]);
  }

  function permissions(actor, target) {
    let protectionReason = '';
    if (target.id === rootId || target.profile?.role === 'super_admin') protectionReason = 'حساب مدير النظام محمي من التعديل عبر هذه الأدوات.';
    else if (target.id === actor.id) protectionReason = 'حسابك الحالي محمي من الإجراءات الإدارية على الحساب نفسه. استخدم إعدادات حسابك لتغيير رمزك.';
    else if (!target.auth || !target.profile) protectionReason = 'تهيئة الحساب غير مكتملة؛ يلزم وجود ملف المصادقة والملف الشخصي.';
    else if (!PUBLIC_ROLES.has(target.profile.role) && target.profile.role !== 'admin') protectionReason = 'دور الحساب الحالي غير مدعوم في هذه الأدوات.';
    else if (target.profile.role === 'admin' && !actor.isRoot) protectionReason = 'إدارة حسابات المسؤولين متاحة لمدير النظام الأساسي.';
    else if (target.auth.app_metadata?.tibyan_admin_creation_state === 'pending' && !actor.isRoot) protectionReason = 'الحساب قيد التهيئة. أعد محاولة إنشائه بالطلب الأصلي، أو اطلب من مدير النظام مراجعة تهيئته.';
    const allowed = !protectionReason;
    const professional = Boolean(target.doctor || target.pharmacy || target.staff);
    const pending = target.auth?.app_metadata?.tibyan_admin_creation_state === 'pending';
    return {
      setPin: allowed && !pending, setStatus: allowed,
      setRole: allowed && !pending && actor.isRoot && ['patient', 'admin'].includes(target.profile.role) && !professional,
      protectionReason,
    };
  }

  function view(actor, target) {
    const access = permissions(actor, target);
    return {
      id: target.id, fullName: target.profile?.full_name || target.auth?.user_metadata?.full_name || 'حساب قيد التهيئة',
      role: target.profile?.role || null, accountStatus: target.profile ? activeStatus(target.profile) : 'missing',
      phone: target.profile?.phone || target.auth?.user_metadata?.phone || '',
      email: target.profile?.metadata?.contact_email || target.auth?.user_metadata?.contact_email || '',
      authExists: Boolean(target.auth), banned: isBanned(target.auth, now), banUntil: target.auth?.banned_until || null,
      trustedAdmin: Boolean(target.profile && target.auth && (
        target.id === rootId || (ADMIN_ROLES.has(target.profile.role) && target.auth.app_metadata?.tibyan_admin_role === target.profile.role && target.auth.app_metadata?.tibyan_admin_granted_by === rootId)
      )),
      hasProfessionalProfile: Boolean(target.doctor || target.pharmacy || target.staff), hasPatientProfile: Boolean(target.patient),
      provisioningPending: target.auth?.app_metadata?.tibyan_admin_creation_state === 'pending',
      snapshot: snapshot(actor, target),
      permissions: { setPin: access.setPin, setStatus: access.setStatus, setRole: access.setRole },
      protectionReason: access.protectionReason,
    };
  }

  function verifyProvisioning(target, expectedRole) {
    const actualRole = target.profile?.role;
    if (!target.auth || !target.profile || actualRole !== expectedRole ||
        (expectedRole === 'patient' && !target.patient) ||
        (expectedRole === 'doctor' && !target.doctor) ||
        (expectedRole === 'pharmacist' && !target.pharmacy && !target.activeStaff)) {
      fail('PROVISIONING_INCOMPLETE', 'أُنشئ حساب المصادقة، لكن ملفه أو ملف الخدمة لم يكتمل. بقي الدخول محظورًا حتى مراجعة تهيئة قاعدة البيانات.', 409, { retryable: true, targetId: target.id });
    }
  }

  function assertPermission(actor, target, action) {
    const access = permissions(actor, target);
    const key = { set_pin: 'setPin', set_status: 'setStatus', set_role: 'setRole' }[action];
    if (!key || !access[key]) fail('PROTECTED_ACCOUNT', access.protectionReason || 'لا يمكن تغيير الدور بسبب وجود ملف مهني أو لعدم امتلاك الصلاحية.', 403);
  }

  async function findCreatedAuth(email, request, digest) {
    // Recovery only: Auth enforces unique login email, and trusted creation
    // metadata distinguishes this request from an existing unrelated account.
    for (let page = 1; page <= 200; page += 1) {
      const listed = await unwrap(client.auth.admin.listUsers({ page, perPage: 200 }));
      const users = listed?.users || [];
      const user = users.find((item) => item.email?.toLowerCase() === email);
      if (user) {
        if (user.app_metadata?.tibyan_admin_creation_request_id !== request.requestId || user.app_metadata?.tibyan_admin_creation_fingerprint !== digest) fail('PHONE_EXISTS', 'رقم الدخول مسجل لحساب آخر. لم يتم تعديل الحساب الموجود.', 409);
        return user;
      }
      if (users.length < 200) return null;
    }
    fail('OPERATION_UNCERTAIN', 'تعذر استكمال التحقق من عملية الإنشاء السابقة. راجع حساب المصادقة قبل إعادة الإنشاء.', 409, { retryable: true });
  }

  async function capabilities(token) {
    try {
      const actor = await authorize(token); await ready();
      return { ok: true, actor: { id: actor.id, role: actor.role, fullName: actor.fullName, isRoot: actor.isRoot },
        capabilities: { create: true, manageRoles: actor.isRoot, createRoles: [...PUBLIC_ROLES], pinLength: 6 }, snapshot: actorSnapshot(actor) };
    } catch (error) { throw accountError(error); }
  }

  async function account(token, id) {
    try {
      const actor = await authorize(token); await ready();
      return { ok: true, account: view(actor, await targetData(identifier(id))) };
    } catch (error) { throw accountError(error); }
  }

  async function execute(token, body) {
    let operation = null, actor = null, request = null, target = null, possibleMutation = false;
    const leaseToken = randomUUID();
    try {
      request = validateRequest(body, now);
      actor = await authorize(token); await ready();
      if (request.action !== 'create') {
        target = await targetData(request.targetId);
        assertPermission(actor, target, request.action);
      }
      const digest = fingerprint(request);
      const targetKey = request.action === 'create' ? `phone:${fingerprint(`${request.phone}@login.tibyan.app`)}` : `user:${request.targetId}`;
      const currentSnapshot = target ? snapshot(actor, target) : actorSnapshot(actor);
      const before = target ? { role: target.profile.role, status: activeStatus(target.profile), banned: isBanned(target.auth, now) } : {};
      operation = await unwrap(client.rpc('tibyan_admin_begin_operation', {
        p_request_id: request.requestId, p_actor_id: actor.id, p_root_id: rootId,
        p_action: request.action, p_target_key: targetKey, p_fingerprint: digest,
        p_expected_snapshot: request.expected, p_before_state: before, p_lease_token: leaseToken,
      }));
      if (!operation || operation.request_id !== request.requestId) fail('OPERATION_UNCERTAIN', 'تعذر تأكيد بدء العملية. أعد المحاولة بالطلب نفسه.', 503, { retryable: true });
      if (operation.replayed) {
        if (operation.status === 'failed') fail(operation.result?.code || 'ACCOUNT_OPERATION_FAILED', operation.result?.error || 'لم تكتمل العملية السابقة.', 409, { retryable: false, operationId: request.requestId });
        const id = operation.target_user_id || operation.result?.account_id;
        const latest = await targetData(identifier(id));
        return { ok: true, account: view(actor, latest), operationId: request.requestId, replayed: true };
      }
      possibleMutation = operation.resumed && operation.step !== 'started';
      if (!operation.resumed && currentSnapshot !== request.expected) fail('STALE_SNAPSHOT', 'تغيّرت بيانات الحساب أو صلاحية المسؤول. حدّث البيانات وراجع العملية من جديد.', 409);
      // The initial read was outside the target lock. Read again inside it so
      // a just-completed operation cannot be overwritten using an old snapshot.
      actor = await authorize(token);
      if (target) target = await targetData(request.targetId);
      const lockedSnapshot = target ? snapshot(actor, target) : actorSnapshot(actor);
      if (!operation.resumed && lockedSnapshot !== request.expected) fail('STALE_SNAPSHOT', 'تغيّرت بيانات الحساب قبل بدء الحفظ. حدّث البيانات وراجع العملية من جديد.', 409);
      if (target) assertPermission(actor, target, request.action);

      async function touch(step, id) {
        const currentActor = await authorize(token);
        if (currentActor.id !== actor.id) fail('AUTH_REQUIRED', 'تغيّر حساب الإدارة أثناء العملية.', 401);
        operation = await unwrap(client.rpc('tibyan_admin_touch_operation', {
          p_request_id: request.requestId, p_lease_token: leaseToken,
          p_target_user_id: id || null, p_step: step || null,
        }));
        if (!operation || operation.lease_token !== leaseToken) fail('OPERATION_UNCERTAIN', 'انتهت مهلة العملية. أعد محاولة الطلب نفسه.', 409, { retryable: true });
        return currentActor;
      }

      async function updateAuth(id, changes, extraMetadata = {}) {
        await touch(null, id);
        const fresh = await unwrap(client.auth.admin.getUserById(id));
        if (!fresh?.user) fail('ACCOUNT_NOT_FOUND', 'حساب المصادقة غير موجود.', 404);
        possibleMutation = true;
        const metadata = { ...(fresh.user.app_metadata || {}), ...extraMetadata,
          tibyan_last_admin_operation: request.requestId, tibyan_last_admin_fingerprint: digest };
        const updated = await unwrap(client.auth.admin.updateUserById(id, { ...changes, app_metadata: metadata }));
        if (updated?.user?.id !== id || updated.user.app_metadata?.tibyan_last_admin_operation !== request.requestId) fail('OPERATION_UNCERTAIN', 'لم تؤكد المصادقة تحديث الحساب. أعد المحاولة بالطلب نفسه.', 503, { retryable: true });
        await touch('auth_changed', id);
        return updated.user;
      }

      async function accessProfile(id, role, status) {
        await touch(null, id);
        possibleMutation = true;
        const row = await unwrap(client.rpc('tibyan_admin_apply_profile_access', {
          p_request_id: request.requestId, p_lease_token: leaseToken, p_target_id: id,
          p_role: role ?? null, p_status: status ?? null,
        }));
        if (row?.id !== id || (role && row.role !== role) || (status && row.account_status !== status)) fail('OPERATION_UNCERTAIN', 'لم تؤكد قاعدة البيانات تحديث حالة الحساب. أعد المحاولة بالطلب نفسه.', 503, { retryable: true });
        await touch('profile_changed', id);
      }

      if (request.action === 'create') {
        const email = `${request.phone}@login.tibyan.app`;
        let authUser = operation.target_user_id ? (await unwrap(client.auth.admin.getUserById(operation.target_user_id)))?.user : null;
        if (!authUser && operation.resumed) authUser = await findCreatedAuth(email, request, digest);
        if (!authUser) {
          await touch();
          possibleMutation = true;
          try {
            const created = await unwrap(client.auth.admin.createUser({
              email, password: request.pin, email_confirm: true, ban_duration: BAN_DURATION,
              user_metadata: {
                role: request.role, fullName: request.fullName, full_name: request.fullName, phone: request.phone,
                contact_email: request.email, birthDate: request.birthDate || null, birth_date: request.birthDate || null,
                gender: request.gender || null, specialty: request.specialty || null,
                labName: request.labName || null, labAddress: request.labAddress || null,
                pharmacyName: request.labName || null, pharmacyAddress: request.labAddress || null,
                bio: request.bio || null, documentName: null, login_method: 'phone_pin',
              },
              app_metadata: {
                tibyan_admin_creation_request_id: request.requestId, tibyan_admin_creation_fingerprint: digest,
                tibyan_admin_creation_actor_id: actor.id, tibyan_admin_creation_role: request.role,
                tibyan_admin_creation_state: 'pending',
              },
            }));
            authUser = created?.user;
          } catch (error) {
            const mapped = accountError(error);
            if (mapped.code === 'PHONE_EXISTS') authUser = await findCreatedAuth(email, request, digest);
            if (!authUser) throw error;
          }
        }
        if (!authUser?.id) fail('OPERATION_UNCERTAIN', 'لم يتأكد إنشاء حساب المصادقة. أعد المحاولة بالطلب نفسه.', 503, { retryable: true });
        if (authUser.email?.toLowerCase() !== email || authUser.app_metadata?.tibyan_admin_creation_request_id !== request.requestId || authUser.app_metadata?.tibyan_admin_creation_fingerprint !== digest) fail('REQUEST_CONFLICT', 'بيانات حساب المصادقة لا تتطابق مع عملية الإنشاء الأصلية.', 409);
        await touch('auth_created', authUser.id);
        target = await targetData(authUser.id);
        verifyProvisioning(target, request.role);
        if (activeStatus(target.profile) !== 'active') fail('PROVISIONING_INCOMPLETE', 'ملف الحساب موجود لكنه غير نشط وفق إعدادات قاعدة البيانات. بقي الدخول محظورًا لحين المراجعة.', 409, { retryable: true, targetId: target.id });
        await touch('profile_verified', target.id);
        await updateAuth(target.id, { ban_duration: 'none' }, { tibyan_admin_creation_state: 'ready' });
        target = await targetData(target.id);
        verifyProvisioning(target, request.role);
        if (isBanned(target.auth, now) || activeStatus(target.profile) !== 'active') fail('OPERATION_UNCERTAIN', 'لم تتأكد جاهزية الحساب للدخول. أعد المحاولة بالطلب نفسه.', 503, { retryable: true });
      } else {
        // Recheck the target after acquiring its operation lock. Other endpoint
        // operations cannot interleave with the following coordinated steps.
        target = await targetData(request.targetId);
        assertPermission(actor, target, request.action);
        const originalState = operation.before_state || before;
        if (operation.resumed && request.action !== 'set_role' && target.profile.role !== originalState.role) fail('STALE_SNAPSHOT', 'تغيّر دور الحساب أثناء العملية السابقة. يلزم مراجعة مدير النظام.', 409);
        if (request.action === 'set_pin') {
          await updateAuth(target.id, { password: request.pin });
        } else if (request.action === 'set_status') {
          if (request.status === 'inactive') {
            await accessProfile(target.id, null, 'inactive');
            await updateAuth(target.id, { ban_duration: BAN_DURATION });
          } else {
            const creation = target.auth.app_metadata || {};
            const expectedRole = creation.tibyan_admin_creation_state === 'pending' ? creation.tibyan_admin_creation_role : target.profile.role;
            if (creation.tibyan_admin_creation_state === 'pending' && !PUBLIC_ROLES.has(expectedRole)) fail('PROVISIONING_INCOMPLETE', 'علامة تهيئة الحساب غير متوافقة. يلزم مراجعتها قبل تفعيل الدخول.', 409);
            if (PUBLIC_ROLES.has(expectedRole)) verifyProvisioning(target, expectedRole);
            else if (target.profile.role !== 'admin') fail('PROVISIONING_INCOMPLETE', 'لا يمكن تفعيل حساب دون ملف خدمة صحيح.', 409);
            if (creation.tibyan_admin_creation_state === 'pending') {
              if (!actor.isRoot) fail('PROTECTED_ACCOUNT', 'استكمال تهيئة هذا الحساب متاح لمدير النظام الأساسي.', 403);
              await touch();
              try {
                await unwrap(client.rpc('tibyan_admin_claim_provisioning_recovery', {
                  p_request_id: request.requestId, p_lease_token: leaseToken,
                  p_creation_request_id: identifier(creation.tibyan_admin_creation_request_id, 'عملية الإنشاء'),
                  p_creation_fingerprint: creation.tibyan_admin_creation_fingerprint,
                }));
              } catch (error) {
                if (accountError(error).code === 'OPERATION_BUSY') fail('STALE_SNAPSHOT', 'تجري تهيئة الحساب حاليًا. انتظر اكتمال العملية ثم حدّث البيانات قبل إنشاء محاولة جديدة.', 409);
                throw error;
              }
            }
            // Keep the profile blocked until the Auth operation is confirmed.
            await accessProfile(target.id, null, 'inactive');
            await updateAuth(target.id, { ban_duration: 'none' }, creation.tibyan_admin_creation_state === 'pending' ? { tibyan_admin_creation_state: 'ready' } : {});
            await accessProfile(target.id, null, 'active');
          }
        } else if (request.action === 'set_role') {
          if (!actor.isRoot || target.doctor || target.pharmacy || target.staff || !['patient', 'admin'].includes(target.profile.role)) fail('PROTECTED_ACCOUNT', 'لا يمكن تغيير أدوار الحسابات المهنية أو منح الإدارة من هذا الحساب.', 403);
          if (request.role === 'patient' && !target.patient) fail('PROVISIONING_INCOMPLETE', 'لا يوجد ملف مريض محفوظ لهذا الحساب. لن يتم إنشاء ملف افتراضي أو حذف بياناته.', 409);
          if (!['active', 'inactive'].includes(originalState.status)) fail('UNSUPPORTED_ACCOUNT_STATE', 'للحساب حالة خاصة غير مدعومة بتغيير الدور. راجع حالة الحساب أولًا؛ لم تُفعّل صلاحياته.', 409);
          if (target.auth.app_metadata?.tibyan_admin_creation_state === 'pending') fail('PROVISIONING_INCOMPLETE', 'أكمل تهيئة الحساب قبل تغيير دوره.', 409);
          // Both halves must agree before an admin is authorized: first remove
          // the trusted grant, then update the profile, and grant last.
          await updateAuth(target.id, {}, { tibyan_admin_role: null, tibyan_admin_granted_by: null });
          await accessProfile(target.id, request.role, 'inactive');
          if (request.role === 'admin') await updateAuth(target.id, {}, { tibyan_admin_role: 'admin', tibyan_admin_granted_by: rootId });
          await accessProfile(target.id, request.role, originalState.status);
        }
        target = await targetData(target.id);
        if (request.action === 'set_status' && (activeStatus(target.profile) !== request.status || isBanned(target.auth, now) !== (request.status === 'inactive'))) fail('OPERATION_UNCERTAIN', 'لم تتطابق حالة المصادقة والملف الشخصي بعد العملية. أعد المحاولة بالطلب نفسه.', 503, { retryable: true });
        if (request.action === 'set_role' && (target.profile.role !== request.role || (request.role === 'admin' && (target.auth.app_metadata?.tibyan_admin_role !== 'admin' || target.auth.app_metadata?.tibyan_admin_granted_by !== rootId)) || (request.role === 'patient' && target.auth.app_metadata?.tibyan_admin_role))) fail('OPERATION_UNCERTAIN', 'لم يتأكد تطابق الدور والصلاحية الموثوقة. أعد المحاولة بالطلب نفسه.', 503, { retryable: true });
      }

      await touch('completed', target.id);
      await unwrap(client.rpc('tibyan_admin_finish_operation', {
        p_request_id: request.requestId, p_lease_token: leaseToken, p_outcome: 'succeeded',
        p_result: { account_id: target.id, code: 'OK', retryable: false },
      }));
      return { ok: true, account: view(actor, target), operationId: request.requestId, replayed: false };
    } catch (rawError) {
      let error = accountError(rawError);
      if (operation && !operation.replayed && request) {
        const retryable = error.retryable || (possibleMutation && ['ACCOUNT_OPERATION_FAILED', 'DATABASE_CONSTRAINT', 'DATABASE_PERMISSION'].includes(error.code));
        error.retryable = retryable;
        try {
          await unwrap(client.rpc('tibyan_admin_finish_operation', {
            p_request_id: request.requestId, p_lease_token: leaseToken,
            p_outcome: retryable ? 'retryable' : 'failed',
            p_result: { ...(target?.id || operation.target_user_id ? { account_id: target?.id || operation.target_user_id } : {}), code: error.code, error: error.message, retryable },
          }));
        } catch { error = new AdminAccountsError('OPERATION_UNCERTAIN', 'تعذر تأكيد نتيجة العملية. احتفظ بمعرّفها وأعد إرسال الطلب نفسه للتحقق.', 503, { retryable: true }); }
        error.operationId = request.requestId;
      }
      const affectedId = target?.id || operation?.target_user_id;
      if (actor && target && !['AUTH_REQUIRED', 'ADMIN_ACCESS_DENIED', 'ADMIN_GRANT_REQUIRED'].includes(error.code)) {
        if (possibleMutation) {
          // An earlier step may have changed Auth or the profile before the
          // failure. Never describe that account using the old snapshot.
          try {
            const currentActor = await authorize(token);
            error.account = view(currentActor, await targetData(target.id));
          } catch { /* Keep the safe identifier when current state is unknown. */ }
        } else error.account = view(actor, target);
      }
      if (!error.account && affectedId) error.targetId = affectedId;
      throw error;
    }
  }

  return { capabilities, account, execute };
}
