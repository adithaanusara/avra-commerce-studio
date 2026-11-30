import {validateQuad} from './artwork.js?v=preview23';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const copyQuad=q=>q.map(p=>[...p]);
export function photoPoint(x,y,rect){if(!rect.width||!rect.height)throw new Error('The photo is still loading.');return [clamp((x-rect.left)/rect.width,0,1),clamp((y-rect.top)/rect.height,0,1)];}
export function rectangleQuad(a,b){const left=Math.min(a[0],b[0]),right=Math.max(a[0],b[0]),top=Math.min(a[1],b[1]),bottom=Math.max(a[1],b[1]);return [[left,top],[right,top],[right,bottom],[left,bottom]];}
export function containsPoint(q,p){return q.every((a,i)=>{const b=q[(i+1)%4];return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>=0;});}
export function beginSelection(point,quad,rect,tool='adjust'){
 let corner=-1,distance=Infinity;quad.forEach((p,i)=>{const d=Math.hypot((p[0]-point[0])*rect.width,(p[1]-point[1])*rect.height);if(d<distance){distance=d;corner=i;}});
 return {start:[...point],quad:copyQuad(quad),kind:tool==='pan'?'pan':tool==='draw'?'draw':distance<=18?'corner':containsPoint(quad,point)?'move':'draw',corner};
}
export function updateSelection(gesture,point){
 const {quad,start,kind,corner}=gesture;if(kind==='draw')return rectangleQuad(start,point);
 if(kind==='corner'){const q=copyQuad(quad);q[corner]=point;return q;}
 if(kind==='move'){const dx=clamp(point[0]-start[0],-Math.min(...quad.map(p=>p[0])),1-Math.max(...quad.map(p=>p[0]))),dy=clamp(point[1]-start[1],-Math.min(...quad.map(p=>p[1])),1-Math.max(...quad.map(p=>p[1])));return quad.map(p=>[p[0]+dx,p[1]+dy]);}return copyQuad(quad);
}
export function validSelection(q){try{validateQuad(q);return true;}catch{return false;}}
export function selectionSize(q,width,height){const d=(a,b)=>Math.hypot((a[0]-b[0])*width,(a[1]-b[1])*height);return {width:Math.round((d(q[0],q[1])+d(q[3],q[2]))/2),height:Math.round((d(q[0],q[3])+d(q[1],q[2]))/2)};}
