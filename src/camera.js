// Director de cámaras: guion de planos de transmisión (plano general, primer plano del pateador, balón a ras de
// césped, arquero con teleobjetivo, cámara de TV que sigue el tiro, celebración cámara en mano) y repeticiones en
// cámara lenta desde detrás del pateador, detrás del arco y de costado con la trayectoria dibujada.
import { S, P, clamp, mix, smooth } from './core.js';
import { PLAY, T, celebEnd, kickerSlideEnd } from './play.js';

const V = () => new S.THREE.Vector3();
let pos, look, fLook, fPos, tmp;
export function initCamera() { pos = V(); look = V(); fLook = V(); fPos = V(); tmp = V(); }

// ruido de cámara en mano (suma de senos, determinista)
function shake(t, amt) { return [amt * (Math.sin(t * 1.7) * .6 + Math.sin(t * 3.9 + 1) * .3 + Math.sin(t * 7.3 + 2) * .1), amt * (Math.sin(t * 2.3 + .5) * .6 + Math.sin(t * 4.7) * .3), amt * (Math.sin(t * 1.3 + 3) * .5 + Math.sin(t * 5.1 + 1) * .2)]; }

// ---------- guion en vivo ----------
export function liveShots() {
  if (PLAY.info && PLAY.info.bici) return liveShotsBici();
  const I = PLAY.info, oc = () => PLAY.outcome;
  const tvX = I.B.x + 5;
  return [
    { name: 'Plano general', until: 4.4, cam: (t) => { const u = (t - 2.6) / 1.8; return { p: [tvX - 3 + u * 2, 21, 47], l: [I.B.x + 13, 0, I.B.z * .35], fov: mix(30, 25, smooth(u)) }; } },
    { name: 'El pateador', until: 5.8, cam: (t) => { const k = PLAY.cast.kicker, a = k.theta + .55, sh = shake(t, .018); return { p: [k.x + Math.cos(a) * 7.5 + sh[0], 1.62 + sh[1], k.z + Math.sin(a) * 7.5 + sh[2]], l: [k.x, 1.5, k.z], fov: 13 }; } },
    { name: 'El balón', until: 6.7, cam: (t) => { const u = (t - 5.8) / .9, ux = Math.cos(I.aimYaw), uz = Math.sin(I.aimYaw), lat = .7 * I.sign; return { p: [I.B.x - ux * (1.7 - u * .5) - uz * lat, .32 + u * .05, I.B.z - uz * (1.7 - u * .5) + ux * lat], l: [I.B.x + ux * 10, .9, I.B.z + uz * 10], fov: 42, focus: 1.75 - u * .5 }; } },
    { name: 'El arquero', until: 7.6, cam: (t) => { const g = PLAY.cast.gk, sh = shake(t, .012), u = (t - 6.7) / .9; return { p: [P.hl - 9.5 + sh[0], 1.55 + sh[1], g.z - I.sideSg * (2.6 - u * .4) + sh[2]], l: [g.x, 1.5, g.z], fov: 15 }; } },
    { name: 'Cámara TV', until: () => (oc() ? oc().t + (oc().kind === 'goal' ? 1.1 : 2.2) : 99), follow: true, cam: (t) => {
      const b = PLAY.ball, pre = t < T.contact;
      const mid = (I.B.x + P.hl) / 2 + 1, prog = pre ? 0 : clamp((b.x - I.B.x) / (P.hl - I.B.x), 0, 1);
      const lx = pre ? mid : mix(mid, Math.max(b.x, mid), .55 + .2 * prog), lz = pre ? I.B.z * .45 : mix(I.B.z * .45, b.z * .6, .6);
      const fov = pre ? 27 : mix(27, 22, prog);
      return { p: [mid - 4, 16, 47], l: [lx, 0, lz], fov, lag: pre ? 0 : 3.5 };
    } },
    { name: 'Celebración', until: () => (oc() && oc().kind === 'goal' ? oc().t + 7.2 : -1), cam: (t) => {
      const k = PLAY.cast.kicker, e = kickerSlideEnd(), g = oc().t, u = t - g, sh = shake(t, .05);
      if (u < 4.2) { const dx = e.x - k.x, dz = e.z - k.z, L = Math.hypot(dx, dz) || 1; return { p: [k.x + dx / L * 6.5 + sh[0] - dz / L * 2.5, 1.6 + sh[1], k.z + dz / L * 6.5 + sh[2] + dx / L * 2.5], l: [k.x, 1.15, k.z], fov: 30, lag: 5 }; }
      return { p: [e.x + 4.2 + sh[0], 1.25 + sh[1], e.z - Math.sign(e.z) * 3.6 + sh[2]], l: [e.x, .95, e.z], fov: 34, lag: 3 };
    } },
  ];
}

// ---------- repeticiones ----------
export function replayShots() {
  if (PLAY.info && PLAY.info.bici) return replayShotsBici();
  const I = PLAY.info, fl = I.fl, tc = T.contact, tEnd = tc + fl.t;
  const oc = PLAY.outcome, ux = Math.cos(I.aimYaw), uz = Math.sin(I.aimYaw);
  const list = [
    { name: 'Repetición · detrás del pateador', from: tc - 1.2, to: tEnd + .7, rate: .55, trail: true, cam: (t) => ({ p: [I.B.x - ux * 6.5 - uz * 1.2 * I.sign, 2.3, I.B.z - uz * 6.5 + ux * 1.2 * I.sign], l: [P.hl, 1.5, fl.z * .6], fov: 31 }) },
    { name: 'Repetición · detrás del arco', from: tc + fl.t * .45, to: tEnd + 1.0, rate: .4, cam: (t) => ({ p: [P.hl + 5.2, 2.6, -I.sideSg * 2.4], l: [PLAY.ball.x - 1, Math.max(1.1, PLAY.ball.y * .8), PLAY.ball.z * .8], fov: 46, lag: 8 }) },
    { name: 'Trayectoria · curva y velocidad', from: tc - .2, to: tEnd + .4, rate: .8, trail: true, data: true, cam: (t) => { const mx = (I.B.x + P.hl) / 2, mz = (I.B.z + fl.z) / 2, s = I.sideSg || 1; return { p: [mx - 1, 9, mz + s * 27], l: [mx + .5, 1.2, mz], fov: 46 }; } },
  ];
  if (!oc || oc.kind !== 'goal') list.splice(1, 1);
  return list;
}

// ---------- jugada «bicicleta y gol» ----------
function liveShotsBici() {
  const I = PLAY.info, oc = () => PLAY.outcome, d = I.dir, k = () => PLAY.cast.kicker, side = -I.sideSg;
  return [
    { name: 'Cámara TV', until: I.tD - .6, cam: (t) => { const K = k(); return { p: [K.x - 4, 15, 44], l: [K.x + 6, 0, K.z * .5], fov: 24, lag: 3 }; } },
    { name: 'A ras del césped', until: I.tD + .05, cam: (t) => { const K = k(), sh = shake(t, .02); return { p: [K.x + d.x * 3 - d.z * 6.5 * side + sh[0], .75 + sh[1], K.z + d.z * 3 + d.x * 6.5 * side + sh[2]], l: [K.x + d.x * 1.5, .7, K.z + d.z * 1.5], fov: 30, lag: 6 }; } },
    { name: 'La bicicleta', until: I.tP + .12, cam: (t) => { const sh = shake(t, .012), c = { x: I.D.x, z: I.D.z }; return { p: [c.x + d.x * 4.2 - d.z * 3.4 * side + sh[0], .62 + sh[1], c.z + d.z * 4.2 + d.x * 3.4 * side + sh[2]], l: [c.x - d.x * .3, .55, c.z - d.z * .3], fov: 26, focus: 4.6 }; } },
    { name: 'El disparo', until: T.contact + .35, cam: (t) => ({ p: [I.B.x - Math.cos(I.aimYaw) * 5.5 - Math.sin(I.aimYaw) * 1.4 * I.sign, 1.5, I.B.z - Math.sin(I.aimYaw) * 5.5 + Math.cos(I.aimYaw) * 1.4 * I.sign], l: [P.hl, 1.1, I.fl.z * .5], fov: 40 }) },
    { name: 'Cámara TV', until: () => (oc() ? oc().t + (oc().kind === 'goal' ? 1.1 : 2.2) : 99), follow: true, cam: (t) => { const b = PLAY.ball; return { p: [(I.B.x + P.hl) / 2 - 3, 15, 44], l: [Math.max(b.x, I.B.x + 6), 0, b.z * .6], fov: 25, lag: 3.5 }; } },
    { name: 'Celebración', until: () => (oc() && oc().kind === 'goal' ? oc().t + 7.2 : -1), cam: (t) => {
      const K = k(), e = kickerSlideEnd(), u = t - oc().t, sh = shake(t, .05);
      if (u < 4.2) { const dx = e.x - K.x, dz = e.z - K.z, L = Math.hypot(dx, dz) || 1; return { p: [K.x + dx / L * 6.5 + sh[0] - dz / L * 2.5, 1.6 + sh[1], K.z + dz / L * 6.5 + sh[2] + dx / L * 2.5], l: [K.x, 1.15, K.z], fov: 30, lag: 5 }; }
      return { p: [e.x + 4.2 + sh[0], 1.25 + sh[1], e.z - Math.sign(e.z) * 3.6 + sh[2]], l: [e.x, .95, e.z], fov: 34, lag: 3 };
    } },
  ];
}
function replayShotsBici() {
  const I = PLAY.info, fl = I.fl, tc = T.contact, tEnd = tc + fl.t, oc = PLAY.outcome, d = I.dir, side = -I.sideSg;
  const list = [
    { name: 'Repetición · la bicicleta', from: I.tD - .6, to: I.tP + .25, rate: .35, cam: () => ({ p: [I.D.x + d.x * 3.4 + d.z * 2.6 * side, .45, I.D.z + d.z * 3.4 - d.x * 2.6 * side], l: [I.D.x - d.x * .4, .5, I.D.z - d.z * .4], fov: 30, focus: 3.6 }) },
    { name: 'Repetición · el disparo', from: tc - .6, to: tEnd + .9, rate: .45, trail: true, cam: () => ({ p: [I.B.x - Math.cos(I.aimYaw) * 6 - Math.sin(I.aimYaw) * 1.2 * I.sign, 2.1, I.B.z - Math.sin(I.aimYaw) * 6 + Math.cos(I.aimYaw) * 1.2 * I.sign], l: [P.hl, 1.2, fl.z * .6], fov: 34 }) },
    { name: 'Repetición · detrás del arco', from: tc + fl.t * .4, to: tEnd + 1.0, rate: .4, cam: () => ({ p: [P.hl + 5.2, 2.4, -I.sideSg * 2.2], l: [PLAY.ball.x - 1, Math.max(1, PLAY.ball.y * .8), PLAY.ball.z * .8], fov: 46, lag: 8 }) },
  ];
  if (!oc || oc.kind !== 'goal') list.pop();
  return list;
}

// ---------- portada: grúa lenta dentro del estadio, mirando las gradas y el anillo de focos ----------
export function titleCam(t) {
  const a = t * .045 - 2.5, h = 6.5 + 2.2 * Math.sin(t * .07);
  return { p: [Math.cos(a) * 40, h, Math.sin(a) * 27], l: [-Math.cos(a) * 34, 11 + 2 * Math.sin(t * .05), -Math.sin(a) * 24], fov: 54 };
}

// ---------- cámaras fijas que elige el usuario ----------
export function fixedCam(mode, t) {
  const I = PLAY.info, b = PLAY.ball, ux = Math.cos(I.aimYaw), uz = Math.sin(I.aimYaw);
  if (mode === 'tv') return { p: [b.x * .5 + I.B.x * .5 + 4, 18.5, 46], l: [b.x, 0, b.z * .6], fov: 24, lag: 4 };
  if (mode === 'detras') return { p: [I.B.x - ux * 7, 2.4, I.B.z - uz * 7], l: [P.hl, 1.4, I.fl.z * .5], fov: 32 };
  if (mode === 'arco') return { p: [P.hl + 5.2, 2.6, -I.sideSg * 2.4], l: [I.B.x, 1, I.B.z], fov: 42 };
  if (mode === 'cenital') return { p: [I.B.x + 9, 46, I.B.z + 1], l: [I.B.x + 10, 0, I.B.z * .6], fov: 40 };
  if (mode === 'balon') { const bb = b.free ? b : { x: I.B.x, y: .11, z: I.B.z, vx: ux, vz: uz }; const vl = Math.hypot(bb.vx || 0, bb.vz || 0) || 1; return { p: [bb.x - (bb.vx || ux) / vl * 2.4, bb.y + .45, bb.z - (bb.vz || uz) / vl * 2.4], l: [bb.x + (bb.vx || ux) / vl * 6, bb.y, bb.z + (bb.vz || uz) / vl * 6], fov: 55, lag: 10 }; }
  return null;
}

// ---------- aplicar un plano a la cámara ----------
let lastKey = '', shotFocus = null;
export function applyShot(shot, key, dt) {
  const cam = S.camera;
  shotFocus = shot.focus ?? null;
  if (key !== lastKey) { fPos.set(...shot.p); fLook.set(...shot.l); lastKey = key; }
  const k = shot.lag ? 1 - Math.exp(-dt * shot.lag) : 1;
  fPos.lerp(tmp.set(...shot.p), k); fLook.lerp(tmp.set(...shot.l), k);
  cam.position.copy(fPos); cam.lookAt(fLook);
  if (Math.abs(cam.fov - shot.fov) > .01) { cam.fov = shot.fov; cam.updateProjectionMatrix(); }
}
export function cutNow() { lastKey = ''; }

// ---------- órbita libre (arrastrar y rueda) ----------
export const orbit = { on: false, yaw: -2.2, pitch: .32, dist: 30, tx: 40, ty: 1, tz: 0 };
export function orbitShot() {
  const o = orbit, cp = Math.cos(o.pitch);
  return { p: [o.tx + Math.cos(o.yaw) * cp * o.dist, o.ty + Math.sin(o.pitch) * o.dist, o.tz + Math.sin(o.yaw) * cp * o.dist], l: [o.tx, o.ty, o.tz], fov: 40 };
}
export function bindOrbit(el) {
  let drag = null;
  el.addEventListener('pointerdown', e => { if (!orbit.on || e.button !== 0) return; drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (!drag) return; orbit.yaw += (e.clientX - drag.x) * .006; orbit.pitch = clamp(orbit.pitch + (e.clientY - drag.y) * .005, .03, 1.45); drag = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', () => { drag = null; });
  el.addEventListener('wheel', e => { if (!orbit.on) return; e.preventDefault(); orbit.dist = clamp(orbit.dist * (1 + Math.sign(e.deltaY) * .08), 3, 140); }, { passive: false });
}
/** Distancia de enfoque del plano actual (al punto que mira la cámara). */
export function focusDist() { return shotFocus ?? (fPos ? fPos.distanceTo(fLook) : 20); }
