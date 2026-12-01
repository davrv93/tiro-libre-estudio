import { open, grid } from './lib.mjs';
const T = await open(); const p = T.page;
await T.live({}); await T.to(4.0);
const shots = [`{p:[-20, 75, 95], l:[10, 0, 0], fov:45}`, `{p:[-40, 32, 38], l:[30, 4, 0], fov:50}`, `{p:[30, 6, -25], l:[52.5, 8, 10], fov:60}`, `{p:[0, 2, 0], l:[0, 30, 60], fov:70}`];
const f = []; for (const [i, s] of shots.entries()) { await T.camShot(s, `out/air${i}.png`); f.push(`out/air${i}.png`); }
grid(f, 'out/air-grid.png', 2);
console.log(T.errs.join('\n')); await T.browser.close();
