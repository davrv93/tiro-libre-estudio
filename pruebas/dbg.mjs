import { open } from './lib.mjs';
const T = await open();
await T.page.evaluate(() => { Object.assign(TL.cfg, { speed: 99, spin: 9.5, top: 2.5, dist: 25.8, side: 5.2, tz: 2.95, ty: 2.12, wallN: 4, keeper: 'facil', foot: 'R' }); TL.startLive(false); TL.D.paused = true; });
const r = await T.page.evaluate(() => { const out = []; const D = TL.D; D.paused = false; while (D.t < 11) { TL.step(1 / 240); const b = TL.PLAY.ball; if (b.x > 51 && b.x < 53) { const k = TL.keeperState(D.t); out.push([D.t.toFixed(3), b.x.toFixed(2), b.y.toFixed(2), b.z.toFixed(2), k.z.toFixed(2), k.jump.toFixed(2), k.dive.toFixed(2), JSON.stringify(TL.PLAY.save||null)].join(' ')); } } return out.join('\n'); });
console.log(r.split('\n').length, await T.page.evaluate(() => JSON.stringify(TL.PLAY.outcome))); await T.browser.close();
