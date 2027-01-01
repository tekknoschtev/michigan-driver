// Play checks that run in the page: load this file from the console, then  await PLAY.things()
window.PLAY = {
  run(n) { for (let i = 0; i < n; i++) GAME.tick(1 / 60); },
  async to(x, y, h, v) { const G = GAME; G.garage(false); G.car = G.newState(x, y, h || 0); await G.settle(25000); G.traffic.length = 0; G.car = G.newState(x, y, h || 0); G.car.vx = Math.cos(h || 0) * (v || 0); G.car.vy = Math.sin(h || 0) * (v || 0); G.car.v = v || 0; for (const k in G.keys) G.keys[k] = false; },
  near(t) { return GAME.all.filter(o => o.t === t && o.ok); },
  async things() {
    const G = GAME, res = {}, P = PLAY; await P.to(-5700, 660); let jumps = 0; const airs = [];
    for (const r of P.near('ramp').slice(0, 20)) { await P.to(r.x - Math.cos(r.h) * 14, r.y - Math.sin(r.h) * 14, r.h, 22); let m = 0, t = 0; G.keys.gas = true; for (let i = 0; i < 110; i++) { G.tick(1 / 60); m = Math.max(m, G.car.z || 0); if (G.car.air) t++; } G.keys.gas = false; if (m > 1.3) jumps++; airs.push(+(t / 60).toFixed(2)); } res.ramps = jumps + ' of ' + airs.length + ' jumped, seconds in the air ' + airs.join(' ');
    await P.to(-2076, 1634); const p = P.near('pump')[0], all = G.all.filter(o => o.t === 'pump' && Math.hypot(o.x - p.x, o.y - p.y) < 60), a = p.h + Math.PI / 2, sc = G.score; await P.to(p.x - Math.cos(a) * 10, p.y - Math.sin(a) * 10, a, 14); P.run(70); res.pumps = all.length + ' pumps, ' + all.filter(o => o.ok).length + ' left, scored ' + (G.score - sc) + ', explosions ' + G.blasts.length;
    for (const [u, x, y] of [['canopy', -2076, 1634], ['fast', -5867, 652], ['wash', -5314, -562], ['cafe', 1120, 507]]) { await P.to(x, y); const b = G.buildings.filter(b => b.u === u && b.front).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0], f = b.front; await P.to(f.x + f.nx * 4.5, f.y + f.ny * 4.5, f.a); G.boost = 0; P.run(90); res[u] = G.boost > .9; }
    await P.to(-300, 190); const g = P.near('goose').find(o => G.surface(o.x + 12, o.y).kind !== 'water'); await P.to(g.x + 12, g.y, Math.PI, 10); P.run(40); res.geese = G.flyers.length;
    return res;
  }
};
