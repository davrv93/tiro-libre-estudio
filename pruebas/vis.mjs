import { open, grid } from './lib.mjs';
const T = await open(); const p = T.page;
await p.evaluate(() => document.body.classList.remove('nopanel'));
await p.evaluate(() => { TL.D.mode = 'title'; }); await T.shot('out/panel.png');
await p.evaluate(() => document.body.classList.add('nopanel'));
await T.live({ keeper: 'facil' });
for (const t of [10.45, 10.62, 10.72]) { await T.to(t); await T.camShot(`{p:[52.5-9, 1.6, -3], l:[52.5, 1.3, 1.5], fov:42}`, `out/sv${t}.png`); }
await T.live({ keeper: 'replica' });
await T.adv('TL.D.mode==="replay" && TL.D.ri===2 && TL.D.t>10.4'); await p.waitForTimeout(900); await T.shot('out/traj.png');
await T.adv('TL.D.mode==="after"'); await T.adv('TL.D.t > 21'); await p.waitForTimeout(900); await T.shot('out/after.png');
grid(['out/sv10.45.png', 'out/sv10.62.png', 'out/sv10.72.png', 'out/traj.png', 'out/after.png', 'out/panel.png'], 'out/vis-grid.png');
console.log(T.errs.join('\n')); await T.browser.close();
