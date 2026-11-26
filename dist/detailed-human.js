import * as THREE from 'three';
import { decodeHuman, deformHuman } from './human-shape.js?v=preview11';
import { recolorSkinPixels } from './skin-tone.js?v=preview11';
import { decodeFaceMap, projectFacePixels, fitFaceOffsets } from './face-fit.js?v=preview11';

export class DetailedHuman {
 static async load(){
  const base=new URL('./assets/human/',import.meta.url);
  const [metaResponse,binaryResponse]=await Promise.all([fetch(new URL('human.json',base)),fetch(new URL('human.bin',base))]);
  if(!metaResponse.ok||!binaryResponse.ok)throw new Error('The human avatar files could not load. Refresh to try again.');
  const [metadata,binary]=await Promise.all([metaResponse.json(),binaryResponse.arrayBuffer()]);
  const textures=new Map(),loader=new THREE.TextureLoader();
  const names=new Set(metadata.parts.flatMap(p=>typeof p.texture==='string'?[p.texture]:Object.values(p.texture)));
  await Promise.all([...names].map(async name=>{const texture=await loader.loadAsync(new URL(name,base).href);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;textures.set(name,texture);}));
  return new DetailedHuman(decodeHuman(metadata,binary),textures);
 }
 constructor(asset,textures){
  this.asset=asset;this.textures=textures;this.group=new THREE.Group();this.group.name='Avra detailed human';this.type='female';this.skinSources=new Map();
  this.skin=new THREE.MeshPhysicalMaterial({map:textures.get('female-skin.webp'),color:0xffffff,roughness:.78,metalness:0,clearcoat:0,specularIntensity:.35,sheen:.04,sheenColor:0xd6a68d});
  this.meshes=[];
  for(const part of asset.parts){
   const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(part.position,3));geometry.setAttribute('uv',new THREE.BufferAttribute(part.uv,2));
   const isBody=part.name==='body';geometry.setIndex(new THREE.BufferAttribute(isBody?part.femaleIndex:part.index,1));
   let material;
   if(isBody){material=this.skin;geometry.addGroup(0,part.femaleIndex.length,0);}
   // The eye atlas includes a transparent cornea shell. Respect its alpha so
   // the blue RGB values underneath transparent pixels cannot cover the iris.
   else if(part.name==='eyes')material=new THREE.MeshPhysicalMaterial({map:textures.get(part.texture),alphaTest:.5,roughness:.32,clearcoat:.15,clearcoatRoughness:.18,specularIntensity:.5});
   else material=new THREE.MeshStandardMaterial({map:textures.get(part.texture),roughness:part.name.includes('hair')||part.name==='ponytail'?.76:.9,side:THREE.DoubleSide,alphaTest:.38,alphaToCoverage:true});
   const mesh=new THREE.Mesh(geometry,material);mesh.name=part.name;mesh.castShadow=true;mesh.receiveShadow=true;
   if(!isBody)mesh.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:textures.get(part.texture),alphaTest:material.alphaTest,side:part.name==='eyes'?THREE.FrontSide:THREE.DoubleSide});
   part.normalCache=new Float32Array((Math.max(...part.weld)+1)*3);this.group.add(mesh);this.meshes.push(mesh);
  }
 }
 update(values,type=this.type){
  this.type=type;this.refreshSkin();
  this.bounds=deformHuman(this.asset,values,type,this.face?.shape);
  for(let k=0;k<this.asset.parts.length;k++){
   const part=this.asset.parts[k],mesh=this.meshes[k],geometry=mesh.geometry;mesh.visible=part.visibleNow&&!(this.face&&part.name==='brows');
   if(part.name==='body'){
    geometry.setIndex(new THREE.BufferAttribute(part[type+'Index'],1));geometry.clearGroups();geometry.addGroup(0,part[type+'Index'].length,0);
   }
   geometry.attributes.position.needsUpdate=true;geometry.computeVertexNormals();
   // Average normals across UV splits, so atlas seams do not show as hard edges.
   const normal=geometry.attributes.normal.array,sum=part.normalCache;sum.fill(0);
   for(let i=0;i<part.count;i++){const a=i*3,b=part.weld[i]*3;sum[b]+=normal[a];sum[b+1]+=normal[a+1];sum[b+2]+=normal[a+2];}
   for(let i=0;i<part.count;i++){const a=i*3,b=part.weld[i]*3,length=Math.hypot(sum[b],sum[b+1],sum[b+2])||1;normal[a]=sum[b]/length;normal[a+1]=sum[b+1]/length;normal[a+2]=sum[b+2]/length;}
   geometry.attributes.normal.needsUpdate=true;geometry.computeBoundingSphere();
  }
  return this.bounds;
 }
 setColor(color){this.skin.color.set(color);}
 setSkinTone(hex){this.skinTone=hex;this.skin.color.set(0xffffff);this.refreshSkin();}
 static async loadFaceMap(type){
  const root=new URL('./assets/human/',import.meta.url);const [metaResponse,dataResponse]=await Promise.all([fetch(new URL(`face-${type}.json`,root)),fetch(new URL(`face-${type}.bin`,root))]);
  if(!metaResponse.ok||!dataResponse.ok)throw new Error('Face fitting files could not load. Check your connection and retry.');return decodeFaceMap(await metaResponse.json(),await dataResponse.arrayBuffer());
 }
 setFace(face){this.face=face;if(face)face.shape={width:1,height:1,offsets:fitFaceOffsets(this.asset,this.type,face.map.reference,face.landmarks,face.portrait.width,face.portrait.height)};this.faceRevision=(this.faceRevision||0)+1;this.skinKey=null;this.refreshSkin();}
 refreshSkin(){
  const key=`${this.type}:${this.skinTone||'original'}:${this.faceRevision||0}`;if(this.skinKey===key)return;
  const original=this.textures.get(this.type==='female'?'female-skin.webp':'male-skin.webp');
  let next=original;
  if(this.skinTone||this.face){
   const cacheKey=this.face?`${this.type}:face`:this.type;let source=this.skinSources.get(cacheKey);
   if(!source){const canvas=document.createElement('canvas'),image=original.image;const ratio=Math.min(1,(this.face?2048:1024)/Math.max(image.width,image.height));canvas.width=Math.round(image.width*ratio);canvas.height=Math.round(image.height*ratio);const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,canvas.width,canvas.height);source={width:canvas.width,height:canvas.height,pixels:ctx.getImageData(0,0,canvas.width,canvas.height).data};this.skinSources.set(cacheKey,source);}
   const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;const ctx=canvas.getContext('2d'),image=ctx.createImageData(source.width,source.height);let pixels=this.skinTone?recolorSkinPixels(source.pixels,this.skinTone):new Uint8ClampedArray(source.pixels);if(this.face)pixels=projectFacePixels(pixels,source.width,this.face.map,this.face.portrait,this.face.landmarks,this.face.strength);image.data.set(pixels);ctx.putImageData(image,0,0);next=new THREE.CanvasTexture(canvas);next.colorSpace=THREE.SRGBColorSpace;next.anisotropy=4;
  }
  this.recoloredTexture?.dispose();this.recoloredTexture=next===original?null:next;this.skin.map=next;this.skin.needsUpdate=true;this.skinKey=key;
 }
 wireframe(on){for(const mesh of this.meshes)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])material.wireframe=on;}
}
