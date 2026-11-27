// Classic worker: MediaPipe's WASM loader uses importScripts.
let enginePromise;
function engine(){return enginePromise??=(async()=>{const {createPoseEngine}=await import('./pose-engine.js?v=preview15');return createPoseEngine(message=>self.postMessage({type:'progress',message}));})().catch(error=>{enginePromise=null;throw error;});}
self.onmessage=async({data})=>{
 const {id,type,image,view}=data;
 try{
  const model=await engine();
  const result=type==='analyze'?await model.analyze(image,view):null;
  self.postMessage({id,result});
 }catch(error){self.postMessage({id,error:error.message,kind:error.name==='PhotoInputError'?'photo':'runtime'});}
 finally{image?.close();}
};
