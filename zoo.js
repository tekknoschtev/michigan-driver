/* Potter Park Zoo: who lives where, and how each animal spends its day. The places follow the zoo's real layout and the map's real paths;
   the names are the ones on the zoo's own animal pages. No drawing in here (beasts.js does that), so node can test it (tools/test_zoo.js). */
(function (root) {
'use strict';
const oval = (x, y, a, b, turn) => { const r = []; for (let i = 0; i < 14; i++) { const q = i / 14 * 6.2832, w = 1 + .1 * Math.sin(q * 3 + x), u = Math.cos(q) * a * w, v = Math.sin(q) * b * w; r.push(x + u * Math.cos(turn || 0) - v * Math.sin(turn || 0), y + u * Math.sin(turn || 0) + v * Math.cos(turn || 0)); } return r; };
// n: on the sign, who: the animals with names, more: how many others, ring: the fence, fence: what it is made of, props: what stands inside, hint and note: for the zoo page
const YARDS = [
  { id: 'fox', n: 'Arctic foxes', kind: 'fox', who: ['Elvis', 'Sparkle Pink'], ring: [-3813.3, -929.8, -3799.8, -938, -3794.1, -929, -3792.4, -917.6, -3811.2, -917.6], props: ['den', 'rock', 'log', 'rock'], hint: 'First on the left, past the welcome center', note: 'White in winter, brown in summer.' },
  { id: 'otter', n: 'River otter', kind: 'otter', who: ['Nkeke'], ring: [-3785.9, -925.7, -3779.4, -932.2, -3766.3, -934.7, -3756.5, -931.4, -3754.1, -922.4, -3754.1, -911, -3768.4, -909.4, -3770.4, -916.7, -3785.9, -917.6], props: ['log'], hint: 'Follow the splashing', note: 'Happiest in the water, and quick in it.' },
  { id: 'eagle', n: 'Bald eagles', kind: 'eagle', who: ['Hal', 'Luka'], fence: 'net', ring: [-3785.9, -939.6, -3773.7, -943.7, -3750, -943.7, -3754.1, -951, -3770.4, -950.2, -3785.1, -943.7], props: ['perch', 'perch'], hint: 'Look up, near the otters', note: 'Both were rescued and cannot go back to the wild.' },
  { id: 'emu', n: 'Emu', kind: 'emu', who: ['Ralph'], ring: [-3751.6, -916.7, -3735.3, -908.2, -3731.2, -903.7, -3731.2, -883.7, -3751.6, -883.7], props: ['trough', 'rock'], hint: 'You will feel this one before you see it', note: 'That drumming comes from a pouch in the throat.' },
  { id: 'lynx', n: 'Canada lynx', kind: 'lynx', who: ['Ragnar', 'Rollo'], fence: 'net', ring: [-3723.1, -898, -3708.4, -884.5, -3708.4, -877.6, -3723.1, -875.9], props: ['ledge', 'log'], hint: 'Two brothers with very big feet', note: 'Ragnar has more white on his right front paw, Rollo on his left.' },
  { id: 'cow', n: 'Cows', kind: 'cow', more: 3, fence: 'wood', ring: [-3720.6, -840, -3682.2, -840, -3680.6, -856.3, -3687.1, -862, -3720.6, -862], props: ['hayrack', 'trough'], hint: 'Up the lane behind the lynx', note: 'Will stop chewing to look at you. Then carry on.' },
  { id: 'farm', n: 'Farmyard', kind: 'goat', more: 4, also: [['pig', 2], ['alpaca', 2]], fence: 'wood', ring: [-3629.2, -833.5, -3608.8, -833.5, -3608.8, -853.1, -3629.2, -853.1], props: ['hayrack', 'trough', 'crateling'], hint: 'Goats, pigs and alpacas, all after a snack', note: 'Goats, pigs and alpacas.' },
  { id: 'okapi', n: 'Okapi', kind: 'okapi', who: ['Elombe'], fence: 'wood', ring: [-3721.4, -906.9, -3704.3, -890.6, -3694.9, -885.7, -3685.5, -893.1, -3679.8, -906.9, -3679.8, -927.3, -3721.4, -927.3], props: ['hayrack', 'log', 'rock'], hint: 'Striped socks, but not a zebra', note: 'The giraffe’s only close relative.' },
  { id: 'binturong', n: 'Binturongs', kind: 'binturong', who: ['Barry', 'Thistle'], fence: 'net', ring: [-3709.2, -933.1, -3684.7, -933.1, -3684.7, -951.8, -3709.2, -951.8], props: ['perch', 'perch', 'log'], hint: 'Something here smells of popcorn', note: 'Also called a bearcat. Smells of buttered popcorn.' },
  { id: 'panda', n: 'Red pandas', kind: 'panda', who: ['Maliha', 'Deagan-Reid'], ring: [-3639, -890.6, -3624.3, -890.6, -3624.3, -921.6, -3639, -934.7], props: ['perch', 'perch', 'log', 'bamboo', 'bamboo'], hint: 'Among the trees, with a striped tail', note: 'Stands up tall to look bigger. It does not work.' },
  { id: 'roo', n: 'Red kangaroos', kind: 'roo', more: 6, ring: [-3705.1, -960.8, -3668.4, -960.8, -3668.4, -991.8, -3705.1, -979.6], props: ['trough', 'rock', 'log'], hint: 'South of the main path, on the hop', note: 'They lean back on the tail to stand up tall.' },
  { id: 'tufted', n: 'Tufted deer', kind: 'tufted', more: 2, ring: [-3646.3, -966.5, -3631.6, -979.6, -3621, -998.4, -3625.5, -1004.1, -3663.5, -1000, -3663.5, -982.9, -3646.3, -981.2], props: ['log', 'bamboo'], hint: 'Shy, with a very small hairdo', note: 'Named for the tuft between the ears. The males have little fangs.' },
  { id: 'pallas', n: 'Pallas’s cat', kind: 'pallas', who: ['Pazi'], star: true, fence: 'net', ring: [-3606.3, -862.9, -3590.8, -862.9, -3590.8, -866.9, -3596.5, -868.2, -3606.3, -873.9], props: [['ledge', -3602.4, -867.6, .5], ['rock', -3594.4, -864.6, 0], ['rock', -3604.8, -864.3, 1]], hint: 'Round, fluffy and not pleased to see you', note: 'The longest, densest fur of any cat. Not impressed.' },
  { id: 'cavy', n: 'Patagonian cavies', kind: 'cavy', more: 4, ring: [-3587.6, -852.2, -3577.8, -852.2, -3577.8, -865.7, -3587.6, -866.5], props: ['den', 'log'], hint: 'Half rabbit, half deer, all rodent', note: 'A very large rodent with very long legs.' },
  { id: 'anteater', n: 'Giant anteater', kind: 'anteater', more: 1, ring: [-3575.3, -842.9, -3564.7, -842.9, -3564.7, -864.5, -3575.3, -865.7], props: ['log', 'log'], hint: 'All nose at one end, all tail at the other', note: 'Walks on its knuckles to keep its claws sharp.' },
  { id: 'leopard', n: 'Snow leopard', kind: 'leopard', who: ['Taza'], fence: 'net', ring: [-3584.3, -875.1, -3562.2, -873.5, -3553.3, -881.6, -3553.3, -891.8, -3567.1, -896.3, -3584.3, -896.3], props: ['ledge', 'ledge', 'rock', 'log'], hint: 'On the rocks by the Feline House', note: 'Cannot roar, but makes a friendly chuff.' },
  { id: 'lemur', n: 'Ring-tailed lemurs', kind: 'lemur', more: 4, fence: 'net', ring: [-3608, -921.2, -3590, -921.2, -3590, -929.8, -3607.1, -928.2], props: ['perch', 'log'], hint: 'Sunbathers behind the Feline House', note: 'They sit with their arms out to soak up the sun.' },
  { id: 'monkey', n: 'Spider monkeys', kind: 'monkey', who: ['Gumbelina'], more: 4, fence: 'net', ring: [-3587.6, -921.2, -3569.6, -921.2, -3568, -929, -3587.6, -929.8], props: ['perch', 'perch', 'perch'], hint: 'Four arms, or so it looks', note: 'The tail works like a fifth hand.' },
  { id: 'bongo', n: 'Eastern bongos', kind: 'bongo', who: ['Uzuri', 'Zahara', 'Maeve', 'Moose'], also: [['hornbill', 2]], fence: 'wood', ring: [-3603.1, -938.8, -3561.4, -935.5, -3529.6, -966.5, -3527.1, -973.5, -3528.8, -983.7, -3603.1, -983.7], props: ['hayrack', 'trough', 'log', 'rock', 'bamboo'], hint: 'The biggest yard, with the best stripes', note: 'Critically endangered in the wild. Shares the yard with ground hornbills.' },
  { id: 'rhino', n: 'Black rhino', kind: 'rhino', who: ['Phineus'], fence: 'steel', ring: [-3552, -909.4, -3523.1, -907.8, -3510.8, -910.6, -3502.7, -915.1, -3502.7, -959.2, -3514.9, -959.2, -3517.3, -947.8, -3541, -925.7, -3553.3, -922.4], props: ['hayrack', 'rock', 'log'], hint: 'You cannot miss this one. Neither can he', note: 'Poor eyesight, excellent ears, and quick on his feet.' },
  { id: 'vulture', n: 'King vulture', kind: 'vulture', more: 1, fence: 'net', ring: [-3479.8, -926.9, -3465.9, -933.9, -3471.6, -950.2, -3480.6, -950.2], props: ['perch', 'rock'], hint: 'Far east, dressed for a party', note: 'The most colorful head in the zoo.' },
  { id: 'penguin', n: 'Magellanic penguins', kind: 'penguin', more: 9, fence: 'glass', ring: [-3514.1, -979.6, -3496.9, -979.6, -3496.9, -989.4, -3508.4, -995.1, -3521.4, -1001.6, -3516.5, -984.5], pool: oval(-3507.6, -987, 5.6, 3.4, .5), props: ['rock', 'rock', 'den'], hint: 'They sound like donkeys', note: 'Many of them were hatched right here.' },
  { id: 'elk', n: 'Elk', kind: 'elk', who: ['Sage', 'Belle', 'Emmett'], fence: 'wood', ring: [-3484.7, -993.5, -3469.2, -976.3, -3439.8, -976.3, -3439.8, -1048.2, -3482.7, -1022.4], props: ['hayrack', 'log', 'rock'], hint: 'By the pond, at the far corner', note: 'Wild elk still roam the woods of northern Michigan.' },
  { id: 'owl', n: 'Eurasian eagle-owl', kind: 'owl', more: 1, fence: 'net', ring: [-3636.5, -1009, -3625.1, -1010.6, -3625.9, -1022.4, -3636.5, -1022.4], props: ['perch'], hint: 'Orange eyes on the path to the gardens', note: 'One of the biggest owls there is.' },
  { id: 'tortoise', n: 'Spurred tortoises', kind: 'tortoise', who: ['Norbert', 'Fluffy'], fence: 'low', ring: [-3582.7, -1037.6, -3563.5, -1037.6, -3566.3, -1044.9, -3582.7, -1053.9], props: ['den', 'rock'], hint: 'In the garden. Take your time, they will', note: 'Yes, one of them is called Fluffy.' },
  { id: 'raven', n: 'Ravens', kind: 'raven', more: 2, fence: 'net', ring: [-3594.9, -1049.8, -3585.9, -1046.5, -3585.9, -1055.5, -3594.9, -1059.6], props: ['perch', 'log'], hint: 'By the sensory garden, talking about you', note: 'They remember faces.' }
];
/* pace and run: metres a second. way: what it does when somebody walks up. come: trots over to see you, look: stops and stares, shy: backs off first, sit: does not move for anyone.
   nap: how fond of sleeping, climb: likes a perch, swim: likes the water, call: how often it has something to say while you watch (seconds) */
const KINDS = {
  fox: { pace: .9, run: 3.2, way: 'come', nap: .35, r: .6, call: 17 }, otter: { pace: 1, run: 2.8, way: 'come', nap: .12, r: .6, swim: .8, call: 12 }, eagle: { pace: .4, run: .8, way: 'look', nap: .1, r: .6, climb: .8, call: 15 },
  emu: { pace: 1, run: 5.4, way: 'come', nap: .08, r: .7, call: 10 }, lynx: { pace: .7, run: 2, way: 'look', nap: .5, r: .7, climb: .45, call: 24 }, cow: { pace: .5, run: 1.1, way: 'come', nap: .25, r: 1.5, call: 12 },
  goat: { pace: .8, run: 2.6, way: 'come', nap: .12, r: .7, call: 7 }, pig: { pace: .6, run: 1.8, way: 'come', nap: .5, r: .8, call: 9 }, alpaca: { pace: .6, run: 1.4, way: 'look', nap: .2, r: .8, call: 21 },
  okapi: { pace: .6, run: 1.4, way: 'come', nap: .1, r: 1.3, call: 26 }, binturong: { pace: .5, run: .9, way: 'look', nap: .6, r: .7, climb: .7, call: 23 }, panda: { pace: .6, run: 1.5, way: 'come', rear: true, nap: .4, r: .6, climb: .55, call: 22 },
  roo: { pace: 1.3, run: 4.4, way: 'come', rear: true, nap: .4, r: .8, call: 0 }, tufted: { pace: .7, run: 3.4, way: 'shy', nap: .15, r: .7, call: 26 }, pallas: { pace: .35, run: .6, way: 'sit', nap: .25, r: .7, climb: .5, call: 19 },
  cavy: { pace: .9, run: 3.6, way: 'shy', nap: .3, r: .6, call: 0 }, anteater: { pace: .6, run: 1, way: 'look', nap: .35, r: 1.1, call: 0 }, leopard: { pace: .8, run: 2.2, way: 'come', nap: .5, r: .9, climb: .5, call: 20 },
  lemur: { pace: .9, run: 2.8, way: 'come', rear: true, nap: .2, r: .5, climb: .35, call: 15 }, monkey: { pace: 1, run: 2.6, way: 'come', nap: .1, r: .6, climb: .7, call: 11 }, bongo: { pace: .6, run: 1.5, way: 'come', nap: .2, r: 1.3, call: 30 },
  hornbill: { pace: .7, run: 1.6, way: 'come', nap: .02, r: .6, call: 16 }, rhino: { pace: .7, run: 3, way: 'come', nap: .25, r: 1.7, call: 14 }, vulture: { pace: .4, run: .8, way: 'look', nap: .1, r: .6, climb: .7, call: 0 },
  penguin: { pace: .5, run: 1.1, way: 'come', nap: .08, r: .45, swim: .4, call: 9 }, elk: { pace: .7, run: 1.8, way: 'look', nap: .2, r: 1.3, call: 20 }, owl: { pace: .2, run: .4, way: 'sit', nap: .3, r: .5, climb: .9, call: 13 },
  tortoise: { pace: .12, run: .2, way: 'come', nap: .3, r: .8, call: 0 }, raven: { pace: .6, run: 1.2, way: 'come', nap: .02, r: .4, climb: .6, call: 8 }
};
const PROPS = { den: { r: 1.3 }, rock: { r: .8 }, ledge: { r: 1.25, up: .95 }, log: { r: 1 }, perch: { r: .55, up: 1.5 }, trough: { r: .9 }, hayrack: { r: 1 }, crateling: { r: 1, up: .8 }, bamboo: { r: .8 } };
// what people call over when they see one, and what the star of the show thinks about it
const MUTTER = { see: ['Not impressed', 'Seen better', 'Oh. It’s you', 'Hmph'], rush: ['Do not run at me', 'Rude'], wave: ['No', 'Turns away, slowly', 'Will not be waving back'] };
const LANE = [-3694.9, -881.4, -3696.6, -865];       // the lane to the cows, which the map does not have
/* the winter lights: hoops of light over the main path, and big shapes made of lights on the lawns */
const LIGHTS = { arch: { x0: -3766, y0: -955.4, x1: -3714, y1: -956.2, n: 12 }, shapes: [['giraffe', -3742, -962.5, 0], ['elephant', -3752, -961.5, 0], ['flamingo', -3733, -962, 0], ['flamingo', -3729.5, -963, 1], ['seal', -3762, -961, 0], ['butterfly', -3718.5, -961.5, 0], ['star', -3826, -948, 0], ['giraffe', -3592, -935.2, 1], ['turtle', -3530, -902.6, 0], ['butterfly', -3655, -888.6, 0], ['seal', -3541, -1022, 0], ['elephant', -3600, -878.5, 1]] };
const inside = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
function rim(r, x, y) {                               // the nearest point of a ring: [x, y, distance]
  let b = [0, 0, 1e9]; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, dx = r[j] - r[i], dy = r[j + 1] - r[i + 1], t = Math.max(0, Math.min(1, ((x - r[i]) * dx + (y - r[i + 1]) * dy) / (dx * dx + dy * dy || 1))), p = r[i] + dx * t, q = r[i + 1] + dy * t, d = Math.hypot(x - p, y - q); if (d < b[2]) b = [p, q, d]; } return b;
}
const mid = r => { let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; } return [x / r.length * 2, y / r.length * 2]; };
const turnTo = (a, b, k) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + Math.max(-k, Math.min(k, d)); }, bend = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/* Where people stand to look in: the piece of fence closest to a footpath. Gives the point on the fence and the way out */
function front(ring, paths) {
  let best = null; for (const P of paths) for (let i = 0; i + 3 < P.length; i += 2) { const L = Math.hypot(P[i + 2] - P[i], P[i + 3] - P[i + 1]), n = Math.max(1, Math.ceil(L / 1.5)); for (let k = 0; k <= n; k++) { const x = P[i] + (P[i + 2] - P[i]) * k / n, y = P[i + 1] + (P[i + 3] - P[i + 1]) * k / n, q = rim(ring, x, y), edge = Math.min(...Array.from({ length: ring.length / 2 }, (_, m) => Math.hypot(ring[m * 2] - q[0], ring[m * 2 + 1] - q[1]))), s = q[2] + (edge < 1.2 ? 1.5 : 0); if (!best || s < best.s - .01) best = { s, x: q[0], y: q[1], d: q[2], nx: (x - q[0]) / (q[2] || 1), ny: (y - q[1]) / (q[2] || 1) }; } }
  return best;
}
/* solid(x, y, r): true where a tree or a building is in the way */
function Zoo(rand, solid) {
  rand = rand || Math.random; solid = solid || (() => false); const list = [], yards = []; let T = 0;
  const pick = l => l[Math.floor(rand() * l.length)];
  for (const Y of YARDS) {
    const r = Y.ring, xs = r.filter((v, i) => !(i % 2)), ys = r.filter((v, i) => i % 2), bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], [cx, cy] = mid(r), H = { ...Y, bb, x: cx, y: cy, rad: Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2, props: [], beasts: [], near: 0, hush: 0, seenFor: 0 };
    const fits = (x, y, m) => inside(r, x, y) && rim(r, x, y)[2] > m && !solid(x, y, m * .8) && !(H.pool && (inside(H.pool, x, y) || rim(H.pool, x, y)[2] < m)) && !(Y.id === 'otter' && solid(x, y, -1)) && H.props.every(p => Math.hypot(p.x - x, p.y - y) > p.r + m + .5);
    for (const q of Y.props) { const t = typeof q === 'string' ? q : q[0], R = PROPS[t].r; if (typeof q !== 'string') { H.props.push({ t, x: q[1], y: q[2], h: q[3], r: R, up: PROPS[t].up || 0, q: rand() }); continue; }
      for (let k = 0; k < 90; k++) { const x = bb[0] + rand() * (bb[2] - bb[0]), y = bb[1] + rand() * (bb[3] - bb[1]); if (fits(x, y, R + .9 - Math.min(.5, k * .008))) { H.props.push({ t, x, y, h: rand() * 6.28, r: R, up: PROPS[t].up || 0, q: rand() }); break; } } }
    yards.push(H); const herd = [...(Y.who || []).map(n => [Y.kind, n]), ...Array.from({ length: Y.more || 0 }, () => [Y.kind, '']), ...(Y.also || []).flatMap(([k, n]) => Array.from({ length: n }, () => [k, '']))];
    herd.forEach(([kind, name], i) => { const K = KINDS[kind], b = { kind, K, name, H, i, x: cx, y: cy, z: 0, h: rand() * 6.28, v: 0, gait: rand() * 6, state: 'stand', t: 0, wait: rand() * 5, to: null, head: 0, nap: 0, rear: 0, puff: 0, wet: 0, on: null, size: 1, q: rand(), hop: 0, saidAt: -99 };
      if (['elk', 'bongo', 'cow', 'roo', 'penguin', 'goat'].includes(kind)) b.size = kind === 'bongo' && i === 2 || kind === 'roo' && i > 3 || kind === 'goat' && i > 2 ? .72 : .92 + rand() * .16;
      const s = spotFor(b, 60); if (s) { b.x = s[0]; b.y = s[1]; } H.beasts.push(b); list.push(b); });
  }
  function open(b, x, y) { const H = b.H; if (!inside(H.ring, x, y) || rim(H.ring, x, y)[2] < b.K.r + .25) return false; if (solid(x, y, b.K.r * .8)) return false; if (H.pool && !b.K.swim && inside(H.pool, x, y)) return false; return H.props.every(p => Math.hypot(p.x - x, p.y - y) > p.r * .85 + b.K.r * .55); }
  function way(b, x, y, free) { const d = Math.hypot(x - b.x, y - b.y), n = Math.ceil(d / .5); for (let i = 1; i <= n; i++) { const p = b.x + (x - b.x) * i / n, q = b.y + (y - b.y) * i / n; if (i * .5 < free) continue; if (!open(b, p, q)) return false; } return true; }
  function spotFor(b, tries, far) { const B = b.H.bb; for (let k = 0; k < tries; k++) { const x = B[0] + rand() * (B[2] - B[0]), y = B[1] + rand() * (B[3] - B[1]); if (far && Math.hypot(x - b.x, y - b.y) > far) continue; if (open(b, x, y)) return [x, y]; } return null; }
  const wet = (b, x, y) => b.H.id === 'otter' ? solid(x, y, -1) : !!b.H.pool && inside(b.H.pool, x, y);
  function go(b, x, y, fast, then) { b.to = [x, y, fast, then]; b.state = 'walk'; b.t = 0; b.on = null; }
  function rest(b, secs) { b.state = 'stand'; b.to = null; b.t = 0; b.wait = secs; }
  function wander(b, night) {                          // what to do next, left to itself
    const K = b.K; if (rand() < K.nap * (night ? 1.7 : .7)) { b.state = 'nap'; b.t = 0; b.wait = 14 + rand() * 40; b.to = null; return; }
    if (K.climb && rand() < K.climb && !b.on) { const l = b.H.props.filter(p => p.up && !b.H.beasts.some(o => o !== b && (o.on === p || o.to && o.to[3] === p))); if (l.length) { const p = pick(l), d = Math.hypot(p.x - b.x, p.y - b.y) || 1, x = p.x - (p.x - b.x) / d * (p.r + K.r * .6 + .12), y = p.y - (p.y - b.y) / d * (p.r + K.r * .6 + .12); if (way(b, x, y, .6)) { go(b, x, y, false, p); return; } } }
    for (let k = 0; k < 10; k++) { const s = spotFor(b, 6, K.swim && rand() < K.swim ? 14 : 12); if (!s) continue; if (K.swim && k < 6 && wet(b, ...s) !== rand() < K.swim) continue; if (way(b, ...s, .8)) { go(b, ...s); return; } } rest(b, 2 + rand() * 5);
  }
  function near(b, you) {                              // the place by the fence closest to somebody, and a little to one side so that they do not all want the same one
    const q = rim(b.H.ring, you.x, you.y), dx = q[0] - you.x, dy = q[1] - you.y, d = Math.hypot(dx, dy) || 1, m = b.K.r + .5, n = b.H.beasts.length, side = n > 1 ? (b.i - (n - 1) / 2) * Math.min(1.9, b.K.r * 2) : 0;
    for (const e of [0, .6, 1.4, 2.6, 4]) for (const s of [side, side * .6, -side, 0]) { const x = q[0] + dx / d * (m + e) - dy / d * s, y = q[1] + dy / d * (m + e) + dx / d * s; if (open(b, x, y)) return [x, y]; } return null;
  }
  /* env: you {x, y, v, foot, hi: waving}, night, say(beast, what), mutter(beast, text) */
  function step(dt, env) {
    T += dt; const you = env.you, N = env.night > .5;
    for (const H of yards) {
      const far = Math.hypot(you.x - H.x, you.y - H.y) - H.rad; if (far > 90) { H.near = 0; continue; }
      const d = you.foot ? inside(H.ring, you.x, you.y) ? 0 : rim(H.ring, you.x, you.y)[2] : 99, was = H.near > 0; H.near = d < 7.5 ? H.near + dt : 0; H.d = d; const arrive = !was && H.near > 0;
      for (const b of H.beasts) { const K = b.K, dy = Math.hypot(you.x - b.x, you.y - b.y); b.t += dt;
        if (H.near && dy < 32) {
          if (arrive || b.greet === -1 && b.t > .2 && b.state === 'nap') { b.greet = T + .3 + rand() * 1.4; if (b.state === 'nap' && rand() < .25 && !H.star && H.beasts.length > 1) b.greet = 0; }
          if (b.greet && T > b.greet && b.greet > 0) { b.greet = -1; greet(b, you); }
          if (b.greet === -1 && K.way === 'come' && b.state === 'watch' && dy > 5 && b.t > 2) { const s = near(b, you); if (s && Math.hypot(s[0] - b.x, s[1] - b.y) > 2.2 && way(b, ...s, .6)) { go(b, ...s, true, 'watch'); } else b.t = 0; }      // you walked along the fence, so it does too
        } else if (b.greet) { b.greet = 0; if (b.state === 'watch') rest(b, 1 + rand() * 3); }
        if (b.kind === 'pallas') cat(b, you, env, dt);
        if (b.state === 'walk') travel(b, dt, N); else { b.v += (0 - b.v) * Math.min(1, dt * 8); if (b.state === 'stand' && b.t > b.wait) { b.on && rand() < .55 ? rest(b, 5 + rand() * 9) : wander(b, N); } else if (b.state === 'nap' && b.t > b.wait) rest(b, 1 + rand() * 3); else if (b.state === 'watch' && b.t > (K.way === 'come' ? 26 : 9 + b.q * 6)) { rest(b, 2); } }
        const face = b.state === 'watch' || b.kind === 'pallas' && H.near && b.snub < T, want = Math.atan2(you.y - b.y, you.x - b.x);
        if (face && K.way !== 'sit') b.h = turnTo(b.h, want, dt * 2.4); const look = face || H.near && dy < 14 && b.state === 'stand' ? Math.max(-1.25, Math.min(1.25, bend(b.h, want))) : 0; b.head += (look - b.head) * Math.min(1, dt * (b.kind === 'pallas' ? 2.2 : 4));
        const ease = (k, v, s) => { b[k] += (v - b[k]) * Math.min(1, dt * s); }; ease('nap', b.state === 'nap' ? 1 : 0, 2.5); ease('rear', b.state === 'watch' && K.rear ? 1 : 0, 3.5); ease('puff', b.boom > T ? 1 : 0, 5); ease('z', b.on ? b.on.up : 0, 5); const w = wet(b, b.x, b.y); ease('wet', w ? 1 : 0, 6);
        if (K.call && H.near && b.state !== 'nap' && T > H.hush && T - b.saidAt > K.call * (.7 + b.q * .6) && (H.beasts.length < 2 || rand() < dt * 1.5) && (b.kind !== 'emu' || b.state === 'watch' && (dy < 9 || H.near > 5))) speak(b, env);
      }
      if (H.beasts.length > 1) for (const b of H.beasts) for (const o of H.beasts) if (o.i > b.i && !b.on && !o.on) { const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy) || .01, m = (b.K.r + o.K.r) * .8; if (d < m) { const k = Math.min(dt * 1.5, (m - d) / 2); for (const [q, s] of [[b, -1], [o, 1]]) { const x = q.x + dx / d * k * s, y = q.y + dy / d * k * s; if (open(q, x, y)) { q.x = x; q.y = y; } } } }
    }
  }
  function speak(b, env) { b.saidAt = T; b.H.hush = T + 1.6; b.boom = T + (b.kind === 'emu' ? 3 : 1); env.say(b, b.kind); }
  function greet(b, you) {
    const K = b.K; if (K.way === 'sit') return; if (K.way === 'come' && !b.on || K.way === 'come' && rand() < .85) { const s = near(b, you); if (s && way(b, ...s, .8)) { go(b, ...s, true, 'watch'); return; } }
    if (K.way === 'shy') { const d = Math.hypot(b.x - you.x, b.y - you.y) || 1; for (let k = 0; k < 14; k++) { const s = spotFor(b, 5); if (s && Math.hypot(s[0] - you.x, s[1] - you.y) > d + 2 && way(b, ...s, .8)) { go(b, ...s, true, 'watch'); return; } } } b.state = 'watch'; b.to = null; b.t = 0;
  }
  function cat(b, you, env, dt) {                  // the star: keeps an eye on you, and an opinion
    b.snub = b.snub || 0; b.sayT = b.sayT || 0; const H = b.H, tell = (l, k) => { if (T < b.sayT) return; b.sayT = T + (k || 9); env.mutter(b, pick(l)); }; if (!H.near) { return; }
    if (b.state === 'nap' || b.state === 'walk' && !b.on && H.near > .1 && H.near < 1) { if (b.state === 'nap' && H.near > .8) rest(b, 30); else if (b.state === 'walk') rest(b, 30); } if (b.state === 'stand' && b.wait < 20) b.wait = b.t + 30;
    if (you.v > 5 && Math.hypot(you.x - b.x, you.y - b.y) < 11) { b.boom = T + 2.5; tell(MUTTER.rush, 6); } else if (you.hi && b.snub < T) { b.snub = T + 7; b.turn = Math.atan2(b.y - you.y, b.x - you.x); b.sayT = 0; tell(MUTTER.wave, 6); } else if (H.near > 1.6) tell(MUTTER.see, 16);
    b.h = turnTo(b.h, b.snub > T ? b.turn : H.near > 3 && Math.abs(b.head) > 1.1 ? Math.atan2(you.y - b.y, you.x - b.x) : b.h, dt * 1.7);
  }
  function travel(b, dt) {
    const K = b.K, [tx, ty, fast, then] = b.to, dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy), w = b.wet > .5, top = (fast ? K.run : K.pace) * (w ? 1.9 : 1);
    if (d < .3 || b.t > 40) { if (then === 'watch') { b.state = 'watch'; b.to = null; b.t = 0; b.saidAt = Math.min(b.saidAt, T - K.call + .4 + b.q); return; } if (then && then.up) { b.on = then; b.x = then.x; b.y = then.y; rest(b, 10 + rand() * 25); return; } rest(b, w ? .2 + rand() : 2 + rand() * 8); return; }
    const want = Math.atan2(dy, dx), off = Math.abs(bend(b.h, want)); b.h = turnTo(b.h, want, dt * (w ? 4 : 3.2)); b.v += (Math.min(top, .25 + d * 1.6) * (off > 1 ? .25 : 1) - b.v) * Math.min(1, dt * 3);
    const s = b.kind === 'roo' ? b.v * (.35 + 1.3 * Math.max(0, Math.sin(b.gait))) : b.v; b.x += dx / d * s * dt; b.y += dy / d * s * dt; b.gait += dt * (b.kind === 'roo' ? 5 + b.v : 2 + b.v * 3.4 / Math.sqrt(K.r)); b.hop = b.kind === 'roo' ? Math.max(0, Math.sin(b.gait)) * Math.min(.7, b.v * .22) : 0;
  }
  return { list, yards, step, greet, wet, open };
}
/* who a visitor standing at x, y can tick off: close to the fence, with somebody to look at */
const spot = (Z, x, y) => Z.yards.filter(H => H.near && H.d < 7.5 && H.beasts.some(b => b.kind === H.kind && Math.hypot(b.x - x, b.y - y) < 36));
const who = H => !H.who ? '' : H.who.length < 2 ? H.who[0] : H.who.slice(0, -1).join(', ') + ' and ' + H.who[H.who.length - 1];
const AREA = [-3830, -1066, -3430, -826], within = (x, y, m) => x > AREA[0] - m && x < AREA[2] + m && y > AREA[1] - m && y < AREA[3] + m;
Object.assign(Zoo, { YARDS, KINDS, PROPS, LANE, LIGHTS, AREA, within, inside, rim, front, spot, who }); root.Zoo = Zoo; if (typeof module !== 'undefined') module.exports = Zoo;
})(typeof window !== 'undefined' ? window : globalThis);
