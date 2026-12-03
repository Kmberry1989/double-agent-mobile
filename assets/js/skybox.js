// Lightweight procedural cube skyboxes for outdoor mission levels.
export function createSkybox(THREE, preset = 'courtyard') {
  const themes = {
    courtyard: { zenith:[0.035,0.075,0.10], horizon:[0.22,0.29,0.29], low:[0.10,0.16,0.18], cloud:[0.28,0.35,0.34], cloudStrength:0.25, stars:0.08, moon:0.02 },
    halloween: { zenith:[0.012,0.018,0.055], horizon:[0.13,0.15,0.25], low:[0.06,0.08,0.15], cloud:[0.23,0.21,0.32], cloudStrength:0.34, stars:0.9, moon:1.0 },
    mall: { zenith:[0.08,0.10,0.16], horizon:[0.35,0.26,0.19], low:[0.19,0.15,0.13], cloud:[0.39,0.31,0.26], cloudStrength:0.20, stars:0.10, moon:0.0 },
  };
  const p = themes[preset] || themes.courtyard;
  const material = new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false, depthTest:false,
    uniforms:{
      uZenith:{value:new THREE.Color(...p.zenith)}, uHorizon:{value:new THREE.Color(...p.horizon)},
      uLow:{value:new THREE.Color(...p.low)}, uCloud:{value:new THREE.Color(...p.cloud)},
      uCloudStrength:{value:p.cloudStrength}, uStars:{value:p.stars}, uMoon:{value:p.moon},
      uMoonDir:{value:new THREE.Vector3(-0.38,0.34,-0.86).normalize()},
    },
    vertexShader:`varying vec3 vDirection; void main(){ vDirection=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader:`
      varying vec3 vDirection;
      uniform vec3 uZenith,uHorizon,uLow,uCloud,uMoonDir;
      uniform float uCloudStrength,uStars,uMoon;
      float hash31(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
      float noise3(vec3 p){
        vec3 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
        float a=mix(hash31(i),hash31(i+vec3(1,0,0)),f.x);
        float b=mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x);
        float c=mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x);
        float e=mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x);
        return mix(mix(a,b,f.y),mix(c,e,f.y),f.z);
      }
      void main(){
        vec3 d=normalize(vDirection);
        vec3 sky=d.y<0.0?mix(uLow,uHorizon,smoothstep(-0.18,0.02,d.y)):mix(uHorizon,uZenith,smoothstep(0.02,0.72,d.y));
        float cloudBand=exp(-pow(d.y*2.7,2.0));
        float clouds=smoothstep(0.48,0.76,noise3(d*13.0+vec3(0.0,1.8,0.0)))*cloudBand;
        sky=mix(sky,uCloud,clouds*uCloudStrength);
        float star=step(0.9978,hash31(floor(d*320.0)))*step(0.035,d.y)*smoothstep(0.0,0.22,d.y);
        sky+=vec3(0.7,0.78,1.0)*star*uStars;
        float md=dot(d,normalize(uMoonDir));
        float moonDisc=smoothstep(0.99925,0.99972,md), moonHalo=pow(max(md,0.0),72.0)*0.12;
        sky+=vec3(0.95,0.93,0.82)*(moonDisc*uMoon+moonHalo*uMoon);
        gl_FragColor=vec4(sky,1.0);
      }
    `,
  });
  const cube=new THREE.Mesh(new THREE.BoxGeometry(500,500,500),material);
  cube.name=`ProceduralSkybox-${preset}`; cube.frustumCulled=false; cube.renderOrder=-1000;
  return cube;
}
