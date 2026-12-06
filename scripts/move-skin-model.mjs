import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = p => resolve(root,p);
const source = at('public/tibyan-ai/model');
const target = at('server_models/skin');
const required = ['model_quantized.onnx','manifest.json','config.json','preprocessor_config.json','LICENSE.txt','NOTICE.txt'];
try {
  if (existsSync(source) && existsSync(target)) throw new Error('Both model directories exist. Resolve the conflict without overwriting any model.');
  const current = existsSync(target) ? target : source;
  for (const file of required) if (!existsSync(resolve(current,file))) throw new Error('Missing model file: '+file);
  const backups = ['skin.worker.js','runtime'];
  for (const file of backups) if (existsSync(at('public/tibyan-ai/'+file)) && existsSync(at('skin-local-backup/'+file))) throw new Error('Backup conflict: '+file);
  if (current === source) { mkdirSync(dirname(target),{recursive:true}); renameSync(source,target); }
  for (const file of backups) if (existsSync(at('public/tibyan-ai/'+file))) {
    mkdirSync(at('skin-local-backup'),{recursive:true});
    renameSync(at('public/tibyan-ai/'+file),at('skin-local-backup/'+file));
  }
  console.log('Skin model is in server_models/skin. Old browser runtime is backed up outside public.');
} catch (error) { console.error('Skin migration stopped:',error.message); process.exitCode=1; }
