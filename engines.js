/* Engine voices. Every engine is built one cylinder at a time: each firing is a push of pressure and a puff of noise, sent down an exhaust pipe.
   The result is a short loop for each of four engine speeds; sound.js plays and blends them and changes gear. No audio in here, so node can test it (tools/test_engines.js). */
(function (root) {
'use strict';
const even = n => Array.from({ length: n }, (_, i) => i / n);
/* fire: when each cylinder fires, as a share of the cycle. stroke: turns of the crank per cycle. idle and red: turns a minute. pipe: pitch of the exhaust in Hz, ring: how long it rings
   body: resonances [Hz, width, amount]. sharp: how sudden a firing is. air: noise in the exhaust. knock: clatter of a diesel. rough: how uneven the firings are. drive: how hard it growls
   gears, quick: seconds for a gear change. hold: how far it revs before changing gear. turbo: whistle. pops: crackle when you let go. out: loudness */
const ENGINES = {
  hybrid: { fire: even(4), stroke: 2, idle: 1000, red: 5600, pipe: 118, ring: .45, body: [[190, 1.2, .8], [520, 1, .35]], sharp: .5, air: .30, knock: 0, rough: .05, drive: 1.3, gears: 5, quick: .34, hold: .72, out: .8, electric: true },
  four: { fire: even(4), stroke: 2, idle: 850, red: 6400, pipe: 132, ring: .55, body: [[230, 1.4, .9], [680, 1.2, .5]], sharp: .7, air: .34, knock: 0, rough: .07, drive: 1.9, gears: 5, quick: .28, hold: .84, out: .95 },
  six: { fire: even(6), stroke: 2, idle: 750, red: 6800, pipe: 104, ring: .62, body: [[165, 1.3, 1], [470, 1.5, .7], [1250, 1.4, .3]], sharp: .75, air: .28, knock: 0, rough: .05, drive: 2.2, gears: 6, quick: .2, hold: .9, pops: .5, out: 1 },
  eight: { fire: [0, .115, .255, .375, .49, .635, .745, .88], stroke: 2, idle: 650, red: 5600, pipe: 72, ring: .7, body: [[92, 1.1, 1.3], [240, 1.2, .8], [620, 1, .4]], sharp: .8, air: .4, knock: 0, rough: .16, drive: 2.7, gears: 4, quick: .3, hold: .88, pops: .9, out: 1.15 },
  light: { fire: even(4), stroke: 2, idle: 750, red: 3900, pipe: 92, ring: .45, body: [[150, 1, 1], [420, 1.4, .5]], sharp: .8, air: .34, knock: .55, rough: .09, drive: 2, gears: 6, quick: .34, hold: .84, turbo: .6, out: 1.05 },
  truck: { fire: even(6), stroke: 2, idle: 560, red: 2200, pipe: 58, ring: .6, body: [[78, .9, 1.4], [190, 1.1, .9], [510, 1.2, .35]], sharp: .8, air: .42, knock: .5, rough: .08, drive: 2.6, gears: 7, quick: .5, hold: .9, turbo: 1, out: 1.2, brakes: true },
  tractor: { fire: [0, .27, .5, .78], stroke: 2, idle: 480, red: 1900, pipe: 66, ring: .66, body: [[88, 1, 1.4], [260, 1.3, .8]], sharp: .95, air: .5, knock: .7, rough: .2, drive: 2.4, gears: 3, quick: .55, hold: .8, out: 1.15 },
  twin: { fire: [0, .4375], stroke: 2, idle: 820, red: 5200, pipe: 84, ring: .66, body: [[105, 1, 1.3], [290, 1.3, .9], [900, 1.2, .3]], sharp: .95, air: .44, knock: 0, rough: .17, drive: 2.9, gears: 5, quick: .24, hold: .8, pops: .8, out: 1.1 },
  sport: { fire: even(4), stroke: 2, idle: 1500, red: 13500, pipe: 190, ring: .55, body: [[340, 1.2, .8], [980, 1.4, .8], [2300, 1.5, .3]], sharp: .8, air: .22, knock: 0, rough: .04, drive: 2.4, gears: 6, quick: .1, hold: .92, pops: .6, out: .9 },
  buzz: { fire: even(2), stroke: 1, idle: 1700, red: 8200, pipe: 210, ring: .75, body: [[300, 2, 1], [760, 2, .9], [1700, 1.6, .4]], sharp: .9, air: .46, knock: 0, rough: .15, drive: 2.5, gears: 1, quick: .2, hold: 1, out: .9 },
  moped: { fire: [0], stroke: 1, idle: 1500, red: 7200, pipe: 260, ring: .72, body: [[420, 2, 1], [1100, 2, .6]], sharp: .95, air: .44, knock: 0, rough: .15, drive: 1.9, gears: 2, quick: .2, hold: .9, out: .7 },
  putt: { fire: [0], stroke: 2, idle: 330, red: 1100, pipe: 120, ring: .6, body: [[150, 1, 1.2], [480, 1.6, .9]], sharp: 1, air: .6, knock: .2, rough: .24, drive: 2, gears: 2, quick: .5, hold: .9, out: 1 },
  marine: { fire: [0, .12, .25, .37, .5, .63, .75, .88], stroke: 2, idle: 700, red: 5200, pipe: 64, ring: .5, body: [[84, 1, 1.4], [210, .9, .9], [700, .8, .5]], sharp: .7, air: .75, knock: 0, rough: .2, drive: 2.3, gears: 1, quick: .2, hold: 1, out: 1.1 }
};
// who sounds like what. ev, cart, bells and none have no cylinders
const VOICES = { models: 'ev', crv: 'hybrid', hatch: 'four', sedan: 'four', minivan: 'six', taxi: 'four', coupe: 'six', convertible: 'six', police: 'eight', pickup: 'eight', classic: 'eight', monster: 'eight', pumpkin: 'eight', shopcart: 'eight', van: 'light', ambulance: 'light', icecream: 'light', cowvan: 'light', bus: 'truck', schoolbus: 'truck', plow: 'truck', garbage: 'truck', fire: 'truck', dumper: 'truck', float: 'tractor', tractor: 'tractor', digger: 'tractor', roller: 'tractor', resurfacer: 'light', oldfire: 'tractor', cruiser: 'twin', sportbike: 'sport', moped: 'moped', snowmobile: 'buzz', jetski: 'buzz', boat: 'marine', runabout: 'putt', rover: 'cart', ballcart: 'cart', sleigh: 'bells', bicycle: 'none', foot: 'none' };
/* No two models of a voice are exactly alike: a few per cent higher or lower, heavier ones lower */
function pitch(id, mass) { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 997; return (.94 + h / 997 * .12) * Math.max(.9, Math.min(1.1, Math.pow(1800 / (mass || 1800), .05))); }
/* One seamless loop of an engine at a steady speed. Returns { data, rpm } */
function render(E, rpm, rate, secs) {
  const P = E.stroke * 60 / rpm, K = Math.max(3, Math.round((secs || .9) / P)), n = Math.round(K * P * rate), per = n / K, x = new Float32Array(n); let s = 99 + Math.round(rpm); const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const gap = per / E.fire.length, hit = Math.max(3, gap * (.34 - E.sharp * .16)), puff = gap * .42, lean = E.fire.map(() => 1 + (rnd() - .5) * E.rough * 2.4), snap = rate * .0013;
  for (let c = 0; c < K; c++) E.fire.forEach((f, j) => {
    const a = (c + f) * per + (rnd() - .5) * E.rough * gap * .09, k = lean[j] * (1 + (rnd() - .5) * E.rough * 1.6), L = Math.ceil(gap * 2.2), o = Math.ceil(a); let low = 0;
    for (let i = 0; i < L; i++) { const t = o + i - a, w = rnd() * 2 - 1; low += (w - low) * .42; const rise = 1 - Math.exp(-t / (hit * .14 + 1)); x[((o + i) % n + n) % n] += k * (rise * Math.exp(-t / hit) - .36 * Math.exp(-((t - hit * 2.6) ** 2) / (hit * hit * 1.6)) + low * E.air * 1.5 * rise * Math.exp(-t / puff) + (E.knock ? E.knock * .8 * w * Math.exp(-t / snap) * Math.exp(-1 / (1 + i)) : 0)); }
  });
  // the exhaust: a pipe that answers with its own pitch, then the body of the car. The loop goes round twice, so its end runs into its start
  const D = Math.max(2, Math.round(rate / E.pipe / 2)), line = new Float32Array(D), y = new Float32Array(n), B = E.body.map(([f, q, g]) => { const w = 2 * Math.PI * f / rate, al = Math.sin(w) / (2 * q), a0 = 1 + al; return { b: al / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - al) / a0, g: g * 2.2, x1: 0, x2: 0, y1: 0, y2: 0 }; });
  let p = 0, lp = 0, dc = 0, soft = 0, dull = 0, low2 = 0; const low9 = 1 - Math.exp(-2 * Math.PI * 260 / rate), mid9 = 1 - Math.exp(-2 * Math.PI * 900 / rate), cut = 1 - Math.exp(-2 * Math.PI * 1500 / rate), hp = 1 - Math.exp(-2 * Math.PI * 28 / rate), top = 1 - Math.exp(-2 * Math.PI * 5200 / rate); for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) {
    lp += (line[p] - lp) * cut; const v = x[i] - lp * E.ring; line[p] = v; p = (p + 1) % D; let q = v * .55; for (const b of B) { const z = b.b * (v - b.x2) - b.a1 * b.y1 - b.a2 * b.y2; b.x2 = b.x1; b.x1 = v; b.y2 = b.y1; b.y1 = z; q += z * b.g; } dc += (q - dc) * hp; q -= dc; dull += (q - dull) * low9; low2 += (q - low2) * mid9; q = q * .3 + (q - dull) * 1.5 + (q - low2) * 1.6; soft += (q - soft) * top; y[i] = soft; }      // lift the growl over the hum, so it also carries on small speakers
  const size = () => { let e = 0; for (const v of y) e += v * v; return Math.sqrt(e / n) || 1; }; let m = size(); for (let i = 0; i < n; i++) y[i] = Math.tanh(y[i] / m * .5 * E.drive) ; let mean = 0; for (const v of y) mean += v / n; for (let i = 0; i < n; i++) y[i] -= mean; m = size(); for (let i = 0; i < n; i++) y[i] *= .25 / m;
  return { data: y, rpm: E.stroke * 60 * K * rate / n };
}
const steps = E => [0, 1, 2, 3].map(i => E.idle * 1.15 * Math.pow(E.red * .86 / (E.idle * 1.15), i / 3));      // the four speeds that are rendered
/* The gearbox. top: the vehicle's top speed in m/s. go() returns how the engine turns now; shift is 1 at the start of a gear change and 0 at the end of it */
function Box(E, top) {
  const n = E.gears, tops = [0]; for (let i = 1; i <= n; i++) tops.push(Math.max(4, top) * Math.pow(i / n, n > 2 ? 1.25 : 1)); const B = { gear: 1, rpm: E.idle, shift: 0, up: 0, lock: 0, changes: 0, tops };
  B.go = (v, load, boost, dt) => {
    let what = ''; const at = g => v / tops[g] * E.red * .97; B.lock -= dt; B.shift = Math.max(0, B.shift - dt / E.quick);
    if (B.lock < 0 && B.shift <= 0) { const late = E.red * Math.min(.97, boost ? E.hold + .1 : E.hold * (.60 + .40 * load)); if (B.gear < n && at(B.gear) > late) { B.gear++; what = 'up'; } else if (B.gear > 1 && at(B.gear - 1) < late * (.60 + .18 * load)) { B.gear--; what = 'down'; } if (what) { B.shift = 1; B.up = what === 'up' ? 1 : -1; B.lock = E.quick + .35; B.changes++; } }
    const slip = E.idle + (E.red - E.idle) * load * .34, want = Math.min(E.red * (boost ? 1.04 : 1), Math.max(slip * Math.max(0, 1 - v / (tops[1] * 1.1)) + E.idle * Math.min(1, v / tops[1] / 1.1), at(B.gear), E.idle)), blip = B.shift > .35 && B.up < 0 ? 1.1 : 1;
    B.rpm += (want * blip - B.rpm) * Math.min(1, dt * (B.shift > 0 ? 3.2 / E.quick : 9)); return what;
  };
  return B;
}
root.Engines = { ENGINES, VOICES, render, steps, Box, pitch }; if (typeof module !== 'undefined') module.exports = root.Engines;
})(typeof window !== 'undefined' ? window : globalThis);
