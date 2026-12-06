import { existsSync, readFileSync, statSync, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const model=resolve(root,'server_models/skin');
try {
  for (const p of ['public/tibyan-ai/model','public/tibyan-ai/runtime','public/tibyan-ai/skin.worker.js']) {
    if (existsSync(resolve(root,p))) throw new Error('Old public skin assets still exist. Run npm run skin:migrate.');
  }
  for (const p of ['model_quantized.onnx','manifest.json','config.json','preprocessor_config.json','LICENSE.txt','NOTICE.txt']) if (!existsSync(resolve(model,p))) throw new Error('Missing server_models/skin/'+p+'; run npm run skin:migrate using your original model.');
  const meta=JSON.parse(readFileSync(resolve(model,'manifest.json'),'utf8'));
  const file=resolve(model,'model_quantized.onnx');
  if (statSync(file).size !== meta.bytes || !/^[a-f0-9]{64}$/i.test(meta.sha256 || '')) throw new Error('Model manifest size or SHA-256 is invalid.');
  const hash=createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest('hex')!==meta.sha256.toLowerCase()) throw new Error('Model SHA-256 mismatch. Restore original model.');
  console.log('Tibyan: server model verified; no browser model assets.');
} catch (error) {console.error('Tibyan build:',error.message);process.exitCode=1;}
