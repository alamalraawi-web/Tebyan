import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';

export const FACILITY_ROLES = ['clinic_owner','lab_owner'];
export const facilityKind = role => role === 'clinic_owner' ? 'clinic' : 'lab';
export const kindName = kind => kind === 'clinic' ? 'العيادة' : 'المختبر';
export const isFacilityRole = role => FACILITY_ROLES.includes(role);
export const statusNames = { pending:'قيد الانتظار', approved:'معتمدة', rejected:'تحتاج مراجعة', suspended:'موقوفة', confirmed:'مؤكد', completed:'مكتمل', declined:'مرفوض', cancelled:'ملغى' };
export const money = (price,currency) => `${Number(price).toLocaleString('ar',{maximumFractionDigits:2})} ${({YER:'ر.ي',SAR:'ر.س',USD:'دولار'})[currency] || currency}`;
export const adenToday = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Aden',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(x=>['year','month','day'].includes(x.type)).reduce((a,x)=>({...a,[x.type]:x.value}),{});
export function dateISO(){const {year,month,day}=adenToday();return `${year}-${month}-${day}`;}
export function errorText(error){
 const m=String(error?.message||error||'');
 const messages={SESSION_CHANGED:'تغيّرت جلسة الدخول. أعد فتح الصفحة قبل المتابعة.',REVIEW_CHANGED:'تم تعديل بيانات المنشأة أثناء المراجعة. حدّث البيانات وأعد التحقق.',DOCUMENT_REQUIRED:'يجب إرفاق مستند ترخيص صالح قبل الاعتماد.',FACILITY_NOT_ALLOWED:'لا تملك صلاحية تعديل هذه المنشأة.',PATIENT_REQUIRED:'هذه الخدمة مخصصة لحسابات المرضى.',ADMIN_REQUIRED:'تتطلب هذه العملية صلاحية الإدارة.',SERVICE_NOT_AVAILABLE:'الخدمة لم تعد متاحة. حدّث الدليل.',FACILITY_NOT_AVAILABLE:'المنشأة غير متاحة للحجز حاليًا.',PRICE_CHANGED:'تغير السعر منذ فتح الحجز. حدّث الدليل وراجع السعر.',INVALID_DATE:'اختر وقتًا مستقبليًا خلال 90 يومًا بتوقيت اليمن.',INVALID_VISIT_MODE:'تحقق من طريقة الزيارة وعنوانها.',PATIENT_PROFILE_REQUIRED:'أكمل الاسم ورقم الجوال في ملفك الشخصي.',TIME_CONFLICT:'يوجد موعد مؤكد متداخل مع هذا الوقت. لا يمكن تأكيد الطلب.',BOOKING_TRANSITION_NOT_ALLOWED:'تغيرت حالة الطلب أو لا تملك صلاحية هذه العملية.',REVIEW_NOTE_REQUIRED:'اكتب سبب الرفض أو الإيقاف.',REVIEW_NOT_AVAILABLE:'لا يمكن إعادة الطلب في حالته الحالية.',INVALID_DOCUMENT:'تعذر ربط المستند بالمنشأة.'};
 for(const key of Object.keys(messages)) if(m.includes(key))return messages[key];
 if(error?.code==='PGRST202'||error?.code==='42P01')return 'خدمة المنشآت غير متاحة حاليًا. تواصل مع إدارة تبيان للمساعدة.';
 return m || 'تعذر تنفيذ العملية. حاول مرة أخرى.';
}
async function assertFacilityActor(expectedUserId) {
 if(!expectedUserId||getCurrentUser()?.id!==expectedUserId)throw new Error('SESSION_CHANGED');
 const {data,error}=await supabase.auth.getSession();if(error)throw error;
 if(data?.session?.user?.id!==expectedUserId||getCurrentUser()?.id!==expectedUserId)throw new Error('SESSION_CHANGED');
}
export async function rpc(name,args={},expectedUserId=getCurrentUser()?.id){
 await assertFacilityActor(expectedUserId);
 const {data,error}=await supabase.rpc(name,args);if(error)throw error;
 await assertFacilityActor(expectedUserId);return data;
}
export async function rows(table,filter={}){
 const actorId=getCurrentUser()?.id;await assertFacilityActor(actorId);
 const all=[];let last=null;
 for(let page=0;page<100;page++){
  let q=supabase.from(table).select('*').order('id',{ascending:true}).limit(200);
  for(const [k,v] of Object.entries(filter)){if(v==null)throw new Error('الجلسة غير متاحة. أعد تسجيل الدخول.');q=q.eq(k,v);}
  if(last)q=q.gt('id',last);
  const {data,error}=await q;if(error)throw error;if(getCurrentUser()?.id!==actorId)throw new Error('SESSION_CHANGED');const batch=data||[];all.push(...batch);
  if(batch.length<200)return all.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
  const next=batch.at(-1)?.id;if(!next||next===last)throw new Error('تعذر إكمال القراءة. أعد التحديث.');last=next;
 }
 throw new Error('عدد السجلات يتجاوز حد القراءة. تواصل مع الإدارة.');
}
export const getMyFacility=()=>rpc('tibyan_my_facility');
export async function loadDirectory(kind){const all=[];for(let page=0;page<100;page++){const {data,error}=await supabase.rpc('tibyan_facility_directory',{p_kind:kind}).range(page*100,page*100+99);if(error)throw error;const batch=data||[];all.push(...batch);if(batch.length<100)return all;}throw new Error('الدليل كبير جدًا. يرجى تحديثه لاحقًا.');}
export const changeBooking=(id,status)=>rpc('tibyan_facility_booking_status',{p_id:id,p_status:status});
export async function uploadFacilityDocument(userId,file){
 await assertFacilityActor(userId);
 if(!file||!['application/pdf','image/jpeg','image/png'].includes(file.type)||file.size>5*1024*1024)throw new Error('اختر ملف PDF أو JPG أو PNG لا يزيد عن 5 ميغابايت.');
 const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'}[file.type];
 const path=`${userId}/${crypto.randomUUID()}.${ext}`;
 const {error}=await supabase.storage.from('tibyan-facility-documents').upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;
 await assertFacilityActor(userId);
 return rpc('tibyan_facility_set_document',{p_path:path},userId);
}
export async function viewFacilityDocument(path){
 const actorId=getCurrentUser()?.id;await assertFacilityActor(actorId);
 const {data,error}=await supabase.storage.from('tibyan-facility-documents').createSignedUrl(path,60);if(error)throw error;
 await assertFacilityActor(actorId);
 if(!data?.signedUrl||!/^https?:\/\//i.test(data.signedUrl))throw new Error('تعذر فتح المستند. أعد المحاولة.');
 return data.signedUrl;
}
