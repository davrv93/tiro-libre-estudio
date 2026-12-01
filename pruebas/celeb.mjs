import { open, grid } from './lib.mjs';
const T = await open(); const p = T.page; await T.live({});
const g = await p.evaluate(() => { TL.step(0); return 0; });
const f = [];
for (const dt of [2.6, 3.2, 3.6, 4.0, 4.6, 5.6]) {
  await T.adv(`TL.PLAY.outcome && TL.D.t >= TL.PLAY.outcome.t + ${dt}`);
  const file = `out/cel-${dt}.png`; await T.camShot(`(()=>{const k=TL.PLAY.cast.kicker;const th=k.theta;return {p:[k.x+Math.cos(th)*7+Math.sin(th)*2, 1.2, k.z+Math.sin(th)*7-Math.cos(th)*2], l:[k.x, .8, k.z], fov:34};})()`, file); f.push(file);
}
grid(f, 'out/cel-grid.png', 3); console.log(T.errs.join('\n')); await T.browser.close();
