import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { RefreshCw, Send, ArrowRight, Paperclip, Check } from 'lucide-react';
import TibyanHeader from '../components/TibyanHeader.js';
import { supabase } from '../lib/supabaseClient.js';
import { SERVICES, dateLabel, followupHref, serviceTitle, statusLabel, friendlyError, announceRefresh } from '../followup/model.js';
import { useNotifications } from '../followup/Notifications.js';
import { followupDetail, listFollowups, markFollowupRead, sendFollowup, result, scopeProviderQuery } from '../followup/api.js';
import { useRemote } from '../followup/useRemote.js';
import '../followup/followup.css';

export function SecureAttachment({bucket,path,name='مرفق',audio=false}) {
  const {userId}=useNotifications();
  const {data,error,loading,refresh}=useRemote(`file:${userId}:${bucket}:${path}`,async()=>{
    const d=await result(supabase.storage.from(bucket).createSignedUrl(path,600)); return d.signedUrl;
  },480000);
  if(error)return <span className="tf-file-error">تعذر فتح {name}. <button onClick={()=>void refresh()}>إعادة المحاولة</button></span>;
  if(loading)return <span className="tf-muted">تحميل رابط المرفق…</span>;
  return audio?<audio controls src={data} preload="none"/>:<a className="tf-file" href={data} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><Paperclip size={16}/>{name}</a>;
}
export function FollowupDetail({kind:givenKind,id:givenId,provider=false}) {
  const params=useParams();const kind=givenKind||params.kind,id=givenId||params.id;
  const {userId,items:knownNotices}=useNotifications(); const [text,setText]=useState(''),[sending,setSending]=useState(false),[sendError,setSendError]=useState('');
  const attempt=useRef(null),sendingRef=useRef(false),marked=useRef(''),fileInput=useRef(null);
  const [replyFile,setReplyFile]=useState(null);
  const key=`detail:${userId}:${kind}:${id}:${provider}`;
  const {data,loading,error,refresh}=useRemote(key,async()=>{
    // Capture notification IDs before loading the thread, not a later inbox snapshot.
    const noticeIds=knownNotices.filter(n=>n.data?.kind===kind&&n.data?.service_id===id).map(n=>n.id);
    return {...await followupDetail(kind,id,provider),noticeIds};
  });
  useEffect(()=>{setText('');setReplyFile(null);setSendError('');attempt.current=null;marked.current='';},[key]);
  useEffect(()=>{
    if(!data||document.visibilityState==='hidden')return;
    const sign=JSON.stringify([key,data.row.updated_at,data.messages.map(m=>[m.id,m.read_at]),data.activity.map(a=>a.id),data.noticeIds]);
    if(marked.current===sign)return;marked.current=sign;
    // Only IDs actually loaded are marked. Timestamps alone cannot protect against a late transaction commit.
    markFollowupRead(kind,id,data.cutoff,data).catch(e=>{marked.current='';setSendError(friendlyError(e));});
  },[data,key,kind,id]);
  const send=async e=>{
    e.preventDefault();if(sendingRef.current||(!text.trim()&&!replyFile))return;
    const body=text.trim();if(body.length>5000){setSendError('الرسالة لا تتجاوز 5000 حرف.');return;}
    sendingRef.current=true;setSending(true);setSendError('');
    const fingerprint=JSON.stringify([body,replyFile?.name,replyFile?.size,replyFile?.lastModified]);
    if(!attempt.current||attempt.current.fingerprint!==fingerprint)attempt.current={id:crypto.randomUUID(),fingerprint};
    try {await sendFollowup(kind,id,attempt.current.id,body,replyFile);setText('');setReplyFile(null);if(fileInput.current)fileInput.current.value='';attempt.current=null;await refresh();}
    catch(err){setSendError(friendlyError(err));}finally{sendingRef.current=false;setSending(false);}
  };
  const [statusBusy,setStatusBusy]=useState(false);
  const changeStatus=async status=>{
    if(statusBusy)return;setStatusBusy(true);setSendError('');
    try {
      let query = supabase.from(SERVICES[kind].table).update({ status }).eq('id', id);
      query = provider ? await scopeProviderQuery(query, kind) : query.eq(SERVICES[kind].owner, userId);
      await result(query.select('id').single()); announceRefresh(); await refresh();
    }
    catch(err){setSendError(friendlyError(err));}finally{setStatusBusy(false);}
  };
  if(loading)return <div className="tf-panel" role="status">جارٍ تحميل الطلب وردوده…</div>;
  if(!data)return <div className="tf-panel"><p className="tf-error" role="alert">{error}</p><button className="tf-button" onClick={()=>void refresh()}>إعادة المحاولة</button></div>;
  const row=data.row,code=row[SERVICES[kind].code],closed=kind==='consultation'&&['completed','cancelled'].includes(row.status);
  const canSend=['order','consultation','conversation','search'].includes(kind)&&!closed&&(kind!=='search'||!!row.selected_pharmacy_id);
  const question=row.question||row.symptoms||row.notes||row.summary||row.note;
  return <article className="tf-panel tf-detail" dir="rtl">
    <header className="tf-heading"><div><span className="tf-kicker">{SERVICES[kind].label}</span><h1>{serviceTitle(kind,row)}</h1><p><bdi>{code}</bdi> · {data.providerName||''}</p></div><div className="tf-actions"><span className="tf-status">{statusLabel(row.status)}</span><button onClick={()=>void refresh()}><RefreshCw size={16}/>تحديث</button></div></header>
    {(error||sendError)&&<p className="tf-error" role="alert">{error||sendError}</p>}
    <dl className="tf-facts"><div><dt>تاريخ الإرسال</dt><dd>{dateLabel(row.created_at)}</dd></div><div><dt>آخر تحديث</dt><dd>{dateLabel(row.updated_at||row.created_at)}</dd></div>{provider&&<div><dt>صاحب الطلب</dt><dd>{row.patient_name||row.customer_name||'مستخدم مسجل'}</dd></div>}{row.scheduled_date&&<div><dt>الموعد المطلوب</dt><dd>{row.scheduled_date} · {row.scheduled_time?.slice(0,5)}</dd></div>}{kind==='order'&&<><div><dt>إجمالي الطلب</dt><dd>{Number(row.total||0).toLocaleString('ar-SA')} {row.currency}</dd></div><div><dt>حالة الدفع المسجلة</dt><dd>{statusLabel(row.payment_status)}</dd></div><div><dt>الاستلام</dt><dd>{row.fulfillment_method==='delivery'?'توصيل':'استلام من الصيدلية'}</dd></div></>}</dl>
    {provider&&kind==='order'&&!row.customer_user_id&&<p className="tf-empty">هذا طلب يدوي غير مرتبط بحساب مريض؛ يُحفظ هنا لكن لا يُرسل إشعارًا إلى رقم هاتف فقط.</p>}{question&&<section className="tf-content"><h3>{kind==='order'?'ملاحظات الطلب':'تفاصيل الطلب'}</h3><p>{question}</p></section>}
    {kind==='search'&&!row.selected_pharmacy_id&&<p className="tf-empty">هذا السجل غير موجه إلى صيدلية. أنشئ طلب مراجعة جديدًا واختر الصيدلية ليصلك رد بشري.</p>}
    {data.items.length>0&&<section><h3>الأدوية المطلوبة</h3><div className="tf-table-wrap"><table className="tf-table"><thead><tr><th>الدواء</th><th>الكمية</th><th>سعر الوحدة</th><th>التوفر</th></tr></thead><tbody>{data.items.map(item=><tr key={item.id}><td>{item.medicine_name} {item.concentration}</td><td>{item.quantity}</td><td>{item.unit_price} {row.currency}</td><td>{statusLabel(item.availability)}</td></tr>)}</tbody></table></div></section>}
    {data.attachments.length>0&&<section><h3>الصور والتقارير المرفقة</h3><div className="tf-files">{data.attachments.map(f=><SecureAttachment key={f.path} {...f}/>)}</div></section>}
    {kind==='record'&&row.details&&Object.keys(row.details).length>0&&<section className="tf-content"><h3>التفاصيل المسجلة</h3><pre>{JSON.stringify(row.details,null,2)}</pre></section>}
    {kind==='nutrition'&&row.report&&Object.keys(row.report).length>0&&<section className="tf-content"><h3>التقرير المسجل</h3><pre>{JSON.stringify(row.report,null,2)}</pre></section>}
    {data.relations.length>0&&<div className="tf-actions">{data.relations.map(c=><Link className="tf-button" key={c.id} to={provider?`/doctor/consultations/${c.id}`:followupHref('consultation',c.id)}>فتح الاستشارة والردود المرتبطة بالموعد</Link>)}</div>}
    {(data.messages.length>0||canSend||closed)&&<section className="tf-conversation"><h2>الردود والمتابعة</h2><div className="tf-messages" aria-live="polite" aria-relevant="additions text">{!data.messages.length&&<p className="tf-empty">لم يصل رد بعد. أي رد جديد سيُحفظ هنا ويصلك إشعار به عند العودة للموقع.</p>}{data.messages.map(m=>{
      const own=m.sender_user_id===userId;return <div key={m.id} className={`tf-message ${own?'own':''}`}><strong>{own?'أنت':(m.sender_role==='patient'||m.sender_type==='customer')?'المريض':data.providerName||'مقدم الخدمة'}</strong>{m.body&&<p>{typeof m.body==='string'?m.body:JSON.stringify(m.body)}</p>}{m.file_path&&<SecureAttachment bucket="chat-attachments" path={m.file_path} name={m.file_name||'مرفق'} audio={m.message_type==='audio'}/>}<small>{dateLabel(m.created_at)} {own&&m.read_at&&<span><Check size={13}/>تمت القراءة</span>}</small></div>;
    })}</div>{canSend&&<form onSubmit={send} className="tf-compose"><label htmlFor={`reply-${id}`}>رسالة متابعة</label><textarea id={`reply-${id}`} value={text} onChange={e=>setText(e.target.value)} maxLength={5000} disabled={sending} placeholder="اكتب رسالتك هنا…" rows={3}/>{kind!=='search'&&<label className="tf-file-input">📎 إرفاق صورة أو تقرير أو تسجيل صوتي <small>الحد الأقصى 10 ميجابايت</small><input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf,audio/webm,audio/ogg,audio/mpeg,audio/mp4" disabled={sending} onChange={e=>{setReplyFile(e.target.files?.[0]||null);attempt.current=null;}}/></label>}{replyFile&&<div className="tf-actions"><small>{replyFile.name}</small><button type="button" disabled={sending} onClick={()=>{setReplyFile(null);fileInput.current.value='';}}>إزالة المرفق</button></div>}<button className="tf-button primary" type="submit" disabled={sending||(!text.trim()&&!replyFile)}><Send size={17}/>{sending?'جارٍ الإرسال…':'إرسال الرد'}</button><small>لا يُحذف النص من الحقل إلا بعد نجاح الحفظ.</small></form>}{closed&&<p className="tf-empty">الاستشارة مغلقة. سجلها وردودها محفوظة؛ أنشئ استشارة جديدة لمتابعة أخرى.</p>}</section>}
    {provider&&['order','consultation','appointment'].includes(kind)&&<section><h3>تحديث حالة الطلب</h3><div className="tf-actions">{(kind==='order'?['reviewing','preparing','ready','delivering','completed','cancelled']:kind==='appointment'?['confirmed','completed','cancelled']:['in_progress','completed']).map(s=><button key={s} disabled={statusBusy||s===row.status} onClick={()=>void changeStatus(s)}>{statusLabel(s)}</button>)}</div></section>}
    <section className="tf-timeline"><h3>سجل المتابعة</h3><ol><li><span>تم إرسال الطلب</span><time>{dateLabel(row.created_at)}</time></li>{(data.timeline||[]).map(t=><li key={t.id}><span>{t.label||statusLabel(t.status)} · {statusLabel(t.status)}</span><time>{dateLabel(t.created_at)}</time></li>)}{data.activity.map(a=><li key={a.id}><span>{a.label}{a.status?` · ${statusLabel(a.status)}`:''}</span><time>{dateLabel(a.created_at)}</time></li>)}</ol></section>
  </article>;
}
const ALL=Object.keys(SERVICES);
export function FollowupList({initialKind='all'}) {
  const [searchParams,setSearchParams]=useSearchParams();const [limit,setLimit]=useState(30);
  const selected=searchParams.get('kind')||initialKind,kind=SERVICES[selected]?selected:'all';
  const {userId,items:notifications}=useNotifications();const kinds=kind==='all'?ALL:[kind];
  const {data,loading,error,refresh}=useRemote(`list:${userId}:${kind}:${limit}`,()=>userId?listFollowups(kinds,limit):Promise.resolve([]));
  return <section className="tf-panel" dir="rtl"><header className="tf-heading"><div><span className="tf-kicker">سجل حسابك من قاعدة البيانات</span><h1>طلباتي واستشاراتي</h1><p>افتح أي سجل لمراجعة الحالة والمرفقات وجميع الردود.</p></div><button className="tf-button" onClick={()=>void refresh()}><RefreshCw size={16}/>تحديث</button></header>
    <div className="tf-tabs"><button className={kind==='all'?'active':''} onClick={()=>{setLimit(30);setSearchParams({});}}>الكل</button>{ALL.map(k=><button key={k} className={kind===k?'active':''} onClick={()=>{setLimit(30);setSearchParams({kind:k});}}>{SERVICES[k].label}</button>)}</div>
    {error&&<p role="alert" className="tf-error">{error}</p>}{loading&&<p role="status">جارٍ التحميل…</p>}{!loading&&!error&&!data?.length&&<p className="tf-empty">لا توجد سجلات في هذا القسم بعد.</p>}
    <div className="tf-preview-grid">{(data||[]).map(row=><Link className="tf-card" key={`${row.kind}:${row.id}`} to={followupHref(row.kind,row.id)}><div><span className="tf-status">{statusLabel(row.status)}</span>{notifications.some(n=>!n.read_at&&n.data?.service_id===row.id)&&<b className="tf-new">تحديث غير مقروء</b>}</div><strong>{serviceTitle(row.kind,row)}</strong><small>{row.code}</small><time>{dateLabel(row.updated_at||row.created_at)}</time><span className="tf-card-action">عرض التفاصيل والردود ←</span></Link>)}</div>
    {(data||[]).some((r,_,all)=>all.filter(x=>x.kind===r.kind).length>=limit)&&<button className="tf-button" onClick={()=>setLimit(x=>x+30)}>تحميل سجلات أقدم</button>}
  </section>;
}
export default function PatientFollowupPage() {
  const {kind,id}=useParams();return <div className="tf-page" dir="rtl"><TibyanHeader/><main className="tf-page-main"><Link className="tf-back" to={kind?'/main/follow-up':'/home'}><ArrowRight size={16}/>{kind?'كل طلباتي':'الرئيسية'}</Link>{kind&&id?<FollowupDetail key={`${kind}:${id}`} />:<><div className="tf-actions"><Link className="tf-button" to="/main/facility-bookings">حجوزاتي لدى العيادات والمختبرات ←</Link></div><FollowupList/></>}</main></div>;
}
