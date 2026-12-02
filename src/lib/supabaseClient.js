import { createClient } from '@supabase/supabase-js';
import { IS_ADMIN_PORTAL } from './portalMode.js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Supabase غير مهيأ: أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY داخل ملف .env في جذر المشروع.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    ...(IS_ADMIN_PORTAL ? { storageKey: 'tibyan-admin-auth-v1' } : {}),
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
