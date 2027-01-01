'use strict';
// Pixel-art pictures for the signs outside shops, restaurants and other businesses. All of them are made up for this game: no real logos.
// Each letter is a colour from INK. The frame around a picture is the first colour in its entry.
window.Signs = (() => {
const INK = { w: '#ffffff', r: '#f04a4a', o: '#ff9838', y: '#ffd84a', g: '#4cc46a', d: '#2c7a4a', b: '#4a90f0', c: '#7adcf4', p: '#ff8ac0', v: '#a070e8', n: '#9a5c34', t: '#e8b878', k: '#20223a', s: '#b4bcd0', e: '#6a7290' };
const ART = {
  fork: ['o', '.w.w..ww..', '.w.w..www.', 'wwwww.www.', 'wwwww.www.', '.www..ww..', '..w...w...', '..w...w...', '..w...w...', '..w...w...', '..w...w...'],
  burger: ['r', '..........', '..tttttt..', '.ttwttwtt.', 'tttttttttt', 'gggggggggg', 'nnnnnnnnnn', 'yyyyyyyyyy', 'rrrrrrrrrr', 'tttttttttt', '.tttttttt.'],
  pizza: ['r', 'nnnnnnnnnn', 'tttttttttt', '.yyyyyyyy.', '.yrryyyyy.', '..rryyry..', '..yyyyyy..', '...yrry...', '...yrry...', '....yy....', '....yy....'],
  taco: ['y', '..........', '...gggg...', '..grggrg..', '.ggnnnngg.', '.yyyyyyyy.', 'yyytyyytyy', 'yyyyyyyyyy', 'ytyyytyyyy', 'yyyyyyyyyy', '..........'],
  cup: ['d', '...w..w...', '..w..w....', '...w..w...', '..........', 'wwwwwww...', 'nnnnnnwww.', 'wwwwwww.w.', 'wwwwwwwww.', '.wwwww....', 'sssssssss.'],
  donut: ['p', '..........', '...pppp...', '.pppwpppp.', '.pypppbpp.', 'pppp..pppp', 'ppwp..ppyp', '.ppppppwp.', '.tppbpppt.', '..tttttt..', '..........'],
  cone: ['p', '...pppp...', '..pppppp..', '..pwpppp..', '.wwwwwwww.', '.wwwwwwww.', '..tttttt..', '..tntntt..', '...tttt...', '...tntt...', '....tt....'],
  fish: ['b', '..........', '...ooo....', '..ooooo..o', '.owoooooOo', 'okooooooo.', 'ooooooooo.', '.oowooo.oo', '..ooooo..o', '...oo.....', '..........'],
  drum: ['o', '.....nnn..', '....nnnnn.', '...nntnnnn', '...ntnnnnn', '...nnnnnn.', '...nnnnn..', '..wwnn....', 'ww.ww.....', 'wwww......', '.ww.......'],
  bowl: ['r', '.....t..t.', '....t..t..', '...t..t...', '..y.yy.y..', '.yyyyyyyy.', 'rrrrrrrrrr', 'rwrwrwrwrr', '.rrrrrrrr.', '..rrrrrr..', '...wwww...'],
  sub: ['g', '..........', '..........', '.tttttttt.', 'tttttttttt', 'gwgggwgggw', 'rrrrrrrrrr', 'yyyyyyyyyy', 'tttttttttt', '.tttttttt.', '..........'],
  mug: ['y', '.wwwwww...', 'wwwwwwww..', 'wyywyyw...', '.yyyyyywww', '.ywyywy..w', '.ywyywy..w', '.ywyywy..w', '.yyyyyywww', '.yyyyyy...', '.ssssss...'],
  dollar: ['g', '....gg....', '..gggggg..', '.gg.gg.gg.', '.gg.gg....', '..ggggg...', '...ggggg..', '....gg.gg.', '.gg.gg.gg.', '..gggggg..', '....gg....'],
  pump: ['r', 'rrrrrr....', 'rkkkkr.w..', 'rkcckr..w.', 'rkkkkr..ww', 'rrrrrr...w', 'rrwwrrww.w', 'rrwwrr.w.w', 'rrrrrr.www', 'rrrrrr....', 'ssssssss..'],
  cross: ['r', '...rrrr...', '...rrrr...', '...rrrr...', 'rrrrrrrrrr', 'rrrrrrrrrr', 'rrrrrrrrrr', 'rrrrrrrrrr', '...rrrr...', '...rrrr...', '...rrrr...'],
  tooth: ['c', '..........', '.www..www.', 'wwwwwwwwww', 'wwwwwwwwww', 'wwwwwwwwww', '.wwwwwwww.', '.wwwwwwww.', '.www..www.', '..ww..ww..', '..w....w..'],
  pill: ['g', '..........', '.....rrr..', '....rrrrr.', '...rrrrrrr', '..wwrrrrrr', '.wwwwrrrr.', 'wwwwwwrr..', 'wwwwwww...', '.wwwww....', '..www.....'],
  paw: ['v', '..........', '..ww..ww..', '..ww..ww..', 'ww..ww..ww', 'ww.wwww.ww', '..wwwwww..', '.wwwwwwww.', '.wwwwwwww.', '..ww..ww..', '..........'],
  cart: ['g', '..........', 'ww........', '.wggggggg.', '.wgwgwgwg.', '.wggggggg.', '..wgwgwg..', '..wwwwwww.', '..w.......', '..wwwwwww.', '...kk..kk.'],
  bag: ['v', '...wwww...', '..w....w..', '..w....w..', '.vvvvvvvv.', '.vvvvvvvv.', '.vvvyyvvv.', '.vvyyyyvv.', '.vvvyyvvv.', '.vvvvvvvv.', '.vvvvvvvv.'],
  bottle: ['d', '....nn....', '....gg....', '....gg....', '...gggg...', '..gggggg..', '..wwwwww..', '..wrrrrw..', '..wwwwww..', '..gggggg..', '..gggggg..'],
  car: ['b', '..........', '...bbbb...', '..bccbcb..', '.bbccbccb.', 'bbbbbbbbbb', 'ybbbbbbbbr', 'bbbbbbbbbb', '.kkb..bkk.', '.kk....kk.', '..........'],
  wrench: ['o', '..ss...s..', '.ss...ss..', '.ss..sss..', '.ssssssss.', '..sssssss.', '.....sss..', '....sss...', '...sss....', '..sss.....', '..ss......'],
  scissors: ['p', 's........s', 'ss......ss', '.ss....ss.', '..ss..ss..', '...ssss...', '....ss....', '.rrr..rrr.', '.r.r..r.r.', '.r.r..r.r.', '.rrr..rrr.'],
  gem: ['c', '..........', '..cccccc..', '.cwccccbc.', 'cwccccccbc', 'cccccccccc', '.cwccccbc.', '..cwccbc..', '...cccc...', '....cc....', '..........'],
  glasses: ['b', '..........', '..........', 'w........w', 'w........w', 'wwww..wwww', 'wccw..wccw', 'wccwwwwccw', 'wccw..wccw', 'wwww..wwww', '..........'],
  shirt: ['b', '..........', '.bbb..bbb.', 'bbbbbbbbbb', 'bbbbwwbbbb', 'bb.bbbb.bb', '...bbbb...', '..bbbbbb..', '..bbbbbb..', '..bbbbbb..', '..bbbbbb..'],
  book: ['o', '..........', 'www....www', 'wwwww.wwww', 'weeww.weew', 'wwwwwwwwww', 'weeww.weew', 'wwwww.wwww', 'weewwwweew', 'oowwwwwwoo', '..oooooo..'],
  bike: ['g', '..........', '......ww..', '..ww...w..', '...wwwww..', '.ss.w.wss.', 's..sww.w.s', 's.ws..sw.s', 's..s..s..s', '.ss....ss.', '..........'],
  flower: ['g', '....pp....', '..pp..pp..', '.ppp..ppp.', '...pyyp...', '.ppp..ppp.', '..pp..pp..', '....pp....', '..g.gg....', '..gggg.gg.', '....gggg..'],
  hammer: ['o', '.ssssss...', 'sssssssss.', 'sssssssss.', '.ssss..ss.', '...nn.....', '...nn.....', '...nn.....', '...nn.....', '...nn.....', '...nn.....'],
  palette: ['v', '..tttttt..', '.trrttggt.', 'ttrrttggtt', 'tttttttttt', 'tyyttttbbt', 'tyyttttbbt', 'tttt..tttt', '.ttt..ttt.', '..tttttt..', '..........'],
  note: ['v', '...wwwwwww', '...wwwwwww', '...w.....w', '...w.....w', '...w.....w', '...w.....w', '.www...www', 'wwww..wwww', 'wwww..wwww', '.ww....ww.'],
  phone: ['c', '..ssssss..', '..skkkks..', '..sccccs..', '..scwccs..', '..sccccs..', '..sccgcs..', '..sgggcs..', '..sccccs..', '..ssssss..', '..ssksss..'],
  weight: ['r', '..........', '.ss....ss.', '.ss....ss.', 'sss....sss', 'ssssssssss', 'ssssssssss', 'sss....sss', '.ss....ss.', '.ss....ss.', '..........'],
  flame: ['r', '....r.....', '...rr..r..', '..rrr.rr..', '..rrrrrrr.', '.rroorrrr.', '.roooorrr.', '.royyoorr.', '.royyyoor.', '..oyyyoo..', '...oyyo...'],
  badge: ['b', '....yy....', '.yyyyyyyy.', '.yyyyyyyy.', '.yybyybyy.', '.yybbbbyy.', '..yybbyy..', '..ybbbby..', '..yyyyyy..', '...yyyy...', '....yy....'],
  mask: ['y', '..........', '.yyyyyyyy.', 'yyyyyyyyyy', 'ykkyyyykky', 'yyyyyyyyyy', 'yyyyyyyyyy', 'ykyyyyyyky', '.ykkkkkky.', '..yyyyyy..', '...yyyy...'],
  film: ['y', '.rw.rw.rw.', 'rw.rw.rw.r', 'kkkkkkkkkk', 'wwwwwwwwww', 'wwwkwwwwww', 'wwwkkkwwww', 'wwwkkkkwww', 'wwwkkkwwww', 'wwwkwwwwww', 'wwwwwwwwww'],
  star: ['v', '....yy....', '....yy....', '...yyyy...', 'yyyyyyyyyy', '.yyyyyyyy.', '..yyyyyy..', '..yyyyyy..', '.yyyyyyyy.', '.yyy..yyy.', 'yy......yy'],
  mail: ['b', '..........', 'wwwwwwwwww', 'wewwwwwwew', 'wwewwwweww', 'wwwewwewww', 'wwwweewwww', 'wwwwwwwwww', 'wwwwwwwrww', 'wwwwwwwwww', '..........'],
  drop: ['c', '....c.....', '....cc....', '...ccc..w.', '...cccc...', '..cccccc..', '.ccwccccc.', '.cwcccccc.', '.cccccccc.', '..cccccc..', '...cccc...'],
  bed: ['b', '..........', '..y....yy.', '.y....y.y.', 'n.y.......', 'n.........', 'nwwbbbbbb.', 'nwwbbbbbbn', 'nbbbbbbbbn', 'nnnnnnnnnn', 'n........n']
};
const NAMES = Object.keys(ART), SIZE = 16;
function sheet() {                                    // every sign side by side, 16 pixels each: an outline, a coloured frame and a dark board
  const c = document.createElement('canvas'); c.width = SIZE * NAMES.length; c.height = SIZE; const g = c.getContext('2d');
  NAMES.forEach((n, k) => { const [f, ...rows] = ART[n], x = k * SIZE, r = (col, a, b, w, h) => { g.fillStyle = col; g.fillRect(x + a, b, w, h); }; r('#0c0d1a', 1, 0, 14, 16); r('#0c0d1a', 0, 1, 16, 14); r(INK[f], 1, 1, 14, 14); r('#1c1e38', 2, 2, 12, 12); rows.forEach((row, j) => [...row].forEach((q, i) => { if (q !== '.') r(q === 'k' ? '#3a3e5c' : INK[q.toLowerCase()], 3 + i, 3 + j, 1, 1); })); });
  return c;
}
return { ART, INK, NAMES, SIZE, sheet, id: n => NAMES.indexOf(n) };
})();
