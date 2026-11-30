import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

// DOM integration checks, not a live-browser or image-inference test.
const require=createRequire(path.resolve(process.argv[2]||'.','package.json'));
const {parseHTML}=require('linkedom');
const {window,document}=parseHTML(await fs.readFile('dist/index.html','utf8'));
if(process.argv[3]==='restored'){const options=[...document.querySelector('#body-type').querySelectorAll('option')];for(const o of options)o.selected=false;options.find(o=>o.value==='female').selected=true;for(const o of document.querySelector('#garment-category').querySelectorAll('option'))o.selected=o.value==='dress';}
window.HTMLElement.prototype.scrollIntoView=function(){};
window.HTMLElement.prototype.focus=function(){};
for(const dialog of document.querySelectorAll('dialog')){dialog.showModal=function(){this.open=true;};dialog.close=function(){this.open=false;};}
const originalCreate=document.createElement.bind(document);
document.createElement=name=>{const el=originalCreate(name);if(name==='canvas')el.getContext=()=>({drawImage(image){el.testView=(image.src||'').includes('front')?'front':'side';},createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)};},putImageData(){},getImageData(){const data=new Uint8ClampedArray(el.width*el.height*4);for(let i=0;i<data.length;i+=4)data.set([170,120,85,255],i);return {width:el.width,height:el.height,data};}});return el;};
for(const canvas of document.querySelectorAll('canvas'))canvas.getContext=()=>({createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)};},putImageData(){}});
class TestImage{constructor(){this.width=600;this.height=1000;}set src(value){this._src=value;queueMicrotask(()=>this.onload());}get src(){return this._src;}}
class TestURL extends URL{static createObjectURL(file){return `blob:${file.name}`;}static revokeObjectURL(){}}
class TestStudio{focusGarment(){TestStudio.garmentFocused=true;}async setGarment(config){TestStudio.lastGarment=config;const fit={canApply:true,label:"Regular ease",message:"Entered garment sizes.",maxCorrection:0};this.onGarmentFit?.(fit);return fit;}clearGarment(){TestStudio.lastGarment=null;}async setFace(){TestStudio.faceApplied=true;}clearFace(){TestStudio.faceApplied=false;}focusFace(){TestStudio.faceFocused=true;}update(){}setBodyType(type){TestStudio.lastType=type;}setSkinTone(hex){TestStudio.lastTone=hex;}setColor(){}setView(){}resetCamera(){}autoRotate(){}wireframe(){}setAnalysisBusy(){}zoom(){}}
let frontChest=null,analysisFault=null,analysisSafe=false,garmentAutoResult={status:'uncertain',message:'Use optional correction.',buttons:null,print:null};
const common={arm:.337,inseam:.457,armVisible:true,skinTone:{hex:'#9b6949',regions:2,confidence:'medium',notice:'Photo estimate. Lighting affects colour.'}};
class TestAnalysis{
 warmup(){return Promise.resolve();}
 async analyze(canvas,view){if(view==='garment')return garmentAutoResult;if(analysisFault)throw analysisFault;if(analysisSafe)return {...common,shoulders:canvas.testView==='front'?.24:.1,chest:null,waist:null,hips:null,quality:{messages:['Safe mode: enter chest, waist and hips manually.'],frame:{top:.05,bottom:.95},landmarksOnly:true}};return canvas.testView==='front'?{...common,shoulders:.24,chest:frontChest,waist:.16,hips:.205,quality:{messages:['front: outline reaches the photo edge. Check framing.'],frame:{top:.05,bottom:.95}}}:{...common,shoulders:.1,chest:.14,waist:.125,hips:.15,quality:{messages:[],frame:{top:.05,bottom:.95}}};}
 close(){}
}
const saved=new Map(),localStorage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
const context=vm.createContext({window,document,Image:TestImage,URL:TestURL,Blob,console:{...console,error(...args){if(!analysisFault)console.error(...args);}},localStorage,performance,requestAnimationFrame:callback=>setTimeout(callback,0),setTimeout,clearTimeout,setInterval,clearInterval});
const facePoints=JSON.parse(await fs.readFile('source-assets/face-reference/male.json','utf8')).landmarks[0];
class TestFaces{async analyze(){return {landmarks:facePoints,facePixels:320};}close(){}}
const faceMock=new vm.SyntheticModule(['FaceAnalysis'],function(){this.setExport('FaceAnalysis',TestFaces);},{context});await faceMock.link(()=>{});await faceMock.evaluate();
const avatarMock=new vm.SyntheticModule(['AvatarStudio'],function(){this.setExport('AvatarStudio',TestStudio);},{context});
const analysisMock=new vm.SyntheticModule(['PhotoAnalysis'],function(){this.setExport('PhotoAnalysis',TestAnalysis);},{context});
await avatarMock.link(()=>{});await avatarMock.evaluate();await analysisMock.link(()=>{});await analysisMock.evaluate();
const modules=new Map();
async function load(file){file=path.resolve(file.split('?')[0]);if(modules.has(file))return modules.get(file);const m=new vm.SourceTextModule(await fs.readFile(file,'utf8'),{context,identifier:file});modules.set(file,m);await m.link((name,parent)=>name.startsWith('./avatar.js')?avatarMock:name.startsWith('./analysis-client.js')?analysisMock:name.startsWith('./face-client.js')?faceMock:load(path.resolve(path.dirname(parent.identifier),name)));return m;}
const app=await load('dist/app.js');await app.evaluate();
const $=selector=>document.querySelector(selector),delay=ms=>new Promise(r=>setTimeout(r,ms));
function chooseBody(value,event){const options=[...$('#body-type').querySelectorAll('option')];for(const o of options)o.selected=false;options.find(o=>o.value===value).selected=true;if(event)$('#body-type').dispatchEvent(new window.Event(event));}
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await delay(10);}throw new Error('UI did not settle');}
if(process.argv[3]==='restored'){assert.equal($('#garment-waist').closest('label').hidden,false,'A category restored before module startup must configure its fields');assert.equal($('#garment-style').value,'shift');for(const o of $('#garment-category').querySelectorAll('option'))o.selected=o.value==='shirt';$('#garment-category').oninput();assert.equal(TestStudio.lastType,'female','A choice restored before app startup must be honoured');$('#save-draft').onclick();assert.equal(JSON.parse(saved.get('avra-draft')).bodyType,'female');chooseBody('','input');}
assert.equal(document.querySelectorAll('.measurement-row').length,7);
assert.equal($('#framing-button').disabled,true);
for(const view of ['front','side']){const input=$(`#${view}-file`);input.files=[{name:`${view}.jpg`,type:'image/jpeg',size:10000}];input.dispatchEvent(new window.Event('change'));await until(()=>$(`#${view}-preview`).hidden===false);}
assert.equal($('#photo-count').textContent,'2 / 2');assert.equal($('#framing-button').disabled,false);
$('#reference-height').value='175';await $('#analyze').onclick();
assert($('#upload-status').textContent.includes('Choose Masculine or Feminine'),'Analysis must require an explicit avatar base');
assert.equal($('#confirm').disabled,true);
assert($('#body-type').closest('.photos-panel'),'Base selection must be visible in the upload panel');
chooseBody('female');await $('#analyze').onclick();assert.equal(TestStudio.lastType,'female','Analyze must read a visible selection restored without an event');assert(!$('#upload-status').textContent.includes('Choose Masculine or Feminine'));
chooseBody('male');$('#body-type').oninput();assert.equal(TestStudio.lastType,'male');
await $('#analyze').onclick();
assert.equal(TestStudio.lastType,'male','Photo analysis must preserve the selected base');
assert.equal(TestStudio.lastTone,'#9b6949');assert.equal($('#match-photo-tone').disabled,false);assert.equal($('#pick-photo-tone').disabled,false);
$('#skin-color').onchange({target:{value:'#805333'}});assert.equal(TestStudio.lastTone,'#805333');
assert.equal($('#number-chest').value,'','Missing AI measurements must not inherit sample values');
assert.equal($('#number-shoulders').value,'42');assert.equal($('#source-chest').textContent,'Enter value');
assert.equal($('#confirm').disabled,true);assert.equal($('#export').disabled,true);assert($('#model-status').textContent.startsWith('Draft'));
$('#number-chest').value='94';$('#number-chest').dispatchEvent(new window.Event('change'));
assert.equal($('#confirm').disabled,false);assert.equal($('#export').disabled,false);$('#confirm').onclick();assert.equal($('#model-status').textContent,'Reviewed avatar');
frontChest=.2;$('#framing-button').onclick();assert.equal($('#framing-dialog').open,true);
$('#frame-top').value='2';$('#frame-top').oninput({target:$('#frame-top')});$('#frame-bottom').value='98';$('#frame-bottom').oninput({target:$('#frame-bottom')});
$('#apply-framing').onclick();await until(()=>!$('#analyze').disabled);
assert.equal($('#framing-dialog').open,false);assert.equal($('#number-shoulders').value,'39.5','Marked head/feet bounds must change scale');
assert.equal(TestStudio.lastTone,'#805333','Framing corrections must preserve a manually adjusted tone');
assert.equal($('#confirm').disabled,false);
$('#manual-button').onclick();assert.equal($('#number-shoulders').value,'');assert.equal($('#confirm').disabled,true);
$('#number-shoulders').value='42';$('#number-shoulders').dispatchEvent(new window.Event('change'));$('#save-draft').onclick();
const draft=JSON.parse(saved.get('avra-draft'));assert.equal(draft.skinTone,'#805333');assert.equal(draft.bodyType,'male');assert.equal(draft.measurements.shoulders,42);assert.equal(draft.measurements.chest,null);assert(draft.pendingFields.includes('chest'));
chooseBody('female');$('#body-type').onchange();assert.equal(TestStudio.lastType,'female');
$('#drafts-nav').onclick();assert.equal($('#number-shoulders').value,'42');assert.equal($('#number-chest').value,'');assert.equal($('#confirm').disabled,true);
assert.equal(TestStudio.lastType,'male','Draft restore must restore the selected base');
const faceFile=$('#face-file');faceFile.files=[{name:'portrait.jpg',type:'image/jpeg',size:10000}];faceFile.dispatchEvent(new window.Event('change'));await until(()=>!$('#face-preview').hidden);
assert.equal($('#match-face').disabled,false);await $('#match-face').onclick();assert.equal(TestStudio.faceApplied,true);assert($('#face-status').textContent.includes('Photo likeness applied'));$('#inspect-face').onclick();assert.equal(TestStudio.faceFocused,true);
$('#save-draft').onclick();const faceDraft=JSON.parse(saved.get('avra-draft'));assert.equal(faceDraft.faceAppearance,'photo approximation');assert.equal(faceDraft.facePhotoSaved,false);assert(!('portrait' in faceDraft));
$('#drafts-nav').onclick();assert.equal(TestStudio.faceApplied,false);assert($('#face-status').textContent.includes('face photos are not saved'));
$('#remove-face').onclick();assert.equal($('#face-preview').hidden,true);
for(const [key,value]of Object.entries({chest:94,waist:82,hips:98,arm:59,inseam:80})){$(`#number-${key}`).value=String(value);$(`#number-${key}`).dispatchEvent(new window.Event('change'));}
const garmentFile=$('#garment-front-file');garmentFile.files=[{name:'shirt.jpg',type:'image/jpeg',size:10000}];garmentFile.dispatchEvent(new window.Event('change'));await until(()=>!$('#garment-front-frame').hidden&&!$('#garment-front-file').disabled);
for(const [key,value]of Object.entries({chest:108,hem:110,shoulders:46,length:68,sleeve:24})){$(`#garment-${key}`).value=String(value);$(`#garment-${key}`).onchange();}
assert.equal($('#apply-garment').disabled,false);await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.style,'crew');assert.equal(TestStudio.lastGarment.measurements.chest,108);assert.equal(TestStudio.lastGarment.textureMode,'print');$('#garment-print-scale').value='110';$('#garment-print-scale').oninput();$('#garment-print-y').value='5';$('#garment-print-y').oninput();assert.equal(TestStudio.lastGarment,null);await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.printScale,110);assert.equal(TestStudio.lastGarment.printY,5);assert.equal($('#inspect-garment').disabled,false);$('#inspect-garment').onclick();assert.equal(TestStudio.garmentFocused,true);assert.equal($('#garment-view-status').hidden,false);
$('#save-draft').onclick();const dressedDraft=JSON.parse(saved.get('avra-draft'));assert.equal(dressedDraft.garment.measurements.length,68);assert.equal(dressedDraft.garment.imageSaved,false);assert.equal(dressedDraft.garment.printScale,110);assert.equal(dressedDraft.garment.textureMode,'print');assert(!('front' in dressedDraft.garment));
$('#garment-chest').value='60';$('#garment-chest').onchange();await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment,null);assert($('#garment-status').textContent.includes('Too small'));
$('#drafts-nav').onclick();assert.equal($('#garment-chest').value,'108');assert.equal($('#garment-print-scale').value,'110');assert.equal($('#garment-print-y').value,'5');assert($('#garment-status').textContent.includes('Clothing images are not saved'));
await delay(120);
// Reproduce a browser-restored Frock selection without a change event.
for(const o of $('#garment-category').querySelectorAll('option'))o.selected=o.value==='dress';
$('#garment-waist').value='';$('#garment-shoulders').value='100';$('#garment-length').value='120';$('#garment-sleeve').value='120';
await $('#apply-garment').onclick();
assert.equal($('#garment-waist').closest('label').hidden,false,'A visible Frock choice must reveal waist before validation');
assert.equal($('#garment-hips').closest('label').hidden,false);
assert.equal($('#garment-shoulders').closest('label').hidden,true);
assert.equal($('#garment-style').value,'shift','Frock cannot keep a restored Crew-neck shirt template');
assert.equal($('#garment-waist').getAttribute('aria-invalid'),'true');
assert($('#garment-status').textContent.includes('Waist circumference'));
assert.equal(TestStudio.lastGarment,null);
for(const o of $('#garment-category').querySelectorAll('option'))o.selected=o.value==='shirt';
$('#garment-category').oninput();assert.equal($('#garment-waist').closest('label').hidden,true,'Input-only category changes must synchronize the form');
for(const o of $('#garment-category').querySelectorAll('option'))o.selected=o.value==='dress';
window.dispatchEvent(new window.Event('pageshow'));assert.equal($('#garment-waist').closest('label').hidden,false);
for(const o of $('#garment-style').querySelectorAll('option'))o.selected=false;[...$('#garment-style').querySelectorAll('option')].find(o=>o.value==='tee-short').selected=true;
window.dispatchEvent(new window.Event('focus'));assert.equal($('#garment-sleeve').closest('label').hidden,false,'A restored sleeve template must reveal its measurement');
assert.equal(+$('#garment-sleeve').max,75);assert.equal($('#garment-sleeve').value,'120','Restored manual values must be validated, not silently replaced');
for(const o of $('#garment-category').querySelectorAll('option'))o.selected=o.value==='shirt';$('#garment-category').onchange();
for(const o of $('#garment-category').querySelectorAll('option'))o.selected=o.value==='dress';$('#garment-category').onchange();
assert.equal($('#garment-style').value,'shift');assert.equal($('#garment-texture-mode').value,'photo');assert.equal($('#garment-waist').closest('label').hidden,false);assert.equal($('#garment-sleeve').closest('label').hidden,true);assert.equal($('#garment-sleeve').disabled,true);
for(const [key,value]of Object.entries({chest:108,waist:94,hips:114,hem:170,length:105})){$(`#garment-${key}`).value=String(value);$(`#garment-${key}`).onchange();}
await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.category,'dress');assert.equal(TestStudio.lastGarment.measurements.waist,94);assert.equal(TestStudio.lastGarment.measurements.sleeve,undefined);assert.equal(TestStudio.lastGarment.textureMode,'photo');assert($('#garment-view-status').textContent.startsWith('Frock'));
$('#save-draft').onclick();const frockDraft=JSON.parse(saved.get('avra-draft'));assert.equal(frockDraft.garment.category,'dress');assert.equal(frockDraft.garment.measurements.hips,114);
$('#garment-waist').value='45';$('#garment-waist').onchange();await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment,null);assert($('#garment-status').textContent.includes('Too small'));
$('#drafts-nav').onclick();assert.equal($('#garment-category').value,'dress');assert.equal($('#garment-waist').value,'94');assert.equal($('#garment-texture-mode').value,'photo');assert.equal($('#garment-print-scale').disabled,true);
for(const style of ['sleeved-short','sleeved-three-quarter','sleeved-long']){
 for(const o of $('#garment-style').querySelectorAll('option'))o.selected=false;[...$('#garment-style').querySelectorAll('option')].find(o=>o.value===style).selected=true;$('#garment-style').onchange();
 assert.equal($('#garment-sleeve').closest('label').hidden,false);assert.equal($('#garment-sleeve').disabled,false);const sleeve=+$('#garment-sleeve').value;assert(sleeve>=8&&sleeve<=59);
 await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.style,style);assert.equal(TestStudio.lastGarment.measurements.sleeved,true);assert.equal(TestStudio.lastGarment.measurements.sleeve,sleeve);
}
$('#garment-sleeve').value='42.5';$('#garment-sleeve').onchange();await $('#apply-garment').onclick();$('#save-draft').onclick();$('#drafts-nav').onclick();assert.equal($('#garment-style').value,'sleeved-long');assert.equal($('#garment-sleeve').value,'42.5');assert.equal($('#garment-sleeve').closest('label').hidden,false);assert.equal($('#garment-sleeve').disabled,false);
for(const o of $('#garment-category').querySelectorAll('option'))o.selected=o.value==='shirt';$('#garment-category').onchange();assert.equal($('#garment-style').value,'crew');assert.equal($('#garment-waist').closest('label').hidden,true);assert.equal($('#garment-sleeve').closest('label').hidden,false);
for(const o of $('#garment-category').querySelectorAll('option'))o.selected=o.value==='dress';$('#garment-category').onchange();
for(const [key,value]of Object.entries({chest:108,waist:94,hips:114,hem:170,length:105})){$(`#garment-${key}`).value=String(value);$(`#garment-${key}`).onchange();}
const choose=(id,value)=>{const options=[...$(id).querySelectorAll('option')];for(const o of options)o.selected=false;options.find(o=>o.value===value).selected=true;};
choose('#garment-front-source','model');$('#garment-front-source').onchange();assert.equal($('#garment-texture-mode').value,'artwork');assert.equal($('#art-front-editor').hidden,false);assert.equal($('#garment-front-crop').hidden,true);await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment,null);assert($('#garment-status').textContent.includes('optional correction'));
assert.equal($('#art-front-0-x'),null,'Percentage controls should be removed');assert.equal($('#art-front-corner'),null,'Sequential corner dropdown should be removed');
const stage=$('#art-selection-stage');stage.getBoundingClientRect=()=>({left:100,top:50,width:400,height:600});const pointer=(type,x,y)=>{const e=new window.Event(type,{bubbles:true,cancelable:true});Object.assign(e,{pointerId:1,pointerType:'mouse',button:0,isPrimary:true,clientX:x,clientY:y});stage.dispatchEvent(e);};
const confirmView=view=>{$('#art-'+view+'-select').onclick();assert.equal($('#art-selection-dialog').open,true);$('#art-selection-use').onclick();assert.equal($('#art-selection-dialog').open,false);};
$('#art-front-select').onclick();$('#art-tool-draw').onclick();pointer('pointerdown',260,230);pointer('pointermove',380,440);pointer('pointerup',380,440);assert($('#art-selection-size').textContent.includes('180 × 350'));$('#art-selection-use').onclick();assert($('#art-front-status').textContent.includes('confirmed'));$('#art-width').value='16';$('#art-width').onchange();await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.textureMode,'artwork');assert.equal(TestStudio.lastGarment.artwork.front.confirmed,true);assert.equal(TestStudio.lastGarment.artPlacement.width,16);assert.equal(TestStudio.lastGarment.artwork.front.quad[0][0],.4);assert.equal(TestStudio.lastGarment.artColor.length,3);
const priorQuad=JSON.stringify(TestStudio.lastGarment.artwork.front.quad);$('#art-front-select').onclick();$('#art-tool-draw').onclick();pointer('pointerdown',200,170);pointer('pointermove',320,380);pointer('pointerup',320,380);$('#art-selection-cancel').onclick();assert.equal(JSON.stringify(TestStudio.lastGarment.artwork.front.quad),priorQuad,'Cancelling must preserve the applied design');
$('#art-front-select').onclick();pointer('pointerdown',260,230);pointer('pointermove',252,224);pointer('pointerup',252,224);$('#art-selection-use').onclick();assert.equal(TestStudio.lastGarment,null,'Using a changed selection removes stale clothing until re-applied');await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.front.quad[0][0],.38,'Drag a corner directly');
$('#save-draft').onclick();const artDraft=JSON.parse(saved.get('avra-draft'));assert.equal(artDraft.garment.textureMode,'artwork');assert.equal(artDraft.garment.artPlacement.width,16);assert(!('canvas' in artDraft.garment.artwork.front));
await $('#art-front-suggest').onclick();await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment,null);assert($('#garment-status').textContent.includes('optional correction'));$('#drafts-nav').onclick();await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment,null,'Restoring a draft must not confirm a previous image selection');
confirmView('front');const artBackFile=$('#garment-back-file');artBackFile.files=[{name:'back-design.jpg',type:'image/jpeg',size:10000}];artBackFile.dispatchEvent(new window.Event('change'));await until(()=>!$('#garment-back-frame').hidden&&!$('#garment-back-file').disabled);await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment,null);assert($('#garment-status').textContent.includes('optional correction'));confirmView('back');await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.back.confirmed,true);assert.equal(TestStudio.lastGarment.artwork.front.confirmed,true);
$('#button-link-print').checked=true;$('#button-raised').checked=true;$('#art-front-buttons-select').onclick();assert($('#art-selection-heading').textContent.includes('buttons strip'));$('#art-tool-draw').onclick();pointer('pointerdown',288,200);pointer('pointermove',312,458);pointer('pointerup',312,458);$('#art-selection-use').onclick();assert.equal($('#art-front-buttons-preview').hidden,false);assert.equal($('#button-detail-controls').hidden,false);await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.front.buttons.confirmed,true);assert.equal(TestStudio.lastGarment.buttonLayout.linkPrint,true);assert.equal(TestStudio.lastGarment.buttonLayout.raised,true);assert.equal($('#art-width').disabled,true,'Linked print placement follows the button-strip photo scale');const printBeforeButtons=JSON.stringify(TestStudio.lastGarment.artwork.front.quad);confirmView('front');await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.front.buttons.confirmed,true,'Editing the print preserves the confirmed button strip');assert.equal(JSON.stringify(TestStudio.lastGarment.artwork.front.quad),printBeforeButtons);
$('#save-draft').onclick();const buttonDraft=JSON.parse(saved.get('avra-draft'));assert(buttonDraft.garment.artwork.front.buttons.quad);assert.equal(buttonDraft.garment.buttonLayout.height,60);assert(!('pixels' in buttonDraft.garment.artwork.front.buttons));$('#art-front-buttons-remove').onclick();await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.front.buttons,undefined);assert.equal($('#art-width').disabled,false);$('#drafts-nav').onclick();assert.equal($('#art-front-buttons-preview').hidden,true,'Restoring a draft requires reselecting image details');
garmentAutoResult=JSON.parse(await fs.readFile('qa-output/auto-blue.json','utf8'));
const autoFile=$('#garment-front-file');autoFile.files=[{name:'auto-blue.jpg',type:'image/jpeg',size:10000}];autoFile.dispatchEvent(new window.Event('change'));await until(()=>!autoFile.disabled);
// The back's previous draft confirmation is intentionally cleared. Remove it for this independent auto-upload check.
$('#garment-back-remove').onclick();await $('#apply-garment').onclick();assert(TestStudio.lastGarment,'Automatic detection must apply without opening the crop dialog');assert.equal(TestStudio.lastGarment.artwork.front.automatic,true);assert.equal(TestStudio.lastGarment.artwork.front.buttons.detectedCount,8);assert.equal(TestStudio.lastGarment.artwork.front.buttons.points.length,8);assert(TestStudio.lastGarment.artwork.front.buttonLayout.height>0);assert($('#auto-front-status').textContent.includes('8 buttons'));assert.equal($('#art-selection-dialog').open,false);const autoHeight=TestStudio.lastGarment.artwork.front.buttonLayout.height;$('#garment-length').value='110';$('#garment-length').onchange();await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.front.buttonLayout.height,autoHeight,'Changing only dress length must not enlarge a calibrated print/button row');
await $('#auto-front-detect').onclick();await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.front.buttons.detectedCount,8);choose('#garment-category','shirt');$('#garment-category').onchange();choose('#garment-category','dress');$('#garment-category').onchange();assert.equal($('#garment-style').value,'sleeved-three-quarter','A frock selected after upload keeps the automatically detected sleeves');await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.front.buttons.detectedCount,8);
garmentAutoResult=JSON.parse(await fs.readFile('qa-output/red-detected-front.json','utf8'));autoFile.files=[{name:'red-front.jpg',type:'image/jpeg',size:10000}];autoFile.dispatchEvent(new window.Event('change'));await until(()=>!autoFile.disabled);assert.equal($('#garment-style').value,'tee-short','A printed short-sleeve frock without buttons must not get a polo collar');assert.equal($('#garment-photo-length').hidden,false);assert.equal($('#garment-length').value,'110','A photo estimate must not silently overwrite the entered length');$('#use-photo-length').onclick();assert(+$('#garment-length').value<110);await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.front.isolate,true);assert.equal(TestStudio.lastGarment.artwork.front.buttons,undefined);const calibrated=TestStudio.lastGarment.artwork.front.placement.width;$('#garment-length').value='115';$('#garment-length').onchange();await $('#apply-garment').onclick();assert.equal(TestStudio.lastGarment.artwork.front.placement.width,calibrated);
analysisFault=new Error('Aborted(). Build with -sASSERTIONS for more info.');await $('#analyze').onclick();assert(!$('#upload-status').textContent.includes('ASSERTIONS'));assert($('#upload-status').textContent.includes('reset'));assert.equal($('#analyze').disabled,false);assert.equal($('#front-file').disabled,false);analysisFault=null;await $('#analyze').onclick();assert(!$('#upload-status').textContent.includes('reset'),'A later analysis can complete after the runtime error');
analysisSafe=true;await $('#analyze').onclick();for(const id of ['chest','waist','hips'])assert.equal($('#number-'+id).value,'','Safe mode must not replace missing circumferences with sample values');assert.equal($('#confirm').disabled,true);assert.equal($('#analyze').disabled,false);analysisSafe=false;
chooseBody('male');window.dispatchEvent(new window.Event('pageshow'));assert.equal(TestStudio.lastType,'male','Restored browser form value must sync on pageshow');chooseBody('female');window.dispatchEvent(new window.Event('focus'));assert.equal(TestStudio.lastType,'female');chooseBody('');await $('#analyze').onclick();assert($('#upload-status').textContent.includes('Choose Masculine or Feminine'),'An empty selector must still require a choice');chooseBody('female','input');assert(!$('#upload-status').textContent.includes('Choose Masculine or Feminine'),'A valid input selection clears its stale validation warning');
const noBase=JSON.parse(saved.get('avra-draft'));noBase.bodyType=null;saved.set('avra-draft',JSON.stringify(noBase));$('#drafts-nav').onclick();assert.equal($('#body-type').value,'','A draft without a base must select the placeholder, not leave Feminine visible');assert.equal($('#confirm').disabled,true);chooseBody('female');$('#save-draft').onclick();assert.equal(JSON.parse(saved.get('avra-draft')).bodyType,'female','Saving must use the visible choice even without change');
console.log('PASS: app startup, photo inputs, partial results, missing-value guards, framing corrections and partial draft restore.');
