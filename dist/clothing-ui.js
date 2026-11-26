import {analyzeGarmentImage,evaluateGarment,garmentFields} from './garment-fit.js?v=preview11';
export function installClothing({getBody,getStudio,setBusy,notify}){
 const $=s=>document.querySelector(s),photos={},state={applied:false,fit:null};
 const message=(text,error=false)=>{$('#garment-status').textContent=text;$('#garment-status').classList.toggle('error',error);};
 const config=()=>({style:$('#garment-style').value,measurements:{...Object.fromEntries(Object.keys(garmentFields).map(k=>[k,$(`#garment-${k}`).value?+$(`#garment-${k}`).value:NaN])),fabric:$('#garment-fabric').value}});
 function sync(){const body=getBody(),busy=body.busy;for(const el of document.querySelectorAll('.clothing-panel input,.clothing-panel select'))el.disabled=busy;$('#apply-garment').disabled=busy||!body.ready||!body.type||body.pending>0||!photos.front;$('#remove-garment').disabled=busy||!state.applied;for(const side of ['front','back'])$(`#garment-${side}-remove`).disabled=busy||!photos[side];}
 function resetFit(text='Settings changed. Select Dress my avatar to apply them.'){
  getStudio()?.clearGarment?.();state.applied=false;state.fit=null;$('#garment-view-status').hidden=true;message(text);sync();
 }
 function crop(view){const c=Object.fromEntries(['left','right','top','bottom'].map(k=>[k,+$(`#garment-${view}-${k}`).value/100]));if(c.left<0||c.top<0||c.right>1||c.bottom>1||c.right-c.left<.15||c.bottom-c.top<.15)throw new Error('Leave at least 15% of the photo between each pair of crop edges.');return c;}
 function drawCrop(view){const c=crop(view),box=$(`#garment-${view}-box`);Object.assign(box.style,{left:`${c.left*100}%`,top:`${c.top*100}%`,width:`${(c.right-c.left)*100}%`,height:`${(c.bottom-c.top)*100}%`});}
 for(const view of ['front','back']){
  $(`#garment-${view}-file`).addEventListener('change',async e=>{
   if(getBody().busy)return;const file=e.target.files[0];if(!file)return;
   if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024){message('Use a JPG, PNG or WebP clothing image smaller than 15 MB.',true);return;}
   const url=URL.createObjectURL(file),image=new Image();
   try{await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});if(image.width<240||image.height<240)throw new Error('Use a larger clothing image, at least 240 pixels on each side.');const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(image.width,image.height));canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const small=document.createElement('canvas'),ratio=Math.min(1,512/Math.max(canvas.width,canvas.height));small.width=Math.round(canvas.width*ratio);small.height=Math.round(canvas.height*ratio);const ctx=small.getContext('2d',{willReadFrequently:true});ctx.drawImage(canvas,0,0,small.width,small.height);const analysis=analyzeGarmentImage(ctx.getImageData(0,0,small.width,small.height));if(photos[view])URL.revokeObjectURL(photos[view].url);photos[view]={url,canvas,analysis};$(`#garment-${view}-preview`).src=url;$(`#garment-${view}-frame`).hidden=false;$(`#garment-${view}-crop`).hidden=false;
    for(const [key,value]of Object.entries(analysis.crop))$(`#garment-${view}-${key}`).value=(value*100).toFixed(1);drawCrop(view);resetFit(`${view==='front'?'Front':'Back'} image added. ${analysis.notice} Enter the shirt’s actual sizes, then select Dress my avatar.`);
   }catch(error){URL.revokeObjectURL(url);message(error.message||'The clothing image could not open.',true);}
  });
  for(const edge of ['left','right','top','bottom'])$(`#garment-${view}-${edge}`).onchange=()=>{try{drawCrop(view);resetFit();}catch(error){message(error.message,true);}};
  $(`#garment-${view}-remove`).onclick=()=>{if(getBody().busy)return;if(photos[view])URL.revokeObjectURL(photos[view].url);delete photos[view];$(`#garment-${view}-file`).value='';$(`#garment-${view}-frame`).hidden=true;$(`#garment-${view}-crop`).hidden=true;resetFit(`${view==='front'?'Front':'Back'} photo cleared. Add a photo or reapply the remaining design.`);};
 }
 for(const key of Object.keys(garmentFields))$(`#garment-${key}`).onchange=()=>resetFit();
 $('#garment-style').onchange=$('#garment-fabric').onchange=()=>resetFit();
 function onFit(fit){state.fit=fit;const badge=$('#garment-view-status');badge.hidden=false;badge.textContent=fit.canApply?`Shirt · ${fit.label} · approximate`:'Shirt hidden · size too small';message(`${fit.label}. ${fit.message}${fit.maxCorrection>.015?' '+fit.notice:''}`,!fit.canApply);}
 if(getStudio())getStudio().onGarmentFit=onFit;
 $('#apply-garment').onclick=async()=>{
  if(getBody().busy)return;const body=getBody();if(!body.type||body.pending){message('Choose a base and finish missing body measurements first.',true);return;}if(!photos.front){message('Add a front image of the shirt first.',true);return;}
  try{const input=config(),fit=evaluateGarment(body.values,input.measurements);if(!fit.canApply){resetFit();onFit(fit);return;}const frontCrop=crop('front'),backCrop=photos.back?crop('back'):null;
   setBusy(true);sync();message('Preparing the 3D shirt and image textures…');await new Promise(r=>setTimeout(r,20));const result=await getStudio().setGarment({...input,front:photos.front.canvas,back:photos.back?.canvas,frontCrop,backCrop,color:photos.front.analysis.color});state.applied=true;onFit(result);if(!photos.back)message(`${$('#garment-status').textContent} Back design was not supplied; its colour is approximate.`);notify('Shirt applied. Rotate the avatar to review it.');document.querySelector('.viewer-panel').scrollIntoView({behavior:'smooth',block:'center'});
  }catch(error){message(error.message||'The shirt could not be applied.',true);}finally{setBusy(false);sync();}
 };
 $('#remove-garment').onclick=()=>resetFit('Shirt removed. Your avatar and body measurements are unchanged.');
 return {sync,resetFit,profile(){if(!state.applied)return null;const c=config();return {...c,applied:state.fit?.canApply===true,fit:state.fit?.label,imageSaved:false,notice:'Entered garment measurements; approximate template and photo projection. Not cloth simulation.'};},restore(saved){resetFit('Draft restored. Clothing images are not saved; add the shirt photo again to dress this avatar.');if(saved?.measurements){for(const key of Object.keys(garmentFields))if(Number.isFinite(saved.measurements[key]))$(`#garment-${key}`).value=saved.measurements[key];for(const option of $('#garment-style').querySelectorAll('option'))option.selected=option.value===saved.style;for(const option of $('#garment-fabric').querySelectorAll('option'))option.selected=option.value===saved.measurements.fabric;}},close(){Object.values(photos).forEach(p=>URL.revokeObjectURL(p.url));}};
}
