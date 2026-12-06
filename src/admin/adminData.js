import { supabase } from '../lib/supabaseClient.js';
import { businessDate } from '../lib/businessDate.js';

const SOURCES = [
  ['profiles', 'المستخدمون'],
  ['doctor_profiles', 'الأطباء'],
  ['pharmacies', 'الصيدليات'],
  ['consultations', 'الاستشارات'],
  ['appointments', 'المواعيد'],
  ['nutrition_requests', 'طلبات التغذية'],
  ['labs', 'المختبرات'],
  ['tibyan_facilities', 'العيادات والمختبرات الجديدة'],
  ['pharmacy_orders', 'طلبات الصيدلية'],
  ['notifications', 'الإشعارات'],
];

const PAGE_SIZE = 250;
const MAX_PAGES = 100;

function rowDate(row) {
  const value = row?.created_at || row?.updated_at || row?.scheduled_date || row?.last_visit_at || row?.date;
  const parsed = value ? new Date(value) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
}

function sortNewest(rows) {
  return [...(rows || [])].sort((a, b) => (rowDate(b)?.getTime() || 0) - (rowDate(a)?.getTime() || 0));
}

async function readTable(table) {
  const key = table === 'doctor_profiles' ? 'user_id' : 'id';
  const rows = [];
  const seen = new Set();
  let cursor = null;
  try {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      // Keyset pagination keeps inserts/deletes in earlier pages from shifting
      // the remaining results. doctor_profiles is keyed by user_id, not id.
      let query = supabase.from(table).select(table==='tibyan_facilities'?'id,owner_user_id,kind,approval_status,created_at':'*', { count: 'exact' }).order(key, { ascending: true }).limit(PAGE_SIZE);
      if (cursor != null) query = query.gt(key, cursor);
      const response = await query;
      if (response.error) throw response.error;
      const batch = response.data || [];
      if (!Array.isArray(batch)) throw new Error('تعذر التأكد من اكتمال بيانات المصدر.');
      for (const row of batch) {
        const id = row?.[key];
        if (id == null || seen.has(String(id))) throw new Error('تعذر إكمال القراءة بترتيب ثابت. أعد تحديث البيانات.');
        seen.add(String(id));
        rows.push(row);
      }
      const remainingCount = typeof response.count === 'number' ? response.count : null;
      if ((remainingCount != null && remainingCount <= batch.length) || (remainingCount == null && batch.length < PAGE_SIZE)) {
        return { table, rows, loadedCount: rows.length, complete: true, error: null };
      }
      if (!batch.length) throw new Error('لم يُرجع المصدر جميع السجلات المطلوبة. أعد تحديث البيانات.');
      const nextCursor = batch[batch.length - 1]?.[key];
      if (nextCursor === cursor) throw new Error('توقفت قراءة المصدر قبل اكتمالها. أعد تحديث البيانات.');
      cursor = nextCursor;
    }
    throw new Error('تجاوز المصدر حد القراءة الآمن لهذه اللوحة. لم تُعرض أعداد جزئية؛ يلزم تضييق مصدر البيانات أو توفير تقرير مخصص.');
  } catch (error) {
    // A partial list must never masquerade as a complete dashboard count.
    return { table, rows: [], loadedCount: rows.length, complete: false, error };
  }
}

export async function fetchAdminSnapshot() {
  const settled = await Promise.all(SOURCES.map(([table]) => readTable(table)));
  const byTable = Object.fromEntries(settled.map((result) => [result.table, sortNewest(result.rows)]));
  const facilityRoles = new Map((byTable.tibyan_facilities||[]).map(f=>[f.owner_user_id,f.kind==='clinic'?'clinic_owner':'lab_owner']));
  byTable.profiles=(byTable.profiles||[]).map(row=>({...row,facility_role:row.role==='patient'?facilityRoles.get(row.id)||null:null}));
  const errors = settled
    .filter((result) => result.error)
    .map((result) => ({
      table: result.table,
      label: SOURCES.find(([table]) => table === result.table)?.[1] || result.table,
      message: result.error?.message || 'تعذر قراءة المصدر',
      partial: result.loadedCount > 0,
      loadedCount: result.loadedCount,
    }));

  return {
    ...byTable,
    sourceCount: SOURCES.length,
    connectedCount: SOURCES.length - errors.length,
    errors,
    partialTables: settled.filter((result) => !result.complete && result.loadedCount > 0).map((result) => result.table),
    sourceMeta: Object.fromEntries(settled.map((result) => [result.table, {
      complete: result.complete,
      rowCount: result.complete ? result.rows.length : null,
      loadedCount: result.loadedCount,
    }])),
    refreshedAt: new Date().toISOString(),
  };
}

export function getRowDate(row) {
  return rowDate(row);
}

export function groupLastSevenDays(rows) {
  const today = new Date(`${businessDate()}T12:00:00Z`);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(today.getUTCDate() - (6 - index));
    return {
      key: date.toISOString().slice(0, 10),
      label: date.toLocaleDateString('ar-SA', { weekday: 'short', timeZone: 'Asia/Riyadh' }),
      date,
      value: 0,
    };
  });
  const map = new Map(days.map((day) => [day.key, day]));
  (rows || []).forEach((row) => {
    const date = rowDate(row);
    if (!date) return;
    const key = businessDate(date);
    if (map.has(key)) map.get(key).value += 1;
  });
  return days;
}

export function countRecent(rows, days = 7, offsetDays = 0) {
  const end = new Date(`${businessDate()}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() - offsetDays);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days + 1);
  const endKey = end.toISOString().slice(0, 10);
  const startKey = start.toISOString().slice(0, 10);
  return (rows || []).filter((row) => {
    const date = rowDate(row);
    const key = date ? businessDate(date) : '';
    return key && key >= startKey && key <= endKey;
  }).length;
}

export function percentageChange(current, previous) {
  if (!previous && !current) return 0;
  if (!previous) return 100;
  return Math.round(((current - previous) / previous) * 100);
}
