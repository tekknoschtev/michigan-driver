/* Ups and downs. The map says which roads are bridges; this works out how high every piece of road has to be.
   1. Where a bridge crosses another road, one goes up or the other goes down: a freeway rises over a street, but where a street crosses
      a freeway the freeway sinks into a trench and the street stays level, as it does in downtown Lansing. River bridges rise a little.
   2. Heights spread along the joined-up roads at a gentle grade, so ramps and nearby streets follow along.
   Where a street goes under the railroad (M.under), the tracks stay level and the street dips.
   3. Everything that is not level ground becomes a "lift": a strip with its own surface, sides and railings.
   No drawing in here, so node can test it (tools/test_heights.js). */
(function (root) {
'use strict';
const CLEAR = 5.6, BEAM = .9, OVER = 1.8, GRADE = [.13, .12, .10, .09, .09, .07], STEP = 5;
const closest = (x, y, a, b, c, d) => { const dx = c - a, dy = d - b, q = dx * dx + dy * dy || 1; return Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / q)); };
function Heights(M) {
  const R = M.roads, K = (x, y) => Math.round(x * 10) + ',' + Math.round(y * 10), CELL = 32, key = (i, j) => i * 4096 + j;
  if (M.lifts) return M.lifts;
  // ---- where a freeway or ramp loses a lane: the narrower piece starts as wide as the one before it and eases in, so there is no step ----
  const EASE = 32, linkish = r => r[0] === 5 || r[0] === 2 && r[3] && r[2] < 0, ends = new Map(), widen = new Map();
  R.forEach((r, i) => { if (!linkish(r)) return; const p = r[5], n = p.length; for (const [e, a, b] of [[0, 0, 2], [1, n - 2, n - 4]]) { const k = K(p[a], p[a + 1]); if (!ends.has(k)) ends.set(k, []); ends.get(k).push({ i, e, w: r[1], rank: r[0], h: Math.atan2(p[b + 1] - p[a + 1], p[b] - p[a]) }); } });
  for (const v of ends.values()) for (const a of v) {  // a: the wide one. Only the best continuation is widened, not a ramp that leaves beside it
    const turn = b => Math.PI - Math.abs(Math.atan2(Math.sin(a.h - b.h), Math.cos(a.h - b.h))), on = v.filter(b => b.i !== a.i && turn(b) < .45).sort((p, q) => q.w - p.w || turn(p) - turn(q))[0];
    if (!on || on.w > a.w - .5) continue; if (!widen.has(on.i)) widen.set(on.i, [0, 0]); const q = widen.get(on.i); q[on.e] = Math.max(q[on.e], a.w - on.w);
  }
  const runs = p => { const s = [0]; for (let k = 2; k < p.length; k += 2) s.push(s[s.length - 1] + Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1])); return s; };
  for (const [i, q] of widen) {                        // a point where each easing ends
    const r = R[i], p = r[5], s = runs(p), len = s[s.length - 1], T = Math.min(EASE, q[0] && q[1] ? len / 2 : len * .9); r[10] = [q[0], q[1], T, len];
    const out = [], stops = [...(q[0] ? [T] : []), ...(q[1] ? [len - T] : [])]; for (let k = 0; k < s.length; k++) { if (k) for (const t of stops) if (t > s[k - 1] + .3 && t < s[k] - .3) { const f = (t - s[k - 1]) / (s[k] - s[k - 1]); out.push(p[k * 2 - 2] + (p[k * 2] - p[k * 2 - 2]) * f, p[k * 2 - 1] + (p[k * 2 + 1] - p[k * 2 - 1]) * f); } out.push(p[k * 2], p[k * 2 + 1]); } r[5] = out;
  }
  const widths = r => r[10] && runs(r[5]).map(d => { const [a, b, T, len] = r[10]; return r[1] + Math.max(a * (1 - d / T), b * (1 - (len - d) / T), 0); });
  // ---- only the roads around a bridge matter ----
  const box = (p, m) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a - m, b - m, c + m, d + m]; };
  // ---- the railroad: every place a road meets the tracks. Level with them it is a crossing, and a bridge over them has to clear a train ----
  const rails0 = (M.tracks || []).flatMap(([, p], line) => { const o = []; for (let k = 0; k < p.length - 2; k += 2) o.push([p[k], p[k + 1], p[k + 2], p[k + 3], line]); return o; }), gates = [], passes = [];
  R.forEach((r, i) => { const p = r[5], b = box(p, 0); for (const t of rails0) { if (Math.max(t[0], t[2]) < b[0] || Math.min(t[0], t[2]) > b[2] || Math.max(t[1], t[3]) < b[1] || Math.min(t[1], t[3]) > b[3]) continue;
    for (let k = 0; k < p.length - 2; k += 2) { const ux = t[2] - t[0], uy = t[3] - t[1], vx = p[k + 2] - p[k], vy = p[k + 3] - p[k + 1], d = ux * vy - uy * vx; if (!d) continue; const wx = p[k] - t[0], wy = p[k + 1] - t[1], f = (wx * vy - wy * vx) / d, g = (wx * uy - wy * ux) / d; if (f < 0 || f > 1 || g < 0 || g > 1) continue;
      const q = { i, x: t[0] + ux * f, y: t[1] + uy * f, h: Math.atan2(uy, ux), rh: Math.atan2(vy, vx), w: r[1], rank: r[0], one: r[3], lines: [t[4]] }; if (r[6] > 0) passes.push(q); else if (r[6] === 0 && !(M.under || []).some(u => Math.hypot(u.x - q.x, u.y - q.y) < 14)) gates.push(q); } } });
  for (let a = 0; a < gates.length; a++) { const A = gates[a]; A.pts = [[A.x, A.y]]; for (let b = gates.length - 1; b > a; b--) { const B = gates[b]; if (M.names[R[B.i][2]] === M.names[R[A.i][2]] && B.rank === A.rank && Math.abs(Math.sin(A.rh - B.rh)) < .4 && Math.hypot(A.x - B.x, A.y - B.y) < 13 && Math.abs((B.x - A.x) * Math.sin(A.rh) - (B.y - A.y) * Math.cos(A.rh)) < 4) { A.lines.push(...B.lines); A.pts.push([B.x, B.y]); gates.splice(b, 1); } } A.x = A.pts.reduce((s, q) => s + q[0], 0) / A.pts.length; A.y = A.pts.reduce((s, q) => s + q[1], 0) / A.pts.length; }      // tracks side by side make one crossing
  const bb = R.map(r => box(r[5], 0)), hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], ups = []; R.forEach((r, i) => { if (r[6] > 0) ups.push(i); });
  const low = (M.under || []).map(u => ({ ...u, z: -(u.clear + BEAM) })), zone = [...ups.map(i => box(R[i][5], 180)), ...low.map(u => [u.x - 130, u.y - 130, u.x + 130, u.y + 130])], ids = []; R.forEach((r, i) => { if (r[6] >= 0 && zone.some(z => hit(z, bb[i]))) ids.push(i); });
  const link = r => r[0] === 5 || r[0] === 2 && r[3] && r[2] < 0;      // a freeway or one of its ramps
  const nodes = [], named = new Map(), line = new Map();
  const node = (x, y, i) => { const n = { x, y, lo: -99, hi: 99, z: 0, to: [], r: i }; nodes.push(n); return n; };
  for (const i of ids) {                               // a point every few metres; points that roads share stay shared
    const r = R[i], p = r[5], L = [], g = GRADE[link(r) && r[0] === 2 ? 3 : r[0]];
    const shared = (x, y) => { const k = K(x, y); let n = named.get(k); if (!n) named.set(k, n = node(x, y, i)); return n; };
    for (let k = 0; k < p.length; k += 2) {
      if (k) { const ax = p[k - 2], ay = p[k - 1], l = Math.hypot(p[k] - ax, p[k + 1] - ay), m = Math.ceil(l / STEP); for (let j = 1; j < m; j++) L.push(node(ax + (p[k] - ax) * j / m, ay + (p[k + 1] - ay) * j / m, i)); }
      const n = shared(p[k], p[k + 1]); if (L[L.length - 1] !== n) L.push(n);
    }
    for (let k = 1; k < L.length; k++) { const a = L[k - 1], b = L[k], d = Math.hypot(a.x - b.x, a.y - b.y) * g; a.to.push([b, d]); b.to.push([a, d]); } line.set(i, L);
  }
  // ---- where bridges cross other roads ----
  const cross = [];
  for (const i of ups) { const a = R[i], P = a[5]; for (const j of ids) { const b = R[j], Q = b[5]; if (b[6] >= a[6] || !hit(bb[i], bb[j])) continue;
    for (let k = 0; k < P.length - 2; k += 2) for (let m = 0; m < Q.length - 2; m += 2) { const ux = P[k + 2] - P[k], uy = P[k + 3] - P[k + 1], vx = Q[m + 2] - Q[m], vy = Q[m + 3] - Q[m + 1], d = ux * vy - uy * vx; if (!d) continue; const wx = Q[m] - P[k], wy = Q[m + 1] - P[k + 1], t = (wx * vy - wy * vx) / d, u = (wx * uy - wy * ux) / d; if (t < .005 || t > .995 || u < 0 || u > 1) continue;
      cross.push({ i, j, x: P[k] + ux * t, y: P[k + 1] + uy * t, sink: !link(a) && link(b), s: Math.max(.35, Math.abs(d) / (Math.hypot(ux, uy) * Math.hypot(vx, vy))) }); } } }
  const sunk = new Set(cross.filter(c => c.sink).map(c => c.i)); for (const c of cross) if (sunk.has(c.i)) c.sink = true;
  // side by side and overlapping, as where a ramp leaves the freeway: those keep the same height
  const cells = new Map(); for (const i of ids) line.get(i).forEach((n, k, L) => { const a = L[Math.max(0, k - 1)], b = L[Math.min(L.length - 1, k + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, c = key(Math.floor(n.x / CELL), Math.floor(n.y / CELL)); if (!cells.has(c)) cells.set(c, []); cells.get(c).push([n, i, (b.x - a.x) / l, (b.y - a.y) / l]); });
  const pair = new Set(cross.map(c => c.i + '_' + c.j)), near = (x, y, r, fn) => { for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (let b = Math.floor((y - r) / CELL); b <= Math.floor((y + r) / CELL); b++) for (const q of cells.get(key(a, b)) || []) { const d = Math.hypot(q[0].x - x, q[0].y - y); if (d <= r) fn(q, d); } };
  // ...except close to where one of them is about to pass over the road the other runs into
  const apart = new Map(), meets = new Map(); for (const i of ids) { const p = R[i][5]; for (const k of [K(p[0], p[1]), K(p[p.length - 2], p[p.length - 1])]) { if (!meets.has(k)) meets.set(k, new Set()); meets.get(k).add(i); } }
  const nexts = i => { const p = R[i][5]; return [K(p[0], p[1]), K(p[p.length - 2], p[p.length - 1])].flatMap(k => [...meets.get(k)]); };
  for (const c of cross) for (const [a, b] of [[c.i, c.j], [c.j, c.i]]) for (const o of nexts(b)) if (o !== a && o !== b) { const k = Math.min(a, o) + '_' + Math.max(a, o); if (!apart.has(k)) apart.set(k, []); apart.get(k).push(c); }
  for (const l of cells.values()) for (const [n, i, ux, uy] of l) near(n.x, n.y, 14, ([m, j, vx, vy], d) => { if (j <= i || m === n || pair.has(i + '_' + j) || pair.has(j + '_' + i) || (apart.get(i + '_' + j) || []).some(q => Math.hypot(q.x - n.x, q.y - n.y) < 70) || Math.abs(ux * vy - uy * vx) > .4 || d > (R[i][1] + R[j][1]) / 2 + 1.5) return; const c = .02 + Math.max(0, d - STEP) * .02; n.to.push([m, c]); m.to.push([n, c]); });
  const spanOf = (i, x, y, r) => line.get(i).filter(n => Math.hypot(n.x - x, n.y - y) <= r);
  const over = new Set(cross.filter(c => !c.sink).map(c => c.i));
  for (const i of ups) if (!over.has(i) && !sunk.has(i)) { const L = line.get(i); for (const n of L.length > 2 ? L.slice(1, -1) : L) n.lo = Math.max(n.lo, OVER); }
  for (const i of sunk) for (const n of line.get(i)) n.fix = true;      // streets over a trench stay level
  // some points are settled outright: the bridge and what passes below it. Everything else stays as level as the grades allow.
  const pin = (n, z) => { n.pin = n.pin === undefined ? z : n.pin < 0 || z < 0 ? Math.min(n.pin, z) : Math.max(n.pin, z); };
  for (const c of cross) { const ra = R[c.i][1] / 2, rb = R[c.j][1] / 2; c.up = spanOf(c.i, c.x, c.y, (rb + 2) / c.s + 3); c.down = spanOf(c.j, c.x, c.y, (ra + 3) / c.s + 3); if (c.sink) for (const n of c.down) pin(n, -CLEAR); }
  for (let pass = 0; pass < 3; pass++) for (const c of cross) if (!c.sink) { for (const n of c.down) if (n.pin === undefined) pin(n, 0); const under = Math.max(...c.down.map(n => n.pin), -CLEAR); for (const n of c.up) n.pin = Math.max(n.pin || 0, under + CLEAR); }
  for (const q of passes) { const s = Math.max(.35, Math.abs(Math.sin(q.h - q.rh))); if (!line.has(q.i)) continue; for (const n of spanOf(q.i, q.x, q.y, 5 / s + 3)) n.pin = Math.max(n.pin || 0, CLEAR); over.add(q.i); sunk.delete(q.i); for (const n of line.get(q.i)) n.fix = false; }
  for (const g of gates) if (line.has(g.i)) for (const n of spanOf(g.i, g.x, g.y, 9)) if (n.pin === undefined) n.pin = 0;
  const dips = new Set();
  for (const u of low) for (const i of ids) if (R[i][0] && R[i][6] === 0 && M.names[R[i][2]] === u.n) {      // the street under the railroad, down for the whole width of the bridge
    for (const n of line.get(i)) { const dx = n.x - u.x, dy = n.y - u.y, a = -dx * Math.sin(u.h) + dy * Math.cos(u.h), b = dx * Math.cos(u.h) + dy * Math.sin(u.h); if (Math.abs(a) < u.w / 2 + 5 && Math.abs(b) < 14) { pin(n, u.z); u.road = Math.max(u.road || 0, R[i][1]); const L = line.get(i), k = L.indexOf(n), p = L[Math.max(0, k - 1)], q = L[Math.min(L.length - 1, k + 1)]; u.dir = Math.atan2(q.y - p.y, q.x - p.x); } if (Math.hypot(dx, dy) < 130) dips.add(i); } }
  for (const i of over) {                              // a long bridge stays up from its first crossing to its last, and clear of the water beyond
    const L = line.get(i), at = L.map((n, k) => n.pin >= CLEAR ? k : -1).filter(k => k >= 0), a = Math.min(...at), b = Math.max(...at); L.forEach((n, k) => { if (k > a && k < b && !(n.pin >= CLEAR)) n.pin = CLEAR; else if (k && k < L.length - 1) n.lo = Math.max(n.lo, OVER); });
  }
  for (const n of nodes) { if (n.fix) n.pin = 0; if (n.pin !== undefined) n.lo = n.hi = n.pin; }
  for (const [k, sign] of [['lo', 1], ['hi', -1]]) {   // 'lo': at least this high, 'hi': at most this high
    let q = nodes.filter(n => Math.abs(n[k]) < 90), guard = 0;
    while (q.length && guard++ < 4000) { const nx = new Set(); for (const n of q) for (const [m, c] of n.to) { const v = n[k] - sign * c; if (m.pin === undefined && (sign > 0 ? v > m[k] + .001 : v < m[k] - .001)) { m[k] = v; nx.add(m); } } q = [...nx]; }
  }
  const torn = []; for (const n of nodes) { if (n.lo > n.hi + .01) { torn.push(n); n.z = (n.lo + n.hi) / 2; } else n.z = Math.min(Math.max(0, n.lo), n.hi); if (n.pin !== undefined) n.z = n.pin; }
  for (let k = 0; k < 300; k++) for (const n of torn) { let s = 0, w = 0; for (const [m, c] of n.to) { const q = 1 / (c + .02); s += m.z * q; w += q; } if (w) n.z = s / w; }      // too close together for a gentle grade: a straight slope from one to the other
  const fixed = n => n.fix || n.pin !== undefined;
  for (let k = 0; k < 4; k++) { for (const n of nodes) if (!fixed(n) && n.to.length) { let s = 0; for (const [m] of n.to) s += m.z; n.zz = n.z * .5 + s / n.to.length * .5; } for (const n of nodes) if (!fixed(n) && n.to.length) n.z = n.zz; }      // round off the corners
  for (const n of nodes) if (Math.abs(n.z) < .05) n.z = 0;
  // ---- write the heights back, and cut out the lifts ----
  const slopes = new Map(), lifts = [], flat = [], spans = new Set([...cross, ...passes].map(c => c.i));
  R.forEach((r, i) => { const L = line.get(i); if (!L || r[6] <= 0 && L.every(n => !n.z)) { flat.push([i, r[5], widths(r)]); return; }
    r[5] = L.flatMap(n => [n.x, n.y]); r[8] = L.map(n => Math.round(n.z * 100) / 100); const ws = widths(r);
    const side = r[6] > 0 || r[0] && !link(r) ? link(r) ? 1 : 2.6 : 1, put = (a, b, up) => { if (b > a) lifts.push({ r: i, lay: r[6], dip: dips.has(i), rank: r[0], w: r[1], W: r[1] + side * 2, ws: ws && ws.slice(a, b + 1), open: r[6] > 0 && spans.has(i), p: L.slice(a, b + 1).flatMap(n => [n.x, n.y]), z: r[8].slice(a, b + 1), up }); };
    if (r[6] > 0) { put(0, L.length - 1); return; }
    let a = 0, was = null; for (let k = 0; k < L.length - 1; k++) { const on = L[k].z !== 0 || L[k + 1].z !== 0; if (was === null) was = on; if (on !== was) { was ? put(a, k) : flat.push([i, r[5].slice(a * 2, k * 2 + 2), ws && ws.slice(a, k + 1)]); a = k; was = on; } } was ? put(a, L.length - 1) : flat.push([i, r[5].slice(a * 2), ws && ws.slice(a)]);
  });
  // ---- footbridges: beside a road bridge they match it, over a street or a freeway they arch high enough to drive under, elsewhere they stay low ----
  const grid = new Map(), into = L => { L.half = L.z.map((z, k) => (L.W + (L.ws ? L.ws[k] - L.w : 0)) / 2); L.bb = box(L.p, Math.max(...L.half) + 1); for (let k = 0; k < L.z.length - 1; k++) { const e = [L.p[k * 2], L.p[k * 2 + 1], L.p[k * 2 + 2], L.p[k * 2 + 3], L.z[k], L.z[k + 1], L, L.half[k], L.half[k + 1]], m = Math.max(e[7], e[8]) + 2; for (let i = Math.floor((Math.min(e[0], e[2]) - m) / CELL); i <= Math.floor((Math.max(e[0], e[2]) + m) / CELL); i++) for (let j = Math.floor((Math.min(e[1], e[3]) - m) / CELL); j <= Math.floor((Math.max(e[1], e[3]) + m) / CELL); j++) { const q = key(i, j); if (!grid.has(q)) grid.set(q, []); grid.get(q).push(e); } } };
  lifts.forEach(into); const at = (x, y) => grid.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) || [];
  const on = (x, y, gap, fn) => { for (const e of at(x, y)) { const t = closest(x, y, e[0], e[1], e[2], e[3]), d = Math.hypot(e[0] + (e[2] - e[0]) * t - x, e[1] + (e[3] - e[1]) * t - y); const h = e[7] + (e[8] - e[7]) * t; if (d <= h + gap) fn(e[6], e[4] + (e[5] - e[4]) * t, d, e, h); } };
  const pieces = (M.spans || []).map(([w, p]) => [w, p.slice()]);      // the map often cuts a bridge into ramp, deck and ramp: pieces that meet end to end are one bridge
  for (let a = 0; a < pieces.length; a++) for (let again = true; again;) { again = false; const A = pieces[a][1]; for (const tail of [true, false]) { const x = tail ? A[A.length - 2] : A[0], y = tail ? A[A.length - 1] : A[1], m = pieces.filter((q, b) => b !== a && [0, q[1].length - 2].some(k => Math.hypot(q[1][k] - x, q[1][k + 1] - y) < .1)); if (m.length !== 1) continue;
    const pts = q => { const o = []; for (let k = 0; k < q.length; k += 2) o.push([q[k], q[k + 1]]); return o; }, one = pts(A), two = pts(m[0][1]); if (!tail) one.reverse(); if (Math.hypot(two[0][0] - x, two[0][1] - y) >= .1) two.reverse(); const b = pieces.indexOf(m[0]); pieces[a] = [Math.max(pieces[a][0], m[0][0]), [...one, ...two.slice(1)].flat()]; pieces.splice(b, 1); if (b < a) a--; again = true; break; } }
  /* Where a footbridge passes over level streets: how far along it the first one begins and the last one ends */
  const streets = P => { let s = 0, from = 1e9, to = -1e9; const b = box(P.flat(), 0), list = [...flat, ...lifts.filter(l => l.dip).map(l => [l.r, l.p])].filter(f => hit(bb[f[0]], b)); for (let k = 1; k < P.length; k++) { const [ax, ay] = P[k - 1], ux = P[k][0] - ax, uy = P[k][1] - ay, l = Math.hypot(ux, uy);
    for (const [i, q] of list) for (let m = 0; m < q.length - 2; m += 2) { const vx = q[m + 2] - q[m], vy = q[m + 3] - q[m + 1], d = ux * vy - uy * vx; if (!d) continue; const wx = q[m] - ax, wy = q[m + 1] - ay, t = (wx * vy - wy * vx) / d, u = (wx * uy - wy * ux) / d; if (t < 0 || t > 1 || u < 0 || u > 1) continue; const h = R[i][1] / 2 / Math.max(.35, Math.abs(d) / (l * Math.hypot(vx, vy))) + 1.5; from = Math.min(from, s + t * l - h); to = Math.max(to, s + t * l + h); } s += l; } return to > from ? [from, to, s] : null; };
  const HEAD = 4.2, STAIR = .8, feet = [], doors = [];      // doors: where one footbridge starts from the side of another, which needs a gap in its railing
  for (const [w, p] of pieces) {
    const P = []; for (let k = 0; k < p.length; k += 2) { if (k) { const l = Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]), m = Math.ceil(l / 3); for (let j = 1; j < m; j++) P.push([p[k - 2] + (p[k] - p[k - 2]) * j / m, p[k - 1] + (p[k + 1] - p[k - 1]) * j / m]); } P.push([p[k], p[k + 1]]); }
    const gap = streets(P); if (gap) for (const e of [0, 1]) { const have = e ? gap[2] - gap[1] : gap[0], more = HEAD / STAIR - have, n = P.length, a = P[e ? n - 1 : 0], b = P[e ? n - 2 : 1]; if (more <= 0 || feet.some(f => f.P.some(q => Math.hypot(q[0] - a[0], q[1] - a[1]) < 1.6))) continue; const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m = Math.ceil(more / 3); for (let j = 1; j <= m; j++) { const q = [a[0] + (a[0] - b[0]) / l * more * j / m, a[1] + (a[1] - b[1]) / l * more * j / m]; e ? P.push(q) : P.unshift(q); } if (!e) { gap[0] += more; gap[1] += more; } gap[2] += more; }      // no room for the steps: they start a little further out
    let s = 0; const run = P.map((q, k) => s += k ? Math.hypot(q[0] - P[k - 1][0], q[1] - P[k - 1][1]) : 0); let part = 0, trench = false, tall = 0, stone = false;
    for (const q of P) { on(q[0], q[1], 0, (l, z) => { if (l.lay > 0) part++; if (z < -.3 && !l.dip) trench = true; }); } if (part > P.length * .5) continue;      // already part of a wider bridge
    for (const q of P) on(q[0], q[1], 6, (l, z) => { if (l.lay > 0 && !(l.foot && l.open)) { tall = Math.max(tall, z); stone = true; } });
    const over = !trench && (!!gap || R.some((r, i) => r[0] === 5 && hit(bb[i], box(p, 0)) && flat.some(f => f[0] === i))), top = trench ? 0 : over ? CLEAR : tall || 1.1, rise = over ? .32 : .16;
    const foot = [0, 1].map(e => { const q = P[e ? P.length - 1 : 0]; let z = 0; if (over) for (const f of feet) f.P.forEach((o, k) => { if (Math.hypot(o[0] - q[0], o[1] - q[1]) < 1.6) z = Math.max(z, f.z[k]); }); return z; }), climb = [0, 1].map(e => gap && over ? Math.max(rise, Math.min(STAIR, (HEAD - foot[e]) / Math.max(.1, e ? gap[2] - gap[1] : gap[0]))) : rise);      // an end can rest on another footbridge; steeper where the street is close
    const L = { r: -1, lay: 1, rank: -1, w: w, W: w + .8, open: trench || over, foot: true, stone, rest: foot, p: P.flat(), z: run.map(d => Math.round(Math.min(top, foot[0] + d * climb[0], foot[1] + (s - d) * climb[1]) * 100) / 100) }; lifts.push(L); into(L); feet.push({ P, z: L.z }); foot.forEach((z, e) => { const n = P.length - 1, q = P[e ? n : 0], o = P[e ? n - 1 : 1]; if (z > 0) doors.push([q[0], q[1], o[0] - q[0], o[1] - q[1], L]); });
  }
  for (const u of low) {                               // the railroad's deck, level with the ground, from bank to bank
    if (!u.road) continue; const s = Math.max(.35, Math.abs(Math.sin(u.dir - u.h))), half = (u.road / 2 + 2.6 - u.z * 1.5) / s + 2, m = Math.ceil(half * 2 / STEP), p = []; for (let k = 0; k <= m; k++) { const d = -half + half * 2 * k / m; p.push(u.x + Math.cos(u.h) * d, u.y + Math.sin(u.h) * d); }
    const L = { r: -1, lay: 1, rank: -1, w: u.w, W: u.w, open: true, rail: u, p, z: new Array(m + 1).fill(0) }; u.lift = L; u.half = half; lifts.push(L); into(L);
  }
  // ---- sides: walls and railings, left out where another road joins at the same height ----
  const roadCells = new Map(); for (const [i, p, ws] of flat) for (let k = 0; k < p.length - 2; k += 2) { const w = ws ? (ws[k / 2] + ws[k / 2 + 1]) / 4 : R[i][1] / 2; { const e = [p[k], p[k + 1], p[k + 2], p[k + 3], w]; for (let a = Math.floor((Math.min(e[0], e[2]) - w) / CELL); a <= Math.floor((Math.max(e[0], e[2]) + w) / CELL); a++) for (let b = Math.floor((Math.min(e[1], e[3]) - w) / CELL); b <= Math.floor((Math.max(e[1], e[3]) + w) / CELL); b++) { const q = key(a, b); if (!grid.has(q)) continue; if (!roadCells.has(q)) roadCells.set(q, []); roadCells.get(q).push(e); } } }
  const joins = (x, y, z, L) => { let yes = false; on(x, y, -.25, (o, oz) => { if (o !== L && !(o.foot && !L.foot) && Math.abs(oz - z) < .8) yes = true; }); if (!yes && Math.abs(z) < .8) for (const e of roadCells.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) || []) { const t = closest(x, y, e[0], e[1], e[2], e[3]); if (Math.hypot(e[0] + (e[2] - e[0]) * t - x, e[1] + (e[3] - e[1]) * t - y) < e[4] - .25) return true; } return yes; };
  const rails = [], banks = [], BANK = 1.5;
  const flatNear = (x, y, gap) => (roadCells.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) || []).some(e => { const t = closest(x, y, e[0], e[1], e[2], e[3]); return Math.hypot(e[0] + (e[2] - e[0]) * t - x, e[1] + (e[3] - e[1]) * t - y) < e[4] + gap; });
  /* How far a grass bank can reach out from the edge of a trench: [width, height it ends at] */
  const bank = (L, x, y, nx, ny, z) => { if (z > -.05) return [0, 0]; const full = -z * BANK; for (let d = .5; d < full * 2; d += .5) { const px = x + nx * d, py = y + ny * d; let deep = false, block = d < full + 1 && flatNear(px, py, 1.2); on(px, py, 0, (o, oz) => { if (o === L || o.lay > 0) return; if (oz < -1) deep = true; else if (d < full + 1) block = true; }); if (deep) return [d / 2 + .7, z + (d / 2 + .7) / BANK]; if (block) return [Math.max(0, d - 1), 0]; } return [full, 0]; };
  for (const L of lifts) {
    const n = L.z.length, P = L.p; L.nx = []; L.ny = [];
    for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), one = (i, j) => { const dx = P[j * 2] - P[i * 2], dy = P[j * 2 + 1] - P[i * 2 + 1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; }, u = one(a, k === a ? b : k), v = one(k === b ? a : k, b); let x = u[0] + v[0], y = u[1] + v[1]; const l = Math.hypot(x, y) || 1, c = Math.max(.6, l / 2); L.nx.push(x / l / c); L.ny.push(y / l / c); }
  }
  /* Two pieces that carry on into each other share one edge line, so no wedge opens between them on a bend */
  const tips = new Map(); for (const L of lifts) if (!L.foot) for (const [k, d] of [[0, 1], [L.z.length - 1, -1]]) { const q = K(L.p[k * 2], L.p[k * 2 + 1]); if (!tips.has(q)) tips.set(q, []); tips.get(q).push({ L, k, d, x: L.nx[k] * d, y: L.ny[k] * d }); }      // x, y: the normal as seen leaving the point
  for (const v of tips.values()) { const done = new Set(), pairs = []; for (let a = 0; a < v.length; a++) for (let b = a + 1; b < v.length; b++) { const A = v[a], B = v[b], c = (A.x * B.x + A.y * B.y) / (Math.hypot(A.x, A.y) * Math.hypot(B.x, B.y)); if (c < -.8 && Math.abs(A.L.z[A.k] - B.L.z[B.k]) < .3) pairs.push([c - Math.min(A.L.half[A.k], B.L.half[B.k]) * .1, A, B]); } pairs.sort((p, q) => p[0] - q[0]);
    for (const [, A, B] of pairs) { if (done.has(A) || done.has(B)) continue; done.add(A); done.add(B); let x = A.x - B.x, y = A.y - B.y; const l = Math.hypot(x, y); x /= l; y /= l; const f = 1 / Math.max(.6, x * A.x + y * A.y); for (const [T, g] of [[A, 1], [B, -1]]) { T.L.nx[T.k] = x * f * g * T.d; T.L.ny[T.k] = y * f * g * T.d; T.L.tip = T.L.tip || {}; T.L.tip[T.k] = true; } } }
  for (const L of lifts) {
    const n = L.z.length, P = L.p;
    L.sides = [];
    for (const s of [-1, 1]) { const reach = L.lay > 0 ? null : L.z.map((z, k) => bank(L, P[k * 2] + L.nx[k] * s * L.half[k], P[k * 2 + 1] + L.ny[k] * s * L.half[k], L.nx[k] * s, L.ny[k] * s, z));
    for (let k = 0; k < n - 1; k++) {
      const q = j => [P[j * 2] + L.nx[j] * s * L.half[j], P[j * 2 + 1] + L.ny[j] * s * L.half[j]], A = q(k), B = q(k + 1), z = (L.z[k] + L.z[k + 1]) / 2, x = (A[0] + B[0]) / 2, y = (A[1] + B[1]) / 2, join = joins(x, y, z, L) || !!L.rest && (!k && L.rest[0] > 0 || k === n - 2 && L.rest[1] > 0) || !!L.foot && doors.some(d => d[4] !== L && Math.hypot(x - d[0], y - d[1]) < 2.2 && (x - d[0]) * d[2] + (y - d[1]) * d[3] > 0);
      let roof = 99, trench = false; on(x, y, 0, (o, oz) => { if (o === L) return; if (oz > z + 2.5) roof = Math.min(roof, oz); if (oz < -1) trench = true; });
      const S = { a: A, b: B, za: L.z[k], zb: L.z[k + 1], s, join, roof, deep: z < -.05 && !(L.lay > 0), rail: !join && (Math.abs(z) > .6 || L.lay > 0 && (trench || z > .6 || L.foot && z > .35)) && !(z < 0 && roof < 1) };
      if (S.deep && !join && Math.max(reach[k][0], reach[k + 1][0]) > .8) {      // a sloping bank, with a guard rail below and a railing on top
        const o = j => [P[j * 2] + L.nx[j] * s * (L.half[j] + reach[j][0]), P[j * 2 + 1] + L.ny[j] * s * (L.half[j] + reach[j][0]), reach[j][1]], C = o(k), D = o(k + 1); S.bank = [C, D]; S.ridge = C[2] < -.3 && D[2] < -.3; S.rail = S.rail && !S.ridge; const e = [...A, ...B, S.za, S.zb, C, D]; banks.push(e);
        for (let i = Math.floor(Math.min(A[0], B[0], C[0], D[0]) / CELL); i <= Math.floor(Math.max(A[0], B[0], C[0], D[0]) / CELL); i++) for (let j = Math.floor(Math.min(A[1], B[1], C[1], D[1]) / CELL); j <= Math.floor(Math.max(A[1], B[1], C[1], D[1]) / CELL); j++) { const q = key(i, j); if (!slopes.has(q)) slopes.set(q, []); slopes.get(q).push(e); }
        if (z < -.6) { rails.push([...A, ...B, { lo: -99, hi: z + 1.1 }]); if (S.rail) rails.push([C[0], C[1], D[0], D[1], { lo: -1.5, hi: roof < 1 ? -1.6 : 1.1 }]); } L.sides.push(S); continue;
      }
      L.sides.push(S); if (join || Math.abs(z) < .6 && !S.rail) continue;
      rails.push([...A, ...B, S.deep ? { lo: -99, hi: roof < 1 ? -1.6 : 1.1 } : { lo: L.open && z > 3.4 || L.lay > 0 && z < .6 ? z - 1.5 : -.9, hi: z + 1.1 }]);
    } }
  }
  /* The grass bank at (x, y), if there is one: its height there */
  const slope = (x, y) => { let z = null; for (const e of slopes.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) || []) { const dx = e[2] - e[0], dy = e[3] - e[1], q = dx * dx + dy * dy || 1, t = ((x - e[0]) * dx + (y - e[1]) * dy) / q; if (t < -.05 || t > 1.05) continue; const C = e[6], D = e[7], ax = e[0] + dx * t, ay = e[1] + dy * t, bx = C[0] + (D[0] - C[0]) * t, by = C[1] + (D[1] - C[1]) * t, w = Math.hypot(bx - ax, by - ay), d = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (w || 1); if (w < .1 || d < 0 || d > w) continue; const lo = e[4] + (e[5] - e[4]) * t, h = lo + (C[2] + (D[2] - C[2]) * t - lo) * d / w; if (z === null || h > z) z = h; } return z; };
  /* The surface under (x, y) for something at height e: the highest one it is standing on or above */
  function floor(x, y, e) {
    let best = -99, low = 99, ground = true; const mid = new Map(); on(x, y, .05, (L, z, d) => { const q = mid.get(L); if (!q || d < q[1]) mid.set(L, [z, d]); });      // on a wide, steep street the piece before also reaches here: the closest one counts
    on(x, y, .05, (L, z, d) => { const q = mid.get(L); if (d > q[1] + .01 && Math.abs(z - q[0]) < 1.6) return; if (z < -.05 && !(L.lay > 0) || z > .05 && !(L.open && z > 3.4)) { ground = false; } if (z <= e + .8 && z > best) best = z; if (z < low) low = z; });
    if (ground) { const b = slope(x, y); if (b !== null) { if (b <= e + .8 && b > best) best = b; low = Math.min(low, b); ground = false; } }
    if (ground) { if (0 <= e + .8 && best < 0) best = 0; low = Math.min(low, 0); } return best > -99 ? best : low === 99 ? 0 : low;
  }
  const level = (x, y) => { let d0 = 1e9, z0 = null; on(x, y, 0, (L, z, d) => { if (d < d0) { d0 = d; z0 = z; } }); return z0 === null ? 0 : z0; };      // the road whose middle is closest
  const lifted = (x, y, gap) => { let yes = false; on(x, y, gap, (L, z) => { yes = yes || Math.abs(z) > .25 || L.lay > 0; }); return yes || slope(x, y) !== null; };
  return M.lifts = { lifts, flat, rails, floor, level, lifted, on, slope, banks, nodes, line, cross, under: low.filter(u => u.lift), gates, passes, CLEAR, BEAM };
}
root.Heights = Heights; if (typeof module !== 'undefined') module.exports = Heights;
})(typeof window !== 'undefined' ? window : globalThis);
