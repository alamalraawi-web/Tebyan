import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { RefreshCw, Search, MessageCircle } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';
import { useNotifications } from './Notifications.js';
import { useRemote } from './useRemote.js';
import { result, scopeProviderQuery } from './api.js';
import { SERVICES, serviceTitle, statusLabel, dateLabel, friendlyError, isFollowupAccessError, announceRefresh } from './model.js';
import { FollowupDetail } from '../pages/PatientFollowupPage.js';
import { ChatThread, ChatComposer } from '../components/chat/ChatThread.js';
import './followup.css';

export default function ProviderWorkspace({kind,title,pharmacy=false,chatMode=['consultation','conversation','order','search'].includes(kind)}) {
  const {userId,items:notifications}=useNotifications();const navigate=useNavigate();const location=useLocation();const params=useParams();const [query,setQuery]=useSearchParams();
  const [limit,setLimit]=useState(60),[filter,setFilter]=useState('');
  const requested=params.id||query.get('request')||query.get('consultation')||query.get('appointment')||'';
  const [selected,setSelected]=useState(requested);
  useEffect(()=>{setSelected(requested);},[requested,userId]);
  const {data,loading,error,refresh}=useRemote(`provider:${userId}:${kind}:${limit}`,async()=>{
    if(!userId)return [];
    const user=getCurrentUser();
    if(user?.id!==userId)throw new Error('SESSION_CHANGED');
    let q=supabase.from(SERVICES[kind].table).select('*').order('updated_at',{ascending:false}).order('id',{ascending:false}).limit(limit);
    ({query:q}=await scopeProviderQuery(q,kind,user));
    if(pharmacy&&kind==='search')q=q.neq('status','ordered');
    const records=await result(q);
    if(getCurrentUser()?.id!==userId)throw new Error('SESSION_CHANGED');
    return records||[];
  },30000,isFollowupAccessError);
  const rows=(data||[]).filter(r=>!filter.trim()||[r.patient_name,r.customer_name,r.question,r.medicine_name,r[SERVICES[kind].code],r.topic].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  const item=(data||[]).find(r=>r.id===selected||r[SERVICES[kind].code]===selected)||(!selected&&!chatMode?rows[0]:null);
  // Deep links to older records are fetched separately rather than lost behind the page limit.
  const {data:deep,error:deepError,loading:deepLoading,refresh:refreshDeep}=useRemote(`deep:${userId}:${kind}:${selected}`,async()=>{
    if(!selected||!userId||item?.id)return null;
    const field=/^[0-9a-f-]{36}$/i.test(selected)?'id':SERVICES[kind].code;
    const user=getCurrentUser();
    if(user?.id!==userId)throw new Error('SESSION_CHANGED');
    const {query:scoped} = await scopeProviderQuery(supabase.from(SERVICES[kind].table).select('id').eq(field, selected), kind,user);
    const record=await result(scoped.maybeSingle());
    if(getCurrentUser()?.id!==userId)throw new Error('SESSION_CHANGED');
    return record;
  },30000,true);
  const selectedId=item?.id||deep?.id;
  useEffect(()=>{if(!chatMode&&!selected&&data?.[0]?.id)setSelected(data[0].id);},[chatMode,selected,data]);
  const choose = row => {
    setSelected(row.id);
    if(params.id){
      const base=location.pathname.replace(/\/[^/]+\/?$/, '');
      navigate(`${base}/${encodeURIComponent(pharmacy?row[SERVICES[kind].code]:row.id)}`);
    }else{
      const next=new URLSearchParams(query);
      next.delete('consultation');next.delete('appointment');next.set('request',row.id);setQuery(next);
    }
  };
  const backToList=()=>{
    setSelected('');
    if(params.id)navigate(location.pathname.replace(/\/[^/]+\/?$/, ''));
    else{
      const next=new URLSearchParams(query);
      ['request','consultation','appointment'].forEach(name=>next.delete(name));setQuery(next,{replace:true});
    }
  };
  const refreshAll=()=>{void refresh();void refreshDeep();};
  const choices=rows.map(row=>{
    const name=row.patient_name||row.customer_name||serviceTitle(kind,row);
    const unread=notifications.some(notice=>!notice.read_at&&notice.data?.kind===kind&&notice.data?.service_id===row.id);
    if(!chatMode)return <button type="button" className={`tf-choice ${selectedId===row.id?'active':''}`} key={row.id} onClick={()=>choose(row)}><strong data-tibyan-sensitive-preview="true">{name}</strong><small>{row[SERVICES[kind].code]}</small><span>{statusLabel(row.status)}</span><time>{dateLabel(row.created_at)}</time></button>;
    return <button type="button" className={`tf-choice tf-chat-choice tf-chat-list-item ${selectedId===row.id?'active':''}`} key={row.id} onClick={()=>choose(row)} aria-current={selectedId===row.id?'true':undefined}>
      <span className="tf-chat-contact-avatar tf-chat-list-avatar" aria-hidden="true">{name.trim().slice(0,1)}</span>
      <span className="tf-chat-choice-copy tf-chat-list-copy"><strong>{name}</strong><small>{row[SERVICES[kind].code]}</small><span className="tf-chat-choice-meta tf-chat-list-meta"><span>{statusLabel(row.status)}</span><time>{dateLabel(row.updated_at||row.created_at)}</time></span></span>
      {unread&&<span className="tf-chat-unread" aria-label="تحديث غير مقروء" title="تحديث غير مقروء"/>}
    </button>;
  });
  const searchInput=<input className="tf-input" value={filter} onChange={event=>setFilter(event.target.value)} placeholder={chatMode?'ابحث عن محادثة…':'البحث في السجلات المحملة'} aria-label="البحث في الطلبات"/>;
  const sidebar=<aside className={chatMode?'tf-panel tf-sidebar tf-chat-sidebar':'tf-panel tf-sidebar'} aria-label={chatMode?'قائمة المحادثات':'قائمة الطلبات'}>
    {chatMode&&<div className="tf-chat-sidebar-heading tf-chat-sidebar-header"><div><MessageCircle size={21}/><h2>{title||SERVICES[kind].label}</h2></div><button type="button" className="tf-chat-sidebar-refresh" onClick={refreshAll} aria-label="تحديث المحادثات"><RefreshCw size={18}/></button></div>}
    {chatMode?<label className="tf-chat-search"><Search size={18}/>{searchInput}</label>:searchInput}
    {loading&&<p role="status" className="tf-muted">جارٍ التحميل…</p>}
    {error&&<p className="tf-error" role="alert">{error}</p>}
    {!loading&&!error&&!rows.length&&<p className="tf-empty">لا توجد {chatMode?'محادثات':'طلبات'} مطابقة.</p>}
    {chatMode?<div className="tf-chat-contacts tf-provider-list">{choices}</div>:choices}
    {data?.length>=limit&&<button type="button" className="tf-button" onClick={()=>setLimit(value=>value+60)}>تحميل الأقدم</button>}
  </aside>;
  const detail=selectedId?<><FollowupDetail key={`${userId}:${kind}:${selectedId}`} kind={kind} id={selectedId} provider onBack={backToList}/>{kind==='nutrition'&&<NutritionResponse key={`${userId}:${selectedId}`} id={selectedId}/>}</>:chatMode?<ChatThread threadKey={`empty:${userId}:${kind}:${selected}`} title={title||SERVICES[kind].label} subtitle={selected?'فتح المحادثة':'رسائلك ومتابعاتك'} onBack={selected?backToList:undefined} onRefresh={refreshAll} loading={Boolean(selected&&(loading||deepLoading))} error={selected?(deepError||error):''} emptyText={selected?'المحادثة غير موجودة أو لا تتوفر صلاحية لفتحها.':'اختر محادثة من القائمة لعرض الرسائل والرد عليها.'} footer={selected&&!loading&&!deepLoading?<div className="tf-chat-readonly"><button type="button" className="tf-button" onClick={refreshAll}>إعادة فتح المحادثة</button></div>:null}/>:<p className="tf-panel tf-empty">{selected&&!loading&&!deepLoading?'السجل غير موجود أو ليست لديك صلاحية الوصول إليه.':'اختر طلبًا لمراجعته والرد عليه.'}</p>;
  return <div className={`${chatMode?'tf-provider-chat':''} ${chatMode&&selected?'thread-open':''}`} dir="rtl">
    {(!chatMode||!selected)&&<><div className="tf-provider-links tf-actions">{pharmacy?<><Link to="/pharmacy/orders">طلبات الشراء</Link><Link to="/pharmacy/review-requests">مراجعة الصور والتقارير</Link><Link to="/pharmacy/consultations">الاستشارات</Link><Link to="/pharmacy/messages">المحادثات</Link></>:<><Link to="/doctor/consultations">الاستشارات</Link><Link to="/doctor/appointments">المواعيد</Link><Link to="/doctor/nutrition">طلبات التغذية</Link></>}</div>
      {!chatMode&&<header className="tf-heading"><div><h1>{title||SERVICES[kind].label}</h1><p>راجع الطلبات وتفاصيلها وتابع الردود من مكان واحد.</p></div><button className="tf-button" onClick={refreshAll}><RefreshCw size={16}/>تحديث</button></header>}
    </>}
    {!chatMode&&(error||deepError)&&<p className="tf-error" role="alert">{error||deepError}</p>}
    <div className={chatMode?`tf-workspace tf-chat-workspace ${selected?'thread-open':''}`:'tf-workspace'}>{sidebar}<div className={chatMode?'tf-chat-stage':''}>{detail}</div></div>
  </div>;
}

function NutritionResponse({id}) {
  const {userId}=useNotifications();
  const scopeKey=`nutrition:${userId}:${id}`;
  const activeScope=useRef(scopeKey),busyRef=useRef(false);activeScope.current=scopeKey;
  const [text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
  useEffect(()=>{activeScope.current=scopeKey;setText('');setError('');setSaved(false);busyRef.current=false;setBusy(false);return()=>{if(activeScope.current===scopeKey)activeScope.current='';};},[scopeKey]);
  const submit=async event=>{
    event.preventDefault();if(busyRef.current||!text.trim()||getCurrentUser()?.id!==userId)return;
    const requestScope=scopeKey,actorId=userId;
    const current=()=>activeScope.current===requestScope&&getCurrentUser()?.id===actorId;
    busyRef.current=true;setBusy(true);setError('');setSaved(false);
    try{
      await result(supabase.from('nutrition_requests').update({response_text:text.trim(),status:'completed'}).eq('id',id).eq('specialist_user_id',actorId).select('id').single());
      if(!current())return;
      setText('');setSaved(true);announceRefresh();
    }catch(failure){if(current())setError(friendlyError(failure));}
    finally{if(current()){busyRef.current=false;setBusy(false);}}
  };
  return <section className="tf-panel tf-nutrition-response"><h3>الرد على طلب التغذية</h3><p className="tf-muted">يظهر الرد للمريض في المتابعة. أي حفظ جديد يستبدل نص الرد الحالي.</p>{saved&&<p role="status">تم حفظ الرد.</p>}<ChatComposer scopeKey={scopeKey} value={text} onChange={setText} onSubmit={submit} sending={busy} error={error} allowAttachments={false} allowVoice={false} maxLength={10000}/></section>;
}
