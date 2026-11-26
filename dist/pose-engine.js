import { measurePose } from './pose-measurements.js?v=preview12';
import { MaskReadbackError } from './pose-mask.js?v=preview12';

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
export async function createPoseEngine(progress=()=>{},{delegate='CPU'}={}){
 progress('Preparing on-device AI…');
 const {FilesetResolver,PoseLandmarker}=await import('./vendor/vision_bundle.mjs');
 const files=await FilesetResolver.forVisionTasks(new URL('./vendor',import.meta.url).href);
 let loaded=0,lastProgress=0;const onBytes=count=>{loaded+=count;const now=Date.now();if(now-lastProgress>150){lastProgress=now;progress(`Loading AI · ${(loaded/1048576).toFixed(1)} MB ready`);}};
 // Download the two large assets together instead of waiting for WASM first.
 const [modelBytes,wasmBytes]=await Promise.all([download(asset('pose_landmarker_lite.task'),onBytes),download(files.wasmBinaryPath,onBytes)]);
 const settings={runningMode:'IMAGE',numPoses:2,outputSegmentationMasks:true,minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5};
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
 progress('AI ready');
 const colorCanvas=canvas();
 function detect(image,view){
  let pixels=null;try{const ratio=Math.min(1,512/Math.max(image.width,image.height));colorCanvas.width=Math.round(image.width*ratio);colorCanvas.height=Math.round(image.height*ratio);const ctx=colorCanvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,colorCanvas.width,colorCanvas.height);pixels=ctx.getImageData(0,0,colorCanvas.width,colorCanvas.height);}catch{/* Colour is optional; measurements still work. */}
  let measured;model.detect(image,result=>{measured=measurePose(result,view,pixels);});return measured;
 }
 return {async analyze(image,view){
  progress(`Analyzing ${view} photo · ${view==='front'?'1':'2'} of 2`);
  try{return detect(image,view);}catch(error){
   if(!(error instanceof MaskReadbackError)||activeDelegate!=='GPU')throw error;
   progress('Retrying the outline in compatible mode…');model.close();await initialize('CPU');return detect(image,view);
  }
 },close(){model.close();}};
}
