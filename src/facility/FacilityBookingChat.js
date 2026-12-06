import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, Search } from 'lucide-react';
import { getCurrentUser } from '../auth/authStore.js';
import { ChatThread, ChatComposer, formatQuotedMessage } from '../components/chat/ChatThread.js';
import { SecureAttachment } from '../pages/PatientFollowupPage.js';
import { useNotifications } from '../followup/Notifications.js';
import { statusNames } from './facilityApi.js';
import {
  FACILITY_CHAT_ACCEPT, FACILITY_CHAT_BUCKET, FACILITY_CHAT_MAX_BYTES,
  facilityChatError, listFacilityChat, markFacilityChatRead, sendFacilityChat, validateFacilityChatFile,
} from './bookingChatApi.js';
import './bookingChat.css';

function mergeMessages(previous, incoming) {
  const byId = new Map(previous.map(message => [message.id, message]));
  incoming.forEach(message => byId.set(message.id, { ...byId.get(message.id), ...message }));
  // PostgreSQL timestamps retain microseconds; Date.parse alone rounds them to
  // milliseconds and could choose the wrong cursor when several messages tie.
  const fraction = value => (String(value).match(/\.(\d+)(?:Z|[+-]\d{2}:?\d{2})$/i)?.[1] || '').padEnd(6, '0').slice(3, 6);
  return [...byId.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
    || fraction(a.created_at).localeCompare(fraction(b.created_at)) || a.id.localeCompare(b.id));
}

function FacilityBookingThread({ booking, owner, userId, onBack, details }) {
  const bookingId = String(booking.id);
  const scopeKey = `facility:${userId}:${bookingId}`;
  const [items, setItems] = useState([]), [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false), [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(''), [ready, setReady] = useState(false), [readWarning, setReadWarning] = useState('');
  const [text, setText] = useState(''), [attachment, setAttachment] = useState(null), [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false), [sendError, setSendError] = useState('');
  const alive = useRef(false), epoch = useRef(0), historyVersion = useRef(0), sendVersion = useRef(0), messagesRef = useRef([]);
  const refreshLock = useRef(false), historyLock = useRef(false), sendLock = useRef(false), attempt = useRef(null);
  const readLock = useRef(false), marked = useRef(new Set()), visible = useRef([]), readRetryAt = useRef(0);
  const canPoll = useRef(true);
  const party = owner ? 'facility' : 'patient';
  const isCurrent = useCallback(() => alive.current && getCurrentUser()?.id === userId, [userId]);
  const publish = useCallback(updater => {
    const next = updater(messagesRef.current);
    messagesRef.current = next; setItems(next);
  }, []);

  const markVisible = useCallback(async () => {
    if (!isCurrent() || !canPoll.current || readLock.current || document.hidden || !document.hasFocus() || document.documentElement.classList.contains('tibyan-privacy-covered') || Date.now() < readRetryAt.current) return;
    const visibleIds = new Set(visible.current);
    const ids = messagesRef.current.filter(message => visibleIds.has(String(message.id))
      && message.sender_role !== party && !message.read_at && !marked.current.has(message.id)).slice(0, 100).map(message => message.id);
    if (!ids.length) return;
    const generation = epoch.current;
    readLock.current = true;
    try {
      await markFacilityChatRead(bookingId, ids, userId);
      if (isCurrent() && epoch.current === generation) {
        ids.forEach(id => marked.current.add(id)); setReadWarning(''); readRetryAt.current = 0;
      }
    } catch (failure) {
      if (isCurrent() && epoch.current === generation) {
        readRetryAt.current = Date.now() + 15000;
        if (failure?.message === 'SESSION_CHANGED') { setReady(false); canPoll.current = false; setReadWarning(facilityChatError(failure)); }
        else setReadWarning('تعذر تأكيد قراءة بعض الرسائل. ستتم إعادة المحاولة عند تحديث المحادثة.');
      }
    } finally { if (epoch.current === generation) readLock.current = false; }
  }, [bookingId, isCurrent, party, userId]);

  const refresh = useCallback(async () => {
    if (!isCurrent() || refreshLock.current) return;
    refreshLock.current = true; setRefreshing(true);
    const generation = epoch.current, writeVersion = sendVersion.current;
    try {
      const page = await listFacilityChat(bookingId, { userId });
      if (!isCurrent() || epoch.current !== generation || sendVersion.current !== writeVersion) return;
      const previous = messagesRef.current;
      const ids = new Set(previous.map(message => message.id));
      const overlaps = page.messages.some(message => ids.has(message.id));
      if (!previous.length || !overlaps) {
        // A long absence can create a gap bigger than one page. Restart at the
        // newest page instead of silently skipping the intervening history.
        historyVersion.current += 1; publish(() => page.messages); setHasMore(page.hasMore);
      } else publish(current => mergeMessages(current, page.messages));
      setReady(true); setError(''); canPoll.current = true; readRetryAt.current = 0;
      void markVisible();
    } catch (failure) {
      if (isCurrent() && epoch.current === generation) {
        setError(facilityChatError(failure));
        setReady(false);
        const accessLost = failure?.message === 'SESSION_CHANGED' || /FACILITY_CHAT_NOT_ALLOWED|JWT|not authenticated|permission denied|row.level security/i.test(String(failure?.message||'')) || /42501|PGRST202|PGRST205|42P01|42883/.test(String(failure?.code || ''));
        if (accessLost) { historyVersion.current += 1; publish(() => []); setHasMore(false); setReplyTo(null); }
        if (failure?.message === 'SESSION_CHANGED' || /PGRST202|PGRST205|42P01|42883/.test(String(failure?.code || ''))) canPoll.current = false;
      }
    } finally {
      if (epoch.current === generation) {
        refreshLock.current = false;
        if (isCurrent()) { setLoading(false); setRefreshing(false); }
      }
    }
  }, [bookingId, isCurrent, markVisible, publish, userId]);

  useEffect(() => {
    alive.current = true; epoch.current += 1;
    void refresh();
    const wake = () => { if (!document.hidden) { if (canPoll.current) void refresh(); void markVisible(); } };
    const timer = window.setInterval(wake, 10000);
    window.addEventListener('focus', wake); document.addEventListener('visibilitychange', wake);
    return () => {
      alive.current = false; epoch.current += 1;
      refreshLock.current = false; historyLock.current = false; readLock.current = false; sendLock.current = false;
      window.clearInterval(timer); window.removeEventListener('focus', wake); document.removeEventListener('visibilitychange', wake);
    };
  }, [refresh, markVisible]);

  async function loadMore() {
    if (!isCurrent() || historyLock.current || !hasMore || !messagesRef.current.length) return;
    historyLock.current = true; setLoadingMore(true);
    const generation = epoch.current, version = historyVersion.current;
    const before = messagesRef.current[0];
    try {
      const page = await listFacilityChat(bookingId, { before, userId });
      if (isCurrent() && epoch.current === generation && historyVersion.current === version) {
        publish(current => mergeMessages(page.messages, current)); setHasMore(page.hasMore); setError('');
      }
    } catch (failure) {
      if (isCurrent() && epoch.current === generation) {
        setError(facilityChatError(failure));
        if (failure?.message === 'SESSION_CHANGED') { setReady(false); canPoll.current = false; }
      }
    } finally {
      if (epoch.current === generation) { historyLock.current = false; if (isCurrent()) setLoadingMore(false); }
    }
  }

  async function send(event) {
    event.preventDefault();
    if (!isCurrent() || !ready || sendLock.current || (!text.trim() && !attachment)) return;
    const body = formatQuotedMessage(text, replyTo);
    if (body.length > 5000) { setSendError('الرسالة مع الاقتباس تتجاوز 5000 حرف. اختصرها ثم أعد الإرسال.'); return; }
    try { validateFacilityChatFile(attachment); }
    catch (failure) { setSendError(facilityChatError(failure)); return; }
    const signature = JSON.stringify([bookingId, userId, body]);
    if (!attempt.current || attempt.current.signature !== signature || attempt.current.file !== attachment) {
      try {
        if (typeof globalThis.crypto?.randomUUID !== 'function') throw new Error('UUID_UNAVAILABLE');
        attempt.current = { id: globalThis.crypto.randomUUID(), signature, file: attachment };
      } catch {
        setSendError('تعذر تجهيز الرسالة في هذا المتصفح. افتح تبيان عبر رابط آمن وحدّث المتصفح ثم أعد المحاولة.');
        return;
      }
    }
    const operation = attempt.current, generation = epoch.current;
    sendLock.current = true; setSending(true); setSendError('');
    try {
      const saved = await sendFacilityChat(bookingId, operation.id, body, attachment, userId);
      if (isCurrent() && epoch.current === generation) {
        sendVersion.current += 1;
        publish(current => mergeMessages(current, [saved])); setText(''); setAttachment(null); setReplyTo(null); attempt.current = null;
        void refresh();
      }
    } catch (failure) {
      if (isCurrent() && epoch.current === generation) {
        setSendError(facilityChatError(failure));
        if (failure?.message === 'SESSION_CHANGED') { setReady(false); canPoll.current = false; }
      }
    } finally {
      if (epoch.current === generation) { sendLock.current = false; if (isCurrent()) setSending(false); }
    }
  }

  const onVisibleMessages = useCallback(ids => { visible.current = ids; void markVisible(); }, [markVisible]);
  const messages = useMemo(() => items.map(message => {
    const own = message.sender_role === party;
    return {
      id: message.id, own, author: message.sender_user_id === userId ? 'أنت' : message.sender_role === 'patient' ? booking.patient_name || 'المريض' : booking.facility_name || 'فريق المنشأة',
      body: message.body, createdAt: message.created_at, readAt: message.read_at,
      content: message.file_path ? <SecureAttachment bucket={FACILITY_CHAT_BUCKET} path={message.file_path} name={message.file_name || 'مرفق'}
        audio={message.message_type === 'audio'} preview sensitive={false}/> : null,
    };
  }), [items, party, userId, booking.patient_name, booking.facility_name]);

  return <div className="tfac-booking-chat" style={{ minWidth: 0, maxWidth: '100%' }}>
    <ChatThread threadKey={scopeKey} title={owner ? booking.patient_name || 'المريض' : booking.facility_name || 'المنشأة'}
      subtitle={booking.service_name || 'متابعة الحجز'} status={Object.prototype.hasOwnProperty.call(statusNames, booking.status) ? statusNames[booking.status] : String(booking.status || '')}
      onBack={onBack} onRefresh={() => void refresh()} refreshing={refreshing} messages={messages} loading={loading} error={error}
      hasMore={hasMore} onLoadMore={() => void loadMore()} loadingMore={loadingMore} onVisibleMessages={onVisibleMessages}
      details={details} detailsTitle="تفاصيل الحجز وإجراءاته"
      onReply={ready && !sending ? message => { if (!sending) setReplyTo({ author: message.author, body: message.body || 'مرفق' }); } : undefined}
      emptyText="تواصل هنا بشأن هذا الحجز. الرسائل والمرفقات تظهر للمريض والمنشأة المرتبطين به."
      footer={<>{!ready&&!loading&&<div className="tf-chat-readonly"><button type="button" className="tf-button" disabled={refreshing} onClick={()=>void refresh()}>إعادة فتح المحادثة</button></div>}{readWarning && <p className="tb-chat-alert" role="status">{readWarning}</p>}<ChatComposer scopeKey={scopeKey}
        value={text} onChange={setText} onSubmit={send} sending={sending} error={sendError} disabled={!ready || loading}
        attachment={attachment} onAttachmentChange={file => { if (!sendLock.current) { setAttachment(file); setSendError(''); } }}
        allowAttachments allowVoice accept={FACILITY_CHAT_ACCEPT} maxBytes={FACILITY_CHAT_MAX_BYTES}
        maxLength={5000}
        replyTo={replyTo} onCancelReply={() => { if (!sendLock.current) setReplyTo(null); }}/></>}/>
  </div>;
}

export default function FacilityBookingChat(props) {
  const { userId: authenticatedUserId } = useNotifications();
  const userId = getCurrentUser()?.id;
  if (!userId || authenticatedUserId !== userId) return <FacilityChatGate message="جارٍ التحقق من جلسة المحادثة. يمكنك العودة إلى القائمة أو إعادة تحميل الصفحة."
    onBack={props.onBack} onRetry={() => window.location.reload()} retryLabel="إعادة تحميل الصفحة"/>;
  return <FacilityBookingThread key={`${userId}:${String(props.booking.id)}`} {...props} userId={userId}/>;
}

export function FacilityChatInbox({ bookings, owner = false, selectedId = '', onSelect }) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase();
  const shown = bookings.filter(booking => [owner ? booking.patient_name : booking.facility_name, booking.service_name, booking.id]
    .some(value => String(value || '').toLocaleLowerCase().includes(needle)));
  return <aside className="tfac-chat-inbox" aria-label="محادثات الحجوزات">
    <header><div><h2>المحادثات</h2><p>تواصل مرتبط بكل حجز</p></div><MessageCircle aria-hidden="true"/></header>
    <label className="tfac-chat-search"><Search size={18}/><input value={query} onChange={event => setQuery(event.target.value)}
      aria-label="البحث في محادثات الحجوزات" placeholder={owner ? 'ابحث باسم المريض أو الخدمة…' : 'ابحث بالمنشأة أو الخدمة…'}/></label>
    <div className="tfac-chat-inbox-list">{shown.map(booking => {
      const name = (owner ? booking.patient_name : booking.facility_name) || (owner ? 'المريض' : 'المنشأة');
      const active = String(booking.id) === String(selectedId);
      return <button type="button" className={'tfac-chat-choice' + (active ? ' active' : '')} key={booking.id}
        aria-pressed={active} onClick={() => onSelect(booking)}>
        <span className="tfac-chat-avatar" aria-hidden="true">{String(name).trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('')}</span>
        <span className="tfac-chat-choice-copy"><strong>{name}</strong>
          <small>{booking.service_name}</small>
          <span>{Object.prototype.hasOwnProperty.call(statusNames, booking.status) ? statusNames[booking.status] : String(booking.status || 'حجز مسجل')}</span></span>
        <time>{booking.requested_date}</time>
      </button>;
    })}{!shown.length && <p className="tfac-chat-inbox-empty">{query ? 'لا توجد محادثات تطابق البحث.' : 'ستظهر محادثاتك هنا بعد إنشاء حجز.'}</p>}</div>
  </aside>;
}

export function FacilityChatPlaceholder({ unavailable = false, onBack, onRetry, loading = false }) {
  return <div className="tfac-chat-placeholder"><MessageCircle size={48}/><h2>{unavailable ? 'هذا الحجز غير متاح في حسابك' : 'محادثات حجوزاتك'}</h2>
    <p>{unavailable ? 'عد إلى قائمة الحجوزات، ثم افتح المحادثة المرتبطة بالحجز المطلوب.' : 'اختر حجزًا من القائمة لقراءة الرسائل وإرسال الصور والتقارير والتسجيلات الصوتية.'}</p>
    {unavailable && <div className="tfac-actions">{onBack && <button type="button" className="tfac-btn secondary" onClick={onBack}>العودة إلى القائمة</button>}
      {onRetry && <button type="button" className="tfac-btn secondary" disabled={loading} onClick={onRetry}>إعادة المحاولة</button>}</div>}</div>;
}

export function FacilityChatGate({ loading = false, message = '', onBack, onRetry, retryLabel = 'إعادة المحاولة' }) {
  return <section className="tfac-chat-gate" aria-label="فتح محادثة الحجز"><MessageCircle size={40}/>
    <h2>{loading ? 'جارٍ تحميل المحادثات…' : 'فتح محادثة الحجز'}</h2>
    <p role="status">{message || (loading ? 'نجمع حجوزات حسابك لفتح المحادثة المطلوبة.' : 'تعذر إكمال فتح المحادثة. يمكنك العودة إلى القائمة أو إعادة المحاولة.')}</p>
    <div className="tfac-actions">{onBack && <button type="button" className="tfac-btn secondary" onClick={onBack}>العودة إلى القائمة</button>}
      {onRetry && <button type="button" className="tfac-btn secondary" disabled={loading} onClick={onRetry}>{retryLabel}</button>}</div>
  </section>;
}
