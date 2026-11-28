import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {evaluateDress,fitDress} from './dist/dress-fit.js';
import {analyzeGarmentImage} from './dist/garment-fit.js';
import {decodeHuman,deformHuman} from './dist/human-shape.js';
const body={height:175,chest:94,waist:82,hips:98,shoulders:42,arm:59,inseam:80},dress={chest:104,waist:90,hips:108,hem:160,length:105,fabric:'woven'};
test('frocks compare bust, waist and hips independently and require usable length and hem',()=>{
 assert(evaluateDress(body,dress).canApply);
 for(const key of ['chest','waist','hips']){assert.equal(evaluateDress(body,{...dress,[key]:body[key]*.88}).canApply,false);assert.equal(evaluateDress(body,{...dress,[key]:body[key]*.96,fabric:'knit'}).canApply,true);}
 assert.equal(evaluateDress(body,{...dress,length:160}).canApply,false);assert.equal(evaluateDress(body,{...dress,hem:100}).canApply,false);assert.throws(()=>evaluateDress(body,{...dress,waist:NaN}),/waist/);
});
async function readAsset(root,name){const m=JSON.parse(await fs.readFile(`${root}/${name}.json`)),f=await fs.readFile(`${root}/${name}.bin`);return decodeHuman(m,f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength));}
test('real frock styles fit both bases, keep skirt seams welded and follow length/hem measurements',async()=>{
 const asset=await readAsset('dist/assets/garments','dresses'),human=await readAsset('dist/assets/human','human');
 for(const type of ['female','male'])for(const part of asset.parts){
  deformHuman(human,body,type);assert(fitDress(asset,part,body,{...dress,...(part.reference[type].sleeved?{sleeved:true,sleeve:35}:{})},type,human.parts[0]).canApply);assert([...part.position].every(Number.isFinite));assert(part.index.every(i=>i<part.count));
  const welded=new Map();for(let i=0;i<part.count;i++){const point=[...part.position.slice(i*3,i*3+3)],old=welded.get(part.weld[i]);if(old)assert(Math.hypot(...point.map((v,k)=>v-old[k]))<1e-7);else welded.set(part.weld[i],point);}
  const bounds=()=>{let y=Infinity,x=0;for(let i=0;i<part.count;i++){y=Math.min(y,part.position[i*3+1]);if(part[type][i*3+1]<part.reference[type].hem+.02)x=Math.max(x,Math.abs(part.position[i*3]));}return {y,x};};
  const before=bounds();fitDress(asset,part,body,{...dress,length:125,hem:210,...(part.reference[type].sleeved?{sleeved:true,sleeve:35}:{})},type,human.parts[0]);const after=bounds();assert(Math.abs(before.y-after.y-.2)<.015,'Length should lower hem by entered 20cm');assert(after.x>before.x*1.15,'Larger hem should widen skirt');
  for(let i=0;i<part.count;i++)if(part[type][i*3+1]<asset.models[type].levels.waist-.01&&!Array.from({length:4},(_,q)=>part.regions[i*4+q]>=2&&part.regions[i*4+q]<=7&&part.weights[i*4+q]>.15).some(Boolean))for(let q=0;q<4;q++)if(part.weights[i*4+q]>.001)assert.equal(part.regions[i*4+q],0,'Skirt must surround both legs instead of following independent legs');
 }
});
test('a narrow strappy frock keeps its upper bodice in the automatic crop',()=>{
 const width=120,height=180,data=new Uint8ClampedArray(width*height*4).fill(255),paint=(x0,y0,x1,y1)=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)data.set([150,35,70,255],(y*width+x)*4);};paint(43,15,47,60);paint(73,15,77,60);paint(38,40,82,90);paint(25,90,95,120);paint(10,120,110,175);const result=analyzeGarmentImage({width,height,data},'dress');assert(result.detected);assert(result.crop.top<.12,'Keep shoulder straps, not just the widest skirt region');
});

test('sleeved frocks follow measured short, three-quarter and long cuffs on both arm chains',async()=>{
 const asset=await readAsset('dist/assets/garments','dresses'),human=await readAsset('dist/assets/human','human'),part=asset.parts.find(p=>p.name==='sleeved');
 for(const type of ['female','male'])for(const b of [body,{height:148,chest:71.5,waist:56,hips:77.5,shoulders:31.5,arm:39.5,inseam:58}]){
  const frames=deformHuman(human,b,type).armFrames,j=asset.models[type].joints;
  const g={chest:b.chest+8,waist:b.waist+8,hips:b.hips+10,hem:b.hips+30,length:90,fabric:'woven',sleeved:true};
  assert.throws(()=>fitDress(asset,part,b,g,type,human.parts[0]),/sleeve length/);
  const projected=(p,r)=>{const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>a.map((x,i)=>x-b[i]);let best=null;for(const [a,end,offset]of [[r.shoulder,r.elbow,0],[r.elbow,r.wrist,Math.hypot(...sub(r.elbow,r.shoulder))]]){const d=sub(end,a),len=Math.hypot(...d),t=dot(sub(p,a),d)/len,near=a.map((x,i)=>x+d[i]*Math.max(0,Math.min(len,t))/len),distance=Math.hypot(...sub(p,near));if(!best||distance<best.distance)best={distance,along:offset+t};}return best.along;};
  let previous=0;
  for(const sleeve of [14,b.arm*.75,b.arm*.98]){
   assert(fitDress(asset,part,b,{...g,sleeve},type,human.parts[0]).canApply);
   const ends=[];for(const [side,regions]of [['L',[2,3,4]],['R',[5,6,7]]]){const candidates=[];for(let i=0;i<part.count;i++){let weight=0;for(let q=0;q<4;q++)if(regions.includes(part.regions[i*4+q]))weight+=part.weights[i*4+q];if(weight>.8)candidates.push(projected([...part.position.slice(i*3,i*3+3)],frames[side]));}candidates.sort((a,b)=>a-b);ends.push(candidates.at(-1));}
   for(const end of ends)assert(Math.abs(end-sleeve/100)<.025,`${type} cuff follows ${sleeve} cm, got ${end*100}`);
   assert(ends[0]>previous+.03);previous=ends[0];
  }
 }
});
