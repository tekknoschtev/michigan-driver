/* Christmas in town: which houses decorate, when each one puts its lights up, and the big tree at the Capitol.
   No drawing in here, so node can test it (tools/test_xmas.js). */
(function (root) {
'use strict';
const SHARE = .78, LAST = 4, LIT = 2;                 // the share of houses that join in, the day everything is up (Friday, Christmas Eve) and the day the big tree is lit (Wednesday)
const TREE = { x: -6014, y: 811, h: 17, r: 4.6 };     // on the lawn in front of the Capitol
const R9 = [1, .24, .20], G9 = [.25, 1, .36], B9 = [.35, .55, 1], Y9 = [1, .82, .42], W9 = [1, .93, .76], P9 = [.95, .45, 1];
const LIGHTS = [[R9, G9, B9, Y9, P9], [W9], [R9, G9], [B9, [.75, .88, 1]], [R9, W9], [Y9]];
const YARD = ['snowman', 'deer', 'fir', 'gift', 'cane'];
/* R: a dice that always rolls the same for a house; L: how wide its front is. items: [what, metres along the front from the middle, metres out from the wall] */
function house(R, L) {
  if (R() > SHARE) return null; const H = { day: Math.min(LAST, Math.floor(R() ** .8 * (LAST + 1))), lights: R() < .88 ? LIGHTS[Math.floor(R() * LIGHTS.length)] : null, wreath: R() < .6, items: [] }, side = R() < .5 ? 1 : -1, w = Math.max(3, L / 2 - 1);
  if (R() < .6) { const t = YARD[Math.floor(R() * YARD.length)], n = t === 'deer' ? 2 : t === 'cane' ? 4 : t === 'gift' ? 3 : 1, gap = t === 'deer' ? 2.1 : 1.2, a = side * Math.min(w, 3.6 + R() * 1.6), o = 3.6 + R() * 1.6; for (let i = 0; i < n; i++) H.items.push([t, a + (i - (n - 1) / 2) * gap, o + (t === 'gift' && i === 1 ? .9 : 0)]); }
  return H;
}
/* Which day the decorations have got to: 0 to 6 in December, -1 when there are none */
const level = (yr, party) => party ? 6 : yr && yr.m === 11 ? yr.d : -1;
/* Whether the big tree is lit: from the lighting on, or some seconds into the event itself */
const lit = (yr, ev) => ev && ev.id === 'tree' ? ev.t > 20 : ev && ev.id === 'christmas' ? true : !!yr && yr.m === 11 && (yr.d > LIT || yr.d === LIT && yr.hour >= 18);
const TREATS = ['Gingerbread', 'Hot cocoa', 'A sugar cookie', 'Peppermint bark', 'Fudge', 'A candy cane', 'Spiced cider', 'A slice of fruitcake'], CAROL = [392, 440, 523, 587, 659, 784];
root.Xmas = { SHARE, LAST, LIT, TREE, LIGHTS, YARD, TREATS, CAROL, house, level, lit }; if (typeof module !== 'undefined') module.exports = root.Xmas;
})(typeof window !== 'undefined' ? window : globalThis);
