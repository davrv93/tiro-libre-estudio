import { open, grid } from './lib.mjs';
const T = await open(); const p = T.page, files = [];
for (const c of ['tv', 'detras', 'arco', 'cenital', 'balon', 'libre']) {
  await p.evaluate(c => { TL.setCam(c); TL.startLive(false); TL.D.paused = true; }, c);
  await T.to(10.25); await T.shot(`out/cam-${c}.png`); files.push(`out/cam-${c}.png`);
}
grid(files, 'out/cams-grid.png');
await p.evaluate(() => { TL.setCam('auto'); document.querySelector('#bQual').click(); TL.D.paused = false; });
await p.waitForTimeout(2500);
console.log(await p.evaluate(() => document.querySelector('#perf').textContent));
await p.evaluate(() => { document.querySelector('#bQual').click(); document.querySelector('#bQual').click(); });
console.log(T.errs.join('\n') || 'sin errores'); await T.browser.close();
