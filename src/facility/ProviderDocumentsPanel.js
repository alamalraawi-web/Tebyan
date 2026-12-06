import { useEffect, useRef, useState } from 'react';
import { FileCheck, RefreshCw, Upload } from 'lucide-react';
import { getCurrentUser } from '../auth/authStore.js';
import { loadProviderDocuments, uploadProviderDocument, viewProviderDocument, providerDocumentError } from './providerDocuments.js';
import './facility.css';

const STATUS = { pending_review: 'بانتظار المراجعة', approved: 'معتمد', rejected: 'يحتاج مراجعة' };

export default function ProviderDocumentsPanel({ userId, readOnly = false }) {
  const [actorId, setActorId] = useState(() => getCurrentUser()?.id || null);
  const [items, setItems] = useState([]);
  const [file, setFile] = useState(null);
  const [urls, setUrls] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);
  const fileInput = useRef(null);
  const operation = useRef(null);
  const generation = useRef(0);
  const identity = useRef({ actorId, userId });
  identity.current = { actorId, userId };
  const owner = !readOnly && actorId === userId;

  useEffect(() => {
    const sync = () => setActorId(getCurrentUser()?.id || null);
    window.addEventListener('tibyan:auth-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      generation.current += 1;
      window.removeEventListener('tibyan:auth-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    const version = ++generation.current;
    let active = true;
    operation.current = null; setBusy(false);
    setLoading(true); setItems([]); setUrls({}); setFile(null); setError(''); setMessage('');
    if (fileInput.current) fileInput.current.value = '';
    if (!actorId || !userId) { setLoading(false); return () => { active = false; }; }
    loadProviderDocuments(userId, actorId).then((rows) => {
      if (active && generation.current === version) setItems(rows);
    }).catch((failure) => {
      if (active && generation.current === version) setError(providerDocumentError(failure));
    }).finally(() => {
      if (active && generation.current === version) setLoading(false);
    });
    return () => { active = false; };
  }, [actorId, userId, revision]);

  async function act(action) {
    if (operation.current || !actorId || getCurrentUser()?.id !== actorId) return;
    const token = {};
    operation.current = token;
    const version = generation.current;
    const actor = actorId, target = userId;
    const current = () => version === generation.current && getCurrentUser()?.id === actor && identity.current.userId === target;
    setBusy(true); setError(''); setMessage('');
    try { await action(current); }
    catch (failure) { if (current()) setError(providerDocumentError(failure)); }
    finally { if (operation.current === token) operation.current = null; if (current()) setBusy(false); }
  }

  function upload(event) {
    event.preventDefault();
    if (!owner || !file) return;
    void act(async (current) => {
      const saved = await uploadProviderDocument(userId, file);
      if (!current()) return;
      setItems((rows) => [saved, ...rows.filter((row) => row.id !== saved.id)].slice(0, 50));
      setUrls({}); setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setMessage('تم رفع الوثيقة وإرسالها للمراجعة.');
    });
  }

  return <div className="tfac-page" dir="rtl" style={{ marginTop: 18, minHeight: 0, padding: 0, background: 'transparent', fontFamily: 'inherit' }}>
    <section className="tfac-panel" aria-label="الوثائق المهنية">
      <header className="tfac-panel-head"><div><h2><FileCheck size={20} /> الوثائق المهنية</h2><p>{readOnly ? 'الوثائق المرفوعة للتحقق من الملف المهني.' : 'ارفع وثيقتك المهنية أو أعد المحاولة إذا لم يكتمل رفعها أثناء التسجيل.'}</p></div><button type="button" className="tfac-btn secondary" disabled={loading || busy} onClick={() => setRevision((value) => value + 1)}><RefreshCw size={16} /> تحديث</button></header>
      {error && <p className="tfac-notice error" role="alert">{error}</p>}
      {message && <p className="tfac-notice success" role="status">{message}</p>}
      {loading ? <p role="status">جارٍ تحميل الوثائق…</p> : !error && !items.length ? <p className="tfac-muted">لا توجد وثائق مرفوعة لهذا الحساب بعد.</p> : null}
      <div className="tfac-list">{items.map((row) => <article key={row.id} className="tfac-document"><FileCheck size={21} /><div><strong>{row.file_name || 'وثيقة مهنية'}</strong><p>{Object.prototype.hasOwnProperty.call(STATUS, row.status) ? STATUS[row.status] : String(row.status || 'مسجلة')}</p>{urls[row.id] && <a className="tfac-link" href={urls[row.id]} target="_blank" rel="noopener noreferrer">فتح الوثيقة (رابط مؤقت لمدة دقيقة) ↗</a>}</div><button type="button" className="tfac-btn secondary" disabled={busy || loading} onClick={() => void act(async (current) => { const url = await viewProviderDocument(row.file_path, actorId); if (current()) setUrls((value) => ({ ...value, [row.id]: url })); })}>عرض الوثيقة</button></article>)}</div>
      {items.length >= 50 && <p className="tfac-muted">تظهر أحدث 50 وثيقة.</p>}
      {owner && <form className="tfac-form" onSubmit={upload}><label>إرفاق وثيقة مهنية<input ref={fileInput} type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy || loading} onChange={(event) => { setFile(event.target.files?.[0] || null); setError(''); }} /></label><small>PDF أو JPG أو PNG، حتى 5 ميغابايت.</small><button className="tfac-btn" disabled={busy || loading || !file}><Upload size={17} />{busy ? 'جارٍ الرفع…' : 'رفع الوثيقة'}</button></form>}
    </section>
  </div>;
}
