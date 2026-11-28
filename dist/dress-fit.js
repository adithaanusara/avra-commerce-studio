import {deformHuman} from './human-shape.js?v=preview22';
import {fitShirtSurface} from './garment-fit.js?v=preview22';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const dressFields={chest:[60,180],waist:[45,180],hips:[60,200],hem:[65,350],length:[60,160]};
export const sleevedDressFields={...dressFields,sleeve:[8,75]};
export function evaluateDress(body,g){
 if(g.sleeved&&(!Number.isFinite(g.sleeve)||g.sleeve<8||g.sleeve>75))throw new Error('Enter the measured sleeve length between 8 and 75 cm, from shoulder seam to cuff.');
 for(const [key,[min,max]]of Object.entries(dressFields))if(!Number.isFinite(g[key])||g[key]<min||g[key]>max)throw new Error(`Enter frock ${key==='chest'?'bust':key} between ${min} and ${max} cm.`);
 const ease=g.chest-body.chest,waistEase=g.waist-body.waist,hipEase=g.hips-body.hips,allow=g.fabric==='knit'?.06:0;
 const tooSmall=['chest','waist','hips'].some(k=>g[k]<body[k]*(1-allow));
 const tooLong=g.length>body.height*.835-2,tooShort=g.length<body.height*.31,hemNarrow=g.hem<g.hips;
 const canApply=!tooSmall&&!tooLong&&!tooShort&&!hemNarrow;
 const label=tooSmall?'Too small':tooLong?'Too long':tooShort?'Too short':hemNarrow?'Hem too narrow':Math.min(ease,waistEase,hipEase)<2?'Close fit':ease>12?'Loose fit':'Regular ease';
 const message=tooSmall?'The frock is smaller than the bust, waist or hips beyond the selected stretch allowance. Enter the actual garment sizes or choose a larger size.':tooLong?'This shoulder-to-hem length reaches the floor on this avatar. Choose a shorter garment length.':tooShort?'This length ends above the hips. Enter the frock’s full shoulder-to-hem length.':hemNarrow?'This template needs a hem circumference at least as large as the garment hip circumference.':`${ease.toFixed(1)} cm bust, ${waistEase.toFixed(1)} cm waist and ${hipEase.toFixed(1)} cm hip ease. ${Math.min(ease,waistEase,hipEase)<0?'Up to 6% stretch is assumed. ':''}Approximate shape; fabric drape and comfort are not simulated.`;
 return {canApply,label,ease,waistEase,hipEase,hemEase:g.hem-body.hips,message,stretch:Math.max(0,-ease/body.chest,-waistEase/body.waist,-hipEase/body.hips)};
}
function curve(y,nodes){if(y<=nodes[0][0])return nodes[0][1];for(let i=1;i<nodes.length;i++)if(y<=nodes[i][0]){const t=clamp((y-nodes[i-1][0])/(nodes[i][0]-nodes[i-1][0]),0,1);return nodes[i-1][1]*(1-t)+nodes[i][1]*t;}return nodes.at(-1)[1];}
export function fitDress(asset,part,body,g,type='female',bodyPart=null){
 const fit=evaluateDress(body,{...g,sleeved:!!part.reference[type].sleeved});if(!fit.canApply)return fit;
 const model=asset.models[type],lv=model.levels,ref=part.reference[type],rest=part[type],S=body.height/175;
 const models={...asset.models,[type]:{...model,base:part.bases[type]}};
 const result=deformHuman({models,parts:[part]},{...body,chest:Math.max(g.chest,body.chest),waist:Math.max(g.waist,body.waist),hips:Math.max(g.hips,body.hips)},type);
 if(ref.sleeved){
  fitShirtSurface(asset,part,body,{...g,shoulders:body.shoulders},type,bodyPart,fit,true);
  if(g.sleeve>body.arm)fit.message+=' Sleeve preview ends at the wrist; extra fabric is not simulated.';
 }
 const torsoWeight=i=>{let w=0;for(let q=0;q<4;q++)if(part.regions[i*4+q]===0)w+=part.weights[i*4+q];return w;};
 const oldHip=(model.joints['hip.L'][1]+model.joints['hip.R'][1])*.5;
 const mapY=y=>curve(y,[[0,0],[oldHip,result.hipY],[lv.shoulder,lv.shoulder*S],[lv.neck,lv.neck*S],[1.75,body.height/100]]);
 const targetHem=ref.top*S-g.length/100;
 const yNodes=[[ref.hem,targetHem],[lv.hip,mapY(lv.hip)],[lv.waist,mapY(lv.waist)],[lv.chest,mapY(lv.chest)]];
 const sizes=[[ref.hem,g.hem/100],[lv.hip,Math.max(g.hips,body.hips)/100],[lv.waist,Math.max(g.waist,body.waist)/100],[lv.chest,Math.max(g.chest,body.chest)/100]];
 const hipZ=(model.joints['hip.L'][2]+model.joints['hip.R'][2])*.5,shoulderZ=(model.joints['shoulder.L'][2]+model.joints['shoulder.R'][2])*.5;
 const p=part.position;
 for(let i=0;i<part.count;i++){
  const k=i*3,y=rest[k+1];if(y>lv.chest||(ref.sleeved&&torsoWeight(i)<.8))continue;
  const ratio=curve(y,sizes)/curve(y,ref.sections),center=curve(y,[[oldHip,hipZ],[lv.shoulder,shoulderZ]]);
  const t=ref.sleeved?clamp((lv.chest-y)/.08,0,1):1,blend=t*t*(3-2*t);
  const target=[rest[k]*ratio,curve(y,yNodes),(rest[k+2]-center)*ratio+center*S];
  if(ref.sleeved){
   // A shirt's horizontal folds must not be stretched into knee-height rings.
   // Build continuous measured ellipse sections below the bodice instead.
   const depthRatio=.62,perimeter=Math.PI*(3*(1+depthRatio)-Math.sqrt((3+depthRatio)*(1+3*depthRatio))),radius=curve(y,sizes)/perimeter,angle=Math.atan2(rest[k+2]-center,rest[k]*depthRatio);
   target[0]=Math.cos(angle)*radius;target[2]=center*S+Math.sin(angle)*radius*depthRatio;
  }
  for(let q=0;q<3;q++)p[k+q]=p[k+q]*(1-blend)+target[q]*blend;
 }
 // Body clearance is geometric only. Eligibility is checked before clearance;
 // an undersized dress is never silently accepted by inflating the mesh.
 let maxCorrection=0;
 if(bodyPart){
  const rows=160,cols=80,H=body.height/100,spread=ref.sleeved?2:1,padding=ref.sleeved?.008:.005,grid=new Float32Array(rows*cols);
  for(let i=0;i<bodyPart.count;i++){
   const k=i*3,x=bodyPart.position[k],y=bodyPart.position[k+1],z=bodyPart.position[k+2];if(y<targetHem-.015||y>lv.shoulder*S+.03)continue;
   let torso=0;for(let q=0;q<4;q++)if(bodyPart.regions[i*4+q]===0||bodyPart.regions[i*4+q]>=8)torso+=bodyPart.weights[i*4+q];if(torso<.5)continue;
   const row=clamp(Math.round(y/H*(rows-1)),0,rows-1),a=Math.round((Math.atan2(z,x)+Math.PI)/(2*Math.PI)*cols)%cols,radius=Math.hypot(x,z);
   for(let dy=-spread;dy<=spread;dy++)for(let da=-spread;da<=spread;da++){const index=clamp(row+dy,0,rows-1)*cols+(a+da+cols)%cols;grid[index]=Math.max(grid[index],radius+padding);}
  }
  const correction=new Float32Array(part.count);
  for(let i=0;i<part.count;i++){
   const k=i*3,x=p[k],y=p[k+1],z=p[k+2];if(y<targetHem||y>lv.shoulder*S+.02||(ref.sleeved&&torsoWeight(i)<.8))continue;
   const r=Math.hypot(x,z),row=clamp(Math.round(y/H*(rows-1)),0,rows-1),a=Math.round((Math.atan2(z,x)+Math.PI)/(2*Math.PI)*cols)%cols,required=grid[row*cols+a];
   if(r>.02&&required>r)correction[i]=required-r;
  }
  // Spread clearance through adjacent cloth vertices to avoid a visible ring
  // where body sampling ends. Keep the original minimum body clearance.
  const minimum=correction.slice();
  for(let pass=0;pass<4;pass++){const sum=new Float32Array(part.count),count=new Uint8Array(part.count);for(let t=0;t<part.index.length;t+=3)for(let a=0;a<3;a++){const i=part.index[t+a];for(let b=0;b<3;b++)if(a!==b){sum[i]+=correction[part.index[t+b]];count[i]++;}}for(let i=0;i<part.count;i++)if(count[i])correction[i]=Math.max(minimum[i],correction[i]*.3+sum[i]/count[i]*.7);}
  for(let i=0;i<part.count;i++){const k=i*3,r=Math.hypot(p[k],p[k+2]);if(r>.02&&correction[i]>0&&(!ref.sleeved||torsoWeight(i)>=.8)){const scale=1+correction[i]/r;p[k]*=scale;p[k+2]*=scale;maxCorrection=Math.max(maxCorrection,correction[i]);}}
 }
 if(ref.sleeved){
  if(!part.rim){const edges=new Map();for(let t=0;t<part.index.length;t+=3)for(let a=0;a<3;a++){const x=part.weld[part.index[t+a]],z=part.weld[part.index[t+(a+1)%3]],key=Math.min(x,z)+','+Math.max(x,z);edges.set(key,(edges.get(key)||0)+1);}part.rim=new Set([...edges].filter(([,n])=>n===1).flatMap(([key])=>key.split(',').map(Number)));}
  for(let i=0;i<part.count;i++)if(rest[i*3+1]<lv.waist&&part.rim.has(part.weld[i])&&torsoWeight(i)>.8)p[i*3+1]=targetHem;
  // Optional photo estimate for a visible back neckline. It changes the opening,
  // rather than painting the photographed model's exposed skin onto the fabric.
  const depth=g.backNeckDepth/100;
  if(part.name==='tee'&&depth>0&&depth<.25)for(let i=0;i<part.count;i++){const k=i*3,x=Math.abs(rest[k]),y=rest[k+1],z=rest[k+2];if(z<shoulderZ&&x<.1&&y>lv.chest+.04){const t=clamp((y-lv.chest-.04)/Math.max(.01,lv.shoulder-lv.chest-.04),0,1);p[k+1]-=depth*(1-x/.1)*t*t;}}
  // Smooth only small proxy/clearance ripples. Pin openings and the hem and
  // cap movement to 2mm per pass, avoiding a shrink-wrap change in body size.
  if(!part.neighbours){const neighbours=Array.from({length:part.count},()=>new Set());for(let t=0;t<part.index.length;t+=3)for(let a=0;a<3;a++)for(let b=0;b<3;b++)if(a!==b)neighbours[part.index[t+a]].add(part.index[t+b]);part.neighbours=neighbours.map(n=>[...n]);}
  for(let pass=0;pass<4;pass++){const previous=p.slice();for(let i=0;i<part.count;i++){if(part.rim.has(part.weld[i])||rest[i*3+1]<lv.chest-.08)continue;const neighbours=part.neighbours[i];for(let c=0;c<3;c++){const average=neighbours.reduce((sum,j)=>sum+previous[j*3+c],0)/neighbours.length,delta=clamp((average-previous[i*3+c])*.4,-.002,.002);p[i*3+c]+=delta;}}}
 }
 const sums=new Map();for(let i=0;i<part.count;i++){const w=part.weld[i],s=sums.get(w)||[0,0,0,0];for(let q=0;q<3;q++)s[q]+=p[i*3+q];s[3]++;sums.set(w,s);}for(let i=0;i<part.count;i++){const s=sums.get(part.weld[i]);for(let q=0;q<3;q++)p[i*3+q]=s[q]/s[3];}
 return {...fit,maxCorrection,notice:'Body clearance adjusted the preview surface. Verify real measurements; this is not a physical fit prediction.'};
}
