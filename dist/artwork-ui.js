import {detectArtwork,rectifyArtwork,artworkFabricColor} from './artwork.js?v=preview23';
import {installVisualSelection} from './artwork-selector-ui.js?v=preview23';
import {detectButtons} from './garment-details.js?v=preview23';
import {detectGarmentDetails,automaticPlacement} from './garment-auto.js?v=preview23';
export function installArtwork({photos,getBody,resetFit,analyzeGarment,setBusy,onAutomatic=()=>{}}){
 const $=s=>document.querySelector(s),mode=()=>$('#garment-texture-mode').value,editors={};let colorManual=false;
 const select=(el,value)=>{const options=[...el.querySelectorAll('option')];for(const o of options)o.selected=false;const target=options.find(o=>o.value===String(value));if(target)target.selected=true;};
 const hex=color=>'#'+color.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
 function show(){
  if(['front','back'].some(v=>photos[v]&&$(`#garment-${v}-source`).value==='model'))select($('#garment-texture-mode'),'artwork');
  const active=mode()==='artwork',autoReady=Object.keys(photos).length>0&&Object.keys(photos).every(v=>editors[v]?.automatic);$('#art-placement').hidden=!active||autoReady;
  for(const view of ['front','back']){const present=!!photos[view];$(`#auto-${view}-panel`).hidden=!present;$(`#art-${view}-editor`).hidden=!active||!present;$(`#art-${view}-overlay`).hidden=!active||!present||!!editors[view]?.empty;$(`#art-${view}-buttons-panel`).hidden=!active||!present;$(`#garment-${view}-box`).hidden=active;$(`#garment-${view}-crop`).hidden=active||!present;if(active&&present){if(!editors[view])init(view);$(`#art-${view}-editor`).open=!editors[view]?.automatic;}}
  $('#button-detail-controls').hidden=!active||!Object.values(editors).some(e=>e.buttons);
 }
 function init(view){const p=photos[view],guess=detectArtwork(p.pixels),quad=guess.quad||[[.35,.3],[.65,.3],[.65,.6],[.35,.6]];editors[view]={quad,confirmed:false};draw(view);}
 function draw(view){
  const e=editors[view];if(!e)return;drawButtons(view);const auto=!!e.automatic;
  for(let i=0;i<4;i++){$(`#art-${view}-dot-${i}`).setAttribute('cx',e.quad[i][0]*100);$(`#art-${view}-dot-${i}`).setAttribute('cy',e.quad[i][1]*100);}$(`#art-${view}-polygon`).setAttribute('points',e.quad.map(p=>p.map(v=>v*100).join(',')).join(' '));
  const c=$(`#art-${view}-preview`);c.hidden=!!e.empty;$(`#art-${view}-overlay`).hidden=!!e.empty;
  if(e.empty){$(`#art-${view}-status`).textContent='No separate print detected. Plain fabric is ready; correction is optional.';return;}
  try{const r=rectifyArtwork(photos[view].pixels,e.quad,360);c.width=r.width;c.height=r.height;const ctx=c.getContext('2d'),image=ctx.createImageData(r.width,r.height);image.data.set(r.data);ctx.putImageData(image,0,0);$(`#art-${view}-status`).textContent=auto?'Print / embroidery detected automatically. Ready to apply; adjust only if needed.':e.confirmed?'Design confirmed. Only this panel will be printed.':'Optional correction: select the design with the mouse, then use it.';}catch(error){$(`#art-${view}-status`).textContent=error.message;}
 }
 function drawButtons(view){
  const row=editors[view]?.buttons,canvas=$(`#art-${view}-buttons-preview`);canvas.hidden=!row;$(`#art-${view}-buttons-remove`).disabled=!row||getBody().busy;$('#button-detail-controls').hidden=!Object.values(editors).some(e=>e.buttons);
  if(!row){$(`#art-${view}-buttons-status`).textContent='No button row detected. Correction is optional.';return;}
  const r=rectifyArtwork(photos[view].pixels,row.quad,600),ctx=canvas.getContext('2d');canvas.width=r.width;canvas.height=r.height;const pixels=ctx.createImageData(r.width,r.height);pixels.data.set(r.data);ctx.putImageData(pixels,0,0);const count=row.detectedCount??detectButtons(r).length;
  $(`#art-${view}-buttons-status`).textContent=row.automatic?`${count} buttons detected automatically. Source details and raised buttons are ready.`:`Button strip confirmed. ${count?count+' raised button candidates found.':'Original strip kept; raised buttons could not be detected.'}`;
 }
 async function automatic(view){
  const photo=photos[view];if(!photo)return;
  const status=$(`#auto-${view}-status`);status.textContent='Finding the garment, print and buttons with on-device AI…';
  let result,warning='';
  try{result=await analyzeGarment(photo.canvas);}catch(error){
   // A failed AI runtime must not invent a garment area or block manual controls.
   warning='AI could not locate this photo. ';const guess=detectArtwork(photo.pixels);if(error.kind==='photo'||error.name==='PhotoInputError')result={status:'uncertain',message:error.message,buttons:null,print:null};else if(!guess.worn&&photo.analysis.detected)result=detectGarmentDetails(photo.pixels,{crop:photo.analysis.crop});else result={status:'uncertain',message:'Try a clear garment-only photo, or use optional correction.',buttons:null,print:null};
  }
  if(photos[view]!==photo)return;
  photo.automatic=result;const previous=editors[view]?.quad||[[.35,.3],[.65,.3],[.65,.6],[.35,.6]];
  if(result.status==='uncertain'){
   editors[view]={quad:previous,confirmed:false};status.textContent=warning+result.message;show();draw(view);return;
  }
  editors[view]={quad:result.print?.quad||previous,confirmed:true,empty:!result.print,automatic:result,...(result.buttons?{buttons:{quad:result.buttons.quad,confirmed:true,detectedCount:result.buttons.count,points:result.buttons.points,automatic:true}}:{})};
  select($(`#garment-${view}-source`),result.worn?'model':'flat');
  if(result.worn||result.status==='detected')select($('#garment-texture-mode'),'artwork');
  if(view==='front'&&!colorManual&&result.color)$('#art-color').value=hex(result.color);
  status.textContent=warning+result.message+' Ready to apply. No manual crop is required.';
  $('#garment-texture-note').textContent='Automatic details use the original photo pixels. Print scale uses the measured garment chest where available; length sets the dress hem. Optional correction remains available.';
  onAutomatic(view,result);show();draw(view);
 }
 const selector=installVisualSelection({photos,getBody,onUse(view,quad,kind){
  const e=editors[view];delete e.automatic;
  if(kind==='buttons'){let detectedCount;try{const c=photos[view].canvas,p=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height);detectedCount=detectButtons(rectifyArtwork(p,quad)).length;}catch{}e.buttons={quad,confirmed:true,detectedCount};if(view==='front'&&!colorManual)$('#art-color').value=hex(artworkFabricColor(photos[view].pixels,quad));}
  else{e.quad=quad;e.confirmed=true;e.empty=false;}
  $(`#auto-${view}-status`).textContent='Optional correction applied. Detect automatically to reset it.';resetFit('Detail correction saved. Apply the garment again.');show();draw(view);
 }});
 for(const view of ['front','back']){
  $(`#garment-${view}-source`).onchange=()=>{if($(`#garment-${view}-source`).value==='model')select($('#garment-texture-mode'),'artwork');show();resetFit('Photo type changed. Detected details are ready, or use optional correction.');};
  const open=()=>{if(mode()!=='artwork'||getBody().busy||!editors[view])return;selector.open(view,editors[view].quad);};
  $(`#garment-${view}-frame`).addEventListener('click',open);$(`#art-${view}-select`).onclick=open;
  $(`#art-${view}-buttons-select`).onclick=()=>{if(getBody().busy||!photos[view]||!editors[view])return;selector.open(view,editors[view].buttons?.quad||[[.48,.25],[.55,.25],[.55,.68],[.48,.68]],'buttons');};
  $(`#art-${view}-buttons-remove`).onclick=()=>{if(getBody().busy)return;delete editors[view].buttons;if(editors[view].automatic)editors[view].automatic={...editors[view].automatic,buttons:null};draw(view);resetFit('Buttons removed. Reapply the garment.');};
  $(`#art-${view}-suggest`).onclick=async()=>{if(getBody().busy||!photos[view])return;setBusy(true);try{await automatic(view);resetFit('Automatic detection finished. Apply the garment to see its details.');}finally{setBusy(false);}};
  $(`#auto-${view}-detect`).onclick=$(`#art-${view}-suggest`).onclick;
 }
 for(const key of ['width','height','top','color'])$('#art-'+key).onchange=()=>{if(key==='color')colorManual=true;else for(const e of Object.values(editors))delete e.automatic;resetFit('Print settings changed. Apply the garment again.');};
 for(const key of ['height','top','width','offset','link-print','raised'])$('#button-'+key).onchange=()=>{for(const e of Object.values(editors))delete e.automatic;resetFit('Button details changed. Apply the garment again.');};
 return {
  show,
  sync(busy){for(const v of ['front','back']){for(const action of ['suggest','select'])$(`#art-${v}-${action}`).disabled=busy||!photos[v];$(`#auto-${v}-detect`).disabled=busy||!photos[v];$(`#art-${v}-buttons-select`).disabled=busy||!photos[v];$(`#art-${v}-buttons-remove`).disabled=busy||!editors[v]?.buttons;}const linked=!!editors.front?.buttons&&$('#button-link-print').checked;for(const k of ['width','height','top'])$('#art-'+k).disabled=busy||linked||!!editors.front?.automatic;},
  async upload(view){if(view==='front')colorManual=false;selector.remove(view);delete editors[view];if(detectArtwork(photos[view].pixels).worn){select($(`#garment-${view}-source`),'model');select($('#garment-texture-mode'),'artwork');}show();await automatic(view);},
  remove(view){selector.remove(view);delete editors[view];show();},
  config(){
   const sources=Object.fromEntries(['front','back'].map(v=>[v,$(`#garment-${v}-source`).value]));
   if(mode()!=='artwork'&&Object.entries(sources).some(([v,s])=>photos[v]&&s==='model'))throw new Error('Use Automatic photo details for a model photo, or upload the garment alone.');
   if(mode()!=='artwork')return {photoSources:sources};
   for(const v of ['front','back'])if(photos[v]&&!editors[v]?.confirmed)throw new Error(`Automatic ${v} detection was uncertain. Try a clearer garment photo, or use optional correction.`);
   const length=+$('#garment-length').value;
   return {photoSources:sources,buttonLayout:{...Object.fromEntries(['width','height','top','offset'].map(k=>[k,+$('#button-'+k).value])),linkPrint:$('#button-link-print').checked,raised:$('#button-raised').checked},artwork:Object.fromEntries(['front','back'].filter(v=>photos[v]).map(v=>{
    const e=editors[v],layout=e.automatic?automaticPlacement(e.automatic,length,{chest:+$('#garment-chest').value}):null;
    return [v,{quad:e.quad,confirmed:true,empty:!!e.empty,automatic:!!e.automatic,...(e.automatic?.print?.isolate?{isolate:true,fabricColor:e.automatic.color}:{}),...(layout?.print?{placement:layout.print}:{}),...(layout?.row?{buttonLayout:layout.row}:{}),...(e.buttons?{buttons:e.buttons}:{})}];
   })),artPlacement:Object.fromEntries(['width','height','top'].map(k=>[k,+$('#art-'+k).value])),artColor:$('#art-color').value.match(/\w\w/g).map(x=>parseInt(x,16))};
  },
  restore(saved){if(saved?.buttonLayout){for(const k of ['width','height','top','offset'])if(Number.isFinite(saved.buttonLayout[k]))$('#button-'+k).value=saved.buttonLayout[k];$('#button-link-print').checked=!!saved.buttonLayout.linkPrint;$('#button-raised').checked=!!saved.buttonLayout.raised;}for(const key of ['width','height','top'])if(Number.isFinite(saved?.artPlacement?.[key]))$('#art-'+key).value=saved.artPlacement[key];if(saved?.artColor)$('#art-color').value=hex(saved.artColor);for(const v of ['front','back'])if(editors[v]){editors[v].confirmed=false;delete editors[v].buttons;delete editors[v].automatic;draw(v);$(`#auto-${v}-status`).textContent='Draft metadata only. Upload the garment photo again for automatic detection.';}show();}
 };
}
