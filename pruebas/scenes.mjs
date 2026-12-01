// Entrena cada escena contra marcas sintéticas generadas con los parámetros por defecto (la «verdad»).
import { createRequire } from 'module';
const require = createRequire('/Users/david.roncal/Downloads/affectgeometry/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell', args: ['--use-angle=metal', '--use-gl=angle'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('file:///Users/david.roncal/Downloads/tiro-libre-hackathon/EstudioEscenas.html');
await page.waitForFunction(() => window.__studio && TL.PLAY.cast.kicker.real, null, { timeout: 60000 });
await page.setInputFiles('#fileV', 'out/ref/referencia.webm');
await page.waitForFunction(() => document.querySelector('#vid').readyState >= 2);
const PERT = { postura: { stLean: .2, stCrouch: .1, stYaw: .8, stArms: .4 }, patada: { runL: 6.5, runAng: .9, runT: 2.1 }, barrera: { wJumpT: .2, wJumpH: .2, wJumpD: .8 }, arquero: { gkDelay: .9, gkStep: .9, gkStepT: .6 }, celebracion: { celSpeed: 5.5, celAng: .4, celScale: .8, slide: 1.5 } };
const out = await page.evaluate(async PERT => {
  const S = window.__studio, ST = S.ST, m = S.meta(), res = {};
  m.vc = 1.0; ST.cam = { p: [18, 38, 62], l: [36, 0, 4], fov: 50 };
  for (const id of Object.keys(PERT)) {
    S.selectScene(id); const sc = S.sceneById(id); if (sc.id !== id) { res[id] = 'no detectada'; continue; }
    const truth = Object.fromEntries(sc.params.map(([k]) => [k, TL.cfg[k]]));
    const c = S.projCam(), tgs = S.targetsOf(sc).filter(t => /Hips|Head/.test(t)).slice(0, id === 'postura' ? 6 : 1);
    const tgs2 = id === 'postura' ? S.targetsOf(sc) : tgs;
    m.marks = [];
    const times = id === 'postura' ? [sc.win[0] + 1, sc.win[1] - .5] : Array.from({ length: 7 }, (_, i) => sc.win[0] + (sc.win[1] - sc.win[0]) * (i + .5) / 7);
    for (const ts of times) for (const tg of tgs2) { const p = S.posAt(tg, ts); if (!p) continue; const q = S.project(c, p); m.marks.push({ tv: +(1.0 + ts - 9.6).toFixed(4), u: q.u, v: q.v, tg }); }
    Object.assign(TL.cfg, PERT[id]); TL.S.studioChanged && 0;
    const t0 = performance.now(); await S.train(); const ms = performance.now() - t0;
    const f = m.fits[id]; res[id] = { ms: Math.round(ms), err: `${f.e0.toFixed(1)} -> ${f.eB.toFixed(2)} px`, truth, fit: Object.fromEntries(sc.params.map(([k]) => [k, +TL.cfg[k].toFixed(3)])), marks: m.marks.length };
    Object.assign(TL.cfg, truth); m.vc = 1.0;
  }
  return res;
}, PERT);
for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(v));
console.log(errs.join('\n')); await browser.close();
