/* Halloween: which houses decorate, when each one puts its things up, and how trick-or-treaters go from door to door.
   No drawing in here, so node can test it (tools/test_spook.js). */
(function (root) {
'use strict';
const SHARE = .62, LAST = 6;                          // the share of houses that join in, and the day it is Halloween (Sunday)
const LIGHTS = [[1, .52, .14], [.66, .34, 1], [.45, 1, .38]];      // orange, purple, slime green
const DOOR = 2.7;                                     // how far from the wall they stand, clear of the bushes
const YARD = ['grave', 'ghost', 'bones', 'spider', 'straw'];
/* R: a dice that always rolls the same for a house; L: how wide its front is. items: [what, metres along the front from the middle, metres out from the wall] */
function house(R, L) {
  if (R() > SHARE) return null; const H = { day: Math.min(LAST - 1, Math.floor(R() ** .8 * LAST)), lights: R() < .6 ? LIGHTS[Math.floor(R() * 2.4)] : null, items: [] }, jacks = 1 + Math.floor(R() * 3), side = R() < .5 ? 1 : -1, w = Math.max(3, L / 2 - 1);
  for (let i = 0; i < jacks; i++) H.items.push(['jack', (i % 2 ? -1 : 1) * side * (1.5 + Math.floor(i / 2) * 1.1), 1.5 + R() * .4]);
  if (R() < .6) { const t = YARD[Math.floor(R() * YARD.length)], n = t === 'grave' ? 3 + Math.floor(R() * 3) : 1, a = -side * Math.min(w, 3.4 + R() * 2), o = 3.6 + R() * 1.4; for (let i = 0; i < n; i++) H.items.push([t, a + (i % 3 - (n > 1 ? 1 : 0)) * 1.5, o + Math.floor(i / 3) * 1.7]); }
  return H;
}
/* Which day the decorations have got to: 0 to 6 in October, -1 when there are none */
const level = (yr, party) => party ? LAST : yr && yr.m === 9 ? yr.d : -1;
const OUT = [[3.4, 3.4], [5.5, 5.5], [8, 8], [3.4, 7], [7, 3.4], [10.5, 10.5], [5, 10], [10, 5], [13, 13]];      // how far out to walk before turning along the street, at this house and at the next
/* The next door for a group: the closest house not visited yet that can be reached over the front lawns. way(a, b) says whether a straight line is clear */
function next(at, homes, seen, way) {
  const near = homes.filter(h => h !== at && !seen.includes(h)).map(h => [h, Math.hypot(h.x - at.x, h.y - at.y)]).filter(q => q[1] < 65).sort((a, b) => a[1] - b[1]);
  for (const [h] of near.slice(0, 9)) for (const [o, q] of OUT) { const P = [step(at, DOOR), step(at, o), step(h, q), step(h, DOOR)]; if (way(P[0], P[1]) && way(P[1], P[2]) && way(P[2], P[3])) return { home: h, path: P }; } return null;
}
const step = (h, o) => [h.x + h.nx * o, h.y + h.ny * o];
const COSTUMES = ['ghost', 'witch', 'pumpkin', 'skeleton', 'dinosaur', 'astronaut', 'robot', 'vampire'], CANDY = ['Peanut butter cup', 'Gummy worms', 'A full-size chocolate bar', 'Sour something', 'Caramel apple pop', 'Candy corn', 'A toothbrush', 'Raisins', 'Cider and a donut'];
root.Spook = { SHARE, LAST, DOOR, LIGHTS, YARD, COSTUMES, CANDY, house, level, next, step }; if (typeof module !== 'undefined') module.exports = root.Spook;
})(typeof window !== 'undefined' ? window : globalThis);
