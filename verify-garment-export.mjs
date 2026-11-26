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
const garmentMeta=JSON.parse(await fs.readFile('dist/assets/garments/shirts.json','utf8')),garmentFile=await fs.readFile('dist/assets/garments/shirts.bin');
const demo=process.argv[3]?await loadImage(process.argv[3]):documentCanvas();function documentCanvas(){const c=createCanvas(700,800),ctx=c.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,700,800);ctx.fillStyle='#365896';ctx.beginPath();ctx.moveTo(175,55);ctx.lineTo(260,25);ctx.quadraticCurveTo(350,110,440,25);ctx.lineTo(525,55);ctx.lineTo(690,220);ctx.lineTo(580,330);ctx.lineTo(520,260);ctx.lineTo(520,770);ctx.lineTo(180,770);ctx.lineTo(180,260);ctx.lineTo(120,330);ctx.lineTo(10,220);ctx.closePath();ctx.fill();ctx.fillStyle='#e7ce82';ctx.fillRect(181,350,338,35);ctx.fillStyle='#ffffff';ctx.font='bold 68px sans-serif';ctx.textAlign='center';ctx.fillText('AVRA',350,450);return c;}
const {analyzeGarmentImage}=modules.get(path.resolve('dist/garment-fit.js')).namespace;
const small=process.argv[4]==='small',targetType=small?'female':'male';
const analysis=analyzeGarmentImage((()=>{const c=createCanvas(demo.width,demo.height),x=c.getContext('2d');x.drawImage(demo,0,0);return x.getImageData(0,0,c.width,c.height);})());assert(analysis.detected);const values=small?{height:148,shoulders:31.5,chest:71.5,waist:56,hips:77.5,arm:39.5,inseam:58}:{height:175,shoulders:42,chest:94,waist:82,hips:98,arm:59,inseam:80},measurements=small?{chest:104,hem:104,shoulders:42,length:70,sleeve:54,fabric:'woven'}:{chest:108,hem:110,shoulders:46,length:68,sleeve:24,fabric:'woven'};
const studio=Object.create(avatar.namespace.AvatarStudio.prototype);studio.model=model;studio.ready=Promise.resolve(model);studio.type=targetType;await fs.mkdir('qa-output',{recursive:true});
for(const style of (small?['long']:process.argv[3]?['crew']:['crew','polo','long'])){
 model.update(values,targetType);const input={style,textureMode:'print',printScale:100,printY:0,front:demo,color:analysis.color,frontCrop:analysis.crop,measurements:{...measurements,sleeve:small?54:style==='long'?58:24}};
 const garment=new DetailedGarment(decodeHuman(garmentMeta,garmentFile.buffer.slice(garmentFile.byteOffset,garmentFile.byteOffset+garmentFile.byteLength)),input),fit=garment.update(values,targetType,model.asset.parts[0]);assert(fit.canApply);assert.equal(garment.front.image.width,2048);const texturePixels=garment.front.image.getContext('2d').getImageData(0,0,2048,2048).data;let brightPrint=0;for(let y=500;y<1700;y++)for(let x=600;x<1450;x++){const k=(y*2048+x)*4;if(texturePixels[k]>210&&texturePixels[k+1]>210&&texturePixels[k+2]>210)brightPrint++;}assert(brightPrint>100,'Preserve high contrast text/graphic pixels');const pos=garment.geometry.attributes.position.array;assert([...pos].every(Number.isFinite));assert(garment.geometry.index.array.every(i=>i<pos.length/3));
 const parts=model.asset.parts.filter(p=>p.visibleNow).map(p=>({name:p.name,position:[...p.position],uv:[...p.uv],index:[...(p.name==='body'?p[targetType+'Index']:p.index)],skinCount:p[targetType+'SkinCount'],texture:p.name==='body'?p.texture[targetType]:p.texture}));
 for(const [i,name]of ['front','back'].entries()){const file=path.resolve(`qa-output/shirt-${style}-${name}.png`);await fs.writeFile(file,await garment.materials[i].map.image.encode('png'));const group=garment.geometry.groups[i];parts.push({name:'shirt-'+name,position:[...pos],uv:[...garment.geometry.attributes.uv.array],index:[...garment.geometry.index.array.slice(group.start,group.start+group.count)],texture:file});}
 await fs.writeFile(`qa-output/shirt-${style}.json`,JSON.stringify({parts}));studio.garment=garment;const binary=await studio.exportGLB({measurements:values,garment:input.measurements});const view=new DataView(binary),json=JSON.parse(new TextDecoder().decode(new Uint8Array(binary,20,view.getUint32(12,true))));assert.equal(json.meshes.length,6);assert.equal(json.images.length,7,'Embed distinct front and back shirt textures');assert(json.nodes.some(n=>n.name==='Fitted image shirt'));await fs.writeFile(`qa-output/shirt-${style}.glb`,Buffer.from(binary));
 const before=pos.slice();const loose=garment.update(values,targetType,model.asset.parts[0]);assert(loose.canApply);const undersized=garment.update({...values,chest:140},targetType,model.asset.parts[0]);assert.equal(undersized.canApply,false);assert.equal(garment.group.visible,false);console.log(style,{vertices:pos.length/3,maxClearanceCm:fit.maxCorrection*100,glbBytes:binary.byteLength});garment.dispose();
}
console.log('PASS: real shirt meshes, image projection, fit rejection, removal and avatar GLB with shirt textures.');
