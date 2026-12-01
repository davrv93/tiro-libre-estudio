import { open } from './lib.mjs';
const T = await open(); const p = T.page;
await T.live({}); await T.to(9.0);
const r = await p.evaluate(() => {
  window.__hold = true; const gl = TL.renderer.getContext(), out = {};
  let a = performance.now(); for (let i = 0; i < 120; i++) TL.S.__step ? 0 : 0; 
  const ppl = TL.PLAY.cast; a = performance.now(); for (let i = 0; i < 200; i++) TL.step(0); out.stepRender = +((performance.now() - a) / 200).toFixed(2);
  TL.draw(); gl.finish(); a = performance.now(); for (let i = 0; i < 40; i++) { TL.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } out.draw = +((performance.now() - a) / 40).toFixed(2);
  out.calls = TL.renderer.info.render.calls; out.tris = TL.renderer.info.render.triangles; return out;
});
console.log(JSON.stringify(r), T.errs.join('\n')); await T.browser.close();
