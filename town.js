/* Things going on around town. No drawing in here; game.js reads the lists. Places are metres from the middle of campus (x east, y north). */
(function (root) {
'use strict';
// at: where it happens, reach: how far the traffic feels it, watch: how close to park to see the show, cars: how many are on the road
const EVENTS = {
  game: { name: 'Game day', say: 'Game day at the stadium', at: [-316, 186], reach: 1400, watch: 300, cars: 62, look: [-316, 186, 10] },
  snow: { name: 'Snow day', say: 'Snow day! The streets are all yours', cars: 7 },
  parade: { name: 'Homecoming parade', say: 'The homecoming parade is rolling!', at: [-228, 1250], reach: 1200, cars: 36 },
  halloween: { name: 'Halloween', say: 'Trick or treat! Every lit porch has candy', cars: 16 },
  tree: { name: 'Tree lighting', say: 'They are about to light the tree at the Capitol', at: [-6014, 811], reach: 900, watch: 200, cars: 40, look: [-6014, 811, 12] },
  christmas: { name: 'Christmas Eve', say: 'Christmas Eve! Listen for the carolers', cars: 12 },
  fireworks: { name: 'Fireworks', say: 'Fireworks over the Capitol', at: [-6089, 790], reach: 900, watch: 260, cars: 54, look: [-6089, 790, 42] }
};
const PICK = { surprise: 'Surprise me', none: 'Nothing', game: 'Game day', snow: 'Snow day', parade: 'Homecoming parade', halloween: 'Halloween', tree: 'Capitol tree lighting', christmas: 'Christmas Eve', fireworks: 'Capitol fireworks' };
const FIRE = [[1, .45, .35], [1, .8, .35], [.45, .75, 1], [.5, 1, .6], [1, .55, .9], [.95, .95, 1], [.75, .55, 1]];
// Golden ducks: where each one hides, what to call the spot once it is found, a hint, and the paint it unlocks
const DUCKS = [
  { id: 'beaumont', g: 'Campus', x: -97.5, y: 606, n: 'Beaumont Tower', hint: 'Right below the bells', paint: ['Gold', '#e8b02e'] },
  { id: 'library', g: 'Campus', x: -213, y: 385, n: 'The river by the Main Library', hint: 'Down by the water, behind all those books', paint: ['Pond teal', '#1f9c98'] },
  { id: 'rock', g: 'Campus', x: 287, y: 171, n: 'The Rock', hint: 'Somebody repaints its neighbor every few days', paint: ['Spray paint pink', '#ee4f9c'] },
  { id: 'broad', g: 'Campus', x: 301.5, y: 714, n: 'Broad Art Museum', hint: 'Near a building made of steel pleats', paint: ['Brushed steel', '#9fb2c8'] },
  { id: 'munn', g: 'Campus', x: -646.5, y: 147.5, n: 'Munn Ice Arena', hint: 'Beside the coldest building on campus', paint: ['Ice blue', '#8fd6f4'] },
  { id: 'hubbard', g: 'Campus', x: 1426, y: -374.5, n: 'Hubbard Hall', hint: 'At the foot of the tallest dorm', paint: ['Sunset orange', '#f0762a'] },
  { id: 'capitol', g: 'Lansing', x: -6089, y: 720, n: 'The Capitol lawn', hint: 'Out front of the big white dome', paint: ['Marble', '#f1ead9'] },
  { id: 'ball', g: 'Lansing', x: -5284, y: 902, n: 'Jackson Field', hint: 'Trying to steal second base', paint: ['Infield red', '#b3452c'] },
  { id: 'old', g: 'Lansing', x: -5670, y: 2335, n: 'Old Town riverbank', hint: 'Old Town, down by the Grand River', paint: ['Neon green', '#62e04a'] },
  { id: 'eckert', g: 'Lansing', x: -6190, y: -842, n: 'Eckert power station', hint: 'In the shadow of the smokestacks', paint: ['Ember', '#d8331f'] },
  { id: 'zoo', g: 'Lansing', x: -3835, y: -911, n: 'Potter Park Zoo', hint: 'Somewhere with much bigger animals', paint: ['Flamingo', '#ff8fb0'] },
  { id: 'frandor', g: 'Lansing', x: -2557.5, y: 1024.5, n: 'Frandor', hint: 'Shopping between Lansing and East Lansing', paint: ['Bubblegum', '#c78bf2'] },
  { id: 'mall', g: 'Okemos', x: 5049, y: -200.5, n: 'Meridian Mall', hint: 'A very long walk from the parking lot', paint: ['Royal purple', '#6a35c8'] },
  { id: 'okemos', g: 'Okemos', x: 4387.5, y: -650, n: 'Downtown Okemos', hint: 'Standing in the middle of Okemos Road', paint: ['Cherry', '#9c1238'] },
  { id: 'clock', g: 'Okemos', x: 5447, y: 244, n: 'Meridian clock tower', hint: 'Always on time', paint: ['Midnight blue', '#1b2a78'] }
];
// finding every duck in an area puts one of these in your garage
const PRIZES = { Campus: ['convertible', 'Light, loud and grippy. Top down in any weather.'], Lansing: ['police', 'Lights and siren included. Traffic gets out of the way.'], Okemos: ['tractor', 'Forty miles an hour, downhill. Nothing in a field will stop it.'], all: ['monster', 'Drives over just about everything.'] };
root.Town = { EVENTS, PICK, FIRE, DUCKS, PRIZES }; if (typeof module !== 'undefined') module.exports = root.Town;
})(typeof window !== 'undefined' ? window : globalThis);
