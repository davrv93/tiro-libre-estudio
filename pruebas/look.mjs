import { open, grid } from './lib.mjs';
const T = await open(); const p = T.page;
const tag = process.argv[2] || 'a';
await T.live({});
const out = [];
for (const t of [3.4, 5.0, 6.2, 7.1, 9.0, 10.3]) { await T.to(t); await p.waitForTimeout(60); const f = `out/look-${tag}-${t}.png`; await T.shot(f); out.push(f); }
await T.adv('TL.D.t > 13'); await p.waitForTimeout(200); await T.shot(`out/look-${tag}-celeb.png`); out.push(`out/look-${tag}-celeb.png`);
await T.camShot(`{p:[20, 30, 70], l:[50, 0, 0], fov:50}`, `out/look-${tag}-wide.png`); out.push(`out/look-${tag}-wide.png`);
await T.camShot(`{p:[44, 1.7, 6], l:[52.5, 1.2, 0], fov:40}`, `out/look-${tag}-goal.png`); out.push(`out/look-${tag}-goal.png`);
grid(out, `out/look-${tag}-grid.png`);
console.log(T.errs.join('\n')); await T.browser.close();
