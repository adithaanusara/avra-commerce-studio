import fs from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';

// Run the actual geometry generator without a DOM or WebGL renderer.
const root=path.resolve('dist');
const cache=new Map();
async function load(file){
 file=path.resolve(file);if(cache.has(file))return cache.get(file);
 const module=new vm.SourceTextModule(await fs.readFile(file,'utf8'),{identifier:file,importModuleDynamically:async(name,parent)=>{const m=await load(path.resolve(path.dirname(parent.identifier),name));if(m.status==='linked')await m.evaluate();return m;}});cache.set(file,module);
 await module.link((name,parent)=>load(name==='three'?path.join(root,'vendor/three.module.js'):path.resolve(path.dirname(parent.identifier),name)));
 return module;
}
const avatar=await load(path.join(root,'avatar.js'));await avatar.evaluate();
const THREE=cache.get(path.join(root,'vendor/three.module.js')).namespace;
const {MarchingCubes}=cache.get(path.join(root,'vendor/MarchingCubes.js')).namespace;
const {AvatarStudio}=avatar.namespace;
const instance=Object.create(AvatarStudio.prototype);
instance.body=new MarchingCubes(128,new THREE.MeshPhysicalMaterial(),false,false,180000);instance.body.isolation=0;
instance.material=instance.body.material;
instance.heightLine=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineDashedMaterial());instance.caps=[new THREE.Object3D(),new THREE.Object3D()];
const base={height:175,shoulders:42,chest:94,waist:78,hips:96,arm:59,inseam:80};
function bounds(){
 const a=instance.body.geometry.attributes.position.array,n=instance.body.geometry.drawRange.count;
 assert(n>10000&&n<450000,`Unexpected mesh size: ${n}`);
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<n;i++)for(let k=0;k<3;k++){const v=a[i*3+k]*instance.body.scale.getComponent(k)+instance.body.position.getComponent(k);assert(Number.isFinite(v));min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);}
 return {min,max,vertices:n};
}
for(const height of [120,175,230]){
 const ratio=height/175;
 const values=Object.fromEntries(Object.entries(base).map(([k,v])=>[k,k==='height'?height:v*ratio]));
 const start=performance.now();instance.update(values);const b=bounds();
 assert(Math.abs(b.max[1]-height/100)<.02,`Head clipped at ${height} cm`);
 assert(b.min[1]>-.02&&b.min[1]<.02,`Feet at wrong height ${b.min[1]}`);
 assert(b.max[0]<.77&&b.min[0]>-.77,'Avatar clipped horizontally');
 console.log(JSON.stringify({height,vertices:b.vertices,bounds:b,milliseconds:Math.round(performance.now()-start)}));
}
instance.update(base);const before=bounds();
const count=instance.body.geometry.drawRange.count;
const vertices=instance.body.geometry.attributes.position.array.slice(0,count*3);
const normals=instance.body.geometry.attributes.normal.array.slice(0,count*3);
assert([...normals].every(Number.isFinite),'Invalid surface normals');
for(let i=0;i<count;i++){const length=Math.hypot(normals[i*3],normals[i*3+1],normals[i*3+2]);assert(Math.abs(length-1)<.00001,'Surface normals must be unit length for consistent lighting');}
for(const aspect of [.3,.5,1]){instance.camera={aspect,fov:32};const distance=instance.fitDistance(),visibleWidth=2*distance*Math.tan(16*Math.PI/180)*aspect;assert(visibleWidth>instance.bodyDiameter*1.1,'Camera should fit the full body width in narrow viewports');}delete instance.camera;
const edges=new Map(),adjacency=new Map();
const key=i=>[0,1,2].map(k=>Math.round(vertices[i*3+k]*100000)).join(',');
for(let i=0;i<count;i+=3){const v=[key(i),key(i+1),key(i+2)];for(let j=0;j<3;j++){const a=v[j],b=v[(j+1)%3];if(a===b)continue;const e=[a,b].sort().join('|');edges.set(e,(edges.get(e)||0)+1);if(!adjacency.has(a))adjacency.set(a,new Set());if(!adjacency.has(b))adjacency.set(b,new Set());adjacency.get(a).add(b);adjacency.get(b).add(a);}}
let components=0;const seen=new Set();for(const start of adjacency.keys()){if(seen.has(start))continue;components++;const stack=[start];while(stack.length){const a=stack.pop();if(seen.has(a))continue;seen.add(a);for(const b of adjacency.get(a)||[])if(!seen.has(b))stack.push(b);}}
assert.equal(components,1,'Mannequin should be a single connected surface');
assert.equal([...edges.values()].filter(n=>n===1).length,0,'Mannequin should have no open boundary edges');
await fs.mkdir('qa-output',{recursive:true});
await fs.writeFile('qa-output/mesh.json',JSON.stringify({vertices:[...vertices],scale:instance.body.scale.toArray(),position:instance.body.position.toArray()}));
console.log(JSON.stringify({connectedComponents:components,openEdges:[...edges.values()].filter(n=>n===1).length}));
globalThis.FileReader=class {readAsArrayBuffer(blob){blob.arrayBuffer().then(b=>{this.result=b;this.onloadend?.();this.onload?.();});}};
const binary=await instance.exportGLB({measurements:base,unit:'cm'});
assert.equal(new DataView(binary).getUint32(0,true),0x46546c67,'Invalid GLB header');
assert.equal(new DataView(binary).getUint32(8,true),binary.byteLength,'Invalid GLB length');
await fs.writeFile('qa-output/avatar.glb',Buffer.from(binary));
console.log(`PASS: GLB export, ${binary.byteLength} bytes.`);
instance.update({...base,shoulders:54,chest:120,waist:110,hips:125});const after=bounds();assert(after.max[0]>before.max[0]+.04,'Measurements did not change geometry');
console.log('PASS: finite geometry, supported height bounds, ground contact and measurement-driven proportions.');
