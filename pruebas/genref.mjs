// Video de referencia sintético: misma jugada (parámetros por defecto) vista con una cámara fija conocida.
import { open } from './lib.mjs';
import { writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
const T = await open(); const p = T.page;
await p.evaluate(() => { document.body.classList.add('nopanel'); for (const id of ['score', 'tag', 'perf', 'toggle', 'caption']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; } });
await T.live({}); 
const CAM = { p: [30, 7, 28], l: [45, 1, 3], fov: 40 }, FPS = 15, t0 = 9.6 - 1, N = 36;
const truth = [];
for (let i = 0; i < N; i++) {
  const t = t0 + i / FPS; await T.to(t);
  const b = await p.evaluate(() => { const b = TL.PLAY.ball; return [b.x, b.y, b.z]; });
  truth.push({ tv: i / FPS, b });
  await T.camShot(JSON.stringify(CAM), `out/ref/f${String(i).padStart(3, '0')}.png`);
}
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', 'out/ref/f%03d.png', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=1280:720', 'out/ref/referencia.mp4']);
const cfg = await p.evaluate(() => ({ ...TL.cfg }));
writeFileSync('out/ref/truth.json', JSON.stringify({ cam: CAM, fps: FPS, vc: 1.0, truth, cfg }));
console.log('ok', T.errs.join('\n')); await T.browser.close();
