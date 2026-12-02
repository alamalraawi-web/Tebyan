import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw, X, ArrowUpLeft, MessageSquareText, FileText } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';
import { IS_ADMIN_PORTAL } from '../lib/portalMode.js';
import { dateLabel, friendlyError, safeHref, announceRefresh, SERVICES, followupHref, serviceTitle, statusLabel } from './model.js';
import { listFollowups } from './api.js';
import { useRemote } from './useRemote.js';
import './followup.css';

const EMPTY = { items: [], unreadCount: 0, total: 0, loading: false, error: '' };
const Context = createContext({ ...EMPTY, refresh: async () => {}, mark: async () => {}, userId: null, centerHref: '/main/notifications' });
export const useNotifications = () => useContext(Context);
function cachedIdentity(id) {
  const user = getCurrentUser();
  return id && user?.id === id ? { id, role: user.role } : null;
}
export function NotificationsProvider({ children }) {
  const [identity, setIdentity] = useState(null);
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [notice, setNotice] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [limit, setLimit] = useState(60);
  const refreshRef = useRef(async () => {});
  const deliveryRef = useRef({ uid: null, seen: new Set(), first: true, signature: '' });
  const identityRef = useRef(identity); identityRef.current = identity;
  const navigate = useNavigate(); const location = useLocation();
  const centerHref = IS_ADMIN_PORTAL ? '/admin/dashboard' : identity?.role === 'doctor' ? '/doctor/notifications' : identity?.role === 'pharmacist' ? '/pharmacy/notifications' : '/main/notifications';

  useEffect(() => {
    let active = true, authVersion = 0;
    const apply = (id) => {
      if (!active) return;
      const next = cachedIdentity(id);
      identityRef.current = next;
      setIdentity(previous => {
        return previous?.id === next?.id && previous?.role === next?.role ? previous : next;
      });
    };
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      // No await or Supabase API calls inside this callback (avoids auth-lock deadlocks).
      authVersion += 1; apply(session?.user?.id || null);
    });
    const version = authVersion;
    supabase.auth.getSession().then(({ data }) => { if (authVersion === version) apply(data?.session?.user?.id || null); }).catch(() => { if (authVersion === version) apply(null); });
    const onCache = () => apply(getCurrentUser()?.id || null);
    const onError = (event) => setSaveError(String(event.detail || 'تعذر حفظ التغيير.'));
    window.addEventListener('tibyan:auth-changed', onCache);
    window.addEventListener('tibyan:save-error', onError);
    return () => {
      active = false; authListener?.subscription?.unsubscribe();
      window.removeEventListener('tibyan:auth-changed', onCache); window.removeEventListener('tibyan:save-error', onError);
    };
  }, []);

  useEffect(() => {
    let stopped = false, busy = false, queued = false;
    if (deliveryRef.current.uid !== (identity?.id || null)) {
      deliveryRef.current = { uid: identity?.id || null, seen: new Set(), first: true, signature: '' };
      setSnapshot(identity?.id ? { ...EMPTY, loading: true } : EMPTY); setNotice(null); setSaveError('');
    }
    const delivery = deliveryRef.current, seen = delivery.seen;
    if (!identity?.id) { refreshRef.current = async () => {}; return undefined; }
    const uid = identity.id;
    const refresh = async () => {
      if (stopped || document.visibilityState === 'hidden') return;
      if (busy) { queued = true; return; }
      busy = true;
      try {
        const { data, error } = await supabase.rpc('tibyan_notification_snapshot', { p_limit: limit });
        if (error) throw error;
        if (stopped || identityRef.current?.id !== uid) return;
        const rows = (Array.isArray(data?.items) ? data.items : []).filter(row => !row.recipient_user_id || row.recipient_user_id === uid);
        const next = { ownerId: uid, items: rows, unreadCount: Number(data?.unread_count || 0), total: Number(data?.total || 0), loading: false, error: '' };
        setSnapshot(next);
        const unread = rows.filter(row => !row.read_at);
        const unseen = unread.filter(row => !seen.has(row.id));
        unread.forEach(row => seen.add(row.id));
        const enabled = data?.notifications_enabled !== false;
        if (unseen.length && enabled) setNotice({ uid, count: delivery.first ? next.unreadCount : unseen.length, row: unseen[0], initial: delivery.first });
        const nextSignature = JSON.stringify(rows.map(row => [row.id,row.read_at]));
        if (delivery.signature && delivery.signature !== nextSignature) announceRefresh();
        delivery.signature = nextSignature; delivery.first = false;
      } catch (error) {
        if (!stopped && identityRef.current?.id === uid) setSnapshot(current => ({ ...current, loading: false, error: friendlyError(error) }));
      } finally {
        busy = false;
        if (!stopped && queued) { queued = false; void refresh(); }
      }
    };
    refreshRef.current = refresh;
    const handle = () => { void refresh(); };
    let debounce;
    const channel = supabase.channel(`tebyan-notices-${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_user_id=eq.${uid}` }, () => {
        clearTimeout(debounce); debounce = window.setTimeout(handle, 200);
      }).subscribe(status => { if (status === 'SUBSCRIBED') handle(); });
    void refresh();
    window.addEventListener('focus', handle); window.addEventListener('pageshow', handle); window.addEventListener('online', handle);
    document.addEventListener('visibilitychange', handle); window.addEventListener('tibyan:notifications-refresh', handle);
    const timer = window.setInterval(handle, 30000);
    return () => {
      stopped = true; clearTimeout(debounce); clearInterval(timer); void supabase.removeChannel(channel);
      window.removeEventListener('focus', handle); window.removeEventListener('pageshow', handle); window.removeEventListener('online', handle);
      document.removeEventListener('visibilitychange', handle); window.removeEventListener('tibyan:notifications-refresh', handle);
    };
  }, [identity?.id, limit]);

  const refresh = useCallback(() => refreshRef.current(), []);
  const mark = useCallback(async (ids = null, hide = false) => {
    const uid = identityRef.current?.id;
    if (!uid) return;
    const { error } = await supabase.rpc('tibyan_mark_notifications', { p_ids: ids, p_hide: hide });
    if (error) throw error;
    if (identityRef.current?.id !== uid) return;
    if (!ids) setNotice(null);
    await refreshRef.current();
  }, []);
  const open = useCallback(async row => {
    const href = safeHref(row?.href, centerHref);
    const isAdminHref = /^\/admin(?:\/|$|[?#])/.test(href);
    navigate(isAdminHref === IS_ADMIN_PORTAL ? href : centerHref); setNotice(null);
    // Linked records mark only their visible, successfully loaded snapshot as read.
    if (row?.id && !row.data?.service_id) try { await mark([row.id]); } catch (error) { setSaveError(friendlyError(error)); }
  }, [mark,navigate,centerHref]);
  const visible = identity?.id && !/^\/(?:admin\/)?(?:login|signup|register|forgot-password|reset-password)/.test(location.pathname);
  return <Context.Provider value={{ ...(snapshot.ownerId === identity?.id ? snapshot : EMPTY), userId: identity?.id, refresh, mark, open, centerHref, loadMore: () => setLimit(x => Math.min(x + 60, 500)), limit }}>
    {children}
    {visible && notice?.uid === identity?.id && <aside className="tf-toast" dir="rtl" role="status" aria-live="polite">
      <span className="tf-toast-icon"><Bell size={22}/></span>
      <div><strong>{notice.count > 1 ? `لديك ${notice.count} تحديثات لم تقرأها` : notice.row.title}</strong><p>{notice.initial ? 'وصلتك تحديثات محفوظة. افتحها لمتابعة طلباتك.' : 'تم حفظ التحديث في حسابك.'}</p>
        <button onClick={() => notice.count > 1 ? (setNotice(null), navigate(centerHref)) : void open(notice.row)}>فتح المتابعة <ArrowUpLeft size={16}/></button></div>
      <button className="tf-close" onClick={() => setNotice(null)} aria-label="إخفاء التنبيه دون تعليمه كمقروء"><X size={18}/></button>
    </aside>}
    {visible && saveError && <aside className="tf-save-error" dir="rtl" role="alert"><span>{saveError}</span><button onClick={() => setSaveError('')} aria-label="إغلاق"><X size={18}/></button></aside>}
  </Context.Provider>;
}
export function NotificationBell({ className = '' }) {
  const { unreadCount, centerHref, error } = useNotifications(); const navigate = useNavigate();
  return <button type="button" className={`tf-bell ${className}`} onClick={() => navigate(centerHref)} aria-label={`الإشعارات${unreadCount ? `، ${unreadCount} غير مقروءة` : ''}`} title={error ? 'تعذر تحديث الإشعارات؛ افتح لمعرفة السبب' : 'الإشعارات'}>
    <Bell size={22}/>{unreadCount > 0 && <b>{unreadCount > 99 ? '99+' : unreadCount}</b>}{error && !unreadCount && <b>!</b>}
  </button>;
}
// Records that were previously presented in the home preview are shown in the
// patient's inbox as linked messages. They are NOT fabricated server notifications
// and therefore do not affect unread counts or mark-as-read semantics.
const PATIENT_FOLLOWUP_KINDS = ['order', 'consultation', 'appointment', 'search', 'nutrition'];
function recordMessage(row) {
  const response = typeof row.response_text === 'string' ? row.response_text.trim() : '';
  const code = row.code ? `رقم الطلب: ${row.code} · ` : '';
  return {
    id: `saved:${row.kind}:${row.id}`,
    record: true,
    created_at: row.updated_at || row.created_at,
    title: `${SERVICES[row.kind]?.label || 'متابعة'} — ${serviceTitle(row.kind, row)}`,
    body: response ? `${code}رد مقدم الخدمة: ${response.slice(0, 240)}${response.length > 240 ? '…' : ''}` : `${code}حالة الطلب: ${statusLabel(row.status)}`,
    href: followupHref(row.kind, row.id),
    read_at: 'saved',
  };
}
export function NotificationInbox() {
  const navigate = useNavigate();
  const { userId, items, unreadCount, total, loading, error, refresh, mark, open, loadMore, limit } = useNotifications();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [recordLimit, setRecordLimit] = useState(20);
  const { data: followups, loading: recordsLoading, error: recordsError, refresh: refreshRecords } = useRemote(
    `notification-records:${userId || 'signed-out'}:${recordLimit}`,
    () => userId ? listFollowups(PATIENT_FOLLOWUP_KINDS, recordLimit) : Promise.resolve([]),
  );
  const act = async fn => { if (busy) return; setBusy(true); setActionError(''); try { await fn(); } catch (e) { setActionError(friendlyError(e)); } finally { setBusy(false); } };
  // Double-check the owner before rendering even if the database query already
  // filters each table by that user. Never display records from another account.
  const ownRecords = (followups || []).filter(row => row?.kind && SERVICES[row.kind]?.owner && row[SERVICES[row.kind].owner] === userId);
  const notifiedRecords = new Set(items.map(row => row.data?.service_id).filter(Boolean));
  const savedMessages = ownRecords.filter(row => !notifiedRecords.has(row.id)).map(recordMessage);
  const messages = [...items, ...savedMessages].sort((a, b) => (new Date(b.created_at).getTime() || 0) - (new Date(a.created_at).getTime() || 0));
  const rows = onlyUnread ? messages.filter(row => !row.read_at) : messages;
  const refreshAll = () => { void refresh(); void refreshRecords(); };
  return <section className="tf-panel" dir="rtl">
    <header className="tf-heading"><div><span className="tf-kicker">رسائل وتحديثات حسابك فقط</span><h1>الإشعارات <small>({unreadCount})</small></h1><p>طلباتك وتقاريرك وردود مقدمي الخدمة في مكان واحد. اضغط على أي رسالة لفتح تفاصيلها.</p></div>
      <div className="tf-actions"><button onClick={refreshAll} disabled={loading || recordsLoading}><RefreshCw size={17}/> تحديث</button><button onClick={() => void act(() => mark())} disabled={busy || !unreadCount}><CheckCheck size={17}/> قراءة الكل</button></div></header>
    <div className="tf-tabs"><button className={!onlyUnread ? 'active' : ''} onClick={() => setOnlyUnread(false)}>الكل</button><button className={onlyUnread ? 'active' : ''} onClick={() => setOnlyUnread(true)}>غير المقروء</button></div>
    {(error || recordsError || actionError) && <p role="alert" className="tf-error">{error || recordsError || actionError}</p>}
    {(loading || recordsLoading) && <p className="tf-empty" role="status">جارٍ تحميل رسائل حسابك…</p>}
    {!loading && !recordsLoading && !error && !recordsError && !rows.length && <p className="tf-empty">لا توجد {onlyUnread ? 'رسائل غير مقروءة' : 'طلبات أو إشعارات'} حاليًا.</p>}
    {!loading && !recordsLoading && <div className="tf-list tf-inbox-feed">{rows.map(row => <article className={`tf-notice tf-inbox-message ${row.read_at ? '' : 'unread'}`} key={row.id}>
      <span className="tf-inbox-symbol" aria-hidden="true">{row.record ? <FileText size={20}/> : <MessageSquareText size={20}/>}</span>
      <div className="tf-inbox-body">
        <div className="tf-inbox-meta"><span>{row.record ? 'طلب أو تقرير محفوظ' : 'إشعار جديد أو تحديث'}</span><time>{dateLabel(row.created_at)}</time></div>
        <button className="tf-notice-open" onClick={() => row.record ? navigate(row.href) : void open(row)}>
          <span><strong>{row.title}</strong><small>{row.body || 'افتح الرسالة للاطلاع على التفاصيل والردود.'}</small><em>فتح التفاصيل والردود ←</em></span>
        </button>
        {!row.record && <div className="tf-actions">{!row.read_at && <button disabled={busy} onClick={() => void act(() => mark([row.id]))}>تحديد كمقروء</button>}<button disabled={busy} onClick={() => void act(() => mark([row.id], true))}>إخفاء</button></div>}
      </div>
    </article>)}</div>}
    {total > items.length && limit < 500 && <button className="tf-button" onClick={loadMore}>تحميل إشعارات أقدم</button>}
    {!onlyUnread && ownRecords.length >= recordLimit && recordLimit < 200 && <button className="tf-button" onClick={() => setRecordLimit(x => Math.min(x + 20, 200))}>عرض طلبات وتقارير أقدم</button>}
  </section>;
}
