import { open, grid } from './lib.mjs';
const T = await open(); const p = T.page;
const B = { play: 'bici', dist: 21.5, side: -4.5, speed: 112, spin: 4.5, top: 1.5, tz: 2.75, ty: 1.05, wallN: 0, keeper: 'normal' };
await T.live(B);
const info = await p.evaluate(() => { const I = TL.PLAY.info; return { tD: I.tD, tP: I.tP, contact: TL.PLAY.T ? 0 : 0, D: I.D, B: I.B }; });
const f = [];
for (const t of [.6, 2.6, 4.3, 4.6, 4.9, 5.25, 5.6, 6.1, 9.5]) { await T.to(t); await p.waitForTimeout(60); const file = `out/bici-${t}.png`; await T.shot(file); f.push(file); }
grid(f, 'out/bici-grid.png', 3);
const oc = await p.evaluate(() => TL.PLAY.outcome); console.log('outcome', JSON.stringify(oc), JSON.stringify(info));
// primer plano lateral de las bicicletas
const g = [];
await T.live(B);
for (const t of [4.25, 4.36, 4.47, 4.58, 4.69, 4.8, 5.0, 5.3, 5.55]) { await T.to(t); const file = `out/bs-${t}.png`; await T.camShot(`(()=>{const I=TL.PLAY.info,d=I.dir;return {p:[I.D.x+d.x*2.5-d.z*4.5, .8, I.D.z+d.z*2.5+d.x*4.5], l:[I.D.x-d.x*.5, .6, I.D.z-d.z*.5], fov:38};})()`, file); g.push(file); }
grid(g, 'out/bs-grid.png', 3);
console.log(T.errs.join('\n')); await T.browser.close();
