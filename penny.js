/* Where streets go under the railroad: concrete, railings, and Big Penny, the one on Pennsylvania Avenue that bites. 12 feet and not an inch more.
   Everything is a list of coloured triangles, [x, y, z, red, green, blue, glow] per corner. No drawing in here, so node can test it (tools/test_penny.js). */
(function (root) {
'use strict';
const FONT = { A: '.#./#.#/###/#.#/#.#', B: '##./#.#/##./#.#/##.', C: '.##/#../#../#../.##', D: '##./#.#/#.#/#.#/##.', E: '###/#../##./#../###', F: '###/#../##./#../#..', G: '.###/#.../#.##/#..#/.##.', H: '#.#/#.#/###/#.#/#.#', I: '###/.#./.#./.#./###', M: '#...#/##.##/#.#.#/#...#/#...#', N: '#..#/##.#/#.##/#..#/#..#', P: '##./#.#/##./#../#..', T: '###/.#./.#./.#./.#.', U: '#.#/#.#/#.#/#.#/###', Y: '#.#/#.#/.#./.#./.#.',
  R: '##./#.#/##./#.#/#.#', S: '.##/#../.#./..#/##.', K: '#.#/#.#/##./#.#/#.#', L: '#../#../#../#../###', O: '###/#.#/#.#/#.#/###', 0: '###/#.#/#.#/#.#/###', 1: '.#./##./.#./.#./###', 2: '##./..#/.#./#../###', 3: '##./..#/.#./..#/##.', 4: '#.#/#.#/###/..#/..#', 5: '###/#../##./..#/##.', 6: '.##/#../###/#.#/###', 7: '###/..#/.#./.#./.#.', 8: '###/#.#/###/#.#/###', 9: '###/#.#/###/..#/##.', '!': '#/#/#/./#', ' ': '././././.' };
const glyphs = s => [...s].map(c => FONT[c].split('/')), wide = s => glyphs(s).reduce((n, g) => n + g[0].length + 1, -1);
const PLAIN = [.58, .57, .58], DARKER = [.40, .39, .42], CAP = [.72, .71, .72], STEEL = [.36, .36, .42], WHITE = [.97, .97, 1], INK = [.07, .07, .11], BLUE = [.16, .46, .78], SIGN = [1, .78, .22];
const BEAM = .9, TOP = 1.35, FIRST = 72;              // the beam hangs this far below the tracks, and its wall stands this far above them
/* One bridge. u: an entry of heights.js' "under". What changes: clock, you ({x, y}, whom the eyes follow), chomp (seconds since the last bite), count ({year, all}) */
function art(u, { clock = 0, you = null, chomp = 9, count = { year: 0, all: FIRST }, snow = false } = {}) {
  const out = [], C = Math.cos(u.h), S = Math.sin(u.h), penny = isPenny(u), hw = u.road / 2 + .5, v1 = u.w / 2 + .1, z0 = u.z, cap = snow ? [.90, .94, 1] : CAP;
  const WALL = penny ? [.47, .45, .45] : PLAIN, P = (a, b, z) => [u.x + C * a - S * b, u.y + S * a + C * b, z];      // a: along the tracks, b: across them
  const tri = (p, q, r, c, k, g) => { for (const o of [p, q, r]) out.push(o[0], o[1], o[2], c[0] * k, c[1] * k, c[2] * k, g || .04); }, quad = (p, q, r, s, c, k = 1, g) => { tri(p, q, r, c, k, g); tri(p, r, s, c, k, g); };
  const box = (a0, a1, b0, b1, za, zb, c, top) => { for (const b of [b0, b1]) quad(P(a0, b, za), P(a1, b, za), P(a1, b, zb), P(a0, b, zb), c, .92); for (const a of [a0, a1]) quad(P(a, b0, za), P(a, b1, za), P(a, b1, zb), P(a, b0, zb), c, .76); quad(P(a0, b0, zb), P(a1, b0, zb), P(a1, b1, zb), P(a0, b1, zb), top || c, 1.06); };
  const L = u.half;
  for (const s of [-1, 1]) {                          // both faces look the same. f: a point on the face, x to the right as you drive at it, out towards you
    const f = (x, z, o = 0) => P(-x * s, s * (v1 + o), z), flat = (x0, x1, za, zb, o, c, k, g) => quad(f(x0, za, o), f(x1, za, o), f(x1, zb, o), f(x0, zb, o), c, k, g), fan = (pts, o, c, g) => { for (let i = 2; i < pts.length; i++) tri(f(...pts[0], o), f(...pts[i - 1], o), f(...pts[i], o), c, 1, g); };
    const disc = (x, z, r, o, c, g) => fan(Array.from({ length: 14 }, (_, i) => [x + Math.cos(i * .4488) * r, z + Math.sin(i * .4488) * r]), o, c, g);
    const text = (str, x, z, pw, ph, o, c, g) => { let at = x - wide(str) * pw / 2; for (const q of glyphs(str)) { q.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') { let n = 1; while (row[i + n] === '#') n++; flat(at + i * pw, at + (i + n) * pw, z - (j + 1) * ph, z - j * ph, o, c, 1, g); i += n; } }); at += (q[0].length + 1) * pw; } };
    const inner = s * (v1 - .35); box(-L, L, Math.min(inner, s * v1), Math.max(inner, s * v1), 0, TOP, WALL, cap); flat(-L, L, -BEAM, 0, 0, WALL, .92); flat(-L, L, -BEAM, -BEAM + .22, .03, DARKER, 1); flat(-L, L, TOP - .16, TOP, .05, cap, .96);
    for (let a = -L + 1.1; a < L; a += 2.9) flat(a, Math.min(a + 2.2, L), -.42, TOP - .36, .02, DARKER, 1.22);      // panels in the concrete
    const posts = penny ? [-L + .3, -4.7, 4.7, L - .3] : Array.from({ length: 5 }, (_, i) => -L + .3 + i * (L * 2 - .6) / 4); for (const x of posts) { const m = -x * s; box(m - .2, m + .2, Math.min(inner, s * v1), Math.max(inner, s * v1), TOP, TOP + 1.25, WALL, cap); } for (const z of [TOP + .45, TOP + 1]) box(-L, L, s * (v1 - .22) - .05, s * (v1 - .22) + .05, z, z + .1, STEEL);
    for (const e of [-1, 1]) { flat(e > 0 ? hw - .1 : -L, e > 0 ? L : -hw + .1, z0, -BEAM, -.02, WALL, .8); }      // the ends the bridge rests on, down to the street
    if (!penny) continue;
    const bite = chomp < .5 ? Math.sin(chomp / .5 * Math.PI) : 0, drop = bite * .75, W = Math.min(7.6, hw);
    const tooth = (x, w, h) => fan([[x - w, TOP - .12 - drop], [x + w, TOP - .12 - drop], [x, TOP - .12 - h - drop]], .12, WHITE, .1), fang = (x, w, h) => { const t = TOP - drop; fan([[x - w * .6, t], [x + w * .6, t], [x + w, t - .3], [x + w * .75, t - h * .5], [x, t - h], [x - w * .75, t - h * .5], [x - w, t - .3]], .13, WHITE, .1); };
    for (let i = 0; i < 8; i++) tooth((i - 3.5) * W * .187, W * .09, .8); for (const e of [-1, 1]) { fang(e * W * .82, .36, 1.35); fang(e * W * .95, .42, 2.3); }
    flat(-2.75, 2.75, -.84, .5, .16, INK, 1); flat(-2.65, 2.65, -.75, .41, .18, SIGN, 1, .22); text('12 FT 0 IN', 0, .29, .135, .185, .2, INK);
    for (const e of [-1, 1]) { const on = Math.floor(clock * 1.6) % 2 === (e > 0 ? 1 : 0), x = e * 3.75; flat(x - .5, x + .5, -.68, .42, .16, INK, 1); disc(x, -.13, .37, .2, on ? [1, .72, .16] : [.34, .22, .10], on ? 1 : .04); }
    for (const e of [-1, 1]) {                        // googly eyes: they follow you, and roll after a bite
      const x = e * 4.7, z = TOP + 1.45, r = .82; let px = 0, pz = -.3; if (you) { const a = (you.x - u.x) * C + (you.y - u.y) * S, b = (-(you.x - u.x) * S + (you.y - u.y) * C) * s, d = Math.hypot(-a * s - x, b) || 1; px = Math.max(-1, Math.min(1, (-a * s - x) / d * 1.3)) * .38; pz = -.36 * Math.min(1, 14 / d) - .04; if (b < 0) pz = .1; }
      if (chomp < 2.2) { const k = .4 * (1 - chomp / 2.2), w = chomp * 13 + e; px += Math.cos(w) * k; pz += Math.sin(w) * k; } const m = Math.hypot(px, pz), q = m > .4 ? .4 / m : 1; disc(x, z, r + .1, .1, INK); disc(x, z, r, .13, WHITE, .2); disc(x + px * q, z + pz * q, r * .46, .16, INK); disc(x + px * q - .12, z + pz * q + .13, .11, .18, WHITE, .3);
    }
    const bx = u.road / 2 + 11.5, bo = 9, n = String(Math.min(999, count.year)), all = String(Math.min(9999, count.all));      // the sign in the grass, with the score
    for (const e of [-1, 1]) flat(bx + e * 2.2 - .1, bx + e * 2.2 + .1, 0, 1, bo - .03, [.45, .34, .26], 1); flat(bx - 3.35, bx + 3.35, .7, 5.55, bo, [.50, .42, .36], 1); flat(bx - 3.25, bx + 3.25, .8, 5.45, bo + .02, WHITE, 1, .12);
    text('BIG PENNY!', bx, 5.25, .165, .2, bo + .05, INK); flat(bx - 3.1, bx + 3.1, 2.85, 4.1, bo + .04, INK, 1); text('MUNCHED', bx, 3.98, .2, .2, bo + .06, WHITE, .2); flat(bx - .06, bx + .06, .9, 2.85, bo + .04, INK, 1); const fit = t => Math.min(.3, 2.8 / wide(t)); text(n, bx - 1.62, 2.55, fit(n), .28, bo + .05, INK); text(all, bx + 1.62, 2.55, fit(all), .28, bo + .05, INK);
  }
  for (const e of [-1, 1]) quad(P(e * hw, -v1, z0), P(e * hw, v1, z0), P(e * hw, v1, -BEAM), P(e * hw, -v1, -BEAM), WALL, .62);
  if (penny) {                                        // the wall down the middle, with its blue arches
    const V = v1 + .9, T = .3, m = (-BEAM - z0) * .42 + z0; box(-T, T, -V, V, z0, m, BLUE); box(-T, T, -V, V, m, -BEAM - .02, WALL); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const b = (i - 1.5) * V * .46, o = s * (T + .03), w = V * .15, pts = [[b - w, z0 + .9], [b + w, z0 + .9], ...Array.from({ length: 7 }, (_, k) => [b + Math.cos(k * Math.PI / 6) * w, z0 + 1.9 + Math.sin(k * Math.PI / 6) * w])]; for (let k = 2; k < pts.length; k++) tri(P(o, ...pts[0]), P(o, ...pts[k - 1]), P(o, ...pts[k]), INK, 1.4); }
  }
  return out;
}
const isPenny = u => u.clear < 4;
/* Is this spot too close to one of her signs for a tree? */
const nearSign = (u, x, y) => { const C = Math.cos(u.h), S = Math.sin(u.h), a = (x - u.x) * C + (y - u.y) * S, b = -(x - u.x) * S + (y - u.y) * C; return [-1, 1].some(s => Math.abs(a + s * (u.road / 2 + 11.5)) < 7.5 && b * s > u.w / 2 - 3 && b * s < u.w / 2 + 22); };
/* Walls for the game: each [x0, y0, x1, y1, {lo, hi, tall}]. tall: stops only what is taller than this */
function walls(u) {
  const C = Math.cos(u.h), S = Math.sin(u.h), P = (a, b) => [u.x + C * a - S * b, u.y + S * a + C * b], hw = u.road / 2 + .5, v = u.w / 2 + .1, out = [];
  for (const b of [-v, v]) out.push([...P(-hw, b), ...P(hw, b), { lo: -99, hi: -BEAM, tall: u.clear, under: u }]);
  if (isPenny(u)) out.push([...P(0, -v - .9), ...P(0, v + .9), { lo: -99, hi: -BEAM }]); return out;
}
/* Has the front of something this tall just reached the bridge? */
function bites(u, x, y, h, v, long, tall) {
  if (tall <= u.clear || v < 1) return false; const C = Math.cos(u.h), S = Math.sin(u.h), dx = x + Math.cos(h) * long / 2 - u.x, dy = y + Math.sin(h) * long / 2 - u.y, a = dx * C + dy * S, b = -dx * S + dy * C, go = -Math.cos(h) * S + Math.sin(h) * C;
  return Math.abs(a) < u.road / 2 + .5 && Math.abs(b) < u.w / 2 + .5 && b * go < 0;
}
/* The score on the sign */
const read = s => { let o = null; try { o = JSON.parse(s); } catch (e) { /* not kept */ } const ok = v => Number.isInteger(v) && v >= 0; return o && ok(o.year) && ok(o.all) && o.all >= FIRST ? { year: o.year, all: o.all, day: Number.isInteger(o.day) ? o.day : -1 } : { year: 0, all: FIRST, day: -1 }; };
/* A new day in the year you play. day: counted from the first one. While you were away she may have had a bite, about 19 times a year, and the yearly score starts over at New Year */
function pass(c, day, perYear, rnd) {
  if (c.day < 0 || day < c.day) { c.day = day; c.year = 0; return c; }
  while (c.day < day) { c.day++; if (c.day % perYear === 0) c.year = 0; if (rnd() < 19 / perYear) { c.year++; c.all++; } } return c;
}
const Penny = { art, pass, walls, bites, read, isPenny, nearSign, wide, FONT, FIRST, BEAM, TOP }; if (typeof module !== 'undefined') module.exports = Penny; else root.Penny = Penny;
})(typeof window !== 'undefined' ? window : globalThis);
