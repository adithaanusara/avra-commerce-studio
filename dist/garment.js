import * as THREE from 'three';
import { decodeHuman } from './human-shape.js?v=preview22';
import { fitShirt, garmentPhotoUV, cleanGarmentTexture } from './garment-fit.js?v=preview22';

import {isolatePrint} from './garment-matte.js?v=preview22';
import {fitDress} from './dress-fit.js?v=preview22';

import {rectifyArtwork,artworkPlacement} from './artwork.js?v=preview22';

import {detectButtons,detailPlacement,rowPlacement,surfaceAt} from './garment-details.js?v=preview22';

export class DetailedGarment{
 static async load(config){
  const root=new URL('./assets/garments/',import.meta.url),kind=config.category==='dress'?'dresses':'shirts',[m,b]=await Promise.all([fetch(new URL(kind+'.json',root)),fetch(new URL(kind+'.bin',root))]);if(!m.ok||!b.ok)throw new Error('The 3D clothing files could not load. Refresh and retry.');return new DetailedGarment(decodeHuman(await m.json(),await b.arrayBuffer()),config);
 }
 constructor(asset,config){this.asset=asset;this.config=config;this.part=asset.parts.find(p=>p.name===(config.style?.startsWith('tee-')?'tee':config.style?.startsWith('sleeved-')?'sleeved':config.style));if(!this.part)throw new Error('Choose a supported clothing style.');this.group=new THREE.Group();this.group.name=config.category==='dress'?'Fitted image frock':'Fitted image shirt';this.artworkCanvases={};this.buttonPatches={};this.buttonMeshes=[];this.front=this.texture(config.front,config.frontCrop,config.color,'front');this.back=this.texture(config.back,config.backCrop,config.color,'back');this.materials=[this.front,this.back].map(map=>new THREE.MeshPhysicalMaterial({map,roughness:.94,metalness:0,specularIntensity:.2,sheen:.05,sheenRoughness:.9,sheenColor:0xc5bfd0,side:THREE.DoubleSide}));this.geometry=new THREE.BufferGeometry();this.mesh=new THREE.Mesh(this.geometry,this.materials);this.mesh.name=`${config.category==='dress'?'Frock':'Shirt'} ${config.style}`;this.mesh.castShadow=true;this.mesh.receiveShadow=true;this.group.add(this.mesh);}
 patch(image,quad,isolation=null){const source=document.createElement('canvas');source.width=image.width;source.height=image.height;const ctx=source.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);const original=rectifyArtwork(ctx.getImageData(0,0,source.width,source.height),quad),pixels=isolation?isolatePrint(original,isolation):original,canvas=document.createElement('canvas');canvas.width=pixels.width;canvas.height=pixels.height;const ac=canvas.getContext('2d'),out=ac.createImageData(pixels.width,pixels.height);out.data.set(pixels.data);ac.putImageData(out,0,0);return {canvas,aspect:pixels.aspect,pixels};}
 texture(image,crop,color,view){
  const canvas=document.createElement('canvas'),size=image?2048:4;canvas.width=canvas.height=size;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle=`rgb(${color.join(',')})`;ctx.fillRect(0,0,size,size);
  if(image&&this.config.textureMode==='artwork'){
   const selection=this.config.artwork?.[view];if(!selection?.confirmed)throw new Error(`Review and confirm the ${view} artwork first.`);if(!selection.empty)this.artworkCanvases[view]=this.patch(image,selection.quad,selection.isolate?selection.fabricColor||this.config.color:null);
   if(selection.buttons){if(!selection.buttons.confirmed)throw new Error(`Confirm the ${view} buttons strip first.`);const patch=this.patch(image,selection.buttons.quad);patch.points=selection.buttons.automatic&&selection.buttons.points?selection.buttons.points.map(point=>{const q=selection.buttons.quad,t=(point.y-q[0][1])/(q[3][1]-q[0][1]),left=q[0][0]*(1-t)+q[3][0]*t,right=q[1][0]*(1-t)+q[2][0]*t;return {u:(point.x-left)/(right-left),v:t,radius:point.radius/(right-left)};}).filter(p=>p.u>=0&&p.u<=1&&p.v>=0&&p.v<=1):detectButtons(patch.pixels);this.buttonPatches[view]=patch;}
  }else if(image){const c=crop||{left:0,right:1,top:0,bottom:1};ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(image,c.left*image.width,c.top*image.height,(c.right-c.left)*image.width,(c.bottom-c.top)*image.height,0,0,size,size);const pixels=ctx.getImageData(0,0,size,size);pixels.data.set(cleanGarmentTexture(pixels,color,this.config.textureMode||'print'));ctx.putImageData(pixels,0,0);}
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;return texture;
 }
 clearButtons(){for(const mesh of this.buttonMeshes){this.group.remove(mesh);mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.dispose();}this.buttonMeshes=[];}
 drawPatch(ctx,patch,box,size,blend=false){
  if(!blend){ctx.drawImage(patch.canvas,box.x*size,box.y*size,box.width*size,box.height*size);return;}
  if(!patch.blended){const c=document.createElement('canvas');c.width=patch.canvas.width;c.height=patch.canvas.height;const x=c.getContext('2d');x.drawImage(patch.canvas,0,0);const p=x.getImageData(0,0,c.width,c.height),edge=Math.max(1,Math.min(c.width,c.height)*.05);for(let y=0;y<c.height;y++)for(let xx=0;xx<c.width;xx++)p.data[(y*c.width+xx)*4+3]*=Math.min(1,Math.min(xx,y,c.width-1-xx,c.height-1-y)/edge);x.putImageData(p,0,0);patch.blended=c;}
  ctx.drawImage(patch.blended,box.x*size,box.y*size,box.width*size,box.height*size);
 }
 composeDetails(bounds){
  this.clearButtons();let captured=0,raised=0;
  for(const view of ['front','back']){
   const texture=this[view],canvas=texture.image,ctx=canvas.getContext('2d'),art=this.artworkCanvases[view],row=this.buttonPatches[view],selection=this.config.artwork?.[view],settings=selection?.buttonLayout||this.config.buttonLayout;
   ctx.fillStyle=`rgb(${this.config.color.join(',')})`;ctx.fillRect(0,0,canvas.width,canvas.height);
   if(art){let placement=selection?.placement||this.config.artPlacement;if(!selection?.placement&&row&&settings?.linkPrint)placement=detailPlacement(selection.quad,selection.buttons.quad,this.config[view],settings);this.drawPatch(ctx,art,artworkPlacement(bounds,placement,art.aspect),canvas.width,true);}
   if(row&&settings){const placement=rowPlacement(settings,row.aspect),box=artworkPlacement(bounds,placement,row.aspect);this.drawPatch(ctx,row,box,canvas.width,true);captured+=row.points.length;if(settings.raised)raised+=this.makeButtons(view,row,placement,bounds);}
   texture.needsUpdate=true;
  }
  if(captured)this.fit.message+=` ${captured} visible button details captured${raised?`; ${raised} raised buttons shown`:''}. Photo detail placement is approximate.`;
 }
 makeButtons(view,patch,placement,bounds){
  const points=patch.points;if(!points.length)return 0;const atlas=document.createElement('canvas');atlas.width=points.length*64;atlas.height=64;const ctx=atlas.getContext('2d'),positions=[],uv=[],indices=[];let shown=0;
  for(let i=0;i<points.length;i++){
   const point=points[i],x=((placement.offset||0)+(point.u-.5)*placement.width)/100*(view==='back'?-1:1),y=bounds.top-(placement.top+point.v*placement.height)/100,z=surfaceAt(this.part,x,y,view);if(z===null)continue;
   const crop=Math.max(2,point.radius*patch.canvas.width*.95);ctx.drawImage(patch.canvas,point.u*patch.canvas.width-crop,point.v*patch.canvas.height-crop,crop*2,crop*2,i*64,0,64,64);
   const radius=Math.max(.003,Math.min(.008,point.radius*placement.width/100)),sign=view==='back'?-1:1,base=positions.length/3,n=24,front=z+sign*.0028,back=z+sign*.001;
   positions.push(x,y,front);uv.push((i+.5)/points.length,.5);
   for(let ring=0;ring<2;ring++)for(let k=0;k<=n;k++){const a=k/n*Math.PI*2;positions.push(x+Math.cos(a)*radius,y+Math.sin(a)*radius,ring?back:front);uv.push((i+.5+Math.cos(a)*.47)/points.length,.5+Math.sin(a)*.47);}
   for(let k=0;k<n;k++){indices.push(base,base+1+k,base+2+k);const a=base+1+k,b=a+1,c=a+n+1,d=c+1;indices.push(a,c,b,b,c,d);}shown++;
  }
  if(!shown)return 0;const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();const map=new THREE.CanvasTexture(atlas);map.colorSpace=THREE.SRGBColorSpace;const material=new THREE.MeshPhysicalMaterial({map,roughness:.65,metalness:.02,specularIntensity:.3,side:THREE.DoubleSide}),mesh=new THREE.Mesh(geometry,material);mesh.name=`Captured ${view} buttons`;mesh.castShadow=true;this.group.add(mesh);this.buttonMeshes.push(mesh);return shown;
 }
 update(body,type,bodyPart){
  const part=this.part;this.fit=(this.config.category==='dress'?fitDress:fitShirt)(this.asset,part,body,this.config.measurements,type,bodyPart);this.group.visible=this.fit.canApply;if(!this.fit.canApply)return this.fit;
  const rest=part[type],ref=part.reference[type],n=part.count,positions=new Float32Array(n*6);positions.set(part.position);positions.set(part.position,n*3);
  // Projection is fitted to the selected shirt template; it does not invent
  // sleeve patterns or unseen back details from a front photograph.
  let half=0;for(let i=0;i<n;i++)half=Math.max(half,Math.abs(rest[i*3]));
  const uv=new Float32Array(n*4);if(this.config.textureMode==='artwork'){let top=-Infinity,hem=Infinity;half=0;for(let i=0;i<n;i++){half=Math.max(half,Math.abs(part.position[i*3]));top=Math.max(top,part.position[i*3+1]);hem=Math.min(hem,part.position[i*3+1]);}uv.set(garmentPhotoUV(part.position,half,top,hem,'front'));uv.set(garmentPhotoUV(part.position,half,top,hem,'back'),n*2);this.composeDetails({half,top,hem});}else{uv.set(garmentPhotoUV(rest,half,ref.top,ref.hem,'front'));uv.set(garmentPhotoUV(rest,half,ref.top,ref.hem,'back'),n*2);}
  if((this.config.textureMode||'print')==='print'){const scale=(this.config.printScale||100)/100,offset=(this.config.printY||0)/100;for(let i=0;i<n*2;i++){uv[i*2]=(.5+(uv[i*2]-.5)/scale);uv[i*2+1]=.5+(uv[i*2+1]-.5-offset)/scale;}}
  const front=[],back=[];for(let i=0;i<part.index.length;i+=3){const a=part.index[i],b=part.index[i+1],c=part.index[i+2],normalZ=(rest[b*3]-rest[a*3])*(rest[c*3+1]-rest[a*3+1])-(rest[b*3+1]-rest[a*3+1])*(rest[c*3]-rest[a*3]);(normalZ>=0?front:back).push(a+(normalZ>=0?0:n),b+(normalZ>=0?0:n),c+(normalZ>=0?0:n));}
  this.geometry.dispose();this.geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));this.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));this.geometry.setIndex([...front,...back]);this.geometry.clearGroups();this.geometry.addGroup(0,front.length,0);this.geometry.addGroup(front.length,back.length,1);this.geometry.computeVertexNormals();
  const normals=this.geometry.attributes.normal.array,sum=new Float32Array((Math.max(...part.weld)+1)*3);for(let i=0;i<n*2;i++){const k=i*3,w=part.weld[i%n]*3;sum[w]+=normals[k];sum[w+1]+=normals[k+1];sum[w+2]+=normals[k+2];}for(let i=0;i<n*2;i++){const k=i*3,w=part.weld[i%n]*3,l=Math.hypot(sum[w],sum[w+1],sum[w+2])||1;normals[k]=sum[w]/l;normals[k+1]=sum[w+1]/l;normals[k+2]=sum[w+2]/l;}this.geometry.computeBoundingSphere();this.geometry.computeBoundingBox();return this.fit;
 }
 dispose(){this.clearButtons();this.geometry.dispose();this.materials.forEach(m=>m.dispose());this.front.dispose();this.back.dispose();}
}
