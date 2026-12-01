// Tiro Libre — réplica de una jugada de transmisión con motor web propio sobre Three.js.
// Ligero: sin mapas de sombra, sin posproceso, hinchada en carteles instanciados, materiales Lambert, resolución
// adaptable y tope de cuadros. Todo en un solo HTML.
import * as THREE from 'three';
import { S, P, clamp, mix, smooth, on, lcg } from './core.js';
import { makePitch, spray, updatePitch, setBladeQuality, setBladeLight } from './pitch.js';
import { setGlow, makeStands, makeBoards, updateBoards, makeGoals, setNet, setNetLight, makeCornerFlags, updateFlags, setStadiumNight, glowTex } from './stadium.js';
import { makeCrowd, updateCrowd, crowdU } from './crowd.js';
import { makeBallMesh, spinMesh, flight } from './ball.js';
import { people, updatePeople, makeShadows, updateShadows } from './players.js';
import { PRESETS, PLAY, T, DEFAULTS, setup, simTo, choreo, netAt, shotData, makeCast, setUpdateOne, kickerSlideEnd, keeperState } from './play.js';
import { initCamera, liveShots, replayShots, fixedCam, applyShot, cutNow, orbit, orbitShot, bindOrbit, focusDist, titleCam } from './camera.js';
import { makePost } from './post.js';
import { loadReal, attachReal } from './real.js';
import { initStudio } from './studio.js';
import { startAudio, updateAudio, whistle, setMuted } from './audio.js';

S.THREE = THREE;
const $ = s => document.querySelector(s);
const store = { get(k, d) { try { const v = localStorage.getItem('tl.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('tl.' + k, JSON.stringify(v)); } catch { } } };

// ---------- motor ----------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power', stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, .1, 900);
Object.assign(S, { renderer, scene, camera });
renderer.info.autoReset = false;
const post = makePost(renderer);
// entorno para reflejos (IBL): anillo de focos sobre gradas oscuras, pasto abajo. Se pinta en un canvas y se filtra una vez.
function envMap(night) {
  const [c, g] = [document.createElement('canvas'), null]; c.width = 512; c.height = 256; const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 256);
  if (night) { gr.addColorStop(0, '#04060b'); gr.addColorStop(.3, '#0b0f18'); gr.addColorStop(.42, '#2a2024'); gr.addColorStop(.5, '#3b2526'); gr.addColorStop(.5, '#28452a'); gr.addColorStop(1, '#16261a'); }
  else { gr.addColorStop(0, '#4d7bbd'); gr.addColorStop(.42, '#b7cde0'); gr.addColorStop(.46, '#7a6a66'); gr.addColorStop(.5, '#5b4a48'); gr.addColorStop(.5, '#4f7a3c'); gr.addColorStop(1, '#2d4a22'); }
  x.fillStyle = gr; x.fillRect(0, 0, 512, 256);
  if (night) { for (let i = 0; i < 64; i++) { const px = i * 8 + 2; x.fillStyle = '#fff6e6'; x.fillRect(px, 72, 5, 7); } x.fillStyle = 'rgba(255,240,215,.25)'; x.fillRect(0, 68, 512, 16); }
  else { const sg = x.createRadialGradient(150, 40, 0, 150, 40, 40); sg.addColorStop(0, '#ffffff'); sg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sg; x.fillRect(100, 0, 100, 90); }
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromEquirectangular(t); pm.dispose(); t.dispose(); return rt.texture;
}
const envs = {};
S.quality = store.get('quality', 'normal'); S.night = store.get('night', true);
const QUALITY = { ahorro: { scale: .62, fps: 30 }, normal: { scale: 1, fps: 60 }, alta: { scale: Math.min(2, devicePixelRatio || 1), fps: 60 } };
let autoScale = 1;
function resize() { const q = QUALITY[S.quality], W = window.STUDIO ? Math.max(2, canvas.clientWidth) : innerWidth, H = window.STUDIO ? Math.max(2, canvas.clientHeight) : innerHeight; renderer.setPixelRatio(q.scale * autoScale); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

// cielo
const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uNight: { value: 1 } },
  vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform float uNight;varying vec3 vP;
   float h3(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
   void main(){vec3 d=normalize(vP);float h=d.y;
    vec3 dayTop=vec3(.18,.38,.68),dayHor=vec3(.68,.78,.86),nTop=vec3(.008,.012,.03),nHor=vec3(.10,.10,.12);
    vec3 top=mix(dayTop,nTop,uNight),hor=mix(dayHor,nHor,uNight);
    vec3 c=mix(hor,top,pow(clamp(h,0.,1.),.5));
    c+=uNight*vec3(.16,.13,.09)*exp(-max(h,0.)*6.);
    vec3 q=floor(d*420.);float st=step(.9985,h3(q))*smoothstep(.1,.5,h)*uNight;c+=st*.8;
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
   }`,
}));
sky.renderOrder = -1; scene.add(sky);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshLambertMaterial({ color: '#1b1e22' })); ground.rotation.x = -Math.PI / 2; ground.position.y = -.08; scene.add(ground);

// luces: de noche cuatro focos desde las esquinas (modelado de estadio) + cielo; de día, sol
const hemi = new THREE.HemisphereLight('#8ea3c4', '#22301a', .6); scene.add(hemi);
const towers = [[-70, 55, -50], [-70, 55, 50], [70, 55, -50], [70, 55, 50]].map(p => { const l = new THREE.DirectionalLight('#fff3df', .9); l.position.set(...p); scene.add(l); return l; });
const sun = new THREE.DirectionalLight('#fff1d8', 2.6); sun.position.set(-30, 60, -45); scene.add(sun);
function setNight(on) {
  S.night = on; store.set('night', on);
  sky.material.uniforms.uNight.value = on ? 1 : 0;
  hemi.color.set(on ? '#8ea3c4' : '#d9ecff'); hemi.groundColor.set(on ? '#22301a' : '#56703a'); hemi.intensity = on ? .62 : 1.35;
  towers.forEach(l => l.intensity = on ? .95 : 0); sun.intensity = on ? 0 : 2.7;
  scene.fog = new THREE.FogExp2(on ? '#0b0f16' : '#a9c3d6', on ? .0021 : .0014);
  scene.environment = envs[on] ||= envMap(on); scene.environmentIntensity = on ? .55 : .5;
  renderer.toneMappingExposure = on ? 1.08 : 1;
  setStadiumNight(on); setBladeLight(...(on ? [.92, .95, 1] : [1.05, 1.05, 1])); crowdU.uLight.value.set(...(on ? [.95, .93, .9] : [1.05, 1.05, 1.05])); crowdU.uFlash.value = on ? 1 : 0; setNetLight(on ? .95 : 1);
  $('#bNight').textContent = on ? 'Noche' : 'Día';
}

// ---------- construir el mundo ----------
function build() {
  makePitch(); makeStands(); makeBoards(); makeGoals(); makeCornerFlags();
  const fans = makeCrowd(); makeShadows();
  return fans;
}
let ballMesh;

// ---------- estado del director ----------
const D = { mode: 'title', t: 0, rate: 1, paused: false, cam: store.get('cam', 'auto'), shots: null, replays: null, ri: 0, short: false, liveEnd: 0, score: [0, 0], lastShot: '', goalCounted: false };
const cfg = Object.assign({}, DEFAULTS, store.get('cfg', {}));

function startLive(full) {
  setup(cfg); const bici = cfg.play === 'bici'; D.mode = 'live'; D.short = !full; D.t = full ? (bici ? .2 : 2.6) : (bici ? T.contact - 2.2 : T.whistle - 1.2); D.rate = 1; D.shots = liveShots(); D.goalCounted = false;
  PLAY.track = []; S.silent = false; S.excite = 0; S.tension = 0; cutNow(); hideCard(); setTag('EN VIVO', true);
  caption(full ? (bici ? 'CONTRAGOLPE · #8 ENCARA' : `TIRO LIBRE · ${shotData().dist.toFixed(1).replace('.', ',')} m`) : '');
  simTo(D.t);
}
function startReplays() {
  D.replays = replayShots(); D.ri = 0; D.mode = 'replay'; enterReplay();
}
function enterReplay() {
  const r = D.replays[D.ri]; D.t = r.from; D.rate = r.rate; S.silent = true; cutNow(); setTag(r.name.toUpperCase(), false, true);
  wipe(); caption(''); buildTrail(r.trail); trailMesh && (trailMesh.visible = !!r.trail);
  if (r.data) showCard(); else hideCard();
}
function endReplays() {
  D.mode = 'after'; S.silent = true; D.t = PLAY.outcome ? PLAY.outcome.t + 7.2 : T.contact + 4; D.rate = 1; if (trailMesh) trailMesh.visible = false;
  setTag('EN VIVO', true); hideCard(); cutNow();
  const k = kickerSlideEnd(); Object.assign(orbit, { tx: k.x, ty: 1.1, tz: k.z, dist: 8.5, pitch: .16, yaw: Math.atan2(-k.z, -k.x) });
  caption('Cambia la posición, el efecto o el destino en el panel y vuelve a patear');
}

// ---------- HUD ----------
function setTag(text, live, replay) { const el = $('#tag'); el.querySelector('span').textContent = text; el.classList.toggle('live', !!live); el.classList.toggle('replay', !!replay); }
let capText = '';
function caption(t) { if (t === capText) return; capText = t; const el = $('#caption'); el.classList.remove('show'); if (t) { el.querySelector('b').textContent = t; void el.offsetWidth; el.classList.add('show'); } }
function wipe() { const w = $('#wipe'); w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); }
function fmt(v, d = 1) { return v.toFixed(d).replace('.', ','); }
function showCard() {
  const s = shotData(), oc = PLAY.outcome;
  $('#card').innerHTML = `<h4>${oc && oc.kind === 'goal' ? 'GOL · TIRO LIBRE DIRECTO' : 'TIRO LIBRE'}</h4>
   <div class="row"><span>Distancia</span><b>${fmt(s.dist)} m</b></div>
   <div class="row"><span>Velocidad de salida</span><b>${Math.round(s.kmh)} km/h</b></div>
   <div class="row"><span>Llegada al arco</span><b>${Math.round(s.vEnd)} km/h</b></div>
   <div class="row"><span>Efecto</span><b>${fmt(s.rps)} vueltas/s</b></div>
   <div class="row"><span>Curva lateral</span><b>${fmt(s.curve, 2)} m</b></div>
   <div class="row"><span>Altura en la barrera</span><b>${s.wallY != null ? fmt(s.wallY, 2) + ' m' : '—'}</b></div>
   <div class="row"><span>Tiempo de vuelo</span><b>${fmt(s.tFlight, 2)} s</b></div>`;
  $('#card').classList.add('show');
}
function hideCard() { $('#card').classList.remove('show'); }
function updateScore() { $('#sc0').textContent = D.score[0]; $('#sc1').textContent = D.score[1]; }

// ---------- estela de la trayectoria ----------
let trailMesh = null;
function buildTrail(on) {
  if (!on) return; if (trailMesh) { scene.remove(trailMesh); trailMesh.geometry.dispose(); }
  const pts = (PLAY.track || []).map(p => new THREE.Vector3(p[0], p[1], p[2])); if (pts.length < 4) return;
  const curve = new THREE.CatmullRomCurve3(pts), seg = Math.min(400, pts.length * 2);
  const g = new THREE.TubeGeometry(curve, seg, .035, 6, false); g.userData = { seg, times: PLAY.track.map(p => p[3]) };
  trailMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  trailMesh.renderOrder = 5; scene.add(trailMesh);
}
function updateTrail(t) {
  if (!trailMesh || !trailMesh.visible) return; const ud = trailMesh.geometry.userData, ts = ud.times;
  let k = 0; while (k < ts.length - 1 && ts[k] < t) k++; const frac = k / (ts.length - 1);
  trailMesh.geometry.setDrawRange(0, Math.floor(frac * ud.seg) * 6 * 6);
}

// ---------- eventos ----------
on('goal', () => { if (D.mode !== 'live' || D.goalCounted) return; D.goalCounted = true; S.excite = 1; D.score[0]++; updateScore(); setTimeout(() => caption(cfg.play === 'bici' ? '¡GOOOL! · #8 · BICICLETA Y DISPARO' : '¡GOOOL! · #8'), 300); });
on('save', () => { if (D.mode === 'live') { S.excite = .35; caption('¡ATAJADA DEL ARQUERO!'); } });
on('block', () => { if (D.mode === 'live') caption('Rebota en la barrera'); });
on('post', () => { if (D.mode === 'live') caption('¡Al palo!'); });

// ---------- bucle ----------
let last = performance.now(), acc = 0, fpsT = 0, fpsN = 0, fps = 0;
// con la laptop desenchufada se dibuja a 30 cuadros: la mitad de trabajo para CPU y GPU, misma calidad de imagen
S.onBattery = false;
try { navigator.getBattery && navigator.getBattery().then(b => { const f = () => { S.onBattery = !b.charging; }; f(); b.addEventListener('chargingchange', f); }).catch(() => { }); } catch { }
function fpsTarget() { return Math.min(QUALITY[S.quality].fps, S.onBattery ? 30 : 60); }
function frame(now) {
  requestAnimationFrame(frame); if (window.__hold) return;
  const minDt = 1000 / fpsTarget() - 1.5;
  if (now - last < minDt) return;
  if (window.STUDIO && S.studioWants && !S.studioWants()) { last = now; return; }
  let dt = Math.min(.1, (now - last) / 1000); last = now; S.time += dt;
  if (S.studioTick) S.studioTick(dt);
  fpsN++; fpsT += dt; if (fpsT > .5) { fps = fpsN / fpsT; fpsN = 0; fpsT = 0; adapt(); showPerf(); }
  step(dt); render(dt);
}
function step(dt) {
  if (D.mode === 'title' || D.mode === 'edit') { D.t = T.whistle - 1.4 + Math.sin(S.time * .3) * .01; }
  else if (!D.paused) D.t += dt * D.rate;
  const prev = D.prevT ?? D.t;
  simTo(D.t);
  if (D.mode === 'live') {
    if (prev < T.whistle && D.t >= T.whistle) { if (cfg.play !== 'bici') whistle(); caption(''); }
    if (prev < T.contact && D.t >= T.contact) caption('');
    S.tension = clamp((D.t - (T.whistle - 2.5)) / 3, 0, 1) * (D.t < T.contact + 1.5 ? 1 : clamp(1 - (D.t - T.contact - 1.5), 0, 1));
    // grabación de la trayectoria para la estela
    const b = PLAY.ball; if (b.free && (!PLAY.track.length || D.t - PLAY.track[PLAY.track.length - 1][3] > 1 / 60) && D.t < T.contact + 3) PLAY.track.push([b.x, b.y, b.z, D.t]);
    const oc = PLAY.outcome;
    if (oc && D.t > oc.t + (oc.kind === 'goal' ? 7.2 : 2.6)) { if (D.cam === 'auto') startReplays(); else { D.mode = 'after'; } }
  } else if (D.mode === 'replay') {
    const r = D.replays[D.ri]; if (D.t >= r.to) { D.ri++; if (D.ri < D.replays.length) enterReplay(); else endReplays(); }
  } else S.tension = Math.max(0, S.tension - dt);
  D.prevT = D.t;
  if (D.mode === 'live') { const sec = 57 * 60 + 48 + Math.floor(Math.max(0, D.t)); const txt = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); if (txt !== D.clk) { D.clk = txt; $('#clk').textContent = txt; } }
  S.excite = Math.max(0, S.excite - dt * (S.excite > .6 ? .04 : .09));
  { const bb = PLAY.ball; S.ballAir = D.mode === 'live' && bb.free && !PLAY.outcome && D.t < T.contact + 3 ? 1 : 0; }
  choreo(D.t); updatePeople();
  const b = PLAY.ball; ballMesh.position.set(b.x, b.y, b.z); spinMesh(ballMesh, b, dt * D.rate * (D.paused ? 0 : 1));
  const n = netAt(D.t); setNet(1, n.x, n.y, n.z, n.w);
  spray.ball.value.set(PLAY.info.B.x, PLAY.info.B.z);
  const W = PLAY.info.wall; if (W.length) { const f = PLAY.info.uc; spray.wa.value.set(W[0].x - f.x * .25 + (W[0].x - (W[W.length - 1].x)) * .25, W[0].z - f.z * .25 + (W[0].z - W[W.length - 1].z) * .25); spray.wb.value.set(W[W.length - 1].x - f.x * .25 - (W[0].x - W[W.length - 1].x) * .25, W[W.length - 1].z - f.z * .25 - (W[0].z - W[W.length - 1].z) * .25); }
  spray.on.value = PLAY.info.bici ? 0 : 1;
  updateTrail(D.t);
}
function currentShot(dt) {
  if (D.camOverride) { const o = D.camOverride(D.t, dt); if (o) return o; }
  if (D.cam === 'libre' || D.mode === 'after' && D.cam === 'auto') { orbit.on = true; if (D.mode === 'after' && !dragging) orbit.yaw += dt * .06; return [orbitShot(), 'orbit']; }
  orbit.on = false;
  if (D.mode === 'replay' && D.cam === 'auto') { const r = D.replays[D.ri]; return [r.cam(D.t), 'r' + D.ri]; }
  if (D.cam !== 'auto') return [fixedCam(D.cam, D.t), D.cam];
  if (D.mode === 'title') return [titleCam(S.time), 'title'];
  if (D.mode === 'edit') return [fixedCam('cenital', D.t), 'edit'];
  const sh = D.shots; let i = 0;
  if (D.short) i = sh.findIndex(s => s.follow);
  for (; i < sh.length; i++) { const u = typeof sh[i].until === 'function' ? sh[i].until() : sh[i].until; if (D.t < u) break; }
  i = Math.min(i, sh.length - 1);
  if (sh[i].name !== D.lastShot) { D.lastShot = sh[i].name; }
  return [sh[i].cam(D.t), 'l' + i];
}
let dragging = false;
function render(dt) {
  const [shot, key] = currentShot(dt); applyShot(shot, key, dt);
  const b = PLAY.ball, fx = mix(camera.position.x, b.x, .7), fz = mix(camera.position.z, b.z, .7);
  updatePitch(S.time, b.x * .6 + fx * .4, b.z * .6 + fz * .4, b);
  updateCrowd(S.time, camera); updateBoards(S.time, dt); updateFlags(S.time); updateShadows(b); updateAudio();
  draw();
}
function draw() {
  renderer.info.reset();
  if (S.quality === 'ahorro') { renderer.render(scene, camera); return; }
  const F = window.__focus ?? focusDist(), fov = camera.fov;
  const ap = Math.max(Math.min(1, Math.max(0, (40 - fov) / 25)) * Math.min(1.5, 14 / Math.max(F, 1)), Math.max(0, (4 - F) / 3)) * 2.2;
  post.render(scene, camera, { focus: F, aperture: ap, time: S.time });
}
// resolución adaptable: si no llega a los cuadros objetivo, baja la resolución (hasta la mitad); si sobra, la sube
let slow = 0, fast = 0;
function adapt() {
  const target = fpsTarget();
  if (fps < target * .75) { slow++; fast = 0; } else if (fps > target * .95) { fast++; slow = 0; } else { slow = fast = 0; }
  if (slow >= 2 && autoScale > .5) { autoScale = Math.max(.5, autoScale * .8); slow = 0; resize(); }
  else if (fast >= 8 && autoScale < 1) { autoScale = Math.min(1, autoScale / .85); fast = 0; resize(); }
}
function showPerf() {
  const i = renderer.info.render; $('#perf').textContent = `${Math.round(fps)} fps · ${(i.triangles / 1000).toFixed(0)} k triángulos · ${i.calls} llamadas · ${S.quality}${S.onBattery ? ' · batería 30 fps' : ''}${autoScale < 1 ? ' · res ' + Math.round(autoScale * 100) + '%' : ''}`;
}

// ---------- panel ----------
const camNames = { auto: 'Director', tv: 'TV', detras: 'Detrás', arco: 'Arco', cenital: 'Cenital', balon: 'Balón', libre: 'Libre' };
function buildPanel() {
  const cams = $('#cams'); cams.innerHTML = '';
  for (const [k, v] of Object.entries(camNames)) { const b = document.createElement('button'); b.textContent = v; b.dataset.cam = k; b.onclick = () => setCam(k); cams.appendChild(b); }
  setCam(D.cam);
  const bind = (id, key, fmtFn) => { const el = $('#' + id), out = $('#' + id + 'V'); el.value = cfg[key]; const upd = () => { cfg[key] = +el.value; out.textContent = fmtFn(+el.value); onCfg(); }; el.oninput = upd; out.textContent = fmtFn(cfg[key]); };
  bind('sSpeed', 'speed', v => v + ' km/h'); bind('sSpin', 'spin', v => fmt(v) + ' rps'); bind('sTop', 'top', v => fmt(v) + ' rps'); bind('sWall', 'wallN', v => v ? v + ' jugadores' : 'sin barrera');
  $('#sFoot').value = cfg.foot; $('#sFoot').onchange = e => { cfg.foot = e.target.value; onCfg(); };
  $('#sPlay').value = cfg.play || 'libre'; $('#sPlay').onchange = e => { Object.assign(cfg, PRESETS[e.target.value]); buildPanel(); onCfg(); };
  $('#sGk').value = cfg.keeper; $('#sGk').onchange = e => { cfg.keeper = e.target.value; onCfg(); };
  $('#bFull').onclick = () => { startAudio(); startLive(true); };
  $('#bShot').onclick = () => { startAudio(); startLive(false); };
  $('#bReplay').onclick = () => { if (PLAY.outcome) { startAudio(); startReplays(); } };
  $('#bPause').onclick = () => { D.paused = !D.paused; $('#bPause').textContent = D.paused ? 'Seguir' : 'Pausa'; };
  $('#bNight').onclick = () => setNight(!S.night);
  $('#bQual').onclick = () => { const order = ['ahorro', 'normal', 'alta']; S.quality = order[(order.indexOf(S.quality) + 1) % 3]; store.set('quality', S.quality); applyQuality(); };
  $('#bSound').onclick = () => { const m = $('#bSound').dataset.m !== '1'; $('#bSound').dataset.m = m ? '1' : '0'; setMuted(m); $('#bSound').textContent = m ? 'Sin sonido' : 'Sonido'; };
  $('#bReset').onclick = () => { Object.assign(cfg, DEFAULTS, PRESETS[cfg.play || 'libre']); buildPanel(); onCfg(); };
  $('#toggle').onclick = () => document.body.classList.toggle('nopanel');
  bindMap(); bindGoal(); drawMap(); drawGoal();
}
function setCam(k) { D.cam = k; store.set('cam', k); document.querySelectorAll('#cams button').forEach(b => b.classList.toggle('on', b.dataset.cam === k)); cutNow(); if (k === 'libre') { const I = PLAY.info; Object.assign(orbit, { tx: (I.B.x + P.hl) / 2, ty: 1, tz: I.B.z * .5, dist: 32, pitch: .35, yaw: Math.PI * .5 + .6 }); } }
function applyQuality() { setGlow(S.quality === 'ahorro' ? 1 : 1.9); resize(); setBladeQuality(S.quality); $('#bQual').textContent = 'Calidad: ' + S.quality; }

let cfgTimer = 0;
function onCfg() {
  store.set('cfg', cfg);
  clearTimeout(cfgTimer);
  setup(cfg); if (D.mode === 'studio') { S.studioChanged && S.studioChanged(); }
  else if (D.mode !== 'live' && D.mode !== 'replay') { D.mode = D.mode === 'title' ? 'title' : 'edit'; }
  else { D.mode = 'edit'; S.silent = true; }
  drawMap(); drawGoal();
  cfgTimer = setTimeout(predict, 60);
}
function predict() {
  // simulación muda de la jugada completa para anticipar el resultado
  const keep = S.silent; S.silent = true; simTo(T.contact + 3.5); const oc = PLAY.outcome; S.silent = keep; simTo(0);
  const s = shotData(), txt = { goal: '⚽ Gol', save: '🧤 Ataja el arquero', wall: '🧱 Pega en la barrera', post: '🥅 Al palo', out: '↗ Afuera' }[oc ? oc.kind : 'out'] || '↗ Afuera';
  $('#pred').innerHTML = `<b>${txt}</b><span>Barrera a ${s.wallY != null ? fmt(s.wallY, 2) + ' m' : '—'} · curva ${fmt(s.curve, 1)} m · vuelo ${fmt(s.tFlight, 2)} s</span>`;
}

// mapa del medio campo (vista desde atrás del pateador: el arco arriba)
const MAP = { x0: -34, x1: 34, y0: -56, y1: -10 };
function mapToWorld(e, svg) { const r = svg.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height; const sx = MAP.x0 + u * (MAP.x1 - MAP.x0), sy = MAP.y0 + v * (MAP.y1 - MAP.y0); return { x: -sy, z: sx }; }
function bindMap() {
  const svg = $('#map'); let down = false;
  const set = e => { let { x, z } = mapToWorld(e, svg); z = clamp(z, -30, 30); x = clamp(x, 14, 51); if (x > 35.5 && Math.abs(z) < 20.7) { if (36 - x > Math.abs(z) - 20.16) x = 35.5; else z = Math.sign(z || 1) * 20.7; } const dx = P.hl - x, d = Math.hypot(dx, z); if (d < 16.5) return; cfg.dist = +d.toFixed(1); cfg.side = +z.toFixed(1); onCfg(); };
  svg.onpointerdown = e => { down = true; svg.setPointerCapture(e.pointerId); set(e); }; svg.onpointermove = e => { if (down) set(e); }; svg.onpointerup = () => down = false;
}
function drawMap() {
  const I = PLAY.info; if (!I) return; const svg = $('#map'), X = z => z, Y = x => -x;
  const W = I.wall.map(w => `<circle cx="${X(w.z)}" cy="${Y(w.x)}" r=".55" fill="#f3f3f1"/>`).join('');
  svg.innerHTML = `<rect x="-34" y="-56" width="68" height="46" fill="#2e5a2c"/>
   ${[...Array(9)].map((_, i) => `<rect x="-34" y="${-52.5 + i * 5.25}" width="68" height="2.62" fill="#336330"/>`).join('')}
   <g fill="none" stroke="#e9f2e6" stroke-width=".25"><rect x="-34" y="-52.5" width="68" height="60"/><rect x="-20.16" y="-52.5" width="40.32" height="16.5"/><rect x="-9.16" y="-52.5" width="18.32" height="5.5"/><path d="M -7.3 -36 A 9.15 9.15 0 0 0 7.3 -36"/><circle cx="0" cy="0" r="9.15"/></g>
   <rect x="-3.66" y="-54.5" width="7.32" height="2" fill="none" stroke="#fff" stroke-width=".35"/>
   <line x1="${X(I.B.z)}" y1="${Y(I.B.x)}" x2="${X(I.fl.z)}" y2="${Y(P.hl)}" stroke="#ffd23f" stroke-width=".3" stroke-dasharray="1 .8"/>
   ${W}<circle cx="${X(I.gk.z)}" cy="${Y(I.gk.x)}" r=".7" fill="#ffd400"/>
   <circle cx="${X(I.B.z)}" cy="${Y(I.B.x)}" r="1.1" fill="#fff" stroke="#c8102e" stroke-width=".4"/>
   <text x="${X(I.B.z) + 1.8}" y="${Y(I.B.x) + .9}" font-size="2.6" fill="#fff" font-weight="700">${fmt(cfg.dist)} m</text>`;
}
// arco visto desde el pateador: clic = destino
const GW = { x0: -4.3, x1: 4.3, y0: -2.9, y1: .15 };
function bindGoal() {
  const svg = $('#goal'); let down = false;
  const set = e => { const r = svg.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height; cfg.tz = +clamp(GW.x0 + u * (GW.x1 - GW.x0), -4.2, 4.2).toFixed(2); cfg.ty = +clamp(-(GW.y0 + v * (GW.y1 - GW.y0)), .15, 2.8).toFixed(2); onCfg(); };
  svg.onpointerdown = e => { down = true; svg.setPointerCapture(e.pointerId); set(e); }; svg.onpointermove = e => { if (down) set(e); }; svg.onpointerup = () => down = false;
}
function drawGoal() {
  const I = PLAY.info; if (!I) return;
  $('#goal').innerHTML = `<rect x="-4.3" y="-2.9" width="8.6" height="3.05" fill="#13301c"/>
   <g stroke="rgba(255,255,255,.18)" stroke-width=".02">${[...Array(30)].map((_, i) => `<line x1="${-3.66 + i * .25}" y1="-2.44" x2="${-3.66 + i * .25}" y2="0"/>`).join('')}${[...Array(10)].map((_, i) => `<line x1="-3.66" y1="${-2.44 + i * .25}" x2="3.66" y2="${-2.44 + i * .25}"/>`).join('')}</g>
   <path d="M -3.66 0 V -2.44 H 3.66 V 0" fill="none" stroke="#fff" stroke-width=".12"/>
   <rect x="${I.gk.z - .25}" y="-1.9" width=".5" height="1.9" rx=".2" fill="#ffd400" opacity=".8"/>
   <circle cx="${cfg.tz}" cy="${-cfg.ty}" r=".2" fill="none" stroke="#ffd23f" stroke-width=".07"/><circle cx="${cfg.tz}" cy="${-cfg.ty}" r=".05" fill="#ffd23f"/>`;
}

// ---------- teclado ----------
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); startAudio(); startLive(true); }
  else if (e.key === 'k' || e.key === 'K') { startAudio(); startLive(false); }
  else if (e.key === 'r' || e.key === 'R') { if (PLAY.outcome) startReplays(); }
  else if (e.key === 'p' || e.key === 'P') $('#bPause').click();
  else if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('nopanel');
  else if (e.key === 'f' || e.key === 'F') document.body.classList.toggle('perf');
  else if (e.key === 'n' || e.key === 'N') setNight(!S.night);
  else if (/^[1-7]$/.test(e.key)) setCam(Object.keys(camNames)[+e.key - 1]);
});

// ---------- arranque ----------
async function boot() {
  resize(); initCamera(); const fans = build(); ballMesh = makeBallMesh(); makeCast(); loadReal().then(ok => { if (ok) { const n = {}; for (const p of people) { n[p.kit] = (n[p.kit] || 0) + 1; attachReal(p, n[p.kit] - 1); } } });
  setUpdateOne(a => { const v = a.root.visible; a.root.visible = true; const keep = people.slice(); people.length = 0; people.push(a); updatePeople(); people.length = 0; people.push(...keep); a.root.visible = v; });
  setup(cfg); setNight(S.night); applyQuality(); buildPanel(); predict(); updateScore();
  bindOrbit(canvas); canvas.addEventListener('pointerdown', () => dragging = true); addEventListener('pointerup', () => dragging = false);
  choreo(D.t); updatePeople();
  $('#loading').remove();
  $('#start').onclick = () => { startAudio(); $('#start').classList.add('gone'); startLive(true); };
  if (window.STUDIO) { $('#start').remove(); D.mode = 'studio'; D.paused = true; D.t = T.whistle - 1; initStudio({ D, cfg, PLAY, S, T, camera, renderer, canvas, resize, onCfg, buildPanel, draw, simTo, setup, setCam }); }
  window.TL = { D, PLAY, S, cfg, draw, post, startLive, startReplays, setCam, step: (dt) => { step(dt); render(dt); }, renderer, camera, scene, setNight, fans, keeperState };
  requestAnimationFrame(frame);
}
boot();
