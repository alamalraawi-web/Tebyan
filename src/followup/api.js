import { supabase } from '../lib/supabaseClient.js';
import { getCurrentUser } from '../auth/authStore.js';
import { SERVICES, isUuid, announceRefresh } from './model.js';

export function currentUser() {
  const user = getCurrentUser();
  if (!user?.id) throw new Error('NO_SESSION');
  return user;
}
export async function result(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}
export async function allRows(makeQuery) {
  const rows = [];
  for (let start = 0; ; start += 400) {
    const page = await result(makeQuery().range(start, start + 399));
    rows.push(...(page || []));
    if (!page || page.length < 400) return rows;
  }
}
export async function listFollowups(kinds, limit = 30) {
  const uid = currentUser().id;
  const batches = await Promise.all(kinds.map(async kind => {
    const service = SERVICES[kind]; if (!service) return [];
    const rows = await result(supabase.from(service.table).select('*').eq(service.owner,uid)
      .order('updated_at',{ ascending:false }).order('id',{ ascending:false }).limit(limit));
    return (rows || []).map(row => ({ ...row, kind, code: row[service.code] }));
  }));
  return batches.flat().sort((a,b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
}
// A provider must belong to the assigned doctor or pharmacy. Client-side
// filters complement, but never replace, Supabase RLS policies.
export async function scopeProviderQuery(query, kind, user = currentUser()) {
  // PostgREST query builders are thenables. Returning one directly from an
  // async function executes it before the caller can append maybeSingle/select.
  const wrap = scoped => {
    if (getCurrentUser()?.id !== user.id) throw new Error('SESSION_CHANGED');
    return { query: scoped };
  };
  if (user.role === 'doctor') {
    if (kind === 'nutrition') return wrap(query.eq('specialist_user_id', user.id));
    if (kind === 'consultation') return wrap(query.or(`doctor_user_id.eq.${user.id},transferred_to_doctor_id.eq.${user.id}`));
    if (kind === 'appointment') return wrap(query.eq('doctor_user_id', user.id));
    throw new Error('غير مصرح لهذا الحساب بمتابعة هذا النوع من الطلبات.');
  }
  if (user.role === 'pharmacist') {
    if (!['order', 'consultation', 'search', 'conversation'].includes(kind)) throw new Error('غير مصرح بهذا النوع من الطلبات.');
    let pharmacyId = user.pharmacyId;
    if (!pharmacyId) {
      const staff = await result(supabase.from('pharmacy_staff').select('pharmacy_id')
        .eq('user_id', user.id).eq('is_active', true).limit(1).maybeSingle());
      pharmacyId = staff?.pharmacy_id;
    }
    if (!pharmacyId) throw new Error('لا توجد صيدلية مرتبطة بهذا الحساب.');
    return wrap(query.eq(kind === 'search' ? 'selected_pharmacy_id' : 'pharmacy_id', pharmacyId));
  }
  throw new Error('ليس لديك صلاحية عرض طلبات مقدمي الخدمة.');
}
export async function followupDetail(kind, id, provider = false) {
  const actor = currentUser(), uid = actor.id, service = SERVICES[kind];
  if (!service || !isUuid(id)) throw new Error('رابط المتابعة غير صحيح.');
  let query = supabase.from(service.table).select('*').eq('id',id);
  if (provider) ({query} = await scopeProviderQuery(query, kind, actor));
  else query = query.eq(service.owner,uid);
  await requireMessageSession(uid);
  const row = await result(query.maybeSingle());
  if (!row) throw Object.assign(new Error('السجل غير موجود، أو لا تملك صلاحية الاطلاع عليه.'),{code:'FOLLOWUP_NOT_ALLOWED'});
  const data = { row, kind, id, cutoff:null, activity: [], messages: [], items: [], attachments: [], relations: [], notes: [], contextWarnings: [] };
  const tasks = [];
  // A missing directory entry or ancillary timeline must not hide an authorized
  // message thread. The record and actual message reads remain mandatory.
  const optional = (label, work) => tasks.push(Promise.resolve(work).catch(() => { data.contextWarnings.push(label); }));
  const load = (name,q,label) => optional(label, result(q).then(value => { data[name] = value || []; }));
  optional('تأكيد وقت القراءة', result(supabase.rpc('tibyan_server_time')).then(value=>{data.cutoff=value;}));
  optional('سجل المتابعة',allRows(()=>supabase.from('service_activity').select('*').eq('kind',kind).eq('service_id',id).order('created_at',{ascending:true}).order('id',{ascending:true})).then(rows=>{data.activity=rows;}));
  if (kind === 'order') {
    load('items',supabase.from('pharmacy_order_items').select('*').eq('order_id',id),'أصناف الطلب');
    load('timeline',supabase.from('pharmacy_order_timeline').select('*').eq('order_id',id).order('created_at',{ascending:true}),'تسلسل الطلب');
    load('prescriptions',supabase.from('prescriptions').select('*').eq('order_id',id).order('created_at',{ascending:true}),'الوصفات المرفقة');
    tasks.push(result(supabase.from('pharmacy_conversations').select('id').eq('order_id',id)).then(async conversations=>{
      const ids=(conversations||[]).map(c=>c.id);
      if(ids.length)data.messages=await allRows(()=>supabase.from('pharmacy_messages').select('*').in('conversation_id',ids).order('created_at',{ascending:true}).order('id',{ascending:true}));
    }));
  }
  if (kind === 'consultation') {
    tasks.push(allRows(()=>supabase.from('consultation_messages').select('*').eq('consultation_id',id).order('created_at',{ascending:true}).order('id',{ascending:true})).then(rows=>{data.messages=rows;}));
    load('notes',supabase.from('consultation_notes').select('*').eq('consultation_id',id).eq('visible_to_patient',true).order('created_at',{ascending:true}),'الملاحظات المشتركة');
  }
  if (kind === 'conversation') tasks.push(allRows(()=>supabase.from('pharmacy_messages').select('*').eq('conversation_id',id).order('created_at',{ascending:true}).order('id',{ascending:true})).then(rows=>{data.messages=rows;}));
  if (kind === 'appointment') load('relations',supabase.from('consultations').select('id,topic,status').eq('appointment_id',id),'الاستشارة المرتبطة');
  const phId = row.pharmacy_id || row.selected_pharmacy_id;
  if (phId) optional('اسم الصيدلية',result(supabase.from('pharmacy_directory').select('pharmacy_id,name').eq('pharmacy_id',phId).maybeSingle()).then(v=>{data.providerName=v?.name||'الصيدلية';}));
  const docId = row.transferred_to_doctor_id || row.doctor_user_id || row.specialist_user_id;
  if (docId) optional('اسم الطبيب',result(supabase.from('doctor_directory').select('doctor_id,full_name').eq('doctor_id',docId).maybeSingle()).then(v=>{data.providerName=v?.full_name||'الطبيب';}));
  await Promise.all(tasks);
  await requireMessageSession(uid);
  const addFile = (bucket,path,name) => { if (path && !data.attachments.some(a=>a.path===path && a.bucket===bucket)) data.attachments.push({bucket,path,name:name||'مرفق'}); };
  if (kind==='search' || kind==='order') {
    const source = kind==='order' ? (row.metadata||{}) : row;
    addFile(source.attachment_bucket || row.metadata?.attachment_bucket || 'request-attachments',source.medicine_image_path,'صورة الدواء');
    addFile(source.attachment_bucket || row.metadata?.attachment_bucket || 'request-attachments',source.report_file_path,source.report_name || row.metadata?.report_name || 'التقرير المرفق');
  }
  if (kind==='prescription') addFile('prescriptions',row.file_path,row.original_name);
  (data.prescriptions||[]).forEach(rx=>addFile('prescriptions',rx.file_path,rx.original_name));
  data.notes.forEach(note=>data.messages.push({id:note.id,body:note.note,created_at:note.created_at,sender_user_id:note.author_user_id,sender_role:'provider',note:true}));
  if (kind==='search') {
    const replies = row.result?.replies;
    if (Array.isArray(replies)) data.messages.push(...replies);
    else if (row.result?.response_text || row.result?.reply || row.result?.response) data.messages.push({id:`legacy-${id}`,body:row.result.response_text || row.result.reply || row.result.response,created_at:row.result.responded_at||row.updated_at,sender_role:'pharmacist'});
  }
  if (kind==='nutrition' && row.response_text) data.messages.push({id:`nutrition-${id}`,body:row.response_text,created_at:row.updated_at,sender_user_id:row.specialist_user_id,sender_role:'doctor'});
  data.messages.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  return data;
}
export async function markFollowupRead(kind,id,cutoff,visible={},expectedUserId=currentUser().id) {
  await requireMessageSession(expectedUserId);
  await result(supabase.rpc('tibyan_mark_followup_read',{
    p_kind:kind,p_id:id,p_before:cutoff,
    p_message_ids:(visible.messages||[]).map(m=>m.id).filter(isUuid),
    p_activity_ids:(visible.activity||[]).map(a=>a.id).filter(isUuid),
    p_notice_ids:(visible.noticeIds||[]).filter(isUuid),
  }));
  await requireMessageSession(expectedUserId);
  window.dispatchEvent(new Event('tibyan:notifications-refresh'));
}
async function requireMessageSession(userId) {
  const changed=()=>Object.assign(new Error('تغيّرت جلسة الدخول. أعد فتح المحادثة قبل المتابعة.'),{code:'SESSION_CHANGED'});
  if(!userId||getCurrentUser()?.id!==userId)throw changed();
  const {data,error}=await supabase.auth.getSession();
  if(error)throw error;
  if(getCurrentUser()?.id!==userId||data?.session?.user?.id!==userId)throw changed();
}
export async function updateFollowupStatus(kind,id,status,provider,actor=currentUser()) {
  if (!SERVICES[kind] || !isUuid(id)) throw new Error('رابط المتابعة غير صحيح.');
  let query=supabase.from(SERVICES[kind].table).update({status}).eq('id',id);
  if(provider)({query}=await scopeProviderQuery(query,kind,actor));
  else query=query.eq(SERVICES[kind].owner,actor.id);
  await requireMessageSession(actor.id);
  const saved=await result(query.select('id').single());
  await requireMessageSession(actor.id);
  if(saved?.id!==id)throw new Error('تعذر تأكيد تحديث حالة الطلب. حدّث المحادثة وأعد المحاولة.');
  return saved;
}
export async function sendFollowup(kind,id,messageId,body,file=null,expectedUserId=null) {
  const actorId=expectedUserId||currentUser().id;
  let rpc = kind==='search' ? 'tibyan_reply_review_request' : 'tibyan_send_message';
  let args = kind==='search' ? {p_id:id,p_reply_id:messageId,p_body:body} : {p_kind:kind,p_id:id,p_message_id:messageId,p_body:body};
  if(file){
    if(!['order','consultation','conversation'].includes(kind))throw new Error('هذا المسار يقبل الرد النصي فقط.');
    const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf','audio/webm':'webm','audio/ogg':'ogg','audio/mpeg':'mp3','audio/mp4':'m4a'};
    if(!types[file.type]||file.size<1||file.size>10485760)throw new Error('اختر صورة أو PDF أو ملفًا صوتيًا؛ الحد الأقصى 10 ميجابايت.');
    await requireMessageSession(actorId);
    const path=`${actorId}/${messageId}/attachment.${types[file.type]}`;
    const upload=await supabase.storage.from('chat-attachments').upload(path,file,{upsert:false,contentType:file.type});
    if(upload.error&&!(/already exists|duplicate/i.test(upload.error.message)||Number(upload.error.statusCode)===409))throw upload.error;
    rpc='tibyan_send_attachment_message';args={...args,p_path:path,p_name:file.name,p_size:file.size,p_mime:file.type};
  }
  await requireMessageSession(actorId);
  await result(supabase.rpc(rpc,args));
  await requireMessageSession(actorId);
  announceRefresh();
}
export async function uploadRequestFile(file, requestId = crypto.randomUUID(), slot = 'file') {
  if (!file) return null;
  if (!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)) throw new Error('المرفق يجب أن يكون صورة JPG/PNG/WebP أو ملف PDF.');
  if (file.size>10*1024*1024) throw new Error('الحد الأقصى للمرفق 10 ميجابايت.');
  const uid=currentUser().id, extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'}[file.type];
  if(!isUuid(requestId)||!['medicine','report','file'].includes(slot))throw new Error('Invalid upload path');
  const path=`${uid}/${requestId}/${slot}.${extension}`;
  const upload=await supabase.storage.from('request-attachments').upload(path,file,{upsert:false,contentType:file.type});
  if(upload.error && !(/already exists|Duplicate/i.test(upload.error.message)||Number(upload.error.statusCode)===409))throw upload.error;
  return path;
}
