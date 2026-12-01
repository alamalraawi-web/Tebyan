import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';
import { useNotifications } from './Notifications.js';
import { useRemote } from './useRemote.js';
import { result, scopeProviderQuery } from './api.js';
import { SERVICES, serviceTitle, statusLabel, dateLabel, friendlyError, announceRefresh } from './model.js';
import { FollowupDetail } from '../pages/PatientFollowupPage.js';
import './followup.css';

export default function ProviderWorkspace({kind,title,pharmacy=false}) {
  const {userId}=useNotifications();const navigate=useNavigate();const location=useLocation();const params=useParams();const [query,setQuery]=useSearchParams();
  const [limit,setLimit]=useState(60),[filter,setFilter]=useState('');
  const requested=params.id||query.get('request')||query.get('consultation')||query.get('appointment')||'';
  const [selected,setSelected]=useState(requested);
  useEffect(()=>{setSelected(requested);},[requested,userId]);
  const {data,loading,error,refresh}=useRemote(`provider:${userId}:${kind}:${limit}`,async()=>{
    if(!userId)return [];
    const user=getCurrentUser();let q=supabase.from(SERVICES[kind].table).select('*').order('updated_at',{ascending:false}).order('id',{ascending:false}).limit(limit);
    if(pharmacy){
      let ph=user?.pharmacyId;
      if(!ph){const staff=await result(supabase.from('pharmacy_staff').select('pharmacy_id').eq('user_id',userId).eq('is_active',true).limit(1).maybeSingle());ph=staff?.pharmacy_id;}
      if(!ph)throw new Error('لا توجد صيدلية مرتبطة بالحساب.');
      q=q.eq(kind==='search'?'selected_pharmacy_id':'pharmacy_id',ph);
      if(kind==='search')q=q.neq('status','ordered');
    }else if(kind==='nutrition')q=q.eq('specialist_user_id',userId);
    else if(kind==='consultation')q=q.or(`doctor_user_id.eq.${userId},transferred_to_doctor_id.eq.${userId}`);
    else q=q.eq('doctor_user_id',userId);
    return await result(q)||[];
  });
  const rows=(data||[]).filter(r=>!filter.trim()||[r.patient_name,r.customer_name,r.question,r.medicine_name,r[SERVICES[kind].code],r.topic].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  const item=(data||[]).find(r=>r.id===selected||r[SERVICES[kind].code]===selected)||(!selected?rows[0]:null);
  // Deep links to older records are fetched separately rather than lost behind the page limit.
  const {data:deep,error:deepError}=useRemote(`deep:${userId}:${kind}:${selected}`,async()=>{
    if(!selected||!userId)return null;
    const field=/^[0-9a-f-]{36}$/i.test(selected)?'id':SERVICES[kind].code;
    const scoped = await scopeProviderQuery(supabase.from(SERVICES[kind].table).select('id').eq(field, selected), kind);
    return await result(scoped.maybeSingle());
  });
  const selectedId=item?.id||deep?.id;
  useEffect(()=>{if(!selected && data?.[0]?.id) setSelected(data[0].id);},[selected,data]);
  const choose = r => {
    setSelected(r.id);
    if(params.id){
      const base=pharmacy ? (kind==='order'?'/pharmacy/orders/':'/pharmacy/messages/') : (location.pathname.startsWith('/doctor/messages')?'/doctor/messages/':'/doctor/consultations/');
      navigate(base+encodeURIComponent(pharmacy?r[SERVICES[kind].code]:r.id));
    } else setQuery({request:r.id});
  };
  return <div dir="rtl"><div className="tf-provider-links tf-actions">{pharmacy?<><Link to="/pharmacy/orders">طلبات الشراء</Link><Link to="/pharmacy/review-requests">مراجعة الصور والتقارير</Link><Link to="/pharmacy/consultations">الاستشارات</Link><Link to="/pharmacy/messages">المحادثات</Link></>:<><Link to="/doctor/consultations">الاستشارات</Link><Link to="/doctor/appointments">المواعيد</Link><Link to="/doctor/nutrition">طلبات التغذية</Link></>}</div>
    <header className="tf-heading"><div><h1>{title||SERVICES[kind].label}</h1><p>التحديثات والردود محفوظة في قاعدة البيانات. الإشعار يفتح السجل المرتبط به.</p></div><button className="tf-button" onClick={()=>void refresh()}><RefreshCw size={16}/>تحديث</button></header>
    {(error||deepError)&&<p className="tf-error" role="alert">{error||deepError}</p>}
    <div className="tf-workspace"><aside className="tf-panel tf-sidebar"><input className="tf-input" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="البحث في السجلات المحملة" aria-label="البحث في الطلبات"/>{loading&&<p role="status">جارٍ التحميل…</p>}{!loading&&!error&&!rows.length&&<p className="tf-empty">لا توجد طلبات مطابقة.</p>}{rows.map(r=><button className={`tf-choice ${selectedId===r.id?'active':''}`} key={r.id} onClick={()=>choose(r)}><strong>{r.patient_name||r.customer_name||serviceTitle(kind,r)}</strong><small>{r[SERVICES[kind].code]}</small><span>{statusLabel(r.status)}</span><time>{dateLabel(r.created_at)}</time></button>)}{data?.length>=limit&&<button className="tf-button" onClick={()=>setLimit(x=>x+60)}>تحميل الأقدم</button>}</aside>
      <div>{selectedId?<><FollowupDetail key={`${kind}:${selectedId}`} kind={kind} id={selectedId} provider/>{kind==='nutrition'&&<NutritionResponse id={selectedId}/>}</>:<p className="tf-panel tf-empty">{selected&&!loading?'السجل غير موجود أو ليست لديك صلاحية الوصول إليه.':'اختر طلبًا لمراجعته والرد عليه.'}</p>}</div>
    </div>
  </div>;
}
function NutritionResponse({id}) {
  const [text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
  useEffect(()=>{setText('');setError('');setSaved(false);},[id]);
  const submit=async e=>{e.preventDefault();if(busy||!text.trim())return;setBusy(true);setError('');setSaved(false);try{
    await result(supabase.from('nutrition_requests').update({response_text:text.trim(),status:'completed'}).eq('id',id).eq('specialist_user_id',getCurrentUser()?.id).select('id').single());
    setText('');setSaved(true);announceRefresh();
  }catch(err){setError(friendlyError(err));}finally{setBusy(false);}};
  return <form className="tf-panel tf-compose" onSubmit={submit}><h3>الرد على طلب التغذية</h3><p className="tf-muted">يظهر الرد للمريض في المتابعة. أي حفظ جديد يستبدل نص الرد الحالي.</p>{error&&<p className="tf-error" role="alert">{error}</p>}{saved&&<p role="status">تم حفظ الرد وإرسال إشعار للمريض.</p>}<textarea value={text} maxLength={10000} onChange={e=>setText(e.target.value)} disabled={busy} placeholder="اكتب الرد المهني هنا…"/><button className="tf-button primary" disabled={busy||!text.trim()}>{busy?'جارٍ الحفظ…':'حفظ الرد'}</button></form>;
}
