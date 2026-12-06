// Heuristic technical checks, not clinical image quality validation.
export function measurePixels(rgba, width, height, originalWidth = width, originalHeight = height) {
  if (width < 3 || height < 3 || rgba.length !== width * height * 4) throw new Error('صورة غير قابلة للقياس.');
  const n = width * height, gray = new Float32Array(n);
  let sum = 0, dark = 0, bright = 0;
  for (let i=0;i<n;i++) {
    const j=i*4, y=.299*rgba[j]+.587*rgba[j+1]+.114*rgba[j+2];
    gray[i]=y; sum+=y; if(y<20) dark++; if(y>245) bright++;
  }
  let lapSum=0, lapSq=0, count=0;
  for(let y=1;y<height-1;y++) for(let x=1;x<width-1;x++) {
    const i=y*width+x, v=4*gray[i]-gray[i-1]-gray[i+1]-gray[i-width]-gray[i+width];
    lapSum+=v; lapSq+=v*v; count++;
  }
  const mean=sum/n, variance=Math.max(0,lapSq/count-(lapSum/count)**2);
  const lightOK=mean>=40 && mean<=225 && dark/n<.7 && bright/n<.7;
  const sharpOK=variance>=12;
  const sizeOK=Math.min(originalWidth,originalHeight)>=224;
  return { pass:lightOK&&sharpOK&&sizeOK, score:null,
    light:lightOK?'مقبولة مبدئيًا':mean<40||dark/n>=.7?'إضاءة منخفضة':'إضاءة مرتفعة',
    sharp:sharpOK?'تفاصيل ظاهرة':'تفاصيل قليلة / احتمال ضبابية',
    frame:`${originalWidth} × ${originalHeight}`, lightOK, sharpOK, sizeOK,
    mean:Math.round(mean), variance:Math.round(variance) };
}
export async function decodePhoto(src) {
  if(typeof src!=='string' || !src.startsWith('data:image/')) throw new Error('اختر صورة محلية صالحة.');
  const image=new Image();
  image.src=src;
  await image.decode();
  if(!image.naturalWidth || !image.naturalHeight || image.naturalWidth*image.naturalHeight>50000000) throw new Error('أبعاد الصورة غير مناسبة. اختر صورة أصغر.');
  return image;
}
export function photoPixels(image, width, height) {
  const canvas=document.createElement('canvas'); canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx) throw new Error('المتصفح لا يدعم معالجة الصور.');
  ctx.fillStyle='#fff'; ctx.fillRect(0,0,width,height);
  ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,0,0,width,height);
  return ctx.getImageData(0,0,width,height).data;
}
export async function checkPhotoQuality(src) {
  const image=await decodePhoto(src);
  const scale=Math.min(1,320/Math.max(image.naturalWidth,image.naturalHeight));
  const w=Math.max(3,Math.round(image.naturalWidth*scale)), h=Math.max(3,Math.round(image.naturalHeight*scale));
  return measurePixels(photoPixels(image,w,h),w,h,image.naturalWidth,image.naturalHeight);
}


// Strip the alpha channel after the existing browser resize. No original file or EXIF is uploaded.
export function packSkinRgb(rgba) {
  if (!rgba || rgba.length !== 224 * 224 * 4) throw new Error('بيانات الصورة غير مطابقة.');
  const rgb = new Uint8Array(224 * 224 * 3);
  for (let i = 0; i < 224 * 224; i++) {
    rgb[i * 3] = rgba[i * 4];
    rgb[i * 3 + 1] = rgba[i * 4 + 1];
    rgb[i * 3 + 2] = rgba[i * 4 + 2];
  }
  return rgb;
}
