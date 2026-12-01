// Horneado único (corre en Chrome sin ventana): Rocketbox FBX → GLB sin texturas, equipaciones recoloreadas a WebP
// y clips Mixamo → rotaciones canónicas cuantizadas. El resultado va dentro del HTML: en el juego no se procesa nada.
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BONE_DEFS } from '../src/fl/humanoidMesh.js';
import { canonName } from '../src/real-names.js';
// ---------- equipación por equipo: recolorear la textura del cuerpo ----------
// Regiones del UV (u → derecha, v ↓) medidas sobre la textura de Rocketbox (las dos comparten distribución).
const REG = {
  camiseta: [[.245, .06, .755, .885]],
  short: [[0, 0, .3, .2], [.7, 0, 1, .2]],
  medias: [[0, .3, .275, .58], [.725, .3, 1, .58]],
};
const enReg = (u, v, rs) => rs.some(([a, b, c, d]) => u >= a && u <= c && v >= b && v <= d);
const rgb = h => { const c = new THREE.Color(h); return [c.r * 255, c.g * 255, c.b * 255]; };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };


// Máscara de las manos en el UV del cuerpo: triángulos cuya piel depende sobre todo de los huesos de mano y
// dedos. Sirve para pintar los guantes del arquero exactamente donde están las manos (y un poco de muñeca).
const mascaras = new Map();
function mascaraManos(fuente, W, H) {
  if (mascaras.has(fuente.name)) return mascaras.get(fuente.name);
  let sk = null; fuente.scene.traverse(o => { if (o.isSkinnedMesh && !sk) sk = o; });
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  if (sk) {
    const geo = sk.geometry, uv = geo.attributes.uv, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, idx = geo.index;
    const mano = new Set(sk.skeleton.bones.map((b, i) => (/Hand|Finger/i.test(b.name) ? i : -1)).filter(i => i >= 0));
    const peso = v => { let s = 0; for (let k = 0; k < 4; k++) if (mano.has(si.getComponent(v, k))) s += sw.getComponent(v, k); return s; };
    const grupos = geo.groups.length ? geo.groups.filter(gr => gr.materialIndex === 0) : [{ start: 0, count: idx ? idx.count : uv.count }];   // el cuerpo viene en varios tramos
    const flip = fuente.cuerpo.flipY !== false;
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, W / 512); g.lineJoin = 'round';
    for (const cuerpo of grupos) for (let i = cuerpo.start; i < cuerpo.start + cuerpo.count; i += 3) {
      const vs = [0, 1, 2].map(k => (idx ? idx.getX(i + k) : i + k));
      if (vs.reduce((s, v) => s + peso(v), 0) / 3 < .55) continue;
      g.beginPath();
      vs.forEach((v, k) => { const x = uv.getX(v) * W, y = (flip ? 1 - uv.getY(v) : uv.getY(v)) * H; if (k) g.lineTo(x, y); else g.moveTo(x, y); });
      g.closePath(); g.fill(); g.stroke();
    }
  }
  const m = g.getImageData(0, 0, W, H).data; mascaras.set(fuente.name, m); return m;
}

function equipacion(fuente, colores, clave) {
  
  const img = fuente.cuerpo.image, W = img.width, H = img.height;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, W, H), d = id.data;
  // espalda y pecho limpios: se quitan el número y la marca de fábrica copiando la franja de una fila limpia
  const limpiar = (u0, u1, v0, v1, vf) => { const yf = Math.floor(vf * H); for (let y = Math.floor(v0 * H); y < v1 * H; y++) for (let x = Math.floor(u0 * W); x < u1 * W; x++) { const i = (y * W + x) * 4, j = (yf * W + x) * 4; d[i] = d[j]; d[i + 1] = d[j + 1]; d[i + 2] = d[j + 2]; } };
  limpiar(.405, .6, .155, .45, .12);   // dorsal y nombre de fábrica (el juego pone los suyos)
  limpiar(.42, .58, .595, .69, .75);   // patrocinador de fábrica
  const guante = colores.gloves ? rgb(colores.gloves) : null, palma = colores.gloves ? rgb(colores.palms || '#1c1c1c') : null, mm = guante ? mascaraManos(fuente, W, H) : null;
  const A = rgb(colores.shirt), B = rgb(colores.shorts), S = rgb(colores.socks || '#f5f5ee'), BL = [245, 245, 238];
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W, i = (y * W + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2];
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), sat = mx ? (mx - mn) / mx : 0, L = (0.299 * r + 0.587 * gg + 0.114 * b) / 255;
      let reg = null; if (enReg(u, v, REG.camiseta)) reg = 'c'; else if (enReg(u, v, REG.short)) reg = 's'; else if (enReg(u, v, REG.medias)) reg = 'm';
      if (mm && mm[i] > 128) {   // guante del arquero: color del guante con el sombreado de la mano
        const c = L > .5 ? guante : guante, sh = .55 + L * .9;
        d[i] = Math.min(255, c[0] * sh); d[i + 1] = Math.min(255, c[1] * sh); d[i + 2] = Math.min(255, c[2] * sh); continue;
      }
      if (!reg) continue;
      const naranja = sat > .55 && r > 150 && gg < 140 && b < 90 && r - gg > 70;
      if (sat > .3 && !naranja) continue;          // piel, logos de color: se quedan
      const t = ss(.22, .7, L);                     // franja clara (1) u oscura (0)
      let a, c;
      if (naranja) { a = BL; c = BL; }
      else if (reg === 'c') { a = A; c = B; }       // camiseta a franjas: color principal y secundario
      else if (reg === 's') { a = A; c = B; }       // short: color del short con el detalle claro en el principal
      else { a = S; c = A; }                        // medias: claras con aros del color principal
      const base = [c[0] + (a[0] - c[0]) * t, c[1] + (a[1] - c[1]) * t, c[2] + (a[2] - c[2]) * t];
      // conserva pliegues y sombras: brillo relativo a la franja
      const ref = naranja ? .55 : (.09 + (.86 - .09) * t), sh = Math.min(1.25, Math.max(.55, 1 + (L - ref) * 1.1));
      d[i] = Math.min(255, base[0] * sh); d[i + 1] = Math.min(255, base[1] * sh); d[i + 2] = Math.min(255, base[2] * sh);
    }
  }
  g.putImageData(id, 0, 0);
  // patrocinador propio en el pecho
  const cx = .5 * W, cy = .64 * H, bw = .13 * W, bh = .05 * H;
  g.fillStyle = 'rgba(12,12,12,.92)'; g.beginPath(); g.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, bh * .3); g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = W * .0025; g.stroke();
  g.fillStyle = '#ffffff'; g.font = `900 ${Math.round(bh * .62)}px Inter, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('JMD', cx, cy + bh * .04);
  return cv;
}



const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=';
const manager = new THREE.LoadingManager(); manager.setURLModifier(u => (/\.tga$/i.test(u) ? PIXEL : u));
const fbx = new FBXLoader(manager);
const img = url => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
function shrink(image, W, type = 'image/webp', q = .82) {
  const c = document.createElement('canvas'); const H = Math.round(image.height * W / image.width); c.width = W; c.height = H;
  c.getContext('2d').drawImage(image, 0, 0, W, H); return c.toDataURL(type, q);
}

window.bake = async (opts) => {
  const out = { models: {}, kits: {}, clips: {}, log: [] };
  for (const name of opts.models) {
    const dir = 'http://bake/rb/' + name + '/';
    const scene = await fbx.loadAsync(dir + 'modelo.fbx');
    const cuerpoImg = await img(dir + 'cuerpo.jpg'), cabezaImg = await img(dir + 'cabeza.jpg'), cnImg = await img(dir + 'cuerpo_normal.jpg'), hnImg = await img(dir + 'cabeza_normal.jpg');
    let peloImg = null; try { peloImg = await img(dir + 'pelo.png'); } catch { }
    const fuente = { name, scene, cuerpo: { image: cuerpoImg, flipY: true } };
    // materiales: se guardan solo los nombres (el juego pone los suyos)
    const mats = new Set(); let tris = 0;
    scene.traverse(o => { if (o.isMesh) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { mats.add(m.name); m.map = null; m.normalMap = null; m.specularMap = null; }); tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
    scene.traverse(o => { if (!o.isMesh) return; const g = o.geometry; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
      const before = g.attributes.position.count; const m = mergeVertices(g, 1e-5); m.groups = g.groups.length ? g.groups : m.groups; o.geometry = m; out.log.push('  merge ' + before + ' -> ' + m.attributes.position.count + ' groups ' + m.groups.length); });
    const glb = await new GLTFExporter().parseAsync(scene, { binary: true, animations: [] });
    out.models[name] = { glb: b64(glb), head: shrink(cabezaImg, 512), headN: shrink(hnImg, 512), bodyN: shrink(cnImg, 1024), hair: peloImg ? shrink(peloImg, 512) : null, mats: [...mats], tris };
    out.log.push(name + ' tris=' + tris + ' body=' + cuerpoImg.width + ' glb=' + (glb.byteLength / 1024 | 0) + 'KB mats=' + [...mats].join(','));
    for (const [kit, col] of Object.entries(opts.kits[name] || {})) {
      const cv = equipacion(fuente, col, kit);
      out.kits[name + '|' + kit] = shrink(cv, 1024);
    }
  }
  for (const [name, file, o] of opts.clips) {
    try { out.clips[name] = await loadClip(name, (file.startsWith('mx:') ? 'http://bake/mx/' + encodeURIComponent(file.slice(3)) : 'http://bake/anim/' + file), o || {}); { const c = out.clips[name]; out.log.push('clip ' + name + ' n=' + c.n + ' v=' + c.v + ' kick=' + JSON.stringify(c.kick) + ' hz0..end=' + c.hz[0] + '..' + c.hz[c.n - 1] + ' hx=' + c.hx[c.n - 1]); } }
    catch (e) { out.log.push('FALLA ' + name + ' ' + e.message); }
  }
  return out;
};

// ---------- clips (mismo método que Football Lab mixamo.js, cuantizado a Int16) ----------
const NAMES = BONE_DEFS.map(b => b[0]), FPS = 30, DOWN = new THREE.Vector3(0, -1, 0);
async function loadClip(name, url, opts) {
  const root = await fbx.loadAsync(url); const clip = root.animations[0]; if (!clip) throw new Error('sin animación');
  const bones = {}; root.traverse(o => { if (o.isBone) { const c = canonName(o.name); if (c && !bones[c]) bones[c] = o; } });
  root.updateMatrixWorld(true);
  const restQ = {}, fixInv = {}; for (const n of NAMES) if (bones[n]) restQ[n] = bones[n].getWorldQuaternion(new THREE.Quaternion());
  const pos = b => b.getWorldPosition(new THREE.Vector3());
  for (const pre of ['Left', 'Right']) for (const [up, lo, list] of [['Arm', 'ForeArm', ['Arm', 'ForeArm', 'Hand']], ['UpLeg', 'Leg', ['UpLeg', 'Leg', 'Foot', 'ToeBase']]]) {
    const A = bones[pre + up], B = bones[pre + lo]; if (!A || !B) continue;
    const q = new THREE.Quaternion().setFromUnitVectors(pos(B).sub(pos(A)).normalize(), DOWN).invert(); for (const n of list) fixInv[pre + n] = q;
  }
  const hips0 = pos(bones.Hips), H0 = hips0.y || 1;
  const mixer = new THREE.AnimationMixer(root); mixer.clipAction(clip).play();
  const n = Math.max(2, Math.round(clip.duration * FPS) + 1), NB = NAMES.length;
  const q = new Int16Array(n * NB * 4), hy = [], hx = [], hz = [], wq = new THREE.Quaternion(), tmp = new THREE.Quaternion();
  const ext = { RightFoot: [], LeftFoot: [], Head: [], RightHand: [], LeftHand: [] }, peak = {}, prev = new THREE.Quaternion(), hipsP = [];
  for (let f = 0; f < n; f++) {
    mixer.setTime(Math.min(clip.duration, f / FPS)); root.updateMatrixWorld(true);
    for (let k = 0; k < NB; k++) {
      const nm = NAMES[k], b = bones[nm], o = (f * NB + k) * 4;
      if (!b) { q[o + 3] = 32767; continue; }
      b.getWorldQuaternion(wq); tmp.copy(restQ[nm]).invert(); wq.multiply(tmp); if (fixInv[nm]) wq.multiply(fixInv[nm]);
      if (f > 0) { prev.set(q[o - NB * 4], q[o - NB * 4 + 1], q[o - NB * 4 + 2], q[o - NB * 4 + 3]); if (prev.dot(wq) < 0) { wq.x = -wq.x; wq.y = -wq.y; wq.z = -wq.z; wq.w = -wq.w; } }
      q[o] = Math.round(wq.x * 32767); q[o + 1] = Math.round(wq.y * 32767); q[o + 2] = Math.round(wq.z * 32767); q[o + 3] = Math.round(wq.w * 32767);
    }
    for (const k of Object.keys(ext)) if (bones[k]) ext[k].push(pos(bones[k]));
    const h = pos(bones.Hips); hipsP.push(h.clone()); hy.push(+((h.y - hips0.y) / H0).toFixed(4)); hx.push(opts.inPlace ? 0 : +((h.x - hips0.x) / H0).toFixed(4)); hz.push(opts.inPlace ? 0 : +((h.z - hips0.z) / H0).toFixed(4));
  }
  for (const [k, ps] of Object.entries(ext)) { let best = 0, bf = 0; for (let f = 1; f < ps.length; f++) { const v = ps[f].distanceTo(ps[f - 1]); if (v > best) { best = v; bf = f; } } peak[k] = +(bf / FPS).toFixed(3); }
  // velocidad de avance natural: en el apoyo el pie retrocede respecto a la cadera a la velocidad del cuerpo
  const sp = [];
  for (const side of ['RightFoot', 'LeftFoot']) { const F = ext[side]; if (!F || F.length < 3) continue; const minY = Math.min(...F.map(p => p.y));
    for (let f = 1; f < F.length - 1; f++) if (F[f].y < minY + H0 * .04) { const a = F[f - 1].clone().sub(hipsP[f - 1]), b = F[f + 1].clone().sub(hipsP[f + 1]); sp.push(Math.hypot(b.x - a.x, b.z - a.z) / (2 / FPS) / H0); } }
  sp.sort((a, b) => a - b); const v = sp.length ? +sp[sp.length >> 1].toFixed(3) : 0;
  // golpe: el pie que alcanza la mayor velocidad (respecto al suelo) y en qué instante
  let kick = null; for (const side of ['RightFoot', 'LeftFoot']) { const F = ext[side]; let best = 0, bf = 0; for (let f = 1; f < F.length - 2; f++) { const d = F[f].distanceTo(F[f - 1]) * FPS / H0; if (d > best) { best = d; bf = f; } } if (!kick || best > kick.speed) kick = { foot: side, t: +(bf / FPS).toFixed(3), speed: +best.toFixed(2) }; }
  return { n, loop: !!opts.loop, q: b64(q.buffer), hy, hx, hz, peak, v, kick };
}
