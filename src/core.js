// Medidas reglamentarias (metros) y estado compartido.
export const P = {
  L: 105, W: 68, hl: 52.5, hw: 34,
  goalW: 7.32, goalH: 2.44, gw2: 3.66, netD: 2.1,
  ballR: 0.11, ballM: 0.43,
};

// El arco atacado está en x = +52,5. La tribuna principal (cámara de TV) está en z positivo.
export const S = {
  THREE: null, renderer: null, scene: null, camera: null,
  quality: 'normal', night: true,
  time: 0,          // reloj visual (segundos de pared)
  excite: 0,        // euforia del público 0..1
  tension: 0,       // tensión antes del tiro
  goalFlash: 0,     // segundos de vallas en modo gol
};

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const smoother = t => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
export const ease = (a, b, t) => smooth((t - a) / (b - a));
export function lcg(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }
export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// Canvas a textura con espacio de color correcto.
export function canvasTex(THREE, c, opts = {}) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = opts.aniso || 4; return t;
}
export function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

// Eventos mínimos.
const handlers = {};
export const on = (n, f) => (handlers[n] ||= []).push(f);
export const emit = (n, d) => { if (!S.silent) (handlers[n] || []).forEach(f => f(d)); };
