'use strict';
// How each building looks: wall, trim, window pattern, roof. The map says what a building is (b.k) and its base style (b.s);
// everything else here is an artistic guess. To correct a real building, add it to NAMED.
window.Looks = (() => {
const RED = [[.50, .25, .26], [.45, .21, .23], [.53, .30, .27]], CAMPUS = [[.51, .29, .27], [.46, .26, .29], [.57, .36, .30], [.43, .29, .32]];
const TOWN = [[.50, .26, .26], [.62, .48, .38], [.40, .38, .46], [.68, .62, .54], [.36, .28, .34], [.52, .40, .34], [.44, .50, .58]];
const SIDING = [[.74, .75, .80], [.66, .60, .52], [.45, .55, .66], [.50, .60, .54], [.74, .67, .56], [.46, .48, .55], [.58, .40, .36], [.62, .52, .62], [.36, .44, .56], [.70, .58, .44]];
const LIME = [.82, .79, .74], WHITE = [.88, .89, .95], DARK = [.24, .25, .34], CONC = [.62, .61, .64], BRONZE = [.36, .30, .30];
// window layouts understood by the wall shader
const PUNCHED = 0, PAIRS = 1, RIBBON = 2, FINS = 3, GOTHIC = 4, CURTAIN = 5, BALCONY = 6, SLOTS = 7, STAINED = 8, COLUMNS = 9, BANNERS = 10, BLANK = 11;
// ground floors: glass shop front, striped awning, big doors, cinema lights, a row of small shops, barn doors
const GLASSY = 1, AWNING = 2, BAYS = 3, MARQUEE = 4, ROW = 5, BARN = 6;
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
const C_ = { red: [.86, .22, .26], orange: [.95, .55, .20], gold: [.97, .76, .26], green: [.18, .58, .38], lime: [.52, .78, .32], teal: [.18, .62, .66], blue: [.22, .42, .84], sky: [.45, .74, .95], violet: [.58, .36, .74], pink: [.94, .46, .62], cream: [.96, .93, .84], brown: [.52, .34, .24], slate: [.34, .38, .52] };
const WARMB = [[.58, .34, .26], [.66, .46, .32], [.48, .28, .26], [.72, .58, .42], [.40, .32, .36], [.62, .40, .44]], PALE = [[.84, .82, .78], [.78, .74, .68], [.86, .86, .90], [.72, .66, .58]], OLDB = [[.54, .28, .25], [.48, .26, .28], [.60, .36, .28], [.70, .52, .38]];
const ROOFS = { slate: ['#465070', '#5a4150', '#3f5668', '#4c4664'], rust: ['#8a4a48', '#9a5a44', '#74444e'] };
/* What each type of building looks like. R gives numbers from 0 to 1 and pick chooses from a list, so two churches differ but each one always looks the same.
   front is the ground floor and brand its colour. The extras on top (steeples, domes, flags, chimneys) are built by crown() in game.js. */
const USE = {
  church: (b, pick, R) => ({ wall: pick([...OLDB, ...PALE, [.90, .91, .95], [.90, .91, .95]]), trim: pick([LIME, WHITE]), layout: STAINED, bay: 2.9 + R(), floor: Math.max(4, b.h - .6), lit: .85, roof: pick(ROOFS.slate), office: 0, tower: 0, tex: BRICKS, dormers: 0, chimney: 0 }),
  dome: (b, pick, R) => ({ ...USE.church(b, pick, R), wall: [.92, .88, .80], trim: [.96, .82, .44], roof: '#a8b4d0' }),
  mosque: () => ({ wall: [.90, .88, .82], trim: [.30, .66, .62], layout: GOTHIC, bay: 2.6, floor: 4.4, lit: .6, office: 0, tower: 0, tex: PANELS, roof: '#8d9ac0' }),
  temple: (b, pick, R) => ({ ...USE.church(b, pick, R), wall: [.80, .72, .58], trim: WHITE }),
  rest: (b, pick, R) => ({ wall: pick(WARMB), trim: pick([C_.cream, WHITE, DARK]), layout: PUNCHED, bay: 2.6, lit: .75, office: 0, front: AWNING, brand: pick([C_.red, C_.orange, C_.green, C_.teal, C_.violet, C_.gold]), roof: pick([...ROOFS.rust, '#4a4a70']), tex: BRICKS }),
  cafe: (b, pick) => ({ wall: pick([C_.brown, [.44, .36, .34], [.70, .58, .44]]), trim: C_.cream, layout: PUNCHED, lit: .8, office: 0, front: AWNING, brand: pick([C_.green, C_.teal, C_.brown]), roof: '#5e4a4c', tex: BOARDS }),
  bar: (b, pick) => ({ wall: pick([[.26, .22, .30], [.32, .22, .24], [.22, .28, .30], [.40, .26, .24]]), trim: pick([[.60, .44, .28], DARK]), layout: PAIRS, lit: .45, office: 0, front: GLASSY, brand: pick([C_.pink, C_.teal, C_.violet, C_.gold, C_.lime]), roof: '#3b3654', tex: BRICKS }),
  fast: (b, pick) => { const c = pick([C_.red, C_.red, C_.orange, C_.gold, C_.violet, C_.green]); return { wall: pick([C_.cream, [.74, .60, .46], [.60, .36, .30]]), trim: c, layout: PUNCHED, lit: .9, office: 0, front: GLASSY, brand: c, roof: '#8f5a50', tex: PANELS }; },
  gas: (b, pick) => ({ wall: WHITE, trim: pick([C_.red, C_.blue, C_.green, C_.orange]), layout: BLANK, lit: .8, office: 1, front: GLASSY, brand: pick([C_.red, C_.blue, C_.green, C_.orange]), roof: '#8d9ac0', tex: PANELS }),
  canopy: (b, pick) => ({ wall: WHITE, trim: pick([C_.red, C_.blue, C_.green, C_.orange, C_.gold]), roof: '#a8b4d0' }),
  grocery: (b, pick) => ({ wall: pick([[.72, .60, .46], [.82, .78, .70], [.60, .44, .36]]), trim: C_.cream, layout: BLANK, bay: 6, lit: .8, office: 1, front: GLASSY, brand: pick([C_.green, C_.green, C_.red, C_.blue]), roof: '#7f8db4', tex: PANELS }),
  store: (b, pick) => ({ wall: pick([...PALE, ...WARMB]), trim: pick([WHITE, LIME, C_.slate]), layout: b.a > 900 ? BLANK : PUNCHED, bay: b.a > 900 ? 6 : 2.6, lit: .6, office: 1, front: GLASSY, brand: pick([C_.blue, C_.orange, C_.teal, C_.violet, C_.red, C_.pink]), roof: pick(FLAT), tex: pick([BRICKS, PANELS]) }),
  garage: (b, pick) => ({ wall: pick([[.66, .68, .74], [.78, .76, .72], [.50, .54, .62]]), trim: pick([C_.blue, C_.red, C_.gold]), layout: BLANK, bay: 5, lit: .4, office: 1, front: BAYS, brand: pick([[.74, .78, .86], [.58, .64, .76]]), roof: '#565c80', tex: PANELS }),
  wash: () => ({ wall: [.72, .88, .96], trim: C_.blue, layout: BLANK, bay: 5, lit: .6, office: 1, front: BAYS, brand: C_.sky, roof: '#4a7ab0', tex: PANELS }),
  bank: (b, pick) => b.h > 12 ? { front: GLASSY, brand: pick([C_.green, C_.blue]), lit: .5 } : { wall: pick(PALE), trim: WHITE, layout: COLUMNS, bay: 2.4, floor: Math.max(4, b.h - .8), lit: .7, office: 1, roof: pick(['#4a7a6a', '#5c6690']), tex: PANELS },
  clinic: (b, pick) => b.h > 16 ? {} : { wall: pick([[.84, .88, .93], [.78, .82, .86], [.88, .84, .78]]), trim: pick([C_.teal, C_.blue]), layout: RIBBON, bay: 2.8, lit: .6, office: 1, tower: 0, roof: '#8d9ac0', tex: PANELS },
  hospital: () => ({ wall: [.86, .88, .93], trim: [.36, .60, .82], layout: RIBBON, bay: 2.4, lit: .78, office: 1, tower: 9, roof: '#7f8db4', tex: PANELS }),
  fire: (b, pick) => ({ wall: pick([[.62, .24, .22], [.56, .26, .24]]), trim: LIME, layout: PAIRS, lit: .6, office: 0, tower: 0, front: BAYS, brand: [.82, .16, .15], roof: '#4b4f72', tex: BRICKS }),
  police: () => ({ wall: [.52, .54, .62], trim: [.24, .36, .74], layout: RIBBON, lit: .7, office: 1, tower: 0, roof: '#474f76', tex: PANELS }),
  school: (b, pick) => ({ wall: pick([[.66, .40, .28], [.72, .52, .34], [.58, .32, .28]]), trim: pick([[.95, .80, .40], LIME, [.95, .80, .40]]), layout: pick([RIBBON, PAIRS, RIBBON]), bay: 3.2, floor: 3.9, lit: .22, office: 1, tower: 0, roof: pick(['#565c80', '#75676e']), tex: BRICKS }),
  library: (b, pick) => ({ wall: pick([[.70, .56, .42], [.60, .38, .32]]), trim: C_.cream, layout: b.h > 13 ? FINS : GOTHIC, bay: 2.8, lit: .75, office: 0, tower: 0, roof: '#4a6076', tex: BRICKS }),
  gov: (b, pick) => ({ wall: pick([LIME, [.76, .72, .66], [.84, .82, .78]]), trim: WHITE, layout: b.h > 24 ? FINS : COLUMNS, bay: 2.6, floor: b.h > 24 ? 3.7 : Math.max(4, b.h - .8), lit: .45, office: 1, tower: 0, roof: '#6f7da6', tex: PANELS }),
  post: () => ({ wall: [.80, .80, .84], trim: C_.blue, layout: BLANK, bay: 5, lit: .5, office: 1, front: GLASSY, brand: C_.blue, roof: '#6f7da6', tex: PANELS }),
  hotel: (b, pick) => ({ wall: pick([[.78, .66, .50], [.62, .46, .40], [.80, .76, .72]]), trim: pick([C_.cream, [.50, .36, .30]]), layout: PAIRS, bay: 3.4, floor: 3.2, lit: .62, office: 0, tower: 8, tex: PANELS }),
  theatre: (b, pick) => ({ wall: pick([[.54, .26, .30], [.42, .28, .42], [.60, .40, .32]]), trim: [.96, .82, .44], layout: BANNERS, bay: 3.4, lit: .5, office: 0, tower: 0, front: MARQUEE, brand: C_.red, roof: '#4a3a5e' }),
  museum: (b, pick) => ({ wall: pick([LIME, [.70, .60, .52], [.62, .64, .72]]), trim: WHITE, layout: BANNERS, bay: 3.2, lit: .5, office: 0, tower: 0, roof: '#5c6690', tex: PANELS }),
  sport: (b, pick) => ({ wall: pick([[.52, .32, .29], [.60, .62, .70]]), trim: [.20, .56, .40], layout: CURTAIN, bay: 4, floor: 5, lit: .6, tower: 0, roof: '#4a7a6a' }),
  frat: (b, pick) => ({ wall: pick([...OLDB, [.88, .88, .92]]), trim: WHITE, layout: COLUMNS, bay: 3, floor: Math.max(4, b.h - .5), lit: .8, office: 0, tex: BRICKS, roof: pick(ROOFS.slate) }),
  works: (b, pick) => ({ wall: pick([[.52, .56, .66], [.60, .48, .42], [.46, .54, .54], [.66, .64, .62]]), trim: pick([C_.orange, C_.gold, C_.slate]), layout: BLANK, bay: 6, lit: .3, office: 1, front: BAYS, brand: pick([[.46, .50, .60], C_.orange, [.38, .52, .50]]), roof: pick(['#565a6a', '#6a5a58']), tex: PANELS }),
  barn: () => ({ wall: [.66, .18, .18], trim: WHITE, layout: BLANK, bay: 6, lit: 0, office: 0, front: BARN, brand: WHITE, roof: '#5a5f72', tex: BOARDS, chimney: 0 }),
  lab: () => ({}), office: (b, pick, R) => b.h > 14 || b.s === 2 ? {} : { wall: pick([[.56, .60, .70], [.66, .60, .54], [.50, .36, .34], [.74, .76, .82]]), trim: pick([WHITE, BRONZE, C_.slate]), layout: pick([RIBBON, CURTAIN, FINS]), bay: 2 + R() * 1.4, lit: .4, office: 1, front: 0, roof: pick(FLAT), tex: PANELS },
  mixed: () => ({ front: ROW })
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
  L.front = b.s === 6 ? ROW : 0; L.brand = C_.blue; if (USE[b.u] && b.k !== 'capitol') Object.assign(L, USE[b.u](b, pick, R));
  for (const n in NAMED) if (b.n.includes(n) && !b.pit) Object.assign(L, NAMED[n]);
  return L;
}
return { look, dice };
})();
