import { getProfileMediaUrl } from '../lib/profileMedia.js';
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
import { getCurrentUser, logout, normalizeDigits, verifyCurrentUserPin, updateCurrentUser } from '../auth/authStore';
import { supabase } from '../lib/supabaseClient.js';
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
  const [avatar, setAvatar] = useState(null);
  useEffect(() => {
    let active = true;
    const uid = user?.id, path = user?.avatarPath;
    setAvatar(null);
    if (uid && path) void getProfileMediaUrl(path, { userId: uid }).then(url => {
      if (active && getCurrentUser()?.id === uid) setAvatar({ uid, path, url });
    }).catch(() => { if (active && getCurrentUser()?.id === uid) setAvatar(null); });
    return () => { active = false; };
  }, [user?.id, user?.avatarPath]);
  // When both session and avatar are absent, undefined === undefined is true.
  // Require an actual avatar and authenticated account before reading its URL.
  const avatarUrl = avatar && user?.id && avatar.uid === user.id && avatar.path === user.avatarPath
    ? (avatar.url || '') : '';

  const [online, setOnlineState] = useState(user?.availability === 'available');
  const [savingAvailability, setSavingAvailability] = useState(false);
  const availabilityLock = useRef(false);
  const [doctorReady, setDoctorReady] = useState(false);
  const [doctorError, setDoctorError] = useState('');
  const [, setRevision] = useState(0);
  const { unreadCount: unread } = useNotifications();
  const [gate,setGate]=useState({uid:null,checked:false,required:false,unlocked:false});
  const [gateRevision,setGateRevision]=useState(0),[pin,setPin]=useState(''),[pinError,setPinError]=useState(''),[pinBusy,setPinBusy]=useState(false);
  const [logoutError,setLogoutError]=useState(''),[logoutBusy,setLogoutBusy]=useState(false);
  const pinLock=useRef(false),logoutLock=useRef(false);
  const canOpen=gate.uid===user?.id&&gate.checked&&(!gate.required||gate.unlocked);
  useEffect(()=>{
    let active=true;const uid=user?.id;
    setGate({uid,checked:false,required:false,unlocked:false});setPin('');setPinError('');setDoctorReady(false);setDoctorError('');
    if(!uid||user.role!=='doctor')return()=>{active=false;};
    supabase.from('doctor_settings').select('require_pin').eq('doctor_user_id',uid).maybeSingle().then(({data,error})=>{
      if(!active||getCurrentUser()?.id!==uid)return;
      if(error)throw error;
      const required=data?.require_pin===true;
      setGate({uid,checked:true,required,unlocked:!required});
    }).catch(()=>{if(active&&getCurrentUser()?.id===uid)setPinError('تعذر التحقق من إعدادات القفل. أعد المحاولة قبل فتح بيانات المرضى.');});
    return()=>{active=false;};
  },[user?.id,user?.role,gateRevision]);
  useEffect(()=>{setOnlineState(user?.availability==='available');},[user?.id,user?.availability]);
  useAutoRefresh(() => canOpen ? initializeDoctorData(true).then(() => { setDoctorError(''); setDoctorReady(true); }).catch(error => { setDoctorError(error.message || 'تعذر التحديث'); setDoctorReady(true); }) : Promise.resolve(), `${user?.id||'none'}:${canOpen}`);
  async function unlock(event){
    event.preventDefault();if(pinLock.current)return;
    const uid=user?.id;pinLock.current=true;setPinBusy(true);setPinError('');
    try{await verifyCurrentUserPin(pin,uid);if(getCurrentUser()?.id===uid)setGate(current=>current.uid===uid?{...current,unlocked:true}:current);}
    catch(error){setPinError(['INVALID_CURRENT_PIN','INVALID_PIN'].includes(error?.message)?'رمز الدخول غير صحيح.':error?.message==='SESSION_CHANGED'?'تغير الحساب. سجّل الدخول مجددًا.':'تعذر التحقق من الرمز. تحقق من الاتصال وأعد المحاولة.');}
    finally{setPin('');pinLock.current=false;setPinBusy(false);}
  }

  // Keep the list navigation visible; the selected conversation supplies its own header and back action.
  const chatQuery = new URLSearchParams(location.search);
  const selectedChat = ['request', 'consultation', 'appointment'].some(key => Boolean(chatQuery.get(key)));
  const isChat = /^\/doctor\/(?:messages|consultations)\/[^/]+\/?$/.test(location.pathname)
    || (/^\/doctor\/(?:messages|consultations)\/?$/.test(location.pathname) && selectedChat);


  useEffect(() => {
    if(!canOpen)return undefined;
    let active = true;
    initializeDoctorData()
      .then(() => { if (active) setDoctorReady(true); })
      .catch((error) => {
        console.error('تعذر تحميل مساحة الطبيب:', error);
        if (active) { setDoctorError('تعذر تحميل بيانات الطبيب من قاعدة البيانات.'); setDoctorReady(true); }
      });
    const unsubscribe = subscribeDoctorData(() => {
      setRevision(value=>value+1);
      const required=loadDoctorData('settings')?.requirePin===true;
      setGate(current=>current.uid!==getCurrentUser()?.id||current.required===required?current:{...current,required,unlocked:!required});
    });
    return () => { active = false; unsubscribe(); };
  }, [canOpen,user?.id]);

  async function setOnline(next) {
    if (availabilityLock.current) return;
    const value = Boolean(typeof next === 'function' ? next(online) : next);
    availabilityLock.current = true;
    setSavingAvailability(true);
    try {
      await updateCurrentUser({availability:value?'available':'offline'}, user?.id);
      if(getCurrentUser()?.id===user?.id)setOnlineState(value);
    } catch(error) {
      setDoctorError(error?.message||'تعذر تحديث حالة الاستقبال.');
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

  if(!canOpen)return <div className="doctor-app" dir="rtl"><main className="doctor-page"><section className="panel" style={{maxWidth:460,margin:'48px auto'}}><h1>{gate.checked?'مساحة الطبيب مقفلة':'التحقق من إعدادات الأمان'}</h1>{pinError&&<p role="alert" className="tf-error">{pinError}</p>}{logoutError&&<p role="alert" className="tf-error">{logoutError}</p>}{gate.checked?<form onSubmit={unlock}><label htmlFor="doctor-unlock-pin">أدخل رمز دخول حسابك لفتح مساحة الطبيب</label><input id="doctor-unlock-pin" className="input" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} onChange={event=>setPin(normalizeDigits(event.target.value).replace(/[^0-9]/g,'').slice(0,6))} disabled={pinBusy} required/><div className="toolbar" style={{marginTop:14}}><button className="btn btn-primary" disabled={pinBusy||pin.length!==6}>{pinBusy?'جارٍ التحقق…':'فتح مساحة الطبيب'}</button></div></form>:pinError?<button className="btn btn-soft" onClick={()=>setGateRevision(value=>value+1)}>إعادة المحاولة</button>:<p role="status">جارٍ التحقق…</p>}<button type="button" className="btn btn-soft" disabled={logoutBusy||pinBusy} onClick={signOut}>تسجيل الخروج</button></section></main></div>;

  if (!doctorReady) return <div className="doctor-app" dir="rtl"><div className="doctor-page"><div className="panel empty">جارٍ تحميل بيانات الطبيب من قاعدة البيانات...</div></div></div>;
  if (doctorError && !loadDoctorData('consultations').length) return <div className="doctor-app" dir="rtl"><div className="doctor-page"><div className="panel empty">{doctorError}</div></div></div>;

  const name = user.fullName || 'الطبيب';

  async function signOut() {
    if(logoutLock.current)return;logoutLock.current=true;setLogoutBusy(true);setLogoutError('');
    try{await logout();navigate('/login',{replace:true});}
    catch(error){setLogoutError(error?.message||'تعذر تسجيل الخروج. أعد المحاولة.');}
    finally{logoutLock.current=false;setLogoutBusy(false);}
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
          <div className="doctor-avatar">{avatarUrl ? <img src={avatarUrl} alt="" onError={() => setAvatar(null)} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }} /> : name.charAt(0)}</div>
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
          {logoutError&&<p role="alert" className="tf-error">{logoutError}</p>}
          {doctorError && <p className="tf-error" role="alert">{doctorError}</p>}
          <Outlet context={{ user, name, online, setOnline }} />
        </main>

        {!isChat && <DoctorBottomNavigation />}
      </section>
    </div>
  );
}