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
  deformHuman(human,body,type);assert(fitDress(asset,part,body,dress,type,human.parts[0]).canApply);assert([...part.position].every(Number.isFinite));assert(part.index.every(i=>i<part.count));
  const welded=new Map();for(let i=0;i<part.count;i++){const point=[...part.position.slice(i*3,i*3+3)],old=welded.get(part.weld[i]);if(old)assert(Math.hypot(...point.map((v,k)=>v-old[k]))<1e-7);else welded.set(part.weld[i],point);}
  const bounds=()=>{let y=Infinity,x=0;for(let i=0;i<part.count;i++){y=Math.min(y,part.position[i*3+1]);if(part[type][i*3+1]<part.reference[type].hem+.02)x=Math.max(x,Math.abs(part.position[i*3]));}return {y,x};};
  const before=bounds();fitDress(asset,part,body,{...dress,length:125,hem:210},type,human.parts[0]);const after=bounds();assert(Math.abs(before.y-after.y-.2)<.015,'Length should lower hem by entered 20cm');assert(after.x>before.x*1.15,'Larger hem should widen skirt');
  for(let i=0;i<part.count;i++)if(part[type][i*3+1]<asset.models[type].levels.waist-.01)for(let q=0;q<4;q++)if(part.weights[i*4+q]>.001)assert.equal(part.regions[i*4+q],0,'Skirt must surround both legs instead of following independent legs');
 }
});
test('a narrow strappy frock keeps its upper bodice in the automatic crop',()=>{
 const width=120,height=180,data=new Uint8ClampedArray(width*height*4).fill(255),paint=(x0,y0,x1,y1)=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)data.set([150,35,70,255],(y*width+x)*4);};paint(43,15,47,60);paint(73,15,77,60);paint(38,40,82,90);paint(25,90,95,120);paint(10,120,110,175);const result=analyzeGarmentImage({width,height,data},'dress');assert(result.detected);assert(result.crop.top<.12,'Keep shoulder straps, not just the widest skirt region');
});
