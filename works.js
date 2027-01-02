/* Road work: which streets are dug up this month, which lanes or streets close for it, and where the barrels, machines and workers stand.
   No drawing in here, so node can test it (tools/test_works.js). */
(function (root) {
'use strict';
const COUNT = 26, APART = 650;                        // how many sites there are on the whole map, and how far apart at least, in metres
const lanes = (e, dir) => e.one ? e.lanes || (e.rank > 1 && e.w >= 7 ? 2 : 1) : e.split ? e.split[dir > 0 ? 0 : 1] : Math.max(1, Math.floor(e.lanes / 2)), laneW = (e, dir) => e.one ? e.w / lanes(e, dir) : e.w / Math.max(2, e.lanes);
function along(e, dir, s, off) {                      // a point s metres down a street and off metres to the right of its middle, heading dir
  const P = dir > 0 ? e.pts : [...e.pts].reverse(); let i = 1, L = 0; for (; i < P.length; i++) { L = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (s <= L || i === P.length - 1) break; s -= L; }
  const a = P[i - 1], b = P[i], h = Math.atan2(b[1] - a[1], b[0] - a[0]); return { x: a[0] + Math.cos(h) * s + Math.sin(h) * off, y: a[1] + Math.sin(h) * s - Math.cos(h) * off, h };
}
const room = n => n.w / 2 + 4;
/* seed: any whole number. ok(e): false for streets that have to stay open. leads(e): true if closing it would leave another street without a way out */
function plan(net, seed, ok, leads) {
  let q = Math.abs(seed * 7919 + 13) % 2147483646 + 1; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 5; i++) rnd();
  const flat = e => !e.lay && e.pts.every(p => Math.abs(p[2] || 0) < .05), L = net.edges.filter(e => e.rank > 1 && e.rank < 5 && e.len > 90 && e.len < 280 && flat(e) && !(e.xing && e.xing.length)), total = [0], sites = []; for (const e of L) total.push(total[total.length - 1] + e.len * (e.rank > 2 ? 2 : 1));
  for (let t = 0; t < 1200 && sites.length < COUNT; t++) {
    const r = rnd() * total[total.length - 1]; let a = 0, b = L.length; while (a < b - 1) { const m = a + b >> 1; total[m] <= r ? a = m : b = m; } const e = L[a], dir = e.one || rnd() < .5 ? 1 : -1, m = along(e, 1, e.len / 2, 0);
    if (sites.some(s => Math.hypot(s.x - m.x, s.y - m.y) < APART) || !ok(e)) continue; const two = lanes(e, dir) > 1; if (!two && (sites.filter(s => s.kind === 'road').length > COUNT * .4 || e.rank > 3 || e.one || e.len < 90 || e.a.ways < 3 || e.b.ways < 3 || leads(e))) continue;
    sites.push((two ? laneSite : roadSite)(e, dir, m, rnd));
  }
  return sites;
}
function laneSite(e, dir, m, rnd) {                   // the kerb lane is closed: a slant of barrels, then a line of them
  const S = { kind: 'lane', e, dir, x: m.x, y: m.y, props: [], rides: [], crew: [], dirt: [] }, half = e.w / 2, lw = laneW(e, dir), from = (dir > 0 ? e.a : e.b), to = dir > 0 ? e.b : e.a, s0 = Math.max(23, room(from) + 10), s1 = e.len - room(to) - 7, mid = half - lw / 2 + .25, line = half - lw + .45, put = (t, s, off, turn) => { const p = along(e, dir, s, off); S.props.push({ t, x: p.x, y: p.y, h: p.h + (turn || 0) }); };
  put('work', s0 - 9, half + 1.5); for (let i = 0; i < 5; i++) put('drum', s0 + i * 3.4, half - .3 - (half - .3 - line) * i / 4); put('arrow', s0 + 17, mid); for (let s = s0 + 20; s < s1; s += 6.5) put('drum', s, line); for (let i = 0; i < 2; i++) put('drum', s1, line + .9 + i * 1.5);
  const a = s0 + 25, b = s1 - 5, kinds = ['digger', 'roller', 'dumper'].sort(() => rnd() - .5), n = Math.min(3, Math.floor((b - a) / 15)); for (let i = 0; i < n; i++) { const p = along(e, dir, a + (b - a) * (i + .5) / n, mid + .1); S.rides.push({ kind: kinds[i], x: p.x, y: p.y, h: p.h }); }
  for (let s = a - 3; s < b; s += 5) { const p = along(e, dir, s, mid + .2); S.dirt.push({ x: p.x, y: p.y, h: p.h, l: 5.4, w: lw - 1.1 }); } if (n) gang(S, along(e, dir, a + (b - a) / n - .5, mid), rnd, lw - 1.6); return S;
}
function roadSite(e, dir, m, rnd) {                   // the whole street is closed between two junctions
  const S = { kind: 'road', e, dir, x: m.x, y: m.y, props: [], rides: [], crew: [], dirt: [] }, put = (t, d, s, off, turn) => { const p = along(e, d, s, off); S.props.push({ t, x: p.x, y: p.y, h: p.h + (turn || 0) }); };
  for (const d of [1, -1]) { const s = room(d > 0 ? e.a : e.b), n = Math.max(2, Math.round(e.w / 2.5)); for (let i = 0; i < n; i++) put('barricade', d, s, ((i + .5) / n - .5) * e.w, Math.PI / 2); put('closed', d, s - 1.3, 0); put('drum', d, s + 3, -e.w / 2 + .5); put('drum', d, s + 3, e.w / 2 - .5); }
  const a = room(e.a) + 9, b = e.len - room(e.b) - 9, kinds = ['digger', 'dumper', 'roller'], w = e.w / 2 - 1.5; kinds.forEach((kind, i) => { const p = along(e, dir, a + (b - a) * (.2 + i * .3), (i % 2 ? -1 : 1) * Math.min(w, 1.9)); S.rides.push({ kind, x: p.x, y: p.y, h: p.h + (i === 1 ? Math.PI : 0) }); });
  for (let s = a; s < b; s += 5) { const p = along(e, dir, s, 0); S.dirt.push({ x: p.x, y: p.y, h: p.h, l: 5.6, w: e.w - 1.2 }); } for (let s = a + 2; s < b; s += 13) put('drum', dir, s, (Math.floor(s) % 2 ? 1 : -1) * (e.w / 2 - .7)); gang(S, along(e, dir, a + (b - a) * .35, -Math.min(w, 1.6)), rnd, 3); return S;
}
function gang(S, p, rnd, wide) {                      // one digs and the rest look on
  const n = 3 + Math.floor(rnd() * 2), c = Math.cos(p.h), s = Math.sin(p.h); S.props.push({ t: 'hole', x: p.x, y: p.y, h: p.h }); for (let i = 0; i < n; i++) { const u = [-1.5, 1.4, 2.3, -2.4][i], v = Math.max(-wide / 2, Math.min(wide / 2, [.1, .6, -.4, -.5][i])), x = p.x + c * u - s * v, y = p.y + s * u + c * v; S.crew.push({ x, y, h: Math.atan2(p.y - y, p.x - x), dig: !i }); }
}
root.Works = { plan, along, lanes, laneW, COUNT, APART }; if (typeof module !== 'undefined') module.exports = root.Works;
})(typeof window !== 'undefined' ? window : globalThis);
