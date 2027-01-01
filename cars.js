/* Cars: real specs, the physics that uses them, and the sprite-stack artwork.
   "est" marks numbers that are game estimates rather than published specs. */
(function (root) {
'use strict';
const MPH = 0.44704, G = 9.81;

const CARS = {
  models: {
    name: 'Tesla Model S', year: 2015, trim: '85D', drive: 'Dual-motor electric, AWD',
    length: 4.978, width: 1.963, height: 1.435, wheelbase: 2.959,
    mass: 2188, hp: 376, /* published figures range 376-423 */ zeroSixty: 4.4, topMph: 155, turnDia: 11.3,
    cda: 0.56, grip: 0.90, /* est */ regen: 0.10, /* softened for play */ body: 0.9, /* est: how eagerly it turns in */ snow: .62, plow: 1,
    paints: ['#a01c22', '#e9ebec', '#17181b', '#23406e', '#565b61', '#b9bdc1'],
    blurb: 'Low, heavy and very quick. Slides wide on snow, and drifts the longest.'
  },
  crv: {
    name: 'Honda CR-V Hybrid', year: 2021, trim: 'AWD', drive: '2.0L hybrid, AWD',
    length: 4.625, width: 1.854, height: 1.689, wheelbase: 2.659,
    mass: 1689, hp: 212, zeroSixty: 7.5, topMph: 112, /* est */ turnDia: 11.4,
    cda: 0.86, /* est */ grip: 0.78, /* est */ regen: 0.05, /* est */ body: 0.7, /* est */ snow: .88, plow: .45, /* shrugs off snow and smashes */
    paints: ['#2c5a8c', '#eceeed', '#1b1c1f', '#7d1f2b', '#6b7075', '#4d5a4a'],
    blurb: 'Slower off the line, but it grips on snow and plows through anything.'
  }
};
const LAYER = 0.07, TEX = 64, PXM = 10;              // sprite slices: 7 cm thick, 10 chunky px per metre
const OWN = ['models', 'crv'];                       // the two cars in the garage
/* Everything else you can find on the street. These are generic vehicles, and every number is a game estimate. */
Object.assign(CARS, {
  hatch: { name: 'Hatchback', length: 3.95, width: 1.70, height: 1.50, wheelbase: 2.5, mass: 1130, hp: 125, zeroSixty: 9.2, topMph: 112, turnDia: 9.8, cda: .65, grip: .82, regen: .04, body: 1.05, snow: .64, plow: 1.15 },
  coupe: { name: 'Sports coupe', length: 4.5, width: 1.92, height: 1.25, wheelbase: 2.6, mass: 1540, hp: 290, zeroSixty: 4.5, topMph: 175, turnDia: 11.4, cda: .60, grip: .96, regen: .05, body: 1, snow: .46, plow: 1.4 },
  pickup: { name: 'Pickup truck', length: 5.9, width: 2.03, height: 1.96, wheelbase: 3.68, mass: 2300, hp: 360, zeroSixty: 6.6, topMph: 112, turnDia: 14, cda: 1.15, grip: .74, regen: .05, body: .6, snow: .86, plow: .32 },
  van: { name: 'Delivery van', length: 6, width: 2.05, height: 2.7, wheelbase: 3.7, mass: 2900, hp: 230, zeroSixty: 10.5, topMph: 92, turnDia: 14, cda: 1.6, grip: .66, regen: .04, body: .5, snow: .62, plow: .4 },
  bus: { name: 'Campus bus', length: 12.2, width: 2.55, height: 3.1, wheelbase: 6, mass: 12500, hp: 620, zeroSixty: 13.5, topMph: 70, turnDia: 19, cda: 5, grip: .64, regen: .04, body: .35, snow: .7, plow: .06 },
  plow: { name: 'Snowplow', length: 8.6, width: 2.5, height: 2.9, wheelbase: 4.6, mass: 11500, hp: 620, zeroSixty: 12, topMph: 72, turnDia: 16, cda: 4.5, grip: .70, regen: .04, body: .4, snow: 1, plow: .02 },
  sedan: { name: 'Sedan', length: 4.75, width: 1.82, height: 1.45, wheelbase: 2.8, mass: 1480, hp: 185, zeroSixty: 7.9, topMph: 125, turnDia: 11.2, cda: 0.62, grip: 0.82, regen: .04, body: 0.95, snow: 0.62, plow: 1 },
  minivan: { name: 'Minivan', length: 5.1, width: 1.99, height: 1.76, wheelbase: 3.05, mass: 2050, hp: 285, zeroSixty: 7.6, topMph: 112, turnDia: 12, cda: 0.95, grip: 0.72, regen: .04, body: 0.65, snow: 0.66, plow: 0.6 },
  taxi: { name: 'Taxi', length: 4.75, width: 1.82, height: 1.66, wheelbase: 2.8, mass: 1560, hp: 200, zeroSixty: 7.6, topMph: 120, turnDia: 11.2, cda: 0.68, grip: 0.84, regen: .04, body: 1, snow: 0.64, plow: 0.9 },
  convertible: { name: 'Convertible', length: 4.4, width: 1.88, height: 1.27, wheelbase: 2.55, mass: 1480, hp: 300, zeroSixty: 4.9, topMph: 160, turnDia: 11, cda: 0.62, grip: 0.97, regen: .04, body: 1.1, snow: 0.44, plow: 1.4 },
  police: { name: 'Police car', length: 4.95, width: 1.9, height: 1.62, wheelbase: 2.9, mass: 1900, hp: 370, zeroSixty: 5.2, topMph: 150, turnDia: 11.6, cda: 0.66, grip: 0.95, regen: .04, body: 1, snow: 0.8, plow: 0.6 },
  schoolbus: { name: 'School bus', length: 10.4, width: 2.5, height: 3, wheelbase: 6, mass: 10500, hp: 560, zeroSixty: 14, topMph: 68, turnDia: 18, cda: 4.6, grip: 0.64, regen: .04, body: 0.35, snow: 0.7, plow: 0.08 },
  ambulance: { name: 'Ambulance', length: 6.2, width: 2.2, height: 2.9, wheelbase: 3.9, mass: 4200, hp: 420, zeroSixty: 8.5, topMph: 105, turnDia: 14, cda: 2, grip: 0.76, regen: .04, body: 0.55, snow: 0.76, plow: 0.25 },
  icecream: { name: 'Ice cream truck', length: 6, width: 2.2, height: 3.75, wheelbase: 3.7, mass: 3600, hp: 260, zeroSixty: 12, topMph: 75, turnDia: 14, cda: 2.4, grip: 0.66, regen: .04, body: 0.5, snow: 0.6, plow: 0.35 },
  garbage: { name: 'Garbage truck', length: 8.4, width: 2.5, height: 3.2, wheelbase: 4.7, mass: 13500, hp: 720, zeroSixty: 13.5, topMph: 66, turnDia: 17, cda: 5, grip: 0.66, regen: .04, body: 0.35, snow: 0.8, plow: 0.03 },
  tractor: { name: 'Farm tractor', length: 4.2, width: 2.3, height: 2.8, wheelbase: 2.35, mass: 4200, hp: 300, zeroSixty: 13, topMph: 42, turnDia: 9, cda: 2, grip: 0.8, regen: .04, body: 0.6, snow: 1, plow: 0.05, pace: .5 },
  fire: { name: 'Fire engine', length: 9.6, width: 2.5, height: 3.3, wheelbase: 5.2, mass: 15500, hp: 1040, zeroSixty: 10.5, topMph: 80, turnDia: 18, cda: 5, grip: 0.72, regen: .04, body: 0.4, snow: 0.82, plow: 0.02 },
  classic: { name: 'Classic cruiser', length: 5.4, width: 2, height: 1.5, wheelbase: 3.15, mass: 1950, hp: 330, zeroSixty: 7.2, topMph: 118, turnDia: 13, cda: 0.85, grip: 0.72, regen: .04, body: 0.6, snow: 0.42, plow: 0.8 },
  monster: { name: 'Monster truck', length: 5.4, width: 2.9, height: 3.15, wheelbase: 3.3, mass: 4800, hp: 1400, zeroSixty: 4.2, topMph: 95, turnDia: 12, cda: 2.2, grip: 0.86, regen: .04, body: 0.7, snow: 1.05, plow: 0 },
  // two wheels: edge is how far from the kerb they ride in traffic, cruise a speed they keep to (m/s)
  cruiser: { name: 'Motorcycle', two: true, seat: .78, reach: .05, length: 2.35, width: .85, height: 1.2, wheelbase: 1.65, mass: 320, hp: 85, zeroSixty: 4.6, topMph: 118, turnDia: 7, cda: .45, grip: .86, regen: .05, body: 1.1, snow: .52, plow: 1 },
  sportbike: { name: 'Sport bike', two: true, seat: .88, reach: .42, length: 2.05, width: .72, height: 1.15, wheelbase: 1.42, mass: 200, hp: 95, zeroSixty: 3.9, topMph: 165, turnDia: 7, cda: .33, grip: .97, regen: .05, body: .95, snow: .48, plow: .9 },
  moped: { name: 'Moped', two: true, seat: .84, reach: .12, edge: 1, cruise: 12, maxRank: 4, length: 1.8, width: .7, height: 1.1, wheelbase: 1.28, mass: 105, hp: 11, zeroSixty: 0, launch: 3.4, topMph: 48, turnDia: 4.6, cda: .5, grip: .84, regen: .05, body: 1.2, snow: .55, plow: 1 },
  bicycle: { name: 'Bicycle', two: true, seat: .92, reach: .30, edge: .7, cruise: 5.5, maxRank: 3, length: 1.75, width: .6, height: 1.06, wheelbase: 1.08, mass: 14, hp: 3, zeroSixty: 0, launch: 2.6, topMph: 24, boostTop: 1.9, turnDia: 3.8, cda: .4, grip: .8, regen: .02, body: 1.3, snow: .65, plow: .8 },
  // at home on snow and hopeless on dry ground; sled: it has a rider, but it never leans or throws them off
  snowmobile: { name: 'Snowmobile', two: true, sled: true, seat: .72, reach: .40, length: 3, width: 1.16, height: 1.26, wheelbase: 1.7, mass: 250, hp: 110, zeroSixty: 4.4, topMph: 95, turnDia: 8, cda: .6, grip: .88, regen: .07, body: 1, snow: 1.1, plow: .03 },
  // boats: quick on water, stuck on land. They slide wide in a turn, and the driver is drawn like a rider
  jetski: { name: 'Jet ski', two: true, sled: true, boat: true, seat: .78, reach: .34, length: 3, width: 1.1, height: 1.2, wheelbase: 1.9, mass: 330, hp: 180, zeroSixty: 3.9, topMph: 72, turnDia: 9, cda: .7, grip: .58, regen: .12, body: 1, snow: .3, plow: 1 },
  boat: { name: 'Speedboat', two: true, sled: true, boat: true, seat: .62, reach: .22, length: 5.8, width: 2.2, height: 1.5, wheelbase: 3.2, mass: 1300, hp: 420, zeroSixty: 6.2, topMph: 62, turnDia: 11, cda: 1.2, grip: .5, regen: .09, body: .7, snow: .3, plow: 1 }
});
// You, on foot. Kept out of every list of vehicles.
Object.defineProperty(CARS, 'foot', { enumerable: false, value: { name: 'On foot', foot: true, length: .5, width: .5, height: 1.85, wheelbase: 1, mass: 80, hp: 0, topMph: 20, plow: 1, walk: 4.6, run: 8.8 } });
/* Who is out there. street and park are chances out of roughly 1000; seasons and where limit it; only one of each rare kind is on the road at a time. */
const TIERS = ['Common', 'Uncommon', 'Rare', 'Very rare', 'Legendary'], WARM = ['spring', 'summer'], CASH = [250, 400, 750, 1500, 3000];
const FLEET = {
  hatch: { tier: 0, street: 200, park: 230 }, sedan: { tier: 0, street: 200, park: 220 }, crv: { tier: 0, street: 160, park: 190 }, pickup: { tier: 0, street: 140, park: 150 }, minivan: { tier: 0, street: 110, park: 110 },
  models: { tier: 1, street: 45, park: 50 }, van: { tier: 1, street: 55, park: 40, paints: [[.95, .96, 1], [.95, .96, 1], [.55, .57, .65], [.9, .75, .4]] }, coupe: { tier: 1, street: 35, park: 35 }, bus: { tier: 1, street: 30, paints: [[.93, .95, .98], [.16, .46, .34], [.16, .46, .34]] },
  taxi: { tier: 1, street: 18, park: 3, paints: [[1, .78, .16]] }, convertible: { tier: 1, street: 16, park: 14, seasons: WARM, dry: true, hint: 'Warm, dry days', paints: [[.9, .2, .2], [.3, .62, .85], [1, 1, 1], [.98, .8, .3]] },
  schoolbus: { tier: 2, street: 10, paints: [[1, .70, .12]] }, police: { tier: 2, street: 9, park: 3, paints: [[.20, .24, .36]] }, garbage: { tier: 2, street: 7, paints: [[.30, .58, .40], [.35, .48, .70]] }, ambulance: { tier: 2, street: 5, paints: [[.98, .98, 1]] },
  icecream: { tier: 2, street: 8, park: 2, seasons: WARM, hint: 'Spring and summer', paints: [[.98, .80, .88], [.72, .93, .88]] },
  plow: { tier: 2, street: w => w > 1.5 ? 40 : w > .3 ? 12 : 2, seasons: ['winter'], hint: 'Winter, mostly when it snows', paints: [[.95, .52, .16]] },
  tractor: { tier: 3, street: 14, seasons: ['spring', 'summer', 'fall'], where: (x, y) => x > 2600 || y < -1100, hint: 'Out by the farms, never in winter', paints: [[.26, .56, .30], [.80, .22, .18]] },
  fire: { tier: 3, street: 2.5, paints: [[.86, .16, .14]] }, classic: { tier: 3, street: 3, park: 1.2, seasons: ['spring', 'summer', 'fall'], hint: 'Kept indoors in winter', paints: [[.42, .78, .78], [.94, .52, .56], [.96, .84, .52]] },
  bicycle: { tier: 0, street: (w, s) => s === 'winter' ? w > 1.5 ? 2 : 14 : 75, hint: 'Streets and campus bike racks', paints: [[.86, .22, .24], [.22, .50, .84], [.20, .60, .42], [.95, .75, .25], [.90, .92, .96], [.26, .27, .34], [.92, .50, .66]] },
  moped: { tier: 1, street: (w, s) => s === 'winter' ? 2 : 16, park: (w, s) => s === 'winter' ? 3 : 14, hint: 'Campus, mostly spring to fall', paints: [[.52, .80, .76], [.94, .48, .46], [.96, .92, .82], [.98, .80, .34]] },
  cruiser: { tier: 1, street: (w, s) => s === 'winter' ? 1.5 : 22, park: (w, s) => s === 'winter' ? 2 : 14, hint: 'Mostly spring to fall', paints: [[.20, .21, .27], [.72, .16, .18], [.20, .34, .62], [.88, .48, .16]] },
  sportbike: { tier: 2, street: (w, s) => s === 'winter' ? .6 : 13, park: (w, s) => s === 'winter' ? .8 : 6, hint: 'Mostly spring to fall', paints: [[.88, .18, .20], [.20, .42, .92], [.36, .80, .30], [.96, .76, .18]] },
  snowmobile: { tier: 2, park: 6, seasons: ['winter'], hint: 'Winter only: often parked near where you start', paints: [[.92, .28, .20], [.20, .46, .90], [.36, .78, .30], [.96, .62, .16]] },
  jetski: { tier: 1, dock: (w, s) => s === 'winter' ? 30 : 60, hint: 'Tied up along the rivers', paints: [[.20, .62, .90], [.95, .42, .24], [.40, .82, .42], [.96, .82, .24]] },
  boat: { tier: 2, dock: (w, s) => s === 'winter' ? 12 : 40, hint: 'Tied up along the rivers', paints: [[.86, .24, .24], [.18, .36, .66], [.16, .50, .42], [.94, .60, .22]] },
  monster: { tier: 4, street: 1, park: .3, paints: [[.50, .22, .72], [.16, .62, .30], [.92, .30, .12]] }
};
function odds(id, what, season, snowing, raining, x, y) {
  const f = FLEET[id], w = f[what]; if (!w || f.seasons && !f.seasons.includes(season) || f.dry && raining > .3 || f.where && !f.where(x, y)) return 0; return typeof w === 'function' ? w(snowing, season) : w;
}

/* ---------- physics ---------- */
function accelAt(c, v) {
  const m = c.mass + 80, P = c.hp * 745.7 * 0.86;
  const push = Math.min(c.launch, P / (m * Math.max(v, 1)));
  return push - 0.6 * c.cda * v * v / m - 0.012 * G;
}
function timeTo60(c) {
  let v = 0, t = 0;
  while (v < 60 * MPH && t < 30) { v += accelAt(c, v) * 0.002; t += 0.002; }
  return t;
}
// Pick each car's launch force so that its simulated 0-60 matches the real one.
for (const c of Object.values(CARS)) {
  let lo = 1, hi = 14; if (c.zeroSixty)
  for (let i = 0; i < 40; i++) { c.launch = (lo + hi) / 2; timeTo60(c) > c.zeroSixty ? lo = c.launch : hi = c.launch; }
  const R = c.turnDia / 2;
  c.maxSteer = Math.asin(Math.min(0.95, c.wheelbase / R));
}
/* The arcade layer. The real specs above still decide how the cars differ; this makes both of them a lot livelier. */
const ARCADE = { push: 1.75, grip: 2.9, brake: 1.6, driftGrip: .95, driftYaw: 3.4, boost: 11, boostTop: 1.25 };
function newState(x, y, h) { return { x, y, h, vx: 0, vy: 0, steer: 0, slip: 0, v: 0, braking: false, reversing: false }; }

/* input: {gas, brake 0..1, steer -1..1 (left +), hand, boost bool}; surf: {grip, drag, snow} */
function step(s, c, input, surf, dt) {
  const A = ARCADE, ch = Math.cos(s.h), sh = Math.sin(s.h), hold = surf.snow ? c.snow : surf.grip, mu = c.grip * hold * G;
  let v = s.vx * ch + s.vy * sh, lat = -s.vx * sh + s.vy * ch;
  const speed = Math.hypot(v, lat), drift = !!input.hand && speed > 5;
  // Drifting starts with the handbrake and carries on while the car is still well sideways
  s.drift = drift || s.drift && input.steer !== 0 && Math.abs(lat) > 2.2 && speed > 6;
  const lim = c.maxSteer / (1 + Math.abs(v) * 0.045), want = input.steer * lim;
  const rate = (2.6 + c.body * 1.8) * dt * (input.steer === 0 ? 1.7 : 1) * c.maxSteer * 1.8;
  s.steer += Math.max(-rate, Math.min(rate, want - s.steer));
  let a = 0; s.braking = false; s.reversing = false;
  const top = c.topMph * MPH * (input.boost ? c.boostTop || A.boostTop : 1);
  if (input.gas > 0 || input.boost) {
    if (v < -0.5) { a = mu * A.brake; s.braking = true; }
    else if (v < top) a = Math.min((accelAt(c, Math.max(0, v)) + 0.012 * G) * A.push, mu * 1.9) + (input.boost ? A.boost * Math.max(.5, Math.min(1, 3200 / c.mass)) : 0);
  } else if (input.brake <= 0 && v > 0.3) a = -c.regen * G * Math.min(1, v / 4);
  if (input.brake > 0) {
    if (v > 0.5) { a = -mu * A.brake * input.brake; s.braking = true; }
    else if (v > -9) { a = -5 * input.brake; s.reversing = true; }
  }
  if (input.hand && Math.abs(v) > 0.3 && !input.gas) { a -= Math.sign(v) * 0.30 * mu; s.braking = true; }
  const res = 0.012 * G + surf.drag * (Math.abs(v) * 0.30 + .7) * (surf.snow ? c.plow : 1), before = v;
  v += a * dt; const r = Math.min(Math.abs(v), res * dt); v -= Math.sign(v) * r;
  if (input.brake > 0 && before > 0 && v < 0) v = 0;
  if (!input.gas && !input.brake && Math.abs(v) < 0.08) v = 0;
  // Yaw: tyres limit it in normal driving, a drift lets the tail swing
  let yaw = v / c.wheelbase * Math.tan(s.steer);
  const maxYaw = s.drift ? Math.min(2.7, mu * A.driftYaw * 1.6 / Math.max(speed, 6)) : mu * A.grip / Math.max(Math.abs(v), 3);
  if (s.drift) {                                     // the tail swings out to about 50 degrees and holds there instead of spinning
    const angle = Math.atan2(Math.abs(lat), Math.max(v, .1)), deeper = input.steer * lat < 0;
    yaw = input.steer * maxYaw * (deeper ? Math.max(0.12, 1 - (angle / .9) ** 2) : 1);
  }
  yaw = Math.max(-maxYaw, Math.min(maxYaw, yaw));
  s.yaw = (s.yaw || 0) + (yaw - (s.yaw || 0)) * Math.min(1, dt * (s.drift ? 7 : 14));
  s.h += s.yaw * dt;
  const vx = v * ch - lat * sh, vy = v * sh + lat * ch, c2 = Math.cos(s.h), s2 = Math.sin(s.h);
  let v2 = vx * c2 + vy * s2, l2 = -vx * s2 + vy * c2;
  const lost = Math.min(Math.abs(l2), mu * (s.drift ? A.driftGrip * (2 - c.body) : A.grip * 1.15) * dt); l2 -= Math.sign(l2) * lost;
  // In a powered drift the sideways speed turns back into forward speed, so sliding is fast
  if (s.drift && (input.gas || input.boost) && v2 > 0) v2 += lost * .2;
  s.slip = Math.abs(l2); s.lat = l2;
  s.vx = v2 * c2 - l2 * s2; s.vy = v2 * s2 + l2 * c2; s.v = v2;
  s.x += s.vx * dt; s.y += s.vy * dt;
}

/* ---------- artwork: one small picture per 7 cm slice ---------- */
function curve(pts, u) {
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) {
    const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (u - a) / (c - a);
  }
  return pts[pts.length - 1][1];
}
// u runs from -0.5 (tail) to 0.5 (nose). top = height of the body's centreline.
const SHAPE = {
  models: {
    top: [[-.5, .80], [-.485, .98], [-.44, 1.05], [-.36, 1.12], [-.2, 1.34], [-.06, 1.435], [.06, 1.41], [.14, 1.26], [.235, .98], [.36, .90], [.45, .78], [.485, .66], [.5, .52]],
    belt: [[-.5, 1.02], [-.2, .98], [.2, .92], [.5, .86]],
    half: [[-.5, .76], [-.47, .88], [-.38, .97], [-.2, 1], [.25, .985], [.4, .93], [.47, .80], [.5, .58]],
    glass: [-.36, .235], roof: [-.19, .075], pillars: [-.045, .19], tumble: .48, clear: .16,
    axles: [.297, -.297], wheelR: .35, darkRoof: true
  },
  crv: {
    top: [[-.5, .95], [-.49, 1.15], [-.465, 1.36], [-.42, 1.60], [-.3, 1.67], [-.05, 1.689], [.06, 1.64], [.13, 1.42], [.215, 1.12], [.34, 1.04], [.45, .95], [.485, .82], [.5, .66]],
    belt: [[-.5, 1.14], [-.2, 1.08], [.2, 1.03], [.5, 1]],
    half: [[-.5, .86], [-.47, .95], [-.35, 1], [.3, 1], [.42, .95], [.475, .84], [.5, .66]],
    glass: [-.475, .215], roof: [-.43, .065], pillars: [-.27, -.04, .165], tumble: .30, clear: .21,
    axles: [.29, -.285], wheelR: .355, cladding: .42, rails: true
  },
  hatch: {
    top: [[-.5, .9], [-.485, 1.18], [-.45, 1.38], [-.36, 1.47], [-.05, 1.50], [.08, 1.42], [.2, 1.08], [.28, 1], [.42, .88], [.48, .74], [.5, .56]],
    belt: [[-.5, 1], [.5, .92]], half: [[-.5, .84], [-.46, .95], [-.3, 1], [.3, .99], [.42, .92], [.48, .78], [.5, .62]],
    glass: [-.465, .21], roof: [-.42, .07], pillars: [-.24, .0, .15], tumble: .32, clear: .17, axles: [.31, -.31], wheelR: .31, doors: [.16, -.06], front: [.66, .84, .62], rear: [.86, 1.12, .66], grille: [.44, .60, .6]
  },
  coupe: {
    top: [[-.5, .74], [-.48, .94], [-.40, .96], [-.3, 1.03], [-.14, 1.23], [-.02, 1.25], [.07, 1.15], [.2, .85], [.35, .77], [.46, .63], [.5, .44]],
    belt: [[-.5, .92], [.1, .84], [.5, .8]], half: [[-.5, .82], [-.44, .96], [-.3, 1], [-.05, .95], [.25, .98], [.4, .93], [.47, .78], [.5, .55]],
    glass: [-.31, .2], roof: [-.14, .035], pillars: [-.12], tumble: .55, clear: .12, axles: [.3, -.29], wheelR: .34, doors: [.15, -.13], front: [.52, .66, .6], rear: [.68, .80, .3], grille: [.25, .42, .7], wing: true
  },
  pickup: {
    top: [[-.5, 1.32], [-.115, 1.32], [-.1, 1.80], [-.07, 1.93], [.02, 1.96], [.08, 1.88], [.165, 1.40], [.2, 1.32], [.4, 1.26], [.47, 1.18], [.5, .92]],
    belt: [[-.5, 1.34], [-.11, 1.34], [.5, 1.28]], half: [[-.5, .96], [.4, 1], [.47, .93], [.5, .82]],
    glass: [-.105, .175], roof: [-.075, .055], pillars: [.03, .13], tumble: .30, clear: .30, axles: [.32, -.31], wheelR: .40, doors: [.14, .03, -.085], front: [.86, 1.08, .62], rear: [.86, 1.20, .8], grille: [.62, 1.08, .58], bed: true, scale: 1.1
  },
  van: {
    top: [[-.5, 2.62], [-.48, 2.7], [.2, 2.7], [.25, 2.62], [.35, 1.75], [.39, 1.42], [.47, 1.22], [.5, .95]],
    belt: [[-.5, 3], [.145, 3], [.15, 1.42], [.5, 1.3]], half: [[-.5, .97], [.35, 1], [.46, .92], [.5, .78]],
    glass: [.15, .37], roof: [.13, .24], pillars: [.18, .28], tumble: .16, clear: .24, axles: [.32, -.29], wheelR: .36, doors: [.3, .16, -.08], front: [.78, .98, .62], rear: [.9, 1.3, .84], grille: [.5, .74, .6], stripe: [1.15, 1.35], step: 2, scale: 1.05
  },
  bus: { box: true, seg: 2, step: 2, clear: .3, axles: [.28, -.24], wheelR: .48, scale: 1 },
  plow: { box: true, seg: 2, step: 2, clear: .3, axles: [.22, -.27], wheelR: .52, scale: 1 },
  sedan: {
    top: [[-.5, .80], [-.485, 1.0], [-.42, 1.06], [-.34, 1.10], [-.2, 1.38], [-.06, 1.45], [.05, 1.42], [.13, 1.24], [.225, 1], [.36, .93], [.46, .80], [.5, .56]],
    belt: [[-.5, 1.02], [.5, .9]], half: [[-.5, .80], [-.46, .93], [-.3, 1], [.3, .99], [.43, .92], [.48, .78], [.5, .62]],
    glass: [-.335, .225], roof: [-.2, .06], pillars: [-.05, .17], tumble: .40, clear: .17, axles: [.3, -.3], wheelR: .33, doors: [.18, -.05, -.24], front: [.64, .80, .62], rear: [.80, .98, .55], grille: [.44, .68, .55]
  },
  minivan: {
    top: [[-.5, .95], [-.49, 1.3], [-.47, 1.62], [-.4, 1.74], [-.05, 1.76], [.1, 1.68], [.2, 1.38], [.3, 1.06], [.42, .95], [.48, .80], [.5, .6]],
    belt: [[-.5, 1.1], [.5, 1]], half: [[-.5, .90], [-.46, .97], [-.3, 1], [.32, .99], [.44, .92], [.48, .80], [.5, .64]],
    glass: [-.48, .3], roof: [-.44, .1], pillars: [-.24, -.02, .17], tumble: .26, clear: .18, axles: [.31, -.29], wheelR: .34, doors: [.2, .02, -.22], front: [.72, .90, .6], rear: [.95, 1.3, .8], grille: [.46, .72, .6], stripe: [.44, .52]
  },
  convertible: {
    top: [[-.5, .74], [-.48, .92], [-.3, .96], [-.25, .94], [.13, .90], [.15, 1.27], [.17, 1.2], [.21, .9], [.36, .80], [.46, .66], [.5, .46]],
    belt: [[-.5, .96], [.1, .88], [.5, .82]], half: [[-.5, .82], [-.44, .96], [-.3, 1], [-.05, .96], [.25, .98], [.4, .93], [.47, .78], [.5, .56]],
    glass: [.12, .2], roof: [.14, .155], pillars: [], tumble: .4, clear: .13, axles: [.3, -.29], wheelR: .34, doors: [.14, -.12], front: [.54, .68, .6], rear: [.68, .80, .45], grille: [.26, .44, .6], open: [-.25, .125]
  },
  classic: {
    top: [[-.5, .80], [-.48, .95], [-.3, .98], [-.25, 1.1], [-.17, 1.42], [-.08, 1.5], [.03, 1.48], [.1, 1.3], [.16, 1.02], [.3, .98], [.45, .92], [.49, .82], [.5, .6]],
    belt: [[-.5, 1], [.5, .96]], half: [[-.5, .94], [-.4, 1], [.4, 1], [.47, .97], [.5, .9]],
    glass: [-.26, .155], roof: [-.17, .045], pillars: [-.07], tumble: .36, clear: .2, axles: [.31, -.3], wheelR: .36, doors: [.13, -.1], front: [.72, .9, .68], rear: [.9, 1.02, .76], grille: [.5, .78, .64], stripe: [.56, .66], white: true, fins: true
  },
  schoolbus: { box: true, seg: 2, step: 2, axles: [.33, -.24], wheelR: .48, scale: 1 }, ambulance: { box: true, step: 2, axles: [.34, -.27], wheelR: .38, scale: 1.05 }, icecream: { box: true, step: 2, axles: [.33, -.28], wheelR: .36, scale: 1.05 },
  garbage: { box: true, seg: 2, step: 2, axles: [.33, -.25], wheelR: .5, scale: 1 }, fire: { box: true, seg: 2, step: 2, axles: [.29, -.27], wheelR: .5, scale: 1 }, tractor: { box: true, step: 2, axles: [], wheelR: .5, scale: 1.1 }, monster: { box: true, step: 2, axles: [], wheelR: .85, scale: 1.1 },
  cruiser: { box: true, axles: [], wheelR: .34, scale: 1.3 }, sportbike: { box: true, axles: [], wheelR: .31, scale: 1.3 }, moped: { box: true, axles: [], wheelR: .24, scale: 1.3 }, bicycle: { box: true, axles: [], wheelR: .34, scale: 1.3 }, snowmobile: { box: true, axles: [], wheelR: .2, scale: 1.25 }, jetski: { box: true, axles: [], wheelR: .2, scale: 1.25 }, boat: { box: true, axles: [], wheelR: .2, scale: 1.1 }
};
SHAPE.taxi = { ...SHAPE.sedan, sign: 'taxi' }; SHAPE.police = { ...SHAPE.sedan, sign: 'bar', doorWhite: true };
for (const id in SHAPE) { const S = SHAPE[id]; S.scale = S.scale || 1.2; S.seg = S.seg || 1; S.step = S.step || 1; S.layers = Math.ceil(CARS[id].height / LAYER / S.step) + (S.rails ? 1 : 0); }
const LAMP0 = [250, 250, 240], LIT = [255, 212, 138], AMBER = [255, 172, 44];
const tyre = (x, z, ay, cx, r, a0, a1, hub) => { const d = Math.hypot(x - cx, z - r); return d < r && ay > a0 && ay < a1 ? d < r * .5 && ay > a1 - .14 ? hub : [30, 31, 36] : null; };
const arch = (x, z, ay, L, axles, r, a) => axles.some(k => Math.hypot(x - k * L, z - r) < r + .1 && ay > a), FRAME = [34, 36, 44], PANE = [50, 70, 98], CREAM = [238, 240, 246];
const bar = (x, z, ax, az, bx, bz, r) => { const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2))); return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) < r; }, STEEL = [188, 194, 206], LEATHER = [92, 58, 48], RUBBER = [30, 31, 36];
const wheel2 = (x, z, ay, cx, r, w, hub) => { const d = Math.hypot(x - cx, z - r); return d < r && ay < w ? d < r * .55 ? hub : RUBBER : null; };
const BOX = {                                        // vehicles that are easier to describe as boxes, in metres: x forward, ay from the middle
  bus(x, ay, z, P, RED) {
    const e = 6.1 - Math.abs(x), hw = 1.275 - (e < .25 ? .12 : 0), ac = x > -4 && x < -1.4 && ay < .85;
    if (e < 0 || ay > hw || z > (ac ? 3.1 : 2.9) || z > 2.78 && ay > hw - .14) return null;
    for (const a of [.28, -.24]) if (Math.hypot(x - a * 12.2, z - .48) < .58 && ay > .95) return null;
    const side = ay > hw - .11, nose = x > 5.98, tail = x < -5.98;
    if (z < .45) return [30, 32, 38];
    if (nose) { if (z > 2.4 && z < 2.78 && ay < .85) return AMBER; if (z > 1.15 && z < 2.36 && ay < 1.12) return [58, 80, 108]; if (z > .6 && z < .86 && ay > .78) return [250, 250, 240]; }
    if (tail) { if (z > .8 && z < 1.2 && ay > .92) return RED; if (z > 1.6 && z < 2.3 && ay < .9) return [40, 46, 60]; }
    if (side && z > 1.32 && z < 2.3 && x > -5.6 && x < 5.7) return ((x % 1.5) + 1.5) % 1.5 < .17 ? [44, 48, 58] : LIT;
    if (z > .98 && z < 1.2) return [236, 240, 246];
    if (ac && z > 2.9) return [176, 184, 200];
    return P.map(v => v * (z < .98 ? .74 : z > 2.5 ? 1 : .88));
  },
  plow(x, ay, z, P, RED) {
    if (x > 3.85) { const f = 3.95 + Math.abs(z - .55) * .3; return x > f && x < f + .22 && ay < 1.62 && z < 1.12 ? (z < .2 ? [60, 62, 70] : ((x * 0 + ay * 1.6) % 1) < .5 ? [246, 160, 38] : [226, 128, 28]) : x < 4 && ay < .5 && z > .3 && z < .7 ? [48, 50, 58] : null; }
    for (const a of [.22, -.27]) if (Math.hypot(x - a * 8.6, z - .52) < .62 && ay > .9) return null;
    if (x > 1.1) {                                   // cab
      if (Math.abs(x - 2) < .16 && ay < .22 && z > 2.6) return AMBER;
      if (x > 3.75 || ay > 1.15 || z > 2.62 || z > 1.5 && x > 3.72 - (z - 1.5) * .28) return null;
      const skin = ay > 1.04 || x > 3.6 - Math.max(0, z - 1.5) * .28; if (z < .55) return [30, 32, 38];
      if (x > 3.62 && z > .85 && z < 1.1 && ay > .72) return [250, 250, 240]; if (x > 3.62 && z > .7 && z < 1.4 && ay < .62) return [34, 36, 44];
      if (skin && z > 1.52 && z < 2.36) return Math.abs(x - 1.9) < .09 ? P.map(v => v * .8) : [46, 64, 88];
      return P.map(v => v * (z < 1.3 ? .8 : 1));
    }
    if (x < -4.2 || z > 2.25) return null; if (z < .95) return ay < 1.05 ? x < -4.08 && z > .7 && ay > .7 ? RED : [38, 40, 48] : null;
    const hw = .78 + Math.min(.42, (z - .95) * .5); if (ay > hw || x > .95) return null;
    if (z > 1.9 && ay < hw - .16 && x > -4 && x < .78) return [214, 222, 238];             // a load of salt
    return P.map(v => v * (((x % 1.1) + 1.1) % 1.1 < .16 ? .7 : .92));
  },
  schoolbus(x, ay, z, P, RED) {
    const hood = x > 3.75; if (Math.abs(x) > 5.2 || ay > (hood ? 1.02 : 1.25) || z < .32 || z > (hood ? 1.75 - (x - 3.75) * .12 : 2.95) || z > 2.8 && ay > 1.08 || arch(x, z, ay, 10.4, [.33, -.24], .48, .88)) return null;
    if (z < .5) return FRAME;
    if (x > 5.08) return z > .85 && z < 1.15 && ay > .66 ? LAMP0 : z > .7 && z < 1.35 && ay < .6 ? FRAME : P; if (x < -5.08) return z > 2.45 && z < 2.7 && ay > .7 || z > .9 && z < 1.15 && ay > .9 ? RED : z > 1.6 && z < 2.35 && ay < .9 ? PANE : P;
    if (!hood && x > 3.62 && z > 1.75 && z < 2.5 && ay < 1.1) return PANE; if (x > 3.6 && z > 2.6 && ay > .7) return AMBER;
    if (ay > (hood ? .92 : 1.14)) { if (z > .8 && z < .92 || z > 1.28 && z < 1.38) return FRAME; if (!hood && z > 1.66 && z < 2.38 && ((x % .9) + .9) % .9 > .14) return PANE; }
    return P.map(v => v * (z < .8 ? .8 : z > 2.8 ? 1.04 : .94));
  },
  ambulance(x, ay, z, P, RED) {
    const cab = x > 1.15, nose = x > 2.15; if (Math.abs(x) > 3.1 || ay > (cab ? .98 : 1.1) || z < .3 || z > (nose ? 1.35 - (x - 2.15) * .22 : cab ? 2.15 - (x - 1.15) * .25 : 2.72) || arch(x, z, ay, 6.2, [.34, -.27], .38, .8)) return null;
    if (z < .46) return FRAME; if (x > 2.98) return z > .78 && z < 1 && ay > .6 ? LAMP0 : z > .6 && z < 1 && ay < .5 ? FRAME : P; if (x < -2.98) return z > .7 && z < 1 && ay > .85 ? RED : z > 1.5 && z < 2.1 && ay > .15 && ay < .7 ? PANE : P;
    if (cab && z > 1.35 && z < 2 && (ay > .84 || x > 1.95)) return PANE; if (ay > (cab ? .86 : .98) && z > .92 && z < 1.16) return [226, 62, 48];
    if (!cab && ay > .98 && Math.hypot(x + .9, z - 1.85) < .36) return Math.abs(x + .9) < .1 || Math.abs(z - 1.85) < .1 ? [60, 120, 214] : CREAM; if (!cab && z > 2.6 && Math.abs(x + .9) < .6 && ay < .6 && (Math.abs(x + .9) < .2 || ay < .2)) return [226, 62, 48];
    return P.map(v => v * (z < .92 ? .86 : 1));
  },
  icecream(x, ay, z, P, RED) {
    const cab = x > 1.5; if (z > 2.55) { const t = z - 2.55, r = t < .62 ? .12 + t * .55 : Math.sqrt(Math.max(0, .55 ** 2 - (t - .78) ** 2)), d = Math.hypot(x + .9, ay); if (d > r) return null; return t < .62 ? [214, 150, 84] : t > 1.1 && d < .16 ? [226, 50, 60] : [252, 226, 236]; }
    if (Math.abs(x) > 3 || ay > (cab ? .98 : 1.08) || z < .3 || z > (cab ? 2.3 - Math.max(0, x - 1.9) * .95 : 2.5) || arch(x, z, ay, 6, [.33, -.28], .36, .78)) return null;
    if (z < .46) return FRAME; if (x > 2.88) return z > .7 && z < .92 && ay > .6 ? LAMP0 : P; if (x < -2.88) return z > .7 && z < 1 && ay > .84 ? RED : P;
    if (cab && z > 1.3 && z < 2.1 && (ay > .84 || x > 2)) return PANE;
    if (!cab && ay > .96) { if (x > -1.9 && x < .2) { if (z > 1.25 && z < 1.95) return LIT; if (z > 1.95 && z < 2.15) return ((x % .4) + .4) % .4 < .2 ? [240, 92, 120] : CREAM; } else if (Math.hypot(x - .85, z - 1.6) < .24 || Math.hypot(x + 2.4, z - 1.6) < .24) return [110, 180, 226]; }
    if (ay > .88 && z > .8 && z < .98) return [240, 92, 120]; return P.map(v => v * (z < .8 ? .84 : 1));
  },
  garbage(x, ay, z, P, RED) {
    const cab = x > 2.3; if (Math.abs(x) > 4.2 || z < .32 || arch(x, z, ay, 8.4, [.33, -.25], .5, .88)) return null;
    if (z < .9 && !cab) return ay < .95 ? FRAME : null; if (!cab && x > 2.1) return ay < .5 && z < 1.6 ? FRAME : null;
    if (cab) { if (ay > 1.16 || z > 2.5) return null; if (x > 4.08) return z > .75 && z < 1 && ay > .7 ? LAMP0 : z > 1.45 && z < 2.25 && ay < 1.02 ? PANE : z < .7 ? FRAME : CREAM; return z < .55 ? FRAME : ay > 1.05 && z > 1.45 && z < 2.2 && x > 2.75 ? PANE : CREAM; }
    const back = x < -2.7, h = back ? 3.1 + (x + 2.7) * .75 : 3.1; if (ay > (back ? 1.12 : 1.24) || z > h) return null; if (x < -4.02) return z > 1 && z < 1.3 && ay > .9 ? RED : z < 1.7 && ay < .9 ? FRAME : AMBER; if (x < -3.5 && z > h - .2) return [70, 74, 86];
    return P.map(v => v * (((x % .95) + .95) % .95 < .16 && ay > 1.1 ? .66 : z > h - .15 ? 1 : .86));
  },
  fire(x, ay, z, P, RED) {
    const cab = x > 2; if (Math.abs(x) > 4.8 || ay > 1.25 || z < .32 || arch(x, z, ay, 9.6, [.29, -.27], .5, .9)) return null;
    if (z > 2.62 && !cab) { if (x > -4.5 && z > 2.85 && z < 3.1 && ay < .62 && (ay > .46 || ((x % .5) + .5) % .5 < .14)) return [206, 212, 224]; if (z < 2.9 && ay < .1 && ((x % 2) + 2) % 2 < .2) return FRAME; return null; }
    if (z > (cab ? 2.75 : 2.62)) return null; if (z < .55) return x > 4.5 || x < -4.5 ? [198, 204, 216] : FRAME;
    if (x > 4.68) return z > .85 && z < 1.12 && ay > .78 ? LAMP0 : z > 1.5 && z < 2.4 && ay < 1.1 ? PANE : z > .7 && z < 1.3 && ay < .6 ? [198, 204, 216] : P; if (x < -4.68) return z > .9 && z < 1.3 && ay > .95 ? RED : ay < .75 && z > .9 && z < 2.2 ? [150, 156, 172] : P;
    if (ay > 1.13) { if (z > 1.16 && z < 1.34) return [250.5, 226, 120]; if (cab && z > 1.5 && z < 2.35 && Math.abs(x - 3.2) > .1) return PANE; if (!cab && z > 1.4 && z < 2.4 && ((x % 1.3) + 1.3) % 1.3 > .14) return [172, 178, 194]; }
    if (!cab && z > 2.45 && ay < .95) return [70, 74, 88]; return cab && z > 2.5 ? CREAM : P.map(v => v * (z < 1.1 ? .86 : 1));
  },
  tractor(x, ay, z, P) {
    const w = tyre(x, z, ay, -1.05, .88, .66, 1.13, [236, 196, 60]) || tyre(x, z, ay, 1.35, .5, .58, .92, [236, 196, 60]); if (w) return w;
    if (x > -1.6 && x < 1.75 && ay < .26 && z > .45 && z < .85) return FRAME; if (ay > .6 && ay < 1.13 && Math.abs(Math.hypot(x + 1.05, z - .88) - .97) < .08 && z > 1.1) return P;
    if (x > 0 && x < 1.95 && ay < .44 && z > .75 && z < 1.5 - Math.max(0, x - 1) * .1) return x > 1.84 ? ay > .2 && z > 1.1 && z < 1.3 ? LAMP0 : FRAME : z > .9 && z < 1.02 && ay > .34 ? [236, 196, 60] : P; if (Math.abs(x - 1) < .07 && ay < .08 && z < 2.2 && z > 1.4) return FRAME;
    if (x > -1.4 && x <= .05 && ay < .66 && z > .8) { if (z > 2.55) return z < 2.72 ? P : null; if (z < 1.3) return P.map(v => v * .8); const e = ay > .56 || x < -1.28 || x > -.07; return e ? ay > .56 && (x < -1.28 || x > -.07) ? FRAME : PANE : z < 1.6 ? [60, 52, 58] : null; } return null;
  },
  bicycle(x, ay, z, P) {
    if (ay < .1) for (const c of [.54, -.54]) { const d = Math.hypot(x - c, z - .34); if (d < .36 && d > .24) return RUBBER; if (d < .08) return STEEL; }
    if (z > .84 && z < .95 && Math.abs(x + .2) < .16 && ay < .14) return LEATHER; if (z > .92 && Math.abs(x - .4) < .08 && ay < .3) return ay > .2 ? RUBBER : STEEL;
    return ay < .08 && (bar(x, z, -.54, .34, .06, .3, .05) || bar(x, z, -.2, .86, .06, .3, .05) || bar(x, z, -.16, .74, .38, .76, .05) || bar(x, z, .06, .3, .4, .7, .05) || bar(x, z, .36, .94, .54, .34, .05) || bar(x, z, -.54, .34, -.16, .74, .05)) ? P : null;
  },
  cruiser(x, ay, z, P, RED) {
    const w = wheel2(x, z, ay, .8, .34, .1, STEEL) || wheel2(x, z, ay, -.78, .34, .13, STEEL); if (w) return w; if (x < -.98 && x > -1.12 && z > .58 && z < .76 && ay < .14) return RED;
    if (ay < .14 && Math.abs(Math.hypot(x + .78, z - .34) - .4) < .06 && z > .4) return P; if (ay < .11 && Math.abs(Math.hypot(x - .8, z - .34) - .4) < .05 && z > .5) return P;
    if (x > .66 && x < .9 && z > .82 && z < 1.02 && ay < .13) return x > .8 ? LAMP0 : STEEL; if (z > 1.02 && z < 1.16 && ay < .44 && Math.abs(x - .46 + ay * .3) < .09) return ay > .32 ? RUBBER : STEEL; if (ay < .14 && ay > .04 && bar(x, z, .5, 1.05, .8, .34, .05)) return STEEL;
    if (x > -.12 && x < .5 && z > .64 && z < .96 - Math.abs(x - .2) * .3 && ay < .2) return z > .74 && z < .8 && ay > .14 ? CREAM : P; if (x > -.76 && x <= -.1 && z > .6 && z < .8 && ay < .18) return LEATHER;
    if (x > -.4 && x < .42 && z > .18 && z < .64 && ay < .22) return ((z * 10) % 2) < 1 ? [120, 126, 140] : [74, 78, 92]; if (x > -1.05 && x < .1 && z > .26 && z < .38 && ay > .2 && ay < .32) return STEEL; return null;
  },
  sportbike(x, ay, z, P, RED) {
    const w = wheel2(x, z, ay, .69, .31, .1, [226, 180, 70]) || wheel2(x, z, ay, -.69, .31, .12, [226, 180, 70]); if (w) return w; if (x < -.86 && x > -1 && z > .8 && z < .93 && ay < .12) return RED;
    if (x > .74 && x < .92 && z > .7 && z < .86 && ay < .16) return x > .8 ? LAMP0 : P; if (x > .3 && x < .68 && z > .94 && z < 1.13 - (x - .3) * .35 && ay < .15) return PANE;
    if (x > -.1 && x < .84 && z > .28 + Math.max(0, x - .4) * .9 && z < .95 - Math.max(0, x - .5) * .5 && ay < .21 - Math.max(0, x - .5) * .2) return z < .42 ? FRAME : ay > .14 && Math.abs(z - .42 - x * .45) < .07 ? CREAM : P;
    if (x > -.45 && x <= -.1 && z > .76 && z < .86 && ay < .16) return FRAME; if (x > -.95 && x <= -.3 && z > .76 - (x + .3) * .1 && z < .9 - (x + .3) * .1 && ay < .13) return P; if (ay < .32 && ay > .16 && Math.abs(x - .46) < .07 && z > .86 && z < .96) return RUBBER;
    if (x > -.72 && x < .1 && z > .26 && z < .58 && ay < .13) return FRAME; if (x > -.9 && x < -.3 && z > .42 && z < .56 && ay > .12 && ay < .24) return STEEL; return null;
  },
  moped(x, ay, z, P, RED) {
    const w = wheel2(x, z, ay, .64, .24, .09, STEEL) || wheel2(x, z, ay, -.6, .24, .1, STEEL); if (w) return w; if (x < -.78 && x > -.9 && z > .52 && z < .68 && ay < .12) return RED;
    if (x > .44 && x < .62 && z > .8 && z < .96 && ay < .1) return x > .52 ? LAMP0 : P; if (z > .98 && z < 1.1 && Math.abs(x - .38) < .09 && ay < .34) return ay > .24 ? RUBBER : STEEL;
    if (x > .3 && x < .5 && z > .26 && z < 1 && ay < .25 - Math.abs(z - .6) * .2) return P; if (x > -.25 && x <= .32 && z > .24 && z < .36 && ay < .2) return FRAME; if (x > .46 && x < .86 && z > .42 && z < .54 && ay < .13) return P;
    if (x > -.82 && x < -.12 && z > .34 && z < .74 && ay < .22 - Math.max(0, z - .6) * .3) return P; return x > -.72 && x < -.1 && z >= .74 && z < .87 && ay < .17 ? LEATHER : null;
  },
  snowmobile(x, ay, z, P, RED) {
    const tip = x > 1.15 ? (x - 1.15) * .75 : 0; if (x > .15 && x < 1.5 && ay > .42 && ay < .56 && z > tip && z < tip + .1) return P; if (Math.abs(x - .75) < .07 && ay > .22 && ay < .52 && z > .08 && z < .42) return FRAME;
    if (x < .5 && x > -1.42 && ay < .2 && z < .34) { const e = Math.max(x - .32, -1.24 - x, 0); return Math.hypot(e, z - .17) < .18 ? ((x * 5 + 50) % 1) < .35 ? [70, 73, 84] : RUBBER : null; }
    if (x < -1.3 && x > -1.5 && ay < .26 && z > .3 && z < .44) return FRAME; if (x < -1.32 && x > -1.44 && z > .58 && z < .7 && ay < .18) return RED;
    if (x > .2 && x < 1.3 && z >= .3 && z < .88 - Math.max(0, x - .55) * .5 && ay < .36 - Math.max(0, x - .8) * .35) return x > .95 && z > .5 && z < .66 && ay > .07 ? LAMP0 : z < .38 ? FRAME : ay > .24 && Math.abs(z - .5 - x * .12) < .06 ? CREAM : P;
    if (x > .3 && x < .74 && z >= .8 && z < 1.24 - (x - .3) * .8 && ay < .25) return PANE; if (x > .1 && x < .26 && z > .92 && z < 1.03 && ay < .36) return ay > .24 ? RUBBER : STEEL;
    if (x > -1.35 && x <= .2 && z >= .34 && z < .56 && ay < .25) return P; if (x > -1.15 && x <= .2 && z >= .56 && z < .74 && ay < .19) return z > .67 ? LEATHER : FRAME; if (x > -.6 && x < .6 && ay > .2 && ay < .4 && z > .24 && z < .32) return FRAME; return null;
  },
  jetski(x, ay, z, P, RED) {
    const nose = Math.max(0, (x + .1) / 1.6), hw = .54 * Math.sqrt(Math.max(0, 1 - nose * nose)), keel = .1 + Math.max(0, x - .6) * .28; if (x < -1.48 || x > 1.5) return null;
    if (z < .42) return z > keel && ay < hw - (z < .2 ? .12 : 0) ? z > .34 ? CREAM : z < .2 ? FRAME : P : null; if (x < .1 && ay > .24 && ay < hw - .03 && z < .5) return FRAME;
    if (x > .1 && z < .86 - Math.max(0, x - .5) * .42 && ay < Math.min(hw - .05, .34)) return ay > .22 && Math.abs(z - .6) < .05 ? CREAM : P; if (x > .28 && x < .56 && z > .8 && z < 1.06 - (x - .28) * .8 && ay < .2) return PANE;
    if (x > .1 && x < .24 && z > .92 && z < 1.03 && ay < .38) return ay > .24 ? RUBBER : STEEL; if (x > -1.2 && x <= .1 && z < .66 && ay < .21) return P; return x > -1.15 && x <= .1 && z >= .66 && z < .78 && ay < .18 ? RUBBER : null;
  },
  boat(x, ay, z, P, RED) {
    const nose = Math.max(0, (x - .3) / 2.6), hw = 1.08 * Math.sqrt(Math.max(0, 1 - nose * nose)), keel = .08 + Math.max(0, x - 1) * .18, rim = .80 + Math.max(0, x) * .06; if (x < -2.9 || x > 2.9) return null;
    if (x < -2.45) return ay < .2 && z > .15 && z < 1.12 ? z > .72 ? z > 1.02 ? CREAM : [44, 46, 56] : STEEL : z < .5 && z > .2 && ay < 1 ? CREAM : null;      // the outboard motor and its step
    if (z < .34) return z > keel && ay < hw - (.34 - z) * .5 ? CREAM : null; if (z < rim) { if (ay < hw && (ay > hw - .14 || x > 1.35 || x < -2.3)) return z > rim - .09 && ay > hw - .14 ? CREAM : Math.abs(z - .5) < .05 ? CREAM : P; }
    if (x > -2.3 && x <= 1.35 && ay < hw - .14) { if (z < .42) return [168, 122, 82]; if (x < -1.5 && z < .66 || x > -.45 && x < .1 && ay < .9 && ay > .05 && z < .62) return [236, 226, 210]; if (x > -.62 && x <= -.45 && z < .92 && ay > .05 && ay < .9) return [214, 200, 182]; if (x > .55 && x < .95 && z < .86) return FRAME; }
    if (x > .8 && x < 1.3 && z >= .8 && z < 1.3 && Math.abs(x - 1.3 + (z - .8) * .8) < .1 && ay < .92) return ay > .84 || z > 1.22 ? STEEL : PANE; return null;
  },
  monster(x, ay, z, P, RED) {
    for (const c of [1.65, -1.65]) { const w = tyre(x, z, ay, c, .86, .86, 1.45, [214, 220, 232]); if (w) return w; if (Math.abs(x - c) < .12 && z > .76 && z < .98 && ay < .9) return [196, 60, 50]; }
    if (z < 1.45) return z > 1 && ay > .5 && ay < .66 && Math.abs(Math.abs(x) - 1.65 + (z - 1) * .9) < .09 ? [240, 200, 70] : z > 1.2 && ay < .55 && Math.abs(x) < 2.2 ? FRAME : null;
    const cab = x > -.75 && x < .95, e = z - 2.25; if (Math.abs(x) > 2.6 || ay > .98 - (e > 0 ? e * .25 : 0) || z > (cab ? 3.1 : x >= .95 ? 2.28 : 2.3)) return null;
    if (cab && z > 2.3) { const f = .95 - e * .55, b = -.75 + e * .15; if (x > f || x < b) return null; return z > 2.98 ? P : ay > .8 - e * .2 && Math.abs(x - .05) < .07 ? P : PANE; }
    if (x < -.85 && x > -2.5 && ay < .82 && z > 1.75) return z < 1.85 ? [52, 54, 64] : null; if (x > 2.5) return z > 1.85 && z < 2.1 && ay > .6 ? LAMP0 : z > 1.6 && z < 2.1 && ay < .56 ? FRAME : P; if (x < -2.5) return z > 1.8 && z < 2.15 && ay > .76 ? RED : P;
    if (ay > .86 && z > 1.62 && z < 1.7 + Math.max(0, x + .4) * .17 + .12 * Math.sin(x * 9)) return x > 1.2 ? [255, 214, 80] : [246, 138, 40]; return P;
  }
};
function rgb(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
function mix(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }

/* Returns an array of TEX x TEX RGBA buffers, bottom slice first. Nose points along +x. */
/* marked: tells the game's shader what each texel is through its alpha. 255 paint (takes the car's colour), 238 fixed, 222 brake light, 212 lamp. */
function carLayers(id, paint, brake, marked, seg) {
  const c = CARS[id], S = SHAPE[id], P = rgb(paint), out = [];
  const n = S.layers, px = 1 / PXM, shift = S.seg > 1 ? ((seg || 0) - .5) * TEX * px : 0;
  const DARK = [22, 23, 26], GLASS = [30, 38, 47], CHROME = [196, 200, 204], RED = brake ? [255, 48, 40] : [150, 18, 22], LAMP = [250, 250, 240];
  for (let k = 0; k < n; k++) {
    const z = (k + .5) * LAYER * S.step, buf = new Uint8ClampedArray(TEX * TEX * 4);
    const put = (i, j, col) => { const o = (j * TEX + i) * 4; buf[o] = col[0]; buf[o + 1] = col[1]; buf[o + 2] = col[2]; buf[o + 3] = !marked || Math.abs(col[0] - col[2]) < 1 ? 255 : col === RED ? 222 : col === LAMP || col === LIT || col === AMBER || col[0] === 250 ? 212 : 238; };
    for (let j = 0; j < TEX; j++) for (let i = 0; i < TEX; i++) {
      const x = (i + .5 - TEX / 2) * px + shift, y = (j + .5 - TEX / 2) * px, u = x / c.length;
      if (S.box) { const col = BOX[id](x, Math.abs(y), z, P, RED); if (col) put(i, j, col); continue; }
      if (u < -.5 || u > .5) continue;
      const top = curve(S.top, u), belt = curve(S.belt, u);
      let hw = curve(S.half, u) * c.width / 2; const hw0 = hw;
      const cabin = z > belt && u > S.glass[0] && u < S.glass[1];
      if (z > belt) hw -= (z - belt) * S.tumble + (cabin ? .05 : 0);
      if (z < .32) hw -= .05;
      const ay = Math.abs(y), f = ay / hw;
      const crown = top - (z > belt ? .05 : .06) * f * f;
      let col = null;
      if (f <= 1 && z >= S.clear && z <= crown) {
        let wheel = false;
        for (const ax of S.axles) if (Math.hypot(x - ax * c.length, z - S.wheelR) < S.wheelR + .06 && ay > c.width / 2 - .30) wheel = true;
        if (wheel) continue;
        const skin = f > 1 - .11 / hw, exposed = crown - z < LAYER * 1.6;
        col = mix(P, [0, 0, 0], .10);
        if (z < .32) col = DARK;
        if (S.cladding && z < S.cladding) col = [46, 48, 51];
        if (cabin) {
          const roof = u > S.roof[0] && u < S.roof[1] && z > top - .13;
          col = GLASS;
          if (roof) {
            col = P;
            if (S.darkRoof && f < .82 && !(u > -.078 && u < -.052)) col = [26, 29, 34];
          } else if (skin && S.pillars.some(p => Math.abs(u - p) < .013)) col = S.rails ? DARK : P;
          else if (f > .86 && (u < S.roof[0] || u > S.roof[1])) col = P;          // A and C pillars
          else if (exposed) col = [52, 66, 80];
          if (skin && z < belt + .07 && !S.rails) col = CHROME;
        } else if (exposed && z > .5) col = mix(P, [255, 255, 255], .10 + .05 * (1 - f));
        if (!cabin && skin && z > .5) {
          for (const d of S.doors || (S.rails ? [.17, -.045, -.27] : [.19, -.045, -.24])) if (Math.abs(u - d) < .011) col = mix(P, [0, 0, 0], .5);
          if (z > .78 && z < .86 && (Math.abs(u - .005) < .016 || Math.abs(u + .215) < .016)) col = id === 'models' ? CHROME : mix(P, [0, 0, 0], .25);
        }
        // Faces of the car
        if (id === 'models') {
          if (u > .468 && f < .60 && z > .42 && z < .70) col = DARK;                   // the pre-2016 black nose cone
          if (u > .468 && f < .60 && z >= .63 && z < .72) col = CHROME;
          if (u > .478 && f < .85 && z < .38) col = DARK;
          if (u > .425 && f > .66 && z > .60 && z < .76) col = LAMP;
          if (u < -.463 && f > .45 && z > .76 && z < .95) col = RED;
          if (u < -.480 && f <= .45 && z > .80 && z < .88) col = CHROME;               // chrome bar between the lamps
          if (u < -.488 && f < .28 && z > .55 && z < .70) col = [235, 235, 228];
        } else if (S.front) {
          const nose = u > .5 - .16 / c.length, tail = u < -.5 + .16 / c.length;
          if (nose && f < S.grille[2] && z > S.grille[0] && z < S.grille[1]) col = z > S.grille[1] - .08 ? CHROME : DARK;
          if (u > .5 - .3 / c.length && f > S.front[2] && z > S.front[0] && z < S.front[1]) col = LAMP;
          if (tail && f > S.rear[2] && z > S.rear[0] && z < S.rear[1]) col = RED;
          if (tail && f < .24 && z > .62 && z < .76) col = [235, 235, 228];
          if (S.stripe && skin && z > S.stripe[0] && z < S.stripe[1] && u < .14) col = [70, 150, 214];
          if (S.bed && u < -.125 && u > -.475 && f < .84 && z > .8) { if (z > .9) continue; col = [52, 54, 62]; }
        } else {
          if (u > .472 && f < .62 && z > .62 && z < .92) col = DARK;
          if (u > .472 && f < .70 && z >= .84 && z < .92) col = CHROME;
          if (u > .478 && f < .13 && z > .68 && z < .84) col = CHROME;
          if (u > .43 && f > .60 && z > .77 && z < .94) col = LAMP;
          if (u > .47 && f > .62 && z > .42 && z < .54) col = [225, 225, 210];
          if (u < -.445 && f > .70 && z > .86 && z < 1.12) col = RED;                  // the L-shaped lamps
          if (u < -.45 && f > .80 && z >= 1.10 && z < 1.52) col = RED;
          if (u < -.485 && f <= .70 && z > 1.0 && z < 1.08) col = CHROME;
          if (u < -.488 && f < .26 && z > .74 && z < .90) col = [235, 235, 228];
        }
        if (S.open && u > S.open[0] && u < S.open[1] && f < .84) { const seat = Math.abs(u + .03) < .03 || Math.abs(u + .2) < .03; if (z > (seat && f > .1 ? 1.02 : .55)) continue; col = seat && z > .55 ? [196, 132, 84] : [112, 72, 56]; }
        if (S.white && cabin && col === P) col = [240, 238, 230];
        if (S.doorWhite && (skin && !cabin && z > .4 && u > -.24 && u < .18 || cabin && col === P)) col = [236, 240, 247];
        if (S.sign === 'taxi' && skin && !cabin && z > .70 && z < .86 && u > -.35 && u < .3) col = (Math.floor(u * 40) + Math.floor(z * 14)) & 1 ? [30, 31, 36] : [240, 240, 232];
        const t = z / c.height, shade = t < .34 ? .62 : t < .62 ? .86 : 1.08;
        if (col !== LAMP && col !== RED) col = col.map(v => v * (skin ? shade : shade * 1.03));
      }
      // Door mirrors
      const mu = S.glass[1] - .055;
      if (Math.abs(u - mu) < .016 && ay > c.width / 2 - .12 && ay < c.width / 2 + .10 && z > belt - .04 && z < belt + .13) col = mix(P, [0, 0, 0], .15);
      if (S.wing && u < -.455 && ay < .82 && z > 1.02 && z < 1.11 || S.wing && u < -.46 && Math.abs(ay - .6) < .05 && z > .9 && z < 1.05) col = [28, 29, 33];
      if (S.sign && z > 1.43 && z < 1.43 + (S.sign === 'bar' ? .14 : .2) && Math.abs(u + .05) < (S.sign === 'bar' ? .022 : .024) && ay < (S.sign === 'bar' ? .58 : .34)) col = S.sign === 'bar' ? [58, 62, 78] : [250, 236, 190];
      if (S.fins && u < -.3 && u > -.495 && z > .9 && z < .98 + (-.3 - u) * 1.35 && Math.abs(ay - hw0 + .09) < .075) col = u < -.475 && z > 1 ? RED : P;
      if (S.rails && u > -.38 && u < .02 && z > top - .10 && z < top + .06) {
        const e = c.width / 2 - (top - belt) * S.tumble - .10;
        if (Math.abs(ay - e) < .055) col = [30, 31, 34];
      }
      if (col) put(i, j, col);
    }
    out.push(buf);
  }
  return out;
}

/* Wheel slices, seen from above: a horizontal cut through a tyre is a rectangle whose length varies with height. */
function wheelLayers(id) {
  const R = SHAPE[id].wheelR, out = [], px = 1 / PXM;
  for (let k = 0; k < Math.ceil(2 * R / LAYER); k++) {
    const z = (k + .5) * LAYER, half = Math.sqrt(Math.max(0, R * R - (z - R) ** 2)), rim = Math.sqrt(Math.max(0, (R * .68) ** 2 - (z - R) ** 2));
    const buf = new Uint8ClampedArray(TEX * TEX * 4);
    for (let j = 0; j < TEX; j++) for (let i = 0; i < TEX; i++) {
      const x = Math.abs((i + .5 - TEX / 2) * px), y = Math.abs((j + .5 - TEX / 2) * px);
      if (x > half || y > .125) continue;
      const v = x < rim && y > .08 ? (Math.abs(x) < .05 || k % 3 ? 176 : 92) : 26, o = (j * TEX + i) * 4;
      buf[o] = v; buf[o + 1] = v; buf[o + 2] = v + 3; buf[o + 3] = 255;
    }
    out.push(buf);
  }
  return out;
}

root.Cars = { CARS, OWN, FLEET, TIERS, CASH, odds, ARCADE, SHAPE, LAYER, TEX, PXM, MPH, step, newState, timeTo60, accelAt, carLayers, wheelLayers };
if (typeof module !== 'undefined') module.exports = root.Cars;
})(typeof window !== 'undefined' ? window : globalThis);
