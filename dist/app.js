import { AvatarStudio } from './avatar.js?v=preview23';
import {analysisErrorMessage,isPhotoError} from './analysis-errors.js?v=preview23';
import { PhotoAnalysis } from './analysis-client.js?v=preview23';
import { scaleMeasurements, adjustPhotoFrame } from './pose-measurements.js?v=preview23';
import { combineSkinTones, samplePhotoTone, hexRGB, rgbHex } from './skin-tone.js?v=preview23';

import { installClothing } from './clothing-ui.js?v=preview23';
import { FaceAnalysis } from './face-client.js?v=preview23';

const $ = (s) => document.querySelector(s);
const icons = {
 person:'<circle cx="12" cy="5" r="3"/><path d="M6 21v-6l-2-3 3-3h10l3 3-2 3v6M9 21v-6h6v6M8 9v6m8-6v6"/>',
 folder:'<path d="M3 7V5h6l2 2h10v13H3Z"/><path d="M3 10h18"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 0 1 5 .8c0 2-2.5 2-2.5 4M12 17h.01"/>',
 shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',save:'<path d="M4 3h13l4 4v14H3V3Z"/><path d="M7 3v6h9V3M7 21v-8h10v8"/>',
 upload:'<path d="M12 16V3m-4 4 4-4 4 4M4 15v6h16v-6"/>',spark:'<path d="m12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7ZM20 2v4m-2-2h4"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',sliders:'<path d="M4 7h8m4 0h4M4 17h3m4 0h9"/><circle cx="14" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
 check:'<path d="m5 12 4 4L19 6"/>',download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
 rotate:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',mesh:'<path d="m12 2 10 7v9l-10 5-10-5V9Zm0 0v21M2 9l10 5 10-5M2 18l10-4 10 4"/>',expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',mouse:'<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 5v4"/>',image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="2"/><path d="m3 17 5-5 4 4 4-6 5 7"/>'
};
export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.spark}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
const specs = [
 {id:'height', label:'Height', value:170,min:120,max:230},
 {id:'shoulders', label:'Shoulder width',value:38,min:28,max:62},
 {id:'chest',label:'Chest',value:88,min:60,max:155},
 {id:'waist',label:'Waist',value:68,min:45,max:150},
 {id:'hips',label:'Hips',value:94,min:65,max:160},
 {id:'arm',label:'Arm length',value:56,min:35,max:90},
 {id:'inseam',label:'Inseam',value:78,min:45,max:115}
];
const state = {values:Object.fromEntries(specs.map(s=>[s.id,s.value])), mode:'sample', reviewed:false, edited:new Set(), pending:new Set(), warnings:[], unit:'cm', photos:{front:null,side:null}, busy:false,color:'#ffffff',bodyType:null,skinTone:null,skinSource:'sample',photoTone:null,photoRevision:0,toneRevision:0,clothingBusy:false,faceBusy:false,faceApplied:false,portrait:null};
const baseChoicePrompt='Choose Masculine or Feminine above your photos first.';
let analysisPhase='Preparing your photos…';
const faceAnalysis=new FaceAnalysis();
const analysis=new PhotoAnalysis({progress:message=>{if(state.busy)analysisPhase=message;else if(state.clothingBusy)$('#garment-status').textContent=message;}});
let studio,avatarReady=false,clothing;
try { studio = new AvatarStudio($('#viewport'),state.values);Promise.resolve(studio.ready).then(()=>{avatarReady=true;$('#viewer-loading').hidden=true;updateStatus();}).catch(e=>{console.error(e);$('#viewer-loading').hidden=true;$('#viewport').insertAdjacentHTML('beforeend','<div class="error-fallback">The detailed avatar could not load. Refresh the page to try again. Your measurements are still available.</div>');updateStatus();}); }
catch(e) { console.error(e);$('#viewer-loading').hidden=true;$('#viewport').insertAdjacentHTML('beforeend','<div class="error-fallback">3D preview needs WebGL. Try a browser with hardware acceleration enabled. You can still review and export measurements.</div>'); }
const waitFrame=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,20)));
let toastTimer;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3800);}
function displayValue(cm){return +(state.unit==='in'?cm/2.54:cm).toFixed(1);}
function renderFields(){
 $('#measurement-fields').innerHTML=specs.map(s=>`<div class="measurement-row ${state.pending.has(s.id)?'needs-value':''}"><div class="measurement-top"><label for="number-${s.id}">${s.label}</label><span class="measurement-source ${state.edited.has(s.id)?'edited':''}" id="source-${s.id}">${source(s.id)}</span></div><div class="measurement-control"><input type="range" id="range-${s.id}" aria-label="${s.label}" min="${s.min}" max="${s.max}" step="0.5" value="${state.values[s.id]}" style="--fill:${100*(state.values[s.id]-s.min)/(s.max-s.min)}%"><div class="number-wrap"><input type="number" id="number-${s.id}" aria-label="${s.label} in ${state.unit}" min="${displayValue(s.min)}" max="${displayValue(s.max)}" step="0.1" value="${state.pending.has(s.id)?'':displayValue(state.values[s.id])}" placeholder="—" inputmode="decimal"><span>${state.unit}</span></div></div></div>`).join('');
 specs.forEach(s=>{
  $(`#range-${s.id}`).addEventListener('input',e=>changeValue(s.id,+e.target.value));
  $(`#number-${s.id}`).addEventListener('change',e=>{
   const raw=+e.target.value, v=state.unit==='in'?raw*2.54:raw;
   if(!e.target.value||!Number.isFinite(v)||v<s.min-.15||v>s.max+.15){e.target.classList.add('invalid');toast(`${s.label} must be between ${displayValue(s.min)} and ${displayValue(s.max)} ${state.unit}.`);e.target.value=state.pending.has(s.id)?'':displayValue(state.values[s.id]);return;}
   e.target.classList.remove('invalid');changeValue(s.id,Math.min(s.max,Math.max(s.min,v)));
  });
 });
}
function source(id){return state.pending.has(id)?'Enter value':state.edited.has(id)?'Edited by you':state.mode==='estimated'?(id==='height'?'Provided by you':'Photo estimate'):state.mode==='manual'?'Manual':'Sample';}
let updateTimer;
function changeValue(id,value){
 state.values[id]=+value.toFixed(1);state.edited.add(id);state.pending.delete(id);$(`#number-${id}`).closest('.measurement-row').classList.remove('needs-value');state.reviewed=false;if(state.mode==='sample')state.mode='manual';
 const spec=specs.find(s=>s.id===id),range=$(`#range-${id}`);range.value=value;range.style.setProperty('--fill',`${100*(value-spec.min)/(spec.max-spec.min)}%`);$(`#number-${id}`).value=displayValue(value);$(`#source-${id}`).textContent=source(id);$(`#source-${id}`).classList.add('edited');
 clearTimeout(updateTimer);updateTimer=setTimeout(()=>studio?.update(state.values),100);updateStatus();
}
function writeBodyChoice(value){
 const next=['male','female'].includes(value)?value:'';
 const options=[...$('#body-type').querySelectorAll('option')];for(const option of options)option.selected=false;
 const selected=options.find(option=>option.value===next);if(selected)selected.selected=true;
}
function syncBodyChoice(){
 if(state.busy||state.faceBusy||state.clothingBusy)return;
 const value=$('#body-type').value,next=['male','female'].includes(value)?value:null;
 if(next&&$('#upload-status').textContent===baseChoicePrompt)uploadMessage('Avatar base selected. Select Analyze my photos to continue.');
 if(next===state.bodyType)return;
 state.bodyType=next;state.reviewed=false;clearFaceMatch('Base changed. Match your portrait again for this model.');if(next)studio?.setBodyType?.(next);
}
function updateStatus(){
 syncBodyChoice();
 const busy=state.busy||state.faceBusy||state.clothingBusy;
 $('#height-label').innerHTML=`${displayValue(state.values.height)} <small>${state.unit}</small>`;
 $('#shoulder-label').innerHTML=`${displayValue(state.values.shoulders)} ${state.unit} <small>shoulders</small>`;
 $('#model-status').textContent=state.pending.size?'Draft · finish measurements':state.reviewed?'Reviewed avatar':state.mode==='sample'?'Sample avatar':state.mode==='estimated'?'Review your estimates':'Manual preview';
 $('#confirm').disabled=state.pending.size>0||busy||!state.bodyType;$('#export').disabled=state.pending.size>0||busy||!state.bodyType;$('#body-type').disabled=busy;
 $('#manual-button').disabled=busy;$('#analyze').disabled=busy;$('#face-file').disabled=busy;$('#match-face').disabled=busy||!state.bodyType||(!state.portrait&&!state.photos.front)||!avatarReady;$('#remove-face').disabled=busy||(!state.faceApplied&&!state.portrait);$('#inspect-face').disabled=!avatarReady||busy;
 $('#skin-color').disabled=busy;$('#match-photo-tone').disabled=busy||!state.photoTone;$('#pick-photo-tone').disabled=busy||!Object.values(state.photos).some(Boolean);
 for(const id of ['export-glb','export-png','export-json'])$(`#${id}`).disabled=state.pending.size>0||busy||!state.bodyType||(id!=='export-json'&&!avatarReady);
 $('#confirm span').textContent=state.reviewed?'Measurements confirmed':'Use these measurements';
 $('#confirm').classList.toggle('confirmed',state.reviewed);
 $('#measure-copy').textContent=state.mode==='estimated'?'Photo estimates are ready. Check every value.':state.mode==='manual'?'Your proportions, adjusted by you.':'Explore the sample, or upload your photos.';
 $('#review-note').textContent=state.reviewed?'You’ve confirmed these proportions. Any new edit will reopen the review.':state.mode==='sample'?'Sample proportions, not your measurements. Photo estimates will need your review.':state.mode==='estimated'?'Circumferences are inferred from two silhouettes. Check with a tape measure before confirming.':'Manual proportions. Review each value before confirming your avatar.';
 if(state.pending.size)$('#review-note').textContent=`Enter the ${state.pending.size} missing measurements. The draft uses placeholder proportions for those fields until you enter them.`;
 else if(!state.reviewed&&state.warnings.length)$('#review-note').textContent=state.warnings.slice(0,2).join(' ');
 $('#framing-button').disabled=busy||!Object.values(state.photos).some(Boolean);
 for(let i=1;i<=3;i++){const el=$(`#step-${i}`);el.classList.toggle('active',i===(state.reviewed?3:state.mode==='sample'?1:2));el.classList.toggle('complete',i<(state.reviewed?3:state.mode==='sample'?1:2));}
 clothing?.sync();
 $('#export-description').textContent=state.mode==='sample'?'This is a sample avatar. Upload photos or edit the measurements to make it yours.':state.reviewed?'Download your reviewed avatar and measurement profile.':'These proportions have not been confirmed yet. You can export a draft or review them first.';
}
renderFields();updateStatus();
document.querySelectorAll('[data-unit]').forEach(b=>b.onclick=()=>{state.unit=b.dataset.unit;document.querySelectorAll('[data-unit]').forEach(c=>c.classList.toggle('selected',c===b));renderFields();updateStatus();});
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{studio?.setView(b.dataset.view);document.querySelectorAll('[data-view]').forEach(c=>c.classList.toggle('selected',c===b));$('#rotate').setAttribute('aria-pressed','false');});
$('#rotate').onclick=()=>{const on=$('#rotate').getAttribute('aria-pressed')!=='true';$('#rotate').setAttribute('aria-pressed',on);studio?.autoRotate(on);};
$('#wireframe').onclick=()=>{const on=$('#wireframe').getAttribute('aria-pressed')!=='true';$('#wireframe').setAttribute('aria-pressed',on);studio?.wireframe(on);};
$('#reset-view').onclick=()=>{$('[data-view="front"]').click();studio?.resetCamera();};
$('#zoom-in').onclick=()=>studio?.zoom(.88);$('#zoom-out').onclick=()=>studio?.zoom(1.14);
$('#body-type').oninput=$('#body-type').onchange=()=>updateStatus();
window.addEventListener('pageshow',()=>updateStatus());
window.addEventListener('focus',()=>updateStatus());
function applySkinTone(hex,source,message){
 if(!hexRGB(hex))return;state.skinTone=hex;state.skinSource=source;state.toneRevision=state.photoRevision;state.color='#ffffff';studio?.setSkinTone?.(hex);$('#skin-color').value=hex;$('#finish-name').textContent=source==='photo'?'Photo estimate':source==='portrait'?'Portrait skin':source==='picked'?'Picked from photo':'Your adjustment';$('#skin-tone-status').textContent=message||'Tone updated. Lighting can affect the match; adjust it until it looks right.';
}
$('#skin-color').onchange=e=>applySkinTone(e.target.value,'manual');
$('#match-photo-tone').onclick=()=>{if(state.photoTone)applySkinTone(state.photoTone.hex,'photo',state.photoTone.notice);};
let toneView='front';
function showTonePhoto(){const photo=state.photos[toneView];if(!photo)return;$('#tone-photo').src=photo.url;document.querySelectorAll('[data-tone-view]').forEach(b=>{b.disabled=!state.photos[b.dataset.toneView];b.classList.toggle('selected',b.dataset.toneView===toneView);});}
$('#pick-photo-tone').onclick=()=>{toneView=state.photos.front?'front':'side';showTonePhoto();$('#tone-dialog').showModal();};
document.querySelectorAll('[data-tone-view]').forEach(b=>b.onclick=()=>{toneView=b.dataset.toneView;showTonePhoto();});
$('#tone-photo').onclick=e=>{const rect=e.currentTarget.getBoundingClientRect(),photo=state.photos[toneView];if(!photo||!rect.width||!rect.height)return;const canvas=photo.canvas;const pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height);const picked=samplePhotoTone(pixels,(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height,Math.max(2,canvas.width*.006));if(!picked){$('#tone-pick-status').textContent='Try another area of skin.';return;}applySkinTone(picked.hex,'picked');$('#tone-pick-status').textContent='Colour applied to your avatar. Click another area to compare, or select Done.';};
document.querySelectorAll('[data-help]').forEach(b=>b.onclick=()=>$('#guide-dialog').showModal());
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
$('#confirm').onclick=()=>{syncBodyChoice();if(!state.bodyType){toast('Choose your avatar base first.');$('#body-type').focus();return;}if(state.pending.size){toast('Enter every missing measurement first.');return;}if(state.mode==='sample'){toast('Upload your photos or edit the sample measurements first.');return;}state.reviewed=true;updateStatus();toast('Your measurements are confirmed. Meet your avatar.');};
$('#export').onclick=()=>{$('#export-dialog').showModal();};
function profile(){syncBodyChoice();return {app:'Avra Avatar Studio',version:6,createdAt:new Date().toISOString(),unit:'cm',measurements:Object.fromEntries(Object.entries(state.values).map(([key,value])=>[key,state.pending.has(key)?null:value])),source:state.mode,reviewed:state.reviewed,editedFields:[...state.edited],pendingFields:[...state.pending],finish:state.color,bodyType:state.bodyType,faceAppearance:state.faceApplied?'photo approximation':'base',facePhotoSaved:false,garment:clothing?.profile()||null,skinTone:state.skinTone,skinSource:state.skinSource,notice:'Approximate fitted human base model with editable skin-tone estimate; not a calibrated body scan or facial reconstruction. Source photos are not embedded separately. Exported face/shirt textures contain image-derived detail when those features are applied.'};}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
$('#export-json').onclick=()=>{download(new Blob([JSON.stringify(profile(),null,2)],{type:'application/json'}),'avra-measurements.json');toast('Measurement profile downloaded.');};
$('#export-png').onclick=()=>{if(!studio){toast('3D preview is unavailable on this device.');return;}studio.snapshot(blob=>{if(blob){download(blob,'avra-avatar.png');toast('Studio snapshot downloaded.');}});};
$('#export-glb').onclick=async()=>{if(!studio){toast('3D preview is unavailable on this device.');return;}const b=$('#export-glb');b.disabled=true;try{const data=await studio.exportGLB(profile());download(new Blob([data],{type:'model/gltf-binary'}),'avra-avatar.glb');toast('Your 3D avatar is ready.');}catch(e){console.error(e);toast('Could not export 3D model. Please try again.');}finally{b.disabled=false;}};
$('#save-draft').onclick=()=>{try{localStorage.setItem('avra-draft',JSON.stringify(profile()));toast('Draft saved on this device. Photos are not saved.');}catch{toast('This browser could not save the draft. Export your profile instead.');}};
$('#drafts-nav').onclick=()=>{
 try{
  const draft=JSON.parse(localStorage.getItem('avra-draft'));if(!draft)throw new Error('missing');
  const pending=new Set((draft.pendingFields||[]).filter(id=>specs.some(s=>s.id===id))),values={};
  for(const s of specs){const v=draft.measurements[s.id];if(pending.has(s.id)){values[s.id]=s.value;continue;}if(!Number.isFinite(v)||v<s.min||v>s.max)throw new Error('invalid');values[s.id]=v;}
  state.values=values;state.pending=pending;state.warnings=[];state.mode=['manual','estimated','sample'].includes(draft.source)?draft.source:'manual';state.reviewed=!!draft.reviewed&&!pending.size;state.edited=new Set(draft.editedFields||[]);
  clothing?.restore(draft.garment);
  clearFaceMatch('Draft restored. Add your portrait again to recreate face likeness; face photos are not saved.');
  state.bodyType=['male','female'].includes(draft.bodyType)?draft.bodyType:null;writeBodyChoice(state.bodyType);if(state.bodyType)studio?.setBodyType?.(state.bodyType);
  renderFields();updateStatus();studio?.update(state.values);if(hexRGB(draft.skinTone||''))applySkinTone(draft.skinTone,'manual','Saved skin tone restored. You can adjust it or match new photos.');else{state.skinTone=null;state.skinSource='sample';studio?.setSkinTone?.(null);if(hexRGB(draft.finish||''))studio?.setColor(draft.finish);$('#finish-name').textContent='Original sample';$('#skin-tone-status').textContent='Analyze photos or choose a skin tone.';}toast('Saved measurement draft restored. Add photos to analyze again.');
 }catch{toast('No saved draft yet. Use Save draft to keep your measurements.');}
};

function uploadMessage(msg,error=false){$('#upload-status').textContent=msg;$('#upload-status').classList.toggle('error',error);}
async function loadPhoto(view,file){
 if(state.busy||state.faceBusy||state.clothingBusy)return;
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)){uploadMessage('Choose a JPG, PNG or WebP image.',true);return;}
 if(file.size>15*1024*1024){uploadMessage('Use an image smaller than 15 MB.',true);return;}
 const url=URL.createObjectURL(file),img=new Image();
 try{await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});if(img.width<240||img.height<400)throw new Error('Choose a larger photo (at least 240 × 400 pixels).');
  const canvas=document.createElement('canvas');const ratio=Math.min(1,1024/Math.max(img.width,img.height));canvas.width=Math.round(img.width*ratio);canvas.height=Math.round(img.height*ratio);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const old=state.photos[view];if(!state.portrait&&view==='front')clearFaceMatch('Front photo changed. Match the new face again.');if(old)URL.revokeObjectURL(old.url);state.photoRevision++;state.photoTone=null;state.photos[view]={url,canvas};$(`#${view}-preview`).src=url;$(`#${view}-preview`).hidden=false;$(`#${view}-placeholder`).hidden=true;$(`[data-remove="${view}"]`).hidden=false;$(`#${view}-card .upload-caption span`).innerHTML=`${icon('check')} Added`;
  $('#photo-count').textContent=`${Object.values(state.photos).filter(Boolean).length} / 2`;uploadMessage(state.photos.front&&state.photos.side?'Photos added. Enter your height, then analyze.':'Great. Now add the other view.');
  updateStatus();
  // Prepare local AI while the user selects the second photo and enters height.
  void analysis.warmup().catch(()=>{});
 }catch(e){URL.revokeObjectURL(url);uploadMessage(e.message||'This image could not be opened.',true);}
}
['front','side'].forEach(view=>{
 const input=$(`#${view}-file`),card=$(`#${view}-card`);input.addEventListener('change',()=>loadPhoto(view,input.files[0]));
 card.addEventListener('dragover',e=>{e.preventDefault();card.classList.add('dragging');});card.addEventListener('dragleave',()=>card.classList.remove('dragging'));card.addEventListener('drop',e=>{e.preventDefault();card.classList.remove('dragging');loadPhoto(view,e.dataTransfer.files[0]);});
 $(`[data-remove="${view}"]`).onclick=()=>{if(state.busy||state.faceBusy||state.clothingBusy)return;const old=state.photos[view];if(!state.portrait&&view==='front')clearFaceMatch('Front photo changed. Match the new face again.');if(old)URL.revokeObjectURL(old.url);state.photoRevision++;state.photoTone=null;state.photos[view]=null;input.value='';$(`#${view}-preview`).hidden=true;$(`#${view}-placeholder`).hidden=false;$(`[data-remove="${view}"]`).hidden=true;$(`#${view}-card .upload-caption span`).innerHTML=`${icon('upload')} Add photo`;$('#photo-count').textContent=`${Object.values(state.photos).filter(Boolean).length} / 2`;uploadMessage('Add both photos and your height to analyze.');updateStatus();};
});
async function inspect(view){
 analysisPhase=`Analyzing ${view} photo · ${view==='front'?'1':'2'} of 2`;
 await waitFrame();
 const ratios=await analysis.analyze(state.photos[view].canvas,view);
 state.photos[view].detection=ratios;
 return scaleMeasurements(adjustPhotoFrame(ratios,state.photos[view].frameOverride),state.referenceHeight);
}
function ellipseCircumference(width,depth){if(!Number.isFinite(width)||!Number.isFinite(depth)||width<=0||depth<=0)return NaN;const a=width/2,b=depth/2;return Math.PI*(3*(a+b)-Math.sqrt((3*a+b)*(a+3*b)));}
$('#analyze').onclick=async()=>{
 if(state.busy||state.faceBusy||state.clothingBusy)return;
 syncBodyChoice();
 if(!state.photos.front||!state.photos.side){uploadMessage('Add one front photo and one side photo first.',true);return;}
 if(!state.bodyType){uploadMessage(baseChoicePrompt,true);$('#body-type').focus();return;}
 const height=+$('#reference-height').value;if(!height||height<120||height>230){uploadMessage('Enter your height between 120 and 230 cm.',true);$('#reference-height').focus();return;}
 state.referenceHeight=height;state.busy=true;analysisPhase='Preparing your photos…';studio?.setAnalysisBusy(true);$('#analyze').disabled=true;document.querySelectorAll('.upload-card input').forEach(x=>x.disabled=true);$('#analyze span').textContent='Analyzing your photos…';$('#analyze .icon').classList.add('spinning');
 updateStatus();const started=performance.now();const showProgress=()=>uploadMessage(`${analysisPhase} · ${Math.floor((performance.now()-started)/1000)}s`);showProgress();const progressTimer=setInterval(showProgress,500);
 try{
  const front=await inspect('front'),side=await inspect('side');
  state.photoTone=combineSkinTones(front.skinTone,side.skinTone);
  if(state.photoTone){if(!['manual','picked'].includes(state.skinSource)||state.toneRevision!==state.photoRevision)applySkinTone(state.photoTone.hex,'photo',state.photoTone.notice);}else{$('#skin-tone-status').textContent='Skin tone could not be estimated reliably. The current tone is kept; use Pick from photo or choose a colour.';}
  analysisPhase='Shaping your avatar…';showProgress();await waitFrame();
  state.warnings=[...(front.quality?.messages||[]),...(side.quality?.messages||[])];
  if(side.shoulders>front.shoulders*.9)state.warnings.push('The side angle may not be 90°. Review chest, waist and hips carefully.');
  const values={height,shoulders:front.shoulders,chest:ellipseCircumference(front.chest,side.chest),waist:ellipseCircumference(front.waist,side.waist),hips:ellipseCircumference(front.hips,side.hips),arm:front.arm,inseam:front.inseam};
  state.pending.clear();
  for(const s of specs){if(!Number.isFinite(values[s.id])||values[s.id]<s.min||values[s.id]>s.max){state.pending.add(s.id);values[s.id]=state.values[s.id];}else values[s.id]=Math.round(values[s.id]*2)/2;}
  if(!front.armVisible)state.warnings.push('Arm landmarks were partly obscured. Check arm length carefully.');
  state.values=values;state.mode='estimated';state.reviewed=false;state.edited.clear();renderFields();updateStatus();studio?.update(values);
  uploadMessage(state.pending.size?'Some estimates need manual values. Check photo framing, then fill the marked fields.':state.warnings.length?'Estimates are ready with a framing warning. Use Check photo framing to review the detected lines.':'Analysis complete. Review and correct the values on the right.');toast('Your photo estimates are ready for review.');
 }catch(e){console.error(e);if(!isPhotoError(e))analysis.discard?.();uploadMessage(analysisErrorMessage(e),true);}
 finally{clearInterval(progressTimer);studio?.setAnalysisBusy(false);state.busy=false;$('#analyze').disabled=false;document.querySelectorAll('.upload-card input').forEach(x=>x.disabled=false);$('#analyze span').textContent='Analyze my photos';$('#analyze .icon').classList.remove('spinning');updateStatus();}
};
$('#manual-button').onclick=()=>{
 if(state.busy||state.faceBusy||state.clothingBusy)return;state.mode='manual';state.reviewed=false;state.warnings=[];state.edited.clear();state.pending=new Set(specs.map(s=>s.id));
 const height=+$('#reference-height').value;if(height>=120&&height<=230){state.values.height=height;state.pending.delete('height');state.edited.add('height');}
 renderFields();updateStatus();studio?.update(state.values);document.querySelector('.measurements-panel').scrollIntoView({behavior:'smooth',block:'center'});$(`#number-${state.pending.values().next().value||'height'}`).focus();
};


function clearFaceMatch(message='Face match removed. The selected base face is shown.'){
 studio?.clearFace?.();state.faceApplied=false;$('#face-status').textContent=message;
}
$('#face-file').addEventListener('change',async e=>{
 if(state.busy||state.faceBusy||state.clothingBusy)return;const file=e.target.files[0];if(!file)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024){$('#face-status').textContent='Use a JPG, PNG or WebP portrait smaller than 15 MB.';return;}
 const url=URL.createObjectURL(file),img=new Image();
 try{await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});if(Math.min(img.width,img.height)<240)throw new Error('Use a larger portrait, at least 240 pixels on each side.');const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(img.width,img.height));canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0,canvas.width,canvas.height);if(state.portrait)URL.revokeObjectURL(state.portrait.url);state.portrait={url,canvas};$('#face-preview').src=url;$('#face-preview').hidden=false;clearFaceMatch('Portrait added. Select Match my face to apply facial detail.');updateStatus();}
 catch(error){URL.revokeObjectURL(url);$('#face-status').textContent=error.message||'The portrait could not open.';}
});
$('#match-face').onclick=async()=>{
 if(state.busy||state.faceBusy||state.clothingBusy)return;syncBodyChoice();if(!state.bodyType){$('#face-status').textContent='Choose your avatar base first.';return;}
 const source=state.portrait||state.photos.front;if(!source||!studio)return;
 state.faceBusy=true;updateStatus();studio.setAnalysisBusy(true);let phase='Preparing your portrait…';const started=performance.now();const show=()=>{$('#face-status').textContent=`${phase} · ${Math.floor((performance.now()-started)/1000)}s`;};const timer=setInterval(show,500);show();
 try{const result=await faceAnalysis.analyze(source.canvas,message=>{phase=message;show();});const ctx=source.canvas.getContext('2d',{willReadFrequently:true}),portrait=ctx.getImageData(0,0,source.canvas.width,source.canvas.height);
  const cheeks=[50,280].map(i=>samplePhotoTone(portrait,result.landmarks[i].x,result.landmarks[i].y,Math.max(2,result.facePixels*.025))).filter(Boolean);if(cheeks.length){const tone=rgbHex([0,1,2].map(c=>cheeks.reduce((sum,p)=>sum+p.rgb[c],0)/cheeks.length));applySkinTone(tone,'portrait','Matched to visible portrait skin. Lighting affects the colour; review it below.');}
  phase='Aligning facial detail to the 3D head…';show();await waitFrame();await studio.setFace({portrait,landmarks:result.landmarks,strength:.92});state.faceApplied=true;$('#face-status').textContent=`Photo likeness applied (${result.facePixels}px face). Review the front and side. Hair, hidden surfaces and depth still use the fitted base; this is not a 100% scan.`;toast('Face detail applied. Use Inspect face to review.');
 }catch(error){$('#face-status').textContent=error.message||'Face matching failed. Try a clearer portrait.';}
 finally{clearInterval(timer);state.faceBusy=false;studio.setAnalysisBusy(false);updateStatus();}
};
$('#remove-face').onclick=()=>{if(state.busy||state.faceBusy||state.clothingBusy)return;clearFaceMatch();if(state.portrait)URL.revokeObjectURL(state.portrait.url);state.portrait=null;$('#face-preview').hidden=true;$('#face-file').value='';updateStatus();};
$('#inspect-face').onclick=()=>{studio?.focusFace?.();$('#rotate').setAttribute('aria-pressed','false');document.querySelectorAll('[data-view]').forEach(b=>b.classList.remove('selected'));};

let framingView='front',frameDrafts={},visitedFrames=new Set();
function renderFraming(){
 const photo=state.photos[framingView],frame=frameDrafts[framingView];if(!photo)return;
 $('#frame-photo').src=photo.url;$('#frame-photo').alt=`Your ${framingView} photo with adjustable head and feet lines`;
 const figure=$('#frame-figure'),aspect=photo.canvas.width/photo.canvas.height;figure.style.aspectRatio=aspect;figure.style.width=`${Math.min(420,window.innerHeight*.44*aspect)}px`;
 $('#frame-top').value=frame.top*100;$('#frame-bottom').value=frame.bottom*100;
 $('#frame-top-output').textContent=`${Math.round(frame.top*100)}%`;$('#frame-bottom-output').textContent=`${Math.round(frame.bottom*100)}%`;
 $('#head-line').style.top=`${frame.top*100}%`;$('#feet-line').style.top=`${frame.bottom*100}%`;
 document.querySelectorAll('[data-frame-view]').forEach(b=>{b.disabled=!state.photos[b.dataset.frameView];b.classList.toggle('selected',b.dataset.frameView===framingView);});
}
$('#framing-button').onclick=()=>{
 if(state.busy||state.faceBusy||state.clothingBusy)return;const views=['front','side'].filter(v=>state.photos[v]);if(!views.length){toast('Add a photo first.');return;}
 framingView=views[0];visitedFrames=new Set([framingView]);frameDrafts={};
 views.forEach(v=>{frameDrafts[v]={...(state.photos[v].frameOverride||state.photos[v].detection?.quality?.frame||{top:.03,bottom:.97})};});
 renderFraming();$('#framing-dialog').showModal();
};
document.querySelectorAll('[data-frame-view]').forEach(b=>b.onclick=()=>{framingView=b.dataset.frameView;visitedFrames.add(framingView);renderFraming();});
function moveFrameLine(which,value){const frame=frameDrafts[framingView];frame[which]=which==='top'?Math.max(0,Math.min(value,frame.bottom-.15)):Math.min(1,Math.max(value,frame.top+.15));renderFraming();}
$('#frame-top').oninput=e=>moveFrameLine('top',+e.target.value/100);$('#frame-bottom').oninput=e=>moveFrameLine('bottom',+e.target.value/100);
let draggingFrameLine;
$('#frame-figure').onpointerdown=e=>{const line=e.target.closest('[data-frame-line]');if(!line)return;draggingFrameLine=line.dataset.frameLine;e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();};
$('#frame-figure').onpointermove=e=>{if(!draggingFrameLine)return;const rect=e.currentTarget.getBoundingClientRect();moveFrameLine(draggingFrameLine,(e.clientY-rect.top)/rect.height);};
$('#frame-figure').onpointerup=$('#frame-figure').onpointercancel=()=>{draggingFrameLine=null;};
$('#apply-framing').onclick=()=>{for(const view of visitedFrames)state.photos[view].frameOverride={...frameDrafts[view]};$('#framing-dialog').close();$('#analyze').click();};
clothing=installClothing({analyzeGarment:canvas=>analysis.analyze(canvas,'garment'),getBody:()=>{syncBodyChoice();return {values:state.values,type:state.bodyType,pending:state.pending.size,ready:avatarReady,busy:state.busy||state.faceBusy||state.clothingBusy};},getStudio:()=>studio,setBusy:on=>{state.clothingBusy=on;studio?.setAnalysisBusy(on);updateStatus();},notify:toast});clothing.sync();
window.addEventListener('beforeunload',()=>{clothing.close();analysis.close();faceAnalysis.close();if(state.portrait)URL.revokeObjectURL(state.portrait.url);Object.values(state.photos).forEach(p=>p&&URL.revokeObjectURL(p.url));});
