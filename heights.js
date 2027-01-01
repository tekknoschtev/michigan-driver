/* Ups and downs. The map says which roads are bridges; this works out how high every piece of road has to be.
   1. Where a bridge crosses another road, one goes up or the other goes down: a freeway rises over a street, but where a street crosses
      a freeway the freeway sinks into a trench and the street stays level, as it does in downtown Lansing. River bridges rise a little.
   2. Heights spread along the joined-up roads at a gentle grade, so ramps and nearby streets follow along.
   3. Everything that is not level ground becomes a "lift": a strip with its own surface, sides and railings.
   No drawing in here, so node can test it (tools/test_heights.js). */
(function (root) {
'use strict';
const CLEAR = 5.6, OVER = 1.8, GRADE = [.13, .12, .10, .09, .09, .07], STEP = 5;
const closest = (x, y, a, b, c, d) => { const dx = c - a, dy = d - b, q = dx * dx + dy * dy || 1; return Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / q)); };
function Heights(M) {
  const R = M.roads, K = (x, y) => Math.round(x * 10) + ',' + Math.round(y * 10), CELL = 32, key = (i, j) => i * 4096 + j;
  if (M.lifts) return M.lifts;
  // ---- only the roads around a bridge matter ----
  const box = (p, m) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a - m, b - m, c + m, d + m]; };
  const bb = R.map(r => box(r[5], 0)), hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], ups = []; R.forEach((r, i) => { if (r[6] > 0) ups.push(i); });
  const zone = ups.map(i => box(R[i][5], 180)), ids = []; R.forEach((r, i) => { if (r[6] >= 0 && zone.some(z => hit(z, bb[i]))) ids.push(i); });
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
  for (const l of cells.values()) for (const [n, i, ux, uy] of l) near(n.x, n.y, 14, ([m, j, vx, vy], d) => { if (j <= i || m === n || pair.has(i + '_' + j) || pair.has(j + '_' + i) || Math.abs(ux * vy - uy * vx) > .4 || d > (R[i][1] + R[j][1]) / 2 + 1.5) return; const c = .02 + Math.max(0, d - STEP) * .02; n.to.push([m, c]); m.to.push([n, c]); });
  const spanOf = (i, x, y, r) => line.get(i).filter(n => Math.hypot(n.x - x, n.y - y) <= r);
  const over = new Set(cross.filter(c => !c.sink).map(c => c.i));
  for (const i of ups) if (!over.has(i) && !sunk.has(i)) { const L = line.get(i); for (const n of L.length > 2 ? L.slice(1, -1) : L) n.lo = Math.max(n.lo, OVER); }
  for (const i of sunk) for (const n of line.get(i)) n.fix = true;      // streets over a trench stay level
  // some points are settled outright: the bridge and what passes below it. Everything else stays as level as the grades allow.
  const pin = (n, z) => { n.pin = n.pin === undefined ? z : n.pin < 0 || z < 0 ? Math.min(n.pin, z) : Math.max(n.pin, z); };
  for (const c of cross) { const ra = R[c.i][1] / 2, rb = R[c.j][1] / 2; c.up = spanOf(c.i, c.x, c.y, (rb + 2) / c.s + 3); c.down = spanOf(c.j, c.x, c.y, (ra + 3) / c.s + 3); if (c.sink) for (const n of c.down) pin(n, -CLEAR); }
  for (let pass = 0; pass < 3; pass++) for (const c of cross) if (!c.sink) { for (const n of c.down) if (n.pin === undefined) pin(n, 0); const under = Math.max(...c.down.map(n => n.pin), -CLEAR); for (const n of c.up) n.pin = Math.max(n.pin || 0, under + CLEAR); }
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
  const slopes = new Map(), lifts = [], flat = [], spans = new Set(cross.map(c => c.i));
  R.forEach((r, i) => { const L = line.get(i); if (!L || r[6] <= 0 && L.every(n => !n.z)) { flat.push([i, r[5]]); return; }
    r[5] = L.flatMap(n => [n.x, n.y]); r[8] = L.map(n => Math.round(n.z * 100) / 100);
    const side = r[6] > 0 || r[0] && !link(r) ? link(r) ? 1 : 2.6 : 1, put = (a, b, up) => { if (b > a) lifts.push({ r: i, lay: r[6], rank: r[0], w: r[1], W: r[1] + side * 2, open: r[6] > 0 && spans.has(i), p: L.slice(a, b + 1).flatMap(n => [n.x, n.y]), z: r[8].slice(a, b + 1), up }); };
    if (r[6] > 0) { put(0, L.length - 1); return; }
    let a = 0, was = null; for (let k = 0; k < L.length - 1; k++) { const on = L[k].z !== 0 || L[k + 1].z !== 0; if (was === null) was = on; if (on !== was) { was ? put(a, k) : flat.push([i, r[5].slice(a * 2, k * 2 + 2)]); a = k; was = on; } } was ? put(a, L.length - 1) : flat.push([i, r[5].slice(a * 2)]);
  });
  // ---- footbridges: beside a road bridge they match it, elsewhere they arch over ----
  const grid = new Map(), into = L => { L.bb = box(L.p, L.W / 2 + 1); for (let k = 0; k < L.z.length - 1; k++) { const e = [L.p[k * 2], L.p[k * 2 + 1], L.p[k * 2 + 2], L.p[k * 2 + 3], L.z[k], L.z[k + 1], L], m = L.W / 2 + 2; for (let i = Math.floor((Math.min(e[0], e[2]) - m) / CELL); i <= Math.floor((Math.max(e[0], e[2]) + m) / CELL); i++) for (let j = Math.floor((Math.min(e[1], e[3]) - m) / CELL); j <= Math.floor((Math.max(e[1], e[3]) + m) / CELL); j++) { const q = key(i, j); if (!grid.has(q)) grid.set(q, []); grid.get(q).push(e); } } };
  lifts.forEach(into); const at = (x, y) => grid.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) || [];
  const on = (x, y, gap, fn) => { for (const e of at(x, y)) { const t = closest(x, y, e[0], e[1], e[2], e[3]), d = Math.hypot(e[0] + (e[2] - e[0]) * t - x, e[1] + (e[3] - e[1]) * t - y); if (d <= e[6].W / 2 + gap) fn(e[6], e[4] + (e[5] - e[4]) * t, d, e); } };
  for (const [w, p] of M.spans || []) {
    const P = []; for (let k = 0; k < p.length; k += 2) { if (k) { const l = Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]), m = Math.ceil(l / 3); for (let j = 1; j < m; j++) P.push([p[k - 2] + (p[k] - p[k - 2]) * j / m, p[k - 1] + (p[k + 1] - p[k - 1]) * j / m]); } P.push([p[k], p[k + 1]]); }
    let s = 0; const run = P.map((q, k) => s += k ? Math.hypot(q[0] - P[k - 1][0], q[1] - P[k - 1][1]) : 0); let part = 0, trench = false, tall = 0, stone = false;
    for (const q of P) { on(q[0], q[1], 0, (l, z) => { if (l.lay > 0) part++; if (z < -.3) trench = true; }); } if (part > P.length * .5) continue;      // already part of a wider bridge
    for (const q of P) on(q[0], q[1], 6, (l, z) => { if (l.lay > 0) { tall = Math.max(tall, z); stone = true; } });
    const over = !trench && R.some((r, i) => r[0] === 5 && hit(bb[i], box(p, 0)) && flat.some(f => f[0] === i)), top = trench ? 0 : over ? CLEAR : tall || 1.1, rise = over ? .32 : .16;
    const L = { r: -1, lay: 1, rank: -1, w: w, W: w + .8, open: trench || over, foot: true, stone, p: P.flat(), z: run.map(d => Math.round(Math.min(top, d * rise, (s - d) * rise) * 100) / 100) }; lifts.push(L); into(L);
  }
  // ---- sides: walls and railings, left out where another road joins at the same height ----
  const roadCells = new Map(); for (const [i, p] of flat) { const w = R[i][1] / 2; for (let k = 0; k < p.length - 2; k += 2) { const e = [p[k], p[k + 1], p[k + 2], p[k + 3], w]; for (let a = Math.floor((Math.min(e[0], e[2]) - w) / CELL); a <= Math.floor((Math.max(e[0], e[2]) + w) / CELL); a++) for (let b = Math.floor((Math.min(e[1], e[3]) - w) / CELL); b <= Math.floor((Math.max(e[1], e[3]) + w) / CELL); b++) { const q = key(a, b); if (!grid.has(q)) continue; if (!roadCells.has(q)) roadCells.set(q, []); roadCells.get(q).push(e); } } }
  const joins = (x, y, z, L) => { let yes = false; on(x, y, -.25, (o, oz) => { if (o !== L && !(o.foot && !L.foot) && Math.abs(oz - z) < .8) yes = true; }); if (!yes && Math.abs(z) < .8) for (const e of roadCells.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) || []) { const t = closest(x, y, e[0], e[1], e[2], e[3]); if (Math.hypot(e[0] + (e[2] - e[0]) * t - x, e[1] + (e[3] - e[1]) * t - y) < e[4] - .25) return true; } return yes; };
  const rails = [], banks = [], BANK = 1.5;
  const flatNear = (x, y, gap) => (roadCells.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) || []).some(e => { const t = closest(x, y, e[0], e[1], e[2], e[3]); return Math.hypot(e[0] + (e[2] - e[0]) * t - x, e[1] + (e[3] - e[1]) * t - y) < e[4] + gap; });
  /* How far a grass bank can reach out from the edge of a trench: [width, height it ends at] */
  const bank = (L, x, y, nx, ny, z) => { if (z > -.05) return [0, 0]; const full = -z * BANK; for (let d = .5; d < full * 2; d += .5) { const px = x + nx * d, py = y + ny * d; let deep = false, block = d < full + 1 && flatNear(px, py, 1.2); on(px, py, 0, (o, oz) => { if (o === L || o.lay > 0) return; if (oz < -1) deep = true; else if (d < full + 1) block = true; }); if (deep) return [d / 2 + .7, z + (d / 2 + .7) / BANK]; if (block) return [Math.max(0, d - 1), 0]; } return [full, 0]; };
  for (const L of lifts) {
    const n = L.z.length, P = L.p; L.nx = []; L.ny = [];
    for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), one = (i, j) => { const dx = P[j * 2] - P[i * 2], dy = P[j * 2 + 1] - P[i * 2 + 1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; }, u = one(a, k === a ? b : k), v = one(k === b ? a : k, b); let x = u[0] + v[0], y = u[1] + v[1]; const l = Math.hypot(x, y) || 1, c = Math.max(.6, l / 2); L.nx.push(x / l / c); L.ny.push(y / l / c); }
    L.sides = [];
    for (const s of [-1, 1]) { const reach = L.lay > 0 ? null : L.z.map((z, k) => bank(L, P[k * 2] + L.nx[k] * s * L.W / 2, P[k * 2 + 1] + L.ny[k] * s * L.W / 2, L.nx[k] * s, L.ny[k] * s, z));
    for (let k = 0; k < n - 1; k++) {
      const q = j => [P[j * 2] + L.nx[j] * s * L.W / 2, P[j * 2 + 1] + L.ny[j] * s * L.W / 2], A = q(k), B = q(k + 1), z = (L.z[k] + L.z[k + 1]) / 2, x = (A[0] + B[0]) / 2, y = (A[1] + B[1]) / 2, join = joins(x, y, z, L);
      let roof = 99, trench = false; on(x, y, 0, (o, oz) => { if (o === L) return; if (oz > z + 2.5) roof = Math.min(roof, oz); if (oz < -1) trench = true; });
      const S = { a: A, b: B, za: L.z[k], zb: L.z[k + 1], s, join, roof, deep: z < -.05 && !(L.lay > 0), rail: !join && (Math.abs(z) > .6 || L.lay > 0 && (trench || z > .6 || L.foot && z > .35)) && !(z < 0 && roof < 1) };
      if (S.deep && !join && Math.max(reach[k][0], reach[k + 1][0]) > .8) {      // a sloping bank, with a guard rail below and a railing on top
        const o = j => [P[j * 2] + L.nx[j] * s * (L.W / 2 + reach[j][0]), P[j * 2 + 1] + L.ny[j] * s * (L.W / 2 + reach[j][0]), reach[j][1]], C = o(k), D = o(k + 1); S.bank = [C, D]; S.ridge = C[2] < -.3 && D[2] < -.3; S.rail = S.rail && !S.ridge; const e = [...A, ...B, S.za, S.zb, C, D]; banks.push(e);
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
    let best = -99, low = 99, ground = true; on(x, y, .05, (L, z) => { if (z < -.05 && !(L.lay > 0) || z > .05 && !(L.open && z > 3.4)) { ground = false; } if (z <= e + .8 && z > best) best = z; if (z < low) low = z; });
    if (ground) { const b = slope(x, y); if (b !== null) { if (b <= e + .8 && b > best) best = b; low = Math.min(low, b); ground = false; } }
    if (ground) { if (0 <= e + .8 && best < 0) best = 0; low = Math.min(low, 0); } return best > -99 ? best : low === 99 ? 0 : low;
  }
  const level = (x, y) => { let d0 = 1e9, z0 = null; on(x, y, 0, (L, z, d) => { if (d < d0) { d0 = d; z0 = z; } }); return z0 === null ? 0 : z0; };      // the road whose middle is closest
  const lifted = (x, y, gap) => { let yes = false; on(x, y, gap, (L, z) => { yes = yes || Math.abs(z) > .25 || L.lay > 0; }); return yes || slope(x, y) !== null; };
  return M.lifts = { lifts, flat, rails, floor, level, lifted, on, slope, banks, nodes, line, cross, CLEAR };
}
root.Heights = Heights; if (typeof module !== 'undefined') module.exports = Heights;
})(typeof window !== 'undefined' ? window : globalThis);
