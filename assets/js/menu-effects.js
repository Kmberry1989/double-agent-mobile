import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const panel = document.getElementById('effectsPanel');
const toggle = document.getElementById('effectsToggle');
const closeButton = document.getElementById('effectsClose');
const modeSelect = document.getElementById('fxMode');
const modelSelect = document.getElementById('modelSelect');
const fxCanvas = document.getElementById('fxCanvas');
const previewCanvas = document.getElementById('modelPreview');
const heroCanvas = document.getElementById('heroScene');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function setPanel(open) {
  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  if (open) resizePreview();
}
toggle.addEventListener('click', () => setPanel(panel.hidden));
closeButton.addEventListener('click', () => { setPanel(false); toggle.focus(); });
addEventListener('keydown', (event) => { if (event.key === 'Escape' && !panel.hidden) setPanel(false); });
modeSelect.addEventListener('change', () => {
  document.body.dataset.effect = modeSelect.value;
  shaderMode = modes[modeSelect.value] || 0;
});

// Full-screen transparent WebGL shader. It composites animated screen-space
// scanlines/grain/tint over the DOM menu without changing or rasterising text.
const gl = fxCanvas.getContext('webgl', { alpha:true, antialias:false, premultipliedAlpha:false });
const modes = { none:0, crt:1, film:2, night:3, thermal:4 };
let shaderMode = 0, shaderProgram = null, uResolution = null, uTime = null, uMode = null;
if (gl) {
  const compile = (type, source) => {
    const shader = gl.createShader(type); gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.warn('Menu shader compile failed:', gl.getShaderInfoLog(shader)); gl.deleteShader(shader); return null; }
    return shader;
  };
  const vs = compile(gl.VERTEX_SHADER, `attribute vec2 aPosition; varying vec2 vUv; void main(){vUv=aPosition*.5+.5;gl_Position=vec4(aPosition,0.,1.);}`);
  const fs = compile(gl.FRAGMENT_SHADER, `
    precision mediump float; varying vec2 vUv; uniform vec2 uResolution; uniform float uTime; uniform int uMode;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){
      vec2 px=vUv*uResolution; float n=hash(floor(px)+floor(uTime*28.));
      float line=.5+.5*sin(px.y*3.14159); float edge=1.-smoothstep(.18,.95,length(vUv-.5));
      vec3 color=vec3(.02,.04,.08); float alpha=0.;
      if(uMode==1){color=vec3(.14,.32,.45);alpha=.085+(1.-line)*.07;}
      else if(uMode==2){color=vec3(.76,.69,.54);alpha=abs(n-.5)*.15+.025;}
      else if(uMode==3){color=vec3(.08,.72,.32);alpha=.12+(1.-line)*.045;}
      else if(uMode==4){float heat=clamp(vUv.y*.82+n*.10,0.,1.);color=mix(vec3(.06,.12,.6),vec3(1.,.28,.06),heat);alpha=.16;}
      alpha*=edge; gl_FragColor=vec4(color,alpha);
    }
  `);
  if (vs && fs) {
    shaderProgram=gl.createProgram(); gl.attachShader(shaderProgram,vs); gl.attachShader(shaderProgram,fs); gl.linkProgram(shaderProgram);
    if (gl.getProgramParameter(shaderProgram,gl.LINK_STATUS)) {
      gl.useProgram(shaderProgram);
      const buffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      const pos=gl.getAttribLocation(shaderProgram,'aPosition'); gl.enableVertexAttribArray(pos); gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
      uResolution=gl.getUniformLocation(shaderProgram,'uResolution'); uTime=gl.getUniformLocation(shaderProgram,'uTime'); uMode=gl.getUniformLocation(shaderProgram,'uMode');
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    } else { console.warn('Menu shader link failed:',gl.getProgramInfoLog(shaderProgram)); shaderProgram=null; }
  }
}

const previewRenderer = new THREE.WebGLRenderer({ canvas:previewCanvas, alpha:true, antialias:true });
previewRenderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
previewRenderer.outputColorSpace=THREE.SRGBColorSpace;
previewRenderer.toneMapping=THREE.ACESFilmicToneMapping;
previewRenderer.shadowMap.enabled=true;previewRenderer.shadowMap.type=THREE.PCFSoftShadowMap;
const previewScene=new THREE.Scene();
const previewCamera=new THREE.PerspectiveCamera(34,1,.01,30); previewCamera.position.set(0,.05,3.4);
previewScene.add(new THREE.HemisphereLight(0xb8d7ff,0x30313c,2.2));
const keyLight=new THREE.DirectionalLight(0xffe2b2,3.4);keyLight.position.set(-2,4,3);keyLight.castShadow=true;keyLight.shadow.mapSize.set(512,512);keyLight.shadow.camera.left=-2.5;keyLight.shadow.camera.right=2.5;keyLight.shadow.camera.top=2.5;keyLight.shadow.camera.bottom=-2.5;keyLight.shadow.camera.updateProjectionMatrix();previewScene.add(keyLight);
const rimLight=new THREE.DirectionalLight(0x78aaff,2.0);rimLight.position.set(2,1,-3);previewScene.add(rimLight);
const previewFloor=new THREE.Mesh(new THREE.PlaneGeometry(8,8),new THREE.MeshStandardMaterial({color:0x111827,roughness:.8}));previewFloor.rotation.x=-Math.PI/2;previewFloor.position.y=-.72;previewFloor.receiveShadow=true;previewScene.add(previewFloor);
const modelRoot=new THREE.Group();previewScene.add(modelRoot);
const loader=new GLTFLoader();
const dracoLoader=new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');
loader.setDRACOLoader(dracoLoader);

// Full-page character tableau. The menu uses the existing story models,
// arranged as a quiet two-shot in a deep, shadowed 3D space. Model loading
// is independent so a missing character never blocks mission navigation.
const heroRenderer=new THREE.WebGLRenderer({canvas:heroCanvas,alpha:true,antialias:true,powerPreference:'low-power'});
heroRenderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
heroRenderer.outputColorSpace=THREE.SRGBColorSpace;
heroRenderer.toneMapping=THREE.ACESFilmicToneMapping;
heroRenderer.toneMappingExposure=1.12;
heroRenderer.shadowMap.enabled=true;heroRenderer.shadowMap.type=THREE.PCFSoftShadowMap;
const heroScene=new THREE.Scene();
heroScene.background=null;
heroScene.fog=new THREE.FogExp2(0x080b12,0.026);
const heroCamera=new THREE.PerspectiveCamera(34,1,.1,40);
const heroOffset=3.2;
heroCamera.position.set(heroOffset,2.35,9.3);heroCamera.lookAt(heroOffset,2.0,0);
heroScene.add(new THREE.HemisphereLight(0xbfd2ee,0x2a2f3a,2.4));
heroScene.add(new THREE.AmbientLight(0x8fa3c4,.65));
// Camera fill so faces/outfits read at every point of the pan/zoom.
const heroFill=new THREE.DirectionalLight(0xfff1dd,1.35);heroFill.position.set(heroOffset-2,3.2,9);heroScene.add(heroFill);
// Face lights: warm on Kyle, cool on Rochelle.
const heroFaceKyle=new THREE.PointLight(0xffd9a8,16,7,1.6);heroFaceKyle.position.set(heroOffset-1.7,2.6,2.6);heroScene.add(heroFaceKyle);
const heroFaceRochelle=new THREE.PointLight(0xbcd4ff,16,7,1.6);heroFaceRochelle.position.set(heroOffset+1.7,2.6,2.6);heroScene.add(heroFaceRochelle);
function makeHeroSpot(color, x, z, targetX, targetY, targetZ, intensity){
  const target=new THREE.Object3D();target.position.set(targetX,targetY,targetZ);heroScene.add(target);
  const spot=new THREE.SpotLight(color,intensity,15,.48,.72,1.2);
  spot.position.set(x,7.4,z);spot.target=target;spot.castShadow=true;
  spot.shadow.mapSize.set(512,512);spot.shadow.camera.near=.35;spot.shadow.camera.far=16;
  spot.shadow.bias=-.00035;spot.shadow.normalBias=.035;spot.shadow.radius=5;
  heroScene.add(spot);
  // A faint cone makes the focused pool legible in the dark set without
  // washing the title or the models out.
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(.07,1.45,6.3,32,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.045,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}));
  const source=new THREE.Vector3(x,7.4,z),destination=new THREE.Vector3(targetX,targetY,targetZ),axis=destination.clone().sub(source);
  beam.position.copy(source).add(destination).multiplyScalar(.5);beam.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());heroScene.add(beam);
  return {spot,beam};
}
const heroWarmSpot=makeHeroSpot(0xffd29a,heroOffset-1.55,2.1,heroOffset-.85,1.55,0,46);
const heroCoolSpot=makeHeroSpot(0x9ab9f1,heroOffset+1.8,-1.1,heroOffset+.95,1.65,-.1,36);
const heroKey=new THREE.DirectionalLight(0xe5d4b3,3.4);heroKey.position.set(heroOffset-1.2,7,5);heroScene.add(heroKey);
const heroRim=new THREE.DirectionalLight(0x6f93c4,5.2);heroRim.position.set(heroOffset+1.3,4,-4);heroScene.add(heroRim);
const heroWarm=new THREE.PointLight(0xd39155,58,13,2);heroWarm.position.set(heroOffset-2.1,2.4,2);heroScene.add(heroWarm);
const heroCold=new THREE.PointLight(0x4a6ea8,62,15,2);heroCold.position.set(heroOffset+1.1,3,-2);heroScene.add(heroCold);
const heroStage=new THREE.Mesh(new THREE.CylinderGeometry(3.4,4.3,.24,48),new THREE.MeshStandardMaterial({color:0x10151d,roughness:.52,metalness:.25}));heroStage.position.y=-.13;heroStage.receiveShadow=true;heroScene.add(heroStage);
heroStage.position.x=heroOffset;
const heroRing=new THREE.Mesh(new THREE.TorusGeometry(3.12,.018,8,80),new THREE.MeshBasicMaterial({color:0x976b37,transparent:true,opacity:.48}));heroRing.rotation.x=Math.PI/2;heroRing.position.set(heroOffset,.005,0);heroScene.add(heroRing);
// WorldGen ballroom set (user supplied scene.blend): the room is a menu
// backdrop only. Its low ceiling and short stair do not match the playable
// ballroom's two-storey geometry, but they create depth behind the close
// character tableau without changing mission paths or collisions.
loader.load('assets/env/menu/ballroom-stage.glb',(gltf)=>{
  const room=gltf.scene;room.scale.setScalar(1.2);
  // The source parquet sits 1.52 m below its authored origin; lift the room
  // so its floor meets the tableau floor while retaining the low ceiling.
  room.position.set(heroOffset,1.84,0);
  room.traverse((object)=>{
    if(!object.isMesh)return;
    object.castShadow=true;object.receiveShadow=true;
    const tint=(material)=>{
      const m=material.clone();
      if(m.color)m.color.multiplyScalar(.62);
      if(m.emissive)m.emissive.multiplyScalar(.62);
      if(m.emissiveIntensity!==undefined)m.emissiveIntensity=Math.min(m.emissiveIntensity,.55);
      return m;
    };
    object.material=Array.isArray(object.material)?object.material.map(tint):tint(object.material);
  });
  heroStage.visible=false;
  heroRing.position.y=.03;
  heroScene.add(room);
},undefined,(error)=>console.warn('Could not load WorldGen menu environment:',error));
for(let i=0;i<5;i++){
  const w=1.25+(i%2)*.75,h=3.4+(i%3)*.7,d=.24;
  const panel=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:i%2?0x101722:0x0c111a,roughness:.9,metalness:.12}));
  panel.position.set(heroOffset+(i-2)*2.0,h*.5-.02,-3.2-(i%2)*.8);heroScene.add(panel);
  const seam=new THREE.Mesh(new THREE.BoxGeometry(.025,h*.82,.03),new THREE.MeshBasicMaterial({color:i===1?0x8c6a43:0x33415a,transparent:true,opacity:i===1?.45:.3}));
  seam.position.set(panel.position.x-w*.42,.12+h*.41,-3.02-(i%2)*.8);heroScene.add(seam);
}
const heroModels=[];
const heroLoader=new FBXLoader();
const heroTextureLoader=new THREE.TextureLoader();
let heroIdleClip=null;
let heroIdleHips=null; // first-frame hips position of the idle clip
function heroHipsTrack(clip){
  return clip.tracks.find((t)=>/Hips\.position$/.test(t.name))||null;
}
function heroNormalizedTracks(hero,clip){
  const tracks=clip.tracks.filter((track)=>{
    const nodeName=track.name.slice(0,track.name.lastIndexOf('.'));
    return !!hero.model.getObjectByName(nodeName);
  });
  if(!heroIdleHips)return tracks;
  return tracks.map((track)=>{
    if(!/Hips\.position$/.test(track.name))return track;
    const values=Float32Array.from(track.values);
    const dx=heroIdleHips[0]-values[0],dy=heroIdleHips[1]-values[1],dz=heroIdleHips[2]-values[2];
    for(let i=0;i<values.length;i+=3){values[i]+=dx;values[i+1]+=dy;values[i+2]+=dz;}
    const t=track.clone();t.values=values;return t;
  });
}
function heroReveal(hero){ if(hero.idleReady&&hero.textureReady)hero.root.visible=true; }
function applyHeroIdle(hero){
  if(!heroIdleClip||hero.mixer||!hero.model)return;
  hero.mixer=new THREE.AnimationMixer(hero.model);
  const tracks=heroNormalizedTracks(hero,heroIdleClip);
  const clip=new THREE.AnimationClip(heroIdleClip.name,heroIdleClip.duration,tracks);
  const action=hero.mixer.clipAction(clip);action.setLoop(THREE.LoopRepeat,Infinity);action.play();
  hero.currentAction=action;hero.gestureT=3+Math.random()*5+(heroModels.length*4);hero.gesturing=0;
  hero.mixer.update(0.001);hero.idleReady=true;heroReveal(hero); // reveal posed+textured, never T-pose/gray
  hero.procedural=false;
}
const heroAnimLoader=new FBXLoader();
heroAnimLoader.load('assets/animations/Standing_Idle.fbx',(fbx)=>{
  heroIdleClip=fbx.animations?.[0]||null;
  if(heroIdleClip){const ht=heroHipsTrack(heroIdleClip);if(ht)heroIdleHips=[ht.values[0],ht.values[1],ht.values[2]];}
  for(const hero of heroModels)applyHeroIdle(hero);
},undefined,(error)=>console.warn('Could not load main menu idle animation:',error));
// Menu character gestures (Kyle, 2026-12-27): heroes cycle between
// idle and social clips, staggered so they are never both gesturing
// constantly — one moves, the other holds, then they trade.
const HERO_GESTURES=['Talking_2','Talking_4','Agreeing','Acknowledging','Being_Cocky_2','Happy_Hand_Gesture','Weight_Shift','Looking','Looking_Down','Relieved_Sigh','Head_Nod_Yes_2','Sarcastic_Head_Nod','Quick_Informal_Bow','Dismissing_Gesture','Idle_Transition','Neck_Stretching'];
const heroGestureClips={};
for(const name of HERO_GESTURES){
  heroAnimLoader.load('assets/animations/'+name+'.fbx',(fbx)=>{
    if(fbx.animations?.[0])heroGestureClips[name]=fbx.animations[0];
  },undefined,()=>{});
}
function heroPlayClip(hero,clip,loop){
  if(!hero.mixer||!clip)return false;
  hero.actions=hero.actions||{};
  const key=clip.name+(loop?'|loop':'|once');
  let action=hero.actions[key];
  if(!action){
    const tracks=heroNormalizedTracks(hero,clip);
    if(!tracks.length)return false;
    action=hero.mixer.clipAction(new THREE.AnimationClip(clip.name,clip.duration,tracks));
    action.setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,loop?Infinity:1);
    action.clampWhenFinished=!loop;
    hero.actions[key]=action;
  }
  if(hero.currentAction===action)return true;
  const FADE=.7;
  action.reset();action.setEffectiveWeight(1);action.fadeIn(FADE).play();
  if(hero.currentAction)hero.currentAction.fadeOut(FADE);
  hero.currentAction=action;
  return true;
}
function loadHero(path,texturePath,x,scale,turn){
  heroLoader.load(path,(fbx)=>{
    const root=new THREE.Group(), actor=new THREE.Group();
    const model=fbx;model.traverse((o)=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;}});
    root.add(actor);actor.add(model);
    const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
    model.position.sub(center);actor.scale.setScalar(scale/(size.y||1));
    root.position.set(heroOffset+x,Math.max(0,scale*.5),0);root.rotation.y=turn;root.visible=false;heroScene.add(root);
    const hero={root,actor,model,mixer:null,phase:x*1.7,procedural:true};heroModels.push(hero);
    if(heroIdleClip)applyHeroIdle(hero);
    heroTextureLoader.load(texturePath,(texture)=>{
      texture.colorSpace=THREE.SRGBColorSpace;
      model.traverse((o)=>{if(!o.isMesh)return;o.material=new THREE.MeshStandardMaterial({map:texture,roughness:.76,metalness:.12});o.material.needsUpdate=true;});
      hero.textureReady=true;heroReveal(hero);
    },undefined,(error)=>{console.warn('Could not load main menu character texture:',texturePath,error);hero.textureReady=true;heroReveal(hero);});
  },undefined,(error)=>console.warn('Could not load main menu character:',path,error));
}
loadHero('assets/characters/Kyle_combat.fbx','assets/characters/textures/tactical_combat_suit_3d_model_basecolor.JPEG',-.85,3.8,.20);
loadHero('assets/characters/Rochelle_combat.fbx','assets/characters/textures/cyberpunk_warrior_3d_model_basecolor.JPEG',.85,3.8,-.20);
let heroTime=0;
const heroCamBase={x:0.35,y:2.35,z:9.3,lookX:0.35,lookY:2.0};
function resizeHero(){
  const w=innerWidth,h=innerHeight;
  heroRenderer.setSize(w,h,false);heroCamera.aspect=w/h;
  heroCamera.fov=w/h<.8?42:34;
  heroCamBase.x=w/h<.8?heroOffset:0.35;heroCamBase.z=w/h<.8?12.4:9.3;heroCamBase.lookX=heroCamBase.x;
  heroCamera.position.set(heroCamBase.x,heroCamBase.y,heroCamBase.z);
  heroCamera.lookAt(heroCamBase.lookX,heroCamBase.lookY,0);heroCamera.updateProjectionMatrix();
}
// Artistic camera drift (Kyle, 2026-12-27): slow pan across the set
// and gentle zoom in/out, independent of the standing characters.
// Long eased cycles, small amplitudes — cinematic, never nauseating,
// menu UI (DOM, above the canvas) always readable and clickable.
const MENU_CAM_PAN_PERIOD=46, MENU_CAM_ZOOM_PERIOD=34;
function updateHeroCamera(t){
  const pan=Math.sin(t*Math.PI*2/MENU_CAM_PAN_PERIOD);
  const zoom=Math.sin(t*Math.PI*2/MENU_CAM_ZOOM_PERIOD+1.3);
  const lift=Math.sin(t*Math.PI*2/58+.6);
  heroCamera.position.set(
    heroCamBase.x+pan*1.15,
    heroCamBase.y+lift*.28,
    heroCamBase.z-zoom*1.5);
  heroCamera.lookAt(heroCamBase.lookX+pan*.55,heroCamBase.lookY+lift*.12,0);
}
resizeHero();
let currentModel=null, modelRequest=0, dragX=null, spin=0;
function loadModel(file){
  const request=++modelRequest;
  loader.load(`assets/weapons/${file}`,(gltf)=>{
    if(request!==modelRequest)return;
    modelRoot.clear();
    const model=gltf.scene, box=new THREE.Box3().setFromObject(model), size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
    currentModel=new THREE.Group();currentModel.add(model);model.position.sub(center);
    const max=Math.max(size.x,size.y,size.z)||1;currentModel.scale.setScalar(1.65/max);
    currentModel.traverse((object)=>{if(object.isMesh){object.castShadow=true;object.receiveShadow=true;}});
    modelRoot.add(currentModel);
  },undefined,(error)=>{if(request===modelRequest)console.warn('Could not load menu weapon preview:',file,error);});
}
modelSelect.addEventListener('change',()=>loadModel(modelSelect.value));
loadModel(modelSelect.value);
function resizePreview(){
  const rect=previewCanvas.getBoundingClientRect();
  if(rect.width<1||rect.height<1)return;
  previewRenderer.setSize(rect.width,rect.height,false);previewCamera.aspect=rect.width/rect.height;previewCamera.updateProjectionMatrix();
}
new ResizeObserver(resizePreview).observe(previewCanvas);
addEventListener('resize',()=>{const dpr=Math.min(devicePixelRatio||1,2);fxCanvas.width=Math.round(innerWidth*dpr);fxCanvas.height=Math.round(innerHeight*dpr);if(gl)gl.viewport(0,0,fxCanvas.width,fxCanvas.height);resizePreview();resizeHero();});
previewCanvas.addEventListener('pointerdown',(event)=>{dragX=event.clientX;previewCanvas.setPointerCapture(event.pointerId);});
previewCanvas.addEventListener('pointermove',(event)=>{if(dragX!==null){modelRoot.rotation.y+=(event.clientX-dragX)*.012;dragX=event.clientX;}});
previewCanvas.addEventListener('pointerup',()=>{dragX=null;});
let lastRender=0;
function render(time){
  const dt=Math.min(.05,Math.max(0,(time-lastRender)/1000));lastRender=time;heroTime+=dt;
  const dpr=Math.min(devicePixelRatio||1,2);
  if(fxCanvas.width!==Math.round(innerWidth*dpr)||fxCanvas.height!==Math.round(innerHeight*dpr)){
    fxCanvas.width=Math.round(innerWidth*dpr);fxCanvas.height=Math.round(innerHeight*dpr);if(gl)gl.viewport(0,0,fxCanvas.width,fxCanvas.height);
  }
  if(gl&&shaderProgram){gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(shaderProgram);gl.uniform2f(uResolution,fxCanvas.width,fxCanvas.height);gl.uniform1f(uTime,time*.001);gl.uniform1i(uMode,shaderMode);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
  if(!reducedMotion)modelRoot.rotation.y+=.003;
  previewRenderer.render(previewScene,previewCamera);
  if(!reducedMotion){
    for(const hero of heroModels){
      if(hero.mixer){
        hero.mixer.update(dt);
        // Staggered gesture cycle: idle a while, gesture once, idle.
        hero.gestureT=(hero.gestureT??6)-dt;
        if(hero.gestureT<=0){
          if(hero.gesturing>0){ hero.gesturing=0;heroPlayClip(hero,heroIdleClip,true);hero.gestureT=5+Math.random()*7; }
          else{
            const names=Object.keys(heroGestureClips);
            const other=heroModels.find(h=>h!==hero);
            if(names.length&&!(other&&other.gesturing>0)){
              const clip=heroGestureClips[names[Math.floor(Math.random()*names.length)]];
              if(heroPlayClip(hero,clip,false)){ hero.gesturing=1;hero.gestureT=Math.max(1.2,Math.min(clip.duration,7)-.7); }
              else hero.gestureT=3;
            }else hero.gestureT=2.5; // partner is gesturing — hold idle
          }
        }
      }
      else hero.actor.position.y=Math.sin(heroTime*.82+hero.phase)*.035;
      hero.root.rotation.y+=(hero.phase<0?-.002:.002)+Math.sin(heroTime*.24+hero.phase)*.0008;
    }
    updateHeroCamera(heroTime);
    heroWarm.intensity=54+Math.sin(heroTime*.55)*4;
    heroCold.intensity=58+Math.sin(heroTime*.4+1.2)*5;
    heroWarmSpot.spot.intensity=44+Math.sin(heroTime*.43)*2.5;
    heroCoolSpot.spot.intensity=34+Math.sin(heroTime*.37+1.1)*2;
    heroWarmSpot.beam.material.opacity=.043+Math.sin(heroTime*.43)*.006;
    heroCoolSpot.beam.material.opacity=.041+Math.sin(heroTime*.37+1.1)*.005;
    heroStage.rotation.y=Math.sin(heroTime*.12)*.035;
    heroRing.rotation.z=Math.sin(heroTime*.12)*.08;
  }
  heroRenderer.render(heroScene,heroCamera);
  requestAnimationFrame(render);
}
requestAnimationFrame(render);
