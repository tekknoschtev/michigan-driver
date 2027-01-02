/* The railroad: where the tracks run, what rolls on them, when the crossing gates close, and how it all sounds.
   Every engine and car is an original sprite stack, drawn once in here as slices. No drawing on screen in here, so node can test it (tools/test_trains.js). */
(function (root) {
'use strict';
const TEX = 64, PXM = 10, SCALE = 1.3, STEP = .21, LENGTH = 15.8, SPACE = 16.7;      // a stack is two textures long, and 13 cm of car per pixel
const WARN = 17, DROP = 2.5, FALL = 4, AFTER = 1.5;   // seconds: lights before the train gets there, lights before the arms move, arms coming down, and lights after it has gone

/* ---------- what rolls ---------- */
const KINDS = { engine: 4.7, sleek: 4.4, boxcar: 4.6, hopper: 4.6, tank: 4.4, stack: 5.9, gondola: 3.4, rack: 5.5, coach: 4.3 };      // heights in metres
const PAINT = {
  engine: [[.20, .34, .58], [.72, .24, .20], [.24, .42, .34], [.92, .58, .20]], sleek: [[.86, .89, .95]], coach: [[.84, .88, .94]], boxcar: [[.60, .30, .22], [.30, .42, .60], [.80, .62, .28], [.34, .48, .40], [.70, .68, .66], [.52, .26, .28]],
  hopper: [[.74, .74, .76], [.60, .62, .64], [.82, .78, .66], [.44, .50, .58]], tank: [[.16, .17, .21], [.88, .89, .92], [.24, .26, .31]], stack: [[.80, .34, .24], [.24, .46, .70], [.26, .56, .46], [.88, .66, .24], [.72, .72, .76], [.46, .32, .56]], gondola: [[.30, .30, .36], [.48, .30, .24], [.26, .38, .46]], rack: [[.86, .84, .78], [.78, .80, .84]] };
const UNDER = [34, 35, 42], GRIME = [58, 58, 68], WALK = [84, 86, 98], GLASS = [40, 54, 72], BAND = [255, 206, 92], LAMP = [250, 250, 240], STEEL = [150, 154, 166], W = [255, 255, 255], SHADE = [214, 214, 214], DEEP = [172, 172, 172];      // pure greys take the paint colour, the rest stay as they are
const truck = (x, ay, z, at) => z < 1.05 && ay < 1.3 && Math.abs(Math.abs(x) - at) < 1.9 ? (ay > .6 && Math.abs(Math.abs(Math.abs(x) - at) - .95) < .5 && z < .95 ? GRIME : ay < 1.15 ? UNDER : null) : null;
const ART = {                                         // x: metres ahead of the middle, ay: metres to the side, z: metres above the rails
  engine(x, ay, z) {                                  // a freight engine: long hood, cab, short nose
    const t = truck(x, ay, z, 5); if (t) return t; if (Math.abs(x) < 2.5 && z > .45 && z < 1.4 && ay < 1.25) return GRIME; if (z < 1.15) return null;
    if (z < 1.6) return ay > 1.5 || Math.abs(x) > 7.8 ? null : ay > 1.34 || Math.abs(x) > 7.6 ? BAND : WALK;
    if (x > 3.7 && x < 6) { if (ay > 1.48 || z > 4.45 - ay * ay * .12) return null; if (z > 3.1 && z < 3.95 && (x > 5.75 && ay > .2 && ay < 1.25 || ay > 1.3 && x > 4.1 && x < 5.5)) return GLASS; return z > 4.2 ? SHADE : z < 2 ? BAND : W; }
    if (x >= 6) { if (x > 7.25 || ay > .95 || z > 3.05 - (x - 6) * .12) return null; return x > 7.05 && z > 2.5 && z < 2.85 && ay > .1 && ay < .5 ? LAMP : z < 2 ? BAND : W; }
    if (x < -7.3) return null; const wing = x < -4.6 && z > 3.4; if (ay > (wing ? 1.42 : 1.08) || z > (wing ? 4.35 : 4.15)) return null;
    if (z > 4 && ay < .6 && (Math.abs(x + 5.9) < .6 || Math.abs(x + 3.1) < .55 || Math.abs(x - .4) < .3)) return UNDER; if (x < -7.1 && z > 2.6 && z < 3 && ay < .35) return LAMP; if (z > 4) return SHADE; if (ay > .95 && z > 2.3 && z < 3.3 && (x + 9) % 1.3 < .16) return DEEP; return z < 2 ? BAND : W;
  },
  sleek(x, ay, z) {                                   // a passenger engine, with a sloping nose
    const t = truck(x, ay, z, 5); if (t) return t; if (z < .6 || ay > 1.48 - Math.max(0, x - 6.6) * .25 || x < -7.8) return null; const nose = 7.8 - Math.max(0, z - 1.9) * .85; if (x > nose || z > 4.3 - ay * ay * .16) return null; if (z < 1) return GRIME;
    if (z > 2.75 && z < 3.7 && (x > nose - .45 && ay > .1 || x > 4.5 && x < 5.5 && ay > 1.3)) return GLASS; if (x > nose - .3 && z > 1.6 && z < 1.95 && ay > .6) return LAMP; if (z > 4 && ay < .6 && Math.abs((x + 20) % 2.6 - 1.3) < .6 && x < 3) return UNDER; if (z > 1.5 && z < 2.1) return [44, 92, 164]; return z > 2.1 && z < 2.3 ? [226, 84, 72] : W;
  },
  coach(x, ay, z) {
    const t = truck(x, ay, z, 5.2); if (t) return t; if (z < .7 || Math.abs(x) > 7.85 || ay > 1.5 || z > 4.2 - ay * ay * .18) return null; if (z < 1) return GRIME; if (Math.abs(x) > 7.65 && ay < .5 && z < 3.1) return UNDER;
    if (ay > 1.34 && z > 2.35 && z < 3.15 && Math.abs(x) < 6.1 && (x + 7.02) % 1.56 < 1.2) return GLASS; if (ay > 1.34 && Math.abs(Math.abs(x) - 6.85) < .45 && z > 1.2 && z < 3.3) return SHADE; if (z > 1.5 && z < 2.1) return [44, 92, 164]; return z > 2.1 && z < 2.3 ? [226, 84, 72] : z > 3.9 ? SHADE : W;
  },
  boxcar(x, ay, z) {
    const t = truck(x, ay, z, 5.6); if (t) return t; if (z < 1.05 || Math.abs(x) > 7.8 || ay > 1.48 || z > 4.5 - ay * ay * .08) return null; if (z < 1.25) return GRIME; if (z > 4.25) return (x + 8) % 1.6 < .2 ? SHADE : STEEL;
    if (ay > 1.34 && Math.abs(x) < 1.5) return Math.abs(Math.abs(x) - 1.42) < .1 || z < 1.5 ? DEEP : SHADE; return ay > 1.34 && (x + 8) % 1.1 < .15 ? SHADE : W;
  },
  hopper(x, ay, z) {                                  // grain: sloping ends, chutes below, a rounded roof
    const t = truck(x, ay, z, 5.6); if (t) return t; if (z < .6) return null; if (z < 2.1) { if (z > 1.1 && z < 1.35 && ay < 1.3 && Math.abs(x) < 7.8) return GRIME; return Math.abs((x + 7.2) % 3.6 - 1.8) < .5 + (z - .6) * .9 && Math.abs(x) < 5.6 && ay < .9 + z * .25 ? DEEP : null; }
    if (Math.abs(x) > Math.min(7.5, 5.4 + (z - 2.1) * 2.2) || ay > 1.48 || z > 4.5 - ay * ay * .22) return null; if (z > 4.3 && ay < .3) return GRIME; return ay > 1.3 && (x + 8) % 1.25 < .16 ? DEEP : z > 4.1 ? SHADE : W;
  },
  tank(x, ay, z) {
    const t = truck(x, ay, z, 5.6); if (t) return t; if (z > 1 && z < 1.3 && ay < 1.2 && Math.abs(x) < 7.8) return GRIME; if (Math.abs(x) < .6 && ay < .55 && z > 3.9 && z < 4.4) return DEEP; const r = Math.hypot(ay, z - 2.6), m = 1.42 - Math.max(0, Math.abs(x) - 6.6) * .7; if (Math.abs(x) > 7.5 || r > m) return null;
    return Math.abs(Math.abs(x) - 3.6) < .12 ? DEEP : z > 3.7 ? SHADE : W;
  },
  stack(x, ay, z) {                                   // two containers in a well
    const t = truck(x, ay, z, 6.3); if (t) return t; if (z < .45) return null; if (z < 1.3 && ay > 1.32 && ay < 1.5 && Math.abs(x) < 7.8) return [196, 160, 80]; if (Math.abs(x) > 6 || ay > 1.28) return null; if (z > 3.1 && z < 3.3 || z > 5.8) return null; if (z < .6) return GRIME;
    const end = Math.abs(x) > 5.8, rib = (x + 8) % .55 < .16; return z > 5.55 || end ? SHADE : rib && ay > 1.15 ? DEEP : W;
  },
  gondola(x, ay, z) {                                 // open, with a heap of scrap
    const t = truck(x, ay, z, 5.6); if (t) return t; if (z < 1.05 || Math.abs(x) > 7.7 || ay > 1.48) return null; if (z < 1.3) return GRIME; if (ay > 1.32 || Math.abs(x) > 7.5) return z < 2.75 ? ((x + 8) % 1.25 < .16 ? DEEP : W) : null;
    const h = 2.1 + (Math.sin(x * 1.7) + Math.sin(x * .9 + 2)) * .28 + (1 - ay) * .45; return z < h ? (Math.sin(x * 7.3 + ay * 11 + z * 9) > .35 ? [128, 84, 66] : [92, 80, 84]) : null;
  },
  rack(x, ay, z) {                                    // new cars on their way from the plant
    const t = truck(x, ay, z, 5.8); if (t) return t; if (z < 1.05 || Math.abs(x) > 7.8 || ay > 1.5 || z > 5.35 - ay * ay * .12) return null; if (z < 1.3) return GRIME; if (z > 5.1) return STEEL; if (ay > 1.36) return (x + 8) % 1.95 < .18 || z < 1.9 || Math.abs(z - 3.3) < .12 ? SHADE : Math.floor((x + 8) / .26) % 2 ? [164, 168, 180] : [140, 144, 158]; return W;
  } };
const LAYERS = {}; for (const k in KINDS) LAYERS[k] = Math.ceil(KINDS[k] / STEP);
/* The slices of one half of a car, bottom first: seg 0 is the back, 1 the front. Alpha tells the game what a pixel is, as in cars.js: 255 paint, 238 fixed, 212 lamp */
function slices(kind, seg) {
  const out = []; for (let k = 0; k < LAYERS[kind]; k++) { const d = new Uint8Array(TEX * TEX * 4); for (let j = 0; j < TEX; j++) for (let i = 0; i < TEX; i++) { const c = ART[kind](((i + .5 - TEX / 2) / PXM + (seg - .5) * TEX / PXM) * SCALE, Math.abs((j + .5 - TEX / 2) / PXM) * SCALE, (k + .5) * STEP); if (c) d.set([c[0], c[1], c[2], c === LAMP ? 212 : c[0] === c[1] && c[1] === c[2] ? 255 : 238], (j * TEX + i) * 4); } out.push(d); } return out;
}

/* ---------- the railroad itself ---------- */
function Railroad(M, high, rand) {
rand = rand || Math.random; const CELL = 24;
const lines = (M.tracks || []).map(([name, q], id) => { const p = [], s = [0]; for (let i = 0; i < q.length; i += 2) { const l = p[p.length - 1]; if (l && Math.hypot(q[i] - l[0], q[i + 1] - l[1]) < .2) continue; if (l) s.push(s[s.length - 1] + Math.hypot(q[i] - l[0], q[i + 1] - l[1])); p.push([q[i], q[i + 1]]); } return { id, name, p, s, len: s[s.length - 1] }; });
const at = (L, d) => { let a = 0, b = L.s.length - 1; while (a < b - 1) { const m = a + b >> 1; L.s[m] <= d ? a = m : b = m; } const k = (d - L.s[a]) / (L.s[b] - L.s[a]), P = L.p[a], Q = L.p[b]; return [P[0] + (Q[0] - P[0]) * k, P[1] + (Q[1] - P[1]) * k]; };
const nearest = (L, x, y) => { let best = 1e9, s = 0; for (let i = 1; i < L.p.length; i++) { const a = L.p[i - 1], b = L.p[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))), d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y); if (d < best) { best = d; s = L.s[i - 1] + (L.s[i] - L.s[i - 1]) * t; } } return [best, s]; };
const cells = new Map(); for (const L of lines) for (let i = 1; i < L.p.length; i++) { const a = L.p[i - 1], b = L.p[i], n = Math.ceil((L.s[i] - L.s[i - 1]) / 8), seen = new Set(); for (let k = 0; k <= n; k++) { const X = Math.floor((a[0] + (b[0] - a[0]) * k / n) / CELL), Y = Math.floor((a[1] + (b[1] - a[1]) * k / n) / CELL); for (let u = X - 1; u <= X + 1; u++) for (let v = Y - 1; v <= Y + 1; v++) { const q = u + ',' + v; if (seen.has(q)) continue; seen.add(q); let c = cells.get(q); if (!c) cells.set(q, c = []); c.push([a[0], a[1], b[0], b[1]]); } } }
/* How far to the closest track, up to some 20 metres away */
const gap = (x, y) => { let best = 99; for (const [ax, ay, bx, by] of cells.get(Math.floor(x / CELL) + ',' + Math.floor(y / CELL)) || []) { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y)); } return best; };
/* The crossings. Each knows where it is along every track, and where its two posts stand: [x, y, heading of the arm, its length] */
const gates = (high.gates || []).map(g => {
  const sin = Math.max(.4, Math.abs(Math.sin(g.h - g.rh))), cot = Math.min(1.2, Math.abs(Math.cos(g.h - g.rh)) / sin), c = Math.cos(g.rh), s = Math.sin(g.rh), along = g.pts.map(p => (p[0] - g.x) * c + (p[1] - g.y) * s), half = g.w / 2, room = 3.3 / sin + half * cot, lo = Math.min(...along) - room, hi = Math.max(...along) + room;
  const post = q => { const u = q > 0 ? lo : hi, r = half + 1.1; return { x: g.x + c * u + s * q * r, y: g.y + s * u - c * q * r, h: g.rh + q * Math.PI / 2, face: q > 0 ? g.rh + Math.PI : g.rh, long: (g.one ? g.w : half) + .8 }; };
  const on = []; for (const L of lines) for (const p of g.pts) { const [d, q] = nearest(L, ...p); if (d < 1 && !on.some(o => o[0] === L.id && Math.abs(o[1] - q) < 30)) on.push([L.id, q]); }
  return { ...g, lo, hi, along: on, posts: g.one ? [post(1)] : [post(1), post(-1)], on: false, t: 0, arm: 0, clear: 9 };
});
let train = null, due = 20 + rand() * 25; const pick = l => l[Math.floor(rand() * l.length)];
function make(L, dir, s, what) {                      // what: 'freight' or 'passenger'
  const fast = what === 'passenger', cars = [], put = (kind, turn, tint) => cars.push({ kind, turn: !!turn, tint: tint || pick(PAINT[kind]), two: pick(PAINT[kind]), at: cars.length * SPACE, x: 0, y: 0, h: 0, v: 0, e: 0, ok: false });
  if (fast) { put('sleek'); const n = 4 + Math.floor(rand() * 2); for (let i = 0; i < n; i++) put('coach'); } else {
    const livery = pick(PAINT.engine); put('engine', false, livery); put('engine', rand() < .5, livery); const n = 11 + Math.floor(rand() * 8), mixed = rand() < .55, one = pick(['stack', 'rack', 'tank', 'hopper', 'boxcar']); let kind = one, run = 0;
    for (let i = 0; i < n; i++) { if (mixed && run-- <= 0) { kind = pick(['boxcar', 'boxcar', 'hopper', 'tank', 'gondola', 'rack', 'stack']); run = Math.floor(rand() * 3); } put(kind); } }
  train = { line: L, dir, s, v: fast ? 25 : 15 + rand() * 4, what: fast ? 'passenger' : 'freight', cars, len: cars.length * SPACE, horn: new Set(), x: 0, y: 0, h: 0 }; pose(); return train;
}
function pose() {
  const T = train, L = T.line; for (const c of T.cars) { const m = T.s - T.dir * (c.at + LENGTH / 2), a = m + T.dir * 5, b = m - T.dir * 5; c.ok = Math.min(a, b) > 0 && Math.max(a, b) < L.len; if (!c.ok) continue; const p = at(L, a), q = at(L, b); c.x = (p[0] + q[0]) / 2; c.y = (p[1] + q[1]) / 2; c.h = Math.atan2(p[1] - q[1], p[0] - q[0]); c.v = T.v; }
  const p = at(L, Math.max(0, Math.min(L.len, T.s))); T.x = p[0]; T.y = p[1]; T.h = T.cars[0].h;
}
/* Sends one past (x, y): it starts well out of sight and gets there some 25 seconds later. False if no track is near enough */
function send(x, y, what, far) {
  const l = lines.map(L => [L, ...nearest(L, x, y)]).filter(q => q[1] < (far || 420)); if (!l.length) return null; const best = Math.min(...l.map(q => q[1])), [L, , s] = pick(l.filter(q => q[1] < best + 30)), two = lines.filter(q => q.name === L.name).length > 1, w = what || (two && rand() < .35 ? 'passenger' : 'freight'), v = w === 'passenger' ? 25 : 17;
  let dir = two ? L === lines.find(q => q.name === L.name) ? 1 : -1 : rand() < .5 ? 1 : -1; if (two && lines.filter(q => q.name === L.name).length > 1 && rand() < .15) dir = -dir; let from = s - dir * v * 26; if (from < 0 || from > L.len) { const q = s + dir * v * 26; if (q > 0 && q < L.len) { dir = -dir; from = q; } else from = Math.max(0, Math.min(L.len, from)); } return make(L, dir, from, w);
}
/* often: seconds between trains, [least, most], or null for none */
function step(dt, x, y, often) {
  if (train) { train.s += train.dir * train.v * dt; const tail = train.s - train.dir * train.len; if (train.dir > 0 ? tail > train.line.len : tail < 0) train = null; else { pose(); const far = c => !c.ok || Math.hypot(c.x - x, c.y - y) > 650, n = nearest(train.line, x, y), gone = (train.s - n[1]) * train.dir; if (!often || train.cars.every(far) && (gone > train.len + 400 || gone < -900 || n[0] > 650)) train = null; } }
  else if (often && (due -= dt) < 0) due = send(x, y) ? often[0] + rand() * (often[1] - often[0]) : 6;
  for (const g of gates) { let on = false; g.in = 99; if (train) for (const [id, s] of g.along) if (id === train.line.id) { const u = (s - train.s) * train.dir, a = u / train.v; if (a < WARN && u > -train.len - 8 - AFTER * train.v) { on = true; g.in = Math.min(g.in, a); } } if (on && !g.on) { g.t = 0; g.cut = [false, false]; } g.on = on; if (on) g.t += dt; g.arm = Math.max(0, Math.min(1, g.arm + (on ? g.t > DROP ? dt / FALL : 0 : -dt / 3))); }
}
/* Is a train on its way to this spot beside the tracks, or still going by? */
function soon(x, y, secs) { if (!train) return false; const [d, s] = nearest(train.line, x, y); if (d > 14) return false; const u = (s - train.s) * train.dir; return u < train.v * secs && u > -train.len - 4; }
return { lines, gates, at, nearest, gap, step, send, make, soon, clear() { train = null; for (const g of gates) { g.on = false; g.arm = 0; } }, get train() { return train; }, get due() { return due; }, set due(v) { due = v; } };
}

/* ---------- sounds: made like the animals' voices, from oscillators and noise. panned(pan) gives somewhere to connect to ---------- */
function Voice(ctx, panned, noise) {
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; }, r = (a, b) => a + Math.random() * (b - a), to = panned(0);
  const hiss = (f, q, type, v) => { const g = G(0, to), n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; n.connect(F(type, f, q, g)); n.start(0, Math.random()); return [g, v]; }, rumble = hiss(95, .7, 'lowpass', 1.5), steel = hiss(620, .8, 'bandpass', .22), bed = hiss(240, .6, 'lowpass', .5); let bellT = 0;
  const thud = (t, v, f, pan) => { const g = G(0, panned(pan)), n = ctx.createBufferSource(); n.buffer = noise; n.connect(F('bandpass', f, 1.1, g)); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.001, t + .16); n.start(t, Math.random() * .5); n.stop(t + .2); };
  return {
    /* near: how loud, 0 to 1. engine: how close the engines are */
    roll(near, engine, t) { for (const [[g, v], k] of [[rumble, Math.max(near * .7, engine)], [steel, near], [bed, near]]) g.gain.setTargetAtTime(v * k, t, .12); },
    clack(v, pan, t) { const f = r(.94, 1.06); thud(t, v * .8, 420 * f, pan); thud(t + .09, v * .6, 380 * f, pan); },      // two axles over a rail joint
    bell(v, pan, t) { if (t < bellT || v < .01) return; bellT = t + .33; const to = panned(pan); for (const [f, a, l] of [[1240, .2, .3], [2090, .1, .2], [3170, .05, .12]]) { const g = G(0, to), o = ctx.createOscillator(); o.frequency.value = f * r(.997, 1.003); o.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * v, t + .004); g.gain.exponentialRampToValueAtTime(.0008, t + l); o.start(t); o.stop(t + l + .02); } },
    /* long, long, short, long, as at every crossing: several air horns at once, each a little late and a little off */
    horn(v, pan, t, fast) {
      const out = G(v, panned(pan)), low = F('lowpass', 1500, .5, out), chord = fast ? [311, 370, 415, 494, 622] : [255, 311, 370, 440]; let s = t;
      for (const [len, rest] of [[1.9, .55], [1.9, .55], [.5, .45], [2.7, 0]]) { for (const f of chord) { const q = s + r(0, .05), g = G(0, low), o = ctx.createOscillator(), w = ctx.createBufferSource(), d = G(f * .02, o.frequency), e = q + len + r(0, .06); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * .94, q); o.frequency.linearRampToValueAtTime(f * r(.996, 1.004), q + .14); o.frequency.setValueAtTime(f, e - .05); o.frequency.linearRampToValueAtTime(f * .95, e + .12); w.buffer = noise; w.loop = true; w.playbackRate.value = .3; w.connect(d); o.connect(g); g.gain.setValueAtTime(0, q); g.gain.linearRampToValueAtTime(.11, q + .09); g.gain.setValueAtTime(.11, e); g.gain.linearRampToValueAtTime(0, e + .16); o.start(q); o.stop(e + .2); w.start(q); w.stop(e + .2); }
        const a = G(0, out), n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; n.connect(F('bandpass', 900, .5, a)); a.gain.setValueAtTime(0, s); a.gain.linearRampToValueAtTime(.05, s + .06); a.gain.setValueAtTime(.05, s + len); a.gain.linearRampToValueAtTime(0, s + len + .15); n.start(s); n.stop(s + len + .2); s += len + rest; }
      return s - t;
    }
  };
}
const Trains = { Railroad, Voice, KINDS, LAYERS, PAINT, slices, SCALE, STEP, LENGTH, SPACE, WARN }; if (typeof module !== 'undefined') module.exports = Trains; else root.Trains = Trains;
})(typeof window !== 'undefined' ? window : globalThis);
