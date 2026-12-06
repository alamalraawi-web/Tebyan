import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { RefreshCw, ArrowRight, Paperclip } from 'lucide-react';
import TibyanHeader from '../components/TibyanHeader.js';
import { ChatThread, ChatComposer, formatQuotedMessage } from '../components/chat/ChatThread.js';
import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';
import { SERVICES, dateLabel, followupHref, serviceTitle, statusLabel, friendlyError, isFollowupAccessError, announceRefresh, isUuid } from '../followup/model.js';
import { useNotifications } from '../followup/Notifications.js';
import { followupDetail, listFollowups, markFollowupRead, sendFollowup, result, updateFollowupStatus } from '../followup/api.js';
import { useRemote } from '../followup/useRemote.js';
import '../followup/followup.css';

export function SecureAttachment({bucket,path,name='مرفق',audio=false,preview=false,sensitive=true}) {
  const {userId}=useNotifications();
  const [previewFailed,setPreviewFailed]=useState(false);
  const {data,error,loading,refresh}=useRemote(`file:${userId}:${bucket}:${path}`,async()=>{
    if(!userId||getCurrentUser()?.id!==userId)throw new Error('SESSION_CHANGED');
    const resultData=await result(supabase.storage.from(bucket).createSignedUrl(path,600));
    if(getCurrentUser()?.id!==userId)throw new Error('SESSION_CHANGED');
    if(!resultData?.signedUrl)throw new Error('تعذر تجهيز رابط المرفق.');
    return resultData.signedUrl;
  },480000);
  useEffect(()=>{setPreviewFailed(false);},[data,bucket,path]);
  if(error)return <span className="tf-file-error">تعذر فتح {name}. <button type="button" onClick={()=>void refresh()}>إعادة المحاولة</button></span>;
  if(loading)return <span className="tf-muted" role="status">تحميل رابط المرفق…</span>;
  if(audio)return <div className="tf-attachment" data-tibyan-sensitive-preview={sensitive?'true':undefined}><audio controls src={data} preload="none" aria-label={name} onError={()=>setPreviewFailed(true)}/>{previewFailed&&<span className="tf-file-error">تعذر تشغيل الملف هنا. <a href={data} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">فتح {name}</a></span>}</div>;
  const imageFile=[name,path].some(value=>/\.(?:jpe?g|png|webp)(?:$|[?#])/i.test(String(value||'')));
  return <div className="tf-attachment" data-tibyan-sensitive-preview={sensitive?'true':undefined}>{preview&&imageFile&&!previewFailed&&<a href={data} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" aria-label={`فتح ${name}`}><img className="tf-attachment-image" src={data} alt={name} referrerPolicy="no-referrer" onError={()=>setPreviewFailed(true)} style={{display:'block',maxWidth:'100%',maxHeight:sensitive?480:280,objectFit:'contain',margin:'0 auto 8px'}}/></a>}<a className="tf-file" href={data} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><Paperclip size={16}/>{name}</a>{previewFailed&&<small className="tf-muted">تعذرت المعاينة؛ يمكنك فتح الملف الأصلي.</small>}</div>;
}
export function FollowupDetail({kind:givenKind,id:givenId,provider=false,onBack}) {
  const navigate=useNavigate(),params=useParams();const kind=givenKind||params.kind,id=givenId||params.id;
  const {userId,items:knownNotices}=useNotifications(); const [text,setText]=useState(''),[sending,setSending]=useState(false),[sendError,setSendError]=useState(''),[readError,setReadError]=useState('');
  const attempt=useRef(null),sendingRef=useRef(false),statusBusyRef=useRef(false),visibleMessageIds=useRef([]),readState=useRef(null);
  const [replyFile,setReplyFile]=useState(null),[replyTo,setReplyTo]=useState(null);
  const chatKind=['consultation','conversation','order','search'].includes(kind);
  const goBack=onBack||(()=>navigate('/main/follow-up'));
  const key=`detail:${userId}:${kind}:${id}:${provider}`;
  const activeKey=useRef(key);activeKey.current=key;
  const isActive=(requestKey=key,actorId=userId)=>Boolean(actorId&&activeKey.current===requestKey&&getCurrentUser()?.id===actorId);
  const {data,loading,error,refresh}=useRemote(key,async()=>{
    // Capture notification IDs before loading the thread, not a later inbox snapshot.
    if(!userId||getCurrentUser()?.id!==userId)throw new Error('SESSION_CHANGED');
    const noticeIds=knownNotices.filter(n=>n.data?.kind===kind&&n.data?.service_id===id).map(n=>n.id);
    return {...await followupDetail(kind,id,provider),noticeIds};
  },chatKind?10000:30000,isFollowupAccessError);
  const recordVisibleRead=(ids=[])=>{
    if(!data?.cutoff||!isActive()||document.visibilityState==='hidden'||document.hidden||!document.hasFocus()||document.documentElement.classList.contains('tibyan-privacy-covered'))return;
    if(!readState.current||readState.current.key!==key)readState.current={key,done:new Set(),pending:new Set(),failed:new Set()};
    const state=readState.current,shown=new Set(ids.map(String));
    const take=(type,value)=>!state.done.has(`${type}:${value}`)&&!state.pending.has(`${type}:${value}`);
    // Only incoming persisted messages intersecting the focused chat viewport get receipts.
    const messages=data.messages.filter(message=>!message.note&&isUuid(message.id)&&shown.has(String(message.id))&&message.sender_user_id!==userId&&!message.read_at&&take('message',message.id));
    const activity=data.activity.filter(item=>isUuid(item.id)&&take('activity',item.id));
    const noticeIds=(data.noticeIds||[]).filter(noticeId=>isUuid(noticeId)&&take('notice',noticeId));
    const tokens=[...messages.map(message=>`message:${message.id}`),...activity.map(item=>`activity:${item.id}`),...noticeIds.map(noticeId=>`notice:${noticeId}`)];
    if(!tokens.length)return;
    tokens.forEach(token=>state.pending.add(token));
    const requestKey=key,actorId=userId;
    void markFollowupRead(kind,id,data.cutoff,{messages,activity,noticeIds},actorId).then(()=>{
      tokens.forEach(token=>{state.done.add(token);state.failed.delete(token);});
      if(isActive(requestKey,actorId)&&readState.current===state&&!state.failed.size)setReadError('');
    }).catch(failure=>{
      tokens.forEach(token=>state.failed.add(token));
      if(isActive(requestKey,actorId)&&readState.current===state)setReadError(friendlyError(failure));
    }).finally(()=>{tokens.forEach(token=>state.pending.delete(token));});
  };
  const onVisibleMessages=ids=>{
    visibleMessageIds.current=Array.isArray(ids)?ids:[];
    if(visibleMessageIds.current.length)recordVisibleRead(visibleMessageIds.current);
  };
  useEffect(()=>{
    activeKey.current=key;setText('');setReplyFile(null);setReplyTo(null);setSendError('');setReadError('');setSending(false);
    sendingRef.current=false;statusBusyRef.current=false;setStatusBusy(false);attempt.current=null;visibleMessageIds.current=[];
    readState.current={key,done:new Set(),pending:new Set(),failed:new Set()};
    return()=>{if(activeKey.current===key)activeKey.current='';};
  },[key]);
  useEffect(()=>{
    // Preserve activity/inbox reads while keeping message receipts limited to the visible IDs.
    recordVisibleRead(visibleMessageIds.current);
  },[data,key,kind,id]);
  const chooseReplyFile=file=>{
    if(sendingRef.current||!isActive())return;
    if(file&&(!['image/jpeg','image/png','image/webp','application/pdf','audio/webm','audio/ogg','audio/mpeg','audio/mp4'].includes(file.type)||file.size<1||file.size>10485760)){
      setSendError('اختر صورة أو PDF أو ملفًا صوتيًا؛ الحد الأقصى 10 ميجابايت.');
      return;
    }
    setReplyFile(file||null);attempt.current=null;setSendError('');
  };
  const send=async e=>{
    e?.preventDefault();if(!data||error||sendingRef.current||(!text.trim()&&!replyFile)||!isActive())return;
    const requestKey=key,actorId=userId,body=formatQuotedMessage(text.trim(),replyTo),file=replyFile;
    if(body.length>5000){setSendError('الرسالة مع الاقتباس لا تتجاوز 5000 حرف.');return;}
    sendingRef.current=true;setSending(true);setSendError('');
    try {
      const fingerprint=JSON.stringify([body,file?.name,file?.size,file?.lastModified]);
      if(!attempt.current||attempt.current.fingerprint!==fingerprint){
        if(!globalThis.crypto?.randomUUID)throw new Error('تعذر تجهيز الرسالة. حدّث المتصفح ثم أعد المحاولة.');
        attempt.current={id:globalThis.crypto.randomUUID(),fingerprint};
      }
      await sendFollowup(kind,id,attempt.current.id,body,file,actorId);
      if(!isActive(requestKey,actorId))return;
      setText('');setReplyFile(null);setReplyTo(null);attempt.current=null;await refresh();
    } catch(err){if(isActive(requestKey,actorId))setSendError(friendlyError(err));}
    finally{if(isActive(requestKey,actorId)){sendingRef.current=false;setSending(false);}}
  };
  const [statusBusy,setStatusBusy]=useState(false);
  const changeStatus=async status=>{
    if(statusBusyRef.current||!isActive())return;
    const requestKey=key,actor=getCurrentUser();
    statusBusyRef.current=true;setStatusBusy(true);setSendError('');
    try {
      await updateFollowupStatus(kind,id,status,provider,actor);
      if(!isActive(requestKey,actor.id))return;
      announceRefresh();await refresh();
    }catch(failure){if(isActive(requestKey,actor.id))setSendError(friendlyError(failure));}
    finally{if(isActive(requestKey,actor.id)){statusBusyRef.current=false;setStatusBusy(false);}}
  };
  if(loading||!data){
    if(chatKind)return <ChatThread threadKey={key} title={SERVICES[kind]?.label||'المحادثة'} subtitle="الردود والمتابعة" onBack={goBack} onRefresh={()=>void refresh()} loading={loading} error={error} emptyText="تعذر عرض المحادثة. أعد المحاولة." footer={<div className="tf-chat-readonly">{loading?'جارٍ التحقق من المحادثة قبل إتاحة الرد…':<button type="button" className="tf-button" onClick={()=>void refresh()}>إعادة فتح المحادثة</button>}</div>}/>;
    if(loading)return <div className="tf-panel" role="status">جارٍ تحميل الطلب وردوده…</div>;
    return <div className="tf-panel"><p className="tf-error" role="alert">{error}</p><button className="tf-button" onClick={()=>void refresh()}>إعادة المحاولة</button></div>;
  }
  const row=data.row,code=row[SERVICES[kind].code],closed=kind==='consultation'&&['completed','cancelled','closed'].includes(row.status);
  const canSend=['order','consultation','conversation','search'].includes(kind)&&!closed&&(kind!=='search'||!!row.selected_pharmacy_id);
  const question=row.question||row.symptoms||row.notes||row.summary||row.note;
  const isChat=chatKind||(kind==='nutrition'&&data.messages.length>0);
  const peerName=provider?(row.patient_name||row.customer_name||'صاحب الطلب'):(data.providerName||SERVICES[kind].label);
  const patientName=row.patient_name||row.customer_name||'صاحب الطلب';
  const messageBody=value=>typeof value==='string'?value:value==null?'':JSON.stringify(value);
  const messages=data.messages.map(message=>({
    id:message.note?`note-${message.id}`:message.id,
    own:message.sender_user_id===userId,
    author:message.sender_user_id===userId?'أنت':(message.sender_role==='patient'||message.sender_type==='customer')?patientName:data.providerName||'مقدم الخدمة',
    body:messageBody(message.body),createdAt:message.created_at,readAt:message.read_at,
    content:message.note||message.file_path?<>{message.note&&<small className="tf-chat-note-label">ملاحظة مشاركة مع المريض</small>}{message.file_path&&<SecureAttachment bucket="chat-attachments" path={message.file_path} name={message.file_name||'مرفق'} audio={message.message_type==='audio'||String(message.file_mime||'').startsWith('audio/')} preview sensitive={false}/>}</>:null,
  }));
  if(isChat&&(question||data.attachments.length))messages.push({
    id:`request-${id}`,own:row[SERVICES[kind].owner]===userId,author:row[SERVICES[kind].owner]===userId?'أنت':patientName,
    body:messageBody(question)||'مرفقات الطلب',createdAt:row.created_at,
    content:data.attachments.length?<div className="tf-files">{data.attachments.map(file=><SecureAttachment key={`${file.bucket}:${file.path}`} {...file} preview sensitive={false}/>)}</div>:null,
  });
  messages.sort((first,second)=>(new Date(first.createdAt).getTime()||0)-(new Date(second.createdAt).getTime()||0));
  const details=<div className="tf-chat-context" dir="rtl">
    <h3>{serviceTitle(kind,row)}</h3>
    {data.contextWarnings?.length>0&&<p className="tf-error" role="status">تعذر تحميل بعض التفاصيل ({data.contextWarnings.join('، ')}). يمكنك تحديث المحادثة لإعادة تحميلها.</p>}
    <dl className="tf-facts"><div><dt>تاريخ الإرسال</dt><dd>{dateLabel(row.created_at)}</dd></div><div><dt>آخر تحديث</dt><dd>{dateLabel(row.updated_at||row.created_at)}</dd></div>{provider&&<div><dt>صاحب الطلب</dt><dd>{patientName}</dd></div>}{row.scheduled_date&&<div><dt>الموعد المطلوب</dt><dd>{row.scheduled_date} · {row.scheduled_time?.slice(0,5)}</dd></div>}{kind==='order'&&<><div><dt>إجمالي الطلب</dt><dd>{Number(row.total||0).toLocaleString('ar-SA')} {row.currency}</dd></div><div><dt>حالة الدفع المسجلة</dt><dd>{statusLabel(row.payment_status)}</dd></div><div><dt>الاستلام</dt><dd>{row.fulfillment_method==='delivery'?'توصيل':'استلام من الصيدلية'}</dd></div></>}</dl>
    {provider&&kind==='order'&&!row.customer_user_id&&<p className="tf-empty">هذا طلب يدوي غير مرتبط بحساب مريض؛ يُحفظ هنا لكن لا يُرسل إشعارًا إلى رقم هاتف فقط.</p>}
    {!isChat&&question&&<section className="tf-content"><h3>{kind==='order'?'ملاحظات الطلب':'تفاصيل الطلب'}</h3><p>{messageBody(question)}</p></section>}
    {kind==='search'&&!row.selected_pharmacy_id&&<p className="tf-empty">هذا السجل غير موجه إلى صيدلية. أنشئ طلب مراجعة جديدًا واختر الصيدلية ليصلك رد بشري.</p>}
    {data.items.length>0&&<section><h3>الأدوية المطلوبة</h3><div className="tf-table-wrap"><table className="tf-table"><thead><tr><th>الدواء</th><th>الكمية</th><th>سعر الوحدة</th><th>التوفر</th></tr></thead><tbody>{data.items.map(item=><tr key={item.id}><td>{item.medicine_name} {item.concentration}</td><td>{item.quantity}</td><td>{item.unit_price} {row.currency}</td><td>{statusLabel(item.availability)}</td></tr>)}</tbody></table></div></section>}
    {!isChat&&data.attachments.length>0&&<section><h3>الصور والتقارير المرفقة</h3><div className="tf-files">{data.attachments.map(file=><SecureAttachment key={`${file.bucket}:${file.path}`} {...file} sensitive={false}/>)}</div></section>}
    {kind==='record'&&row.details&&Object.keys(row.details).length>0&&<section className="tf-content"><h3>التفاصيل المسجلة</h3><pre>{JSON.stringify(row.details,null,2)}</pre></section>}
    {kind==='nutrition'&&row.report&&Object.keys(row.report).length>0&&<section className="tf-content"><h3>التقرير المسجل</h3><pre>{JSON.stringify(row.report,null,2)}</pre></section>}
    {data.relations.length>0&&<div className="tf-actions">{data.relations.map(consultation=><Link className="tf-button" key={consultation.id} to={provider?`/doctor/consultations/${consultation.id}`:followupHref('consultation',consultation.id)}>فتح الاستشارة والردود المرتبطة بالموعد</Link>)}</div>}
    {provider&&['order','consultation','appointment'].includes(kind)&&<section><h3>تحديث حالة الطلب</h3><div className="tf-actions">{(kind==='order'?['reviewing','preparing','ready','delivering','completed','cancelled']:kind==='appointment'?['confirmed','completed','cancelled']:['in_progress','completed']).map(status=><button key={status} disabled={statusBusy||status===row.status} onClick={()=>void changeStatus(status)}>{statusLabel(status)}</button>)}</div></section>}
    <section className="tf-timeline"><h3>سجل المتابعة</h3><ol><li><span>تم إرسال الطلب</span><time>{dateLabel(row.created_at)}</time></li>{(data.timeline||[]).map(item=><li key={item.id}><span>{item.label||statusLabel(item.status)} · {statusLabel(item.status)}</span><time>{dateLabel(item.created_at)}</time></li>)}{data.activity.map(activity=><li key={activity.id}><span>{activity.label}{activity.status?` · ${statusLabel(activity.status)}`:''}</span><time>{dateLabel(activity.created_at)}</time></li>)}</ol></section>
  </div>;
  if(isChat)return <ChatThread
    threadKey={key} title={peerName} subtitle={[SERVICES[kind].label,code].filter(Boolean).join(' · ')} status={statusLabel(row.status)} avatarText={peerName.trim().slice(0,1)}
    onBack={goBack} onRefresh={()=>void refresh()} error={error||readError||(!canSend?sendError:'')} messages={messages} onVisibleMessages={onVisibleMessages}
    details={details} detailsTitle="تفاصيل الطلب وسجل المتابعة"
    onReply={canSend&&!sending&&!error?message=>setReplyTo({author:message.own?(getCurrentUser()?.fullName||'صاحب الرسالة'):message.author,body:message.body||'مرفق'}):undefined}
    emptyText="لا توجد رسائل بعد. ابدأ المحادثة من هنا."
    footer={canSend?<ChatComposer scopeKey={key} value={text} onChange={setText} onSubmit={send} sending={sending} disabled={Boolean(error)} error={sendError} attachment={replyFile} onAttachmentChange={chooseReplyFile} allowAttachments={kind!=='search'} allowVoice={kind!=='search'} maxLength={5000} replyTo={replyTo} onCancelReply={()=>{if(!sendingRef.current)setReplyTo(null);}}/>:<div className="tf-chat-readonly">{closed?'الاستشارة مغلقة؛ يمكنك مراجعة الرسائل أو بدء استشارة جديدة.':kind==='search'?'اختر صيدلية في طلب مراجعة جديد لتتمكن من مراسلتها.':'هذا الرد محفوظ ضمن طلبك.'}</div>}
  />;
  return <article className="tf-panel tf-detail" dir="rtl">
    <header className="tf-heading"><div><span className="tf-kicker">{SERVICES[kind].label}</span><h1>{serviceTitle(kind,row)}</h1><p><bdi>{code}</bdi> · {data.providerName||''}</p></div><div className="tf-actions"><span className="tf-status">{statusLabel(row.status)}</span><button onClick={()=>void refresh()}><RefreshCw size={16}/>تحديث</button></div></header>
    {(error||readError||sendError)&&<p className="tf-error" role="alert">{error||readError||sendError}</p>}
    {details}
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
    <div className="tf-preview-grid">{(data||[]).map(row=><Link className="tf-card" key={`${row.kind}:${row.id}`} to={followupHref(row.kind,row.id)}><div><span className="tf-status">{statusLabel(row.status)}</span>{notifications.some(n=>!n.read_at&&n.data?.service_id===row.id)&&<b className="tf-new">تحديث غير مقروء</b>}</div><strong data-tibyan-sensitive-preview="true">{serviceTitle(row.kind,row)}</strong><small>{row.code}</small><time>{dateLabel(row.updated_at||row.created_at)}</time><span className="tf-card-action">عرض التفاصيل والردود ←</span></Link>)}</div>
    {(data||[]).some((r,_,all)=>all.filter(x=>x.kind===r.kind).length>=limit)&&<button className="tf-button" onClick={()=>setLimit(x=>x+30)}>تحميل سجلات أقدم</button>}
  </section>;
}
export default function PatientFollowupPage() {
  const {kind,id}=useParams();
  const chatPage=Boolean(id&&['consultation','conversation','order','search'].includes(kind));
  return <div className={`tf-page ${chatPage?'tf-chat-page':''}`} dir="rtl"><TibyanHeader/><main className={`tf-page-main ${chatPage?'tf-chat-page-main':''}`}>
    {!chatPage&&<Link className="tf-back" to={kind?'/main/follow-up':'/home'}><ArrowRight size={16}/>{kind?'كل طلباتي':'الرئيسية'}</Link>}
    {kind&&id?<FollowupDetail key={`${kind}:${id}`}/>:<><div className="tf-actions"><Link className="tf-button" to="/main/facility-bookings">حجوزاتي لدى العيادات والمختبرات ←</Link></div><FollowupList/></>}
  </main></div>;
}
