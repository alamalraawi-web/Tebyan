import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';

const initialState = {
  counts: {
    users: 0,
    patients: 0,
    doctors: 0,
    pharmacies: 0,
    appointments: 0,
    consultations: 0,
    orders: 0,
    unreadNotifications: 0,
  },
  recentUsers: [],
  recentAppointments: [],
  recentConsultations: [],
  recentOrders: [],
  health: [],
  loadedAt: null,
};

async function countTable(table, filters = []) {
  let query = supabase.from(table).select('id', { count: 'exact', head: true });
  for (const [method, column, value] of filters) query = query[method](column, value);
  const { count, error } = await query;
  if (error) throw error;
  return Number(count || 0);
}

async function safe(label, operation, fallback) {
  try {
    return { label, ok: true, value: await operation() };
  } catch (error) {
    return { label, ok: false, value: fallback, error: error?.message || String(error) };
  }
}

export async function fetchAdminOverview() {
  const tasks = await Promise.all([
    safe('المستخدمون', () => countTable('profiles'), 0),
    safe('المرضى', () => countTable('profiles', [['eq', 'role', 'patient']]), 0),
    safe('الأطباء', () => countTable('profiles', [['eq', 'role', 'doctor']]), 0),
    safe('الصيدليات', () => countTable('pharmacies'), 0),
    safe('المواعيد', () => countTable('appointments'), 0),
    safe('الاستشارات', () => countTable('consultations'), 0),
    safe('الطلبات', () => countTable('pharmacy_orders'), 0),
    safe('الإشعارات غير المقروءة', () => countTable('notifications', [['is', 'read_at', null]]), 0),
    safe('آخر المستخدمين', async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id,full_name,role,city,account_status,created_at')
        .order('created_at', { ascending: false })
        .limit(6);
      if (error) throw error;
      return data || [];
    }, []),
    safe('آخر المواعيد', async () => {
      const { data, error } = await supabase
        .from('appointments')
        .select('id,booking_number,patient_name,scheduled_date,scheduled_time,status,channel')
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) throw error;
      return data || [];
    }, []),
    safe('آخر الاستشارات', async () => {
      const { data, error } = await supabase
        .from('consultations')
        .select('id,consultation_number,patient_name,topic,status,priority,created_at')
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) throw error;
      return data || [];
    }, []),
    safe('آخر طلبات الصيدلية', async () => {
      const { data, error } = await supabase
        .from('pharmacy_orders')
        .select('id,order_number,customer_name,status,total,currency,created_at')
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) throw error;
      return data || [];
    }, []),
  ]);

  const [users, patients, doctors, pharmacies, appointments, consultations, orders, unread, recentUsers, recentAppointments, recentConsultations, recentOrders] = tasks;

  return {
    counts: {
      users: users.value,
      patients: patients.value,
      doctors: doctors.value,
      pharmacies: pharmacies.value,
      appointments: appointments.value,
      consultations: consultations.value,
      orders: orders.value,
      unreadNotifications: unread.value,
    },
    recentUsers: recentUsers.value,
    recentAppointments: recentAppointments.value,
    recentConsultations: recentConsultations.value,
    recentOrders: recentOrders.value,
    health: tasks.slice(0, 8).map(({ label, ok, error }) => ({ label, ok, error })),
    loadedAt: new Date().toISOString(),
  };
}

export function useAdminOverview() {
  const [state, setState] = useState(initialState);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (background = false) => {
    background ? setRefreshing(true) : setLoading(true);
    setError('');
    try {
      const next = await fetchAdminOverview();
      setState(next);
      if (next.health.some((item) => !item.ok)) {
        setError('بعض المؤشرات لم تُحمّل بسبب صلاحيات قاعدة البيانات، بينما بقية اللوحة تعمل بشكل طبيعي.');
      }
    } catch (loadError) {
      setError(loadError?.message || 'تعذر تحميل بيانات لوحة التحكم.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(false); }, [load]);

  return { ...state, loading, refreshing, error, refresh: () => load(true) };
}
