import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  Languages,
  Moon,
  Palette,
  Apple,
  BarChart3,
  BellRing,
  Building2,
  CalendarDays,
  CircleCheck,
  FileSearch,
  CheckCircle2,
  Clock3,
  FileHeart,
  MapPin,
  MessageCircleMore,
  PackageCheck,
  Pill,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  TrendingUp,
  UserRound,
  UserPlus,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { countRecent, getRowDate, groupLastSevenDays, percentageChange } from '../../admin/adminData.js';
import {
  AdminControlProvider,
  AdminRecordActions,
  AdminExportButton,
  AdminQuickActions,
  AdminOperationsManager,
  AdminPagination,
  AdminRefreshPreferences,
} from '../../admin/AdminControls.js';
import { AdminAccountDialog } from '../../admin/AdminAccounts.js';
import { AdminFacilitiesOverview } from '../../facility/AdminFacilities.js';
import { readAdminPreferences, saveAdminPreference, ADMIN_PREFERENCES_EVENT } from '../../admin/adminPreferences.js';
import { loadCurrentUserPreferences, patchCurrentUserPreferences, readCachedUserPreferences } from '../../lib/userPreferences.js';
import { getCurrentUser } from '../../auth/authStore.js';

const EMPTY = {
  profiles: [], doctor_profiles: [], pharmacies: [], consultations: [], appointments: [],
  nutrition_requests: [], labs: [], tibyan_facilities: [], pharmacy_orders: [], notifications: [], sourceCount: 10,
  connectedCount: 0, errors: [], refreshedAt: null,
};

const roleLabels = Object.freeze(Object.assign(Object.create(null), { patient: 'مريض', doctor: 'طبيب', pharmacist: 'صيدلي', clinic_owner: 'صاحب عيادة', lab_owner: 'صاحب مختبر', admin: 'إدارة', super_admin: 'مدير النظام' }));
const roleTones = { patient: 'blue', doctor: 'teal', pharmacist: 'green', clinic_owner: 'teal', lab_owner: 'blue', admin: 'purple', super_admin: 'purple' };

function fmtNumber(value) {
  return Number(value || 0).toLocaleString('ar-SA');
}

function fmtDate(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ar-SA', withTime ? {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  } : { day: 'numeric', month: 'short', year: 'numeric' });
}

function statusMeta(status) {
  const key = String(status || '').toLowerCase();
  const map = {
    active: ['نشط', 'green'], available: ['متاح', 'green'], open: ['مفتوحة', 'green'], completed: ['مكتملة', 'green'], confirmed: ['مؤكد', 'green'], ready: ['جاهز', 'green'],
    new: ['جديدة', 'blue'], pending: ['قيد الانتظار', 'amber'], waiting: ['انتظار', 'amber'], reviewing: ['قيد المراجعة', 'amber'], in_progress: ['قيد المتابعة', 'blue'], scheduled: ['مجدول', 'blue'], preparing: ['قيد التجهيز', 'blue'],
    urgent: ['عاجلة', 'red'], cancelled: ['ملغاة', 'red'], rejected: ['مرفوضة', 'red'], inactive: ['غير نشط', 'gray'], offline: ['غير متاح', 'gray'], closed: ['مغلقة', 'gray'],
    busy: ['مشغول', 'amber'], transferred: ['محولة', 'violet'], delivering: ['قيد التوصيل', 'blue'], normal: ['عادية', 'gray'], suspended: ['موقوف', 'red'], blocked: ['محظور', 'red'],
  };
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : [String(status || 'غير محدد'), 'gray'];
}

function StatusBadge({ status, label }) {
  const [text, tone] = statusMeta(status);
  return <span className={`admin-badge tone-${tone}`}>{label || text}</span>;
}

function Trend({ value }) {
  const positive = value >= 0;
  const Icon = positive ? TrendingUp : TrendingUp;
  return <span className={`admin-trend ${positive ? 'up' : 'down'}`}><Icon />{Math.abs(value)}٪</span>;
}

function MetricCard({ icon: Icon, label, value, note, trend = 0, tone = 'blue' }) {
  return (
    <article className={`admin-metric-card tone-${tone}`}>
      <div className="admin-metric-head"><span className="admin-metric-icon"><Icon /></span><Trend value={trend} /></div>
      <strong>{fmtNumber(value)}</strong>
      <span>{label}</span>
      <small>{note}</small>
    </article>
  );
}

function Panel({ title, subtitle, icon: Icon, action, children, className = '' }) {
  return (
    <section className={`admin-panel ${className}`}>
      <header className="admin-panel-head">
        <div className="admin-panel-title">
          {Icon && <span><Icon /></span>}
          <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Empty({ children = 'لا توجد بيانات متاحة حتى الآن.' }) {
  return <div className="admin-empty"><span><FileHeart /></span><p>{children}</p></div>;
}

function useAdminPagination(rows, resetKey) {
  const [requestedPage, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / 12));
  const page = Math.min(requestedPage, pageCount);

  useEffect(() => { setPage(1); }, [resetKey]);
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);

  return {
    visibleRows: rows.slice((page - 1) * 12, page * 12),
    pagination: { page, pageCount, onChange: setPage, total: rows.length },
  };
}

function SkeletonDashboard() {
  return (
    <div className="admin-skeleton-wrap" aria-label="جاري تحميل لوحة التحكم">
      <div className="admin-skeleton hero" />
      <div className="admin-skeleton-grid">{Array.from({ length: 4 }).map((_, i) => <div className="admin-skeleton card" key={i} />)}</div>
      <div className="admin-skeleton-grid two"><div className="admin-skeleton panel" /><div className="admin-skeleton panel" /></div>
    </div>
  );
}

function Overview({ data, user }) {
  const profiles = data.profiles || [];
  const doctors = data.doctor_profiles || [];
  const pharmacies = data.pharmacies || [];
  const consultations = data.consultations || [];
  const appointments = data.appointments || [];
  const nutrition = data.nutrition_requests || [];
  const labs = data.labs || [];
  const orders = data.pharmacy_orders || [];

  const recentProfiles = countRecent(profiles, 7);
  const previousProfiles = countRecent(profiles, 7, 7);
  const recentConsultations = countRecent(consultations, 7);
  const previousConsultations = countRecent(consultations, 7, 7);
  const recentAppointments = countRecent(appointments, 7);
  const previousAppointments = countRecent(appointments, 7, 7);
  const recentOrders = countRecent(orders, 7);
  const previousOrders = countRecent(orders, 7, 7);

  const chart = groupLastSevenDays(consultations);
  const maxChart = Math.max(...chart.map((item) => item.value), 1);
  const patients = profiles.filter((row) => row.role === 'patient' && !row.facility_role).length;
  const facilityOwners = profiles.filter(row=>row.facility_role).length;
  const doctorsCount = profiles.filter((row) => row.role === 'doctor').length || doctors.length;
  const pharmacists = profiles.filter((row) => row.role === 'pharmacist').length;
  const totalRoles = Math.max(patients + doctorsCount + pharmacists + facilityOwners, 1);
  const roleConic = patients + doctorsCount + pharmacists + facilityOwners
    ? `conic-gradient(#0a78df 0 ${(patients / totalRoles) * 100}%, #11b7b2 ${(patients / totalRoles) * 100}% ${((patients + doctorsCount) / totalRoles) * 100}%, #35c98d ${((patients + doctorsCount) / totalRoles) * 100}% ${((patients + doctorsCount + pharmacists) / totalRoles) * 100}%, #075b9c ${((patients + doctorsCount + pharmacists) / totalRoles) * 100}% 100%)`
    : '#eef3f7';

  const urgent = consultations.filter((row) => row.priority === 'urgent' || row.status === 'urgent').length;
  const pendingDoctorChecks = doctors.filter((row) => row.is_verified === false).length;
  const activePharmacies = pharmacies.filter((row) => row.is_open !== false).length;
  const firstName = (user?.fullName || 'مدير تبيان').split(' ')[0];

  const cities = Object.entries(profiles.reduce((acc, row) => {
    const city = String(row.city || '').trim();
    if (city) acc[city] = (acc[city] || 0) + 1;
    return acc;
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxCity = Math.max(...cities.map(([, count]) => count), 1);

  return (
    <>
      <section className="admin-command-hero">
        <div className="admin-hero-copy">
          <span className="admin-eyebrow"><Sparkles /> لوحة تبيان الذكية</span>
          <h1>أهلًا {firstName}، المنظومة أمامك بوضوح.</h1>
          <p>تابع المستخدمين، مقدمي الرعاية، الاستشارات والخدمات من مركز واحد مصمم ليعطيك أهم ما يحتاج القرار الآن.</p>
          <div className="admin-hero-pills">
            <span><ShieldCheck /> {data.connectedCount}/{data.sourceCount} مصادر متصلة</span>
            <span><Clock3 /> آخر تحديث {data.refreshedAt ? fmtDate(data.refreshedAt, true) : 'الآن'}</span>
          </div>
        </div>
        <div className="admin-hero-visual" aria-hidden="true">
          <div className="admin-pulse-orbit orbit-a" />
          <div className="admin-pulse-orbit orbit-b" />
          <div className="admin-health-core"><FileHeart /><i /></div>
          <span className="admin-float-chip chip-a"><UsersRound />{fmtNumber(profiles.length)}</span>
          <span className="admin-float-chip chip-b"><Stethoscope />{fmtNumber(doctorsCount)}</span>
          <span className="admin-float-chip chip-c"><Building2 />{fmtNumber(pharmacies.length)}</span>
        </div>
      </section>

      <AdminQuickActions />
      <AdminFacilitiesOverview data={data} />

      <section className="admin-metrics-grid">
        <MetricCard icon={UsersRound} label="إجمالي المستخدمين" value={profiles.length} note={`+${fmtNumber(recentProfiles)} خلال آخر 7 أيام`} trend={percentageChange(recentProfiles, previousProfiles)} tone="blue" />
        <MetricCard icon={MessageCircleMore} label="الاستشارات" value={consultations.length} note={`${fmtNumber(urgent)} تحتاج أولوية`} trend={percentageChange(recentConsultations, previousConsultations)} tone="cyan" />
        <MetricCard icon={CalendarDays} label="المواعيد" value={appointments.length} note={`+${fmtNumber(recentAppointments)} خلال آخر 7 أيام`} trend={percentageChange(recentAppointments, previousAppointments)} tone="violet" />
        <MetricCard icon={PackageCheck} label="طلبات الصيدلية" value={orders.length} note={`+${fmtNumber(recentOrders)} خلال آخر 7 أيام`} trend={percentageChange(recentOrders, previousOrders)} tone="green" />
      </section>

      <div className="admin-dashboard-grid primary">
        <Panel title="حركة الاستشارات" subtitle="آخر 7 أيام" icon={BarChart3} className="admin-chart-panel" action={<span className="admin-panel-chip"><BarChart3 /> مباشر</span>}>
          <div className="admin-bar-chart">
            {chart.map((item) => (
              <div className="admin-bar-column" key={item.key}>
                <span className="admin-bar-value">{item.value}</span>
                <div className="admin-bar-track"><i style={{ height: `${Math.max(8, (item.value / maxChart) * 100)}%` }} /></div>
                <small>{item.label}</small>
              </div>
            ))}
          </div>
          <div className="admin-chart-summary"><div><strong>{fmtNumber(recentConsultations)}</strong><span>استشارة هذا الأسبوع</span></div><div><strong>{fmtNumber(consultations.filter((x) => ['new', 'in_progress', 'pending'].includes(x.status)).length)}</strong><span>قيد المعالجة</span></div></div>
        </Panel>

        <Panel title="تركيبة المستخدمين" subtitle="توزيع الحسابات حسب الدور" icon={UsersRound}>
          <div className="admin-donut-wrap">
            <div className="admin-donut" style={{ background: roleConic }}><span><strong>{fmtNumber(patients + doctorsCount + pharmacists + facilityOwners)}</strong><small>حساب</small></span></div>
            <div className="admin-donut-legend">
              <div><i className="blue" /><span>المرضى</span><strong>{fmtNumber(patients)}</strong></div>
              <div><i className="cyan" /><span>الأطباء</span><strong>{fmtNumber(doctorsCount)}</strong></div>
              <div><i className="green" /><span>الصيادلة</span><strong>{fmtNumber(pharmacists)}</strong></div><div><i style={{background:"#075b9c"}}/><span>أصحاب المنشآت</span><strong>{fmtNumber(facilityOwners)}</strong></div>
            </div>
          </div>
        </Panel>
      </div>

      <div className="admin-dashboard-grid secondary">
        <Panel title="نبض المنظومة" subtitle="الخدمات التي تحتاج انتباهك" icon={FileHeart}>
          <div className="admin-health-list">
            {[
              ['أطباء بانتظار التحقق', pendingDoctorChecks, Stethoscope, pendingDoctorChecks ? 'amber' : 'green'],
              ['استشارات ذات أولوية', urgent, AlertCircle, urgent ? 'red' : 'green'],
              ['صيدليات فعّالة', activePharmacies, Building2, 'blue'],
              ['طلبات تغذية', nutrition.length, Apple, 'cyan'],
              ['مختبرات مسجلة', labs.length + (data.tibyan_facilities||[]).filter(f=>f.kind==='lab').length, FileSearch, 'violet'],
              ['عيادات ومختبرات بانتظار الاعتماد', (data.tibyan_facilities||[]).filter(f=>f.approval_status==='pending').length, Building2, 'cyan'],
            ].map(([label, value, Icon, tone]) => <div className="admin-health-row" key={label}><span className={`tone-${tone}`}><Icon /></span><div><strong>{label}</strong><small>{value ? `${fmtNumber(value)} عنصر` : 'لا توجد ملاحظات'}</small></div><b>{fmtNumber(value)}</b></div>)}
          </div>
        </Panel>

        <Panel title="أحدث الاستشارات" subtitle="آخر الحالات المسجلة" icon={MessageCircleMore}>
          <div className="admin-compact-list">
            {consultations.slice(0, 5).map((row) => (
              <div className="admin-compact-row" key={row.id}>
                <span className="admin-list-avatar">{String(row.patient_name || 'م')[0]}</span>
                <div><strong>{row.patient_name || 'مريض'}</strong><small>{row.topic || row.question || 'استشارة صحية'} · {fmtDate(row.created_at, true)}</small></div>
                <StatusBadge status={row.priority === 'urgent' ? 'urgent' : row.status} />
              </div>
            ))}
            {!consultations.length && <Empty>لم تُسجل استشارات بعد.</Empty>}
          </div>
        </Panel>

        <Panel title="الانتشار الجغرافي" subtitle="أكثر المدن حضورًا بين المستخدمين" icon={MapPin}>
          <div className="admin-city-list">
            {cities.map(([city, count]) => <div className="admin-city-row" key={city}><div><span>{city}</span><strong>{fmtNumber(count)}</strong></div><div className="admin-city-track"><i style={{ width: `${(count / maxCity) * 100}%` }} /></div></div>)}
            {!cities.length && <Empty>لا توجد مدن محفوظة في ملفات المستخدمين.</Empty>}
          </div>
        </Panel>
      </div>
    </>
  );
}

function UsersView({ data, user, refresh }) {
  const [accountSelection, setAccountSelection] = useState(null);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('all');
  const [status, setStatus] = useState('all');
  const rows = useMemo(() => (data.profiles || []).filter((row) => {
    const q = query.trim().toLowerCase();
    const matchesRole = role === 'all' || (row.facility_role||row.role) === role;
    const matchesStatus = status === 'all' || (row.account_status || 'active') === status;
    const haystack = `${row.full_name || ''} ${row.phone || ''} ${row.city || ''} ${row.id || ''}`.toLowerCase();
    return matchesRole && matchesStatus && (!q || haystack.includes(q));
  }), [data.profiles, query, role, status]);
  const statusOptions = [...new Set(['active', 'inactive', ...data.profiles.map((row) => row.account_status).filter(Boolean)])];
  const { visibleRows, pagination } = useAdminPagination(rows, JSON.stringify([query, role, status]));

  const counts = {
    patient: data.profiles.filter((x) => x.role === 'patient'&&!x.facility_role).length,
    doctor: data.profiles.filter((x) => x.role === 'doctor').length,
    pharmacist: data.profiles.filter((x) => x.role === 'pharmacist').length,
  };

  return (
    <>
      <section className="admin-view-summary">
        <div><span className="admin-view-icon"><UsersRound /></span><div><small>كل الحسابات</small><strong>{fmtNumber(data.profiles.length)}</strong></div></div>
        <div><span className="admin-view-icon cyan"><Stethoscope /></span><div><small>أطباء</small><strong>{fmtNumber(counts.doctor)}</strong></div></div>
        <div><span className="admin-view-icon green"><Pill /></span><div><small>صيادلة</small><strong>{fmtNumber(counts.pharmacist)}</strong></div></div>
        <div><span className="admin-view-icon violet"><UserRound /></span><div><small>مرضى</small><strong>{fmtNumber(counts.patient)}</strong></div></div>
      </section>
      <Panel title="دليل المستخدمين" subtitle={`${fmtNumber(rows.length)} حساب مطابق`} icon={UsersRound} action={<div className="admin-account-toolbar-actions"><button type="button" className="admin-control-button primary" onClick={() => setAccountSelection({ mode: 'create' })}><UserPlus />إضافة حساب</button><AdminExportButton table="profiles" rows={rows} label="تصدير النتائج" /></div>}>
        <div className="admin-toolbar">
          <label className="admin-search"><Search /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث بالاسم أو الجوال أو المدينة أو المعرّف" aria-label="البحث في المستخدمين" /></label>
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="تصفية المستخدمين حسب الدور"><option value="all">كل الأدوار</option><option value="patient">المرضى</option><option value="doctor">الأطباء</option><option value="pharmacist">الصيادلة</option><option value="clinic_owner">أصحاب العيادات</option><option value="lab_owner">أصحاب المختبرات</option><option value="admin">الإدارة</option><option value="super_admin">مديرو النظام</option></select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="تصفية المستخدمين حسب الحالة"><option value="all">كل الحالات</option>{statusOptions.map((value) => <option value={value} key={value}>{statusMeta(value)[0]}</option>)}</select>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table"><thead><tr><th>المستخدم</th><th>الدور</th><th>الجوال</th><th>المدينة</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>
            {visibleRows.map((row) => <tr key={row.id}><td><div className="admin-user-cell"><span>{String(row.full_name || 'ت')[0]}</span><div><strong>{row.full_name || 'بدون اسم'}</strong><small>{String(row.id || '').slice(0, 8)}</small></div></div></td><td><span className={`admin-role tone-${roleTones[row.facility_role||row.role] || 'gray'}`}>{roleLabels[row.facility_role||row.role] || row.role || 'غير محدد'}</span></td><td>{row.phone || '—'}</td><td>{row.city || '—'}</td><td><StatusBadge status={row.account_status || 'active'} /></td><td><div className="admin-account-table-actions"><AdminRecordActions table="profiles" row={row} /><button type="button" className="admin-control-button small" onClick={() => setAccountSelection({ mode: 'account', targetId: row.id })} aria-label={`إدارة دخول وصلاحيات ${row.full_name || 'المستخدم'}`}><ShieldCheck />الحساب</button></div></td></tr>)}
          </tbody></table>
          {!rows.length && <Empty>لا توجد حسابات تطابق البحث.</Empty>}
        </div>
        <AdminPagination {...pagination} />
      </Panel>
      {accountSelection && <AdminAccountDialog key={`${accountSelection.mode}-${accountSelection.targetId || 'new'}`} {...accountSelection} user={user} onClose={() => setAccountSelection(null)} onChanged={refresh} />}
    </>
  );
}

function ProvidersView({ data }) {
  const [query, setQuery] = useState('');
  const [verification, setVerification] = useState('all');
  const [availability, setAvailability] = useState('all');
  const profiles = new Map(data.profiles.map((row) => [row.id, row]));
  const doctors = data.doctor_profiles || [];
  const verified = doctors.filter((row) => row.is_verified === true).length;
  const available = doctors.filter((row) => row.availability !== 'offline').length;
  const q = query.trim().toLowerCase();
  const filtered = doctors.filter((row) => {
    const profile = profiles.get(row.user_id) || {};
    const haystack = `${profile.full_name || ''} ${row.specialty_text || ''} ${row.city || profile.city || ''} ${row.user_id || row.id || ''}`.toLowerCase();
    const matchesVerification = verification === 'all' || (verification === 'verified' ? row.is_verified === true : row.is_verified !== true);
    return (!q || haystack.includes(q)) && matchesVerification && (availability === 'all' || (row.availability || 'available') === availability);
  });
  const availabilityOptions = [...new Set(['available', 'busy', 'offline', ...doctors.map((row) => row.availability).filter(Boolean)])];
  const { visibleRows, pagination } = useAdminPagination(filtered, JSON.stringify([query, verification, availability]));
  return (
    <>
      <section className="admin-view-summary">
        <div><span className="admin-view-icon"><Stethoscope /></span><div><small>الأطباء</small><strong>{fmtNumber(doctors.length)}</strong></div></div>
        <div><span className="admin-view-icon green"><CircleCheck /></span><div><small>موثقون</small><strong>{fmtNumber(verified)}</strong></div></div>
        <div><span className="admin-view-icon cyan"><FileHeart /></span><div><small>متاحون الآن</small><strong>{fmtNumber(available)}</strong></div></div>
        <div><span className="admin-view-icon violet"><MessageCircleMore /></span><div><small>الاستشارات</small><strong>{fmtNumber(data.consultations.length)}</strong></div></div>
      </section>
      <Panel title="الكادر الطبي" subtitle={`ملفات الأطباء المسجلة في تبيان · ${fmtNumber(filtered.length)} نتيجة`} icon={Stethoscope} action={<AdminExportButton table="doctor_profiles" rows={filtered.map((row) => ({ ...row, full_name: profiles.get(row.user_id)?.full_name || '' }))} label="تصدير النتائج" />}>
        <div className="admin-toolbar">
          <label className="admin-search"><Search /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث بالاسم أو التخصص أو المدينة" aria-label="البحث في الكادر الطبي" /></label>
          <select value={verification} onChange={(e) => setVerification(e.target.value)} aria-label="تصفية الأطباء حسب التوثيق"><option value="all">كل حالات التوثيق</option><option value="verified">الموثقون</option><option value="pending">بانتظار التحقق</option></select>
          <select value={availability} onChange={(e) => setAvailability(e.target.value)} aria-label="تصفية الأطباء حسب التوفر"><option value="all">كل حالات التوفر</option>{availabilityOptions.map((value) => <option value={value} key={value}>{statusMeta(value)[0]}</option>)}</select>
        </div>
        <div className="admin-provider-grid">
          {visibleRows.map((row) => {
            const profile = profiles.get(row.user_id) || {};
            return <article className="admin-provider-card" key={row.user_id || row.id}>
              <div className="admin-provider-head"><span className="admin-provider-avatar">{String(profile.full_name || 'ط')[0]}</span><div><strong>د. {profile.full_name || 'طبيب تبيان'}</strong><small>{row.specialty_text || 'التخصص غير محدد'}</small></div>{row.is_verified ? <CircleCheck className="verified" /> : <AlertCircle className="waiting" />}</div>
              <div className="admin-provider-meta"><span><MapPin />{row.city || profile.city || '—'}</span><span><Wallet />{row.consultation_fee ? `${fmtNumber(row.consultation_fee)} ${row.currency || 'ر.س'}` : 'بدون سعر'}</span><span><Clock3 />{row.years_experience != null ? `${row.years_experience} سنوات خبرة` : 'الخبرة غير مضافة'}</span></div>
              <div className="admin-provider-foot"><StatusBadge status={row.availability || 'available'} /><StatusBadge status={row.is_verified ? 'completed' : 'pending'} label={row.is_verified ? 'موثق' : 'بانتظار التحقق'} /></div>
              <div className="admin-control-card-actions"><AdminRecordActions table="doctor_profiles" row={row} /></div>
            </article>;
          })}
          {!filtered.length && <Empty>{doctors.length ? 'لا توجد ملفات أطباء تطابق البحث والتصفية.' : 'لا توجد ملفات أطباء متاحة للحساب الإداري الحالي.'}</Empty>}
        </div>
        <AdminPagination {...pagination} />
      </Panel>
    </>
  );
}

function PharmaciesView({ data }) {
  const [query, setQuery] = useState('');
  const [openState, setOpenState] = useState('all');
  const pharmacies = data.pharmacies || [];
  const active = pharmacies.filter((x) => x.is_open !== false).length;
  const orders = data.pharmacy_orders || [];
  const q = query.trim().toLowerCase();
  const filtered = pharmacies.filter((row) => {
    const haystack = `${row.name || ''} ${row.address || ''} ${row.city || ''} ${row.phone || ''} ${row.id || ''}`.toLowerCase();
    return (!q || haystack.includes(q)) && (openState === 'all' || (openState === 'open' ? row.is_open !== false : row.is_open === false));
  });
  const { visibleRows, pagination } = useAdminPagination(filtered, JSON.stringify([query, openState]));
  return (
    <>
      <section className="admin-view-summary">
        <div><span className="admin-view-icon"><Building2 /></span><div><small>الصيدليات</small><strong>{fmtNumber(pharmacies.length)}</strong></div></div>
        <div><span className="admin-view-icon green"><CheckCircle2 /></span><div><small>مفتوحة</small><strong>{fmtNumber(active)}</strong></div></div>
        <div><span className="admin-view-icon cyan"><PackageCheck /></span><div><small>الطلبات</small><strong>{fmtNumber(orders.length)}</strong></div></div>
        <div><span className="admin-view-icon violet"><BellRing /></span><div><small>طلبات جديدة</small><strong>{fmtNumber(orders.filter((x) => x.status === 'new').length)}</strong></div></div>
      </section>
      <Panel title="شبكة الصيدليات" subtitle={`الصيدليات المسجلة داخل تبيان · ${fmtNumber(filtered.length)} نتيجة`} icon={Building2} action={<AdminExportButton table="pharmacies" rows={filtered} label="تصدير النتائج" />}>
        <div className="admin-toolbar">
          <label className="admin-search"><Search /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث باسم الصيدلية أو العنوان أو الجوال" aria-label="البحث في الصيدليات" /></label>
          <select value={openState} onChange={(e) => setOpenState(e.target.value)} aria-label="تصفية الصيدليات حسب حالة العمل"><option value="all">كل الصيدليات</option><option value="open">المفتوحة</option><option value="closed">المغلقة</option></select>
        </div>
        <div className="admin-pharmacy-grid">
          {visibleRows.map((row) => {
            const pharmacyOrders = orders.filter((order) => order.pharmacy_id === row.id);
            return <article className="admin-pharmacy-card" key={row.id}><div className="admin-pharmacy-symbol"><Pill /></div><div className="admin-pharmacy-copy"><div><strong>{row.name || 'صيدلية تبيان'}</strong><StatusBadge status={row.is_open === false ? 'closed' : 'open'} /></div><p><MapPin />{row.address || 'لم يضف العنوان'}</p><div className="admin-pharmacy-stats"><span><small>الطلبات</small><b>{fmtNumber(pharmacyOrders.length)}</b></span><span><small>قيد التنفيذ</small><b>{fmtNumber(pharmacyOrders.filter((o) => !['completed', 'cancelled'].includes(o.status)).length)}</b></span><span><small>التوصيل</small><b>{row.delivery_enabled === false ? 'موقوف' : 'متاح'}</b></span></div><div className="admin-control-card-actions"><AdminRecordActions table="pharmacies" row={row} /></div></div></article>;
          })}
          {!filtered.length && <Empty>{pharmacies.length ? 'لا توجد صيدليات تطابق البحث والتصفية.' : 'لا توجد صيدليات متاحة للعرض.'}</Empty>}
        </div>
        <AdminPagination {...pagination} />
      </Panel>
    </>
  );
}

function ConsultationsView({ data }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const consultations = (data.consultations || []).filter((row) => {
    const matchesStatus = filter === 'all' || row.status === filter || (filter === 'urgent' && row.priority === 'urgent');
    const haystack = `${row.patient_name || ''} ${row.patient_phone || ''} ${row.topic || ''} ${row.question || ''} ${row.id || ''}`.toLowerCase();
    return matchesStatus && (!q || haystack.includes(q));
  });
  const { visibleRows, pagination } = useAdminPagination(consultations, JSON.stringify([query, filter]));
  return (
    <>
      <section className="admin-view-summary">
        <div><span className="admin-view-icon"><MessageCircleMore /></span><div><small>كل الاستشارات</small><strong>{fmtNumber(data.consultations.length)}</strong></div></div>
        <div><span className="admin-view-icon cyan"><BellRing /></span><div><small>جديدة</small><strong>{fmtNumber(data.consultations.filter((x) => x.status === 'new').length)}</strong></div></div>
        <div><span className="admin-view-icon violet"><Clock3 /></span><div><small>قيد المتابعة</small><strong>{fmtNumber(data.consultations.filter((x) => ['in_progress', 'pending'].includes(x.status)).length)}</strong></div></div>
        <div><span className="admin-view-icon red"><AlertCircle /></span><div><small>عاجلة</small><strong>{fmtNumber(data.consultations.filter((x) => x.priority === 'urgent').length)}</strong></div></div>
      </section>
      <Panel title="سجل الاستشارات" subtitle={`${fmtNumber(consultations.length)} استشارة`} icon={MessageCircleMore} action={<AdminExportButton table="consultations" rows={consultations} label="تصدير النتائج" />}>
        <div className="admin-toolbar"><label className="admin-search"><Search /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث باسم المريض أو الجوال أو موضوع الاستشارة" aria-label="البحث في الاستشارات" /></label></div>
        <div className="admin-filter-tabs">{[['all','الكل'],['new','الجديدة'],['in_progress','المتابعة'],['completed','المكتملة'],['urgent','العاجلة']].map(([key,label]) => <button type="button" key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)} aria-pressed={filter === key}>{label}</button>)}</div>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>المريض</th><th>موضوع الاستشارة</th><th>النوع</th><th>الحالة</th><th>التاريخ</th><th>الإجراءات</th></tr></thead><tbody>{visibleRows.map((row) => <tr key={row.id}><td><div className="admin-user-cell"><span>{String(row.patient_name || 'م')[0]}</span><div><strong>{row.patient_name || 'مريض'}</strong><small>{row.patient_phone || 'بدون رقم'}</small></div></div></td><td className="admin-long-cell">{row.topic || row.question || 'استشارة صحية'}</td><td>{row.pharmacy_id ? 'صيدلية' : row.doctor_user_id ? 'طبيب' : 'عامة'}</td><td><StatusBadge status={row.priority === 'urgent' ? 'urgent' : row.status} /></td><td>{fmtDate(row.created_at, true)}</td><td><AdminRecordActions table="consultations" row={row} /></td></tr>)}</tbody></table>{!consultations.length && <Empty>لا توجد استشارات تطابق البحث والتصنيف.</Empty>}</div>
        <AdminPagination {...pagination} />
      </Panel>
    </>
  );
}

function OperationsView({ data }) {
  const services = [
    { label: 'المواعيد', value: data.appointments.length, Icon: CalendarDays, tone: 'blue', rows: data.appointments, description: 'حركة الحجوزات الطبية' },
    { label: 'التغذية العلاجية', value: data.nutrition_requests.length, Icon: Apple, tone: 'cyan', rows: data.nutrition_requests, description: 'طلبات اختصاصيي التغذية' },
    { label: 'المختبرات', value: data.labs.length, Icon: FileSearch, tone: 'violet', rows: data.labs, description: 'المختبرات المسجلة' },
    { label: 'طلبات الصيدلية', value: data.pharmacy_orders.length, Icon: PackageCheck, tone: 'green', rows: data.pharmacy_orders, description: 'الطلبات الدوائية' },
  ];
  const maxServiceValue = Math.max(...services.map((item) => item.value), 1);
  const recent = [
    ...data.appointments.map((x) => ({ ...x, _type: 'موعد', _icon: CalendarDays })),
    ...data.nutrition_requests.map((x) => ({ ...x, _type: 'تغذية', _icon: Apple })),
    ...data.pharmacy_orders.map((x) => ({ ...x, _type: 'صيدلية', _icon: PackageCheck })),
  ].sort((a, b) => (getRowDate(b)?.getTime() || 0) - (getRowDate(a)?.getTime() || 0)).slice(0, 8);
  return (
    <>
      <div className="admin-service-grid">{services.map(({ label, value, Icon, tone, description, rows }) => <article className={`admin-service-card tone-${tone}`} key={label}><span><Icon /></span><div><small>{description}</small><strong>{fmtNumber(value)}</strong><h3>{label}</h3></div><em>+{fmtNumber(countRecent(rows, 7))} هذا الأسبوع</em></article>)}</div>
      <div className="admin-dashboard-grid operations">
        <Panel title="آخر العمليات" subtitle="نشاط الخدمات بترتيب زمني" icon={BarChart3}><div className="admin-timeline">{recent.map((row, index) => { const Icon = row._icon; return <div className="admin-timeline-row" key={`${row._type}-${row.id || index}`}><span><Icon /></span><div><strong>{row._type}</strong><p>{row.patient_name || row.customer_name || row.goal || row.question || row.order_number || 'عملية جديدة'}</p><small>{fmtDate(getRowDate(row), true)}</small></div><StatusBadge status={row.status || 'new'} /></div>; })}{!recent.length && <Empty>لا توجد عمليات حديثة.</Empty>}</div></Panel>
        <Panel title="حجم النشاط حسب الخدمة" subtitle="مقارنة كمية البيانات المسجلة بين الخدمات" icon={BarChart3}><div className="admin-readiness-list">{services.map(({ label, value, Icon, tone }) => <div key={label}><span className={`tone-${tone}`}><Icon /></span><div><strong>{label}</strong><div className="admin-readiness-track"><i style={{ width: `${Math.max(5, (value / maxServiceValue) * 100)}%` }} /></div></div><b>{fmtNumber(value)}</b></div>)}</div></Panel>
      </div>
      <AdminOperationsManager data={data} />
    </>
  );
}

function SettingsView({ data, user }) {
  const userId = user?.id;
  const [compact, setCompact] = useState(() => readAdminPreferences(userId).compact);
  const [motion, setMotion] = useState(() => readAdminPreferences(userId).motion);
  const [preferenceError, setPreferenceError] = useState('');
  const [appearance, setAppearance] = useState(() => readCachedUserPreferences(userId));
  const [appearanceError, setAppearanceError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loadRevision, setLoadRevision] = useState(0);
  const [savingKey, setSavingKey] = useState('');
  const pending = useRef(null);
  const alive = useRef(true);
  const identity = useRef(userId);
  const editVersion = useRef(0);
  identity.current = userId;
  const appearanceSaving = savingKey === 'appearance';
  const settingsBusy = Boolean(savingKey) || !userId;
  const applyPreferences = (value) => {
    setAppearance(value);
    setCompact(Boolean(value.adminCompact));
    setMotion(value.adminMotion !== false);
  };
  useEffect(() => {
    document.documentElement.dataset.adminCompact = compact ? 'true' : '';
    document.documentElement.dataset.adminMotion = motion ? 'on' : 'off';
  }, [compact, motion]);
  useEffect(() => {
    let active = true;
    alive.current = true;
    pending.current = null;
    const version = ++editVersion.current;
    setSavingKey(''); setPreferenceError(''); setAppearanceError(''); setLoadError('');
    applyPreferences(readCachedUserPreferences(userId));
    const current = () => active && identity.current === userId && getCurrentUser()?.id === userId;
    const sync = () => {
      if (current() && !pending.current) applyPreferences(readCachedUserPreferences(userId));
    };
    if (userId) void loadCurrentUserPreferences({ throwOnError: true }).then((value) => {
      if (current() && version === editVersion.current) applyPreferences(value);
    }).catch((failure) => {
      if (current() && version === editVersion.current && failure?.message !== 'SESSION_CHANGED') {
        setLoadError('تعذر تحميل آخر تفضيلات حسابك. تحقق من الاتصال ثم أعد المحاولة.');
      }
    });
    window.addEventListener(ADMIN_PREFERENCES_EVENT, sync);
    window.addEventListener('tibyan:settings-changed', sync);
    window.addEventListener('tibyan:auth-changed', sync);
    return () => {
      active = false; alive.current = false; pending.current = null;
      editVersion.current += 1;
      window.removeEventListener(ADMIN_PREFERENCES_EVENT, sync);
      window.removeEventListener('tibyan:settings-changed', sync);
      window.removeEventListener('tibyan:auth-changed', sync);
    };
  }, [userId, loadRevision]);
  function beginSave(key) {
    if (pending.current || !userId || getCurrentUser()?.id !== userId) return null;
    const token = { userId, version: ++editVersion.current };
    pending.current = token;
    setSavingKey(key); setLoadError('');
    return token;
  }
  function isCurrentSave(token) {
    return alive.current && pending.current === token && identity.current === token.userId && getCurrentUser()?.id === token.userId;
  }
  function finishSave(token) {
    if (pending.current !== token) return;
    pending.current = null;
    if (alive.current && identity.current === token.userId && getCurrentUser()?.id === token.userId) setSavingKey('');
  }
  async function saveAppearance(key, value) {
    const token = beginSave('appearance');
    if (!token) return;
    const previous = appearance;
    setAppearance({ ...appearance, [key]: value }); setAppearanceError('');
    try {
      const saved = await patchCurrentUserPreferences({ [key]: value }, token.userId);
      if (isCurrentSave(token)) applyPreferences(saved);
    } catch (failure) {
      if (isCurrentSave(token)) {
        setAppearance(previous);
        setAppearanceError(failure?.message === 'SESSION_CHANGED' ? 'تغيّرت جلسة الدخول. أعد فتح الإعدادات.' : 'تعذر حفظ تفضيلات المظهر واللغة. تحقق من الاتصال ثم أعد المحاولة.');
      }
    } finally { finishSave(token); }
  }
  async function save(key, value, setter) {
    const token = beginSave(key);
    if (!token) return false;
    const previous = key === 'compact' ? compact : motion;
    setter?.(value); setPreferenceError('');
    try {
      const saved = await saveAdminPreference(key, value, token.userId);
      if (isCurrentSave(token)) applyPreferences(saved);
      return saved;
    } catch (failure) {
      if (isCurrentSave(token)) {
        setter?.(previous);
        if (key !== 'refreshSeconds') setPreferenceError(failure?.message === 'SESSION_CHANGED' ? 'تغيّرت جلسة الدخول. أعد فتح الإعدادات.' : 'تعذر حفظ تفضيلات لوحة الإدارة. تحقق من الاتصال ثم أعد المحاولة.');
      }
      throw failure;
    } finally { finishSave(token); }
  }
  return (
    <div className="admin-settings-grid">
      <Panel title="تفضيلات لوحة الإدارة" subtitle="هذه الإعدادات تخص تجربة لوحة التحكم على هذا الجهاز" icon={Settings}>
        <div className="admin-settings-list">
          <label><span className="admin-setting-icon"><BarChart3 /></span><div><strong>العرض المضغوط</strong><small>تقليل المسافات لعرض معلومات أكثر على الشاشات الكبيرة.</small></div><input type="checkbox" checked={compact} disabled={settingsBusy} onChange={(e) => void save('compact', e.target.checked, setCompact).catch(() => {})} /></label>
          <label><span className="admin-setting-icon"><Sparkles /></span><div><strong>الحركات البصرية</strong><small>تشغيل الحركات الهادئة في البطاقات ومؤشر نبض تبيان.</small></div><input type="checkbox" checked={motion} disabled={settingsBusy} onChange={(e) => void save('motion', e.target.checked, setMotion).catch(() => {})} /></label>
        </div>
        <AdminRefreshPreferences expectedUserId={userId} disabled={settingsBusy} savePreference={(value) => save('refreshSeconds', value)} />
        {!!savingKey && !appearanceSaving && savingKey !== 'refreshSeconds' && <p role="status">جارٍ حفظ تفضيلات اللوحة…</p>}
        {preferenceError && <p className="admin-control-message error" role="alert">{preferenceError}</p>}
      </Panel>
      <Panel title="المظهر واللغة" subtitle="تفضيلات شخصية محفوظة لحساب المدير الحالي" icon={Palette}>
        <div className="admin-settings-list">
          <label><span className="admin-setting-icon"><Moon /></span><div><strong>مظهر التطبيق</strong><small>يُطبّق على جميع صفحات حسابك.</small></div><select value={appearance.theme} disabled={settingsBusy} onChange={(event) => void saveAppearance('theme', event.target.value)}><option value="light">نهاري</option><option value="dark">ليلي</option><option value="system">حسب الجهاز</option></select></label>
          <label><span className="admin-setting-icon"><Languages /></span><div><strong>لغة التطبيق</strong><small>لغة حسابك وردود المساعدين.</small></div><select value={appearance.language} disabled={settingsBusy} onChange={(event) => void saveAppearance('language', event.target.value)}><option value="ar">العربية</option><option value="en">English</option><option value="fr">Français</option><option value="es">Español</option><option value="de">Deutsch</option><option value="tr">Türkçe</option><option value="zh">简体中文</option></select></label>
        </div>
        {appearanceSaving && <p role="status">جارٍ حفظ التفضيلات…</p>}
        {appearanceError && <p className="admin-control-message error" role="alert">{appearanceError}</p>}
        {loadError && <div className="admin-control-message error" role="alert"><span>{loadError}</span><button type="button" className="admin-control-button" disabled={settingsBusy} onClick={() => setLoadRevision((value) => value + 1)}>إعادة التحميل</button></div>}
      </Panel>
      <Panel title="حالة الاتصال" subtitle="مصادر Supabase التي استطاعت لوحة الإدارة قراءتها" icon={ShieldCheck}>
        <div className="admin-connection-score"><div><strong>{data.connectedCount}</strong><span>من {data.sourceCount}</span></div><p>{data.connectedCount === data.sourceCount ? 'كل مصادر البيانات المطلوبة متصلة وجاهزة.' : 'بعض الجداول محمية أو غير متاحة لهذا الحساب. راجع سياسات RLS لحساب الإدارة.'}</p></div>
        {!!data.errors.length && <div className="admin-source-errors">{data.errors.map((item) => <div key={item.table}><AlertCircle /><span><strong>{item.label}</strong><small>{item.message}</small></span></div>)}</div>}
      </Panel>
      <Panel title="هوية تبيان" subtitle="ثوابت واجهة الإدارة" icon={FileHeart} className="admin-brand-settings"><div className="admin-brand-swatches"><span className="s1" /><span className="s2" /><span className="s3" /><span className="s4" /></div><p>اللوحة مبنية على ألوان تبيان الأصلية: الأزرق الطبي، السماوي، الأخضر الصحي، مع خلفية بيضاء لؤلؤية للحفاظ على الوضوح والهدوء البصري.</p></Panel>
    </div>
  );
}

export default function AdminDashboard({ view = 'overview' }) {
  const { snapshot, loading, user, refresh } = useOutletContext();
  if (loading && !snapshot) return <SkeletonDashboard />;
  const data = snapshot || EMPTY;
  let content;
  if (view === 'users') content = <UsersView data={data} user={user} refresh={refresh} />;
  else if (view === 'providers') content = <ProvidersView data={data} />;
  else if (view === 'pharmacies') content = <PharmaciesView data={data} />;
  else if (view === 'consultations') content = <ConsultationsView data={data} />;
  else if (view === 'operations') content = <OperationsView data={data} />;
  else if (view === 'settings') content = <SettingsView data={data} user={user} />;
  else content = <Overview data={data} user={user} />;
  return <AdminControlProvider snapshot={data} user={user} refresh={refresh}>{content}</AdminControlProvider>;
}
