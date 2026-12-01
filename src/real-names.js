// Nombres de huesos aceptados: Mixamo ("mixamorig:LeftArm") y Biped de 3ds Max ("Bip01_L_UpperArm"), como en Football Lab.
import { BONE_INDEX } from './fl/humanoidMesh.js';
const BIPED = { 'Pelvis': 'Hips', 'Spine': 'Spine', 'Spine1': 'Spine1', 'Spine2': 'Spine2', 'Neck': 'Neck', 'Head': 'Head' };
for (const [s, pre] of [['L', 'Left'], ['R', 'Right']]) Object.assign(BIPED, { [s + ' Clavicle']: pre + 'Shoulder', [s + ' UpperArm']: pre + 'Arm', [s + ' Forearm']: pre + 'ForeArm', [s + ' Hand']: pre + 'Hand', [s + ' Thigh']: pre + 'UpLeg', [s + ' Calf']: pre + 'Leg', [s + ' Foot']: pre + 'Foot', [s + ' Toe0']: pre + 'ToeBase' });
export function canonName(n) {
  const m = /^Bip01[ _](.+)$/.exec(n); if (m) return BIPED[m[1].replace(/_/g, ' ')] || null;
  const s = n.replace(/^mixamorig[:_]?/i, ''); return BONE_INDEX[s] !== undefined ? s : null;
}
