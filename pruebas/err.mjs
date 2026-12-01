import { createRequire } from 'module';
const require = createRequire('/Users/david.roncal/Downloads/affectgeometry/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell', args: ['--use-angle=metal', '--use-gl=angle'] });
const page = await browser.newPage();
page.on('pageerror', e => console.log('ERR', e.message, (e.stack || '').split('\n').slice(0, 3).join(' | ')));
await page.goto('file:///Users/david.roncal/Downloads/tiro-libre-hackathon/TiroLibre.html'); await page.waitForTimeout(6000);
console.log(await page.evaluate(() => !!window.TL)); await browser.close();
