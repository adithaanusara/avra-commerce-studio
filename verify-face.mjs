import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {assessFace,decodeFaceMap,projectFacePixels} from './dist/face-fit.js';
const reference=JSON.parse(await fs.readFile('source-assets/face-reference/male.json','utf8'));
test('one clear frontal face is accepted; missing, multiple, tiny and tilted faces are rejected',()=>{
 const p=reference.landmarks[0];assert.equal(assessFace(reference,780,1120).quality,'clear');
 assert.throws(()=>assessFace({landmarks:[]},780,1120),/No clear face/);
 assert.throws(()=>assessFace({landmarks:[p,p]},780,1120),/only one face/);
 assert.throws(()=>assessFace(reference,150,200),/too small/);
 const tilt=p.map(v=>({...v}));tilt[263].y+=.2;assert.throws(()=>assessFace({landmarks:[tilt]},780,1120),/head upright/);
 const smile=p.map(v=>({...v}));smile[14].y+=.07;assert.throws(()=>assessFace({landmarks:[smile]},780,1120),/lips gently closed/);
});
test('both actual head maps keep projected pixels and landmark references in bounds',async()=>{
 for(const type of ['male','female']){const meta=JSON.parse(await fs.readFile(`dist/assets/human/face-${type}.json`,'utf8')),file=await fs.readFile(`dist/assets/human/face-${type}.bin`),map=decodeFaceMap(meta,file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength));assert(map.count>100000);assert(map.pixels.every(v=>v<2048**2));assert(map.ids.every(v=>v<map.triangles.length));assert(map.triangles.flat().every(v=>v<468));}
});
test('portrait projection changes only mapped head texels, preserves alpha and can blend to zero',()=>{
 const dest=new Uint8ClampedArray([10,20,30,255,40,50,60,255,70,80,90,255,100,110,120,255]),map={size:2,count:1,pixels:[1],triangles:[[0,1,2]],ids:[0],weights:[65535,0],alpha:[255]},portrait={width:1,height:1,data:new Uint8ClampedArray([150,100,50,255])},p=Array.from({length:3},()=>({x:.5,y:.5}));
 const out=projectFacePixels(dest,2,map,portrait,p,1);assert.deepEqual([...out.slice(4,8)],[150,100,50,255]);assert.deepEqual([...out.slice(0,4)],[10,20,30,255]);assert.deepEqual([...projectFacePixels(dest,2,map,portrait,p,0)],[...dest]);assert.equal(dest[4],40);
});
