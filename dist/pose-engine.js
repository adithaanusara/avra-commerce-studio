import { measurePose, measureLandmarks, PhotoInputError } from './pose-measurements.js?v=preview23';
import {detectGarmentDetails} from './garment-auto.js?v=preview23';
import {analyzeGarmentImage} from './garment-fit.js?v=preview23';
import { MaskReadbackError } from './pose-mask.js?v=preview23';

const asset=name=>new URL(`./vendor/${name}`,import.meta.url).href;
const cacheName='avra-pose-assets-v1';
async function download(url,onBytes){
 let cache;try{cache=await globalThis.caches?.open(cacheName);const hit=await cache?.match(url);if(hit){const bytes=new Uint8Array(await hit.arrayBuffer());onBytes(bytes.byteLength);return bytes;}}catch{cache=undefined;}
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),60000);
 try{
  const response=await fetch(url,{cache:'force-cache',signal:controller.signal});if(!response.ok)throw new Error('AI files could not load. Check your connection and try again.');
  const copy=cache?response.clone():null;let bytes;
  if(response.body){const reader=response.body.getReader(),chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);size+=value.byteLength;onBytes(value.byteLength);}bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}}
  else{bytes=new Uint8Array(await response.arrayBuffer());onBytes(bytes.byteLength);}
  if(cache&&copy)cache.put(url,copy).catch(()=>{});
  return bytes;
 }catch(error){if(error.name==='AbortError')throw new Error('AI download timed out. Check your connection and try again.');throw error;}
 finally{clearTimeout(timeout);}
}
export async function createPoseEngine(progress=()=>{},{delegate='CPU',maxImageSize=768,landmarksOnly=false}={}){
 progress('Preparing on-device AI…');
 const {FilesetResolver,PoseLandmarker}=await import('./vendor/vision_bundle.mjs');
 const files=await FilesetResolver.forVisionTasks(new URL('./vendor',import.meta.url).href);
 let loaded=0,lastProgress=0;const onBytes=count=>{loaded+=count;const now=Date.now();if(now-lastProgress>150){lastProgress=now;progress(`Loading AI · ${(loaded/1048576).toFixed(1)} MB ready`);}};
 // Download the two large assets together instead of waiting for WASM first.
 const [modelBytes,wasmBytes]=await Promise.all([download(asset('pose_landmarker_lite.task'),onBytes),download(files.wasmBinaryPath,onBytes)]);
 const settings={runningMode:'IMAGE',numPoses:2,outputSegmentationMasks:!landmarksOnly,minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5};
 const canvas=()=>typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');
 let model,activeDelegate;
 async function initialize(nextDelegate){
  const wasmURL=URL.createObjectURL(new Blob([wasmBytes],{type:'application/wasm'}));
  try{model=await PoseLandmarker.createFromOptions({...files,wasmBinaryPath:wasmURL},{...settings,canvas:canvas(),baseOptions:{modelAssetBuffer:modelBytes,delegate:nextDelegate}});activeDelegate=nextDelegate;}
  finally{URL.revokeObjectURL(wasmURL);}
 }
 // This task consumes the full mask on the CPU. CPU inference avoids the
 // device-dependent GPU readback path and runs in the background worker.
 progress('Starting photo analysis…');
 try{await initialize(delegate);}catch(error){if(delegate!=='GPU')throw error;progress('Preparing compatible analysis…');await initialize('CPU');}
 progress(landmarksOnly?'Safe mode ready · circumferences need manual values':'AI ready');
 const colorCanvas=canvas(),inputCanvas=canvas();
 function detect(image,view,original=image){
  let pixels=null;try{const source=view==='garment'?original:image,ratio=Math.min(1,(view==='garment'?1024:512)/Math.max(source.width,source.height));colorCanvas.width=Math.round(source.width*ratio);colorCanvas.height=Math.round(source.height*ratio);const ctx=colorCanvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0,colorCanvas.width,colorCanvas.height);pixels=ctx.getImageData(0,0,colorCanvas.width,colorCanvas.height);}catch{/* Colour is optional; measurements still work. */}
  // Never let application validation escape the result callback. The mask is
  // consumed while valid, then errors are raised after MediaPipe releases it.
  let measured,validationError;
  model.detect(image,result=>{try{if(view==='garment'){if(result.landmarks.length>1)throw new PhotoInputError('Use a garment photo with only one person.');measured={points:result.landmarks[0]||null};}else measured=landmarksOnly?measureLandmarks(result,view,image.width,image.height):measurePose(result,view,pixels);}catch(error){validationError=error;}});
  if(validationError)throw validationError;
  if(!measured)throw new Error('The AI returned no result.');if(view==='garment'){if(!pixels)throw new Error('The garment photo pixels could not be read.');const outline=measured.points?null:analyzeGarmentImage(pixels);return detectGarmentDetails(pixels,{points:measured.points,crop:outline?.detected?outline.crop:null});}return measured;
 }
 return {async analyze(image,view){
  progress(view==='garment'?'Finding garment, print and buttons…':`Analyzing ${view} photo · ${view==='front'?'1':'2'} of 2`);
  if(!Number.isFinite(image.width)||!Number.isFinite(image.height)||image.width<=0||image.height<=0)throw new PhotoInputError('This photo could not be read. Upload it again as JPG or PNG.');
  let input=image;
  if(Math.max(image.width,image.height)>maxImageSize){const scale=maxImageSize/Math.max(image.width,image.height);inputCanvas.width=Math.max(1,Math.round(image.width*scale));inputCanvas.height=Math.max(1,Math.round(image.height*scale));const ctx=inputCanvas.getContext('2d');if(!ctx)throw new Error('Photo preparation is unavailable.');ctx.drawImage(image,0,0,inputCanvas.width,inputCanvas.height);input=inputCanvas;}
  try{return detect(input,view,image);}catch(error){
   if(!(error instanceof MaskReadbackError)||activeDelegate!=='GPU')throw error;
   progress('Retrying the outline in compatible mode…');model.close();await initialize('CPU');return detect(input,view,image);
  }
 },close(){try{model.close();}catch{/* A crashed WASM instance may also reject close. */}}};
}
