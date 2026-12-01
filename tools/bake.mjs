// node tools/bake.mjs → src/assets-real.js (avatares Rocketbox + clips Mixamo listos para el juego)
import { createRequire } from 'module';
import { writeFileSync, readFileSync } from 'fs';
const FL = '/Users/david.roncal/Downloads/Coursera/Big Data, Cloud Computing, & CDN Emerging Technologies/01 Cloud Computing/01 Cloud Computing/FootballLab_App';
const esbuild = createRequire(FL + '/package.json')('esbuild');
const { chromium } = createRequire('/Users/david.roncal/Downloads/affectgeometry/package.json')('playwright');
const js = (await esbuild.build({ entryPoints: [new URL('./bake-page.js', import.meta.url).pathname], bundle: true, format: 'iife', write: false, nodePaths: [FL + '/node_modules'] })).outputFiles[0].text;
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
const page = await browser.newPage();
page.on('console', m => console.log('[page]', m.text())); page.on('pageerror', e => console.log('[err]', e.message));
await page.route('http://bake/**', r => {
  const u = decodeURIComponent(new URL(r.request().url()).pathname);
  if (u === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
  const f = u.startsWith('/rb/') ? FL + '/public/modelos/rocketbox/' + u.slice(4) : u.startsWith('/mx/') ? process.env.HOME + '/Downloads/mixamo/' + u.slice(4) : FL + '/public/anim/' + u.slice(6);
  try { r.fulfill({ body: readFileSync(f) }); } catch { r.fulfill({ status: 404, body: '' }); }
});
await page.goto('http://bake/'); await page.addScriptTag({ content: js });
const kit = (shirt, shorts, socks, extra = {}) => ({ shirt, shorts, socks, ...extra });
const opts = {
  models: ['Sports_Male_02', 'Sports_Male_03'],
  kits: {
    Sports_Male_02: { home: kit('#c8102e', '#f4f4f4', '#c8102e'), away: kit('#f3f3f1', '#f3f3f1', '#f3f3f1'), gk: kit('#ffd400', '#202020', '#ffd400', { gloves: '#f3f3f3', palms: '#1c1c1c' }) },
    Sports_Male_03: { home: kit('#c8102e', '#f4f4f4', '#c8102e'), away: kit('#f3f3f1', '#f3f3f1', '#f3f3f1'), ref: kit('#1a1a1a', '#111111', '#151515') },
  },
  clips: [
    ['quieto', 'quieto.fbx', { loop: true, inPlace: true }], ['quieto2', 'quieto2.fbx', { loop: true, inPlace: true }], ['espera', 'espera.fbx', { loop: true, inPlace: true }],
    ['trote', 'trote.fbx', { loop: true, inPlace: true }], ['carrera', 'carrera.fbx', { loop: true, inPlace: true }], ['sprint', 'sprint.fbx', { loop: true, inPlace: true }],
    ['penal', 'tiro.fbx', {}], ['tiro2', 'tiro2.fbx', {}],
    ['festejo', 'festejo.fbx', { inPlace: true }], ['festejo2', 'festejo2.fbx', { inPlace: true }], ['festejo3', 'festejo3.fbx', { inPlace: true }], ['lamento', 'lamento.fbx', { inPlace: true }],
    ['conduccion', 'mx:Dribble.fbx', { loop: true, inPlace: true }],
    ['arq_espera', 'arq_espera.fbx', { loop: true, inPlace: true }], ['arq_estirada', 'arq_estirada.fbx', {}], ['arq_estirada2', 'arq_estirada2.fbx', {}], ['arq_lateral', 'arq_lateral.fbx', { inPlace: true }],
  ],
};
const out = await page.evaluate(o => window.bake(o), opts);
console.log(out.log.join('\n'));
delete out.log;
const src = '// Generado por tools/bake.mjs: avatares Microsoft Rocketbox (licencia MIT) y clips Mixamo horneados. No editar.\nexport default ' + JSON.stringify(out) + ';\n';
writeFileSync(new URL('../src/assets-real.js', import.meta.url), src);
console.log('assets-real.js', (src.length / 1024 | 0) + ' KB');
await browser.close();
