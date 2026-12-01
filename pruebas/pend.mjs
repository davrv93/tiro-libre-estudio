import { open, grid } from './lib.mjs';
const T = await open(); const p = T.page; const f = [];
await T.live({}); await T.to(4.0);
await T.camShot(`{p:[30, 9, 22], l:[66, 6, -5], fov:46}`, 'out/pd-tifo.png'); f.push('out/pd-tifo.png');
await T.camShot(`{p:[-20, 6, -10], l:[-62, 4, -28], fov:50}`, 'out/pd-scarf.png'); f.push('out/pd-scarf.png');
const oc = await p.evaluate(() => { TL.step(0); return 0; });
await T.adv('TL.PLAY.outcome && TL.D.t >= TL.PLAY.outcome.t + .25');
await T.camShot(`{p:[49, 1.6, -6], l:[53.5, 1.3, 2.4], fov:40}`, 'out/pd-net.png'); f.push('out/pd-net.png');
await T.adv('TL.PLAY.outcome && TL.D.t >= TL.PLAY.outcome.t + 6.3');
await T.camShot(`(()=>{const k=TL.PLAY.cast.kicker;return {p:[k.x+3.2, 1.6, k.z-Math.sign(k.z)*3.2], l:[k.x, .7, k.z], fov:40};})()`, 'out/pd-pile.png'); f.push('out/pd-pile.png');
await T.live({ play: 'bici', dist: 21.5, side: -4.5, speed: 112, spin: 4.5, top: 1.5, tz: 2.75, ty: 1.05, wallN: 0, keeper: 'normal' });
for (const dt of [.45, .8]) { await T.adv(`TL.D.t >= TL.PLAY.T.contact + ${dt}`); const fn = `out/pd-gk${dt}.png`; await T.camShot(`{p:[44, 1.7, 6], l:[52.5, 1.1, 0], fov:42}`, fn); f.push(fn); }
grid(f, 'out/pd-grid.png', 3); console.log(T.errs.join('\n')); await T.browser.close();
