// Poses del futbolista. Frente = +z, arriba = +y. Ángulos en radianes.
// Piernas: lh/rh cadera, lk/rk rodilla, lab/rab abducción, lfy/rfy giro del pie (positivo = punta hacia fuera).
// Brazos: ls/rs hombro, le/re codo, lsa/rsa abducción. Cuerpo: hy altura de cadera, lean, headTilt, pitch (tumbarse), roll (de lado).
// Nota: la pierna "r" está en +x del modelo, que es el lado izquierdo del jugador; da igual para la lectura visual.

export const DEF = { twist: 0, chest: 0, lfp: 0, rfp: 0, hy: .93, pitch: 0, roll: 0, lean: .05, headTilt: 0, lh: 0, lk: .05, lab: .03, lfy: 0, rh: 0, rk: .05, rab: .03, rfy: 0, ls: .1, le: .3, lsa: .12, rs: .1, re: .3, rsa: .12 };

const sm = x => x * x * (3 - 2 * x);
// Ciclo de marcha/carrera: apoyo (cadera de +f a −b, la rodilla amortigua) y balanceo (la rodilla se dobla y sube).
// Pie: apoya de talón (punta arriba), se aplana y despega de punta (flexión plantar).
function legCycle(ph, g) {
  ph = ((ph % 1) + 1) % 1; let h, k, fp;
  if (ph < g.st) { const u = ph / g.st; h = g.f + (-g.b - g.f) * u; k = g.k0 + g.kl * Math.sin(Math.PI * u); fp = u < .15 ? .12 * (1 - u / .15) : u > .65 ? -.45 * (u - .65) / .35 : 0; }
  else { const u = (ph - g.st) / (1 - g.st); h = -g.b + (g.f + g.b) * sm(u); k = g.k0 + (g.peak - g.k0) * Math.sin(Math.PI * Math.pow(u, .65)); fp = -.45 * Math.max(0, 1 - u / .3); }
  return [h, k, fp];
}
// tw: giro de pelvis · bob: subida/bajada de cadera (negativa al caminar: más alto en el apoyo) · sw: balanceo lateral
const GAITS = {
  walk: { st: .62, f: .38, b: .32, k0: .08, kl: .12, peak: .8, lean: .04, arm: .35, el: .35, ab: .05, tw: .12, bob: -.018, sw: .02 },
  run: { st: .38, f: .78, b: .55, k0: .25, kl: .35, peak: 1.65, lean: .16, arm: .62, el: 1.45, ab: .04, tw: .17, bob: .035, sw: .028 },
  sprint: { st: .30, f: 1.15, b: .65, k0: .30, kl: .40, peak: 1.95, lean: .30, arm: .88, el: 1.7, ab: .03, tw: .2, bob: .04, sw: .022 },
};
function gaitPose(name, t) {
  const g = GAITS[name], [lh, lk, lfp] = legCycle(t, g), [rh, rk, rfp] = legCycle(t + .5, g), c = Math.cos(2 * Math.PI * t), twist = g.tw * c;
  return { lean: g.lean, headTilt: -g.lean * .75, lh, lk, rh, rk, lfp, rfp, lab: .03, rab: .03, twist, chest: -twist * .8,
    hy: .93 - g.bob * (.5 + .5 * Math.cos(4 * Math.PI * (t - g.st / 2))), roll: g.sw * Math.sin(2 * Math.PI * t),
    ls: .12 - g.arm * c, rs: .12 + g.arm * c, le: g.el + .15 * (1 - c), re: g.el + .15 * (1 + c), lsa: g.ab, rsa: g.ab };
}
// Pugna hombro con hombro: carrera inclinada hacia el rival, con el brazo de ese lado pegado
function jostle(f, side) {
  const p = gaitPose('run', f / 12); p.roll = side * -.2; p.lean = .22; p.twist *= .5; p.chest = side * -.12;
  if (side > 0) { p.rs = .25; p.re = 1.7; p.rsa = -.05; } else { p.ls = .25; p.le = 1.7; p.lsa = -.05; }
  return p;
}
// Proteger el balón: de espaldas al rival, cadera baja, brazos abiertos, pasos cortos
function shield(f) { const s = Math.sin(2 * Math.PI * f / 8); return { hy: .87, lean: -.08, headTilt: .25, lh: .32 + .14 * s, lk: .5, rh: .32 - .14 * s, rk: .5, lab: .1, rab: .1, ls: .2, rs: .2, le: .5, re: .5, lsa: 1.05, rsa: 1.05 }; }
// Empujar/sujetar desde atrás: pasos cortos con los brazos al frente
function pushing(f) { const s = Math.sin(2 * Math.PI * f / 8); return { hy: .9, lean: .24, headTilt: -.15, lh: .3 + .2 * s, lk: .45, rh: .3 - .2 * s, rk: .45, ls: 1.25, rs: 1.25, le: .35, re: .35, lsa: .2, rsa: .2 }; }
// Trastabillar tras un choque
const STAGGER = [
  { lean: -.25, roll: .12, headTilt: .3, lh: .5, lk: .4, rh: -.3, rk: .7, ls: 1.8, rs: .6, le: .4, re: .9, lsa: .9, rsa: .7 },
  { lean: .3, roll: -.08, headTilt: -.2, lh: -.3, lk: .8, rh: .45, rk: .5, ls: .5, rs: 1.9, le: .7, re: .4, lsa: .7, rsa: 1.0 },
];

// Disparo con el empeine: apoyo, armado, balanceo, contacto, acompañamiento, recuperación
const KICK = [
  { lean: .06, rh: -.45, rk: .9, lh: .12, lk: .35, ls: .5, rs: -.35, lsa: .65, rsa: .4, le: .5, re: .5 },
  { lean: .03, rh: -.9, rk: 1.65, lh: .05, lk: .42, ls: .7, rs: -.6, lsa: .9, rsa: .5, le: .5, re: .6 },
  { lean: 0, rh: .05, rk: 1.4, lh: -.05, lk: .35, ls: .8, rs: -.55, lsa: .9, rsa: .5, le: .5, re: .5 },
  { lean: -.06, rh: .8, rk: .22, lh: -.05, lk: .3, ls: .85, rs: -.45, lsa: .9, rsa: .5, le: .5, re: .5 },
  { lean: -.14, rh: 1.4, rk: .3, lh: -.05, lk: .38, ls: .95, rs: -.25, lsa: .85, rsa: .5, le: .5, re: .5 },
  { lean: -.04, rh: .6, rk: .75, lh: 0, lk: .25, ls: .5, rs: -.05, lsa: .5, rsa: .3, le: .4, re: .4 },
];
// Pase con el interior: armado corto, pie abierto, la pierna cruza por delante del cuerpo y acompaña hacia el compañero
const PASS = [
  { lean: .06, rh: -.38, rk: .72, rab: .2, rfy: .7, lh: .1, lk: .32, ls: .42, rs: -.28, lsa: .5, rsa: .32, le: .45, re: .45 },
  { lean: .04, rh: -.12, rk: .55, rab: .05, rfy: 1.05, lh: .06, lk: .36, ls: .5, rs: -.32, lsa: .55, rsa: .36, le: .45, re: .45 },
  { lean: .02, rh: .32, rk: .16, rab: -.2, rfy: 1.15, lh: 0, lk: .32, ls: .56, rs: -.34, lsa: .62, rsa: .4, le: .45, re: .45 },
  { lean: -.02, rh: .62, rk: .22, rab: -.27, rfy: 1.0, lh: -.02, lk: .3, ls: .5, rs: -.2, lsa: .55, rsa: .35, le: .4, re: .4 },
  { lean: .03, rh: .25, rk: .45, rab: -.06, rfy: .4, lh: 0, lk: .22, ls: .3, rs: 0, lsa: .3, rsa: .2, le: .35, re: .35 },
];
// Barrida: bajar la cadera, caer de lado, deslizar con la pierna estirada, final y levantarse de rodillas
const SLIDE = [
  { hy: .8, lean: -.1, rh: .62, rk: .42, lh: -.3, lk: 1.05, ls: .2, rs: .6, le: .8, re: .6, lsa: .5, rsa: .4 },
  { pitch: -.62, lean: .15, headTilt: .3, rh: .35, rk: .15, lh: .3, lk: 1.3, ls: -.2, le: .4, lsa: .6, rs: .6, re: .5, rsa: .7 },
  { pitch: -1.12, lean: .25, headTilt: .55, rh: .12, rk: .04, lh: .55, lk: 1.75, ls: -.35, le: .25, lsa: .55, rs: .55, re: .4, rsa: .75 },
  { pitch: -1.18, lean: .3, headTilt: .62, rh: .38, rk: .05, lh: .6, lk: 1.85, ls: -.45, le: .2, lsa: .6, rs: .72, re: .4, rsa: .8 },
  { hy: .52, lean: .35, headTilt: -.1, rh: 1.3, rk: 1.9, lh: -.2, lk: 1.7, ls: .3, rs: .5, le: .6, re: .6, lsa: .4, rsa: .4 },
];
const TACKLE = [
  { hy: .84, lean: .32, headTilt: -.2, rh: 1.05, rk: .15, lh: -.25, lk: .75, ls: .5, rs: -.2, le: .6, re: .5, lsa: .75, rsa: .6 },
  { hy: .8, lean: .4, headTilt: -.25, rh: 1.3, rk: .05, rfy: .5, lh: -.38, lk: .92, ls: .55, rs: -.1, le: .5, re: .5, lsa: .85, rsa: .7 },
];
const HEADER = [
  { hy: .85, lean: .1, lh: .5, lk: 1.0, rh: .5, rk: 1.0, ls: .8, rs: .8, le: 1.0, re: 1.0, lsa: .5, rsa: .5 },
  { lean: -.15, headTilt: -.25, lh: .2, lk: .6, rh: -.1, rk: .9, ls: 1.6, rs: 1.6, le: .9, re: .9, lsa: .7, rsa: .7 },
  { lean: .25, headTilt: .35, lh: .1, lk: .5, rh: -.2, rk: .8, ls: 1.2, rs: 1.2, le: .5, re: .5, lsa: .8, rsa: .8 },
];
const FALL = [
  { pitch: .55, lean: .2, rh: -.6, rk: .9, lh: .4, lk: .4, ls: 1.3, rs: 1.1, le: .4, re: .4, lsa: .5, rsa: .5 },
  { pitch: 1.45, lean: 0, headTilt: -.5, rh: -.1, rk: .4, lh: .05, lk: .2, ls: 2.2, rs: 2.0, le: .6, re: .5, lsa: .4, rsa: .4 },
];
const DIVE = s => ({ roll: 1.25 * s, pitch: .15, hy: .9, lean: 0, lh: .3, lk: .6, rh: -.2, rk: 1, ls: 2.9, rs: 2.9, lsa: .12, rsa: .12, le: .1, re: .1 });
const THROW = [
  { hy: .9, lean: -.28, headTilt: .35, ls: 3.3, rs: 3.3, le: 1.6, re: 1.6, lsa: .2, rsa: .2, lh: .35, lk: .15, rh: -.3, rk: .25, rfp: -.3 },
  { hy: .91, lean: .05, headTilt: .05, ls: 3.0, rs: 3.0, le: .9, re: .9, lsa: .16, rsa: .16, lh: .25, lk: .18, rh: -.15, rk: .2, rfp: -.35 },
  { hy: .92, lean: .22, headTilt: -.1, ls: 2.25, rs: 2.25, le: .1, re: .1, lsa: .14, rsa: .14, lh: .15, lk: .2, rh: -.1, rk: .15, rfp: -.4 },
  { hy: .92, lean: .3, headTilt: -.05, ls: 1.3, rs: 1.3, le: .2, re: .2, lsa: .14, rsa: .14, lh: .2, lk: .3, rh: .1, rk: .4 },
];
const CELEB = [
  // brazos en «V» hacia el cielo (abducción negativa abre; positiva los cruzaría sobre la cabeza)
  { ls: 2.55, rs: 2.55, le: .15, re: .15, lsa: -.55, rsa: -.55, lean: -.08, headTilt: .3 },
  { ls: 2.35, rs: 2.35, le: .4, re: .4, lsa: -.75, rsa: -.75, lean: -.05, headTilt: .35, rh: .4, rk: 1.0 },
];

// Paso lateral de defensa (contener): rodillas flexionadas, brazos abiertos, piernas que se abren y cierran
function shuffle(f) {
  const s = Math.sin(2 * Math.PI * f / 8), c = Math.cos(2 * Math.PI * f / 8);
  return { hy: .87, lean: .24, headTilt: -.18, lh: .38 + .08 * c, lk: .62, rh: .38 - .08 * c, rk: .62, lab: .06 + .2 * Math.max(0, s), rab: .06 + .2 * Math.max(0, -s), ls: .35, rs: .35, le: .7, re: .7, lsa: .55, rsa: .55 };
}
// Dominadas con el muslo: apoyo en una pierna, el otro muslo sube a la horizontal y baja; brazos abiertos para equilibrar
const JUGGLE = [0, .5, 1, .5].map(k => ({ hy: .9, lean: .05, headTilt: .3, lh: .08, lk: .18, rh: .9 + .7 * k, rk: 1.5 + .15 * k, rab: .1, ls: .7, rs: .7, le: .5, re: .5, lsa: .75, rsa: .75 }));
// Chilena: el cuerpo se tumba en el aire (pitch negativo), tijera de piernas y golpe por encima de la cabeza
const BICYCLE = [
  { pitch: -.45, hy: .95, lean: -.1, headTilt: .4, rh: .5, rk: .2, lh: 1.1, lk: .9, ls: 2.2, rs: 2.2, le: .4, re: .4, lsa: .4, rsa: .4 },
  { pitch: -.95, hy: 1.0, lean: -.05, headTilt: .5, rh: 1.3, rk: .3, lh: .4, lk: .6, ls: 2.6, rs: 2.6, le: .3, re: .3, lsa: .45, rsa: .45 },
  { pitch: -1.3, hy: 1.05, lean: 0, headTilt: .55, rh: 2.4, rk: .1, lh: -.2, lk: .3, ls: 2.9, rs: 2.9, le: .2, re: .2, lsa: .5, rsa: .5 },
  { pitch: -1.4, hy: 1.05, lean: 0, headTilt: .5, rh: 2.8, rk: .25, lh: -.4, lk: .2, ls: 3.0, rs: 3.0, le: .3, re: .3, lsa: .5, rsa: .5 },
  { pitch: -1.2, hy: 1.0, lean: .05, headTilt: .35, rh: 2.0, rk: .6, lh: -.3, lk: .4, ls: 2.6, rs: 2.6, le: .6, re: .6, lsa: .5, rsa: .5 },
];
export const POSE_FRAMES = { leap: 1, protest: 1, juggle: 4, bicycle: 5, pointing: 1, cardUp: 1, flagUp: 1, dejected: 1, jostleL: 12, jostleR: 12, shield: 8, pushing: 8, stagger: 2, shuffle: 8, idle: 1, gkReady: 1, walk: 12, run: 12, sprint: 12, kick: 6, pass: 5, slide: 5, tackle: 2, trap: 1, header: 3, fall: 2, diveL: 1, diveR: 1, throwIn: 4, gkHold: 1, celebrate: 2 };
export const POSES = {
  juggle: f => JUGGLE[f], bicycle: f => BICYCLE[f],
  pointing: () => ({ lean: .12, headTilt: -.1, rs: 1.45, re: .1, rsa: .1, ls: .3, le: .6, lsa: .3, lh: .2, lk: .15, rh: -.1, rk: .1 }),
  cardUp: () => ({ lean: .02, rs: 3.05, re: .1, rsa: .12, ls: .15, le: .35, lsa: .12, lk: .08, rk: .08 }),
  flagUp: () => ({ lean: .02, rs: 2.4, re: .05, rsa: .55, ls: .15, le: .3, lsa: .12, lk: .08, rk: .08 }),
  dejected: () => ({ lean: .16, headTilt: .5, ls: .75, rs: .75, le: 1.75, re: 1.75, lsa: .45, rsa: .45, lk: .08, rk: .1, lh: .05 }),
  shuffle: f => shuffle(f), jostleL: f => jostle(f, -1), jostleR: f => jostle(f, 1), shield: f => shield(f), pushing: f => pushing(f), stagger: f => STAGGER[f],
  idle: () => ({ le: .28, re: .32, lsa: .11, rsa: .13, lk: .1, rk: .06, lh: .04, lab: .06, rab: .05 }),
  gkReady: () => ({ hy: .86, lean: .3, headTilt: -.25, lh: .45, lk: .8, rh: .45, rk: .8, lab: .16, rab: .16, ls: .85, rs: .85, le: .7, re: .7, lsa: .38, rsa: .38 }),
  walk: f => gaitPose('walk', f / 12), run: f => gaitPose('run', f / 12), sprint: f => gaitPose('sprint', f / 12),
  kick: f => KICK[f], pass: f => PASS[f], slide: f => SLIDE[f], tackle: f => TACKLE[f], header: f => HEADER[f], fall: f => FALL[f],
  trap: () => ({ lean: .08, rh: .55, rk: .95, rfy: .3, lk: .2, ls: .5, rs: .35, lsa: .55, rsa: .45, le: .4, re: .4 }),
  diveL: () => DIVE(1), diveR: () => DIVE(-1), throwIn: f => THROW[f],
  // arquero con el balón: codos muy flexionados, guantes a ambos lados del balón delante del pecho
  gkHold: () => ({ lean: .08, ls: .7, rs: .7, le: 1.7, re: 1.7, lsa: .05, rsa: .05, lk: .12, rk: .12, headTilt: -.1 }),
  // salto a cabecear: brazos abiertos para equilibrar y ganar altura, piernas recogidas, mirada al balón
  leap: () => ({ hy: .95, lean: -.05, headTilt: .35, ls: 1.5, rs: .9, le: .7, re: .9, lsa: -.7, rsa: -.5, lh: .45, lk: 1.0, rh: .15, rk: .5 }),
  // protesta: brazos abiertos con las palmas hacia arriba
  protest: () => ({ lean: -.06, headTilt: .05, ls: .55, rs: .55, le: .7, re: .7, lsa: -.75, rsa: -.75, lh: .05, rk: .1 }),
  celebrate: f => CELEB[f],
};
