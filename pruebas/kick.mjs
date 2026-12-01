import { open, grid } from './lib.mjs';
const T = await open(); await T.live({ keeper: process.argv[2] || 'replica' });
const side = `{p:[I.B.x+1.2, 1.0, I.B.z-5.5], l:[I.B.x-.3, .7, I.B.z], fov:30}`, files = [];
for (const t of [8.7, 9.2, 9.45, 9.6, 9.75]) { await T.to(t); const f = `out/k${t}.png`; await T.camShot(side, f); files.push(f); }
await T.to(10.6); await T.camShot(`{p:[52.5-14, 1.7, 0], l:[52.5, 1.4, I.gk.z+1], fov:30}`, 'out/gk.png'); files.push('out/gk.png');
grid(files, 'out/kick-grid.png');
console.log(await T.page.evaluate(() => JSON.stringify(TL.PLAY.outcome)), T.errs.join('\n')); await T.browser.close();
