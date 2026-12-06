import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  BarChart3,
  HelpCircle,
  FileHeart,
  ChevronLeft,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircleMore,
  RefreshCw,
  Settings,
  ShieldCheck,
  Stethoscope,
  UsersRound,
  X,
} from 'lucide-react';
import { getCurrentUser, logout } from '../auth/authStore.js';
import TibyanBrandLogo from '../components/TibyanBrandLogo.js';
import { fetchAdminSnapshot } from './adminData.js';
import { useNotifications } from '../followup/Notifications.js';
import { AdminHelp, AdminNotificationCenter } from './AdminControls.js';
import { ADMIN_PREFERENCES_EVENT, readAdminPreferences } from './adminPreferences.js';
import './admin.css';

const adminRoles = new Set(['admin', 'super_admin']);

const navItems = [
  ['/admin/dashboard', 'نظرة عامة', LayoutDashboard],
  ['/admin/users', 'المستخدمون', UsersRound],
  ['/admin/providers', 'الكادر الطبي', Stethoscope],
  ['/admin/pharmacies', 'الصيدليات', Building2],
  ['/admin/facilities', 'العيادات والمختبرات', FileHeart],
  ['/admin/consultations', 'الاستشارات', MessageCircleMore],
  ['/admin/operations', 'العمليات والخدمات', BarChart3],
  ['/admin/settings', 'الإعدادات', Settings],
];

const routeTitles = {
  '/admin/dashboard': ['مركز قيادة تبيان', 'صورة واضحة ومباشرة عن المنظومة الصحية'],
  '/admin/users': ['إدارة المستخدمين', 'الحسابات والأدوار وحالة الوصول'],
  '/admin/providers': ['الكادر الطبي', 'متابعة الأطباء ومقدمي الرعاية'],
  '/admin/pharmacies': ['الصيدليات', 'متابعة شبكة الصيدليات وخدماتها'],
  '/admin/facilities': ['العيادات والمختبرات', 'اعتماد المنشآت وإدارة ظهورها في الحجوزات'],
  '/admin/consultations': ['الاستشارات', 'متابعة حركة الاستشارات وحالاتها'],
  '/admin/operations': ['العمليات والخدمات', 'المواعيد والتغذية والمختبر والصيدلية'],
  '/admin/settings': ['إعدادات الإدارة', 'تفضيلات لوحة التحكم وسلوك العرض'],
};

export default function AdminLayout() {
  const [user, setUser] = useState(getCurrentUser);
  const notifications = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [preferences, setPreferences] = useState(readAdminPreferences);
  const [utility, setUtility] = useState(null);
  const requestVersion = useRef(0);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const identity = useRef(user?.id);
  identity.current = user?.id;
  const authorized = Boolean(user && adminRoles.has(user.role));

  const load = useCallback(async (quiet = false) => {
    const actor = getCurrentUser();
    if (!actor?.id || !adminRoles.has(actor.role)) return false;
    const version = ++requestVersion.current;
    inFlight.current = true;
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    try {
      const data = await fetchAdminSnapshot();
      if (!alive.current || requestVersion.current !== version || identity.current !== actor.id) return false;
      setSnapshot(data);
      setError('');
      return true;
    } catch (loadError) {
      if (alive.current && requestVersion.current === version) setError(loadError?.message || 'تعذر تحميل بيانات لوحة التحكم.');
      return false;
    } finally {
      if (alive.current && requestVersion.current === version) {
        inFlight.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const sync = () => setUser(getCurrentUser());
    window.addEventListener('tibyan:auth-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      alive.current = false;
      requestVersion.current += 1;
      window.removeEventListener('tibyan:auth-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  useEffect(() => {
    setSnapshot(null); setUtility(null);
    if (authorized) void load();
    else { requestVersion.current += 1; setLoading(false); setRefreshing(false); }
  }, [authorized, user?.id, load]);
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  useEffect(() => {
    const root = document.documentElement;
    const previous = { compact: root.dataset.adminCompact, motion: root.dataset.adminMotion };
    const sync = () => setPreferences(readAdminPreferences());
    window.addEventListener(ADMIN_PREFERENCES_EVENT, sync);
    window.addEventListener('tibyan:settings-changed', sync);
    window.addEventListener('tibyan:auth-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(ADMIN_PREFERENCES_EVENT, sync);
      window.removeEventListener('tibyan:settings-changed', sync);
      window.removeEventListener('tibyan:auth-changed', sync);
      window.removeEventListener('storage', sync);
      if (previous.compact === undefined) delete root.dataset.adminCompact; else root.dataset.adminCompact = previous.compact;
      if (previous.motion === undefined) delete root.dataset.adminMotion; else root.dataset.adminMotion = previous.motion;
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.adminCompact = preferences.compact ? 'true' : '';
    document.documentElement.dataset.adminMotion = preferences.motion ? 'on' : 'off';
  }, [preferences]);
  useEffect(() => {
    if (!authorized || !preferences.refreshSeconds) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden' && !inFlight.current) void load(true);
    }, preferences.refreshSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [authorized, preferences.refreshSeconds, load]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onEscape = (event) => event.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onEscape);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onEscape);
    };
  }, [menuOpen]);

  const title = routeTitles[location.pathname] || routeTitles['/admin/dashboard'];
  const displayName = snapshot?.profiles?.find((row) => row.id === user?.id)?.full_name || user?.fullName || 'مدير تبيان';
  const initials = useMemo(() => {
    return displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('');
  }, [displayName]);

  if (!user) return <Navigate to="/admin" replace />;
  if (!adminRoles.has(user.role)) return <Navigate to="/admin" replace />;

  async function signOut() {
    try {
      await logout();
      navigate('/admin', { replace: true });
    } catch (failure) {
      setError(failure?.message || 'تعذر تسجيل الخروج. أعد المحاولة.');
    }
  }

  return (
    <div className={`admin-app ${menuOpen ? 'admin-menu-open' : ''}`} dir="rtl">
      <button
        type="button"
        className={`admin-overlay ${menuOpen ? 'show' : ''}`}
        onClick={() => setMenuOpen(false)}
        aria-label="إغلاق قائمة الإدارة"
      />

      <aside className={`admin-sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="admin-brand-row">
          <div className="admin-brand-mark"><TibyanBrandLogo /></div>
          <div className="admin-brand-copy">
            <strong>تبيان</strong>
            <span>لوحة الإدارة</span>
          </div>
          <button type="button" className="admin-close-menu" onClick={() => setMenuOpen(false)} aria-label="إغلاق القائمة"><X /></button>
        </div>

        <div className="admin-system-pill">
          <span className="admin-live-dot" />
          <div>
            <strong>مركز القيادة</strong>
            <small>{snapshot ? `${snapshot.connectedCount}/${snapshot.sourceCount} مصادر متصلة` : 'جاري فحص الاتصال'}</small>
          </div>
          <ShieldCheck />
        </div>

        <nav className="admin-nav" aria-label="تنقل لوحة إدارة تبيان">
          <span className="admin-nav-label">الإدارة</span>
          {navItems.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} className={({ isActive }) => isActive ? 'active' : ''}>
              <span className="admin-nav-icon"><Icon /></span>
              <span>{label}</span>
              <ChevronLeft className="admin-nav-arrow" />
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar-bottom">
          <button type="button" className="admin-help-card" onClick={() => { setMenuOpen(false); setUtility('help'); }}>
            <span><HelpCircle /></span>
            <div><strong>مساعدة تبيان</strong><small>دليل إدارة المنظومة</small></div>
          </button>

          <div className="admin-profile-card">
            <span className="admin-avatar">{initials || 'ت'}</span>
            <div><strong>{displayName}</strong><small>{user.role === 'super_admin' ? 'مدير النظام' : 'مسؤول الإدارة'}</small></div>
            <button type="button" onClick={signOut} aria-label="تسجيل الخروج"><LogOut /></button>
          </div>
        </div>
      </aside>

      <section className="admin-shell">
        <header className="admin-topbar">
          <button type="button" className="admin-icon-button admin-mobile-menu" onClick={() => setMenuOpen(true)} aria-label="فتح القائمة"><Menu /></button>
          <div className="admin-page-title">
            <div className="admin-page-title-icon"><FileHeart /></div>
            <div><strong>{title[0]}</strong><small>{title[1]}</small></div>
          </div>
          <div className="admin-top-actions">
            <button type="button" className="admin-refresh" onClick={() => void load(true)} disabled={refreshing || loading}>
              <RefreshCw className={refreshing ? 'spin' : ''} />
              <span>تحديث</span>
            </button>
            <button type="button" className="admin-icon-button" onClick={() => setUtility('notifications')} aria-label={`الإشعارات، ${notifications.unreadCount || 0} غير مقروءة`} title={notifications.error ? 'تعذر تحديث الإشعارات؛ افتح للتفاصيل' : 'إشعارات حسابك'}><Bell />{notifications.unreadCount > 0 && <b className="admin-control-notification-count">{notifications.unreadCount > 99 ? '99+' : notifications.unreadCount}</b>}</button>
            <div className="admin-top-avatar">{initials || 'ت'}</div>
          </div>
        </header>

        <main className="admin-main">
          {error && <div className="admin-alert error">{error}</div>}
          {snapshot?.errors?.length > 0 && (
            <div className="admin-alert warning" role="status">
              تعذر تحميل بيانات {snapshot.errors.map((item) => item.label).join('، ')} بالكامل. لا تعتمد على أعداد هذه الأقسام حتى يكتمل تحميلها. يمكنك إعادة المحاولة من زر تحديث.
            </div>
          )}
          <Outlet context={{ user, snapshot, loading, refreshing, refresh: () => load(true) }} />
        </main>
      </section>
      {utility === 'help' && <AdminHelp onClose={() => setUtility(null)} />}
      {utility === 'notifications' && <AdminNotificationCenter onClose={() => setUtility(null)} />}
    </div>
  );
}
