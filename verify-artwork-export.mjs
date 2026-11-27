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
const demo=await loadImage(process.argv[3]||(()=>{throw new Error('Pass the local model-photo path for this regression check.');})());
const artworkModule=await load('dist/artwork.js');await artworkModule.evaluate();const {detectArtwork,artworkFabricColor}=artworkModule.namespace;
const small=createCanvas(Math.round(512*demo.width/demo.height),512),ctx=small.getContext('2d');ctx.drawImage(demo,0,0,small.width,small.height);const pixels=ctx.getImageData(0,0,small.width,small.height),d=detectArtwork(pixels);assert(d.worn);assert(d.quad);assert(d.quad[0][1]>.29&&d.quad[0][1]<.32,'Retain the upper printed border');assert(d.quad.every(p=>p[1]>.29&&p[1]<.55),'Exclude face and legs');
const targetType='female',analysis={crop:{left:0,right:1,top:0,bottom:1},color:artworkFabricColor(pixels,d.quad)},values={height:150,shoulders:32,chest:71,waist:61.5,hips:78.5,arm:40,inseam:59},measurements={chest:80,waist:70,hips:88,hem:110,length:110,fabric:'woven'};
const studio=Object.create(avatar.namespace.AvatarStudio.prototype);studio.model=model;studio.ready=Promise.resolve(model);studio.type=targetType;await fs.mkdir('qa-output',{recursive:true});
for(const style of ['shift']){
 model.update(values,targetType);const input={category:'dress',style,textureMode:'artwork',artwork:{front:{quad:d.quad,confirmed:true}},artPlacement:{width:16,height:0,top:10},front:demo,color:analysis.color,frontCrop:analysis.crop,measurements};
 const garment=new DetailedGarment(decodeHuman(garmentMeta,garmentFile.buffer.slice(garmentFile.byteOffset,garmentFile.byteOffset+garmentFile.byteLength)),input),fit=garment.update(values,targetType,model.asset.parts[0]);assert(fit.canApply);assert.equal(garment.front.image.width,2048);const pos=garment.geometry.attributes.position.array;assert([...pos].every(Number.isFinite));assert(garment.geometry.index.array.every(i=>i<pos.length/3));
 const parts=model.asset.parts.filter(p=>p.visibleNow).map(p=>({name:p.name,position:[...p.position],uv:[...p.uv],index:[...(p.name==='body'?p[targetType+'Index']:p.index)],skinCount:p[targetType+'SkinCount'],texture:p.name==='body'?p.texture[targetType]:p.texture}));
 for(const [i,name]of ['front','back'].entries()){const file=path.resolve(`qa-output/artwork-${style}-${name}.png`);await fs.writeFile(file,await garment.materials[i].map.image.encode('png'));const group=garment.geometry.groups[i];parts.push({name:'artwork-'+name,position:[...pos],uv:[...garment.geometry.attributes.uv.array],index:[...garment.geometry.index.array.slice(group.start,group.start+group.count)],texture:file});}
 await fs.writeFile(`qa-output/artwork-${style}.json`,JSON.stringify({parts}));studio.garment=garment;const binary=await studio.exportGLB({measurements:values,garment:input.measurements});const view=new DataView(binary),json=JSON.parse(new TextDecoder().decode(new Uint8Array(binary,20,view.getUint32(12,true))));assert.equal(json.meshes.length,6);assert.equal(json.images.length,7,'Embed distinct front and back frock textures');assert(json.nodes.some(n=>n.name==='Fitted image frock'));await fs.writeFile(`qa-output/artwork-${style}.glb`,Buffer.from(binary));
 const before=pos.slice();const loose=garment.update(values,targetType,model.asset.parts[0]);assert(loose.canApply);const undersized=garment.update({...values,chest:140},targetType,model.asset.parts[0]);assert.equal(undersized.canApply,false);assert.equal(garment.group.visible,false);await fs.writeFile('qa-output/artwork-selected.png',garment.artworkCanvases.front.canvas.toBuffer('image/png'));console.log('detected original print',d.quad);console.log(style,{vertices:pos.length/3,maxClearanceCm:fit.maxCorrection*100,glbBytes:binary.byteLength});garment.dispose();
}
console.log('PASS: original photo artwork extraction, perspective correction and 3D placement, fit rejection, removal and avatar GLB with frock textures.');
