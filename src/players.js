// Futbolistas: malla procedural con esqueleto de 22 huesos de Football Lab (cabeza esculpida, manos, botas con tacos)
// y poses por parámetros. Aquí se agregan poses propias del tiro libre (barrera, manos en la cintura, rodillazo).
// Sombras = manchas en el césped (una de contacto y cuatro suaves hacia las torres): cero mapas de sombra.
import { S, clamp, mix, lcg, makeCanvas, canvasTex } from './core.js';
import { buildHumanoid, makeSkeleton, numberTexture } from './fl/humanoidMesh.js';
import { DEF, POSES } from './fl/poses.js';
import { poseReal } from './real.js';

// borde iluminado (contraluz de los focos): da volumen a los jugadores sin mapas de sombra
export const rimU = { uRim: { value: null } };
S.rimU = rimU;
const MAT = () => {
  const m = new S.THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: 0 });
  rimU.uRim.value ||= new S.THREE.Color(.32, .36, .44);
  m.onBeforeCompile = sh => {
    sh.uniforms.uRim = rimU.uRim;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n float fr=1.-saturate(dot(normal,normalize(vViewPosition)));totalEmissiveRadiance+=uRim*pow(fr,3.)*(.35+.65*diffuseColor.rgb);');
  };
  return m;
};
let mat = null;
const geoCache = new Map();
let restMinY = null;

// ---------- poses propias ----------
export const EXTRA = {
  akimbo: () => ({ ls: -.32, rs: -.32, le: 1.95, re: 1.95, lsa: .62, rsa: .62, lk: .06, rk: .08, lh: .03, lab: .07, rab: .07, headTilt: -.05 }),
  wall: () => ({ ls: .42, rs: .42, le: .55, re: .55, lsa: -.18, rsa: -.18, lk: .14, rk: .14, lh: .06, rh: .06, lab: .02, rab: .02, lean: .04, headTilt: .05 }),
  wallJump: () => ({ ls: .55, rs: .55, le: .6, re: .6, lsa: -.15, rsa: -.15, lk: .7, rk: .7, lh: .35, rh: .35, lab: .05, rab: .05, lean: .05, headTilt: .2, lfp: -.4, rfp: -.4 }),
  kneeSlide: () => ({ hy: .52, lh: -.25, rh: -.25, lk: 2.05, rk: 2.05, lfp: -.9, rfp: -.9, lean: -.38, headTilt: -.45, ls: 2.6, rs: 2.6, le: .2, re: .2, lsa: -.62, rsa: -.62, lab: .2, rab: .2 }),
  airplane: () => ({ ls: .1, rs: .1, le: .1, re: .1, lsa: 1.45, rsa: 1.45 }),
  hug: () => ({ ls: 1.25, rs: 1.25, le: 1.3, re: 1.3, lsa: .35, rsa: .35, lean: .12, lk: .15, rk: .15 }),
  lookUp: () => ({ headTilt: -.25, le: .3, re: .3 }),
  handsHead: () => ({ ls: 2.6, rs: 2.6, le: 2.3, re: 2.3, lsa: .55, rsa: .55, headTilt: .2, lean: -.05, lk: .08, rk: .08 }),
  whistle: () => ({ rs: 1.6, re: 1.7, rsa: .2, ls: .15, le: .4, lsa: .12, headTilt: .05 }),
  pointCenter: () => ({ ls: 1.45, le: .1, lsa: .1, rs: .2, re: .5, rsa: .15, lean: .05 }),
  pile: () => ({ hy: .62, lean: .78, headTilt: .35, lh: 1.05, rh: 1.05, lk: 1.55, rk: 1.55, ls: 1.4, rs: 1.4, le: 1.2, re: 1.2, lsa: .45, rsa: .45 }),
  lunge: () => ({ hy: .74, lean: .34, lh: .95, lk: 1.15, rh: -.1, rk: .12, rab: .7, ls: .5, rs: .9, lsa: .5, rsa: .75, headTilt: .2 }),
  breathe: () => ({ lean: .1, headTilt: -.1, ls: .2, rs: .2, le: .5, re: .5, lsa: .2, rsa: .2, lk: .1, rk: .1 }),
};
export function pose(name, f = 0) {
  if (EXTRA[name]) return Object.assign({}, DEF, EXTRA[name](f));
  return Object.assign({}, DEF, POSES[name](f));
}
export function blend(A, B, t) { const R = {}; for (const k in A) R[k] = A[k] + ((B[k] ?? A[k]) - A[k]) * t; return R; }
/** Pose espejo: cambia izquierda por derecha (pateador diestro con poses de zurdo). */
const PAIRS = [['lh', 'rh'], ['lk', 'rk'], ['lab', 'rab'], ['lfy', 'rfy'], ['lfp', 'rfp'], ['ls', 'rs'], ['le', 're'], ['lsa', 'rsa']];
export function mirror(Pp) { const R = Object.assign({}, Pp); for (const [a, b] of PAIRS) { R[a] = Pp[b]; R[b] = Pp[a]; } R.twist = -Pp.twist; R.chest = -Pp.chest; R.roll = -Pp.roll; R.lookYaw = -(Pp.lookYaw || 0); return R; }
/** Pose de un ciclo continuo (carrera) a una fase 0..1. */
export function gait(name, phase) { return Object.assign({}, DEF, POSES[name](((phase % 1) + 1) % 1 * 12)); }
/** Secuencia de cuadros clave (kick, pass…) leída en un punto continuo f ∈ [0, n-1]. */
export function frames(name, f, n) { const i = Math.max(0, Math.min(n - 2, Math.floor(f))), t = clamp(f - i, 0, 1), s = t * t * (3 - 2 * t); return blend(pose(name, i), pose(name, i + 1), s); }

// ---------- creación ----------
const SK = ['#c98f69', '#e6b291', '#8d5a3b', '#d6a27f', '#6e4630', '#f0c3a0', '#b8825b'];
const HR = ['#1b1512', '#252522', '#3b2a1a', '#0f0f10', '#6b4a2b', '#1d1a17', '#a07a45'];
const mixHex = (a, b, t) => { const A = new S.THREE.Color(a), B = new S.THREE.Color(b); return '#' + A.lerp(B, t).getHexString(); };
export const KITS = {
  home: { shirt: '#c8102e', shorts: '#f4f4f4', socks: '#c8102e', number: '#ffffff', boots: ['#f2f2f2', '#c8102e'] },
  away: { shirt: '#f3f3f1', shorts: '#f3f3f1', socks: '#f3f3f1', number: '#262b3a', boots: ['#121418', '#e0b13a'] },
  gk: { shirt: '#ffd400', shorts: '#202020', socks: '#ffd400', number: '#151515', boots: ['#151515', '#ffd400'], hand: '#f3f3f3' },
  ref: { shirt: '#14161b', shorts: '#14161b', socks: '#14161b', number: '#14161b', boots: ['#0d0d0d', '#e8e8e2'] },
};
export const people = [];
export function makePlayer(o) {
  const THREE = S.THREE; mat ||= MAT();
  const K = KITS[o.kit], i = o.seed ?? people.length;
  const skin = o.skin || SK[i % SK.length], hair = o.hair || HR[(i * 3) % HR.length];
  const kit = { skin, hair, shirtA: K.shirt, shirtB: K.shirt, shorts: K.shorts, socks: K.socks, boots: K.boots[0], bootAccent: K.boots[1], number: K.number, ...(K.hand ? { hand: K.hand } : {}) };
  Object.assign(kit, { style: o.style || ('h' + (i * 5 + 1) % 6 + 'b' + ((i * 2) % 3)), lip: mixHex(skin, '#8a3b33', .35), brow: mixHex(hair, '#000000', .2), stubble: mixHex(skin, hair, .55), beard: hair, iris: '#2b1d14' });
  const key = o.kit + '|' + kit.style + '|' + skin + hair + (o.build || 'n');
  let geo = geoCache.get(key); if (!geo) { geo = buildHumanoid(kit, kit.style, o.build || 'n'); geoCache.set(key, geo); }
  const sk = makeSkeleton(), mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(sk.root); mesh.bind(new THREE.Skeleton(sk.bones)); mesh.frustumCulled = false;
  if (o.num) {
    const nm = new THREE.Mesh(new THREE.PlaneGeometry(.2, .25), new THREE.MeshStandardMaterial({ map: numberTexture(o.num, K.number, null), roughness: .85, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 }));
    nm.position.set(0, -.07, -.118); nm.rotation.y = Math.PI; sk.byName.Spine2.add(nm);
    const fr = new THREE.Mesh(new THREE.PlaneGeometry(.075, .09), nm.material); fr.position.set(-.06, .02, .112); sk.byName.Spine2.add(fr);
  }
  const root = new THREE.Group(); root.add(mesh); root.scale.setScalar(o.scale || 1); S.scene.add(root);
  const a = { ...o, root, mesh, bones: sk.byName, list: sk.bones, x: o.x || 0, z: o.z || 0, theta: o.theta || 0, jump: 0, P: pose('idle'), look: null, lookYaw: 0 };
  if (restMinY == null) restMinY = minY(a);
  people.push(a); return a;
}

const AX = [null, null, null], qx = () => new S.THREE.Quaternion();
let Qx, Qy, Qz, VX, VY, VZ, M4;
function init() { if (Qx) return; const T = S.THREE; Qx = new T.Quaternion(); Qy = new T.Quaternion(); Qz = new T.Quaternion(); VX = new T.Vector3(1, 0, 0); VY = new T.Vector3(0, 1, 0); VZ = new T.Vector3(0, 0, 1); M4 = new T.Matrix4(); }
const Rx = a => Qx.setFromAxisAngle(VX, a), Ry = a => Qy.setFromAxisAngle(VY, a), Rz = a => Qz.setFromAxisAngle(VZ, a);
function minY(a) {
  init(); const Mm = new Map(); let m = Infinity;
  for (const b of a.list) { b.updateMatrix(); const pm = b.parent && Mm.get(b.parent); const w = pm ? new S.THREE.Matrix4().multiplyMatrices(pm, b.matrix) : b.matrix.clone(); Mm.set(b, w); const y = w.elements[13]; if (y < m) m = y; }
  return m;
}
function applyPose(a, Pp) {
  init(); const B = a.bones;
  B.Hips.position.set(0, Pp.hy, 0);
  B.Hips.quaternion.copy(Rz(Pp.roll)).multiply(Rx(Pp.pitch)).multiply(Ry(Pp.twist));
  const dtw = (Pp.chest - Pp.twist) * .5, ln = Pp.lean * .5;
  B.Spine.quaternion.copy(Ry(dtw)).multiply(Rx(ln)); B.Spine1.quaternion.copy(Ry(dtw)).multiply(Rx(ln)); B.Spine2.quaternion.identity();
  const ly = Pp.lookYaw || 0, lp = Pp.lookPitch || 0; B.Neck.quaternion.copy(Ry(ly * .4)).multiply(Rx((Pp.headTilt - lp) * .35)); B.Head.quaternion.copy(Ry(ly * .6)).multiply(Rx((Pp.headTilt - lp) * .65));
  for (const [pre, s, e, ab] of [['Left', Pp.rs, Pp.re, Pp.rsa], ['Right', Pp.ls, Pp.le, Pp.lsa]]) {
    const sd = pre === 'Left' ? 1 : -1; B[pre + 'Shoulder'].quaternion.identity();
    B[pre + 'Arm'].quaternion.copy(Rz(sd * ab)).multiply(Rx(-s)); B[pre + 'ForeArm'].quaternion.copy(Rx(-e)); B[pre + 'Hand'].quaternion.identity();
  }
  for (const [pre, h, k, ab, fy, fp] of [['Left', Pp.rh, Pp.rk, Pp.rab, Pp.rfy, Pp.rfp], ['Right', Pp.lh, Pp.lk, Pp.lab, Pp.lfy, Pp.lfp]]) {
    const sd = pre === 'Left' ? 1 : -1;
    B[pre + 'UpLeg'].quaternion.copy(Rz(sd * ab)).multiply(Rx(-h)); B[pre + 'Leg'].quaternion.copy(Rx(k));
    B[pre + 'Foot'].quaternion.copy(Ry(sd * fy)).multiply(Rx(-fp)); B[pre + 'ToeBase'].quaternion.identity();
  }
  const my = minY(a); a.root.position.y = a.jump + (restMinY - my) * (a.root.scale.y || 1);
}
/** Coloca y posa a todos. La cabeza mira a a.look (punto) si existe. */
export function updatePeople() {
  for (const a of people) {
    if (!a.root.visible) continue;
    a.root.position.x = a.x; a.root.position.z = a.z; a.root.rotation.y = Math.PI / 2 - a.theta;
    let yaw = 0, pitch = 0;
    if (a.look) {
      const dx = a.look.x - a.x, dz = a.look.z - a.z, d = Math.hypot(dx, dz);
      if (d > .4) { yaw = -clamp(Math.atan2(Math.sin(Math.atan2(dz, dx) - a.theta), Math.cos(Math.atan2(dz, dx) - a.theta)), -1.2, 1.2); pitch = clamp(Math.atan2((a.look.y ?? 0) - 1.6, d), -.6, .7) * .8; }
    }
    a.lookYaw += (yaw - a.lookYaw) * .15; a.lookPitch = (a.lookPitch || 0) + (pitch - (a.lookPitch || 0)) * .15;
    const Pp = Object.assign({}, a.P); Pp.lookYaw = (a.P.lookYaw || 0) + a.lookYaw; Pp.lookPitch = a.lookPitch;
    applyPose(a, Pp);
    if (a.real) poseReal(a);
  }
}
/** Solo el esqueleto propio (sin avatar ni suavizado): para medir articulaciones al entrenar escenas. */
export function posePlain(a) {
  a.root.position.x = a.x; a.root.position.z = a.z; a.root.rotation.y = Math.PI / 2 - a.theta;
  applyPose(a, a.P); a.root.updateMatrixWorld(true);
}
/** Posición mundial de un hueso con la pose actual. */
export function bonePos(a, bone, out) {
  a.root.updateMatrixWorld(true); return a.bones[bone].getWorldPosition(out || new S.THREE.Vector3());
}

// ---------- sombras falsas ----------
let shadowMesh = null; const SH_MAX = 160;
export function makeShadows() {
  const THREE = S.THREE, [c, g] = makeCanvas(64, 64), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(0,0,0,1)'); rg.addColorStop(.5, 'rgba(0,0,0,.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c), geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: '#000', opacity: 1 });
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aA;varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA=aA;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <opaque_fragment>', 'diffuseColor.a*=vA;\n#include <opaque_fragment>'); };
  shadowMesh = new THREE.InstancedMesh(geo, m, SH_MAX); shadowMesh.frustumCulled = false; shadowMesh.renderOrder = 1;
  geo.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(SH_MAX), 1));
  S.scene.add(shadowMesh);
}
const TOWERS = [[-70, -50], [-70, 50], [70, -50], [70, 50]];
export function updateShadows(ball) {
  if (!shadowMesh) return; const THREE = S.THREE, o = new THREE.Object3D(), A = shadowMesh.geometry.attributes.aA; let n = 0;
  const put = (x, z, sx, sz, rot, a) => { if (n >= SH_MAX) return; o.position.set(x, .012, z); o.rotation.set(0, rot, 0); o.scale.set(sx, 1, sz); o.updateMatrix(); shadowMesh.setMatrixAt(n, o.matrix); A.array[n] = a; n++; };
  for (const p of people) {
    if (!p.root.visible) continue; const h = p.root.position.y, k = 1 / (1 + h * 1.5);
    const px = p.x, pz = p.z;
    put(px, pz, .75 * k, .75 * k, 0, .55 * k);
    if (S.night) for (const [tx, tz] of TOWERS) { const dx = px - tx, dz = pz - tz, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l; put(px + ux * .85, pz + uz * .85, .55 * k, 2.0, Math.atan2(ux, uz), .2 * k); }
    else { put(px + 1.1, pz + .7, .6 * k, 2.3, Math.atan2(1.1, .7), .42 * k); }
  }
  if (ball) { const h = Math.max(0, ball.y - .11), k = 1 / (1 + h * .8); put(ball.x, ball.z, .32 * (1 + h * .15), .32 * (1 + h * .15), 0, .7 * k * k); }
  shadowMesh.count = n; shadowMesh.instanceMatrix.needsUpdate = true; A.needsUpdate = true;
}
