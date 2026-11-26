import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Real textures and the production exporter, with a native Canvas encoder.
// No browser automation or WebGL renderer is involved.
const require=createRequire(path.resolve(process.argv[2]||'.','package.json'));
const {createCanvas,loadImage,Image}=require('@napi-rs/canvas');
class FileReader{readAsArrayBuffer(blob){blob.arrayBuffer().then(result=>{this.result=result;this.onloadend?.();});}}
const context=vm.createContext({console,URL,Blob,TextEncoder,TextDecoder,FileReader,HTMLImageElement:Image,document:{createElement(name){assert.equal(name,'canvas');const canvas=createCanvas(1,1);canvas.toBlob=(callback,mime)=>canvas.encode(mime==='image/jpeg'?'jpeg':'png').then(buffer=>callback(new Blob([buffer],{type:mime})));return canvas;}}});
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
await fs.mkdir('output',{recursive:true});
for(const type of ['female','male']){
 studio.type=type;model.update(values,type);
 const binary=await studio.exportGLB({measurements:values,unit:'cm',source:'sample'}),view=new DataView(binary);
 assert.equal(view.getUint32(0,true),0x46546c67);assert.equal(view.getUint32(8,true),binary.byteLength);
 const json=JSON.parse(new TextDecoder().decode(new Uint8Array(binary,20,view.getUint32(12,true))));
 assert.equal(json.meshes.length,5,'Export only the five visible detailed body parts');assert.equal(json.images.length,5,'Embed skin, eyes, brows, lashes and selected hair');
 assert(json.images.every(image=>image.bufferView!==undefined&&image.mimeType==='image/png'));
 const eyeNode=json.nodes.find(node=>node.name==='eyes'),eyeMaterial=json.materials[json.meshes[eyeNode.mesh].primitives[0].material];
 assert.equal(eyeMaterial.alphaMode,'MASK','Export must preserve the visible iris');assert.equal(eyeMaterial.alphaCutoff,.5);
 const filename=`output/avra-${type}-detailed.glb`;await fs.writeFile(filename,Buffer.from(binary));console.log(JSON.stringify({type,bytes:binary.byteLength,meshes:json.meshes.length,embeddedTextures:json.images.length,filename}));
}
console.log('PASS: complete female and male GLB exports with actual optimized textures embedded.');
