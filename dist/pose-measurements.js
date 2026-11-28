import { readPoseMask, MaskReadbackError } from './pose-mask.js?v=preview21';
import { estimateSkinTone } from './skin-tone.js?v=preview21';

export class PhotoInputError extends Error { constructor(message){super(message);this.name='PhotoInputError';this.kind='photo';} }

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
export function measurePose(result,view,pixels=null){
 const fail=message=>{throw new PhotoInputError(message);};
 if(result.landmarks.length!==1)fail(result.landmarks.length?'Use a photo with only one person.':`No clear person found in the ${view} photo. Try a brighter, full-body photo.`);
 const points=result.landmarks[0],required=[11,12,23,24,27,28];
 if(required.some(i=>!Number.isFinite(points[i]?.x)||!Number.isFinite(points[i]?.y)))fail(`Body landmarks could not be read in the ${view} photo. You can enter measurements manually.`);
 const messages=[];
 if(required.some(i=>points[i].y<.01||points[i].y>.99)||Math.max(points[27].visibility,points[28].visibility)<.4)messages.push(`${view}: AI is unsure about the feet. Check the head and feet lines before using these estimates.`);
 const m=result.segmentationMasks?.[0];if(!m)fail('The body silhouette could not be read. Try another photo.');
 // Consume the mask inside MediaPipe's callback; no full-resolution mask copy.
 const mask=readPoseMask(m),w=m.width,h=m.height;
 const component=bodyComponent(mask,w,h,points);
 let top=h,bottom=0,topContact=0,bottomContact=0,leftContact=0,rightContact=0;
 for(let y=0;y<h;y++){let count=0;for(let x=0;x<w;x++){
  const i=y*w+x;if(component[i]&&mask[i]>.65){count++;if(y<2)topContact++;if(y>=h-2)bottomContact++;if(x<2)leftContact++;if(x>=w-2)rightContact++;}
 }if(count>Math.max(2,w*.005)){top=Math.min(top,y);bottom=y;}}
 if(bottom<=top)throw new MaskReadbackError('The body outline did not line up with the detected pose. Compatible analysis is needed on this device.');
 // Edge contact can also come from shadows, clothing or a body that fills the
 // frame. Let the person review the detected bounds instead of declaring a crop.
 if(topContact>Math.max(8,w*.06)||bottomContact>Math.max(8,w*.06)||leftContact>Math.max(8,h*.06)||rightContact>Math.max(8,h*.06))messages.push(`${view}: the outline reaches the photo edge. Check the head and feet lines; this does not necessarily mean the photo is cropped.`);
 if(bottom-top<24)fail(`The ${view} body outline is too small to measure reliably. Try a closer view or enter measurements manually.`);
 if(bottom-top<Math.max(48,h*.22))messages.push(`${view}: the detected outline is small. Check its height lines and review the estimates carefully.`);
 const pxScale=1/(bottom-top);
 const midpoint=(a,b)=>({x:(points[a].x+points[b].x)/2,y:(points[a].y+points[b].y)/2});const shoulder=midpoint(11,12),hip=midpoint(23,24);
 const widthAt=(fraction,label)=>{
  const yy=(shoulder.y+(hip.y-shoulder.y)*fraction)*h,cx=(shoulder.x+(hip.x-shoulder.x)*fraction)*w,widths=[];
  for(let dy=-2;dy<=2;dy++){
   const y=Math.min(h-1,Math.max(0,Math.round(yy+dy)));let x=Math.min(w-1,Math.max(0,Math.round(cx)));
   if(!component[y*w+x]){let found=false;for(let d=1;d<w*.08;d++){if(x-d>=0&&component[y*w+x-d]){x-=d;found=true;break;}if(x+d<w&&component[y*w+x+d]){x+=d;found=true;break;}}if(!found)continue;}
   let l=x,r=x;while(l>0&&component[y*w+l])l--;while(r<w-1&&component[y*w+r])r++;widths.push((r-l)*pxScale);
  }
  if(!widths.length){messages.push(`${view}: the ${label} outline is unclear. Enter that measurement manually.`);return null;}
  return widths.sort((a,b)=>a-b)[Math.floor(widths.length/2)];
 };
 const dist=(a,b)=>Math.hypot((points[a].x-points[b].x)*w,(points[a].y-points[b].y)*h)*pxScale;
 const shoulders=dist(11,12)+.025;
 let chest=widthAt(.27,'chest');
 if(view==='front'&&Number.isFinite(chest)&&chest>shoulders*1.12){
  // Upper arms and sleeves can merge into the chest silhouette. Find the first
  // nearby row where that merge separates; never clamp a person's body width.
  for(const fraction of [.32,.35,.38,.42]){const candidate=widthAt(fraction,'chest');if(Number.isFinite(candidate)&&candidate<chest*.8){chest=candidate;messages.push('front: sleeves or arms overlap the upper chest line. Check the chest estimate with a tape measure.');break;}}
 }
 return {chest,waist:widthAt(.72,'waist'),hips:widthAt(1,'hips'),shoulders,arm:(dist(11,13)+dist(13,15)+dist(12,14)+dist(14,16))/2,inseam:((points[27].y+points[28].y)/2-hip.y)*h*pxScale-.035,armVisible:Math.min(...[11,12,13,14,15,16].map(i=>points[i].visibility))>.6,skinTone:pixels?estimateSkinTone(pixels,points,{data:mask,width:w,height:h}):null,quality:{messages,frame:{top:top/h,bottom:bottom/h}}};
}
// A bounded recovery path when the browser cannot produce segmentation masks.
// Circumferences remain missing; landmark ratios are explicitly approximate.
export function measureLandmarks(result,view,width,height){
 if(result.landmarks?.length!==1)throw new PhotoInputError(result.landmarks?.length?'Use a photo with only one person.':`No clear person found in the ${view} photo. Try a brighter, full-body photo.`);
 const p=result.landmarks[0],valid=i=>Number.isFinite(p[i]?.x)&&Number.isFinite(p[i]?.y),required=[11,12,23,24,27,28];
 if(required.some(i=>!valid(i)))throw new PhotoInputError(`Body landmarks could not be read in the ${view} photo. Enter measurements manually.`);
 const face=p.slice(0,11).filter(q=>Number.isFinite(q.y)),feet=[27,28,29,30,31,32].filter(valid);if(!face.length)throw new PhotoInputError('The head could not be located. Use a full-body photo.');
 const head=Math.min(...face.map(q=>q.y)),ankle=(p[27].y+p[28].y)/2,top=Math.max(0,head-(ankle-head)*.09),bottom=Math.min(1,Math.max(...feet.map(i=>p[i].y)));
 if(bottom-top<.15||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new PhotoInputError('The head and feet could not be framed. Use a full-body photo.');
 const aspect=width/height,span=bottom-top,dist=(a,b)=>valid(a)&&valid(b)?Math.hypot((p[a].x-p[b].x)*aspect,p[a].y-p[b].y)/span:null,armVisible=[11,12,13,14,15,16].every(i=>valid(i)&&p[i].visibility>.6);
 return {chest:null,waist:null,hips:null,shoulders:dist(11,12)+.025,arm:armVisible?(dist(11,13)+dist(13,15)+dist(12,14)+dist(14,16))/2:null,inseam:(ankle-(p[23].y+p[24].y)/2)/span-.035,armVisible,skinTone:null,quality:{messages:[`${view}: safe mode could not measure the body outline. Enter chest, waist and hips manually. Head/feet lines and limb estimates come from landmarks; review them carefully.`],frame:{top,bottom},landmarksOnly:true}};
}
export function scaleMeasurements(ratios,height){return Object.fromEntries(Object.entries(ratios).map(([key,value])=>[key,typeof value==='number'?value*height:value]));}

export function adjustPhotoFrame(ratios,frame){
 if(!frame)return ratios;
 const old=ratios.quality?.frame;
 if(!old||!Number.isFinite(frame.top)||!Number.isFinite(frame.bottom)||frame.top<0||frame.bottom>1||frame.bottom-frame.top<.15)throw new PhotoInputError('Leave at least 15% of the photo between the head and feet lines.');
 const factor=(old.bottom-old.top)/(frame.bottom-frame.top),adjusted={...ratios};
 for(const id of ['chest','waist','hips','shoulders','arm','inseam']){
  if(!Number.isFinite(ratios[id]))continue;
  const offset=id==='shoulders'?.025:id==='inseam'?-.035:0;
  adjusted[id]=(ratios[id]-offset)*factor+offset;
 }
 adjusted.quality={...ratios.quality,frame:{...frame},manualFrame:true};return adjusted;
}
