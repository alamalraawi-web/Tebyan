import useAutoRefresh from '../followup/useAutoRefresh.js';
import { businessDate } from '../lib/businessDate.js';
import { announceRefresh, mutationFailed } from '../followup/model.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentUser } from '../auth/authStore.js';
import { supabase } from '../lib/supabaseClient.js';
import { createInitialPharmacyData } from './pharmacyData.js';

const PHARMACY_REFRESH_EVENT = 'tebyan:pharmacy-data-changed';

function dbStatusForConsultation(status) {
  if (status === 'active') return 'in_progress';
  if (status === 'urgent') return 'new';
  if (status === 'transferred') return 'transferred';
  return status || 'new';
}
function uiStatusForConsultation(row) {
  if (row.priority === 'urgent' && row.status === 'new') return 'urgent';
  if (row.status === 'in_progress') return 'active';
  return row.status || 'new';
}
function mapMessage(row, senderType = 'pharmacy') {
  return {
    id: row.id,
    from: row.sender_type === senderType || row.sender_role === senderType ? 'pharmacy' : 'customer',
    type: row.message_type || 'text',
    text: row.body || row.file_name || '',
    filePath: row.file_path || null,
    fileName: row.file_name || null,
    sizeBytes: row.file_size_bytes || null,
    at: row.created_at,
    read: Boolean(row.read_at),
  };
}
function mapOrder(row, items = [], prescription = null, timeline = []) {
  return {
    id: row.order_number,
    dbId: row.id,
    createdAt: row.created_at,
    status: row.status,
    priority: row.priority,
    customer: {
      id: row.customer_user_id || row.id,
      accountId:row.customer_user_id||null,
      name: row.customer_name,
      phone: row.customer_phone || '',
      age: row.customer_age,
      address: row.delivery_address || '',
      allergy: row.allergy_snapshot || 'غير مسجل',
      chronic: row.chronic_snapshot || 'غير مسجل',
    },
    medicines: items.map((item) => ({
      id: item.id,
      medicineId: item.medicine_id,
      name: item.medicine_name,
      concentration: item.concentration || '',
      quantity: item.quantity,
      price: Number(item.unit_price || 0),
      prescription: Boolean(item.prescription_required),
      availability: item.availability || 'available',
    })),
    prescription: prescription ? {
      id: prescription.prescription_number,
      dbId: prescription.id,
      status: prescription.status,
      doctor: prescription.doctor_name || '',
      date: prescription.issued_date || '',
      fileName: prescription.original_name || '',
      filePath: prescription.file_path || null,
      note: prescription.note || '',
    } : null,
    fulfillment: row.fulfillment_method,
    payment: row.payment_method,
    paymentStatus: row.payment_status,
    deliveryFee: Number(row.delivery_fee || 0),
    discount: Number(row.discount || 0),
    notes: row.notes || '',
    metadata: row.metadata || {},
    courier: row.courier_name || '',
    eta: row.eta_minutes,
    timeline: timeline.map((item) => ({ id: item.id, status: item.status, label: item.label || '', at: item.created_at })),
  };
}
function mapInventory(row) {
  return {
    id: row.id,
    _dbValues: Object.fromEntries(Object.keys(inventoryPayload({})).map(key=>[key,row[key]??null])),
    medicineId: row.medicine_id,
    name: row.name,
    scientificName: row.scientific_name || '',
    concentration: row.concentration || '',
    form: row.form || '',
    company: row.company || '',
    category: row.category || '',
    barcode: row.barcode || '',
    prescription: Boolean(row.prescription_required),
    quantity: Number(row.quantity || 0),
    minQuantity: Number(row.min_quantity || 0),
    purchasePrice: Number(row.purchase_price || 0),
    salePrice: Number(row.sale_price || 0),
    batch: row.batch_number || '',
    expiry: row.expiry_date || '',
    status: row.status || 'available',
  };
}
function mapConsultation(row, messages = [], notes = []) {
  return {
    id: row.consultation_number,
    dbId: row.id,
    patientId: row.patient_user_id,
    patient: row.patient_name,
    phone: row.patient_phone || '',
    age: row.patient_age,
    gender: row.patient_gender || '',
    subject: row.topic || 'استشارة صيدلانية',
    question: row.question || '',
    medicine: row.medicine_text || '',
    allergy: row.allergies || 'غير مسجل',
    chronic: row.chronic_conditions || 'غير مسجل',
    currentMedicines: row.current_medications || 'غير مسجل',
    status: uiStatusForConsultation(row),
    priority: row.priority || 'normal',
    createdAt: row.created_at,
    notes: notes.map((note) => ({ id: note.id, text: note.note, at: note.created_at })),
    messages: messages.map((message) => mapMessage({ ...message, sender_type: message.sender_role }, 'pharmacist')),
  };
}
function mapConversation(row, messages = []) {
  return {
    id: row.conversation_number,
    dbId: row.id,
    customerId: row.customer_user_id || row.id,
    name: row.customer_name,
    phone: row.customer_phone || '',
    orderId: row.order_number || row.orderId || null,
    orderDbId: row.order_id,
    unread: Number(row.unread_for_pharmacy || 0),
    lastAt: row.last_message_at || row.updated_at || row.created_at,
    online: false,
    status: row.status || 'open',
    messages: messages.map((message) => mapMessage(message)),
  };
}
function settingsFromRows(pharmacy, settings) {
  return {
    pharmacyName: pharmacy?.name || '', pharmacyAddress: pharmacy?.address || '', pharmacyPhone: pharmacy?.phone || '', licenseNumber: pharmacy?.license_number || '',
    open: pharmacy?.is_open ?? true, alwaysOpen: pharmacy?.always_open ?? false,
    openingTime: pharmacy?.opening_time?.slice?.(0, 5) || '08:00', closingTime: pharmacy?.closing_time?.slice?.(0, 5) || '23:30',
    deliveryEnabled: pharmacy?.delivery_enabled ?? true, pickupEnabled: pharmacy?.pickup_enabled ?? true,
    deliveryFee: Number(pharmacy?.delivery_fee || 0), minOrder: Number(pharmacy?.min_order || 0), preparationMinutes: Number(pharmacy?.preparation_minutes || 25),
    paymentCash: pharmacy?.payment_cash ?? true, paymentCard: pharmacy?.payment_card ?? true, paymentWallet: pharmacy?.payment_wallet ?? true, paymentTransfer: pharmacy?.payment_transfer ?? true,
    notifyOrders: settings?.notify_orders ?? true, notifyMessages: settings?.notify_messages ?? true, notifyStock: settings?.notify_stock ?? true, notifyExpiry: settings?.notify_expiry ?? true,
    quietHours: settings?.quiet_hours ?? false, quietFrom: settings?.quiet_from?.slice?.(0, 5) || '00:00', quietTo: settings?.quiet_to?.slice?.(0, 5) || '07:00',
  };
}

async function resolvePharmacy(user) {
  if (user?.pharmacyId) {
    const result = await supabase.from('pharmacies').select('*').eq('id', user.pharmacyId).single();
    if (result.error) throw result.error;
    return result.data;
  }
  const staff = await supabase.from('pharmacy_staff').select('pharmacy_id').eq('user_id', user.id).eq('is_active', true).limit(1).maybeSingle();
  if (staff.error) throw staff.error;
  if (!staff.data?.pharmacy_id) throw new Error('لا توجد صيدلية مرتبطة بهذا الحساب.');
  const result = await supabase.from('pharmacies').select('*').eq('id', staff.data.pharmacy_id).single();
  if (result.error) throw result.error;
  return result.data;
}

export async function fetchPharmacyData() {
  const user = getCurrentUser();
  if (!user?.id || user.role !== 'pharmacist') return createInitialPharmacyData(user || {});
  const pharmacy = await resolvePharmacy(user);
  const pharmacyId = pharmacy.id;
  const [settingsRes, inventoryRes, ordersRes, consultationsRes, conversationsRes, notificationsRes] = await Promise.all([
    supabase.from('pharmacy_settings').select('*').eq('pharmacy_id', pharmacyId).maybeSingle(),
    supabase.from('pharmacy_inventory').select('*').eq('pharmacy_id', pharmacyId).order('updated_at', { ascending: false }),
    supabase.from('pharmacy_orders').select('*').eq('pharmacy_id', pharmacyId).order('created_at', { ascending: false }),
    supabase.from('consultations').select('*').eq('pharmacy_id', pharmacyId).order('created_at', { ascending: false }),
    supabase.from('pharmacy_conversations').select('*').eq('pharmacy_id', pharmacyId).order('last_message_at', { ascending: false, nullsFirst: false }),
    supabase.from('notifications').select('*').eq('pharmacy_id', pharmacyId).order('created_at', { ascending: false }),
  ]);
  const firstError = [settingsRes, inventoryRes, ordersRes, consultationsRes, conversationsRes, notificationsRes].find((item) => item.error)?.error;
  if (firstError) throw firstError;

  const ordersRows = ordersRes.data || [];
  const orderIds = ordersRows.map((row) => row.id);
  let orderItems = [], prescriptions = [], timeline = [];
  if (orderIds.length) {
    const [itemsRes, rxRes, timeRes] = await Promise.all([
      supabase.from('pharmacy_order_items').select('*').in('order_id', orderIds),
      supabase.from('prescriptions').select('*').in('order_id', orderIds),
      supabase.from('pharmacy_order_timeline').select('*').in('order_id', orderIds).order('created_at', { ascending: true }),
    ]);
    if (itemsRes.error || rxRes.error || timeRes.error) throw itemsRes.error || rxRes.error || timeRes.error;
    orderItems = itemsRes.data || []; prescriptions = rxRes.data || []; timeline = timeRes.data || [];
  }
  const itemsByOrder = orderItems.reduce((map, row) => ((map[row.order_id] ||= []).push(row), map), {});
  const rxByOrder = prescriptions.reduce((map, row) => (map[row.order_id] = row, map), {});
  const timelineByOrder = timeline.reduce((map, row) => ((map[row.order_id] ||= []).push(row), map), {});
  const numberByDbOrder = Object.fromEntries(ordersRows.map((row) => [row.id, row.order_number]));

  const consultationRows = consultationsRes.data || [];
  const consultationIds = consultationRows.map((row) => row.id);
  let consultationMessages = [], consultationNotes = [];
  if (consultationIds.length) {
    const [msgRes, noteRes] = await Promise.all([
      supabase.from('consultation_messages').select('*').in('consultation_id', consultationIds).order('created_at', { ascending: true }),
      supabase.from('consultation_notes').select('*').in('consultation_id', consultationIds).order('created_at', { ascending: true }),
    ]);
    if (msgRes.error || noteRes.error) throw msgRes.error || noteRes.error;
    consultationMessages = msgRes.data || []; consultationNotes = noteRes.data || [];
  }
  const cMsgs = consultationMessages.reduce((map, row) => ((map[row.consultation_id] ||= []).push(row), map), {});
  const cNotes = consultationNotes.reduce((map, row) => ((map[row.consultation_id] ||= []).push(row), map), {});

  const conversationRows = conversationsRes.data || [];
  const conversationIds = conversationRows.map((row) => row.id);
  let pharmacyMessages = [];
  if (conversationIds.length) {
    const msgRes = await supabase.from('pharmacy_messages').select('*').in('conversation_id', conversationIds).order('created_at', { ascending: true });
    if (msgRes.error) throw msgRes.error;
    pharmacyMessages = msgRes.data || [];
  }
  const pMsgs = pharmacyMessages.reduce((map, row) => ((map[row.conversation_id] ||= []).push(row), map), {});

  const report = await supabase.rpc('get_pharmacy_daily_report', { p_pharmacy_id: pharmacyId, p_from:businessDate(Date.now()-6*86400000),p_to:businessDate() });
  const reportSeries = report.error ? [] : (report.data || []).map((row) => ({ day: new Date(`${row.report_date}T12:00:00`).toLocaleDateString('ar-SA', { weekday: 'short' }), orders: Number(row.orders || 0), sales: Number(row.sales || 0), date: row.report_date }));

  return {
    version: 2,
    pharmacyId,
    profile: { pharmacistName: user.fullName || '', email: user.email || '', phone: pharmacy.phone || user.phone || '', pharmacyName: pharmacy.name || '', pharmacyAddress: pharmacy.address || '' },
    settings: settingsFromRows(pharmacy, settingsRes.data),
    inventory: (inventoryRes.data || []).map(mapInventory),
    orders: ordersRows.map((row) => mapOrder(row, itemsByOrder[row.id] || [], rxByOrder[row.id], timelineByOrder[row.id] || [])),
    consultations: consultationRows.map((row) => mapConsultation(row, cMsgs[row.id] || [], cNotes[row.id] || [])),
    conversations: conversationRows.map((row) => mapConversation({ ...row, order_number: numberByDbOrder[row.order_id] || null }, pMsgs[row.id] || [])),
    notifications: (notificationsRes.data || []).filter((row) => !row.data?.hidden).map((row) => ({ id: row.id, type: row.type, title: row.title, text: row.body || '', at: row.created_at, read: Boolean(row.read_at), href: row.href || '' })),
    reportSeries,
    lastUpdatedAt: new Date().toISOString(),
  };
}

function settingsPayload(next) {
  return {
    name: next.pharmacyName, address: next.pharmacyAddress || null, phone: next.pharmacyPhone || null, license_number: next.licenseNumber || null,
    is_open: next.open, always_open: next.alwaysOpen, opening_time: next.openingTime, closing_time: next.closingTime,
    delivery_enabled: next.deliveryEnabled, pickup_enabled: next.pickupEnabled, delivery_fee: Number(next.deliveryFee || 0), min_order: Number(next.minOrder || 0), preparation_minutes: Number(next.preparationMinutes || 25),
    payment_cash: next.paymentCash, payment_card: next.paymentCard, payment_wallet: next.paymentWallet, payment_transfer: next.paymentTransfer,
  };
}
async function persistSettings(data, next) {
  const pharmacyPayload = settingsPayload(next), previous = settingsPayload(data.settings);
  const changes = Object.fromEntries(Object.entries(pharmacyPayload).filter(([key, value]) => value !== previous[key]));
  if (!Object.keys(changes).length) return;
  const a = await supabase.from('pharmacies').update(changes).eq('id', data.pharmacyId); if (a.error) throw a.error;
  // Notification delivery preferences are per staff account and are stored in tibyan_user_preferences.
  // The legacy pharmacy_settings notification columns are retained but no longer overwritten by an individual employee.
}

function inventoryPayload(item) {
  return { medicine_id:item.medicineId||null, name:item.name, scientific_name:item.scientificName||null, concentration:item.concentration||null, form:item.form||null, company:item.company||null, category:item.category||null, barcode:item.barcode||null, prescription_required:Boolean(item.prescription), quantity:Number(item.quantity||0), min_quantity:Number(item.minQuantity||0), purchase_price:Number(item.purchasePrice||0), sale_price:Number(item.salePrice||0), batch_number:item.batch||null, expiry_date:item.expiry||null };
}
function matchPreviousValues(query, values) {
  for (const [field,value] of Object.entries(values)) query = value == null ? query.is(field,null) : query.eq(field,value);
  return query;
}
async function persistInventory(previous, next, pharmacyId) {
  const oldMap = new Map(previous.map(item=>[item.id,item]));
  const nextIds = new Set(next.map(item=>item.id));
  const conflict = () => new Error('تغير هذا الصنف منذ تحميله. حدّث المخزون وراجع الكمية قبل إعادة المحاولة.');
  for (const old of previous.filter(item=>!nextIds.has(item.id))) {
    let query=supabase.from('pharmacy_inventory').delete().eq('id',old.id).eq('pharmacy_id',pharmacyId);
    query=matchPreviousValues(query,old._dbValues||inventoryPayload(old));
    const r=await query.select('id');if(r.error)throw r.error;if(!r.data?.length)throw conflict();
  }
  for (const item of next) {
    const payload=inventoryPayload(item), old=oldMap.get(item.id);
    if(old) {
      const prior=inventoryPayload(old), changes={}, expected={};
      for(const [field,value] of Object.entries(payload))if(!Object.is(value,prior[field])){changes[field]=value;expected[field]=old._dbValues ? old._dbValues[field] : prior[field];}
      if(!Object.keys(changes).length)continue;
      let query=supabase.from('pharmacy_inventory').update(changes).eq('id',item.id).eq('pharmacy_id',pharmacyId);
      query=matchPreviousValues(query,expected);
      const r=await query.select('*').maybeSingle();if(r.error)throw r.error;if(!r.data)throw conflict();
      Object.assign(item,mapInventory(r.data));
    } else {
      const r=await supabase.from('pharmacy_inventory').insert({...payload,pharmacy_id:pharmacyId}).select('*').single();
      if(r.error)throw r.error;Object.assign(item,mapInventory(r.data));
    }
  }
}

// Retry the same public order number and resume missing item occurrences.
// These remain separate requests; true transaction atomicity belongs on the server.
function manualItemPayload(medicine, orderId) {
  return {order_id:orderId,medicine_id:medicine.medicineId||null,medicine_name:medicine.name,concentration:medicine.concentration||null,quantity:Number(medicine.quantity||1),unit_price:Number(medicine.price||0),prescription_required:Boolean(medicine.prescription),availability:medicine.availability||'available'};
}
function manualItemSignature(row) {
  return JSON.stringify([row.medicine_id||null,row.medicine_name||'',row.concentration||'',Number(row.quantity||0),Number(row.unit_price||0),Boolean(row.prescription_required),row.availability||'available']);
}
async function persistManualOrder(order, pharmacyId) {
  if(!order.id)throw new Error('تعذر تحديد محاولة الطلب. أعد فتح نموذج الطلب.');
  const payload={order_number:order.id,pharmacy_id:pharmacyId,customer_name:order.customer?.name||'عميل',customer_phone:order.customer?.phone||null,customer_age:order.customer?.age||null,delivery_address:order.customer?.address||null,allergy_snapshot:order.customer?.allergy||null,chronic_snapshot:order.customer?.chronic||null,status:'new',priority:order.priority||'normal',fulfillment_method:order.fulfillment||'pickup',payment_method:order.payment||'cash',payment_status:'pending',delivery_fee:Number(order.deliveryFee||0),discount:Number(order.discount||0),notes:order.notes||null,courier_name:order.courier||null,eta_minutes:order.eta||null};
  let started=false;
  try {
    const found=await supabase.from('pharmacy_orders').select('*').eq('order_number',order.id).eq('pharmacy_id',pharmacyId).maybeSingle();
    if(found.error)throw found.error;
    let row=found.data;
    if(!row){const r=await supabase.from('pharmacy_orders').insert(payload).select('*').single();if(r.error)throw r.error;row=r.data;}
    started=true;order.dbId=row.id;
    if(row.status!=='new')throw new Error('هذا الطلب موجود وقد تغيرت حالته. افتحه من قائمة الطلبات قبل إجراء تعديل آخر.');
    for(const [field,value] of Object.entries(payload)){
      if(field==='status')continue;
      const actual=row[field];
      const same=typeof value==='number'?Number(actual||0)===value:(actual??null)===(value??null);
      if(!same)throw new Error('بيانات الطلب المحفوظة لا تطابق هذه المحاولة. افتحه من قائمة الطلبات للتحقق قبل إعادة الحفظ.');
    }
    const existing=await supabase.from('pharmacy_order_items').select('*').eq('order_id',row.id);
    if(existing.error)throw existing.error;
    const planned=(order.medicines||[]).map(medicine=>manualItemPayload(medicine,row.id));
    const remaining=new Map(),plannedCounts=new Map();
    for(const item of planned){const signature=manualItemSignature(item);plannedCounts.set(signature,(plannedCounts.get(signature)||0)+1);}
    for(const item of existing.data||[]){
      const signature=manualItemSignature(item),occurrences=(remaining.get(signature)||0)+1;
      if(occurrences>(plannedCounts.get(signature)||0))throw new Error('تغيرت أصناف هذا الطلب. افتحه من قائمة الطلبات للتحقق من التفاصيل المحفوظة.');
      remaining.set(signature,occurrences);
    }
    for(let index=0;index<planned.length;index++){
      const item=planned[index],signature=manualItemSignature(item),count=remaining.get(signature)||0;
      if(count){remaining.set(signature,count-1);continue;}
      const r=await supabase.from('pharmacy_order_items').insert(item).select('*').single();
      if(r.error)throw r.error;order.medicines[index].id=r.data.id;
    }
    delete order.manualAttempt;
  }catch(error){
    if(started)throw new Error(`تم حفظ رقم الطلب ${order.id}، لكن لم تكتمل جميع تفاصيله. أعد محاولة الحفظ لإكمال نفس الطلب دون إنشاء نسخة جديدة. ${error?.message||''}`);
    throw error;
  }
}

async function persistOrders(previous, next, pharmacyId) {
  const oldMap = new Map(previous.map((item) => [item.id, item]));
  for (const order of next) {
    const old = oldMap.get(order.id);
    if (!old || order.manualAttempt) {
      await persistManualOrder(order,pharmacyId);
      continue;
    }
    if (!old.dbId) continue;
    const changes = {};
    for (const [ui, db] of [['status','status'],['priority','priority'],['fulfillment','fulfillment_method'],['payment','payment_method'],['paymentStatus','payment_status'],['deliveryFee','delivery_fee'],['discount','discount'],['notes','notes'],['courier','courier_name'],['eta','eta_minutes']]) if (order[ui] !== old[ui]) changes[db] = order[ui];
    if (Object.keys(changes).length) { const r = await supabase.from('pharmacy_orders').update(changes).eq('id', old.dbId); if (r.error) throw r.error; }
    if (order.prescription && old.prescription) {
      const rxChanges = {};
      if (order.prescription.status !== old.prescription.status) rxChanges.status = order.prescription.status;
      if (order.prescription.note !== old.prescription.note) rxChanges.note = order.prescription.note;
      if (Object.keys(rxChanges).length && old.prescription.dbId) { const r = await supabase.from('prescriptions').update(rxChanges).eq('id', old.prescription.dbId); if (r.error) throw r.error; }
    }
  }
}

async function persistConsultations(previous, next) {
  const oldMap = new Map(previous.map((item) => [item.id, item])); const user = getCurrentUser();
  for (const item of next) {
    const old = oldMap.get(item.id); if (!old?.dbId) continue;
    const changes = {};
    if (item.status !== old.status) { changes.status = dbStatusForConsultation(item.status); changes.priority = item.status === 'urgent' ? 'urgent' : item.priority || 'normal'; }
    if (Object.keys(changes).length) { const r = await supabase.from('consultations').update(changes).eq('id', old.dbId); if (r.error) throw r.error; }
    const oldNoteIds = new Set((old.notes || []).map((n) => n.id));
    for (const note of item.notes || []) if (!oldNoteIds.has(note.id)) { const r = await supabase.from('consultation_notes').insert({ consultation_id: old.dbId, author_user_id: user.id, note: note.text, visible_to_patient: true }); if (r.error) throw r.error; }
  }
}
async function persistConversations(previous, next) {
  const oldMap = new Map(previous.map((item) => [item.id, item])); const user = getCurrentUser();
  for (const item of next) {
    const old = oldMap.get(item.id); if (!old?.dbId) continue;
    if (item.unread !== old.unread) { const r = await supabase.from('pharmacy_conversations').update({ unread_for_pharmacy: Number(item.unread || 0) }).eq('id', old.dbId); if (r.error) throw r.error; }
    const oldIds = new Set((old.messages || []).map((m) => String(m.id)));
    for (const message of item.messages || []) if (!oldIds.has(String(message.id))) { const r = await supabase.from('pharmacy_messages').insert({ conversation_id: old.dbId, sender_user_id: user.id, sender_type: 'pharmacy', message_type: message.type || 'text', body: message.text || null, file_path: message.filePath || null, file_name: message.fileName || null, file_size_bytes: message.sizeBytes || null, delivered_at: new Date().toISOString() }).select('*').single(); if (r.error) throw r.error; message.id = r.data.id; }
  }
}
async function persistNotifications(previous, next) {
  const nextMap = new Map(next.map(item => [item.id,item]));
  for (const old of previous) {
    const item = nextMap.get(old.id);
    if (!item || (item.read && !old.read)) {
      const r = await supabase.rpc('tibyan_mark_notifications', {p_ids:[old.id],p_hide:!item});
      if(r.error) throw r.error;
    }
  }
}

// A shared, account-scoped store: background refresh never unmounts the page or clears a draft.
let state = {uid:null,data:createInitialPharmacyData({}),loading:true,error:'',saving:false};
let request = null, version = 0, queue = Promise.resolve();
const subscribers = new Set();
function emitState(next) { state = {...state,...next}; subscribers.forEach(fn=>fn(state)); }
function ensureAccount(uid) {
  if(state.uid===uid)return;
  version++;request=null;
  emitState({uid,data:createInitialPharmacyData(getCurrentUser()||{}),loading:!!uid,error:'',saving:false});
}
export async function refreshPharmacyData() {
  const uid=getCurrentUser()?.id;ensureAccount(uid||null);
  if(!uid)return null;
  if(request)return request;
  const token=version;
  if(!state.data.pharmacyId)emitState({loading:true});
  const task=(async()=>{
    try {
      const data=await fetchPharmacyData();
      if(version!==token||getCurrentUser()?.id!==uid)return null;
      emitState({data,loading:false,error:''});return data;
    } catch(error) {
      if(version===token&&getCurrentUser()?.id===uid)emitState({loading:false,error:error?.message||'تعذر تحميل بيانات الصيدلية.'});
      return null;
    } finally {if(version===token)request=null;}
  })();request=task;return task;
}
function mutateSection(section,updater) {
  const uid=getCurrentUser()?.id;
  const task=queue.then(async()=>{
    if(!uid||getCurrentUser()?.id!==uid) return false;
    ensureAccount(uid);
    try {
      if(request)await request;
      if(getCurrentUser()?.id!==uid)return false;
      const before=state.data;
      if(!before.pharmacyId){mutationFailed('تعذر تحديد الصيدلية. أعد تحميل الصفحة.');return false;}
      const previous=before[section];
      const next=typeof updater==='function'?updater(previous):updater;
      emitState({saving:true,error:''});
      if(section==='settings')await persistSettings(before,next);
      else if(section==='inventory')await persistInventory(previous,next,before.pharmacyId);
      else if(section==='orders')await persistOrders(previous,next,before.pharmacyId);
      else if(section==='consultations')await persistConsultations(previous,next);
      else if(section==='conversations')await persistConversations(previous,next);
      else if(section==='notifications')await persistNotifications(previous,next);
      else if(section==='profile') return true; // Derived from profiles/pharmacies; never fabricated locally.
      else throw new Error('قسم غير مدعوم للحفظ.');
      if(getCurrentUser()?.id!==uid)return false;
      // Keep genuine server-assigned IDs while the refreshed snapshot is being fetched.
      emitState({data:{...state.data,[section]:next}});
      if(request)await request;
      await refreshPharmacyData();
      if(getCurrentUser()?.id!==uid)return false;
      announceRefresh();
      window.dispatchEvent(new Event('tibyan:notifications-refresh'));
      return true;
    }catch(error){
      if(getCurrentUser()?.id===uid){emitState({error:error?.message||'تعذر حفظ التغيير.'});mutationFailed(error);}
      return false;
    }finally{if(getCurrentUser()?.id===uid)emitState({saving:false});}
  });
  queue=task.catch(()=>false);return task;
}
if(typeof window!=='undefined') window.addEventListener('tibyan:auth-changed',()=>ensureAccount(getCurrentUser()?.id||null));
export function usePharmacyStore() {
  const uid=getCurrentUser()?.id||null;
  const [view,setView]=useState(()=>state.uid===uid?state:{uid,data:createInitialPharmacyData(getCurrentUser()||{}),loading:true,error:'',saving:false});
  useEffect(()=>{
    ensureAccount(uid);setView(state);subscribers.add(setView);
    const handle=()=>{if(document.visibilityState!=='hidden'&&!state.saving)void refreshPharmacyData();};
    window.addEventListener(PHARMACY_REFRESH_EVENT,handle);
    return()=>{subscribers.delete(setView);window.removeEventListener(PHARMACY_REFRESH_EVENT,handle);};
  },[uid]);
  useAutoRefresh(() => !state.saving ? refreshPharmacyData() : Promise.resolve(), uid);
  const updateSection=useCallback((section,updater)=>mutateSection(section,updater),[]);
  const updateOrder=useCallback((id,updater)=>mutateSection('orders',rows=>rows.map(r=>r.id===id?(typeof updater==='function'?updater(r):{...r,...updater}):r)),[]);
  const updateInventoryItem=useCallback((id,updater)=>mutateSection('inventory',rows=>rows.map(r=>r.id===id?(typeof updater==='function'?updater(r):{...r,...updater}):r)),[]);
  const updateConsultation=useCallback((id,updater)=>mutateSection('consultations',rows=>rows.map(r=>r.id===id?(typeof updater==='function'?updater(r):{...r,...updater}):r)),[]);
  const updateConversation=useCallback((id,updater)=>mutateSection('conversations',rows=>rows.map(r=>r.id===id?(typeof updater==='function'?updater(r):{...r,...updater}):r)),[]);
  const current=view.uid===uid?view:{data:createInitialPharmacyData({}),loading:true,error:'',saving:false};
  const data=current.data;
  const summary=useMemo(()=>({
    unreadNotifications:data.notifications.filter(n=>!n.read).length,
    unreadMessages:data.conversations.reduce((sum,c)=>sum+Number(c.unread||0),0),
    newOrders:data.orders.filter(o=>o.status==='new').length,
    pendingPrescriptions:data.orders.filter(o=>o.prescription&&['pending','reviewing','clarification'].includes(o.prescription.status)).length,
    stockAlerts:data.inventory.filter(i=>['low','out','expiring','expired'].includes(i.status)).length,
  }),[data]);
  return {...current,summary,refresh:refreshPharmacyData,updateSection,updateOrder,updateInventoryItem,updateConsultation,updateConversation};
}
