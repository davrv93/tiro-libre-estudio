// Césped reglamentario 105 × 68 con líneas pintadas en el shader (sin texturas de líneas), franjas de corte,
// desgaste, espuma del árbitro (barrera y balón) y briznas instanciadas solo alrededor del foco de la cámara.
// Algoritmo heredado de Football Lab (pitch.js), escalado a cancha de 11.
import { S, lcg, mix, makeCanvas, canvasTex } from './core.js';

export const LINE_GLSL = `
float pitchLineDist(vec2 p){
 float ax=abs(p.x),az=abs(p.y),d=1e3;
 if(ax<=52.56)d=min(d,abs(az-34.));
 if(az<=34.06)d=min(d,abs(ax-52.5));
 if(az<=34.)d=min(d,abs(p.x));
 d=min(d,abs(length(p)-9.15));
 if(az<=20.16)d=min(d,abs(ax-36.));
 if(ax>=36.&&ax<=52.5)d=min(d,abs(az-20.16));
 if(az<=9.16)d=min(d,abs(ax-47.));
 if(ax>=47.&&ax<=52.5)d=min(d,abs(az-9.16));
 if(ax<36.)d=min(d,abs(length(vec2(ax-41.5,p.y))-9.15));
 if(ax<=52.5&&az<=34.)d=min(d,abs(length(vec2(ax-52.5,az-34.))-1.));
 d=min(d,max(0.,length(vec2(ax-41.5,p.y))-.11));
 d=min(d,max(0.,length(p)-.15));
 return d;
}
float mowBand(float x){return mod(floor((x+52.5)/5.25),2.)*2.-1.;}
float sprayDist(vec2 p,vec2 ball,vec2 wa,vec2 wb){
 vec2 ab=wb-wa;float t=clamp(dot(p-wa,ab)/max(dot(ab,ab),1e-4),0.,1.);
 float dl=length(p-wa-ab*t);
 float dc=abs(length(p-ball)-.62);
 return min(dl,dc);
}
`;

function grassTextures(renderer) {
  const N = 512, [c, g] = makeCanvas(N, N), r = lcg(314159);
  g.fillStyle = '#5a8a40'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 900; i++) { const x = r() * N, y = r() * N, rad = 6 + r() * 28, gr = g.createRadialGradient(x, y, 0, x, y, rad), lt = r() > .5; gr.addColorStop(0, lt ? 'rgba(150,190,90,.16)' : 'rgba(30,70,25,.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
  for (let i = 0; i < 90000; i++) { const x = r() * N, y = r() * N, v = r(); g.strokeStyle = v > .66 ? 'rgba(196,222,128,.20)' : v > .33 ? 'rgba(18,72,26,.22)' : 'rgba(96,140,58,.22)'; g.lineWidth = .35 + r() * .7; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 2.4, y - 1 - r() * 3.4); g.stroke(); }
  const THREE = S.THREE, map = canvasTex(THREE, c, { repeat: true, aniso: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
  const src = g.getImageData(0, 0, N, N).data, [nc, ng] = makeCanvas(N, N), out = ng.createImageData(N, N), H = (x, y) => src[(((y + N) % N) * N + ((x + N) % N)) * 4 + 1] / 255;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (H(x + 1, y) - H(x - 1, y)) * 2.2, dy = (H(x, y + 1) - H(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4; out.data[i] = (-dx / l * .5 + .5) * 255; out.data[i + 1] = (-dy / l * .5 + .5) * 255; out.data[i + 2] = (1 / l * .5 + .5) * 255; out.data[i + 3] = 255; }
  ng.putImageData(out, 0, 0); const normal = new THREE.CanvasTexture(nc); normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  const [mc, mg] = makeCanvas(256, 256), r3 = lcg(777); mg.fillStyle = '#808080'; mg.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 340; i++) { const x = r3() * 256, y = r3() * 256, rad = 10 + r3() * 46, gr = mg.createRadialGradient(x, y, 0, x, y, rad), v = r3() > .5 ? 255 : 0; gr.addColorStop(0, `rgba(${v},${v},${v},.10)`); gr.addColorStop(1, 'rgba(128,128,128,0)'); mg.fillStyle = gr; mg.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
  const macro = new THREE.CanvasTexture(mc); macro.wrapS = macro.wrapT = THREE.RepeatWrapping;
  return { map, normal, macro };
}

export const spray = { ball: null, wa: null, wb: null, on: null };
let grassMat = null;

export function makePitch() {
  const THREE = S.THREE, t = grassTextures(S.renderer);
  t.map.repeat.set(32, 21); t.normal.repeat.copy(t.map.repeat);
  const gm = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(.5, .5), color: '#e2f2dc', roughness: .93, metalness: 0 });
  spray.ball = { value: new THREE.Vector2(27, 5) }; spray.wa = { value: new THREE.Vector2(36, 3) }; spray.wb = { value: new THREE.Vector2(36, 6) }; spray.on = { value: 1 };
  gm.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uMacro: { value: t.macro }, uSB: spray.ball, uSA: spray.wa, uSW: spray.wb, uSOn: spray.on });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos=(modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;uniform sampler2D uMacro;uniform vec2 uSB,uSA,uSW;uniform float uSOn;' + LINE_GLSL).replace('#include <map_fragment>', `#include <map_fragment>
     vec2 wp=vWPos.xz;vec3 vdir=normalize(cameraPosition-vWPos);
     float inField=step(abs(wp.x),52.5)*step(abs(wp.y),34.);
     float band=mowBand(wp.x)*mix(.55,1.,inField);
     diffuseColor.rgb*=1.0+band*(0.085+0.11*abs(vdir.x));
     float mac=texture2D(uMacro,wp/70.0).r,mac2=texture2D(uMacro,wp/23.0+.37).r;
     diffuseColor.rgb*=mix(.84,1.14,mac)*mix(.94,1.06,mac2);
     float wearG=exp(-pow(length(vec2(abs(wp.x)-51.,wp.y*.55)),2.)/8.)+.5*exp(-pow(length(vec2(abs(wp.x)-41.5,wp.y)),2.)/1.4)+.3*exp(-dot(wp,wp)/5.);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.27,.17)*(.8+.4*mac2),clamp(wearG*(.3+.45*mac2),0.,.6));
     float ld=pitchLineDist(wp),fw=length(fwidth(wp))*.7,lw=max(.06,fw*.75),aa=fw*.9+.002,lm=(1.-smoothstep(lw-aa,lw+aa,ld))*(.84+.16*mac2)*clamp(.06/lw*1.8,.6,1.);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.92,.86),lm);
     float sd=sprayDist(wp,uSB,uSA,uSW),sw=max(.05,fwidth(sd)*.8),foam=(1.-smoothstep(sw-.02,sw+.02,sd))*uSOn;
     foam*=.75+.25*sin(wp.x*61.+wp.y*47.)*sin(wp.x*23.-wp.y*71.);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.97,.98,.96),clamp(foam,0.,1.));`);
  };
  grassMat = gm;
  const q = new THREE.Mesh(new THREE.PlaneGeometry(126, 86), gm); q.rotation.x = -Math.PI / 2; S.scene.add(q);
  makeBlades();
}

let blades = null;
export const BLADE_COUNT = { ahorro: 0, normal: 26000, alta: 60000 };
function makeBlades() {
  const THREE = S.THREE, COUNT = 60000, SIZE = 22;
  const base = new THREE.BufferGeometry(); base.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, -.32, .5, 0, .32, .5, 0, 0, 1, 0], 3)); base.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const geo = new THREE.InstancedBufferGeometry(); geo.index = base.index; geo.setAttribute('position', base.getAttribute('position')); geo.instanceCount = BLADE_COUNT.normal;
  const inst = new Float32Array(COUNT * 4), r = lcg(4498); for (let i = 0; i < COUNT; i++) { inst[i * 4] = r(); inst[i * 4 + 1] = r(); inst[i * 4 + 2] = r() * 6.283; inst[i * 4 + 3] = .55 + r() * .75; }
  geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4));
  const m = new THREE.ShaderMaterial({
    fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uSize: { value: SIZE }, uFocus: { value: new THREE.Vector2() }, uLight: { value: new THREE.Vector3(1, 1, 1) }, uBall: { value: new THREE.Vector3() } }]),
    vertexShader: `uniform float uTime,uSize;uniform vec2 uFocus;uniform vec3 uBall;attribute vec4 aInst;varying vec3 vCol;varying float vLine;varying float vH;
     #include <fog_pars_vertex>
     ${LINE_GLSL}
     void main(){
      vec2 rel=fract((aInst.xy*uSize-uFocus)/uSize+.5)-.5;vec2 p=uFocus+rel*uSize;
      float fade=1.-smoothstep(.30,.5,length(rel));
      float s=aInst.w*fade,h=position.y,c=cos(aInst.z),sn=sin(aInst.z);
      vec3 lp=vec3(position.x*.013*c,position.y*.045,position.x*.013*sn)*s;
      float w=sin(uTime*1.55+p.x*.31+p.y*.17)*.65+sin(uTime*2.9-p.x*.93+p.y*.61)*.35;
      vec2 bend=vec2(.75,.35)*(.3+.25*w);
      vec2 d=p-uBall.xz;float l=length(d);if(uBall.y<.3&&l<.25){bend+=d/(l+.03)*(.25-l)*6.;}
      float bl=length(bend);lp.xz+=bend*h*h*.1*s;lp.y*=1.-.42*clamp(bl*h*.5,0.,1.);
      vec4 mvPosition=viewMatrix*vec4(p.x+lp.x,lp.y,p.y+lp.z,1.);gl_Position=projectionMatrix*mvPosition;
      float band=mowBand(p.x);vec3 vd=normalize(cameraPosition-vec3(p.x,0.,p.y));
      float hv=fract(sin(dot(aInst.xy,vec2(12.99,78.23)))*43758.5);
      vec3 root=vec3(.050,.115,.030),tip=vec3(.155,.300,.075)*(.85+.3*hv);
      vCol=mix(root,tip,h)*(1.+band*(.05+.08*abs(vd.x)))*1.3;
      vLine=1.-smoothstep(.05,.09,pitchLineDist(p));vH=h;
      #include <fog_vertex>
     }`,
    fragmentShader: `uniform vec3 uLight;varying vec3 vCol;varying float vLine;varying float vH;
     #include <fog_pars_fragment>
     void main(){vec3 c=mix(vCol,vec3(.70,.74,.68)*(.7+.3*vH),vLine)*uLight;gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
     #include <fog_fragment>
     }`,
  });
  blades = new THREE.Mesh(geo, m); blades.frustumCulled = false; S.scene.add(blades);
}
export function setBladeQuality(q) { if (!blades) return; const n = BLADE_COUNT[q] ?? BLADE_COUNT.normal; blades.geometry.instanceCount = n; blades.visible = n > 0; }
export function setBladeLight(r, g, b) { if (blades) blades.material.uniforms.uLight.value.set(r, g, b); }
export function updatePitch(t, focusX, focusZ, ball) {
  if (!blades) return; const u = blades.material.uniforms;
  u.uTime.value = t; u.uFocus.value.set(focusX, focusZ); u.uBall.value.set(ball.x, ball.y, ball.z);
}
