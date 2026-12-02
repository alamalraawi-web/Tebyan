import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCheck, CircleCheck, KeyRound, Loader2, RefreshCw, ShieldCheck, UserPlus, UserRound, X } from 'lucide-react';
import { getCurrentUser } from '../auth/authStore.js';
import { AdminDialog } from './AdminControls.js';
import {
  ADMIN_ACCOUNT_ROLES, ADMIN_ACCOUNT_SPECIALTIES, buildCreateAccountFields,
  fetchAdminAccount, fetchAdminAccountCapabilities, newAdminAccountRequestId,
  normalizeAccountDigits, submitAdminAccountOperation, validateAccountPin,
} from './adminAccountsClient.js';

const EMPTY_FORM = { fullName: '', phone: '', email: '', pin: '', confirmPin: '', role: 'patient', birthDate: '', gender: '', specialty: '', labName: '', labAddress: '', bio: '', targetRole: 'admin' };
const RELOAD_CODES = new Set(['STALE_SNAPSHOT', 'REQUEST_CONFLICT', 'SESSION_CHANGED', 'SESSION_REQUIRED']);
const ACTION_LABELS = { create: 'إنشاء الحساب', set_pin: 'تعيين رمز الدخول', set_status: 'تحديث حالة الدخول', set_role: 'تحديث صلاحية الإدارة' };
const SUCCESS_LABELS = { create: 'تم إنشاء الحساب بنجاح.', set_pin: 'تم تعيين رمز الدخول الجديد بنجاح.', set_status: 'تم تحديث حالة الدخول بنجاح.', set_role: 'تم تحديث صلاحية الإدارة بنجاح.' };

function isStopped(account) {
  return account?.accountStatus !== 'active' || account?.banned === true;
}

function AccountSummary({ account }) {
  if (!account) return null;
  const stopped = isStopped(account);
  return <div className="admin-account-summary">
    <span className="admin-account-avatar"><UserRound /></span>
    <div><strong>{account.fullName || 'حساب تبيان'}</strong><span>{ADMIN_ACCOUNT_ROLES[account.role] || account.role || 'مستخدم'}{account.phone ? <> · <bdi>{account.phone}</bdi></> : null}</span></div>
    <span className={`admin-account-state ${stopped ? 'stopped' : ''}`}>{stopped ? 'الدخول موقوف' : 'الدخول متاح'}</span>
  </div>;
}

function PinFields({ values, update, id, disabled }) {
  return <>
    <div className="admin-control-field"><label htmlFor={`${id}-pin`}>رمز الدخول الجديد <span aria-hidden="true">*</span></label><input id={`${id}-pin`} name="pin" type="password" inputMode="numeric" autoComplete="new-password" minLength={6} maxLength={6} pattern="[0-9]{6}" value={values.pin} onChange={update} required disabled={disabled} dir="ltr" /><small>6 أرقام. لا يُعرض الرمز في صفحة المراجعة.</small></div>
    <div className="admin-control-field"><label htmlFor={`${id}-confirmPin`}>تأكيد رمز الدخول <span aria-hidden="true">*</span></label><input id={`${id}-confirmPin`} name="confirmPin" type="password" inputMode="numeric" autoComplete="new-password" minLength={6} maxLength={6} pattern="[0-9]{6}" value={values.confirmPin} onChange={update} required disabled={disabled} dir="ltr" /></div>
  </>;
}

function CreateFields({ values, update, id, capabilities, disabled }) {
  const facility = values.role === 'pharmacist' || (values.role === 'doctor' && values.specialty === 'المختبرات الطبية');
  const facilityLabel = values.role === 'pharmacist' ? 'الصيدلية' : 'المختبر';
  const input = (name, label, extra = {}) => <div className={`admin-control-field ${extra.wide ? 'wide' : ''}`} key={name}>
    <label htmlFor={`${id}-${name}`}>{label}{extra.required && <span aria-hidden="true"> *</span>}</label>
    <input id={`${id}-${name}`} name={name} value={values[name]} onChange={update} disabled={disabled} type={extra.type || 'text'} maxLength={extra.maxLength || 160} required={extra.required} autoComplete={extra.autoComplete || 'off'} dir={extra.dir} />
    {extra.hint && <small>{extra.hint}</small>}
  </div>;
  return <div className="admin-control-form-grid">
    {input('fullName', 'الاسم الكامل', { required: true, autoComplete: 'name' })}
    <div className="admin-control-field"><label htmlFor={`${id}-role`}>نوع الحساب <span aria-hidden="true">*</span></label><select id={`${id}-role`} name="role" value={values.role} onChange={update} required disabled={disabled}>{(capabilities.createRoles || []).map((role) => <option value={role} key={role}>{ADMIN_ACCOUNT_ROLES[role] || role}</option>)}</select><small>{capabilities.manageRoles ? 'يمكن منح صلاحية الإدارة للحسابات المؤهلة بعد إنشائها.' : 'اختر نوع الحساب المناسب لخدمات المستخدم.'}</small></div>
    {input('phone', 'رقم الجوال للدخول', { required: true, type: 'tel', maxLength: 24, dir: 'ltr', autoComplete: 'tel', hint: 'استخدم صيغة الرقم نفسها عند تسجيل الدخول.' })}
    {input('email', 'البريد الإلكتروني للتواصل', { required: true, type: 'email', maxLength: 254, autoComplete: 'email', dir: 'ltr' })}
    <PinFields values={values} update={update} id={id} disabled={disabled} />
    {values.role === 'patient' && <>
      {input('birthDate', 'تاريخ الميلاد', { type: 'date' })}
      <div className="admin-control-field"><label htmlFor={`${id}-gender`}>الجنس</label><select id={`${id}-gender`} name="gender" value={values.gender} onChange={update} disabled={disabled}><option value="">غير محدد</option><option value="male">ذكر</option><option value="female">أنثى</option></select></div>
    </>}
    {values.role === 'doctor' && <>
      <div className="admin-control-field wide"><label htmlFor={`${id}-specialty`}>التخصص الطبي <span aria-hidden="true">*</span></label><select id={`${id}-specialty`} name="specialty" value={values.specialty} onChange={update} required disabled={disabled}><option value="">اختر التخصص</option>{ADMIN_ACCOUNT_SPECIALTIES.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
      <div className="admin-control-field wide"><label htmlFor={`${id}-bio`}>نبذة مهنية</label><textarea id={`${id}-bio`} name="bio" value={values.bio} onChange={update} rows={3} maxLength={1500} disabled={disabled} /></div>
    </>}
    {facility && <>{input('labName', `اسم ${facilityLabel}`, { required: true, maxLength: 180 })}{input('labAddress', `عنوان ${facilityLabel}`, { required: true, maxLength: 600 })}</>}
  </div>;
}

function reviewRows(operation, fields, account) {
  if (operation === 'create') {
    const labels = { fullName: 'الاسم', phone: 'جوال الدخول', email: 'بريد التواصل', role: 'نوع الحساب', birthDate: 'تاريخ الميلاد', gender: 'الجنس', specialty: 'التخصص', labName: fields.role === 'pharmacist' ? 'الصيدلية' : 'المختبر', labAddress: 'العنوان', bio: 'النبذة المهنية' };
    return [...Object.entries(fields).filter(([key]) => key !== 'pin').map(([key, value]) => [labels[key] || key, key === 'role' ? ADMIN_ACCOUNT_ROLES[value] : key === 'gender' ? value === 'male' ? 'ذكر' : 'أنثى' : value]), ['رمز الدخول', '••••••']];
  }
  if (operation === 'set_pin') return [['الحساب', account.fullName || account.phone], ['رمز الدخول الجديد', '••••••']];
  if (operation === 'set_status') return [['الحساب', account.fullName || account.phone], ['حالة الدخول الحالية', isStopped(account) ? 'موقوف' : 'متاح'], ['الحالة بعد الحفظ', fields.status === 'active' ? 'الدخول متاح' : 'الدخول موقوف']];
  return [['الحساب', account.fullName || account.phone], ['صلاحية الإدارة الحالية', account.trustedAdmin ? 'مفعّلة' : 'غير مفعّلة'], ['الدور بعد الحفظ', ADMIN_ACCOUNT_ROLES[fields.role]]];
}

export function AdminAccountDialog({ mode = 'account', targetId, user, onClose, onChanged }) {
  const creating = mode === 'create';
  const id = useId();
  const [service, setService] = useState(null);
  const [account, setAccount] = useState(null);
  const [values, setValues] = useState({ ...EMPTY_FORM });
  const [operation, setOperation] = useState(creating ? 'create' : '');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  const [review, setReview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const pendingOperation = useRef(null);
  const actionLock = useRef(false);
  const alive = useRef(true);
  const loadController = useRef(null);
  const loadGeneration = useRef(0);
  const dirty = Boolean(review || values.pin || values.confirmPin || (creating && ['fullName', 'phone', 'email', 'birthDate', 'gender', 'specialty', 'labName', 'labAddress', 'bio'].some((key) => values[key])));

  const reload = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const generation = ++loadGeneration.current;
    pendingOperation.current = null;
    setLoading(true); setLoadError(null); setError(null); setReview(null); setResult(null);
    setValues((current) => ({ ...current, pin: '', confirmPin: '' }));
    try {
      const [capabilities, details] = await Promise.all([
        fetchAdminAccountCapabilities({ signal: controller.signal }),
        creating ? Promise.resolve(null) : fetchAdminAccount(targetId, { signal: controller.signal }),
      ]);
      if (!alive.current || generation !== loadGeneration.current || getCurrentUser()?.id !== user?.id) return;
      if (capabilities.actor?.id !== user?.id) throw new Error('تغيّرت جلسة الإدارة. أعد تحميل الصفحة.');
      setService(capabilities);
      setAccount(details?.account || null);
      setValues((current) => ({ ...current, role: capabilities.capabilities?.createRoles?.includes(current.role) ? current.role : capabilities.capabilities?.createRoles?.[0] || 'patient', targetRole: details?.account?.trustedAdmin ? 'patient' : 'admin' }));
      setOperation(creating ? 'create' : '');
    } catch (failure) {
      if (alive.current && generation === loadGeneration.current && failure.code !== 'ABORTED') setLoadError(failure);
    } finally {
      if (alive.current && generation === loadGeneration.current) setLoading(false);
    }
  }, [creating, targetId, user?.id]);

  useEffect(() => {
    alive.current = true;
    void reload();
    return () => { alive.current = false; pendingOperation.current = null; loadController.current?.abort(); };
  }, [reload]);

  useEffect(() => {
    const clear = () => {
      if (getCurrentUser()?.id !== user?.id) {
        pendingOperation.current = null;
        setValues({ ...EMPTY_FORM });
        onClose();
      }
    };
    window.addEventListener('tibyan:auth-changed', clear);
    return () => window.removeEventListener('tibyan:auth-changed', clear);
  }, [onClose, user?.id]);

  useEffect(() => {
    if ((!dirty && !busy) || result) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy, result]);

  function finishClose() {
    pendingOperation.current = null;
    setValues({ ...EMPTY_FORM });
    onClose();
  }

  function close() {
    if (actionLock.current) return;
    if (dirty && !result) setDiscard(true);
    else finishClose();
  }

  function update(event) {
    const { name, value } = event.target;
    setValues((current) => {
      if (name === 'role') return { ...current, role: value, specialty: '', labName: '', labAddress: '', birthDate: '', gender: '', bio: '' };
      if (name === 'pin' || name === 'confirmPin') return { ...current, [name]: normalizeAccountDigits(value).replace(/\D/g, '').slice(0, 6) };
      return { ...current, [name]: value };
    });
    setError(null);
  }

  function choose(next) {
    if (busy) return;
    pendingOperation.current = null;
    setValues((current) => ({ ...current, pin: '', confirmPin: '', targetRole: account?.trustedAdmin ? 'patient' : 'admin' }));
    setReview(null); setError(null); setOperation(next);
  }

  function reviewChanges(event) {
    event.preventDefault();
    if (busy || loading) return;
    setError(null);
    try {
      let fields;
      if (creating) fields = buildCreateAccountFields(values, service?.capabilities);
      else {
        const permission = { set_pin: 'setPin', set_status: 'setStatus', set_role: 'setRole' }[operation];
        if (!permission || !account?.permissions?.[permission]) throw new Error(account?.protectionReason || 'هذا الإجراء غير متاح ضمن صلاحياتك.');
        fields = { targetId: account.id };
        if (operation === 'set_pin') fields.pin = validateAccountPin(values.pin, values.confirmPin);
        else if (operation === 'set_status') fields.status = isStopped(account) ? 'active' : 'inactive';
        else {
          if (!['patient', 'admin'].includes(values.targetRole)) throw new Error('اختر صلاحية متاحة.');
          if ((values.targetRole === 'admin' && account.trustedAdmin) || (values.targetRole === 'patient' && account.role === 'patient' && !account.trustedAdmin)) throw new Error('اختر تغييرًا يختلف عن الصلاحية الحالية.');
          fields.role = values.targetRole;
        }
      }
      const expected = creating ? service?.snapshot : account?.snapshot;
      if (!expected) throw new Error('حدّث بيانات الحساب قبل المتابعة.');
      pendingOperation.current = { action: operation, requestId: newAdminAccountRequestId(), expected, ...fields };
      setReview(reviewRows(operation, fields, account));
    } catch (failure) { setError(failure); }
  }

  async function save() {
    if (actionLock.current || !pendingOperation.current) return;
    actionLock.current = true;
    const payload = pendingOperation.current;
    setBusy(true); setError(null);
    try {
      const confirmed = await submitAdminAccountOperation(payload);
      if (!alive.current || getCurrentUser()?.id !== user?.id) return;
      pendingOperation.current = null;
      setValues({ ...EMPTY_FORM }); setReview(null); setOperation('');
      setAccount(confirmed.account);
      setResult({ account: confirmed.account, action: payload.action, refreshWarning: false });
      window.dispatchEvent(new Event('tibyan:data-refresh'));
      try {
        const refreshed = await onChanged?.();
        if (alive.current && refreshed === false) setResult((current) => current ? { ...current, refreshWarning: true } : current);
      } catch {
        if (alive.current) setResult((current) => current ? { ...current, refreshWarning: true } : current);
      }
    } catch (failure) {
      if (!alive.current || getCurrentUser()?.id !== user?.id) return;
      setError(failure);
      if (!failure.retryable && !failure.uncertain) {
        pendingOperation.current = null;
        setReview(null);
        setValues((current) => ({ ...current, pin: '', confirmPin: '' }));
      }
    } finally {
      actionLock.current = false;
      if (alive.current) setBusy(false);
    }
  }

  const needsReload = RELOAD_CODES.has(error?.code);
  const pendingRetry = Boolean(pendingOperation.current && error && (error.retryable || error.uncertain));
  const permissions = account?.permissions || {};
  const noOperations = !permissions.setPin && !permissions.setStatus && !permissions.setRole;
  const canSubmit = creating ? service?.capabilities?.create === true : Boolean(operation);
  const dialogTitle = creating ? 'إضافة حساب جديد' : 'إدارة الدخول والصلاحيات';

  return <AdminDialog title={dialogTitle} subtitle={creating ? 'حساب جديد ضمن منظومة تبيان' : account?.fullName || 'تحميل بيانات الحساب'} busy={busy} onClose={close} className="admin-account-dialog">
    {discard ? <div className="admin-control-discard"><AlertCircle /><h3>{pendingRetry ? 'لم تتأكد نتيجة العملية بعد' : 'لديك بيانات لم تُحفظ'}</h3><p>{pendingRetry ? 'قد تكون العملية قد نُفذت. يمكنك متابعة فحصها بالطلب نفسه، أو الإغلاق ومراجعة الحساب قبل بدء عملية جديدة.' : 'يمكنك متابعة الإدخال أو إغلاق النافذة وتجاهل البيانات المدخلة.'}</p><div className="admin-control-buttons"><button type="button" className="admin-control-button primary" onClick={() => setDiscard(false)}>متابعة</button><button type="button" className="admin-control-button danger" onClick={finishClose}>إغلاق النافذة</button></div></div>
      : loading ? <div className="admin-control-dialog-body admin-account-loading" role="status"><Loader2 className="admin-control-spin" /><p>جارٍ التحقق من الصلاحيات وبيانات الحساب…</p></div>
        : loadError ? <><div className="admin-control-dialog-body"><div className="admin-control-message error" role="alert"><AlertCircle /><span>{loadError.message || 'تعذر تحميل بيانات إدارة الحسابات.'}</span></div></div><footer className="admin-control-dialog-foot"><button type="button" className="admin-control-button" onClick={finishClose}>إغلاق</button><button type="button" className="admin-control-button primary" onClick={() => void reload()}><RefreshCw />إعادة المحاولة</button></footer></>
          : result ? <><div className="admin-control-dialog-body"><div className="admin-account-success" role="status"><CircleCheck /><h3>{SUCCESS_LABELS[result.action]}</h3><p>{result.action === 'create' ? 'يمكنك متابعة الحساب من إدارة المستخدمين.' : 'حُفظ الإجراء على الحساب المحدد.'}</p></div><AccountSummary account={result.account} />{result.action === 'set_pin' && <p className="admin-control-hint">أبلغ صاحب الحساب بالرمز الجديد عبر وسيلة تواصل مناسبة.</p>}{result.refreshWarning && <p className="admin-control-hint" role="status">تم الحفظ، لكن تعذر تحديث القائمة. اضغط «تحديث» في اللوحة لعرض آخر البيانات.</p>}</div><footer className="admin-control-dialog-foot"><button type="button" className="admin-control-button primary" onClick={finishClose}><CheckCheck />تم</button></footer></>
            : <form onSubmit={reviewChanges}>
              <div className="admin-control-dialog-body">
                {!creating && <AccountSummary account={account} />}
                {error && <div className="admin-control-message error" role="alert"><AlertCircle /><span>{error.message || 'تعذر إتمام الإجراء.'}{error.code === 'PROVISIONING_INCOMPLETE' && <small className="admin-account-error-detail">يبقى الحساب موقوفًا حتى استكمال تهيئته. استخدم إعادة الفحص بالطلب نفسه بعد معالجة التهيئة.</small>}</span></div>}
                {needsReload && <div className="admin-account-reload"><p>حدّث الصلاحيات وحالة الحساب، ثم راجع الإجراء من جديد.</p><button type="button" className="admin-control-button" onClick={() => void reload()}><RefreshCw />تحديث بيانات الحساب</button></div>}
                {review ? <>
                  <div className="admin-control-review-title"><ShieldCheck /><div><h3>مراجعة {ACTION_LABELS[operation]}</h3><p>تأكد من الحساب والبيانات قبل التأكيد.</p></div></div>
                  <dl className="admin-account-review">{review.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                  {operation === 'set_status' && <p className="admin-control-hint">{isStopped(account) ? 'سيُسمح للحساب بالدخول مرة أخرى.' : 'سيُوقف تسجيل الدخول لهذا الحساب.'}</p>}
                  {operation === 'set_role' && <p className="admin-control-hint">{values.targetRole === 'admin' ? 'سيحصل الحساب على صلاحيات مسؤول الإدارة داخل تبيان.' : 'ستُسحب صلاحيات الإدارة، ويبقى الحساب كمستخدم مريض.'}</p>}
                  {pendingRetry && <p className="admin-control-hint">إعادة الفحص تستخدم الطلب نفسه للتحقق من نتيجته، مع الحفاظ على الإجراء الذي راجعته.</p>}
                </> : <>
                  {creating ? service?.capabilities?.create ? <CreateFields values={values} update={update} id={id} capabilities={service.capabilities} disabled={busy || needsReload} /> : <p className="admin-control-hint">إنشاء الحسابات غير متاح ضمن صلاحيات حسابك.</p> : <>
                    {account?.protectionReason && <p className="admin-control-hint">{account.protectionReason}</p>}
                    {!noOperations && <div className="admin-account-actions" aria-label="أدوات الحساب">
                      {permissions.setPin && <button type="button" className={`admin-control-button ${operation === 'set_pin' ? 'primary' : ''}`} aria-pressed={operation === 'set_pin'} disabled={busy || needsReload} onClick={() => choose('set_pin')}><KeyRound />رمز الدخول</button>}
                      {permissions.setStatus && <button type="button" className={`admin-control-button ${operation === 'set_status' ? 'primary' : ''}`} aria-pressed={operation === 'set_status'} disabled={busy || needsReload} onClick={() => choose('set_status')}><ShieldCheck />{isStopped(account) ? 'إعادة تفعيل الدخول' : 'إيقاف الدخول'}</button>}
                      {permissions.setRole && <button type="button" className={`admin-control-button ${operation === 'set_role' ? 'primary' : ''}`} aria-pressed={operation === 'set_role'} disabled={busy || needsReload} onClick={() => choose('set_role')}><UserPlus />صلاحية الإدارة</button>}
                    </div>}
                    {noOperations && !account?.protectionReason && <p className="admin-control-hint">لا توجد إجراءات حساب متاحة ضمن صلاحياتك الحالية.</p>}
                    {operation === 'set_pin' && <div className="admin-control-form-grid"><PinFields values={values} update={update} id={id} disabled={busy || needsReload} /></div>}
                    {operation === 'set_status' && <div className="admin-account-action-copy"><h3>{isStopped(account) ? 'إعادة تفعيل دخول الحساب' : 'إيقاف دخول الحساب'}</h3><p>{isStopped(account) ? 'سيُسمح لصاحب الحساب بتسجيل الدخول مجددًا باستخدام بياناته.' : 'سيُوقف تسجيل الدخول للحساب. تبقى سجلاته وبيانات خدماته محفوظة.'}</p></div>}
                    {operation === 'set_role' && <div className="admin-control-field"><label htmlFor={`${id}-targetRole`}>الصلاحية بعد الحفظ</label><select id={`${id}-targetRole`} name="targetRole" value={values.targetRole} onChange={update} disabled={busy || needsReload}><option value="admin">منح صلاحية مسؤول الإدارة</option><option value="patient">سحب الإدارة وإبقاء الحساب كمريض</option></select><small>تتوفر هذه العملية للحسابات التي يسمح النظام بتغيير صلاحيتها.</small></div>}
                    {!operation && !noOperations && <p className="admin-control-hint">اختر الإجراء المطلوب، ثم راجع التفاصيل قبل الحفظ.</p>}
                  </>}
                </>}
              </div>
              <footer className="admin-control-dialog-foot">
                <small>{busy ? 'جارٍ تنفيذ الإجراء…' : review ? 'الإجراء جاهز للمراجعة' : 'تُحفظ التغييرات بعد تأكيدك'}</small>
                {review ? <>
                  {!pendingRetry && <button type="button" className="admin-control-button" disabled={busy} onClick={() => { pendingOperation.current = null; setReview(null); setError(null); }}><ArrowLeft />رجوع</button>}
                  <button type="button" className="admin-control-button primary" disabled={busy || needsReload || !pendingOperation.current} onClick={() => void save()}>{busy ? <Loader2 className="admin-control-spin" /> : <CheckCheck />}{busy ? 'جارٍ التنفيذ…' : pendingRetry ? 'إعادة فحص العملية' : 'تأكيد الإجراء'}</button>
                </> : <><button type="button" className="admin-control-button" onClick={close} disabled={busy}><X />إغلاق</button>{canSubmit && <button type="submit" className="admin-control-button primary" disabled={busy || needsReload}><CheckCheck />مراجعة الإجراء</button>}</>}
              </footer>
            </form>}
  </AdminDialog>;
}
