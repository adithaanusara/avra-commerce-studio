import * as THREE from 'three';
import { decodeHuman } from './human-shape.js?v=preview14';
import { fitShirt, garmentPhotoUV, cleanGarmentTexture } from './garment-fit.js?v=preview14';

import {fitDress} from './dress-fit.js?v=preview14';

export class DetailedGarment{
 static async load(config){
  const root=new URL('./assets/garments/',import.meta.url),kind=config.category==='dress'?'dresses':'shirts',[m,b]=await Promise.all([fetch(new URL(kind+'.json',root)),fetch(new URL(kind+'.bin',root))]);if(!m.ok||!b.ok)throw new Error('The 3D clothing files could not load. Refresh and retry.');return new DetailedGarment(decodeHuman(await m.json(),await b.arrayBuffer()),config);
 }
 constructor(asset,config){this.asset=asset;this.config=config;this.part=asset.parts.find(p=>p.name===config.style);if(!this.part)throw new Error('Choose a supported clothing style.');this.group=new THREE.Group();this.group.name=config.category==='dress'?'Fitted image frock':'Fitted image shirt';this.front=this.texture(config.front,config.frontCrop,config.color);this.back=this.texture(config.back,config.backCrop,config.color);this.materials=[this.front,this.back].map(map=>new THREE.MeshPhysicalMaterial({map,roughness:.94,metalness:0,specularIntensity:.2,sheen:.05,sheenRoughness:.9,sheenColor:0xc5bfd0,side:THREE.DoubleSide}));this.geometry=new THREE.BufferGeometry();this.mesh=new THREE.Mesh(this.geometry,this.materials);this.mesh.name=`${config.category==='dress'?'Frock':'Shirt'} ${config.style}`;this.mesh.castShadow=true;this.mesh.receiveShadow=true;this.group.add(this.mesh);}
 texture(image,crop,color){const canvas=document.createElement('canvas'),size=image?2048:4;canvas.width=canvas.height=size;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle=`rgb(${color.join(',')})`;ctx.fillRect(0,0,size,size);if(image){const c=crop||{left:0,right:1,top:0,bottom:1};ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(image,c.left*image.width,c.top*image.height,(c.right-c.left)*image.width,(c.bottom-c.top)*image.height,0,0,size,size);const pixels=ctx.getImageData(0,0,size,size);pixels.data.set(cleanGarmentTexture(pixels,color,this.config.textureMode||'print'));ctx.putImageData(pixels,0,0);}const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;return texture;}
 update(body,type,bodyPart){
  const part=this.part;this.fit=(this.config.category==='dress'?fitDress:fitShirt)(this.asset,part,body,this.config.measurements,type,bodyPart);this.group.visible=this.fit.canApply;if(!this.fit.canApply)return this.fit;
  const rest=part[type],ref=part.reference[type],n=part.count,positions=new Float32Array(n*6);positions.set(part.position);positions.set(part.position,n*3);
  // Projection is fitted to the selected shirt template; it does not invent
  // sleeve patterns or unseen back details from a front photograph.
  let half=0;for(let i=0;i<n;i++)half=Math.max(half,Math.abs(rest[i*3]));
  const uv=new Float32Array(n*4);uv.set(garmentPhotoUV(rest,half,ref.top,ref.hem,'front'));uv.set(garmentPhotoUV(rest,half,ref.top,ref.hem,'back'),n*2);
  if((this.config.textureMode||'print')==='print'){const scale=(this.config.printScale||100)/100,offset=(this.config.printY||0)/100;for(let i=0;i<n*2;i++){uv[i*2]=(.5+(uv[i*2]-.5)/scale);uv[i*2+1]=.5+(uv[i*2+1]-.5-offset)/scale;}}
  const front=[],back=[];for(let i=0;i<part.index.length;i+=3){const a=part.index[i],b=part.index[i+1],c=part.index[i+2],normalZ=(rest[b*3]-rest[a*3])*(rest[c*3+1]-rest[a*3+1])-(rest[b*3+1]-rest[a*3+1])*(rest[c*3]-rest[a*3]);(normalZ>=0?front:back).push(a+(normalZ>=0?0:n),b+(normalZ>=0?0:n),c+(normalZ>=0?0:n));}
  this.geometry.dispose();this.geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));this.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));this.geometry.setIndex([...front,...back]);this.geometry.clearGroups();this.geometry.addGroup(0,front.length,0);this.geometry.addGroup(front.length,back.length,1);this.geometry.computeVertexNormals();
  const normals=this.geometry.attributes.normal.array,sum=new Float32Array((Math.max(...part.weld)+1)*3);for(let i=0;i<n*2;i++){const k=i*3,w=part.weld[i%n]*3;sum[w]+=normals[k];sum[w+1]+=normals[k+1];sum[w+2]+=normals[k+2];}for(let i=0;i<n*2;i++){const k=i*3,w=part.weld[i%n]*3,l=Math.hypot(sum[w],sum[w+1],sum[w+2])||1;normals[k]=sum[w]/l;normals[k+1]=sum[w+1]/l;normals[k+2]=sum[w+2]/l;}this.geometry.computeBoundingSphere();this.geometry.computeBoundingBox();return this.fit;
 }
 dispose(){this.geometry.dispose();this.materials.forEach(m=>m.dispose());this.front.dispose();this.back.dispose();}
}
