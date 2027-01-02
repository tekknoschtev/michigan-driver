/* Engines that run live: every cylinder fires on its own, one after the other, so nothing repeats and nothing is a loop.
   sound.js sends the result through an exhaust (Live.pipe), which is a short, irregular echo like the inside of a real pipe and muffler.
   This file is loaded twice: as a normal script, and by the browser's audio thread, where the last lines register it. */
(function (root) {
'use strict';
/* fire: when each cylinder fires, as a share of a cycle. stroke: turns per cycle. swing: how much a single firing pushes the engine along. lean: how
   different the cylinders are from each other. vary: how different each firing is from the last. hit, tail: length in ms of the blow and of the breath after it.
   air: rush of gas in each blow. knock: diesel clatter. skip: a two-stroke that fires every other turn when it is not working. burble: stray blows when you let go */
const MOTORS = {
  tractor: { fire: [0, .25, .5, .75], stroke: 2, swing: .05, lean: .28, vary: .10, hit: 3.4, tail: 11, air: .9, knock: .55, hum: .10, pipe: { ms: 75, low: 26, high: 5, cut: 1500, taps: [[6.1, -.42], [13.4, .2], [21.7, -.12]], mix: .62 }, level: 1 },
  twin: { fire: [0, .4375], stroke: 2, swing: .07, lean: .16, vary: .09, hit: 2.6, tail: 9, air: .8, knock: .10, hum: .07, burble: .035, pipe: { ms: 85, low: 30, high: 6, cut: 2300, taps: [[4.7, -.45], [11.2, .22], [17.9, -.12]], mix: .6 }, level: 1 },
  moped: { fire: [0], stroke: 1, swing: .05, lean: 0, vary: .12, hit: 1.5, tail: 4.5, air: .75, knock: .05, hum: .12, skip: .75, pipe: { ms: 55, low: 15, high: 4, cut: 3000, taps: [[3.3, -.40], [7.9, .24], [12.1, -.1]], mix: .7 }, level: 1 }
};
MOTORS.digger = MOTORS.tractor;                       // the same engine, with a quieter muffler
class Motor {
  constructor(name, rate) { this.C = MOTORS[name]; this.rate = rate; this.seed = 7919; this.a = 0; this.turns = 0; this.blows = []; this.nl = this.nm = this.slow = this.goal = this.wait = this.was = this.low = this.edge = this.kn = this.k2 = 0; this.odd = false; this.lean = this.C.fire.map(() => 1 + (this.rnd() * 2 - 1) * this.C.lean); }
  rnd() { this.seed = this.seed * 16807 % 2147483647; return this.seed / 2147483647; }
  bell() { return (this.rnd() + this.rnd() + this.rnd() - 1.5) * 1.15; }      // near 0 most of the time
  fire(j, rpm, load) {
    const C = this.C, R = this.rate / 1000, idle = Math.max(0, 1 - load * 1.6); let k = this.lean[j] * (1 + this.bell() * C.vary * (1 + idle * 1.4)) * (.55 + .45 * load);
    if (C.skip && load < .5) { this.odd = this.rnd() < .07 ? this.odd : !this.odd; k *= this.odd ? 1 - C.skip * (1 - load * 2) : 1 + .35 * (1 - load * 2); }
    if (C.burble && load < .2 && rpm > 1900 && this.rnd() < C.burble) k *= 2.2 + this.rnd() * 1.2;
    const gap = 60000 * C.stroke / rpm / C.fire.length, hit = Math.min(C.hit * (1.25 - .4 * load), gap * .30) * (1 + this.bell() * .12), tail = Math.min(C.tail, gap * .42);
    this.blows.push({ k, r: 1, e: 1, t: 0, kr: Math.exp(-1 / (hit * .16 * R)), ke: Math.exp(-1 / (hit * R)), w: 1 / (tail * R), n: 1, kn: Math.exp(-1 / (hit * 1.7 * R)) }); if (this.blows.length > 7) this.blows.shift();
    this.kn = Math.max(this.kn, C.knock * (.55 + .45 * this.rnd()) * (.65 + .35 * load));
  }
  /* ex: what goes down the exhaust. me: what comes off the engine itself */
  run(ex, me, rpm, load) {
    const C = this.C, rate = this.rate, n = ex.length, F = C.fire, knk = Math.exp(-1 / (.0016 * rate)), cA = 1 - Math.exp(-6.283 * 1500 / rate), cM = 1 - Math.exp(-6.283 * 900 / rate), cL = 1 - Math.exp(-6.283 * 22 / rate), cE = 1 - Math.exp(-6.283 * 520 / rate), loud = .40 * C.level / Math.pow(rpm * F.length / C.stroke / 60 / 30, .22);
    if ((this.wait -= n / rate) < 0) { this.wait = .08 + this.rnd() * .3; this.goal = this.rnd() * 2 - 1; } this.slow += (this.goal - this.slow) * Math.min(1, n / rate * 5);
    const step = rpm / 60 / C.stroke / rate * (1 + this.slow * .012 * (1.4 - load));
    for (let i = 0; i < n; i++) {
      let since = 1; for (const f of F) { const d = (this.a - f + 1) % 1; if (d < since) since = d; } const was = this.a; this.a += step * (1 + C.swing * Math.cos(6.283 * since * F.length * .8)); const over = this.a >= 1; if (over) this.a -= 1;
      for (let j = 0; j < F.length; j++) if (over ? F[j] > was || F[j] <= this.a : F[j] > was && F[j] <= this.a) this.fire(j, rpm, load);
      const w = this.rnd() * 2 - 1; this.nl += (w - this.nl) * cA; this.nm += (w - this.nm) * cM; let flow = 0, gas = 0;
      for (const b of this.blows) { b.r *= b.kr; b.e *= b.ke; b.n *= b.kn; b.t += b.w; flow += b.k * ((1 - b.r) * b.e + .30 * b.t * Math.exp(1 - b.t) * (b.t < 9 ? 1 : 0)); gas += b.k * (1 - b.r) * b.n; }
      this.low += (flow - this.low) * cL; this.edge += (flow - this.edge) * cE; ex[i] = loud * ((flow - this.low) * .75 + (flow - this.edge) * .9 + this.nl * gas * 1.5 * C.air);
      this.kn *= knk; this.k2 += (w * this.kn - this.k2) * .35; me[i] = loud * (this.k2 * 7 + this.nm * 3 * C.hum * (.6 + .4 * Math.cos(6.283 * this.a * C.stroke)) * (.5 + load * .5));
    }
    if (this.blows.length && this.blows[0].t > 9) this.blows.shift();
  }
}
/* The inside of an exhaust, as an echo: the blow itself, a few returns from the ends of the pipe, and a short blur from the muffler in which high notes die first.
   open: 0 is a quiet muffler, 1 is a loud pipe */
function pipe(name, rate, open) {
  const P = MOTORS[name].pipe, n = Math.round(P.ms / 1000 * rate), d = new Float32Array(n), ms = rate / 1000; let s = 99991, a = 0, b = 0, e = 0; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647 * 2 - 1;
  for (let i = 0; i < n; i++) { const t = i / ms, w = rnd(); a += (w - a) * .06; b += (w - b) * .45; d[i] = (a * 4.2 * Math.exp(-t / P.low) + (b - a) * (.55 + open * .6) * Math.exp(-t / (P.high * (1 + open * .5)))) * Math.min(1, t / 1.2) * P.mix * .10; }
  d[0] += 1; for (const [t, g] of P.taps) { const at = Math.round(t * ms); for (let i = 0; i < 40 && at + i < n; i++) d[at + i] += g * .115 * Math.exp(-i / 9); }
  const cut = 1 - Math.exp(-6.283 * P.cut * (.75 + open * .9) / rate); let l = 0, m = 0; for (let i = 0; i < n; i++) { l += (d[i] - l) * cut; m += (l - m) * Math.min(1, cut * 1.8); d[i] = m * Math.min(1, (n - i) / (4 * ms)); e += d[i] * d[i]; }
  e = Math.sqrt(e); for (let i = 0; i < n; i++) d[i] /= e; return d;
}
root.Live = { MOTORS, Motor, pipe }; if (typeof module !== 'undefined') module.exports = root.Live;
if (typeof registerProcessor === 'function') registerProcessor('motor', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'rpm', defaultValue: 800, automationRate: 'k-rate' }, { name: 'load', defaultValue: 0, automationRate: 'k-rate' }]; }
  constructor(o) { super(); this.m = new Motor(o.processorOptions.name, sampleRate); this.on = true; this.port.onmessage = () => { this.on = false; }; }
  process(i, out, p) { this.m.run(out[0][0], out[1][0], Math.max(100, p.rpm[0]), Math.max(0, Math.min(1, p.load[0]))); return this.on; }
});
})(typeof window !== 'undefined' ? window : globalThis);
