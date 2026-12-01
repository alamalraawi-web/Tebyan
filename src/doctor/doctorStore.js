import { useEffect, useState } from 'react';
import { announceRefresh, mutationFailed } from '../followup/model.js';
import { getCurrentUser } from '../auth/authStore';
import { supabase } from '../lib/supabaseClient';

const EVENT_NAME = 'tebyan:doctor-data-changed';
const cache = {
  consultations: [],
  patients: [],
  appointments: [],
  diseases: [],
  notifications: [],
  settings: {},
};
let loadedFor = null;
let loadingPromise = null;
let activeUserId = null;
let epoch = 0;
let saveQueue = Promise.resolve();

function emit(name) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: name }));
  }
}

function ageFromBirthDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - date.getFullYear();
  const m = now.getMonth() - date.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < date.getDate())) age -= 1;
  return age;
}

function timeLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });
}

function consultationRow(row, messages = []) {
  return {
    id: row.id,
    publicId: row.consultation_number,
    patientId: row.patient_user_id || null,
    patient: row.patient_name || 'مريض',
    age: row.patient_age ?? null,
    gender: row.patient_gender || 'غير محدد',
    phone: row.patient_phone || '',
    topic: row.topic || row.question || 'استشارة طبية',
    question: row.question || '',
    medicine: row.medicine_text || '',
    allergies: row.allergies || 'غير مسجل',
    chronic: row.chronic_conditions || 'غير مسجل',
    medications: row.current_medications || 'غير مسجل',
    status: row.status || 'new',
    priority: row.priority || 'normal',
    createdAt: row.created_at,
    unread: Number(row.unread_for_provider || 0),
    pinned: Boolean(row.is_pinned),
    archived: Boolean(row.is_archived),
    messages: messages.map((message) => ({
      id: message.id,
      sender: message.sender_role === 'doctor' ? 'doctor' : 'patient',
      type: message.message_type || 'text',
      text: message.body || '',
      filePath: message.file_path || null,
      name: message.file_name || null,
      sizeBytes: message.file_size_bytes || null,
      durationSeconds: message.duration_seconds || null,
      at: timeLabel(message.created_at),
      createdAt: message.created_at,
      read: Boolean(message.read_at),
      delivered: Boolean(message.delivered_at),
    })),
  };
}

function appointmentRow(row) {
  const typeLabels = { video: 'استشارة فيديو', chat: 'استشارة نصية', voice: 'استشارة صوتية' };
  return {
    id: row.id,
    publicId: row.booking_number,
    date: row.scheduled_date || '',
    time: row.scheduled_time?.slice?.(0, 5) || '',
    patient: row.patient_name || 'مريض',
    patientId: row.patient_user_id || null,
    type: typeLabels[row.channel] || row.service_type || 'موعد طبي',
    serviceType: row.service_type,
    channel: row.channel,
    status: row.status || 'pending',
  };
}

function patientRow(row) {
  return {
    id: row.id,
    patientId: row.patient_user_id || null,
    name: row.patient_name || 'مريض',
    phone: row.patient_phone || '',
    age: row.patient_age ?? null,
    gender: row.patient_gender || 'غير محدد',
    condition: row.condition_summary || 'غير مسجل',
    visits: Number(row.visits_count || 0),
    lastVisitAt: row.last_visit_at,
    allergies: row.allergies || 'غير مسجل',
    chronic: row.chronic_conditions || 'غير مسجل',
    medications: row.current_medications || 'غير مسجل',
    notes: row.notes || '',
  };
}

function notificationRow(row) {
  return {
    id: row.id,
    title: row.title,
    body: row.body || '',
    read: Boolean(row.read_at),
    href: row.href || '',
    at: row.created_at ? new Date(row.created_at).toLocaleString('ar-SA') : '',
    createdAt: row.created_at,
    type: row.type,
  };
}

function doctorSettingsRow(row = {}) {
  return {
    notifications: row.notifications ?? true,
    messageSound: row.message_sound ?? true,
    vibration: row.vibration ?? true,
    consultationAlerts: row.consultation_alerts ?? true,
    appointmentReminders: row.appointment_reminders ?? true,
    reminderMinutes: String(row.reminder_minutes ?? 30),
    readReceipts: row.read_receipts ?? true,
    onlineStatus: row.online_status ?? true,
    autoDownloadImages: row.auto_download_images ?? true,
    autoDownloadFiles: row.auto_download_files ?? false,
    allowVoiceCalls: row.allow_voice_calls ?? true,
    allowVideoCalls: row.allow_video_calls ?? true,
    quietMode: row.quiet_mode ?? false,
    quietFrom: row.quiet_from?.slice?.(0, 5) || '22:00',
    quietTo: row.quiet_to?.slice?.(0, 5) || '07:00',
    theme: row.theme || 'light',
    language: row.language || 'ar',
    compactMode: row.compact_mode ?? false,
    requirePin: row.require_pin ?? false,
    consultationDuration: String(row.consultation_duration_minutes ?? 30),
    instantConsultations: row.instant_consultations ?? true,
  };
}

export async function initializeDoctorData(force = false) {
  const user = getCurrentUser();
  if (!user?.id || user.role !== 'doctor') return cache;
  if (activeUserId !== user.id) resetDoctorCache(user.id);
  if (!force && loadedFor === user.id) return cache;
  if (loadingPromise) return loadingPromise;

  const token = epoch;
  loadingPromise = (async () => {
    const [consultationsRes, patientsRes, appointmentsRes, diseasesRes, notificationsRes, settingsRes] = await Promise.all([
      supabase.from('consultations').select('*').or(`doctor_user_id.eq.${user.id},transferred_to_doctor_id.eq.${user.id}`).order('created_at', { ascending: false }),
      supabase.from('care_relationships').select('*').eq('doctor_user_id', user.id).order('last_visit_at', { ascending: false, nullsFirst: false }),
      supabase.from('appointments').select('*').eq('doctor_user_id', user.id).order('scheduled_date', { ascending: true }).order('scheduled_time', { ascending: true }),
      supabase.from('disease_guides').select('*').eq('doctor_user_id', user.id).order('updated_at', { ascending: false }),
      supabase.from('notifications').select('*').eq('recipient_user_id', user.id).order('created_at', { ascending: false }),
      supabase.from('doctor_settings').select('*').eq('doctor_user_id', user.id).maybeSingle(),
    ]);

    const firstError = [consultationsRes, patientsRes, appointmentsRes, diseasesRes, notificationsRes, settingsRes].find((result) => result.error)?.error;
    if (firstError) throw firstError;

    const consultationRows = consultationsRes.data || [];
    let messages = [];
    if (consultationRows.length) {
      const ids = consultationRows.map((row) => row.id);
      const result = await supabase.from('consultation_messages').select('*').in('consultation_id', ids).order('created_at', { ascending: true });
      if (result.error) throw result.error;
      messages = result.data || [];
    }

    const byConsultation = messages.reduce((map, message) => {
      (map[message.consultation_id] ||= []).push(message);
      return map;
    }, {});

    if (token !== epoch || getCurrentUser()?.id !== user.id) return cache;
    cache.consultations = consultationRows.map((row) => consultationRow(row, byConsultation[row.id] || []));

    // اعرض مرضى الطبيب من العلاقات المحفوظة، وأكمل القائمة من الاستشارات
    // الفعلية حتى لا تختفي حالة حقيقية لم يُنشأ لها care_relationship بعد.
    const relatedPatients = (patientsRes.data || []).map(patientRow);
    const relatedKeys = new Set(relatedPatients.map((item) => item.patientId || `phone:${item.phone}`).filter(Boolean));
    const derivedPatients = [];
    const grouped = new Map();
    for (const row of consultationRows) {
      const key = row.patient_user_id || (row.patient_phone ? `phone:${row.patient_phone}` : `consultation:${row.id}`);
      const current = grouped.get(key);
      if (!current) {
        grouped.set(key, { row, visits: 1 });
      } else {
        current.visits += 1;
        if (new Date(row.created_at || 0) > new Date(current.row.created_at || 0)) current.row = row;
      }
    }
    for (const [key, value] of grouped.entries()) {
      if (relatedKeys.has(key)) continue;
      const row = value.row;
      derivedPatients.push({
        id: `patient:${row.patient_user_id || row.id}`,
        patientId: row.patient_user_id || null,
        name: row.patient_name || 'مريض',
        phone: row.patient_phone || '',
        age: row.patient_age ?? null,
        gender: row.patient_gender || '',
        condition: row.topic || row.question || '',
        visits: value.visits,
        lastVisitAt: row.created_at || null,
        allergies: row.allergies || '',
        chronic: row.chronic_conditions || '',
        medications: row.current_medications || '',
        notes: '',
      });
    }
    cache.patients = [...relatedPatients, ...derivedPatients];
    cache.appointments = (appointmentsRes.data || []).map(appointmentRow);
    cache.diseases = (diseasesRes.data || []).map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category || '',
      symptoms: row.symptoms || '',
      redFlags: row.red_flags || '',
      status: row.status || 'draft',
    }));
    cache.notifications = (notificationsRes.data || []).map(notificationRow);
    cache.settings = doctorSettingsRow(settingsRes.data || {});
    loadedFor = user.id;
    emit('all');
    return cache;
  })().finally(() => { if(token === epoch) loadingPromise = null; });

  return loadingPromise;
}

export function loadDoctorData(name) {
  const value = cache[name];
  if (Array.isArray(value)) return [...value];
  return value ? { ...value } : value;
}

async function persistConsultations(previous, next) {
  const user = getCurrentUser();
  if (!user?.id) return;
  const previousMap = new Map((previous || []).map((item) => [item.id, item]));
  for (const item of next || []) {
    const old = previousMap.get(item.id);
    if (!old) continue;
    const changes = {};
    if (item.status !== old.status) changes.status = item.status;
    if (item.priority !== old.priority) changes.priority = item.priority;
    if (Boolean(item.pinned) !== Boolean(old.pinned)) changes.is_pinned = Boolean(item.pinned);
    if (Boolean(item.archived) !== Boolean(old.archived)) changes.is_archived = Boolean(item.archived);
    if (Number(item.unread || 0) !== Number(old.unread || 0)) changes.unread_for_provider = Number(item.unread || 0);
    if (Object.keys(changes).length) {
      const result = await supabase.from('consultations').update(changes).eq('id', item.id).eq('doctor_user_id', user.id);
      if (result.error) throw result.error;
    }

    const oldIds = new Set((old.messages || []).map((message) => String(message.id)));
    for (const message of item.messages || []) {
      if (oldIds.has(String(message.id))) continue;
      const payload = {
        consultation_id: item.id,
        sender_user_id: user.id,
        sender_role: 'doctor',
        message_type: message.type || 'text',
        body: message.text || null,
        file_path: message.filePath || null,
        file_name: message.name || null,
        file_size_bytes: message.sizeBytes || null,
        duration_seconds: message.durationSeconds || null,
        delivered_at: new Date().toISOString(),
      };
      const result = await supabase.from('consultation_messages').insert(payload).select('*').single();
      if (result.error) throw result.error;
      message.id = result.data.id;
      message.createdAt = result.data.created_at;
    }
  }
}

async function persistDiseases(previous, next) {
  const user = getCurrentUser();
  if (!user?.id) return;
  const oldMap = new Map((previous || []).map((item) => [item.id, item]));
  const nextIds = new Set((next || []).map((item) => item.id));
  const removed = (previous || []).filter((item) => !nextIds.has(item.id));
  if (removed.length) {
    const ids = removed.map((item) => item.id).filter((id) => /^[0-9a-f-]{36}$/i.test(String(id)));
    if (ids.length) {
      const result = await supabase.from('disease_guides').delete().in('id', ids).eq('doctor_user_id', user.id);
      if (result.error) throw result.error;
    }
  }
  for (const item of next || []) {
    const payload = {
      doctor_user_id: user.id,
      name: item.name,
      category: item.category || null,
      symptoms: item.symptoms || null,
      red_flags: item.redFlags || null,
      status: item.status || 'draft',
    };
    if (oldMap.has(item.id) && /^[0-9a-f-]{36}$/i.test(String(item.id))) {
      const result = await supabase.from('disease_guides').update(payload).eq('id', item.id).eq('doctor_user_id', user.id);
      if (result.error) throw result.error;
    } else if (!oldMap.has(item.id)) {
      const result = await supabase.from('disease_guides').insert(payload).select('*').single();
      if (result.error) throw result.error;
      item.id = result.data.id;
    }
  }
}

async function persistAppointments(previous, next) {
  const user = getCurrentUser();
  if (!user?.id) return;
  const oldMap = new Map((previous || []).map((item) => [item.id, item]));
  for (const item of next || []) {
    const old = oldMap.get(item.id);
    if (!old || !/^[0-9a-f-]{36}$/i.test(String(item.id))) continue;
    if (item.status !== old.status) {
      const result = await supabase.from('appointments').update({ status: item.status }).eq('id', item.id).eq('doctor_user_id', user.id);
      if (result.error) throw result.error;
    }
  }
}

async function persistNotifications(previous, next) {
  const user = getCurrentUser();
  if (!user?.id) return;
  const oldMap = new Map((previous || []).map((item) => [item.id, item]));
  for (const item of next || []) {
    const old = oldMap.get(item.id);
    if (!old || item.read === old.read) continue;
    const result = await supabase.from('notifications').update({ read_at: item.read ? new Date().toISOString() : null }).eq('id', item.id).eq('recipient_user_id', user.id);
    if (result.error) throw result.error;
  }
}

async function persistSettings(settings) {
  const user = getCurrentUser();
  if (!user?.id) return;
  const payload = {
    doctor_user_id: user.id,
    notifications: settings.notifications,
    message_sound: settings.messageSound,
    vibration: settings.vibration,
    consultation_alerts: settings.consultationAlerts,
    appointment_reminders: settings.appointmentReminders,
    reminder_minutes: Number(settings.reminderMinutes || 30),
    read_receipts: settings.readReceipts,
    online_status: settings.onlineStatus,
    auto_download_images: settings.autoDownloadImages,
    auto_download_files: settings.autoDownloadFiles,
    allow_voice_calls: settings.allowVoiceCalls,
    allow_video_calls: settings.allowVideoCalls,
    quiet_mode: settings.quietMode,
    quiet_from: settings.quietFrom || '22:00',
    quiet_to: settings.quietTo || '07:00',
    theme: settings.theme || 'light',
    language: settings.language || 'ar',
    compact_mode: settings.compactMode,
    require_pin: settings.requirePin,
    consultation_duration_minutes: Number(settings.consultationDuration || 30),
    instant_consultations: settings.instantConsultations,
  };
  const result = await supabase.from('doctor_settings').upsert(payload, { onConflict: 'doctor_user_id' });
  if (result.error) throw result.error;
  if (typeof settings.onlineStatus === 'boolean') {
    const availability = await supabase.from('doctor_profiles').update({ availability: settings.onlineStatus ? 'available' : 'offline', accepts_instant: settings.instantConsultations !== false }).eq('user_id', user.id);
    if(availability.error) throw availability.error;
  }
}

export function saveDoctorData(name,value) {
  const uid=getCurrentUser()?.id;
  const task=saveQueue.then(async()=>{
    if(!uid||getCurrentUser()?.id!==uid)return false;
    try {
      if(loadingPromise)await loadingPromise;
      if(getCurrentUser()?.id!==uid)return false;
      const previous=loadDoctorData(name);
      if(name==='consultations')await persistConsultations(previous,value);
      else if(name==='diseases')await persistDiseases(previous,value);
      else if(name==='appointments')await persistAppointments(previous,value);
      else if(name==='notifications')await persistNotifications(previous,value);
      else if(name==='settings')await persistSettings(value);
      else throw new Error('قسم غير مدعوم للحفظ.');
      if(getCurrentUser()?.id!==uid)return false;
      cache[name]=value;emit(name);announceRefresh();return true;
    }catch(error){if(getCurrentUser()?.id===uid)mutationFailed(error);return false;}
  });
  saveQueue=task.catch(()=>false);return task;
}
function resetDoctorCache(uid) {
  epoch++;activeUserId=uid||null;loadedFor=null;loadingPromise=null;
  for(const name of Object.keys(cache))cache[name]=name==='settings'?{}:[];
  emit('all');
}
if(typeof window!=='undefined') window.addEventListener('tibyan:auth-changed',()=>{
  if(activeUserId!==getCurrentUser()?.id)resetDoctorCache(getCurrentUser()?.id||null);
});
export function useDoctorRevision() {
  const [,setRevision]=useState(0);
  useEffect(()=>subscribeDoctorData(()=>setRevision(x=>x+1)),[]);
}

export function updateDoctorData(name, updater) {
  const current = loadDoctorData(name);
  return saveDoctorData(name, updater(current));
}

export function subscribeDoctorData(callback) {
  if (typeof window === 'undefined') return () => {};
  const handler = (event) => callback(event.detail);
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}

export async function refreshDoctorData() {
  return initializeDoctorData(true);
}
