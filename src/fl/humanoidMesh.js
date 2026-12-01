// Humanoide 3D con esqueleto: una sola malla suavizada (torso, cuello, cabeza esculpida, hombros, brazos, piernas,
// zapatillas) con pesos de piel por hueso y colores por vértice (equipación, piel, pelo). Huesos con nombres
// estándar (compatibles con rigs Mixamo sin el prefijo "mixamorig"). Reposo anatómico: de pie, brazos caídos,
// frente hacia +z, izquierda del jugador hacia +x.
import * as THREE from 'three';
import { sculpt, cover, hairThick, hairFront, beardMask, HR, HC, noise3, sstep } from './playerSprites.js';

export const BONE_DEFS = [
  ['Hips', null, [0, .93, 0]],
  ['Spine', 'Hips', [0, .10, 0]], ['Spine1', 'Spine', [0, .16, 0]], ['Spine2', 'Spine1', [0, .15, 0]],
  ['Neck', 'Spine2', [0, .10, 0]], ['Head', 'Neck', [0, .07, 0]],
  ['LeftShoulder', 'Spine2', [.09, .08, 0]], ['LeftArm', 'LeftShoulder', [.095, 0, 0]], ['LeftForeArm', 'LeftArm', [0, -.30, 0]], ['LeftHand', 'LeftForeArm', [0, -.26, 0]],
  ['RightShoulder', 'Spine2', [-.09, .08, 0]], ['RightArm', 'RightShoulder', [-.095, 0, 0]], ['RightForeArm', 'RightArm', [0, -.30, 0]], ['RightHand', 'RightForeArm', [0, -.26, 0]],
  ['LeftUpLeg', 'Hips', [.095, -.02, 0]], ['LeftLeg', 'LeftUpLeg', [0, -.45, 0]], ['LeftFoot', 'LeftLeg', [0, -.44, 0]], ['LeftToeBase', 'LeftFoot', [0, -.03, .15]],
  ['RightUpLeg', 'Hips', [-.095, -.02, 0]], ['RightLeg', 'RightUpLeg', [0, -.45, 0]], ['RightFoot', 'RightLeg', [0, -.44, 0]], ['RightToeBase', 'RightFoot', [0, -.03, .15]],
];
export const BONE_INDEX = Object.fromEntries(BONE_DEFS.map((b, i) => [b[0], i]));
export function restPositions() { const pos = {}; for (const [n, p, o] of BONE_DEFS) { const pp = p ? pos[p] : [0, 0, 0]; pos[n] = [pp[0] + o[0], pp[1] + o[1], pp[2] + o[2]]; } return pos; }
export function makeSkeleton() {
  const bones = [], byName = {};
  for (const [n, p, o] of BONE_DEFS) { const b = new THREE.Bone(); b.name = n; b.position.set(o[0], o[1], o[2]); byName[n] = b; bones.push(b); if (p) byName[p].add(b); }
  return { bones, byName, root: bones[0] };
}

const BUILDS = {
  s: { leg: .86, arm: .82, sh: .94, tw: .9, td: .88, chest: .96, neck: .88, bulge: .6 },
  n: { leg: 1, arm: 1, sh: 1, tw: 1, td: 1, chest: 1, neck: 1, bulge: 1 },
  m: { leg: 1.13, arm: 1.25, sh: 1.08, tw: 1.09, td: 1.1, chest: 1.12, neck: 1.18, bulge: 1.8 },
};
const rgb = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

class GB {
  constructor() { this.p = []; this.c = []; this.si = []; this.sw = []; this.idx = []; }
  vert(x, y, z, col, bw) {
    this.p.push(x, y, z); this.c.push(col[0], col[1], col[2]);
    for (let i = 0; i < 4; i++) { const w = bw[i]; this.si.push(w ? w[0] : 0); this.sw.push(w ? w[1] : 0); }
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d, flip) { if (flip) { this.tri(a, d, c); this.tri(a, c, b); } else { this.tri(a, b, c); this.tri(a, c, d); } }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx); g.computeVertexNormals(); return g;
  }
}
const one = b => [[b, 1]];
const half = (a, b) => [[a, .5], [b, .5]];
// Tubo: anillos [t, rx, rz, color, bulto(+frente/−detrás), rzDetrás?] a lo largo de dir desde o; s y f son los ejes del anillo
function tube(G, o, dir, s, f, len, prof, bind, n = 16, flip = false) {
  const rings = [];
  for (const r of prof) {
    const off = r[4] || 0, rzb = r[5] ?? r[2], c = [o[0] + dir[0] * r[0] * len + f[0] * off, o[1] + dir[1] * r[0] * len + f[1] * off, o[2] + dir[2] * r[0] * len + f[2] * off], ring = [];
    for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, cx = Math.cos(a) * r[1], sn = Math.sin(a), cz = sn * (sn > 0 ? r[2] : rzb); ring.push(G.vert(c[0] + s[0] * cx + f[0] * cz, c[1] + s[1] * cx + f[1] * cz, c[2] + s[2] * cx + f[2] * cz, r[3], bind(r[0]))); }
    rings.push(ring);
  }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; G.quad(rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i], flip); }
  return rings;
}
function cap(G, ring, center, col, bw, outward) {
  const c = G.vert(center[0], center[1], center[2], col, bw), n = ring.length, p = G.p;
  const P = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], a = P(ring[0]), b = P(ring[1]), cc = P(c);
  const u = [a[0] - cc[0], a[1] - cc[1], a[2] - cc[2]], v = [b[0] - cc[0], b[1] - cc[1], b[2] - cc[2]], nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
  const pos = nx * outward[0] + ny * outward[1] + nz * outward[2] > 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (pos) G.tri(c, ring[i], ring[j]); else G.tri(c, ring[j], ring[i]); }
}
function sphere(G, c, rx, ry, rz, lat, lon, col, bw, colFn) {
  const R = [];
  for (let j = 0; j <= lat; j++) { const ph = Math.PI * j / lat, row = []; for (let i = 0; i < lon; i++) { const th = 2 * Math.PI * i / lon, d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)]; row.push(G.vert(c[0] + d[0] * rx, c[1] + d[1] * ry, c[2] + d[2] * rz, colFn ? colFn(d) : col, bw)); } R.push(row); }
  for (let j = 0; j < lat; j++) for (let i = 0; i < lon; i++) { const k = (i + 1) % lon; G.quad(R[j][i], R[j][k], R[j + 1][k], R[j + 1][i]); }
}
// Tubo por una polilínea (dedos): un anillo por punto, eje lateral cercano a 'side', punta cerrada.
function polyTube(G, pts, radii, col, bw, n = 8, side = [1, 0, 0], flat = 1) {
  const rings = [];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    let T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const tl = Math.hypot(...T); T = T.map(v => v / tl);
    const d = side[0] * T[0] + side[1] * T[1] + side[2] * T[2]; let s = [side[0] - d * T[0], side[1] - d * T[1], side[2] - d * T[2]]; const sl = Math.hypot(...s); s = s.map(v => v / sl);
    const f = [T[1] * s[2] - T[2] * s[1], T[2] * s[0] - T[0] * s[2], T[0] * s[1] - T[1] * s[0]], r = radii[k], ring = [];
    for (let i = 0; i < n; i++) { const an = 2 * Math.PI * i / n, cx = Math.cos(an) * r, cz = Math.sin(an) * r * flat, p = pts[k]; ring.push(G.vert(p[0] + s[0] * cx + f[0] * cz, p[1] + s[1] * cx + f[1] * cz, p[2] + s[2] * cx + f[2] * cz, col, bw)); }
    rings.push({ ring, T });
  }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; G.quad(rings[k].ring[i], rings[k].ring[j], rings[k + 1].ring[j], rings[k + 1].ring[i]); }
  const last = rings[rings.length - 1], tip = pts[pts.length - 1], rr = radii[radii.length - 1] * .7;
  cap(G, last.ring, [tip[0] + last.T[0] * rr, tip[1] + last.T[1] * rr, tip[2] + last.T[2] * rr], col, bw, last.T);
}
// Cadena de falanges con curvatura: arranca en 'o' con dirección 'dir', cada tramo gira 'bend' rad hacia 'curl'
function digit(o, dir, curl, lens, bends) {
  const pts = [o]; let d = dir.slice(), p = o.slice();
  for (let k = 0; k < lens.length; k++) {
    const c = Math.cos(bends[k]), s = Math.sin(bends[k]); d = [d[0] * c + curl[0] * s, d[1] * c + curl[1] * s, d[2] * c + curl[2] * s]; const dl = Math.hypot(...d); d = d.map(v => v / dl);
    const dc = d[0] * curl[0] + d[1] * curl[1] + d[2] * curl[2]; curl = [curl[0] - dc * d[0], curl[1] - dc * d[1], curl[2] - dc * d[2]]; const cl = Math.hypot(...curl); curl = curl.map(v => v / cl);
    p = [p[0] + d[0] * lens[k], p[1] + d[1] * lens[k], p[2] + d[2] * lens[k]]; pts.push(p);
  }
  return pts;
}
// Mano: palma, cuatro dedos con tres falanges en curva relajada y pulgar oponible. Todo pesa en el hueso de la mano.
function buildHand(G, wr, side, col, bw, wbw, open = false) {
  // Posición neutra: la palma mira hacia el muslo (−side·x), los dedos se reparten de delante (índice) a atrás (meñique)
  // y se cierran hacia la palma. Así, al correr, se ve el canto de la mano y no una palma abierta que saluda.
  const IN = [-side, 0, 0];
  const palm = tube(G, wr, [0, -1, 0], [0, 0, 1], [1, 0, 0], .092, [[0, .025, .021, col], [.3, .036, .021, col], [.8, .040, .018, col], [1, .037, .015, col]], t => t < .15 && wbw ? wbw : bw, 12, true);
  cap(G, palm[palm.length - 1], [wr[0], wr[1] - .094, wr[2]], col, bw, [0, -1, 0]);
  const bend = open ? [.12, .3, .22] : [.5, .95, .7]; // guantes del arquero abiertos; dedos de campo en puño suelto
  const F = [[.0245, .040, .026, .020, .0079], [.0083, .045, .029, .021, .0083], [-.0083, .042, .027, .020, .0079], [-.0238, .033, .021, .017, .0069]];
  F.forEach(([zo, l1, l2, l3, r], k) => {
    const o = [wr[0] - side * .002, wr[1] - .086, wr[2] + zo];
    const pts = digit(o, [0, -1, zo * 1.4], IN, [l1, l2, l3], [bend[0] + k * .05, bend[1], bend[2]]);
    polyTube(G, pts, [r, r * .93, r * .85, r * .74], col, bw, 10, [0, 0, 1], .88);
  });
  // pulgar: nace delante en la base de la palma y se cruza hacia la palma
  const t0 = [wr[0] - side * .008, wr[1] - .03, wr[2] + .03];
  const tp = digit(t0, [-side * .3, -.7, .6], [-side * .8, -.1, -.5], [.032, .029, .024], open ? [.1, .2, .2] : [.3, .45, .35]);
  polyTube(G, tp, [.0115, .0102, .0094, .0082], col, bw, 8, [1, 0, 0], .9);
}
// Bota: capellada, contrafuerte y franja en color de acento, cordones, suela plana clara y tacos.
function buildBoot(G, an, C, footB, toeB) {
  const heel = [an[0], .046, an[2] - .068], toe = [an[0], .030, an[2] + .218], dx = toe[0] - heel[0], dy = toe[1] - heel[1], dz = toe[2] - heel[2], L = Math.hypot(dx, dy, dz), dir = [dx / L, dy / L, dz / L];
  const prof = [[0, .038, .044], [.08, .043, .048], [.22, .046, .050], [.4, .047, .047], [.58, .048, .040], [.72, .046, .034], [.86, .040, .027], [.95, .032, .021], [1, .022, .016]];
  const radAt = t => { for (let k = 0; k < prof.length - 1; k++) if (t <= prof[k + 1][0]) { const u = (t - prof[k][0]) / (prof[k + 1][0] - prof[k][0]); return [prof[k][1] + (prof[k + 1][1] - prof[k][1]) * u, prof[k][2] + (prof[k + 1][2] - prof[k][2]) * u]; } return [prof.at(-1)[1], prof.at(-1)[2]]; };
  const bw = t => t < .62 ? footB : t < .8 ? [[footB[0][0], .5], [toeB[0][0], .5]] : toeB;
  // colores por zona: suela clara abajo, contrafuerte y panel lateral de acento, cordones arriba
  const NA = 32, edges = [.13, .30, .62, .38, .425, .47, .515, .56, .605, .65], ts = new Set();
  for (let k = 0; k <= 20; k++) ts.add(+(k / 20).toFixed(4)); const T = [...ts, ...edges].sort((a, b) => a - b);
  const colorAt = (t, i) => {
    const a = 2 * Math.PI * i / NA, sa = Math.sin(a), side = Math.abs(Math.cos(a)) > .5;
    if (sa < -.5) return C.sole;                                    // suela (incluye el canto)
    if (t < .13) return C.bootAccent;                                // contrafuerte del talón
    if (side && t > .30 && t < .62 && sa > -.5 && sa < .2) return C.bootAccent; // panel lateral liso
    if (sa > .85 && t > .38 && t < .65) return Math.floor((t - .38) / .045) % 2 ? C.boots : C.lace; // cordones
    return C.boots;
  };
  const rings = [], eps = 1e-4;
  const ringAt = (t, tc) => {
    const [rx, rz] = radAt(t), c = [heel[0] + dir[0] * t * L, heel[1] + dir[1] * t * L, heel[2] + dir[2] * t * L], ring = [];
    for (let i = 0; i < NA; i++) {
      const a = 2 * Math.PI * i / NA; let y = c[1] + Math.sin(a) * rz; if (y < .005) y = .005; // suela plana
      ring.push(G.vert(c[0] + Math.cos(a) * rx, y, c[2], colorAt(tc, i), bw(t)));
    }
    return ring;
  };
  for (const t of T) { if (edges.includes(t)) { rings.push(ringAt(t, t - eps)); rings.push(ringAt(t, t + eps)); } else rings.push(ringAt(t, t)); }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < NA; i++) { const j = (i + 1) % NA; G.quad(rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]); }
  cap(G, rings[0], [heel[0], heel[1], heel[2] - .004], C.bootAccent, bw(0), [0, 0, -1]); cap(G, rings.at(-1), [toe[0], toe[1] - .004, toe[2] + .004], C.boots, bw(1), [0, 0, 1]);
  // tacos: dos en el talón, cuatro en la planta
  for (const [t, ox] of [[.07, .018], [.07, -.018], [.2, 0], [.55, .024], [.55, -.022], [.72, .02], [.72, -.02], [.87, 0]]) {
    const p = [heel[0] + ox, .008, heel[2] + dir[2] * t * L];
    const st = tube(G, p, [0, -1, 0], [1, 0, 0], [0, 0, 1], .013, [[0, .0062, .0062, C.stud], [1, .0042, .0042, C.stud]], () => bw(t), 6);
    cap(G, st[1], [p[0], p[1] - .013, p[2]], C.stud, bw(t), [0, -1, 0]);
  }
}
// Pesos por altura: lista de [y, hueso]; entre dos paradas, mezcla lineal
const byHeight = stops => y => {
  if (y <= stops[0][0]) return one(stops[0][1]); if (y >= stops[stops.length - 1][0]) return one(stops[stops.length - 1][1]);
  for (let i = 0; i < stops.length - 1; i++) { const [y0, b0] = stops[i], [y1, b1] = stops[i + 1]; if (y >= y0 && y <= y1) { const t = (y - y0) / (y1 - y0); return [[b0, 1 - t], [b1, t]]; } }
  return one(stops[0][1]);
};

/**
 * Malla del futbolista. kit: colores (shirt, shorts, socks, boots, skin, hair, lip, stubble, beard, iris, brow, hand, number).
 * style: 'h#b#' (peinado, barba). build: 's' | 'n' | 'm'.
 */
export function buildHumanoid(kit, style = 'h0b0', build = 'n') {
  const B = BUILDS[build] || BUILDS.n, G = new GB(), I = BONE_INDEX, R = restPositions();
  const C = { shirt: rgb(kit.shirtA || kit.shirt), shorts: rgb(kit.shorts), socks: rgb(kit.socks), boots: rgb(kit.boots), skin: rgb(kit.skin), hand: rgb(kit.hand || kit.skin), bootAccent: rgb(kit.bootAccent || '#e8e8e2'), sole: rgb(kit.sole || '#d9d6cc'), lace: rgb(kit.lace || '#f2f2ee'), stud: rgb('#8e9196'), hair: rgb(kit.hair), lip: rgb(kit.lip || kit.skin), stubble: rgb(kit.stubble || kit.skin), beard: rgb(kit.beard || kit.hair), iris: rgb(kit.iris || '#2b1d14'), brow: rgb(kit.brow || kit.hair), eyeW: rgb('#ece7de') };
  const DOWN = [0, -1, 0], UP = [0, 1, 0], X = [1, 0, 0], Z = [0, 0, 1];
  const hy = R.Hips[1];
  // ---- tronco (de la pelvis a la base del cuello), frente y espalda con radios distintos
  const tw = B.tw, td = B.td, ch = B.chest;
  const trunk = [
    [-.14, .150 * tw, .100 * td, C.shorts, 0, .108 * td], [-.05, .168 * tw, .112 * td, C.shorts, 0, .130 * td], [.03, .166 * tw, .104 * td, C.shorts, 0, .118 * td], [.09, .153 * tw, .096 * td, C.shorts, 0, .100 * td],
    [.09, .160 * tw, .104 * td, C.shirt, 0, .106 * td], [.16, .147 * tw, .095 * td, C.shirt, 0, .098 * td], [.26, .158 * tw * ch, .108 * td * ch, C.shirt, 0, .104 * td], [.34, .180 * tw * ch, .124 * td * ch, C.shirt, 0, .112 * td],
    [.40, .198 * tw * ch, .118 * td * ch, C.shirt, 0, .112 * td], [.45, .200 * tw * ch, .104 * td * ch, C.shirt, 0, .106 * td], [.50, .152 * tw, .084 * td, C.shirt, 0, .092 * td], [.535, .080 * B.neck, .064 * B.neck, C.shirt, 0, .068 * B.neck],
  ];
  const trunkBind = byHeight([[hy - .02, I.Hips], [hy + .10, I.Spine], [hy + .26, I.Spine1], [hy + .41, I.Spine2]]);
  const trunkRings = tube(G, [0, hy, 0], UP, X, Z, 1, trunk, t => trunkBind(hy + t), 20, true);
  cap(G, trunkRings[0], [0, hy - .14, 0], C.shorts, one(I.Hips), DOWN);
  // ---- cuello (se funde con la base del cráneo)
  tube(G, [0, hy + .52, 0], UP, X, Z, .085, [[0, .062 * B.neck, .066 * B.neck, C.skin], [.5, .058 * B.neck, .060 * B.neck, C.skin], [1, .056 * B.neck, .058 * B.neck, C.skin]], t => t < .3 ? half(I.Spine2, I.Neck) : one(I.Neck), 14, true);
  // ---- cabeza esculpida (misma escultura que los sprites): piel, pelo y barba en una sola superficie
  const hs = +style[1], bd = +style[3], HS = 1.07, hc = [0, hy + .68, 0], LAT = 36, LON = 56, rows = [];
  for (let j = 0; j <= LAT; j++) {
    const ph = Math.PI * j / LAT, row = [];
    for (let i = 0; i < LON; i++) {
      const th = 2 * Math.PI * i / LON, d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
      let p = sculpt(d); const cv = cover(d, hairFront(hs)), bm = bd ? beardMask(p) : 0, nrm = new THREE.Vector3(d[0] / HR[0], d[1] / HR[1], d[2] / HR[2]).normalize();
      const t = cv * hairThick(d, hs) + bm * (bd === 2 ? .006 + .004 * Math.max(0, -d[1]) : .0016);
      p = [(p[0] + nrm.x * t) * HS, (p[1] + nrm.y * t) * HS, (p[2] + nrm.z * t) * HS];
      const q = [p[0] / HS - HC[0], p[1] / HS - HC[1], p[2] / HS - HC[2]];
      const strand = .86 + .28 * (.5 + .5 * noise3(d[0] * 140, d[1] * 40, d[2] * 140));
      let col = cv > .5 ? (hs === 3 || (hs === 1 && d[1] <= .34) ? C.stubble : C.hair.map(v => v * strand)) : bm > .5 ? (bd === 2 ? C.beard : C.stubble) : (q[2] > .05 && Math.abs(q[0]) < .021 && q[1] > -.073 && q[1] < -.051 ? C.lip : C.skin);
      if (cv > .15 && cv <= .5) col = col.map((v, k) => v * .5 + (hs === 3 ? C.stubble : C.hair)[k] * .5);
      row.push(G.vert(hc[0] + p[0], hc[1] + p[1], hc[2] + p[2], col, one(I.Head)));
    }
    rows.push(row);
  }
  for (let j = 0; j < LAT; j++) for (let i = 0; i < LON; i++) { const k = (i + 1) % LON; G.quad(rows[j][i], rows[j][k], rows[j + 1][k], rows[j + 1][i]); }
  for (const sd of [-1, 1]) {
    sphere(G, [hc[0] + sd * .031 * HS, hc[1] + .02 * HS, hc[2] + .068 * HS], .0105 * HS, .0054 * HS, .0125 * HS, 6, 14, C.eyeW, one(I.Head));
    sphere(G, [hc[0] + sd * .031 * HS, hc[1] + .0202 * HS, hc[2] + .0797 * HS], .0061 * HS, .0058 * HS, .0016 * HS, 4, 12, C.iris, one(I.Head));
    sphere(G, [hc[0] + sd * .032 * HS, hc[1] + .045 * HS, hc[2] + .085 * HS], .02 * HS, .0042 * HS, .0055 * HS, 3, 12, C.brow, one(I.Head));
    sphere(G, [hc[0] + sd * .077 * HS, hc[1] + .006 * HS, hc[2] - .006 * HS], .011 * HS, .03 * HS, .021 * HS, 5, 10, C.skin, one(I.Head));
  }
  if (hs === 5) sphere(G, [hc[0], hc[1] + .1 * HS, hc[2] - .074 * HS], .03, .028, .029, 6, 12, C.hair, one(I.Head));
  // ---- brazos
  const ar = B.arm, bul = B.bulge;
  for (const [side, pre] of [[1, 'Left'], [-1, 'Right']]) {
    const sh = R[pre + 'Arm'], el = R[pre + 'ForeArm'], wr = R[pre + 'Hand'];
    sphere(G, [sh[0] - side * .012, sh[1] - .022, sh[2]], .068 * ar, .07 * ar, .072 * ar, 6, 12, C.shirt, half(I.Spine2, I[pre + 'Arm']));
    tube(G, sh, DOWN, X, Z, .30, [[0, .066 * ar, .068 * ar, C.shirt], [.40, .061 * ar, .063 * ar, C.shirt], [.40, .046 * ar, .050 * ar, C.skin, .002 * bul], [.56, .046 * ar, .054 * ar, C.skin, .007 * bul], [.78, .041 * ar, .046 * ar, C.skin, .003 * bul], [1, .036 * ar, .038 * ar, C.skin]], () => one(I[pre + 'Arm']), 14);
    sphere(G, el, .038 * ar, .038 * ar, .038 * ar, 5, 12, C.skin, half(I[pre + 'Arm'], I[pre + 'ForeArm']));
    const fa = (1 + ar) / 2;
    tube(G, el, DOWN, X, Z, .26, [[0, .037 * fa, .039 * fa, C.skin], [.18, .044 * fa, .043 * fa, C.skin, .004 * bul], [.5, .038 * fa, .036 * fa, C.skin], [.85, .029 * fa, .026 * fa, C.skin], [1, .026 * fa, .024 * fa, C.skin]], t => t > .8 ? [[I[pre + 'ForeArm'], 1 - (t - .8) * 2.5], [I[pre + 'Hand'], (t - .8) * 2.5]] : one(I[pre + 'ForeArm']), 14);
    buildHand(G, wr, side, C.hand, one(I[pre + 'Hand']), half(I[pre + 'ForeArm'], I[pre + 'Hand']), !!kit.hand);
  }
  // ---- piernas y zapatillas
  const lg = B.leg;
  for (const [side, pre] of [[1, 'Left'], [-1, 'Right']]) {
    const hp = R[pre + 'UpLeg'], kn = R[pre + 'Leg'], an = R[pre + 'Foot'];
    tube(G, hp, DOWN, X, Z, .45, [[0, .090 * lg, .098 * lg, C.shorts], [.18, .098 * lg, .104 * lg, C.shorts], [.34, .097 * lg, .102 * lg, C.shorts], [.34, .083 * lg, .089 * lg, C.skin, .004 * bul], [.5, .080 * lg, .090 * lg, C.skin, .010 * bul], [.68, .071 * lg, .079 * lg, C.skin, .008 * bul], [.86, .058 * lg, .063 * lg, C.skin, .004 * bul], [1, .054 * lg, .057 * lg, C.skin]], () => one(I[pre + 'UpLeg']), 16);
    sphere(G, kn, .055 * lg, .058 * lg, .058 * lg, 5, 12, C.skin, half(I[pre + 'UpLeg'], I[pre + 'Leg']));
    sphere(G, [kn[0], kn[1], kn[2] + .038 * lg], .03, .034, .02, 4, 10, C.skin, half(I[pre + 'UpLeg'], I[pre + 'Leg']));
    const sl = (1 + lg) / 2 + (lg - 1) * .3;
    tube(G, kn, DOWN, X, Z, .44, [[0, .052 * sl, .055 * sl, C.skin], [.1, .055 * sl, .06 * sl, C.socks], [.26, .058 * sl, .074 * sl, C.socks, -.012 * bul], [.42, .054 * sl, .068 * sl, C.socks, -.01 * bul], [.62, .046 * sl, .052 * sl, C.socks, -.004 * bul], [.86, .037 * sl, .04 * sl, C.socks], [1, .035 * sl, .037 * sl, C.socks]], () => one(I[pre + 'Leg']), 16);
    sphere(G, an, .036, .036, .036, 4, 10, C.socks, half(I[pre + 'Leg'], I[pre + 'Foot']));
    buildBoot(G, an, C, one(I[pre + 'Foot']), one(I[pre + 'ToeBase']));
  }
  return G.build();
}

/** Textura del dorsal (nombre de equipo genérico arriba y número). */
export function numberTexture(num, color, bg, name = '', outline = null) {
  const c = document.createElement('canvas'); c.width = 160; c.height = 200; const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, 160, 200); } g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  // con contorno (camisetas a franjas del modelo realista): el número se lee sobre cualquier franja
  const txt = (s, x, y, lw) => { if (outline) { g.strokeStyle = outline; g.lineWidth = lw; g.lineJoin = 'round'; g.strokeText(s, x, y); } g.fillText(s, x, y); };
  if (name) { g.font = '800 26px Inter, Arial, sans-serif'; txt(String(name).toUpperCase(), 80, 30, 6); }
  g.font = '900 118px Inter, Arial, sans-serif'; txt(String(num), 80, 118, 12);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
