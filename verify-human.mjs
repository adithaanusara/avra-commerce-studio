import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { decodeHuman, deformHuman } from './dist/human-shape.js';

const metadata=JSON.parse(await fs.readFile('dist/assets/human/human.json','utf8'));
const file=await fs.readFile('dist/assets/human/human.bin');
const asset=decodeHuman(metadata,file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength));
assert.deepEqual(asset.parts.map(p=>p.name),['body','eyes','brows','lashes','ponytail','short-hair']);
const base={height:175,shoulders:38,chest:88,waist:68,hips:94,arm:56,inseam:78};
for(const type of ['female','male'])for(const height of [120,175,230]){
 const values=Object.fromEntries(Object.entries(base).map(([key,value])=>[key,key==='height'?height:value*height/175]));
 const start=performance.now(),bounds=deformHuman(asset,values,type);
 assert(bounds.min[1]>-.025,'Feet should remain on the floor');assert(bounds.max[1]>height/100-.04&&bounds.max[1]<height/100*1.09,'Head/hair height should follow height input');
 for(const p of asset.parts){
  assert([...p.position].every(Number.isFinite),`Non-finite ${p.name} geometry`);
  const index=p.name==='body'?p[type+'Index']:p.index;
  assert(index.every(i=>i<p.count),`Out-of-range ${p.name} face index`);
  for(let i=0;i<p.count;i++){const w=p.weights.slice(i*4,i*4+4).reduce((a,b)=>a+b,0);assert(Math.abs(w-1)<.0001,'Skinning weights must sum to one');}
 }
 console.log(JSON.stringify({type,height,milliseconds:Math.round(performance.now()-start),bounds:{min:bounds.min,max:bounds.max}}));
}
await fs.mkdir('qa-output',{recursive:true});
for(const type of ['female','male']){
 const bounds=deformHuman(asset,base,type);
 const parts=bounds.parts.filter(p=>p.visibleNow).map(p=>({name:p.name,position:[...p.position],uv:[...p.uv],index:[...(p.name==='body'?p[type+'Index']:p.index)],skinCount:p[type+'SkinCount'],texture:p.name==='body'?p.texture[type]:p.texture}));
 await fs.writeFile(`qa-output/${type}-detailed.json`,JSON.stringify({type,parts}));
}
deformHuman(asset,base,'female');const body=asset.parts[0],before=body.position.slice();
deformHuman(asset,{...base,waist:100,hips:125,chest:115,arm:70},'female');let difference=0;for(let i=0;i<before.length;i++)difference+=Math.abs(before[i]-body.position[i]);assert(difference>100,'Measurements should visibly deform the base model');
assert(body.femaleGarmentFaces>0&&body.maleGarmentFaces>0,'Both body models must include opaque underwear coverage');
console.log('PASS: detailed model topology, clothing groups, measurements, normalized weights, height, feet and visible accessory selection.');
