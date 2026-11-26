import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { MarchingCubes } from './vendor/MarchingCubes.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

// Continuous body profiles blend into one closed, anatomically neutral surface.
function smoothMin(a,b,k){const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;}
function profileAt(nodes,y){
 const first=nodes[0],last=nodes[nodes.length-1],clamped=Math.max(first[0],Math.min(last[0],y));
 let i=0;while(i<nodes.length-2&&clamped>nodes[i+1][0])i++;
 const a=nodes[i],b=nodes[i+1],span=b[0]-a[0],t=(clamped-a[0])/span,t2=t*t,t3=t2*t;
 const sample=[];
 for(let c=1;c<5;c++){
  const slope=(left,right)=>(nodes[right][c]-nodes[left][c])/(nodes[right][0]-nodes[left][0]);
  const tangent=(j)=>{
   if(j===0)return slope(0,1);if(j===nodes.length-1)return slope(j-1,j);
   const before=slope(j-1,j),after=slope(j,j+1);
   // Monotone radii prevent rings and pinched joints between profile stations.
   return before*after<=0?0:2*before*after/(before+after);
  };
  sample.push((2*t3-3*t2+1)*a[c]+(t3-2*t2+t)*span*tangent(i)+(-2*t3+3*t2)*b[c]+(t3-t2)*span*tangent(i+1));
 }
 return {x:sample[0],z:sample[1],rx:sample[2],rz:sample[3],dy:y-clamped};
}
function softenField(field,n,scratch){
 // A small separable Gaussian filter smooths voxel transitions without shrinking
 // the mesh with repeated vertex averaging or disturbing its closed topology.
 for(const stride of [1,n,n*n]){
  scratch.set(field);
  for(let z=1;z<n-1;z++)for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
   const i=z*n*n+y*n+x;field[i]=(scratch[i-stride]+2*scratch[i]+scratch[i+stride])*.25;
  }
 }
}
export class AvatarStudio {
 constructor(container,values){
  this.container=container;this.values={...values};this.scene=new THREE.Scene();
  this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.setClearColor(0x000000,0);this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.18;container.appendChild(this.renderer.domElement);this.renderer.domElement.setAttribute('aria-label','3D mannequin. Drag to orbit and scroll to zoom.');
  this.camera=new THREE.PerspectiveCamera(32,1,.01,50);this.camera.position.set(0,1.02,3.6);
  this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.target.set(0,.94,0);this.controls.enableDamping=true;this.controls.enablePan=false;this.controls.minDistance=2.25;this.controls.maxDistance=5.2;this.controls.minPolarAngle=Math.PI*.21;this.controls.maxPolarAngle=Math.PI*.64;this.controls.autoRotateSpeed=1.2;
  this.scene.add(new THREE.HemisphereLight(0xfefbff,0xaaa0b4,.75));
  const key=new THREE.DirectionalLight(0xfffaff,3.1);key.position.set(-2,4,4);key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-1.5;key.shadow.camera.right=1.5;key.shadow.camera.top=2.5;key.shadow.camera.bottom=-.5;key.shadow.normalBias=.004;key.shadow.bias=-.0003;this.scene.add(key);
  const fill=new THREE.DirectionalLight(0xd4cff5,.7);fill.position.set(3,1,-1);this.scene.add(fill);const rim=new THREE.DirectionalLight(0xffffff,1.8);rim.position.set(1,3,-3);this.scene.add(rim);
  try{const environment=new RoomEnvironment(),pmrem=new THREE.PMREMGenerator(this.renderer);try{this.environmentTarget=pmrem.fromScene(environment,.06);this.scene.environment=this.environmentTarget.texture;this.scene.environmentIntensity=.45;}finally{environment.dispose();pmrem.dispose();}}catch(error){console.warn('Studio reflections are unavailable on this device.',error);}
  this.material=new THREE.MeshPhysicalMaterial({color:0xa7a3be,roughness:.4,metalness:.015,clearcoat:.2,clearcoatRoughness:.5,flatShading:false});
  this.body=new MarchingCubes(128,this.material,false,false,180000);this.body.isolation=0;this.body.castShadow=true;this.body.receiveShadow=true;this.body.name='Avra neutral mannequin';this.scene.add(this.body);
  const platform=new THREE.Mesh(new THREE.CylinderGeometry(.49,.5,.025,96),new THREE.MeshStandardMaterial({color:0xe4deec,roughness:.85}));platform.position.y=-.019;platform.receiveShadow=true;this.scene.add(platform);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({opacity:.13}));ground.rotation.x=-Math.PI/2;ground.position.y=-.034;ground.receiveShadow=true;this.scene.add(ground);
  const ring=new THREE.Mesh(new THREE.RingGeometry(.39,.391,100),new THREE.MeshBasicMaterial({color:0xc9bfd7,transparent:true,opacity:.4,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=-.004;this.scene.add(ring);
  const lineMat=new THREE.LineDashedMaterial({color:0xb8abc9,dashSize:.018,gapSize:.025,transparent:true,opacity:.6});this.heightLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.43,0,0),new THREE.Vector3(-.43,1.75,0)]),lineMat);this.heightLine.computeLineDistances();this.scene.add(this.heightLine);
  this.caps=[];for(const y of [0,1.75]){const cap=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.455,y,0),new THREE.Vector3(-.405,y,0)]),new THREE.LineBasicMaterial({color:0xb8abc9,transparent:true,opacity:.6}));this.scene.add(cap);this.caps.push(cap);}
  this.update(values);this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);this.resize();
  this.needsRender=true;this.controls.addEventListener('change',()=>{this.needsRender=true;});
  const animate=()=>{this.frame=requestAnimationFrame(animate);if(this.analysisBusy)return;const changed=this.controls.update();if(changed||this.needsRender){this.renderer.render(this.scene,this.camera);this.needsRender=false;}};animate();
 }
 resize(){const w=this.container.clientWidth,h=this.container.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();const angle=this.controls.getAzimuthalAngle(),H=this.values.height/100,r=this.fitDistance();this.camera.position.set(Math.sin(angle)*r,H*.58,Math.cos(angle)*r);this.controls.target.set(0,H*.51,0);this.controls.update();this.needsRender=true;}
 fitDistance(){const H=this.values.height/100,aspect=this.camera?.aspect||1,fov=(this.camera?.fov||32)*Math.PI/180;return Math.max(H*1.93,(this.bodyDiameter||H*.42)*.58/(Math.tan(fov/2)*aspect));}
 update(v){
  this.values={...v};const H=v.height/100,sc=H/1.75;
  const chestWidth=v.chest/Math.PI/100*1.08,waistWidth=v.waist/Math.PI/100*1.06,hipWidth=v.hips/Math.PI/100*1.08;
  const shoulder=v.shoulders/100,leg=Math.min(H*.55,Math.max(H*.36,v.inseam/100+H*.025)),hipY=leg+.04*sc;
  const shoulderY=H*.815,neckY=H*.866,headY=H*.929,torsoHeight=shoulderY-hipY;
  const parts=[],profiles=[];const ell=(x,y,z,rx,ry,rz,k=.025)=>parts.push({x,y,z,rx,ry,rz,k:k*sc,min:Math.min(rx,ry,rz)});
  const sweep=(nodes,cap,k)=>profiles.push({nodes:nodes.sort((a,b)=>a[0]-b[0]),cap:cap*sc,k:k*sc});
  ell(0,headY,0,.086*sc,.12*sc,.093*sc,.018); // head
  ell(0,headY-.043*sc,.031*sc,.066*sc,.064*sc,.07*sc,.025); // jaw
  ell(0,headY+.005*sc,.088*sc,.017*sc,.027*sc,.022*sc,.014); // understated nose
  ell(0,neckY,0,.048*sc,.074*sc,.049*sc,.038);
  ell(0,shoulderY+.003*sc,0,shoulder*.31,.057*sc,.075*sc,.04);
  sweep([
   [hipY-.078*sc,0,0,hipWidth*.3,hipWidth*.28],
   [hipY-.022*sc,0,0,hipWidth*.46,hipWidth*.33],
   [hipY+.036*sc,0,-.005*sc,hipWidth*.5,hipWidth*.35],
   [hipY+torsoHeight*.34,0,0,waistWidth*.5,waistWidth*.37],
   [hipY+torsoHeight*.68,0,0,chestWidth*.5,chestWidth*.37],
   [shoulderY-.062*sc,0,0,shoulder*.385,chestWidth*.32],
   [shoulderY-.015*sc,0,0,shoulder*.31,.074*sc]
  ],.064,.038);
  for(const sign of [-1,1]){
   ell(sign*.087*sc,headY-.004*sc,0,.014*sc,.032*sc,.019*sc,.012); // ears
   const hipX=hipWidth*.23,kneeX=hipX*.91,ankleX=hipX*.91;
   const kneeY=leg*.49,thighR=hipWidth*.225;
   sweep([
    [.078*sc,sign*ankleX,0,.029*sc,.035*sc],
    [kneeY*.43,sign*ankleX,-.008*sc,.039*sc,.049*sc],
    [kneeY*.66,sign*ankleX,-.011*sc,.049*sc,.061*sc],
    [kneeY,sign*kneeX,.008*sc,.043*sc,.048*sc],
    [kneeY+(hipY-kneeY)*.23,sign*((hipX+kneeX)/2),.004*sc,thighR*.7,thighR*.83],
    [kneeY+(hipY-kneeY)*.65,sign*hipX,0,thighR*.94,thighR*1.04],
    [hipY-.054*sc,sign*hipX,0,thighR,thighR*1.06]
   ],.075,.028);
   ell(sign*ankleX,.034*sc,.046*sc,.041*sc,.032*sc,.101*sc,.024);
   const sx=shoulder*.5-.048*sc,sy=shoulderY-.025*sc,armLength=v.arm/100;
   const elbowX=sx+armLength*.13,elbowY=sy-armLength*.47,handX=sx+armLength*.25,wristY=sy-armLength*.89;
   sweep([
    [wristY,sign*handX,.004*sc,.025*sc,.029*sc],
    [wristY+(elbowY-wristY)*.58,sign*(handX+(elbowX-handX)*.58),0,.039*sc,.042*sc],
    [elbowY,sign*elbowX,0,.035*sc,.038*sc],
    [elbowY+(sy-elbowY)*.6,sign*(elbowX+(sx-elbowX)*.6),0,.05*sc,.054*sc],
    [sy,sign*sx,0,.059*sc,.06*sc]
   ],.056,.033);
   ell(sign*(handX+.004*sc),wristY-.039*sc,.008*sc,.03*sc,.06*sc,.023*sc,.017);
   ell(sign*(handX-.02*sc),wristY-.014*sc,.022*sc,.014*sc,.033*sc,.017*sc,.016);
  }
  const n=this.body.resolution,field=this.body.field;
  this.body.reset();
  this.body.position.y=H*.5;this.body.scale.set(.78,H*.6,.5);
  const rows=Array.from({length:n},(_,y)=>{const py=(y/n*2-1)*H*.6+H*.5;return profiles.map(p=>({...profileAt(p.nodes,py),cap:p.cap,k:p.k})).filter(p=>Math.abs(p.dy)<p.cap+.08*sc);});
  for(let z=0;z<n;z++){const pz=(z/n*2-1)*.5;for(let y=0;y<n;y++){const py=(y/n*2-1)*H*.6+H*.5;for(let x=0;x<n;x++){
   const px=(x/n*2-1)*.78;let d=.5;
   for(const p of parts){const dx=(px-p.x)/p.rx,dy=(py-p.y)/p.ry,dz=(pz-p.z)/p.rz;if(Math.abs(px-p.x)>p.rx+.12||Math.abs(py-p.y)>p.ry+.12||Math.abs(pz-p.z)>p.rz+.12)continue;const sd=(Math.sqrt(dx*dx+dy*dy+dz*dz)-1)*p.min;d=smoothMin(d,sd,p.k);}
   for(const p of rows[y]){const dx=px-p.x,dz=pz-p.z;if(Math.abs(dx)>p.rx+.08*sc||Math.abs(dz)>p.rz+.08*sc)continue;const sd=(Math.sqrt((dx/p.rx)**2+(dz/p.rz)**2+(p.dy/p.cap)**2)-1)*Math.min(p.rx,p.rz,p.cap);d=smoothMin(d,sd,p.k);}
   field[z*n*n+y*n+x]=-d;
  }}}
  this.fieldScratch??=new Float32Array(field.length);softenField(field,n,this.fieldScratch);this.body.update();
  const normals=this.body.geometry.getAttribute('normal'),positions=this.body.geometry.getAttribute('position'),count=this.body.geometry.drawRange.count;let radius=0;
  for(let i=0;i<count;i++){const offset=i*3,x=normals.array[offset],y=normals.array[offset+1],z=normals.array[offset+2],length=Math.hypot(x,y,z)||1;normals.array[offset]=x/length;normals.array[offset+1]=y/length;normals.array[offset+2]=z/length;radius=Math.max(radius,Math.hypot(positions.array[offset]*.78,positions.array[offset+2]*.5));}this.bodyDiameter=radius*2;normals.needsUpdate=true;this.needsRender=true;
  // Keep the measurement guide aligned with the current body height.
  this.heightLine.geometry.setFromPoints([new THREE.Vector3(-.43,0,0),new THREE.Vector3(-.43,H,0)]);this.heightLine.computeLineDistances();this.caps[1].position.y=H-1.75;
  if(this.lastHeight!==H){const angle=this.controls?.getAzimuthalAngle()||0;const distance=this.fitDistance();this.camera?.position.set(Math.sin(angle)*distance,H*.58,Math.cos(angle)*distance);this.controls?.target.set(0,H*.51,0);if(this.controls){this.controls.minDistance=H*.75;this.controls.maxDistance=Math.max(H*3.5,distance*1.5);}this.lastHeight=H;}
 }
 setView(view){this.controls.autoRotate=false;const H=this.values.height/100,r=this.fitDistance(),angle=view==='side'?Math.PI/2:view==='back'?Math.PI:view==='threeQuarter'?Math.PI/5:0;this.camera.position.set(Math.sin(angle)*r,H*.58,Math.cos(angle)*r);this.controls.target.set(0,H*.51,0);this.controls.update();this.needsRender=true;}
 resetCamera(){this.setView('front');}
 setAnalysisBusy(on){this.analysisBusy=on;this.needsRender=true;}
 autoRotate(on){this.controls.autoRotate=on;}
 wireframe(on){this.material.wireframe=on;this.needsRender=true;}
 setColor(color){this.material.color.set(color);this.needsRender=true;}
 zoom(factor){const offset=this.camera.position.clone().sub(this.controls.target),distance=THREE.MathUtils.clamp(offset.length()*factor,this.controls.minDistance,this.controls.maxDistance);offset.setLength(distance);this.camera.position.copy(this.controls.target).add(offset);this.controls.update();this.needsRender=true;}
 snapshot(callback){const ratio=this.renderer.getPixelRatio();this.renderer.setPixelRatio(Math.max(ratio,Math.min(3,2048/this.container.clientHeight)));this.renderer.render(this.scene,this.camera);this.renderer.domElement.toBlob(blob=>{this.renderer.setPixelRatio(ratio);this.needsRender=true;callback(blob);},'image/png');}
 async exportGLB(profile){
  const {GLTFExporter}=await import('./vendor/GLTFExporter.js');
  const count=this.body.geometry.drawRange.count;
  const geom=new THREE.BufferGeometry();for(const key of ['position','normal']){const attr=this.body.geometry.getAttribute(key);geom.setAttribute(key,new THREE.BufferAttribute(attr.array.slice(0,count*attr.itemSize),attr.itemSize));}
  const mat=this.material.clone();mat.wireframe=false;const mesh=new THREE.Mesh(geom,mat);mesh.position.copy(this.body.position);mesh.scale.copy(this.body.scale);mesh.name='Avra mannequin';mesh.userData=profile;
  try{return await new GLTFExporter().parseAsync(mesh,{binary:true,onlyVisible:true});}finally{geom.dispose();mat.dispose();}
 }
}
