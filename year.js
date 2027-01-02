/* The year: twelve months of one week each, when the sun is up, what the weather does, and what is on. No drawing in here, so node can test it (tools/test_year.js). */
(function (root) {
'use strict';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
// name, season, sunrise and sunset in Lansing in the middle of the month (clock time), and how often each kind of weather comes up ('wet' and 'storm' are snow in winter)
const MONTHS = [
  ['January', 'winter', 8.1, 17.4, { clear: 2, wet: 5, storm: 2, fog: 1 }], ['February', 'winter', 7.6, 18.1, { clear: 3, wet: 5, storm: 1, fog: 1 }], ['March', 'spring', 7.8, 19.7, { clear: 3, wet: 4, storm: 1, fog: 2 }],
  ['April', 'spring', 6.9, 20.3, { clear: 3, wet: 5, storm: 2, fog: 1 }], ['May', 'spring', 6.2, 20.9, { clear: 5, wet: 3, storm: 1, fog: 1 }], ['June', 'summer', 5.9, 21.3, { clear: 6, wet: 2, storm: 2, fog: 0 }],
  ['July', 'summer', 6.2, 21.2, { clear: 7, wet: 1, storm: 2, fog: 0 }], ['August', 'summer', 6.7, 20.6, { clear: 6, wet: 2, storm: 2, fog: 1 }], ['September', 'fall', 7.3, 19.7, { clear: 5, wet: 3, storm: 1, fog: 2 }],
  ['October', 'fall', 7.8, 18.9, { clear: 4, wet: 4, storm: 1, fog: 2 }], ['November', 'fall', 7.5, 17.2, { clear: 2, wet: 5, storm: 1, fog: 3 }], ['December', 'winter', 8.0, 17.1, { clear: 2, wet: 6, storm: 1, fog: 1 }]
].map(([name, season, rise, set, weather]) => ({ name, season, rise, set, weather }));
const HOUR = 30, LONG = 360;      // seconds of play in an hour, and the least an event lasts: the clock slows down for it
// m: month from 0, d: day from Monday 0, ev: the event in town.js, say: how it is announced
const AGENDA = [
  { m: 0, d: 1, from: 8, to: 14, ev: 'snow', name: 'Snow day' },
  { m: 6, d: 3, from: 21.8, to: 23.3, ev: 'fireworks', name: 'July fireworks' },
  { m: 8, d: 5, from: 12, to: 16, ev: 'game', name: 'Game day' }, { m: 9, d: 5, from: 9, to: 11, ev: 'parade', long: 600, name: 'Homecoming parade' }, { m: 9, d: 5, from: 12, to: 16, ev: 'game', name: 'Game day' }, { m: 10, d: 5, from: 12, to: 16, ev: 'game', name: 'Game day' },
  { m: 9, d: 6, from: 18, to: 20.5, ev: 'halloween', long: 540, name: 'Trick-or-treating' },
  { m: 11, d: 2, from: 18, to: 19.5, ev: 'tree', name: 'Tree lighting at the Capitol' }, { m: 11, d: 4, from: 18, to: 21, ev: 'christmas', long: 540, name: 'Christmas Eve' },
  { m: 11, d: 6, from: 22.5, to: 24, ev: 'fireworks', name: 'New Year’s Eve fireworks' }
];
/* The hour on a plain day (sunrise 7, sunset 18.8, which is what the light in sky.js is made for) that has the same light as this hour in month m */
function sun(hour, m) {
  const { rise, set } = MONTHS[m]; if (hour <= rise) return Math.max(0, 7 - (rise - hour)); if (hour >= set) return Math.min(24, 18.8 + hour - set); return 7 + (hour - rise) / (set - rise) * 11.8;
}
const now = t => AGENDA.find(a => a.m === t.m && a.d === t.d && t.hour >= a.from && t.hour < a.to) || null;
/* Moves the clock on by dt seconds. Returns what changed: '', 'day' or 'month' */
function step(t, dt) {
  const a = now(t), pace = a ? Math.min(1 / HOUR, (a.to - a.from) / (a.long || LONG)) : 1 / HOUR; t.hour += dt * pace; if (t.hour < 24) return '';
  t.hour -= 24; if (++t.d < 7) return 'day'; t.d = 0; if (++t.m > 11) { t.m = 0; t.y++; } return 'month';
}
const stamp = t => ((t.y * 12 + t.m) * 7 + t.d) * 24 + t.hour;
/* The next event that has not started yet, with the year it falls in */
function next(t) { let best = null, bd = 1e9; for (const a of AGENDA) for (const y of [t.y, t.y + 1]) { const d = stamp({ y, m: a.m, d: a.d, hour: a.from }) - stamp(t); if (d > 0 && d < bd) { bd = d; best = { ...a, y }; } } return best; }
function morning(t) { const q = { y: t.y, m: t.m, d: t.d, hour: 8 }; if (t.hour < 6) return q; if (++q.d > 6) { q.d = 0; if (++q.m > 11) { q.m = 0; q.y++; } } return q; }
function nextMonth(t) { return t.m > 10 ? { y: t.y + 1, m: 0, d: 0, hour: 8 } : { y: t.y, m: t.m + 1, d: 0, hour: 8 }; }
const clock = (h, exact) => { const n = exact ? Math.round(h * 60) : Math.floor(h * 6) * 10, H = Math.floor(n / 60) % 24; return (H % 12 || 12) + ':' + String(n % 60).padStart(2, '0') + (H < 12 ? ' AM' : ' PM'); };
/* A saved year, or null if it is not one */
function read(s) {
  let o; try { o = JSON.parse(s); } catch (e) { return null; } const n = (v, a, b) => typeof v === 'number' && v >= a && v <= b, whole = (v, a, b) => n(v, a, b) && v === Math.floor(v);
  if (!o || o.v !== 1 || !whole(o.y, 1, 9999) || !whole(o.m, 0, 11) || !whole(o.d, 0, 6) || !n(o.hour, 0, 24) || o.hour === 24) return null;
  const spot = q => q && typeof q.kind === 'string' && n(q.x, -1e5, 1e5) && n(q.y, -1e5, 1e5) && n(q.h, -1e4, 1e4) && n(q.e, -50, 50); if (!spot(o.me)) return null; o.own = (Array.isArray(o.own) ? o.own : []).filter(spot); return o;
}
root.Year = { DAYS, MONTHS, AGENDA, HOUR, LONG, sun, now, step, stamp, next, morning, nextMonth, clock, read }; if (typeof module !== 'undefined') module.exports = root.Year;
})(typeof window !== 'undefined' ? window : globalThis);
