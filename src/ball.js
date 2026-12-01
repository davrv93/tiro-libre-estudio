// Balón con física propia (sin motor externo): arrastre con crisis de arrastre, Magnus (ω × v), botes con
// acoplamiento giro-velocidad, postes, travesaño, red y cuerpos (barrera). Modelo aerodinámico de Football Lab.
// Incluye el «solver» que encuentra la dirección de salida para que el balón pase por un punto del arco.
import { S, P, lcg, makeCanvas, canvasTex, emit } from './core.js';

const RHO = 1.225, AREA = Math.PI * P.ballR * P.ballR, MAGNUS = .0019, G = 9.81, POST_R = .06;
export const dragCd = v => v < 8 ? .47 : v > 14 ? .22 : (() => { const t = (v - 8) / 6; return .47 + (.22 - .47) * t * t * (3 - 2 * t); })();

export function newBall() {
  return { x: 0, y: P.ballR, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, free: false, inGoal: false, goal: false, touched: [], hitPost: false, crossed: null, netHit: false };
}

// Aceleración aerodinámica (sin gravedad) → out
function aero(b, out) {
  const sp = Math.hypot(b.vx, b.vy, b.vz);
  if (sp < .05) { out[0] = out[1] = out[2] = 0; return; }
  const k = .5 * RHO * AREA * dragCd(sp) * sp / P.ballM, m = MAGNUS / P.ballM;
  out[0] = -b.vx * k + m * (b.wy * b.vz - b.wz * b.vy);
  out[1] = -b.vy * k + m * (b.wz * b.vx - b.wx * b.vz);
  out[2] = -b.vz * k + m * (b.wx * b.vy - b.wy * b.vx);
}
const acc = [0, 0, 0];

/** Un paso de física. bodies: [{x,z,y0,y1,r}] cilindros verticales (jugadores de la barrera, arquero). */
export function stepBall(b, dt, bodies = null) {
  if (!b.free) return;
  aero(b, acc);
  b.vx += acc[0] * dt; b.vy += (acc[1] - G) * dt; b.vz += acc[2] * dt;
  const px = b.x;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  const decay = Math.exp(-dt * .06); b.wx *= decay; b.wy *= decay; b.wz *= decay;
  const R = P.ballR;
  // césped
  if (b.y < R) {
    b.y = R;
    if (b.vy < -.6) {
      b.vy = -b.vy * .55;
      const cx = b.vx - b.wz * R, cz = b.vz + b.wx * R; b.vx -= cx * .3; b.vz -= cz * .3; // fricción del bote
      emit('bounce', { b });
    } else b.vy = 0;
    if (b.vy === 0) {
      const hs = Math.hypot(b.vx, b.vz);
      if (hs > .03) { const dec = Math.min(hs, (.6 + .08 * hs) * dt); b.vx -= b.vx / hs * dec; b.vz -= b.vz / hs * dec; b.wx = b.vz / R; b.wz = -b.vx / R; b.wy *= .97; }
      else { b.vx = b.vz = 0; b.wx = b.wy = b.wz = 0; }
    }
  }
  // arco atacado (x = +52,5)
  const xp = P.hl + POST_R, top = P.goalH + POST_R;
  for (const zs of [-1, 1]) {
    const zp = zs * (P.gw2 + POST_R);
    if (b.y < top) { const dx = b.x - xp, dz = b.z - zp, d = Math.hypot(dx, dz); if (d < R + POST_R) collide(b, dx / d, 0, dz / d, R + POST_R - d, .62); }
  }
  if (Math.abs(b.z) < P.gw2 + POST_R) { const dx = b.x - xp, dy = b.y - top, d = Math.hypot(dx, dy); if (d < R + POST_R) collide(b, dx / d, dy / d, 0, R + POST_R - d, .62); }
  // línea de gol: todo el balón por detrás de la línea, entre postes y bajo el travesaño
  if (!b.crossed && px - R <= P.hl + .06 && b.x - R > P.hl + .06) {
    b.crossed = { z: b.z, y: b.y, t: b.t || 0 };
    if (Math.abs(b.z) < P.gw2 && b.y < P.goalH) { b.goal = true; emit('goal', { b }); }
  }
  // red
  if (b.x > P.hl + .06 && Math.abs(b.z) < P.gw2 + .05 && b.y < P.goalH + .05) {
    const back = P.hl + P.netD - .08;
    if (b.x + R > back && b.vx > 0) netHit(b, b.vx, back - R, 'x');
    if (Math.abs(b.z) + R > P.gw2 && b.x > P.hl + .3 && Math.sign(b.vz) === Math.sign(b.z)) { b.vz = -b.vz * .15; b.vx *= .6; b.z = Math.sign(b.z) * (P.gw2 - R); }
    if (b.y + R > P.goalH - .05 && b.vy > 0 && b.x > P.hl + .3) { b.vy = -b.vy * .15; b.vx *= .6; }
  }
  // cuerpos (barrera, arquero): cilindros verticales con tapa
  if (bodies) for (const c of bodies) {
    if (b.y < c.y0 - R || b.y > c.y1 + R) continue;
    const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz);
    if (d < R + c.r) {
      let nx = dx / (d || 1), ny = 0, nz = dz / (d || 1), pen = R + c.r - d;
      if (b.y > c.y1) { ny = 1; nx *= .3; nz *= .3; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; pen = c.y1 + R - b.y; }
      if (collide(b, nx, ny, nz, pen, .3)) { b.wx *= .3; b.wy *= .3; b.wz *= .3; b.touched.push(c.id); emit('block', { b, who: c.id }); }
    }
  }
}
function collide(b, nx, ny, nz, pen, e) {
  b.x += nx * pen; b.y += ny * pen; b.z += nz * pen;
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return false;
  b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; b.vz -= (1 + e) * vn * nz;
  if (Math.abs(vn) > 3) { b.hitPost = b.hitPost || e > .5; emit(e > .5 ? 'post' : 'thud', { b, v: -vn }); }
  return true;
}
function netHit(b, v, x, axis) {
  b.netHit = true; emit('net', { b, v });
  b.x = x; b.vx = -b.vx * .04; b.vy *= .35; b.vz *= .3; b.wx *= .3; b.wy *= .3; b.wz *= .3;
}

/**
 * Golpe: velocidad (m/s), dirección (yaw en el plano, elevación) y giro (rps lateral y liftado).
 * side > 0 curva hacia la izquierda del pateador (rosca de pie derecho); top > 0 = liftado (cae antes).
 */
export function launch(b, speed, yaw, elev, sideRps, topRps) {
  const ch = Math.cos(elev); b.vx = speed * ch * Math.cos(yaw); b.vz = speed * ch * Math.sin(yaw); b.vy = speed * Math.sin(elev);
  const ws = sideRps * 2 * Math.PI, wt = topRps * 2 * Math.PI;
  // eje del liftado: perpendicular horizontal a la dirección (derecha del balón), con signo para que caiga
  const rx = -Math.sin(yaw), rz = Math.cos(yaw);
  b.wx = -wt * rx; b.wy = ws; b.wz = -wt * rz;
  b.free = true; b.t = 0;
}

/** Vuelo sin obstáculos hasta cruzar el plano x = xPlane. Devuelve {z, y, t, pts, apexY, curve, wallY}. */
export function flight(x0, z0, speed, yaw, elev, sideRps, topRps, xPlane, opts = {}) {
  const b = newBall(); b.x = x0; b.z = z0; b.y = P.ballR; launch(b, speed, yaw, elev, sideRps, topRps);
  const dt = 1 / 240, pts = opts.pts ? [] : null; let t = 0, apexY = 0, wallY = null, maxDev = 0;
  const ux = Math.cos(yaw), uz = Math.sin(yaw);
  while (t < 4) {
    const px = b.x, py = b.y, pz = b.z;
    aero(b, acc); b.vx += acc[0] * dt; b.vy += (acc[1] - G) * dt; b.vz += acc[2] * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; t += dt;
    apexY = Math.max(apexY, b.y);
    const dev = Math.abs(-(b.x - x0) * uz + (b.z - z0) * ux); maxDev = Math.max(maxDev, dev);
    if (pts && Math.round(t * 240) % 4 === 0) pts.push([b.x, b.y, b.z]);
    if (opts.wallD != null && wallY == null && Math.hypot(b.x - x0, b.z - z0) >= opts.wallD) wallY = b.y;
    if (b.x >= xPlane) { const k = (xPlane - px) / (b.x - px || 1); return { z: pz + (b.z - pz) * k, y: py + (b.y - py) * k, t: t - dt * (1 - k), pts, apexY, curve: maxDev, wallY, vEnd: Math.hypot(b.vx, b.vy, b.vz) }; }
    if (b.y < 0) return { z: b.z, y: -1, t, pts, apexY, curve: maxDev, wallY, short: true };
  }
  return { z: b.z, y: -1, t, pts, apexY, curve: maxDev, wallY, short: true };
}

/** Busca yaw y elevación para que el balón cruce la línea de gol en (zT, yT). Newton 2D con jacobiano numérico. */
export function solveShot(x0, z0, zT, yT, speed, sideRps, topRps) {
  let yaw = Math.atan2(zT - z0, P.hl - x0), elev = .2, best = null;
  for (let it = 0; it < 14; it++) {
    const f = flight(x0, z0, speed, yaw, elev, sideRps, topRps, P.hl);
    const ez = f.z - zT, ey = (f.short ? -3 : f.y) - yT;
    if (!best || Math.hypot(ez, ey) < best.err) best = { yaw, elev, err: Math.hypot(ez, ey) };
    if (Math.hypot(ez, ey) < .01) break;
    const h = 1e-3, fa = flight(x0, z0, speed, yaw + h, elev, sideRps, topRps, P.hl), fb = flight(x0, z0, speed, yaw, elev + h, sideRps, topRps, P.hl);
    const a = (fa.z - f.z) / h, c = (fb.z - f.z) / h, bb = ((fa.short ? -3 : fa.y) - (f.short ? -3 : f.y)) / h, d = ((fb.short ? -3 : fb.y) - (f.short ? -3 : f.y)) / h;
    const det = a * d - bb * c; if (Math.abs(det) < 1e-9) { elev += .05; continue; }
    let dy = (d * ez - c * ey) / det, de = (-bb * ez + a * ey) / det;
    const m = Math.max(Math.abs(dy), Math.abs(de)); if (m > .15) { dy *= .15 / m; de *= .15 / m; }
    yaw -= dy; elev -= de; elev = Math.max(-.05, Math.min(.9, elev));
  }
  return best;
}

// ---------- malla del balón: textura genérica pintada en canvas ----------
export function makeBallMesh() {
  const THREE = S.THREE, [c, g] = makeCanvas(1024, 512), r = lcg(5);
  g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, 1024, 512);
  // gajos curvos (rojo, negro, dorado) con costuras
  const cols = ['#c3122b', '#141519', '#c3122b', '#e0b13a', '#141519', '#c3122b'];
  for (let k = 0; k < 6; k++) {
    const x0 = k * 1024 / 6; g.fillStyle = cols[k]; g.beginPath();
    for (let y = 0; y <= 512; y += 8) { const x = x0 + 60 * Math.sin(y / 512 * Math.PI * 2 + k) + 30; y === 0 ? g.moveTo(x, y) : g.lineTo(x, y); }
    for (let y = 512; y >= 0; y -= 8) { const x = x0 + 60 * Math.sin(y / 512 * Math.PI * 2 + k) + 30 + 26 + 14 * Math.cos(y / 512 * 6.28); g.lineTo(x, y); }
    g.fill();
  }
  g.strokeStyle = 'rgba(80,80,80,.55)'; g.lineWidth = 2;
  for (let k = 0; k < 8; k++) { g.beginPath(); for (let x = 0; x <= 1024; x += 8) { const y = 64 * k + 26 * Math.sin(x / 1024 * Math.PI * 4 + k * 1.7); x === 0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
  const tex = canvasTex(THREE, c, { aniso: 8 });
  const m = new THREE.Mesh(new THREE.SphereGeometry(P.ballR, 40, 24), new THREE.MeshStandardMaterial({ map: tex, roughness: .32, metalness: 0 }));
  S.scene.add(m); return m;
}
const qTmp = { x: 0, y: 0, z: 0 };
export function spinMesh(mesh, b, dt) {
  const w = Math.hypot(b.wx, b.wy, b.wz); if (w < 1e-3) return;
  qTmp.x = b.wx / w; qTmp.y = b.wy / w; qTmp.z = b.wz / w;
  const q = new S.THREE.Quaternion().setFromAxisAngle(new S.THREE.Vector3(qTmp.x, qTmp.y, qTmp.z), w * dt);
  mesh.quaternion.premultiply(q);
}
