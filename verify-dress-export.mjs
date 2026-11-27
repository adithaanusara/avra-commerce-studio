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
const demo=createCanvas(700,1000),ctx=demo.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,700,1000);ctx.fillStyle='#8f294c';ctx.beginPath();ctx.moveTo(230,35);ctx.lineTo(285,35);ctx.lineTo(290,135);ctx.quadraticCurveTo(350,180,410,135);ctx.lineTo(415,35);ctx.lineTo(470,35);ctx.lineTo(465,310);ctx.lineTo(440,400);ctx.lineTo(670,960);ctx.quadraticCurveTo(350,985,30,960);ctx.lineTo(260,400);ctx.lineTo(235,310);ctx.closePath();ctx.fill();ctx.save();ctx.clip();for(let y=180;y<1000;y+=85)for(let x=20;x<700;x+=90){ctx.fillStyle='#eecf9d';ctx.beginPath();ctx.arc(x+(y%170?30:0),y,12,0,Math.PI*2);ctx.fill();ctx.fillStyle='#d0768e';ctx.fillRect(x-3,y-20,6,40);}ctx.restore();
const {analyzeGarmentImage}=modules.get(path.resolve('dist/garment-fit.js')).namespace;
const targetType='female',analysis=analyzeGarmentImage(ctx.getImageData(0,0,700,1000),'dress');assert(analysis.detected);const values={height:170,shoulders:38,chest:88,waist:70,hips:96,arm:56,inseam:77},measurements={chest:98,waist:80,hips:106,hem:165,length:110,fabric:'woven'};
const studio=Object.create(avatar.namespace.AvatarStudio.prototype);studio.model=model;studio.ready=Promise.resolve(model);studio.type=targetType;await fs.mkdir('qa-output',{recursive:true});
for(const style of ['shift']){
 model.update(values,targetType);const input={category:'dress',style,textureMode:'photo',front:demo,color:analysis.color,frontCrop:analysis.crop,measurements};
 const garment=new DetailedGarment(decodeHuman(garmentMeta,garmentFile.buffer.slice(garmentFile.byteOffset,garmentFile.byteOffset+garmentFile.byteLength)),input),fit=garment.update(values,targetType,model.asset.parts[0]);assert(fit.canApply);assert.equal(garment.front.image.width,2048);const pos=garment.geometry.attributes.position.array;assert([...pos].every(Number.isFinite));assert(garment.geometry.index.array.every(i=>i<pos.length/3));
 const parts=model.asset.parts.filter(p=>p.visibleNow).map(p=>({name:p.name,position:[...p.position],uv:[...p.uv],index:[...(p.name==='body'?p[targetType+'Index']:p.index)],skinCount:p[targetType+'SkinCount'],texture:p.name==='body'?p.texture[targetType]:p.texture}));
 for(const [i,name]of ['front','back'].entries()){const file=path.resolve(`qa-output/dress-${style}-${name}.png`);await fs.writeFile(file,await garment.materials[i].map.image.encode('png'));const group=garment.geometry.groups[i];parts.push({name:'dress-'+name,position:[...pos],uv:[...garment.geometry.attributes.uv.array],index:[...garment.geometry.index.array.slice(group.start,group.start+group.count)],texture:file});}
 await fs.writeFile(`qa-output/dress-${style}.json`,JSON.stringify({parts}));studio.garment=garment;const binary=await studio.exportGLB({measurements:values,garment:input.measurements});const view=new DataView(binary),json=JSON.parse(new TextDecoder().decode(new Uint8Array(binary,20,view.getUint32(12,true))));assert.equal(json.meshes.length,6);assert.equal(json.images.length,7,'Embed distinct front and back frock textures');assert(json.nodes.some(n=>n.name==='Fitted image frock'));await fs.writeFile(`qa-output/dress-${style}.glb`,Buffer.from(binary));
 const before=pos.slice();const loose=garment.update(values,targetType,model.asset.parts[0]);assert(loose.canApply);const undersized=garment.update({...values,chest:140},targetType,model.asset.parts[0]);assert.equal(undersized.canApply,false);assert.equal(garment.group.visible,false);console.log(style,{vertices:pos.length/3,maxClearanceCm:fit.maxCorrection*100,glbBytes:binary.byteLength});garment.dispose();
}
console.log('PASS: real frock meshes, image projection, fit rejection, removal and avatar GLB with frock textures.');
