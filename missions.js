/* The list of missions, and the route finder that guides you to the next stop. No drawing in here, so node can test it (tools/test_missions.js). */
(function (root) {
'use strict';
// Stops are [name, x, y] in metres from the middle of campus, moved to the nearest street. A missing name becomes the nearest cross street.
// par is the gold time in seconds. Silver allows 20% more and bronze 55% more.
const S = { stadium: ['Spartan Stadium', -332, -86], breslin: ['Breslin Center', -1043, 147], brody: ['Brody Hall', -1290, 560], union: ['MSU Union', -147, 783], rock: ['The Rock', 290, 190], broad: ['Broad Art Museum', 365, 740], wharton: ['Wharton Center', 800, -330], hubbard: ['Hubbard Hall', 1467, -551],
  capitol: ['State Capitol', -5962, 790], boji: ['Boji Tower', -5925, 655], ball: ['Jackson Field', -5210, 915], old: ['Old Town', -5520, 2322], reo: ['REO Town', -5860, -589], frandor: ['Frandor', -2440, 1022], mall: ['Meridian Mall', 4760, -250], okemos: ['Downtown Okemos', 4375, -478], clock: ['Meridian clock tower', 5313, 147] };
const JOBS = [
  { id: 'loop', kind: 'race', name: 'Campus lap', about: 'Around campus and back to the stadium.', par: 190, stops: [S.stadium, S.breslin, S.union, S.broad, S.rock, S.stadium] },
  { id: 'downtown', kind: 'race', name: 'Downtown dash', about: 'The Capitol, the ballpark, Old Town and REO Town.', par: 225, stops: [S.capitol, S.boji, S.ball, S.old, S.reo] },
  { id: 'capitol', kind: 'race', name: 'Stadium to the Capitol', about: 'Campus to downtown, flat out.', par: 280, stops: [S.stadium, S.breslin, S.frandor, S.capitol] },
  { id: 'across', kind: 'race', name: 'Okemos to Old Town', about: 'The whole map, end to end.', par: 440, stops: [S.clock, S.okemos, S.broad, S.frandor, S.old] },
  { id: 'pizza', kind: 'drop', name: 'Pizza for the halls', about: 'Six hot pizzas. Toss each one as you pass.', par: 260, limit: 15, stops: [['Grand River Avenue', 81, 839], S.broad, ['Hubbard Hall', 1467, -551], S.wharton, ['Wells Hall', -122, 31], S.breslin, S.brody] },
  { id: 'night', kind: 'drop', name: 'Night shift', about: 'Random addresses until the clock runs out.', endless: true, medals: [10, 6, 3], limit: 20, stops: [] },
  { id: 'taxi', kind: 'taxi', name: 'Taxi shift', about: 'Pick people up and get them there fast. Any taxi you take in the street works too.', endless: true, car: 'taxi', medals: [160, 100, 50], limit: 25, stops: [] },
  { id: 'busmich', kind: 'bus', name: 'Michigan Avenue bus', about: 'Stop at every stop, from downtown toward campus.', car: 'bus', par: 150, stops: [['', -5780, 782], ['', -5330, 782], ['', -4800, 782], ['', -4250, 782], ['', -3700, 782], ['', -3150, 782], ['', -2640, 782]] },
  { id: 'buscampus', kind: 'bus', name: 'Campus bus', about: 'From Brody across campus to Hubbard Hall.', car: 'bus', par: 270, stops: [S.brody, S.breslin, S.stadium, S.rock, S.wharton, S.hubbard] },
  { id: 'plowcampus', kind: 'plow', name: 'Plow Circle Drive', about: 'Clear the snow before morning classes.', car: 'plow', par: 55, stops: [['Circle Drive', -245, 594], ['', -48, 491], ['', 85, 585], ['', 164, 686]] },
  { id: 'plowcapitol', kind: 'plow', name: 'Plow the Capitol square', about: 'Clear the streets around the Capitol.', car: 'plow', par: 80, stops: [['Capitol square', -6140, 676], ['', -5978, 676], ['', -5960, 800], ['', -5978, 900], ['', -6140, 900], ['', -6210, 800]] },
];
/* A taxi fare. len: metres by street, n: fares so far. due is the time for the best tip; the shift clock gets a little more than that */
function fare(len, n) { const due = Math.round(len / Math.min(34, 18 + n * 1.4) + 7); return { fare: Math.round(4 + len / 1609 * 9), due, clock: due + 4 }; }
/* All of the tip for being on time, less and less until twice the time; every hard knock costs a fifth of it */
function tip(f, took, bumps) { const late = Math.max(0, took / f.due - 1); return Math.max(0, Math.round(f.fare * .6 * Math.max(0, 1 - late) * Math.max(0, 1 - bumps * .2))); }
function medal(J, v) { if (v === undefined || v === null) return -1; if (J.endless) return J.medals.findIndex(m => v >= m); return v <= J.par ? 0 : v <= J.par * 1.2 ? 1 : v <= J.par * 1.55 ? 2 : -1; }

function Router(net) {
  const PACE = [5, 11, 15, 17, 19, 24], edges = net.edges;
  function near(x, y, least) {                        // the closest street: edge, point, heading, distance along it
    let bd = 1e9, out = null;
    for (const e of edges) { if (e.rank < (least === undefined ? 1 : least) || e.rank > 4 || e.len < 6 || x < e.bb[0] - bd || x > e.bb[2] + bd || y < e.bb[1] - bd || y > e.bb[3] + bd) continue;
      let s = 0; for (let i = 1; i < e.pts.length; i++) { const [ax, ay] = e.pts[i - 1], [bx, by] = e.pts[i], L = Math.hypot(bx - ax, by - ay) || 1e-6, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (L * L))), px = ax + (bx - ax) * t, py = ay + (by - ay) * t, d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; out = { e, x: px, y: py, h: Math.atan2(by - ay, bx - ax), s: s + L * t, d }; } s += L; } }
    return out;
  }
  function piece(e, s0, s1) {                          // the part of a street between two distances, kept to the right-hand side
    const back = s1 < s0, lo = Math.min(s0, s1), hi = Math.max(s0, s1), o = e.one ? 0 : e.w / 4; let P = [], s = 0;
    for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), at = d => [a[0] + (b[0] - a[0]) * d / L, a[1] + (b[1] - a[1]) * d / L]; if (s + L >= lo && s <= hi && L > 0) { if (!P.length) P.push(at(Math.max(0, lo - s))); P.push(at(Math.min(L, hi - s))); } s += L; }
    if (back) P.reverse(); return P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] + (b[1] - a[1]) / L * o, p[1] - (b[0] - a[0]) / L * o]; });
  }
  function route(x, y, tx, ty, h) {                    // quickest way by street, one-way streets respected; h: which way the car points
    const A = near(x, y), Z = near(tx, ty); if (!A || !Z) return null; const cost = e => e.len / PACE[e.rank], dist = new Map(), from = new Map(), heap = [];
    const push = (c, n) => { heap.push([c, n]); let i = heap.length - 1; while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { const p = (i - 1) >> 1; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; for (const k of [i * 2 + 1, i * 2 + 2]) if (k < heap.length && heap[k][0] < heap[m][0]) m = k; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const turn = dir => h === undefined ? 0 : Math.cos(A.h + (dir < 0 ? Math.PI : 0) - h) < -.3 ? 12 : 0, relax = (n, c, f) => { if (c < (dist.has(n) ? dist.get(n) : 1e9)) { dist.set(n, c); from.set(n, f); push(c + Math.hypot(n.x - Z.x, n.y - Z.y) / 24, n); } };
    let best = 1e9, last = null; const pace = PACE[A.e.rank];
    if (A.e === Z.e && (Z.s >= A.s || !A.e.one)) { best = Math.abs(Z.s - A.s) / pace + turn(Z.s >= A.s ? 1 : -1); last = 'same'; }
    relax(A.e.b, (A.e.len - A.s) / pace + turn(1), { e: A.e, dir: 1, prev: null }); if (!A.e.one) relax(A.e.a, A.s / pace + turn(-1), { e: A.e, dir: -1, prev: null });
    const done = new Set();
    while (heap.length) { const [c, n] = pop(); if (c >= best) break; if (done.has(n)) continue; done.add(n); const g = dist.get(n);
      if (n === Z.e.a && g + Z.s / PACE[Z.e.rank] < best) { best = g + Z.s / PACE[Z.e.rank]; last = { n, dir: 1 }; } if (n === Z.e.b && !Z.e.one && g + (Z.e.len - Z.s) / PACE[Z.e.rank] < best) { best = g + (Z.e.len - Z.s) / PACE[Z.e.rank]; last = { n, dir: -1 }; }
      for (const o of n.out) if (o.e.rank) relax(o.dir > 0 ? o.e.b : o.e.a, g + cost(o.e) + (n.ways > 2 ? .6 : 0), { e: o.e, dir: o.dir, prev: n }); }
    if (!last) return null; let parts = [];
    if (last === 'same') parts = [piece(A.e, A.s, Z.s)]; else { parts.push(piece(Z.e, last.dir > 0 ? 0 : Z.e.len, Z.s)); let n = last.n; while (n) { const f = from.get(n); parts.push(f.prev ? piece(f.e, f.dir > 0 ? 0 : f.e.len, f.dir > 0 ? f.e.len : 0) : piece(A.e, A.s, f.dir > 0 ? A.e.len : 0)); n = f.prev; } parts.reverse(); }
    const pts = []; let len = 0; for (const p of parts.flat()) { const l = pts[pts.length - 1]; if (l) { const d = Math.hypot(p[0] - l[0], p[1] - l[1]); if (d < .5) continue; len += d; } pts.push([p[0], p[1], len]); }
    return pts.length > 1 ? { pts, len, time: best } : null;
  }
  return { near, route };
}
root.Missions = { fare, tip, JOBS, medal, Router }; if (typeof module !== 'undefined') module.exports = root.Missions;
})(typeof window !== 'undefined' ? window : globalThis);
