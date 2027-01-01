// node tools/test_physics.js : the real specs must hold, and the arcade layer must be quicker yet keep the cars different.
const C = require('../cars.js'), dt = 1 / 120, dry = { grip: 1, drag: 0 }, lake = { grip: .95, drag: .03 }, shore = { grip: .7, drag: 9 }, snow = { grip: .6, drag: .55, snow: true };
let bad = 0; const out = {};
const check = (n, got, lo, hi) => { const ok = got >= lo && got <= hi; if (!ok) bad++; console.log((ok ? 'ok  ' : 'FAIL'), n, got.toFixed(2), `[${lo.toFixed(1)}..${hi.toFixed(1)}]`); };
const run = (c, s, inp, surf, sec, until) => { let t = 0; for (; t < sec && !(until && until(s)); t += dt) C.step(s, c, { gas: 0, brake: 0, steer: 0, ...inp }, surf, dt); return t; };
for (const [id, c] of Object.entries(C.CARS)) {
  console.log(c.name); const o = out[id] = {}, road = c.boat ? lake : dry;
  if (c.zeroSixty) check(' real-spec 0-60 s', C.timeTo60(c), c.zeroSixty - .1, c.zeroSixty + .1);
  let s = C.newState(0, 0, 0); o.t60 = run(c, s, { gas: 1 }, road, 20, s => s.v >= 60 * C.MPH); if (c.zeroSixty && c.topMph > 60) check(' arcade 0-60 s', o.t60, 1.5, c.zeroSixty * (c.boat ? .85 : .7));
  s = C.newState(0, 0, 0); o.snow = run(c, s, { gas: 1 }, snow, 20, s => s.v >= 40 * C.MPH); if (c.boat) { const b = C.newState(0, 0, 0); b.vx = 15; run(c, b, { gas: 1 }, shore, 6); check(' stuck on land, m/s', b.v, 0, 2.5); } else if (c.zeroSixty) check(' 0-40 on snow s', o.snow, .8, 7);
  s = C.newState(0, 0, 0); s.vx = 25; const turn = run(c, s, { gas: 1, steer: 1 }, road, 6, s => s.h >= Math.PI / 2); check(' 90 degree turn at 56 mph, s', turn, .8, c.boat ? 4.5 : 2.6);
  s = C.newState(0, 0, 0); s.vx = 22; let slip = 0; for (let t = 0; t < 1.6; t += dt) { C.step(s, c, { gas: 1, brake: 0, steer: 1, hand: true }, road, dt); slip = Math.max(slip, s.slip); }
  o.drift = slip; check(' drift sideways m/s', slip, 5, 22); check(' speed kept in drift', Math.hypot(s.vx, s.vy) / 22, .6, c.boat ? 1.7 : 1.5);
  run(c, s, { gas: 1 }, road, 1.5); check(' straightens after drift', s.slip, 0, 1.2);
  s = C.newState(0, 0, 0); s.vx = 20; let ok = 1; for (let i = 0; i < 2400; i++) { C.step(s, c, { gas: .5, brake: 0, steer: Math.sin(i / 40), hand: i % 300 < 80, boost: i % 500 < 100 }, i % 700 < 200 ? snow : road, dt); if (!isFinite(s.x + s.y + s.h)) ok = 0; }
  check(' stays finite', ok, 1, 1);
}
check('Tesla is quicker by, s', out.crv.t60 - out.models.t60, .8, 5); check('Tesla slides wider by', out.models.drift - out.crv.drift, -1, 12); check('CR-V no slower on snow', out.models.snow - out.crv.snow, -1.2, 9);
process.exit(bad ? 1 : 0);
