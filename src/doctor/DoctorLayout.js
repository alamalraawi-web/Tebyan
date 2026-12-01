import { NotificationBell, useNotifications } from '../followup/Notifications.js';
import useAutoRefresh from '../followup/useAutoRefresh.js';
import { useEffect, useRef, useState } from 'react';
import {
  NavLink,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  FileHeart,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircleMore,
  MessagesSquare,
  Settings,
  Stethoscope,
  UsersRound,
  X,
} from 'lucide-react';
import { getCurrentUser, logout } from '../auth/authStore';
import { initializeDoctorData, loadDoctorData, saveDoctorData, subscribeDoctorData } from './doctorStore';
import DoctorBottomNavigation from './DoctorBottomNavigation';
import './doctor.css';

const items = [
  ['/doctor/dashboard', 'الرئيسية', LayoutDashboard],
  ['/doctor/consultations', 'الاستشارات', MessageCircleMore],
  ['/doctor/patients', 'المرضى', UsersRound],
  ['/doctor/appointments', 'المواعيد', CalendarDays],
  ['/doctor/nutrition', 'طلبات التغذية', FileHeart],
  ['/doctor/diseases', 'دليل الأمراض', FileHeart],
  ['/doctor/messages', 'الرسائل', MessagesSquare],
  ['/doctor/notifications', 'الإشعارات', Bell],
  ['/doctor/settings', 'الإعدادات', Settings],
];

export default function DoctorLayout() {
  const user = getCurrentUser();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [online, setOnlineState] = useState(user?.availability !== 'offline');
  const [savingAvailability, setSavingAvailability] = useState(false);
  const availabilityLock = useRef(false);
  const [doctorReady, setDoctorReady] = useState(false);
  const [doctorError, setDoctorError] = useState('');
  const [, setRevision] = useState(0);
  const { unreadCount: unread } = useNotifications();
  useAutoRefresh(() => initializeDoctorData(true).then(() => { setDoctorError(''); setDoctorReady(true); }).catch(error => { setDoctorError(error.message || 'تعذر التحديث'); setDoctorReady(true); }), user?.id || 'none');
  const isChat = false;


  useEffect(() => {
    let active = true;
    initializeDoctorData()
      .then(() => { if (active) setDoctorReady(true); })
      .catch((error) => {
        console.error('تعذر تحميل مساحة الطبيب:', error);
        if (active) { setDoctorError('تعذر تحميل بيانات الطبيب من قاعدة البيانات.'); setDoctorReady(true); }
      });
    const unsubscribe = subscribeDoctorData(() => setRevision((value) => value + 1));
    return () => { active = false; unsubscribe(); };
  }, []);

  async function setOnline(next) {
    if (availabilityLock.current) return;
    const value = Boolean(typeof next === 'function' ? next(online) : next);
    availabilityLock.current = true;
    setSavingAvailability(true);
    try {
      const saved = await saveDoctorData('settings', { ...loadDoctorData('settings'), onlineStatus: value });
      if (saved && getCurrentUser()?.id === user?.id) setOnlineState(value);
    } finally {
      availabilityLock.current = false;
      setSavingAvailability(false);
    }
  }

  useEffect(() => {
    const update = () => setRevision(value => value + 1);
    window.addEventListener('tibyan:auth-changed', update);
    return () => window.removeEventListener('tibyan:auth-changed', update);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function closeOnEscape(event) {
      if (event.key === 'Escape') setOpen(false);
    }

    window.addEventListener('keydown', closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  if (!user) return <Navigate to="/login" replace />;

  if (user.role !== 'doctor') {
    return (
      <Navigate
        to={user.role === 'pharmacist' ? '/pharmacy/dashboard' : '/home'}
        replace
      />
    );
  }

  if (!doctorReady) return <div className="doctor-app" dir="rtl"><div className="doctor-page"><div className="panel empty">جارٍ تحميل بيانات الطبيب من قاعدة البيانات...</div></div></div>;
  if (doctorError && !loadDoctorData('consultations').length) return <div className="doctor-app" dir="rtl"><div className="doctor-page"><div className="panel empty">{doctorError}</div></div></div>;

  const name = user.fullName || 'الطبيب';

  async function signOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className={`doctor-app ${open ? 'menu-open' : ''}`} dir="rtl">
      <button
        type="button"
        className={`doctor-overlay ${open ? 'show' : ''}`}
        onClick={() => setOpen(false)}
        aria-label="إغلاق قائمة الطبيب"
        tabIndex={open ? 0 : -1}
      />

      <aside className={`doctor-side ${open ? 'open' : ''}`}>
        <div className="doctor-brand">
          <span><Stethoscope /></span>
          <div>
            <strong>تبيان</strong>
            <small>مساحة الطبيب</small>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="إغلاق القائمة"
          >
            <X />
          </button>
        </div>

        <nav aria-label="التنقل الرئيسي لمساحة الطبيب">
          {items.map(([to, label, Icon]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <Icon />
              <span>{label}</span>
              {label === 'الإشعارات' && unread > 0 && <b>{unread}</b>}
            </NavLink>
          ))}
        </nav>

        <div className="doctor-mini-profile">
          <div className="doctor-avatar">{name.charAt(0)}</div>
          <div>
            <strong>د. {name}</strong>
            <small>{user.specialty || 'الطب العام'}</small>
          </div>
        </div>

        <button type="button" className="doctor-logout" onClick={signOut}>
          <LogOut />
          تسجيل الخروج
        </button>
      </aside>

      <section className={`doctor-shell ${isChat ? 'chat-mode' : ''}`}>
        {!isChat && (
          <header className="doctor-topbar">
            <button
              type="button"
              className="icon-button mobile-menu"
              onClick={() => setOpen(true)}
              aria-label="فتح قائمة الطبيب"
              aria-expanded={open}
            >
              <Menu />
            </button>

            <div className="top-title">
              <strong>مساحة الطبيب</strong>
              <small>إدارة يومك الطبي بوضوح</small>
            </div>

            <button
              type="button"
              className={`availability ${online ? 'on' : ''}`}
              onClick={() => setOnline((value) => !value)}
              disabled={savingAvailability}
              aria-busy={savingAvailability}
              aria-label={online ? 'متاح للاستشارات' : 'غير متاح للاستشارات'}
              aria-pressed={online}
            >
              <i />
              <span>{online ? 'متاح للاستشارات' : 'غير متاح'}</span>
            </button>

            <NotificationBell />
          </header>
        )}

        <main className={`doctor-page ${isChat ? 'doctor-chat-main' : ''}`}>
          {doctorError && <p className="tf-error" role="alert">{doctorError}</p>}
          <Outlet context={{ user, name, online, setOnline }} />
        </main>

        {!isChat && <DoctorBottomNavigation />}
      </section>
    </div>
  );
}