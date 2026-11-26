import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateSkinTone,samplePhotoTone,combineSkinTones,recolorSkinPixels,hexRGB} from './dist/skin-tone.js';

function fixture(color){
 const width=160,height=260,data=new Uint8ClampedArray(width*height*4),mask=new Float32Array(width*height).fill(1);
 for(let i=0;i<data.length;i+=4)data.set([24,46,92,255],i); // blue clothing
 const p=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}));
 p[0]={x:.5,y:.14,visibility:1};p[7]={x:.43,y:.14,visibility:1};p[8]={x:.57,y:.14,visibility:1};p[9]={x:.48,y:.17,visibility:1};p[10]={x:.52,y:.17,visibility:1};
 for(let y=28;y<51;y++)for(let x=66;x<94;x++)data.set([...color,255],(y*width+x)*4);
 return {pixels:{width,height,data},points:p,mask:{data:mask,width,height}};
}
test('exposed face colour wins over blue clothes for light, medium and dark tones',()=>{
 for(const color of [[224,184,158],[155,105,73],[63,40,28]]){
  const f=fixture(color),tone=estimateSkinTone(f.pixels,f.points,f.mask);assert(tone);assert.deepEqual(hexRGB(tone.hex),color);assert(!('data' in tone));
 }
});
test('covered face and missing foreground do not fabricate a skin estimate',()=>{
 const f=fixture([25,48,90]);assert.equal(estimateSkinTone(f.pixels,f.points,f.mask),null);f.mask.data.fill(0);assert.equal(estimateSkinTone(f.pixels,f.points,f.mask),null);
});
test('direct photo picking resists isolated highlights and uses only the selected area',()=>{
 const f=fixture([141,92,65]);f.pixels.data.set([255,255,255,255],(39*160+80)*4);assert.equal(samplePhotoTone(f.pixels,.5,.15,4).hex,'#8d5c41');
});
test('inconsistent photo lighting is flagged and appearance is not scaled with height',()=>{
 const tone=combineSkinTones({hex:'#d2a080',regions:2},{hex:'#56321e',regions:2});assert.equal(tone.confidence,'low');assert(tone.notice.includes('different lighting'));assert.equal(tone.hex,'#d2a080');
});
test('texture recolouring preserves underwear, alpha and relative skin detail',()=>{
 const source=new Uint8ClampedArray(128*4);for(let i=0;i<source.length;i+=4)source.set([200,155,125,255],i);source.set([20,24,32,255],0);source.set([180,137,110,255],4);
 const out=recolorSkinPixels(source,'#805333');assert.deepEqual([...out.slice(0,4)],[20,24,32,255]);assert(out[4]<out[8]&&out[5]<out[9]);assert.deepEqual([...out.slice(8,11)],[128,83,51]);assert.equal(source[8],200);assert.equal(out[11],255);
});
