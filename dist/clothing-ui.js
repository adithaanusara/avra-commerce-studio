import {analyzeGarmentImage,evaluateGarment,garmentFields} from './garment-fit.js?v=preview23';
import {dressFields,sleevedDressFields,evaluateDress} from './dress-fit.js?v=preview23';
import {installArtwork} from './artwork-ui.js?v=preview23';
export function installClothing({getBody,getStudio,setBusy,notify,analyzeGarment}){
 const $=s=>document.querySelector(s),photos={},state={applied:false,fit:null};let artEditor,styleChosen=false,sleeveManual=false,configuredCategory='shirt';
 const selectOption=(el,value)=>{const options=[...el.querySelectorAll('option')];for(const o of options)o.selected=false;const target=options.find(o=>o.value===value);if(target)target.selected=true;};
 const message=(text,error=false)=>{$('#garment-status').textContent=text;$('#garment-status').classList.toggle('error',error);};
 const category=()=>$('#garment-category').value||'shirt',sleeved=()=>category()==='dress'&&/^(sleeved|tee)-/.test($('#garment-style').value||'shift'),fields=()=>category()==='dress'?(sleeved()?sleevedDressFields:dressFields):garmentFields,name=()=>category()==='dress'?'Frock':'Shirt';
 const config=()=>{reconcileCategory();return {...artEditor.config(),category:category(),style:$('#garment-style').value,textureMode:$('#garment-texture-mode').value||'print',printScale:+$('#garment-print-scale').value||100,printY:+$('#garment-print-y').value||0,measurements:{...Object.fromEntries(Object.keys(fields()).map(k=>[k,$(`#garment-${k}`).value?+$(`#garment-${k}`).value:NaN])),fabric:$('#garment-fabric').value,...(photos.back?.automatic?.neckline?{backNeckDepth:Math.min(22,photos.back.automatic.neckline.depthRatio*(+$('#garment-length').value||0))}:{}),...(category()==='dress'?{sleeved:sleeved()}:{} )}};};
 function reconcileCategory(){
  // Browsers can restore a visible select value without firing input/change.
  // Rebuild the dependent form before reading or validating its measurements.
  const expected=category()==='dress'?['shift','tee-short','tee-three-quarter','tee-long','sleeved-short','sleeved-three-quarter','sleeved-long']:['crew','polo','long'];
  if(configuredCategory!==category()||!expected.includes($('#garment-style').value)){
   if(state.applied){getStudio()?.clearGarment?.();state.applied=false;state.fit=null;$('#garment-view-status').hidden=true;}
   setCategory(category(),false);
  }
  syncMeasurements();showPhotoLength();$('#garment-template-note').textContent=templateNote();
 }
 function sync(){reconcileCategory();const body=getBody(),busy=body.busy;for(const el of document.querySelectorAll('.clothing-panel input,.clothing-panel select'))el.disabled=busy||!!el.closest('[data-garment-field]')?.hidden;$('#apply-garment').disabled=busy||!body.ready||!body.type||body.pending>0||!photos.front;$('#remove-garment').disabled=busy||!state.applied;$('#inspect-garment').disabled=busy||!state.applied||!state.fit?.canApply;for(const id of ['garment-print-scale','garment-print-y'])$('#'+id).disabled=busy||$('#garment-texture-mode').value!=='print';for(const side of ['front','back'])$(`#garment-${side}-remove`).disabled=busy||!photos[side];document.querySelector('.garment-print-controls').hidden=$('#garment-texture-mode').value!=='print';artEditor?.sync(busy);}
 function resetFit(text='Settings changed. Select Dress my avatar to apply them.'){
  getStudio()?.clearGarment?.();state.applied=false;state.fit=null;$('#garment-view-status').hidden=true;message(text);sync();
 }
 function crop(view){const c=Object.fromEntries(['left','right','top','bottom'].map(k=>[k,+$(`#garment-${view}-${k}`).value/100]));if(c.left<0||c.top<0||c.right>1||c.bottom>1||c.right-c.left<.15||c.bottom-c.top<.15)throw new Error('Leave at least 15% of the photo between each pair of crop edges.');return c;}
 function drawCrop(view){const c=crop(view),box=$(`#garment-${view}-box`);Object.assign(box.style,{left:`${c.left*100}%`,top:`${c.top*100}%`,width:`${(c.right-c.left)*100}%`,height:`${(c.bottom-c.top)*100}%`});}
 artEditor=installArtwork({photos,getBody,resetFit,analyzeGarment,setBusy,onAutomatic:applyAutoStyle});
 for(const view of ['front','back']){
  $(`#garment-${view}-file`).addEventListener('change',async e=>{
   if(getBody().busy)return;const file=e.target.files[0];if(!file)return;
   if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024){message('Use a JPG, PNG or WebP clothing image smaller than 15 MB.',true);return;}
   if(view==='front'){styleChosen=false;if(photos.front)sleeveManual=false;}setBusy(true);sync();const url=URL.createObjectURL(file),image=new Image();
   try{await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});if(image.width<240||image.height<240)throw new Error('Use a larger clothing image, at least 240 pixels on each side.');const canvas=document.createElement('canvas'),scale=Math.min(1,2400/Math.max(image.width,image.height));canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const small=document.createElement('canvas'),ratio=Math.min(1,512/Math.max(canvas.width,canvas.height));small.width=Math.round(canvas.width*ratio);small.height=Math.round(canvas.height*ratio);const ctx=small.getContext('2d',{willReadFrequently:true});ctx.drawImage(canvas,0,0,small.width,small.height);const analysis=analyzeGarmentImage(ctx.getImageData(0,0,small.width,small.height),category());if(photos[view])URL.revokeObjectURL(photos[view].url);photos[view]={url,canvas,analysis,pixels:ctx.getImageData(0,0,small.width,small.height)};$(`#garment-${view}-preview`).src=url;$(`#garment-${view}-frame`).hidden=false;$(`#garment-${view}-crop`).hidden=false;
    for(const [key,value]of Object.entries(analysis.crop))$(`#garment-${view}-${key}`).value=(value*100).toFixed(1);drawCrop(view);message('Detecting the garment, print and buttons automatically…');await artEditor.upload(view);resetFit('Photo processed. Enter actual garment measurements, then select Dress my avatar. Review the automatic detail status below the photo.');
   }catch(error){URL.revokeObjectURL(url);message(error.message||'The clothing image could not open.',true);}finally{setBusy(false);sync();}
  });
  for(const edge of ['left','right','top','bottom'])$(`#garment-${view}-${edge}`).onchange=()=>{try{drawCrop(view);resetFit();}catch(error){message(error.message,true);}};
  $(`#garment-${view}-remove`).onclick=()=>{if(getBody().busy)return;if(photos[view])URL.revokeObjectURL(photos[view].url);delete photos[view];artEditor.remove(view);$(`#garment-${view}-file`).value='';$(`#garment-${view}-frame`).hidden=true;$(`#garment-${view}-crop`).hidden=true;resetFit(`${view==='front'?'Front':'Back'} photo cleared. Add a photo or reapply the remaining design.`);};
 }
 for(const key of new Set([...Object.keys(garmentFields),...Object.keys(dressFields)]))$(`#garment-${key}`).onchange=()=>{if(key==='sleeve')sleeveManual=true;showPhotoLength();resetFit();};
 function showPhotoLength(){
  const el=$('#garment-photo-length'),p=photos.front?.automatic?.proportions;if(!el)return;el.hidden=category()!=='dress'||!p;if(!p)return;const length=Math.round(p.lengthRatio*getBody().values.height),entered=+$('#garment-length').value;
  $('#garment-photo-length-note').textContent=`Photo proportion estimate: about ${length} cm, ${p.hemPosition}. ${entered&&Math.abs(entered-length)>12?'Your entered length gives a different hem position. ':''}Use the measured length when available; this photo estimate is approximate.`;
 }
 $('#use-photo-length').onclick=()=>{const p=photos.front?.automatic?.proportions;if(!p)return;$('#garment-length').value=Math.round(p.lengthRatio*getBody().values.height);showPhotoLength();resetFit('Photo length estimate selected. Verify with the real garment measurement.');};
 function syncMeasurements(){
  const active=fields();for(const label of document.querySelectorAll('[data-garment-field]')){const key=label.dataset.garmentField,input=label.querySelector('input');label.hidden=!(key in active);input.required=!label.hidden;if(label.hidden)input.removeAttribute('aria-invalid');if(active[key]){input.min=active[key][0];input.max=active[key][1];}}
 }
 function validateMeasurements(){
  let first=null;
  for(const [key,[min,max]]of Object.entries(fields())){const input=$(`#garment-${key}`),value=input.value.trim()?+input.value:NaN,invalid=!Number.isFinite(value)||value<min||value>max;
   if(invalid){input.setAttribute('aria-invalid','true');if(!first){const title=input.closest('[data-garment-field]').querySelector('span').textContent.trim();first={input,message:Number.isFinite(value)?`${title} must be between ${min} and ${max} cm.`:`Enter ${title} in cm.`};}}else input.removeAttribute('aria-invalid');
  }
  if(first){first.input.closest('[data-garment-field]').scrollIntoView({behavior:'smooth',block:'center'});first.input.focus();throw new Error(first.message);}
 }
 function templateNote(){return category()==='dress'?(sleeved()?($('#garment-style').value.startsWith('tee-')?'Round-neck frock with connected sleeves.':'Collared frock with connected sleeves.')+' Short, ¾ and long choices set an approximate starting length. Enter the actual shoulder-seam-to-cuff measurement below; the 3D cuff follows that length along the avatar arm. Sleeves longer than the arm end at the wrist. Unseen cuts and fabric drape remain approximate.':'Sleeveless / A-line frock. For sleeves choose a short, ¾ or long-sleeve collared frock above. Enter a wider hem for a flared skirt.'):$('#garment-style').value==='polo'?'Polo selected: a collar and button placket will be added. Choose Crew-neck for a collarless T-shirt.':'The selected template supplies the physical neckline and sleeves. Use Crew-neck for collarless T-shirts.';}
 function applyAutoStyle(view,result){
  if(view==='front'&&result?.proportions)showPhotoLength();
  if(styleChosen||view!=='front'||category()!=='dress'||!result?.sleeves)return;
  selectOption($('#garment-style'),result.sleeves.style==='sleeveless'?'shift':(result.buttons?'sleeved-':'tee-')+result.sleeves.style);
  if(sleeved()&&!sleeveManual)$('#garment-sleeve').value=Math.round(Math.max(8,Math.min(75,(getBody().values.arm||55)*result.sleeves.fraction))*2)/2;
  syncMeasurements();$('#garment-template-note').textContent=templateNote()+' Sleeve style was estimated from the photo; verify the actual sleeve measurement.';
 }
 $('#garment-style').onchange=()=>{
  styleChosen=true;
  if(sleeved()){const arm=getBody().values.arm||55,ratio=$('#garment-style').value.endsWith('-short')?.35:$('#garment-style').value.endsWith('-three-quarter')?.75:.98;$('#garment-sleeve').value=Math.round(Math.max(8,Math.min(75,arm*ratio))*2)/2;}
  syncMeasurements();resetFit();$('#garment-template-note').textContent=templateNote();
 };
 $('#garment-fabric').onchange=()=>resetFit();
 $('#garment-texture-mode').onchange=()=>{artEditor.show();resetFit();$('#garment-texture-note').textContent=$('#garment-texture-mode').value==='artwork'?'Print and buttons are detected automatically when you upload a photo. Optional correction is available below.':$('#garment-texture-mode').value==='photo'?'Full fabric photo selected. Interior colour and pattern are kept; the neckline and outer photo border are cleaned.':'Clean print keeps the original central artwork and removes the photographed neckline and outer edges.';};
 for(const id of ['scale','y'])$(`#garment-print-${id}`).oninput=()=>{$(`#garment-print-${id}-value`).textContent=$(`#garment-print-${id}`).value+'%';resetFit();};

 function setCategory(value,reset=true){
  configuredCategory=value;styleChosen=false;selectOption($('#garment-category'),value);
  const dress=value==='dress';$('#garment-style').innerHTML=dress?'<option value="shift" selected>Sleeveless / A-line frock</option><option value="tee-short">Short sleeves · round neck</option><option value="tee-three-quarter">¾ sleeves · round neck</option><option value="tee-long">Long sleeves · round neck</option><option value="sleeved-short">Short sleeves · collared frock</option><option value="sleeved-three-quarter">¾ sleeves · collared frock</option><option value="sleeved-long">Long sleeves · collared frock</option>':'<option value="crew" selected>Crew-neck T-shirt</option><option value="polo">Polo shirt</option><option value="long">Long-sleeve top</option>';
  $('#garment-style-label').textContent=dress?'3D frock template':'3D shirt template';$('#garment-chest-label').textContent=dress?'Bust circumference':'Chest circumference';$('#garment-length-label').textContent=dress?'Frock length':'Shirt length';
  applyAutoStyle('front',photos.front?.automatic);showPhotoLength();syncMeasurements();
  $('#garment-measure-note').textContent=dress?'All values are garment measurements in cm. Bust, waist, hips and hem are full circumferences (flat width × 2). Measure length from the high shoulder point to the bottom hem. For sleeves, measure from the shoulder seam to the cuff. Do not enter body sizes here.':'All values are in cm. Chest and hem are full circumference: flat width × 2. Length runs from the high shoulder point to the hem; sleeve runs from the shoulder seam to the cuff.';
  $('#garment-template-note').textContent=templateNote();
  selectOption($('#garment-texture-mode'),dress?'photo':'print');
  $('#garment-texture-note').textContent=dress?'Full fabric photo keeps the frock colour and all-over pattern. Add a back photo for its back design; check the crop includes the full skirt.':'Clean print keeps the original central artwork and removes the photographed neckline and outer edges. Choose Full fabric photo for all-over patterns.';
  artEditor.show();if(reset)resetFit('Clothing type changed. Check the garment photo crop and enter its actual measurements.');else sync();
 }
 $('#garment-category').oninput=$('#garment-category').onchange=()=>{if(configuredCategory!==category())setCategory(category());else sync();};
 function onFit(fit){state.fit=fit;const badge=$('#garment-view-status');badge.hidden=false;badge.textContent=fit.canApply?`${name()} · ${fit.label} · approximate`:`${name()} hidden · ${fit.label}`;message(`${fit.label}. ${fit.message}${fit.maxCorrection>.015?' '+fit.notice:''}`,!fit.canApply);}
 if(getStudio())getStudio().onGarmentFit=onFit;
 $('#apply-garment').onclick=async()=>{
  if(getBody().busy)return;const body=getBody();if(!body.type||body.pending){message('Choose a base and finish missing body measurements first.',true);return;}if(!photos.front){message('Add a front image of the garment first.',true);return;}
  try{reconcileCategory();validateMeasurements();const input=config(),fit=(input.category==='dress'?evaluateDress:evaluateGarment)(body.values,input.measurements);if(!fit.canApply){resetFit();onFit(fit);return;}const frontCrop=input.textureMode==='artwork'?null:crop('front'),backCrop=photos.back&&input.textureMode!=='artwork'?crop('back'):null;
   setBusy(true);sync();message('Preparing the 3D clothing and image textures…');await new Promise(r=>setTimeout(r,20));const result=await getStudio().setGarment({...input,front:photos.front.canvas,back:photos.back?.canvas,frontCrop,backCrop,color:input.artColor||photos.front.analysis.color});state.applied=true;onFit(result);if(!photos.back)message(`${$('#garment-status').textContent} Back design was not supplied; its colour is approximate.`);notify(`${name()} applied. Rotate the avatar to review it.`);document.querySelector('.viewer-panel').scrollIntoView({behavior:'smooth',block:'center'});
  }catch(error){message(error.message||'The clothing could not be applied.',true);}finally{setBusy(false);sync();}
 };
 $('#remove-garment').onclick=()=>resetFit('Clothing removed. Your avatar and body measurements are unchanged.');
 $('#inspect-garment').onclick=()=>{getStudio()?.focusGarment?.();$('#rotate')?.setAttribute('aria-pressed','false');document.querySelectorAll('[data-view]').forEach(b=>b.classList.remove('selected'));document.querySelector('.viewer-panel').scrollIntoView({behavior:'smooth',block:'center'});};
 return {sync,resetFit,profile(){if(!state.applied)return null;const c=config();return {...c,applied:state.fit?.canApply===true,fit:state.fit?.label,imageSaved:false,notice:'Entered garment measurements; approximate template and photo projection. Not cloth simulation.'};},restore(saved){resetFit('Draft restored. Clothing images are not saved; add the clothing photo again to dress this avatar.');if(saved?.measurements){setCategory(saved.category==='dress'?'dress':'shirt',false);selectOption($('#garment-texture-mode'),saved.textureMode||'print');$('#garment-print-scale').value=saved.printScale||100;$('#garment-print-y').value=saved.printY||0;$('#garment-print-scale-value').textContent=$('#garment-print-scale').value+'%';$('#garment-print-y-value').textContent=$('#garment-print-y').value+'%';for(const key of new Set([...Object.keys(garmentFields),...Object.keys(dressFields)]))if(Number.isFinite(saved.measurements[key]))$(`#garment-${key}`).value=saved.measurements[key];selectOption($('#garment-style'),saved.style);syncMeasurements();$('#garment-template-note').textContent=templateNote();selectOption($('#garment-fabric'),saved.measurements.fabric);artEditor.restore(saved);sync();}},close(){Object.values(photos).forEach(p=>URL.revokeObjectURL(p.url));}};
}
