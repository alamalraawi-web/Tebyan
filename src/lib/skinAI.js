import { decodePhoto, photoPixels } from './imageQuality.js';
import { describeScores } from './skinDiseases.js';

// This flag is a build-time safety switch for educational preview deployments only.
export const skinDemoEnabled = import.meta.env.VITE_TIBYAN_SKIN_DEMO === 'true';
let worker = null;
let busy = false;
let generation=0;
let cancelCurrent = null;

export function cancelSkinAnalysis() {
  generation++;
  busy=false;
  if(cancelCurrent) cancelCurrent();
  if(worker) worker.terminate();
  worker=null;
}

export async function analyzeSkinPhoto(src, onStage = () => {}) {
  if (!skinDemoEnabled) throw new Error('التجربة التعليمية غير مفعلة في هذا الإصدار.');
  if(busy) throw new Error('يوجد تحليل قيد التنفيذ.');
  busy=true;
  const token=++generation;
  try {
    if(!window.Worker || !window.WebAssembly) throw new Error('المتصفح لا يدعم النموذج المحلي. جرّب Chrome أو Edge حديثًا.');
    const image=await decodePhoto(src);
    if(token!==generation) throw new Error("تم إلغاء التحليل.");
    // Original processor: RGB, resize 224x224, rescale /255, mean/std 0.5.
    const pixels=photoPixels(image,224,224);
    const input=new Float32Array(3*224*224), n=224*224;
    for(let i=0;i<n;i++) for(let c=0;c<3;c++) input[c*n+i]=pixels[i*4+c]/127.5-1;
    const workerURL=new URL(`${import.meta.env.BASE_URL}tibyan-ai/skin.worker.js`,window.location.origin);
    if(!worker) worker=new Worker(workerURL,{name:'tibyan-skin-research',type:'module'});
    const activeWorker=worker;
    const scores=await new Promise((resolve,reject)=>{
      let timer;
      const cleanup=()=>{ clearTimeout(timer); activeWorker.removeEventListener('message',message); activeWorker.removeEventListener('error',error); cancelCurrent=null; };
      const fail=(msg)=>{cleanup();activeWorker.terminate(); if(worker===activeWorker) worker=null; reject(new Error(msg));};
      function message(e) {
        const data=e.data;
        if(data.type==='stage') onStage(data.text);
        else if(data.type==='result'){cleanup();resolve(data.scores);}
        else if(data.type==='error') fail(data.message);
      }
      function error(){fail('تعذر تشغيل محرك الذكاء الاصطناعي. تحقق من تثبيت الملفات وتوافق المتصفح.');}
      cancelCurrent=()=>fail('تم إلغاء التحليل.');
      activeWorker.addEventListener('message',message);
      activeWorker.addEventListener('error',error);
      timer=setTimeout(()=>fail('استغرق التحليل وقتًا طويلًا. تحقق من الاتصال والذاكرة وحاول مجددًا.'),300000);
      try { activeWorker.postMessage({input:input.buffer},[input.buffer]); } catch { fail("تعذر نقل الصورة إلى محرك التحليل."); }
    });
    return describeScores(scores);
  } finally {if(token===generation) busy=false;}
}
