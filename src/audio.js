// Sonido de estadio 100 % sintetizado (sin archivos), por capas como en una transmisión real:
// · Reverberación de estadio (respuesta al impulso generada, ~2,4 s) que lo envuelve todo.
// · Murmullo: grave del recinto + «babel» de miles de voces (ruido filtrado en formantes de vocales con
//   modulación lenta e independiente en cada lado).
// · Voces sueltas: gritos cortos con altura propia, repartidos en el estéreo, cada 0,4–2,5 s.
// · Cántico de la barra con palmas a 132 pulsos, que se calla con la tensión del tiro libre.
// · Tensión: el estadio baja el murmullo antes de la patada; «uuuh» que sube con el balón en el aire.
// · Gol: explosión, rugido largo con silbidos de la tribuna y el cántico que vuelve.
import { S, on } from './core.js';

let ctx = null, master = null, dry = null, verb = null, enabled = true;
let rumbleG, babbleG = [], chantG, ohG, ohF, roarG, roarF, nextShout = 0, beat = 0, lastGoal = -1;
const BPM = 132;
function noiseBuf(sec, pink = true) {
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (pink) { b0 = .997 * b0 + w * .029; b1 = .985 * b1 + w * .032; b2 = .95 * b2 + w * .048; d[i] = (b0 + b1 + b2 + w * .02) * .9; } else d[i] = w * .5; } }
  return b;
}
function impulse(sec, decay) {
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < ctx.sampleRate * .012 ? .2 : 1); } }
  return b;
}
const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * buf.duration); return s; };
function filt(type, f, q = .7) { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }
function gain(v = 0) { const g = ctx.createGain(); g.gain.value = v; return g; }
function pan(p) { const x = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (x.pan) x.pan.value = p; return x; }
function send(node, wet = .45, d = 1) { const gd = gain(d), gw = gain(wet); node.connect(gd).connect(dry); node.connect(gw).connect(verb); }

export function startAudio() {
  if (ctx) { ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = gain(.85); master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.connect(master);
  dry = gain(1); dry.connect(comp);
  verb = ctx.createConvolver(); verb.buffer = impulse(2.4, 2.6); const vg = gain(.55); verb.connect(vg).connect(comp);
  const pinkL = noiseBuf(5), whiteB = noiseBuf(3, false);
  // grave del recinto
  rumbleG = gain(.22); loop(pinkL, .6).connect(filt('lowpass', 260)).connect(rumbleG); send(rumbleG, .3);
  // babel de voces: formantes a, e, o, cada uno con su pulso lento, izquierda y derecha por separado
  for (const [f, q, p] of [[750, 2.2, -.7], [1150, 2.6, .6], [450, 2, .2], [2000, 3, -.3], [900, 2.4, .8], [600, 2, -.5]]) {
    const g = gain(0), lfo = ctx.createOscillator(), lg = gain(.05); lfo.frequency.value = .15 + Math.random() * .35; lfo.connect(lg).connect(g.gain); lfo.start();
    loop(pinkL, .9 + Math.random() * .3).connect(filt('bandpass', f, q)).connect(g).connect(pan(p)); g.base = .07; g.gain.value = g.base;
    const out = gain(1); g.connect(out); send(out, .5); babbleG.push(g);
  }
  // «uuuh» y rugido
  ohF = filt('bandpass', 420, 3); ohG = gain(0); loop(pinkL, 1.07).connect(ohF).connect(ohG); send(ohG, .6);
  roarF = filt('bandpass', 900, .55); roarG = gain(0); loop(whiteB, .95).connect(filt('lowpass', 5200)).connect(roarF).connect(roarG); send(roarG, .6);
  chantG = gain(.0); chantG.connect(pan(-.35)).connect(dry); chantG.connect(gain(.6)).connect(verb);
}
export function setMuted(m) { enabled = !m; if (master) master.gain.value = m ? 0 : .85; }

// ---------- voces sueltas, cántico y palmas ----------
function shout(level = 1) {
  const t = ctx.currentTime, f0 = 260 + Math.random() * 420, d = .25 + Math.random() * .5;
  const o = ctx.createOscillator(), g = gain(0), fl = filt('bandpass', f0 * 2.2, 3); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (Math.random() < .5 ? 1.25 : .8), t + d);
  g.gain.linearRampToValueAtTime(.035 * level, t + .04); g.gain.setTargetAtTime(0, t + d * .7, .08);
  const p = pan((Math.random() - .5) * 1.8); o.connect(fl).connect(g).connect(p); send(p, .7, .7); o.start(t); o.stop(t + d + .4);
}
const VOW = { o: [450, 800], e: [400, 2000], a: [750, 1200] };
const CHANT = [['o', 64, 1], ['e', 67, 1], ['o', 64, 1], ['e', 67, 1], ['o', 69, 2], ['a', 67, 2]];
function syllable(when, midi, vow, dur) {
  const f = 440 * Math.pow(2, (midi - 69) / 12), g = gain(0);
  for (const det of [-14, -5, 3, 11, 19]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * Math.pow(2, det / 1200) * (Math.random() < .5 ? .5 : 1); o.connect(g); o.start(when); o.stop(when + dur + .3); }
  const [f1, f2] = VOW[vow], a = filt('bandpass', f1, 5), b = filt('bandpass', f2, 6), m = gain(1);
  g.connect(a).connect(m); g.connect(b).connect(m); m.connect(chantG);
  g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(.06, when + .05); g.gain.setValueAtTime(.06, when + dur * .75); g.gain.linearRampToValueAtTime(0, when + dur);
}
function clap(when) { const s = ctx.createBufferSource(); s.buffer = clapBuf ||= noiseBuf(.15, false); const g = gain(0); s.connect(filt('bandpass', 1500, .9)).connect(g).connect(chantG); g.gain.setValueAtTime(.5, when); g.gain.exponentialRampToValueAtTime(.001, when + .12); s.start(when); }
let clapBuf = null, nextBar = 0;
function scheduleChant(t) {
  if (t < nextBar - .2) return; const q = 60 / BPM; let w = Math.max(t + .05, nextBar);
  for (const [v, m, n] of CHANT) { syllable(w, m - 12, v, q * n * .92); clap(w); w += q * n; }
  nextBar = w + q * 2;
}

let lastT = 0;
export function updateAudio() {
  if (!ctx || !enabled) return; const t = ctx.currentTime, ten = S.tension, ex = S.excite, dt = Math.min(.1, t - lastT); lastT = t;
  // antes de la patada el estadio contiene la respiración; con el gol todo sube
  const hush = ten * (1 - ex);
  rumbleG.gain.setTargetAtTime(.2 + .25 * ex - .06 * hush, t, .3);
  for (const g of babbleG) g.gain.setTargetAtTime(g.base * (1 - .55 * hush) + .1 * ex, t, .35);
  const air = S.ballAir || 0;
  ohG.gain.setTargetAtTime(air * .35 * (1 - ex), t, .12); ohF.frequency.setTargetAtTime(380 + 260 * air, t, .2);
  roarG.gain.setTargetAtTime(ex * 1.1, t, ex > .6 ? .05 : .9); roarF.frequency.setTargetAtTime(750 + 650 * ex, t, .4);
  // cántico: suena tranquilo, se calla con la tensión y vuelve fuerte tras el gol
  const chantLvl = ex > .3 ? .9 : Math.max(0, .55 - hush * 1.4);
  chantG.gain.setTargetAtTime(chantLvl, t, .6); if (chantLvl > .05) scheduleChant(t);
  // voces sueltas
  if (t > nextShout) { shout(1 + ex * 2); if (ex > .4) shout(2); nextShout = t + (ex > .4 ? .12 : .4 + Math.random() * 2.1) * (1 + hush * 2); }
}

// ---------- efectos puntuales ----------
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
export function whistle(long = false) {
  if (!ctx) return; const t = ctx.currentTime;
  const parts = long ? [[0, .25], [.32, .25], [.64, .9]] : [[0, .42]];
  for (const [o, d] of parts) {
    const os = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = gain(140), g = gain(0), f = filt('bandpass', 3000, 2.5);
    os.type = 'square'; os.frequency.value = 2950; lfo.frequency.value = 38; lfo.connect(lg).connect(os.frequency);
    g.gain.setValueAtTime(0, t + o); g.gain.linearRampToValueAtTime(.12, t + o + .02); g.gain.setValueAtTime(.12, t + o + d - .05); g.gain.linearRampToValueAtTime(0, t + o + d);
    os.connect(f).connect(g); send(g, .35); os.start(t + o); lfo.start(t + o); os.stop(t + o + d + .05); lfo.stop(t + o + d + .05);
  }
}
function thump(freq, dur, vol, noise = .6, hp = 0, wet = .25) {
  if (!ctx) return; const t = ctx.currentTime, out = gain(1); send(out, wet);
  const os = ctx.createOscillator(), g = gain(0); os.frequency.setValueAtTime(freq, t); os.frequency.exponentialRampToValueAtTime(freq * .45, t + dur); env(g, t, .004, vol, dur); os.connect(g).connect(out); os.start(t); os.stop(t + dur + .05);
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(.3, false); const g2 = gain(0); env(g2, t, .002, vol * noise, dur * .7); n.connect(filt(hp ? 'highpass' : 'lowpass', hp || 2200)).connect(g2).connect(out); n.start(t);
}
function crowdWhistles() { const t = ctx.currentTime; for (let i = 0; i < 12; i++) { const o = ctx.createOscillator(), g = gain(0), w = t + .2 + Math.random() * 2.5, f = 1800 + Math.random() * 1400; o.frequency.setValueAtTime(f, w); o.frequency.linearRampToValueAtTime(f * (1 + Math.random() * .15), w + .5); g.gain.setValueAtTime(0, w); g.gain.linearRampToValueAtTime(.012, w + .05); g.gain.linearRampToValueAtTime(0, w + .5 + Math.random() * .6); const p = pan(Math.random() * 2 - 1); o.connect(g).connect(p); send(p, .8, .6); o.start(w); o.stop(w + 1.3); } }
on('kick', () => thump(95, .16, .9, .8, 0, .2));
on('net', () => thump(180, .35, .35, 1, 1800, .3));
on('post', () => { if (!ctx) return; const t = ctx.currentTime; for (const [f, v] of [[880, .12], [1320, .08], [2210, .05]]) { const o = ctx.createOscillator(), g = gain(0); o.frequency.value = f; env(g, t, .002, v, 1.2); o.connect(g); send(g, .5); o.start(t); o.stop(t + 1.3); } });
on('bounce', () => thump(70, .1, .25, .4));
on('block', () => thump(120, .14, .5, .7));
on('goal', () => { if (!ctx || S.silent) return; const t = ctx.currentTime; if (t - lastGoal < 3) return; lastGoal = t; thump(60, .6, .5, 1.2, 0, .9); crowdWhistles(); nextShout = t; });
