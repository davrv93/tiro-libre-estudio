import { open } from './lib.mjs';
const T = await open(); const p = T.page;
await T.live({});
const out = {};
for (const t of [5.0, 10.3]) {
  await T.to(t);
  out[t] = await p.evaluate(() => {
    window.__hold = true; const gl = TL.renderer.getContext(), r = {};
    for (const q of ['ahorro', 'normal']) {
      TL.S.quality = q; TL.draw(); gl.finish();
      const a = performance.now(); for (let i = 0; i < 40; i++) { TL.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }
      r[q] = +((performance.now() - a) / 40).toFixed(2);
    }
    TL.S.quality = 'normal'; return r;
  });
}
console.log(JSON.stringify(out), T.errs.join('\n')); await T.browser.close();
