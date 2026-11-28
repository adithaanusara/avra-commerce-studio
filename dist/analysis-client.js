import {isPhotoError,AnalysisRuntimeError} from './analysis-errors.js?v=preview21';
async function mainBackend(progress,{recovery=false}={}){
 const {createPoseEngine}=await import('./pose-engine.js?v=preview21');
 const model=await createPoseEngine(progress,{maxImageSize:recovery?512:768,landmarksOnly:recovery});
 return {kind:'main',analyze:async(image,view)=>{await new Promise(r=>setTimeout(r,0));return model.analyze(image,view);},close:()=>model.close()};
}
async function workerBackend(progress){
 const worker=new Worker(new URL('./analysis-worker.js?v=preview21',import.meta.url));
 const pending=new Map();let next=0,failure;
 const fail=message=>{failure=message;for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error(message));}pending.clear();};
 worker.onerror=event=>{event.preventDefault();fail('Background analysis could not start.');};
 worker.onmessageerror=()=>fail('Background analysis could not return a result.');
 worker.onmessage=({data})=>{
  if(data.type==='progress'){progress(data.message);return;}
  const p=pending.get(data.id);if(!p)return;clearTimeout(p.timer);pending.delete(data.id);
  if(data.error){const error=new Error(data.error);error.kind=data.kind;p.reject(error);}else p.resolve(data.result);
 };
 const request=(payload,transfer=[],timeout=25000)=>new Promise((resolve,reject)=>{if(failure){reject(new Error(failure));return;}const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(new Error('Background analysis timed out.'));},timeout);pending.set(id,{resolve,reject,timer});try{worker.postMessage({...payload,id},transfer);}catch(error){clearTimeout(timer);pending.delete(id);reject(error);}});
 const close=()=>{worker.terminate();fail('Background analysis closed.');};
 try{await request({type:'init'},[],90000);}catch(error){close();throw error;}
 return {kind:'worker',async analyze(canvas,view){const image=await createImageBitmap(canvas);try{return await request({type:'analyze',image,view},[image]);}catch(error){image.close();throw error;}},close};
}
async function defaultBackend(progress){
 if(typeof Worker!=='undefined'&&typeof OffscreenCanvas!=='undefined'&&typeof createImageBitmap==='function'){
  try{return await workerBackend(progress);}catch{progress('Switching to compatible analysis…');}
 }
 return mainBackend(progress);
}
export class PhotoAnalysis {
 constructor({progress=()=>{},backend=defaultBackend,fallback=mainBackend}={}){this.progress=progress;this.factory=backend;this.fallback=fallback;this.results=new WeakMap();this.queue=Promise.resolve();}
 warmup(){
  if(!this.ready)this.ready=this.factory(this.progress).then(backend=>{this.backend=backend;return backend;}).catch(error=>{this.ready=null;throw error;});
  return this.ready;
 }
 discard(backend=this.backend){
  // An aborted WASM instance cannot be reused, and even close() can throw.
  try{backend?.close();}catch{}
  if(this.backend===backend){this.backend=null;this.ready=null;}
 }
 analyze(canvas,view){
  if(this.results.has(canvas))return this.results.get(canvas);
  const job=this.queue.catch(()=>{}).then(async()=>{
   let backend=await this.warmup();
   try{return await backend.analyze(canvas,view);}
   catch(error){
    if(isPhotoError(error))throw error;
    this.discard(backend);this.progress('Restarting photo analysis in safe mode…');
    try{
     this.ready=this.fallback(this.progress,{recovery:true}).then(value=>{this.backend=value;return value;}).catch(failure=>{this.ready=null;throw failure;});
     backend=await this.ready;return await backend.analyze(canvas,view);
    }catch(failure){
     if(isPhotoError(failure))throw failure;
     this.discard();throw new AnalysisRuntimeError(failure);
    }
   }
  });
  this.results.set(canvas,job);this.queue=job;job.catch(()=>{if(this.results.get(canvas)===job)this.results.delete(canvas);});return job;
 }
 close(){this.discard();}
}
