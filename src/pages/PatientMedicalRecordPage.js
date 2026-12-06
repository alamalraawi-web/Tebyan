import TibyanHeader from '../components/TibyanHeader.js';
import { supabase } from '../lib/supabaseClient.js';
import { useNotifications } from '../followup/Notifications.js';
import { useRemote } from '../followup/useRemote.js';
import { result } from '../followup/api.js';
import { FollowupList } from './PatientFollowupPage.js';
import '../followup/followup.css';
export default function PatientMedicalRecordPage(){
 const {userId}=useNotifications();
 const {data,error}=useRemote(`health:${userId}`,()=>userId?result(supabase.from('patient_profiles').select('*').eq('user_id',userId).maybeSingle()):Promise.resolve(null));
 return <div className="tf-page" dir="rtl"><TibyanHeader/><main className="tf-page-main"><section className="tf-panel"><h1>السجل الصحي</h1>{error&&<p className="tf-error" role="alert">{error}</p>}<dl className="tf-facts" data-tibyan-sensitive-preview="true">{[['فصيلة الدم','blood_type'],['الحساسية','allergies'],['الأمراض المزمنة','chronic_conditions'],['الأدوية الحالية','current_medications'],['اتصال الطوارئ','emergency_contact_phone']].map(([label,k])=><div key={k}><dt>{label}</dt><dd>{data?.[k]||'غير مسجل'}</dd></div>)}</dl></section><FollowupList initialKind="record"/></main></div>;
}
