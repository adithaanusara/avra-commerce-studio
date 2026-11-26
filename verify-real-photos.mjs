import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { measurePose, scaleMeasurements } from './dist/pose-measurements.js';

// Feed actual model outputs for real image files into the production JS reader.
// The native CPU task is used to obtain the fixtures; no mask/landmark mocks.
const directory=path.resolve(process.argv[2]||'qa-output/native');
const ratios={};
for(const view of ['front','side']){
 const meta=JSON.parse(await fs.readFile(path.join(directory,`${view}.json`),'utf8'));
 const bytes=await fs.readFile(path.join(directory,`${view}-mask.f32`));
 const mask=new Float32Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 ratios[view]=measurePose({landmarks:meta.landmarks,segmentationMasks:[{width:meta.width,height:meta.height,getAsFloat32Array:()=>mask}]},view);
 for(const id of ['chest','waist','hips','shoulders','arm','inseam'])assert(Number.isFinite(ratios[view][id])&&ratios[view][id]>0,`${view}: missing ${id}`);
 console.log(JSON.stringify({view,mask:[meta.width,meta.height],foregroundPixels:meta.foregroundPixels,milliseconds:Math.round(meta.milliseconds),frame:ratios[view].quality.frame,warnings:ratios[view].quality.messages}));
}
const circumference=(width,depth)=>{const a=width/2,b=depth/2;return Math.PI*(3*(a+b)-Math.sqrt((3*a+b)*(a+3*b)));};
for(const height of [160,175]){
 const front=scaleMeasurements(ratios.front,height),side=scaleMeasurements(ratios.side,height);
 const values={height,shoulders:front.shoulders,chest:circumference(front.chest,side.chest),waist:circumference(front.waist,side.waist),hips:circumference(front.hips,side.hips),arm:front.arm,inseam:front.inseam};
 for(const [id,min,max]of [['shoulders',28,62],['chest',60,155],['waist',45,150],['hips',65,160],['arm',35,90],['inseam',45,115]])assert(values[id]>=min&&values[id]<=max,`Profile field outside UI range: ${id}=${values[id]}`);
 console.log(JSON.stringify({height,measurements:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Math.round(v*10)/10]))}));
}
console.log('PASS: both actual sample image outputs produce a complete profile at 160 cm and 175 cm.');
