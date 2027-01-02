'use strict';
// All sound is made here from oscillators and noise; there are no recordings.
// SoundKit(ctx) works with a live AudioContext or an offline one, which is how tools/test_sound.html checks it.
window.SoundKit = ctx => {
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

// Tesla: a smooth motor whine over a low hum, loud under power and nearly silent when cruising
const ev = { all: G(0) }; ev.tone = F('lowpass', 1800, .5, ev.all); ev.g1 = G(.5, ev.tone); ev.g2 = G(.16, ev.tone); ev.g3 = G(.5, ev.tone); ev.o1 = osc('sine', ev.g1); ev.o2 = osc('sine', ev.g2); ev.o3 = osc('triangle', ev.g3); ev.o4 = osc('sine', ev.g1); ev.o4.detune.value = 9;
// CR-V Hybrid: a four-cylinder note, two crank turns per cycle, so every fourth harmonic is a cylinder firing
const re = new Float32Array(33), im = new Float32Array(33); for (let h = 1; h < 33; h++) im[h] = h % 4 === 0 ? 1 / Math.pow(h / 4, .75) : h % 2 === 0 ? .16 / Math.pow(h / 2, .6) : .05;
const waves = { four: ctx.createPeriodicWave(re, im) };
{ const mk = f => { const a = new Float32Array(33), b = new Float32Array(33); for (let h = 1; h < 33; h++) b[h] = f(h); return ctx.createPeriodicWave(a, b); };
  waves.eight = mk(h => h % 8 === 0 ? 1 / Math.pow(h / 8, .8) : h % 4 === 0 ? .8 : h % 2 === 0 ? .34 : .16 / Math.sqrt(h));             // uneven V8 burble
  waves.diesel = mk(h => h % 6 === 0 ? 1 / Math.pow(h / 6, .5) : h % 3 === 0 ? .5 : .12); }                                         // slow and clattery
const wave = waves.four, gas = { all: G(0) }; gas.tone = F('lowpass', 500, .7, gas.all); gas.body = F('peaking', 170, 1, gas.tone); gas.body.gain.value = 5; gas.warm = ctx.createWaveShaper(); { const c = new Float32Array(257); for (let i = 0; i < 257; i++) c[i] = Math.tanh((i / 128 - 1) * 1.8); gas.warm.curve = c; } gas.warm.connect(gas.body); gas.a = G(.55, gas.warm); gas.b = G(.30, gas.warm); gas.o1 = osc('', gas.a, wave); gas.o2 = osc('', gas.b, wave); gas.o2.detune.value = 7;
gas.air = G(.0, gas.all); hiss(F('bandpass', 420, .6, gas.air));
// road, wind, sliding on snow, and the boost
const road = G(0), roadF = F('lowpass', 200, .4, road); hiss(roadF);
const wind = G(0), windF = F('bandpass', 700, .5, wind); hiss(windF);
const slide = G(0), slideF = F('bandpass', 620, .55, F('lowpass', 1700, .3, slide)); hiss(slideF);
const jet = G(0), jetF = F('bandpass', 300, .9, jet); hiss(jetF); const jetO = G(0), jetT = osc('triangle', jetO);
const rain = G(0), rainF = F('highpass', 1900, .4, rain); hiss(rainF); const gust = G(0), gustF = F('bandpass', 330, 1.2, gust); hiss(gustF);

waves.sport = waves.moped = waves.none = waves.four;
const ENGINES = { sport: { rev: 1.9, out: .9, tone: 1.7, shift: 1.5, clatter: 0 }, moped: { rev: 1.5, out: .6, tone: 1.1, shift: .5, clatter: .2 }, none: { rev: 1, out: 0, tone: 1, shift: 1, clatter: 0 }, four: { rev: 1, out: 1, tone: 1, shift: 1, clatter: 0 }, eight: { rev: .92, out: 1.25, tone: 1.15, shift: 1.15, clatter: 0 }, diesel: { rev: .62, out: 1.3, tone: .8, shift: .62, clatter: .5 } };
let voice = 'four'; const TOPS = [0, 9, 16, 25, 36, 60]; let GEARS = TOPS, gear = 1, rpm = 0, run = 0, load = 0, slip = 0;
function update(s, dt, t) {                            // s: { car, on, v, gas, boost, slip, snow }
  const v = Math.abs(s.v), k = .05; load += ((s.boost ? 1 : s.gas) - load) * Math.min(1, dt * 7); slip += ((s.on ? s.slip : 0) - slip) * Math.min(1, dt * 9);
  glide(master.gain, s.on ? .8 : 0, t, s.on ? .15 : .06);
  const tesla = s.car === 'ev'; if (!tesla && s.car !== voice) { voice = s.car; for (const o of [gas.o1, gas.o2]) o.setPeriodicWave(waves[voice]); GEARS = TOPS.map(g => g * ENGINES[voice].shift); gear = 1; } const E = ENGINES[voice], hybrid = voice === 'four' && !tesla;
  const f = 95 + Math.pow(v, .86) * 23; for (const [o, m] of [[ev.o1, 1], [ev.o4, 1], [ev.o2, 2.5], [ev.o3, .5]]) glide(o.frequency, f * m, t, k);
  glide(ev.all.gain, s.car === 'none' ? 0 : tesla ? Math.min(1, v / 3 + load * .5) * (.05 + load * .17) : Math.max(0, 1 - run) * Math.min(1, v / 4) * .05, t, .07); glide(ev.tone.frequency, 700 + load * 1100, t, .1);
  // the engine shuts off when it is not needed, like the real hybrid, and climbs through gears when it is
  run += ((load > .15 && v > 1.2 ? 1 : v > 12 ? .45 : hybrid || tesla ? 0 : .3) - run) * Math.min(1, dt * (load > .15 ? 6 : 1.4));
  if (gear < 5 && v > GEARS[gear] * (.78 + load * .22)) gear++; else if (gear > 1 && v < GEARS[gear - 1] * .68) gear--;
  const want = 1100 + Math.min(1, v / GEARS[gear]) * (2400 + load * 1700); rpm += (want - rpm) * Math.min(1, dt * 9);
  for (const o of [gas.o1, gas.o2]) glide(o.frequency, Math.max(6, rpm / 120 * E.rev), t, .03);
  glide(gas.all.gain, tesla ? 0 : run * (.10 + load * .17) * E.out, t, .06); glide(gas.tone.frequency, (260 + load * 650 + rpm * .09) * E.tone, t, .08); glide(gas.air.gain, load * .35 + E.clatter * .5, t, .1);
  glide(road.gain, Math.min(.55, v * .016) * (s.snow ? 1.5 : 1), t, .12); glide(roadF.frequency, 130 + v * 13 + (s.snow ? 260 : 0), t, .12);
  glide(wind.gain, Math.min(.35, v * v * .00022), t, .2); glide(windF.frequency, 450 + v * 14, t, .2);
  glide(slide.gain, Math.min(.75, slip * .07), t, .05); glide(slideF.frequency, 480 + Math.min(20, slip) * 24, t, .08);
  glide(rain.gain, (s.rain || 0) * .16, t, .5); glide(gust.gain, (s.gust || 0) * (.10 + .07 * Math.sin(t * .7) + .04 * Math.sin(t * 1.9)), t, .4);
  glide(jet.gain, s.boost ? .55 : 0, t, s.boost ? .12 : .25); glide(jetF.frequency, s.boost ? 1150 : 260, t, s.boost ? .5 : .3); glide(jetO.gain, s.boost ? .10 : 0, t, .12); glide(jetT.frequency, s.boost ? 105 : 55, t, .4);
}
// A knock: a dull body plus a burst of noise. tone in Hz, len in seconds, level 0 to 1
function thump(tone, len, level, t) {
  const g = ctx.createGain(), f = F('bandpass', tone, .7, g), n = ctx.createBufferSource(); n.buffer = noise; n.connect(f); g.connect(out); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * 2.2, t + .004); g.gain.exponentialRampToValueAtTime(.001, t + len); n.start(t, Math.random() * 3); n.stop(t + len + .02);
  if (tone < 600) { const o = ctx.createOscillator(), q = ctx.createGain(); o.connect(q); q.connect(out); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(45, t + len * .8); q.gain.setValueAtTime(0, t); q.gain.linearRampToValueAtTime(level, t + .005); q.gain.exponentialRampToValueAtTime(.001, t + len); o.start(t); o.stop(t + len + .02); }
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
  notes.forEach((q, i) => { const a = t + i * .09, g = G(0, out), o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = q; o.connect(g); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(level * .3, a + .01); g.gain.exponentialRampToValueAtTime(.001, a + .35); o.start(a); o.stop(a + .4); });
}
const wail = { p: ctx.createStereoPanner ? ctx.createStereoPanner() : null, o: null };      // one siren, for whichever emergency vehicle is loudest
function siren(level, kind, pan, t) {
if (!wail.o) { if (level < .02) return; if (wail.p) wail.p.connect(out); wail.g = G(0, wail.p || out); wail.f = F('lowpass', 1500, .7, wail.g); wail.o = ctx.createOscillator(); wail.o.type = 'triangle'; wail.o.connect(wail.f); wail.o.start(t); }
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
return { update, march, siren, boom, cheer, quack, thump, horn, whoosh, chime, thunder, panned, noise, get rpm() { return rpm; } };
};
