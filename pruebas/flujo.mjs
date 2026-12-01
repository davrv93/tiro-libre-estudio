import { open } from './lib.mjs';
const T = await open(); const p = T.page;
await p.evaluate(() => { TL.startLive(true); TL.D.paused = true; });
const r = await p.evaluate(() => { const D = TL.D; D.paused = false; let real = 0, modes = []; let last = ''; while (D.mode !== 'after' && real < 120) { TL.step(1 / 60); real += 1 / 60; const m = D.mode + (D.mode === 'replay' ? D.ri : ''); if (m !== last) { modes.push(m + '@' + real.toFixed(1)); last = m; } } return modes.join(' '); });
console.log(r, T.errs.join('\n') || 'sin errores'); await T.browser.close();
