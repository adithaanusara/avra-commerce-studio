export class FaceAnalysis{
 constructor(){this.sequence=0;this.pending=new Map();this.cache=new WeakMap();}
 async analyze(canvas,progress=()=>{}){
  if(this.cache.has(canvas))return this.cache.get(canvas);
  const work=this.run(canvas,progress);this.cache.set(canvas,work);try{return await work;}catch(error){this.cache.delete(canvas);throw error;}
 }
 async run(canvas,progress){
  if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'||typeof createImageBitmap!=='function'){const {analyzeFace}=await import('./face-engine.js?v=preview12');return analyzeFace(canvas,progress);}
  if(!this.worker){this.worker=new Worker(new URL('./face-worker.js?v=preview12',import.meta.url));this.worker.onmessage=({data})=>{const p=this.pending.get(data.id);if(!p)return;if(data.progress){p.progress(data.progress);return;}clearTimeout(p.timer);this.pending.delete(data.id);data.error?p.reject(new Error(data.error)):p.resolve(data.result);};this.worker.onerror=()=>{this.close('Face analysis could not start. Refresh and try again.');};}
  const image=await createImageBitmap(canvas),id=++this.sequence;
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('Face analysis timed out. Check the connection and try again.'));},90000);this.pending.set(id,{resolve,reject,progress,timer});try{this.worker.postMessage({id,image},[image]);}catch(error){clearTimeout(timer);this.pending.delete(id);image.close();reject(error);}});
 }
 close(message='Face analysis closed.'){this.worker?.terminate();this.worker=null;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error(message));}this.pending.clear();}
}
