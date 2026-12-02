import { useState } from "react";
import TibyanHeader from "../components/TibyanHeader";
import { getCurrentUser } from "../auth/authStore.js";
import { useAiHistory, readAiHistory, clearAiHistory } from "../lib/aiLocalHistory.js";
import "./patientData.css";
function dt(v){const d=new Date(v);return Number.isNaN(d.getTime())?"":d.toLocaleString("ar-SA",{dateStyle:"medium",timeStyle:"short"});}
export default function PatientAiPage(){
 const record=useAiHistory("tibyan");
 const [selected,setSelected]=useState("");
 const user=getCurrentUser();
 const convs=record?[{id:record.id,title:record.messages.find(m=>m.role==="user")?.content?.slice(0,80)||"محادثة تبيان",context_page:"على هذا الجهاز",created_at:record.createdAt,updated_at:record.updatedAt}]:[];
 const active=record?.id||"";
 const messages=record?record.messages.map((m,i)=>({...m,id:`${active}-${i}`,created_at:m.createdAt})):[];
 const loading=false,error=user?.id?"":"لا توجد جلسة مستخدم نشطة.";
 function load(){setSelected(readAiHistory("tibyan")?.id||"")}
 function open(id){setSelected(id)}
 return <><TibyanHeader/><main className="patient-data-page"><div className="patient-data-wrap"><section className="patient-data-head"><div><h1>سجل مساعد تبيان</h1><p>المحادثات على هذا الجهاز لمدة 24 ساعة فقط.</p></div><button className="patient-data-btn soft" onClick={()=>void load()}>تحديث</button>{convs.length > 0 && <button className="patient-data-btn soft" onClick={()=>{clearAiHistory("tibyan");setSelected("")}}>حذف المحادثة</button>}</section>{error&&<div className="patient-data-error">{error}</div>}{loading?<div className="patient-data-loading">جاري تحميل المحادثات…</div>:<div className="patient-data-grid"><section className="patient-data-section"><h2>المحادثات</h2>{!convs.length?<div className="patient-data-empty">لا توجد محادثات محفوظة بعد.</div>:<div className="patient-data-list">{convs.map(c=><button key={c.id} type="button" className={`patient-data-row patient-data-conv ${active===c.id?"patient-data-unread":""}`} onClick={()=>void open(c.id)} style={{width:"100%",textAlign:"right",font:"inherit",cursor:"pointer"}}><div className="patient-data-row-main"><strong>{c.title||"محادثة تبيان"}</strong><small>{c.context_page||"منصة تبيان"}</small></div><span className="patient-data-time">{dt(c.updated_at||c.created_at)}</span></button>)}</div>}</section><section className="patient-data-section"><h2>الرسائل</h2>{!messages.length?<div className="patient-data-empty">اختر محادثة لعرض رسائلها.</div>:<div className="patient-data-list">{messages.map(m=><div key={m.id} className={`patient-data-message ${m.role==="user"?"user":"assistant"}`}><strong>{m.role==="user"?"أنت":"تبيان"}</strong><div>{m.content}</div><small>{dt(m.created_at)}</small></div>)}</div>}</section></div>}</div></main></>}
