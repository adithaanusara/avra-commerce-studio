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
const eyes=model.meshes.find(mesh=>mesh.name==='eyes');
assert.equal(eyes.material.alphaTest,.5,'Transparent cornea texels must not cover the iris');
assert.equal(eyes.customDepthMaterial.alphaTest,.5,'Eye shadows must respect the same mask');
const eyeImage=textures.get('eyes.webp').image,eyeCanvas=createCanvas(eyeImage.width,eyeImage.height),eyeContext=eyeCanvas.getContext('2d');eyeContext.drawImage(eyeImage,0,0);
assert.equal(eyeContext.getImageData(Math.round(eyeImage.width*.928),Math.round(eyeImage.height*.928),1,1).data[3],0,'Real eye atlas has a transparent shell region');
const studio=Object.create(avatar.namespace.AvatarStudio.prototype);studio.model=model;studio.ready=Promise.resolve(model);
const values={height:170,shoulders:38,chest:88,waist:68,hips:94,arm:56,inseam:78};
const matchedTone=process.argv[3]||'#986848';
await fs.mkdir('output',{recursive:true});
await fs.mkdir('qa-output',{recursive:true});
for(const type of ['female','male']){
 studio.type=type;model.update(values,type);
 model.setSkinTone(matchedTone);assert.equal(model.skin.color.getHex(),0xffffff,'Colour must be baked into the exported texture');
 const source=model.skinSources.get(type).pixels,baked=model.skin.map.image.getContext('2d').getImageData(0,0,1024,1024).data;
 let changed=0,garment=0;for(let i=0;i<source.length;i+=4){if(source[i]<35&&source[i+1]<40&&source[i+2]<45&&source[i+2]>source[i]){assert.equal(baked[i],source[i]);assert.equal(baked[i+1],source[i+1]);assert.equal(baked[i+2],source[i+2]);garment++;}if(Math.abs(source[i]-baked[i])>20)changed++;}
 assert(garment>100,'Real underwear pixels must retain their colour');assert(changed>10000,'Actual skin texture must change');
 const skinFile=path.resolve(`qa-output/${type}-matched-skin.png`);await fs.writeFile(skinFile,await model.skin.map.image.encode('png'));
 const parts=model.asset.parts.filter(p=>p.visibleNow).map(p=>({name:p.name,position:[...p.position],uv:[...p.uv],index:[...(p.name==='body'?p[type+'Index']:p.index)],skinCount:p[type+'SkinCount'],texture:p.name==='body'?skinFile:p.texture}));
 await fs.writeFile(`qa-output/${type}-matched.json`,JSON.stringify({type,skinTone:matchedTone,parts}));
 const binary=await studio.exportGLB({measurements:values,unit:'cm',skinTone:matchedTone,source:'sample'}),view=new DataView(binary);
 assert.equal(view.getUint32(0,true),0x46546c67);assert.equal(view.getUint32(8,true),binary.byteLength);
 const json=JSON.parse(new TextDecoder().decode(new Uint8Array(binary,20,view.getUint32(12,true))));
 assert.equal(json.meshes.length,5,'Export only the five visible detailed body parts');assert.equal(json.images.length,5,'Embed skin, eyes, brows, lashes and selected hair');
 assert(json.images.every(image=>image.bufferView!==undefined&&image.mimeType==='image/png'));
 const eyeNode=json.nodes.find(node=>node.name==='eyes'),eyeMaterial=json.materials[json.meshes[eyeNode.mesh].primitives[0].material];
 assert.equal(eyeMaterial.alphaMode,'MASK','Export must preserve the visible iris');assert.equal(eyeMaterial.alphaCutoff,.5);
 const bodyNode=json.nodes.find(node=>node.name==='body'),bodyMaterial=json.materials[json.meshes[bodyNode.mesh].primitives[0].material];
 const textureIndex=bodyMaterial.pbrMetallicRoughness.baseColorTexture.index,imageIndex=json.textures[textureIndex].source,pngView=json.bufferViews[json.images[imageIndex].bufferView],binaryStart=20+view.getUint32(12,true)+8;
 const embedded=await loadImage(Buffer.from(binary.slice(binaryStart+pngView.byteOffset,binaryStart+pngView.byteOffset+pngView.byteLength)));assert.equal(embedded.width,1024,'Export must embed the recoloured canvas, not the old skin');
 const pngCanvas=createCanvas(1024,1024),pngContext=pngCanvas.getContext('2d');pngContext.drawImage(embedded,0,0);let checkIndex=0;while(checkIndex<source.length&&Math.abs(source[checkIndex]-baked[checkIndex])<=20)checkIndex+=4;const pixel=checkIndex/4;assert.deepEqual([...pngContext.getImageData(pixel%1024,1023-Math.floor(pixel/1024),1,1).data],[...baked.slice(checkIndex,checkIndex+4)],'GLB PNG must contain the actual recoloured pixels');
 const filename=`output/avra-${type}-matched.glb`;await fs.writeFile(filename,Buffer.from(binary));console.log(JSON.stringify({type,skinTone:matchedTone,bytes:binary.byteLength,meshes:json.meshes.length,embeddedTextures:json.images.length,filename}));
}
console.log('PASS: complete female and male GLB exports with actual optimized textures embedded.');
