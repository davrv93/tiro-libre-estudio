import { createRequire } from 'module';
const require = createRequire('/Users/david.roncal/Downloads/affectgeometry/package.json');
const { chromium } = require('playwright');
export async function open() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell', args: ['--use-angle=metal', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; page.on('pageerror', e => errs.push('PAGEERROR ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('file:///Users/david.roncal/Downloads/tiro-libre-hackathon/TiroLibre.html');
  await page.waitForFunction(() => window.TL, null, { timeout: 30000 });
  await page.waitForFunction(() => window.TL.PLAY.cast.kicker && window.TL.PLAY.cast.kicker.real, null, { timeout: 60000 }).catch(() => errs.push('sin jugadores realistas'));
  await page.evaluate(() => { document.querySelector('#start').classList.add('gone'); document.body.classList.add('nopanel'); });
  const live = (cfg = {}) => page.evaluate(c => { Object.assign(TL.cfg, c); TL.startLive(true); TL.D.paused = true; }, cfg);
  const adv = pred => page.evaluate(pred => { const D = TL.D; D.paused = false; let n = 0; while (!eval(pred) && n++ < 20000) TL.step(1 / 60); D.paused = true; TL.step(0); return { mode: D.mode, t: +D.t.toFixed(2), ri: D.ri }; }, pred);
  const to = t => adv(`TL.D.t >= ${t} - 1e-6`);
  const camShot = async (cam, file) => { await page.evaluate(cam => { window.__hold = true; const I = TL.PLAY.info, c = TL.camera, f = new Function('I', 'B', 'return ' + cam)(I, TL.PLAY.ball); c.position.set(...f.p); c.lookAt(...f.l); c.fov = f.fov; c.updateProjectionMatrix(); window.__focus = Math.hypot(f.p[0]-f.l[0], f.p[1]-f.l[1], f.p[2]-f.l[2]); TL.draw(); window.__focus = undefined; }, cam); await page.screenshot({ path: file }); await page.evaluate(() => window.__hold = false); };
  const shot = async file => { await page.waitForTimeout(80); await page.screenshot({ path: file }); await page.evaluate(() => window.__hold = false); };
  return { browser, page, errs, live, adv, to, camShot, shot };
}
export function grid(files, out, cols = 3) {
  const { execFileSync } = require('child_process');
  const ins = files.flatMap(f => ['-i', f]); const n = files.length, rows = Math.ceil(n / cols);
  let fc = files.map((_, i) => `[${i}]scale=640:360[v${i}]`).join(';') + ';';
  const rowLbl = [];
  for (let r = 0; r < rows; r++) { const ids = []; for (let c = 0; c < cols; c++) { const i = r * cols + c; ids.push(i < n ? `[v${i}]` : null); } const have = ids.filter(Boolean); fc += have.join('') + (have.length > 1 ? `hstack=${have.length}` : 'null') + `[r${r}];`; rowLbl.push(`[r${r}]`); }
  fc += rowLbl.join('') + (rows > 1 ? `vstack=${rows}` : 'null');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...ins, '-filter_complex', fc, out]);
}
