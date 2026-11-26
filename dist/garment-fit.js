import { deformHuman } from './human-shape.js?v=preview12';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lowerBodySize=(body,g)=>g.length>body.height*.31?Math.max(body.waist,body.hips):body.waist;
export const garmentFields={chest:[60,180],hem:[60,190],shoulders:[28,70],length:[35,100],sleeve:[8,75]};
export function evaluateGarment(body,garment){
 for(const [key,[min,max]]of Object.entries(garmentFields))if(!Number.isFinite(garment[key])||garment[key]<min||garment[key]>max)throw new Error(`Enter garment ${key} between ${min} and ${max} cm.`);
 const ease=garment.chest-body.chest,shoulderEase=garment.shoulders-body.shoulders,allowance=garment.fabric==='knit'?body.chest*.06:0;
 const lowerBody=garment.length>body.height*.31?Math.max(body.waist,body.hips):body.waist,hemEase=garment.hem-lowerBody;
 const canApply=ease>=-allowance&&shoulderEase>=-2&&hemEase>=-(garment.fabric==='knit'?lowerBody*.06:0);
 const label=!canApply?'Too small':ease<2?'Close fit':ease<=12?'Regular ease':'Loose fit';
 const message=!canApply?'This size is smaller than the body beyond the selected fabric allowance. Increase the garment measurements; it will not be silently stretched to fit.':ease<0||hemEase<0?'A stretch fit is assumed (up to 6%). Actual stretch and comfort depend on the fabric.':`${ease.toFixed(1)} cm chest ease; ${hemEase.toFixed(1)} cm hem ease. Geometric estimate, not a cloth simulation.`;
 return {canApply,label,ease,hemEase,shoulderEase,message,stretch:Math.max(0,-ease)/body.chest};
}
export function analyzeGarmentImage(pixels){
 const {width:w,height:h,data}=pixels;if(!w||!h||data.length!==w*h*4)throw new Error('The clothing image could not be read.');
 const corners=[[.02,.02],[.98,.02],[.02,.98],[.98,.98]].map(([x,y])=>{const i=(Math.floor(y*(h-1))*w+Math.floor(x*(w-1)))*4;return [data[i],data[i+1],data[i+2]];});
 const background=[0,1,2].map(c=>corners.map(p=>p[c]).sort((a,b)=>a-b)[1]);
 const mask=new Uint8Array(w*h);let left=w,right=0,top=h,bottom=0,count=0;
 const lightBackground=background.every(v=>v>205);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=(y*w+x)*4;if(data[p+3]<200)continue;const distance=Math.hypot(data[p]-background[0],data[p+1]-background[1],data[p+2]-background[2]),neutral=Math.max(data[p],data[p+1],data[p+2])-Math.min(data[p],data[p+1],data[p+2]);if(distance<36||(lightBackground&&neutral<15&&data[p]>205))continue;mask[y*w+x]=1;}
 // Keep the largest foreground object; corner watermarks and detached labels
 // cannot enlarge the shirt crop. Then remove a narrow hanger above shoulders.
 const seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let largest=[];
 for(let seed=0;seed<mask.length;seed++){if(!mask[seed]||seen[seed])continue;let head=0,tail=1;queue[0]=seed;seen[seed]=1;while(head<tail){const i=queue[head++],x=i%w;for(const next of [x>0?i-1:-1,x<w-1?i+1:-1,i>=w?i-w:-1,i<w*(h-1)?i+w:-1])if(next>=0&&mask[next]&&!seen[next]){seen[next]=1;queue[tail++]=next;}}if(tail>largest.length)largest=queue.slice(0,tail);}
 mask.fill(0);for(const i of largest){mask[i]=1;const x=i%w,y=Math.floor(i/w);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);count++;}
 if(count>w*h*.06){const spans=new Float32Array(h);for(let y=top;y<=bottom;y++){let l=w,r=-1;for(let x=left;x<=right;x++)if(mask[y*w+x]){l=Math.min(l,x);r=x;}spans[y]=Math.max(0,r-l);}
  const middle=[];for(let y=Math.round(top+(bottom-top)*.5);y<top+(bottom-top)*.8;y++)if(spans[y])middle.push(spans[y]);middle.sort((a,b)=>a-b);const torso=middle[Math.floor(middle.length/2)]||right-left;
  for(let y=top;y<top+(bottom-top)*.45;y++){if(spans[y]>torso*.65&&spans[Math.min(h-1,y+2)]>torso*.65){top=Math.max(top,y-Math.round(w*.012));break;}}
 }
 const detected=count>w*h*.06&&count<w*h*.9&&right-left>w*.2&&bottom-top>h*.25;
 if(!detected){left=Math.round(w*.05);right=Math.round(w*.95);top=Math.round(h*.05);bottom=Math.round(h*.95);}
 const pad=Math.round(w*.006),crop={left:clamp((left-pad)/w,0,1),right:clamp((right+pad)/w,0,1),top:clamp((top-pad)/h,0,1),bottom:clamp((bottom+pad)/h,0,1)};
 const colors=[];for(let y=Math.round(top+(bottom-top)*.25);y<top+(bottom-top)*.9;y+=3)for(let x=Math.round(left+(right-left)*.2);x<left+(right-left)*.8;x+=3){const p=(y*w+x)*4;if(detected&&!mask[y*w+x])continue;colors.push([data[p],data[p+1],data[p+2]]);}
 const color=colors.length?[0,1,2].map(c=>colors.map(p=>p[c]).sort((a,b)=>a-b)[Math.floor(colors.length/2)]):[100,120,155];
 if(detected&&Math.hypot(...color.map((v,i)=>v-background[i]))>90){for(let y=bottom;y>top+(bottom-top)*.65;y--){let solid=0;for(let x=Math.round(left+(right-left)*.2);x<left+(right-left)*.8;x++){const i=(y*w+x)*4;if(Math.hypot(data[i]-color[0],data[i+1]-color[1],data[i+2]-color[2])<55)solid++;}if(solid>(right-left)*.38){crop.bottom=clamp((y+pad)/h,0,1);break;}}}
 return {crop,color,detected,background,notice:detected?'Outline estimated. Check the crop before applying.':'Outline is uncertain. Adjust the crop to the shirt edges; use an image of the shirt alone.'};
}
export function garmentPhotoUV(positions,bodyHalfWidth,neckY,hemY,side='front'){
 const uv=new Float32Array(positions.length/3*2);for(let i=0;i<positions.length/3;i++){let x=positions[i*3];if(side==='back')x=-x;uv[i*2]=clamp(.5+x/(bodyHalfWidth*2),0,1);uv[i*2+1]=clamp((positions[i*3+1]-hemY)/(neckY-hemY),0,1);}return uv;
}
export function fitShirt(asset,part,body,garment,type='female',bodyPart=null){
 const fit=evaluateGarment(body,garment);if(!fit.canApply)return fit;
 const model=asset.models[type],reference=part.reference[type],models={...asset.models,[type]:{...model,base:part.bases[type]}};
 const chest=Math.max(garment.chest,body.chest+(fit.stretch>0?0:0));
 deformHuman({models,parts:[part]},{...body,chest,waist:(chest+garment.hem)/2,hips:Math.max(garment.hem,lowerBodySize(body,garment)),shoulders:garment.shoulders},type);
 const p=part.position,S=body.height/175,top=reference.top*S,baseHem=reference.hem*S,anchor=model.levels.chest*S,lengthScale=(anchor-(top-garment.length/100))/Math.max(.05,anchor-baseHem);
 const j=model.joints,dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i])),baseArm=dist(j['shoulder.L'],j['elbow.L'])+dist(j['elbow.L'],j['wrist.L']);
 const armScale=(garment.sleeve/100)/(reference.sleeve*(body.arm/100)/baseArm);
 for(let i=0;i<part.count;i++){
  const k=i*3;let torso=0,arm=0,side=p[k]>=0?1:-1;for(let j=0;j<4;j++){const r=part.regions[i*4+j],w=part.weights[i*4+j];if(r===0)torso+=w;if(r>=2&&r<=7)arm+=w;}
  if(p[k+1]<anchor)p[k+1]+=(anchor-p[k+1])*(1-lengthScale)*torso;
  if(arm>.001){const shoulderX=side*(garment.shoulders/200-.025),shoulderY=model.levels.shoulder*S,dx=p[k]-shoulderX,dy=p[k+1]-shoulderY,dz=p[k+2]-.01,along=Math.max(0,dx*side*.55-dy*.835+dz*.025);const amount=(armScale-1)*arm; p[k]+=side*.55*along*amount;p[k+1]-=.835*along*amount;p[k+2]+=.025*along*amount;}
 }
 // A radial torso envelope prevents visible skin intersections. Size eligibility
 // is checked first; the preview never silently accepts an undersized shirt.
 let maxCorrection=0;
 if(bodyPart){
  const rows=100,angles=64,grid=new Float32Array(rows*angles),height=body.height/100;
  for(let i=0;i<bodyPart.count;i++){let torso=0;for(let j=0;j<4;j++)if(bodyPart.regions[i*4+j]===0)torso+=bodyPart.weights[i*4+j];if(torso<.45)continue;const k=i*3,x=bodyPart.position[k],y=bodyPart.position[k+1],z=bodyPart.position[k+2],row=clamp(Math.round(y/height*(rows-1)),0,rows-1),a=clamp(Math.round((Math.atan2(z,x)+Math.PI)/(2*Math.PI)*(angles-1)),0,angles-1),radius=Math.hypot(x,z);for(let dy=-1;dy<=1;dy++)for(let da=-1;da<=1;da++){const r=clamp(row+dy,0,rows-1),c=(a+da+angles)%angles;grid[r*angles+c]=Math.max(grid[r*angles+c],radius);}}
  for(let i=0;i<part.count;i++){let torso=0;for(let j=0;j<4;j++)if(part.regions[i*4+j]===0)torso+=part.weights[i*4+j];if(torso<.55)continue;const k=i*3,x=p[k],y=p[k+1],z=p[k+2],radius=Math.hypot(x,z);if(radius<.03||y>model.levels.shoulder*S-.03)continue;const row=clamp(Math.round(y/height*(rows-1)),0,rows-1),a=clamp(Math.round((Math.atan2(z,x)+Math.PI)/(2*Math.PI)*(angles-1)),0,angles-1),required=grid[row*angles+a]+.004;if(required>radius&&required<radius+.055){const scale=required/radius;p[k]*=scale;p[k+2]*=scale;maxCorrection=Math.max(maxCorrection,required-radius);}}
  for(const [side,sign,regions]of [['L',1,[2,3,4]],['R',-1,[5,6,7]]]){
   const oldShoulder=j[`shoulder.${side}`],upper=dist(oldShoulder,j[`elbow.${side}`]),lower=dist(j[`elbow.${side}`],j[`wrist.${side}`]),length=body.arm/100;
   const start=[oldShoulder[0]*body.shoulders/100/model.base.shoulders,oldShoulder[1]*S,oldShoulder[2]*S],elbow=start.map((v,c)=>v+[sign*.55,-.835,.025][c]*length*upper/(upper+lower)),wrist=elbow.map((v,c)=>v+[sign*.5,-.862,-.075][c]*length*lower/(upper+lower));
   const segments=[[start,elbow],[elbow,wrist]].map(([a,b])=>{const d=b.map((v,c)=>v-a[c]),l=d.reduce((s,v)=>s+v*v,0);return {a,d,l,radii:new Float32Array(20)};});
   const project=(v,s)=>{const t=clamp(v.reduce((sum,x,c)=>sum+(x-s.a[c])*s.d[c],0)/s.l,0,1),center=s.a.map((x,c)=>x+s.d[c]*t),radial=v.map((x,c)=>x-center[c]);return {t,center,radial,radius:Math.hypot(...radial)};};
   for(let i=0;i<bodyPart.count;i++){let weight=0;for(let q=0;q<4;q++)if(regions.slice(0,2).includes(bodyPart.regions[i*4+q]))weight+=bodyPart.weights[i*4+q];if(weight<.6)continue;const v=[...bodyPart.position.slice(i*3,i*3+3)],candidates=segments.map(s=>project(v,s)),which=candidates[0].radius<candidates[1].radius?0:1,c=candidates[which],bin=Math.round(c.t*19);if(c.radius>.1)continue;for(let d=-1;d<=1;d++){const b=clamp(bin+d,0,19);segments[which].radii[b]=Math.max(segments[which].radii[b],c.radius);}}
   for(let i=0;i<part.count;i++){let weight=0;for(let q=0;q<4;q++)if(regions.includes(part.regions[i*4+q]))weight+=part.weights[i*4+q];if(weight<.45)continue;const k=i*3,v=[p[k],p[k+1],p[k+2]],candidates=segments.map(s=>project(v,s)),which=candidates[0].radius<candidates[1].radius?0:1,c=candidates[which],required=segments[which].radii[Math.round(c.t*19)]+.004;if(c.radius>.005&&c.radius<required&&c.t>.06){const scale=required/c.radius;for(let q=0;q<3;q++)p[k+q]=c.center[q]+c.radial[q]*scale;maxCorrection=Math.max(maxCorrection,required-c.radius);}}
  }
 }
 // Keep the shirt hem continuous when proxy weights and body clearance pull
 // adjacent lower vertices to different heights. Preserve the upper drape.
 const rest=part[type],targetHem=top-garment.length/100;
 for(let i=0;i<part.count;i++){const k=i*3;if(rest[k+1]>reference.hem+.055)continue;let torso=0;for(let q=0;q<4;q++)if(part.regions[i*4+q]===0)torso+=part.weights[i*4+q];if(torso<.8)continue;const t=clamp((reference.hem+.055-rest[k+1])/.045,0,1),blend=t*t*(3-2*t),y=targetHem+Math.max(0,rest[k+1]-reference.hem)*S*lengthScale;p[k+1]=p[k+1]*(1-blend)+y*blend;}
 return {...fit,maxCorrection,notice:maxCorrection>.015?'The geometric preview needed extra collision clearance. Verify this size in real life.':fit.message};
}
export function fillGarmentBackground(pixels,color,backgroundMask=null){
 const {width:w,height:h,data}=pixels,out=new Uint8ClampedArray(data),seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0;
 const corners=[0,w-1,(h-1)*w,w*h-1],background=[0,1,2].map(c=>corners.map(i=>data[i*4+c]).sort((a,b)=>a-b)[1]);
 const separate=Math.hypot(...background.map((v,i)=>v-color[i]))>55,lightBackground=background.every(v=>v>205);
 const visit=i=>{if(seen[i])return;seen[i]=1;const p=i*4,neutral=Math.max(data[p],data[p+1],data[p+2])-Math.min(data[p],data[p+1],data[p+2]);if(data[p+3]<220||(separate&&Math.hypot(data[p]-background[0],data[p+1]-background[1],data[p+2]-background[2])<40)||(lightBackground&&neutral<15&&data[p]>205))queue[tail++]=i;};
 for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1);}
 while(head<tail){const i=queue[head++],x=i%w,p=i*4;if(backgroundMask)backgroundMask[i]=1;out[p]=color[0];out[p+1]=color[1];out[p+2]=color[2];out[p+3]=255;if(x>0)visit(i-1);if(x<w-1)visit(i+1);if(i>=w)visit(i-w);if(i<w*(h-1))visit(i+w);}
 return out;
}
export function cleanGarmentTexture(pixels,color,mode='print'){
 const {width:w,height:h,data}=pixels,mask=new Uint8Array(w*h),cleaned=fillGarmentBackground(pixels,color,mask),distance=new Uint8Array(w*h);
 for(let i=0;i<distance.length;i++)distance[i]=mask[i]?0:255;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;distance[i]=Math.min(distance[i],x?distance[i-1]+1:0,y?distance[i-w]+1:0);}
 for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const i=y*w+x;distance[i]=Math.min(distance[i],x<w-1?distance[i+1]+1:0,y<h-1?distance[i+w]+1:0);}
 const out=new Uint8ClampedArray(data.length),smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);},feather=Math.max(3,w*.006);let artwork=null;
 if(mode==='print'){
  artwork=new Uint8Array(w*h).fill(255);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,k=i*4,u=x/w,v=y/h;if(u<.27||u>.73||v<.18||v>.89||distance[i]<feather)continue;const contrast=Math.max(Math.abs(cleaned[k]-color[0]),Math.abs(cleaned[k+1]-color[1]),Math.abs(cleaned[k+2]-color[2]));if(contrast>42)artwork[i]=0;}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;artwork[i]=Math.min(artwork[i],x?artwork[i-1]+1:255,y?artwork[i-w]+1:255);}
  for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const i=y*w+x;artwork[i]=Math.min(artwork[i],x<w-1?artwork[i+1]+1:255,y<h-1?artwork[i+w]+1:255);}
  // Expand around coloured/white ink, then retain enclosed dark ink too. A
  // per-pixel contrast cut would otherwise erase black outlines in the artwork.
  const radius=Math.max(2,Math.round(w*.0035)),outside=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0;
  const visit=i=>{if(outside[i]||artwork[i]<=radius)return;outside[i]=1;queue[tail++]=i;};
  for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1);}
  while(head<tail){const i=queue[head++],x=i%w;if(x>0)visit(i-1);if(x<w-1)visit(i+1);if(i>=w)visit(i-w);if(i<w*(h-1))visit(i+w);}
  for(let i=0;i<artwork.length;i++)artwork[i]=!outside[i]?255:Math.round(smooth((radius+2-artwork[i])/2)*255);
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,k=i*4,u=x/w,v=y/h;let amount=smooth((distance[i]-1)/feather);
  if(mode==='print'){
   amount*=artwork[i]/255*smooth((u-.25)/.025)*smooth((.75-u)/.025)*smooth((v-.17)/.025)*smooth((.9-v)/.035);
  }else{
   // The mesh supplies the neckline; a photographed collar must not become a
   // second neckline painted across the upper chest.
   const center=smooth((u-.25)/.07)*smooth((.75-u)/.07);amount*=1-center*(1-smooth((v-.15)/.07));
  }
  for(let c=0;c<3;c++)out[k+c]=color[c]*(1-amount)+cleaned[k+c]*amount;out[k+3]=255;
 }
 return out;
}
