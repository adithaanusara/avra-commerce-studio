import test from 'node:test';
import assert from 'node:assert/strict';
import { PhotoAnalysis } from './dist/analysis-client.js';
import { measurePose, scaleMeasurements, adjustPhotoFrame, measureLandmarks, PhotoInputError } from './dist/pose-measurements.js';
import { readPoseMask, MaskReadbackError } from './dist/pose-mask.js';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

test('warmup is shared; unchanged photos and new heights reuse inference',async()=>{
 let loads=0,calls=0,active=0,maximum=0;
 const ratios={chest:.54,waist:.45,hips:.55,shoulders:.24,arm:.34,inseam:.46,armVisible:true};
 const client=new PhotoAnalysis({backend:async()=>{loads++;return {kind:'worker',async analyze(){calls++;active++;maximum=Math.max(active,maximum);await new Promise(r=>setTimeout(r,5));active--;return ratios;},close(){}};}});
 await Promise.all([client.warmup(),client.warmup()]);assert.equal(loads,1);
 const front={},side={};const [a,b]=await Promise.all([client.analyze(front,'front'),client.analyze(side,'side')]);assert.equal(maximum,1,'Model calls must be serialized');assert.equal(calls,2);
 assert.equal(await client.analyze(front,'front'),a);assert.equal(await client.analyze(side,'side'),b);assert.equal(calls,2);
 assert.equal(scaleMeasurements(a,175).shoulders,42);assert.equal(scaleMeasurements(a,200).shoulders,48);assert.equal(scaleMeasurements(a,175).armVisible,true);assert.equal(calls,2);
 await client.analyze({},'front');assert.equal(calls,3,'A replaced photo needs a fresh inference');
});

test('invalid photos do not trigger runtime fallback and can be retried',async()=>{
 let calls=0,fallbacks=0;const image={};
 const client=new PhotoAnalysis({backend:async()=>({kind:'worker',analyze:async()=>{calls++;const e=new Error('No person');e.kind='photo';throw e;},close(){}}),fallback:async()=>{fallbacks++;}});
 await assert.rejects(client.analyze(image,'front'),/No person/);await assert.rejects(client.analyze(image,'front'),/No person/);assert.equal(calls,2);assert.equal(fallbacks,0);
});

test('worker runtime failure falls back once and reuses the compatible model',async()=>{
 let closed=0,fallbacks=0,calls=0;
 const client=new PhotoAnalysis({backend:async()=>({kind:'worker',analyze:async()=>{throw new Error('WebGL unavailable');},close(){closed++;}}),fallback:async()=>{fallbacks++;return {kind:'main',analyze:async()=>{calls++;return {shoulders:.24};},close(){}};}});
 await client.analyze({},'front');await client.analyze({},'side');assert.equal(closed,1);assert.equal(fallbacks,1);assert.equal(calls,2);
});

test('failed warmup can retry without leaving the session stuck',async()=>{
 let loads=0;const client=new PhotoAnalysis({backend:async()=>{if(++loads===1)throw new Error('Connection lost');return {kind:'main',analyze:async()=>({}),close(){}};}});
 await assert.rejects(client.warmup(),/Connection lost/);await client.warmup();assert.equal(loads,2);
});

test('browser worker adapter forwards progress, transfers a bitmap and closes cleanly',async()=>{
 const original={Worker:globalThis.Worker,OffscreenCanvas:globalThis.OffscreenCanvas,createImageBitmap:globalThis.createImageBitmap};
 let terminated=0,transferred=0;const stages=[];
 globalThis.OffscreenCanvas=class{};globalThis.createImageBitmap=async()=>({close(){}});
 globalThis.Worker=class{
  constructor(url){assert(url.pathname.endsWith('/analysis-worker.js'));}
  postMessage(payload,transfer){queueMicrotask(()=>{if(payload.type==='init'){this.onmessage({data:{type:'progress',message:'AI ready'}});this.onmessage({data:{id:payload.id,result:null}});}else{assert.equal(transfer[0],payload.image);transferred++;this.onmessage({data:{id:payload.id,result:{shoulders:.24}}});}});}
  terminate(){terminated++;}
 };
 try{const client=new PhotoAnalysis({progress:s=>stages.push(s)});await client.warmup();const result=await client.analyze({},'front');assert.equal(result.shoulders,.24);assert.equal(transferred,1);assert.deepEqual(stages,['AI ready']);client.close();assert.equal(terminated,1);}
 finally{for(const [key,value]of Object.entries(original)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});

function pose(){
 const w=120,h=240,mask=new Float32Array(w*h);for(let y=20;y<220;y++)for(let x=45;x<75;x++)mask[y*w+x]=1;
 const p=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}));
 for(const [i,x,y]of [[11,.4,.3],[12,.6,.3],[13,.35,.45],[14,.65,.45],[15,.3,.6],[16,.7,.6],[23,.43,.56],[24,.57,.56],[27,.45,.9],[28,.55,.9]])p[i]={x,y,visibility:1};
 return {landmarks:[p],segmentationMasks:[{width:w,height:h,getAsFloat32Array:()=>mask}],mask};
}
test('silhouette ratios preserve scale and do not copy or retain image data',()=>{
 const input=pose(),result=measurePose(input,'front');assert(Math.abs(result.chest-31/199)<1e-12);assert(Math.abs(result.shoulders-(24/199+.025))<1e-12);
 assert.equal(result.armVisible,true);assert.equal(result.skinTone,null);assert.deepEqual(Object.keys(result).sort(),['arm','armVisible','chest','hips','inseam','quality','shoulders','skinTone','waist']);
 assert(Math.abs(scaleMeasurements(result,180).chest/scaleMeasurements(result,150).chest-1.2)<1e-12);
});
test('no person and multiple people fail; edge contact requests review instead of rejecting',()=>{
 assert.throws(()=>measurePose({landmarks:[]},'front'),PhotoInputError);
 const multiple=pose();multiple.landmarks.push(multiple.landmarks[0]);assert.throws(()=>measurePose(multiple,'front'),/only one person/);
 const cropped=pose();for(let y=0;y<20;y++)for(let x=45;x<75;x++)cropped.mask[y*120+x]=1;assert(measurePose(cropped,'side').quality.messages.some(m=>m.includes('photo edge')));
});

test('isolated edge pixels and detached background patches do not reject a full body',()=>{
 const clean=measurePose(pose(),'front'),noisy=pose();noisy.mask[120*100]=1;
 for(let y=0;y<30;y++)for(let x=0;x<15;x++)noisy.mask[y*120+x]=1;
 assert.deepEqual(measurePose(noisy,'front'),clean);
});
test('a thin segmentation strand at the edge is not a cropped body',()=>{
 const input=pose();for(let x=0;x<46;x++)input.mask[100*120+x]=1;
 assert.doesNotThrow(()=>measurePose(input,'front'));
});
test('edge contact and a small outline receive review advice rather than blanket rejection',()=>{
 const cropped=pose();for(let y=72;y<132;y++)for(let x=0;x<46;x++)cropped.mask[y*120+x]=1;
 assert(measurePose(cropped,'front').quality.messages.some(m=>m.includes('photo edge')));
 const tiny=pose();tiny.mask.fill(0);for(let y=95;y<140;y++)for(let x=50;x<70;x++)tiny.mask[y*120+x]=1;
 for(const p of tiny.landmarks[0])p.y=(95+p.y*44)/240;
 assert(measurePose(tiny,'front').quality.messages.some(m=>m.includes('outline is small')));
});

test('manual head and feet lines adjust scale without changing landmark offsets',()=>{
 const base=measurePose(pose(),'front'),frame={top:.05,bottom:.95},adjusted=adjustPhotoFrame(base,frame);
 const factor=(base.quality.frame.bottom-base.quality.frame.top)/.9;
 assert(Math.abs(adjusted.chest-base.chest*factor)<1e-12);
 assert(Math.abs(adjusted.shoulders-((base.shoulders-.025)*factor+.025))<1e-12);
 assert.equal(adjusted.quality.manualFrame,true);assert.deepEqual(adjusted.quality.frame,frame);
 assert.notEqual(base.quality.frame,frame,'Original cached result must remain unchanged');
 for(const invalid of [{top:.9,bottom:1},{top:-.1,bottom:.8},{top:0,bottom:1.1},{top:NaN,bottom:.9}])assert.throws(()=>adjustPhotoFrame(base,invalid),PhotoInputError);
});
test('unclear masks and non-finite landmarks still fail instead of producing measurements',()=>{
 const empty=pose();empty.mask.fill(0);assert.throws(()=>measurePose(empty,'front'),error=>error.name==='MaskReadbackError'&&error.kind==='runtime');
 const invalid=pose();invalid.landmarks[0][11].x=NaN;assert.throws(()=>measurePose(invalid,'front'),/landmarks could not be read/);
});
test('an unreadable circumference stays missing without discarding usable landmarks',()=>{
 const input=pose();input.landmarks[0][11].x=.1;input.landmarks[0][12].x=.2;
 const result=measurePose(input,'front');assert.equal(result.chest,null);assert(Number.isFinite(result.arm));assert(result.quality.messages.some(s=>s.includes('chest outline is unclear')));
 assert.equal(adjustPhotoFrame(result,{top:.05,bottom:.95}).chest,null);
});
test('joined upper arms do not inflate the chest when a nearby torso row separates',()=>{
 const input=pose();for(let y=85;y<94;y++)for(let x=20;x<100;x++)input.mask[y*120+x]=1;
 const result=measurePose(input,'front');assert(Math.abs(result.chest-31/199)<1e-12);assert(result.quality.messages.some(s=>s.includes('arms overlap')));
});

test('empty GPU red-channel readback is recovered through RGBA and GL state is restored',()=>{
 const input=pose(),restored=[],readBinding={},drawBinding={};let deleted=0;
 const gl={READ_FRAMEBUFFER_BINDING:1,DRAW_FRAMEBUFFER_BINDING:2,READ_FRAMEBUFFER:3,DRAW_FRAMEBUFFER:4,FRAMEBUFFER:5,COLOR_ATTACHMENT0:6,TEXTURE_2D:7,FRAMEBUFFER_COMPLETE:8,NO_ERROR:0,RGBA:9,FLOAT:10,
  getParameter:key=>key===1?readBinding:drawBinding,createFramebuffer:()=>({}),bindFramebuffer:(kind,value)=>restored.push([kind,value]),framebufferTexture2D(){},checkFramebufferStatus:()=>8,getError:()=>0,
  readPixels(x,y,w,h,format,type,out){assert.equal(format,9);for(let i=0;i<input.mask.length;i++)out[i*4]=input.mask[i];},deleteFramebuffer(){deleted++;}
 };
 const mask={width:120,height:240,getAsFloat32Array:()=>new Float32Array(120*240),hasWebGLTexture:()=>true,getAsWebGLTexture:()=>({}),canvas:{getContext:()=>gl}};
 assert.deepEqual(readPoseMask(mask),input.mask);assert.equal(deleted,1);assert.deepEqual(restored.slice(-2),[[3,readBinding],[4,drawBinding]]);
 assert.doesNotThrow(()=>measurePose({...input,segmentationMasks:[mask]},'front'));
});
test('unusable mask buffers are runtime failures, not photo-framing failures',()=>{
 for(const values of [new Float32Array(4),new Float32Array(120*240),new Float32Array(120*240).fill(NaN)]){
  assert.throws(()=>readPoseMask({width:120,height:240,getAsFloat32Array:()=>values}),MaskReadbackError);
 }
});

test('parallel cached downloads, CPU default, GPU-init fallback and empty-mask CPU retry',{timeout:3000},async()=>{
 const storage=new Map(),network=[],delegates=[];let release,failGPU=true,callbackFault=false,detectCount=0,callbackEscapes=0,colorAvailable=false;const inferenceSizes=[];
 const bothStarted=new Promise(resolve=>release=resolve);
 const cache={async match(url){return storage.get(url)?.clone();},async put(url,response){storage.set(url,new Response(await response.arrayBuffer()));}};
 const context=vm.createContext({URL,Blob,Uint8Array,AbortController,setTimeout,clearTimeout,Date,Error,OffscreenCanvas:class{getContext(){return {drawImage(){},getImageData(x,y,w,h){if(!colorAvailable)throw new Error('Optional colour read unavailable');const data=new Uint8ClampedArray(w*h*4);for(let i=0;i<data.length;i+=4)data.set([10,50,120,255],i);return {width:w,height:h,data};}};}},caches:{open:async()=>cache},fetch:async url=>{
  network.push(url);if(network.length===2)release();await bothStarted;
  return new Response(new Uint8Array([0,1,2,3]),{status:200});
 }});
 const modules=new Map();
 const mockVision=new vm.SyntheticModule(['FilesetResolver','PoseLandmarker'],function(){
  this.setExport('FilesetResolver',{forVisionTasks:async root=>({wasmLoaderPath:`${root}/vision_wasm_internal.js`,wasmBinaryPath:`${root}/vision_wasm_internal.wasm`})});
  this.setExport('PoseLandmarker',{createFromOptions:async(files,options)=>{const delegate=options.baseOptions.delegate;delegates.push(delegate);assert(files.wasmBinaryPath.startsWith('blob:'));assert.equal(options.baseOptions.modelAssetBuffer.byteLength,4);if(delegate==='GPU'&&failGPU)throw new Error('GPU unavailable');return {detect(image,callback){detectCount++;inferenceSizes.push([image.width,image.height]);const input=pose();if(callbackFault)input.landmarks=[];if(delegate==='GPU')input.mask.fill(0);try{callback(input);}catch(error){callbackEscapes++;throw new Error('Aborted(). Build with -sASSERTIONS for more info.');}},close(){}};}});
 },{context});
 await mockVision.link(()=>{});await mockVision.evaluate();
 async function load(file){
  file=path.resolve(file.split('?')[0]);if(modules.has(file))return modules.get(file);
  const m=new vm.SourceTextModule(readFileSync(file,'utf8'),{context,identifier:file,initializeImportMeta(meta){meta.url=pathToFileURL(file).href;},importModuleDynamically:async spec=>{assert.equal(spec,'./vendor/vision_bundle.mjs');return mockVision;}});modules.set(file,m);await m.link((name,parent)=>load(path.resolve(path.dirname(parent.identifier),name)));return m;
 }
 const module=await load('dist/pose-engine.js');await module.evaluate();const stages=[];
 const first=await module.namespace.createPoseEngine(s=>stages.push(s));first.close();
 assert.equal(network.length,2);assert.deepEqual(delegates,['CPU']);assert(stages.some(s=>s.includes('MB ready')));
 // Allow asynchronous Cache.put response bodies to finish, then simulate reopening.
 for(let i=0;i<30&&storage.size<2;i++)await new Promise(r=>setTimeout(r,5));assert.equal(storage.size,2);
 const second=await module.namespace.createPoseEngine(()=>{},{delegate:'GPU'});second.close();assert.deepEqual(delegates,['CPU','GPU','CPU']);assert.equal(network.length,2,'Cached AI assets must not download again');
 failGPU=false;const retryStages=[];const third=await module.namespace.createPoseEngine(s=>retryStages.push(s),{delegate:'GPU'});const measured=await third.analyze({width:512,height:512},'front');third.close();
 assert(measured.chest>0);assert(retryStages.some(s=>s.includes('Retrying the outline')));assert.deepEqual(delegates,['CPU','GPU','CPU','GPU','CPU']);assert.equal(network.length,2);
 const fourth=await module.namespace.createPoseEngine(()=>{},{maxImageSize:512});callbackFault=true;await assert.rejects(fourth.analyze({width:1365,height:2048},'front'),error=>error.name==='PhotoInputError');assert.equal(callbackEscapes,0,'Photo validation must not escape into the MediaPipe callback');assert.deepEqual(inferenceSizes.at(-1),[341,512]);callbackFault=false;assert((await fourth.analyze({width:1000,height:1600},'front')).shoulders>0,'The healthy task must still work after a photo error');fourth.close();const fifth=await module.namespace.createPoseEngine(()=>{},{maxImageSize:512,landmarksOnly:true});const partial=await fifth.analyze({width:512,height:512},'front');assert.equal(partial.chest,null);assert.equal(partial.quality.landmarksOnly,true);fifth.close();colorAvailable=true;const sixth=await module.namespace.createPoseEngine(()=>{},{landmarksOnly:true});const details=await sixth.analyze({width:512,height:768},'garment');assert.equal(details.method,'pose-assisted');assert.equal(details.status,'no-details');assert.equal(details.buttons,null);assert.equal(details.print,null);assert.equal(details.chest,undefined,'Garment analysis must not invent body measurements');sixth.close();
});

test('main-thread WASM abort is replaced with a safe fresh backend even when close aborts',async()=>{
 let closed=0,recovery=0,calls=0;const client=new PhotoAnalysis({backend:async()=>({kind:'main',analyze:async()=>{throw new Error('Aborted(). Build with -sASSERTIONS for more info.');},close(){closed++;throw new Error('Aborted');}}),fallback:async(progress,options)=>{assert.equal(options.recovery,true);recovery++;return {kind:'main',analyze:async()=>{calls++;return {shoulders:.24};},close(){}};}});
 assert.equal((await client.analyze({},'front')).shoulders,.24);await client.analyze({},'side');assert.equal(closed,1);assert.equal(recovery,1);assert.equal(calls,2);
});
test('a second runtime abort clears the task and a retry starts fresh instead of reusing it',async()=>{
 let loads=0,closed=0;const broken=()=>({kind:'main',analyze:async()=>{throw new Error('Aborted(). Build with -sASSERTIONS for more info.');},close(){closed++;throw new Error('Aborted');}});
 const client=new PhotoAnalysis({backend:async()=>++loads===1?broken():{kind:'worker',analyze:async()=>({shoulders:.24}),close(){}},fallback:async()=>broken()}),image={};
 await assert.rejects(client.analyze(image,'front'),e=>e.name==='AnalysisRuntimeError'&&!e.message.includes('ASSERTIONS')&&e.message.includes('reset'));assert.equal(client.backend,null);assert.equal(client.ready,null);assert.equal(closed,2);assert.equal((await client.analyze(image,'front')).shoulders,.24);assert.equal(loads,2);
});
test('photo validation from a compatible task leaves it available and is not a runtime retry',async()=>{
 let loads=0,calls=0;const client=new PhotoAnalysis({backend:async()=>{loads++;return {kind:'main',async analyze(){if(++calls===1)throw new PhotoInputError('Use a full side view.');return {shoulders:.24};},close(){assert.fail('Do not discard a healthy task on photo validation');}};},fallback:async()=>assert.fail('Do not retry photo errors')});await assert.rejects(client.analyze({},'front'),/full side/);assert.equal((await client.analyze({},'side')).shoulders,.24);assert.equal(loads,1);
});

test('mask-free safe mode returns reviewed landmarks without inventing circumferences',()=>{const input=pose(),r=measureLandmarks(input,'front',120,240);assert.equal(r.chest,null);assert.equal(r.waist,null);assert.equal(r.hips,null);assert(Number.isFinite(r.shoulders));assert.equal(r.skinTone,null);assert(r.quality.landmarksOnly);assert(r.quality.messages.some(s=>s.includes('manually')));assert.throws(()=>measureLandmarks({landmarks:[]},'front',120,240),PhotoInputError);});
