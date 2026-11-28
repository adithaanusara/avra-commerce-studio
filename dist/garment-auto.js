// AI pose landmarks constrain the search. Pixel components preserve visible
// print and buttons; this is not a trained garment reconstruction model.
import {validateQuad,detectArtwork} from './artwork.js?v=preview22';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]||0;
const rect=(l,t,r,b,w,h)=>[[l/w,t/h],[r/w,t/h],[r/w,b/h],[l/w,b/h]];
function components(mask,w,h){const seen=new Uint8Array(mask.length),queue=new Int32Array(mask.length),out=[];for(let seed=0;seed<mask.length;seed++){if(!mask[seed]||seen[seed])continue;let head=0,tail=1,l=w,r=0,t=h,b=0,sx=0,sy=0;queue[0]=seed;seen[seed]=1;while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);sx+=x;sy+=y;for(const j of [x?i-1:-1,x<w-1?i+1:-1,y?i-w:-1,y<h-1?i+w:-1])if(j>=0&&mask[j]&&!seen[j]){seen[j]=1;queue[tail++]=j;}}out.push({l,r,t,b,x:sx/tail,y:sy/tail,n:tail});}return out;}
function dilate(mask,w,h,r){const W=w+1,sum=new Uint32Array(W*(h+1)),out=new Uint8Array(w*h);for(let y=0;y<h;y++){let row=0;for(let x=0;x<w;x++){row+=mask[y*w+x];sum[(y+1)*W+x+1]=sum[y*W+x+1]+row;}}for(let y=0;y<h;y++)for(let x=0;x<w;x++){const l=Math.max(0,x-r),right=Math.min(w,x+r+1),t=Math.max(0,y-r),b=Math.min(h,y+r+1);out[y*w+x]=sum[b*W+right]-sum[t*W+right]-sum[b*W+l]+sum[t*W+l]>0?1:0;}return out;}
const skin=(r,g,b)=>r>95&&r>g*1.1&&r-b>25&&g>b*.9&&r-g<110;
export function detectGarmentDetails(pixels,{points=null,crop=null}={}){
 const {width:w,height:h,data}=pixels;if(!w||!h||data.length!==w*h*4)throw new Error('The garment photo could not be read.');
 const hasPose=points?.length>=25&&[11,12,23,24].every(i=>Number.isFinite(points[i]?.x)&&Number.isFinite(points[i]?.y));
 let shoulderY,hipY,shoulderX,hipX,span,bottomLimit;
 if(hasPose){shoulderY=(points[11].y+points[12].y)*h/2;hipY=(points[23].y+points[24].y)*h/2;shoulderX=(points[11].x+points[12].x)*w/2;hipX=(points[23].x+points[24].x)*w/2;span=Math.abs(points[11].x-points[12].x)*w;bottomLimit=Math.max(points[27]?.y||.92,points[28]?.y||.92)*h;}
 else if(crop){shoulderY=crop.top*h;hipY=(crop.top+(crop.bottom-crop.top)*.55)*h;shoulderX=hipX=(crop.left+crop.right)*w/2;span=(crop.right-crop.left)*w*.75;bottomLimit=crop.bottom*h;}
 else return {status:'uncertain',message:'The garment area could not be located. Try a clear garment-only photo.',buttons:null,print:null};
 const torso=hipY-shoulderY;if(torso<h*.08||span<w*.08)return {status:'uncertain',message:'The garment is too small or obscured for automatic details.',buttons:null,print:null};
 const cx=y=>shoulderX+(hipX-shoulderX)*clamp((y-shoulderY)/torso,0,1.8),bins=new Map();
 for(let y=Math.round(shoulderY+torso*.2);y<Math.min(h,hipY+torso*.25);y+=2)for(let x=Math.round(cx(y)-span*.27);x<cx(y)+span*.27;x+=2){if(x<0||x>=w)continue;const k=(y*w+x)*4,r=data[k],g=data[k+1],b=data[k+2];if(skin(r,g,b))continue;const key=(r>>4)*256+(g>>4)*16+(b>>4),a=bins.get(key)||[];a.push([r,g,b]);bins.set(key,a);}
 const cluster=[...bins.values()].sort((a,b)=>b.length-a.length)[0];if(!cluster?.length)return {status:'uncertain',message:'The fabric colour could not be separated from the photo.',buttons:null,print:null};
 const color=[0,1,2].map(c=>median(cluster.map(p=>p[c]))),baseL=color.reduce((a,b)=>a+b)/3,baseNorm=Math.hypot(...color)||1;
 const fabric=(r,g,b)=>{const n=Math.hypot(r,g,b)||1,cos=(r*color[0]+g*color[1]+b*color[2])/(n*baseNorm);return baseL<35?Math.max(r,g,b)<100&&Math.max(r,g,b)-Math.min(r,g,b)<38:cos>.967&&n/baseNorm>.32&&n/baseNorm<2.6;};
 const bounds=new Array(h),y0=clamp(Math.round(shoulderY-torso*.06),0,h-1),y1=clamp(Math.round(bottomLimit),0,h-1);let garmentBottom=hipY,empty=0;
 for(let y=y0;y<=y1;y++){let l=w,r=0,count=0;for(let x=clamp(Math.round(cx(y)-span*.78),0,w-1);x<=Math.min(w-1,cx(y)+span*.78);x++){const k=(y*w+x)*4;if(fabric(data[k],data[k+1],data[k+2])){l=Math.min(l,x);r=x;count++;}}if(count>span*.24&&r-l>span*.3){bounds[y]=[l,r];garmentBottom=y;empty=0;}else if(y>hipY&&++empty>torso*.14)break;}
 // Avoid copying background through silhouette edges, collar, hands or watermarks.
 const buttonMask=new Uint8Array(w*h),ink=new Uint8Array(w*h),limit=clamp(Math.round(garmentBottom-torso*.04),0,h-1);
 for(let y=y0;y<=limit;y++){const edge=bounds[y];if(!edge)continue;const l=Math.max(edge[0]+span*.06,cx(y)-span*.68),r=Math.min(edge[1]-span*.06,cx(y)+span*.68);for(let x=Math.max(0,Math.ceil(l));x<=Math.min(w-1,r);x++){const i=y*w+x,k=i*4,R=data[k],G=data[k+1],B=data[k+2],L=(R+G+B)/3,range=Math.max(R,G,B)-Math.min(R,G,B);if(data[k+3]<180||fabric(R,G,B))continue;
  const neutral=range<65,brown=R>30&&G>22&&R>B*.82&&G>B*.76&&R>G*.8;
  if((brown&&L<205)||(neutral&&Math.abs(L-baseL)>45))buttonMask[i]=1;
  if((L>baseL+42&&Math.min(R,G,B)>baseL+16)||(baseL>55&&L<baseL-35&&neutral)||(!neutral&&Math.hypot(R-color[0],G-color[1],B-color[2])>100))ink[i]=1;
 }}
 const skinMask=new Uint8Array(w*h);for(let y=y0;y<Math.min(limit,shoulderY+torso*.42);y++)for(let x=Math.max(0,Math.round(cx(y)-span*.6));x<Math.min(w,cx(y)+span*.6);x++){const k=(y*w+x)*4;if(skin(data[k],data[k+1],data[k+2]))skinMask[y*w+x]=1;}
 const exposed=components(skinMask,w,h).filter(c=>c.t<shoulderY+torso*.04&&c.n>span*torso*.005);
 for(const c of exposed)for(let y=c.t;y<=c.b;y++)for(let x=c.l;x<=c.r;x++)if(skinMask[y*w+x])ink[y*w+x]=0;
 let raw=components(buttonMask,w,h).filter(c=>{const bw=c.r-c.l+1,bh=c.b-c.t+1;return c.n>=2&&c.n<span*span*.012&&bw/bh>.28&&bw/bh<2.7&&bw>Math.max(.9,span*.006)&&bw<span*.11&&bh>h*.001&&bh<torso*.12&&c.n/(bw*bh)>.25;}).map(c=>({...c,radius:Math.max(c.r-c.l+1,c.b-c.t+1)/2,rgb:[...data.slice((Math.round(c.y)*w+Math.round(c.x))*4,(Math.round(c.y)*w+Math.round(c.x))*4+3)]}));
 // Bound line-search work on noisy/all-over patterns before the cubic search.
 raw=raw.filter(p=>Math.abs(p.x-cx(p.y))<span*.48).sort((a,b)=>Math.abs(a.x-cx(a.y))-Math.abs(b.x-cx(b.y))).slice(0,100);
 raw=raw.filter(p=>{const peers=raw.filter(q=>Math.abs(q.y-p.y)<Math.max(3,p.radius));return peers.length<4||Math.max(...peers.map(q=>q.x))-Math.min(...peers.map(q=>q.x))<span*.5;});
 let line=null;
 for(let a=0;a<raw.length;a++)for(let b=a+1;b<raw.length;b++){const A=raw[a],B=raw[b],dy=B.y-A.y;if(Math.abs(dy)<torso*.25||Math.abs((B.x-A.x)/dy)>.45)continue;const slope=(B.x-A.x)/dy,offset=A.x-slope*A.y,matches=raw.filter(p=>Math.abs(p.x-slope*p.y-offset)<Math.max(3,p.radius*2.2)&&Math.max(p.radius,A.radius)/Math.min(p.radius,A.radius)<2.8&&Math.hypot(...p.rgb.map((v,c)=>v-A.rgb[c]))<110).sort((a,b)=>a.y-b.y),unique=matches.filter((p,i)=>!i||p.y-matches[i-1].y>torso*.035);if(unique.length<4)continue;const length=unique.at(-1).y-unique[0].y,gaps=unique.slice(1).map((p,i)=>p.y-unique[i].y),gap=median(gaps.slice());if(length<torso*.55||gaps.some(g=>g<gap*.38||g>gap*2.2))continue;const score=unique.length*length;if(!line||score>line.score)line={points:unique,slope,offset,score};}
 let buttons=null;
 if(line){const ps=line.points,mx=ps.reduce((s,p)=>s+p.x,0)/ps.length,my=ps.reduce((s,p)=>s+p.y,0)/ps.length;line.slope=ps.reduce((s,p)=>s+(p.x-mx)*(p.y-my),0)/ps.reduce((s,p)=>s+(p.y-my)**2,0);line.offset=mx-line.slope*my;const rad=median(ps.map(p=>p.radius)),pad=Math.max(2,rad*2.15),t=Math.max(y0,ps[0].y-pad),b=Math.min(limit,ps.at(-1).y+pad),half=Math.max(3,rad*2.15,...ps.map(p=>Math.abs(p.x-line.offset-line.slope*p.y)+p.radius*1.2+1)),x=y=>line.offset+line.slope*y;const quad=[[x(t)-half,t],[x(t)+half,t],[x(b)+half,b],[x(b)-half,b]].map(p=>[clamp(p[0]/w,0,1),clamp(p[1]/h,0,1)]);try{validateQuad(quad);buttons={quad,count:ps.length,points:ps.map(p=>({x:p.x/w,y:p.y/h,radius:p.radius/w})),confidence:'high'};}catch{}
  // Centre-row button pixels must not become the embroidery crop.
  for(let y=y0;y<=limit;y++)for(let x=Math.max(0,Math.floor(line.offset+line.slope*y-half*1.5));x<Math.min(w,line.offset+line.slope*y+half*1.5);x++)ink[y*w+x]=0;
 }
 const radius=Math.max(1,Math.round(span*.027)),joined=dilate(ink,w,h,radius),panels=components(joined,w,h).filter(c=>{const width=c.r-c.l,height=c.b-c.t;return width>span*.07&&width<span*1.3&&height>torso*.08&&height<torso*1.65&&c.n>span*torso*.006&&c.t>shoulderY-torso*.02&&c.b<garmentBottom;}).sort((a,b)=>b.n-a.n);
 let print=null;if(panels.length){const p=panels[0],l=clamp(p.l+radius-2-span*((p.r-p.l)<span*.6?.08:.025),0,w-1),r=clamp(p.r-radius+2+span*((p.r-p.l)<span*.6?.08:.025),l+2,w-1),t=clamp(p.t+radius-2,0,h-1),b=clamp(p.b-radius+2,t+2,h-1);try{const quad=validateQuad(rect(l,t,r,b,w,h));print={quad,confidence:'estimate',isolate:true,color};}catch{}}
 if(print&&Math.max(...color)-Math.min(...color)<45){
  const scale=Math.min(1,512/Math.max(w,h)),sw=Math.round(w*scale),sh=Math.round(h*scale),small=new Uint8ClampedArray(sw*sh*4);
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const at=(Math.min(h-1,Math.round(y/scale))*w+Math.min(w-1,Math.round(x/scale)))*4;small.set(data.subarray(at,at+4),(y*sw+x)*4);}
  const suggested=detectArtwork({width:sw,height:sh,data:small}).quad;
  if(suggested){const box=print.quad,l=box[0][0]-.035,r=box[1][0]+.035,t=box[0][1]-.025,b=box[2][1]+.025,area=q=>Math.abs(q.reduce((sum,p,i)=>sum+p[0]*q[(i+1)%4][1]-q[(i+1)%4][0]*p[1],0)/2);if(suggested.every(p=>p[0]>=l&&p[0]<=r&&p[1]>=t&&p[1]<=b)&&area(suggested)>area(box)*.4)print.quad=suggested;}
 }
 // Dense rectangular panels get robust edge lines. Thin watermark text can
 // otherwise pull a corner sideways or cut off the last printed border.
 if(print&&panels.length&&Math.max(...color)-Math.min(...color)<45){const p=panels[0],rows=[];let solid=0;for(let y=p.t+radius;y<=p.b-radius;y++){let l=w,r=-1,count=0;for(let x=p.l;x<=p.r;x++)if(ink[y*w+x]){l=Math.min(l,x);r=x;count++;}solid+=count;if(r-l>(p.r-p.l)*.4)rows.push({y,l,r});}
  if(solid/Math.max(1,(p.r-p.l)*(p.b-p.t))>.3&&rows.length>20){const sample=rows.filter((_,i)=>i%Math.max(1,Math.floor(rows.length/55))===0),fit=key=>{const slopes=[];for(let i=0;i<sample.length;i++)for(let j=i+1;j<sample.length;j++)if(sample[j].y-sample[i].y>(p.b-p.t)*.3)slopes.push((sample[j][key]-sample[i][key])/(sample[j].y-sample[i].y));const slope=median(slopes),offset=median(sample.map(r=>r[key]-slope*r.y));return y=>offset+slope*y;},left=fit('l'),right=fit('r'),bottom=p.b-radius+2,quad=[print.quad[0],print.quad[1],[clamp((right(bottom)+3)/w,0,1),bottom/h],[clamp((left(bottom)-3)/w,0,1),bottom/h]];try{print.quad=validateQuad(quad);}catch{}}
 }
 let sleeves=null;
 if(hasPose){const fractions=[];for(const ids of [[11,13,15],[12,14,16]]){if(ids.slice(0,2).some(i=>!points[i]||points[i].visibility<.55)||!points[ids[2]])continue;const a=points[ids[0]],b=points[ids[1]],c=points[ids[2]],upper=Math.hypot((b.x-a.x)*w,(b.y-a.y)*h),lower=Math.hypot((c.x-b.x)*w,(c.y-b.y)*h),total=upper+lower;let last=0,miss=0,hitsInRow=0,started=false;for(let i=2;i<=38;i++){const t=i/40,dist=t*total,from=dist<=upper?a:b,to=dist<=upper?b:c,u=dist<=upper?dist/upper:(dist-upper)/lower,x=Math.round((from.x+(to.x-from.x)*u)*w),y=Math.round((from.y+(to.y-from.y)*u)*h);let hits=0,count=0;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue;const k=((y+dy)*w+x+dx)*4;count++;if(fabric(data[k],data[k+1],data[k+2]))hits++;}if(count&&hits/count>.5){last=t;miss=0;if(++hitsInRow>=3)started=true;}else{hitsInRow=0;if(started&&++miss>=4)break;if(!started&&t>.45){last=0;break;}}}fractions.push(last);}if(fractions.length&&((fractions.length===2&&Math.abs(fractions[0]-fractions[1])<.3)||Math.min(...fractions)<.55)){const fraction=fractions.length===2&&Math.abs(fractions[0]-fractions[1])<.3?(fractions[0]+fractions[1])/2:Math.min(...fractions);sleeves={fraction,style:fraction<.18?'sleeveless':fraction<.55?'short':fraction<.9?'three-quarter':'long',confidence:'estimate'};}}
 const shoulderToAnkle=hasPose?((points[27].y+points[28].y)*h/2-shoulderY):0;
 const proportions=shoulderToAnkle>torso?{lengthRatio:clamp((garmentBottom-shoulderY)/shoulderToAnkle*.74,.32,.82),hemPosition:garmentBottom<((points[25].y+points[26].y)*h/2+torso*.12)?'near or above the knee':'below the knee'}:null;
 const neckline=exposed.length?{depth:Math.max(...exposed.map(c=>c.b))-shoulderY}:null;
 const chestRows=[];for(let y=Math.round(shoulderY+torso*.3);y<shoulderY+torso*.6;y++)if(bounds[y])chestRows.push(bounds[y][1]-bounds[y][0]);
 const geometry={chestSpan:median(chestRows),top:Math.max(0,shoulderY-torso*.1)/h,bottom:garmentBottom/h,centerTop:shoulderX/w,centerHip:hipX/w,hip:hipY/h,width:w,height:h};
 return {proportions,neckline:neckline?{depthRatio:Math.max(0,neckline.depth)/(garmentBottom-shoulderY)}:null,sleeves,status:buttons||print?'detected':'no-details',worn:hasPose,color,buttons,print,geometry,method:hasPose?'pose-assisted':'image',message:buttons||print?`${buttons?buttons.count+' buttons':''}${buttons&&print?' and ':''}${print?'print / embroidery':''} detected automatically.`:'No separate print or button row detected. Plain fabric will be used; optional correction is available.'};
}
export function automaticPlacement(detection,length,measurements=null){
 const g=detection.geometry;if(!g||!Number.isFinite(length)||length<=0)throw new Error('Enter the actual garment length for detail placement.');const lengthScale=length/((g.bottom-g.top)*g.height),scale=measurements?.chest>0&&g.chestSpan>0?(measurements.chest/2.58)/g.chestSpan:lengthScale,mid=q=>q.reduce((s,p)=>s+p[0],0)/4;
 const placement=q=>{const top=(q[0][1]+q[1][1])/2,bottom=(q[2][1]+q[3][1])/2,width=(Math.hypot((q[1][0]-q[0][0])*g.width,(q[1][1]-q[0][1])*g.height)+Math.hypot((q[2][0]-q[3][0])*g.width,(q[2][1]-q[3][1])*g.height))/2,center=detection.buttons?(()=>{const q=detection.buttons.quad,rt=(q[0][1]+q[1][1])/2,rb=(q[2][1]+q[3][1])/2,t=clamp(((top+bottom)/2-rt)/(rb-rt),0,1);return (q[0][0]+q[1][0])/2*(1-t)+(q[2][0]+q[3][0])/2*t;})():g.centerTop+(g.centerHip-g.centerTop)*clamp(((top+bottom)/2-g.top)/(g.hip-g.top),0,1.8);return {width:width*scale,height:(bottom-top)*g.height*scale,top:Math.max(0,(top-g.top)*g.height*scale),offset:(mid(q)-center)*g.width*scale};};
 return {print:detection.print?placement(detection.print.quad):null,row:detection.buttons?{...placement(detection.buttons.quad),offset:0,linkPrint:true,raised:true}:null};
}
