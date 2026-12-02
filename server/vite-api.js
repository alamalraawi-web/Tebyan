// Local development adapter for the same handlers Vercel runs in production.
// This module is imported by vite.config.js only; it is never client code.
const handlers = new Map([
  ['/api/admin-accounts', '/api/admin-accounts.js'],
  ['/api/chat', '/api/chat.js'],
]);

const serverEnvironment = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'TIBYAN_ADMIN_ROOT_ID',
  'GITHUB_TOKEN',
  'GITHUB_MODEL',
];

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readBody(req, maximum) {
  if (!['POST', 'PUT', 'PATCH'].includes(req.method)) return;
  const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    const error = new Error('أرسل البيانات بصيغة JSON.');
    error.status = 415;
    throw error;
  }
  if (Number(req.headers['content-length']) > maximum) {
    const error = new Error('حجم الطلب أكبر من المسموح.');
    error.status = 413;
    throw error;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maximum) {
      const error = new Error('حجم الطلب أكبر من المسموح.');
      error.status = 413;
      throw error;
    }
    chunks.push(buffer);
  }
  try {
    req.body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    const error = new Error('صيغة البيانات المرسلة غير صحيحة.');
    error.status = 400;
    throw error;
  }
}

export function tibyanApiPlugin(environment = {}) {
  return {
    name: 'tibyan-local-api',
    apply: 'serve',
    configureServer(server) {
      for (const name of serverEnvironment) {
        // loadEnv already gives process values priority over .env files.
        if (environment[name] != null) process.env[name] = environment[name];
      }
      if (!process.env.SUPABASE_URL && environment.VITE_SUPABASE_URL) {
        process.env.SUPABASE_URL = environment.VITE_SUPABASE_URL;
      }
      server.middlewares.use(async (req, res, next) => {
        const pathname = new URL(req.url || '/', 'http://localhost').pathname.replace(/\/$/, '');
        if (!pathname.startsWith('/api/') && pathname !== '/api') return next();
        const modulePath = handlers.get(pathname);
        if (!modulePath) return json(res, 404, { ok: false, code: 'API_NOT_FOUND', error: 'الخدمة المطلوبة غير موجودة.' });
        try {
          await readBody(req, pathname === '/api/chat' ? 128 * 1024 : 16 * 1024);
          const module = await server.ssrLoadModule(modulePath);
          await module.default(req, res);
        } catch (error) {
          if (!res.headersSent && !res.writableEnded) {
            const status = error?.status || 500;
            json(res, status, { ok: false, code: status === 500 ? 'API_ERROR' : 'API_REQUEST', error: status === 500 ? 'تعذر تشغيل الخدمة المحلية. أعد تشغيل المشروع وتحقق من إعداد الخادم.' : error.message });
          } else if (!res.writableEnded) res.end();
        }
      });
    },
  };
}
