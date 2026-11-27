export const isPhotoError=error=>error?.kind==='photo'||error?.name==='PhotoInputError';
export class AnalysisRuntimeError extends Error{
 constructor(cause){super('Photo analysis could not finish on this device. The AI has been reset. Select Analyze my photos to retry, or enter your measurements manually.');this.name='AnalysisRuntimeError';this.kind='runtime';this.cause=cause;}
}
export function analysisErrorMessage(error){
 if(isPhotoError(error))return error.message;
 if(error?.name==='AnalysisRuntimeError')return error.message;
 const message=String(error?.message||'');
 if(/download|connection|files could not load/i.test(message)&&!/aborted|assertion|wasm|memory/i.test(message))return message;
 return new AnalysisRuntimeError(error).message;
}
