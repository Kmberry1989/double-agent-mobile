import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const panel = document.getElementById('effectsPanel');
const toggle = document.getElementById('effectsToggle');
const closeButton = document.getElementById('effectsClose');
const modeSelect = document.getElementById('fxMode');
const modelSelect = document.getElementById('modelSelect');
const fxCanvas = document.getElementById('fxCanvas');
const previewCanvas = document.getElementById('modelPreview');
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
addEventListener('resize',()=>{const dpr=Math.min(devicePixelRatio||1,2);fxCanvas.width=Math.round(innerWidth*dpr);fxCanvas.height=Math.round(innerHeight*dpr);if(gl)gl.viewport(0,0,fxCanvas.width,fxCanvas.height);resizePreview();});
previewCanvas.addEventListener('pointerdown',(event)=>{dragX=event.clientX;previewCanvas.setPointerCapture(event.pointerId);});
previewCanvas.addEventListener('pointermove',(event)=>{if(dragX!==null){modelRoot.rotation.y+=(event.clientX-dragX)*.012;dragX=event.clientX;}});
previewCanvas.addEventListener('pointerup',()=>{dragX=null;});
function render(time){
  const dpr=Math.min(devicePixelRatio||1,2);
  if(fxCanvas.width!==Math.round(innerWidth*dpr)||fxCanvas.height!==Math.round(innerHeight*dpr)){
    fxCanvas.width=Math.round(innerWidth*dpr);fxCanvas.height=Math.round(innerHeight*dpr);if(gl)gl.viewport(0,0,fxCanvas.width,fxCanvas.height);
  }
  if(gl&&shaderProgram){gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(shaderProgram);gl.uniform2f(uResolution,fxCanvas.width,fxCanvas.height);gl.uniform1f(uTime,time*.001);gl.uniform1i(uMode,shaderMode);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
  if(!reducedMotion)modelRoot.rotation.y+=.003;
  previewRenderer.render(previewScene,previewCamera);
  requestAnimationFrame(render);
}
requestAnimationFrame(render);
