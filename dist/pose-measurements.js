export class PhotoInputError extends Error { constructor(message){super(message);this.name='PhotoInputError';} }

// Return ratios relative to height, so changing height never needs another AI run.
export function measurePose(result,view){
 const fail=message=>{throw new PhotoInputError(message);};
 if(result.landmarks.length!==1)fail(result.landmarks.length?'Use a photo with only one person.':`No clear person found in the ${view} photo. Try a brighter, full-body photo.`);
 const points=result.landmarks[0],required=[11,12,23,24,27,28];
 if(required.some(i=>points[i].y<.01||points[i].y>.99)||Math.max(points[27].visibility,points[28].visibility)<.4)fail(`Include your head and both feet in the ${view} photo.`);
 const m=result.segmentationMasks?.[0];if(!m)fail('The body silhouette could not be read. Try another photo.');
 // Consume the mask inside MediaPipe's callback; no full-resolution mask copy.
 const mask=m.getAsFloat32Array(),w=m.width,h=m.height;
 let top=h,bottom=0,edge=false;
 for(let y=0;y<h;y++){let count=0;for(let x=0;x<w;x++){if(mask[y*w+x]>.65){count++;if(x<2||x>w-3)edge=true;}}if(count>Math.max(2,w*.005)){top=Math.min(top,y);bottom=y;}}
 if(bottom-top<h*.35||top<2||bottom>h-3||edge)fail(`Your ${view} photo is cropped or too far away. Leave space around your whole body.`);
 const pxScale=1/(bottom-top);
 const midpoint=(a,b)=>({x:(points[a].x+points[b].x)/2,y:(points[a].y+points[b].y)/2});const shoulder=midpoint(11,12),hip=midpoint(23,24);
 const widthAt=fraction=>{
  const yy=(shoulder.y+(hip.y-shoulder.y)*fraction)*h,cx=(shoulder.x+(hip.x-shoulder.x)*fraction)*w,widths=[];
  for(let dy=-2;dy<=2;dy++){
   const y=Math.min(h-1,Math.max(0,Math.round(yy+dy)));let x=Math.min(w-1,Math.max(0,Math.round(cx)));
   if(mask[y*w+x]<.5){let found=false;for(let d=1;d<w*.08;d++){if(x-d>=0&&mask[y*w+x-d]>.5){x-=d;found=true;break;}if(x+d<w&&mask[y*w+x+d]>.5){x+=d;found=true;break;}}if(!found)continue;}
   let l=x,r=x;while(l>0&&mask[y*w+l]>.5)l--;while(r<w-1&&mask[y*w+r]>.5)r++;widths.push((r-l)*pxScale);
  }
  if(!widths.length)fail(`Could not measure the ${view} silhouette. Use a plain background.`);
  return widths.sort((a,b)=>a-b)[Math.floor(widths.length/2)];
 };
 const dist=(a,b)=>Math.hypot((points[a].x-points[b].x)*w,(points[a].y-points[b].y)*h)*pxScale;
 return {chest:widthAt(.27),waist:widthAt(.72),hips:widthAt(1),shoulders:dist(11,12)+.025,arm:(dist(11,13)+dist(13,15)+dist(12,14)+dist(14,16))/2,inseam:((points[27].y+points[28].y)/2-hip.y)*h*pxScale-.035,armVisible:Math.min(...[11,12,13,14,15,16].map(i=>points[i].visibility))>.6};
}
export function scaleMeasurements(ratios,height){return Object.fromEntries(Object.entries(ratios).map(([key,value])=>[key,typeof value==='number'?value*height:value]));}
