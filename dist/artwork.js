// Extract visible artwork using its original pixels, without synthesising detail.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function validateQuad(q){
 if(!Array.isArray(q)||q.length!==4||q.some(p=>p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>1)))throw new Error('Keep all four artwork corners inside the photo.');
 let area=0;for(let i=0;i<4;i++){const a=q[i],b=q[(i+1)%4],c=q[(i+2)%4];if((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0])<=.00001)throw new Error('Select corners clockwise: top left, top right, bottom right, bottom left.');area+=a[0]*b[1]-b[0]*a[1];}if(area/2<.001)throw new Error('Select a larger artwork area.');return q;
}
export function detectArtwork({width:w,height:h,data}){
 const mask=new Uint8Array(w*h),seen=new Uint8Array(w*h),queue=new Int32Array(w*h),x0=Math.round(w*.15),x1=Math.round(w*.85),y0=Math.round(h*.16),y1=Math.round(h*.82);let skin=0,samples=0;
 for(let y=Math.round(h*.06);y<h*.36;y++)for(let x=Math.round(w*.25);x<w*.75;x++){const k=(y*w+x)*4,r=data[k],g=data[k+1],b=data[k+2];samples++;if(r>85&&r>g*1.08&&r-b>20&&g>b*.9&&r-g<100)skin++;}
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const k=(y*w+x)*4,r=data[k],g=data[k+1],b=data[k+2];if(data[k+3]>200&&Math.min(r,g,b)>145&&Math.max(r,g,b)-Math.min(r,g,b)<65)mask[y*w+x]=1;}
 // Join thin dark lines inside a printed panel for corner suggestion only.
 // Original image pixels are never altered by this detection mask.
 const dilated=new Uint8Array(w*h),closed=new Uint8Array(w*h),radius=Math.max(1,Math.round(w/170));
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){let found=0;for(let dy=-radius;dy<=radius&&!found;dy++)for(let dx=-radius;dx<=radius;dx++)if(mask[clamp(y+dy,0,h-1)*w+clamp(x+dx,0,w-1)]){found=1;break;}dilated[y*w+x]=found;}
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){let keep=1;for(let dy=-radius;dy<=radius&&keep;dy++)for(let dx=-radius;dx<=radius;dx++)if(!dilated[clamp(y+dy,0,h-1)*w+clamp(x+dx,0,w-1)]){keep=0;break;}closed[y*w+x]=keep;}mask.set(closed);
 let best=null,bestScore=0;
 for(let seed=y0*w+x0;seed<y1*w+x1;seed++){if(!mask[seed]||seen[seed])continue;let head=0,tail=1,border=false,l=w,r=0,t=h,b=0;queue[0]=seed;seen[seed]=1;
  while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);if(x<=x0+radius||x>=x1-1-radius||y<=y0+radius||y>=y1-1-radius)border=true;for(const next of [x?i-1:-1,x<w-1?i+1:-1,y?i-w:-1,y<h-1?i+w:-1])if(next>=0&&mask[next]&&!seen[next]){seen[next]=1;queue[tail++]=next;}}
  if(border||tail<w*h*.004||r-l<w*.04||b-t<h*.04||r-l>w*.48||b-t>h*.48)continue;
  const score=tail*(1-Math.abs((l+r)/(2*w)-.5));if(score<=bestScore)continue;bestScore=score;const corners=[null,null,null,null],ext=[Infinity,-Infinity,-Infinity,Infinity];
  for(let j=0;j<tail;j++){const i=queue[j],x=(i%w)/(w-1),y=Math.floor(i/w)/(h-1),sum=x+y,diff=x-y;if(sum<ext[0]){ext[0]=sum;corners[0]=[x,y];}if(diff>ext[1]){ext[1]=diff;corners[1]=[x,y];}if(sum>ext[2]){ext[2]=sum;corners[2]=[x,y];}if(diff<ext[3]){ext[3]=diff;corners[3]=[x,y];}}
  try{best=validateQuad(corners);}catch{best=null;}
 }
 if(best){const center=[0,1].map(c=>best.reduce((s,p)=>s+p[c],0)/4);best=best.map(p=>p.map((v,c)=>clamp(center[c]+(v-center[c])*1.025,0,1)));}
 return {quad:best,worn:skin/samples>.025&&skin/samples<.5,confidence:best?'suggested':'manual'};
}
function transform(q){
 const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=validateQuad(q),dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3,det=dx1*dy2-dx2*dy1;
 let g=0,h=0;if(Math.abs(dx3)+Math.abs(dy3)>1e-10){if(Math.abs(det)<1e-10)throw new Error('Artwork corners are too close together.');g=(dx3*dy2-dx2*dy3)/det;h=(dx1*dy3-dx3*dy1)/det;}
 return [x1-x0+g*x1,x3-x0+h*x3,x0,y1-y0+g*y1,y3-y0+h*y3,y0,g,h];
}
export function rectifyArtwork(pixels,quad,maxSize=1536){
 const {width:w,height:h,data}=pixels,q=validateQuad(quad),dist=(a,b)=>Math.hypot((a[0]-b[0])*w,(a[1]-b[1])*h),rawW=(dist(q[0],q[1])+dist(q[3],q[2]))/2,rawH=(dist(q[0],q[3])+dist(q[1],q[2]))/2,scale=Math.min(1,maxSize/Math.max(rawW,rawH)),width=Math.max(2,Math.round(rawW*scale)),height=Math.max(2,Math.round(rawH*scale)),out=new Uint8ClampedArray(width*height*4),A=transform(q);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const u=x/(width-1),v=y/(height-1),d=A[6]*u+A[7]*v+1,sx=clamp((A[0]*u+A[1]*v+A[2])/d*(w-1),0,w-1),sy=clamp((A[3]*u+A[4]*v+A[5])/d*(h-1),0,h-1),ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy,k=(y*width+x)*4;for(let c=0;c<4;c++){const at=(xx,yy)=>data[(Math.min(h-1,yy)*w+Math.min(w-1,xx))*4+c];out[k+c]=at(ix,iy)*(1-fx)*(1-fy)+at(ix+1,iy)*fx*(1-fy)+at(ix,iy+1)*(1-fx)*fy+at(ix+1,iy+1)*fx*fy;}}
 return {width,height,data:out,aspect:rawW/rawH};
}
export function artworkFabricColor({width:w,height:h,data},quad){
 const colors=[];for(let i=0;i<40;i++){const t=.1+i/50;for(const side of [0,1]){const a=quad[side?1:0],b=quad[side?2:3],x=clamp(a[0]*(1-t)+b[0]*t+(side?.025:-.025),0,1),y=a[1]*(1-t)+b[1]*t,k=(Math.round(y*(h-1))*w+Math.round(x*(w-1)))*4;colors.push([data[k],data[k+1],data[k+2]]);}}
 colors.sort((a,b)=>a.reduce((s,v)=>s+v,0)-b.reduce((s,v)=>s+v,0));const dark=colors.slice(0,Math.ceil(colors.length*.45));return [0,1,2].map(c=>dark.map(p=>p[c]).sort((a,b)=>a-b)[Math.floor(dark.length/2)]);
}
export function artworkPlacement(bounds,placement,aspect){
 const offset=(placement.offset||0)/100,width=placement.width/100,height=placement.height>0?placement.height/100:width/aspect,top=placement.top/100,W=bounds.half*2,H=bounds.top-bounds.hem;
 if(!Number.isFinite(offset)||Math.abs(offset)+width/2>W/2||!Number.isFinite(width)||!Number.isFinite(height)||!Number.isFinite(top)||width<=0||height<=0||top<0||width>W||height+top>H)throw new Error('The artwork extends beyond the garment. Reduce print width/height or distance below the shoulder.');
 return {x:(.5+offset/W-width/W/2),y:top/H,width:width/W,height:height/H};
}
