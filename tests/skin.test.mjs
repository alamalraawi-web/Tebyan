import test from 'node:test';
import assert from 'node:assert/strict';
import {SKIN_CLASSES,describeScores} from '../src/lib/skinDiseases.js';
import {measurePixels} from '../src/lib/imageQuality.js';
import fs from 'node:fs';

test('22 unique labels match key original indices',()=>{
  assert.equal(SKIN_CLASSES.length,22);assert.equal(new Set(SKIN_CLASSES.map(x=>x.label)).size,22);
  assert.equal(SKIN_CLASSES[6].label,'Eczema');assert.equal(SKIN_CLASSES[7].label,'Infestations Bites');assert.equal(SKIN_CLASSES[17].label,'Unknown Normal');assert.equal(SKIN_CLASSES[21].label,'Warts');
});
test('top 3 ranked from actual vector, not fixed values',()=>{
  const scores=Array(22).fill(0);scores[6]=.42;scores[11]=.33;scores[21]=.25;
  assert.deepEqual(describeScores(scores).map(x=>x.id),[6,11,21]);
});
test('malformed output rejected',()=>{for(const a of [[],Array(22).fill(NaN),Array(22).fill(1),null])assert.throws(()=>describeScores(a));});
const pixels=(w,h,fn)=>Uint8ClampedArray.from({length:w*h*4},(_,i)=>i%4===3?255:fn(Math.floor(i/4)%w,Math.floor(i/4/w)));
test('quality: flat black rejected',()=>{const q=measurePixels(pixels(32,32,()=>0),32,32,320,320);assert.equal(q.pass,false);assert.equal(q.lightOK,false);assert.equal(q.sharpOK,false);});
test('quality: balanced texture accepted, undersized rejected',()=>{const data=pixels(32,32,(x,y)=>(x+y)%2?80:170);assert.equal(measurePixels(data,32,32,320,320).pass,true);assert.equal(measurePixels(data,32,32,100,320).pass,false);});
test('no timer based fake prediction in LabsPage',()=>{const code=fs.readFileSync(new URL('../src/pages/LabsPage.js',import.meta.url),'utf8');assert.ok(code.includes('await analyzeSkinPhoto'));assert.ok(!code.includes('confidence: "87%"'));assert.ok(!code.includes('analysisTimerRef'));assert.ok(code.includes('skinDemoEnabled'));});


import {packSkinRgb} from '../src/lib/imageQuality.js';
test('exact RGB upload size and channel order',()=>{
  const rgba=new Uint8ClampedArray(224*224*4);rgba.set([17,128,255,13,1,2,3,4]);
  const rgb=packSkinRgb(rgba);assert.equal(rgb.length,150528);assert.deepEqual([...rgb.slice(0,6)],[17,128,255,1,2,3]);
  assert.throws(()=>packSkinRgb(new Uint8Array(3)));
});
test('skin client uses server route, not browser model',()=>{
  const code=fs.readFileSync(new URL('../src/lib/skinAI.js',import.meta.url),'utf8');
  assert.ok(code.includes("fetch('/api/skin'"));assert.ok(!code.includes('new Worker('));assert.ok(!code.includes('WebAssembly'));
});
