// Estudio de escenas (uso educativo): se adjuntan videos de referencia (archivos locales o enlaces de YouTube) y la
// escena 3D se entrena contra ellos, una parte de la jugada a la vez.
// · Escenas detectadas en la simulación: postura, patada, física del balón, barrera, arquero y celebración. Cada una
//   tiene su ventana de tiempo, el cuerpo o el balón que se marca y los parámetros que se pueden entrenar.
// · Sincronía: el cuadro de la patada enlaza el reloj del video con el de la escena.
// · Cámara: se iguala la virtual con el video (lado a lado o superpuesto, con transparencia o diferencia).
// · Entrenar: Nelder–Mead con reinicios minimiza el error de reproyección (px) entre las marcas y lo simulado.
// Ahorro de batería: con el video en pausa y sin tocar nada, no se dibuja ningún cuadro.
import { liveShots, fixedCam } from './camera.js';
import { choreo, PLAY as PL } from './play.js';
import { posePlain, bonePos } from './players.js';

const $ = s => document.querySelector(s);
const fmt = (v, d = 2) => (+v).toFixed(d).replace('.', ',');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let A = null, THREE = null;

const ST = {
  videos: [], cur: null, layout: 'compare', alpha: .5, blend: 'normal', fps: 30, rate: .5,
  camSrc: 'studio', cam: { p: [26, 2.2, 9], l: [52.5, 1.2, 0], fov: 32 }, markMode: false,
  playing: false, dirty: 4, shots: null, paths: {}, fit: null, scenes: [], scene: 'balon', target: 'ball', loop: null, ver: 0,
};
ST.free = { vc: null, marks: [], notes: '', cam: null, fits: {} };
const meta = () => (ST.cur ? ST.cur.meta : ST.free);

// ---------- articulaciones y blancos ----------
const JOINTS = { Head: ['Cabeza', '#7fe3ff'], Hips: ['Cadera', '#ffd23f'], LeftHand: ['Mano izq.', '#b48cff'], RightHand: ['Mano der.', '#ff8cd8'], LeftFoot: ['Pie izq.', '#9dff6b'], RightFoot: ['Pie der.', '#ff9f43'] };
const ACTOR = { kicker: 'Pateador', gk: 'Arquero', wall0: 'Barrera 1', wall1: 'Barrera 2', wall2: 'Barrera 3', wall3: 'Barrera 4', wall4: 'Barrera 5', wall5: 'Barrera 6' };
const tgLabel = tg => tg === 'ball' ? 'Balón' : ACTOR[tg.split(':')[0]] + ' · ' + JOINTS[tg.split(':')[1]][0];
const tgColor = tg => tg === 'ball' ? '#ffffff' : JOINTS[tg.split(':')[1]][1];
function actorOf(name) { const c = PL.cast; if (name === 'kicker') return c.kicker; if (name === 'gk') return c.gk; if (name.startsWith('wall')) return c.wall[+name.slice(4)]; return null; }

// ---------- escenas: se detectan en la simulación de la jugada actual ----------
const deg = v => Math.round(v * 57.3) + '°';
function detectScenes() {
  const T = A.T, keep = A.D.t, I = PL.info, cfg = PL.cfg; if (!I) return [];
  A.simTo(T.contact + 4.5); const oc = PL.outcome ? { ...PL.outcome } : null, fl = I.fl; A.simTo(keep);
  const tRun = T.contact - cfg.runT, tCross = T.contact + fl.t, L = [];
  if (I.bici) return scenesBici(I, cfg, oc, tCross);
  L.push({ id: 'postura', name: 'Postura', color: '#7fe3ff', win: [2.6, tRun], actor: 'kicker', joints: ['Head', 'Hips', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'],
    desc: 'Cómo se para el pateador antes de correr: inclinación, flexión de piernas, brazos y hacia dónde mira. Marca varias articulaciones en un mismo cuadro.',
    params: [['stLean', -.4, .4, 'Inclinación del tronco', v => fmt(v, 2)], ['stCrouch', 0, .25, 'Flexión de piernas', v => fmt(v * 100, 0) + ' cm'], ['stYaw', -.6, 1.2, 'Orientación', deg], ['stArms', -.6, .8, 'Apertura de brazos', deg]] });
  L.push({ id: 'patada', name: 'Carrera y patada', color: '#ff9f43', win: [tRun - .3, T.contact + .45], actor: 'kicker', joints: ['Hips', 'RightFoot', 'LeftFoot', 'Head'],
    desc: 'La carrera de aproximación hasta el golpeo: cuántos metros, desde qué ángulo y en cuánto tiempo. Marca la cadera o el pie de apoyo en varios cuadros.',
    params: [['runL', 2, 8, 'Largo de la carrera', v => fmt(v, 1) + ' m'], ['runAng', .1, 1.1, 'Ángulo de llegada', deg], ['runT', .8, 2.8, 'Duración de la carrera', v => fmt(v, 2) + ' s']] });
  L.push({ id: 'balon', name: 'Física del balón', color: '#ffd23f', win: [T.contact - .05, tCross + .3], actor: null, joints: [],
    desc: 'El vuelo: velocidad de salida, efecto (Magnus), caída y punto de llegada. Marca el balón en 4 a 8 cuadros del vuelo.',
    params: [['speed', 60, 130, 'Velocidad', v => Math.round(v) + ' km/h'], ['spin', 0, 14, 'Efecto', v => fmt(v, 1) + ' rps'], ['top', -3, 9, 'Caída', v => fmt(v, 1) + ' rps'], ['tz', -4.2, 4.2, 'Destino lateral', v => fmt(v, 2) + ' m'], ['ty', .15, 2.8, 'Destino alto', v => fmt(v, 2) + ' m']] });
  if (I.wall.length) L.push({ id: 'barrera', name: 'Barrera', color: '#b48cff', win: [T.contact - .2, T.contact + 1.1], actor: 'wall0', actors: I.wall.map((_, i) => 'wall' + i), joints: ['Head', 'Hips'],
    desc: 'El salto de la barrera: cuándo despegan, cuánto suben y cuánto duran en el aire. Marca la cabeza de un jugador de la barrera.',
    params: [['wJumpT', -.15, .35, 'Momento del salto', v => (v >= 0 ? '+' : '') + fmt(v, 2) + ' s'], ['wJumpH', 0, .7, 'Altura del salto', v => fmt(v * 100, 0) + ' cm'], ['wJumpD', .3, 1, 'Tiempo en el aire', v => fmt(v, 2) + ' s']] });
  L.push({ id: 'arquero', name: 'Arquero', color: '#9dff6b', win: [T.contact - .1, tCross + 1.4], actor: 'gk', joints: ['Hips', 'Head', 'LeftHand', 'RightHand'],
    desc: cfg.keeper === 'replica' ? 'La reacción del arquero: cuánto tarda en moverse, cuánto se desplaza y en cuánto tiempo. Marca su cadera o su cabeza.' : 'La reacción del arquero: el tiempo hasta que arranca la estirada. Marca su cadera o sus manos.',
    params: cfg.keeper === 'replica' ? [['gkDelay', 0, 1.2, 'Tiempo de reacción', v => fmt(v, 2) + ' s'], ['gkStep', 0, 1.6, 'Desplazamiento', v => fmt(v, 2) + ' m'], ['gkStepT', .1, 1, 'Duración del paso', v => fmt(v, 2) + ' s']] : [['gkReact', .05, .9, 'Tiempo de reacción', v => fmt(v, 2) + ' s']] });
  if (oc && oc.kind === 'goal') L.push({ id: 'celebracion', name: 'Celebración', color: '#ff4d6a', win: [oc.t, oc.t + 7], actor: 'kicker', joints: ['Hips', 'Head'],
    desc: 'La carrera de festejo: velocidad, dirección, distancia y el largo del rodillazo final. Marca la cadera del goleador en varios cuadros.',
    params: [['celSpeed', 4, 9.5, 'Velocidad de la carrera', v => fmt(v, 1) + ' m/s'], ['celAng', -.9, .9, 'Dirección', deg], ['celScale', .4, 1.5, 'Distancia', v => Math.round(v * 100) + ' %'], ['slide', 0, 6, 'Rodillazo', v => fmt(v, 1) + ' m']] });
  return L;
}
// escenas de la jugada «bicicleta y gol»
function scenesBici(I, cfg, oc, tCross) {
  const T = A.T, L = [], feet = ['Hips', 'RightFoot', 'LeftFoot', 'Head'];
  L.push({ id: 'carrera', name: 'Conducción', color: '#7fe3ff', win: [I.t0, I.tD], actor: 'kicker', joints: feet,
    desc: 'La carrera con el balón pegado al pie: cuántos metros recorre y en cuánto tiempo (frena al llegar al defensor). Marca la cadera en varios cuadros.',
    params: [['dribL', 8, 24, 'Largo de la conducción', v => fmt(v, 1) + ' m'], ['dribT', 2, 5, 'Duración', v => fmt(v, 2) + ' s']] });
  L.push({ id: 'bicicleta', name: 'Bicicleta', color: '#ff9f43', win: [I.tD - .1, I.tP + .1], actor: 'kicker', joints: ['RightFoot', 'LeftFoot', 'Hips', 'Head'],
    desc: 'Las bicicletas frente al defensor: cuánto dura cada una, cuánto se balancea el cuerpo y cuánto baja. Marca los pies y la cadera cuadro a cuadro.',
    params: [['biciT', .25, .7, 'Duración de cada bicicleta', v => fmt(v, 2) + ' s'], ['biciW', 0, .4, 'Balanceo lateral', v => fmt(v * 100, 0) + ' cm'], ['biciDip', 0, .2, 'Altura que baja', v => fmt(v * 100, 0) + ' cm']] });
  L.push({ id: 'disparo', name: 'Empuje y disparo', color: '#b48cff', win: [I.tP - .1, T.contact + .45], actor: 'kicker', joints: feet,
    desc: 'El toque al costado para perfilarse y el remate: cuánto se desplaza el balón antes del disparo. Marca la cadera y el pie de apoyo.',
    params: [['pushD', .5, 3, 'Largo del empuje', v => fmt(v, 2) + ' m']] });
  L.push({ id: 'balon', name: 'Física del balón', color: '#ffd23f', win: [T.contact - .05, tCross + .3], actor: null, joints: [],
    desc: 'El vuelo del remate: velocidad, efecto, caída y punto de llegada. Marca el balón en 4 a 8 cuadros del vuelo.',
    params: [['speed', 60, 130, 'Velocidad', v => Math.round(v) + ' km/h'], ['spin', 0, 14, 'Efecto', v => fmt(v, 1) + ' rps'], ['top', -3, 9, 'Caída', v => fmt(v, 1) + ' rps'], ['tz', -4.2, 4.2, 'Destino lateral', v => fmt(v, 2) + ' m'], ['ty', .15, 2.8, 'Destino alto', v => fmt(v, 2) + ' m']] });
  L.push({ id: 'arquero', name: 'Arquero', color: '#9dff6b', win: [T.contact - .1, tCross + 1.4], actor: 'gk', joints: ['Hips', 'Head', 'LeftHand', 'RightHand'],
    desc: 'La estirada del arquero: el tiempo de reacción hasta que se lanza. Marca su cadera o sus manos.',
    params: [['gkReact', .05, .9, 'Tiempo de reacción', v => fmt(v, 2) + ' s']] });
  if (oc && oc.kind === 'goal') L.push({ id: 'celebracion', name: 'Celebración', color: '#ff4d6a', win: [oc.t, oc.t + 7], actor: 'kicker', joints: ['Hips', 'Head'],
    desc: 'La carrera de festejo: velocidad, dirección, distancia y el rodillazo final. Marca la cadera del goleador.',
    params: [['celSpeed', 4, 9.5, 'Velocidad de la carrera', v => fmt(v, 1) + ' m/s'], ['celAng', -.9, .9, 'Dirección', deg], ['celScale', .4, 1.5, 'Distancia', v => Math.round(v * 100) + ' %'], ['slide', 0, 6, 'Rodillazo', v => fmt(v, 1) + ' m']] });
  return L;
}
const sceneById = id => ST.scenes.find(s => s.id === id) || ST.scenes.find(s => s.id === 'balon');
const DT = ['dt', -.12, .12, 'Ajuste de sincronía', v => fmt(v * 1000, 0) + ' ms'];
// el desfase de sincronía solo se entrena con el balón: en las demás escenas se confundiría con sus propios tiempos
const paramsOf = s => s.id === 'balon' ? s.params.concat([DT]) : s.params;

// ---------- fuente de video: archivo local o YouTube ----------
let YT_P = null, ytApi = null;
const SRC = {
  yt: () => !!(ST.cur && ST.cur.yt),
  ready() { if (!ST.cur) return false; return this.yt() ? !!(YT_P && YT_P.ready) : ST.vid.readyState >= 2; },
  time() { if (!ST.cur) return 0; if (this.yt()) return YT_P && YT_P.ready ? (ST.ytSeek ?? YT_P.p.getCurrentTime()) : 0; return ST.vid.currentTime; },
  setTime(t) { t = clamp(t, 0, this.duration() || 0); if (this.yt()) { if (YT_P && YT_P.ready) { ST.ytSeek = t; YT_P.p.seekTo(t, true); clearTimeout(ST.ytSeekT); ST.ytSeekT = setTimeout(() => { ST.ytSeek = null; kick(4); }, 700); } } else ST.vid.currentTime = t; kick(6); },
  duration() { if (!ST.cur) return 0; return this.yt() ? (YT_P && YT_P.ready ? YT_P.p.getDuration() : 0) : (ST.vid.duration || 0); },
  playing() { if (!ST.cur) return false; return this.yt() ? !!(YT_P && YT_P.ready && YT_P.p.getPlayerState() === 1) : !ST.vid.paused; },
  play() { if (this.yt()) { if (YT_P && YT_P.ready) { ST.ytSeek = null; YT_P.p.setPlaybackRate(Math.max(.25, ST.rate)); YT_P.p.playVideo(); } } else { ST.vid.playbackRate = ST.rate; ST.vid.play().catch(() => { }); } },
  pause() { if (this.yt()) { if (YT_P && YT_P.ready) YT_P.p.pauseVideo(); } else ST.vid.pause(); },
  aspect() { if (this.yt()) return 16 / 9; return ST.vid.videoWidth ? ST.vid.videoWidth / ST.vid.videoHeight : 16 / 9; },
  height() { return this.yt() ? 720 : (ST.vid.videoHeight || 720); },
};
function ytId(url) {
  const m = String(url).trim().match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/) || String(url).trim().match(/^([\w-]{11})$/);
  return m ? m[1] : null;
}
function ytStart(url) { const m = String(url).match(/[?&#]t=(?:(\d+)h)?(?:(\d+)m)?(\d+)s?/); return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+m[3]) : 0; }
function loadYtApi() {
  if (ytApi) return ytApi;
  ytApi = new Promise((res, rej) => {
    if (window.YT && window.YT.Player) return res(window.YT);
    const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { prev && prev(); res(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { ytApi = null; rej(new Error('sin conexión con YouTube')); }; document.head.appendChild(s);
  });
  return ytApi;
}
const YT_ERR = { 2: 'el enlace no es válido', 5: 'el video no se puede reproducir aquí', 100: 'el video no existe o es privado', 101: 'el dueño no permite insertarlo en otras páginas', 150: 'el dueño no permite insertarlo en otras páginas', 153: 'YouTube no reproduce en páginas abiertas con doble clic. Abre «abrir-estudio» (junto al HTML) y pega el link otra vez' };
async function showYt(v) {
  try { await loadYtApi(); } catch (e) { toast('No se pudo cargar YouTube: ' + e.message); return; }
  const vars = { controls: 0, rel: 0, playsinline: 1, disablekb: 1, modestbranding: 1, iv_load_policy: 3, fs: 0, start: v.start | 0 };
  if (location.protocol.startsWith('http')) vars.origin = location.origin;
  if (YT_P) { YT_P.ready && YT_P.p.cueVideoById({ videoId: v.yt, startSeconds: v.start || 0 }); return; }
  YT_P = { ready: false, p: null };
  YT_P.p = new YT.Player('ytbox', {
    videoId: v.yt, playerVars: vars, width: '100%', height: '100%',
    events: {
      onReady: () => { YT_P.ready = true; if (ST.cur && ST.cur.yt && ST.cur.yt !== v.yt) YT_P.p.cueVideoById({ videoId: ST.cur.yt, startSeconds: ST.cur.start || 0 }); setTimeout(() => ytTitle(), 600); kick(6); },
      onStateChange: e => { if (ST.cur && ST.cur.yt) { ST.playing = e.data === 1 || e.data === 3; syncButtons(); } kick(4); ytTitle(); },
      onError: e => { ST.ytErr = e.data; toast('YouTube: ' + (YT_ERR[e.data] || 'error ' + e.data)); },
    },
  });
}
function ytTitle() { try { const d = YT_P.p.getVideoData(); if (d && d.title && ST.cur && ST.cur.yt && ST.cur.name !== d.title) { ST.cur.name = d.title; idbPut(ST.cur); renderVideoList(); } } catch { } }

// ---------- inicio ----------
// abierto con doble clic (file://): YouTube no reproduce ahí (error 153). Si el servidor local del estudio está
// encendido (abrir-estudio), se salta solo a la versión servida desde http://127.0.0.1:47321.
const LOCAL = 'http://127.0.0.1:47321/';
function tryLocalServer() {
  if (location.protocol !== 'file:') return;
  const s = document.createElement('script'); s.src = LOCAL + 'ping.js?' + Date.now();
  s.onload = () => { if (window.__estudioServidor) location.replace(LOCAL + 'EstudioEscenas.html' + location.hash); };
  document.head.appendChild(s);
}
export function initStudio(api) {
  tryLocalServer();
  A = api; THREE = api.S.THREE; document.body.classList.add('studio');
  buildDom(); bind(); layout(); refresh();
  A.D.camOverride = camOverride;
  A.S.studioWants = () => ST.playing || ST.dirty > 0;
  A.S.studioTick = tick;
  A.S.studioChanged = () => { refresh(); kick(); };
  new ResizeObserver(() => { layout(); kick(); }).observe($('#stage'));
  simpleDom(); simpleBind();
  loadSaved(); kick(8);
  window.__studio = { simpleGo, detectKick, toGrid, analyzeFileAudio, applySync, ST, SRC, fitError, projCam, project, meta, detectScenes, selectScene, posAt, train, targetsOf, sceneById };
}
const kick = (n = 3) => { ST.dirty = Math.max(ST.dirty, n); };
function refresh() { ST.ver++; ST.paths = {}; try { ST.shots = liveShots(); } catch { ST.shots = null; } ST.scenes = detectScenes(); renderScenes(); renderTargets(); renderMarks(); updateTicks(); drawAnn(); }

// ---------- reloj: el video manda; sin video, la escena corre sola ----------
const sceneEnd = () => A.T.contact + 8;
const vToS = tv => { const m = meta(); return A.T.contact + tv - (m.vc ?? SRC.duration() / 2); };
const sToV = ts => { const m = meta(); return ts - A.T.contact + (m.vc ?? SRC.duration() / 2); };
function tick(dt) {
  if (ST.cur && SRC.ready()) {
    A.D.t = clamp(vToS(SRC.time()), 0, sceneEnd() + 4);
    const pl = SRC.playing(); if (ST.playing && !pl && !SRC.yt()) { ST.playing = false; syncButtons(); }
    if (ST.loop && ST.playing && A.D.t > ST.loop[1]) SRC.setTime(sToV(ST.loop[0]));
  } else if (ST.playing) {
    A.D.t += dt * ST.rate; const L = ST.loop || [A.T.whistle - .5, sceneEnd()]; if (A.D.t > L[1]) A.D.t = L[0];
  }
  if (ST.dirty > 0) ST.dirty--;
  updateClock();
}
function play(on) { ST.playing = on; if (ST.cur) on ? SRC.play() : SRC.pause(); syncButtons(); kick(); }
function stepFrame(n) { play(false); if (ST.cur) SRC.setTime(SRC.time() + n / ST.fps); else A.D.t = clamp(A.D.t + n / ST.fps, 0, sceneEnd()); kick(); }
function seekScene(t) { if (ST.cur) SRC.setTime(sToV(t)); else A.D.t = t; kick(4); }

// ---------- cámara ----------
function camOverride(t) {
  if (ST.camSrc === 'studio') { const c = ST.cam; return [{ p: c.p, l: c.l, fov: c.fov }, 'studio']; }
  if (ST.camSrc === 'director' && ST.shots) {
    const sh = ST.shots; let i = 0;
    for (; i < sh.length; i++) { const u = typeof sh[i].until === 'function' ? sh[i].until() : sh[i].until; if (t < u) break; }
    i = Math.min(i, sh.length - 1); return [{ ...sh[i].cam(t), lag: 0 }, 'd' + i];
  }
  const f = fixedCam(ST.camSrc, t); return f ? [{ ...f, lag: 0 }, ST.camSrc] : null;
}
function takeCurrentCamera() {
  const c = A.camera, d = new THREE.Vector3(); c.getWorldDirection(d); const p = c.position;
  ST.cam = { p: [p.x, p.y, p.z].map(v => +v.toFixed(2)), l: [p.x + d.x * 20, p.y + d.y * 20, p.z + d.z * 20].map(v => +v.toFixed(2)), fov: +c.fov.toFixed(1) };
  setCamSrc('studio'); camToSliders();
}
function setCamSrc(k) { ST.camSrc = k; document.querySelectorAll('#scam button').forEach(b => b.classList.toggle('on', b.dataset.k === k)); $('#camSliders').classList.toggle('off', k !== 'studio'); kick(); drawAnn(); }
const CAM_SL = [['cx', 'p', 0, -70, 80, .1, 'X'], ['cy', 'p', 1, .3, 60, .05, 'Altura'], ['cz', 'p', 2, -60, 60, .1, 'Z'], ['lx', 'l', 0, -60, 70, .1, 'Mira X'], ['ly', 'l', 1, -5, 15, .05, 'Mira altura'], ['lz', 'l', 2, -40, 40, .1, 'Mira Z']];
function camToSliders() {
  for (const [id, k, i] of CAM_SL) { $('#' + id).value = ST.cam[k][i]; $('#' + id + 'V').textContent = fmt(ST.cam[k][i], 1); }
  $('#cfov').value = ST.cam.fov; $('#cfovV').textContent = fmt(ST.cam.fov, 1) + '°';
  meta().cam = { ...ST.cam, p: [...ST.cam.p], l: [...ST.cam.l] }; drawAnn(); kick(); saveMeta();
}
function bindCanvasDrag() {
  const el = A.canvas; let d = null;
  el.addEventListener('pointerdown', e => { if (ST.camSrc !== 'studio' || ST.markMode) return; d = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 2 }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
    const P = new THREE.Vector3(...ST.cam.p), L = new THREE.Vector3(...ST.cam.l), off = P.clone().sub(L);
    if (d.pan) { const fw = L.clone().sub(P).normalize(), rt = new THREE.Vector3().crossVectors(fw, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(rt, fw); const k = off.length() * .0016; const m = rt.multiplyScalar(-dx * k).add(up.multiplyScalar(dy * k)); P.add(m); L.add(m); }
    else { const sp = new THREE.Spherical().setFromVector3(off); sp.theta -= dx * .005; sp.phi = clamp(sp.phi - dy * .005, .05, Math.PI / 2 + .3); off.setFromSpherical(sp); P.copy(L).add(off); }
    ST.cam.p = [P.x, P.y, P.z]; ST.cam.l = [L.x, L.y, L.z]; camToSliders();
  });
  el.addEventListener('pointerup', () => { d = null; });
  el.addEventListener('contextmenu', e => { if (ST.camSrc === 'studio') e.preventDefault(); });
  el.addEventListener('wheel', e => {
    if (ST.camSrc !== 'studio') return; e.preventDefault();
    if (e.altKey) ST.cam.fov = clamp(ST.cam.fov * (1 + Math.sign(e.deltaY) * .04), 5, 90);
    else { const P = new THREE.Vector3(...ST.cam.p), L = new THREE.Vector3(...ST.cam.l), off = P.clone().sub(L).multiplyScalar(1 + Math.sign(e.deltaY) * .06); P.copy(L).add(off); ST.cam.p = [P.x, P.y, P.z]; }
    camToSliders();
  }, { passive: false });
}

// ---------- videos ----------
const newMeta = () => ({ vc: null, marks: [], notes: '', cam: null, fits: {} });
function addVideo(file, savedMeta, id) {
  const v = { id: id || uid(), name: file.name, file, url: URL.createObjectURL(file), meta: fixMeta(savedMeta) };
  ST.videos.push(v); if (!savedMeta) idbPut(v); renderVideoList(); selectVideo(v);
}
function addYoutube(url, savedMeta, id, name) {
  const yt = ytId(url); if (!yt) { toast('Ese enlace no parece de YouTube'); return; }
  if (location.protocol === 'file:') $('#ytWarn').style.display = '';
  const v = { id: id || uid(), name: name || 'YouTube · ' + yt, yt, start: ytStart(url), url: 'https://youtu.be/' + yt, meta: fixMeta(savedMeta) };
  ST.videos.push(v); if (!savedMeta) idbPut(v); renderVideoList(); selectVideo(v);
}
const uid = () => Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const fixMeta = m => Object.assign(newMeta(), m || {}, { marks: ((m && m.marks) || []).map(k => ({ tg: 'ball', ...k })) });
function selectVideo(v) {
  if (ST.cur) SRC.pause();
  ST.cur = v; ST.playing = false;
  const el = ST.vid, yt = !!(v && v.yt);
  document.body.classList.toggle('ytsrc', yt);
  if (v && !yt) { el.src = v.url; el.load(); } else { el.removeAttribute('src'); el.load(); }
  if (yt) showYt(v);
  $('#vEmpty').style.display = v ? 'none' : '';
  if (v && v.meta.cam) { ST.cam = { ...v.meta.cam, p: [...v.meta.cam.p], l: [...v.meta.cam.l] }; camToSliders(); }
  $('#notes').value = meta().notes || '';
  renderVideoList(); refresh(); renderFit(); updateClock(); syncButtons(); layout(); kick();
}
function removeVideo(v) {
  ST.videos = ST.videos.filter(x => x !== v); if (v.file) URL.revokeObjectURL(v.url); idbDel(v.id);
  if (ST.cur === v) selectVideo(ST.videos[0] || null); else renderVideoList();
}
function renderVideoList() {
  const ul = $('#vlist'); ul.innerHTML = '';
  if (!ST.videos.length) { ul.innerHTML = '<li class="empty">Aún no hay videos. Suelta un archivo, pega un enlace de YouTube o usa el botón.</li>'; return; }
  for (const v of ST.videos) {
    const li = document.createElement('li'); li.className = v === ST.cur ? 'on' : ''; const m = v.meta;
    li.innerHTML = `<b>${v.yt ? '<em class="yt">YouTube</em> ' : ''}${esc(v.name)}</b><small>${m.vc != null ? 'sincronizado · ' : ''}${m.marks.length} marcas · ${Object.keys(m.fits || {}).length} escenas entrenadas</small><button title="Quitar">✕</button>`;
    li.onclick = e => { if (e.target.tagName === 'BUTTON') removeVideo(v); else if (v !== ST.cur) selectVideo(v); };
    ul.appendChild(li);
  }
}
// persistencia local (IndexedDB): el video (o su enlace) y sus datos quedan en este navegador
let dbP = null;
function db() { if (dbP) return dbP; dbP = new Promise((res, rej) => { try { const r = indexedDB.open('estudio-escenas', 1); r.onupgradeneeded = () => r.result.createObjectStore('videos', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); return dbP; }
async function idbPut(v) { try { if (v.file && v.file.size > 400e6) return; const d = await db(); d.transaction('videos', 'readwrite').objectStore('videos').put({ id: v.id, name: v.name, blob: v.file || null, yt: v.yt || null, start: v.start || 0, meta: v.meta }); } catch { } }
async function idbDel(id) { try { const d = await db(); d.transaction('videos', 'readwrite').objectStore('videos').delete(id); } catch { } }
let saveT = 0;
function saveMeta() { if (!ST.cur) return; clearTimeout(saveT); saveT = setTimeout(() => idbPut(ST.cur), 400); renderVideoList(); }
async function loadSaved() {
  try {
    const d = await db(), all = await new Promise((res, rej) => { const r = d.transaction('videos').objectStore('videos').getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    for (const r of all) { if (r.yt) addYoutube(r.yt, r.meta, r.id, r.name); else if (r.blob) addVideo(new File([r.blob], r.name, { type: r.blob.type }), r.meta, r.id); }
  } catch { }
}

// ---------- escenas en pantalla ----------
function renderScenes() {
  const ul = $('#scList'); if (!ul) return; ul.innerHTML = '';
  for (const s of ST.scenes) {
    const f = meta().fits && meta().fits[s.id], n = meta().marks.filter(k => targetsOf(s).includes(k.tg)).length;
    const li = document.createElement('li'); li.className = 'sc' + (s.id === ST.scene ? ' on' : '');
    li.innerHTML = `<i style="background:${s.color}"></i><b>${s.name}</b><small>${fmt(s.win[0], 1)}–${fmt(s.win[1], 1)} s de la escena · ${n} marcas${f ? ` · <span>entrenada: ${fmt(f.eB, 1)} px</span>` : ''}</small><p>${s.desc}</p><div class="btns"><button data-a="go">▶ Ver</button><button data-a="loop">⟲ En bucle</button><button data-a="fit" class="hot">Entrenar</button></div>`;
    li.querySelector('[data-a=go]').onclick = () => { ST.loop = null; seekScene(s.win[0]); play(true); };
    li.querySelector('[data-a=loop]').onclick = () => { ST.loop = s.win.slice(); seekScene(s.win[0]); play(true); toast('Repitiendo «' + s.name + '». Pulsa Espacio para pausar.'); };
    li.querySelector('[data-a=fit]').onclick = () => { selectScene(s.id); tab('fit'); };
    ul.appendChild(li);
  }
}
const targetsOf = s => s.id === 'balon' ? ['ball'] : (s.actors || [s.actor]).flatMap(a => s.joints.map(j => a + ':' + j));
function selectScene(id) {
  ST.scene = id; const s = sceneById(id); ST.scene = s.id;
  const ts = targetsOf(s); if (!ts.includes(ST.target)) ST.target = ts[0];
  renderScenes(); renderTargets(); renderMarks(); renderFit(); drawAnn(); updateTicks();
}
function renderTargets() {
  const s = sceneById(ST.scene), box = $('#tgChips'); if (!box || !s) return; box.innerHTML = '';
  $('#scSel').innerHTML = ST.scenes.map(x => `<option value="${x.id}" ${x.id === s.id ? 'selected' : ''}>${x.name}</option>`).join('');
  $('#scDesc').textContent = s.desc;
  if (!targetsOf(s).includes(ST.target)) ST.target = targetsOf(s)[0];
  const actors = s.actors || (s.actor ? [s.actor] : []);
  $('#actSel').style.display = actors.length > 1 ? '' : 'none';
  if (actors.length > 1) { const cur = ST.target.split(':')[0]; $('#actSel').innerHTML = actors.map(a => `<option value="${a}" ${a === cur ? 'selected' : ''}>${ACTOR[a]}</option>`).join(''); }
  const act = ST.target === 'ball' ? null : ST.target.split(':')[0];
  const list = s.id === 'balon' ? ['ball'] : s.joints.map(j => (act || s.actor) + ':' + j);
  for (const tg of list) { const b = document.createElement('button'); b.className = tg === ST.target ? 'on' : ''; b.innerHTML = `<i style="background:${tgColor(tg)}"></i>${tg === 'ball' ? 'Balón' : JOINTS[tg.split(':')[1]][0]}`; b.onclick = () => { ST.target = tg; renderTargets(); drawAnn(); }; box.appendChild(b); }
}

// ---------- marcas ----------
function addMark(u, v) {
  if (!ST.cur) return; const m = meta(), tv = +SRC.time().toFixed(3), tg = ST.target;
  const ex = m.marks.findIndex(k => k.tg === tg && Math.abs(k.tv - tv) < .5 / ST.fps); if (ex >= 0) m.marks.splice(ex, 1);
  m.marks.push({ tv, u: +u.toFixed(4), v: +v.toFixed(4), tg }); m.marks.sort((a, b) => a.tv - b.tv);
  renderMarks(); drawAnn(); saveMeta(); renderScenes();
}
function renderMarks() {
  const m = meta(), ul = $('#mlist'), s = sceneById(ST.scene); if (!ul || !s) return; ul.innerHTML = '';
  $('#syncTxt').textContent = m.vc == null ? 'Sin sincronizar' : 'Patada en ' + fmt(m.vc, 2) + ' s del video';
  const ts = targetsOf(s), mine = m.marks.filter(k => ts.includes(k.tg));
  if (!mine.length) ul.innerHTML = `<li class="empty">Sin marcas para «${s.name}». Activa «Marcar» y pincha en el video.</li>`;
  mine.forEach((k, i) => {
    const li = document.createElement('li'); const d = m.vc == null ? null : k.tv - m.vc;
    li.innerHTML = `<span style="background:${tgColor(k.tg)}">${i + 1}</span><b>${fmt(k.tv, 2)} s · ${tgLabel(k.tg)}</b><small>${d == null ? '' : (d >= 0 ? '+' : '') + fmt(d, 2) + ' s desde la patada'}</small><button title="Ir">↦</button><button title="Borrar">✕</button>`;
    const [go, del] = li.querySelectorAll('button'); go.onclick = () => { play(false); SRC.setTime(k.tv); }; del.onclick = () => { m.marks.splice(m.marks.indexOf(k), 1); renderMarks(); drawAnn(); saveMeta(); renderScenes(); };
    ul.appendChild(li);
  });
  const need = s.id === 'postura' ? 2 : 3, ok = m.vc != null && mine.length >= need;
  $('#bFit').disabled = !ok;
  $('#fitNeed').textContent = `Para entrenar «${s.name}» hacen falta la sincronía y al menos ${need} marcas.`;
  $('#fitNeed').style.display = ok ? 'none' : '';
  updateTicks();
}

// ---------- proyección: dónde estaría cada blanco en la escena ----------
const aspect = () => SRC.aspect();
function projCam() { const c = new THREE.PerspectiveCamera(ST.cam.fov, aspect(), .1, 900); c.position.set(...ST.cam.p); c.lookAt(...ST.cam.l); c.updateMatrixWorld(true); c.updateProjectionMatrix(); return c; }
function project(c, p) { const v = new THREE.Vector3(p[0], p[1], p[2]).project(c); return { u: (v.x + 1) / 2, v: (1 - v.y) / 2, ok: v.z < 1 }; }
const vtmp = () => new THREE.Vector3();
/** Posición 3D de un blanco en el instante ts (simula y posa lo necesario). */
function posAt(tg, ts) {
  A.simTo(ts); if (tg === 'ball') { const b = PL.ball; return [b.x, b.y, b.z]; }
  const [an, joint] = tg.split(':'); choreo(ts); const a = actorOf(an); if (!a || !a.root.visible) return null;
  posePlain(a); const p = bonePos(a, joint, vtmp()); return [p.x, p.y, p.z];
}
function pathFor(tg, win) {
  const key = tg + '|' + ST.ver; if (ST.paths[key]) return ST.paths[key];
  const keep = A.D.t, out = [];
  for (let t = win[0]; t <= win[1] + 1e-6; t += 1 / 30) { const p = posAt(tg, t); if (p) out.push([...p, t]); }
  A.simTo(keep); choreo(keep); ST.paths[key] = out; return out;
}
function interp(path, t) { if (!path.length) return null; if (t <= path[0][3]) return path[0]; for (let i = 1; i < path.length; i++) if (path[i][3] >= t) { const a = path[i - 1], b = path[i], k = (t - a[3]) / (b[3] - a[3] || 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; } return path[path.length - 1]; }
function drawAnn() {
  const W = 1000, H = Math.round(1000 / aspect()), m = meta(), s = sceneById(ST.scene); let g = '';
  if (ST.camSrc === 'studio' && PL.info && s) {
    const c = projCam(), pad = .25, win = [s.win[0] - pad, s.win[1] + pad];
    const path = pathFor(ST.target, win), pts = path.map(p => project(c, p)).filter(p => p.ok);
    if (pts.length > 1) g += `<polyline points="${pts.map(p => (p.u * W).toFixed(1) + ',' + (p.v * H).toFixed(1)).join(' ')}" fill="none" stroke="${tgColor(ST.target)}" stroke-width="3" stroke-linejoin="round" opacity=".85"/>`;
    if (m.vc != null) for (const k of m.marks.filter(k => k.tg === ST.target)) {
      const p3 = interp(path, A.T.contact + k.tv - m.vc); if (!p3) continue; const p = project(c, p3);
      g += `<line x1="${k.u * W}" y1="${k.v * H}" x2="${p.u * W}" y2="${p.v * H}" stroke="#ff4d6a" stroke-width="2" stroke-dasharray="6 4"/><circle cx="${p.u * W}" cy="${p.v * H}" r="6" fill="${tgColor(ST.target)}" stroke="#111" stroke-width="1.5"/>`;
    }
  }
  const ts = s ? targetsOf(s) : [];
  m.marks.forEach(k => {
    const on = ts.includes(k.tg), col = tgColor(k.tg), near = ST.cur && Math.abs(k.tv - SRC.time()) < .6 / ST.fps;
    g += `<circle cx="${k.u * W}" cy="${k.v * H}" r="${near ? 11 : 8}" fill="none" stroke="#000" stroke-width="4" opacity="${on ? 1 : .35}"/><circle cx="${k.u * W}" cy="${k.v * H}" r="${near ? 11 : 8}" fill="none" stroke="${col}" stroke-width="2.5" opacity="${on ? 1 : .35}"/>`;
  });
  for (const id of ['#annA', '#annB']) { const el = $(id); el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.innerHTML = g; }
}

// ---------- entrenar: Nelder–Mead con reinicios sobre los parámetros de la escena ----------
function fitError(x, c, m, H, s) {
  const P = paramsOf(s), cfg = { ...A.cfg };
  P.forEach(([k, lo, hi], i) => { if (k !== 'dt') cfg[k] = lo + clamp(x[i], 0, 1) * (hi - lo); });
  const dt = P[P.length - 1] === DT ? DT[1] + clamp(x[P.length - 1], 0, 1) * (DT[2] - DT[1]) : 0;
  A.setup(cfg); const ts = targetsOf(s), marks = m.marks.filter(k => ts.includes(k.tg)); let e = 0, n = 0;
  for (const k of marks) { const p3 = posAt(k.tg, A.T.contact + k.tv - m.vc + dt); if (!p3) { e += 1; n++; continue; } const p = project(c, p3); const du = (p.u - k.u) * aspect(), dv = p.v - k.v; e += du * du + dv * dv; n++; }
  let pen = 0; for (const xi of x) { if (xi < 0) pen += xi * xi; if (xi > 1) pen += (xi - 1) * (xi - 1); }
  return Math.sqrt(e / Math.max(1, n)) * H + pen * 1e3;
}
async function nelderMead(f, x0, step, maxIt, onProg) {
  const n = x0.length; let S = [x0.slice()]; for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += x[i] > 1 - step ? -step : step; S.push(x); }
  let F = S.map(f), it = 0; const lin = (a, b, t) => a.map((v, j) => v + (b[j] - v) * t);
  while (it++ < maxIt) {
    const ord = F.map((v, i) => i).sort((a, b) => F[a] - F[b]); S = ord.map(i => S[i]); F = ord.map(i => F[i]);
    if (F[n] - F[0] < 1e-3) break;
    const cen = new Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cen[j] += S[i][j] / n;
    const xr = lin(cen, S[n], -1), fr = f(xr);
    if (fr < F[0]) { const xe = lin(cen, S[n], -2), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
    else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
    else { const xc = lin(cen, S[n], .5), fc = f(xc); if (fc < F[n]) { S[n] = xc; F[n] = fc; } else { for (let i = 1; i <= n; i++) { S[i] = lin(S[0], S[i], .5); F[i] = f(S[i]); } } }
    if (it % 8 === 0) { onProg(it, F[0]); await new Promise(r => setTimeout(r, 0)); }
  }
  const k = F.indexOf(Math.min(...F)); return { x: S[k], f: F[k], it };
}
async function train() {
  const m = meta(), s = sceneById(ST.scene); if (m.vc == null) return;
  if (ST.camSrc !== 'studio') takeCurrentCamera();
  play(false); const btn = $('#bFit'); btn.disabled = true;
  const c = projCam(), H = SRC.height(), keepT = A.D.t, P = paramsOf(s);
  const x0 = P.map(([k, lo, hi]) => k === 'dt' ? .5 : clamp((A.cfg[k] - lo) / (hi - lo), 0, 1));
  const before = Object.fromEntries(P.map(([k]) => [k, k === 'dt' ? 0 : A.cfg[k]]));
  const f = x => fitError(x, c, m, H, s), prog = $('#fitProg'); prog.style.display = '';
  // varios arranques (el actual y 4 al azar) y en cada uno Nelder–Mead con simplex cada vez más chico:
  // así no se queda en un mínimo local cuando dos parámetros se compensan (p. ej. carrera más larga y más lenta)
  const e0 = f(x0); let bestX = x0.slice(), bestF = e0, it = 0; const steps = [.3, .15, .06, .02];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const starts = [x0, ...Array.from({ length: 4 }, () => x0.map(() => .1 + .8 * rnd()))];
  for (const [si, xs] of starts.entries()) {
    let lx = xs, lf = f(xs);
    for (const step of steps) {
      const r = await nelderMead(f, lx, step, 120, (k, v) => { prog.textContent = `Entrenando «${s.name}»… arranque ${si + 1}/${starts.length} · iteración ${it + k} · mejor error ${fmt(Math.min(v, bestF), 1)} px`; });
      it += r.it; if (r.f < lf) { lf = r.f; lx = r.x; }
    }
    if (lf < bestF) { bestF = lf; bestX = lx; }
  }
  const after = Object.fromEntries(P.map(([k, lo, hi], i) => [k, lo + clamp(bestX[i], 0, 1) * (hi - lo)]));
  if (after.dt != null) m.vc = +(m.vc - after.dt).toFixed(3);
  for (const [k] of s.params) A.cfg[k] = k === 'speed' ? Math.round(after[k]) : +after[k].toFixed(3);
  m.fits = m.fits || {}; m.fits[s.id] = { e0, eB: bestF, before, after, iters: it, at: new Date().toISOString() };
  A.buildPanel(); A.onCfg(); A.D.t = keepT; A.simTo(keepT);
  prog.textContent = `Listo en ${it} iteraciones.`;
  renderFit(); refresh(); saveMeta(); btn.disabled = false; kick(6);
}
function renderFit() {
  const s = sceneById(ST.scene), r = s && meta().fits && meta().fits[s.id], el = $('#fitRes'); if (!el) return;
  if (!r) { el.innerHTML = ''; return; }
  const P = paramsOf(s);
  el.innerHTML = `<div class="err"><span>Error medio · ${s.name}</span><b>${fmt(r.e0, 1)} px → ${fmt(r.eB, 1)} px</b></div>` +
    P.map(([k, , , lbl, f]) => r.after[k] == null ? '' : `<div class="row"><span>${lbl}</span><s>${f(r.before[k])}</s><b>${f(r.after[k])}</b></div>`).join('') +
    `<p class="hint">${r.eB < 12 ? 'Buen ajuste: el modelo explica lo que se ve en el video.' : r.eB < 35 ? 'Ajuste aceptable. Afina la cámara o agrega marcas en otros momentos de la escena.' : 'Error alto: casi siempre es la cámara o la sincronía. Superpón el video y alinea las líneas de la cancha antes de entrenar.'}</p>`;
}

// ---------- exportar / importar / captura ----------
function exportJSON() {
  const m = meta(), data = { app: 'Estudio de escenas · Tiro Libre', version: 2, video: ST.cur ? (ST.cur.yt ? { youtube: ST.cur.url, name: ST.cur.name } : { name: ST.cur.name, duration: SRC.duration(), width: ST.vid.videoWidth, height: ST.vid.videoHeight }) : null, sync: { patadaEnVideo: m.vc }, marks: m.marks, camera: ST.cam, escena: { ...A.cfg }, entrenamiento: m.fits, notas: m.notes, escenas: ST.scenes.map(s => ({ id: s.id, nombre: s.name, desde: +s.win[0].toFixed(2), hasta: +s.win[1].toFixed(2) })) };
  download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), (ST.cur ? ST.cur.name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '').slice(0, 60) : 'escena') + '.escena.json');
}
async function importJSON(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.video && d.video.youtube && (!ST.cur || !ST.cur.yt || ytId(d.video.youtube) !== ST.cur.yt)) addYoutube(d.video.youtube);
    const m = meta();
    if (d.sync) m.vc = d.sync.patadaEnVideo; if (Array.isArray(d.marks)) m.marks = d.marks.map(k => ({ tg: 'ball', ...k })); if (d.notas != null) m.notes = d.notas;
    if (d.entrenamiento && typeof d.entrenamiento === 'object') m.fits = d.entrenamiento.e0 != null ? { balon: d.entrenamiento } : d.entrenamiento;
    if (d.camera && d.camera.p) { ST.cam = d.camera; setCamSrc('studio'); camToSliders(); }
    if (d.escena) { Object.assign(A.cfg, d.escena); A.buildPanel(); A.onCfg(); }
    $('#notes').value = m.notes || ''; refresh(); renderFit(); saveMeta(); toast('Escena importada');
  } catch (e) { toast('No se pudo leer el archivo: ' + e.message); }
}
function capture() {
  const v = ST.vid, cw = A.canvas.width, ch = A.canvas.height, hasV = ST.cur && !ST.cur.yt && v.videoWidth;
  A.draw();
  const out = document.createElement('canvas'); out.width = ST.cur ? cw * 2 : cw; out.height = ch; const g = out.getContext('2d');
  g.drawImage(A.canvas, 0, 0, cw, ch);
  if (hasV) g.drawImage(v, cw, 0, cw, ch);
  else if (ST.cur) { g.fillStyle = '#111'; g.fillRect(cw, 0, cw, ch); g.fillStyle = '#aaa'; g.font = '600 20px Inter, Arial'; g.fillText('YouTube no permite copiar sus cuadros: aquí van tus marcas', cw + 24, 40); }
  const svg = $('#annA'), data = new XMLSerializer().serializeToString(svg), img = new Image();
  img.onload = () => { g.drawImage(img, 0, 0, cw, ch); if (ST.cur) g.drawImage(img, cw, 0, cw, ch); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, ch - 34, out.width, 34); g.fillStyle = '#fff'; g.font = '600 16px Inter, Arial'; g.fillText(`${sceneById(ST.scene).name} · escena ${fmt(A.D.t, 2)} s · video ${ST.cur ? fmt(SRC.time(), 2) + ' s' : '—'}`, 14, ch - 11); out.toBlob(b => download(b, 'comparacion.png')); };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data.replace('<svg', `<svg width="${cw}" height="${ch}" preserveAspectRatio="none"`));
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
let toastT = 0;
function toast(t) { const el = $('#stoast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 3200); }

// ---------- disposición: cajas con la proporción del video ----------
function layout() {
  const st = $('#stage').getBoundingClientRect(), ar = aspect(), gap = 10, cmp = ST.layout === 'compare';
  const fit = (W, H) => { let w = W, h = w / ar; if (h > H) { h = H; w = h * ar; } return [w, h]; };
  const [wH, hH] = fit((st.width - gap) / 2, st.height), [wV, hV] = fit(st.width, (st.height - gap) / 2);
  const vert = cmp && wV * hV > wH * hH, [w, h] = !cmp ? fit(st.width, st.height) : vert ? [wV, hV] : [wH, hH];
  const x0 = (st.width - (vert || !cmp ? w : w * 2 + gap)) / 2, y0 = (st.height - (vert ? h * 2 + gap : h)) / 2;
  const bA = $('#boxA'), bB = $('#boxB');
  Object.assign(bA.style, { left: x0 + 'px', top: y0 + 'px', width: w + 'px', height: h + 'px' });
  Object.assign(bB.style, { left: (cmp && !vert ? x0 + w + gap : x0) + 'px', top: (vert ? y0 + h + gap : y0) + 'px', width: w + 'px', height: h + 'px' });
  const vw = $('#vwrap'); if (vw.parentNode !== (cmp ? bB : bA)) (cmp ? bB : bA).appendChild(vw);
  vw.style.opacity = cmp ? 1 : ST.alpha; vw.style.mixBlendMode = cmp ? 'normal' : ST.blend;
  bB.style.display = cmp ? '' : 'none'; $('#annA').style.display = cmp ? '' : 'none';
  document.body.classList.toggle('overlay', !cmp);
  A.resize(); drawAnn();
}

// ---------- reloj y línea de tiempo ----------
let dragTL = false;
function updateClock() {
  const has = ST.cur && SRC.duration(), r = $('#tlRange');
  if (!dragTL) { r.max = has ? SRC.duration() : sceneEnd(); r.value = has ? SRC.time() : A.D.t; }
  const s = ST.scenes.find(x => A.D.t >= x.win[0] && A.D.t <= x.win[1] && x.id !== 'postura') || ST.scenes.find(x => A.D.t >= x.win[0] && A.D.t <= x.win[1]);
  $('#tlTxt').innerHTML = `${has ? `Video <b>${fmt(SRC.time(), 2)}</b> / ${fmt(SRC.duration(), 1)} s · ` : ''}Escena <b>${fmt(A.D.t, 2)} s</b>${s ? ` · <span style="color:${s.color}">${s.name}</span>` : ''}${ST.loop ? ' · ⟲' : ''}`;
}
function updateTicks() {
  const el = $('#tlTicks'), bands = $('#tlBands'); if (!el) return; el.innerHTML = ''; bands.innerHTML = '';
  const has = ST.cur && SRC.duration(), m = meta(), D = has ? SRC.duration() : sceneEnd();
  const pos = t => clamp(t / D * 100, 0, 100);
  const toTL = ts => has ? (m.vc == null ? null : sToV(ts)) : ts;
  for (const s of ST.scenes) {
    const a = toTL(s.win[0]), b = toTL(s.win[1]); if (a == null) continue; if (b < 0 || a > D) continue;
    const row = { postura: 0, patada: 0, balon: 1, barrera: 2, arquero: 3, celebracion: 0 }[s.id] || 0;
    bands.innerHTML += `<i class="${s.id === ST.scene ? 'on' : ''}" style="left:${pos(a)}%;width:${Math.max(.6, pos(b) - pos(a))}%;top:${row * 6}px;background:${s.color}" title="${s.name}"></i>`;
  }
  if (!has) return;
  if (m.vc != null) el.innerHTML += `<i class="kick" style="left:${pos(m.vc)}%" title="Patada"></i>`;
  for (const k of m.marks) el.innerHTML += `<i style="left:${pos(k.tv)}%;background:${tgColor(k.tg)}"></i>`;
}
function syncButtons() { $('#bPlay').textContent = ST.playing ? '❚❚' : '▶'; $('#bMark').classList.toggle('on', ST.markMode); document.body.classList.toggle('marking', ST.markMode); }
function tab(t) { document.querySelectorAll('#stabs button, #spanel section').forEach(x => x.classList.toggle('on', x.dataset.t === t)); }

// ---------- DOM ----------
function buildDom() {
  const html = `
  <div id="stage"><div id="boxA" class="box"><svg id="annA" class="ann" preserveAspectRatio="none"></svg></div><div id="boxB" class="box"><div id="vwrap"><video id="vid" playsinline muted preload="auto"></video><div id="ytwrap"><div id="ytbox"></div></div><div id="vEmpty"><b>Suelta aquí un video de referencia</b><span>MP4, WebM o MOV, o pega un enlace de YouTube en la pestaña Videos.<br>Los archivos se quedan en este navegador: no se suben a ningún lado.</span></div><svg id="annB" class="ann" preserveAspectRatio="none"></svg></div></div></div>
  <div id="tl">
    <div class="r1"><button id="bPlay" title="Reproducir (Espacio)">▶</button><button id="bPrev" title="Cuadro anterior (←)">◂</button><button id="bNext" title="Cuadro siguiente (→)">▸</button>
      <select id="sRate" title="Velocidad"><option value=".1">0,1×</option><option value=".25">0,25×</option><option value=".5" selected>0,5×</option><option value="1">1×</option></select>
      <span id="tlTxt"></span><span class="sp"></span>
      <button id="bKick" title="Marca este cuadro como el de la patada (M)">⚑ Patada aquí</button><button id="bMark" title="Pinchar en el video el blanco elegido (B)">◎ Marcar</button></div>
    <div class="r2"><div id="tlBands"></div><div id="tlTicks"></div><input id="tlRange" type="range" min="0" max="10" step="0.001" value="0"></div>
  </div>
  <aside id="spanel">
    <div class="brand"><b>ESTUDIO DE ESCENAS</b><span>Entrena la réplica con tus videos</span></div>
    <nav id="stabs"><button data-t="guia" class="on">Guía</button><button data-t="video">Videos</button><button data-t="scenes">Escenas</button><button data-t="cam">Cámara</button><button data-t="fit">Entrenar</button><button data-t="exp">Exportar</button></nav>
    <section data-t="guia" class="on">
      <ol class="steps">
        <li><b>Adjunta un video</b> o pega un enlace de YouTube (pestaña Videos).</li>
        <li><b>Sincroniza</b>: avanza cuadro a cuadro (← →) hasta el toque del balón y pulsa <kbd>⚑ Patada aquí</kbd>.</li>
        <li><b>Iguala la cámara</b>: «Superponer», baja la opacidad y mueve la cámara de estudio hasta que las líneas de la cancha coincidan.</li>
        <li><b>Elige una escena</b> detectada en la jugada: postura, carrera y patada, física del balón, barrera, arquero o celebración.</li>
        <li><b>Marca</b> en el video lo que pide esa escena (el balón, la cadera, la cabeza, un pie…) con <kbd>◎ Marcar</kbd>.</li>
        <li><b>Entrena</b>: el motor ajusta los parámetros de esa escena para que su modelo pase por tus marcas.</li>
      </ol>
      <p class="hint">Cada escena es un pequeño «entrenamiento» de un modelo: se buscan los parámetros que mejor explican lo observado. El error en píxeles entre tus marcas y lo simulado dice qué tan bien lo logra.</p>
      <p class="hint">Uso educativo. Los archivos se quedan en tu navegador; los videos de YouTube se ven con su reproductor oficial.</p>
    </section>
    <section data-t="video">
      <label class="drop" id="drop"><input id="fileV" type="file" accept="video/*" multiple hidden><b>+ Adjuntar videos</b><span>o suéltalos en cualquier parte</span></label>
      <div class="yt-in"><input id="ytUrl" type="url" placeholder="Pega un enlace de YouTube (también con ?t=…)"><button id="bYt">Agregar</button></div>
      <p class="warn" id="ytWarn" style="display:none">Abriste el estudio como archivo. YouTube solo reproduce si la página viene de un servidor: cierra y ábrelo con <b>abrir-estudio</b> (está junto al HTML).</p>
      <ul id="vlist" class="list"></ul>
      <h3>Vista</h3>
      <div class="btns" id="slay"><button data-k="compare" class="on">Lado a lado</button><button data-k="overlay">Superponer</button></div>
      <div id="ovOpts"><label class="s">Opacidad del video <output id="alphaV">50 %</output><input id="alpha" type="range" min="0" max="1" step=".01" value=".5"></label>
      <div class="sel">Mezcla <select id="blend"><option value="normal">Normal</option><option value="difference">Diferencia (alinear)</option><option value="screen">Trama</option></select></div></div>
      <div class="sel">Cuadros por segundo del video <select id="sfps"><option>24</option><option>25</option><option selected>30</option><option>50</option><option>60</option></select></div>
      <h3>Notas</h3>
      <textarea id="notes" rows="4" placeholder="Qué observas: carrera, pie de apoyo, curva, reacción del arquero…"></textarea>
    </section>
    <section data-t="scenes">
      <p class="hint" style="margin-top:0">Detectadas en la simulación de la jugada actual. Cambian si mueves el balón, la barrera o el arquero.</p>
      <ul id="scList" class="list scenes"></ul>
    </section>
    <section data-t="cam">
      <div class="btns" id="scam"><button data-k="studio" class="on">Estudio</button><button data-k="director">Director</button><button data-k="tv">TV</button><button data-k="detras">Detrás</button><button data-k="arco">Arco</button><button data-k="cenital">Cenital</button></div>
      <button id="bTake" class="wide">Copiar la cámara que se ve a la de estudio</button>
      <div id="camSliders">${CAM_SL.map(([id, , , lo, hi, st, lbl]) => `<label class="s">${lbl} <output id="${id}V"></output><input id="${id}" type="range" min="${lo}" max="${hi}" step="${st}"></label>`).join('')}
        <label class="s">Lente (campo de visión) <output id="cfovV"></output><input id="cfov" type="range" min="5" max="90" step=".1"></label>
        <p class="hint">Sobre la vista 3D: arrastra para orbitar, <kbd>Mayús</kbd>+arrastrar para desplazar, rueda para acercar y <kbd>Alt</kbd>+rueda para el zoom óptico.</p></div>
    </section>
    <section data-t="fit">
      <div class="sel">Escena <select id="scSel"></select></div>
      <p class="hint" id="scDesc" style="margin-top:0"></p>
      <div class="sel" id="actSelRow">Qué marcas <select id="actSel" style="display:none"></select></div>
      <div class="chips" id="tgChips"></div>
      <p id="syncTxt" class="pill"></p>
      <ul id="mlist" class="list marks"></ul>
      <p class="hint" id="fitNeed"></p>
      <button id="bFit" class="main wide" disabled>Entrenar la escena</button>
      <p class="hint" id="fitProg" style="display:none"></p>
      <div id="fitRes"></div>
      <p class="hint">Se usa Nelder–Mead (sin derivadas) desde cinco arranques distintos. En «Física del balón» se ajusta además un pequeño desfase de sincronía. Lo demás (posición del balón, cámara) no se toca: colócalo tú antes.</p>
    </section>
    <section data-t="exp">
      <div class="btns"><button id="bExp" class="wide">Descargar escena (JSON)</button><label class="btnlike wide"><input id="fileJ" type="file" accept=".json,application/json" hidden>Importar escena</label><button id="bCap" class="wide">Captura lado a lado (PNG)</button></div>
      <p class="hint">El JSON guarda la sincronía, las marcas, la cámara, los parámetros, lo entrenado en cada escena y tus notas. Un archivo local no va dentro (solo su nombre); un enlace de YouTube sí.</p>
    </section>
  </aside>
  <div id="stoast"></div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  ST.vid = $('#vid'); $('#boxA').prepend(A.canvas);
}
function bind() {
  const v = ST.vid;
  v.addEventListener('loadedmetadata', () => { layout(); updateTicks(); updateClock(); kick(); });
  for (const ev of ['seeked', 'timeupdate', 'loadeddata']) v.addEventListener(ev, () => kick(2));
  $('#bPlay').onclick = () => play(!ST.playing); $('#bPrev').onclick = () => stepFrame(-1); $('#bNext').onclick = () => stepFrame(1);
  $('#sRate').onchange = e => { ST.rate = +e.target.value; if (ST.playing) SRC.play(); };
  $('#bKick').onclick = () => { if (!ST.cur) return toast('Primero adjunta un video'); meta().vc = +SRC.time().toFixed(3); refresh(); saveMeta(); toast('Patada sincronizada en ' + fmt(meta().vc, 2) + ' s'); kick(); };
  $('#bMark').onclick = () => { if (!ST.cur) return toast('Primero adjunta un video'); ST.markMode = !ST.markMode; syncButtons(); if (ST.markMode) toast('Marcando: ' + tgLabel(ST.target)); };
  const r = $('#tlRange');
  r.addEventListener('pointerdown', () => { dragTL = true; play(false); ST.loop = null; }); addEventListener('pointerup', () => { dragTL = false; });
  r.oninput = () => { const t = +r.value; if (ST.cur) SRC.setTime(t); else A.D.t = t; kick(); updateClock(); };
  $('#annB').addEventListener('pointerdown', e => { if (!ST.markMode) return; const b = e.currentTarget.getBoundingClientRect(); addMark((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); });
  document.querySelectorAll('#stabs button').forEach(b => b.onclick = () => tab(b.dataset.t));
  $('#fileV').onchange = e => { for (const f of e.target.files) addVideo(f); e.target.value = ''; };
  const addYt = () => { const u = $('#ytUrl').value; if (!u.trim()) return; addYoutube(u); $('#ytUrl').value = ''; };
  $('#bYt').onclick = addYt; $('#ytUrl').onkeydown = e => { if (e.key === 'Enter') addYt(); };
  addEventListener('paste', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; const t = e.clipboardData && e.clipboardData.getData('text'); if (t && ytId(t)) { addYoutube(t); tab('video'); } });
  addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dragging'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
  addEventListener('drop', e => {
    e.preventDefault(); document.body.classList.remove('dragging');
    const txt = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text'); if (txt && ytId(txt)) return addYoutube(txt);
    for (const f of e.dataTransfer.files) { if (f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(f.name)) addVideo(f); else if (/\.json$/i.test(f.name)) importJSON(f); }
  });
  document.querySelectorAll('#slay button').forEach(b => b.onclick = () => { ST.layout = b.dataset.k; document.querySelectorAll('#slay button').forEach(x => x.classList.toggle('on', x === b)); layout(); kick(); });
  $('#alpha').oninput = e => { ST.alpha = +e.target.value; $('#alphaV').textContent = Math.round(ST.alpha * 100) + ' %'; layout(); };
  $('#blend').onchange = e => { ST.blend = e.target.value; layout(); };
  $('#sfps').onchange = e => { ST.fps = +e.target.value; };
  $('#notes').oninput = e => { meta().notes = e.target.value; saveMeta(); };
  document.querySelectorAll('#scam button').forEach(b => b.onclick = () => setCamSrc(b.dataset.k));
  $('#bTake').onclick = takeCurrentCamera;
  for (const [id, k, i] of CAM_SL) $('#' + id).oninput = e => { ST.cam[k][i] = +e.target.value; camToSliders(); };
  $('#cfov').oninput = e => { ST.cam.fov = +e.target.value; camToSliders(); };
  $('#scSel').onchange = e => selectScene(e.target.value);
  $('#actSel').onchange = e => { ST.target = e.target.value + ':' + (ST.target.split(':')[1] || 'Head'); renderTargets(); renderMarks(); drawAnn(); };
  $('#bFit').onclick = train;
  $('#bExp').onclick = exportJSON; $('#fileJ').onchange = e => { if (e.target.files[0]) importJSON(e.target.files[0]); e.target.value = ''; };
  $('#bCap').onclick = capture;
  bindCanvasDrag();
  ['pointerdown', 'pointermove', 'wheel', 'input', 'change', 'keydown'].forEach(ev => addEventListener(ev, () => kick(2), { passive: true, capture: true }));
  addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); e.stopImmediatePropagation(); play(!ST.playing); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepFrame(e.shiftKey ? -10 : -1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepFrame(e.shiftKey ? 10 : 1); }
    else if (e.key === 'm' || e.key === 'M') $('#bKick').click();
    else if (e.key === 'b' || e.key === 'B') $('#bMark').click();
    else if (e.key === 'Escape') { ST.loop = null; ST.markMode = false; syncButtons(); }
    else if (/^[kKrRpP]$/.test(e.key) || /^[1-7]$/.test(e.key)) e.stopImmediatePropagation();
  }, { capture: true });
  setCamSrc('studio'); camToSliders(); renderVideoList(); syncButtons(); updateClock();
}

// =====================================================================================================
// MODO SIMPLE: pegar el link → el estudio encuentra la patada solo y pone la réplica al lado, sincronizada.
// Detección: el video se reproduce una vez mientras se «escucha» y se «mira» la pestaña (permiso de Chrome para
// compartir esta pestaña). Se busca el rugido de la hinchada (gol) y, antes de él, el golpe seco del balón
// (subida brusca de energía) que coincide con el arranque del paneo de la cámara. Con archivos locales el audio
// se analiza completo sin reproducir. Si no hay permiso o la confianza es baja: botón grande «AHORA».
// =====================================================================================================
const SIMPLE = { on: true, scanning: false, stop: null };
const LAT = .08;   // retraso típico de la captura de pestaña (s)

/** Rasgos por muestra → momento de la patada. sm = { t0, dt, db, on, mot? } en una grilla uniforme. */
export function detectKick(sm, flightT) {
  const n = sm.db.length, dt = sm.dt; if (n < 40) return null;
  const W = s => Math.max(1, Math.round(s / dt));
  const avg = (a, i0, i1) => { i0 = Math.max(0, i0); i1 = Math.min(n, i1); if (i1 <= i0) return 0; let s = 0; for (let i = i0; i < i1; i++) s += a[i]; return s / (i1 - i0); };
  const L = sm.db.map((_, i) => avg(sm.db, i - W(.12), i + W(.12)));
  // rugido: la mayor subida sostenida del volumen (1,5 s después contra 2 s antes)
  let iR = -1, rBest = 3.5;
  for (let i = W(2); i < n - W(1); i++) { const r = avg(L, i, i + W(1.5)) - avg(L, i - W(2), i); if (r > rBest) { rBest = r; iR = i; } }
  // golpes: picos de subida brusca, normalizados (mediana y MAD)
  const on = sm.on, srt = [...on].sort((a, b) => a - b), med = srt[n >> 1], mad = [...on].map(x => Math.abs(x - med)).sort((a, b) => a - b)[n >> 1] * 1.4826 + 1e-6;
  const z = on.map(x => (x - med) / mad);
  const mot = sm.mot, cut = mot ? mot.map((m, i) => m > Math.max(.08, 5 * avg(mot, i - W(1), i + W(1)))) : null;
  const rise = i => mot ? avg(mot, i + 1, i + W(.7)) - avg(mot, i - W(.8), i) : 0;
  const exp = iR >= 0 ? iR * dt - flightT - .25 : null;
  let best = -1e9, bi = -1;
  for (let i = W(.3); i < n - W(.3); i++) {
    if (z[i] < 2.2) continue; let peak = true; for (let k = i - W(.08); k <= i + W(.08); k++) if (k !== i && z[k] > z[i]) { peak = false; break; } if (!peak) continue;
    if (cut) { let nearCut = false; for (let k = i - W(.15); k <= i + W(.15); k++) if (cut[k]) nearCut = true; if (nearCut) continue; }
    const t = i * dt; if (exp != null && (t < exp - 1.4 || t > iR * dt - .15)) continue;
    const sc = Math.min(z[i], 12) / 6 + rise(i) * 8 - (exp != null ? Math.abs(t - exp) * 1.6 : 0);
    if (sc > best) { best = sc; bi = i; }
  }
  if (bi < 0 && exp != null) return { t: sm.t0 + exp, conf: 'media', how: 'rugido' };
  if (bi < 0) return null;
  const conf = exp != null && best > .6 ? 'alta' : best > .9 ? 'media' : 'baja';
  return { t: sm.t0 + bi * dt, conf, how: exp != null ? 'golpe + rugido' : 'golpe' };
}
/** Convierte muestras irregulares {t, e, h, m} a la grilla uniforme que usa detectKick. */
function toGrid(S, dt = .02) {
  S = S.filter(s => isFinite(s.t)).sort((a, b) => a.t - b.t); if (S.length < 10) return null;
  const t0 = S[0].t, n = Math.floor((S[S.length - 1].t - t0) / dt), db = new Array(n), hp = new Array(n), mot = S[0].m != null ? new Array(n) : null;
  let j = 0;
  for (let i = 0; i < n; i++) { const t = t0 + i * dt; while (j < S.length - 2 && S[j + 1].t <= t) j++; const a = S[j], b = S[j + 1], k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0; db[i] = a.e + (b.e - a.e) * k; hp[i] = a.h + (b.h - a.h) * k; if (mot) mot[i] = a.m + (b.m - a.m) * k; }
  const on = hp.map((h, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 6); k < i - 1; k++) { s += hp[k]; c++; } return c ? Math.max(0, h - s / c) : 0; });
  return { t0, dt, db, on, mot };
}
const dB = x => 20 * Math.log10(x + 1e-5);

// ---------- archivos: audio completo sin reproducir ----------
async function analyzeFileAudio(file) {
  const ac = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 2, 44100);
  const buf = await ac.decodeAudioData(await file.arrayBuffer()).catch(() => null); if (!buf) return null;
  const x = buf.getChannelData(0), sr = buf.sampleRate, hop = Math.round(sr * .01), win = Math.round(sr * .02), S = [];
  for (let i = 0; i + win < x.length; i += hop) { let e = 0, h = 0; for (let k = i; k < i + win; k++) { e += x[k] * x[k]; const d = x[k] - (k ? x[k - 1] : 0); h += d * d; } S.push({ t: (i + win / 2) / sr, e: dB(Math.sqrt(e / win)), h: dB(Math.sqrt(h / win)) }); }
  return S;
}
// ---------- YouTube (o forzado): captura de esta pestaña mientras el video corre ----------
async function capturePermission() {
  if (window.__fakeCapture) return window.__fakeCapture();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return null;
  try { return await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude', systemAudio: 'include' }); }
  catch { return null; }
}
async function scanByCapture(stream, from, to, onProg) {
  const vt = stream.getVideoTracks()[0], at = stream.getAudioTracks()[0];
  const noCrop = !!window.__fakeCapture;
  try { if (!noCrop && vt && window.CropTarget && vt.cropTo) await vt.cropTo(await CropTarget.fromElement($('#vwrap'))); } catch { }
  const ac = new AudioContext(), an = at ? ac.createAnalyser() : null; let srcNode = null;
  if (an) { an.fftSize = 1024; srcNode = ac.createMediaStreamSource(new MediaStream([at])); srcNode.connect(an); }
  const vid = document.createElement('video'); vid.muted = true; vid.playsInline = true; vid.srcObject = new MediaStream(vt ? [vt] : []); try { await vid.play(); } catch { }
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 36; const g = cv.getContext('2d', { willReadFrequently: true });
  const buf = new Float32Array(1024), S = []; let prevPix = null, stop = false;
  SIMPLE.stop = () => { stop = true; };
  // autocalibración del retraso: se escucha y se mira 0,4 s con el video en pausa (silencio, imagen quieta) y luego
  // se le da play; lo que tarda en llegar el sonido y el cambio de imagen respecto al reloj del video es el retraso
  SRC.setTime(from); await new Promise(r => setTimeout(r, 500)); ST.rate = 1.5;
  let lastM = 0; const t0w = performance.now(); let started = false, lastT = -1, lastWall = t0w, est = from;
  await new Promise(res => {
    const step = () => {
      if (stop) return res();
      const now = performance.now();
      if (!started && now - t0w > 400) { started = true; SRC.play(); ST.playing = true; }
      const yt = SRC.time();
      if (yt !== lastT) { lastT = yt; lastWall = now; est = yt; } else if (started && SRC.playing()) est = lastT + (now - lastWall) / 1000 * ST.rate;
      let e = -100, h = -100, m = null;
      if (an) { an.getFloatTimeDomainData(buf); let s2 = 0, d = 0; for (let k = 0; k < buf.length; k++) { s2 += buf[k] * buf[k]; const q = buf[k] - (k ? buf[k - 1] : 0); d += q * q; } e = dB(Math.sqrt(s2 / buf.length)); h = dB(Math.sqrt(d / buf.length)); }
      if (vid.videoWidth) {
        let sx = 0, sy = 0, sw = vid.videoWidth, sh = vid.videoHeight;
        if (!noCrop && !(window.CropTarget && vt.cropTo)) { const r = $('#vwrap').getBoundingClientRect(), k = vid.videoWidth / innerWidth; sx = r.left * k; sy = r.top * k; sw = r.width * k; sh = r.height * k; }
        g.drawImage(vid, sx, sy, sw, sh, 0, 0, 64, 36); const px = g.getImageData(0, 0, 64, 36).data; let dsum = 0;
        if (prevPix) { for (let k = 0; k < px.length; k += 4) dsum += Math.abs(px[k + 1] - prevPix[k + 1]); m = dsum / (px.length / 4) / 255; } else m = 0; prevPix = px;
        if (m === 0) m = lastM; else lastM = m;
      }
      S.push({ w: now / 1000, est, e, h, m, on: started });
      onProg(clamp((est - from) / (to - from), 0, 1));
      if (started && (est >= to || (!SRC.playing() && est > from + 1 && SRC.duration() && est >= SRC.duration() - .3))) return res();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  // retrasos medidos
  const pre = S.filter(x => !x.on), first = S.find(x => x.est > from + .03);
  const floorE = pre.length ? pre.map(x => x.e).sort((a, b) => a - b)[pre.length >> 1] : -100;
  const aOn = first && S.find(x => x.w >= first.w - .25 && x.e > floorE + 12);
  const mOn = first && S.find(x => x.w >= first.w - .25 && x.m != null && x.m > .01);
  const latA = first && aOn ? clamp(aOn.w - first.w, 0, .8) : LAT, latV = first && mOn ? clamp(mOn.w - first.w, 0, .8) : LAT;
  const W = S.map(x => x.w), E = S.map(x => x.est);
  const estAt = w => { if (w <= W[0]) return E[0]; for (let k = 1; k < W.length; k++) if (W[k] >= w) { const u = (w - W[k - 1]) / (W[k] - W[k - 1] || 1); return E[k - 1] + (E[k] - E[k - 1]) * u; } return E[E.length - 1]; };
  const out = S.filter(x => x.est > from + .05).map(x => ({ t: estAt(x.w - latA), e: x.e, h: x.h, m: x.m, tm: estAt(x.w - latV) }));
  // la imagen va con su propio retraso: se reubica sobre la grilla del audio
  if (out.length && out[0].m != null) { const tm = out.map(o => o.tm), mm = out.map(o => o.m); for (const o of out) { let k = 1; while (k < tm.length - 1 && tm[k] < o.t) k++; o.m = mm[k]; } }
  window.__lastScan = { latA, latV, n: S.length };
  SRC.pause(); ST.playing = false; ST.rate = .5; stream.getTracks().forEach(t => t.stop()); try { ac.close(); } catch { }
  return out;
}

// ---------- flujo ----------
async function simpleGo(input) {
  const link = typeof input === 'string' ? input.trim() : null, file = typeof input === 'string' ? null : input;
  if (link && !ytId(link)) { toast('Ese link no es de YouTube'); return; }
  setSimpleStep('scan');
  // el permiso se pide ya, dentro del clic del usuario (Chrome lo exige)
  const wantCapture = !!link || window.__forceCapture;
  const permP = wantCapture ? capturePermission() : Promise.resolve(null);
  if (link) addYoutube(link); else addVideo(file);
  const v = ST.cur;
  ST.ytErr = null;
  await waitFor(() => ST.ytErr || (SRC.ready() && SRC.duration() > 0), 20000);
  if (ST.ytErr) { permP.then(st => st && st.getTracks().forEach(t => t.stop())); setSimpleStep('tap', 'YouTube: ' + (YT_ERR[ST.ytErr] || 'error ' + ST.ytErr) + '.'); return; }
  if (!SRC.ready()) { setSimpleStep('tap', location.protocol === 'file:' && link ? 'YouTube no carga desde un archivo: abre el estudio con «abrir-estudio».' : 'No se pudo cargar el video.'); return; }
  const flightT = PL.info ? PL.info.fl.t : 1.1;
  let res = null;
  if (file && !window.__forceCapture) { scanMsg('Escuchando el audio del video…', 0); const S = await analyzeFileAudio(file); const sm = S && toGrid(S, .01); res = sm && detectKick(sm, flightT); }
  else {
    const stream = await permP;
    if (!stream) { setSimpleStep('tap', 'Sin permiso para ver la pestaña. Dale play y toca AHORA cuando el jugador patee.'); return; }
    const from = v.start || 0, to = Math.min(SRC.duration(), from + 75);
    const S = await scanByCapture(stream, from, to, p => scanMsg('Buscando la patada… ' + Math.round(p * 100) + ' %', p));
    const sm = toGrid(S); res = sm && detectKick(sm, flightT);
  }
  if (ST.cur !== v) return;
  if (!res) { setSimpleStep('tap', 'No encontré la patada sola. Dale play y toca AHORA cuando el jugador patee.'); return; }
  applySync(res.t, res.conf);
}
function applySync(t, conf) {
  const m = meta(); m.vc = +t.toFixed(3); saveMeta(); refresh();
  ST.camSrc = 'director'; setCamSrc('director');
  ST.loop = [A.T.contact - 4, A.T.contact + 5]; ST.rate = 1; $('#sRate').value = '1'; $('#qRate').textContent = '1×';
  setSimpleStep('done', conf);
  seekScene(ST.loop[0]); setTimeout(() => play(true), 350);
}
function tapNow() { if (!ST.cur) return; applySync(Math.max(0, SRC.time() - .18), 'manual'); }
function nudge(d) { const m = meta(); if (m.vc == null) return; m.vc = +(m.vc + d).toFixed(3); saveMeta(); refresh(); kick(4); $('#qSync').textContent = syncLabel(); }
const waitFor = (f, ms) => new Promise(res => { const t0 = performance.now(); const k = () => (f() || performance.now() - t0 > ms) ? res() : setTimeout(k, 100); k(); });
const mmss = t => Math.floor(t / 60) + ':' + fmt(t % 60, 1).padStart(4, '0');
const syncLabel = () => meta().vc == null ? '' : 'Patada en ' + mmss(meta().vc);
function scanMsg(t, p) { $('#qScanTxt').textContent = t; $('#qScanBar').style.width = Math.round(p * 100) + '%'; }
function setSimpleStep(step, info) {
  document.body.dataset.step = step;
  if (step === 'scan') scanMsg('Cargando el video…', 0);
  if (step === 'tap') { $('#qTapTxt').textContent = info || 'Dale play y toca AHORA cuando el jugador patee.'; play(false); }
  if (step === 'done') { $('#qSync').textContent = syncLabel(); $('#qConf').textContent = info === 'manual' ? 'sincronizado a mano' : info === 'baja' ? 'confianza baja: ajusta con −/+ o toca AHORA' : 'encontrado solo · confianza ' + info; }
}
function setSimple(on) {
  SIMPLE.on = on; document.body.classList.toggle('simple', on); try { localStorage.setItem('estudio.simple', on ? '1' : '0'); } catch { }
  if (on && !ST.cur) setSimpleStep('start'); else if (on && meta().vc != null) setSimpleStep('done', 'guardada'); else if (on) setSimpleStep('tap');
  layout(); kick(4);
}
function simpleDom() {
  document.body.insertAdjacentHTML('beforeend', `
  <div id="qStart"><div class="card">
    <h1>Compara un video con la réplica</h1>
    <p>Pega el link de YouTube del tiro libre. El estudio busca solo el momento de la patada y pone la réplica 3D al lado, sincronizada.</p>
    <div class="row"><input id="qUrl" type="url" placeholder="https://www.youtube.com/watch?v=…" autofocus><button id="qGo" class="main">Sincronizar</button></div>
    <p class="small">Chrome te pedirá <b>compartir esta pestaña</b>: elige «Compartir». Así el estudio escucha y mira el video para encontrar la patada. No se graba ni se envía nada.</p>
    <p class="small"><label class="lnk"><input id="qFile" type="file" accept="video/*" hidden>o usa un archivo de video</label> · <a href="#" id="qAdv">modo avanzado</a></p>
  </div></div>
  <div id="qScan"><div><b id="qScanTxt">Buscando la patada…</b><i><span id="qScanBar"></span></i><button id="qStop">Ya la vi: tocar AHORA</button></div></div>
  <div id="qBar">
    <button id="qPlay" title="Reproducir (Espacio)">❚❚</button><button id="qRate" title="Velocidad">1×</button>
    <div class="tapbox"><span id="qTapTxt"></span><button id="qTap" class="main">⚡ AHORA</button></div>
    <div class="donebox"><b id="qSync"></b><small id="qConf"></small><button id="qMinus" title="La réplica va adelantada">−0,1 s</button><button id="qPlus" title="La réplica va atrasada">+0,1 s</button><button id="qRedo">Repetir la patada</button></div>
    <span class="sp"></span><button id="qNew">Otro video</button><button id="qAdv2">Modo avanzado</button>
  </div>`);
}
function simpleBind() {
  const go = () => { const u = $('#qUrl').value; if (!u.trim()) { $('#qUrl').focus(); return; } simpleGo(u); };
  $('#qGo').onclick = go; $('#qUrl').onkeydown = e => { if (e.key === 'Enter') go(); };
  $('#qFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) simpleGo(f); };
  $('#qAdv').onclick = e => { e.preventDefault(); setSimple(false); };
  $('#qAdv2').onclick = () => setSimple(false);
  $('#qStop').onclick = () => { if (SIMPLE.stop) SIMPLE.stop(); setSimpleStep('tap'); play(true); };
  $('#qTap').onclick = tapNow;
  $('#qPlay').onclick = () => play(!ST.playing);
  $('#qRate').onclick = () => { const r = ST.rate === 1 ? .5 : ST.rate === .5 ? .25 : 1; ST.rate = r; $('#sRate').value = String(r); $('#qRate').textContent = fmt(r, r === 1 ? 0 : 2).replace(/,?0+$/, '') + '×'; if (ST.playing) SRC.play(); };
  $('#qMinus').onclick = () => nudge(.1); $('#qPlus').onclick = () => nudge(-.1);
  $('#qRedo').onclick = () => { ST.loop = [A.T.contact - 4, A.T.contact + 5]; seekScene(ST.loop[0]); play(true); };
  $('#qNew').onclick = () => { play(false); setSimpleStep('start'); $('#qUrl').value = ''; $('#qUrl').focus(); };
  addEventListener('keydown', e => { if (!SIMPLE.on || /INPUT|TEXTAREA/.test(e.target.tagName)) return; if ((e.key === 'Enter' || e.key === 'a' || e.key === 'A') && document.body.dataset.step === 'tap') { e.preventDefault(); tapNow(); } }, { capture: true });
  const obs = new MutationObserver(() => { $('#qPlay').textContent = ST.playing ? '❚❚' : '▶'; }); obs.observe($('#bPlay'), { childList: true, characterData: true, subtree: true });
  let on = true; try { on = localStorage.getItem('estudio.simple') !== '0'; } catch { }
  setSimple(on);
}
