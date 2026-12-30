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

// Full-page character tableau (Kyle, 2026-12-28): Kyle and Rochelle
// stand back to back in a held pose — no gesture cycling — while the
// camera orbits them in closeup against a psychedelic shifting
// animated background. Model loading is independent so a missing
// character never blocks mission navigation.
const heroRenderer=new THREE.WebGLRenderer({canvas:heroCanvas,alpha:true,antialias:true,powerPreference:'low-power'});
heroRenderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
heroRenderer.outputColorSpace=THREE.SRGBColorSpace;
heroRenderer.toneMapping=THREE.ACESFilmicToneMapping;
heroRenderer.toneMappingExposure=1.12;
heroRenderer.shadowMap.enabled=true;heroRenderer.shadowMap.type=THREE.PCFSoftShadowMap;
const heroScene=new THREE.Scene();
heroScene.background=null;
const heroCamera=new THREE.PerspectiveCamera(34,1,.1,60);
const heroOffset=3.2; // heroes stand right of the title/cards on desktop
const HERO_CENTER=new THREE.Vector3(heroOffset,2.55,0);
heroScene.add(new THREE.HemisphereLight(0xbfd2ee,0x2a2f3a,2.4));
heroScene.add(new THREE.AmbientLight(0x8fa3c4,.65));
// Camera fill follows the orbit so the camera-facing side always
// reads — faces/outfits stay bright at every point of the circle.
const heroFill=new THREE.DirectionalLight(0xfff1dd,1.5);
heroFill.target.position.copy(HERO_CENTER);
heroScene.add(heroFill);heroScene.add(heroFill.target);
// Face lights: warm on Kyle's side, cool on Rochelle's.
const heroFaceKyle=new THREE.PointLight(0xffd9a8,16,8,1.6);heroFaceKyle.position.set(heroOffset-2.4,2.6,2.8);heroScene.add(heroFaceKyle);
const heroFaceRochelle=new THREE.PointLight(0xbcd4ff,16,8,1.6);heroFaceRochelle.position.set(heroOffset+2.4,2.6,-2.8);heroScene.add(heroFaceRochelle);
function makeHeroSpot(color, x, z, targetX, targetY, targetZ, intensity){
  const target=new THREE.Object3D();target.position.set(targetX,targetY,targetZ);heroScene.add(target);
  const spot=new THREE.SpotLight(color,intensity,15,.48,.72,1.2);
  spot.position.set(x,7.4,z);spot.target=target;spot.castShadow=true;
  spot.shadow.mapSize.set(512,512);spot.shadow.camera.near=.35;spot.shadow.camera.far=16;
  spot.shadow.bias=-.00035;spot.shadow.normalBias=.035;spot.shadow.radius=5;
  heroScene.add(spot);
  // A faint cone makes the focused pool legible without washing the
  // title or the models out.
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(.07,1.45,6.3,32,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.045,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}));
  const source=new THREE.Vector3(x,7.4,z),destination=new THREE.Vector3(targetX,targetY,targetZ),axis=destination.clone().sub(source);
  beam.position.copy(source).add(destination).multiplyScalar(.5);beam.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());heroScene.add(beam);
  return {spot,beam};
}
const heroWarmSpot=makeHeroSpot(0xffd29a,heroOffset-2.3,2.4,heroOffset-1.25,1.55,.4,46);
const heroCoolSpot=makeHeroSpot(0x9ab9f1,heroOffset+2.5,-1.4,heroOffset+1.25,1.65,-.4,36);
const heroKey=new THREE.DirectionalLight(0xe5d4b3,3.4);heroKey.position.set(heroOffset-1.2,7,5);heroScene.add(heroKey);
const heroRim=new THREE.DirectionalLight(0x6f93c4,5.2);heroRim.position.set(heroOffset+1.3,4,-4);heroScene.add(heroRim);
// Accent practicals — their colors drift with the psychedelic cycle.
const heroWarm=new THREE.PointLight(0xd39155,58,13,2);heroWarm.position.set(heroOffset-2.1,2.4,2);heroScene.add(heroWarm);
const heroCold=new THREE.PointLight(0x4a6ea8,62,15,2);heroCold.position.set(heroOffset+1.1,3,-2);heroScene.add(heroCold);
const heroRing=new THREE.Mesh(new THREE.TorusGeometry(2.65,.018,8,80),new THREE.MeshBasicMaterial({color:0x976b37,transparent:true,opacity:.48}));heroRing.rotation.x=Math.PI/2;heroRing.position.set(heroOffset,.03,0);heroScene.add(heroRing);

// Psychedelic shifting background (Kyle, 2026-12-28): one procedural
// shader on a curved cyclorama + floor — domain-warped plasma flowing
// through a spy-noir palette (deep purple, magenta, teal, gold).
// Smooth continuous shifts only, no strobe; luminance is held down
// so the heroes' silhouettes and lit faces pop against it.
// Reduced motion gets the same field frozen.
const PSYCHE_UNIFORMS={uTime:{value:0},uFloor:{value:0}};
const psycheVertex=`
  varying vec3 vWorld;
  void main(){
    vec4 wp=modelMatrix*vec4(position,1.0);
    vWorld=wp.xyz;
    gl_Position=projectionMatrix*viewMatrix*wp;
  }`;
const psycheFragment=`
  precision highp float;
  varying vec3 vWorld;
  uniform float uTime;
  uniform float uFloor;
  vec3 palette(float t){
    // Cosine palette tuned to deep purple -> magenta -> teal -> gold.
    vec3 a=vec3(0.30,0.16,0.38);
    vec3 b=vec3(0.42,0.30,0.40);
    vec3 c=vec3(1.0,0.85,0.65);
    vec3 d=vec3(0.75,0.45,0.15);
    return a+b*cos(6.28318*(c*t+d));
  }
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    vec2 u=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
               mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);
  }
  float fbm(vec2 p){
    float v=0.0,a=0.55;
    for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(17.3,9.1);a*=0.5;}
    return v;
  }
  void main(){
    vec3 rel=vWorld-vec3(${heroOffset.toFixed(1)},0.0,0.0);
    // Seamless around the cyclorama: angle + height on the wall,
    // planar distance/angle on the floor.
    float ang=atan(rel.z,rel.x);
    vec2 p=mix(vec2(ang*1.6,rel.y*0.32),
               vec2(ang*1.6,length(rel.xz)*0.30),uFloor);
    float t=uTime*0.045;
    // Domain warp: the field folds into itself, liquid and slow.
    vec2 warp=vec2(fbm(p+vec2(t*1.4,t*0.7)),
                   fbm(p+vec2(5.2-t*0.9,1.3+t*1.1)));
    float flow=fbm(p+warp*2.6+vec2(-t*1.8,t*1.2));
    float bands=0.5+0.5*sin((flow*5.2+warp.x*2.2-t*2.6)*3.14159);
    vec3 col=palette(flow*0.85+warp.y*0.35+t*0.55);
    col*=0.42+0.62*bands;                    // flowing light bands
    col+=vec3(0.55,0.38,0.12)*pow(bands,6.0)*0.35; // gold crest glints
    // Hold luminance down behind the heroes; floor dimmer + radial fade.
    float dim=mix(0.78,0.42,uFloor);
    float fade=mix(1.0,clamp(1.15-length(rel.xz)*0.055,0.15,1.0),uFloor);
    float horizon=mix(clamp(1.12-abs(rel.y-2.6)*0.075,0.30,1.0),1.0,uFloor);
    gl_FragColor=vec4(col*dim*fade*horizon,1.0);
  }`;
function makePsycheMaterial(isFloor){
  return new THREE.ShaderMaterial({
    uniforms:{uTime:PSYCHE_UNIFORMS.uTime,uFloor:{value:isFloor?1:0}},
    vertexShader:psycheVertex,fragmentShader:psycheFragment,
    side:isFloor?THREE.FrontSide:THREE.BackSide,depthWrite:false});
}
const psycheWall=new THREE.Mesh(new THREE.CylinderGeometry(15,15,13,48,1,true),makePsycheMaterial(false));
psycheWall.position.set(heroOffset,4.6,0);psycheWall.renderOrder=-2;psycheWall.frustumCulled=false;heroScene.add(psycheWall);
const psycheFloor=new THREE.Mesh(new THREE.CircleGeometry(15,48),makePsycheMaterial(true));
psycheFloor.rotation.x=-Math.PI/2;psycheFloor.position.set(heroOffset,0,0);psycheFloor.renderOrder=-1;psycheFloor.frustumCulled=false;heroScene.add(psycheFloor);
// Soft grounding shadow under the pair (shader floor can't take the
// spot shadow map): one radial-gradient disc, drawn once.
{
  const c=document.createElement('canvas');c.width=c.height=128;
  const g=c.getContext('2d'),grad=g.createRadialGradient(64,64,4,64,64,62);
  grad.addColorStop(0,'rgba(0,0,0,0.55)');grad.addColorStop(0.65,'rgba(0,0,0,0.30)');grad.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=grad;g.fillRect(0,0,128,128);
  const blob=new THREE.Mesh(new THREE.CircleGeometry(2.55,40),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));
  blob.rotation.x=-Math.PI/2;blob.position.set(heroOffset,0.015,0);blob.renderOrder=0;heroScene.add(blob);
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
    // Pin hips X/Z to the idle mark for every keyframe — root motion
    // must never walk a hero off their spot (Kyle, 2026-12-27).
    // Hips Y: scale deviation by the clip's unit factor, anchored at
    // the hero's own bind hips height, so feet stay planted and
    // heroes never bob through the floor (Kyle, 2026-12-27).
    const values=Float32Array.from(track.values);
    let yRef=-Infinity;
    for(let i=1;i<values.length;i+=3)if(values[i]>yRef)yRef=values[i];
    const unitScale=Math.abs(yRef)>1e-6?Math.abs(heroIdleHips[1]/yRef):1;
    const anchorY=(typeof hero.bindHipsY==='number')?hero.bindHipsY:heroIdleHips[1];
    const MAX_HIPS_DEV=0.045; // model units (~0.17 scene units at hero scale)
    for(let i=0;i<values.length;i+=3){
      values[i]=heroIdleHips[0];
      const dev=(values[i+1]-yRef)*unitScale;
      values[i+1]=anchorY+Math.max(-MAX_HIPS_DEV,Math.min(MAX_HIPS_DEV,dev));
      values[i+2]=heroIdleHips[2];
    }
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
  hero.mixer.update(0.001);hero.idleReady=true;heroReveal(hero); // reveal posed+textured, never T-pose/gray
  hero.procedural=false;
}
const heroAnimLoader=new FBXLoader();
heroAnimLoader.load('assets/animations/Standing_Idle.fbx',(fbx)=>{
  heroIdleClip=fbx.animations?.[0]||null;
  if(heroIdleClip){const ht=heroHipsTrack(heroIdleClip);if(ht)heroIdleHips=[ht.values[0],ht.values[1],ht.values[2]];}
  for(const hero of heroModels)applyHeroIdle(hero);
},undefined,(error)=>console.warn('Could not load main menu idle animation:',error));
function loadHero(path,texturePath,x,z,scale,turn){
  heroLoader.load(path,(fbx)=>{
    const root=new THREE.Group(), actor=new THREE.Group();
    const model=fbx;model.traverse((o)=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;}});
    root.add(actor);actor.add(model);
    const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
    model.position.sub(center);actor.scale.setScalar(scale/(size.y||1));
    root.position.set(heroOffset+x,Math.max(0,scale*.5),z);root.rotation.y=turn;root.visible=false;heroScene.add(root);
    const hero={root,actor,model,mixer:null,procedural:true,markX:heroOffset+x,markY:Math.max(0,scale*.5),markZ:z,baseTurn:turn};heroModels.push(hero);
    // Capture bind hips height before any animation applies — the floor
    // anchor for hips-Y normalization (see heroNormalizedTracks).
    model.traverse((o)=>{if(/Hips$/.test(o.name)&&typeof hero.bindHipsY!=='number')hero.bindHipsY=o.position.y;});
    if(heroIdleClip)applyHeroIdle(hero);
    heroTextureLoader.load(texturePath,(texture)=>{
      texture.colorSpace=THREE.SRGBColorSpace;
      model.traverse((o)=>{if(!o.isMesh)return;o.material=new THREE.MeshStandardMaterial({map:texture,roughness:.76,metalness:.12});o.material.needsUpdate=true;});
      hero.textureReady=true;heroReveal(hero);
    },undefined,(error)=>{console.warn('Could not load main menu character texture:',texturePath,error);hero.textureReady=true;heroReveal(hero);});
  },undefined,(error)=>console.warn('Could not load main menu character:',path,error));
}
// Back to back, a few steps apart (Kyle, 2026-12-29): Kyle faces
// camera-side turned a touch, Rochelle faces away turned the other
// way, centers ~1.32 m apart (hero height 3.8 units = 1.8 m, so
// 2.78 units between marks) with clear floor between them, both
// reading in the orbiting closeup. Held Standing_Idle only — the
// camera and background carry the motion now. (Neither combat model
// carries weapon meshes, so nothing is invented for their hands.)
loadHero('assets/characters/Kyle_combat.fbx','assets/characters/textures/tactical_combat_suit_3d_model_basecolor.JPEG',-1.32,.44,3.8,.32); // menu-heroes-few-steps-apart
loadHero('assets/characters/Rochelle_combat.fbx','assets/characters/textures/cyberpunk_warrior_3d_model_basecolor.JPEG',1.32,-.44,3.8,Math.PI-.32);
let heroTime=0;
// Orbiting closeup camera (Kyle, 2026-12-28): slow full 360° orbit
// around the back-to-back pair, upper bodies/faces prominent, gentle
// radius breathing and vertical drift so it feels cinematic, not
// mechanical. On desktop the look target is offset along the camera's
// right vector so the pair stays right of the title/cards at every
// point of the circle; portrait centers them (canvas is dimmed there).
const MENU_ORBIT_PERIOD=38;      // seconds per full orbit
const MENU_ORBIT_RADIUS=10.2;     // closeup distance (desktop), widened so the few-steps pair fits right of the cards
const MENU_ORBIT_RADIUS_PORTRAIT=11.5;
const MENU_ORBIT_START=0.55;     // opening three-quarter angle
let heroPortrait=false;
function resizeHero(){
  const w=innerWidth,h=innerHeight;
  heroRenderer.setSize(w,h,false);heroCamera.aspect=w/h;
  heroPortrait=w/h<.8;
  heroCamera.fov=heroPortrait?42:34;
  heroCamera.updateProjectionMatrix();
  updateHeroCamera(heroTime);
}
const _camRight=new THREE.Vector3(),_lookTarget=new THREE.Vector3();
function updateHeroCamera(t){
  const angle=MENU_ORBIT_START+(reducedMotion?0:t*Math.PI*2/MENU_ORBIT_PERIOD);
  const breathe=reducedMotion?0:Math.sin(t*Math.PI*2/47+1.0)*.5;
  const radius=(heroPortrait?MENU_ORBIT_RADIUS_PORTRAIT:MENU_ORBIT_RADIUS)+breathe;
  const lift=reducedMotion?0:Math.sin(t*Math.PI*2/53+.6)*.45;
  heroCamera.position.set(
    HERO_CENTER.x+Math.sin(angle)*radius,
    2.95+lift,
    HERO_CENTER.z+Math.cos(angle)*radius);
  // Screen-space offset: shift the look target left of the pair so
  // they compose right-of-center on desktop, all the way around.
  _camRight.set(Math.cos(angle),0,-Math.sin(angle));
  const sideOffset=heroPortrait?0:2.65*radius/MENU_ORBIT_RADIUS; // scales with breathing so the pair holds its screen spot
  _lookTarget.copy(HERO_CENTER).addScaledVector(_camRight,-sideOffset);
  _lookTarget.y=2.55+(reducedMotion?0:Math.sin(t*Math.PI*2/61+.3)*.10);
  heroCamera.lookAt(_lookTarget);
  // Fill light rides with the camera.
  heroFill.position.copy(heroCamera.position).y+=2.2;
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
      if(hero.mixer)hero.mixer.update(dt); // held idle only — no cycling
      // Root pinned to its mark, facing fixed: back to back, held.
      hero.root.rotation.y=hero.baseTurn;
      hero.root.position.set(hero.markX,hero.markY,hero.markZ);
    }
    PSYCHE_UNIFORMS.uTime.value=heroTime;
    updateHeroCamera(heroTime);
    // Accent practicals drift through the psychedelic palette.
    heroWarm.color.setHSL((heroTime*.008+.08)%1,.72,.55);
    heroCold.color.setHSL((heroTime*.008+.55)%1,.72,.55);
    heroWarm.intensity=54+Math.sin(heroTime*.55)*4;
    heroCold.intensity=58+Math.sin(heroTime*.4+1.2)*5;
    heroWarmSpot.spot.intensity=44+Math.sin(heroTime*.43)*2.5;
    heroCoolSpot.spot.intensity=34+Math.sin(heroTime*.37+1.1)*2;
    heroWarmSpot.beam.material.opacity=.043+Math.sin(heroTime*.43)*.006;
    heroCoolSpot.beam.material.opacity=.041+Math.sin(heroTime*.37+1.1)*.005;
    heroRing.rotation.z=Math.sin(heroTime*.12)*.08;
  }
  heroRenderer.render(heroScene,heroCamera);
  requestAnimationFrame(render);
}
requestAnimationFrame(render);
