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
  const k = fuente.name + '|' + clave; if (texCache.has(k)) return texCache.get(k);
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
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = fuente.cuerpo.flipY; t.anisotropy = 4;
  texCache.set(k, t); return t;
}

