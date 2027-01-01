'use strict';
// How each building looks: wall, trim, window pattern, roof. The map says what a building is (b.k) and its base style (b.s);
// everything else here is an artistic guess. To correct a real building, add it to NAMED.
window.Looks = (() => {
const RED = [[.50, .25, .26], [.45, .21, .23], [.53, .30, .27]], CAMPUS = [[.51, .29, .27], [.46, .26, .29], [.57, .36, .30], [.43, .29, .32]];
const TOWN = [[.50, .26, .26], [.62, .48, .38], [.40, .38, .46], [.68, .62, .54], [.36, .28, .34], [.52, .40, .34], [.44, .50, .58]];
const SIDING = [[.74, .75, .80], [.66, .60, .52], [.45, .55, .66], [.50, .60, .54], [.74, .67, .56], [.46, .48, .55], [.58, .40, .36], [.62, .52, .62], [.36, .44, .56], [.70, .58, .44]];
const LIME = [.82, .79, .74], WHITE = [.88, .89, .95], DARK = [.24, .25, .34], CONC = [.62, .61, .64], BRONZE = [.36, .30, .30];
// window layouts understood by the wall shader
const PUNCHED = 0, PAIRS = 1, RIBBON = 2, FINS = 3, GOTHIC = 4, CURTAIN = 5, BALCONY = 6, SLOTS = 7;
const BRICKS = 0, BOARDS = 1, PANELS = 2;
const HOUSEROOF = ['#5a5f82', '#6b4650', '#46605f', '#3f435e', '#8492b8', '#75676e', '#4e5878', '#93a0c4'], SLATE = ['#6a4a58', '#4a5272', '#5c5878'], FLAT = ['#4b4f72', '#565c80', '#7f8db4', '#5a4f63', '#3f4562', '#4a6076'];
const NAMED = {
  'Main Library': { wall: LIME, trim: WHITE, layout: FINS, bay: 2.6, tex: PANELS, lit: .7, office: 1 },
  'Hannah Administration': { wall: [.72, .69, .64], trim: LIME, layout: FINS, bay: 1.9, tex: PANELS, lit: .3, office: 1 },
  'Hubbard': { wall: [.47, .29, .28], trim: CONC, layout: PAIRS, bay: 4.2, lit: .5, tower: 7 },
  'Holmes': { wall: [.55, .36, .30], trim: CONC, layout: PAIRS, bay: 3.8, lit: .5, tower: 9 }, 'Akers': { wall: [.50, .31, .28], trim: CONC, layout: SLOTS, bay: 3.4, lit: .5, tower: 8 },
  'Fee Hall': { wall: [.52, .34, .30], trim: LIME, layout: PUNCHED, bay: 2.6, lit: .45, tower: 8 }, 'McDonel': { wall: [.46, .28, .28], trim: CONC, layout: RIBBON, bay: 3.6, lit: .5, tower: 6 },
  'Wells Hall': { wall: [.56, .37, .30], trim: CONC, layout: RIBBON, bay: 3, lit: .55, office: 1, tower: 12 }, 'Erickson': { wall: [.44, .27, .28], trim: CONC, layout: FINS, bay: 2.8, lit: .4, office: 1 },
  'Wharton': { wall: [.50, .30, .28], trim: LIME, layout: CURTAIN, bay: 5, floor: 6, lit: .75 }, 'International Center': { wall: [.48, .29, .28], trim: CONC, layout: CURTAIN, bay: 3.4, lit: .65 },
  'Minskoff': { wall: [.50, .32, .28], trim: LIME, layout: CURTAIN, bay: 2.2, lit: .75, office: 1 }, 'Brody Hall': { wall: [.52, .36, .32], trim: WHITE, layout: CURTAIN, bay: 2.8, lit: .8 },
  'Biomedical': { wall: [.52, .32, .30], trim: CONC, layout: RIBBON, bay: 2.4, lit: .5, office: 1, tower: 11 }, 'Planetarium': { wall: [.42, .33, .36], trim: CONC, layout: SLOTS, bay: 6, lit: .3 },
  'Kellogg': { wall: [.55, .36, .30], trim: LIME, layout: PAIRS, bay: 3.6, lit: .55 }, 'Graduate': { wall: [.38, .30, .34], trim: BRONZE, layout: CURTAIN, bay: 2.6, lit: .5 }, 'Marriott': { wall: [.60, .46, .38], trim: LIME, layout: PUNCHED, bay: 3, lit: .5 },
  'Hub On Campus': { wall: [.40, .42, .50], trim: WHITE, layout: BALCONY, bay: 4, tex: PANELS, lit: .55 },
};
// numbers from 0 to 1 that never change for a building
function dice(b) { let s = (Math.round(b.r[0][0] * 10) * 73856093 ^ Math.round(b.r[0][1] * 10) * 19349663 ^ b.a * 83492791) >>> 0; return () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 >>> 0; const t = Math.imul(s ^ s >>> 13, 3266489917) >>> 0; return ((t ^ t >>> 16) >>> 0) / 4294967296; }; }
function look(b) {
  const R = dice(b), pick = a => a[Math.floor(R() * a.length * .9999)], L = { wall: [.56, .58, .64], trim: LIME, layout: PUNCHED, bay: 2.4, floor: 3.7, lit: .42, office: 0, tower: 0, tex: BRICKS, sign: R(), roof: pick(FLAT), dormers: 0, chimney: 0 };
  if (b.s === 0) Object.assign(L, { wall: pick(RED), layout: pick([PUNCHED, PAIRS, GOTHIC, GOTHIC]), floor: 3.9, bay: 2.5 + R() * .9, roof: b.pit ? pick(SLATE) : pick(FLAT), dormers: b.pit && R() < .75 ? 5.5 + R() * 3 : 0, chimney: b.pit ? 2 : 0, lit: .3 + R() * .25 });
  else if (b.k === 'dorm') Object.assign(L, { wall: pick(CAMPUS), trim: pick([LIME, CONC]), layout: pick([PUNCHED, PAIRS, PAIRS, SLOTS]), bay: 2.4 + R() * 1.4, lit: .5 + R() * .12, tower: 7 + Math.floor(R() * 5) });
  else if (b.k === 'apt') Object.assign(L, { wall: pick(TOWN), trim: pick([WHITE, LIME, DARK]), layout: pick([BALCONY, BALCONY, PUNCHED, PAIRS]), bay: 3 + R() * 1.6, floor: 3.1, lit: .45, tex: pick([BRICKS, BRICKS, BOARDS]) });
  else if (b.s === 3) Object.assign(L, { wall: pick(CAMPUS), trim: pick([WHITE, CONC, BRONZE]), layout: CURTAIN, bay: 1.6 + R() * 1.6, lit: .6, office: 1 });
  else if (b.s === 2) Object.assign(L, { wall: LIME, trim: WHITE, layout: pick([FINS, PAIRS]), bay: 2.4, tex: PANELS });
  else if (b.s === 1) Object.assign(L, { wall: pick(b.k === 'univ' ? CAMPUS : [...CAMPUS, ...TOWN]), trim: pick([CONC, LIME, BRONZE]), layout: pick([RIBBON, RIBBON, FINS, SLOTS, PAIRS, PUNCHED]), bay: 2.2 + R() * 1.8, lit: .28 + R() * .27, office: 1, tower: R() < .45 ? 9 + Math.floor(R() * 6) : 0, tex: R() < .8 ? BRICKS : PANELS });
  else if (b.s === 6) Object.assign(L, { wall: pick(TOWN), trim: pick([LIME, WHITE, DARK]), layout: pick([PUNCHED, PAIRS, GOTHIC, RIBBON]), bay: 2.1 + R() * 1.4, lit: .5 });
  else if (b.s === 4) Object.assign(L, { wall: pick(SIDING), trim: R() < .8 ? WHITE : DARK, layout: pick([PUNCHED, PUNCHED, PAIRS]), bay: 2.5 + R() * .9, floor: 3, lit: .3 + R() * .25, tex: R() < .75 ? BOARDS : BRICKS, roof: pick(HOUSEROOF), chimney: b.k === 'house' && b.a > 70 && R() < .5 ? 1 : 0 });
  if (b.k === 'ind') Object.assign(L, { layout: SLOTS, bay: 7, tex: PANELS, lit: .25 });
  if (b.k === 'capitol') Object.assign(L, { wall: [.86, .82, .73], trim: [.95, .92, .85], layout: GOTHIC, bay: 3.2, floor: 4.6, tex: PANELS, lit: .55, office: 0, tower: 0, roof: '#8d9ac0' });
  for (const n in NAMED) if (b.n.includes(n) && !b.pit) Object.assign(L, NAMED[n]);
  return L;
}
return { look, dice };
})();
