/* A test driver. In the browser console with the game open: load this file, then await bot('loop'). It drives the mission's own guide line
   through the real controls, with traffic, and returns the time it took. Used to set the medal times. */
window.bot = async (id, top = 32, max = 900, log) => {
  const G = GAME, J = G.JOBS.find(j => j.id === id), dt = 1 / 60; G.startJob(J); await G.settle(); let t = 0, stuck = 0, resets = 0, n = 0, away = 0;
  while (!G.result && t < max) {
    const j = G.job, c = G.car, k = G.keys; if (!j) break; let tx, ty, want = top; const q = j.target;
    const sp = Math.hypot(c.vx, c.vy);
    if (q && !j.over) {
      if (j.path) { const P = j.path.pts; let i = j.pi, need = 9 + sp * .55, x = c.x, y = c.y; while (i < P.length - 1 && Math.hypot(P[i][0] - c.x, P[i][1] - c.y) < need) i++; [tx, ty] = P[i];
        let at = (j.along || 0); for (let m = j.pi; m < P.length - 2 && P[m][2] - at < 110; m++) { const a = Math.atan2(P[m][1] - P[m - 1][1], P[m][0] - P[m - 1][0]); let f = m + 1; while (f < P.length - 1 && P[f][2] - P[m][2] < 14) f++; const b = Math.atan2(P[f][1] - P[f - 1][1], P[f][0] - P[f - 1][0]), e = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))), v = e > 1 ? 8 : e > .5 ? 13 : e > .25 ? 20 : 99; want = Math.min(want, Math.sqrt(v * v + 2 * 7 * Math.max(0, P[m][2] - at - 6))); } }
      else { tx = q.x; ty = q.y; if (j.snow) want = 13; }
      if (J.kind === 'bus' || J.kind === 'taxi') { const d = Math.hypot(q.x - c.x, q.y - c.y); want = d < 9 ? 0 : Math.min(want, Math.sqrt(2 * 4 * Math.max(.5, d - 5))); }
      const e0 = Math.atan2(ty - c.y, tx - c.x) - c.h, e = Math.atan2(Math.sin(e0), Math.cos(e0)); if (Math.abs(e) > 1.2) want = Math.min(want, 7);
      if (sp < 1 && want > 3 && !(j.count > 0)) stuck += dt; else if (sp > 3) stuck = 0;
      if (away > 0) { away -= dt; Object.assign(k, { gas: false, brake: true, left: e < 0, right: e > 0, boost: false }); }
      else Object.assign(k, { left: e > .05, right: e < -.05, gas: c.v < want, brake: c.v > want + 1.5, boost: false, hand: false });
      if (j.snow && !j.path && Math.abs(e) > .9 && away <= 0) away = 1.5;
      if (stuck > 2 && away <= 0) { stuck = 0; if (++resets % 3 === 0) { const r = G.onRoad(c.x, c.y, 0); G.car = r; } else away = 1.1; }
    }
    G.tick(dt); t += dt; if (log) log(t, G, sp, want, stuck); if (++n % 20 === 0) await G.settle();
  }
  for (const k in G.keys) G.keys[k] = false; const r = G.result; return { id, v: r && r.v, ok: r && r.ok, n: G.job && G.job.n, resets, t: Math.round(t), at: [Math.round(G.car.x), Math.round(G.car.y)] };
};
