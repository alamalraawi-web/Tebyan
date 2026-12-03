/* Dedicated worker: all image pixels stay on the user's device. */
let session;
let ort;
const stage=text=>self.postMessage({type:'stage',text});
async function loadSession(){
  if(session) return session;
  stage('جاري تهيئة محرك ONNX المحلي…');
  try {
    ort=await import('./runtime/ort.wasm.min.mjs');
    ort.env.wasm.numThreads=1;
    ort.env.wasm.proxy=false;
    ort.env.wasm.wasmPaths=new URL('./runtime/',self.location.href).href;
  } catch {throw new Error('ملفات محرك ONNX غير موجودة أو غير متوافقة. أعد تشغيل npm install و npm run build.');}
  stage('جاري تحميل أوزان النموذج لأول مرة…');
  const expectedLabels=['Acne','Actinic Keratosis','Benign Tumors','Bullous','Candidiasis','Drug Eruption','Eczema','Infestations Bites','Lichen','Lupus','Moles','Psoriasis','Rosacea','Seborrh Keratoses','Skin Cancer','Sun Sunlight Damage','Tinea','Unknown Normal','Vascular Tumors','Vasculitis','Vitiligo','Warts'];
  const manifestRes=await fetch(new URL('./model/manifest.json',self.location.href),{cache:'default',credentials:'same-origin'});
  if(!manifestRes.ok || /text\/html/i.test(manifestRes.headers.get('content-type')||'')) throw new Error('ملفات النموذج غير موجودة. أكمل خطوة Colab أولًا.');
  const manifest=await manifestRes.json();
  if(manifest.source!=='LaurianeMD/vit-skin-disease' || manifest.format!=='onnx-int8' || JSON.stringify(manifest.labels)!==JSON.stringify(expectedLabels) || !/^[a-f0-9]{64}$/.test(manifest.sha256)) throw new Error('بيانات النموذج لا تطابق نسخة تبيان.');
  const modelURL=new URL('./model/model_quantized.onnx',self.location.href);
  // GET is for public static model weights only, no patient data is transmitted.
  const res=await fetch(modelURL,{cache:'default',credentials:'same-origin'});
  if(!res.ok || /text\/html/i.test(res.headers.get('content-type')||'')) throw new Error('أوزان النموذج غير موجودة. أكمل خطوة التحويل وانسخ الملف إلى public/tibyan-ai/model.');
  const bytes=await res.arrayBuffer();
  if(bytes.byteLength!==manifest.bytes || bytes.byteLength<1000000) throw new Error('ملف النموذج ناقص أو غير صالح.');
  if(!self.crypto?.subtle) throw new Error('يتطلب التحقق من النموذج اتصال HTTPS أو localhost.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(digest!==manifest.sha256) throw new Error('ملف الأوزان لا يطابق بصمته. أعد نسخه من ملف Colab.');
  stage('جاري تهيئة النموذج داخل الجهاز…');
  session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
  if(!session.inputNames.includes('pixel_values') || !session.outputNames.includes('logits')) {
    await session.release(); session=null; throw new Error('صيغة النموذج لا تطابق نموذج تبيان.');
  }
  return session;
}
self.onmessage=async ({data})=>{
  try{
    const model=await loadSession();
    stage('جاري تنفيذ التصنيف الفعلي للصورة…');
    const input=new ort.Tensor('float32',new Float32Array(data.input),[1,3,224,224]);
    const outputs=await model.run({pixel_values:input});
    const logits=Array.from(outputs.logits.data);
    if(logits.length!==22 || !logits.every(Number.isFinite)) throw new Error('النموذج أعاد مخرجات غير صالحة.');
    const max=Math.max(...logits), exps=logits.map(x=>Math.exp(x-max)), sum=exps.reduce((a,b)=>a+b,0);
    self.postMessage({type:'result',scores:exps.map(x=>x/sum)});
  }catch(error){self.postMessage({type:'error',message:error instanceof Error?error.message:'تعذر تنفيذ النموذج.'});}
};
