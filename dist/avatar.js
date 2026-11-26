import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { MarchingCubes } from './vendor/MarchingCubes.js';

// Smooth union of ellipsoids produces a single watertight, neutral mannequin.
function smoothMin(a,b,k){const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;}
export class AvatarStudio {
 constructor(container,values){
  this.container=container;this.values={...values};this.scene=new THREE.Scene();
  this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.setClearColor(0x000000,0);this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.18;container.appendChild(this.renderer.domElement);this.renderer.domElement.setAttribute('aria-label','3D mannequin. Drag to orbit and scroll to zoom.');
  this.camera=new THREE.PerspectiveCamera(32,1,.01,50);this.camera.position.set(0,1.02,3.6);
  this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.target.set(0,.94,0);this.controls.enableDamping=true;this.controls.enablePan=false;this.controls.minDistance=2.25;this.controls.maxDistance=5.2;this.controls.minPolarAngle=Math.PI*.21;this.controls.maxPolarAngle=Math.PI*.64;this.controls.autoRotateSpeed=1.2;
  this.scene.add(new THREE.HemisphereLight(0xfefbff,0xaaa0b4,2.5));
  const key=new THREE.DirectionalLight(0xfffaff,4);key.position.set(-2,4,4);key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-1.5;key.shadow.camera.right=1.5;key.shadow.camera.top=2.5;key.shadow.camera.bottom=-.5;key.shadow.normalBias=.015;key.shadow.bias=-.0005;this.scene.add(key);
  const fill=new THREE.DirectionalLight(0xc9c8f3,1.5);fill.position.set(3,1,-1);this.scene.add(fill);const rim=new THREE.DirectionalLight(0xffffff,2);rim.position.set(1,3,-3);this.scene.add(rim);
  this.material=new THREE.MeshStandardMaterial({color:0xa7a3be,roughness:.53,metalness:.08});
  this.body=new MarchingCubes(96,this.material,false,false,150000);this.body.isolation=0;this.body.castShadow=true;this.body.receiveShadow=true;this.body.name='Avra neutral mannequin';this.scene.add(this.body);
  const platform=new THREE.Mesh(new THREE.CylinderGeometry(.49,.5,.025,96),new THREE.MeshStandardMaterial({color:0xe4deec,roughness:.85}));platform.position.y=-.019;platform.receiveShadow=true;this.scene.add(platform);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({opacity:.13}));ground.rotation.x=-Math.PI/2;ground.position.y=-.034;ground.receiveShadow=true;this.scene.add(ground);
  const ring=new THREE.Mesh(new THREE.RingGeometry(.39,.391,100),new THREE.MeshBasicMaterial({color:0xc9bfd7,transparent:true,opacity:.4,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=-.004;this.scene.add(ring);
  const lineMat=new THREE.LineDashedMaterial({color:0xb8abc9,dashSize:.018,gapSize:.025,transparent:true,opacity:.6});this.heightLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.43,0,0),new THREE.Vector3(-.43,1.75,0)]),lineMat);this.heightLine.computeLineDistances();this.scene.add(this.heightLine);
  this.caps=[];for(const y of [0,1.75]){const cap=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.455,y,0),new THREE.Vector3(-.405,y,0)]),new THREE.LineBasicMaterial({color:0xb8abc9,transparent:true,opacity:.6}));this.scene.add(cap);this.caps.push(cap);}
  this.update(values);this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);this.resize();
  const animate=()=>{this.frame=requestAnimationFrame(animate);this.controls.update();this.renderer.render(this.scene,this.camera);};animate();
 }
 resize(){const w=this.container.clientWidth,h=this.container.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
 update(v){
  this.values={...v};const H=v.height/100,sc=H/1.75;
  const chestWidth=v.chest/Math.PI/100*1.08,waistWidth=v.waist/Math.PI/100*1.06,hipWidth=v.hips/Math.PI/100*1.08;
  const shoulder=v.shoulders/100,leg=Math.min(H*.55,Math.max(H*.36,v.inseam/100+H*.025)),hipY=leg+.04*sc;
  const shoulderY=H*.815,neckY=H*.866,headY=H*.929,torsoHeight=shoulderY-hipY;
  const parts=[];const ell=(x,y,z,rx,ry,rz,k=.025)=>parts.push({x,y,z,rx,ry,rz,k,min:Math.min(rx,ry,rz)});
  ell(0,headY,0,.086*sc,.12*sc,.093*sc,.018); // head
  ell(0,headY-.043*sc,.031*sc,.066*sc,.064*sc,.07*sc,.025); // jaw
  ell(0,headY+.005*sc,.088*sc,.017*sc,.027*sc,.022*sc,.014); // understated nose
  ell(0,neckY,0,.051*sc,.068*sc,.05*sc,.035);
  ell(0,shoulderY-.04*sc,0,shoulder*.405,.085*sc,chestWidth*.35,.04);
  ell(0,hipY+torsoHeight*.69,0,chestWidth/2,torsoHeight*.36,chestWidth*.37,.045);
  ell(0,hipY+torsoHeight*.32,0,waistWidth/2,torsoHeight*.32,waistWidth*.37,.04);
  ell(0,hipY+.015*sc,-.003*sc,hipWidth/2,.122*sc,hipWidth*.36,.035);
  for(const sign of [-1,1]){
   ell(sign*.087*sc,headY-.004*sc,0,.014*sc,.032*sc,.019*sc,.012); // ears
   const hipX=hipWidth*.23,kneeX=hipX*.91,ankleX=hipX*.91;
   const kneeY=leg*.49;const thighR=hipWidth*.225;
   ell(sign*hipX,hipY-.095*sc,.002*sc,thighR,.155*sc,thighR*1.03,.026);
   ell(sign*((hipX+kneeX)/2),hipY-(hipY-kneeY)*.52,.005*sc,thighR*.8,(hipY-kneeY)*.38,thighR*.83,.03);
   ell(sign*kneeX,kneeY,.012*sc,.052*sc,.065*sc,.054*sc,.025);
   ell(sign*ankleX,kneeY*.59,-.008*sc,.053*sc,kneeY*.36,.064*sc,.028);
   ell(sign*ankleX,.09*sc,0,.033*sc,.09*sc,.037*sc,.023);
   ell(sign*ankleX,.036*sc,.047*sc,.044*sc,.034*sc,.103*sc,.022);
   const sx=shoulder*.5-.052*sc,sy=shoulderY-.025*sc,armLength=v.arm/100;
   const elbowX=sx+armLength*.17,elbowY=sy-armLength*.47,handX=sx+armLength*.29,wristY=sy-armLength*.89;
   ell(sign*sx,sy,0,.067*sc,.077*sc,.065*sc,.04);
   this.addLimb(parts,sign*sx,sy,sign*elbowX,elbowY,.048*sc,.055*sc,.025);
   ell(sign*elbowX,elbowY,-.006*sc,.04*sc,.045*sc,.042*sc,.02);
   this.addLimb(parts,sign*elbowX,elbowY,sign*handX,wristY,.036*sc,.044*sc,.023);
   ell(sign*handX,wristY-.036*sc,.005*sc,.032*sc,.065*sc,.022*sc,.015);
   ell(sign*(handX-.024*sc),wristY-.015*sc,.019*sc,.014*sc,.035*sc,.018*sc,.013);
  }
  const n=this.body.resolution,field=this.body.field;
  this.body.reset();
  this.body.position.y=H*.5;this.body.scale.set(.78,H*.6,.5);
  // Bound checks keep distant ellipsoids out of the expensive distance calculation.
  for(let z=0;z<n;z++){const pz=(z/n*2-1)*.5;for(let y=0;y<n;y++){const py=(y/n*2-1)*H*.6+H*.5;for(let x=0;x<n;x++){
   const px=(x/n*2-1)*.78;let d=.5;
   for(const p of parts){const dx=(px-p.x)/p.rx,dy=(py-p.y)/p.ry,dz=(pz-p.z)/p.rz;if(Math.abs(px-p.x)>p.rx+.12||Math.abs(py-p.y)>p.ry+.12||Math.abs(pz-p.z)>p.rz+.12)continue;const sd=(Math.sqrt(dx*dx+dy*dy+dz*dz)-1)*p.min;d=smoothMin(d,sd,p.k);}
   field[z*n*n+y*n+x]=-d;
  }}}
  this.body.update();
  // The marching-cubes field uses a fixed world height; match the top marker to height.
  this.heightLine.geometry.setFromPoints([new THREE.Vector3(-.43,0,0),new THREE.Vector3(-.43,H,0)]);this.heightLine.computeLineDistances();this.caps[1].position.y=H-1.75;
  if(this.lastHeight!==H){const angle=this.controls?.getAzimuthalAngle()||0;const distance=H*2.07;this.camera?.position.set(Math.sin(angle)*distance,H*.58,Math.cos(angle)*distance);this.controls?.target.set(0,H*.535,0);this.lastHeight=H;}
 }
 addLimb(parts,x1,y1,x2,y2,rx,rz,k){const steps=5;for(let i=0;i<=steps;i++){const t=i/steps,r=rx*(1-.18*t);parts.push({x:x1+(x2-x1)*t,y:y1+(y2-y1)*t,z:0,rx:r,ry:Math.abs(y2-y1)/steps*.85,rz:rz*(1-.25*t),k,min:Math.min(r,Math.abs(y2-y1)/steps*.85,rz*(1-.25*t))});}}
 setView(view){this.controls.autoRotate=false;const r=3.6;this.camera.position.set(view==='side'?r:0,1.02,view==='back'?-r:view==='side'?0:r);this.controls.target.set(0,.94,0);this.controls.update();}
 resetCamera(){this.setView('front');}
 autoRotate(on){this.controls.autoRotate=on;}
 wireframe(on){this.material.wireframe=on;}
 setColor(color){this.material.color.set(color);}
 snapshot(callback){this.renderer.render(this.scene,this.camera);this.renderer.domElement.toBlob(callback,'image/png');}
 async exportGLB(profile){
  const {GLTFExporter}=await import('./vendor/GLTFExporter.js');
  const count=this.body.geometry.drawRange.count;
  const geom=new THREE.BufferGeometry();for(const key of ['position','normal']){const attr=this.body.geometry.getAttribute(key);geom.setAttribute(key,new THREE.BufferAttribute(attr.array.slice(0,count*attr.itemSize),attr.itemSize));}
  const mat=this.material.clone();mat.wireframe=false;const mesh=new THREE.Mesh(geom,mat);mesh.position.copy(this.body.position);mesh.scale.copy(this.body.scale);mesh.name='Avra mannequin';mesh.userData=profile;
  try{return await new GLTFExporter().parseAsync(mesh,{binary:true,onlyVisible:true});}finally{geom.dispose();mat.dispose();}
 }
}
