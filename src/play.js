// La jugada: tiro libre directo. Todo es función del tiempo de la jugada (t) más la física del balón, que se
// simula con paso fijo desde t = 0. Así la repetición (o rebobinar) da exactamente lo mismo que en vivo.
import { clipDur, clipPeak, clipV, clipKick } from './real.js';
import { S, P, clamp, mix, smooth, ease, emit, angDiff } from './core.js';
import { newBall, stepBall, launch, solveShot, flight } from './ball.js';
import { makePlayer, people, pose, blend, mirror, gait, frames, bonePos } from './players.js';

export const DEFAULTS = {
  dist: 25.8, side: 5.2, foot: 'R',
  speed: 99,        // km/h
  spin: 9.5,        // rps lateral (efecto)
  top: 2.5,         // rps liftado
  tz: 2.95, ty: 2.12, // punto de llegada en el arco (desde el centro; y = altura)
  wallN: 4, keeper: 'replica', crocodile: true,
  // parámetros entrenables en el Estudio de escenas (los valores por defecto reproducen la réplica)
  runL: 4.4, runAng: .55, runT: 1.55,
  stLean: 0, stCrouch: 0, stYaw: .25, stArms: 0,
  celSpeed: 7.2, celAng: 0, celScale: 1, slide: 3.6,
  gkDelay: .5, gkStep: .35, gkStepT: .35, gkReact: .3,
  wJumpT: .06, wJumpH: .42, wJumpD: .56,
  // jugada «bicicleta y gol»: conducción, bicicletas, empuje al costado y remate
  play: 'libre', dribL: 15, dribT: 3.2, biciN: 2, biciT: .42, biciW: .14, biciDip: .08, pushD: 1.5,
};
/** Valores de cada jugada: al cambiar de jugada se aplican sobre la configuración. */
export const PRESETS = {
  libre: { play: 'libre', dist: 25.8, side: 5.2, speed: 99, spin: 9.5, top: 2.5, tz: 2.95, ty: 2.12, wallN: 4, keeper: 'replica' },
  bici: { play: 'bici', dist: 21.5, side: -4.5, speed: 112, spin: 4.5, top: 1.5, tz: 2.75, ty: 1.05, wallN: 0, keeper: 'normal' },
};

export const T = { whistle: 7.4, contact: 9.6 };
export const PLAY = { cfg: null, T, ball: newBall(), simT: 0, sol: null, info: null, cast: null, net: null, outcome: null, events: [] };

// ---------- reparto (se crea una sola vez) ----------
export function makeCast() {
  if (PLAY.cast) return PLAY.cast;
  const c = {};
  c.kicker = makePlayer({ kit: 'home', num: '8', seed: 3, style: 'h2b1', skin: '#d6a27f', hair: '#3b2a1a', build: 'n' });
  c.decoy = makePlayer({ kit: 'home', num: '10', seed: 5, style: 'h0b0', skin: '#8d5a3b', hair: '#0f0f10' });
  c.att = [makePlayer({ kit: 'home', num: '6', seed: 1, build: 'm' }), makePlayer({ kit: 'home', num: '9', seed: 9 }), makePlayer({ kit: 'home', num: '4', seed: 11, build: 'm' })];
  c.wall = [0, 1, 2, 3, 4, 5].map(i => makePlayer({ kit: 'away', num: ['5', '14', '15', '8', '10', '18'][i], seed: 20 + i, build: i % 2 ? 'n' : 'm' }));
  c.croc = makePlayer({ kit: 'away', num: '20', seed: 31 });
  c.def = [makePlayer({ kit: 'away', num: '4', seed: 33, build: 'm' }), makePlayer({ kit: 'away', num: '2', seed: 35 }), makePlayer({ kit: 'away', num: '22', seed: 37 })];
  c.gk = makePlayer({ kit: 'gk', num: '1', seed: 41, style: 'h3b0', skin: '#e6b291', hair: '#252522', scale: 1.04 });
  c.ref = makePlayer({ kit: 'ref', num: '', seed: 50, style: 'h4b0', skin: '#e6b291', hair: '#1d1a17' });
  PLAY.cast = c; return c;
}

// ---------- preparación geométrica ----------
export function setup(cfg) {
  const c = makeCast(); PLAY.cfg = cfg = { ...DEFAULTS, ...cfg };
  const bici = cfg.play === 'bici';
  if (bici) { const t0 = 1, tD = t0 + cfg.dribT, tP = tD + cfg.biciN * cfg.biciT; T.contact = tP + .55; T.whistle = T.contact - 2.2; }
  else { T.contact = 9.6; T.whistle = 7.4; }
  const zB = cfg.side, xB = P.hl - Math.sqrt(Math.max(1, cfg.dist * cfg.dist - zB * zB));
  const B = { x: xB, z: zB }, sideSg = zB >= 0 ? 1 : -1;
  // barrera a 9,15 m: el hombre de fuera tapa el palo cercano; el resto hacia el centro
  const near = { x: P.hl, z: sideSg * (P.gw2 + .35) }, cen = { x: P.hl, z: 0 };
  const un = norm(near.x - B.x, near.z - B.z), uc = norm(cen.x - B.x, cen.z - B.z);
  const W0 = { x: B.x + un.x * 9.15, z: B.z + un.z * 9.15 };
  let pr = { x: -uc.z, z: uc.x }; if (pr.z * sideSg > 0) pr = { x: -pr.x, z: -pr.z };
  const n = bici ? 0 : clamp(cfg.wallN | 0, 0, 6);
  const wall = []; for (let i = 0; i < n; i++) wall.push({ x: W0.x + pr.x * i * .56, z: W0.z + pr.z * i * .56 });
  const wallMid = n ? { x: (wall[0].x + wall[n - 1].x) / 2, z: (wall[0].z + wall[n - 1].z) / 2 } : W0;
  // solución del tiro
  const sign = cfg.foot === 'R' ? 1 : -1, speed = cfg.speed / 3.6;
  const sol = solveShot(B.x, B.z, cfg.tz, cfg.ty, speed, cfg.spin * sign, cfg.top);
  const fl = flight(B.x, B.z, speed, sol.yaw, sol.elev, cfg.spin * sign, cfg.top, P.hl, { pts: true, wallD: 9.15 });
  // arquero: sobre la línea, cargado hacia el lado que no cubre la barrera
  const gk = bici ? { x: P.hl - 1.1, z: B.z * .2 } : { x: P.hl - .45, z: -sideSg * .7 };
  // pateador: carrera en diagonal desde atrás y al costado del pie de apoyo
  const aimYaw = sol.yaw, appYaw = aimYaw + sign * cfg.runAng, thetaC = aimYaw + sign * .32;
  const off = kickOffset(c.kicker, cfg.foot, thetaC);
  const Rc = { x: B.x - Math.cos(aimYaw) * .1 - off.x, z: B.z - Math.sin(aimYaw) * .1 - off.z };
  const runL = cfg.runL, start = { x: Rc.x - Math.cos(appYaw) * runL, z: Rc.z - Math.sin(appYaw) * runL };
  PLAY.sol = sol; PLAY.info = { B, wall, wallMid, gk, aimYaw, appYaw, thetaC, Rc, start, runL, sign, speed, fl, un, uc, sideSg, pr, W0 };
  if (bici) {
    // el balón llega al punto de remate empujado desde fuera (D); antes, la conducción desde S0
    const u = norm(P.hl - B.x, -B.z); let out = { x: -u.z, z: u.x }; if (out.z * sideSg < 0) out = { x: -out.x, z: -out.z };
    const D = { x: B.x - u.x * 1.0 + out.x * cfg.pushD, z: B.z - u.z * 1.0 + out.z * cfg.pushD };
    const S0 = { x: D.x - u.x * cfg.dribL + out.x * 2.2, z: D.z - u.z * cfg.dribL + out.z * 2.2 }, dir = norm(D.x - S0.x, D.z - S0.z), Ld = Math.hypot(D.x - S0.x, D.z - S0.z);
    const t0 = 1, tD = t0 + cfg.dribT, tP = tD + cfg.biciN * cfg.biciT;
    Object.assign(PLAY.info, { bici: true, u, out, D, S0, dir, Ld, t0, tD, tP, start: S0, touchL: Ld / Math.max(1, Math.round(Ld / 1.9)) });
  }
  PLAY.simT = 0; resetBall(); PLAY.outcome = null; PLAY.net = null; PLAY.save = null; PLAY.events = [];
  // quién aparece
  c.wall.forEach((p, i) => p.root.visible = i < n); c.croc.root.visible = !!cfg.crocodile && n > 0; c.decoy.root.visible = !bici;
  return PLAY;
}
const norm = (x, z) => { const l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; };

// Desplazamiento del pie que golpea respecto a la raíz del jugador, en el instante del contacto
function kickOffset(k, foot, theta) {
  k.x = 0; k.z = 0; k.theta = theta; k.jump = 0;
  let Pp = frames('kick', 3, 6); if (foot === 'R') Pp = mirror(Pp);
  k.P = Pp; k.root.position.set(0, 0, 0); k.root.rotation.y = Math.PI / 2 - theta;
  const look = k.look; k.look = null; updateOne(k); k.look = look;
  const p = bonePos(k, foot === 'R' ? 'RightToeBase' : 'LeftToeBase');
  return { x: p.x, z: p.z };
}
let updateOne = () => {};
export function setUpdateOne(f) { updateOne = f; }

function resetBall() { const b = PLAY.ball, I = PLAY.info; Object.assign(b, newBall()); b.x = I.B.x; b.z = I.B.z; b.y = P.ballR; }

// ---------- física del balón con paso fijo; rebobina si hace falta ----------
const DT = 1 / 240;
export function simTo(t) {
  if (t < PLAY.simT - 1e-6) { PLAY.simT = 0; resetBall(); PLAY.outcome = null; PLAY.net = null; PLAY.save = null; }
  const b = PLAY.ball, I = PLAY.info, cfg = PLAY.cfg;
  while (PLAY.simT + DT <= t + 1e-9) {
    const tt = PLAY.simT + DT;
    if (!b.free && PLAY.simT < T.contact && tt >= T.contact) {
      launch(b, I.speed, PLAY.sol.yaw, PLAY.sol.elev, cfg.spin * I.sign, cfg.top);
      emit('kick', { speed: I.speed });
    }
    if (b.free) {
      b.t = tt - T.contact;
      const px = b.x, wasGoal = b.goal;
      stepBall(b, DT, bodiesAt(tt));
      keeperTouch(tt);
      if (b.goal && !wasGoal) PLAY.outcome = PLAY.outcome || { kind: 'goal', t: tt, z: b.crossed.z, y: b.crossed.y };
      if (b.netHit && !PLAY.net) PLAY.net = { t: tt, x: b.x, y: b.y, z: b.z, v: Math.abs(b.vx) / .12 };
      if (!PLAY.outcome && b.x - P.ballR > P.hl + .08 && !b.goal) PLAY.outcome = { kind: 'out', t: tt };
      if (!PLAY.outcome && b.touched.length) PLAY.outcome = { kind: 'wall', t: tt };
      if (!PLAY.outcome && b.hitPost) PLAY.outcome = { kind: 'post', t: tt };
    }
    if (!b.free && I.bici) dribbleBall(b, tt);
    PLAY.simT = tt;
  }
  if (!b.free && I.bici) dribbleBall(b, Math.max(PLAY.simT, Math.min(t, T.contact)));
}

// Jugadores como cilindros para el choque con el balón (barrera saltando, arquero)
function bodiesAt(t) {
  const I = PLAY.info, out = [];
  I.wall.forEach((w, i) => { const j = wallJump(t, i); out.push({ id: 'w' + i, x: w.x, z: w.z, y0: j, y1: j + 1.86, r: .2 }); });
  return out;
}
export function wallJump(t, i) { const c = PLAY.cfg, t0 = T.contact + c.wJumpT + i * .02, u = (t - t0) / c.wJumpD; return u > 0 && u < 1 ? 4 * c.wJumpH * u * (1 - u) : 0; }

// ---------- arquero: reacción, estirada y alcance ----------
function keeperPlan() {
  const I = PLAY.info, cfg = PLAY.cfg, fl = I.fl;
  const react = cfg.keeper === 'replica' ? .62 : cfg.keeper === 'facil' ? .2 : cfg.gkReact;
  const dz = fl.z - I.gk.z, dir = Math.sign(dz) || 1, need = Math.abs(dz);
  return { react, dir, need, tCross: T.contact + fl.t, zc: fl.z, yc: fl.y, dur: cfg.keeper === 'facil' ? .5 : .68, cap: cfg.keeper === 'facil' ? 3.3 : 2.5 };
}
export function keeperState(t) {
  const I = PLAY.info, K = keeperPlan(), t0 = T.contact + K.react;
  // «como en el video»: el arquero se queda clavado, apenas un paso de reacción
  if (PLAY.cfg.keeper === 'replica') { const c = PLAY.cfg, u = clamp((t - (T.contact + c.gkDelay)) / c.gkStepT, 0, 1); return { z: I.gk.z + K.dir * c.gkStep * smooth(u), jump: 0, dive: 0, step: u, K }; }
  // la estirada se cronometra para estar en el aire cuando llega el balón
  const tS = Math.max(t0, K.tCross - .55), airT = (K.tCross + .1 - tS) * 2;
  const pre = smooth(clamp((t - t0 + .05) / Math.max(.12, tS - t0 + .05), 0, 1)), stepZ = K.need > .5 ? K.dir * .32 * pre : 0;
  if (t < tS || K.need < .5) return { z: I.gk.z + stepZ, jump: 0, dive: 0, pre, K };
  const u = clamp((t - tS) / (K.tCross - tS), 0, 1), reach = Math.min(K.need - .25, K.cap) * smooth(u);
  const high = clamp((K.yc - .9) / 1.3, 0, 1), air = Math.sin(clamp((t - tS) / airT, 0, 1) * Math.PI);
  const land = clamp((t - tS - airT) / .25, 0, 1);
  return { z: I.gk.z + K.dir * (.32 + Math.max(0, reach - .32)), jump: air * (.25 + 1.0 * high), dive: Math.max(.01, Math.min(1, (t - tS) / airT * .82 + land * .18)), high, K };
}
function keeperTouch(t) {
  const b = PLAY.ball, I = PLAY.info, ks = keeperState(t);
  if (PLAY.save || b.goal || b.netHit || b.touched.length || b.x < P.hl - 1.2 || b.x > P.hl + .05 || ks.dive <= 0) return;
  // manos: a la altura del balón si llega, a lo largo del cuerpo estirado
  const armTop = 2.05 + ks.jump + (ks.dive > .2 ? .4 : 0), lateral = Math.abs(b.z - ks.z);
  const handReach = .45 + ks.dive * (PLAY.cfg.keeper === 'facil' ? .85 : .58);
  if (lateral < handReach && b.y < armTop && Math.abs(b.x - (P.hl - .35)) < .3) {
    PLAY.save = { t }; b.vx = -Math.abs(b.vx) * .25; b.vz += ks.K.dir * 5.5; b.vy = Math.abs(b.vy) * .3 + 2.5; b.wx *= .2; b.wy *= .2; b.wz *= .2;
    if (!PLAY.outcome) PLAY.outcome = { kind: 'save', t };
    emit('save', {});
  }
}

// ---------- coreografía: pone a cada actor en su lugar y pose para el instante t ----------
export function choreo(t) {
  S.sceneT = t;
  const c = PLAY.cast, I = PLAY.info, cfg = PLAY.cfg, b = PLAY.ball, ballP = { x: b.x, y: b.y, z: b.z };
  const goal = PLAY.outcome && PLAY.outcome.kind === 'goal' ? PLAY.outcome.t : null;
  const goalCenter = { x: P.hl, y: 1.6, z: 0 };
  for (const p of people) { p.look = ballP; p.clip = null; }

  // --- pateador
  const k = c.kicker, tRun = T.contact - cfg.runT, tKick = T.contact - .42;
  if (I.bici && t < T.contact + .5) kickerBici(k, t);
  else if (t < tRun) {
    k.x = I.start.x; k.z = I.start.z; k.theta = I.aimYaw + I.sign * cfg.stYaw;
    let Pp = blend(pose('akimbo'), pose('breathe'), .25 + .25 * Math.sin(t * 2.1));
    if (t < 6.2) Pp = blend(Pp, pose('akimbo'), .7);
    k.P = Pp; k.look = t > 2.6 && t < 5.4 ? goalCenter : ballP;
    k.P = Object.assign({}, k.P, { lean: k.P.lean + cfg.stLean, hy: k.P.hy - cfg.stCrouch, lk: k.P.lk + cfg.stCrouch * 2.2, rk: k.P.rk + cfg.stCrouch * 2.2, lh: k.P.lh + cfg.stCrouch * 1.1, rh: k.P.rh + cfg.stCrouch * 1.1, lsa: k.P.lsa + cfg.stArms, rsa: k.P.rsa + cfg.stArms });
    if (t > tRun - .6) k.P = blend(k.P, gait('walk', .1), smooth((t - (tRun - .6)) / .6) * .5);
  } else if (t < T.contact + .5) {
    const u = clamp((t - tRun) / (T.contact - tRun), 0, 1), s = I.runL * Math.pow(u, 1.25);
    const after = Math.max(0, t - T.contact), sA = after * (2.2 - after * 1.6);
    k.x = I.start.x + Math.cos(I.appYaw) * s + Math.cos(I.thetaC) * sA; k.z = I.start.z + Math.sin(I.appYaw) * s + Math.sin(I.thetaC) * sA;
    k.theta = mix(I.appYaw, I.thetaC, smooth((t - tKick + .2) / .3));
    let Pp, Gr = gait('run', (s / 2.3) + .25);
    if (I.sign > 0) Gr = mirror(Gr);
    if (t < tKick) { Pp = Gr; CL(k, 'carrera', gaitT('carrera', s, I.runL * 1.25 * Math.pow(Math.max(u, .05), .25) / cfg.runT), 1, I.sign > 0); }
    else { const f = t < T.contact ? 3 * smooth((t - tKick) / (T.contact - tKick)) ** .9 : 3 + 2 * clamp((t - T.contact) / .5, 0, 1); Pp = frames('kick', f, 6); if (I.sign > 0) Pp = mirror(Pp); if (t < tKick + .12) Pp = blend(Gr, Pp, (t - tKick) / .12);
    }
    k.P = Pp; k.look = ballP;
    if (!penalClip(k, t, -1) && t >= tKick) k.clip = null;
  } else {
    // celebración: carrera con los brazos abiertos hacia el banderín y rodillazo
    const t0 = T.contact + .5, end = celebEnd(), dx = end.x - kStop().x, dz = end.z - kStop().z, L = Math.hypot(dx, dz), st = kStop();
    const tc = goal ? goal + .35 : Infinity;
    if (t < tc) {
      k.x = st.x; k.z = st.z; k.theta = I.thetaC; k.P = blend(frames('kick', 5, 6), pose('idle'), smooth((t - t0) / .5)); if (I.sign > 0) k.P = mirror(k.P); penalClip(k, t, -1);
      const oc = PLAY.outcome; if (oc && oc.kind !== 'goal' && t > oc.t + .4) k.P = blend(k.P, pose('handsHead'), smooth((t - oc.t - .4) / .5));
    }
    else {
      const runT = runTime(cfg.celSpeed, L), u = t - tc;
      if (u < runT) { const s = runDist(cfg.celSpeed, u); k.x = st.x + dx / L * s; k.z = st.z + dz / L * s; k.theta = Math.atan2(dz, dx); CL(k, 'carrera', gaitT('carrera', s, cfg.celSpeed), 1 - smooth((u - runT + .3) / .3)); const g = gait('sprint', s / 3.1); k.P = blend(g, Object.assign({}, g, pose('airplane'), { lean: .15 }), clamp(u / .6, 0, 1) * .9); k.look = null; }
      else { const v = u - runT, v0 = cfg.celSpeed, ts = 2 * cfg.slide / v0, vc = Math.min(v, ts), sl = cfg.slide ? v0 * vc - v0 * vc * vc / (2 * ts) : 0; k.x = end.x + dx / L * sl; k.z = end.z + dz / L * sl; k.theta = Math.atan2(dz, dx); k.P = blend(gait('sprint', (L + sl) / 3.1), pose('kneeSlide'), smooth(v / .35)); k.look = null;
        if (v > ts) { const w = v - ts, e = Math.min(1, w / .6); k.P = Object.assign({}, k.P, { ls: k.P.ls + e * .35 * Math.sin(w * 4.2), rs: k.P.rs + e * .35 * Math.sin(w * 4.2 + .7), le: k.P.le + e * .25 * (1 + Math.sin(w * 4.2)), headTilt: k.P.headTilt - e * .2 * (1 + Math.sin(w * 2.1)), lean: k.P.lean - e * .06 * Math.sin(w * 2.1) }); } }
    }
  }
  k.jump = 0;

  if (I.bici) othersBici(t, goal, ballP);
  else {
  // --- compañero junto al balón (amago)
  const d = c.decoy, dBase = { x: I.B.x - Math.cos(I.aimYaw) * 1.1 + Math.sin(I.aimYaw) * 1.5 * I.sign, z: I.B.z - Math.sin(I.aimYaw) * 1.1 - Math.cos(I.aimYaw) * 1.5 * I.sign };
  teammate(d, t, dBase, I.aimYaw, goal, 0);
  c.att.forEach((a, i) => { const base = { x: P.hl - 12.5 - i * .7, z: [-6.5, -1.5, 4][i] * (I.sideSg > 0 ? -1 : 1) + (i === 2 ? 0 : 0) }; teammate(a, t, base, 0, goal, i + 1, true); });

  // --- barrera
  const wallTheta = Math.atan2(I.B.z - I.wallMid.z, I.B.x - I.wallMid.x);
  I.wall.forEach((w, i) => {
    const a = c.wall[i]; a.x = w.x; a.z = w.z; a.theta = wallTheta; a.jump = wallJump(t, i);
    let Pp = pose('wall'); if (a.jump > 0) Pp = blend(Pp, pose('wallJump'), clamp(a.jump / .25, 0, 1));
    if (t < T.whistle - 1.5) Pp = blend(pose('idle'), Pp, smooth((t - (T.whistle - 3)) / 1.5));
    if (goal && t > goal + .8) { const u = smooth((t - goal - .8) / .6); Pp = blend(Pp, pose(i % 2 ? 'handsHead' : 'dejected'), u); a.theta = wallTheta + Math.PI * u * (i % 2 ? .9 : 1); if (!(i % 2)) CL(a, 'lamento', t - goal - .8 + i * .15, u); }
    a.P = Pp;
  });
  // tumbado detrás de la barrera
  const cr = c.croc; if (cr.root.visible) { cr.x = I.wallMid.x + I.uc.x * .9; cr.z = I.wallMid.z + I.uc.z * .9; cr.theta = Math.atan2(I.pr.z, I.pr.x); cr.jump = 0; cr.P = Object.assign(pose('idle'), { pitch: -1.52, hy: .3, lean: 0, ls: 2.8, rs: 2.8, le: .3, re: .3, lsa: .3, rsa: .3, headTilt: .4 }); if (goal && t > goal + 1.2) cr.P = blend(cr.P, pose('dejected'), smooth((t - goal - 1.2) / .8)); }

  // --- defensas en el área
  c.def.forEach((a, i) => {
    const base = { x: P.hl - 11.8 - i * .5, z: [-5.5, -.5, 4.8][i] * (I.sideSg > 0 ? -1 : 1) };
    defender(a, t, base, goal, i);
  });

  }

  // --- arquero
  const g = c.gk, ks = keeperState(t); g.x = I.gk.x + (t < T.contact ? Math.sin(t * 2.3) * .03 : 0); g.theta = Math.PI;
  const shuffle = t < T.contact ? Math.sin(t * 3.1) * .12 * ease(T.whistle, T.whistle + .5, t) : 0;
  g.z = ks.z + shuffle + (I.bici && t < T.contact ? (b.z - I.B.z) * .2 : 0); g.jump = ks.jump;
  if (ks.step != null) {
    g.P = blend(pose('gkReady'), Object.assign(pose('gkReady'), { lean: .12, hy: .9, lk: .4, rk: .4 }), ks.step);
    if (t > 4.5) CL(g, 'arq_espera', t, 1 - ks.step);
    if (goal && t > goal + .9) { g.P = blend(g.P, pose('dejected'), smooth((t - goal - .9) / .7)); CL(g, 'lamento', t - goal - .9, smooth((t - goal - .9) / .6)); }
  } else if (ks.dive > 0) {
    const sgn = ks.K.dir < 0 ? 1 : -1, Dv = Object.assign(pose(sgn > 0 ? 'diveL' : 'diveR'), { roll: (1.05 + .3 * ks.high) * sgn }), lie = smooth((ks.dive - .82) / .18);
    g.P = blend(blend(pose('gkReady'), Dv, smooth(ks.dive * 2.6)), Object.assign({}, Dv, { roll: 1.5 * sgn, hy: .5 }), lie);
    if (t > ks.K.tCross + 1.5) { const u = smooth((t - ks.K.tCross - 1.5) / .8); g.P = blend(g.P, pose(goal ? 'dejected' : 'idle'), u); g.jump *= 1 - u; }
  } else { g.P = t < T.whistle - 1 ? blend(pose('idle'), pose('gkReady'), .4) : pose('gkReady'); if (ks.pre > 0 && ks.pre < 1) g.P = blend(g.P, pose('shuffle', ks.pre * 4), Math.sin(Math.PI * ks.pre) * .7); if (t > 4.5) CL(g, 'arq_espera', t); if (goal && t > goal + .8) { g.P = blend(g.P, pose('dejected'), smooth((t - goal - .8) / .7)); CL(g, 'lamento', t - goal - .8, smooth((t - goal - .8) / .6)); } }
  // el arquero organiza la barrera antes del pitazo
  if (!I.bici && t > 1 && t < 4.5) { g.P = Object.assign({}, g.P, { rs: 1.5, re: .15, rsa: .5 * Math.sin(t * 2.2) }); g.look = I.wallMid; }

  if (I.bici) refBici(c.ref, t, goal);
  else {
  // --- árbitro
  const r = c.ref, rBase = { x: I.B.x + I.uc.x * 4.6 - I.uc.z * 3.4 * I.sideSg, z: I.B.z + I.uc.z * 4.6 + I.uc.x * 3.4 * I.sideSg };
  r.x = rBase.x; r.z = rBase.z; r.theta = Math.atan2(I.B.z - r.z, I.B.x - r.x); r.jump = 0;
  r.P = Math.abs(t - T.whistle) < .55 ? pose('whistle') : pose('idle');
  if (Math.abs(t - T.whistle) >= .55) CL(r, 'quieto', t + 3);
  if (t > T.contact + .3) { const u = Math.min(1, (t - T.contact - .3) / 1.2); r.x += (P.hl - 14 - r.x) * smooth(u) * .2; r.P = gait('run', (t - T.contact) * 1.4); CL(r, 'trote', (t - T.contact) * 1.4 * clipDur('trote')); r.theta = Math.atan2(-r.z * .3, P.hl - r.x); }
  if (goal && t > goal + 1.2) { r.clip = null; r.P = pose('pointCenter'); r.theta = Math.PI; r.look = { x: 0, y: 1.6, z: 0 }; }
  }
}

// cuadro del clip de tiro (zurdo de origen; se refleja para el diestro) en que el pie toca el balón, medido con pruebas/kfit.mjs
const KICK_CT = .4;
// velocidad con la que el clip «sprint» de Mixamo pisa sin patinar (m/s): el clip avanza s / SPRINT_V
const SPRINT_V = 7.0, ACC = .45;
/** Distancia recorrida al arrancar desde quieto hasta la velocidad v (aceleración exponencial, sin tirones). */
function runDist(v, u) { return v * (u - ACC * (1 - Math.exp(-u / ACC))); }
function runTime(v, L) { let u = L / v + ACC; for (let i = 0; i < 6; i++) { const f = runDist(v, u) - L, d = v * (1 - Math.exp(-u / ACC)); u -= f / Math.max(d, .1); } return u; }
/** Al llegar al goleador arrodillado: abrazo y luego se le echan encima (el montón de la celebración). */
function pileOn(a, e, since) {
  const w = smooth(clamp((since - .25) / .7, 0, 1));
  if (w > 0) { a.x += (e.x - a.x) * .35 * w; a.z += (e.z - a.z) * .35 * w; }
  return blend(pose('hug'), pose('pile'), w);
}
/** Tiempo de un clip de carrera para la distancia s a velocidad v: la cadencia escala con v^0,6 y la zancada con v^0,4. */
function gaitT(name, s, v) { const vc = clipV(name); return s / (vc * Math.pow(Math.max(v, .3) / vc, .4)); }
/** Corrección para que el pie del avatar (clip «penal») toque el balón en el contacto; se calcula una vez por jugada. */
function kickFix(k) {
  const I = PLAY.info; if (I.kickFix !== undefined || !k.real || !S.realToe) return I.kickFix || { x: 0, z: 0 };
  const keep = { x: k.x, z: k.z, theta: k.theta, P: k.P };
  k.x = I.Rc.x; k.z = I.Rc.z; k.theta = I.thetaC; let kp = frames('kick', 3, 6); if (I.sign > 0) kp = mirror(kp); k.P = kp;
  const toe = S.realToe(k, 'penal', clipKick('penal'), I.sign < 0, I.sign > 0 ? 'RightToeBase' : 'LeftToeBase');
  Object.assign(k, keep);
  if (!toe) return { x: 0, z: 0 };
  const ax = Math.cos(I.aimYaw), az = Math.sin(I.aimYaw), tx = I.B.x - ax * .13, tz = I.B.z - az * .13;
  let fx = tx - toe.x, fz = tz - toe.z; const L = Math.hypot(fx, fz); if (L > .9) { fx *= .9 / L; fz *= .9 / L; }
  return (I.kickFix = { x: fx, z: fz });
}
/** Clip «penal» (últimos pasos y remate de Mixamo) alrededor del contacto, con el pie alineado al balón. */
function penalClip(k, t, from) {
  const I = PLAY.info, KC = clipKick('penal'), t0 = T.contact - KC, ct = t - t0, dur = clipDur('penal');
  if (t < Math.max(t0, from) || ct > dur + .4) return false;
  const w = ct > dur ? 1 - smooth((ct - dur) / .4) : 1;
  CL(k, 'penal', Math.min(ct, dur), w, I.sign < 0);
  const f = kickFix(k), wf = smooth((t - Math.max(t0, from)) / .25) * w; k.x += f.x * wf; k.z += f.z * wf;
  return true;
}
function CL(a, name, t, w = 1, mir = false) { a.clip = w > .001 ? { name, t, w, mir, noRoot: true } : null; }
function kStop() { const I = PLAY.info; return { x: I.Rc.x + Math.cos(I.thetaC) * .82, z: I.Rc.z + Math.sin(I.thetaC) * .82 }; }
export function celebEnd() {
  const I = PLAY.info, c = PLAY.cfg, st = kStop(), dx = Math.min(P.hl - 6, st.x + 15) - st.x, dz = I.sideSg * 27 - st.z;
  const a = c.celAng * I.sideSg, ca = Math.cos(a), sa = Math.sin(a), k = c.celScale;
  return { x: st.x + (dx * ca - dz * sa) * k, z: st.z + (dx * sa + dz * ca) * k };
}
export function kickerSlideEnd() { const e = celebEnd(), st = kStop(), L = Math.hypot(e.x - st.x, e.z - st.z) || 1, s = PLAY.cfg.slide; return { x: e.x + (e.x - st.x) / L * s, z: e.z + (e.z - st.z) / L * s }; }

function teammate(a, t, base, theta0, goal, i, inBox = false) {
  a.jump = 0;
  if (inBox) {
    // se mueven buscando posición y atacan el arco cuando sale el tiro
    const wob = Math.sin(t * 1.3 + i * 2) * .5;
    const run = t > T.contact ? clamp((t - T.contact) * 4.5, 0, 6.5) : 0;
    a.x = base.x + run; a.z = base.z + wob * .6; a.theta = 0;
    a.P = run > 0 && run < 6.5 ? gait('run', run / 2.3 + i * .3) : blend(pose('shuffle', (t * 8 + i * 3) % 8), pose('idle'), .4);
    if (run > 0 && run < 6.5) CL(a, 'carrera', gaitT('carrera', run, 4.5) + i * .3); else CL(a, 'espera', t + i * .6);
  } else {
    a.x = base.x; a.z = base.z; a.theta = theta0; a.P = blend(pose('akimbo'), pose('idle'), .4);
    if (t > T.contact - .9 && t < T.contact + .4) a.P = blend(a.P, pose('lookUp'), .5);
    CL(a, 'quieto2', t + 2 + i);
  }
  if (goal && t > goal + .6) {
    // corren a abrazar al goleador
    const e = kickerSlideEnd(), ang = i * 1.4 + .6, tgt = { x: e.x - Math.cos(ang) * .75, z: e.z - Math.sin(ang) * .75 };
    const sx = a.x, sz = a.z, L = Math.hypot(tgt.x - sx, tgt.z - sz), u = t - goal - .6 - i * .15, s = clamp(runDist(6.6, Math.max(0, u)), 0, L);
    if (u > 0) { a.x = sx + (tgt.x - sx) / L * s; a.z = sz + (tgt.z - sz) / L * s; a.theta = Math.atan2(tgt.z - sz, tgt.x - sx); a.P = s < L ? gait('sprint', s / 3.1) : pileOn(a, e, u - runTime(6.6, L)); a.clip = s < L ? { name: 'carrera', t: gaitT('carrera', s, 6.6) + i * .21, w: 1 } : null; if (s >= L) a.theta = Math.atan2(e.z - a.z, e.x - a.x); a.look = s < L ? null : { x: e.x, y: 1, z: e.z }; }
  }
}
function defender(a, t, base, goal, i) {
  a.jump = 0; const run = t > T.contact + .1 ? clamp((t - T.contact - .1) * 4.2, 0, 6) : 0;
  a.x = base.x + run; a.z = base.z + Math.sin(t * 1.1 + i) * .3; a.theta = Math.PI * .98;
  a.P = run > 0 && run < 6 ? gait('run', run / 2.3 + i * .4) : pose('shuffle', (t * 7 + i * 2) % 8);
  if (run > 0 && run < 6) CL(a, 'carrera', gaitT('carrera', run, 4.2) + i * .4); else CL(a, 'espera', t * .9 + i * .5);
  if (run > 0) a.theta = 0;
  if (goal && t > goal + .7) { a.P = blend(a.P, pose(i === 1 ? 'handsHead' : 'dejected'), smooth((t - goal - .7) / .6)); if (i !== 1) CL(a, 'lamento', t - goal - .7 + i * .2, smooth((t - goal - .7) / .5)); else a.clip = null; }
}

/** Abombamiento de la red en función del tiempo (para que la repetición lo reproduzca). */
export function netAt(t) {
  const n = PLAY.net; if (!n || t < n.t) return { x: P.hl + 2, y: 1, z: 0, w: 0 };
  const tau = t - n.t, A = clamp(n.v / 25, .35, 1);
  return { x: n.x, y: n.y, z: n.z, w: A * (1 - Math.exp(-tau * 16)) * (Math.exp(-tau * 1.15) * .8 + .2 * Math.exp(-tau * .35)) * (.82 + .18 * Math.cos(tau * 8)) };
}
/** Datos del tiro para la pantalla. */
export function shotData() {
  const I = PLAY.info, fl = I.fl, cfg = PLAY.cfg;
  return { kmh: cfg.speed, rps: cfg.spin, curve: fl.curve, apex: fl.apexY, wallY: fl.wallY, tFlight: fl.t, dist: Math.hypot(P.hl - I.B.x, I.B.z), z: fl.z, y: fl.y, vEnd: (fl.vEnd || 0) * 3.6 };
}

// =====================================================================================================
// JUGADA «BICICLETA Y GOL»: conducción con toques, dos bicicletas frente al defensor, empuje al costado y remate.
// Referencia de movimiento: tráiler de PES 2013 (solo la mecánica): cuerpo bajo y abierto, la pierna rodea el
// balón por fuera, brazos de equilibrio; el defensor se come el amague y llega tarde.
// =====================================================================================================
const dribS = x => { x = clamp(x, 0, 1); return 1.35 * x - .35 * x * x; };   // fracción recorrida (frena al llegar)
/** Balón conducido (antes del remate): por delante del pie con toques cada ~1,9 m, quieto en las bicicletas, empujado al punto de remate. */
function dribbleBall(b, t) {
  const I = PLAY.info, cfg = PLAY.cfg, d = I.dir; let x, z, vx = 0, vz = 0;
  if (t < I.tD) {
    const q = (t - I.t0) / (I.tD - I.t0), s = I.Ld * dribS(q), ph = ((s / I.touchL) % 1 + 1) % 1, slow = 1 - .6 * clamp(q, 0, 1);
    const lead = .5 + 1.05 * Math.pow(Math.sin(Math.PI * ph), 1.2) * slow, base = s - .55 + lead;
    x = I.S0.x + d.x * base; z = I.S0.z + d.z * base; const v = I.Ld * (1.35 - .7 * clamp(q, 0, 1)) / (I.tD - I.t0); vx = d.x * v; vz = d.z * v;
    if (t < I.t0) { x = I.S0.x - d.x * .05; z = I.S0.z - d.z * .05; vx = vz = 0; }
  } else if (t < I.tP) {
    const q = (t - I.tD) / (I.tP - I.tD); x = I.D.x + d.x * .25 * q; z = I.D.z + d.z * .25 * q; vx = d.x * .3; vz = d.z * .3;
  } else {
    const q = clamp((t - I.tP) / (T.contact - I.tP), 0, 1), e = 1 - (1 - q) * (1 - q), a = { x: I.D.x + d.x * .25, z: I.D.z + d.z * .25 };
    x = a.x + (I.B.x - a.x) * e; z = a.z + (I.B.z - a.z) * e; const k = 2 * (1 - q) / (T.contact - I.tP); vx = (I.B.x - a.x) * k; vz = (I.B.z - a.z) * k;
  }
  b.x = x; b.z = z; b.y = P.ballR; b.vx = vx; b.vz = vz; b.vy = 0;
}
/** Bicicleta: la pierna sube, rodea el balón de dentro hacia fuera y se apoya; tronco que se inclina hacia ese lado. */
function stepoverPose(ph, side, dip) {
  const sn = Math.sin(Math.PI * ph);
  let p = Object.assign(pose('idle'), { hy: .93 - dip, lean: .22, headTilt: .25, lh: .3, rh: .3, lk: .55, rk: .55, ls: .35, rs: .35, le: .55, re: .55, lsa: .7, rsa: .7 });
  p = Object.assign(p, { rh: .3 + 1.0 * sn, rk: .55 + 1.15 * sn, rab: -.5 + 1.35 * ph, rfp: -.35 * sn, roll: .22 * sn, twist: .3 * sn, chest: .14 * sn, lk: .7, lh: .4 });
  return side > 0 ? p : mirror(p);
}
function kickerBici(k, t) {
  const I = PLAY.info, cfg = PLAY.cfg, d = I.dir, dirYaw = Math.atan2(d.z, d.x), tKick = T.contact - .42;
  k.jump = 0; k.look = { x: PLAY.ball.x, y: 0, z: PLAY.ball.z };
  if (t < I.tD) {
    const q = (t - I.t0) / (I.tD - I.t0), s = I.Ld * dribS(q) - .55;
    k.x = I.S0.x + d.x * s; k.z = I.S0.z + d.z * s; k.theta = dirYaw;
    if (t < I.t0) { k.P = blend(pose('idle'), gait('walk', t), .5); return; }
    const ph = s / 2.3 + .25; let g = gait('run', ph); if (I.sign > 0) g = mirror(g);
    k.P = Object.assign({}, g, { lean: g.lean + .12, headTilt: (g.headTilt || 0) + .25 });
    const v = I.Ld * (1.35 - .7 * clamp(q, 0, 1)) / (I.tD - I.t0), slow = v < 3.6;
    CL(k, slow ? 'conduccion' : 'carrera', gaitT(slow ? 'conduccion' : 'carrera', s, v), 1, I.sign > 0);
  } else if (t < I.tP) {
    const q = (t - I.tD) / cfg.biciT, j = Math.floor(q), ph = q - j, side = j % 2 ? -1 : 1, prog = (t - I.tD) / (I.tP - I.tD), sw = side * cfg.biciW * Math.sin(Math.PI * ph);
    k.x = I.D.x - d.x * .3 + d.x * .18 * prog + I.out.x * sw; k.z = I.D.z - d.z * .3 + d.z * .18 * prog + I.out.z * sw; k.theta = dirYaw;
    let p = stepoverPose(ph, side * (I.sign > 0 ? 1 : -1), cfg.biciDip);
    if (t < I.tD + .12) { let g = gait('run', 0); if (I.sign > 0) g = mirror(g); p = blend(g, p, (t - I.tD) / .12); }
    k.P = p;
  } else if (t < T.contact) {
    const q = clamp((t - I.tP) / (T.contact - I.tP), 0, 1), a = { x: I.D.x - d.x * .12, z: I.D.z - d.z * .12 }, e = smooth(q);
    k.x = a.x + (I.Rc.x - a.x) * e; k.z = a.z + (I.Rc.z - a.z) * e; k.theta = mix(dirYaw, I.thetaC, smooth((t - I.tP) / (tKick - I.tP + .15)));
    let g = gait('run', .5 + q * 1.4); if (I.sign > 0) g = mirror(g);
    let p = g;
    if (t < I.tP + .14) p = blend(stepoverPose(1, -1, cfg.biciDip), g, (t - I.tP) / .14);
    if (t >= tKick) { const f = 3 * smooth((t - tKick) / (T.contact - tKick)) ** .9; let kp = frames('kick', f, 6); if (I.sign > 0) kp = mirror(kp); p = t < tKick + .12 ? blend(g, kp, (t - tKick) / .12) : kp; }
    k.P = p; penalClip(k, t, I.tP);
  } else {
    const after = t - T.contact, sA = after * (2.2 - after * 1.6);
    k.x = I.Rc.x + Math.cos(I.thetaC) * sA; k.z = I.Rc.z + Math.sin(I.thetaC) * sA; k.theta = I.thetaC;
    let kp = frames('kick', 3 + 2 * clamp(after / .5, 0, 1), 6); if (I.sign > 0) kp = mirror(kp); k.P = kp; penalClip(k, t, I.tP);
  }
}
/** Defensor que retrocede, se come las bicicletas y llega tarde al remate; el resto acompaña la jugada. */
function othersBici(t, goal, ballP) {
  const I = PLAY.info, c = PLAY.cast, d = I.dir, cfg = PLAY.cfg;
  const crouch = Object.assign(pose('gkReady'), { ls: .3, rs: .3, lsa: .3, rsa: .3, lean: .26, headTilt: .3, le: .5, re: .5 });
  // marcador directo
  const m = c.def[0]; m.jump = 0; m.look = ballP; m.clip = null;
  const J = { x: I.D.x + d.x * 2.3, z: I.D.z + d.z * 2.3 };
  if (t < I.tD) { const q = clamp((t - I.t0) / (I.tD - I.t0), 0, 1), back = 6.5 * Math.pow(1 - q, 1.4); m.x = J.x + d.x * back; m.z = J.z + d.z * back; m.theta = Math.atan2(-d.z, -d.x); m.P = q < .55 ? gait('run', -t * 1.6) : blend(pose('shuffle', (t * 8) % 8), crouch, .6); if (q < .55) CL(m, 'trote', -t * 1.1 % 1 + 1); }
  else if (t < I.tP) { const q = (t - I.tD) / cfg.biciT, j = Math.floor(q), ph = clamp(q - j - .18, 0, 1), side = j % 2 ? -1 : 1, sw = side * .34 * Math.sin(Math.PI * ph); m.x = J.x + I.out.x * sw; m.z = J.z + I.out.z * sw; m.theta = Math.atan2(-d.z, -d.x); m.P = Object.assign({}, crouch, { roll: -side * .18 * Math.sin(Math.PI * ph), lean: .3 }); }
  else { const q = smooth(clamp((t - I.tP - .08) / .45, 0, 1)), tg = { x: J.x + (I.B.x - J.x) * .45, z: J.z + (I.B.z - J.z) * .45 }; m.x = J.x + (tg.x - J.x) * q; m.z = J.z + (tg.z - J.z) * q; m.theta = Math.atan2(I.B.z - J.z, I.B.x - J.x) + .4 * I.sideSg; m.P = blend(crouch, pose('lunge'), q); if (goal && t > goal + .8) m.P = blend(m.P, pose('dejected'), smooth((t - goal - .8) / .7)); }
  // centrales
  c.def.slice(1).forEach((a, i) => { a.jump = 0; a.look = ballP; const pr = { x: -I.u.z, z: I.u.x }, off = i ? -3.2 : 3.4, back = 7 + i * 2.2 + (t < I.tP ? 2 * Math.max(0, 1 - (t - I.t0) / 3) : 0);
    a.x = I.B.x + I.u.x * back + pr.x * off; a.z = I.B.z + I.u.z * back + pr.z * off; a.theta = Math.atan2(ballP.z - a.z, ballP.x - a.x); a.P = blend(pose('shuffle', (t * 7 + i * 3) % 8), pose('idle'), .3); CL(a, 'espera', t + i);
    if (goal && t > goal + .7) { a.P = blend(a.P, pose(i ? 'handsHead' : 'dejected'), smooth((t - goal - .7) / .6)); a.clip = null; } });
  // compañeros que atacan el área
  const lanes = [{ x: P.hl - 9, z: 1.5 * -I.sideSg }, { x: P.hl - 6.5, z: -6 * I.sideSg }, { x: P.hl - 17, z: -2 * I.sideSg }];
  c.att.forEach((a, i) => {
    a.jump = 0; a.look = ballP; const st = { x: I.S0.x - d.x * (3 + i * 2) + I.u.z * (6 + i * 3) * I.sideSg, z: I.S0.z - d.z * (3 + i * 2) - I.u.x * (6 + i * 3) * I.sideSg }, tg = lanes[i];
    const L = Math.hypot(tg.x - st.x, tg.z - st.z), s = clamp(runDist(5.6, Math.max(0, t - I.t0 - .3 * i)), 0, L);
    a.x = st.x + (tg.x - st.x) / L * s; a.z = st.z + (tg.z - st.z) / L * s; a.theta = s < L ? Math.atan2(tg.z - st.z, tg.x - st.x) : Math.atan2(-a.z * .2, P.hl - a.x);
    if (s < L) { a.P = gait('run', s / 2.3 + i * .3); CL(a, 'carrera', gaitT('carrera', s, 5.6) + i * .3); } else { a.P = blend(pose('idle'), pose('lookUp'), .4); CL(a, 'espera', t + i); }
    if (goal && t > goal + .6) {
      const e = kickerSlideEnd(), ang = i * 1.4 + .6, tgt = { x: e.x - Math.cos(ang) * .75, z: e.z - Math.sin(ang) * .75 }, sx = a.x, sz = a.z, L2 = Math.hypot(tgt.x - sx, tgt.z - sz), u = t - goal - .6 - i * .15, s2 = clamp(runDist(6.6, Math.max(0, u)), 0, L2);
      if (u > 0) { a.x = sx + (tgt.x - sx) / L2 * s2; a.z = sz + (tgt.z - sz) / L2 * s2; a.theta = Math.atan2(tgt.z - sz, tgt.x - sx); a.P = s2 < L2 ? gait('sprint', s2 / 3.1) : pileOn(a, e, u - runTime(6.6, L2)); a.clip = s2 < L2 ? { name: 'carrera', t: gaitT('carrera', s2, 6.6) + i * .21, w: 1 } : null; if (s2 >= L2) a.theta = Math.atan2(e.z - a.z, e.x - a.x); a.look = s2 < L2 ? null : { x: e.x, y: 1, z: e.z }; }
    }
  });
}
function refBici(r, t, goal) {
  const I = PLAY.info, d = I.dir, k = PLAY.cast.kicker; r.jump = 0; r.look = PLAY.ball;
  const tx = k.x - d.x * 13 - I.out.x * 6, tz = k.z - d.z * 13 - I.out.z * 6;
  r.x = r.x == null || t < .05 ? tx : tx; r.z = tz; r.theta = Math.atan2(d.z, d.x);
  r.P = t < I.tD ? gait('run', t * 1.5) : pose('idle'); if (t < I.tD) CL(r, 'trote', t * 1.5 * clipDur('trote')); else CL(r, 'quieto', t);
  if (goal && t > goal + 1.2) { r.clip = null; r.P = pose('pointCenter'); r.theta = Math.PI; r.look = { x: 0, y: 1.6, z: 0 }; }
}
