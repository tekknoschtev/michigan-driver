// node tools/test_siren.js : an ambulance drives through traffic. Cars must make room, then carry on.
global.window = {}; require('../data/main.js'); require('../heights.js')(window.MAP); const C = require('../cars.js'), make = require('../traffic.js'); let bad = 0;
const check = (n, v, lo, hi) => { const ok = v >= lo && v <= hi; if (!ok) bad++; console.log((ok ? 'ok  ' : 'FAIL'), n, +v.toFixed(2), `[${lo}..${hi}]`); };
function run(on, px, py, s0) {
  let seed = s0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, net = make(window.MAP, C.CARS, rnd), cars = [], kinds = ['hatch', 'sedan', 'crv', 'pickup', 'bus']; let slip = 0, clock = 0, d = 0, over = 0, gave = 0, long = 0, lap = 0, n = 0, still = 0, hero = null, T = 0; const dt = 1 / 30;
  const ob = t => ({ x: t.x, y: t.y, h: t.h, v: t.v, L: C.CARS[t.kind].length / 2 - C.CARS[t.kind].width / 2, w: C.CARS[t.kind].width / 2, ref: t, t }), free = q => cars.every(o => Math.hypot(o.x - q.x, o.y - q.y) > 14);
  for (let f = 0; f < 30 * 60; f++) {
    clock += dt; if (!hero || !cars.includes(hero) || Math.hypot(hero.x - px, hero.y - py) > 420) { if (hero && cars.includes(hero)) { net.drop(hero); cars.splice(cars.indexOf(hero), 1); } hero = net.spawn('ambulance', px, py, 60, 350, free); if (hero) { hero.siren = on; cars.push(hero); } }
    while (cars.length < 55) { const t = net.spawn(kinds[Math.floor(rnd() * 5)], px, py, 0, 400, free); if (!t) break; cars.push(t); }
    const s = on ? cars.filter(t => t.siren).map(t => ({ x: t.x, y: t.y, h: t.h, v: t.v, ref: t })) : []; for (const t of net.step(cars, dt, clock, cars.map(ob), () => {}, s)) { net.drop(t); cars.splice(cars.indexOf(t), 1); }
    for (let i = cars.length - 1; i >= 0; i--) if (Math.hypot(cars[i].x - px, cars[i].y - py) > 450) { net.drop(cars[i]); cars.splice(i, 1); }
    if (hero && cars.includes(hero)) { d += hero.v * dt; T += dt; if (hero.v < .5) still += dt; for (const o of cars) if (o !== hero && Math.hypot(o.x - hero.x, o.y - hero.y) < 1.7) over++; }
    for (const t of cars) if (t.yieldT && f % 5 === 0) for (const o of cars) if (o !== t && !o.siren && Math.cos(o.h - t.h) > .9) { const dx = o.x - t.x, dy = o.y - t.y, u = dx * Math.cos(t.h) + dy * Math.sin(t.h), v = dy * Math.cos(t.h) - dx * Math.sin(t.h); if (Math.abs(u) < 3.9 && Math.abs(v) < 1.5) lap += 5; }
    for (const t of cars) { n++; if (t.was) { const x = t.x - t.was[0], y = t.y - t.was[1], across = Math.abs(y * Math.cos(t.h) - x * Math.sin(t.h)), on = Math.abs(x * Math.cos(t.h) + y * Math.sin(t.h)); if (t.yieldT) slip = Math.max(slip, across - on * .25); } t.was = [t.x, t.y]; if (t.yieldT) { gave++; } long = Math.max(long, t.yieldT ? clock - t.since : 0); if (!isFinite(t.x + t.y + t.lat)) bad++; }
  }
  return { mph: d / T * 2.237, still: still / T, over: over / (T * 30), gave: gave / n, lap: lap / Math.max(1, gave), long, slip: slip / dt };
}
const sum = R => { const o = {}; for (const k in R[0]) o[k] = k === 'long' || k === 'slip' ? Math.max(...R.map(r => r[k])) : R.reduce((q, r) => q + r[k], 0) / R.length; return o; };
const [x, y] = [+process.argv[2] || 0, +process.argv[3] || 600], seeds = [11, 222, 3333, 44444, 555555, 6666666], a = sum(seeds.map(s => run(false, x, y, s))), b = sum(seeds.map(s => run(true, x, y, s)));
console.log('at', x, y, 'without siren', a.mph.toFixed(1), 'mph, with', b.mph.toFixed(1)); check('faster with a siren, times', b.mph / a.mph, 1.15, 9); check('share standing still', b.still, 0, .12); check('touching others', b.over, 0, .03); check('cars overlapping while they make room', b.lap, 0, .02); check('share of cars making room', b.gave, .002, .4); check('sliding sideways, m/s', b.slip, 0, .45); check('longest wait for it, s', b.long, 0, 15);
process.exit(bad ? 1 : 0);
