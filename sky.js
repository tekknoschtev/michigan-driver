/* Time of day, seasons and weather: all the colours and amounts in one place. game.js reads them; nothing is drawn in here. */
(function (root) {
'use strict';
// hour, light from the sky, light from the sun, how much it is night (street lights, lit windows)
const DAY = [
  [0, [.47, .49, .68], [0, 0, 0], 1], [5.6, [.47, .49, .68], [0, 0, 0], 1], [6.6, [.55, .51, .67], [.20, .10, .06], .8], [7.4, [.62, .56, .64], [.46, .28, .14], .35], [9, [.62, .65, .74], [.46, .41, .29], 0],
  [12, [.62, .66, .74], [.50, .47, .38], 0], [15.5, [.62, .65, .73], [.50, .45, .32], 0], [17.3, [.62, .58, .66], [.52, .34, .15], .2], [18.4, [.57, .48, .62], [.44, .20, .08], .6], [19.3, [.50, .46, .67], [.14, .06, .05], .92], [20.2, [.47, .49, .68], [0, 0, 0], 1], [24, [.47, .49, .68], [0, 0, 0], 1]];
function at(hour) {
  hour = ((hour % 24) + 24) % 24; let i = 1; while (DAY[i][0] < hour) i++; const a = DAY[i - 1], b = DAY[i], k = (hour - a[0]) / (b[0] - a[0] || 1), mix = (p, q) => p.map((v, j) => v + (q[j] - v) * k);
  const t = Math.max(.02, Math.min(.98, (hour - 6) / 13)), up = Math.sin(t * Math.PI), len = Math.min(2.1, .55 / Math.max(.12, up * .9)), ang = Math.PI * (1 - t);      // the sun goes from east to west by way of the south
  return { sky: mix(a[1], b[1]), sun: mix(a[2], b[2]), night: a[3] + (b[3] - a[3]) * k, shadow: [-Math.cos(ang) * len, (.45 + .25 * up) * len * (up > .3 ? 1 : .6)] };
}
const TIMES = { night: ['Night', 22], dawn: ['Sunrise', 7.2], day: ['Daytime', 13.5], dusk: ['Sunset', 17.9], cycle: ['Passing by', 16] }, HOUR = 30;      // seconds per hour when time passes by
// amounts: falling snow and rain, fog, how wet the street is, how much sun gets through, lightning; grip on the street
const WEATHER = {
  clear: { name: 'Clear', snow: 0, rain: 0, fog: 0, wet: 0, sun: 1, bolt: 0, grip: 1.14 },
  wet: { name: 'Rain', winter: 'Snow', snow: 1, rain: 1, fog: .05, wet: 1, sun: .3, bolt: 0, grip: 1 },
  storm: { name: 'Thunderstorm', winter: 'Blizzard', snow: 2.6, rain: 2, fog: .3, wet: 1, sun: .06, bolt: 1, grip: .88 },
  fog: { name: 'Fog', snow: 0, rain: 0, fog: 1, wet: .4, sun: .12, bolt: 0, grip: 1.05 },
  change: { name: 'Changing' } };
const SEASONS = {
  winter: { name: 'Winter', ground: { snow: '#aebbd4', snowHi: '#b9c6dd', snowLo: '#a2b0cc', snowDeep: '#8493b4', ice: '#7f9dc0', speck: '#e4e6ee', speck2: '#a2b0cc' }, rim: '#a4b2d8', cap: '#c3cee6', puff: [.95, .92, 1], off: { grip: .6, drag: .55 } },
  spring: { name: 'Spring', ground: { snow: '#7f9f62', snowHi: '#8dac6c', snowLo: '#739357', snowDeep: '#5d7a4e', ice: '#4a7096', speck: '#f0e6a0', speck2: '#e8c4dc' }, rim: '#8f96b4', cap: '#8a90a8', puff: [.78, .74, .68], off: { grip: .72, drag: .4 } },
  summer: { name: 'Summer', ground: { snow: '#6d9750', snowHi: '#7ca75a', snowLo: '#618a48', snowDeep: '#4c6f40', ice: '#4a7096', speck: '#86b062', speck2: '#587f42' }, rim: '#9298b0', cap: '#8a90a8', puff: [.80, .76, .66], off: { grip: .76, drag: .36 } },
  fall: { name: 'Fall', ground: { snow: '#98924f', snowHi: '#a79d58', snowLo: '#8a8648', snowDeep: '#6e6a42', ice: '#466a8c', speck: '#c8632e', speck2: '#d09a38' }, rim: '#9094ae', cap: '#8a8ca2', puff: [.80, .72, .60], off: { grip: .72, drag: .4 } } };
// leaf colours for the three broad trees and the pine: shade, body, highlight
const LEAVES = {
  spring: [[[186, 112, 142], [224, 150, 176], [246, 196, 210]], [[86, 128, 62], [122, 164, 78], [164, 200, 104]], [[78, 120, 66], [110, 152, 78], [150, 188, 104]]],
  summer: [[[44, 90, 54], [66, 120, 62], [102, 156, 76]], [[52, 98, 50], [78, 130, 58], [118, 166, 76]], [[40, 84, 58], [58, 112, 66], [92, 146, 82]]],
  fall: [[[150, 62, 38], [200, 92, 42], [232, 138, 60]], [[164, 104, 34], [212, 150, 48], [240, 192, 84]], [[126, 44, 42], [172, 62, 50], [212, 100, 66]]] };
root.Sky = { at, TIMES, HOUR, WEATHER, SEASONS, LEAVES, label: (w, season) => season === 'winter' && WEATHER[w].winter || WEATHER[w].name }; if (typeof module !== 'undefined') module.exports = root.Sky;
})(typeof window !== 'undefined' ? window : globalThis);
