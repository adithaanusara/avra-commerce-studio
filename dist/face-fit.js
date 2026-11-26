const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const distance=(a,b,w,h)=>Math.hypot((a.x-b.x)*w,(a.y-b.y)*h);
export function assessFace(result,width,height){
 const faces=result.faceLandmarks||result.landmarks||[];
 if(faces.length!==1)throw new Error(faces.length?'Use a portrait with only one face.':'No clear face found. Add a front-facing portrait with even lighting.');
 const p=faces[0];if(p.length<468||p.some(v=>!Number.isFinite(v.x)||!Number.isFinite(v.y)))throw new Error('Face landmarks could not be read. Try a clearer portrait.');
 const span=(Math.max(...p.map(v=>v.x))-Math.min(...p.map(v=>v.x)))*width;
 if(span<140)throw new Error('Your face is too small for detail. Add a closer portrait; the face should be at least 140 pixels wide.');
 if(p.some(v=>v.x<.008||v.x>.992||v.y<.008||v.y>.992))throw new Error('Leave space around your entire face, including forehead and chin.');
 const l=p[33],r=p[263],nose=p[1],eyes=distance(l,r,width,height),roll=Math.abs(Math.atan2((r.y-l.y)*height,Math.abs(r.x-l.x)*width));
 const balance=distance(l,nose,width,height)/Math.max(1,distance(r,nose,width,height));
 if(roll>.22||balance<.6||balance>1.65)throw new Error('Look straight at the camera with your head upright. A side or tilted face cannot be matched reliably.');
 if(eyes<55)throw new Error('The eyes need more detail. Add a closer, sharper portrait.');
 if(distance(p[13],p[14],width,height)/eyes>.055)throw new Error('Use a neutral expression with lips gently closed. An open mouth or broad smile distorts a neutral 3D head.');
 return {landmarks:p.map(v=>({x:v.x,y:v.y,z:v.z||0})),width,height,facePixels:Math.round(span),quality:span>=260?'clear':'usable',notice:'Approximate photo face. Hidden surfaces, hair and depth remain a fitted base model.'};
}
export function fitFaceOffsets(asset,type,reference,face,width,height){
 const ref=reference.map(p=>[p.x*780,p.y*1120]),src=face.map(p=>[p.x*width,p.y*height]);
 const frame=p=>{const a=p[33],b=p[263],length=Math.hypot(b[0]-a[0],b[1]-a[1]);return {center:[(a[0]+b[0])/2,(a[1]+b[1])/2],axis:[(b[0]-a[0])/length,(b[1]-a[1])/length],length};};
 const r=frame(ref),s=frame(src),scale=r.length/s.length;
 const delta=src.slice(0,468).map((p,i)=>{const x=p[0]-s.center[0],y=p[1]-s.center[1],u=(x*s.axis[0]+y*s.axis[1])*scale,v=(-x*s.axis[1]+y*s.axis[0])*scale;return [r.center[0]+u*r.axis[0]-v*r.axis[1]-ref[i][0],r.center[1]+u*r.axis[1]+v*r.axis[0]-ref[i][1]];});
 const offsets={};
 for(const part of asset.parts){
  const rest=part[type],out=new Float32Array(rest.length);offsets[part.name]=out;
  for(let i=0;i<part.count;i++){
   const k=i*3,x=rest[k],y=rest[k+1],z=rest[k+2];if(y<1.46||z<.065)continue;
   const px=x*(1120/.46)+390,py=1078-(y-1.34)*(1120/.46);let nearest=[];
   for(let j=0;j<468;j++){const d=(px-ref[j][0])**2+(py-ref[j][1])**2;if(nearest.length<6||d<nearest[5][0]){nearest.push([d,j]);nearest.sort((a,b)=>a[0]-b[0]);if(nearest.length>6)nearest.pop();}}
   if(nearest[0][0]>90**2)continue;let dx=0,dy=0,total=0;
   for(const [d,j]of nearest){const w=1/(d+64);dx+=delta[j][0]*w;dy+=delta[j][1]*w;total+=w;}
   const feather=clamp((90-Math.sqrt(nearest[0][0]))/35,0,1)*clamp((z-.065)/.035,0,1);
   out[k]=clamp(dx/total/(1120/.46),-.012,.012)*feather;out[k+1]=clamp(-dy/total/(1120/.46),-.012,.012)*feather;
  }
 }
 return offsets;
}
export function decodeFaceMap(meta,binary){
 const constructors={uint32:Uint32Array,uint16:Uint16Array,uint8:Uint8Array},out={...meta};
 for(const name of ['pixels','ids','weights','alpha']){const a=meta[name];out[name]=new constructors[a.type](binary,a.offset,a.length);}
 return out;
}
export function faceProportions(face,reference,aspect=1,referenceAspect=780/1120){
 const ratio=(p,aspect)=>{const dist=(a,b)=>Math.hypot((p[a].x-p[b].x)*aspect,p[a].y-p[b].y),eyes=dist(33,263);return [dist(234,454)/eyes,dist(10,152)/eyes];};
 const a=ratio(face,aspect),b=ratio(reference,referenceAspect);return {width:clamp(a[0]/b[0],.92,1.08),height:clamp(a[1]/b[1],.94,1.06)};
}
export function projectFacePixels(destination,size,map,portrait,landmarks,strength=.92){
 if(size!==map.size||destination.length!==size*size*4)throw new Error('Face texture dimensions do not match.');
 const source=portrait.data,w=portrait.width,h=portrait.height,out=new Uint8ClampedArray(destination);
 for(let i=0;i<map.count;i++){
  const tri=map.triangles[map.ids[i]],a=landmarks[tri[0]],b=landmarks[tri[1]],c=landmarks[tri[2]],u=map.weights[i*2]/65535,v=map.weights[i*2+1]/65535,t=Math.max(0,1-u-v);
  const x=clamp((a.x*u+b.x*v+c.x*t)*w-.5,0,w-1),y=clamp((a.y*u+b.y*v+c.y*t)*h-.5,0,h-1),xx=Math.floor(x),yy=Math.floor(y),dx=x-xx,dy=y-yy;
  const positions=[(yy*w+xx)*4,(yy*w+Math.min(xx+1,w-1))*4,(Math.min(yy+1,h-1)*w+xx)*4,(Math.min(yy+1,h-1)*w+Math.min(xx+1,w-1))*4],amount=map.alpha[i]/255*clamp(strength,0,1),dest=map.pixels[i]*4;
  for(let ch=0;ch<3;ch++){const color=(source[positions[0]+ch]*(1-dx)+source[positions[1]+ch]*dx)*(1-dy)+(source[positions[2]+ch]*(1-dx)+source[positions[3]+ch]*dx)*dy;out[dest+ch]=out[dest+ch]*(1-amount)+color*amount;}
 }
 return out;
}
