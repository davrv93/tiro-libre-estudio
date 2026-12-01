import { createRequire } from 'module';
const require = createRequire('/Users/david.roncal/Downloads/affectgeometry/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell', args: ['--use-angle=metal', '--use-gl=angle'] });
const page = await browser.newPage();
page.on('pageerror', e => console.log('ERR', e.message)); page.on('console', m => console.log('C', m.type(), m.text().slice(0, 200)));
await page.goto('http://127.0.0.1:8765/EstudioEscenas.html'); await page.waitForTimeout(8000);
console.log(await page.evaluate(() => ({ tl: !!window.TL, st: !!window.__studio, real: !!(window.TL && TL.PLAY.cast.kicker.real) })));
await browser.close();
