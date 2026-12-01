import { open } from './lib.mjs';
const T = await open(); const p = T.page;
await p.waitForFunction(() => window.TL.PLAY.cast.kicker.real, null, { timeout: 60000 });
await T.live({}); await T.to(9.6);
const r = await p.evaluate(() => {
  const k = TL.PLAY.cast.kicker, I = TL.PLAY.info, R = k.real, res = [];
  const by = n => R.bones[['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'].indexOf(n) >= 0 ? null : null];
  const names = ['Hips','Spine','Spine1','Spine2','Neck','Head','LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand','LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase','RightUpLeg','RightLeg','RightFoot','RightToeBase'];
  const v = new TL.camera.position.constructor();
  for (const mir of [false, true]) for (let f = 0; f < 18; f++) {
    const ct = f / 30; k.clip = { name: 'tiro2', t: ct, w: 1, mir, rootAt: ct }; k.realSmooth = 1;
    TL.S.__poseReal(k);
    const d = {}; for (const n of ['LeftToeBase', 'RightToeBase']) { R.bones[names.indexOf(n)].getWorldPosition(v); d[n] = Math.hypot(v.x - I.B.x, v.y - .11, v.z - I.B.z); }
    res.push([mir ? 'M' : '-', ct.toFixed(3), d.LeftToeBase.toFixed(2), d.RightToeBase.toFixed(2)]);
  }
  return { sign: I.sign, foot: TL.cfg.foot, res };
});
console.log(r.sign, r.foot); for (const x of r.res) console.log(x.join(' '));
await T.browser.close();
