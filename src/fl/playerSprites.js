// Generador de sprites vectoriales 360°: arma un humanoide procedural (tubos anatómicos y elipsoides),
// lo posa con cinemática directa y lo proyecta en ortográfica desde N ángulos × 6 inclinaciones.
// Descarta caras traseras, ordena por profundidad (pintor) y sombrea en 6 niveles. Devuelve rutas SVG por material/nivel.
import { DEF, POSES, POSE_FRAMES } from './poses.js';

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  rx: (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; },
  ry: (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; },
  rz: (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; },
};
const avg = vs => { const r = [0, 0, 0]; for (const v of vs) { r[0] += v[0]; r[1] += v[1]; r[2] += v[2]; } return V.mul(r, 1 / vs.length); };
const newell = vs => { let x = 0, y = 0, z = 0; for (let i = 0; i < vs.length; i++) { const a = vs[i], b = vs[(i + 1) % vs.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); } return [x, y, z]; };
const dedupe = vs => vs.filter((v, i) => V.len(V.sub(v, vs[(i + vs.length - 1) % vs.length])) > 1e-6);
function addFace(F, vs, mat, center) { vs = dedupe(vs); if (vs.length < 3) return; if (V.dot(newell(vs), V.sub(avg(vs), center)) < 0) vs = vs.slice().reverse(); F.push({ v: vs, m: mat }); }
// Prisma entre dos anillos elípticos. offA/offB desplazan el centro del anillo hacia el frente local (bultos musculares).
function prism(F, a, b, rxa, rza, rxb, rzb, n, mats, capMat, capA = true, capB = true, offA = 0, offB = 0) {
  const u = V.norm(V.sub(b, a)); let s = V.sub([1, 0, 0], V.mul(u, u[0])); if (V.len(s) < 1e-3) s = V.sub([0, 0, 1], V.mul(u, u[2]));
  s = V.norm(s); const f = V.cross(u, s);
  const ring = (c, rx, rz, off) => { const r = [], cc = V.add(c, V.mul(f, off)); for (let i = 0; i < n; i++) { const t = 2 * Math.PI * i / n; r.push(V.add(cc, V.add(V.mul(s, Math.cos(t) * rx), V.mul(f, Math.sin(t) * rz)))); } return r; };
  const A = ring(a, rxa, rza, offA), B = ring(b, rxb, rzb, offB), ctr = V.mul(V.add(a, b), .5), m = i => Array.isArray(mats) ? mats[i % mats.length] : mats;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; addFace(F, [A[i], A[j], B[j], B[i]], m(i), ctr); }
  const cm = capMat || m(0); if (capA) addFace(F, A, cm, ctr); if (capB) addFace(F, B, cm, ctr);
}
function ellipsoid(F, c, rx, ry, rz, lat, lon, matFn) {
  const R = []; for (let j = 0; j <= lat; j++) { const ph = Math.PI * j / lat, row = []; for (let i = 0; i < lon; i++) { const th = 2 * Math.PI * i / lon; row.push([c[0] + rx * Math.sin(ph) * Math.cos(th), c[1] + ry * Math.cos(ph), c[2] + rz * Math.sin(ph) * Math.sin(th)]); } R.push(row); }
  for (let j = 0; j < lat; j++) for (let i = 0; i < lon; i++) { const k = (i + 1) % lon, vs = [R[j][i], R[j][k], R[j + 1][k], R[j + 1][i]]; addFace(F, vs, matFn(avg(vs)), c); }
}
const D = (a, ab = 0) => V.rz([0, -Math.cos(a), Math.sin(a)], ab);
// Tubo anatómico: anillos [t, ancho, fondo, material, tapa, bulto]; dos anillos con el mismo t = escalón (dobladillo).
// 'bulto' desplaza el anillo hacia el frente del segmento (+ cuádriceps/bíceps, − gemelos).
function tube(F, a, dir, len, R, n) {
  for (let i = 0; i < R.length - 1; i++) {
    const r0 = R[i], r1 = R[i + 1]; if (r1[0] - r0[0] < 1e-4) continue;
    prism(F, V.add(a, V.mul(dir, r0[0] * len)), V.add(a, V.mul(dir, r1[0] * len)), r0[1], r0[2], r1[1], r1[2], n, r0[3], null, i === 0 || !!r0[4], i === R.length - 2 || !!r1[4], r0[5] || 0, r1[5] || 0);
  }
}
// Tronco: anillos [y, medio ancho, fondo delante, fondo detrás, material]. Delante y detrás distintos: pecho, espalda, glúteos.
const mt = (m, i) => Array.isArray(m) ? m[i % m.length] : m;
function trunk(F, rings, xf, n) {
  const ring = r => { const out = []; for (let i = 0; i < n; i++) { const t = 2 * Math.PI * i / n, sn = Math.sin(t); out.push(xf([r[1] * Math.cos(t), r[0], (sn > 0 ? r[2] : r[3]) * sn])); } return out; };
  const R = rings.map(ring);
  for (let k = 0; k < rings.length - 1; k++) { if (rings[k + 1][0] - rings[k][0] < 1e-4) continue; const c = xf([0, (rings[k][0] + rings[k + 1][0]) / 2, 0]); for (let i = 0; i < n; i++) { const j = (i + 1) % n; addFace(F, [R[k][i], R[k][j], R[k + 1][j], R[k + 1][i]], mt(rings[k][4], i), c); } }
  addFace(F, R[0], mt(rings[0][4], 0), xf([0, rings[0][0] + .05, 0])); addFace(F, R[R.length - 1], mt(rings[rings.length - 1][4], 0), xf([0, rings[rings.length - 1][0] - .05, 0]));
}

// Parámetros de una pose; con 'b|poseA|fA|poseB|fB|k' devuelve la mezcla k/3 entre dos poses (transiciones suaves)
export function poseParams(spec) {
  if (spec.includes('~')) spec = spec.split('~')[1];
  const p = spec.split('|');
  if (p[0] !== 'b') return Object.assign({}, DEF, POSES[p[0]](+p[1]));
  const A = Object.assign({}, DEF, POSES[p[1]](+p[2])), B = Object.assign({}, DEF, POSES[p[3]](+p[4])), t = +p[5] / 3, R = {};
  for (const k of Object.keys(A)) R[k] = A[k] + (B[k] - A[k]) * t;
  return R;
}
// Complexiones: modelos distintos (no estirados). s = delgado, n = normal, m = musculoso.
const BUILDS = {
  s: { leg: .86, arm: .82, sh: .94, tw: .9, td: .88, chest: .96, neck: .88, bulge: .6 },
  n: { leg: 1, arm: 1, sh: 1, tw: 1, td: 1, chest: 1, neck: 1, bulge: 1 },
  m: { leg: 1.13, arm: 1.25, sh: 1.08, tw: 1.09, td: 1.1, chest: 1.12, neck: 1.18, bulge: 1.8 },
};
// Escala los anillos de un tubo: k = grosor, kb = bulto muscular; los anillos de ropa holgada escalan a medias
const scaleRings = (R, k, kb, cloth) => R.map(r => { const kk = cloth.includes(r[3]) ? (1 + k) / 2 : k; return [r[0], r[1] * kk, r[2] * kk, r[3], r[4], (r[5] || 0) * kb]; });
function buildFaces(spec) {
  const bk = spec.includes('~') ? spec.split('~')[0] : 'n', B = BUILDS[bk] || BUILDS.n;
  const P = poseParams(spec), F = [], feet = [], hy = P.hy, pel = [0, hy, 0], lean = P.lean, S = ['shirtA', 'shirtB'];
  const up = V.rx([0, 1, 0], lean);
  // Giro: la pelvis sigue a la pierna que avanza y el pecho gira al revés (marcha natural)
  const twistAt = y => y < .12 ? P.twist : y > .3 ? P.chest : P.twist + (P.chest - P.twist) * (y - .12) / .18;
  const xfT = p => V.add(pel, V.rx(V.ry(p, twistAt(p[1])), lean));
  const leg = (sd, h, k, ab, fy, fp) => {
    const hip = V.add(pel, V.ry([sd * .095, -.02, 0], P.twist)), d1 = V.ry(D(h, sd * ab), P.twist), knee = V.add(hip, V.mul(d1, .45)), t = h - k, d2 = V.ry(D(t, sd * ab * .4), P.twist), ank = V.add(knee, V.mul(d2, .44));
    tube(F, hip, d1, .45, scaleRings([[0, .104, .108, 'shorts'], [.18, .102, .106, 'shorts'], [.34, .099, .103, 'shorts', 1], [.34, .083, .089, 'skin', 0, .004], [.5, .080, .090, 'skin', 0, .010], [.68, .071, .079, 'skin', 0, .008], [.86, .058, .063, 'skin', 0, .004], [1, .054, .057, 'skin']], B.leg, B.bulge, ['shorts']), 12);
    ellipsoid(F, knee, .055, .058, .058, 4, 10, () => 'skin');
    const kf = V.norm(V.add(V.ry([0, Math.sin(h), Math.cos(h)], P.twist), V.ry([0, Math.sin(t), Math.cos(t)], P.twist)));
    ellipsoid(F, V.add(knee, V.mul(kf, .042)), .03, .034, .02, 3, 8, () => 'skin'); // rótula
    tube(F, knee, d2, .44, scaleRings([[0, .052, .055, 'skin'], [.1, .055, .06, 'socks', 1], [.26, .058, .074, 'socks', 0, -.012], [.42, .054, .068, 'socks', 0, -.01], [.62, .046, .052, 'socks', 0, -.004], [.86, .037, .04, 'socks'], [1, .035, .037, 'socks']], (1 + B.leg) / 2 + (B.leg - 1) * .3, B.bulge, []), 12);
    const fw = V.ry(V.ry(V.norm([0, Math.sin(t + fp), Math.cos(t + fp)]), sd * fy), P.twist), heel = V.add(V.add(ank, V.mul(fw, -.065)), [0, -.045, 0]), toe = V.add(V.add(ank, V.mul(fw, .215)), [0, -.052, 0]);
    feet.push(heel, toe);
    tube(F, heel, V.norm(V.sub(toe, heel)), V.len(V.sub(toe, heel)), [[0, .040, .046, 'boots'], [.22, .046, .052, 'boots'], [.58, .048, .040, 'boots'], [.86, .041, .026, 'boots'], [1, .026, .017, 'boots']], 10);
  };
  const arm = (sd, s, e, ab) => {
    const sh = xfT([sd * .19 * B.sh, .455, 0]), d1 = V.ry(D(s, sd * ab), P.chest), el = V.add(sh, V.mul(d1, .30)), d2 = V.ry(D(s + e, sd * ab * .6), P.chest), wr = V.add(el, V.mul(d2, .26));
    ellipsoid(F, V.add(sh, V.mul(up, -.005)), .074 * B.arm, .078 * B.arm, .078 * B.arm, 5, 10, () => 'shirtA'); // deltoides bajo la manga
    tube(F, sh, d1, .30, scaleRings([[0, .066, .068, 'shirtA'], [.40, .061, .063, 'shirtA', 1], [.40, .046, .050, 'skin', 0, .002], [.56, .046, .054, 'skin', 0, .007], [.78, .041, .046, 'skin', 0, .003], [1, .036, .038, 'skin']], B.arm, B.bulge, ['shirtA']), 10);
    ellipsoid(F, el, .038, .038, .038, 3, 8, () => 'skin');
    tube(F, el, d2, .26, scaleRings([[0, .037, .039, 'skin'], [.18, .044, .043, 'skin', 0, .004], [.5, .038, .036, 'skin'], [.85, .029, .026, 'skin'], [1, .026, .024, 'skin']], (1 + B.arm) / 2, B.bulge, []), 10);
    tube(F, wr, d2, .10, [[0, .027, .019, 'hand'], [.45, .039, .021, 'hand'], [1, .029, .014, 'hand']], 6);
  };
  leg(-1, P.lh, P.lk, P.lab, P.lfy, P.lfp); leg(1, P.rh, P.rk, P.rab, P.rfy, P.rfp); arm(-1, P.ls, P.le, P.lsa); arm(1, P.rs, P.re, P.rsa);
  // Pelvis y glúteos (pantalón corto) y tronco en V (camiseta): cintura, pecho, dorsales, hombros, trapecio
  const TB = rr => rr.map(r => { const c = r[0] > .25 ? B.chest : 1; return [r[0], r[1] * B.tw * c, r[2] * B.td * c, r[3] * B.td, r[4]]; });
  trunk(F, TB([[-.13, .132, .092, .1, 'shorts'], [-.05, .162, .108, .126, 'shorts'], [.03, .166, .104, .118, 'shorts'], [.1, .153, .096, .1, 'shorts']]), xfT, 16);
  trunk(F, TB([[.06, .162, .106, .108, S], [.16, .147, .095, .098, S], [.26, .158, .108, .104, S], [.34, .18, .124, .112, S], [.4, .198, .118, .112, S], [.45, .2, .104, .106, S], [.5, .152, .084, .092, S], [.545, .078, .062, .066, S]]), xfT, 16);
  const neck0 = xfT([0, .52, 0]), neckT = V.add(pel, V.mul(up, .625));
  prism(F, neck0, neckT, .06 * B.neck, .064 * B.neck, .053 * B.neck, .055 * B.neck, 10, 'skin');
  // La cabeza se dibuja aparte (capa con su propio detalle y peinado); aquí solo se guarda dónde va y cómo está girada
  const ht = lean + P.headTilt, hc = V.add(neckT, V.mul(V.rx([0, 1, 0], ht), .10));
  // Punto de la espalda donde va el dorsal (se pinta en 2D al colorear)
  const xf = q => V.rz(V.rx(q, P.pitch), P.roll);
  const meta = { p: xf(V.sub(xfT(V.ry([0, .31, -.118], 0)), pel)), n: xf(V.rx(V.ry([0, 0, -1], P.chest), lean)), t: xf(V.rx(V.ry([-1, 0, 0], P.chest), lean)), u: xf(up) };
  const hcT = V.add(xf(V.sub(hc, pel)), pel);
  let minY = hcT[1] - .11;
  for (const f of F) f.v = f.v.map(p => { let q = V.sub(p, pel); q = V.rx(q, P.pitch); q = V.rz(q, P.roll); q = V.add(q, pel); if (q[1] < minY) minY = q[1]; return q; });
  for (const f of F) f.v = f.v.map(p => [p[0], p[1] - minY, p[2]]);
  meta.p = [meta.p[0] + pel[0], meta.p[1] + pel[1] - minY, meta.p[2] + pel[2]];
  meta.head = { p: [hcT[0], hcT[1] - minY, hcT[2]], ori: [ht, P.pitch, P.roll] };
  meta.feet = feet.map(p => { let q = V.sub(p, pel); q = V.rz(V.rx(q, P.pitch), P.roll); return q[1] + pel[1] - minY; }); // altura de talón/punta de cada pie
  F.meta = meta;
  return F;
}

const LIGHT = V.norm([-.45, .75, .5]), r1 = x => Math.round(x * 10) / 10;
function renderSprite(faces, yaw, elev) {
  const cd = [0, Math.sin(elev), Math.cos(elev)], upv = [0, Math.cos(elev), -Math.sin(elev)];
  const Lw = V.add(V.add(V.mul([1, 0, 0], LIGHT[0]), V.mul(upv, LIGHT[1])), V.mul(cd, LIGHT[2])), items = [];
  for (const f of faces) {
    const vs = f.v.map(p => V.ry(p, yaw)), n = V.norm(newell(vs)); if (V.dot(n, cd) <= .02) continue;
    // 8 niveles de luz; las caras que miran hacia abajo (axilas, bajo la camiseta) se oscurecen un nivel
    const lam = Math.max(0, (V.dot(n, Lw) + .22) / 1.22), lvl = Math.max(0, Math.min(11, Math.floor(lam * 12.4)) - (n[1] < -.35 ? 1 : 0));
    items.push({ d: V.dot(avg(vs), cd), m: f.m, l: lvl, vs });
  }
  items.sort((a, b) => a.d - b.d);
  const runs = [];
  for (const it of items) {
    let path = '', last = ''; it.vs.forEach((p, i) => { const pt = r1(p[0] * 100) + ' ' + r1(-V.dot(p, upv) * 100); if (pt === last) return; path += (i ? 'L' : 'M') + pt; last = pt; }); path += 'Z';
    const lr = runs[runs.length - 1]; if (lr && lr[0] === it.m && lr[1] === it.l) lr[2] += path; else runs.push([it.m, it.l, path]);
  }
  let num = null, head = null; const m = faces.meta;
  if (m && m.head) { const H = V.ry(m.head.p, yaw); head = { x: H[0] * 100, y: -V.dot(H, upv) * 100, d: V.dot(H, cd), ori: m.head.ori }; }
  if (m) { const P = V.ry(m.p, yaw), N = V.ry(m.n, yaw), T = V.ry(m.t, yaw), U = V.ry(m.u, yaw); num = { x: P[0] * 100, y: -V.dot(P, upv) * 100, vis: V.dot(N, cd), tx: T[0], ty: -V.dot(T, upv), ux: -U[0], uy: V.dot(U, upv) }; }
  return { runs, num, head, bytes: runs.reduce((s, r) => s + r[2].length, 0) };
}

export const ELEV_DEG = [6, 20, 34, 50, 66, 80];
const ELEVS = ELEV_DEG.map(d => d * Math.PI / 180);
const meshCache = new Map(), spriteCache = new Map();
let CACHE_MAX = 7000;
export const setCacheLimit = n => { CACHE_MAX = n; };
export const stats = { sprites: 0, bytes: 0 };
/** spec = 'pose|frame' o 'b|poseA|fA|poseB|fB|k'. Calcula (o devuelve de la caché) el sprite para ese ángulo. */
// ================= CABEZA =================
// Rostro genérico (nunca el parecido de futbolistas reales): cráneo, mandíbula, mentón, pómulos, arco de la ceja,
// cuencas con blanco e iris, cejas, nariz con aletas, labios y orejas. Encima, una capa de pelo según el peinado.
// Peinados: 0 corto · 1 degradado · 2 rizado · 3 rapado · 4 flequillo · 5 moño. Barba: 0 no · 1 de tres días · 2 completa.
const noise3 = (x, y, z) => Math.sin(x * 12.9 + y * 7.1) * Math.sin(y * 9.7 - z * 5.3) * Math.sin(z * 11.3 + x * 3.7);
// Capa sobre una elipsoide: incluye solo las caras cuya dirección cumple 'keep'; 'thick' da el grosor (puede variar).
function shell(F, c, rx, ry, rz, lat, lon, keep, thick, mat) {
  const R = [];
  for (let j = 0; j <= lat; j++) { const ph = Math.PI * j / lat, row = []; for (let i = 0; i < lon; i++) { const th = 2 * Math.PI * i / lon, d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)], t = thick(d); row.push({ d, p: [c[0] + d[0] * (rx + t), c[1] + d[1] * (ry + t), c[2] + d[2] * (rz + t)] }); } R.push(row); }
  for (let j = 0; j < lat; j++) for (let i = 0; i < lon; i++) { const k = (i + 1) % lon, q = [R[j][i], R[j][k], R[j + 1][k], R[j + 1][i]]; if (!q.every(v => keep(v.d))) continue; addFace(F, q.map(v => v.p), typeof mat === 'function' ? mat(q[0].d) : mat, c); }
}
const CR = [0, .012, -.006], CRR = [.079, .099, .095]; // cráneo
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Cobertura del cuero cabelludo (0..1): línea del pelo con entradas en las sienes, patillas, orejas al aire y nuca.
function cover(d, frontThr = .42) {
  const fz = sstep(.15, .7, d[2]), bz = sstep(.05, -.7, d[2]);
  let thr = -.06 + (frontThr + .1 * Math.abs(d[0]) - -.06) * fz + (-.44 - -.06) * bz;
  if (Math.abs(d[0]) > .8 && d[2] > -.25 && d[2] < .35) thr = Math.max(thr, .08);                       // oreja
  if (Math.abs(d[0]) > .74 && d[2] > .32 && d[2] < .5) thr = Math.min(thr, -.2);                         // patilla corta
  return sstep(thr, thr + .12, d[1]);
}
const streak = () => 'hair'; // la textura de mechones va en la luz (ver computeHeadSmooth)
function hairLayer(F, style) {
  const L = [18, 32];
  if (style === 0) shell(F, CR, ...CRR, ...L, d => cover(d) > .12, d => cover(d) * (.009 + .005 * Math.max(0, d[1])) + .0015 * noise3(d[0] * 6, d[1] * 6, d[2] * 6), streak);
  else if (style === 1) { shell(F, CR, ...CRR, ...L, d => cover(d) > .12 && d[1] > .3, d => sstep(.3, .5, d[1]) * (.02 + .008 * d[1]) + .002, streak); shell(F, CR, ...CRR, ...L, d => cover(d) > .12 && d[1] <= .34, d => .0022 * cover(d), 'stubble'); }
  else if (style === 2) shell(F, CR, ...CRR, 20, 36, d => cover(d, .36) > .1, d => cover(d, .36) * (.02 + .012 * Math.max(0, d[1]) + .014 * Math.abs(Math.sin(d[0] * 23) * Math.sin(d[1] * 21) * Math.sin(d[2] * 25))), 'hair');
  else if (style === 3) shell(F, CR, ...CRR, ...L, d => cover(d, .5) > .12, d => .0022 * cover(d, .5), 'stubble');
  else if (style === 4) shell(F, CR, ...CRR, ...L, d => cover(d, .2) > .12, d => cover(d, .2) * (.01 + (d[2] > .35 ? .012 * d[2] : .004 * Math.max(0, d[1]))) + .0015 * noise3(d[0] * 6, d[1] * 6, d[2] * 6), streak);
  else { shell(F, CR, ...CRR, ...L, d => cover(d) > .12, d => cover(d) * .007, streak); ellipsoid(F, [0, .087, -.074], .03, .028, .029, 6, 12, () => 'hair'); }
}
function beardLayer(F, beard) {
  if (!beard) return;
  const c = [0, -.048, .02], m = d => sstep(-.02, -.18, d[1] + .12 * Math.max(0, d[2] - .6)) * sstep(-.3, -.05, d[2]) * (d[2] > .84 && d[1] > -.6 ? 0 : 1) * (Math.abs(d[0]) > .86 && d[1] > -.38 ? 0 : 1);
  shell(F, c, .064, .059, .071, 14, 26, d => m(d) > .15, d => m(d) * (beard === 2 ? .007 + .004 * Math.max(0, -d[1]) : .0018), beard === 2 ? 'beard' : 'stubble');
}
// Cabeza esculpida: UNA malla continua (34 × 56) deformada con funciones suaves. Pelo y barba son volumen
// y material sobre la misma superficie, así no hay piezas pegadas ni bordes de casco.
const gss = (u, s) => Math.exp(-(u * u) / (s * s));
const HR = [.077, .104, .093], HC = [0, .012, -.004];
function sculpt(d) {
  let x = d[0] * HR[0], y = d[1] * HR[1], z = d[2] * HR[2];
  const low = sstep(0, -.09, y);
  x *= 1 - .24 * low;                                          // la mandíbula se estrecha hacia el mentón
  if (z < 0 && y < -.02) z *= 1 - .32 * sstep(-.02, -.1, y);    // nuca hacia el cuello
  if (z > 0 && y > 0) z -= .005 * sstep(0, .07, y);             // frente algo plana
  if (z > 0) {
    const fz = sstep(.02, .06, z);
    for (const sd of [-1, 1]) {
      z -= .009 * gss(x - sd * .031, .017) * gss(y - .008, .012) * fz;                          // cuenca del ojo
      const k = .007 * gss(x - sd * .046, .016) * gss(y + .014, .014) * fz; z += k; x += sd * k * .5; // pómulo
      z += .007 * gss(x - sd * .012, .0065) * gss(y + .036, .0065) * fz;                         // aleta de la nariz
    }
    z += .006 * gss(y - .03, .009) * (1 - sstep(.045, .066, Math.abs(x))) * fz;                   // arco de la ceja
    const prof = y > .016 ? 0 : y > -.034 ? (.016 - y) / .05 : Math.max(0, 1 - (-.034 - y) / .008);
    z += .03 * prof * gss(x, .0095 + .006 * sstep(.01, -.035, y)) * fz;                          // nariz: tabique → punta
    z += (.006 * gss(x, .02) * gss(y + .057, .005) + .0065 * gss(x, .018) * gss(y + .067, .0055) - .003 * gss(x, .021) * gss(y + .0625, .0018)) * fz; // labios
    z += .008 * gss(x, .018) * gss(y + .094, .012) * fz;                                          // mentón
  }
  return [x + HC[0], y + HC[1], z + HC[2]];
}
function hairThick(d, hs) {
  const n = noise3(d[0] * 6, d[1] * 6, d[2] * 6);
  if (hs === 0) return .009 + .005 * Math.max(0, d[1]) + .0015 * n;
  if (hs === 1) return d[1] > .34 ? .016 + .008 * d[1] + .002 * n : .0022;
  if (hs === 2) return .02 + .012 * Math.max(0, d[1]) + .013 * Math.abs(Math.sin(d[0] * 23) * Math.sin(d[1] * 21) * Math.sin(d[2] * 25));
  if (hs === 3) return .0022;
  if (hs === 4) return .01 + (d[2] > .35 ? .012 * d[2] : .004 * Math.max(0, d[1])) + .0015 * n;
  return .007 + .001 * n;
}
const hairFront = hs => hs === 2 ? .36 : hs === 3 ? .5 : hs === 4 ? .2 : .42;
function beardMask(p) {
  const [x, y, z] = [p[0] - HC[0], p[1] - HC[1], p[2] - HC[2]];
  if (z < -.025 || y > -.012) return 0;
  if (Math.abs(x) < .026 && y > -.076 && y < -.05) return 0;    // boca despejada
  if (Math.abs(x) > .06 && y > -.03) return 0;                   // pómulo alto
  return sstep(-.012, -.032, y) * sstep(-.025, .0, z);
}
function headFaces(style) {
  const F = [], hs = +style[1], bd = +style[3], LAT = 44, LON = 72, R = [];
  for (let j = 0; j <= LAT; j++) {
    const ph = Math.PI * j / LAT, row = [];
    for (let i = 0; i < LON; i++) {
      const th = 2 * Math.PI * i / LON, d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
      let p = sculpt(d); const c = cover(d, hairFront(hs)), b = bd ? beardMask(p) : 0, nrm = V.norm([d[0] / HR[0], d[1] / HR[1], d[2] / HR[2]]);
      const t = c * hairThick(d, hs) + b * (bd === 2 ? .006 + .004 * Math.max(0, -d[1]) : .0016);
      p = V.add(p, V.mul(nrm, t));
      const q = [p[0] - HC[0], p[1] - HC[1], p[2] - HC[2]];
      const m = c > .5 ? (hs === 3 || (hs === 1 && d[1] <= .34) ? 'stubble' : 'hair') : b > .5 ? (bd === 2 ? 'beard' : 'stubble') : (q[2] > .05 && Math.abs(q[0]) < .021 && q[1] > -.073 && q[1] < -.051 ? 'lip' : 'skin');
      row.push({ p, m });
    }
    R.push(row);
  }
  const vote = q => {
    const c = {}; for (const v of q) c[v.m] = (c[v.m] || 0) + 1; const e = Object.entries(c).sort((a, b) => b[1] - a[1]);
    // borde entre piel y pelo/barba: color intermedio para que la línea no se vea escalonada
    if (e.length > 1 && e[0][1] <= 3 && (c.skin || c.lip)) { const o = e.find(x => x[0] !== 'skin' && x[0] !== 'lip'); if (o) return o[0] + 'Mix'; }
    return e[0][0];
  };
  for (let j = 0; j < LAT; j++) for (let i = 0; i < LON; i++) { const k = (i + 1) % LON, q = [R[j][i], R[j][k], R[j + 1][k], R[j + 1][i]]; addFace(F, q.map(v => v.p), vote(q), HC); }
  for (const sd of [-1, 1]) {
    // ojo almendrado y hundido: los párpados (la propia malla) tapan arriba y abajo
    ellipsoid(F, [sd * .031, .02, .068], .0105, .0054, .0125, 6, 14, () => 'eyeW');
    ellipsoid(F, [sd * .031, .0202, .0797], .0061, .0058, .0016, 4, 12, () => 'iris');
    ellipsoid(F, [sd * .032, .045, .085], .02, .0042, .0055, 3, 12, () => 'brow');                 // ceja
    ellipsoid(F, [sd * .077, .006, -.006], .011, .03, .021, 5, 10, () => 'skin');                   // oreja
  }
  if (hs === 5) ellipsoid(F, [0, .1, -.074], .03, .028, .029, 6, 12, () => 'hair');                 // moño
  return F;
}
const headCache = new Map(), headSprites = new Map();
const q05 = v => Math.round(v / .05) * .05;
/** Cabeza para un estilo ('h#b#'), orientación [inclinación, pitch, roll] y ángulo de vista. Coordenadas relativas al centro de la cabeza. */
export function computeHead(style, ori, yawIdx, pitchIdx, N) {
  const o = ori.map(q05), key = style + '|' + o.join(',') + '|' + yawIdx + '|' + pitchIdx + '|' + N; let s = headSprites.get(key); if (s) return s;
  let base = headCache.get(style); if (!base) { base = headFaces(style); headCache.set(style, base); }
  const faces = base.map(f => ({ m: f.m, v: f.v.map(p => V.rz(V.rx(V.rx(p, o[0]), o[1]), o[2])) }));
  s = renderSprite(faces, yawIdx * 2 * Math.PI / N, ELEVS[pitchIdx]); headSprites.set(key, s); if (headSprites.size > 20000) headSprites.delete(headSprites.keys().next().value);
  return s;
}
/**
 * Cabeza con sombreado suave (Gouraud): triángulos proyectados con la luz en cada vértice.
 * Normales de vértice = promedio de las caras que comparten ese vértice. Devuelve [mat, x0,y0, x1,y1, x2,y2, l0,l1,l2] por triángulo, de atrás adelante.
 */
const headTris = new Map();
export function computeHeadSmooth(style, ori, yawIdx, pitchIdx, N) {
  const o = ori.map(q05), key = style + '|' + o.join(',') + '|' + yawIdx + '|' + pitchIdx + '|' + N; let r = headTris.get(key); if (r) return r;
  let base = headCache.get(style); if (!base) { base = headFaces(style); headCache.set(style, base); }
  const yaw = yawIdx * 2 * Math.PI / N, elev = ELEVS[pitchIdx], cd = [0, Math.sin(elev), Math.cos(elev)], upv = [0, Math.cos(elev), -Math.sin(elev)];
  const Lw = V.add(V.add(V.mul([1, 0, 0], LIGHT[0]), V.mul(upv, LIGHT[1])), V.mul(cd, LIGHT[2]));
  const X = p => V.ry(V.rz(V.rx(V.rx(p, o[0]), o[1]), o[2]), yaw);
  const faces = base.map(f => ({ m: f.m, layer: (f.m === 'eyeW' || f.m === 'iris' || f.m === 'brow') ? .0015 : 0, v: f.v.map(X), v0: f.v })), acc = new Map(), kf = p => p.map(c => Math.round(c * 2e4)).join(',');
  for (const f of faces) { f.n = V.norm(newell(f.v)); for (const p of f.v) { const k = f.m[0] + kf(p), a = acc.get(k); if (a) { a[0] += f.n[0]; a[1] += f.n[1]; a[2] += f.n[2]; } else acc.set(k, f.n.slice()); } }
  const lam = n => Math.max(0, Math.min(1, (V.dot(V.norm(n), Lw) + .25) / 1.25)), items = [];
  // pelo: variación fina de luz por vértice (mechones), interpolada por el sombreado suave
  const strand = (p, m) => m === 'hair' || m === 'beard' ? .86 + .28 * (.5 + .5 * noise3(p[0] * 140, p[1] * 40, p[2] * 140)) : 1;
  for (const f of faces) {
    if (V.dot(f.n, cd) <= .01) continue;
    const L = f.v.map((p, i) => Math.min(1, lam(acc.get(f.m[0] + kf(p))) * strand(f.v0[i], f.m))), P = f.v.map(p => [p[0] * 100, -V.dot(p, upv) * 100]), d = V.dot(avg(f.v), cd);
    for (let i = 1; i < f.v.length - 1; i++) items.push({ d: d + f.layer, t: [f.m, P[0][0], P[0][1], P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], L[0], L[i], L[i + 1]] });
  }
  items.sort((a, b) => a.d - b.d); r = items.map(i => i.t); headTris.set(key, r); if (headTris.size > 4000) headTris.delete(headTris.keys().next().value);
  return r;
}
export function debugFeet(spec) { return buildFaces(spec).meta.feet; }
export function computeSprite(spec, yawIdx, pitchIdx, N) {
  const key = spec + '@' + yawIdx + '|' + pitchIdx + '|' + N; let s = spriteCache.get(key); if (s) return s;
  let faces = meshCache.get(spec); if (!faces) { faces = buildFaces(spec); meshCache.set(spec, faces); if (meshCache.size > 900) meshCache.delete(meshCache.keys().next().value); }
  s = renderSprite(faces, yawIdx * 2 * Math.PI / N, ELEVS[pitchIdx]); spriteCache.set(key, s); if (spriteCache.size > CACHE_MAX) spriteCache.delete(spriteCache.keys().next().value); stats.sprites++; stats.bytes += s.bytes; return s;
}
export const getSprite = (pose, frame, yawIdx, pitchIdx, N) => computeSprite(pose + '|' + frame, yawIdx, pitchIdx, N);
const MUL = Array.from({ length: 12 }, (_, i) => .38 + i * .064), DEFC = { eye: '#1b1715', eyeW: '#ece7de', iris: '#2b1d14' };
function shade(hex, l) { const n = parseInt(hex.slice(1), 16), c = v => Math.max(0, Math.min(255, Math.round(v * MUL[l]))); return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`; }
export function kitColor(kit, mat, l) { const c = kit._c || (kit._c = {}), k = mat + l; return c[k] || (c[k] = shade(kit[mat] || DEFC[mat] || kit.skin, l)); }
export { POSE_FRAMES, sculpt, cover, hairThick, hairFront, beardMask, HR, HC, noise3, sstep };
