/* Paints the flat ground (snow, water, roads, markings) into square pixel-art tiles.
   Everything is drawn with normal canvas calls and then snapped to a small palette, which gives hard pixel edges. */
(function () {
'use strict';
const M = window.MAP;
const C = {                                          // daylight colours; game.js applies the night lighting
  snow: '#aebbd4', snowHi: '#b9c6dd', snowLo: '#a2b0cc', snowDeep: '#8493b4',
  road: '#777b8c', roadHi: '#808495', roadLo: '#6d7182', lot: '#6a6e80', lotHi: '#767a8c',
  curb: '#a9a7ae', path: '#908c94', pathLo: '#7f7b86', white: '#e4e6ee', yellow: '#e0a83c',
  water: '#2f4a6e', waterHi: '#3f618a', ice: '#7f9dc0', bank: '#6d7a99',
  court: '#5a7c8c', brick: '#8c5a50', turf: '#3e8a4c', turfHi: '#4a9a56', green: '#1d5c49', rail: '#5a4f52', dark: '#454858'
};
const near = new Int16Array(32768); let PAL = [], COL = {};
function season(colours) {                            // new ground colours; tiles painted earlier keep the old ones
  Object.assign(C, colours); PAL = Object.values(C).map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))); near.fill(-1);
  COL = { grass: 0, farm: 0, wood: C.snowLo, garden: C.snowLo, dirt: C.pathLo, parking: C.lot, plaza: C.path, water: C.water, pool: C.ice, track: C.brick, pitch: C.snowHi, turf: C.turf, bleachers: C.curb };
}
season({ speck: '#e4e6ee', speck2: '#a2b0cc' });
function snap(cv) {
  const c = cv.getContext('2d'), im = c.getImageData(0, 0, cv.width, cv.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3; let n = near[k];
    if (n < 0) { let b = 1e9; for (let j = 0; j < PAL.length; j++) { const p = PAL[j], q = 2 * (d[i] - p[0]) ** 2 + 3 * (d[i + 1] - p[1]) ** 2 + 2 * (d[i + 2] - p[2]) ** 2; if (q < b) { b = q; n = j; } } near[k] = n; }
    d[i] = PAL[n][0]; d[i + 1] = PAL[n][1]; d[i + 2] = PAL[n][2];
  }
  c.putImageData(im, 0, 0);
}
function bboxOf(f, pad) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (let i = 0; i < f.length; i += 2) { a = Math.min(a, f[i]); c = Math.max(c, f[i]); b = Math.min(b, f[i + 1]); d = Math.max(d, f[i + 1]); }
  return [a - pad, b - pad, c + pad, d + pad];
}
const high = window.Heights(M), piece = (r, p, lift, ws) => ({ ws, rank: r[0], w: r[1], name: r[2], one: r[3], lanes: r[4], p, lay: r[6] || 0, split: r[7], lift, z: lift && lift.z, bb: bboxOf(p, r[1] + 4) });
const roads = [...high.flat.map(([i, p, ws]) => piece(M.roads[i], p, undefined, ws)), ...high.lifts.filter(l => l.r >= 0).map(l => piece(M.roads[l.r], l.p, l, l.ws))].sort((a, b) => a.lay - b.lay || a.rank - b.rank);      // roads that leave the ground are separate pieces (heights.js)
roads.forEach((r, i) => r.i = i);
const SZ = M.size, nearRoads = new Map();             // roads by sector, so painting a tile only looks at what is close
for (const r of roads) for (let i = Math.floor(r.bb[0] / SZ); i <= Math.floor(r.bb[2] / SZ); i++) for (let j = Math.floor(r.bb[1] / SZ); j <= Math.floor(r.bb[3] / SZ); j++) { const k = i + '_' + j; if (!nearRoads.has(k)) nearRoads.set(k, []); nearRoads.get(k).push(r); }
/* Turns a sector file into metres and the shapes used here and in game.js */
function sector(i, j, D) {
  const ox = i * SZ, oy = j * SZ, m = f => { const o = new Array(f.length); for (let k = 0; k < f.length; k += 2) { o[k] = f[k] / 10 + ox; o[k + 1] = f[k + 1] / 10 + oy; } return o; }, ms = a => a.map(m);
  const S = { i, j, x0: ox, y0: oy, roads: nearRoads.get(i + '_' + j) || [] };
  S.paths = D.p.map(r => { const p = m(r[2]); p.up = r[0] === 3; return { kind: r[0], w: r[1], p, bb: bboxOf(p, 3) }; });
  S.areas = D.a.map(a => { const q = ms(a[1]); return { k: a[0].split(':')[0], sub: a[0].split(':')[1] || '', r: q, ang: a[2], bb: bboxOf(q[0], 2) }; });
  S.buildings = D.b.map(b => ({ n: b.n, h: Math.min(b.h, 80), s: b.s, c: b.c, r: ms(b.r), roof: b.f.map(L => [L[0], L[1].map(ms)]), pit: b.t, open: b.o, a: b.a, k: b.k, u: b.o && b.u === 'gas' ? 'canopy' : b.u || '', signs: (b.i || []).map(q => [q[0], ...m(q.slice(1))]) }));
  S.landmarks = D.m.map(l => ({ n: l.n, h: l.h, r: ms(l.r), glow: l.g, ghost: l.d, layers: l.v.map(L => [L[0], L[1].map(ms), L[2], L[3], L[4]]) }));
  S.solids = S.buildings.map(b => ({ r: b.r[0], open: b.open, bb: bboxOf(b.r[0], 3) })).concat(D.x.map(x => { const q = m(x[0]); return { r: q, open: x[1], bb: bboxOf(q, 3) }; }), S.landmarks.filter(l => !l.ghost).flatMap(l => l.r.slice(0, l.n === 'Spartan Stadium' ? 1 : 99).map(q => ({ r: q, bb: bboxOf(q, 3) }))));
  S.trees = []; for (let k = 0; k < D.t.length; k += 4) S.trees.push([D.t[k] / 10 + ox, D.t[k + 1] / 10 + oy, D.t[k + 2], D.t[k + 3] / 100]);
  const pts = f => { const q = m(f), o = []; for (let k = 0; k < q.length; k += 2) o.push([q[k], q[k + 1]]); return o; }; S.lamps = pts(D.l); S.hydrants = pts(D.y); S.racks = pts(D.k || []);
  return S;
}
const F = M.field;
const rnd = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

/* Broad soft patches, placed by world position so that neighbouring tiles agree */
function patches(c, x0, y0, span, cell, cols, chance, k) {
  for (let i = Math.floor(x0 / cell) - 2; i <= (x0 + span) / cell + 2; i++) for (let j = Math.floor(y0 / cell) - 2; j <= (y0 + span) / cell + 2; j++) {
    if (rnd(i, j, k) > chance) continue;
    c.fillStyle = cols[Math.floor(rnd(i, j, k + 1) * cols.length)]; c.beginPath();
    c.ellipse((i + rnd(i, j, k + 2)) * cell, (j + rnd(i, j, k + 3)) * cell, cell * (.4 + rnd(i, j, k + 4) * .8), cell * (.2 + rnd(i, j, k + 5) * .4), rnd(i, j, k + 6) * 3, 0, 7); c.fill();
  }
}

function paint(sw, sh, x0, y0, span, S) {              // sw and sh differ because the lower camera squashes the ground
  const { paths, areas, solids, roads } = S, cv = document.createElement('canvas'); cv.width = sw; cv.height = sh;
  const c = cv.getContext('2d', { willReadFrequently: true }), s = sw / span, sy = sh / span, x1 = x0 + span, y1 = y0 + span, px = 1 / Math.min(s, sy);
  const vis = o => o.bb[0] < x1 && o.bb[2] > x0 && o.bb[1] < y1 && o.bb[3] > y0;
  const trace = (f, close) => { c.moveTo(f[0], f[1]); for (let i = 2; i < f.length; i += 2) c.lineTo(f[i], f[i + 1]); if (close) c.closePath(); };
  const line = w => Math.max(w, px * 1.05);           // markings never get thinner than one pixel
  c.setTransform(s, 0, 0, -sy, -x0 * s, y1 * sy); c.lineJoin = c.lineCap = 'round';
  c.fillStyle = C.snow; c.fillRect(x0, y0, span, span);
  patches(c, x0, y0, span, 26, [C.snowHi, C.snowLo, C.snowHi], .42, 1); patches(c, x0, y0, span, 7, [C.snowHi, C.snowLo], .22, 11);
  const poly = a => { c.beginPath(); for (const r of a.r) trace(r, true); c.fill('evenodd'); };
  for (const a of areas) if (COL[a.k] && a.k !== 'pitch' && a.k !== 'bleachers' && a.k !== 'plaza' && vis(a)) {
    c.fillStyle = COL[a.k];
    if (a.k === 'water') {
      c.beginPath(); for (const r of a.r) trace(r, true); c.strokeStyle = C.snowDeep; c.lineWidth = 3; c.stroke();
      c.save(); c.clip('evenodd'); c.fillStyle = C.water; c.fillRect(x0 - 5, y0 - 5, span + 10, span + 10);
      patches(c, x0, y0, span, 6, [C.waterHi], .35, 31); c.strokeStyle = C.ice; c.lineWidth = 2.6; c.stroke(); c.restore();
    } else poly(a);
    if (a.k === 'turf') { c.save(); c.beginPath(); for (const r of a.r) trace(r, true); c.clip('evenodd'); patches(c, x0, y0, span, 9, [C.turfHi], .45, 51); infield(c); c.restore(); }
  }
  for (const a of areas) if ((a.k === 'pitch' || a.k === 'bleachers' || a.k === 'plaza') && vis(a)) {
    c.fillStyle = a.k !== 'pitch' ? COL[a.k] : /tennis|pickle/.test(a.sub) ? C.court : /basket|volley/.test(a.sub) ? C.brick : COL.pitch; poly(a);
    if (a.k === 'pitch') { c.strokeStyle = /tennis|pickle|basket/.test(a.sub) ? C.white : C.snowDeep; c.lineWidth = line(.15); c.stroke(); }
  }
  // Pavement: shovelled paths with a darker edge
  const pv = paths.filter(o => o.kind !== 3 && vis(o)), stroke = (o, w, col) => { c.beginPath(); trace(o.p); c.lineWidth = w; c.strokeStyle = col; c.stroke(); };
  for (const p of pv) stroke(p, p.w + .5, C.snowDeep);
  for (const p of pv) stroke(p, p.w, C.path);
  for (const p of pv) if (p.kind === 1) { c.setLineDash([.25, .35]); c.lineCap = 'butt'; stroke(p, p.w, C.pathLo); c.setLineDash([]); c.lineCap = 'round'; }
  const rv = roads.filter(r => !r.lift && vis(r)); streets(c, cv, rv, { x0, y0, x1, y1, span, s, sy, sw, sh, line, stroke });
  // Zebra crossings: stripes run along the traffic
  for (const p of pv) if (p.kind === 2) { c.beginPath(); trace(p.p); c.setLineDash([.6, .75]); c.lineWidth = 2.6; c.strokeStyle = C.white; c.stroke(); c.setLineDash([]); }
  for (const a of areas) if (a.k === 'rail' && vis(a)) {
    const o = { p: a.r[0] }; stroke(o, 3.4, C.pathLo); c.setLineDash([.4, .5]); stroke(o, 2.5, C.rail); c.setLineDash([]);
    c.strokeStyle = C.curb; c.lineWidth = line(.13); for (const q of [-.72, .72]) { c.beginPath(); offset(c, a.r[0], q); c.stroke(); }
  }
  // Manholes and loose specks of snow, by world position
  c.fillStyle = C.dark;
  for (const r of rv) if (r.rank) for (let i = 0; i < r.p.length - 2; i += 2) { const x = Math.round(r.p[i] * .5 + r.p[i + 2] * .5), y = Math.round(r.p[i + 1] * .5 + r.p[i + 3] * .5); if (rnd(x, y, 5) < .3) { c.beginPath(); c.arc(x, y, .42, 0, 7); c.fill(); } }
  for (let i = Math.floor(x0 / 2); i <= x1 / 2; i++) for (let j = Math.floor(y0 / 2); j <= y1 / 2; j++) { const v = rnd(i, j, 41); if (v > .10) continue; c.fillStyle = v < .05 ? C.speck : C.speck2; c.fillRect((i + rnd(i, j, 42)) * 2, (j + rnd(i, j, 43)) * 2, px, px); }
  if (F.x > x0 - 90 && F.x < x1 + 90 && F.y > y0 - 90 && F.y < y1 + 90) football(c, trace, line);
  // Buildings sit in a shallow drift shadow
  for (const o of solids) if (!o.open && vis(o)) { c.beginPath(); trace(o.r, true); c.strokeStyle = C.snowDeep; c.lineWidth = 2.2; c.stroke(); if (!o.open) { c.fillStyle = C.dark; c.fill(); } }
  if (F.x > x0 - 90 && F.x < x1 + 90 && F.y > y0 - 90 && F.y < y1 + 90) football(c, trace, line);
  snap(cv); return cv;
}
/* Where a road eases from one width to another: its outline, on top of the plain stroke */
function ease(c, r, extra) {
  if (!r.ws) return; const p = r.p, n = r.ws.length, q = [[], []];
  for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1) * 2, b = Math.min(n - 1, k + 1) * 2, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], l = Math.hypot(dx, dy) || 1, h = (r.ws[k] + extra) / 2; q[0].push([p[k * 2] - dy / l * h, p[k * 2 + 1] + dx / l * h]); q[1].push([p[k * 2] + dy / l * h, p[k * 2 + 1] - dx / l * h]); }
  for (let k = 0; k < n - 1; k++) if (r.ws[k] > r.w || r.ws[k + 1] > r.w) { c.beginPath(); c.moveTo(...q[0][k]); c.lineTo(...q[0][k + 1]); c.lineTo(...q[1][k + 1]); c.lineTo(...q[1][k]); c.closePath(); c.fill(); c.lineWidth = .05; c.stroke(); }
}
/* Kerbs, asphalt and painted lines, for the ground and for bridges alike */
function streets(c, cv, rv, { x0, y0, x1, y1, span, s, sy, sw, sh, line, stroke }) {
  { const q = rv;
    for (const r of q) { stroke(r, r.w + (r.rank ? 1.3 : .8), c.fillStyle = r.rank ? C.curb : C.snowDeep); ease(c, r, 1.3); }
    c.lineCap = 'round'; for (const r of q) { stroke(r, r.w, c.fillStyle = r.rank ? C.road : C.lot); ease(c, r, 0); }
  }
  // Broad light and dark patches on the asphalt only
  if (rv.length) {
    const cover = document.createElement('canvas'); cover.width = sw; cover.height = sh; const g = cover.getContext('2d');
    g.setTransform(s, 0, 0, -sy, -x0 * s, y1 * sy); g.lineJoin = g.lineCap = 'round';
    for (const r of rv) { g.beginPath(); g.moveTo(r.p[0], r.p[1]); for (let i = 2; i < r.p.length; i += 2) g.lineTo(r.p[i], r.p[i + 1]); g.lineWidth = r.w - .2; g.stroke(); ease(g, r, -.2); }
    g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(0,0,0,0)';
    const pat = document.createElement('canvas'); pat.width = sw; pat.height = sh; const h = pat.getContext('2d'); h.setTransform(s, 0, 0, -sy, -x0 * s, y1 * sy);
    patches(h, x0, y0, span, 13, [C.roadHi, C.roadLo], .4, 21); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(pat, 0, 0);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(cover, 0, 0); c.restore();
  }
  c.lineCap = 'butt';
  for (const r of rv) if (r.rank >= 2) {
    const n = r.lanes || (r.one && r.w < 7 ? 1 : 2), [, back, mid] = r.split || [0, r.one ? 0 : n >> 1, r.one ? 0 : n % 2], lw = r.w / n, edge = k => r.w / 2 - k * lw;
    const draw = (o, w, col, dash) => { c.strokeStyle = col; c.lineWidth = line(w); c.setLineDash(dash || []); for (const q of marked(r)) { c.beginPath(); offset(c, q, o); c.stroke(); if (col === C.yellow) c.stroke(); } c.setLineDash([]); };      // yellow goes on twice: a half-covered pixel would otherwise turn grass green in summer
    if (!r.one && !mid) for (const o of s > 5 ? [-.22, .22] : [0]) draw(edge(back) + o, .13, C.yellow);
    if (mid) for (const [k, d] of [[back, -1], [back + mid, 1]]) { draw(edge(k), .13, C.yellow); if (s > 5) draw(edge(k) + d * .44, .13, C.yellow, [3, 6]); }      // a centre turn lane: solid outside, dashed inside
    for (let k = 1; k < n; k++) if (r.one || k !== back && k !== back + mid) draw(edge(k), .14, C.white, [3, 6]);
  }
}
/* The same for one layer of raised or sunken road: only its surface, on plain concrete. up: bridges, which lie over the other layer */
function paintLift(sw, sh, x0, y0, span, up) {
  const cv = document.createElement('canvas'); cv.width = sw; cv.height = sh; const c = cv.getContext('2d', { willReadFrequently: true }), s = sw / span, sy = sh / span, x1 = x0 + span, y1 = y0 + span, px = 1 / Math.min(s, sy);
  const line = w => Math.max(w, px * 1.05), stroke = (o, w, col) => { c.beginPath(); c.moveTo(o.p[0], o.p[1]); for (let i = 2; i < o.p.length; i += 2) c.lineTo(o.p[i], o.p[i + 1]); c.lineWidth = w; c.strokeStyle = col; c.stroke(); };
  c.setTransform(s, 0, 0, -sy, -x0 * s, y1 * sy); c.lineJoin = c.lineCap = 'round'; c.fillStyle = C.path; c.fillRect(x0, y0, span, span);
  streets(c, cv, roads.filter(r => r.lift && r.lay > 0 === up && r.bb[0] < x1 && r.bb[2] > x0 && r.bb[1] < y1 && r.bb[3] > y0), { x0, y0, x1, y1, span, s, sy, sw, sh, line, stroke });
  if (up) for (const l of high.lifts) if (l.foot && l.bb[0] < x1 && l.bb[2] > x0 && l.bb[1] < y1 && l.bb[3] > y0) { c.lineCap = 'butt'; if (l.stone) continue; stroke(l, l.W, C.pathLo); c.setLineDash([.5, .35]); stroke(l, l.W, C.path); c.setLineDash([]); c.lineCap = 'round'; }      // planks
  snap(cv); return cv;
}
function infield(c) {                                // the ballpark's diamond, opening to the north
  const [x, y] = M.diamond, b = 27.4 * Math.SQRT1_2; c.fillStyle = C.brick; c.beginPath(); c.arc(x, y + 18.4, 29, 0, 7); c.fill(); c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill();
  c.fillStyle = C.turf; c.beginPath(); c.moveTo(x, y + 4); c.lineTo(x + b - 3, y + b); c.lineTo(x, y + b * 2 - 4); c.lineTo(x - b + 3, y + b); c.fill(); c.fillStyle = C.brick; c.beginPath(); c.arc(x, y + 18.4, 2.8, 0, 7); c.fill();
  c.strokeStyle = C.white; c.lineWidth = .35; c.beginPath(); c.moveTo(x - 75, y + 75); c.lineTo(x, y); c.lineTo(x + 75, y + 75); c.stroke(); c.fillStyle = C.white; for (const [p, q] of [[0, 0], [b, b], [0, b * 2], [-b, b]]) c.fillRect(x + p - .7, y + q - .7, 1.4, 1.4);
}
/* The stretches of a road that carry painted lines: everything except where another street crosses or joins it */
function marked(r) {
  if (r.marks) return r.marks;
  const P = r.p, near = new Set(), segs = [], out = [], R = 14; for (let i = Math.floor(r.bb[0] / SZ); i <= Math.floor(r.bb[2] / SZ); i++) for (let j = Math.floor(r.bb[1] / SZ); j <= Math.floor(r.bb[3] / SZ); j++) for (const o of nearRoads.get(i + '_' + j) || []) near.add(o);
  for (const o of near) if (o !== r && o.w >= 6 && o.lay === r.lay && o.bb[0] < r.bb[2] + R && o.bb[2] > r.bb[0] - R && o.bb[1] < r.bb[3] + R && o.bb[3] > r.bb[1] - R) for (let i = 0; i < o.p.length - 2; i += 2) { const ax = o.p[i], ay = o.p[i + 1], dx = o.p[i + 2] - ax, dy = o.p[i + 3] - ay, l = Math.hypot(dx, dy); if (l) segs.push([ax, ay, dx / l, dy / l, l, o.w / 2 + 3]); }
  let cur = [], len = 0; const end = () => { if (len > 7) out.push(cur); cur = []; len = 0; }, put = (x, y) => { const n = cur.length; if (n) len += Math.hypot(x - cur[n - 2], y - cur[n - 1]); cur.push(x, y); };
  for (let i = 0; i < P.length - 2; i += 2) {
    const ax = P[i], ay = P[i + 1], dx = P[i + 2] - ax, dy = P[i + 3] - ay, l = Math.hypot(dx, dy); if (!l) continue; const ux = dx / l, uy = dy / l;
    const close = segs.filter(q => { if (Math.abs(ux * q[3] - uy * q[2]) < .4) return false; const mx = ax + dx / 2 - q[0], my = ay + dy / 2 - q[1], t = Math.max(0, Math.min(q[4], mx * q[2] + my * q[3])); return Math.hypot(mx - t * q[2], my - t * q[3]) < l / 2 + q[5]; });
    const n = close.length ? Math.ceil(l) : 1;
    for (let k = i ? 1 : 0; k <= n; k++) { const x = ax + dx * k / n, y = ay + dy * k / n; if (close.some(q => { const t = Math.max(0, Math.min(q[4], (x - q[0]) * q[2] + (y - q[1]) * q[3])); return Math.hypot(x - q[0] - t * q[2], y - q[1] - t * q[3]) < q[5]; })) end(); else put(x, y); }
  }
  end(); return r.marks = out;
}
function offset(c, p, o) {
  for (let i = 0; i < p.length; i += 2) {
    const a = Math.max(0, i - 2), b = Math.min(p.length - 2, i + 2), dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], l = Math.hypot(dx, dy) || 1;
    const x = p[i] - dy / l * o, y = p[i + 1] + dx / l * o; i ? c.lineTo(x, y) : c.moveTo(x, y);
  }
}
function football(c, trace, line) {
  c.save(); c.beginPath(); trace(F.ring, true); c.fillStyle = C.turf; c.fill(); c.clip();
  c.translate(F.x, F.y);
  const W = 48.8, H = 109.7, yd = .9144;
  for (let k = 0; k < 10; k++) { c.fillStyle = k % 2 ? C.turfHi : C.turf; c.fillRect(-W / 2, -50 * yd + k * 10 * yd, W, 10 * yd); }
  c.fillStyle = C.green; c.fillRect(-W / 2, -H / 2, W, 10 * yd); c.fillRect(-W / 2, H / 2 - 10 * yd, W, 10 * yd);
  c.strokeStyle = C.white; c.lineWidth = line(.35); c.strokeRect(-W / 2, -H / 2, W, H);
  c.lineWidth = line(.15); for (let k = 0; k <= 20; k++) { c.beginPath(); c.moveTo(-W / 2, (k - 10) * 5 * yd); c.lineTo(W / 2, (k - 10) * 5 * yd); c.stroke(); }
  c.fillStyle = C.white; c.textAlign = 'center'; c.textBaseline = 'middle';
  const txt = (t, x, y, rot, px) => { c.save(); c.translate(x, y); c.scale(1, -1); c.rotate(rot); c.font = '700 ' + px + 'px "Arial Narrow", Arial, sans-serif'; c.fillText(t, 0, 0); c.restore(); };
  txt('MICHIGAN STATE', 0, -H / 2 + 5 * yd, 0, 5.4); txt('SPARTANS', 0, H / 2 - 5 * yd, Math.PI, 6.4);
  for (let k = 1; k < 10; k++) for (const e of [-1, 1]) txt(String(k > 5 ? 100 - k * 10 : k * 10), e * 17, (k - 5) * 10 * yd, e * Math.PI / 2, 2.6);
  c.fillStyle = C.green; txt('S', 0, 0, 0, 15);
  c.restore();
}
window.Ground = { season, paint, paintLift, high, roads, sector, bboxOf, C, rnd };
})();
