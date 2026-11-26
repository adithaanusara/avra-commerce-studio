import { assessFace } from './face-fit.js?v=preview12';
let task;
export async function analyzeFace(image,progress=()=>{}){
 if(!task)task=(async()=>{
  progress('Loading local face model (3.7 MB)…');
  const {FaceLandmarker,FilesetResolver}=await import('./vendor/vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks(new URL('./vendor/',import.meta.url).href);
  return FaceLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:new URL('./vendor/face_landmarker.task',import.meta.url).href,delegate:'CPU'},runningMode:'IMAGE',numFaces:2,minFaceDetectionConfidence:.6,minFacePresenceConfidence:.6});
 })().catch(error=>{task=null;throw error;});
 const model=await task;progress('Finding face landmarks…');return assessFace(model.detect(image),image.width,image.height);
}
