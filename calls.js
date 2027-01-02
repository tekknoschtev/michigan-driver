/* Animal voices, made from oscillators and noise like every other sound in the game.
   Calls(ctx, panned, noise) returns say(kind, level, pan, t). panned(pan) gives somewhere to connect to, noise is a buffer of soft noise. */
window.Calls = (ctx, panned, noise) => {
'use strict';
const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
const shape = (p, l, t) => { p.setValueAtTime(l[0][1], t + l[0][0]); for (let i = 1; i < l.length; i++) p.linearRampToValueAtTime(l[i][1], t + l[i][0]); };
/* one voiced note. f: pitch over time [[seconds, hertz], ...], a: loudness over time, mouth: [[hertz, width, amount], ...], rasp: [rate, depth] roughness, vib: [rate, hertz], air: how breathy */
function voice(to, t, { type = 'sawtooth', f, a, mouth, rasp, vib, air = 0, low = 4000 }) {
  const end = a[a.length - 1][0], env = G(0, to), cut = F('lowpass', low, .5, env), o = ctx.createOscillator(); shape(env.gain, a, t); o.type = type; shape(o.frequency, f, t);
  let into = cut; if (rasp) { into = G(1 - rasp[1] / 2, cut); const l = ctx.createOscillator(), d = G(rasp[1] / 2, into.gain); l.frequency.value = rasp[0]; l.connect(d); l.start(t); l.stop(t + end + .05); } if (vib) { const l = ctx.createOscillator(), d = G(vib[1], o.frequency); l.frequency.value = vib[0]; l.connect(d); l.start(t); l.stop(t + end + .05); }
  const src = [o]; if (air) { const n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; src.push(n); } for (const s of src) { const v = G(s === o ? 1 : air, into); if (mouth) for (const [q, w, k] of mouth) s.connect(F('bandpass', q, w, G(k, v))); else s.connect(v); }
  for (const s of src) { s.start(t, ...(s === o ? [] : [Math.random() * 3])); s.stop(t + end + .05); }
}
const puff = (to, t, f, q, v, len, type) => { const g = G(0, to), n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; n.connect(F(type || 'bandpass', f, q, g)); shape(g.gain, [[0, 0], [len * .15, v], [len, 0]], t); n.start(t, Math.random() * 3); n.stop(t + len + .03); };
const r = (a, b) => a + Math.random() * (b - a), CALLS = {
  emu(o, t, l) {                                       // the throat pouch: a run of deep drum beats you feel more than hear, then a grunt
    const n = 7 + Math.floor(r(0, 3)), body = F('peaking', 92, 1.4, o); body.gain.value = 7; for (let i = 0; i < n; i++) { const s = t + i * .235 + r(-.012, .012), v = l * (1.5 + Math.min(i, 3) * .3) * (i > n - 3 ? .75 : 1), g = G(0, body), b = ctx.createOscillator(); b.type = 'sawtooth'; shape(b.frequency, [[0, 96], [.05, 74], [.2, 58]], s);      // a sawtooth, so that small speakers have something to play too
      shape(g.gain, [[0, 0], [.018, v], [.07, v * .6], [.21, 0]], s); b.connect(F('lowpass', 360, 1, g)); b.start(s); b.stop(s + .23); puff(body, s, 170, 2, v * .9, .07); }
    voice(o, t + n * .235 + .12, { f: [[0, 62], [.12, 71], [.55, 49]], a: [[0, 0], [.06, l * 1.5], [.3, l * 1.2], [.6, 0]], rasp: [23, .8], mouth: [[130, 2, 1.6], [290, 3, 1], [620, 4, .35]], air: .5, low: 900 }); },
  cow(o, t, l) { const k = r(.88, 1.1); voice(o, t, { f: [[0, 105 * k], [.25, 138 * k], [1, 130 * k], [1.5, 92 * k]], a: [[0, 0], [.18, l * .9], [.9, l], [1.5, 0]], mouth: [[260, 4, 1.4], [620, 5, .9], [1500, 6, .25]], vib: [5, 2], air: .15, low: 1800 }); },
  goat(o, t, l) { const k = r(.9, 1.25); voice(o, t, { f: [[0, 330 * k], [.1, 390 * k], [.7, 340 * k]], a: [[0, 0], [.04, l * .7], [.5, l * .6], [.72, 0]], rasp: [13, .75], vib: [13, 16], mouth: [[700, 4, 1], [1300, 5, .8], [2500, 6, .4]], air: .2 }); },
  pig(o, t, l) { for (let i = 0; i < 3; i++) { const s = t + i * r(.19, .27); voice(o, s, { f: [[0, 105], [.07, 150], [.16, 88]], a: [[0, 0], [.02, l], [.16, 0]], rasp: [38, .8], mouth: [[380, 3, 1], [1050, 4, .8]], air: 1.4, low: 2200 }); } },
  alpaca(o, t, l) { voice(o, t, { type: 'triangle', f: [[0, 300], [.3, 350], [1, 265]], a: [[0, 0], [.1, l * .5], [.7, l * .45], [1.05, 0]], vib: [6, 7] }); },
  okapi(o, t, l) { puff(o, t, 420, 1.4, l * 1.1, .16); puff(o, t + .3, 360, 1.4, l * .8, .2); },
  bongo(o, t, l) { voice(o, t, { f: [[0, 120], [.18, 92]], a: [[0, 0], [.02, l], [.24, 0]], rasp: [30, .7], mouth: [[300, 3, 1], [700, 4, .5]], air: 1, low: 1300 }); },
  rhino(o, t, l) { puff(o, t, 260, .7, l * 2, .42, 'lowpass'); puff(o, t + .1, 900, 1, l * .8, .3); if (Math.random() < .5) voice(o, t + .65, { type: 'triangle', f: [[0, 420], [.15, 560], [.4, 380]], a: [[0, 0], [.05, l * .35], [.42, 0]], vib: [8, 14] }); else puff(o, t + .62, 240, .7, l * 1.6, .5, 'lowpass'); },
  fox(o, t, l) { for (let i = 0; i < 3; i++) voice(o, t + i * .2, { f: [[0, 620], [.03, 840], [.11, 460]], a: [[0, 0], [.012, l * .7], [.12, 0]], rasp: [60, .4], mouth: [[900, 2, 1], [1900, 3, .6]], air: .5 }); },
  otter(o, t, l) { for (let i = 0; i < 4; i++) voice(o, t + i * r(.11, .17), { type: 'triangle', f: [[0, 1500], [.04, 2300], [.09, 1700]], a: [[0, 0], [.01, l * .35], [.1, 0]] }); },
  panda(o, t, l) { for (let i = 0; i < 5; i++) voice(o, t + i * .1, { type: 'triangle', f: [[0, 900], [.03, 1250], [.07, 980]], a: [[0, 0], [.01, l * .32], [.075, 0]] }); },
  lynx(o, t, l) { voice(o, t, { f: [[0, 260], [.25, 430], [.9, 240]], a: [[0, 0], [.1, l * .5], [.6, l * .5], [.95, 0]], rasp: [31, .5], mouth: [[650, 3, 1], [1200, 4, .7]], air: .35 }); },
  leopard(o, t, l) { for (let i = 0; i < 4; i++) { puff(o, t + i * .085, 520, 1.1, l * 1.1, .06); voice(o, t + i * .085, { f: [[0, 90], [.06, 70]], a: [[0, 0], [.01, l * .6], [.06, 0]], low: 400 }); } },
  pallas(o, t, l) { voice(o, t, { f: [[0, 88], [.3, 104], [1.1, 74]], a: [[0, 0], [.12, l * .9], [.8, l * .8], [1.2, 0]], rasp: [25, .9], mouth: [[240, 2.5, 1.2], [560, 3, .8], [1400, 5, .25]], air: .6, low: 1700 }); if (Math.random() < .4) voice(o, t + 1.3, { f: [[0, 380], [.04, 520], [.14, 300]], a: [[0, 0], [.015, l * .6], [.15, 0]], mouth: [[800, 2, 1], [1500, 3, .5]], air: .4 }); },
  binturong(o, t, l) { voice(o, t, { f: [[0, 110], [.7, 82]], a: [[0, 0], [.08, l * .6], [.75, 0]], rasp: [19, .9], mouth: [[300, 2, 1], [800, 3, .4]], air: .8, low: 1400 }); },
  lemur(o, t, l) { for (let i = 0; i < 4; i++) voice(o, t + i * .22, { type: 'triangle', f: [[0, 640], [.07, 900 + i * 60], [.15, 620]], a: [[0, 0], [.03, l * .45], [.16, 0]], mouth: [[900, 1.5, 1.4]] }); },
  monkey(o, t, l) { for (let i = 0; i < 5; i++) voice(o, t + i * .15, { type: 'triangle', f: [[0, 520 + i * 70], [.06, 980 + i * 90], [.12, 600]], a: [[0, 0], [.015, l * .5], [.13, 0]], rasp: [42, .4] }); },
  eagle(o, t, l) { for (let i = 0; i < 7; i++) voice(o, t + i * .13, { type: 'triangle', f: [[0, 2500 - i * 130], [.04, 3000 - i * 190], [.1, 2000 - i * 90]], a: [[0, 0], [.01, l * (.34 - i * .03)], [.1, 0]] }); },
  raven(o, t, l) { for (let i = 0; i < 2; i++) voice(o, t + i * .42, { f: [[0, 250], [.08, 310], [.3, 220]], a: [[0, 0], [.02, l * .8], [.2, l * .6], [.32, 0]], rasp: [55, .8], mouth: [[950, 3, 1], [1700, 4, .8]], air: .7 }); },
  owl(o, t, l) { voice(o, t, { type: 'sine', f: [[0, 262], [.1, 300], [.5, 255]], a: [[0, 0], [.08, l * .9], [.3, l * .7], [.6, 0]] }); voice(o, t + .03, { type: 'triangle', f: [[0, 262], [.1, 300], [.5, 255]], a: [[0, 0], [.1, l * .2], [.5, 0]], low: 700 }); },
  hornbill(o, t, l) { for (const [s, f, d] of [[0, 112, .22], [.34, 112, .22], [.66, 128, .5], [1.3, 100, .5]]) voice(o, t + s, { type: 'triangle', f: [[0, f * .94], [.06, f], [d, f * .92]], a: [[0, 0], [.04, l * 1.3], [d * .7, l], [d, 0]], low: 480 }); },
  penguin(o, t, l) { const k = r(.9, 1.2); for (let i = 0; i < 4; i++) { voice(o, t + i * .36, { f: [[0, 230 * k], [.05, 300 * k], [.2, 270 * k]], a: [[0, 0], [.03, l * (.35 + i * .13)], [.16, l * (.3 + i * .12)], [.21, 0]], rasp: [34, .7], mouth: [[620, 3, 1], [1250, 4, .8], [2200, 5, .3]], air: .35 }); puff(o, t + i * .36 + .22, 1500, 2, l * .22, .1); } },
  elk(o, t, l) { voice(o, t, { type: 'triangle', f: [[0, 420], [.2, 640], [.3, 1050], [1, 1180], [1.5, 600]], a: [[0, 0], [.15, l * .3], [.9, l * .4], [1.6, 0]], vib: [6, 10], air: .12 }); },
  tufted(o, t, l) { puff(o, t, 1700, 2, l * .7, .09); voice(o, t, { f: [[0, 520], [.1, 380]], a: [[0, 0], [.01, l * .35], [.12, 0]], rasp: [70, .5], air: .5 }); }
};
return { say: (kind, level, pan, t) => { if (CALLS[kind]) CALLS[kind](panned(pan), t, level); }, kinds: Object.keys(CALLS) };
};
