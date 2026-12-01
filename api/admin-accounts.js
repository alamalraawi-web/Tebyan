import { createClient } from '@supabase/supabase-js';
import { AdminAccountsError, createAdminAccountsService } from '../server/admin-accounts-service.js';
import { createAdminAccountsHandler } from '../server/admin-accounts-handler.js';

let cached = null;

function getService() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const rootId = process.env.TIBYAN_ADMIN_ROOT_ID;
  if (!url || !key || !rootId) throw new AdminAccountsError('ADMIN_SETUP_REQUIRED', 'إدارة الحسابات تحتاج إعداد SUPABASE_URL ومفتاح Supabase الخاص بالخادم وTIBYAN_ADMIN_ROOT_ID في إعدادات الاستضافة.', 503);
  let parsed;
  try { parsed = new URL(url); } catch { throw new AdminAccountsError('ADMIN_SETUP_REQUIRED', 'عنوان Supabase في إعدادات الخادم غير صالح.', 503); }
  if (!['https:', 'http:'].includes(parsed.protocol) || (parsed.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(parsed.hostname))) throw new AdminAccountsError('ADMIN_SETUP_REQUIRED', 'استخدم عنوان Supabase آمنًا في إعدادات الخادم.', 503);
  if (!cached || cached.url !== url || cached.key !== key || cached.rootId !== rootId) {
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, options = {}) => fetch(input, { ...options, signal: AbortSignal.timeout(20000) }) },
    });
    cached = { url, key, rootId, service: createAdminAccountsService({ client, rootId, fingerprintSecret: key }) };
  }
  return cached.service;
}

export default createAdminAccountsHandler({ getService });
