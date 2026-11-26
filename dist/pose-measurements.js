export class PhotoInputError extends Error { constructor(message){super(message);this.name='PhotoInputError';} }

function bodyComponent(mask,w,h,points){
 // Anchor the silhouette to the detected torso, excluding detached background noise.
 const x0=Math.round((points[11].x+points[12].x+points[23].x+points[24].x)*w/4);
 const y0=Math.round((points[11].y+points[12].y+points[23].y+points[24].y)*h/4);
 const rx=Math.max(3,Math.round(w*.08)),ry=Math.max(3,Math.round(h*.05));
 let seed=-1,best=Infinity;
 for(let y=Math.max(0,y0-ry);y<=Math.min(h-1,y0+ry);y++)for(let x=Math.max(0,x0-rx);x<=Math.min(w-1,x0+rx);x++){
  if(mask[y*w+x]<.5)continue;const distance=(x-x0)**2+(y-y0)**2;if(distance<best){best=distance;seed=y*w+x;}
 }
 const component=new Uint8Array(mask.length);if(seed<0)return component;
 const queue=new Int32Array(mask.length);let head=0,tail=1;queue[0]=seed;component[seed]=1;
 const visit=i=>{if(!component[i]&&mask[i]>=.5){component[i]=1;queue[tail++]=i;}};
 while(head<tail){const i=queue[head++],x=i%w;if(x>0)visit(i-1);if(x<w-1)visit(i+1);if(i>=w)visit(i-w);if(i<mask.length-w)visit(i+w);}
 return component;
}

// Return ratios relative to height, so changing height never needs another AI run.
export function measurePose(result,view){
 const fail=message=>{throw new PhotoInputError(message);};
 if(result.landmarks.length!==1)fail(result.landmarks.length?'Use a photo with only one person.':`No clear person found in the ${view} photo. Try a brighter, full-body photo.`);
 const points=result.landmarks[0],required=[11,12,23,24,27,28];
 if(required.some(i=>!Number.isFinite(points[i].x)||!Number.isFinite(points[i].y)||points[i].y<.01||points[i].y>.99)||Math.max(points[27].visibility,points[28].visibility)<.4)fail(`Include your head and both feet in the ${view} photo.`);
 const m=result.segmentationMasks?.[0];if(!m)fail('The body silhouette could not be read. Try another photo.');
 // Consume the mask inside MediaPipe's callback; no full-resolution mask copy.
 const mask=m.getAsFloat32Array(),w=m.width,h=m.height;
 const component=bodyComponent(mask,w,h,points);
 let top=h,bottom=0,topContact=0,bottomContact=0,leftContact=0,rightContact=0;
 for(let y=0;y<h;y++){let count=0;for(let x=0;x<w;x++){
  const i=y*w+x;if(component[i]&&mask[i]>.65){count++;if(y<2)topContact++;if(y>=h-2)bottomContact++;if(x<2)leftContact++;if(x>=w-2)rightContact++;}
 }if(count>Math.max(2,w*.005)){top=Math.min(top,y);bottom=y;}}
 if(bottom<=top)fail(`The ${view} body outline is unclear. Try even lighting and a plain background.`);
 // One noisy edge pixel is not evidence of a cropped person. Require sustained
 // contact with the image edge, and report framing and distance separately.
 if(topContact>Math.max(8,w*.06)||bottomContact>Math.max(8,w*.06)||leftContact>Math.max(8,h*.06)||rightContact>Math.max(8,h*.06))fail(`Part of your body appears cut off in the ${view} photo. Include the top of your head, both feet and both arms with a little space around them.`);
 if(bottom-top<Math.max(48,h*.22))fail(`You look too small in the ${view} photo. Move the camera closer while keeping your whole body in frame.`);
 const pxScale=1/(bottom-top);
 const midpoint=(a,b)=>({x:(points[a].x+points[b].x)/2,y:(points[a].y+points[b].y)/2});const shoulder=midpoint(11,12),hip=midpoint(23,24);
 const widthAt=fraction=>{
  const yy=(shoulder.y+(hip.y-shoulder.y)*fraction)*h,cx=(shoulder.x+(hip.x-shoulder.x)*fraction)*w,widths=[];
  for(let dy=-2;dy<=2;dy++){
   const y=Math.min(h-1,Math.max(0,Math.round(yy+dy)));let x=Math.min(w-1,Math.max(0,Math.round(cx)));
   if(!component[y*w+x]){let found=false;for(let d=1;d<w*.08;d++){if(x-d>=0&&component[y*w+x-d]){x-=d;found=true;break;}if(x+d<w&&component[y*w+x+d]){x+=d;found=true;break;}}if(!found)continue;}
   let l=x,r=x;while(l>0&&component[y*w+l])l--;while(r<w-1&&component[y*w+r])r++;widths.push((r-l)*pxScale);
  }
  if(!widths.length)fail(`Could not measure the ${view} silhouette. Use a plain background.`);
  return widths.sort((a,b)=>a-b)[Math.floor(widths.length/2)];
 };
 const dist=(a,b)=>Math.hypot((points[a].x-points[b].x)*w,(points[a].y-points[b].y)*h)*pxScale;
 return {chest:widthAt(.27),waist:widthAt(.72),hips:widthAt(1),shoulders:dist(11,12)+.025,arm:(dist(11,13)+dist(13,15)+dist(12,14)+dist(14,16))/2,inseam:((points[27].y+points[28].y)/2-hip.y)*h*pxScale-.035,armVisible:Math.min(...[11,12,13,14,15,16].map(i=>points[i].visibility))>.6};
}
export function scaleMeasurements(ratios,height){return Object.fromEntries(Object.entries(ratios).map(([key,value])=>[key,typeof value==='number'?value*height:value]));}
