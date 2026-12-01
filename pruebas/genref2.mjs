// Video de prueba largo (12 s) con cortes de cámara del director, para la sincronía automática.
import { open } from './lib.mjs';
const T = await open(); const p = T.page;
await p.evaluate(() => { document.body.classList.add('nopanel'); for (const id of ['perf', 'toggle', 'caption']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; } });
await T.live({}); const FPS = 15;
for (let i = 0; i < 12 * FPS; i++) { await T.to(2.6 + i / FPS); await T.page.screenshot({ path: `out/ref2/f${String(i).padStart(3, '0')}.png` }); }
console.log('frames ok', T.errs.join('\n')); await T.browser.close();
