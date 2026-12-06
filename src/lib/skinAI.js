import { decodePhoto, photoPixels, packSkinRgb } from './imageQuality.js';
import { describeScores } from './skinDiseases.js';
import { supabase } from './supabaseClient.js';

// Build-time visibility only; the API separately enforces authentication and its own preview gate.
export const skinDemoEnabled = import.meta.env.VITE_TIBYAN_SKIN_DEMO === 'true';
let active = null;

export function cancelSkinAnalysis() {
  if (active) active.abort();
  active = null;
}

export async function analyzeSkinPhoto(src, onStage = () => {}) {
  if (!skinDemoEnabled) throw new Error('التجربة التعليمية غير مفعلة في هذا الإصدار.');
  if (active) throw new Error('يوجد تحليل قيد التنفيذ.');
  const controller = new AbortController();
  active = controller;
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 75000);
  const ensureActive = () => { if (controller.signal.aborted || active !== controller) throw new Error('تم إلغاء التحليل.'); };
  try {
    onStage('جاري تجهيز الصورة…');
    const image = await decodePhoto(src);
    ensureActive();
    // Keep the same browser resize and RGB pixel values; send only 224x224 RGB bytes.
    const rgb = packSkinRgb(photoPixels(image, 224, 224));
    const { data, error } = await supabase.auth.getSession();
    ensureActive();
    if (error || !data?.session?.access_token) throw new Error('سجّل الدخول مجددًا لإجراء الفحص البحثي.');
    onStage('جاري تحليل الصورة على خادم تبيان…');
    const response = await fetch('/api/skin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Authorization': `Bearer ${data.session.access_token}`,
        'X-Tibyan-Research-Consent': '1'
      },
      body: rgb,
      cache: 'no-store',
      signal: controller.signal
    });
    ensureActive();
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('خدمة التحليل غير متاحة. تحقق من نشر /api/skin على Vercel.');
    }
    const result = await response.json();
    ensureActive();
    if (!response.ok || result?.ok !== true) {
      throw new Error(typeof result?.error === 'string' ? result.error : 'تعذر تشغيل الفحص البحثي.');
    }
    if (result.modelVersion !== 'vit-skin-q8-v1') throw new Error('إصدار النموذج غير مطابق. لم يتم إنشاء تقرير.');
    return describeScores(result.scores);
  } catch (error) {
    if (timedOut) throw new Error('استغرق الخادم وقتًا طويلًا. حاول مرة أخرى بعد قليل.');
    if (controller.signal.aborted) throw new Error('تم إلغاء التحليل.');
    if (error instanceof TypeError) throw new Error('تعذر الاتصال بخادم تبيان. تحقق من الإنترنت وحاول مجددًا.');
    throw error;
  } finally {
    clearTimeout(timer);
    if (active === controller) active = null;
  }
}
