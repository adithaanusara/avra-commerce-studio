// Classic worker: MediaPipe's WASM loader uses importScripts.
let enginePromise;
function engine(){return enginePromise??=(async()=>{const {createPoseEngine}=await import('./pose-engine.js?v=preview22');return createPoseEngine(message=>self.postMessage({type:'progress',message}));})().catch(error=>{enginePromise=null;throw error;});}
self.onmessage=async({data})=>{
 const {id,type,image,view}=data;
 try{
  const model=await engine();
  const result=type==='analyze'?await model.analyze(image,view):null;
  self.postMessage({id,result});
 }catch(error){const photo=error.name==='PhotoInputError'||error.kind==='photo';if(!photo){const failed=enginePromise;enginePromise=null;try{(await failed)?.close();}catch{}}self.postMessage({id,error:error.message,kind:photo?'photo':'runtime'});}
 finally{image?.close();}
};
