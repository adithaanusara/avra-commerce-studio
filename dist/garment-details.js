import {selectionSize} from './artwork-selection.js?v=preview22';
export function detectButtons({width:w,height:h,data}){
 const mask=new Uint8Array(w*h),seen=new Uint8Array(w*h),queue=new Int32Array(w*h),found=[];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4,r=data[k],g=data[k+1],b=data[k+2];if(x>w*.08&&x<w*.92&&data[k+3]>180&&r>30&&g>22&&r>b*.82&&g>b*.76&&r>g*.8)mask[y*w+x]=1;}
 for(let seed=0;seed<mask.length;seed++){if(!mask[seed]||seen[seed])continue;let head=0,tail=1,left=w,right=0,top=h,bottom=0,sx=0,sy=0;queue[0]=seed;seen[seed]=1;while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);sx+=x;sy+=y;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);for(const j of [x?i-1:-1,x<w-1?i+1:-1,y?i-w:-1,y<h-1?i+w:-1])if(j>=0&&mask[j]&&!seen[j]){seen[j]=1;queue[tail++]=j;}}
  const bw=right-left+1,bh=bottom-top+1;if(tail<Math.max(3,w*h*.00003)||tail>w*h*.035||bw<Math.max(2,w*.045)||bh<h*.002||bh>h*.055||bw/bh<.35||bw/bh>2.7||tail/(bw*bh)<.25)continue;found.push({u:sx/tail/w,v:sy/tail/h,radius:Math.max(bw,bh)/w/2});
 }
 found.sort((a,b)=>a.v-b.v);return found.filter((p,i)=>!i||p.v-found[i-1].v>.025).slice(0,24);
}
export function detailPlacement(printQuad,rowQuad,image,row){
 const dims=selectionSize(rowQuad,image.width,image.height),print=selectionSize(printQuad,image.width,image.height),scale=row.height/Math.max(1,dims.height),mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2],rt=mid(rowQuad[0],rowQuad[1]),rb=mid(rowQuad[3],rowQuad[2]),pt=mid(printQuad[0],printQuad[1]),pc=[printQuad.reduce((s,p)=>s+p[0],0)/4,printQuad.reduce((s,p)=>s+p[1],0)/4],t=(pc[1]-rt[1])/(rb[1]-rt[1]||1),rowX=rt[0]+(rb[0]-rt[0])*t;
 return {width:print.width*scale,height:print.height*scale,top:row.top+(pt[1]-rt[1])*image.height*scale,offset:(row.offset||0)+(pc[0]-rowX)*image.width*scale};
}
export function rowPlacement(row,aspect){return {width:row.width>0?row.width:row.height*aspect,height:row.height,top:row.top,offset:row.offset||0};}
export function surfaceAt(part,x,y,side='front'){
 const p=part.position,index=part.index;let best=side==='front'?-Infinity:Infinity;
 for(let i=0;i<index.length;i+=3){const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3,det=(p[b+1]-p[c+1])*(p[a]-p[c])+(p[c]-p[b])*(p[a+1]-p[c+1]);if(Math.abs(det)<1e-10)continue;const u=((p[b+1]-p[c+1])*(x-p[c])+(p[c]-p[b])*(y-p[c+1]))/det,v=((p[c+1]-p[a+1])*(x-p[c])+(p[a]-p[c])*(y-p[c+1]))/det;if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)best=(side==='front'?Math.max:Math.min)(best,u*p[a+2]+v*p[b+2]+(1-u-v)*p[c+2]);}return Number.isFinite(best)?best:null;
}
