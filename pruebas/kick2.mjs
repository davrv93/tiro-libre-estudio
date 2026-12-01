import { open, grid } from './lib.mjs';
const T = await open(); const p = T.page;
await p.waitForFunction(() => window.TL.PLAY.cast.kicker.real, null, { timeout: 60000 });
await T.live({}); await p.waitForTimeout(700);
const f = [];
for (const t of [9.2, 9.4, 9.5, 9.58, 9.62, 9.75]) { await T.to(t); const file = `out/k2-${t}.png`; await T.camShot(`{p:[I.B.x+1, 1.1, I.B.z-4.2], l:[I.B.x-.6, .7, I.B.z], fov:42}`, file); f.push(file); }
grid(f, 'out/k2-grid.png', 3);
console.log(T.errs.join('\n')); await T.browser.close();
