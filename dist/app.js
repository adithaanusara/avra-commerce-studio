import { AvatarStudio } from './avatar.js';
import { PhotoAnalysis } from './analysis-client.js';
import { scaleMeasurements } from './pose-measurements.js';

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
 {id:'height', label:'Height', value:175,min:120,max:230},
 {id:'shoulders', label:'Shoulder width',value:42,min:28,max:62},
 {id:'chest',label:'Chest',value:94,min:60,max:155},
 {id:'waist',label:'Waist',value:78,min:45,max:150},
 {id:'hips',label:'Hips',value:96,min:65,max:160},
 {id:'arm',label:'Arm length',value:59,min:35,max:90},
 {id:'inseam',label:'Inseam',value:80,min:45,max:115}
];
const state = {values:Object.fromEntries(specs.map(s=>[s.id,s.value])), mode:'sample', reviewed:false, edited:new Set(), unit:'cm', photos:{front:null,side:null}, busy:false,color:'#a7a3be'};
let analysisPhase='Preparing your photos…';
const analysis=new PhotoAnalysis({progress:message=>{if(state.busy)analysisPhase=message;}});
let studio;
try { studio = new AvatarStudio($('#viewport'),state.values); $('#viewer-loading').hidden=true; }
catch(e) { console.error(e);$('#viewer-loading').hidden=true;$('#viewport').insertAdjacentHTML('beforeend','<div class="error-fallback">3D preview needs WebGL. Try a browser with hardware acceleration enabled. You can still review and export measurements.</div>'); }
const waitFrame=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,20)));
let toastTimer;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3800);}
function displayValue(cm){return +(state.unit==='in'?cm/2.54:cm).toFixed(1);}
function renderFields(){
 $('#measurement-fields').innerHTML=specs.map(s=>`<div class="measurement-row"><div class="measurement-top"><label for="number-${s.id}">${s.label}</label><span class="measurement-source ${state.edited.has(s.id)?'edited':''}" id="source-${s.id}">${source(s.id)}</span></div><div class="measurement-control"><input type="range" id="range-${s.id}" aria-label="${s.label}" min="${s.min}" max="${s.max}" step="0.5" value="${state.values[s.id]}" style="--fill:${100*(state.values[s.id]-s.min)/(s.max-s.min)}%"><div class="number-wrap"><input type="number" id="number-${s.id}" aria-label="${s.label} in ${state.unit}" min="${displayValue(s.min)}" max="${displayValue(s.max)}" step="0.1" value="${displayValue(state.values[s.id])}" inputmode="decimal"><span>${state.unit}</span></div></div></div>`).join('');
 specs.forEach(s=>{
  $(`#range-${s.id}`).addEventListener('input',e=>changeValue(s.id,+e.target.value));
  $(`#number-${s.id}`).addEventListener('change',e=>{
   const raw=+e.target.value, v=state.unit==='in'?raw*2.54:raw;
   if(!e.target.value||!Number.isFinite(v)||v<s.min-.15||v>s.max+.15){e.target.classList.add('invalid');toast(`${s.label} must be between ${displayValue(s.min)} and ${displayValue(s.max)} ${state.unit}.`);e.target.value=displayValue(state.values[s.id]);return;}
   e.target.classList.remove('invalid');changeValue(s.id,Math.min(s.max,Math.max(s.min,v)));
  });
 });
}
function source(id){return state.edited.has(id)?'Edited by you':state.mode==='estimated'?(id==='height'?'Provided by you':'Photo estimate'):state.mode==='manual'?'Manual':'Sample';}
let updateTimer;
function changeValue(id,value){
 state.values[id]=+value.toFixed(1);state.edited.add(id);state.reviewed=false;if(state.mode==='sample')state.mode='manual';
 const spec=specs.find(s=>s.id===id),range=$(`#range-${id}`);range.value=value;range.style.setProperty('--fill',`${100*(value-spec.min)/(spec.max-spec.min)}%`);$(`#number-${id}`).value=displayValue(value);$(`#source-${id}`).textContent=source(id);$(`#source-${id}`).classList.add('edited');
 clearTimeout(updateTimer);updateTimer=setTimeout(()=>studio?.update(state.values),100);updateStatus();
}
function updateStatus(){
 $('#height-label').innerHTML=`${displayValue(state.values.height)} <small>${state.unit}</small>`;
 $('#shoulder-label').innerHTML=`${displayValue(state.values.shoulders)} ${state.unit} <small>shoulders</small>`;
 $('#model-status').textContent=state.reviewed?'Reviewed avatar':state.mode==='sample'?'Sample avatar':state.mode==='estimated'?'Review your estimates':'Manual preview';
 $('#confirm span').textContent=state.reviewed?'Measurements confirmed':'Use these measurements';
 $('#confirm').classList.toggle('confirmed',state.reviewed);
 $('#measure-copy').textContent=state.mode==='estimated'?'Photo estimates are ready. Check every value.':state.mode==='manual'?'Your proportions, adjusted by you.':'Explore the sample, or upload your photos.';
 $('#review-note').textContent=state.reviewed?'You’ve confirmed these proportions. Any new edit will reopen the review.':state.mode==='sample'?'Sample proportions, not your measurements. Photo estimates will need your review.':state.mode==='estimated'?'Circumferences are inferred from two silhouettes. Check with a tape measure before confirming.':'Manual proportions. Review each value before confirming your avatar.';
 for(let i=1;i<=3;i++){const el=$(`#step-${i}`);el.classList.toggle('active',i===(state.reviewed?3:state.mode==='sample'?1:2));el.classList.toggle('complete',i<(state.reviewed?3:state.mode==='sample'?1:2));}
 $('#export-description').textContent=state.mode==='sample'?'This is a sample mannequin. Upload photos or edit the measurements to make it yours.':state.reviewed?'Download your reviewed mannequin and measurement profile.':'These proportions have not been confirmed yet. You can export a draft or review them first.';
}
renderFields();updateStatus();
document.querySelectorAll('[data-unit]').forEach(b=>b.onclick=()=>{state.unit=b.dataset.unit;document.querySelectorAll('[data-unit]').forEach(c=>c.classList.toggle('selected',c===b));renderFields();updateStatus();});
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{studio?.setView(b.dataset.view);document.querySelectorAll('[data-view]').forEach(c=>c.classList.toggle('selected',c===b));$('#rotate').setAttribute('aria-pressed','false');});
$('#rotate').onclick=()=>{const on=$('#rotate').getAttribute('aria-pressed')!=='true';$('#rotate').setAttribute('aria-pressed',on);studio?.autoRotate(on);};
$('#wireframe').onclick=()=>{const on=$('#wireframe').getAttribute('aria-pressed')!=='true';$('#wireframe').setAttribute('aria-pressed',on);studio?.wireframe(on);};
$('#reset-view').onclick=()=>{$('[data-view="front"]').click();studio?.resetCamera();};
document.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{state.color=b.dataset.color;studio?.setColor(state.color);document.querySelectorAll('[data-color]').forEach(c=>{c.classList.toggle('selected',c===b);c.setAttribute('aria-pressed',c===b);});$('#finish-name').textContent=b.getAttribute('aria-label');});
document.querySelectorAll('[data-help]').forEach(b=>b.onclick=()=>$('#guide-dialog').showModal());
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
$('#confirm').onclick=()=>{if(state.mode==='sample'){toast('Upload your photos or edit the sample measurements first.');return;}state.reviewed=true;updateStatus();toast('Your measurements are confirmed. Meet your avatar.');};
$('#export').onclick=()=>{$('#export-dialog').showModal();};
function profile(){return {app:'Avra Avatar Studio',version:1,createdAt:new Date().toISOString(),unit:'cm',measurements:{...state.values},source:state.mode,reviewed:state.reviewed,editedFields:[...state.edited],finish:state.color,notice:'Approximate parametric mannequin; not a calibrated body scan. Photos are not included.'};}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
$('#export-json').onclick=()=>{download(new Blob([JSON.stringify(profile(),null,2)],{type:'application/json'}),'avra-measurements.json');toast('Measurement profile downloaded.');};
$('#export-png').onclick=()=>{if(!studio){toast('3D preview is unavailable on this device.');return;}studio.snapshot(blob=>{if(blob){download(blob,'avra-avatar.png');toast('Studio snapshot downloaded.');}});};
$('#export-glb').onclick=async()=>{if(!studio){toast('3D preview is unavailable on this device.');return;}const b=$('#export-glb');b.disabled=true;try{const data=await studio.exportGLB(profile());download(new Blob([data],{type:'model/gltf-binary'}),'avra-avatar.glb');toast('Your 3D avatar is ready.');}catch(e){console.error(e);toast('Could not export 3D model. Please try again.');}finally{b.disabled=false;}};
$('#save-draft').onclick=()=>{try{localStorage.setItem('avra-draft',JSON.stringify(profile()));toast('Draft saved on this device. Photos are not saved.');}catch{toast('This browser could not save the draft. Export your profile instead.');}};
$('#drafts-nav').onclick=()=>{try{const draft=JSON.parse(localStorage.getItem('avra-draft'));if(!draft)throw new Error('missing');for(const s of specs){const v=draft.measurements[s.id];if(!Number.isFinite(v)||v<s.min||v>s.max)throw new Error('invalid');}state.values={...draft.measurements};state.mode=['manual','estimated','sample'].includes(draft.source)?draft.source:'manual';state.reviewed=!!draft.reviewed;state.edited=new Set(draft.editedFields||[]);renderFields();updateStatus();studio?.update(state.values);const color=document.querySelector(`[data-color="${draft.finish}"]`);color?.click();toast('Saved measurement draft restored. Add photos to analyze again.');}catch{toast('No saved draft yet. Use Save draft to keep your measurements.');}};

function uploadMessage(msg,error=false){$('#upload-status').textContent=msg;$('#upload-status').classList.toggle('error',error);}
async function loadPhoto(view,file){
 if(state.busy)return;
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)){uploadMessage('Choose a JPG, PNG or WebP image.',true);return;}
 if(file.size>15*1024*1024){uploadMessage('Use an image smaller than 15 MB.',true);return;}
 const url=URL.createObjectURL(file),img=new Image();
 try{await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});if(img.width<240||img.height<400)throw new Error('Choose a larger photo (at least 240 × 400 pixels).');
  const canvas=document.createElement('canvas');const ratio=Math.min(1,1024/Math.max(img.width,img.height));canvas.width=Math.round(img.width*ratio);canvas.height=Math.round(img.height*ratio);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const old=state.photos[view];if(old)URL.revokeObjectURL(old.url);state.photos[view]={url,canvas};$(`#${view}-preview`).src=url;$(`#${view}-preview`).hidden=false;$(`#${view}-placeholder`).hidden=true;$(`[data-remove="${view}"]`).hidden=false;$(`#${view}-card .upload-caption span`).innerHTML=`${icon('check')} Added`;
  $('#photo-count').textContent=`${Object.values(state.photos).filter(Boolean).length} / 2`;uploadMessage(state.photos.front&&state.photos.side?'Photos added. Enter your height, then analyze.':'Great. Now add the other view.');
  // Prepare local AI while the user selects the second photo and enters height.
  void analysis.warmup().catch(()=>{});
 }catch(e){URL.revokeObjectURL(url);uploadMessage(e.message||'This image could not be opened.',true);}
}
['front','side'].forEach(view=>{
 const input=$(`#${view}-file`),card=$(`#${view}-card`);input.addEventListener('change',()=>loadPhoto(view,input.files[0]));
 card.addEventListener('dragover',e=>{e.preventDefault();card.classList.add('dragging');});card.addEventListener('dragleave',()=>card.classList.remove('dragging'));card.addEventListener('drop',e=>{e.preventDefault();card.classList.remove('dragging');loadPhoto(view,e.dataTransfer.files[0]);});
 $(`[data-remove="${view}"]`).onclick=()=>{if(state.busy)return;const old=state.photos[view];if(old)URL.revokeObjectURL(old.url);state.photos[view]=null;input.value='';$(`#${view}-preview`).hidden=true;$(`#${view}-placeholder`).hidden=false;$(`[data-remove="${view}"]`).hidden=true;$(`#${view}-card .upload-caption span`).innerHTML=`${icon('upload')} Add photo`;$('#photo-count').textContent=`${Object.values(state.photos).filter(Boolean).length} / 2`;uploadMessage('Add both photos and your height to analyze.');};
});
async function inspect(view){
 analysisPhase=`Analyzing ${view} photo · ${view==='front'?'1':'2'} of 2`;
 await waitFrame();
 const ratios=await analysis.analyze(state.photos[view].canvas,view);
 return scaleMeasurements(ratios,state.referenceHeight);
}
function ellipseCircumference(width,depth){const a=width/2,b=depth/2;return Math.PI*(3*(a+b)-Math.sqrt((3*a+b)*(a+3*b)));}
$('#analyze').onclick=async()=>{
 if(state.busy)return;
 if(!state.photos.front||!state.photos.side){uploadMessage('Add one front photo and one side photo first.',true);return;}
 const height=+$('#reference-height').value;if(!height||height<120||height>230){uploadMessage('Enter your height between 120 and 230 cm.',true);$('#reference-height').focus();return;}
 state.referenceHeight=height;state.busy=true;analysisPhase='Preparing your photos…';studio?.setAnalysisBusy(true);$('#analyze').disabled=true;document.querySelectorAll('.upload-card input').forEach(x=>x.disabled=true);$('#analyze span').textContent='Analyzing your photos…';$('#analyze .icon').classList.add('spinning');
 const started=performance.now();const showProgress=()=>uploadMessage(`${analysisPhase} · ${Math.floor((performance.now()-started)/1000)}s`);showProgress();const progressTimer=setInterval(showProgress,500);
 try{
  const front=await inspect('front'),side=await inspect('side');
  analysisPhase='Shaping your avatar…';showProgress();await waitFrame();
  if(side.shoulders>front.shoulders*.9)throw new Error('The side photo looks too similar to the front. Turn 90° and take a true side view.');
  const values={height,shoulders:front.shoulders,chest:ellipseCircumference(front.chest,side.chest),waist:ellipseCircumference(front.waist,side.waist),hips:ellipseCircumference(front.hips,side.hips),arm:front.arm,inseam:front.inseam};
  for(const s of specs){if(!Number.isFinite(values[s.id])||values[s.id]<s.min||values[s.id]>s.max)throw new Error(`The ${s.label.toLowerCase()} estimate is outside the supported range. Check photo angle and fitted clothing, or adjust measurements manually.`);values[s.id]=Math.round(values[s.id]*2)/2;}
  state.values=values;state.mode='estimated';state.reviewed=false;state.edited.clear();renderFields();updateStatus();studio?.update(values);uploadMessage('Analysis complete. Review and correct the values on the right.');toast('Your photo estimates are ready for review.');
  if(!front.armVisible){$('#source-arm').textContent='Check this';$('#review-note').textContent='Arm landmarks were partly obscured. Check arm length carefully. All circumference estimates also need your review.';}
 }catch(e){console.error(e);uploadMessage(e.message||'Analysis failed. Try clearer photos or edit measurements manually.',true);}
 finally{clearInterval(progressTimer);studio?.setAnalysisBusy(false);state.busy=false;$('#analyze').disabled=false;document.querySelectorAll('.upload-card input').forEach(x=>x.disabled=false);$('#analyze span').textContent='Analyze my photos';$('#analyze .icon').classList.remove('spinning');}
};
window.addEventListener('beforeunload',()=>{analysis.close();Object.values(state.photos).forEach(p=>p&&URL.revokeObjectURL(p.url));});
