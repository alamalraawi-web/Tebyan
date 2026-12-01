import { AdminAccountsError, accountError } from './admin-accounts-service.js';

const BODY_LIMIT = 16 * 1024;

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Authorization');
  res.end(JSON.stringify(data));
}

export function createAdminAccountsHandler({ getService }) {
  return async function adminAccountsHandler(req, res) {
    try {
      if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        throw new AdminAccountsError('METHOD_NOT_ALLOWED', 'طريقة الطلب غير مدعومة.', 405);
      }
      const authHeader = req.headers?.authorization;
      const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+([^\s]+)$/i) : null;
      if (!match) throw new AdminAccountsError('AUTH_REQUIRED', 'سجّل الدخول بحساب إدارة مخول أولًا.', 401);
      const origin = req.headers?.origin;
      if (origin) {
        let validOrigin = false;
        try {
          const parsed = new URL(origin);
          validOrigin = ['http:', 'https:'].includes(parsed.protocol) && parsed.host.toLowerCase() === String(req.headers?.host || '').toLowerCase();
        } catch { validOrigin = false; }
        if (!validOrigin) throw new AdminAccountsError('ORIGIN_DENIED', 'يجب تنفيذ العملية من داخل الموقع.', 403);
      }
      const url = new URL(req.url || '/api/admin-accounts', 'http://localhost');
      const service = await getService();
      let result;
      if (req.method === 'GET') {
        const action = url.searchParams.get('action') || 'capabilities';
        if (action === 'capabilities') result = await service.capabilities(match[1]);
        else if (action === 'account') result = await service.account(match[1], url.searchParams.get('id'));
        else throw new AdminAccountsError('INVALID_REQUEST', 'طلب المعلومات غير مدعوم.', 400);
      } else {
        if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers?.['content-type'] || ''))) throw new AdminAccountsError('INVALID_CONTENT_TYPE', 'صيغة الطلب يجب أن تكون JSON.', 415);
        let body = req.body;
        try {
          const encoded = typeof body === 'string' ? body : JSON.stringify(body);
          if (typeof encoded !== 'string' || Buffer.byteLength(encoded, 'utf8') > BODY_LIMIT) throw new AdminAccountsError('INVALID_REQUEST', 'بيانات الطلب مفقودة أو أكبر من الحد المسموح.', 400);
          if (typeof body === 'string') body = JSON.parse(body);
        } catch (error) {
          if (error instanceof AdminAccountsError) throw error;
          throw new AdminAccountsError('INVALID_REQUEST', 'بيانات الطلب غير صالحة.', 400);
        }
        result = await service.execute(match[1], body);
      }
      return send(res, 200, result);
    } catch (rawError) {
      const error = accountError(rawError);
      if (error.retryable) res.setHeader('Retry-After', error.code === 'OPERATION_BUSY' ? '2' : '5');
      return send(res, error.status || 500, {
        ok: false, code: error.code, error: error.message, retryable: Boolean(error.retryable),
        ...(error.operationId ? { operationId: error.operationId } : {}),
        ...(error.account ? { account: error.account } : {}),
        ...(error.targetId ? { targetId: error.targetId } : {}),
      });
    }
  };
}
