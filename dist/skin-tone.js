// Appearance only: this does not classify ethnicity, gender or identity.
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
export const rgbHex=rgb=>'#'+rgb.map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join('');
export function hexRGB(hex){if(!/^#[0-9a-f]{6}$/i.test(hex))return null;return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
function likelySkin(r,g,b){const high=Math.max(r,g,b),low=Math.min(r,g,b);return high>16&&high<250&&high-low>6&&(high-low)/high<.78&&r>=g*.97&&g>=b*.94&&r>b*1.04;}
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));

export function samplePhotoTone(pixels,x,y,radius=3,mask=null,filter=false){
 const {data,width,height}=pixels,colors=[];
 if(!data||data.length!==width*height*4||!Number.isFinite(x)||!Number.isFinite(y))return null;
 const cx=x*width,cy=y*height;
 for(let yy=Math.max(0,Math.floor(cy-radius));yy<=Math.min(height-1,Math.ceil(cy+radius));yy++)for(let xx=Math.max(0,Math.floor(cx-radius));xx<=Math.min(width-1,Math.ceil(cx+radius));xx++){
  if((xx-cx)**2+(yy-cy)**2>radius**2)continue;
  if(mask){const mx=clamp(Math.floor(xx/width*mask.width),0,mask.width-1),my=clamp(Math.floor(yy/height*mask.height),0,mask.height-1);if(mask.data[my*mask.width+mx]<.85)continue;}
  const i=(yy*width+xx)*4,rgb=[data[i],data[i+1],data[i+2]];
  if(data[i+3]<240||(filter&&!likelySkin(...rgb)))continue;colors.push(rgb);
 }
 if(colors.length<5)return null;
 // Trim dark shadows and bright highlights before taking a channel median.
 colors.sort((a,b)=>(a[0]+a[1]+a[2])-(b[0]+b[1]+b[2]));
 const middle=colors.slice(Math.floor(colors.length*.2),Math.ceil(colors.length*.85));
 const rgb=[0,1,2].map(c=>median(middle.map(v=>v[c])));
 return {rgb,hex:rgbHex(rgb),samples:colors.length};
}

export function estimateSkinTone(pixels,points,mask){
 if(!pixels||!points?.[0]||!points[7]||!points[8])return null;
 const nose=points[0],face=[];
 for(const [earIndex,mouthIndex]of [[7,9],[8,10]]){
  const ear=points[earIndex],mouth=points[mouthIndex]||nose;
  if(ear.visibility<.35)continue;
  const radius=clamp(Math.hypot((ear.x-nose.x)*pixels.width,(ear.y-nose.y)*pixels.height)*.17,2,9);
  const patch=samplePhotoTone(pixels,nose.x*.58+ear.x*.32+mouth.x*.1,nose.y*.38+ear.y*.32+mouth.y*.3,radius,mask,true);
  if(patch)face.push(patch);
 }
 if(!face.length)return null; // No guessing from clothing when the face is hidden.
 const anchor=face.length===2&&distance(face[0].rgb,face[1].rgb)<65?[0,1,2].map(c=>(face[0].rgb[c]+face[1].rgb[c])/2):face[0].rgb;
 const matches=[...face.filter(p=>distance(p.rgb,anchor)<55)];
 // Forearms and calves provide additional samples only when they agree with
 // visible face colour; clothing and background pixels cannot dominate.
 for(const [a,b]of [[13,15],[14,16],[25,27],[26,28]]){
  if(!points[a]||!points[b]||Math.min(points[a].visibility,points[b].visibility)<.6)continue;
  for(const t of [.45,.7]){
   const patch=samplePhotoTone(pixels,points[a].x*(1-t)+points[b].x*t,points[a].y*(1-t)+points[b].y*t,3,mask,true);
   if(patch&&distance(patch.rgb,anchor)<50)matches.push(patch);
  }
 }
 const rgb=[0,1,2].map(c=>median(matches.map(p=>p.rgb[c])));
 return {hex:rgbHex(rgb),confidence:matches.length>=3?'medium':'low',regions:matches.length,source:'photo',notice:'Photo estimate. Lighting and camera colour affect this tone.'};
}

export function combineSkinTones(front,side){
 if(!front)return side||null;if(!side)return front;
 const a=hexRGB(front.hex),b=hexRGB(side.hex);if(!a||!b)return null;
 if(distance(a,b)>60)return {...front,confidence:'low',notice:'The photos have different lighting. Check the tone or pick directly from a photo.'};
 return {...front,hex:rgbHex(a.map((v,i)=>(v*2+b[i])/3)),regions:front.regions+side.regions};
}

// Recolour the actual diffuse texture, preserving its high-frequency detail.
// Dark underwear, hair and brows are excluded instead of tinting the whole mesh.
export function recolorSkinPixels(source,targetHex){
 const target=hexRGB(targetHex);if(!target)throw new Error('Choose a valid skin colour.');
 const out=new Uint8ClampedArray(source),channels=[[],[],[]];
 const weight=(r,g,b)=>{
  const warm=Math.min(clamp((r-g-2)/12,0,1),clamp((g-b+2)/12,0,1));
  return warm*clamp((Math.max(r,g,b)-55)/45,0,1)*clamp((1.9-r/Math.max(g,1))/.4,0,1);
 };
 for(let i=0;i<source.length;i+=16)if(source[i+3]>240&&weight(source[i],source[i+1],source[i+2])>.7)for(let c=0;c<3;c++)channels[c].push(source[i+c]);
 if(channels[0].length<10)return out;
 const base=channels.map(median),linear=Array.from({length:256},(_,i)=>(i/255)**2.2),ratio=target.map((v,c)=>Math.max(.0001,(v/255)**2.2)/Math.max(.0001,linear[base[c]]));
 const luts=ratio.map(r=>linear.map(v=>255*clamp(v*r,0,1)**(1/2.2)));
 for(let i=0;i<out.length;i+=4){const amount=weight(source[i],source[i+1],source[i+2]);if(amount===0)continue;for(let c=0;c<3;c++)out[i+c]=source[i+c]*(1-amount)+luts[c][source[i+c]]*amount;}
 return out;
}
