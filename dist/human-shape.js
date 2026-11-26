const types={float32:Float32Array,uint32:Uint32Array,uint16:Uint16Array,uint8:Uint8Array};
export function decodeHuman(metadata,binary){
 const read=entry=>new types[entry.type](binary,entry.offset,entry.length);
 return {models:metadata.models,parts:metadata.parts.map(p=>({...p,female:read(p.female),male:read(p.male),uv:read(p.uv),regions:read(p.regions),weights:read(p.weights),weld:read(p.weld),index:p.index?read(p.index):null,femaleIndex:p.femaleIndex?read(p.femaleIndex):null,maleIndex:p.maleIndex?read(p.maleIndex):null,position:new Float32Array(p.count*3)}))};
}
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(v,s)=>v.map(x=>x*s),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const norm=v=>mul(v,1/(Math.hypot(...v)||1));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function curve(y,nodes,smooth=true){
 if(y<=nodes[0][0])return nodes[0][1];
 for(let i=1;i<nodes.length;i++)if(y<=nodes[i][0]){let t=(y-nodes[i-1][0])/(nodes[i][0]-nodes[i-1][0]);if(smooth)t=t*t*(3-2*t);return nodes[i-1][1]*(1-t)+nodes[i][1]*t;}
 return nodes.at(-1)[1];
}
function matrix(start,end,newStart,newEnd,radius){
 const oldVector=sub(end,start),nextVector=sub(newEnd,newStart),u=norm(oldVector),v=norm(nextVector),length=Math.hypot(...nextVector)/Math.hypot(...oldVector);
 const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],c=dot(u,v);
 const K=[0,-cross[2],cross[1],cross[2],0,-cross[0],-cross[1],cross[0],0],R=new Float64Array(9),A=new Float64Array(12);
 for(let r=0;r<3;r++)for(let q=0;q<3;q++){let k2=0;for(let j=0;j<3;j++)k2+=K[r*3+j]*K[j*3+q];R[r*3+q]=(r===q?1:0)+K[r*3+q]+k2/Math.max(1e-5,1+c);}
 for(let r=0;r<3;r++)for(let q=0;q<3;q++)for(let j=0;j<3;j++)A[r*4+q]+=R[r*3+j]*(radius*(j===q?1:0)+(length-radius)*u[j]*u[q]);
 for(let r=0;r<3;r++)A[r*4+3]=newStart[r]-A[r*4]*start[0]-A[r*4+1]*start[1]-A[r*4+2]*start[2];
 return A;
}
function translateScale(origin,target,scale){return new Float64Array([scale,0,0,target[0]-origin[0]*scale,0,scale,0,target[1]-origin[1]*scale,0,0,scale,target[2]-origin[2]*scale]);}

export function deformHuman(asset,measurements,type='female',faceShape=null,armMapper=null){
 const model=asset.models[type],base=model.base,joints=model.joints,lv=model.levels,H=measurements.height/100,S=H/model.height;
 const hipScale=measurements.hips/100/base.hip,waistScale=measurements.waist/100/base.waist,chestScale=measurements.chest/100/base.chest,shoulderScale=measurements.shoulders/100/base.shoulders;
 const oldHipY=(joints['hip.L'][1]+joints['hip.R'][1])*.5,ankleY=(joints['ankle.L'][1]+joints['ankle.R'][1])*.5*S;
 const hipY=clamp(measurements.inseam/100+H*.035+ankleY,H*.4,H*.59);
 const yNodes=[[0,0],[oldHipY,hipY],[lv.shoulder,lv.shoulder*S],[lv.neck,lv.neck*S],[model.height,H]];
 const xNodes=[[0,hipScale],[lv.hip,hipScale],[lv.waist,waistScale],[lv.chest,chestScale],[lv.shoulder,shoulderScale],[lv.neck,S],[model.height,S]];
 const zNodes=xNodes.map(([y,v])=>[y,y===lv.shoulder?chestScale*.4+S*.6:v]);
 const centerHipZ=(joints['hip.L'][2]+joints['hip.R'][2])*.5,centerShoulderZ=(joints['shoulder.L'][2]+joints['shoulder.R'][2])*.5;
 function torso(x,y,z){const center=curve(y,[[oldHipY,centerHipZ],[lv.shoulder,centerShoulderZ]],false);return [x*curve(y,xNodes),curve(y,yNodes,false),(z-center)*curve(y,zNodes)+center*S];}
 const transforms=Array(14);transforms[1]=translateScale([0,0,0],[0,0,0],S);
 if(faceShape){const width=clamp(faceShape.width,.92,1.08),height=clamp(faceShape.height,.94,1.06);transforms[1][0]=S*width;transforms[1][5]=S*height;transforms[1][7]=H*(1-height);}
 const armFrames={};
 for(const [side,offset,sign]of [['L',0,1],['R',3,-1]]){
  const shoulder=joints[`shoulder.${side}`],elbow=joints[`elbow.${side}`],wrist=joints[`wrist.${side}`];
  const upperLength=Math.hypot(...sub(elbow,shoulder)),lowerLength=Math.hypot(...sub(wrist,elbow)),armLength=measurements.arm/100;
  const newShoulder=torso(...shoulder),upperDirection=norm([sign*.55,-.835,.025]),lowerDirection=norm([sign*.5,-.862,-.075]);
  const newElbow=add(newShoulder,mul(upperDirection,armLength*upperLength/(upperLength+lowerLength))),newWrist=add(newElbow,mul(lowerDirection,armLength*lowerLength/(upperLength+lowerLength)));
  armFrames[side]={shoulder:newShoulder,elbow:newElbow,wrist:newWrist};
  const armRadius=S**.6*clamp(chestScale,.6,1.8)**.4;
  transforms[2+offset]=matrix(shoulder,elbow,newShoulder,newElbow,armRadius);
  transforms[3+offset]=matrix(elbow,wrist,newElbow,newWrist,armRadius);
  transforms[4+offset]=matrix(wrist,add(wrist,sub(wrist,elbow)),newWrist,add(newWrist,mul(lowerDirection,lowerLength*S)),S);
  const hip=joints[`hip.${side}`],knee=joints[`knee.${side}`],ankle=joints[`ankle.${side}`];
  const newHip=torso(...hip);newHip[1]=hipY;
  const newAnkle=[sign*clamp(measurements.hips/100*.085,.06,.115),ankle[1]*S,ankle[2]*S];
  const kneeFraction=(knee[1]-ankle[1])/(hip[1]-ankle[1]);
  const newKnee=[newAnkle[0]+(newHip[0]-newAnkle[0])*kneeFraction,newAnkle[1]+(newHip[1]-newAnkle[1])*kneeFraction,knee[2]*S];
  const legRadius=S**.65*clamp(hipScale,.65,1.8)**.35;
  transforms[8+offset]=matrix(hip,knee,newHip,newKnee,legRadius);
  transforms[9+offset]=matrix(knee,ankle,newKnee,newAnkle,legRadius*.4+S*.6);
  transforms[10+offset]=translateScale(ankle,newAnkle,S);
 }
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const part of asset.parts){
  part.visibleNow=!part.visible||part.visible===type;const rest=part[type],out=part.position;
  for(let i=0;i<part.count;i++){
   const p=i*3,w=i*4,offsets=faceShape?.offsets?.[part.name],x=rest[p]+(offsets?.[p]||0),y=rest[p+1]+(offsets?.[p+1]||0),z=rest[p+2];let ox=0,oy=0,oz=0;
   for(let j=0;j<4;j++){
    const weight=part.weights[w+j];if(weight<1e-7)continue;const region=part.regions[w+j];
    if(region===0){const v=torso(x,y,z);ox+=v[0]*weight;oy+=v[1]*weight;oz+=v[2]*weight;}
    else if(armMapper&&region>=2&&region<=7){const v=armMapper([x,y,z],region);ox+=v[0]*weight;oy+=v[1]*weight;oz+=v[2]*weight;}
    else{const A=transforms[region];ox+=(A[0]*x+A[1]*y+A[2]*z+A[3])*weight;oy+=(A[4]*x+A[5]*y+A[6]*z+A[7])*weight;oz+=(A[8]*x+A[9]*y+A[10]*z+A[11])*weight;}
   }
   out[p]=ox;out[p+1]=oy;out[p+2]=oz;
   if(part.visibleNow){min[0]=Math.min(min[0],ox);min[1]=Math.min(min[1],oy);min[2]=Math.min(min[2],oz);max[0]=Math.max(max[0],ox);max[1]=Math.max(max[1],oy);max[2]=Math.max(max[2],oz);}
  }
 }
 return {min,max,hipY,parts:asset.parts,armFrames};
}
