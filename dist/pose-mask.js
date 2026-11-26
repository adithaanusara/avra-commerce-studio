export class MaskReadbackError extends Error{
 constructor(message='This browser could not read the body outline. Try compatible analysis or enter measurements manually.'){
  super(message);this.name='MaskReadbackError';this.kind='runtime';
 }
}

function usable(values,size){
 if(!values||values.length!==size)return false;
 let foreground=0;
 for(let i=0;i<size;i++){const v=values[i];if(!Number.isFinite(v)||v<-.001||v>1.001)return false;if(v>.5)foreground++;}
 return foreground>=Math.max(1,size*.0001);
}

function readRGBA(mask){
 const gl=mask.canvas?.getContext('webgl2');
 if(!gl||!mask.hasWebGLTexture?.())return null;
 const texture=mask.getAsWebGLTexture(),previousRead=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),previousDraw=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
 const framebuffer=gl.createFramebuffer();if(!framebuffer)return null;
 try{
  gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return null;
  for(let i=0;i<8&&gl.getError()!==gl.NO_ERROR;i++){}
  // Safari/iOS and some other drivers require RGBA/FLOAT even for a red mask.
  const rgba=new Float32Array(mask.width*mask.height*4);
  gl.readPixels(0,0,mask.width,mask.height,gl.RGBA,gl.FLOAT,rgba);
  if(gl.getError()!==gl.NO_ERROR)return null;
  const values=new Float32Array(mask.width*mask.height);for(let i=0;i<values.length;i++)values[i]=rgba[i*4];return values;
 }finally{
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,previousRead);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,previousDraw);gl.deleteFramebuffer(framebuffer);
 }
}

export function readPoseMask(mask){
 const size=mask.width*mask.height;
 if(!Number.isInteger(size)||size<=0)throw new MaskReadbackError();
 let values;
 try{values=mask.getAsFloat32Array();}catch{}
 if(usable(values,size))return values;
 try{values=readRGBA(mask);}catch{}
 if(usable(values,size))return values;
 throw new MaskReadbackError();
}
