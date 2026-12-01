// Entrena las escenas de la bicicleta contra marcas sintéticas (la verdad = valores por defecto).
import { createRequire } from 'module';
const require = createRequire('/Users/david.roncal/Downloads/affectgeometry/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell', args: ['--use-angle=metal', '--use-gl=angle'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('file:///Users/david.roncal/Downloads/tiro-libre-hackathon/EstudioEscenas.html');
await page.waitForFunction(() => window.__studio && TL.PLAY.cast.kicker.real, null, { timeout: 60000 });
await page.evaluate(() => { localStorage.setItem('estudio.simple', '0'); });
await page.setInputFiles('#fileV', 'out/ref/referencia.webm'); await page.waitForFunction(() => document.querySelector('#vid').readyState >= 2);
await page.evaluate(() => { const s = document.querySelector('#sPlay'); s.value = 'bici'; s.dispatchEvent(new Event('change')); });
const PERT = { carrera: { dribL: 19, dribT: 4 }, bicicleta: { biciT: .55, biciW: .3, biciDip: .15 }, disparo: { pushD: 2.4 }, balon: { speed: 95, spin: 8, top: 3, tz: 2, ty: 1.6 } };
const out = await page.evaluate(async PERT => {
  const S = window.__studio, ST = S.ST, m = S.meta(), res = {}; m.vc = 1.0; ST.cam = { p: [22, 14, 30], l: [36, 0, -3], fov: 45 };
  const C = () => TL.PLAY.info && 0;
  for (const id of Object.keys(PERT)) {
    { const s = document.querySelector('#sPlay'); s.value = 'bici'; s.dispatchEvent(new Event('change')); } S.selectScene(id); const sc = S.sceneById(id); if (sc.id !== id) { res[id] = 'no detectada'; continue; }
    const truth = Object.fromEntries(sc.params.map(([k]) => [k, TL.cfg[k]])), c = S.projCam(), contact = window.TL.PLAY.info ? (await 0, TL.D && 0) : 0;
    const Tc = (() => { let x = 0; try { x = TL.PLAY.ball && TL.S && 0; } catch { } return x; })();
    const tgs = S.targetsOf(sc).filter(t => /Hips|RightFoot|ball/.test(t)); m.marks = [];
    const kick = window.__studio && TL.PLAY ? TL.PLAY.info : null; const tc = TL.D ? TL.D : null;
    const contactT = (() => { const T = TL.PLAY.T || null; return T ? T.contact : null; })();
    res[id + '_tc'] = contactT;
    for (let i = 0; i < 7; i++) { const ts = sc.win[0] + (sc.win[1] - sc.win[0]) * (i + .5) / 7; for (const tg of tgs) { const p = S.posAt(tg, ts); if (!p) continue; const q = S.project(c, p); m.marks.push({ tv: +(1.0 + ts - contactT).toFixed(4), u: q.u, v: q.v, tg }); } }
    Object.assign(TL.cfg, PERT[id]); TL.S.studioChanged();
    const t0 = performance.now(); await S.train(); const f = m.fits[id];
    res[id] = { ms: Math.round(performance.now() - t0), err: `${f.e0.toFixed(1)} -> ${f.eB.toFixed(2)} px`, truth, fit: Object.fromEntries(sc.params.map(([k]) => [k, +TL.cfg[k].toFixed(3)])) };
    m.vc = 1.0;
  }
  return res;
}, PERT);
for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(v));
console.log(errs.join('\n')); await browser.close();
