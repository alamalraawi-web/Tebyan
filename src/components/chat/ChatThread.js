import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowDown, ArrowUp, Check, CheckCheck, ChevronDown, Copy, FileText, Info, Mic, Paperclip, Pause, Play, RefreshCw, Reply, Search, Send, Smile, Square, Trash2, X } from 'lucide-react';
import { BUSINESS_TIME_ZONE, businessDate } from '../../lib/businessDate.js';
import './chat.css';

const DEFAULT_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,audio/webm,audio/ogg,audio/mpeg,audio/mp4';
const FILE_TYPES = new Set(DEFAULT_ACCEPT.split(','));
const EMOJI = ['😀','😊','🙂','😂','😍','🤔','😔','😷','🤒','🤕','👍','👎','👏','🙌','🤝','🙏','❤️','💚','💙','🤍','🌹','🌷','🌿','✨','✅','❌','❓','💬','📎','📄','📅','⏰','💊','🩺','🏥','🧪','☕','💧','🍎','🥗'];
const safeText = value => typeof value === 'string' ? value : value == null ? '' : String(value);
const reducedMotion = () => Boolean(window.__TIBYAN_SETTINGS__?.reducedMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

export function formatQuotedMessage(value, replyTo) {
  const body = safeText(value).trim();
  if (!replyTo) return body;
  const author = safeText(replyTo.author || 'رسالة').replace(/\s+/g, ' ').slice(0, 60);
  const excerpt = safeText(replyTo.body || 'مرفق').replace(/\s+/g, ' ').slice(0, 180);
  return '↪ ' + author + ': ' + excerpt + '\n\n' + body;
}

function splitQuote(value) {
  const body = safeText(value);
  const separator = body.indexOf('\n\n');
  if (body.startsWith('↪ ') && separator > 0 && separator < 300) return { quote: body.slice(2, separator).trim(), text: body.slice(separator + 2) };
  return { quote: '', text: body };
}

function timeLabel(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? date.toLocaleTimeString('ar', { timeZone: BUSINESS_TIME_ZONE, hour: '2-digit', minute: '2-digit' }) : '';
}
function dayLabel(value) {
  const day = businessDate(value);
  if (!day) return 'رسائل سابقة';
  if (day === businessDate()) return 'اليوم';
  if (day === businessDate(Date.now() - 86400000)) return 'أمس';
  return new Date(day + 'T12:00:00+03:00').toLocaleDateString('ar', { timeZone: BUSINESS_TIME_ZONE, calendar: 'gregory', day: 'numeric', month: 'long', year: 'numeric' });
}
function highlight(value, query) {
  if (!query) return value;
  const text = safeText(value), needle = query.toLocaleLowerCase();
  const lower = text.toLocaleLowerCase(), result = [];
  let cursor = 0, at = lower.indexOf(needle);
  while (at !== -1) {
    result.push(text.slice(cursor, at), <mark key={at}>{text.slice(at, at + query.length)}</mark>);
    cursor = at + query.length;
    at = lower.indexOf(needle, cursor);
  }
  result.push(text.slice(cursor));
  return result;
}
function MessageText({ text, query }) {
  const { quote, text: body } = splitQuote(text);
  const parts = body.split(/(https?:\/\/[^\s<>]+)/g);
  return <>{quote && <blockquote className="tb-chat-quote">{highlight(quote, query)}</blockquote>}
    {body && <p className="tb-chat-body" dir="auto">{parts.map((part, index) => /^https?:\/\//i.test(part)
      ? <a key={index} href={part} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{highlight(part, query)}</a>
      : <span key={index}>{highlight(part, query)}</span>)}</p>}</>;
}

export function ChatThread({
  threadKey, title = 'محادثة تبيان', subtitle = '', status = '', avatarText = '',
  onBack, onRefresh, refreshing = false, messages = [], loading = false, error = '',
  footer = null, details = null, detailsTitle = 'تفاصيل الطلب', onReply, emptyText = 'ابدأ برسالة. ستظهر المحادثة بينك وبين الطرف الآخر هنا.',
  onLoadMore, hasMore = false, loadingMore = false, onVisibleMessages,
}) {
  const [searchOpen, setSearchOpen] = useState(false), [query, setQuery] = useState(''), [matchIndex, setMatchIndex] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false), [unseen, setUnseen] = useState(0), [copyNotice, setCopyNotice] = useState('');
  const viewport = useRef(null), messageElements = useRef(new Map()), searchInput = useRef(null);
  const lastSnapshot = useRef(null), closeToBottom = useRef(true), copyTimer = useRef(null);
  const visibleCallback = useRef(onVisibleMessages);
  visibleCallback.current = onVisibleMessages;
  const messageKey = messages.map(message => String(message.id)).join('|');
  const matches = useMemo(() => query.trim() ? messages.filter(message => (safeText(message.body) + ' ' + safeText(message.author)).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) : [], [messages, query]);
  const scrollBottom = (smooth = false) => {
    const element = viewport.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
    closeToBottom.current = true; setUnseen(0);
  };
  useEffect(() => {
    setSearchOpen(false); setQuery(''); setMatchIndex(0); setDetailsOpen(false); setUnseen(0); setCopyNotice('');
    closeToBottom.current = true;
    return () => window.clearTimeout(copyTimer.current);
  }, [threadKey]);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const current = { key: threadKey, first: messages[0]?.id, last: messages.at(-1)?.id, count: messages.length, height: element.scrollHeight };
    const previous = lastSnapshot.current;
    if (!previous || previous.key !== threadKey) scrollBottom();
    else if (previous.last === current.last && previous.first !== current.first && current.count > previous.count) element.scrollTop += Math.max(0, current.height - previous.height);
    else if (previous.last !== current.last) {
      if (closeToBottom.current || messages.at(-1)?.own) scrollBottom(true);
      else setUnseen(value => value + Math.max(1, current.count - previous.count));
    }
    lastSnapshot.current = current;
  }, [threadKey, messages]);
  useEffect(() => {
    const root = viewport.current;
    if (!root || !visibleCallback.current || typeof IntersectionObserver === 'undefined') return undefined;
    const visible = new Set();
    const publish = () => visibleCallback.current?.(!document.hidden && document.hasFocus() && root.getClientRects().length && !detailsOpen
      && !document.documentElement.classList.contains('tibyan-privacy-covered') && getComputedStyle(root).visibility !== 'hidden' ? [...visible] : []);
    const onBlur = () => visibleCallback.current?.([]);
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = entry.target.getAttribute('data-chat-message-id');
        if (entry.isIntersecting && entry.intersectionRect.height >= Math.min(40, entry.boundingClientRect.height)) visible.add(id);
        else visible.delete(id);
      }
      publish();
    }, { root, threshold: [0, 0.1, 0.5, 1] });
    for (const element of messageElements.current.values()) observer.observe(element);
    const privacyObserver = new MutationObserver(publish);
    privacyObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    publish();
    document.addEventListener('visibilitychange', publish); window.addEventListener('focus', publish); window.addEventListener('blur', onBlur);
    return () => { observer.disconnect(); privacyObserver.disconnect(); visibleCallback.current?.([]); document.removeEventListener('visibilitychange', publish); window.removeEventListener('focus', publish); window.removeEventListener('blur', onBlur); };
  }, [threadKey, messageKey, detailsOpen, Boolean(onVisibleMessages)]);
  useEffect(() => { if (searchOpen) searchInput.current?.focus(); }, [searchOpen]);
  useEffect(() => {
    if (!query.trim() || !matches.length) return;
    const index = Math.min(matchIndex, matches.length - 1);
    if (index !== matchIndex) setMatchIndex(index);
    messageElements.current.get(String(matches[index].id))?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [query, matchIndex, matches]);
  const copy = async message => {
    try { await navigator.clipboard.writeText(safeText(message.body)); setCopyNotice('تم نسخ الرسالة'); }
    catch { setCopyNotice('تعذر النسخ التلقائي. يمكنك تحديد نص الرسالة ونسخه.'); }
    window.clearTimeout(copyTimer.current); copyTimer.current = window.setTimeout(() => setCopyNotice(''), 2500);
  };
  let previousDay = null;
  return <section className={'tb-chat' + (detailsOpen ? ' details-open' : '')} dir="rtl" aria-label={title}>
    <header className="tb-chat-header">
      {onBack && <button type="button" className="tb-chat-icon tb-chat-back" onClick={onBack} title="العودة إلى المحادثات" aria-label="العودة إلى المحادثات"><ArrowRight/></button>}
      <span className="tb-chat-avatar" aria-hidden="true">{safeText(avatarText || title).trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('')}</span>
      <div className="tb-chat-peer"><h2>{title}</h2><p>{subtitle}{subtitle && status ? ' · ' : ''}{status && <span>{status}</span>}</p></div>
      <div className="tb-chat-tools">
        <button type="button" className={'tb-chat-icon' + (searchOpen ? ' active' : '')} onClick={() => { setSearchOpen(value => !value); setQuery(''); }} title="البحث في المحادثة" aria-label="البحث في المحادثة" aria-expanded={searchOpen}><Search/></button>
        {onRefresh && <button type="button" className="tb-chat-icon" onClick={onRefresh} disabled={refreshing} title="تحديث المحادثة" aria-label="تحديث المحادثة"><RefreshCw className={refreshing ? 'tb-chat-spin' : ''}/></button>}
        {details && <button type="button" className={'tb-chat-icon' + (detailsOpen ? ' active' : '')} onClick={() => setDetailsOpen(value => !value)} title={detailsTitle} aria-label={detailsTitle} aria-expanded={detailsOpen}><Info/></button>}
      </div>
    </header>
    {searchOpen && <div className="tb-chat-search"><Search size={17}/><input ref={searchInput} aria-label="نص البحث في المحادثة" placeholder="ابحث في الرسائل…" value={query} onChange={event => { setQuery(event.target.value); setMatchIndex(0); }} onKeyDown={event => { if (event.key === 'Escape') { setSearchOpen(false); setQuery(''); } }}/>
      <span>{query.trim() ? (matches.length ? (Math.min(matchIndex + 1, matches.length) + ' / ' + matches.length) : 'لا نتائج') : ''}</span>
      <button type="button" className="tb-chat-icon" aria-label="النتيجة السابقة" disabled={!matches.length} onClick={() => setMatchIndex(index => (index - 1 + matches.length) % matches.length)}><ArrowUp size={17}/></button>
      <button type="button" className="tb-chat-icon" aria-label="النتيجة التالية" disabled={!matches.length} onClick={() => setMatchIndex(index => (index + 1) % matches.length)}><ArrowDown size={17}/></button>
    </div>}
    <div className="tb-chat-main">
      <div className="tb-chat-conversation">
        {error && <p className="tb-chat-alert" role="alert">{error}</p>}
        <div className="tb-chat-scroll" ref={viewport} onScroll={() => { const e = viewport.current; closeToBottom.current = e.scrollHeight - e.scrollTop - e.clientHeight < 140; if (closeToBottom.current) setUnseen(0); }} onLoadCapture={() => { if (closeToBottom.current) scrollBottom(); }} role="log" aria-label="رسائل المحادثة" aria-live="polite" aria-relevant="additions text" aria-busy={loading}>
          {hasMore && <button type="button" className="tb-chat-history" onClick={onLoadMore} disabled={loadingMore}>{loadingMore ? 'جارٍ تحميل الرسائل…' : 'تحميل الرسائل الأقدم'}</button>}
          {loading && !messages.length ? <div className="tb-chat-empty"><RefreshCw className="tb-chat-spin"/><p>جارٍ تحميل المحادثة…</p></div> : !messages.length && <div className="tb-chat-empty"><span className="tb-chat-empty-symbol">💬</span><h3>{error?'تعذر فتح المحادثة':'المحادثة تبدأ هنا'}</h3><p>{error?'تحقق من الاتصال والصلاحية، ثم أعد تحديث المحادثة.':emptyText}</p></div>}
          {messages.map((message, index) => {
            const id = String(message.id ?? index), day = businessDate(message.createdAt);
            const showDay = index === 0 || day !== previousDay; previousDay = day;
            const selected = query.trim() && matches[matchIndex]?.id === message.id;
            return <div className="tb-chat-entry" key={id}>
              {showDay && <div className="tb-chat-day"><span>{dayLabel(message.createdAt)}</span></div>}
              {message.system ? <div className="tb-chat-system">{message.body}{message.content}</div> : <div className={'tb-chat-row ' + (message.own ? 'own' : 'incoming')}>
                <article ref={element => { if (element) messageElements.current.set(id, element); else messageElements.current.delete(id); }} data-chat-message-id={id} className={'tb-chat-bubble' + (selected ? ' search-hit' : '')} aria-label={(message.own ? 'أنت' : message.author || 'الطرف الآخر') + (timeLabel(message.createdAt) ? '، ' + timeLabel(message.createdAt) : '')}>
                  {!message.own && <strong className="tb-chat-author">{message.author || 'الطرف الآخر'}</strong>}
                  {message.content && <div className="tb-chat-attachment">{message.content}</div>}
                  <MessageText text={message.body} query={query.trim()}/>
                  <footer className="tb-chat-meta"><time dateTime={message.createdAt || undefined}>{timeLabel(message.createdAt)}</time>{message.own && (message.readAt ? <span className="tb-chat-receipt read" title="تمت القراءة" aria-label="تمت القراءة"><CheckCheck size={17}/></span> : <span className="tb-chat-receipt" title="تم حفظ الرسالة" aria-label="تم حفظ الرسالة"><Check size={15}/></span>)}</footer>
                  <div className="tb-chat-message-actions">{onReply && <button type="button" onClick={() => onReply(message)} title="الرد على الرسالة" aria-label="الرد على الرسالة"><Reply size={15}/></button>}{message.body && <button type="button" onClick={() => void copy(message)} title="نسخ الرسالة" aria-label="نسخ الرسالة"><Copy size={14}/></button>}</div>
                </article>
              </div>}
            </div>;
          })}
        </div>
        {unseen > 0 && <button type="button" className="tb-chat-new" onClick={() => scrollBottom(true)}><ChevronDown size={18}/>{unseen} رسالة جديدة</button>}
        {copyNotice && <div className="tb-chat-toast" role="status">{copyNotice}</div>}
        {footer && <div className="tb-chat-footer">{footer}</div>}
      </div>
      {detailsOpen && details && <aside className="tb-chat-details"><header><strong>{detailsTitle}</strong><button type="button" className="tb-chat-icon" aria-label="إغلاق التفاصيل" onClick={() => setDetailsOpen(false)}><X/></button></header><div>{details}</div></aside>}
    </div>
  </section>;
}

export function ChatComposer({
  value = '', onChange, onSubmit, sending = false, error = '', attachment = null,
  onAttachmentChange, allowAttachments = true, allowVoice = true, maxLength = 5000, maxBytes = 10 * 1024 * 1024,
  accept = DEFAULT_ACCEPT, scopeKey, disabled = false, replyTo = null, onCancelReply,
}) {
  const input = useRef(null), textarea = useRef(null), form = useRef(null), emojiPanel = useRef(null);
  const [emojiOpen, setEmojiOpen] = useState(false), [localError, setLocalError] = useState(''), [preview, setPreview] = useState('');
  const [voice, setVoice] = useState('idle'), [seconds, setSeconds] = useState(0);
  const recorder = useRef(null), pendingPermission = useRef(false), recordingGeneration = useRef(0), mounted = useRef(true);
  const locked = sending || disabled;
  const stopTracks = tracks => tracks?.getTracks().forEach(track => track.stop());
  const stopState = (current, keep) => {
    if (!current) return;
    current.keep = keep; window.clearInterval(current.timer); current.timer = null;
    try { if (current.media.state !== 'inactive') current.media.stop(); } catch { current.failed = true; }
    stopTracks(current.tracks);
  };
  const stopRecording = keep => {
    pendingPermission.current = false;
    const current = recorder.current;
    stopState(current, keep);
    if (!current && mounted.current) setVoice('idle');
  };
  useEffect(() => {
    mounted.current = true;
    setLocalError(''); setEmojiOpen(false); setVoice('idle'); setSeconds(0);
    return () => { mounted.current = false; recordingGeneration.current += 1; stopRecording(false); recorder.current = null; };
  }, [scopeKey]);
  useEffect(() => {
    const stopOnHidden = () => { if ((document.hidden || document.documentElement.classList.contains('tibyan-privacy-covered')) && (pendingPermission.current || recorder.current)) { recordingGeneration.current += 1; stopRecording(false); if (mounted.current) { setVoice('idle'); setLocalError('أُوقف التسجيل عند مغادرة المحادثة أو تفعيل غطاء الخصوصية. يمكنك تسجيله مجددًا.'); } } };
    const onPageHide = () => { recordingGeneration.current += 1; stopRecording(false); };
    const privacyObserver = new MutationObserver(stopOnHidden);
    privacyObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', stopOnHidden); window.addEventListener('pagehide', onPageHide);
    return () => { privacyObserver.disconnect(); document.removeEventListener('visibilitychange', stopOnHidden); window.removeEventListener('pagehide', onPageHide); };
  }, [scopeKey]);
  useEffect(() => {
    if (locked || !allowVoice || !allowAttachments) {
      recordingGeneration.current += 1; stopRecording(false); setVoice('idle');
    }
  }, [locked, allowVoice, allowAttachments]);
  useEffect(() => {
    if (!attachment || !(attachment.type.startsWith('image/') || attachment.type.startsWith('audio/'))) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(attachment); setPreview(url);
    return () => { URL.revokeObjectURL(url); };
  }, [attachment, scopeKey]);
  useLayoutEffect(() => {
    const field = textarea.current;
    if (!field) return;
    field.style.height = 'auto'; field.style.height = Math.min(field.scrollHeight, 132) + 'px';
  }, [value, scopeKey]);
  useEffect(() => {
    if (!replyTo) return;
    textarea.current?.focus();
  }, [replyTo]);
  useEffect(() => {
    if (!emojiOpen) return undefined;
    const close = event => { if (!emojiPanel.current?.contains(event.target)) setEmojiOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [emojiOpen]);
  const chooseFile = file => {
    setLocalError('');
    if (!file) { onAttachmentChange?.(null); return; }
    const mime = String(file.type || '').split(';')[0];
    if (!FILE_TYPES.has(mime)) { setLocalError('اختر صورة JPG أو PNG أو WebP أو ملف PDF أو تسجيلًا صوتيًا مدعومًا.'); return; }
    if (!file.size || file.size > maxBytes) { setLocalError('حجم المرفق يجب ألا يتجاوز ' + Math.round(maxBytes / 1024 / 1024) + ' ميجابايت.'); return; }
    onAttachmentChange?.(file);
  };
  const addEmoji = emoji => {
    const field = textarea.current, start = field?.selectionStart ?? value.length, end = field?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (next.length > maxLength) return;
    onChange(next); setEmojiOpen(false);
    requestAnimationFrame(() => { textarea.current?.focus(); textarea.current?.setSelectionRange(start + emoji.length, start + emoji.length); });
  };
  const startRecording = async () => {
    if (locked || voice !== 'idle' || attachment) return;
    setLocalError(''); setSeconds(0);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setLocalError('التسجيل الصوتي غير متاح في هذا المتصفح. افتح التطبيق عبر HTTPS أو localhost، أو أرفق تسجيلًا من جهازك.'); return; }
    const generation = ++recordingGeneration.current;
    pendingPermission.current = true; setVoice('starting');
    let tracks = null;
    try {
      tracks = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current || generation !== recordingGeneration.current) { tracks.getTracks().forEach(track => track.stop()); return; }
      pendingPermission.current = false;
      const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mime) { stopTracks(tracks); setVoice('idle'); setLocalError('صيغة التسجيل في هذا المتصفح غير مدعومة. أرفق ملفًا صوتيًا من جهازك.'); return; }
      const media = new MediaRecorder(tracks, { mimeType: mime });
      const state = { media, tracks, timer: null, parts: [], bytes: 0, keep: true, failed: false };
      recorder.current = state;
      media.ondataavailable = event => {
        if (!event.data?.size) return;
        state.parts.push(event.data); state.bytes += event.data.size;
        if (state.bytes > maxBytes) { state.failed = true; if (mounted.current && generation === recordingGeneration.current) setLocalError('وصل التسجيل إلى الحد المسموح. سجّل رسالة أقصر.'); stopState(state, false); }
      };
      media.onerror = () => { state.failed = true; if (mounted.current && generation === recordingGeneration.current) setLocalError('تعذر إكمال التسجيل الصوتي. أعد المحاولة.'); stopState(state, false); };
      media.onstop = () => {
        window.clearInterval(state.timer); state.timer = null; stopTracks(state.tracks);
        if (recorder.current === state) recorder.current = null;
        if (!mounted.current || generation !== recordingGeneration.current) return;
        setVoice('idle');
        if (!state.keep || state.failed || !state.bytes) return;
        const baseMime = mime.split(';')[0], extension = baseMime === 'audio/ogg' ? 'ogg' : baseMime === 'audio/mp4' ? 'm4a' : 'webm';
        chooseFile(new File(state.parts, 'رسالة-صوتية-' + Date.now() + '.' + extension, { type: baseMime }));
      };
      media.start(1000); setVoice('recording');
      state.timer = window.setInterval(() => { if (media.state === 'recording' && mounted.current && generation === recordingGeneration.current) setSeconds(value => value + 1); }, 1000);
    } catch (failure) {
      stopTracks(tracks);
      if (!mounted.current || generation !== recordingGeneration.current) return;
      pendingPermission.current = false; stopState(recorder.current, false); recorder.current = null;
      setVoice('idle'); setLocalError(failure?.name === 'NotAllowedError' ? 'لم يُسمح بالوصول إلى الميكروفون. يمكنك السماح به من إعدادات المتصفح.' : 'تعذر فتح الميكروفون. تحقق من توفره وأعد المحاولة.');
    }
  };
  const submit = event => {
    event.preventDefault();
    if (locked || voice !== 'idle' || (!value.trim() && !attachment)) return;
    if (formatQuotedMessage(value, replyTo).length > maxLength) { setLocalError('الرسالة مع الرد المقتبس يجب ألا تتجاوز ' + maxLength + ' حرف.'); return; }
    setLocalError(''); onSubmit(event);
  };
  return <form className="tb-chat-composer" ref={form} onSubmit={submit}>
    {(error || localError) && <p className="tb-chat-alert" role="alert">{error || localError}</p>}
    {replyTo && <div className="tb-chat-reply-preview"><Reply size={18}/><div><strong>{replyTo.author || 'رد على رسالة'}</strong><p>{replyTo.body || 'مرفق'}</p></div><button type="button" className="tb-chat-icon" onClick={onCancelReply} disabled={locked} aria-label="إلغاء الرد المقتبس"><X size={18}/></button></div>}
    {attachment && <div className="tb-chat-file-preview">
      {preview && attachment.type.startsWith('image/') ? <img src={preview} alt="معاينة المرفق قبل الإرسال"/> : <FileText size={28}/>}
      <div><strong>{attachment.name}</strong><small>{(attachment.size / 1024 / 1024).toLocaleString('ar', { maximumFractionDigits: 2 })} ميجابايت</small>{preview && attachment.type.startsWith('audio/') && <audio src={preview} controls preload="metadata"/>}</div>
      <button type="button" className="tb-chat-icon" disabled={locked} onClick={() => chooseFile(null)} aria-label="إزالة المرفق"><X size={18}/></button>
    </div>}
    {voice !== 'idle' ? <div className="tb-chat-recording"><span className={'tb-chat-record-dot ' + (voice === 'paused' ? 'paused' : '')}/><strong>{voice === 'starting' ? 'السماح بالميكروفون…' : String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')}</strong><span>{voice === 'paused' ? 'متوقف مؤقتًا' : 'تسجيل رسالة صوتية'}</span>
      {voice !== 'starting' && <button type="button" className="tb-chat-icon" aria-label={voice === 'paused' ? 'استئناف التسجيل' : 'إيقاف التسجيل مؤقتًا'} onClick={() => { const media = recorder.current?.media; if (media?.state === 'recording') { media.pause(); setVoice('paused'); } else if (media?.state === 'paused') { media.resume(); setVoice('recording'); } }}>{voice === 'paused' ? <Play/> : <Pause/>}</button>}
      <button type="button" className="tb-chat-icon" aria-label="إلغاء التسجيل" onClick={() => { recordingGeneration.current += 1; stopRecording(false); setVoice('idle'); }}><Trash2/></button>
      <button type="button" className="tb-chat-send" disabled={voice === 'starting'} aria-label="إنهاء التسجيل ومراجعته" onClick={() => stopRecording(true)}><Square size={20}/></button>
    </div> : <div className="tb-chat-compose-row">
      <div className="tb-chat-emoji-wrap" ref={emojiPanel}><button type="button" className="tb-chat-icon" disabled={locked} aria-label="إضافة رمز تعبيري" aria-expanded={emojiOpen} onClick={() => setEmojiOpen(open => !open)}><Smile/></button>{emojiOpen && <div className="tb-chat-emoji" role="group" aria-label="الرموز التعبيرية">{EMOJI.map(emoji => <button key={emoji} type="button" onClick={() => addEmoji(emoji)} aria-label={emoji}>{emoji}</button>)}</div>}</div>
      {allowAttachments && <><input ref={input} className="tb-chat-file-input" type="file" accept={accept} disabled={locked} onChange={event => { chooseFile(event.target.files?.[0]); event.target.value = ''; }}/><button type="button" className="tb-chat-icon" disabled={locked} onClick={() => input.current?.click()} aria-label="إرفاق صورة أو ملف أو تسجيل صوتي" title="إرفاق صورة أو ملف"><Paperclip/></button></>}
      <textarea ref={textarea} rows={1} value={value} maxLength={maxLength} disabled={locked} onChange={event => onChange(event.target.value)} placeholder="اكتب رسالة…" aria-label="نص الرسالة" dir="auto" onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing && !event.repeat && !window.matchMedia?.('(pointer: coarse)')?.matches) { event.preventDefault(); form.current?.requestSubmit(); }
      }}/>
      {!value.trim() && !attachment && allowAttachments && allowVoice ? <button type="button" className="tb-chat-send" disabled={locked} onClick={() => void startRecording()} aria-label="تسجيل رسالة صوتية" title="تسجيل رسالة صوتية"><Mic/></button> : <button type="submit" className="tb-chat-send" disabled={locked || (!value.trim() && !attachment)} aria-label={sending ? 'جارٍ الإرسال' : 'إرسال الرسالة'} title="إرسال الرسالة">{sending ? <RefreshCw className="tb-chat-spin"/> : <Send/>}</button>}
    </div>}
  </form>;
}
