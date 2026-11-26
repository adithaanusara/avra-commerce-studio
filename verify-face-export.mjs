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
const faceMeta=JSON.parse(await fs.readFile(process.argv[4]||'qa-output/faces/male-reference-face.json','utf8'));
const {assessFace,decodeFaceMap}=modules.get(path.resolve('dist/face-fit.js')).namespace;
const face=assessFace(faceMeta,faceMeta.width,faceMeta.height);
const photo=await loadImage(process.argv[3]||'qa-output/male-reference-face.png'),canvas=createCanvas(photo.width,photo.height),ctx=canvas.getContext('2d');ctx.drawImage(photo,0,0);const portrait=ctx.getImageData(0,0,photo.width,photo.height);
const mapMeta=JSON.parse(await fs.readFile('dist/assets/human/face-female.json','utf8')),mapBytes=await fs.readFile('dist/assets/human/face-female.bin');
const map=decodeFaceMap(mapMeta,mapBytes.buffer.slice(mapBytes.byteOffset,mapBytes.byteOffset+mapBytes.byteLength));
assert(map.count>100000);assert(map.pixels.every(i=>i<2048*2048));assert(map.ids.every(i=>i<map.triangles.length));
const values={height:175,shoulders:38,chest:88,waist:68,hips:94,arm:56,inseam:78};model.update(values,'female');model.setSkinTone('#cfaa90');const before=model.asset.parts[0].position.slice();
model.setFace({portrait,landmarks:face.landmarks,map,strength:.92});model.update(values,'female');assert(model.meshes.find(m=>m.name==='brows').visible===false,'Photo brows should not be covered by duplicate base eyebrows');
assert.equal(model.skin.map.image.width,2048);const after=model.asset.parts[0].position;assert([...after].every(Number.isFinite));assert(before.some((v,i)=>Math.abs(v-after[i])>.000001),'Head proportions should respond to the portrait');
await fs.mkdir('qa-output',{recursive:true});const texturePath=path.resolve('qa-output/face-personalized-skin.png');await fs.writeFile(texturePath,await model.skin.map.image.encode('png'));
const parts=model.asset.parts.filter((p,i)=>model.meshes[i].visible).map(p=>({name:p.name,position:[...p.position],uv:[...p.uv],index:[...(p.name==='body'?p.femaleIndex:p.index)],skinCount:p.femaleSkinCount,texture:p.name==='body'?texturePath:p.texture}));await fs.writeFile('qa-output/face-personalized.json',JSON.stringify({parts}));
const studio=Object.create(avatar.namespace.AvatarStudio.prototype);studio.model=model;studio.type='female';studio.ready=Promise.resolve(model);
const binary=await studio.exportGLB({measurements:values,face:'photo approximation'}),view=new DataView(binary);assert.equal(view.getUint32(0,true),0x46546c67);const json=JSON.parse(new TextDecoder().decode(new Uint8Array(binary,20,view.getUint32(12,true))));assert.equal(json.meshes.length,4);assert.equal(json.images.length,4);
await fs.writeFile('qa-output/face-personalized.glb',Buffer.from(binary));model.setFace(null);model.update(values,'female');assert.equal(model.meshes.find(m=>m.name==='brows').visible,true,'Removing the portrait must restore the base face');
console.log('PASS: actual portrait landmarks, head UV projection, proportion fitting, removal and textured GLB export.',{facePixels:face.facePixels,bytes:binary.byteLength});
