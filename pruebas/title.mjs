import { open, grid } from './lib.mjs';
const T = await open(); const p = T.page;
await p.evaluate(() => { document.querySelector('#start').classList.remove('gone'); TL.D.mode = 'title'; });
const f = [];
for (const s of [0, 20, 45]) { await p.evaluate(s => { TL.S.time = s; }, s); await p.waitForTimeout(400); await p.screenshot({ path: `out/title${s}.png` }); f.push(`out/title${s}.png`); }
grid(f, 'out/title-grid.png', 3);
console.log(T.errs.join('\n')); await T.browser.close();
