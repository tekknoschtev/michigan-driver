'use strict';
// All sound is made here; there are no recordings. Engine loops and gearboxes come from engines.js.
// SoundKit(ctx) works with a live AudioContext or an offline one, which is how tools/test_sound.html checks it.
// taste: 'warm' is round and mellow, 'wild' is raw, with harder gear changes and more crackle
const TASTES = { warm: { tone: .72, drive: .8, kick: .6, pops: .45, whistle: .6, sub: .5, room: .16, out: .62 }, wild: { tone: 1.35, drive: 1.9, kick: 1.15, pops: 1.25, whistle: 1.2, sub: .9, room: .12, out: .47 } };
const LIVE = new URL('live.js', document.currentScript ? document.currentScript.src : location.href).href;
window.SoundKit = (ctx, taste) => {
const EN = window.Engines; let T9 = TASTES[taste] || TASTES.warm;      // without a taste, every engine has its own
const out = ctx.createDynamicsCompressor(), master = ctx.createGain(); out.threshold.value = -16; out.ratio.value = 5; out.attack.value = .004; out.release.value = .18; out.connect(master); master.connect(ctx.destination); master.gain.value = 0;
const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to || out); return g; };
const F = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
const glide = (p, v, t, k) => p.setTargetAtTime(v, t, k);
// four seconds of soft (pink-ish) noise, faded into itself so the loop has no click
const rate = ctx.sampleRate, N = rate * 4, X = rate >> 1, noise = ctx.createBuffer(1, N, rate); {
  const d = new Float32Array(N + X), o = noise.getChannelData(0); let a = 0, b = 0, c = 0, s = 1234567;
  for (let i = 0; i < N + X; i++) { s = Math.imul(s, 1103515245) + 12345 | 0; const w = (s >>> 8) / 8388608 - 1; a = .997 * a + .03 * w; b = .963 * b + .08 * w; c = .57 * c + .25 * w; d[i] = (a + b + c + w * .06) * .55; }
  for (let i = 0; i < N; i++) { const k = i < X ? i / X : 1; o[i] = d[i] * Math.sqrt(k) + (i < X ? d[N + i] * Math.sqrt(1 - k) : 0); }
}
const hiss = to => { const n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; n.connect(to); n.start(0, Math.random() * 3); return n; };
const osc = (type, to, wave) => { const o = ctx.createOscillator(); if (wave) o.setPeriodicWave(wave); else o.type = type; o.connect(to); o.start(); return o; };

// a little room around everything: short, soft echoes, so nothing sounds as if it came straight out of a chip
const room = G(.15, master); { const L = Math.round(rate * .7), b = ctx.createBuffer(2, L, rate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let q = 0; for (let i = 0; i < L; i++) { const t = i / rate; q += (Math.random() * 2 - 1 - q) * (.55 - .4 * i / L); d[i] = q * Math.exp(-t * 8) * Math.min(1, t * 120); } } const v = ctx.createConvolver(); v.buffer = b; v.connect(room); out.connect(v); }
const curve = k => { const c = new Float32Array(1025); for (let i = 0; i < 1025; i++) c[i] = Math.tanh((i / 512 - 1) * k) / Math.tanh(k); return c; };
const harm = f => { const a = new Float32Array(25), b = new Float32Array(25); for (let h = 1; h < 25; h++) b[h] = f(h); return ctx.createPeriodicWave(a, b); };
// electric: two motors a hair apart, a fifth above them, and the thin song of the electronics
const ev = { all: G(0) }; ev.tone = F('lowpass', 1800, .5, ev.all); const whirr = harm(h => h === 1 ? 1 : h % 6 === 0 ? .5 / h * 3 : .22 / h); ev.parts = [[1, .42, -6], [1, .42, 7], [1.5, .16, 3], [.5, .5, 0], [6.02, .05, 0], [8.97, .03, 0]].map(([m, v, d]) => { const o = osc('', G(v, ev.tone), whirr); o.detune.value = d; return [o, m]; }); ev.hum = G(0, ev.all); hiss(F('bandpass', 900, 1.1, ev.hum));
// engines that run live (live.js) need the browser's audio thread; where that is not allowed, they run here instead
let ready = !ctx.audioWorklet, worker = false; const wait = ready ? Promise.resolve() : ctx.audioWorklet.addModule(LIVE).then(() => { ready = worker = true; }, () => { ready = true; });
const pipes = new Map();
function motor(name) {                                 // { ex, me: where it comes out, set(rpm, load, t), end(t) }
  if (worker) { const n = new AudioWorkletNode(ctx, 'motor', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [1, 1], processorOptions: { name } }), r = n.parameters.get('rpm'), l = n.parameters.get('load'); return { to: (ex, me) => { n.connect(ex, 0); n.connect(me, 1); }, set: (rpm, load, t) => { glide(r, rpm, t, .03); glide(l, load, t, .05); }, end: () => setTimeout(() => { n.port.postMessage(0); n.disconnect(); }, 600) }; }
  const n = ctx.createScriptProcessor(1024, 0, 2), m = new window.Live.Motor(name, rate), sp = ctx.createChannelSplitter(2); let rr = 800, ll = 0, r0 = 800, l0 = 0; n.onaudioprocess = e => { const a = e.outputBuffer.getChannelData(0), b = e.outputBuffer.getChannelData(1); for (let i = 0; i < 1024; i += 128) { r0 += (rr - r0) * .1; l0 += (ll - l0) * .06; m.run(a.subarray(i, i + 128), b.subarray(i, i + 128), r0, l0); } }; n.connect(sp); return { to: (ex, me) => { sp.connect(ex, 0); sp.connect(me, 1); }, set: (rpm, load) => { rr = Math.max(100, rpm); ll = load; }, end: () => setTimeout(() => { n.onaudioprocess = null; n.disconnect(); sp.disconnect(); }, 600) };
}
// other engines: four loops, each made at its own engine speed, blended and played faster or slower
const made = new Map(); let rack = null;
function loops(name) { let L = made.get(name); if (!L) made.set(name, L = { at: EN.steps(EN.ENGINES[name]), buf: [] }); if (L.buf.length < 4) { const q = EN.render(EN.ENGINES[name], L.at[L.buf.length], rate), b = ctx.createBuffer(1, q.data.length, q.rate || rate); b.getChannelData(0).set(q.data); L.buf.push({ b, rpm: q.rpm }); } return L.buf.length === 4 && L; }      // one loop per frame, so getting into a car does not stutter
function start(name, top, t) {
  const E = EN.ENGINES[name], L = E.live ? ready && { buf: [] } : loops(name); if (!L) return null; T9 = TASTES[taste || E.taste] || TASTES.warm; const R = { name, E, top, box: EN.Box(E, top), all: G(0), spool: 0, lift: 0, fuel: 0, was: 0, still: 0 }; R.tone = F('lowpass', 800, .6, R.all); R.warm = ctx.createWaveShaper(); R.warm.curve = curve(E.drive * T9.drive * .7); if (E.loose) { let to = R.tone; for (const [f, q, g] of E.body) { to = F('peaking', f, q, to); to.gain.value = g; } R.warm.connect(to); } else R.warm.connect(R.tone); R.pre = G(1, R.warm);
  R.sub = G(0, F('lowpass', 110, .7, R.all)); R.src = L.buf.map(q => { const g = G(0, R.pre), n = ctx.createBufferSource(); g.connect(R.sub); n.buffer = q.b; n.loop = true; n.connect(g); n.start(t); return { n, g, rpm: q.rpm }; });
  if (E.live) { const k = name + T9.tone, v = ctx.createConvolver(), me = G(.5 * T9.tone, F('bandpass', 1250, .5, R.all)); if (!pipes.has(k)) { const d = window.Live.pipe(name, rate, T9 === TASTES.wild ? 1 : .25), b = ctx.createBuffer(1, d.length, rate); b.getChannelData(0).set(d); pipes.set(k, b); } v.normalize = false; v.buffer = pipes.get(k); v.connect(R.pre); v.connect(R.sub); R.motor = motor(name); R.motor.to(v, me); }
  if (E.turbo) { R.wh = G(0); R.wo = osc('sine', R.wh); R.hs = G(0); R.hf = F('bandpass', 3200, 2.5, R.hs); R.hn = hiss(R.hf); } return R;
}
function stopRack(R, t) { glide(R.all.gain, 0, t, .05); for (const q of R.src) q.n.stop(t + .4); if (R.motor) R.motor.end(); if (R.wo) { glide(R.wh.gain, 0, t, .05); glide(R.hs.gain, 0, t, .05); R.wo.stop(t + .4); R.hn.stop(t + .4); } setTimeout(() => { for (const g of [R.all, R.sub, R.pre]) g.disconnect(); }, 900); }
// road, wind, sliding on snow, and the boost
const road = G(0), roadF = F('lowpass', 200, .4, road); hiss(roadF);
const wind = G(0), windF = F('lowpass', 420, .2, F('highpass', 90, .3, wind)); hiss(windF); let puff9 = 0, puffT = 0;      // air over the car: dull and uneven, and it hardly changes colour with speed
const slide = G(0), slideF = F('bandpass', 620, .55, F('lowpass', 1700, .3, slide)); hiss(slideF);
const jet = G(0), jetF = F('bandpass', 300, .9, jet); hiss(jetF); const jetO = G(0), jetT = osc('triangle', jetO);
const rain = G(0), rainF = F('highpass', 1900, .4, rain); hiss(rainF); const gust = G(0), gustF = F('bandpass', 330, 1.2, gust); hiss(gustF);

let rpm = 0, gear = 1, load = 0, slip = 0, jing = 0, tick = 0;
function update(s, dt, t) {                            // s: { car: voice, id, top (m/s), pitch, on, v, gas, boost, slip, snow }
  const v = Math.abs(s.v), name = s.car, E = EN.ENGINES[name]; load += ((s.boost ? 1 : s.gas) - load) * Math.min(1, dt * 7); slip += ((s.on ? s.slip : 0) - slip) * Math.min(1, dt * 9);
  glide(master.gain, s.on ? .8 : 0, t, s.on ? .15 : .06);
  const volt = name === 'ev' || name === 'cart' || E && E.electric, k9 = s.pitch || 1, f = (name === 'cart' ? 150 + Math.pow(v, .9) * 34 : 88 + Math.pow(v, .86) * 23) * k9; for (const [o, m] of ev.parts) glide(o.frequency, Math.min(9000, f * m), t, .05);
  const key9 = name + '|' + (s.id || ''); if (rack && rack.key !== key9) { stopRack(rack, t); rack = null; } if (!rack && E && s.on) { rack = start(name, s.top || 45, t); if (rack) rack.key = key9; }
  if (rack) engine(rack, s, v, dt, t, k9); else { rpm = 0; gear = 1; }
  const alone = E && E.electric ? 1 - (rack ? rack.fuel : 0) : 1, low = Math.min(1, v / 3 + load * .5); glide(ev.all.gain, volt ? alone * low * (.055 + load * (name === 'cart' ? .09 : .17)) : 0, t, .07); glide(ev.tone.frequency, 800 + load * 1900 + v * 18, t, .1); glide(ev.hum.gain, volt ? load * .25 : 0, t, .1);
  if (name === 'bells' && s.on && v > .6) { if ((jing -= dt * (.5 + v * .12)) < 0) { jing = .26; jingle(.10 + Math.min(.16, v * .008), t); } }
  if (name === 'none' && s.id === 'bicycle' && s.on && v > 1 && !s.gas) { if ((tick -= dt * v) < 0) { tick = .42; knock(5200, .012, .05, t); } }
  glide(road.gain, Math.min(.30, v * .012) * (s.snow ? 1.6 : 1), t, .12); glide(roadF.frequency, 130 + Math.min(v, 24) * 9 + (s.snow ? 260 : 0), t, .12);
  if ((puffT -= dt) < 0) { puffT = .25 + Math.random() * .6; puff9 = Math.random(); } const air9 = Math.max(0, v - 14) / 45; glide(wind.gain, Math.min(.13, air9 * .13) * (.55 + .45 * puff9), t, .45); glide(windF.frequency, 330 + Math.min(1, air9) * 170 + puff9 * 90, t, .5);
  glide(slide.gain, Math.min(.75, slip * .07), t, .05); glide(slideF.frequency, 480 + Math.min(20, slip) * 24, t, .08);
  glide(rain.gain, (s.rain || 0) * .16, t, .5); glide(gust.gain, (s.gust || 0) * (.10 + .07 * Math.sin(t * .7) + .04 * Math.sin(t * 1.9)), t, .4);
  glide(jet.gain, s.boost ? .6 : 0, t, s.boost ? .12 : .25); glide(jetF.frequency, s.boost ? 980 : 260, t, s.boost ? .5 : .3); glide(jetO.gain, s.boost ? .12 : 0, t, .12); glide(jetT.frequency, s.boost ? 82 : 46, t, .4);
}
function engine(R, s, v, dt, t, k9) {
  const E = R.E, what = R.box.go(v, load, s.boost, dt), B = R.box, n9 = E.loose ? 1 : .35; if ((R.nextW = (R.nextW || 0) - dt) < 0) { R.nextW = .12 + Math.random() * .35; R.toW = Math.random() * 2 - 1; } R.wob = (R.wob || 0) + ((R.toW || 0) - (R.wob || 0)) * Math.min(1, dt * 4); const live = 1 + R.wob * .022 * n9 * (1.3 - load * .6), breath = 1 + R.wob * .10 * n9, lo = !R.motor && B.rpm < R.src[0].rpm; rpm = B.rpm; gear = B.gear;
  // the two loops closest to this speed. They all started together and keep step, so blending them does not wobble
  if (R.motor) R.motor.set(B.rpm * k9, B.shift > .25 && B.up > 0 ? load * .25 : load, t); else { let i = 0; while (i < 2 && B.rpm > R.src[i + 1].rpm) i++; const a = R.src[i], b = R.src[i + 1], x = lo ? 0 : Math.max(0, Math.min(1, Math.log(B.rpm / a.rpm) / Math.log(b.rpm / a.rpm))); R.src.forEach((q, j) => { glide(q.g.gain, j === i ? Math.cos(x * Math.PI / 2) : j === i + 1 ? Math.sin(x * Math.PI / 2) : 0, t, .03); glide(q.n.playbackRate, B.rpm * k9 * live / q.rpm, t, .025); }); }
  // the hybrid's engine only runs when it is needed
  R.fuel += ((E.electric ? load > .15 && v > 1.2 ? 1 : v > 12 ? .5 : 0 : 1) - R.fuel) * Math.min(1, dt * (load > .15 ? 6 : 1.4));
  const turn = B.rpm / E.red, cutG = B.shift > .25 && B.up > 0 ? 1 - .62 * T9.kick : 1, surge = B.up > 0 && B.shift <= 0 && B.lock > .1 ? 1 + .14 * T9.kick : 1;
  glide(R.all.gain, R.fuel * (.17 + .13 * turn + load * .24) * E.out * T9.out * breath * cutG * surge * (R.motor ? (1.9 - load * .9) * (T9 === TASTES.wild ? 1.25 : 1) : 1), t, B.shift > 0 ? .022 : .05); glide(R.tone.frequency, Math.min(9000, (420 + load * 2100 + turn * 1500 * (.4 + load)) * T9.tone * (cutG < 1 ? .6 : 1)), t, .05); glide(R.pre.gain, .7 + load * .75, t, .06); glide(R.sub.gain, (.3 + load * .7) * T9.sub, t, .08);
  if (what) { const big = E.quick / .3; knock(what === 'up' ? 150 : 210, .07 + .05 * big, Math.min(.5, .2 * big) * T9.kick, t + E.quick * (what === 'up' ? .55 : .2)); if (what === 'up' && E.turbo && R.spool > .35) sigh(.16 * E.turbo * T9.whistle, .28, t, E.deep); if (what === 'up' && E.pops && load > .7 && Math.random() < .55 * T9.pops) pop(.30 * E.pops * T9.pops, t + .03); }
  // letting go at high speed: crackle from the exhaust
  if (R.was > .6 && load < .5 && turn > .5) R.lift = E.pops ? 2 + Math.floor(Math.random() * 4 * T9.pops * E.pops) : 0; R.was = load; if (R.lift > 0 && load < .4 && Math.random() < dt * 11) { R.lift--; pop((.16 + Math.random() * .2) * E.pops * T9.pops, t + Math.random() * .03); }
  if (E.turbo) { const go = load * Math.min(1, turn * 1.5); if (R.spool > .5 && load < .25 && !R.sighed) { R.sighed = true; sigh(.2 * E.turbo * T9.whistle, .4, t, E.deep); } if (load > .6) R.sighed = false; R.spool += (go - R.spool) * Math.min(1, dt * (go > R.spool ? 1.6 : 3)); glide(R.wh.gain, E.deep ? 0 : R.spool * R.spool * .018 * E.turbo * T9.whistle, t, .06); glide(R.wo.frequency, 1500 + R.spool * 3400 + turn * 700, t, .06); glide(R.hs.gain, R.spool * .10 * E.turbo * T9.whistle, t, .08); glide(R.hf.frequency, E.deep ? 380 + R.spool * 420 : 2000 + R.spool * 2600, t, .08); }
  if (E.brakes) { if (v > 3) R.still = 1; else if (R.still && v < .4) { R.still = 0; sigh(.34, .75, t + .1); } }      // air brakes
}
// small sounds the engines use: a knock, a sigh of air, a pop from the exhaust, sleigh bells
function knock(f0, len, level, t) { const g = G(0), n = ctx.createBufferSource(), f = F('bandpass', f0, 1.1, g); n.buffer = noise; n.connect(f); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * 2.4, t + .003); g.gain.exponentialRampToValueAtTime(.001, t + len); n.start(t, Math.random() * 3); n.stop(t + len + .02); }
function sigh(level, len, t, deep) { const g = G(0), n = ctx.createBufferSource(), f = F('bandpass', 3400, .7, g); n.buffer = noise; n.connect(f); f.frequency.setValueAtTime(deep ? 1100 : 4200, t); f.frequency.exponentialRampToValueAtTime(deep ? 420 : 1500, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * 1.8, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + len); n.start(t, Math.random() * 3); n.stop(t + len + .02); }
function pop(level, t) { knock(420 + Math.random() * 500, .06, level, t); knock(1900, .025, level * .6, t); const g = G(0), o = ctx.createOscillator(); o.connect(g); o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(60, t + .07); g.gain.setValueAtTime(level * .8, t); g.gain.exponentialRampToValueAtTime(.001, t + .09); o.start(t); o.stop(t + .1); }
function ring(parts, level, len, to, t) { for (const [q, v, l] of parts) { const g = G(0, to), o = ctx.createOscillator(); o.frequency.value = q; o.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * v, t + .002); g.gain.exponentialRampToValueAtTime(.0005, t + len * l); o.start(t); o.stop(t + len * l + .02); } }
function jingle(level, t) { for (let i = 0; i < 4; i++) { const q = 2700 + Math.random() * 2300; ring([[q, .30, 1], [q * 1.52, .16, .7], [q * 2.17, .08, .5]], level, .16 + Math.random() * .1, out, t + Math.random() * .05); } }
/* A hit. tone in Hz, len in seconds, level 0 to 1. Low and loud ones are crashes: a body blow, bent metal that rings, and glass if it was hard */
function thump(tone, len, level, t) {
  knock(tone, len, level * .9, t); if (tone >= 600) return;
  const o = ctx.createOscillator(), q = G(0), sh = ctx.createWaveShaper(); sh.curve = curve(2.2); o.connect(sh); sh.connect(q); o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(38, t + len * .8); q.gain.setValueAtTime(0, t); q.gain.linearRampToValueAtTime(level * .8, t + .005); q.gain.exponentialRampToValueAtTime(.001, t + len); o.start(t); o.stop(t + len + .02);
  if (level < .24) return; const k = Math.min(1, level / .55), m = .85 + Math.random() * .3; ring([[213, .5, 1], [347, .42, .8], [561, .34, .9], [883, .24, .6], [1409, .16, .5], [2130, .09, .35]].map(([f, v, l]) => [f * m * (.97 + Math.random() * .06), v, l]), level * .30, .22 + k * .3, out, t);
  const g = G(0), f = F('bandpass', 1500, .8, g), n = ctx.createBufferSource(); n.buffer = noise; n.connect(f); f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(500, t + .2 + k * .2); g.gain.setValueAtTime(0, t); let a = t; for (let i = 0; i < 3 + k * 5; i++) { a += .012 + Math.random() * .045; g.gain.linearRampToValueAtTime(level * (1.7 - i * .18) * (.4 + Math.random() * .6), a); g.gain.linearRampToValueAtTime(level * .2, a + .01); a += .01; } g.gain.exponentialRampToValueAtTime(.001, a + .14); n.start(t, Math.random() * 3); n.stop(a + .2);      // the crunch: a few folds in a row
  if (level > .42) for (let i = 0; i < 9; i++) ring([[3100 + Math.random() * 4200, .5, 1]], level * .09, .05 + Math.random() * .12, out, t + .05 + Math.random() * .38);
}
const panned = pan => { if (!ctx.createStereoPanner) return out; const p = ctx.createStereoPanner(); p.pan.value = pan * .8; p.connect(out); return p; };
function horn(size, level, pan, t) { if (size === 'bell') { [1976, 2637, 1976, 2637].forEach((q, i) => { const a = t + i * .11, g = G(0, panned(pan)), o = ctx.createOscillator(); o.frequency.value = q; o.connect(g); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(level * .3, a + .005); g.gain.exponentialRampToValueAtTime(.001, a + .3); o.start(a); o.stop(a + .32); }); return; }
                  // two notes, short; lower for the big vehicles
  const [a, b, len] = size === 'big' ? [185, 233, .6] : size === 'small' ? [494, 587, .16] : [392, 494, .3], g = G(0, panned(pan)), f = F('lowpass', 1500, .6, g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * .3, t + .015); g.gain.setValueAtTime(level * .3, t + len); g.gain.linearRampToValueAtTime(0, t + len + .05);
  for (const q of [a, b]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; o.connect(f); o.start(t); o.stop(t + len + .1); }
}
function whoosh(level, pan, t) { const g = G(0, panned(pan)), f = F('bandpass', 1300, .8, g), n = ctx.createBufferSource(); n.buffer = noise; n.connect(f); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * 1.6, t + .09); g.gain.exponentialRampToValueAtTime(.001, t + .5); f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(420, t + .45); n.start(t, Math.random() * 3); n.stop(t + .55); }
function thunder(level, t) {                           // a crack, then a long low roll
  const g = G(0), f = F('lowpass', 700, .5, g), n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; n.connect(f); f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + 2.4);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * 1.6, t + .05); g.gain.linearRampToValueAtTime(level * .7, t + .5); g.gain.linearRampToValueAtTime(level, t + .9); g.gain.exponentialRampToValueAtTime(.001, t + 3.6); n.start(t, Math.random() * 3); n.stop(t + 3.7);
}
function chime(notes, level, t) {                       // a short run of soft bell notes
  notes.forEach((q, i) => { const a = t + i * .09, g = G(0, out), o = ctx.createOscillator(); o.frequency.value = q; o.connect(g); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(level * .22, a + .006); g.gain.exponentialRampToValueAtTime(.001, a + .6); o.start(a); o.stop(a + .65); ring([[q * 2.01, .07, .7], [q * 3.01, .04, .45], [q * 5.4, .02, .2]], level, .5, out, a); });
}
const wail = { p: ctx.createStereoPanner ? ctx.createStereoPanner() : null, o: null };      // one siren, for whichever emergency vehicle is loudest
function siren(level, kind, pan, t) {
if (!wail.o) { if (level < .02) return; if (wail.p) wail.p.connect(out); wail.g = G(0, wail.p || out); wail.f = F('lowpass', 2400, .9, wail.g); wail.o = ctx.createOscillator(); wail.o.setPeriodicWave(harm(h => h % 2 ? .8 / h : .28 / h)); wail.o.connect(wail.f); wail.o.start(t); }
  const low = kind === 'fire', k = (t / (low ? 4.2 : kind === 'ambulance' ? .62 : 2.6)) % 1, u = kind === 'ambulance' ? (k < .5 ? 1 : .25) : k < .45 ? k / .45 : 1 - (k - .45) / .55;
  glide(wail.o.frequency, (low ? 330 : 560) + u * (low ? 420 : 640), t, .03); glide(wail.g.gain, level < .02 ? 0 : level * .16, t, .12); if (wail.p) glide(wail.p.pan, pan * .8, t, .1);
}
function boom(level, t) {                               // a firework: thud, then crackle
  const g = G(0, out), f = F('lowpass', 420, .6, g), n = ctx.createBufferSource(); n.buffer = noise; n.connect(f); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * 2, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + .8); f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(90, t + .6); n.start(t, Math.random() * 3); n.stop(t + .85);
  const c = G(level * .5, out), h = F('highpass', 2600, .6, c); for (let i = 0; i < 9; i++) { const a = t + .25 + Math.random() * .8, p = ctx.createBufferSource(), e = G(0, h); p.buffer = noise; p.connect(e); e.gain.setValueAtTime(.5, a); e.gain.exponentialRampToValueAtTime(.001, a + .03); p.start(a, Math.random() * 3); p.stop(a + .04); }
}
function cheer(level, pan, t) { const g = G(0, panned(pan)); for (const [q, w] of [[620, 1], [1150, .7], [1900, .35]]) { const e = G(w, g), f = F('bandpass', q, .9, e), n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; n.connect(f); n.start(t, Math.random() * 3); n.stop(t + 4.2); } g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + .5); g.gain.linearRampToValueAtTime(level * .7, t + 1.8); g.gain.exponentialRampToValueAtTime(.001, t + 4.1); }
function quack(level, pan, t) {                         // two short nasal notes
  for (const [a, f0] of [[0, 520], [.17, 470]]) { const g = G(0, panned(pan)), f = F('bandpass', 1250, 3, g), o = ctx.createOscillator(); o.type = 'sawtooth'; o.connect(f); o.frequency.setValueAtTime(f0, t + a); o.frequency.exponentialRampToValueAtTime(f0 * .62, t + a + .12); g.gain.setValueAtTime(0, t + a); g.gain.linearRampToValueAtTime(level * 1.3, t + a + .012); g.gain.exponentialRampToValueAtTime(.001, t + a + .14); o.start(t + a); o.stop(t + a + .16); }
}
function march(note, step, level, pan, t) {             // half a beat of the marching band: drums on every step, brass when there is a note
  const o = panned(pan), hit = (type, f, q, v, l) => { const g = G(0, o), F1 = F(type, f, q, g), n = ctx.createBufferSource(); n.buffer = noise; n.connect(F1); g.gain.setValueAtTime(level * v, t); g.gain.exponentialRampToValueAtTime(.001, t + l); n.start(t, Math.random() * 3); n.stop(t + l + .02); };
  if (step % 4 === 0) { const g = G(0, o), b = ctx.createOscillator(); b.frequency.setValueAtTime(95, t); b.frequency.exponentialRampToValueAtTime(48, t + .16); b.connect(g); g.gain.setValueAtTime(level * 1.1, t); g.gain.exponentialRampToValueAtTime(.001, t + .24); b.start(t); b.stop(t + .26); }
  hit('bandpass', 2100, .8, step % 4 === 2 ? .9 : .32, .09); if (step % 8 === 7) hit('bandpass', 2100, .8, .4, .05); if (step % 16 === 0) hit('highpass', 5200, .6, .5, .5);
  if (note) for (const [k, type, v] of [[1, 'sawtooth', .16], [.5, 'sawtooth', .13], [1.498, 'square', .05]]) { const g = G(0, o), f = F('lowpass', 900, 1.1, g), b = ctx.createOscillator(), q = 220 * Math.pow(2, note / 12) * k; b.type = type; b.frequency.setValueAtTime(q * .985, t); b.frequency.linearRampToValueAtTime(q, t + .04); f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(2400, t + .05); f.frequency.linearRampToValueAtTime(1100, t + .22); b.connect(f); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * v, t + .025); g.gain.setValueAtTime(level * v, t + .17); g.gain.linearRampToValueAtTime(0, t + .24); b.start(t); b.stop(t + .26); }
}
return { update, march, siren, boom, cheer, quack, thump, horn, whoosh, chime, thunder, panned, noise, get rpm() { return rpm; }, get gear() { return gear; }, wait };
};
