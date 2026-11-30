import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { DetailedHuman } from './detailed-human.js?v=preview23';

export class AvatarStudio {
 constructor(container,values){
  this.container=container;this.values={...values};this.type='female';this.color='#ffffff';this.scene=new THREE.Scene();this.needsRender=true;
  this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.setClearColor(0x000000,0);this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.05;
  container.appendChild(this.renderer.domElement);this.renderer.domElement.setAttribute('aria-label','Detailed human avatar. Drag to rotate and scroll to zoom.');
  this.camera=new THREE.PerspectiveCamera(32,1,.01,50);this.camera.position.set(0,1.05,3.6);
  this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.target.set(0,.9,0);this.controls.enableDamping=true;this.controls.enablePan=false;this.controls.minDistance=1.2;this.controls.maxDistance=7;this.controls.minPolarAngle=Math.PI*.2;this.controls.maxPolarAngle=Math.PI*.49;this.controls.autoRotateSpeed=1.1;
  this.controls.addEventListener('change',()=>{this.needsRender=true;});
  this.scene.add(new THREE.HemisphereLight(0xf7f8ff,0x857e93,1.1));
  const key=new THREE.DirectionalLight(0xfff2e4,2.8);key.position.set(-2.5,4,4);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-1.5,right:1.5,top:2.7,bottom:-.5});key.shadow.normalBias=.003;key.shadow.bias=-.0002;this.scene.add(key);
  const fill=new THREE.DirectionalLight(0xd8e3ff,1);fill.position.set(3,2,3);this.scene.add(fill);const rim=new THREE.DirectionalLight(0xffffff,1.7);rim.position.set(1,3,-3);this.scene.add(rim);
  try{const room=new RoomEnvironment(),pmrem=new THREE.PMREMGenerator(this.renderer);try{this.environmentTarget=pmrem.fromScene(room,.06);this.scene.environment=this.environmentTarget.texture;this.scene.environmentIntensity=.35;}finally{room.dispose();pmrem.dispose();}}catch(error){console.warn('Studio reflections are unavailable.',error);}
  const platform=new THREE.Mesh(new THREE.CylinderGeometry(.6,.605,.026,96),new THREE.MeshStandardMaterial({color:0xe3dfeb,roughness:.85}));platform.position.y=-.02;platform.receiveShadow=true;this.scene.add(platform);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.ShadowMaterial({opacity:.17}));floor.rotation.x=-Math.PI/2;floor.position.y=-.035;floor.receiveShadow=true;this.scene.add(floor);
  const guideMaterial=new THREE.LineDashedMaterial({color:0xb0a3c1,dashSize:.016,gapSize:.025,transparent:true,opacity:.5});this.heightLine=new THREE.Line(new THREE.BufferGeometry(),guideMaterial);this.scene.add(this.heightLine);
  this.update(values);this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);this.resize();
  this.ready=DetailedHuman.load().then(model=>{this.model=model;this.scene.add(model.group);model.setColor(this.color);if(this.skinTone)model.setSkinTone(this.skinTone);model.wireframe(!!this.wireframeOn);this.update(this.values);this.resize();return model;});
  const animate=()=>{this.frame=requestAnimationFrame(animate);if(this.analysisBusy)return;const changed=this.controls.update();if(changed||this.needsRender){this.renderer.render(this.scene,this.camera);this.needsRender=false;}};animate();
 }
 fitDistance(){const H=this.values.height/100,fov=this.camera.fov*Math.PI/180;return Math.max(H*1.95,(this.bodyDiameter||H*.65)*.56/(Math.tan(fov/2)*(this.camera.aspect||1)));}
 frameCamera(angle=this.controls.getAzimuthalAngle()){const H=this.values.height/100,r=this.fitDistance();this.camera.position.set(Math.sin(angle)*r,H*.56,Math.cos(angle)*r);this.controls.target.set(0,H*.51,0);this.controls.minDistance=H*.5;this.controls.maxDistance=Math.max(H*3.5,r*1.5);this.controls.update();this.needsRender=true;}
 resize(){const w=this.container.clientWidth,h=this.container.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.frameCamera();}
 update(values){
  const heightChanged=this.values?.height!==values.height;this.values={...values};const H=values.height/100;
  if(this.model){const bounds=this.model.update(values,this.type);this.bodyDiameter=Math.max(bounds.max[0]-bounds.min[0],bounds.max[2]-bounds.min[2]);if(this.garment)this.onGarmentFit?.(this.garment.update(values,this.type,this.model.asset.parts[0]));}
  this.heightLine.geometry.setFromPoints([new THREE.Vector3(-.57,0,0),new THREE.Vector3(-.57,H,0)]);this.heightLine.computeLineDistances();
  if(heightChanged)this.frameCamera();this.needsRender=true;
 }
 setBodyType(type){const next=type==='male'?'male':'female';if(next!==this.type)this.clearFace();this.type=next;this.update(this.values);this.frameCamera();}
 async setFace(face){await this.ready;const type=this.type,map=await DetailedHuman.loadFaceMap(type);if(type!==this.type)throw new Error('The base changed. Match the face again.');this.model.setFace({...face,map});this.update(this.values);this.needsRender=true;}
 clearFace(){if(this.model?.face){this.model.setFace(null);this.update(this.values);}this.needsRender=true;}
 focusFace(){const H=this.values.height/100;this.controls.autoRotate=false;this.controls.minDistance=H*.15;this.controls.target.set(0,H*.919,.03);this.camera.position.set(0,H*.922,H*.43);this.controls.update();this.needsRender=true;}
 setView(view){this.controls.autoRotate=false;this.frameCamera(view==='side'?Math.PI/2:view==='back'?Math.PI:view==='threeQuarter'?Math.PI/5:0);}
 resetCamera(){this.setView('front');}
 setAnalysisBusy(on){this.analysisBusy=on;this.needsRender=true;}
 autoRotate(on){this.controls.autoRotate=on;this.needsRender=true;}
 wireframe(on){this.wireframeOn=on;this.model?.wireframe(on);this.needsRender=true;}
 setColor(color){this.color=color;this.model?.setColor(color);this.needsRender=true;}
 setSkinTone(hex){this.skinTone=hex;this.color='#ffffff';this.model?.setSkinTone(hex);this.needsRender=true;}
 async setGarment(config){await this.ready;const {DetailedGarment}=await import('./garment.js?v=preview23');const next=await DetailedGarment.load(config);try{const fit=next.update(this.values,this.type,this.model.asset.parts[0]);if(!fit.canApply)throw new Error(fit.message);this.clearGarment();this.garment=next;this.scene.add(next.group);this.onGarmentFit?.(fit);this.needsRender=true;return fit;}catch(error){next.dispose();throw error;}}
 clearGarment(){if(this.garment){this.scene.remove(this.garment.group);this.garment.dispose();this.garment=null;}this.needsRender=true;}
 focusGarment(){if(!this.garment?.group.visible)return;const box=new THREE.Box3().setFromObject(this.garment.group),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),tan=Math.tan(this.camera.fov*Math.PI/360),distance=Math.max(size.y*.6/tan,size.x*.6/(tan*this.camera.aspect));this.controls.autoRotate=false;this.controls.minDistance=this.values.height/100*.22;this.controls.target.copy(center);this.camera.position.set(center.x,center.y,center.z+distance);this.controls.update();this.needsRender=true;}
 zoom(factor){const offset=this.camera.position.clone().sub(this.controls.target),distance=THREE.MathUtils.clamp(offset.length()*factor,this.controls.minDistance,this.controls.maxDistance);offset.setLength(distance);this.camera.position.copy(this.controls.target).add(offset);this.controls.update();this.needsRender=true;}
 snapshot(callback){if(!this.model){callback(null);return;}const ratio=this.renderer.getPixelRatio();this.renderer.setPixelRatio(Math.max(ratio,Math.min(3,2048/this.container.clientHeight)));this.renderer.render(this.scene,this.camera);this.renderer.domElement.toBlob(blob=>{this.renderer.setPixelRatio(ratio);this.needsRender=true;callback(blob);},'image/png');}
 async exportGLB(profile){
  await this.ready;const {GLTFExporter}=await import('./vendor/GLTFExporter.js');
  const copy=this.model.group.clone(true);if(this.garment?.group.visible)copy.add(this.garment.group.clone(true));copy.userData={...profile,bodyModel:this.type,assetSource:'MakeHuman Community CC0 base assets'};
  const materials=[];copy.traverse(node=>{if(node.isMesh){node.material=Array.isArray(node.material)?node.material.map(m=>m.clone()):node.material.clone();for(const m of Array.isArray(node.material)?node.material:[node.material]){m.wireframe=false;materials.push(m);}}});
  try{return await new GLTFExporter().parseAsync(copy,{binary:true,onlyVisible:true});}finally{materials.forEach(m=>m.dispose());}
 }
}
