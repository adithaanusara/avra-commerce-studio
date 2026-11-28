// Local source-pixel isolation, not semantic segmentation or generated artwork.
// Remove connected fabric and exposed skin at the patch border; keep enclosed
// ink, including dark outlines and fabric-coloured holes inside a printed panel.
export function isolatePrint(pixels,color){
 const {width:w,height:h,data}=pixels,out=new Uint8ClampedArray(data),mask=new Uint8Array(w*h),skin=new Uint8Array(w*h),seen=new Uint8Array(w*h),queue=new Int32Array(w*h),norm=Math.hypot(...color)||1,light=color.reduce((a,b)=>a+b)/3;
 for(let i=0;i<mask.length;i++){const k=i*4,r=data[k],g=data[k+1],b=data[k+2],n=Math.hypot(r,g,b)||1,cos=(r*color[0]+g*color[1]+b*color[2])/(n*norm),neutral=Math.max(r,g,b)-Math.min(r,g,b);const fabric=light<35?Math.max(r,g,b)<100&&neutral<38:cos>.967&&n/norm>.08&&n/norm<2.8;mask[i]=(!fabric||(neutral<55&&n/norm<.3))&&data[k+3]>180?1:0;skin[i]=r>95&&r>g*1.1&&r-b>25&&g>b*.9&&r-g<110?1:0;}
 // A neckline may touch the top of a rectangular print crop. Only remove skin
 // connected to its border, so peach/pink ink enclosed in the design survives.
 let head=0,tail=0;const visitSkin=i=>{if(!seen[i]&&skin[i]){seen[i]=1;queue[tail++]=i;}};
 for(let x=0;x<w;x++)visitSkin(x);
 while(head<tail){const i=queue[head++],x=i%w;mask[i]=0;if(x)visitSkin(i-1);if(x<w-1)visitSkin(i+1);if(i>=w)visitSkin(i-w);if(i<w*(h-1))visitSkin(i+w);}
 const excluded=seen.slice();seen.fill(0);head=tail=0;const visit=i=>{if(!seen[i]&&!mask[i]){seen[i]=1;queue[tail++]=i;}};
 for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1);}
 while(head<tail){const i=queue[head++],x=i%w;if(x)visit(i-1);if(x<w-1)visit(i+1);if(i>=w)visit(i-w);if(i<w*(h-1))visit(i+w);}
 for(let i=0;i<mask.length;i++)out[i*4+3]=excluded[i]?0:(!seen[i]?data[i*4+3]:0);
 // Reject small detached edge intrusions (hair, neckline seams) beside a
 // dominant panel. Comparable-sized letter components remain independent.
 seen.fill(0);const groups=[];
 for(let seed=0;seed<mask.length;seed++){if(seen[seed]||!out[seed*4+3])continue;head=0;tail=1;queue[0]=seed;seen[seed]=1;let border=false;while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);if(x<2||x>w-3||y<2||y>h-3)border=true;for(const j of [x?i-1:-1,x<w-1?i+1:-1,y?i-w:-1,y<h-1?i+w:-1])if(j>=0&&!seen[j]&&out[j*4+3]){seen[j]=1;queue[tail++]=j;}}groups.push({indices:queue.slice(0,tail),border});}
 const largest=Math.max(0,...groups.map(g=>g.indices.length));for(const g of groups)if(g.border&&g.indices.length<largest*.2)for(const i of g.indices)out[i*4+3]=0;
 return {...pixels,data:out};
}
