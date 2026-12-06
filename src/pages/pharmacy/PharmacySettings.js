import ProviderDocumentsPanel from '../../facility/ProviderDocumentsPanel.js';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  Bell,
  Building2,
  CheckCircle2,
  ChevronLeft,
  Clock3,
  CreditCard,
  KeyRound,
  LockKeyhole,
  Languages,
  Moon,
  Palette,
  MapPin,
  PackageCheck,
  Save,
  ShieldCheck,
  Store,
  Truck,
  UserRound,
  Wallet,
} from 'lucide-react';
import { changePin, getCurrentUser, logout, normalizeDigits, updateCurrentUser } from '../../auth/authStore.js';
import { usePharmacyStore } from '../../pharmacy/pharmacyStore.js';
import { getUserPreferencesErrorMessage, loadCurrentUserPreferences, patchCurrentUserPreferences, readCachedUserPreferences } from '../../lib/userPreferences.js';

const tabs = [
  ['profile', 'بيانات الصيدلية', Store],
  ['hours', 'ساعات العمل', Clock3],
  ['orders', 'الطلبات والتوصيل', PackageCheck],
  ['payments', 'طرق الدفع', CreditCard],
  ['notifications', 'الإشعارات', Bell],
  ['appearance', 'مظهر حسابي', Palette],
  ['security', 'الحساب والأمان', ShieldCheck],
];

function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button type="button" className={`pharmacy-settings-toggle ${checked ? 'on' : ''}`} disabled={disabled} onClick={() => onChange(!checked)} aria-pressed={checked} aria-label={label}>
      <i />
    </button>
  );
}

export default function PharmacySettings() {
  const navigate = useNavigate();
  const { user } = useOutletContext();
  const { data, updateSection } = usePharmacyStore();
  const [activeTab, setActiveTab] = useState('profile');
  const [draft, setDraft] = useState(data.settings);
  const [saved, setSaved] = useState(false);
  const [security, setSecurity] = useState({ current: '', next: '', confirm: '' });
  const [securityNotice, setSecurityNotice] = useState(null);
  const [accountPreferences, setAccountPreferences] = useState(readCachedUserPreferences);
  const [preferenceSaving, setPreferenceSaving] = useState(false);
  const [preferenceError, setPreferenceError] = useState('');

  const dirtyFieldsRef = useRef(new Map()), draftVersionRef = useRef(0), draftRef = useRef(draft);
  const saveRef = useRef(false), preferenceRef = useRef(false), securityRef = useRef(false), scopeRef = useRef(0);
  const [saving, setSaving] = useState(false), [saveError, setSaveError] = useState('');
  const [securitySaving, setSecuritySaving] = useState(false);
  const isCurrent = (uid, scope) => scopeRef.current === scope && getCurrentUser()?.id === uid;
  useEffect(() => {
    const next = { ...data.settings };
    for (const [key, entry] of dirtyFieldsRef.current) next[key] = entry.value;
    draftRef.current = next; setDraft(next);
  }, [data.settings]);

  useEffect(() => {
    const uid = user.id, scope = ++scopeRef.current;
    let active = true, request = 0;
    dirtyFieldsRef.current.clear(); draftVersionRef.current = 0;
    saveRef.current = false; preferenceRef.current = false; securityRef.current = false;
    setSaving(false); setSaved(false); setPreferenceSaving(false); setSecuritySaving(false);
    setSaveError(''); setPreferenceError(''); setSecurityNotice(null);
    setSecurity({ current: '', next: '', confirm: '' });
    draftRef.current = data.settings; setDraft(data.settings);
    const valid = () => active && isCurrent(uid, scope);
    const reload = () => {
      if (!valid()) return;
      const version = ++request;
      setAccountPreferences(readCachedUserPreferences(uid));
      void loadCurrentUserPreferences({ throwOnError: true }).then(value => {
        if (valid() && version === request) setAccountPreferences(value);
      }).catch(error => {
        if (valid() && version === request) setPreferenceError(getUserPreferencesErrorMessage(error));
      });
    };
    const sync = () => {
      request += 1;
      if (valid()) setAccountPreferences(readCachedUserPreferences(uid));
    };
    reload();
    window.addEventListener('tibyan:settings-changed', sync);
    window.addEventListener('tibyan:auth-changed', reload);
    const onStorage = event => {
      if (event.key === 'tebyan-session' || event.key === `tibyan-user-preferences-v2:${uid}`) reload();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      active = false; scopeRef.current += 1;
      window.removeEventListener('tibyan:settings-changed', sync);
      window.removeEventListener('tibyan:auth-changed', reload);
      window.removeEventListener('storage', onStorage);
    };
  }, [user.id]);

  async function updateAccountPreference(key, value) {
    const uid = user.id, scope = scopeRef.current;
    if (preferenceRef.current || !isCurrent(uid, scope)) return;
    preferenceRef.current = true;
    setAccountPreferences(current => ({ ...current, [key]: value }));
    setPreferenceSaving(true); setPreferenceError('');
    try {
      const next = await patchCurrentUserPreferences({ [key]: value }, uid);
      if (isCurrent(uid, scope)) setAccountPreferences(next);
    } catch (error) {
      if (isCurrent(uid, scope)) {
        setAccountPreferences(readCachedUserPreferences(uid));
        setPreferenceError(getUserPreferencesErrorMessage(error));
      }
    } finally {
      if (isCurrent(uid, scope)) { preferenceRef.current = false; setPreferenceSaving(false); }
    }
  }

  function updateField(key, value) {
    dirtyFieldsRef.current.set(key, { value, version: ++draftVersionRef.current });
    draftRef.current = { ...draftRef.current, [key]: value };
    setDraft(draftRef.current); setSaved(false);
  }

  async function saveSettings(event) {
    event?.preventDefault?.();
    const uid = user.id, scope = scopeRef.current;
    if (saveRef.current || !isCurrent(uid, scope)) return;
    const fields = new Map(dirtyFieldsRef.current);
    const patch = Object.fromEntries([...fields].map(([key, entry]) => [key, entry.value]));
    const submitted = { ...draftRef.current };
    if (!String(submitted.pharmacyName || '').trim()) { setSaveError('أدخل اسم الصيدلية قبل الحفظ.'); return; }
    if (![submitted.deliveryFee, submitted.minOrder].every(value => Number.isFinite(Number(value)) && Number(value) >= 0) || !Number.isInteger(Number(submitted.preparationMinutes)) || Number(submitted.preparationMinutes) < 5) {
      setSaveError('تأكد من رسوم التوصيل والحد الأدنى للطلب، وأن وقت التجهيز لا يقل عن 5 دقائق.'); return;
    }
    if (!submitted.alwaysOpen && ![submitted.openingTime, submitted.closingTime].every(value => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || '')))) {
      setSaveError('أدخل وقت فتح وإغلاق صالحين.'); return;
    }
    if (!fields.size) { setSaved(true); setSaveError(''); return; }
    saveRef.current = true; setSaving(true); setSaved(false); setSaveError('');
    let pharmacySaved = false;
    try {
      const ok = await updateSection('settings', latest => ({ ...latest, ...patch }));
      if (!isCurrent(uid, scope)) return;
      if (!ok) throw new Error('PHARMACY_SAVE_FAILED');
      pharmacySaved = true;
      const profilePatch = {};
      if (fields.has('pharmacyName')) profilePatch.labName = submitted.pharmacyName;
      if (fields.has('pharmacyAddress')) profilePatch.labAddress = submitted.pharmacyAddress;
      if (Object.keys(profilePatch).length) await updateCurrentUser(profilePatch, uid);
      if (!isCurrent(uid, scope)) return;
      // Retain any field edited again while this snapshot was being saved.
      for (const [key, entry] of fields) {
        if (dirtyFieldsRef.current.get(key)?.version === entry.version) dirtyFieldsRef.current.delete(key);
      }
      setSaved(dirtyFieldsRef.current.size === 0);
    } catch (error) {
      if (isCurrent(uid, scope)) setSaveError(pharmacySaved
        ? 'تم حفظ إعدادات الصيدلية، وتعذر تحديث اسمها أو عنوانها في حسابك. اضغط حفظ التغييرات لإكمال المزامنة.'
        : 'تعذر حفظ إعدادات الصيدلية. ما زالت تعديلاتك ظاهرة؛ تحقق من الاتصال ثم أعد المحاولة.');
    } finally {
      if (isCurrent(uid, scope)) { saveRef.current = false; setSaving(false); }
    }
  }

  async function updatePassword(event) {
    event.preventDefault();
    const uid = user.id, scope = scopeRef.current;
    if (securityRef.current || !isCurrent(uid, scope)) return;
    setSecurityNotice(null);
    const current = normalizeDigits(security.current).trim(), next = normalizeDigits(security.next).trim(), confirm = normalizeDigits(security.confirm).trim();
    if (!/^\d{6}$/.test(current) || !/^\d{6}$/.test(next)) {
      setSecurityNotice({ type: 'error', text: 'رمز الدخول يجب أن يكون 6 أرقام.' }); return;
    }
    if (next !== confirm) { setSecurityNotice({ type: 'error', text: 'تأكيد رمز الدخول غير مطابق.' }); return; }
    securityRef.current = true; setSecuritySaving(true);
    let changed = false;
    try {
      await changePin(current, next);
      changed = true;
      if (!isCurrent(uid, scope)) return;
      setSecurity({ current: '', next: '', confirm: '' });
      setSecurityNotice({ type: 'success', text: 'تم تحديث رمز الدخول. سجّل الدخول بالرمز الجديد.' });
      await logout();
      if (!getCurrentUser()) navigate('/login', { replace: true });
    } catch (error) {
      if (isCurrent(uid, scope)) setSecurityNotice({
        type: 'error',
        text: changed ? 'تم تغيير رمز الدخول بنجاح، لكن تعذر تسجيل الخروج. الرمز الجديد معتمد؛ أعد محاولة تسجيل الخروج من القائمة.'
          : error?.message === 'INVALID_CURRENT_PIN' ? 'رمز الدخول الحالي غير صحيح.'
          : 'تعذر تحديث رمز الدخول حاليًا. تحقق من الاتصال ثم أعد المحاولة.',
      });
    } finally {
      if (isCurrent(uid, scope)) { securityRef.current = false; setSecuritySaving(false); }
    }
  }

  return (
    <div className="pharmacy-settings-page">{saveError&&<p className="tf-error" role="alert">{saveError}</p>}{saving&&<p role="status">جارٍ الحفظ…</p>}
      <section className="pharmacy-page-heading pharmacy-settings-heading">
        <div>
          <span className="pharmacy-heading-icon"><Store /></span>
          <div><h1>إعدادات الصيدلية</h1><p>خصص بيانات الصيدلية وساعات العمل والطلبات والإشعارات.</p></div>
        </div>
        <button type="button" disabled={saving || ['notifications', 'appearance', 'security'].includes(activeTab)} className={`pharmacy-btn ${saved ? 'pharmacy-btn-success' : 'pharmacy-btn-primary'}`} onClick={saveSettings}>
          {saved ? <CheckCircle2 /> : <Save />}{saved ? 'تم الحفظ' : 'حفظ التغييرات'}
        </button>
      </section>

      <section className="pharmacy-settings-layout">
        <aside className="pharmacy-settings-tabs">
          {tabs.map(([key, label, Icon]) => (
            <button key={key} type="button" className={activeTab === key ? 'active' : ''} onClick={() => setActiveTab(key)}>
              <Icon /><span>{label}</span><ChevronLeft />
            </button>
          ))}
        </aside>

        <div className="pharmacy-settings-content">
          {activeTab === 'profile' && (
            <form className="pharmacy-settings-section" onSubmit={saveSettings}>
              <header><span><Building2 /></span><div><h2>بيانات الصيدلية</h2><p>المعلومات التي تظهر في لوحة التحكم والطلبات.</p></div></header>
              <div className="pharmacy-settings-profile-card"><span><Store /></span><div><strong>{draft.pharmacyName || 'صيدلية تبيان'}</strong><small>{draft.pharmacyAddress || 'أضف عنوان الصيدلية'}</small></div><i className={draft.open ? 'open' : ''}>{draft.open ? 'مفتوحة' : 'مغلقة'}</i></div>
              <div className="pharmacy-form-grid">
                <label><span>اسم الصيدلية</span><div className="pharmacy-input-with-icon"><Store /><input value={draft.pharmacyName} onChange={(event) => updateField('pharmacyName', event.target.value)} /></div></label>
                <label><span>رقم الهاتف</span><div className="pharmacy-input-with-icon"><UserRound /><input value={draft.pharmacyPhone} onChange={(event) => updateField('pharmacyPhone', event.target.value)} /></div></label>
                <label className="wide"><span>عنوان الصيدلية</span><div className="pharmacy-input-with-icon"><MapPin /><input value={draft.pharmacyAddress} onChange={(event) => updateField('pharmacyAddress', event.target.value)} /></div></label>
                <label><span>رقم الترخيص</span><div className="pharmacy-input-with-icon"><ShieldCheck /><input value={draft.licenseNumber} onChange={(event) => updateField('licenseNumber', event.target.value)} /></div></label>
                <label><span>رقم الدخول</span><div className="pharmacy-input-with-icon"><Building2 /><input value={user.phone || ''} readOnly /></div></label>
              </div>
              <footer><button disabled={saving} type="submit" className="pharmacy-btn pharmacy-btn-primary"><Save /> حفظ البيانات</button></footer>
            </form>
          )}

          {activeTab === 'profile' && <ProviderDocumentsPanel userId={user.id} />}

          {activeTab === 'hours' && (
            <section className="pharmacy-settings-section">
              <header><span><Clock3 /></span><div><h2>ساعات العمل</h2><p>تحكم في حالة الصيدلية ومواعيد استقبال الطلبات.</p></div></header>
              <div className="pharmacy-setting-row important"><span className="pharmacy-setting-icon"><Store /></span><div><strong>حالة الصيدلية الآن</strong><small>عند الإغلاق يعرف العملاء أن الطلبات ستراجع لاحقًا.</small></div><div className="pharmacy-setting-control"><b className={draft.open ? 'status-open' : 'status-closed'}>{draft.open ? 'مفتوحة' : 'مغلقة'}</b><Toggle checked={draft.open} onChange={(value) => updateField('open', value)} label="حالة الصيدلية" /></div></div>
              <div className="pharmacy-setting-row"><span className="pharmacy-setting-icon"><Clock3 /></span><div><strong>خدمة 24 ساعة</strong><small>تجاهل وقت الفتح والإغلاق واستقبال الطلبات طوال اليوم.</small></div><Toggle checked={draft.alwaysOpen} onChange={(value) => updateField('alwaysOpen', value)} label="خدمة 24 ساعة" /></div>
              {!draft.alwaysOpen && <div className="pharmacy-time-grid"><label><span>وقت الفتح</span><input id="pharmacy-opening-time" type="time" value={draft.openingTime} onChange={(event) => updateField('openingTime', event.target.value)} /></label><label><span>وقت الإغلاق</span><input type="time" value={draft.closingTime} onChange={(event) => updateField('closingTime', event.target.value)} /></label></div>}
              <div className="pharmacy-week-schedule"><h3>أيام العمل</h3><p className="tf-muted">ساعات العمل الحالية مشتركة لجميع الأيام.</p>{['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'].map((day, index) => <div key={day}><span>{day}</span><b>{draft.alwaysOpen ? '24 ساعة' : `${draft.openingTime} - ${draft.closingTime}`}</b><button type="button" aria-label="تعديل ساعات العمل المشتركة لجميع الأيام" onClick={()=>{updateField('alwaysOpen',false);requestAnimationFrame(()=>document.getElementById('pharmacy-opening-time')?.focus());}}>تعديل</button></div>)}</div>
            </section>
          )}

          {activeTab === 'orders' && (
            <section className="pharmacy-settings-section">
              <header><span><PackageCheck /></span><div><h2>الطلبات والتوصيل</h2><p>حدد طرق الاستلام والقيم الافتراضية للطلبات.</p></div></header>
              <div className="pharmacy-setting-row"><span className="pharmacy-setting-icon"><Store /></span><div><strong>الاستلام من الصيدلية</strong><small>السماح للعميل بتجهيز الطلب واستلامه من الفرع.</small></div><Toggle checked={draft.pickupEnabled} onChange={(value) => updateField('pickupEnabled', value)} label="الاستلام" /></div>
              <div className="pharmacy-setting-row"><span className="pharmacy-setting-icon"><Truck /></span><div><strong>خدمة التوصيل</strong><small>تفعيل توصيل الطلبات إلى عنوان العميل.</small></div><Toggle checked={draft.deliveryEnabled} onChange={(value) => updateField('deliveryEnabled', value)} label="التوصيل" /></div>
              <div className="pharmacy-form-grid settings-numbers">
                <label><span>رسوم التوصيل</span><input type="number" min="0" value={draft.deliveryFee} onChange={(event) => updateField('deliveryFee', Number(event.target.value))} /></label>
                <label><span>الحد الأدنى للطلب</span><input type="number" min="0" value={draft.minOrder} onChange={(event) => updateField('minOrder', Number(event.target.value))} /></label>
                <label><span>وقت التجهيز المتوقع بالدقائق</span><input type="number" min="5" value={draft.preparationMinutes} onChange={(event) => updateField('preparationMinutes', Number(event.target.value))} /></label>
              </div>
            </section>
          )}

          {activeTab === 'payments' && (
            <section className="pharmacy-settings-section">
              <header><span><CreditCard /></span><div><h2>طرق الدفع</h2><p>اختر الطرق التي يمكن للعميل استخدامها عند الطلب.</p></div></header>
              {[
                ['paymentCash', 'الدفع عند الاستلام', Wallet, 'يتم تحصيل المبلغ عند الاستلام أو التوصيل.'],
                ['paymentCard', 'البطاقات البنكية', CreditCard, 'قبول بطاقات مدى والبطاقات البنكية.'],
                ['paymentWallet', 'المحفظة الإلكترونية', Wallet, 'الدفع باستخدام المحافظ الرقمية.'],
                ['paymentTransfer', 'التحويل البنكي', Building2, 'إتاحة التحويل إلى حساب الصيدلية.'],
              ].map(([key, label, Icon, description]) => <div key={key} className="pharmacy-payment-setting"><span><Icon /></span><div><strong>{label}</strong><small>{description}</small></div><Toggle checked={draft[key]} onChange={(value) => updateField(key, value)} label={label} /></div>)}
            </section>
          )}

          {activeTab === 'notifications' && (
            <section className="pharmacy-settings-section">
              <header><span><Bell /></span><div><h2>إشعارات حسابك</h2><p>هذه التفضيلات تخص الموظف المسجل حالياً فقط، ولا تغيّر إشعارات بقية موظفي الصيدلية.</p></div></header>
              {preferenceError && <p className="tf-error" role="alert">{preferenceError}</p>}
              {preferenceSaving && <p role="status">جارٍ حفظ تفضيلات الإشعارات…</p>}
              {[
                ['pharmacyNotifyOrders', 'الطلبات الجديدة', 'تنبيه فوري عند وصول طلب جديد.'],
                ['pharmacyNotifyMessages', 'رسائل العملاء', 'تنبيه عند وصول رسالة أو استفسار.'],
                ['pharmacyNotifyStock', 'نقص المخزون', 'تنبيه عند وصول الدواء إلى الحد الأدنى.'],
                ['pharmacyNotifyExpiry', 'انتهاء الصلاحية', 'تنبيه مبكر للأدوية القريبة من الانتهاء.'],
              ].map(([key, label, description]) => <div key={key} className="pharmacy-setting-row"><span className="pharmacy-setting-icon"><Bell /></span><div><strong>{label}</strong><small>{description}</small></div><Toggle disabled={preferenceSaving} checked={accountPreferences[key]} onChange={(value) => void updateAccountPreference(key, value)} label={label} /></div>)}
              <div className="pharmacy-setting-row"><span className="pharmacy-setting-icon"><Clock3 /></span><div><strong>ساعات الهدوء</strong><small>كتم الإشعارات غير العاجلة لحسابك خلال فترة محددة.</small></div><Toggle disabled={preferenceSaving} checked={accountPreferences.pharmacyQuietHours} onChange={(value) => void updateAccountPreference('pharmacyQuietHours', value)} label="ساعات الهدوء" /></div>
              {accountPreferences.pharmacyQuietHours && <div className="pharmacy-time-grid"><label><span>من</span><input disabled={preferenceSaving} type="time" value={accountPreferences.pharmacyQuietFrom} onChange={(event) => void updateAccountPreference('pharmacyQuietFrom', event.target.value)} /></label><label><span>إلى</span><input disabled={preferenceSaving} type="time" value={accountPreferences.pharmacyQuietTo} onChange={(event) => void updateAccountPreference('pharmacyQuietTo', event.target.value)} /></label></div>}
            </section>
          )}

          {activeTab === 'appearance' && (
            <section className="pharmacy-settings-section">
              <header><span><Palette /></span><div><h2>تفضيلات حسابك</h2><p>اللغة والمظهر خاصان بحسابك ولا يغيران إعدادات الصيدلية أو حسابات الموظفين الآخرين.</p></div></header>
              {preferenceError && <p className="tf-error" role="alert">{preferenceError}</p>}
              {preferenceSaving && <p role="status">جارٍ حفظ تفضيلات حسابك…</p>}
              <div className="pharmacy-setting-row">
                <span className="pharmacy-setting-icon"><Moon /></span>
                <div><strong>مظهر التطبيق</strong><small>يُطبّق على جميع صفحات حسابك.</small></div>
                <select value={accountPreferences.theme} onChange={(event) => void updateAccountPreference('theme', event.target.value)} disabled={preferenceSaving} aria-label="مظهر التطبيق">
                  <option value="light">نهاري</option><option value="dark">ليلي</option><option value="system">حسب الجهاز</option>
                </select>
              </div>
              <div className="pharmacy-setting-row">
                <span className="pharmacy-setting-icon"><Languages /></span>
                <div><strong>لغة التطبيق</strong><small>تُحفظ لحسابك وتُستخدم لتوجيه ردود المساعدين.</small></div>
                <select value={accountPreferences.language} onChange={(event) => void updateAccountPreference('language', event.target.value)} disabled={preferenceSaving} aria-label="لغة التطبيق">
                  <option value="ar">العربية</option><option value="en">English</option><option value="fr">Français</option><option value="es">Español</option><option value="de">Deutsch</option><option value="tr">Türkçe</option><option value="zh">简体中文</option>
                </select>
              </div>
            </section>
          )}

          {activeTab === 'security' && (
            <section className="pharmacy-settings-section">
              <header><span><ShieldCheck /></span><div><h2>الحساب والأمان</h2><p>راجع بيانات الصيدلي وحدّث رمز الدخول.</p></div></header>
              <div className="pharmacy-account-card"><span>{(user.fullName || 'ص').charAt(0)}</span><div><strong>{user.fullName}</strong><small>{user.email}</small><p>حساب صيدلي داخل تبيان</p></div><b><ShieldCheck /> {user.accountStatus==='active'?'حساب نشط':'قيد المراجعة'}</b></div>
              <form className="pharmacy-password-form" onSubmit={updatePassword}>
                <h3><KeyRound /> تغيير رمز الدخول</h3>
                {securityNotice && <div className={`pharmacy-settings-notice ${securityNotice.type}`}>{securityNotice.type === 'success' ? <CheckCircle2 /> : <LockKeyhole />}{securityNotice.text}</div>}
                <div className="pharmacy-form-grid">
                  <label className="wide"><span>رمز الدخول الحالي</span><input type="password" inputMode="numeric" maxLength={6} disabled={securitySaving} required value={security.current} onChange={(event) => setSecurity({ ...security, current: event.target.value })} /></label>
                  <label><span>رمز الدخول الجديد</span><input type="password" inputMode="numeric" maxLength={6} disabled={securitySaving} required value={security.next} onChange={(event) => setSecurity({ ...security, next: event.target.value })} /></label>
                  <label><span>تأكيد رمز الدخول</span><input type="password" inputMode="numeric" maxLength={6} disabled={securitySaving} required value={security.confirm} onChange={(event) => setSecurity({ ...security, confirm: event.target.value })} /></label>
                </div>
                <button disabled={securitySaving} type="submit" className="pharmacy-btn pharmacy-btn-primary"><KeyRound /> {securitySaving ? 'جارٍ تحديث رمز الدخول…' : 'تحديث رمز الدخول'}</button>
              </form>
            </section>
          )}

          {!['security', 'appearance', 'notifications'].includes(activeTab) && (
            <div className="pharmacy-settings-mobile-save">
              <button
                type="button"
                className={`pharmacy-btn ${saved ? 'pharmacy-btn-success' : 'pharmacy-btn-primary'}`}
                onClick={saveSettings}
                disabled={saving}
              >
                {saved ? <CheckCircle2 /> : <Save />}
                {saved ? 'تم حفظ التغييرات' : 'حفظ التغييرات'}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
