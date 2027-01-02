/* Other drivers. Builds a street network from the map's roads, then moves cars along it: they keep to their lane, follow each other,
   stop for red lights and take turns at junctions. No drawing in here, so node can test it (tools/test_traffic.js). */
(function (root) {
'use strict';
const SPEED = [6, 10, 13, 15, 17, 27], CYCLE = 18;       // metres per second by road rank; seconds for a full set of lights
function TrafficNet(M, CARS, rand) {
rand = rand || Math.random;
const roads = M.roads.map(r => ({ rank: r[0], w: r[1], one: r[3], lanes: r[4], p: r[5], lay: r[6] || 0, split: r[7], z: r[8] })).filter(r => r.rank > 0 || r.w === 5), B = M.bounds;
const nk = (x, y) => Math.round(x * 10) + ',' + Math.round(y * 10), nodes = new Map(), uses = new Map(), edges = [];
for (const r of roads) for (let i = 0; i < r.p.length; i += 2) { const k = nk(r.p[i], r.p[i + 1]); uses.set(k, (uses.get(k) || 0) + (i && i < r.p.length - 2 ? 1 : 2)); }
const node = (x, y) => { const k = nk(x, y); let n = nodes.get(k); if (!n) nodes.set(k, n = { x, y, out: [], ways: 0, w: 0, lock: null, lockT: 0 }); return n; };
for (const r of roads) {                             // cut every road where another one meets it
  let from = 0; for (let i = 2; i < r.p.length; i += 2) if (i === r.p.length - 2 || uses.get(nk(r.p[i], r.p[i + 1])) > 1) {
    const pts = []; for (let j = from; j <= i; j += 2) { const l = pts[pts.length - 1]; if (!l || Math.hypot(l[0] - r.p[j], l[1] - r.p[j + 1]) > .3) pts.push([r.p[j], r.p[j + 1], r.z ? r.z[j / 2] : 0]); } from = i; if (pts.length < 2) continue;
    let len = 0; for (let j = 1; j < pts.length; j++) len += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
    const a = node(...pts[0]), b = node(...pts[pts.length - 1]), e = { a, b, pts, len, w: r.w, one: r.one, lanes: r.lanes, split: r.split, rank: r.rank, lay: r.lay, sig: [], bb: pts.reduce((q, p) => [Math.min(q[0], p[0]), Math.min(q[1], p[1]), Math.max(q[2], p[0]), Math.max(q[3], p[1])], [1e9, 1e9, -1e9, -1e9]) }; edges.push(e);
    a.out.push({ e, dir: 1 }); if (!r.one) b.out.push({ e, dir: -1 }); for (const n of [a, b]) { n.ways++; n.w = Math.max(n.w, r.w); }
  }
}
// traffic lights: ones that stand together share a cycle, and crossing streets take opposite halves of it
const near = (e, x, y) => { let best = 1e9, s = 0, at = 0, h = 0; for (let i = 1; i < e.pts.length; i++) { const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], L = Math.hypot(bx - ax, by - ay), t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (L * L))), d = Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y); if (d < best) { best = d; at = s + t * L; h = Math.atan2(by - ay, bx - ax); } s += L; } return [best, at, h]; };
const signals = M.signals.map(([x, y]) => ({ x, y, h: 0, lead: null, group: 0 }));
for (const s of signals) { let best = 3.5; for (const e of edges) if (e.rank && s.x > e.bb[0] - 4 && s.x < e.bb[2] + 4 && s.y > e.bb[1] - 4 && s.y < e.bb[3] + 4) { const [d, at, h] = near(e, s.x, s.y); if (d < 3.5) { e.sig.push({ s, at }); if (d < best) { best = d; s.h = h; } } } }
for (const s of signals) { s.lead = signals.find(o => Math.hypot(o.x - s.x, o.y - s.y) < 45); while (s.lead.lead && s.lead.lead !== s.lead) s.lead = s.lead.lead; }
for (const s of signals) s.group = Math.abs(Math.cos(s.h - s.lead.h)) > .7 ? 0 : 1;
// railroad crossings: where each street stops for the tracks. lo and hi: how far along it the gates stand
for (const e of edges) e.xing = [];
for (const g of M.lifts && M.lifts.gates || []) { const hit = new Map(); for (const [x, y] of g.pts) for (const e of edges) { if (x < e.bb[0] - 2 || x > e.bb[2] + 2 || y < e.bb[1] - 2 || y > e.bb[3] + 2) continue; const [d, at, h] = near(e, x, y); if (d > 1) continue; const sin = Math.max(.4, Math.abs(Math.sin(h - g.h))), m = 3.3 / sin + e.w / 2 * Math.min(1.2, Math.abs(Math.cos(h - g.h)) / sin), q = hit.get(e); if (q) { q.lo = Math.min(q.lo, at - m); q.hi = Math.max(q.hi, at + m); } else hit.set(e, { g, lo: at - m, hi: at + m }); } for (const [e, q] of hit) e.xing.push(q); }
let rail = () => null;                                // set by the game: the live gate for one of those, or nothing
function light(s, h, clock) {                        // 'go', 'slow' or 'stop' for a car heading h
  const g = Math.abs(Math.cos(h - s.lead.h)) > .7 ? 0 : 1, t = ((clock + g * CYCLE / 2) % CYCLE + CYCLE) % CYCLE; return t < 6.6 ? 'go' : t < 8 ? 'slow' : 'stop';
}

// ---- a car's path: a polyline along its lane, extended one street at a time ----
function lanePts(leg) {
  const e = leg.e, P = leg.dir > 0 ? e.pts : [...e.pts].reverse(), work = e.work && e.work.dir === leg.dir && e.work.kind === 'lane', edge = work ? 0 : leg.edge, n = e.one ? e.lanes || (e.rank > 1 && e.w >= 7 ? 2 : 1) : e.split ? e.split[leg.dir > 0 ? 0 : 1] : Math.max(1, Math.floor(e.lanes / 2)), i = edge ? n - 1 : Math.min(work ? n - 2 : n - 1, leg.lane === undefined ? Math.floor(rand() * n) : leg.lane);      // e.work: the kerb lane is dug up
  leg.lane = i; leg.n = n;
  const half = e.w / 2, off = edge ? half - edge : e.one ? (i + .5) * e.w / n - half : half - (n - i - .5) * e.w / Math.max(2, e.lanes), out = [];
  for (let k = 0; k < P.length; k++) {
    const a = P[Math.max(0, k - 1)], b = P[k], c = P[Math.min(P.length - 1, k + 1)], h1 = k ? Math.atan2(b[1] - a[1], b[0] - a[0]) : Math.atan2(c[1] - b[1], c[0] - b[0]), h2 = k < P.length - 1 ? Math.atan2(c[1] - b[1], c[0] - b[0]) : h1;
    const turn = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)), h = h1 + turn / 2, o = off / Math.max(.5, Math.cos(turn / 2)); out.push([b[0] + Math.sin(h) * o, b[1] - Math.cos(h) * o, b[2]]);
  }
  return out;
}
function trim(P, a, b) {                              // cut a metres from the front and b from the back
  const cut = (Q, d) => { Q = Q.slice(); while (Q.length > 1 && d > 0) { const L = Math.hypot(Q[1][0] - Q[0][0], Q[1][1] - Q[0][1]); if (L > d) { Q[0] = [Q[0][0] + (Q[1][0] - Q[0][0]) * d / L, Q[0][1] + (Q[1][1] - Q[0][1]) * d / L, Q[0][2] + (Q[1][2] - Q[0][2]) * d / L]; return Q; } if (Q.length === 2) return Q; Q.shift(); d -= L; } return Q; };
  return cut(cut(P, a).reverse(), b).reverse();
}
/* Closed streets: nobody turns into one, or into a street that only leads to one. Cars already on one drive off it. */
let shut = new Set(), blocked = new Set(), dead = new Set(); const legKey = o => o.dir > 0 ? o.e : o.e.back || (o.e.back = {}), avoid = o => shut.has(o.e) || dead.has(legKey(o));
/* Where a divided street is closed ahead, the only way on is back along the other side: leave it at the junction before instead. */
const ends = o => o.dir > 0 ? o.e.pts : [...o.e.pts].reverse(), hairpin = (o, real) => { const open = real.filter(q => !avoid(q)); if (!open.length || open.length === real.length) return false; const P = ends(o), n = P.length, h = heading(P[n - 2], P[n - 1]); return open.every(q => { const Q = ends(q); return Math.abs(wrap(heading(Q[0], Q[1]) - h)) > 2.5; }); };
function close(list) {
  shut = new Set(list); blocked = new Set(); dead = new Set(); hub = null; if (!shut.size) return; const n = new Map(); for (const e of shut) for (const q of [e.a, e.b]) n.set(q, (n.get(q) || 0) + 1); for (const [q, k] of n) if (k > 1) blocked.add(q);
  for (let more = true; more;) { more = false; for (const e of edges) for (const dir of e.one ? [1] : [1, -1]) { const o = { e, dir }, to = dir > 0 ? e.b : e.a; if (avoid(o)) continue; const on = to.out.filter(q => q.e !== e), real = on.filter(q => q.e.rank); if (blocked.has(to) || hairpin(o, real) || (real.length ? real.every(avoid) : on.length ? on.every(avoid) : e.one)) { dead.add(legKey(o)); more = true; } } }
}
/* Would closing this street leave a one-way street, or a whole junction, with nowhere to go? */
const leads = e => [e.a, e.b].some(n => { const rest = n.out.filter(o => o.e !== e && o.e.rank); return rest.length < 2 || edges.some(q => q.one && q.rank && q.b === n && !rest.some(o => o.e !== q)); });
const closed = t => t.legs.some(l => shut.has(l.e) && l.s1 > t.d - 2 && l.s0 < t.d + 2);
const heading = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
function add(t, x, y, z) { const n = t.pts.length, l = t.pts[n - 1]; if (l) { const d = Math.hypot(x - l[0], y - l[1]); if (d < .05) return; t.pts.push([x, y, l[2] + d, z]); } else t.pts.push([x, y, 0, z]); }
const end = t => t.pts[t.pts.length - 1][2];
const setback = (n, e) => Math.min(e.len * .4, n.ways > 2 ? n.w / 2 + 3 : 1.5);
function addLeg(t, out) {
  const leg = { e: out.e, dir: out.dir, edge: CARS[t.kind].edge }, from = leg.dir > 0 ? leg.e.a : leg.e.b; leg.to = leg.dir > 0 ? leg.e.b : leg.e.a; let P = lanePts(leg), front = setback(from, leg.e);
  if (t.pts.length > 1) {                             // stay in the lane that lines up best, and drift across gently if the road shifts sideways
    const l = t.pts.length, b = t.pts[l - 1], h0 = heading(t.pts[l - 2], b); let best = 1e9, n = leg.n; for (let i = 0; i < n; i++) { const Q = lanePts({ ...leg, lane: i }), d = Math.hypot(Q[0][0] - b[0], Q[0][1] - b[1]); if (d < best - .1) { best = d; leg.lane = i; P = Q; } }
    const h1 = heading(P[0], P[1]), off = Math.abs(-(P[0][0] - b[0]) * Math.sin(h1) + (P[0][1] - b[1]) * Math.cos(h1)); if (Math.abs(wrap(h1 - h0)) < .5 && off > .5) front = Math.min(leg.e.len * .6, Math.max(front, off * 5));
  }
  P = trim(P, front, setback(leg.to, leg.e));
  if (t.pts.length > 1) {                             // a smooth curve through the junction
    const n = t.pts.length, a = t.pts[n - 2], b = t.pts[n - 1], h0 = heading(a, b), h1 = heading(P[0], P[1]), d = Math.hypot(P[0][0] - b[0], P[0][1] - b[1]), turn = Math.abs(wrap(h1 - h0)), k = turn > 2.6 ? 7 : d * .42;
    const c0 = [b[0] + Math.cos(h0) * k, b[1] + Math.sin(h0) * k], c1 = [P[0][0] - Math.cos(h1) * k, P[0][1] - Math.sin(h1) * k], s0 = end(t);
    for (let i = 1; i < 10; i++) { const u = i / 10, v = 1 - u; add(t, v * v * v * b[0] + 3 * v * v * u * c0[0] + 3 * v * u * u * c1[0] + u * u * u * P[0][0], v * v * v * b[1] + 3 * v * v * u * c0[1] + 3 * v * u * u * c1[1] + u * u * u * P[0][1], b[3] + (P[0][2] - b[3]) * u * u * (3 - 2 * u)); }
    if (turn > .25) t.slow.push([s0 - 1, s0 + d + 2, turn > 2.6 ? 3 : turn > 1 ? 5 : turn > .5 ? 6.5 : 9]);
  }
  leg.s0 = t.pts.length ? end(t) : 0; for (const p of P) add(t, p[0], p[1], p[2]); leg.s1 = end(t);
  let run = leg.s0; for (let i = 1; i < P.length - 1; i++) { run += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); const q = Math.abs(wrap(heading(P[i], P[i + 1]) - heading(P[i - 1], P[i]))); if (q > .2) t.slow.push([run - 4, run + 4, q > .7 ? 4 : q > .4 ? 6 : 9]); }
  leg.stops = []; for (const { s, at } of leg.e.sig) { const d = leg.dir > 0 ? at : leg.e.len - at; if (d < 12 && leg.e.len > 14) continue; leg.stops.push({ s, at: Math.min(leg.s1 - .5, leg.s0 + d - setback(from, leg.e) - 5) }); }
  leg.xing = leg.e.xing.map(q => { const o = leg.s0 - setback(from, leg.e), a = o + (leg.dir > 0 ? q.lo : leg.e.len - q.hi) - 2.2, b = o + (leg.dir > 0 ? q.hi : leg.e.len - q.lo); for (const s of leg.stops) if (s.at > a && s.at < b + CARS[t.kind].length + 1) s.at = a; return { g: q.g, at: a, end: b }; });      // never wait for a light on the tracks
  t.legs.push(leg);
}
function next(t) {
  const leg = t.legs[t.legs.length - 1], n = leg.to; let c = n.out.filter(o => o.e !== leg.e); if (!c.length) c = n.out.filter(o => o.e === leg.e);
  if (shut.size) { const q = c.filter(o => !avoid(o)), back = n.out.filter(o => o.e === leg.e), open = c.filter(o => !shut.has(o.e)); if (shut.has(leg.e)) c = open.length ? open : c; else if (q.length && !blocked.has(n)) c = q; else if (back.length) c = back; else if (open.length) c = open; }      // turn round at a closed street rather than drive into it
  if (!c.length || n.x < B[0] + 14 || n.x > B[2] - 14 || n.y < B[1] + 14 || n.y > B[3] - 14) return false;
  const l = t.pts.length, h = heading(t.pts[l - 2], t.pts[l - 1]), big = CARS[t.kind].length > 8, top = CARS[t.kind].maxRank || 9;
  const w = c.map(o => { const p = o.dir > 0 ? o.e.pts : [...o.e.pts].reverse(), q = Math.abs(wrap(heading(p[0], p[1]) - h)); return (q > 2.4 ? .01 : Math.exp(-q * .9)) * [.02, .6, 1.4, 1.8, 2, 2.4][o.e.rank] * (big && o.e.rank < 2 ? .05 : 1) * (o.e.rank > top ? .001 : 1); });
  let r = rand() * w.reduce((a, b) => a + b, 0), i = 0; while (i < c.length - 1 && (r -= w[i]) > 0) i++; addLeg(t, c[i]); return true;
}
function at(t, d) { const P = t.pts; let i = t.i || 1; if (i >= P.length || P[i - 1][2] > d) i = 1; while (i < P.length - 1 && P[i][2] < d) i++; const a = P[i - 1], b = P[i], k = (d - a[2]) / (b[2] - a[2]); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, i, a[3] + (b[3] - a[3]) * k]; }
function pose(t) {                                    // both axles sit on the path, so turning looks natural
  const wb = CARS[t.kind].wheelbase, f = at(t, t.d), r = at(t, Math.max(0, t.d - wb)); t.i = Math.max(1, r[2] - 1); t.e = (f[3] + r[3]) / 2; const h = heading(r, f), o = t.lat || 0;
  t.x = (f[0] + r[0]) / 2 - Math.sin(h) * o + t.ox; t.y = (f[1] + r[1]) / 2 + Math.cos(h) * o + t.oy; t.h = h + t.oh + (t.yaw || 0);
}
let ids = 0;
function make(kind, out, s) {
  const t = { id: ++ids, kind, pts: [], legs: [], slow: [], d: 0, v: 0, lat: 0, latV: 0, yaw: 0, latT: 0, latEnd: 0, ox: 0, oy: 0, oh: 0, stuck: 0, wait: 0, braking: false, pace: .85 + rand() * .3 };
  addLeg(t, out); t.d = Math.max(CARS[kind].wheelbase + .5, Math.min(end(t) - .1, s)); if (end(t) < t.d) return null; while (end(t) - t.d < 60 && next(t)); t.v = SPEED[out.e.rank] * .7; pose(t); return t;
}
const streets = edges.filter(e => e.rank && e.len > 18); let spots = [], total = [0], hub = null;
function gather(x, y, hi) {                           // the streets worth trying, refreshed as the player moves
  if (hub && Math.hypot(x - hub[0], y - hub[1]) < 90 && hi <= hub[2]) return; hub = [x, y, hi]; const R = hi + 120; spots = streets.filter(e => e.bb[0] < x + R && e.bb[2] > x - R && e.bb[1] < y + R && e.bb[3] > y - R);
  total = [0]; for (const e of spots) total.push(total[total.length - 1] + Math.min(e.len, 500) * (.5 + e.rank));
}
function spawn(kind, x, y, lo, hi, clear) {           // somewhere on a street between lo and hi metres away
  gather(x, y, hi); if (!spots.length) return null;
  for (let k = 0; k < 40; k++) {
    let r = rand() * total[total.length - 1], a = 0, b = spots.length; while (a < b - 1) { const m = a + b >> 1; total[m] <= r ? a = m : b = m; } const e = spots[a], s = e.len * (.15 + rand() * .7), dir = e.one || rand() < .5 ? 1 : -1;
    if (shut.size && avoid({ e, dir })) continue; const m = e.pts[Math.floor(e.pts.length / 2)], q = Math.hypot(m[0] - x, m[1] - y); if (q > hi + e.len || q < lo - e.len || CARS[kind].length > 8 && e.rank < 2 || e.rank > (CARS[kind].maxRank || 9)) continue;
    const t = make(kind, { e, dir }, s); if (!t) continue; const d = Math.hypot(t.x - x, t.y - y); if (d > lo && d < hi && clear(t)) return t;
  }
  return null;
}
/* Makes room for an emergency vehicle: q is {x, y, h, v, ref}. Returns null, or how far to stop or creep, and how far to move over. */
function giveWay(t, q) {
  const dx = q.x - t.x, dy = q.y - t.y, c = Math.cos(t.h), s = Math.sin(t.h), u = dx * c + dy * s, v = -dx * s + dy * c, same = Math.cos(q.h - t.h); if (q.v < 3 || Math.abs(u) > 90) return null;
  if (same > .6 && u < 9 && u > -25 - q.v * 2.4 && Math.abs(v) < 11) return 'behind';
  if (same < -.6 && u > -4 && u < 20 + q.v * 1.6 && Math.abs(v) < 11) return 'ahead';
  return null;
}
/* Is somebody standing on this car's path between a and b metres along it? slow: how slow counts as standing */
function full(t, a, b, slow, obstacles) {
  const P = []; for (const o of obstacles) { if (o.t === t || o.v > slow || Math.abs((o.e || 0) - t.e) > 2.6 || Math.abs(o.x - t.x) + Math.abs(o.y - t.y) > 90) continue; if (!P.length) for (let d = a; d < b; d += 2.5) P.push(at(t, Math.min(d, end(t)))); for (const p of P) if (Math.hypot(p[0] - o.x, p[1] - o.y) < 2) return true; } return false;
}
/* obstacles: [{x, y, h, v, L (half length), w (half width), ref, t?}]. Returns the cars that reached the end of the map. */
function step(cars, dt, clock, obstacles, honk, sirens) {
  const gone = []; sirens = sirens || [];
  for (const t of cars) {
    const c = CARS[t.kind], leg0 = t.legs.find(l => l.s1 >= t.d) || t.legs[t.legs.length - 1]; let want = SPEED[leg0.e.rank] * t.pace * (c.pace || (c.length > 8 ? .8 : 1)), why = '', block = null; if (t.siren) want *= 1.75; if (c.cruise) want = Math.min(want, c.cruise * t.pace); if (leg0.e.work) want = Math.min(want, 9 * t.pace);
    let room = null; if (!t.siren) for (const q of sirens) { const w = giveWay(t, q); if (w === 'behind' || w && !room) room = w; }
    if (room && !(t.tired > clock)) { if (!t.yieldT) t.since = clock; t.yieldT = clock + 1.1; if (clock - t.since > 14) { t.tired = clock + 8; t.yieldT = 0; t.latT = 0; } }
    const cap = (dist, v, r) => { const q = Math.sqrt(Math.max(0, v * v + 2 * 4.2 * Math.max(0, dist))); if (q < want) { want = q; why = r; } };
    if (t.yieldT) {                                   // over to the kerb and wait until it has gone by
      if (clock > t.yieldT) { t.yieldT = 0; t.latT = 0; } else { const e = leg0.e, lw = e.w / (e.one ? leg0.n : Math.max(2, e.lanes)), to = -Math.min(6.2, (leg0.n - (e.work && e.work.kind === 'lane' && e.work.dir === leg0.dir ? 2 : 1) - leg0.lane) * lw + lw / 2 - c.width / 2 + .9), bend = t.d < leg0.s0; if (!bend) { t.latT = to; t.latEnd = 1e9;
        const ch = Math.cos(t.h), sh = Math.sin(t.h); for (const o of obstacles) { if (o.t === t || Math.abs(o.x - t.x) + Math.abs(o.y - t.y) > 24) continue; const u = (o.x - t.x) * ch + (o.y - t.y) * sh, v = (o.y - t.y) * ch - (o.x - t.x) * sh; if (Math.abs(u) < c.length / 2 + o.L + o.w + 1.2 && v < -.4 && v > to - t.lat - c.width / 2 - o.w - .2) t.latT = Math.max(t.latT, Math.min(0, t.lat + v + c.width / 2 + o.w + .3)); } }      // no room there: wait for a gap
      const there = Math.abs(t.lat - to) < .5; if (!bend) { want = Math.min(want, room === 'ahead' ? 4 : there ? 0 : 5); why = 'siren'; } }
    }
    for (const [a, b, v] of t.slow) if (b > t.d && a < t.d + 50) cap(a - t.d, v, 'bend');
    for (const l of t.legs) {
      if (l.s1 < t.d - 1 || l.s0 > t.d + 50) continue;
      let lights = false; for (const q of l.stops) { const g = q.at - t.d; lights = true; if (g < -1 || g > 50) continue; const p = at(t, q.at), p0 = at(t, Math.max(0, q.at - 2)), s = light(q.s, heading(p0, p), clock); if (t.siren) { if (s !== 'go') cap(g, 9, 'light'); continue; } if (s === 'stop' && g > -1 && g > t.v * t.v / 16 - 1 || s === 'slow' && g > t.v * t.v / 7) cap(g - .5, 0, 'light'); }
      for (const q of l.xing) { const g = q.at - t.d; if (g < -1.5 || g > 50) continue; const G = rail(q.g); if (G && G.on && g > t.v * t.v / 15 - 1.5) { cap(g - .5, 0, 'gate'); continue; }
        if (g < 30 && full(t, q.at + 3, q.end + c.length + 2, 2, obstacles)) cap(g - .5, 0, 'gate'); }      // no room on the other side yet
      const n = l.to, g = l.s1 - t.d; if (!t.siren && g < 45 && g > -.5 && n.ways > 2 && sirens.some(q => { const x = n.x - q.x, y = n.y - q.y, d = Math.hypot(x, y); return q.v > 4 && d < 20 + q.v * 1.8 && (x * Math.cos(q.h) + y * Math.sin(q.h)) > d * .8 && Math.abs(Math.cos(q.h - t.h)) < .8; })) cap(g - .5, 0, 'siren');      // hold at the junction until it is through
      const after = t.legs[t.legs.indexOf(l) + 1]; if (!t.siren && n.ways > 2 && l.e.rank < 5 && after && g < 14 && g > -.5 && !(clock < t.boxT) && full(t, after.s0, after.s0 + c.length + 2, 1, obstacles)) { cap(g - .5, 0, 'box'); t.boxed = (t.boxed || 0) + dt; if (t.boxed > 20) { t.boxed = 0; t.boxT = clock + 6; } }      // the same at a junction: do not block it, though nobody waits for ever
      if (!t.siren && n.ways > 2 && l.e.rank < 5 && g < 14 && g > -.5) {      // take turns; with lights, only cars merging into one lane need to
        const o = t.legs[t.legs.indexOf(l) + 1], k = n.lock, same = k && k.e === l.e && k.lane === l.lane, clash = k && k.t !== t && clock - n.lockT < 5 && !same && (!lights || o && k.o && k.o.e === o.e && k.o.lane === o.lane);
        if (clash && !(clock < t.goT)) cap(g - .5, 0, 'turn'); else if (!k || k.t !== t && !lights || clock - n.lockT > 5) { n.lock = { t, e: l.e, lane: l.lane, o }; n.lockT = clock; t.held = n; t.heldAt = l.s1 + n.w + c.length; }
      }
    }
    if (t.held && t.d > t.heldAt) { if (t.held.lock && t.held.lock.t === t) t.held.lock = null; t.held = null; }
    // look along the lane for anything in the way
    const look = 5 + t.v * 1.7, wide = c.width / 2, probe = (lat, from, to, skip) => {
      for (let g = from; g < to; g += 1.6) { const p = at(t, Math.min(end(t), t.d + g)), q = at(t, Math.min(end(t) - .01, t.d + g - .8)), h = heading(q, p), x = p[0] - Math.sin(h) * lat, y = p[1] + Math.cos(h) * lat;
        for (const o of near5) { if (o === skip) continue; const ch = Math.cos(o.h), sh = Math.sin(o.h), u = Math.max(-o.L, Math.min(o.L, (x - o.x) * ch + (y - o.y) * sh)); if (Math.hypot(o.x + ch * u - x, o.y + sh * u - y) < wide + o.w + .15) return [g, o, h]; } }
      return null;
    };
    t.lay = leg0.e.lay; const near5 = obstacles.filter(o => o.t !== t && Math.abs((o.e || 0) - t.e) < 2.6 && !(clock < t.passT && t.pass.includes(o.ref)) && Math.abs(o.x - t.x) < look + 14 && Math.abs(o.y - t.y) < look + 14), nose = (c.length - c.wheelbase) / 2;
    const hit = near5.length ? probe(t.latT, nose + .6, look + nose) : null;
    if (hit) { const [g, o, h] = hit, along = Math.max(0, o.v * Math.cos(o.h - h)); block = o; cap(g - nose - 3, along, 'car'); }
    if (t.siren && hit && !t.latT) for (const lat of [1.6, 2.6, 3.6, 4.6]) if (!probe(lat, 2, look + nose)) { t.latT = lat; t.latEnd = t.d + look + 14; break; }
    if (hit && !t.latT && !t.yieldT && !c.edge && hit[1].t && CARS[hit[1].t.kind].edge && hit[1].v < t.v + 3) for (const lat of [.9, 1.6, 2.4, 3.2]) if (!probe(lat, 2, look + nose + 6)) { t.latT = lat; t.latEnd = t.d + look + 16; break; }      // give a cyclist room and go round
    t.why = why; t.blk = block && block.t; const a = want > t.v ? (c.length > 8 ? 1.8 : 3) : why === 'siren' ? -4.5 : -9; t.braking = want < t.v - .25 || want < .2; t.v = want > t.v ? Math.min(want, t.v + a * dt) : Math.max(want, t.v + a * dt);
    const still = t.v < .4; t.wait = still && why === 'turn' ? t.wait + dt : 0; if (t.wait > 5) { t.goT = clock + 4; t.wait = 0; }      // patient long enough: your turn, even if others keep coming
    t.stuck = still && why === 'car' ? t.stuck + dt : Math.max(0, t.stuck - dt * 2);
    if (block && still && !block.t) { if (t.stuck > 2 && (t.honkT || 0) < clock) { t.honkT = clock + 4 + rand() * 4; honk(t); }
      if (t.stuck > 3.5 && !t.latT) for (const lat of [3.2, -2.6, 4.6]) if (!probe(lat, 0, nose + 14)) { t.latT = lat; t.latEnd = t.d + 16 + (block.L || 2) * 2; t.stuck = 0; break; } }
    if (block && block.t && t.stuck > 2.5) {          // drivers waiting in a ring: the first of them goes
      const ring = []; let q = block.t, low = t.id, k = 0; while (q && q !== t && k++ < 30) { low = Math.min(low, q.id); ring.push(q); q = q.why === 'car' ? q.blk : null; } if (q === t && low === t.id) { t.pass = clock < t.passT + 3 ? [...t.pass, ...ring] : ring; t.passT = clock + 5; t.stuck = 0; } }
    if (t.latT && t.d > t.latEnd) t.latT = 0;
    {                                                 // moving over is steering: only as quick as the car rolls, easing in and out, with the nose turned the way it goes
      const gap = t.latT - t.lat, most = Math.min(2.4, t.v * .34), go = Math.sign(gap) * Math.min(most, Math.sqrt(2 * 2.2 * Math.abs(gap))); t.latV += Math.max(-5 * dt, Math.min(5 * dt, go - t.latV)); if (Math.abs(t.latV) > most) t.latV = Math.sign(t.latV) * most;
      if (Math.abs(gap) < .03 && Math.abs(t.latV) < .15 && (t.v > .3 || !gap)) { t.lat = t.latT; t.latV = 0; } else t.lat += t.latV * dt; const yaw = t.v > .2 ? Math.atan2(t.latV, Math.max(t.v, 2)) : t.yaw; t.yaw += Math.max(-1.2 * dt, Math.min(1.2 * dt, yaw - t.yaw));
    }
    if (t.ox || t.oy || t.oh) { const q = Math.hypot(t.ox, t.oy), k = q > .02 ? Math.max(0, 1 - 2.2 * dt / q) : 0; t.ox *= k; t.oy *= k; t.oh *= k; }
    t.d += t.v * dt; while (end(t) - t.d < 60) if (!next(t)) { t.last = true; break; }
    if (t.last && end(t) - t.d < 1) { gone.push(t); t.d = Math.min(t.d, end(t)); }
    if (t.legs[0].s1 < t.d - 40) { t.legs.shift(); const cut = t.d - 30; while (t.pts.length > 3 && t.pts[1][2] < cut) { t.pts.shift(); t.i = 1; } t.slow = t.slow.filter(s => s[1] > cut); }
    const h0 = t.h; pose(t); t.h = h0 + Math.max(-3 * dt, Math.min(3 * dt, wrap(t.h - h0)));
  }
  return gone;
}
function drop(t) { if (t.held && t.held.lock && t.held.lock.t === t) t.held.lock = null; t.held = null; }
function rejoin(t, x, y, h) {                          // after a crash: carry on from the closest point, if the car still faces the right way
  let best = 1e9, bd = 0; for (let d = Math.max(t.pts[0][2] + CARS[t.kind].wheelbase, t.d - 12); d < Math.min(end(t) - 1, t.d + 30); d += 1) { const p = at(t, d), q = Math.hypot(p[0] - x, p[1] - y); if (q < best) { best = q; bd = d; } }
  if (best > 9) return false; t.d = bd; t.lat = t.latT = t.latV = t.yaw = 0; t.ox = t.oy = t.oh = 0; t.i = 1; pose(t); const dh = wrap(h - t.h); if (Math.abs(dh) > 1.3) return false; t.ox = x - t.x; t.oy = y - t.y; t.oh = dh; t.v = 0; t.stuck = 0; pose(t); return true;
}
return { edges, nodes, signals, light, spawn, step, drop, rejoin, pose, close, closed, avoid, leads, rails(fn) { rail = fn; }, get shut() { return shut; } };
}
root.TrafficNet = TrafficNet; if (typeof module !== 'undefined') module.exports = TrafficNet;
})(typeof window !== 'undefined' ? window : globalThis);
