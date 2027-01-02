/* The homecoming parade: the way it goes, who is in it, which streets close for it, and where people stand to watch. No drawing in here, so node can test it (tools/test_parade.js).
   It starts on Abbot Road at Burcham Drive, turns onto Grand River Avenue and goes down Farm Lane past Shaw Lane. Every street it touches is closed for the whole way. */
(function (root) {
'use strict';
const WAY = [[-225, 1578], [-228, 973], [485, 692], [446, 585], [254, -54], [248, -362], [245, -566]], FINISH = [254, -54], LEAD = 250, TIME = 600;      // LEAD: how far along the front is at the start, TIME: seconds until it reaches Shaw Lane
// What comes by, front to back. at: metres behind the front. kind is a vehicle, rows and cols are people on foot, 1.35 m apart across and gap apart along
const FLOATS = [[.16, .46, .33], [.95, .96, .98], [.93, .72, .24], [.30, .52, .86]];      // the skirt colour also picks what stands on it: a duck, a football, a cake, a tower
const ORDER = [
  { at: 0, kind: 'police', tint: [.20, .24, .36] }, { at: 11, rows: 1, cols: 4, gap: 1, role: 'flag' }, { at: 19, rows: 1, cols: 1, gap: 1, role: 'baton' }, { at: 23, rows: 2, cols: 5, gap: 1.7, role: 'drum' }, { at: 28, rows: 6, cols: 5, gap: 1.7, role: 'brass' },
  { at: 48, kind: 'float', tint: FLOATS[1], top: 'Football' }, { at: 62, kind: 'convertible', tint: [.9, .2, .2], wave: true }, { at: 72, rows: 3, cols: 4, gap: 2, role: 'pom' }, { at: 90, kind: 'float', tint: FLOATS[2], top: 'Birthday cake' }, { at: 103, kind: 'tractor', tint: [.26, .56, .30] },
  { at: 112, rows: 3, cols: 3, gap: 2, role: 'wave' }, { at: 130, kind: 'float', tint: FLOATS[3], top: 'Tower' }, { at: 144, kind: 'classic', tint: [.94, .52, .56] }, { at: 154, rows: 2, cols: 4, gap: 2, role: 'flag' }, { at: 172, kind: 'fire', tint: [.86, .16, .14] }, { at: 188, kind: 'police', tint: [.20, .24, .36] }
], LONG = 200;
function Parade(net) {
  const near = (x, y) => { let b = null, d = 1e9; for (const n of net.nodes.values()) { const k = Math.hypot(n.x - x, n.y - y); if (k < d) { d = k; b = n; } } return b; };
  function walk(a, b) {                              // the shortest way along real streets, with the traffic
    const dist = new Map([[a, 0]]), from = new Map(), open = new Set([a]); while (open.size) { let n = null; for (const q of open) if (!n || dist.get(q) < dist.get(n)) n = q; open.delete(n); if (n === b) break; for (const o of n.out) { if (o.e.rank < 2) continue; const m = o.dir > 0 ? o.e.b : o.e.a, c = dist.get(n) + o.e.len; if (c < (dist.has(m) ? dist.get(m) : 1e9)) { dist.set(m, c); from.set(m, [n, o]); open.add(m); } } }
    const out = []; for (let n = b; n !== a;) { const f = from.get(n); if (!f) return []; out.unshift(f[1]); n = f[0]; } return out;
  }
  const legs = []; for (let i = 1; i < WAY.length; i++) legs.push(...walk(near(...WAY[i - 1]), near(...WAY[i])));
  const P = []; for (const { e, dir } of legs) for (const p of dir > 0 ? e.pts : [...e.pts].reverse()) { const l = P[P.length - 1], d = l ? Math.hypot(p[0] - l[0], p[1] - l[1]) : 0; if (l && d < .5) continue; P.push([p[0], p[1], l ? l[2] + d : 0, p[2], e.w]); } P.whole = P.length ? P[P.length - 1][2] : 0;
  if (P.length > 1) { const end = P.whole - 22; while (P[P.length - 2][2] > end) P.pop(); const a = P[P.length - 2], b = P[P.length - 1], k = (end - a[2]) / (b[2] - a[2]); P[P.length - 1] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, end, a[3] + (b[3] - a[3]) * k, b[4]]; }      // it breaks up short of the last junction, which stays open
  if (P.length) {                                    // round the corners off, so a long float swings through them
    const R = [], L = P[P.length - 1][2]; let i = 1; for (let s = 0; s < L; s += 1.5) { while (P[i][2] < s) i++; const p = P[i - 1], q = P[i], k = (s - p[2]) / (q[2] - p[2]); R.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, 0, p[3] + (q[3] - p[3]) * k, q[4]]); }
    P.length = 0; R.forEach((r, j) => { const w = Math.min(5, j, R.length - 1 - j), q = [0, 0]; for (let k = -w; k <= w; k++) { q[0] += R[j + k][0]; q[1] += R[j + k][1]; } const x = q[0] / (w * 2 + 1), y = q[1] / (w * 2 + 1), l = P[P.length - 1]; P.push([x, y, l ? l[2] + Math.hypot(x - l[0], y - l[1]) : 0, r[3], r[4]]); });
  }
  const len = P.length ? P[P.length - 1][2] : 0;
  function at(s) { s = Math.max(0, Math.min(len - .01, s)); let a = 1, b = P.length - 1; while (a < b) { const m = a + b >> 1; P[m][2] < s ? a = m + 1 : b = m; } const p = P[a - 1], q = P[a], k = (s - p[2]) / (q[2] - p[2]); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[3] + (q[3] - p[3]) * k, q[4]]; }
  /* Where something of length l is when its middle is s metres along: both ends sit on the line, so corners look natural. v: metres to the left of it */
  function pose(s, l, v) { const k = Math.max(1, l * .32), a = at(s + k), b = at(s - k), h = Math.atan2(a[1] - b[1], a[0] - b[0]); return { x: (a[0] + b[0]) / 2 - Math.sin(h) * (v || 0), y: (a[1] + b[1]) / 2 + Math.cos(h) * (v || 0), h, e: (a[2] + b[2]) / 2 }; }
  function along(x, y) { let d = 1e9, s = 0, v = 0; for (let i = 1; i < P.length; i++) { const [ax, ay, as] = P[i - 1], [bx, by] = P[i], L = Math.hypot(bx - ax, by - ay), t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (L * L))), px = ax + (bx - ax) * t, py = ay + (by - ay) * t, q = Math.hypot(x - px, y - py); if (q < d) { d = q; s = as + L * t; v = ((by - ay) * -(x - px) + (bx - ax) * (y - py)) / L; } } return { d, s, v }; }
  const finish = P.length ? along(...FINISH).s : 0, pace = (finish - LEAD) / TIME;
  // the closed streets: the whole route, both sides of Shaw Lane where it crosses, and everything that lies between the two sides of Grand River Avenue
  const corner = P.length ? [along(WAY[1][0], WAY[1][1]).s, along(WAY[2][0], WAY[2][1]).s] : [0, 0], used = new Set(legs.map(l => l.e)), shut = new Set(used);
  const bb = P.reduce((q, p) => [Math.min(q[0], p[0]), Math.min(q[1], p[1]), Math.max(q[2], p[0]), Math.max(q[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
  for (const e of net.edges) { if (!e.rank || !used.has(e) && e.rank < 2 || e.bb[0] < bb[0] - 44 || e.bb[1] < bb[1] - 44 || e.bb[2] > bb[2] + 44 || e.bb[3] > bb[3] + 44) continue; let all = true; for (const p of e.pts) { const q = along(p[0], p[1]), wide = q.s >= corner[0] - 1 && q.s <= corner[1] + 1 ? 44 : 7; if (q.d > wide) { all = false; break; } } if (all) shut.add(e); }
  // barriers: across every open street that runs into a closed one. At the far end the barriers leave a gap for the parade
  const ways = new Map(); for (const e of net.edges) for (const n of [e.a, e.b]) { let w = ways.get(n); if (!w) ways.set(n, w = []); w.push(e); }
  const gates = [], end = P.length ? near(...WAY[WAY.length - 1]) : null; for (const [n, w] of ways) { const c = w.filter(e => shut.has(e)); if (!c.length || c.length === w.length) continue;
    const ends = c.length === 1, across = ends ? c : w.filter(e => !shut.has(e) && e.rank); for (const e of across) { if (e.len < 14) continue; const Q = e.a === n ? e.pts : [...e.pts].reverse(), back = Math.min(e.len * .45, n.w / 2 + 4); let s = 0; for (let i = 1; i < Q.length; i++) { const L = Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); if (s + L >= back || i === Q.length - 1) { const k = Math.min(1, (back - s) / L), gx = Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * k, gy = Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * k; if (gates.some(g => Math.hypot(g.x - gx, g.y - gy) < 9)) break; gates.push({ x: Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * k, y: Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * k, e: Q[i - 1][2] + (Q[i][2] - Q[i - 1][2]) * k, h: Math.atan2(Q[i][1] - Q[i - 1][1], Q[i][0] - Q[i - 1][0]), w: e.w, gap: n === end }); break; } s += L; } } }
  // where people watch from: both kerbs, two deep, thickest downtown
  const spots = []; let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let s = 12; s < len - 30; s += 1.7) for (const side of [-1, 1]) { const town = s > corner[0] - 120 && s < corner[1] + 60; if (rnd() > (town ? .82 : .45)) continue; const w = at(s)[3], p = pose(s, 1, side * (w / 2 + 1.5 + rnd() * (town ? 2.6 : 1.3))); spots.push({ x: p.x, y: p.y, e: p.e, h: p.h - side * Math.PI / 2, s }); }
  return { P, len, at, pose, along, finish, pace, shut, gates, spots, corner };
}
/* The tune: an original march. One step is half a beat; 0 is a rest, otherwise semitones above A3 */
const TUNE = [3, 0, 7, 7, 10, 0, 7, 0, 8, 7, 5, 3, 5, 0, 0, 0, 5, 0, 8, 8, 12, 0, 8, 0, 10, 8, 7, 5, 3, 0, 0, 0], BEAT = .25;
const PAR = { Parade, ORDER, LONG, LEAD, TIME, FLOATS, TUNE, BEAT }; root.Parade = PAR; if (typeof module !== 'undefined') module.exports = PAR;
})(typeof window !== 'undefined' ? window : globalThis);
