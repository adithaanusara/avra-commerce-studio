import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Real textures and the production exporter, with a native Canvas encoder.
// No browser automation or WebGL renderer is involved.
const require=createRequire(path.resolve(process.argv[2]||'.','package.json'));
const {createCanvas,loadImage,Image,ImageData}=require('@napi-rs/canvas');
const HTMLCanvasElement=createCanvas(1,1).constructor;
class FileReader{readAsArrayBuffer(blob){blob.arrayBuffer().then(result=>{this.result=result;this.onloadend?.();});}}
const context=vm.createContext({console,URL,Blob,TextEncoder,TextDecoder,FileReader,HTMLImageElement:Image,HTMLCanvasElement,ImageData,document:{createElement(name){assert.equal(name,'canvas');const canvas=createCanvas(1,1);Object.defineProperty(canvas,'data',{value:undefined});canvas.toBlob=(callback,mime)=>canvas.encode(mime==='image/jpeg'?'jpeg':'png').then(buffer=>callback(new Blob([buffer],{type:mime})));return canvas;}}});
const modules=new Map();
async function load(file){
 file=path.resolve(file.split('?')[0]);if(modules.has(file))return modules.get(file);
 const m=new vm.SourceTextModule(readFileSync(file,'utf8'),{context,identifier:file,importModuleDynamically:async(name,parent)=>{const target=await load(path.resolve(path.dirname(parent.identifier),name));if(target.status==='linked')await target.evaluate();return target;}});modules.set(file,m);await m.link((name,parent)=>load(name==='three'?'dist/vendor/three.module.js':path.resolve(path.dirname(parent.identifier),name)));return m;
}
const avatar=await load('dist/avatar.js');await avatar.evaluate();
const {DetailedHuman}=modules.get(path.resolve('dist/detailed-human.js')).namespace;
const {decodeHuman}=modules.get(path.resolve('dist/human-shape.js')).namespace;
const THREE=modules.get(path.resolve('dist/vendor/three.module.js')).namespace;
const meta=JSON.parse(await fs.readFile('dist/assets/human/human.json','utf8')),file=await fs.readFile('dist/assets/human/human.bin');
const textures=new Map();
for(const name of new Set(meta.parts.flatMap(p=>typeof p.texture==='string'?[p.texture]:Object.values(p.texture)))){const texture=new THREE.Texture(await loadImage(path.resolve('dist/assets/human',name)));texture.colorSpace=THREE.SRGBColorSpace;textures.set(name,texture);}
const model=new DetailedHuman(decodeHuman(meta,file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength)),textures);
const garmentModule=await load('dist/garment.js');await garmentModule.evaluate();const {DetailedGarment}=garmentModule.namespace;
const garmentMeta=JSON.parse(await fs.readFile('dist/assets/garments/dresses.json','utf8')),garmentFile=await fs.readFile('dist/assets/garments/dresses.bin');
const front=await loadImage('/Users/adithaanusara/Desktop/IMG_9977.JPG'),back=await loadImage('/Users/adithaanusara/Desktop/IMG_9976.JPG');
const auto=await load('dist/garment-auto.js');await auto.evaluate();const detect=auto.namespace.detectGarmentDetails,place=auto.namespace.automaticPlacement;
const artwork={};let frontResult,backResult;
for(const [view,image,key]of [['front',front,'front'],['back',back,'side']]){
 const scale=Math.min(1,1024/Math.max(image.width,image.height)),canvas=createCanvas(Math.round(image.width*scale),Math.round(image.height*scale)),ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);const result=detect(ctx.getImageData(0,0,canvas.width,canvas.height),{points:JSON.parse(await fs.readFile('qa-output/red-pose/'+key+'.json')).landmarks[0]});assert(result.print);assert.equal(result.buttons,null);await fs.writeFile('qa-output/red-detected-'+view+'.json',JSON.stringify(result));if(view==='front')frontResult=result;else backResult=result;
 const layout=place(result,84,{chest:92});artwork[view]={quad:result.print.quad,confirmed:true,isolate:true,fabricColor:result.color,automatic:true,placement:layout.print};
}
assert.equal(frontResult.sleeves.style,'short');assert(artwork.front.placement.width>artwork.front.placement.height*1.8,'The front detection must retain the horizontal logo, not hair');assert(frontResult.proportions.lengthRatio>.45&&frontResult.proportions.lengthRatio<.6);
const values={height:160,shoulders:34,chest:75.5,waist:65.5,hips:83.5,arm:43,inseam:63},measurements={chest:92,waist:92,hips:96,hem:100,length:84,sleeve:12,sleeved:true,backNeckDepth:backResult.neckline.depthRatio*84,fabric:'woven'};
model.update(values,'female');
const garment=new DetailedGarment(decodeHuman(garmentMeta,garmentFile.buffer.slice(garmentFile.byteOffset,garmentFile.byteOffset+garmentFile.byteLength)),{category:'dress',style:'tee-short',textureMode:'artwork',artwork,front,back,color:frontResult.color,measurements});const fit=garment.update(values,'female',model.asset.parts[0]);assert(fit.canApply);assert([...garment.part.position].every(Number.isFinite));
const parts=model.asset.parts.filter(p=>p.visibleNow).map(p=>({name:p.name,position:[...p.position],uv:[...p.uv],index:[...(p.name==='body'?p.femaleIndex:p.index)],skinCount:p.femaleSkinCount,texture:p.name==='body'?p.texture.female:p.texture}));
for(const [i,view]of ['front','back'].entries()){const file=path.resolve('qa-output/red-fitted-'+view+'.png');await fs.writeFile(file,garment[view].image.toBuffer('image/png'));const group=garment.geometry.groups[i];parts.push({name:'dress-'+view,position:[...garment.geometry.attributes.position.array],uv:[...garment.geometry.attributes.uv.array],index:[...garment.geometry.index.array.slice(group.start,group.start+group.count)],texture:file});await fs.writeFile('qa-output/red-print-'+view+'.png',garment.artworkCanvases[view].canvas.toBuffer('image/png'));}
const patch=garment.artworkCanvases.back.pixels;assert(patch.data[3]===0,'A fabric corner must be transparent');assert(patch.data.filter((v,i)=>i%4===3&&v>0).length>patch.width*patch.height*.25,'Keep the butterfly itself');
await fs.writeFile('qa-output/red-fitted.json',JSON.stringify({parts}));console.log(JSON.stringify({fit:fit.label,front:artwork.front.placement,back:artwork.back.placement,lengthEstimate:frontResult.proportions.lengthRatio*160,backNeck:measurements.backNeckDepth,vertices:garment.part.count}));
const studio=Object.create(avatar.namespace.AvatarStudio.prototype);studio.model=model;studio.ready=Promise.resolve(model);studio.type='female';studio.garment=garment;await fs.writeFile('qa-output/red-fitted.glb',Buffer.from(await studio.exportGLB({measurements:values})));console.log('PASS: actual front/back sources, transparent print boundaries, photo proportions, round-neck short sleeves and 3D GLB export.');
