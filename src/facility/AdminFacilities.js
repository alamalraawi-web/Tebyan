import { useEffect, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { Building2, FlaskConical, Search, RefreshCw, FileCheck, ShieldCheck, CalendarDays, ClipboardList, ChevronLeft } from 'lucide-react';
import { rpc, rows, errorText, viewFacilityDocument, kindName, money } from './facilityApi.js';
import { FacilityPanel, FacilityStatus, FacilityEmpty, FacilityNotice } from './FacilityWorkspace.js';
import './facility.css';
import './adminFacilities.css';

function ReviewCard({row,onReview,busy}){
 const [note,setNote]=useState(row.review_note||'');const [verified,setVerified]=useState(false);const [docUrl,setDocUrl]=useState('');const [error,setError]=useState('');const [opening,setOpening]=useState(false);const Icon=row.kind==='lab'?FlaskConical:Building2;
 return <article className="tfac-admin-card"><div className="tfac-booking-top"><span className="tfac-facility-symbol"><Icon size={25}/></span><div className="tfac-grow"><small>{kindName(row.kind)}</small><h3>{row.name}</h3><p>{[row.city,row.address].filter(Boolean).join('، ')}</p></div><FacilityStatus value={row.approval_status}/></div><div className="tfac-admin-details"><span><small>رقم الترخيص</small><strong>{row.license_number}</strong></span><span><small>هاتف المنشأة</small><strong>{row.phone||'غير محدد'}</strong></span><span><small>تاريخ التسجيل</small><strong>{new Date(row.created_at).toLocaleDateString('ar')}</strong></span></div><p className="tfac-muted">{row.description||'لا توجد نبذة إضافية.'}</p><FacilityNotice error={error}/><div className="tfac-document"><FileCheck size={22}/><div className="tfac-grow"><strong>{row.document_path?'مستند ترخيص مرفق':'لم يرفق مستند الترخيص'}</strong></div>{row.document_path&&<button className="tfac-btn secondary" disabled={opening} onClick={async()=>{setOpening(true);setError('');try{setDocUrl(await viewFacilityDocument(row.document_path));}catch(e){setError(errorText(e));}finally{setOpening(false);}}}>عرض المستند</button>}</div>{docUrl&&<a className="tfac-link" target="_blank" rel="noreferrer" href={docUrl}>فتح مستند الترخيص (رابط مؤقت) ↗</a>}<label className="tfac-admin-note">ملاحظة المراجعة<textarea value={note} maxLength={1000} onChange={e=>setNote(e.target.value)} rows={2} placeholder="سبب الرفض أو الإيقاف أو ملاحظات الاعتماد"/></label>{row.approval_status!=='approved'&&<label className="tfac-consent"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> تحققت من الترخيص ومعلومات المنشأة.</label>}<div className="tfac-actions">{row.approval_status!=='approved'&&<button className="tfac-btn" disabled={busy||!verified||!row.document_path} onClick={()=>onReview(row.id,'approved',note,row.updated_at)}><ShieldCheck size={17}/> اعتماد المنشأة</button>}{row.approval_status!=='rejected'&&<button className="tfac-btn secondary" disabled={busy||note.trim().length<3} onClick={()=>onReview(row.id,'rejected',note,row.updated_at)}>إرجاع للمراجعة</button>}{row.approval_status!=='suspended'&&<button className="tfac-btn secondary" disabled={busy||note.trim().length<3} onClick={()=>onReview(row.id,'suspended',note,row.updated_at)}>إيقاف الظهور</button>}</div></article>;
}

const number = n => Number(n).toLocaleString('ar');
const TYPES = [{value:'all',label:'جميع المنشآت',Icon:Building2},{value:'clinic',label:'العيادات',Icon:Building2},{value:'lab',label:'المختبرات',Icon:FlaskConical}];
const TABS = [{value:'review',label:'المنشآت والاعتماد',Icon:ShieldCheck},{value:'services',label:'الخدمات والأسعار',Icon:ClipboardList},{value:'bookings',label:'متابعة الحجوزات',Icon:CalendarDays}];
const APPROVAL = {pending:'قيد المراجعة',approved:'معتمدة',rejected:'تحتاج مراجعة',suspended:'موقوفة'};
const BOOKINGS = {pending:'بانتظار التأكيد',confirmed:'مؤكدة',completed:'مكتملة',declined:'مرفوضة',cancelled:'ملغاة'};
const BOOKING_KEYS=Object.keys(BOOKINGS);
const matches = (query,...values) => values.join(' ').toLocaleLowerCase('ar').includes(query.trim().toLocaleLowerCase('ar'));
const count = (list,status) => list.filter(f=>f.approval_status===status).length;

// The central dashboard links here, rather than creating another admin shell.
export function AdminFacilitiesOverview({data}) {
  const complete = data.sourceMeta?.tibyan_facilities?.complete === true;
  const list = data.tibyan_facilities || [];
  return <section className="admin-panel tfa-overview" dir="rtl">
    <header className="admin-panel-head"><div className="admin-panel-title"><span><Building2/></span><div><h2>إدارة المنشآت الصحية</h2><p>العيادات والمختبرات المسجلة عبر تبيان</p></div></div></header>
    <div className="tfa-overview-grid">
      {TYPES.filter(t=>t.value!=='all').map(({value,label,Icon})=>{
        const group=list.filter(f=>f.kind===value);
        return <Link key={value} to={`/admin/facilities?kind=${value}`} className="tfa-overview-link">
          <span className="tfa-overview-icon"><Icon/></span><div><strong>{label}</strong><small>{complete?`${number(count(group,'approved'))} معتمدة · ${number(count(group,'pending'))} بانتظار المراجعة`:'البيانات غير مكتملة، افتح القسم للتحقق'}</small></div><b>{complete?number(group.length):'—'}</b><ChevronLeft size={19}/>
        </Link>;
      })}
    </div>
  </section>;
}

function Metric({label,value,Icon}) {
  return <article><span className="tfac-icon"><Icon/></span><small>{label}</small><strong>{value==null?'—':number(value)}</strong></article>;
}
function FacilityFilter({facilities,value,onChange}) {
  return <select value={value} aria-label="تصفية حسب المنشأة" onChange={e=>onChange(e.target.value)}><option value="all">جميع المنشآت</option>{facilities.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>;
}
function ServiceList({services,facilities}) {
  const byId=new Map(facilities.map(f=>[f.id,f]));
  if(!services.length)return <FacilityEmpty title="لا توجد خدمات مطابقة" text="تظهر الخدمات بعد إضافتها من حساب المنشأة." Icon={ClipboardList}/>;
  return <div className="tfa-list">{services.map(s=>{
    const f=byId.get(s.facility_id);
    return <article className="tfa-data-row" key={s.id}><span className="tfac-icon"><ClipboardList/></span><div className="tfac-grow"><h3>{s.name}</h3><p>{f?.name} · {kindName(f?.kind)}</p><small>{number(s.duration_minutes)} دقيقة{s.result_eta_hours!=null?` · النتيجة خلال ${number(s.result_eta_hours)} ساعة`:''}{s.home_available?' · زيارة منزلية':''}</small></div><div className="tfa-price"><strong>{money(s.price,s.currency)}</strong><span className={`tfac-status ${s.is_available?'tfac-status-approved':'tfac-status-suspended'}`}>{s.is_available?'متاحة':'غير متاحة'}</span></div></article>;
  })}</div>;
}
function BookingSummary({facilities,summary}) {
  const byId=new Map(summary.map(r=>[r.facility_id,r]));
  const totals=BOOKING_KEYS.reduce((a,k)=>({...a,[k]:facilities.reduce((n,f)=>n+Number(byId.get(f.id)?.[k]||0),0)}),{});
  const total=Object.values(totals).reduce((a,b)=>a+b,0);
  return <><div className="tfa-booking-total"><div><small>إجمالي الطلبات المسجلة</small><strong>{number(total)}</strong></div><div className="tfa-booking-states">{BOOKING_KEYS.map(k=><span key={k}><FacilityStatus value={k}/><b>{number(totals[k])}</b></span>)}</div></div>
  {!facilities.length?<FacilityEmpty title="لا توجد منشآت مطابقة" text="تظهر إحصائيات الحجوزات هنا عند تسجيل المنشآت." Icon={CalendarDays}/>:<div className="tfa-list">{facilities.map(f=>{
    const r=byId.get(f.id)||{};const total=BOOKING_KEYS.reduce((n,k)=>n+Number(r[k]||0),0);const Icon=f.kind==='lab'?FlaskConical:Building2;
    return <article className="tfa-booking-row" key={f.id}><div className="tfa-data-row"><span className="tfac-icon"><Icon/></span><div className="tfac-grow"><h3>{f.name}</h3><p>{kindName(f.kind)} · {f.city||'مدينة غير محددة'}</p></div><div className="tfa-price"><strong>{number(total)}</strong><small>حجز</small></div></div><div className="tfa-booking-breakdown">{BOOKING_KEYS.map(k=><div key={k}><small>{BOOKINGS[k]}</small><b>{number(r[k]||0)}</b></div>)}</div></article>;
  })}</div>}</>;
}

export default function AdminFacilities() {
  const [params,setParams]=useSearchParams();
  const {snapshot,refresh}=useOutletContext()||{};
  const kind=TYPES.some(t=>t.value===params.get('kind'))?params.get('kind'):'all';
  const tab=TABS.some(t=>t.value===params.get('tab'))?params.get('tab'):'review';
  const [facilities,setFacilities]=useState(null);
  const [services,setServices]=useState(null);
  const [summary,setSummary]=useState(null);
  const [errors,setErrors]=useState({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [actionError,setActionError]=useState('');
  const [message,setMessage]=useState('');
  const [revision,setRevision]=useState(0);
  const [status,setStatus]=useState('all');
  const [facility,setFacility]=useState('all');
  const [query,setQuery]=useState('');
  function changeFilter(key,value){
    const next=new URLSearchParams(params);next.set(key,value);setParams(next,{replace:true});
    setFacility('all');setStatus('all');setQuery('');
  }
  useEffect(()=>{setFacility('all');setStatus('all');setQuery('');},[kind,tab]);
  useEffect(()=>{
    let active=true;
    setLoading(true);setErrors({});
    (async()=>{
      try {
        if(!(await rpc('tibyan_facility_is_admin')))throw new Error('ADMIN_REQUIRED');
        const results=await Promise.allSettled([rows('tibyan_facilities'),rows('tibyan_facility_services'),rpc('tibyan_facility_admin_booking_summary')]);
        if(!active)return;
        const fail={};
        [['facilities',setFacilities],['services',setServices],['bookings',setSummary]].forEach(([key,setter],i)=>{
          const result=results[i];
          if(result.status==='fulfilled'&&Array.isArray(result.value))setter(result.value);
          else {setter(null);fail[key]=errorText(result.status==='rejected'?result.reason:new Error('لم يرجع الخادم قائمة صالحة.'));}
        });
        setErrors(fail);
      } catch(e){if(active){setFacilities(null);setServices(null);setSummary(null);setErrors({facilities:errorText(e)});}}
      finally{if(active)setLoading(false);}
    })();
    return()=>{active=false;};
  },[revision,snapshot?.refreshedAt]);
  async function review(id,value,note,updatedAt){
    if(busy||!window.confirm('تأكيد تغيير حالة اعتماد المنشأة؟'))return;
    setBusy(true);setActionError('');setMessage('');
    try {
      const f=await rpc('tibyan_facility_admin_review',{p_id:id,p_status:value,p_note:note,p_expected_updated_at:updatedAt});
      setFacilities(old=>old?.map(x=>x.id===id?f:x)||null);setMessage('تم تحديث حالة المنشأة بنجاح.');
      if(refresh)void refresh();else setRevision(r=>r+1);
    }catch(e){setActionError(errorText(e));}finally{setBusy(false);}
  }
  const group=(facilities||[]).filter(f=>kind==='all'||f.kind===kind);
  const scoped=group.filter(f=>facility==='all'||f.id===facility);
  const filtered=scoped.filter(f=>(status==='all'||f.approval_status===status)&&matches(query,f.name,f.city,f.license_number));
  const ids=new Set(scoped.map(f=>f.id));
  const serviceRows=(services||[]).filter(s=>ids.has(s.facility_id)&&matches(query,s.name,group.find(f=>f.id===s.facility_id)?.name||''));
  const bookingFacilities=scoped.filter(f=>matches(query,f.name,f.city));
  const tabError=errors.facilities||(tab==='services'?errors.services:tab==='bookings'?errors.bookings:'');
  const dataReady=facilities!==null&&(tab==='review'||(tab==='services'?services!==null:summary!==null));
  return <div className="tfac-page tfac-admin tfa-central" dir="rtl">
    <section className="tfa-intro"><div><small>مركز إدارة تبيان · مقدمو الخدمات الصحية</small><h2>العيادات والمختبرات</h2><p>إدارة المنشآت واعتمادها ومتابعة خدماتها وحجوزاتها من لوحة الإدارة نفسها.</p></div><span className="tfa-intro-icon"><Building2 size={42}/></span></section>
    <div className="tfa-kinds" role="group" aria-label="نوع المنشأة">{TYPES.map(({value,label,Icon})=><button type="button" key={value} aria-pressed={kind===value} className={kind===value?'active':''} onClick={()=>changeFilter('kind',value)}><Icon size={20}/><span>{label}</span><b>{facilities===null?'—':number(facilities.filter(f=>value==='all'||f.kind===value).length)}</b></button>)}</div>
    <div className="tfac-metrics"><Metric label="إجمالي المنشآت" value={facilities===null?null:group.length} Icon={Building2}/><Metric label="بانتظار الاعتماد" value={facilities===null?null:count(group,'pending')} Icon={FileCheck}/><Metric label="منشآت معتمدة" value={facilities===null?null:count(group,'approved')} Icon={ShieldCheck}/><Metric label="تحتاج مراجعة أو موقوفة" value={facilities===null?null:count(group,'rejected')+count(group,'suspended')} Icon={ClipboardList}/></div>
    <FacilityNotice error={actionError} message={message}/>
    <div className="tfa-tabs" role="group" aria-label="أقسام إدارة المنشآت">{TABS.map(({value,label,Icon})=><button type="button" key={value} aria-pressed={tab===value} className={tab===value?'active':''} onClick={()=>changeFilter('tab',value)}><Icon size={18}/>{label}</button>)}</div>
    <FacilityPanel title={TABS.find(t=>t.value===tab).label} subtitle={tab==='review'?'راجع التراخيص واعتمد المنشآت أو أوقف ظهورها.':tab==='services'?'عرض الخدمات والأسعار المسجلة من المنشآت.':'ملخص إجمالي للحجوزات، دون أسماء المرضى أو أرقامهم.'} action={<button type="button" className="tfac-btn secondary" disabled={loading||busy} onClick={()=>setRevision(r=>r+1)}><RefreshCw size={17}/> تحديث</button>}>
      <div className="tfac-directory-filters"><label className="tfac-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={tab==='services'?'ابحث عن خدمة أو منشأة':'ابحث باسم المنشأة'} aria-label="البحث"/></label><FacilityFilter facilities={group} value={facility} onChange={setFacility}/>{tab==='review'&&<select value={status} onChange={e=>setStatus(e.target.value)} aria-label="حالة الاعتماد"><option value="all">كل الحالات</option>{Object.entries(APPROVAL).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>}</div>
      {loading&&!dataReady?<p role="status" className="tfa-loading">جارٍ تحميل البيانات…</p>:tabError?<FacilityNotice error={tabError}/>:!dataReady?<FacilityNotice error="تعذر إكمال قراءة البيانات."/>:tab==='review'?(filtered.length?<div className="tfac-admin-grid">{filtered.map(f=><ReviewCard key={`${f.id}:${f.updated_at}`} row={f} busy={busy||loading} onReview={review}/>)}</div>:<FacilityEmpty title="لا توجد منشآت مطابقة" text="تظهر هنا طلبات التسجيل الواردة." Icon={Building2}/>):tab==='services'?<ServiceList services={serviceRows} facilities={group}/>:<BookingSummary facilities={bookingFacilities} summary={summary}/>}
    </FacilityPanel>
  </div>;
}
