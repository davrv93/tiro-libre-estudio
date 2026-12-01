import { open } from './lib.mjs';
const T = await open();
const cases = [{}, { keeper: 'normal' }, { keeper: 'facil' }, { wallN: 0, tz: 1.2, ty: 1.0, keeper: 'normal' }, { wallN: 0, tz: 3.2, ty: .4, keeper: 'normal' }, { side: -6, tz: -2.9, keeper: 'normal' }];
for (const c of cases) {
  await T.page.evaluate(c => { const D = { speed: 99, spin: 9.5, top: 2.5, dist: 25.8, side: 5.2, tz: 2.95, ty: 2.12, wallN: 4, keeper: 'replica', foot: 'R' }; Object.assign(TL.cfg, D, c); TL.startLive(false); TL.D.paused = true; }, c);
  await T.adv('TL.PLAY.outcome || TL.D.t > 14');
  console.log(JSON.stringify(c), '=>', await T.page.evaluate(() => { const o = TL.PLAY.outcome, f = TL.PLAY.info.fl; return (o ? o.kind : 'none') + ` wallY=${f.wallY?.toFixed(2)} cross=(${f.z.toFixed(2)},${f.y.toFixed(2)}) err=${TL.PLAY.sol.err.toFixed(3)}`; }));
}
console.log(T.errs.join('\n')); await T.browser.close();
