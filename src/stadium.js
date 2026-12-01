// Estadio tipo «bowl»: dos bandejas continuas que siguen un rectángulo redondeado (sin esquinas vacías), anillo LED
// entre bandejas, techo con franja de focos, vallas LED, arcos con red por shader que se deforma, banderines.
// Pocas mallas grandes (pocas llamadas de dibujo) y materiales Lambert: casi nada de GPU.
import { S, P, lcg, makeCanvas, canvasTex, on } from './core.js';

// ---------- contorno: rectángulo redondeado con el mismo número de puntos por tramo en cualquier desfase ----------
const NX = 64, NZ = 40, NC = 12;
export function contour(hx, hz, r) {
  const pts = [], cx = hx - r, cz = hz - r;
  const push = (x, z, nx, nz) => pts.push({ x, z, nx, nz });
  const straight = (x0, z0, x1, z1, nx, nz, n) => { for (let i = 0; i < n; i++) { const t = i / n; push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, nx, nz); } };
  const arc = (ox, oz, a0, n) => { for (let i = 0; i < n; i++) { const a = a0 + (Math.PI / 2) * i / n, c = Math.cos(a), s = Math.sin(a); push(ox + c * r, oz + s * r, c, s); } };
  straight(cx, hz, -cx, hz, 0, 1, NX); arc(-cx, cz, Math.PI / 2, NC);
  straight(-hx, cz, -hx, -cz, -1, 0, NZ); arc(-cx, -cz, Math.PI, NC);
  straight(-cx, -hz, cx, -hz, 0, -1, NX); arc(cx, -cz, Math.PI * 1.5, NC);
  straight(hx, -cz, hx, cz, 1, 0, NZ); arc(cx, cz, 0, NC);
  let s = 0; for (let i = 0; i < pts.length; i++) { pts[i].s = s; const n = pts[(i + 1) % pts.length]; s += Math.hypot(n.x - pts[i].x, n.z - pts[i].z); }
  pts.len = s; return pts;
}
const ring = d => contour(BOWL.hx + d, BOWL.hz + d, BOWL.r + d);
export const BOWL = { hx: 60.5, hz: 41.5, r: 15 };
export const TIERS = [
  { d0: 0, y0: 1.35, rows: 20, depth: .82, rise: .42 },
  { d0: 13.2, y0: 13.4, rows: 15, depth: .9, rise: .64 },
];

// Geometría de franjas entre dos contornos: cada vértice con color propio.
class Strip {
  constructor() { this.p = []; this.c = []; this.uv = []; this.i = []; }
  band(A, ya, B, yb, colFn, uvFn) {
    const n = A.length, base = this.p.length / 3;
    for (let k = 0; k <= n; k++) {
      const a = A[k % n], b = B[k % n], s = k === n ? A.len : a.s;
      this.p.push(a.x, ya, a.z, b.x, yb, b.z);
      const ca = colFn(a, s, 0), cb = colFn(b, s, 1); this.c.push(...ca, ...cb);
      if (uvFn) this.uv.push(...uvFn(s, 0), ...uvFn(s, 1)); else this.uv.push(0, 0, 0, 0);
    }
    for (let k = 0; k < n; k++) { const v = base + k * 2; this.i.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
  }
  mesh(mat) {
    const THREE = S.THREE, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); S.scene.add(m); return m;
  }
}
const hex = h => { const c = new S.THREE.Color(h); return [c.r, c.g, c.b]; };
const isAisle = s => (s % 13.5) < .95;

export function makeStands() {
  const THREE = S.THREE, mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const seat = hex('#8e1621'), seat2 = hex('#7a121c'), riser = hex('#3a3d42'), aisle = hex('#6d7177'), wall = hex('#23262b'), dark = hex('#15171a');
  const st = new Strip();
  for (const T of TIERS) {
    // muro frontal
    const front = ring(T.d0);
    st.band(front, T === TIERS[0] ? 0 : T.y0 - 2.2, front, T.y0, () => wall);
    for (let r = 0; r < T.rows; r++) {
      const A = ring(T.d0 + r * T.depth), B = ring(T.d0 + (r + 1) * T.depth), y = T.y0 + r * T.rise;
      st.band(A, y, B, y, (p, s) => isAisle(s) ? aisle : r % 2 ? seat : seat2);
      st.band(B, y, B, y + T.rise, (p, s) => isAisle(s) ? aisle : riser);
    }
    const back = ring(T.d0 + T.rows * T.depth), yb = T.y0 + T.rows * T.rise;
    st.band(back, yb, back, yb + (T === TIERS[0] ? 1.2 : 4.5), () => dark);
  }
  // muro exterior y suelo bajo la bandeja superior (cierra la vista entre bandejas)
  const lb = TIERS[0], lbBack = lb.d0 + lb.rows * lb.depth, lbTop = lb.y0 + lb.rows * lb.rise;
  st.band(ring(lbBack), lbTop + 1.2, ring(TIERS[1].d0), TIERS[1].y0 - 2.2, () => dark);
  st.mesh(mat);
  makeFascia();
  makeRoof();
}

// ---------- anillo LED entre bandejas ----------
let fasciaTex = null;
function makeFascia() {
  const THREE = S.THREE, T = TIERS[1], R = ring(T.d0 - .02);
  const [c, g] = makeCanvas(2048, 64); g.fillStyle = '#05070a'; g.fillRect(0, 0, 2048, 64);
  const items = [['JMD LEARNING', '#ffffff'], ['HACKATHON 2026', '#ffd23f'], ['FÍSICA DEL BALÓN', '#7fe3ff'], ['EFECTO MAGNUS', '#ffffff'], ['IA EN EL DEPORTE', '#9dff6b']];
  g.font = '800 34px Inter, Arial, sans-serif'; g.textBaseline = 'middle'; let x = 30, i = 0;
  while (x < 2048) { const [t, col] = items[i++ % items.length]; g.fillStyle = col; g.fillText(t, x, 34); x += g.measureText(t).width + 26; g.fillStyle = '#c3122b'; g.fillRect(x, 26, 14, 14); x += 40; }
  fasciaTex = canvasTex(THREE, c, { repeat: true }); fasciaTex.repeat.set(R.len / 60, 1);
  const st = new Strip(); st.band(R, T.y0 - 2.1, R, T.y0 - .35, () => [1, 1, 1], (s, k) => [s / R.len, k]);
  const m = st.mesh(new THREE.MeshBasicMaterial({ map: fasciaTex, vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
  m.material.color.setScalar(.85); fasciaMat = m.material;
}
let fasciaMat = null;
/** Brillo de pantallas y focos: con posproceso suben por encima de 1 para que el bloom los haga resplandecer. */
export function setGlow(k) { S.glow = k; if (fasciaMat) fasciaMat.color.setScalar(.85 * k); setStadiumNight(S.night); }

// ---------- techo con franja de focos ----------
export const lamps = [];
let glowTexC = null;
export function glowTex() {
  if (glowTexC) return glowTexC; const [c, g] = makeCanvas(128, 128), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.15, 'rgba(255,246,225,.8)'); r.addColorStop(.45, 'rgba(255,230,190,.16)'); r.addColorStop(1, 'rgba(255,220,180,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); glowTexC = canvasTex(S.THREE, c); return glowTexC;
}
let roofMesh = null, lampStrip = null;
function makeRoof() {
  const THREE = S.THREE, T = TIERS[1], back = T.d0 + T.rows * T.depth + 1.5, yb = T.y0 + T.rows * T.rise + 4.5;
  const inner = 4.5, yi = yb + 1.2;
  const st = new Strip(), under = hex('#2c3036'), top = hex('#9aa3a8');
  st.band(ring(inner), yi, ring(back), yb, () => under);
  st.band(ring(inner), yi + .9, ring(back), yb + 1.4, () => top);
  st.band(ring(inner), yi, ring(inner), yi + .9, () => hex('#d9dde0'));
  roofMesh = st.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  // franja de focos bajo el borde del techo
  const L = ring(inner + .7), [c, g] = makeCanvas(512, 16); g.fillStyle = '#20242a'; g.fillRect(0, 0, 512, 16);
  for (let x = 4; x < 512; x += 16) { g.fillStyle = '#fffaf0'; g.fillRect(x, 3, 11, 10); }
  const tex = canvasTex(THREE, c, { repeat: true }); tex.repeat.set(L.len / 40, 1);
  const s2 = new Strip(); s2.band(L, yi - .05, ring(inner + 2.2), yi - .12, () => [1, 1, 1], (s, k) => [s / L.len, k]);
  lampStrip = s2.mesh(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
  // halos de los focos (aditivos, solo de noche)
  const step = Math.floor(L.length / 44);
  for (let i = 0; i < L.length; i += step) {
    const p = L[i], sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#fff0d6', transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sp.position.set(p.x, yi - .4, p.z); sp.scale.set(13, 6, 1); S.scene.add(sp); lamps.push(sp);
  }
}
export function setStadiumNight(on) {
  for (const s of lamps) s.visible = on;
  if (lampStrip) lampStrip.material.color.setScalar((on ? 1.4 : .6) * (on ? S.glow || 1 : 1));
}

// ---------- vallas LED ----------
const boards = [];
let normalTex = null, goalTex = null;
function ledTexture(lines, bg, fg, font = 40) {
  const [c, g] = makeCanvas(2048, 64); g.fillStyle = bg; g.fillRect(0, 0, 2048, 64); g.font = `900 ${font}px Inter, Arial, sans-serif`; g.textBaseline = 'middle';
  let x = 20, i = 0; while (x < 2048) { const t = lines[i % lines.length]; g.fillStyle = fg[i % fg.length]; i++; g.fillText(t, x, 34); x += g.measureText(t).width + 80; }
  return canvasTex(S.THREE, c, { repeat: true });
}
export function makeBoards() {
  const THREE = S.THREE;
  normalTex = ledTexture(['JMD LEARNING', 'HACKATHON 2026', 'FÚTBOL Y FÍSICA', 'VELOCIDAD · GIRO · CURVA', 'JUEGO LIMPIO'], '#0a0d14', ['#ffffff', '#ffd23f', '#7fe3ff', '#ffffff', '#9dff6b']);
  goalTex = ledTexture(['¡GOOOOL!'], '#c3122b', ['#ffffff', '#ffe14a'], 46);
  const mat = new THREE.MeshBasicMaterial({ map: normalTex, toneMapped: false }), back = new THREE.MeshLambertMaterial({ color: '#111317' });
  const mk = (x, z, w, rotY) => {
    const g = new THREE.PlaneGeometry(w, .9), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / 34);
    const ob = new THREE.Mesh(g, mat); ob.position.set(x, .55, z); ob.rotation.y = rotY; ob.rotateX(-.12); S.scene.add(ob);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 1, .12), back); b.position.set(x, .5, z); b.rotation.y = rotY; b.translateZ(-.1); S.scene.add(b);
    boards.push(ob);
  };
  for (const s of [-1, 1]) mk(0, s * (P.hw + 5.2), 100, s < 0 ? 0 : Math.PI);
  for (const s of [-1, 1]) for (const z of [-17.5, 17.5]) mk(s * (P.hl + 4.6), z, 28, s < 0 ? Math.PI / 2 : -Math.PI / 2);
  for (const s of [-1, 1]) mk(s * (P.hl + 6.6), 0, 7.2, s < 0 ? Math.PI / 2 : -Math.PI / 2);
  boards.mat = mat;
  on('goal', () => { S.goalFlash = 7; });
}
export function updateBoards(t, dt) {
  const m = boards.mat; if (!m) return;
  if (S.goalFlash > 0) { S.goalFlash -= dt; if (m.map !== goalTex) { m.map = goalTex; m.needsUpdate = true; } m.color.setScalar((Math.floor(t * 5) % 2 ? 1 : .55) * (S.glow || 1)); }
  else { if (m.map !== normalTex) { m.map = normalTex; m.needsUpdate = true; } m.color.setScalar(S.glow || 1); }
  m.map.offset.x = (t * .05) % 1;
  if (fasciaTex) fasciaTex.offset.x = (-t * .012) % 1;
}

// ---------- arcos: postes redondeados y red por shader (sin aliasing) que se infla donde pega el balón ----------
export const nets = [];
export function makeGoals() {
  const THREE = S.THREE, pole = new THREE.MeshStandardMaterial({ color: '#f7f9fa', roughness: .3 });
  const bar = (a, b, r) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), v = B.clone().sub(A); const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, v.length(), 16), pole); m.position.copy(A).add(B).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); S.scene.add(m); };
  const netMat = (w, h) => new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uImp: { value: new THREE.Vector4(0, 0, 0, 0) }, uSize: { value: new THREE.Vector2(w, h) }, uSign: { value: 1 }, uLit: { value: 1 } }]),
    vertexShader: `uniform vec4 uImp;uniform float uSign;varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){vUv=uv;vec4 wp=modelMatrix*vec4(position,1.);float d=length(wp.xyz-uImp.xyz);
       float k=uImp.w*exp(-d*d/1.9);float kc=uImp.w*exp(-d*d/.35);wp.x+=uSign*(k*.95+kc*.45);wp.y-=k*.22;wp.z+=(uImp.z-wp.z)*kc*.25;
       vec4 mvPosition=viewMatrix*wp;gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec2 uSize;uniform float uLit;varying vec2 vUv;
      #include <fog_pars_fragment>
      void main(){vec2 g=vUv*uSize/.12;vec2 f=abs(fract(g)-.5);vec2 w=fwidth(g);
       vec2 l=smoothstep(vec2(.5)-w*1.2-.016,vec2(.5)-.016+w*.2,f);
       float line=max(l.x,l.y);float dens=clamp(max(w.x,w.y)*1.6,0.,1.);
       float a=mix(line,.42,dens)*.8;if(a<.01)discard;
       gl_FragColor=vec4(vec3(.95,.96,.97)*uLit,a);
      #include <colorspace_fragment>
      #include <fog_fragment>
      }`,
  });
  for (const sg of [-1, 1]) {
    const x = sg * P.hl, bx = x + sg * P.netD, h = P.goalH, w2 = P.gw2, R = .06;
    for (const z of [-w2 - R, w2 + R]) bar([x + sg * R, 0, z], [x + sg * R, h + R, z], R);
    bar([x + sg * R, h + R, -w2 - R * 2], [x + sg * R, h + R, w2 + R * 2], R);
    for (const z of [-w2 - R, w2 + R]) { bar([x + sg * R, h + R, z], [bx, h * .92, z], .025); bar([bx, h * .92, z], [bx, 0, z], .025); }
    bar([bx, 0, -w2 - R], [bx, 0, w2 + R], .025);
    const parts = [];
    const add = (geo, m) => { const ob = new THREE.Mesh(geo, m); ob.renderOrder = 2; S.scene.add(ob); parts.push(ob); };
    const back = new THREE.PlaneGeometry(2 * w2 + .1, h * .92, 36, 12); back.rotateY(Math.PI / 2); back.translate(bx, h * .46, 0);
    const mb = netMat(2 * w2, h); mb.uniforms.uSign.value = sg; add(back, mb);
    const roofG = new THREE.BufferGeometry(), rp = [], ru = [], ri = [], NXr = 8, NZr = 36;
    for (let i = 0; i <= NXr; i++) for (let j = 0; j <= NZr; j++) { const u = i / NXr, v = j / NZr; rp.push(x + sg * (R + u * (P.netD - R)), h + R - u * (h + R - h * .92) - Math.sin(u * Math.PI) * .06, -w2 + v * 2 * w2); ru.push(u, v); }
    for (let i = 0; i < NXr; i++) for (let j = 0; j < NZr; j++) { const a = i * (NZr + 1) + j, b = a + NZr + 1; ri.push(a, b, a + 1, a + 1, b, b + 1); }
    roofG.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); roofG.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); roofG.setIndex(ri);
    const mr = netMat(P.netD, 2 * w2); mr.uniforms.uSign.value = sg; add(roofG, mr);
    for (const z of [-w2 - R, w2 + R]) {
      const sideG = new THREE.BufferGeometry(), sp = [], su = [], si = [], A = 10, B = 12;
      for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { const u = i / A, v = j / B, top = h + R - u * (h + R - h * .92); sp.push(x + sg * (R + u * (P.netD - R)), v * top, z); su.push(u, v); }
      for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j, b = a + B + 1; si.push(a, b, a + 1, a + 1, b, b + 1); }
      sideG.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sideG.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); sideG.setIndex(si);
      const ms = netMat(P.netD, h); ms.uniforms.uSign.value = sg; add(sideG, ms);
    }
    nets.push({ sign: sg, parts, imp: new THREE.Vector4(), amp: 0, vel: 0 });
  }
}
/** Estado de la red: punto de impacto y abombamiento (lo calcula la jugada en función del tiempo, así las repeticiones lo reproducen igual). */
export function setNet(sign, x, y, z, w) { const n = nets.find(n => n.sign === sign); if (!n) return; n.imp.set(x, y, z, w); for (const p of n.parts) p.material.uniforms.uImp.value.copy(n.imp); }
export function setNetLight(v) { for (const n of nets) for (const p of n.parts) p.material.uniforms.uLit.value = v; }

// ---------- banderines de córner ----------
const flags = [];
export function makeCornerFlags() {
  const THREE = S.THREE, r = lcg(11);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(sx * P.hl, 0, sz * P.hw);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, 1.55, 6), new THREE.MeshLambertMaterial({ color: '#f2f2ea' })); p.position.y = .775; g.add(p);
    const fg = new THREE.PlaneGeometry(.45, .32, 8, 1); fg.translate(.225, 0, 0);
    const f = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ color: '#d4142d', side: THREE.DoubleSide })); f.position.y = 1.38; g.add(f); S.scene.add(g);
    flags.push({ f, base: Float32Array.from(fg.attributes.position.array), ph: r() * 6 });
  }
}
export function updateFlags(t) {
  for (const fl of flags) { const pa = fl.f.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const x = fl.base[i * 3]; pa.array[i * 3 + 2] = Math.sin(t * 5.5 + fl.ph - x * 10) * x * .24; } pa.needsUpdate = true; fl.f.rotation.y = Math.sin(t * .6 + fl.ph) * .45 + .4; }
}
