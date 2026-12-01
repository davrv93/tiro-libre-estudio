import { createRequire } from 'module';
const require = createRequire('/Users/david.roncal/Downloads/affectgeometry/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell', args: ['--use-angle=metal', '--use-gl=angle'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', e => console.log('ERR', e.message));
await page.goto('file:///Users/david.roncal/Downloads/tiro-libre-hackathon/EstudioEscenas.html');
await page.waitForFunction(() => window.__studio, null, { timeout: 60000 });
await page.setInputFiles('#fileV', 'out/ref/referencia.webm');
await page.waitForFunction(() => document.querySelector('#vid').readyState >= 2);
await page.setInputFiles('#fileJ', 'out/ref/escena.json'); await page.waitForTimeout(300);
const r = await page.evaluate(() => {
  const { fitError, projCam, meta, FIT } = window.__studio, m = meta(), c = projCam();
  const x = vals => FIT.map(([k, lo, hi]) => (vals[k] - lo) / (hi - lo));
  const truth = { speed: 99, spin: 9.5, top: 2.5, tz: 2.95, ty: 2.12, dt: .04 };
  const out = { aspect: c.aspect, marks: m.marks.length, vc: m.vc };
  out.truth = fitError(x(truth), c, m, 720);
  out.truth0 = fitError(x({ ...truth, dt: 0 }), c, m, 720);
  out.bad = fitError(x({ speed: 84, spin: 5.5, top: .5, tz: 1.6, ty: 1.5, dt: 0 }), c, m, 720);
  // detalle por marca en la verdad
  const cfg = { ...TL.cfg, ...truth }; TL.PLAY && 0;
  return out;
});
console.log(JSON.stringify(r)); await browser.close();
