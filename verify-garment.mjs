import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {analyzeGarmentImage,evaluateGarment,fillGarmentBackground,fitShirt,cleanGarmentTexture,makeSleeveMapper} from './dist/garment-fit.js';
import {decodeHuman,deformHuman} from './dist/human-shape.js';
const body={height:175,chest:94,waist:82,hips:98,shoulders:42,arm:59,inseam:80},shirt={chest:108,hem:110,shoulders:46,length:68,sleeve:24,fabric:'woven'};
test('fit compares entered chest, lower body, shoulders and limited knit stretch',()=>{
 assert(evaluateGarment(body,shirt).canApply);assert.equal(evaluateGarment(body,{...shirt,chest:80}).canApply,false);assert.equal(evaluateGarment(body,{...shirt,hem:70}).canApply,false);assert.equal(evaluateGarment(body,{...shirt,shoulders:35}).canApply,false);assert.equal(evaluateGarment(body,{...shirt,chest:91,fabric:'knit'}).canApply,true);assert.equal(evaluateGarment(body,{...shirt,chest:80,fabric:'knit'}).canApply,false);assert.throws(()=>evaluateGarment(body,{...shirt,chest:NaN}),/Enter garment chest/);
});
test('shirt crop detects a contrasting foreground and flags uncertain outlines',()=>{
 const width=100,height=120,data=new Uint8ClampedArray(width*height*4).fill(255);for(let y=10;y<110;y++)for(let x=25;x<75;x++)data.set([30,65,140,255],(y*width+x)*4);const r=analyzeGarmentImage({width,height,data});assert(r.detected);assert(r.crop.left<.26&&r.crop.right>.74);assert.deepEqual(r.color,[30,65,140]);data.fill(255);assert.equal(analyzeGarmentImage({width,height,data}).detected,false);
});
test('background filling preserves an enclosed white print',()=>{
 const width=20,height=20,data=new Uint8ClampedArray(width*height*4).fill(255);for(let y=2;y<18;y++)for(let x=3;x<17;x++)data.set([30,65,140,255],(y*width+x)*4);data.set([255,255,255,255],(10*width+10)*4);const out=fillGarmentBackground({width,height,data},[30,65,140]);assert.deepEqual([...out.slice(0,4)],[30,65,140,255]);assert.deepEqual([...out.slice((10*width+10)*4,(10*width+10)*4+4)],[255,255,255,255]);
});
test('crop excludes a connected narrow hanger and a detached corner watermark',()=>{
 const width=120,height=150,data=new Uint8ClampedArray(width*height*4).fill(255),paint=(x0,y0,x1,y1,c)=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)data.set([...c,255],(y*width+x)*4);};
 paint(58,2,62,34,[20,20,20]);paint(25,30,95,60,[34,34,34]);paint(30,60,90,137,[34,34,34]);paint(0,140,9,149,[20,20,20]);
 const r=analyzeGarmentImage({width,height,data});assert(r.detected);assert(r.crop.top>.15,'Hanger must not set the top crop');assert(r.crop.left>.15,'Watermark must not set the left edge');assert(r.crop.bottom<.95,'Watermark must not set the bottom edge');
});
test('clean print keeps bright artwork and enclosed black ink, removing neckline and outer borders',()=>{
 const width=128,height=128,data=new Uint8ClampedArray(width*height*4).fill(255),paint=(x0,y0,x1,y1,c)=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)data.set([...c,255],(y*width+x)*4);};
 paint(10,10,118,118,[34,34,34]);paint(45,10,83,28,[255,255,255]);paint(40,45,88,96,[210,230,240]);paint(52,56,76,85,[0,0,0]);
 const result=cleanGarmentTexture({width,height,data},[34,34,34],'print'),rgb=(x,y)=>[...result.slice((y*width+x)*4,(y*width+x)*4+3)];
 assert.deepEqual(rgb(64,65),[0,0,0],'Do not erase black ink enclosed in the artwork');assert.deepEqual(rgb(44,65),[210,230,240]);assert.deepEqual(rgb(64,18),[34,34,34],'No duplicated photo neckline');assert.deepEqual(rgb(2,64),[34,34,34],'No white background border');
});
async function readAsset(root,name){const meta=JSON.parse(await fs.readFile(`${root}/${name}.json`,'utf8')),file=await fs.readFile(`${root}/${name}.bin`);return decodeHuman(meta,file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength));}
test('real garment styles fit both bases and respond to measured length and sleeve changes',async()=>{
 const asset=await readAsset('dist/assets/garments','shirts'),human=await readAsset('dist/assets/human','human');
 for(const type of ['female','male'])for(const part of asset.parts){deformHuman(human,body,type);const fit=fitShirt(asset,part,body,shirt,type,human.parts[0]);assert(fit.canApply);assert([...part.position].every(Number.isFinite));const welded=new Map();for(let i=0;i<part.count;i++){const point=[...part.position.slice(i*3,i*3+3)],old=welded.get(part.weld[i]);if(old)assert(Math.hypot(...point.map((v,k)=>v-old[k]))<1e-7,'UV seams must not split the shirt surface');else welded.set(part.weld[i],point);}const before=part.position.slice();fitShirt(asset,part,body,{...shirt,length:80,sleeve:40},type,human.parts[0]);let difference=0;for(let i=0;i<before.length;i++)difference+=Math.abs(before[i]-part.position[i]);assert(difference>1,'Measurements must change the 3D surface');assert(part.index.every(i=>i<part.count));}
});

test('oversized long sleeves follow the small avatar elbow and wrist, not a straight shoulder extension',async()=>{
 const asset=await readAsset('dist/assets/human','human'),b={height:148,chest:71.5,waist:56,hips:77.5,shoulders:31.5,arm:39.5,inseam:58},frames=deformHuman({models:asset.models,parts:[]},b,'female').armFrames,j=asset.models.female.joints;
 for(const side of ['L','R']){const points=[j[`shoulder.${side}`],j[`elbow.${side}`],j[`wrist.${side}`]],part={count:3,female:new Float32Array(points.flat()),regions:new Uint8Array(12),weights:new Float32Array(12)};for(let i=0;i<3;i++){part.regions[i*4]=side==='L'?2:5;part.weights[i*4]=1;}
 const mapper=makeSleeveMapper(part,'female',j,frames,.54,148/175,1.45),mapped=mapper(points[2],side==='L'?3:6),r=frames[side],d=r.wrist.map((v,i)=>v-r.elbow[i]),l=Math.hypot(...d),expected=r.wrist.map((v,i)=>v+d[i]/l*(.54-.395));assert(Math.hypot(...mapped.map((v,i)=>v-expected[i]))<.0001,'Cuff must remain centred on the actual bent arm extension');}
});
