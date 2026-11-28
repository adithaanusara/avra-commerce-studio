import { deformHuman } from './human-shape.js?v=preview21';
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
export function analyzeGarmentImage(pixels,category='shirt'){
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
  for(let y=top;y<top+(bottom-top)*.45;y++){if(spans[y]>torso*(category==='dress'?.22:.65)&&spans[Math.min(h-1,y+2)]>torso*(category==='dress'?.22:.65)){top=Math.max(top,y-Math.round(w*.012));break;}}
 }
 const detected=count>w*h*.06&&count<w*h*.9&&right-left>w*.2&&bottom-top>h*.25;
 if(!detected){left=Math.round(w*.05);right=Math.round(w*.95);top=Math.round(h*.05);bottom=Math.round(h*.95);}
 const pad=Math.round(w*.006),crop={left:clamp((left-pad)/w,0,1),right:clamp((right+pad)/w,0,1),top:clamp((top-pad)/h,0,1),bottom:clamp((bottom+pad)/h,0,1)};
 const colors=[];for(let y=Math.round(top+(bottom-top)*.25);y<top+(bottom-top)*.9;y+=3)for(let x=Math.round(left+(right-left)*.2);x<left+(right-left)*.8;x+=3){const p=(y*w+x)*4;if(detected&&!mask[y*w+x])continue;colors.push([data[p],data[p+1],data[p+2]]);}
 const color=colors.length?[0,1,2].map(c=>colors.map(p=>p[c]).sort((a,b)=>a-b)[Math.floor(colors.length/2)]):[100,120,155];
 if(detected&&Math.hypot(...color.map((v,i)=>v-background[i]))>90){for(let y=bottom;y>top+(bottom-top)*.65;y--){let solid=0;for(let x=Math.round(left+(right-left)*.2);x<left+(right-left)*.8;x++){const i=(y*w+x)*4;if(Math.hypot(data[i]-color[0],data[i+1]-color[1],data[i+2]-color[2])<55)solid++;}if(solid>(right-left)*.38){crop.bottom=clamp((y+pad)/h,0,1);break;}}}
 return {crop,color,detected,background,notice:detected?'Outline estimated. Check the crop before applying.':'Outline is uncertain. Adjust the crop to the garment edges; use an image of the garment alone.'};
}
export function garmentPhotoUV(positions,bodyHalfWidth,neckY,hemY,side='front'){
 const uv=new Float32Array(positions.length/3*2);for(let i=0;i<positions.length/3;i++){let x=positions[i*3];if(side==='back')x=-x;uv[i*2]=clamp(.5+x/(bodyHalfWidth*2),0,1);uv[i*2+1]=clamp((positions[i*3+1]-hemY)/(neckY-hemY),0,1);}return uv;
}
export function makeSleeveMapper(part,type,joints,rigs,sleeveLength,scale,ease=1){
 const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0),unit=v=>{const n=Math.hypot(...v)||1;return v.map(x=>x/n);};
 const segment=(a,b)=>{const u=unit(sub(b,a)),v=unit([-u[1],u[0],0]),w=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];return {a,u,v,w,length:Math.hypot(...sub(b,a))};};
 const sides={};for(const side of ['L','R']){const old=[segment(joints[`shoulder.${side}`],joints[`elbow.${side}`]),segment(joints[`elbow.${side}`],joints[`wrist.${side}`])],r=rigs[side],next=[segment(r.shoulder,r.elbow),segment(r.elbow,r.wrist)];let cuff=0;
  const regions=side==='L'?[2,3,4]:[5,6,7];for(let i=0;i<part.count;i++){let weight=0;for(let q=0;q<4;q++)if(regions.includes(part.regions[i*4+q]))weight+=part.weights[i*4+q];if(weight<.65)continue;const point=[...part[type].slice(i*3,i*3+3)],t0=dot(sub(point,old[0].a),old[0].u);let along=t0;if(t0>old[0].length)along=old[0].length+dot(sub(point,old[1].a),old[1].u);cuff=Math.max(cuff,along);}
  sides[side]={old,next,cuff:Math.max(.06,cuff)};
 }
 return (point,region)=>{const s=sides[region<5?'L':'R'],t0=dot(sub(point,s.old[0].a),s.old[0].u),which=t0>s.old[0].length?1:0,old=s.old[which],local=sub(point,old.a),along=which?s.old[0].length+dot(local,old.u):t0,target=Math.max(0,along)*sleeveLength/s.cuff,segmentIndex=target>s.next[0].length?1:0,next=s.next[segmentIndex],t=target-(segmentIndex?s.next[0].length:0),radiusScale=scale*Math.min(1.2,ease**.2),v=dot(local,old.v)*radiusScale,w=dot(local,old.w)*radiusScale;return next.a.map((x,i)=>x+next.u[i]*t+next.v[i]*v+next.w[i]*w);};
}
export function fitShirt(asset,part,body,garment,type='female',bodyPart=null){
 const fit=evaluateGarment(body,garment);if(!fit.canApply)return fit;
 return fitShirtSurface(asset,part,body,garment,type,bodyPart,fit);
}
// Shared connected torso, shoulder and sleeve fitting; callers validate their own garment fields.
export function fitShirtSurface(asset,part,body,garment,type,bodyPart,fit,dress=false){
 const model=asset.models[type],reference=part.reference[type],models={...asset.models,[type]:{...model,base:part.bases[type]}};
 const chest=Math.max(garment.chest,body.chest),S=body.height/175,j=model.joints;
 const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
 const rigs=deformHuman({models:asset.models,parts:[]},body,type).armFrames;
 const mapper=makeSleeveMapper(part,type,j,rigs,Math.min(garment.sleeve,body.arm*.98)/100,S,Math.max(1,garment.chest/body.chest));
 deformHuman({models,parts:[part]},{...body,chest,waist:garment.waist??(chest+garment.hem)/2,hips:Math.max(garment.hips??garment.hem,lowerBodySize(body,garment)),shoulders:body.shoulders},type,null,mapper);
 const p=part.position,top=reference.top*S,baseHem=reference.hem*S,anchor=model.levels.chest*S,lengthScale=(anchor-(top-garment.length/100))/Math.max(.05,anchor-baseHem);
 if(!dress)for(let i=0;i<part.count;i++){const k=i*3;let torso=0;for(let q=0;q<4;q++)if(part.regions[i*4+q]===0)torso+=part.weights[i*4+q];if(p[k+1]<anchor)p[k+1]+=(anchor-p[k+1])*(1-lengthScale)*torso;}
 // A radial torso envelope prevents visible skin intersections. Size eligibility
 // is checked first; the preview never silently accepts an undersized shirt.
 let maxCorrection=0;
 if(bodyPart){
  const rows=100,angles=64,grid=new Float32Array(rows*angles),height=body.height/100;
  for(let i=0;i<bodyPart.count;i++){let torso=0;for(let j=0;j<4;j++)if(bodyPart.regions[i*4+j]===0)torso+=bodyPart.weights[i*4+j];if(torso<.45)continue;const k=i*3,x=bodyPart.position[k],y=bodyPart.position[k+1],z=bodyPart.position[k+2],row=clamp(Math.round(y/height*(rows-1)),0,rows-1),a=clamp(Math.round((Math.atan2(z,x)+Math.PI)/(2*Math.PI)*(angles-1)),0,angles-1),radius=Math.hypot(x,z);for(let dy=-1;dy<=1;dy++)for(let da=-1;da<=1;da++){const r=clamp(row+dy,0,rows-1),c=(a+da+angles)%angles;grid[r*angles+c]=Math.max(grid[r*angles+c],radius);}}
  for(let i=0;i<part.count;i++){let torso=0;for(let j=0;j<4;j++)if(part.regions[i*4+j]===0)torso+=part.weights[i*4+j];if(torso<.55)continue;const k=i*3,x=p[k],y=p[k+1],z=p[k+2],radius=Math.hypot(x,z);if(radius<.03||y>model.levels.shoulder*S-.03)continue;const row=clamp(Math.round(y/height*(rows-1)),0,rows-1),a=clamp(Math.round((Math.atan2(z,x)+Math.PI)/(2*Math.PI)*(angles-1)),0,angles-1),required=grid[row*angles+a]+.004;if(required>radius&&required<radius+.055){const scale=required/radius;p[k]*=scale;p[k+2]*=scale;maxCorrection=Math.max(maxCorrection,required-radius);}}
  for(const [side,sign,regions]of [['L',1,[2,3,4]],['R',-1,[5,6,7]]]){
   const oldShoulder=j[`shoulder.${side}`],upper=dist(oldShoulder,j[`elbow.${side}`]),lower=dist(j[`elbow.${side}`],j[`wrist.${side}`]),length=body.arm/100;
   const {shoulder:start,elbow,wrist}=rigs[side];
   const segments=[[start,elbow],[elbow,wrist]].map(([a,b],index)=>{const d=b.map((v,c)=>v-a[c]),l=d.reduce((s,v)=>s+v*v,0);return {a,d,l,limit:index===1?2:1,radii:new Float32Array(20)};});
   const project=(v,s)=>{const t=clamp(v.reduce((sum,x,c)=>sum+(x-s.a[c])*s.d[c],0)/s.l,0,s.limit),center=s.a.map((x,c)=>x+s.d[c]*t),radial=v.map((x,c)=>x-center[c]);return {t,center,radial,radius:Math.hypot(...radial)};};
   for(let i=0;i<bodyPart.count;i++){let weight=0;for(let q=0;q<4;q++)if(regions.slice(0,2).includes(bodyPart.regions[i*4+q]))weight+=bodyPart.weights[i*4+q];if(weight<.6)continue;const v=[...bodyPart.position.slice(i*3,i*3+3)],candidates=segments.map(s=>project(v,s)),which=candidates[0].radius<candidates[1].radius?0:1,c=candidates[which],bin=Math.round(c.t/segments[which].limit*19);if(c.radius>.1)continue;for(let d=-1;d<=1;d++){const b=clamp(bin+d,0,19);segments[which].radii[b]=Math.max(segments[which].radii[b],c.radius);}}
   for(let i=0;i<part.count;i++){let weight=0;for(let q=0;q<4;q++)if(regions.includes(part.regions[i*4+q]))weight+=part.weights[i*4+q];if(weight<.45)continue;const k=i*3,v=[p[k],p[k+1],p[k+2]],candidates=segments.map(s=>project(v,s)),which=candidates[0].radius<candidates[1].radius?0:1,c=candidates[which],required=segments[which].radii[Math.round(c.t/segments[which].limit*19)]+.004;if(c.radius>.005&&c.radius<required&&c.t>.06){const scale=required/c.radius;for(let q=0;q<3;q++)p[k+q]=c.center[q]+c.radial[q]*scale;maxCorrection=Math.max(maxCorrection,required-c.radius);}}
  }
 }
 if(bodyPart){
  const step=.012,ceiling=new Map(),sy=model.levels.shoulder*S,ny=model.levels.neck*S,key=(x,z)=>Math.round(x/step)+','+Math.round(z/step);
  for(let i=0;i<bodyPart.count;i++){const k=i*3,x=bodyPart.position[k],y=bodyPart.position[k+1],z=bodyPart.position[k+2];if(y<sy-.025||y>ny||Math.abs(x)<.045)continue;let covered=0;for(let q=0;q<4;q++)if([0,2,5].includes(bodyPart.regions[i*4+q]))covered+=bodyPart.weights[i*4+q];if(covered<.5)continue;for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const id=key(x+a*step,z+b*step);ceiling.set(id,Math.max(ceiling.get(id)||0,y+.005));}}
  const lift=new Float32Array(part.count);for(let i=0;i<part.count;i++){const k=i*3;if(p[k+1]<sy-.015||Math.abs(p[k])<.045)continue;const y=ceiling.get(key(p[k],p[k+2]));if(y&&p[k+1]<y&&p[k+1]>y-.08)lift[i]=y-p[k+1];}
  const original=lift.slice();for(let pass=0;pass<4;pass++){const sum=new Float32Array(part.count),count=new Uint8Array(part.count);for(let t=0;t<part.index.length;t+=3)for(let a=0;a<3;a++){const i=part.index[t+a];for(let b=0;b<3;b++)if(b!==a){sum[i]+=lift[part.index[t+b]];count[i]++;}}for(let i=0;i<part.count;i++)if(count[i])lift[i]=Math.max(original[i]*.88,lift[i]*.3+sum[i]/count[i]*.7);}
  for(let i=0;i<part.count;i++)p[i*3+1]+=lift[i]+(original[i]>.001?.002:0);
 }
 // Keep the shirt hem continuous when proxy weights and body clearance pull
 // adjacent lower vertices to different heights. Preserve the upper drape.
 const rest=part[type],targetHem=top-garment.length/100,ratio=.62,unitPerimeter=Math.PI*(3*(1+ratio)-Math.sqrt((3+ratio)*(1+3*ratio))),hemX=garment.hem/100/unitPerimeter,hemZ=hemX*ratio;
 if(!dress)for(let i=0;i<part.count;i++){const k=i*3;if(rest[k+1]>reference.hem+.08)continue;let torso=0,arm=0;for(let q=0;q<4;q++){const region=part.regions[i*4+q];if(region===0)torso+=part.weights[i*4+q];if(region>=2&&region<=7)arm+=part.weights[i*4+q];}if(torso<.35||arm>.3)continue;const t=clamp((reference.hem+.08-rest[k+1])/.055,0,1),blend=t*t*(3-2*t),y=targetHem+Math.max(0,rest[k+1]-reference.hem-.018)*S*lengthScale,angle=Math.atan2(p[k+2]/hemZ,p[k]/hemX);p[k+1]=p[k+1]*(1-blend)+y*blend;p[k]=p[k]*(1-blend)+Math.cos(angle)*hemX*blend;p[k+2]=p[k+2]*(1-blend)+Math.sin(angle)*hemZ*blend;}
 const sums=new Float64Array((Math.max(...part.weld)+1)*4);for(let i=0;i<part.count;i++){const w=part.weld[i]*4,k=i*3;sums[w]+=p[k];sums[w+1]+=p[k+1];sums[w+2]+=p[k+2];sums[w+3]++;}for(let i=0;i<part.count;i++){const w=part.weld[i]*4,k=i*3;for(let c=0;c<3;c++)p[k+c]=sums[w+c]/sums[w+3];}
 return {...fit,message:fit.message+(garment.sleeve>body.arm?' Sleeve preview ends at the wrist; extra fabric length is not simulated.':''),maxCorrection,notice:maxCorrection>.015?'The geometric preview needed extra collision clearance. Verify this size in real life.':fit.message};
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
