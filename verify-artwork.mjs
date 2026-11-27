import test from 'node:test';import assert from 'node:assert/strict';
import {validateQuad,rectifyArtwork,artworkPlacement,detectArtwork} from './dist/artwork.js';
test('perspective sampling preserves source corners and the centre without outside pixels',()=>{
 const width=101,height=101,data=new Uint8ClampedArray(width*height*4);for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set([x*2,y*2,33,255],(y*width+x)*4);
 const q=[[.2,.2],[.8,.2],[.8,.8],[.2,.8]],r=rectifyArtwork({width,height,data},q),pixel=(x,y)=>[...r.data.slice((y*r.width+x)*4,(y*r.width+x)*4+4)];assert.deepEqual(pixel(0,0),[40,40,33,255]);assert.deepEqual(pixel(r.width-1,r.height-1),[160,160,33,255]);for(let i=0;i<r.data.length;i+=4){assert(r.data[i]>=40&&r.data[i]<=160);assert(r.data[i+1]>=40&&r.data[i+1]<=160);}assert.throws(()=>validateQuad([q[0],q[2],q[1],q[3]]),/clockwise/);
 const tilted=rectifyArtwork({width,height,data},[[.25,.2],[.8,.25],[.7,.85],[.2,.8]]);assert.deepEqual([...tilted.data.slice(0,4)],[50,40,33,255]);
});
test('physical print placement keeps aspect and rejects clipping',()=>{const b={half:.25,top:1.4,hem:.3},p=artworkPlacement(b,{width:18,height:0,top:12},.45);assert(Math.abs(p.width*.5/(p.height*1.1)-.45)<1e-6);assert.throws(()=>artworkPlacement(b,{width:90,height:0,top:12},.45),/beyond/);assert.throws(()=>artworkPlacement(b,{width:18,height:100,top:20},.45),/beyond/);});
test('automatic suggestion remains uncertain on blank photos',()=>{const width=120,height=180,data=new Uint8ClampedArray(width*height*4).fill(255);const d=detectArtwork({width,height,data});assert.equal(d.quad,null);assert.equal(d.worn,false);});
