// Jugadores realistas: avatares Microsoft Rocketbox (MIT) movidos por las mismas poses del juego y por clips
// capturados de Mixamo. Todo viene horneado en assets-real.js (tools/bake.mjs): mallas indexadas sin texturas,
// equipaciones ya recoloreadas en WebP y clips como rotaciones canónicas en Int16. En el juego solo se decodifica
// una vez al arrancar; por cuadro: un solucionador sin asignaciones de memoria y el skinning de la GPU.
// El esqueleto procedural sigue existiendo (invisible): de él salen los puntos de contacto del juego.
import { S } from './core.js';
import { BONE_DEFS, numberTexture } from './fl/humanoidMesh.js';
import { canonName } from './real-names.js';

const NAMES = BONE_DEFS.map(b => b[0]), NB = NAMES.length, PARENT = Object.fromEntries(BONE_DEFS.map(b => [b[0], b[1]]));
const MIRROR = NAMES.map(n => NAMES.indexOf(n.startsWith('Left') ? 'Right' + n.slice(4) : n.startsWith('Right') ? 'Left' + n.slice(5) : n));
const FPS = 30;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth01 = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
let THREE, A = null, models = {}, clips = {}, ready = false;

const fromB64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
function tex(url, srgb) {
  return new Promise(res => { const t = new THREE.Texture(); const im = new Image(); im.onload = () => { t.image = im; t.needsUpdate = true; res(t); }; im.onerror = () => res(null); im.src = url; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; });
}

/** Decodifica los avatares y los clips (una vez). */
export async function loadReal() {
  if (ready) return true;
  THREE = S.THREE;
  try {
    const [{ default: data }, { GLTFLoader }] = await Promise.all([import('./assets-real.js'), import('three/examples/jsm/loaders/GLTFLoader.js')]);
    A = data;
    for (const [name, m] of Object.entries(A.models)) {
      const gltf = await new GLTFLoader().parseAsync(fromB64(m.glb), '');
      const [head, headN, bodyN, hair] = await Promise.all([tex(m.head, true), tex(m.headN), tex(m.bodyN), m.hair ? tex(m.hair, true) : null]);
      models[name] = { scene: gltf.scene, head, headN, bodyN, hair, kits: {} };
    }
    for (const [k, url] of Object.entries(A.kits)) { const [name, kit] = k.split('|'); models[name].kits[kit] = await tex(url, true); }
    for (const [name, c] of Object.entries(A.clips)) clips[name] = { ...c, q: new Int16Array(fromB64(c.q)), dur: (c.n - 1) / FPS };
    ready = true;
  } catch (e) { console.warn('Jugadores realistas no disponibles:', e); }
  return ready;
}
export const clipDur = n => (clips[n] ? clips[n].dur : 1);
export const clipPeak = (n, k) => (clips[n] ? clips[n].peak[k] : 0);
/** Velocidad de avance natural del clip (m/s), medida al hornear con el pie de apoyo. */
export const clipV = n => (clips[n] && clips[n].v ? clips[n].v * .95 : 4);
/** Instante del golpe del clip de patada (s). */
export const clipKick = n => (clips[n] && clips[n].kick ? clips[n].kick.t : .7);
/** Posición de un hueso del avatar con un clip dado (sin suavizados): para alinear el pie con el balón. */
export function realToe(a, name, t, mir, bone) {
  const R = a.real; if (!R || !clips[name]) return null;
  a.root.position.x = a.x; a.root.position.z = a.z; a.root.rotation.y = Math.PI / 2 - a.theta;
  const keep = { clip: a.clip, sm: a.realSmooth }; a.clip = { name, t, w: 1, mir }; a.realSmooth = 1; R.cur = NAMES.map(() => null); R.snap = null; R.key = undefined; R.ground = null;
  poseReal(a); a.root.updateMatrixWorld(true); const p = R.bones[NAMES.indexOf(bone)].getWorldPosition(new THREE.Vector3());
  a.clip = keep.clip; a.realSmooth = keep.sm; R.cur = NAMES.map(() => null); R.key = undefined; R.ground = null; return p;
}
S.realToe = realToe;

// ---------- materiales (con el mismo borde iluminado que la malla propia) ----------
function rim(m) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uRim = S.rimU.uRim;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n float fr=1.-saturate(dot(normal,normalize(vViewPosition)));totalEmissiveRadiance+=uRim*pow(fr,3.)*(.35+.65*diffuseColor.rgb);');
  };
  m.customProgramCacheKey = () => 'rim' + (m.alphaTest ? 'a' : '');
  return m;
}
const matCache = new Map();
function materials(name, kit) {
  const k = name + '|' + kit; if (matCache.has(k)) return matCache.get(k);
  const M = models[name], ns = new THREE.Vector2(.8, .8);
  const body = rim(new THREE.MeshStandardMaterial({ map: M.kits[kit], normalMap: M.bodyN, normalScale: ns, roughness: .74, metalness: 0 }));
  const head = rim(new THREE.MeshStandardMaterial({ map: M.head, normalMap: M.headN, roughness: .6, metalness: 0 }));
  const hair = M.hair ? rim(new THREE.MeshStandardMaterial({ map: M.hair, alphaTest: .4, side: THREE.DoubleSide, roughness: .7, metalness: 0 })) : head;
  const r = { body, head, hair }; matCache.set(k, r); return r;
}

const MODEL_OF = { home: ['Sports_Male_02', 'Sports_Male_03'], away: ['Sports_Male_03', 'Sports_Male_02'], gk: ['Sports_Male_02'], ref: ['Sports_Male_03'] };
const NUM_COL = { home: '#ffffff', away: '#1d2233', gk: '#151515' };

/** Viste a una persona con un avatar realista. */
export function attachReal(a, idx) {
  if (!ready || a.real) return;
  const list = MODEL_OF[a.kit] || MODEL_OF.home, name = list[idx % list.length], M = materials(name, models[name].kits[a.kit] ? a.kit : 'home');
  const inst = cloneSkinned(models[name].scene);
  inst.traverse(o => {
    if (!o.isMesh) return; o.frustumCulled = false;
    o.material = (Array.isArray(o.material) ? o.material : [o.material]).map(x => (/opacity|hair/i.test(x.name) ? M.hair : /head/i.test(x.name) ? M.head : M.body));
    if (o.material.length === 1) o.material = o.material[0];
  });
  const space = new THREE.Group(); a.root.add(space); inst.scale.multiplyScalar(.01); space.add(inst);
  space.updateMatrixWorld(true);
  const byName = {}; inst.traverse(o => { if (o.isBone) { const c = canonName(o.name); if (c && !byName[c]) byName[c] = o; } });
  const inv = new THREE.Matrix4().copy(space.matrixWorld).invert();
  const posS = b => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
  const relS = o => { const q = new THREE.Quaternion(), ch = []; for (let x = o; x && x !== space; x = x.parent) ch.push(x); for (let k = ch.length - 1; k >= 0; k--) q.multiply(ch[k].quaternion); return q; };
  // por hueso mapeado: reposo en S, corrección de brazos/piernas al reposo canónico, y la cadena fija hasta su padre mapeado
  const R = { space, inst, bones: [], bindQ: [], fix: [], anc: [], chain: [], tq: [], cur: [], hips: byName.Hips };
  for (let i = 0; i < NB; i++) { const b = byName[NAMES[i]]; R.bones.push(b || null); R.bindQ.push(b ? relS(b) : null); R.fix.push(null); R.tq.push(new THREE.Quaternion()); R.cur.push(null); }
  for (const pre of ['Left', 'Right']) for (const [up, lo, l] of [['Arm', 'ForeArm', ['Arm', 'ForeArm', 'Hand']], ['UpLeg', 'Leg', ['UpLeg', 'Leg', 'Foot', 'ToeBase']]]) {
    const P0 = byName[pre + up], P1 = byName[pre + lo]; if (!P0 || !P1) continue;
    const q = new THREE.Quaternion().setFromUnitVectors(posS(P1).sub(posS(P0)).normalize(), new THREE.Vector3(0, -1, 0));
    for (const n of l) R.fix[NAMES.indexOf(pre + n)] = q;
  }
  const mapped = new Map(R.bones.map((b, i) => [b, i]).filter(([b]) => b));
  for (let i = 0; i < NB; i++) {
    const b = R.bones[i]; if (!b) { R.anc.push(-1); R.chain.push(null); continue; }
    const mids = []; let x = b.parent; while (x && x !== space && !mapped.has(x)) { mids.push(x); x = x.parent; }
    const c = new THREE.Quaternion(); for (let k = mids.length - 1; k >= 0; k--) c.multiply(mids[k].quaternion);
    R.anc.push(x && mapped.has(x) ? mapped.get(x) : -1); R.chain.push(c);
  }
  R.hipsBase = R.hips.position.clone(); R.hips.parent.updateMatrixWorld(true);
  R.toHipsParent = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(inv).multiply(R.hips.parent.matrixWorld)).invert();
  R.feet = ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot', 'LeftHand', 'RightHand', 'Head', 'Hips'].map(n => byName[n]).filter(Boolean);
  R.soles = ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot'].map(n => byName[n]).filter(Boolean);
  R.restMinY = Math.min(...['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot'].map(n => byName[n]).filter(Boolean).map(b => posS(b).y));
  R.hipsRestY = posS(R.hips).y;
  // dorsal curvo pegado a la espalda
  const sp2 = byName.Spine2;
  if (sp2 && a.num && NUM_COL[a.kit]) {
    const Rr = .17, th = .2 / Rr, g = new THREE.CylinderGeometry(Rr, Rr, .24, 12, 1, true, -th / 2, th);
    const num = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: numberTexture(a.num, NUM_COL[a.kit], null), roughness: .85, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    const pb = posS(sp2), qb = R.bindQ[NAMES.indexOf('Spine2')].clone(), s = sp2.getWorldScale(new THREE.Vector3()).x / space.getWorldScale(new THREE.Vector3()).x;
    num.position.copy(new THREE.Vector3(0, pb.y - .05, -.15 + Rr).sub(pb).applyQuaternion(qb.clone().invert()).divideScalar(s));
    num.quaternion.copy(qb.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)));
    num.scale.setScalar(1 / s); sp2.add(num);
  }
  a.real = R; a.mesh.visible = false;
}
function cloneSkinned(src) {
  // copia de SkeletonUtils.clone: duplica la jerarquía y vuelve a enlazar cada malla con sus huesos clonados
  const map = new Map(), out = src.clone(true);
  const walk = (a, b) => { map.set(a, b); for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]); };
  walk(src, out);
  src.traverse(o => { if (!o.isSkinnedMesh) return; const c = map.get(o); c.skeleton = o.skeleton.clone(); c.bindMatrix.copy(o.bindMatrix); c.skeleton.bones = o.skeleton.bones.map(b => map.get(b)); c.bind(c.skeleton, c.bindMatrix); });
  return out;
}

// ---------- pose: parámetros del juego (esqueleto propio) + clip capturado ----------
let qa, qb, qc, qd, vv, mInv, W, Wc, Wtmp;
function init() { if (qa) return; qa = new THREE.Quaternion(); qb = new THREE.Quaternion(); qc = new THREE.Quaternion(); qd = new THREE.Quaternion(); vv = new THREE.Vector3(); mInv = new THREE.Matrix4(); W = NAMES.map(() => new THREE.Quaternion()); Wc = NAMES.map(() => new THREE.Quaternion()); Wtmp = NAMES.map(() => new THREE.Quaternion()); }

/** Rotaciones canónicas (en S) del clip en el instante t; con espejo cambia izquierda por derecha. */
function sampleClip(c, t, mir, out) {
  let u = t * FPS; if (c.loop) { u %= (c.n - 1); if (u < 0) u += c.n - 1; } else u = Math.min(Math.max(u, 0), c.n - 1);
  const f0 = Math.floor(u), f1 = Math.min(c.n - 1, f0 + 1), k = u - f0, q = c.q, s = 1 / 32767;
  for (let i = 0; i < NB; i++) {
    const o0 = (f0 * NB + i) * 4, o1 = (f1 * NB + i) * 4;
    qa.set(q[o0] * s, q[o0 + 1] * s, q[o0 + 2] * s, q[o0 + 3] * s); qb.set(q[o1] * s, q[o1 + 1] * s, q[o1 + 2] * s, q[o1 + 3] * s);
    const d = out[mir ? MIRROR[i] : i]; d.copy(qa).slerp(qb, k).normalize();
    if (mir) { d.y = -d.y; d.z = -d.z; }
  }
  return { hy: c.hy[f0] + (c.hy[f1] - c.hy[f0]) * k, hx: (c.hx[f0] + (c.hx[f1] - c.hx[f0]) * k) * (mir ? -1 : 1), hz: c.hz[f0] + (c.hz[f1] - c.hz[f0]) * k };
}

/** Lleva el avatar a la pose del esqueleto propio, mezclada con a.clip = { name, t, w, mir } si lo hay. */
export function poseReal(a) {
  const R = a.real; if (!R) return; init();
  const B = a.bones;
  for (let i = 0; i < NB; i++) { const p = PARENT[NAMES[i]], lq = B[NAMES[i]].quaternion; if (p) W[i].copy(W[NAMES.indexOf(p)]).multiply(lq); else W[i].copy(lq); }
  let dy = B.Hips.position.y - .93, dx = 0, dz = 0;
  const cl = a.clip && clips[a.clip.name];
  if (cl) {
    const w = a.clip.w ?? 1, h = sampleClip(cl, a.clip.t, !!a.clip.mir, Wc), H = R.hipsRestY;
    for (let i = 0; i < NB; i++) { if (W[i].dot(Wc[i]) < 0) Wc[i].set(-Wc[i].x, -Wc[i].y, -Wc[i].z, -Wc[i].w); W[i].slerp(Wc[i], w); }
    dy += (h.hy * H - dy) * w;
    if (a.clip.rootAt != null) { const r0 = sampleClip(cl, a.clip.rootAt, !!a.clip.mir, Wtmp); dx = (h.hx - r0.hx) * H * w; dz = (h.hz - r0.hz) * H * w; }
  }
  // fundido de 0,25 s (tiempo de escena) cuando cambia la fuente de la pose: clip → otro clip o clip ↔ pose propia
  const key = cl ? a.clip.name + (a.clip.mir ? '~' : '') : 'pose', st = S.sceneT ?? 0;
  if (R.key !== undefined && key !== R.key && R.cur[0] && R.cur[NB - 1] && Math.abs(st - (R.lastT ?? st)) < .3) { R.snap = R.cur.map(q => q.clone()); R.snapDy = R.dy; R.fade0 = st; }
  if (Math.abs(st - (R.lastT ?? st)) >= .3) R.snap = null;
  R.key = key; R.lastT = st;
  if (R.snap) { const k = smooth01((st - R.fade0) / .25); if (k >= 1 || st < R.fade0) R.snap = null; else { for (let i = 0; i < NB; i++) { if (R.snap[i].dot(W[i]) < 0) W[i].set(-W[i].x, -W[i].y, -W[i].z, -W[i].w); W[i].copy(qd.copy(R.snap[i]).slerp(W[i], k)); } dy = R.snapDy + (dy - R.snapDy) * k; } }
  // suavizado corto entre cuadros
  const sm = a.realSmooth ?? .7;
  for (let i = 0; i < NB; i++) { if (R.cur[i]) { if (R.cur[i].dot(W[i]) < 0) W[i].set(-W[i].x, -W[i].y, -W[i].z, -W[i].w); R.cur[i].slerp(W[i], sm); } else R.cur[i] = W[i].clone(); }
  // rotación local de cada hueso respecto a su padre real (los padres van antes en BONE_DEFS)
  for (let i = 0; i < NB; i++) {
    const b = R.bones[i]; if (!b) continue;
    const t = R.tq[i].copy(R.cur[i]); if (R.fix[i]) t.multiply(R.fix[i]); t.multiply(R.bindQ[i]);
    const pq = R.anc[i] >= 0 ? qc.copy(R.tq[R.anc[i]]).multiply(R.chain[i]) : qc.copy(R.chain[i]);
    b.quaternion.copy(pq.invert().multiply(t));
  }
  // la altura de cadera también se suaviza: si no, al pasar del clip a la pose el cuerpo «salta»
  R.dy = R.dy == null ? dy : R.dy + (dy - R.dy) * sm; dy = R.dy;
  R.hips.position.copy(R.hipsBase); vv.set(dx, dy, dz).applyMatrix3(R.toHipsParent); R.hips.position.add(vv);
  // apoyo en el césped: el punto más bajo no puede quedar bajo el reposo
  R.space.position.y = 0; R.space.updateMatrixWorld(true); mInv.copy(R.space.matrixWorld).invert();
  let mn = Infinity, mf = Infinity; for (const b of R.feet) { const y = b.getWorldPosition(vv).applyMatrix4(mInv).y; if (y < mn) mn = y; }
  for (const b of R.soles) { const y = b.getWorldPosition(vv).applyMatrix4(mInv).y; if (y < mf) mf = y; }
  a.root.position.y = a.jump;
  const upright = mn > mf - .04, air = a.jump > .01 || a.airborne;
  const tgt = upright && !air ? clamp(R.restMinY - mf, -.25, .6) : Math.max(0, R.restMinY - mn);
  R.ground = R.ground == null || Math.abs(st - (R.gT ?? st)) > .3 ? tgt : R.ground + (tgt - R.ground) * .5; R.gT = st;
  R.space.position.y = R.ground;
}
export const realReady = () => ready;
S.__poseReal = poseReal;
