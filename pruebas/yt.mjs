import { createRequire } from 'module';
const require = createRequire('/Users/david.roncal/Downloads/affectgeometry/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell', args: ['--use-angle=metal', '--use-gl=angle', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(process.argv[2]);
await page.waitForFunction(() => window.__studio && TL.PLAY.cast.kicker.real, null, { timeout: 60000 });
await page.click('#stabs button[data-t="video"]');
await page.fill('#ytUrl', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=30s'); await page.click('#bYt');
const ok = await page.waitForFunction(() => { const S = window.__studio; return S.SRC.ready() && S.SRC.duration() > 0; }, null, { timeout: 30000 }).then(() => true).catch(() => false);
const st = await page.evaluate(() => { const S = window.__studio; return { ready: S.SRC.ready(), dur: S.SRC.duration(), t: S.SRC.time(), name: S.ST.cur && S.ST.cur.name, toast: document.querySelector('#stoast').textContent, warn: getComputedStyle(document.querySelector('#ytWarn')).display }; });
console.log('ready', ok, JSON.stringify(st));
if (ok) {
  await page.evaluate(() => window.__studio.SRC.setTime(42)); await page.waitForTimeout(1500);
  console.log('after seek', await page.evaluate(() => window.__studio.SRC.time()));
  await page.click('#bKick'); await page.click('#stabs button[data-t="scenes"]'); await page.waitForTimeout(500);
  await page.screenshot({ path: 'out/st-yt.png' });
}
console.log(errs.join('\n')); await browser.close();
