// Hinchada: ~26 000 personas como carteles instanciados (2 triángulos cada una) pintados en CPU una sola vez.
// Tres poses (quietos, aplaudiendo, brazos arriba) elegidas en el shader según la euforia; saltan con el gol.
// Banderas de la barra con tela que ondea (shader de Football Lab).
import { S, lcg, makeCanvas, canvasTex } from './core.js';
import { contour, BOWL, TIERS } from './stadium.js';

const CW = 64, CH = 96, VARS = 8, POSES = 3;
function paintAtlas() {
  const [c, g] = makeCanvas(CW * VARS, CH * POSES), [mc, mg] = makeCanvas(CW * VARS, CH * POSES), r = lcg(77);
  const skins = ['#e9bf9c', '#c98f69', '#8a5a3c', '#f1cfb2', '#a86f4d', '#5e3b28', '#d9a47f', '#b27a55'];
  const hairs = ['#1b1512', '#3b2618', '#6b4a2b', '#111', '#a07a45', '#2a1d15', '#cfcfcf', '#1b1512'];
  for (let v = 0; v < VARS; v++) for (let p = 0; p < POSES; p++) {
    const ox = v * CW, oy = p * CH, cx = ox + CW / 2, skin = skins[v], hair = hairs[v], wide = .9 + (v % 3) * .08;
    const body = (gg, fill, isMask) => {
      gg.fillStyle = fill;
      // torso
      gg.beginPath(); gg.moveTo(cx - 15 * wide, oy + 44); gg.quadraticCurveTo(cx, oy + 37, cx + 15 * wide, oy + 44); gg.lineTo(cx + 13 * wide, oy + 84); gg.lineTo(cx - 13 * wide, oy + 84); gg.closePath(); gg.fill();
      // brazos (manga del color de la camiseta, antebrazo en piel)
      const arm = (sx, ex, ey, hx, hy) => { gg.strokeStyle = fill; gg.lineWidth = 7.5; gg.lineCap = 'round'; gg.beginPath(); gg.moveTo(cx + sx, oy + 47); gg.lineTo(ex, ey); gg.stroke(); if (!isMask) { gg.strokeStyle = skin; gg.lineWidth = 5.5; gg.beginPath(); gg.moveTo(ex, ey); gg.lineTo(hx, hy); gg.stroke(); } };
      if (p === 0) { arm(-14 * wide, cx - 17 * wide, oy + 64, cx - 14, oy + 80); arm(14 * wide, cx + 17 * wide, oy + 64, cx + 14, oy + 80); }
      if (p === 1) { arm(-14 * wide, cx - 16, oy + 62, cx - 2, oy + 54); arm(14 * wide, cx + 16, oy + 62, cx + 2, oy + 55); }
      if (p === 2) { arm(-14 * wide, cx - 21, oy + 30, cx - 25, oy + 10); arm(14 * wide, cx + 21, oy + 30, cx + 25, oy + 10); }
    };
    body(g, '#e8e8e8', false); body(mg, '#ffffff', true);
    // sombreado del torso (luz cenital)
    const sh = g.createLinearGradient(0, oy + 40, 0, oy + 86); sh.addColorStop(0, 'rgba(255,255,255,.15)'); sh.addColorStop(1, 'rgba(0,0,0,.35)'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = sh; g.fillRect(ox, oy + 36, CW, 52); g.globalCompositeOperation = 'source-over';
    // piernas/pantalón y cabeza
    g.fillStyle = r() < .5 ? '#1e2430' : '#3b3f47'; g.fillRect(cx - 12 * wide, oy + 83, 24 * wide, 13);
    g.fillStyle = skin; g.beginPath(); g.ellipse(cx, oy + 28, 8.5, 10, 0, 0, 7); g.fill(); g.fillRect(cx - 3.5, oy + 35, 7, 6);
    g.fillStyle = hair; g.beginPath(); g.ellipse(cx, oy + 23, 9, 6.5 + (v % 2) * 2, 0, Math.PI, 0); g.fill();
    if (v === 3 || v === 6) { g.fillStyle = '#1c1c22'; g.beginPath(); g.ellipse(cx, oy + 21, 10, 6, 0, Math.PI, 0); g.fill(); g.fillRect(cx - 2, oy + 19, 14, 3); }
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(cx - 4, oy + 27, 2, 2); g.fillRect(cx + 2, oy + 27, 2, 2);
  }
  const THREE = S.THREE, t = canvasTex(THREE, c), m = new THREE.CanvasTexture(mc);
  for (const x of [t, m]) { x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; }
  return { t, m };
}

export const crowdU = { uTime: { value: 0 }, uEx: { value: 0 }, uTen: { value: 0 }, uLight: { value: null }, uCam: { value: null }, uFlash: { value: 0 }, uScarf: { value: 0 } };
let fans = null, flagMesh = null;
export function makeCrowd() {
  const THREE = S.THREE, A = paintAtlas(), r = lcg(9182), items = [];
  crowdU.uLight.value = new THREE.Vector3(1, 1, 1); crowdU.uCam.value = new THREE.Vector3();
  const homeA = ['#d4142d', '#d4142d', '#e8e8e8', '#b0101f', '#d4142d'], away = ['#f4f4f4', '#6b4bd6', '#f4f4f4'], neutral = ['#2b2f36', '#4a4f57', '#1d2633', '#6b6b6b', '#d4142d', '#3d5a80', '#1a1a1a'];
  for (const [ti, T] of TIERS.entries()) {
    for (let row = 0; row < T.rows; row++) {
      const d = T.d0 + (row + .55) * T.depth, y = T.y0 + row * T.rise, C = contour(BOWL.hx + d, BOWL.hz + d, BOWL.r + d), step = .6 + ti * .05;
      for (let s = r() * .3; s < C.len; s += step) {
        if ((s % 13.5) < 1.1) continue;
        if (r() < .03) continue;
        // punto sobre el contorno por longitud de arco
        let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C[m].s <= s) lo = m; else hi = m; }
        const a = C[lo], b = C[(lo + 1) % C.length], segL = (lo + 1 < C.length ? b.s : C.len) - a.s, k = segL > 0 ? (s - a.s) / segL : 0;
        const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
        // la esquina alta del fondo oeste es la visitante
        const awaySec = ti === 1 && x < -40 && z < -10;
        const pal = awaySec ? away : r() < .78 ? homeA : neutral;
        const col = new THREE.Color(pal[Math.floor(r() * pal.length)]).multiplyScalar(.7 + r() * .35);
        items.push([x, y, z, col, r(), awaySec ? 1 : 0, Math.floor(r() * VARS)]);
      }
    }
  }
  const N = items.length, base = new THREE.PlaneGeometry(.62, .93); base.translate(0, .465, 0);
  const geo = new THREE.InstancedBufferGeometry(); geo.index = base.index; geo.setAttribute('position', base.getAttribute('position')); geo.setAttribute('uv', base.getAttribute('uv')); geo.instanceCount = N;
  const pos = new Float32Array(N * 4), col = new Float32Array(N * 3), info = new Float32Array(N * 2);
  items.forEach(([x, y, z, c, seed, aw, v], i) => { pos.set([x, y, z, seed], i * 4); col.set([c.r, c.g, c.b], i * 3); info.set([aw, v], i * 2); });
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 4)); geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3)); geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 2));
  const m = new THREE.ShaderMaterial({
    fog: true, transparent: false,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uAtlas: { value: A.t }, uMask: { value: A.m } }]),
    vertexShader: `attribute vec4 aPos;attribute vec3 aCol;attribute vec2 aInfo;uniform float uTime,uEx,uTen,uFlash,uScarf;uniform vec3 uCam;varying vec2 vUv;varying vec3 vCol;varying float vShade,vFlash;
      #include <fog_pars_vertex>
      void main(){
       float seed=aPos.w,away=aInfo.x;float ex=away>.5?0.:uEx;
       float stand=clamp(max(uTen*(.4+.8*seed),ex*1.4-seed*.25),0.,1.);
       float jump=ex*.28*abs(sin(uTime*(5.5+seed*3.)+seed*40.))*step(.35,seed+ex*.5);
       float pose=0.;if(ex>.15+seed*.3)pose=2.;else if(uTen>.55+seed*.4||(ex>.05&&seed>.5))pose=1.;
       if(pose==2.&&fract(uTime*1.3+seed*7.)<.25)pose=1.;
       if(away<.5&&fract(seed*13.7)<.3&&uScarf>.5)pose=2.;
       vec3 base=aPos.xyz+vec3(0.,.38+stand*.42+jump,0.);
       vec3 toC=uCam-base;toC.y=0.;vec3 f=normalize(toC);vec3 rgt=vec3(f.z,0.,-f.x);
       float sway=sin(uTime*(.9+seed)+seed*30.)*.025;
       vec3 wp=base+rgt*(position.x+sway*position.y)+vec3(0.,position.y,0.);
       vec4 mvPosition=viewMatrix*vec4(wp,1.);gl_Position=projectionMatrix*mvPosition;
       vUv=vec2((aInfo.y+uv.x)/8.,(2.-pose+uv.y)/3.);vCol=aCol;vShade=.78+.22*seed;
       float fk=fract(sin(seed*913.7+floor(uTime*11.+seed*5.)*17.13)*43758.55);
       vFlash=uFlash*step(1.-(.0016+.012*ex+.002*uTen),fk);
       #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D uAtlas,uMask;uniform vec3 uLight;varying vec2 vUv;varying vec3 vCol;varying float vShade,vFlash;
      #include <fog_pars_fragment>
      void main(){vec4 a=texture2D(uAtlas,vUv);if(a.a<.45)discard;float mk=texture2D(uMask,vUv).r;
       vec3 c=a.rgb*mix(vec3(1.),vCol*1.25,mk)*vShade*uLight;
       if(vFlash>0.){vec2 lc=fract(vUv*vec2(8.,3.));c+=vec3(9.,8.6,8.)*vFlash*smoothstep(.16,0.,length((lc-vec2(.6,.66))*vec2(1.,1.5)));}
       gl_FragColor=vec4(c,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
       #include <fog_fragment>
      }`,
  });
  Object.assign(m.uniforms, crowdU);
  fans = new THREE.Mesh(geo, m); fans.frustumCulled = false; S.scene.add(fans);
  makeFlags(items.filter(it => it[0] > 55 && !it[5] && Math.abs(it[2]) < 30 && it[1] < 12), r);
  makeScarves(items.filter(it => !it[5] && (it[4] * 13.7) % 1 < .3));
  makeTifo();
  return N;
}

function makeFlags(holders, r) {
  const THREE = S.THREE, pick = holders.filter(() => r() < .08).slice(0, 150), N = pick.length;
  const cloth = new THREE.PlaneGeometry(1.7, 1.1, 14, 4); cloth.translate(.85, 2.45, 0);
  const pole = new THREE.BoxGeometry(.035, 2.0, .035); pole.translate(0, 1.7, 0);
  const pos = [...cloth.toNonIndexed().attributes.position.array, ...pole.toNonIndexed().attributes.position.array];
  const uv = [...cloth.toNonIndexed().attributes.uv.array, ...new Array(pole.toNonIndexed().attributes.position.count * 2).fill(-1)];
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.instanceCount = N;
  const off = new Float32Array(N * 4), c1 = new Float32Array(N * 3), c2 = new Float32Array(N * 3), tmp = new THREE.Color();
  pick.forEach((s, i) => {
    off.set([s[0], s[1], s[2], Math.atan2(-s[0], -s[2]) + (r() - .5) * .6], i * 4);
    tmp.set('#d4142d').convertSRGBToLinear(); c1.set([tmp.r, tmp.g, tmp.b], i * 3); tmp.set(r() < .5 ? '#ffffff' : '#1a1a1a').convertSRGBToLinear(); c2.set([tmp.r, tmp.g, tmp.b], i * 3);
  });
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); geo.setAttribute('aC1', new THREE.InstancedBufferAttribute(c1, 3)); geo.setAttribute('aC2', new THREE.InstancedBufferAttribute(c2, 3));
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: `attribute vec4 aOff;attribute vec3 aC1,aC2;uniform float uTime,uEx;varying vec3 vC1,vC2;varying vec2 vUv;varying float vShade;
     #include <fog_pars_vertex>
     void main(){vec3 p=position;float seed=fract(aOff.w*3.7);float ex=uEx;
      float fr=1.05+seed*.45+ex*1.1,sw=sin(uTime*fr+seed*20.)*(.75+.45*ex);
      if(uv.x>=0.){float lag=p.x*1.9;p.z+=sin(uTime*fr-lag+seed*20.)*p.x*.32*(.8+ex)+sin(uTime*6.3-p.x*5.+seed*9.)*p.x*.06;p.y-=p.x*p.x*.05*(1.-abs(sin(uTime*fr+seed*20.)));}
      float c=cos(sw),s=sin(sw);vec3 piv=vec3(0.,.7,0.);vec3 q=p-piv;q=vec3(q.x*c-q.y*s,q.x*s+q.y*c,q.z);p=q+piv;
      float cr=cos(aOff.w),sr=sin(aOff.w);p=vec3(p.x*cr+p.z*sr,p.y,-p.x*sr+p.z*cr);
      vec4 mvPosition=viewMatrix*vec4(p+aOff.xyz,1.);gl_Position=projectionMatrix*mvPosition;
      vC1=aC1;vC2=aC2;vUv=uv;vShade=.75+.25*sin(p.x*3.+uTime*7.);
      #include <fog_vertex>
     }`,
    fragmentShader: `uniform vec3 uLight;varying vec3 vC1,vC2;varying vec2 vUv;varying float vShade;
     #include <fog_pars_fragment>
     void main(){vec3 c=vUv.x<0.?vec3(.5):(mod(floor(vUv.y*3.),2.)<.5?vC1:vC2);gl_FragColor=vec4(c*vShade*1.5*uLight,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
     #include <fog_fragment>
     }`,
  });
  Object.assign(m.uniforms, { uTime: crowdU.uTime, uEx: crowdU.uEx, uLight: crowdU.uLight });
  flagMesh = new THREE.Mesh(geo, m); flagMesh.frustumCulled = false; S.scene.add(flagMesh);
}
// bufandas en alto: suben con el cántico, bajan con la tensión del tiro y vuelven con el gol
let scarfLvl = 0;
export function updateCrowd(t, cam) {
  const want = Math.max(S.excite > .3 ? 1 : 0, 1 - S.tension * 1.6); scarfLvl += (want - scarfLvl) * .04; crowdU.uScarf.value = scarfLvl;
  if (tifo) tifo.material.uniforms.uTime.value = t;
  crowdU.uTime.value = t; crowdU.uEx.value = S.excite; crowdU.uTen.value = S.tension; crowdU.uCam.value.copy(cam.position);
}

// ---------- bufandas sostenidas con las dos manos sobre la cabeza ----------
function makeScarves(holders) {
  const THREE = S.THREE, N = holders.length; if (!N) return;
  const g = new THREE.PlaneGeometry(1.15, .19, 8, 1);
  const geo = new THREE.InstancedBufferGeometry(); geo.index = g.index; geo.setAttribute('position', g.getAttribute('position')); geo.setAttribute('uv', g.getAttribute('uv')); geo.instanceCount = N;
  const pos = new Float32Array(N * 4), col = new Float32Array(N * 3), tmp = new THREE.Color();
  holders.forEach((it, i) => { pos.set([it[0], it[1], it[2], it[4]], i * 4); tmp.set(i % 5 === 0 ? '#f4f4f4' : '#c8102e').convertSRGBToLinear(); col.set([tmp.r, tmp.g, tmp.b], i * 3); });
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 4)); geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: `attribute vec4 aPos;attribute vec3 aCol;uniform float uTime,uScarf,uEx;uniform vec3 uCam;varying vec3 vCol;varying vec2 vUv;
     #include <fog_pars_vertex>
     void main(){float seed=aPos.w;vec3 base=aPos.xyz+vec3(0.,mix(.2,1.62,uScarf)+.05*sin(uTime*(2.2+seed)+seed*30.)*(1.+uEx*2.),0.);
      vec3 toC=uCam-base;toC.y=0.;vec3 f=normalize(toC);vec3 rgt=vec3(f.z,0.,-f.x);
      float sag=(1.-pow(abs(position.x)/.575,2.))*.05;float sway=sin(uTime*(1.6+seed)+seed*17.)*.12*(.5+uEx);
      vec3 wp=base+rgt*position.x+vec3(0.,position.y-sag+sway*position.x,0.);
      vec4 mvPosition=viewMatrix*vec4(wp,1.);gl_Position=projectionMatrix*mvPosition;vCol=aCol;vUv=uv;
      #include <fog_vertex>
     }`,
    fragmentShader: `uniform vec3 uLight;uniform float uScarf;varying vec3 vCol;varying vec2 vUv;
     #include <fog_pars_fragment>
     void main(){if(uScarf<.05)discard;float st=step(.5,fract(vUv.x*6.));vec3 c=mix(vCol,vec3(.95),st*.85)*(vUv.y>.88||vUv.y<.12?.7:1.)*uLight*1.25;
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
     }`,
  });
  Object.assign(m.uniforms, { uTime: crowdU.uTime, uScarf: crowdU.uScarf, uEx: crowdU.uEx, uCam: crowdU.uCam, uLight: crowdU.uLight });
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; S.scene.add(mesh);
}

// ---------- bandera gigante (tifo) sobre la tribuna detrás del arco: diseño propio, ondas que la recorren ----------
let tifo = null;
function makeTifo() {
  const THREE = S.THREE, [c, g] = makeCanvas(1024, 640);
  g.fillStyle = '#b30f27'; g.fillRect(0, 0, 1024, 640);
  g.fillStyle = '#d4142d'; for (let i = -6; i < 14; i += 2) { g.beginPath(); g.moveTo(i * 90, 0); g.lineTo(i * 90 + 90, 0); g.lineTo(i * 90 + 90 - 260, 640); g.lineTo(i * 90 - 260, 640); g.closePath(); g.fill(); }
  g.strokeStyle = '#ffffff'; g.lineWidth = 26; g.beginPath(); g.arc(512, 300, 190, 0, 7); g.stroke(); g.lineWidth = 8; g.beginPath(); g.arc(512, 300, 150, 0, 7); g.stroke();
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 150px Inter, Arial, sans-serif'; g.fillText('JMD', 512, 300);
  g.font = '900 56px Inter, Arial, sans-serif'; g.fillText('JUNTOS HASTA EL FINAL', 512, 565); g.font = '800 34px Inter, Arial, sans-serif'; g.fillText('HACKATHON 2026', 512, 80);
  const tex = canvasTex(THREE, c);
  const W = 15, H = 10.5, geo = new THREE.PlaneGeometry(W, H, 40, 28);
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uMap: { value: tex } }]),
    vertexShader: `uniform float uTime;varying vec2 vUv;varying float vSh;
     #include <fog_pars_vertex>
     void main(){vUv=uv;vec3 p=position;
      float w=sin(p.y*.9-uTime*1.7)*.34+sin(p.x*.55+p.y*.4-uTime*1.1)*.24+sin(p.x*1.7-uTime*2.3)*.07;
      p.z+=w;vSh=.82+.3*cos(p.y*.9-uTime*1.7);
      vec4 mvPosition=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
     }`,
    fragmentShader: `uniform sampler2D uMap;uniform vec3 uLight;varying vec2 vUv;varying float vSh;
     #include <fog_pars_fragment>
     void main(){vec3 c=texture2D(uMap,vUv).rgb*vSh*uLight;gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
     }`,
  });
  m.uniforms.uLight = crowdU.uLight;
  tifo = new THREE.Mesh(geo, m);
  // sobre las filas 3 a 15 de la tribuna baja del fondo, siguiendo su pendiente (27°), mirando a la cancha
  const slope = Math.atan2(.42, .82);
  tifo.position.set(BOWL.hx + 7.6, 1.35 + 9 * .42 + 2.1, -6); tifo.rotation.order = 'YXZ'; tifo.rotation.y = -Math.PI / 2; tifo.rotation.x = -(Math.PI / 2 - slope);
  S.scene.add(tifo);
}
