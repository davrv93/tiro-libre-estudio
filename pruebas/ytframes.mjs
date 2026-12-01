import { createRequire } from 'module';
import { execFileSync } from 'child_process';
const require = createRequire('/Users/david.roncal/Downloads/affectgeometry/package.json');
const { chromium } = require('playwright');
const JOBS = JSON.parse(process.argv[2]);
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell', args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
for (const j of JOBS) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto('http://127.0.0.1:47321/pruebas/ytview.html');
  await page.waitForFunction(() => window.YT && YT.Player, null, { timeout: 20000 });
  const ok = await page.evaluate(id => window.load(id), j.id);
  if (ok !== true) { console.log(j.name, ok); await page.close(); continue; }
  await page.evaluate(() => { P.playVideo(); }); await page.waitForTimeout(2500);
  const files = [];
  for (let t = j.from; t <= j.to + 1e-6; t += j.step) { await page.evaluate(t => window.seek(t), t); const f = `out/yt/${j.name}-${t.toFixed(2)}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 70 }); files.push(f); }
  const title = await page.evaluate(() => window.title());
  const cols = j.cols || 4, rows = Math.ceil(files.length / cols);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-pattern_type', 'none', ...files.flatMap(f => ['-i', f]), '-filter_complex', files.map((_, i) => `[${i}]scale=320:180[v${i}]`).join(';') + ';' + files.map((_, i) => `[v${i}]`).join('') + `xstack=inputs=${files.length}:layout=` + files.map((_, i) => `${(i % cols) * 320}_${Math.floor(i / cols) * 180}`).join('|') + (files.length < rows * cols ? `:fill=black` : ''), '-frames:v', '1', `out/yt/${j.name}-sheet.jpg`]);
  console.log(j.name, title, files.length);
  await page.close();
}
await browser.close();
