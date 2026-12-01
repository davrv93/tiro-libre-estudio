import { open } from './lib.mjs';
const T = await open(); const p = T.page;
await T.live({});
const r = await p.evaluate(() => {
  window.__hold = true; const D = TL.D; D.paused = false; const out = {};
  let a = performance.now(); for (let i = 0; i < 120; i++) TL.step(1 / 60); out.total = (performance.now() - a) / 120;
  // aislar: solo render
  const gl = TL.renderer.getContext(); a = performance.now(); for (let i = 0; i < 60; i++) { TL.renderer.render(TL.scene, TL.camera); } gl.finish(); out.render = (performance.now() - a) / 60;
  out.tris = TL.renderer.info.render.triangles; out.calls = TL.renderer.info.render.calls; out.dpr = devicePixelRatio; out.ua = navigator.userAgent.slice(0, 60);
  return out;
});
console.log(JSON.stringify(r)); await T.browser.close();
