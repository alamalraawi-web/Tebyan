import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Bell, CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, Download, Eye, FileSearch, HelpCircle, Loader2, Pencil, RefreshCw, Save, Search, Settings2, ShieldCheck, SlidersHorizontal, Stethoscope, UsersRound, X } from 'lucide-react';
import { getCurrentUser } from '../auth/authStore.js';
import { useNotifications } from '../followup/Notifications.js';
import { dateLabel, friendlyError, statusLabel } from '../followup/model.js';
import { ADMIN_RESOURCES, buildAdminPatch, getEditableFields, getInitialValues, getRecordId, getRecordTitle, makeAdminCsv, updateAdminRecord } from './adminManagement.js';
import { ADMIN_PREFERENCES_EVENT, readAdminPreferences, saveAdminRefresh } from './adminPreferences.js';
import ProviderDocumentsPanel from '../facility/ProviderDocumentsPanel.js';
import './adminControls.css';

const ManagementContext = createContext(null);
const ROLE_LABELS = { patient: 'مريض', doctor: 'طبيب', pharmacist: 'صيدلي', admin: 'مسؤول الإدارة', super_admin: 'مدير النظام' };
const EXTRA_LABELS = { inactive: 'موقوف', active: 'نشط', busy: 'مشغول', offline: 'غير متاح', normal: 'عادية', urgent: 'عاجلة', male: 'ذكر', female: 'أنثى', delivery: 'توصيل', pickup: 'استلام من الصيدلية', SAR: 'ريال سعودي', YER: 'ريال يمني', USD: 'دولار أمريكي' };
const READ_ONLY_DETAILS = [
  ['full_name', 'الاسم'], ['name', 'الاسم'], ['role', 'الدور'], ['phone', 'رقم الجوال'], ['specialty_text', 'التخصص'],
  ['patient_name', 'المريض'], ['patient_phone', 'جوال المريض'], ['customer_name', 'العميل'], ['customer_phone', 'جوال العميل'],
  ['booking_number', 'رقم الحجز'], ['consultation_number', 'رقم الاستشارة'], ['request_number', 'رقم الطلب'], ['order_number', 'رقم الطلب'],
  ['scheduled_date', 'تاريخ الموعد'], ['scheduled_time', 'وقت الموعد'], ['topic', 'موضوع الاستشارة'], ['goal', 'هدف الطلب'],
  ['question', 'تفاصيل الطلب'], ['response_text', 'رد المختص'], ['delivery_address', 'عنوان التوصيل'],
  ['total', 'إجمالي الطلب'], ['currency', 'العملة'], ['payment_status', 'حالة الدفع'], ['created_at', 'تاريخ الإنشاء'], ['updated_at', 'آخر تحديث'],
];

function readable(value, key = '', field) {
  if (value === null || value === undefined || value === '') return 'غير محدد';
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  const option = field?.options?.find(([id]) => String(id) === String(value));
  if (option) return option[1];
  const has = (map, item) => Object.prototype.hasOwnProperty.call(map, item);
  if (key === 'role') return has(ROLE_LABELS, value) ? ROLE_LABELS[value] : String(value);
  if (key.endsWith('_at')) return dateLabel(value);
  if (typeof value === 'number') return value.toLocaleString('ar-SA');
  if (Array.isArray(value)) return value.map((item) => String(item ?? '')).join('، ');
  if (['account_status', 'availability', 'priority', 'gender', 'fulfillment_method', 'currency'].includes(key) && has(EXTRA_LABELS, value)) return EXTRA_LABELS[value];
  if (['status', 'payment_status'].includes(key)) return statusLabel(String(value));
  if (typeof value === 'object') {
    try { return JSON.stringify(value); } catch { return 'غير متاح'; }
  }
  return String(value);
}

export function AdminDialog({ title, subtitle, children, onClose, busy = false, className = '' }) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const backdropRef = useRef(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const siblings = [...document.body.children].filter((node) => node !== backdropRef.current && node.tagName !== 'SCRIPT' && node.tagName !== 'STYLE' && !node.classList?.contains('tibyan-global-privacy-lock'));
    const previousInert = siblings.map((node) => [node, node.inert]);
    siblings.forEach((node) => { node.inert = true; });
    document.body.style.overflow = 'hidden';
    const dialog = dialogRef.current;
    const selectors = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]';
    dialog?.focus();
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busyRef.current) closeRef.current();
      }
      if (event.key !== 'Tab') return;
      const focusable = [...(dialog?.querySelectorAll(selectors) || [])].filter((node) => node.getClientRects().length);
      if (!focusable.length) { event.preventDefault(); dialog?.focus(); return; }
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
      previousInert.forEach(([node, inert]) => { node.inert = inert; });
      if (previousFocus?.isConnected) previousFocus.focus?.();
    };
  }, []);

  return createPortal(
    <div ref={backdropRef} className="admin-control-backdrop" dir="rtl" onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section ref={dialogRef} className={`admin-control-dialog ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-busy={busy} tabIndex={-1}>
        <header className="admin-control-dialog-head">
          <span className="admin-control-dialog-symbol"><SlidersHorizontal /></span>
          <div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <button type="button" className="admin-control-icon" onClick={onClose} disabled={busy} aria-label="إغلاق النافذة"><X /></button>
        </header>
        {children}
      </section>
    </div>, document.body,
  );
}

function RecordFacts({ table, row, user, snapshot }) {
  const fields = ADMIN_RESOURCES[table]?.fields || [];
  const facts = new Map(READ_ONLY_DETAILS.map(([key, label]) => [key, { key, label }]));
  fields.forEach((field) => { if (!facts.has(field.key)) facts.set(field.key, field); });
  const related = table === 'doctor_profiles' ? snapshot?.profiles?.find((profile) => profile.id === row.user_id) : null;
  const documentOwnerId = table === 'doctor_profiles' ? row.user_id : table === 'pharmacies' ? row.owner_user_id : table === 'profiles' && ['doctor', 'pharmacist'].includes(row.role) ? row.id : null;
  return <><dl className="admin-control-facts">
    {related && <div><dt>الطبيب</dt><dd>{related.full_name || 'طبيب تبيان'}</dd></div>}
    {[...facts.values()].filter((field) => Object.prototype.hasOwnProperty.call(row, field.key)).map((field) => (
      <div key={field.key} className={['question', 'response_text', 'topic', 'bio', 'notes', 'address', 'delivery_address'].includes(field.key) ? 'wide' : ''}>
        <dt>{field.label}</dt><dd>{readable(row[field.key], field.key, field)}</dd>
      </div>
    ))}
    <div className="wide"><dt>معرّف السجل</dt><dd><bdi className="admin-control-record-id">{getRecordId(table, row)}</bdi></dd></div>
    {table === 'profiles' && row.id === user?.id && <div className="wide"><dt>الحساب الحالي</dt><dd>تظل حالة وصولك محمية أثناء إدارة اللوحة.</dd></div>}
  </dl>{documentOwnerId && <ProviderDocumentsPanel userId={documentOwnerId} readOnly />}</>;
}

function RecordEditor({ selection, user, snapshot, onClose, onSaved }) {
  const { table, row, mode } = selection;
  const fields = useMemo(() => getEditableFields(table, row, user), [table, row, user]);
  const initial = useMemo(() => getInitialValues(table, row, user), [table, row, user]);
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState(null);
  const [discard, setDiscard] = useState(false);
  const submitting = useRef(false);
  const alive = useRef(true);
  const formId = useId();
  const dirty = fields.some((field) => values[field.key] !== initial[field.key]);
  const title = table === 'doctor_profiles' ? snapshot?.profiles?.find((profile) => profile.id === row.user_id)?.full_name || getRecordTitle(table, row) : getRecordTitle(table, row);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!dirty || mode !== 'edit') return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, mode]);

  function close() {
    if (submitting.current) return;
    if (dirty && mode === 'edit') setDiscard(true);
    else onClose();
  }

  function reviewChanges(event) {
    event.preventDefault();
    setError('');
    try {
      const patch = buildAdminPatch(table, row, values, user);
      if (!Object.keys(patch).length) { setError('لم تغيّر أي بيانات بعد.'); return; }
      setReview(patch);
    } catch (failure) { setError(failure.message || 'راجع الحقول قبل الحفظ.'); }
  }

  async function save() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true); setError('');
    try {
      const confirmed = await updateAdminRecord({ table, original: row, values });
      if (!alive.current || getCurrentUser()?.id !== user?.id) return;
      await onSaved(table, confirmed);
    } catch (failure) {
      if (alive.current) { setError(failure?.message || 'تعذر حفظ التغييرات.'); setReview(null); }
    } finally {
      submitting.current = false;
      if (alive.current) setBusy(false);
    }
  }

  return <AdminDialog title={mode === 'edit' ? `إدارة ${ADMIN_RESOURCES[table].singular}` : `تفاصيل ${ADMIN_RESOURCES[table].singular}`} subtitle={title} onClose={close} busy={busy}>
    {discard ? <div className="admin-control-discard">
      <AlertCircle /><h3>لديك تعديلات لم تُحفظ</h3><p>يمكنك متابعة التعديل أو إغلاق النافذة وتجاهل هذه التعديلات.</p>
      <div className="admin-control-buttons"><button type="button" className="admin-control-button primary" onClick={() => setDiscard(false)}>متابعة التعديل</button><button type="button" className="admin-control-button danger" onClick={onClose}>تجاهل التعديلات</button></div>
    </div> : mode === 'view' ? <>
      <div className="admin-control-dialog-body"><RecordFacts table={table} row={row} user={user} snapshot={snapshot} /></div>
      <footer className="admin-control-dialog-foot"><button type="button" className="admin-control-button" onClick={close}>إغلاق التفاصيل</button></footer>
    </> : <form onSubmit={reviewChanges}>
      <div className="admin-control-dialog-body">
        {error && <div className="admin-control-message error" role="alert"><AlertCircle /><span>{error}</span></div>}
        {review ? <>
          <div className="admin-control-review-title"><ShieldCheck /><div><h3>مراجعة التغييرات</h3><p>ستُحفظ التعديلات التالية على هذا السجل.</p></div></div>
          <dl className="admin-control-review-list">{Object.entries(review).map(([key, value]) => {
            const field = fields.find((item) => item.key === key);
            return <div key={key}><dt>{field?.label || key}</dt><dd><span>{readable(row[key], key, field)}</span><ArrowLeft /><strong>{readable(value, key, field)}</strong></dd></div>;
          })}</dl>
          {review.status === 'cancelled' && <p className="admin-control-hint">سيظهر السجل بحالة ملغاة ضمن متابعته.</p>}
        </> : <>
          <div className="admin-control-editor-intro"><Settings2 /><span>عدّل البيانات المطلوبة ثم راجعها قبل الحفظ.</span><b>{fields.length} حقول متاحة</b></div>
          {!fields.length && <p className="admin-control-hint">لا توجد حقول متاحة للتعديل لهذا السجل ضمن صلاحيات حسابك.</p>}
          <div className="admin-control-form-grid">{fields.map((field) => {
            const id = `${formId}-${field.key}`;
            const options = [...(field.options || [])];
            if (field.type === 'select' && values[field.key] !== '' && !options.some(([value]) => String(value) === String(values[field.key]))) options.unshift([values[field.key], readable(values[field.key], field.key)]);
            const required = Boolean(field.required && (initial[field.key] !== '' || values[field.key] !== initial[field.key]));
            const common = { id, name: field.key, value: values[field.key] ?? '', disabled: busy, required, onChange: (event) => { setValues((current) => ({ ...current, [field.key]: event.target.value })); setError(''); } };
            if (field.type === 'checkbox') return <label key={field.key} className="admin-control-toggle" htmlFor={id}><span><strong>{field.label}</strong>{field.hint && <small>{field.hint}</small>}</span><input id={id} name={field.key} type="checkbox" checked={Boolean(values[field.key])} disabled={busy} onChange={(event) => { setValues((current) => ({ ...current, [field.key]: event.target.checked })); setError(''); }} /></label>;
            return <div className={`admin-control-field ${field.type === 'textarea' ? 'wide' : ''}`} key={field.key}>
              <label htmlFor={id}>{field.label}{field.required && <span aria-hidden="true"> *</span>}</label>
              {field.type === 'textarea' ? <textarea {...common} rows={3} maxLength={field.maxLength || 2000} /> : field.type === 'select' ? <select {...common}>
                <option value="" disabled={required}>غير محدد</option>{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select> : <input {...common} type={field.type || 'text'} min={field.min} max={field.max} step={field.step} maxLength={field.maxLength} />}
              {field.hint && <small>{field.hint}</small>}
            </div>;
          })}</div>
          <details className="admin-control-original"><summary>عرض بيانات السجل الحالية</summary><RecordFacts table={table} row={row} user={user} snapshot={snapshot} /></details>
        </>}
      </div>
      <footer className="admin-control-dialog-foot">
        <small>{busy ? 'جارٍ حفظ التعديلات…' : dirty ? 'تعديلات غير محفوظة' : 'لم تُجرَ تعديلات'}</small>
        {review ? <><button type="button" className="admin-control-button" onClick={() => setReview(null)} disabled={busy}>رجوع للتعديل</button><button type="button" className="admin-control-button primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 className="admin-control-spin" /> : <Save />}{busy ? 'جارٍ الحفظ…' : 'تأكيد وحفظ'}</button></> : <><button type="button" className="admin-control-button" onClick={close} disabled={busy}>إلغاء</button><button type="submit" className="admin-control-button primary" disabled={busy || !dirty || !fields.length}><CheckCheck />مراجعة وحفظ</button></>}
      </footer>
    </form>}
  </AdminDialog>;
}

export function AdminControlProvider({ snapshot, user, refresh, children }) {
  const [selection, setSelection] = useState(null);
  const [notice, setNotice] = useState(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const clear = () => { if (getCurrentUser()?.id !== user?.id) { setSelection(null); setNotice(null); } };
    window.addEventListener('tibyan:auth-changed', clear);
    return () => window.removeEventListener('tibyan:auth-changed', clear);
  }, [user?.id]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 6500);
    return () => clearTimeout(timer);
  }, [notice]);
  const select = useCallback((table, row, mode = 'edit') => { setSelection({ table, row, mode }); setNotice(null); }, []);
  const onSaved = async (table, row) => {
    setSelection(null);
    setNotice({ text: `تم حفظ تعديلات ${ADMIN_RESOURCES[table].singular} بنجاح.`, type: 'success' });
    window.dispatchEvent(new Event('tibyan:data-refresh'));
    window.dispatchEvent(new Event('tibyan:notifications-refresh'));
    try {
      const refreshed = await refresh?.();
      if (refreshed === false && alive.current) setNotice({ text: 'تم الحفظ، لكن تعذر تحديث القائمة. اضغط تحديث لعرض آخر البيانات.', type: 'warning' });
    }
    catch { if (alive.current) setNotice({ text: 'تم الحفظ، لكن تعذر تحديث القائمة. اضغط تحديث لعرض آخر البيانات.', type: 'warning' }); }
  };
  const context = useMemo(() => ({ select, user }), [select, user]);
  return <ManagementContext.Provider value={context}>
    {children}
    {notice && <div className={`admin-control-toast ${notice.type}`} role="status"><Check /><span>{notice.text}</span><button type="button" onClick={() => setNotice(null)} aria-label="إغلاق التنبيه"><X /></button></div>}
    {selection && <RecordEditor key={`${selection.table}-${getRecordId(selection.table, selection.row)}-${selection.mode}`} selection={selection} user={user} snapshot={snapshot} onClose={() => setSelection(null)} onSaved={onSaved} />}
  </ManagementContext.Provider>;
}

export function AdminRecordActions({ table, row }) {
  const manager = useContext(ManagementContext);
  if (!manager || !getRecordId(table, row)) return null;
  const editable = getEditableFields(table, row, manager.user).length > 0;
  const title = getRecordTitle(table, row);
  return <div className="admin-control-row-actions">
    <button type="button" className="admin-control-icon" title="عرض التفاصيل" aria-label={`عرض تفاصيل ${title}`} onClick={() => manager.select(table, row, 'view')}><Eye /></button>
    {editable && <button type="button" className="admin-control-button small" onClick={() => manager.select(table, row, 'edit')} aria-label={`تعديل ${title}`}><Pencil /><span>إدارة</span></button>}
  </div>;
}

export function AdminExportButton({ table, rows, label = 'تصدير النتائج' }) {
  const [error, setError] = useState('');
  function download() {
    try {
      const csv = makeAdminCsv(table, rows);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `tibyan-${table}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000); setError('');
    } catch { setError('تعذر تجهيز ملف التصدير. أعد المحاولة.'); }
  }
  return <div className="admin-control-export"><button type="button" className="admin-control-button" onClick={download} disabled={!rows?.length} title={`تصدير ${rows?.length || 0} نتيجة مطابقة بصيغة CSV`}><Download />{label}</button>{error && <span role="alert">{error}</span>}</div>;
}

export function AdminPagination({ page, pageCount, onChange, total }) {
  if (!total) return null;
  return <nav className="admin-control-pagination" aria-label="صفحات النتائج"><span>{Number(total).toLocaleString('ar-SA')} نتيجة</span><div><button type="button" className="admin-control-icon" onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="الصفحة السابقة"><ChevronRight /></button><span>صفحة <b>{page}</b> من {Math.max(1, pageCount)}</span><button type="button" className="admin-control-icon" onClick={() => onChange(page + 1)} disabled={page >= pageCount} aria-label="الصفحة التالية"><ChevronLeft /></button></div></nav>;
}

export function AdminQuickActions() {
  return <section className="admin-control-quick" aria-label="أدوات الإدارة السريعة">
    <div className="admin-control-quick-title"><span><SlidersHorizontal /></span><div><h2>الإدارة بين يديك</h2><p>وصول سريع إلى أدوات التحكم</p></div></div>
    <div className="admin-control-quick-links">{[
      ['/admin/users', 'إدارة المستخدمين', UsersRound], ['/admin/providers', 'إدارة الأطباء', Stethoscope], ['/admin/consultations', 'إدارة الاستشارات', ShieldCheck], ['/admin/operations', 'إدارة الخدمات', CalendarDays],
    ].map(([href, label, Icon]) => <Link to={href} key={href}><Icon /><span>{label}</span><ChevronLeft /></Link>)}</div>
  </section>;
}

export function AdminOperationsManager({ data }) {
  const tabs = [['appointments', 'المواعيد'], ['nutrition_requests', 'التغذية'], ['labs', 'المختبرات'], ['pharmacy_orders', 'طلبات الصيدلية']];
  const [table, setTable] = useState('appointments');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const resource = ADMIN_RESOURCES[table];
  const source = data[table] || [];
  const statuses = [...new Set(source.map((row) => table === 'labs' ? String(row.is_active) : row.status).filter((value) => value !== null && value !== undefined))];
  const rows = source.filter((row) => {
    const label = `${getRecordTitle(table, row)} ${row.patient_phone || row.phone || ''} ${row.order_number || row.booking_number || row.request_number || ''} ${row.city || ''} ${row.id || ''}`.toLowerCase();
    return (!query.trim() || label.includes(query.trim().toLowerCase())) && (status === 'all' || (table === 'labs' ? String(row.is_active) : row.status) === status);
  });
  const pageCount = Math.max(1, Math.ceil(rows.length / 12));
  const shownPage = Math.min(page, pageCount);
  useEffect(() => { setPage(1); }, [table, query, status]);
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);
  function choose(value) { setTable(value); setQuery(''); setStatus('all'); setPage(1); }
  const columns = (resource.columns || []).filter((column) => !['id', 'user_id'].includes(column.key)).slice(0, 4);
  return <section className="admin-panel admin-control-operations">
    <header className="admin-panel-head"><div className="admin-panel-title"><span><Settings2 /></span><div><h2>إدارة العمليات والخدمات</h2><p>افتح السجل وراجع تفاصيله ثم حدّث بياناته.</p></div></div><AdminExportButton table={table} rows={rows} /></header>
    <div className="admin-filter-tabs" aria-label="اختيار نوع الخدمة">{tabs.map(([key, label]) => <button type="button" className={table === key ? 'active' : ''} onClick={() => choose(key)} key={key} aria-pressed={table === key}>{label}<span className="admin-control-tab-count">{data[key]?.length || 0}</span></button>)}</div>
    <div className="admin-toolbar"><label className="admin-search"><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث بالاسم أو رقم السجل" aria-label="البحث في العمليات" /></label><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="تصفية العمليات حسب الحالة"><option value="all">كل الحالات</option>{statuses.map((value) => <option value={value} key={value}>{table === 'labs' ? value === 'true' ? 'نشط' : 'غير نشط' : readable(value, 'status')}</option>)}</select></div>
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}<th>إجراءات</th></tr></thead><tbody>{rows.slice((shownPage - 1) * 12, shownPage * 12).map((row) => <tr key={getRecordId(table, row)}>{columns.map((column) => <td key={column.key}>{readable(row[column.key], column.key, resource.fields.find((field) => field.key === column.key))}</td>)}<td><AdminRecordActions table={table} row={row} /></td></tr>)}</tbody></table></div>
    {!rows.length && <div className="admin-empty"><span><FileSearch /></span><p>لا توجد سجلات تطابق البحث.</p></div>}
    <AdminPagination page={shownPage} pageCount={pageCount} onChange={setPage} total={rows.length} />
  </section>;
}

export function AdminRefreshPreferences({ disabled = false, expectedUserId = getCurrentUser()?.id, savePreference = null } = {}) {
  const [seconds, setSeconds] = useState(() => readAdminPreferences(expectedUserId).refreshSeconds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef(null);
  const alive = useRef(true);
  const identity = useRef(expectedUserId);
  identity.current = expectedUserId;
  useEffect(() => {
    alive.current = true;
    operation.current = null;
    setBusy(false); setError('');
    setSeconds(readAdminPreferences(expectedUserId).refreshSeconds);
    const sync = () => {
      if (getCurrentUser()?.id === expectedUserId && !operation.current) {
        setSeconds(readAdminPreferences(expectedUserId).refreshSeconds);
      }
    };
    window.addEventListener(ADMIN_PREFERENCES_EVENT, sync);
    window.addEventListener('tibyan:settings-changed', sync);
    window.addEventListener('tibyan:auth-changed', sync);
    return () => {
      alive.current = false;
      operation.current = null;
      window.removeEventListener(ADMIN_PREFERENCES_EVENT, sync);
      window.removeEventListener('tibyan:settings-changed', sync);
      window.removeEventListener('tibyan:auth-changed', sync);
    };
  }, [expectedUserId]);
  async function change(event) {
    const userId = expectedUserId;
    if (disabled || operation.current || !userId || getCurrentUser()?.id !== userId) return;
    const token = {};
    operation.current = token;
    const next = Number(event.target.value);
    const previous = seconds;
    const current = () => alive.current && operation.current === token && identity.current === userId && getCurrentUser()?.id === userId;
    setSeconds(next); setBusy(true); setError('');
    try {
      const saved = await (savePreference ? savePreference(next) : saveAdminRefresh(next, userId));
      if (current()) setSeconds(saved === false ? previous : Number(saved?.adminRefreshSeconds ?? next));
    } catch (failure) {
      if (current()) {
        setSeconds(previous);
        setError(failure?.message === 'SESSION_CHANGED' ? 'تغيّرت جلسة الدخول. أعد فتح الإعدادات.' : 'تعذر حفظ مدة التحديث. تحقق من الاتصال ثم أعد المحاولة.');
      }
    } finally {
      if (operation.current === token) {
        operation.current = null;
        if (alive.current && identity.current === userId && getCurrentUser()?.id === userId) setBusy(false);
      }
    }
  }
  return <div className="admin-control-refresh-setting"><label htmlFor="admin-refresh-interval"><span className="admin-setting-icon"><RefreshCw /></span><span><strong>التحديث التلقائي</strong><small>تحديث البيانات أثناء فتح اللوحة.</small></span><select id="admin-refresh-interval" value={seconds} disabled={disabled || busy} onChange={change}><option value={0}>يدوي</option><option value={30}>كل 30 ثانية</option><option value={60}>كل دقيقة</option><option value={300}>كل 5 دقائق</option></select></label>{busy && <p role="status">جارٍ حفظ مدة التحديث…</p>}{error && <p role="alert" className="admin-control-message error">{error}</p>}</div>;
}

export function AdminNotificationCenter({ onClose }) {
  const inbox = useNotifications();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const actionLock = useRef(false);
  const items = inbox.items || [];
  const rows = onlyUnread ? items.filter((item) => !item.read_at) : items;
  async function act(operation) {
    if (actionLock.current) return;
    actionLock.current = true; setBusy(true); setError('');
    try { await operation(); }
    catch (failure) { setError(friendlyError(failure)); }
    finally { actionLock.current = false; setBusy(false); }
  }
  return <AdminDialog title="إشعارات الإدارة" subtitle="التحديثات الواردة إلى حسابك" onClose={onClose} busy={busy}>
    <div className="admin-control-dialog-body">
      <div className="admin-control-inbox-head"><span><Bell />{inbox.unreadCount || 0} غير مقروء</span><button type="button" className="admin-control-button" disabled={busy || inbox.loading} onClick={() => void act(inbox.refresh)}><RefreshCw />تحديث</button><button type="button" className="admin-control-button" disabled={busy || !inbox.unreadCount} onClick={() => void act(() => inbox.mark())}><CheckCheck />قراءة الكل</button></div>
      <label className="admin-control-check-filter"><input type="checkbox" checked={onlyUnread} onChange={(event) => setOnlyUnread(event.target.checked)} />غير المقروءة فقط</label>
      {(inbox.error || error) && <p className="admin-control-message error" role="alert">{error || inbox.error}</p>}
      {inbox.loading && <p role="status">جارٍ تحميل الإشعارات…</p>}
      {!inbox.loading && !rows.length && <div className="admin-control-inbox-empty"><Bell /><p>لا توجد إشعارات {onlyUnread ? 'غير مقروءة' : 'حاليًا'}.</p></div>}
      <div className="admin-control-notices">{rows.map((row) => <article key={row.id} className={!row.read_at ? 'unread' : ''}><h3>{row.title}</h3><p>{row.body}</p><footer><time>{dateLabel(row.created_at)}</time>{!row.read_at && <button type="button" className="admin-control-button small" disabled={busy} onClick={() => void act(() => inbox.mark([row.id]))}><Check />تمت القراءة</button>}<button type="button" className="admin-control-icon" disabled={busy} onClick={() => void act(() => inbox.mark([row.id], true))} aria-label={`إخفاء إشعار ${row.title}`}><X /></button></footer></article>)}</div>
      {inbox.total > items.length && inbox.limit < 500 && <button type="button" className="admin-control-button" onClick={inbox.loadMore} disabled={busy}>تحميل المزيد</button>}
    </div>
  </AdminDialog>;
}

export function AdminHelp({ onClose }) {
  return <AdminDialog title="دليل إدارة تبيان" subtitle="خطوات بسيطة لإدارة المنظومة" onClose={onClose}>
    <div className="admin-control-dialog-body admin-control-help">
      <span className="admin-control-help-symbol"><HelpCircle /></span><h3>كل قسم أصبح مساحة للعمل</h3><p>استخدم البحث والتصفية للوصول إلى السجل، ثم افتح «إدارة» لتعديل الحقول المتاحة.</p>
      <ol><li><strong>راجع التفاصيل</strong><span>زر العين يعرض بيانات السجل كاملة ضمن الحقول الإدارية.</span></li><li><strong>عدّل وراجع</strong><span>اختر القيم المطلوبة ثم اضغط «مراجعة وحفظ» للاطلاع على التغييرات.</span></li><li><strong>احفظ وتابع</strong><span>تظهر رسالة النجاح بعد تأكيد الحفظ، ثم تتحدث البيانات في اللوحة.</span></li><li><strong>صدّر النتائج</strong><span>يصدر زر التصدير كل نتائج البحث الحالي إلى ملف CSV مناسب للجداول.</span></li></ol>
      <p className="admin-control-hint">في قسم المستخدمين، يتيح زر «الحساب» إدارة رمز الدخول وإيقاف الحساب أو تفعيله بحسب صلاحياتك. ويتيح زر «إضافة حساب» تسجيل مستخدم جديد.</p>
      <p className="admin-control-hint">في الإعدادات يمكنك اختيار مدة التحديث التلقائي والعرض المضغوط والحركات البصرية.</p>
    </div>
  </AdminDialog>;
}
