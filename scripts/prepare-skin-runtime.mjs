// Keep runtime assets aligned with the exact installed onnxruntime-web release.
import {mkdir, copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=path.join(root,'node_modules','onnxruntime-web','dist');
const target=path.join(root,'public','tibyan-ai','runtime');
await mkdir(target,{recursive:true});
for(const file of ['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm']) {
  await copyFile(path.join(source,file),path.join(target,file));
}
console.log('Tibyan: ONNX Runtime Web assets ready.');
