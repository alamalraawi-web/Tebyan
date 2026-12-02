import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TibyanHeader from '../components/TibyanHeader';
import { exercises, groups, plans } from './workoutLibrary.js';
import WorkoutIllustration from './WorkoutIllustration.js';
import './NutritionWorkoutPage.css';

function Icon({name,...props}) {
  const paths = {
    back:<><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    dumbbell:<><path d="M7 12h10M4 9v6M7 6v12M17 6v12M20 9v6M2 12h2M20 12h2"/></>,
    calendar:<><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></>,
    time:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    check:<path d="m5 12 4 4L19 6"/>,
    book:<><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h4"/></>,
    search:<><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></>,
    arrow:<path d="M19 12H5m6 6-6-6 6-6"/>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}

function ExerciseCard({exercise,sets,done,onToggle}) {
  return <article className={`tw-exercise ${done?'tw-done':''}`}>
    <WorkoutIllustration exercise={exercise}/>
    <div className="tw-exercise-body">
      <div className="tw-exercise-tags"><span>{exercise.group}</span><span>{exercise.equipment}</span></div>
      <h3>{exercise.name}</h3>
      <small className="tw-english" lang="en" dir="ltr">{exercise.en}</small>
      {sets!=null&&<div className="tw-prescription"><div><strong>{sets}</strong><span>مجموعات</span></div><div><strong>{exercise.reps}</strong><span>{exercise.timed?'مدة كل مجموعة':'تكرارات لكل مجموعة'}</span></div></div>}
      <p>{exercise.cue}</p>
      {onToggle&&<button type="button" className="tw-complete" aria-pressed={done} onClick={onToggle}><Icon name="check"/>{done?'تم الإنجاز — إلغاء التحديد':'تمرين مكتمل'}</button>}
    </div>
  </article>
}

function RestTimer() {
  const [seconds,setSeconds]=useState(60);
  const [remaining,setRemaining]=useState(60);
  const [deadline,setDeadline]=useState(null);
  useEffect(()=>{
    if(deadline===null)return undefined;
    const tick=()=>{
      const n=Math.max(0,Math.ceil((deadline-Date.now())/1000));
      setRemaining(n);
      if(n===0)setDeadline(null);
    };
    tick();const id=setInterval(tick,200);return ()=>clearInterval(id);
  },[deadline]);
  function toggle(){
    if(deadline!==null){setRemaining(Math.max(0,Math.ceil((deadline-Date.now())/1000)));setDeadline(null);}
    else {const n=remaining||seconds;setRemaining(n);setDeadline(Date.now()+n*1000);}
  }
  return <div className="tw-timer">
    <div className="tw-timer-copy"><Icon name="time"/><div><b>مؤقت الراحة</b><small>{remaining===0?'انتهى الوقت. استرح أكثر عند الحاجة.':'استرح حسب حاجتك بين المجموعات.'}</small></div></div>
    <div className="tw-timer-controls"><label className="tw-sr" htmlFor="tw-rest">مدة الراحة</label><select id="tw-rest" value={seconds} onChange={e=>{const n=Number(e.target.value);setSeconds(n);setRemaining(n);setDeadline(null);}}><option value={60}>60 ثانية</option><option value={90}>90 ثانية</option><option value={120}>120 ثانية</option></select><strong dir="ltr" role="timer">{String(Math.floor(remaining/60)).padStart(2,'0')}:{String(remaining%60).padStart(2,'0')}</strong><button type="button" onClick={toggle}>{deadline!==null?'إيقاف مؤقت':'ابدأ'}</button><button type="button" className="tw-quiet" onClick={()=>{setDeadline(null);setRemaining(seconds);}}>إعادة</button></div>
  </div>
}

export default function NutritionWorkoutPage(){
  const navigate=useNavigate();
  const [tab,setTab]=useState('plans');
  const [planId,setPlanId]=useState('home');
  const [dayIndex,setDayIndex]=useState(0);
  const [completed,setCompleted]=useState({});
  const [group,setGroup]=useState('الكل');
  const [query,setQuery]=useState('');
  const plan=plans.find(p=>p.id===planId)||plans[0];
  const day=plan.days[dayIndex]||plan.days[0];
  const dayKey=`${plan.id}:${dayIndex}`;
  const done=completed[dayKey]||[];
  const count=day.items.filter(x=>done.includes(x.id)).length;
  const matches=Object.entries(exercises).filter(([,e])=>(group==='الكل'||e.group===group)&&`${e.name} ${e.en} ${e.group} ${e.equipment}`.toLowerCase().includes(query.trim().toLowerCase()));
  const scheduleRef=useRef(null);
  useEffect(()=>{window.scrollTo(0,0);},[]);
  function selectPlan(id){setPlanId(id);setDayIndex(0);scheduleRef.current?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});}
  function toggleExercise(id){setCompleted(old=>{const current=old[dayKey]||[];return {...old,[dayKey]:current.includes(id)?current.filter(x=>x!==id):[...current,id]};});}
  return <><TibyanHeader/><main className="tw-page" dir="rtl"><div className="tw-shell">
    <button className="tw-back" type="button" onClick={()=>navigate('/main/scans')}><Icon name="back"/>العودة إلى التغذية</button>
    <header className="tw-hero">
      <div className="tw-hero-copy"><span className="tw-kicker"><Icon name="dumbbell"/> التغذية واللياقة</span><h1>قوّتك تبدأ بخطوة.</h1><p>خطط تدريب لبناء العضلات، وتمارين مصورة تتدرّج معها من البداية إلى مستوى أعلى.</p><div className="tw-hero-stats"><span><b>3</b> خطط أسبوعية</span><span><b>12</b> تمرينًا مصورًا</span><span><b>2</b> مستويات</span></div></div>
      <div className="tw-hero-art"><WorkoutIllustration exercise={exercises.shoulder} compact/></div>
    </header>
    <div className="tw-tabs" role="group" aria-label="أقسام التمارين"><button type="button" aria-pressed={tab==='plans'} onClick={()=>setTab('plans')}><Icon name="calendar"/> خطط التدريب</button><button type="button" aria-pressed={tab==='library'} onClick={()=>setTab('library')}><Icon name="book"/> مكتبة التمارين</button></div>
    {tab==='plans'?<>
      <section aria-labelledby="tw-plans-title"><div className="tw-section-head"><div><small>اختر البداية المناسبة</small><h2 id="tw-plans-title">خطط بناء العضلات</h2></div><span>خطط عامة للبالغين الأصحاء</span></div>
      <div className="tw-plan-grid">{plans.map(p=><article className={`tw-plan ${p.id===plan.id?'tw-selected':''}`} key={p.id}><WorkoutIllustration exercise={exercises[p.art]} compact/><div className="tw-plan-body"><div className="tw-plan-label"><span>{p.level}</span><span>{p.id===plan.id?'محدد الآن':p.place}</span></div><h3>{p.name}</h3><p>{p.desc}</p><div className="tw-plan-meta"><span><Icon name="calendar"/>{p.days.length} أيام / أسبوع</span><span><Icon name="time"/>{p.time}</span></div><button type="button" className="tw-plan-action" aria-pressed={p.id===plan.id} onClick={()=>selectPlan(p.id)}>{p.id===plan.id?'عرض الخطة المختارة':'اختر الخطة'}<Icon name={p.id===plan.id?'check':'arrow'}/></button></div></article>)}</div></section>
      <section className="tw-schedule" ref={scheduleRef} aria-labelledby="tw-schedule-title"><div className="tw-section-head"><div><small>خطة {plan.name}</small><h2 id="tw-schedule-title">جدول التدريب الأسبوعي</h2></div><span>{plan.place}</span></div><div className="tw-days" role="group" aria-label="أيام التدريب">{plan.days.map((d,i)=><button type="button" key={d.label} aria-pressed={dayIndex===i} onClick={()=>setDayIndex(i)}><b>{d.label}</b><span>{d.title}</span></button>)}</div><p className="tw-rest-days">{plan.rest}</p>
        <div className="tw-progress"><div><h3>{day.label} · {day.title}</h3><p>أنجزت {count} من {day.items.length} تمارين{count===day.items.length?' — أحسنت!':''}</p></div><button type="button" className="tw-quiet" onClick={()=>setCompleted(old=>({...old,[dayKey]:[]}))} disabled={count===0}>إعادة ضبط اليوم</button><div className="tw-progress-track" role="progressbar" aria-label="إنجاز التمارين" aria-valuenow={count} aria-valuemax={day.items.length} aria-valuemin={0}><span style={{width:`${count/day.items.length*100}%`}}/></div></div>
        <RestTimer key={dayKey}/>
        <div className="tw-exercise-grid">{day.items.map(({id,sets})=><ExerciseCard key={`${dayKey}:${id}`} exercise={exercises[id]} sets={sets} done={done.includes(id)} onToggle={()=>toggleExercise(id)}/>)}</div>
      </section>
    </>:<section aria-labelledby="tw-library-title"><div className="tw-section-head"><div><small>تعلّم الحركة خطوة بخطوة</small><h2 id="tw-library-title">مكتبة التمارين</h2></div><span>{matches.length} تمرين</span></div><div className="tw-search"><Icon name="search"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث باسم التمرين أو العضلة…" aria-label="البحث في التمارين"/></div><div className="tw-filters" role="group" aria-label="تصفية حسب العضلة">{groups.map(g=><button key={g} type="button" aria-pressed={group===g} onClick={()=>setGroup(g)}>{g}</button>)}</div><div className="tw-exercise-grid">{matches.map(([id,e])=><ExerciseCard key={id} exercise={e}/>)}</div>{matches.length===0&&<div className="tw-empty">لا توجد تمارين مطابقة. <button type="button" onClick={()=>{setGroup('الكل');setQuery('');}}>عرض جميع التمارين</button></div>}</section>}
    <aside className="tw-note"><b>تدرّج بأمان</b><p>الخطط أمثلة تعليمية عامة للبالغين الأصحاء وليست علاجًا أو برنامجًا شخصيًا. ابدأ بإحماء خفيف، استخدم مقاومة مناسبة، وتوقف عند الألم أو الدوار أو ضيق النفس غير المعتاد. استشر مختصًا قبل التدريب إذا كانت لديك إصابة أو حالة صحية. الرسومات تخطيطية وليست مرجعًا تشريحيًا دقيقًا.</p><small>لا نرسل بيانات التدريب إلى أي خادم. علامات الإنجاز ومؤقت الراحة مؤقتان داخل الصفحة ويُعاد ضبطهما عند تحديثها أو مغادرتها.</small></aside>
  </div></main></>
}
