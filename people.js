/* People out walking. They follow the real footpaths and sidewalks from the map, wait for a gap before they cross, and dive clear of anything
   that comes at them. Nobody is ever hurt. No drawing in here, so node can test it (tools/test_people.js). */
(function (root) {
'use strict';
const SKIN = [[.98, .82, .70], [.90, .70, .55], [.74, .54, .40], [.56, .38, .28], [.42, .28, .21]], HAIR = [[.16, .13, .12], [.32, .21, .15], [.55, .36, .20], [.84, .68, .40], [.62, .62, .66]];
const LEGS = [[.22, .25, .40], [.30, .34, .48], [.16, .17, .22], [.46, .40, .34]], TOPS = [[.86, .30, .28], [.28, .50, .86], [.96, .74, .26], [.30, .66, .46], [.62, .42, .80], [.92, .93, .97], [.16, .46, .34], [.16, .46, .34], [.95, .55, .35], [.38, .42, .56]];
const turnTo = (a, b, k) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + Math.max(-k, Math.min(k, d)); };
function People(rand) {
  rand = rand || Math.random; const list = [], pick = l => l[Math.floor(rand() * l.length)]; let ids = 0;
  const look = () => ({ skin: pick(SKIN), hair: pick(HAIR), legs: pick(LEGS), c: pick(TOPS), s: rand() });
  function make(x, y, line, i, dir) { const p = { id: ++ids, x, y, z: 0, h: 0, v: 0, pace: 1.1 + rand() * .7, line, i, dir, off: (rand() - .5) * 1.1, state: 'walk', t: 0, gait: rand() * 6, vx: 0, vy: 0, vz: 0, wait: 0, think: 0, hold: false, look: look() }; list.push(p); return p; }
  function spawn(paths, x, y, lo, hi, ok) {            // somewhere along a path between lo and hi metres away
    for (let k = 0; k < 12 && paths.length; k++) { const q = pick(paths), P = q.p, n = P.length / 2; if (q.bb[0] > x + hi || q.bb[2] < x - hi || q.bb[1] > y + hi || q.bb[3] < y - hi || n < 2) continue;
      const j = Math.floor(rand() * (n - 1)), t = rand(), px = P[j * 2] + (P[j * 2 + 2] - P[j * 2]) * t, py = P[j * 2 + 1] + (P[j * 2 + 3] - P[j * 2 + 1]) * t, d = Math.hypot(px - x, py - y); if (d < lo || d > hi || !ok(px, py)) continue;
      const dir = rand() < .5 ? 1 : -1, p = make(px, py, P, dir > 0 ? j + 1 : j, dir); p.h = Math.atan2(P[p.i * 2 + 1] - py, P[p.i * 2] - px); return p; } return null;
  }
  function onward(p, paths) {                          // the end of a path: carry on along one that meets it, or turn round
    const x = p.line[p.i * 2], y = p.line[p.i * 2 + 1], c = []; for (const q of paths) { if (q.p === p.line || q.bb[0] > x + 3 || q.bb[2] < x - 3 || q.bb[1] > y + 3 || q.bb[3] < y - 3) continue; for (let i = 0; i < q.p.length / 2; i++) if (Math.hypot(q.p[i * 2] - x, q.p[i * 2 + 1] - y) < 2.5) { c.push([q.p, i]); break; } }
    if (!c.length || rand() < .06) { p.dir = -p.dir; p.i = Math.max(0, Math.min(p.line.length / 2 - 1, p.i + p.dir)); return; }
    const [P, i] = pick(c), n = P.length / 2; p.line = P; p.dir = i === 0 ? 1 : i === n - 1 ? -1 : rand() < .5 ? 1 : -1; p.i = Math.max(0, Math.min(n - 1, i + p.dir));
  }
  function dive(p, q, env) {                           // sideways, out of its way, and not into a wall
    const sp = Math.hypot(q.vx, q.vy) || 1, nx = -q.vy / sp, ny = q.vx / sp, v = (p.x - q.x) * nx + (p.y - q.y) * ny; let s = v >= 0 ? 1 : -1; if (Math.abs(v) < q.w * .8 && env.wall(p.x + nx * s * 2, p.y + ny * s * 2, p.e)) s = -s;
    p.state = 'dive'; p.t = 0; p.vx = nx * s * 6.2 + q.vx * .12; p.vy = ny * s * 6.2 + q.vy * .12; p.vz = 3.6; p.z = Math.max(p.z, .05); p.h = Math.atan2(p.vy, p.vx); p.from = q; env.scared(p, q);
  }
  /* env: threats [{x, y, h, vx, vy, L (half length), w (half width)}], paths(x, y), wall(x, y) -> [nx, ny, depth] or null, road(x, y), scared(person, threat), halt(person, ux, uy): whether to wait before the railroad */
  function step(dt, env) {
    for (const p of list) {
      p.t += dt;
      for (const q of env.threats) { const dx = p.x - q.x, dy = p.y - q.y; if (Math.abs((q.e || 0) - (p.e || 0)) > 2.4 || Math.abs(dx) + Math.abs(dy) > 70) continue; const sp = Math.hypot(q.vx, q.vy), c = Math.cos(q.h), s = Math.sin(q.h), u = dx * c + dy * s, v = -dx * s + dy * c;
        if (sp > 4 && p.state !== 'dive') { const t = (dx * q.vx + dy * q.vy) / (sp * sp) - q.L / sp, off = Math.abs(-dx * q.vy + dy * q.vx) / sp; if (t > -.1 && t < .62 && off < q.w + .75) { dive(p, q, env); break; } }
        if (Math.abs(u) < q.L + .3 && Math.abs(v) < q.w + .3 && p.z < 1) { const k = (v >= 0 ? 1 : -1) * (q.w + .32) - v; p.x -= s * k; p.y += c * k; if (sp > 4 && p.state !== 'dive') { dive(p, q, env); break; } } }
      if (p.state === 'dive') { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 14 * dt; const w = env.wall(p.x, p.y, p.e); if (w) { p.x += w[0] * w[2]; p.y += w[1] * w[2]; const n = p.vx * w[0] + p.vy * w[1]; if (n < 0) { p.vx -= n * w[0]; p.vy -= n * w[1]; } } if (p.z <= 0) { p.z = 0; p.state = 'down'; p.t = 0; } p.v = 0; continue; }
      if (p.state === 'down') { const f = Math.max(0, 1 - dt * 6); p.x += p.vx * dt * .6; p.y += p.vy * dt * .6; p.vx *= f; p.vy *= f; if (p.t > .9) { p.state = 'mad'; p.t = 0; } continue; }
      if (p.state === 'mad' || p.state === 'wave') { p.v = 0; const q = p.from; if (q) p.h = turnTo(p.h, Math.atan2(q.y - p.y, q.x - p.x), dt * 9); if (p.t > (p.state === 'mad' ? 2 : 1.6)) { p.state = 'walk'; p.t = 0; } continue; }
      if (p.spot) {                                    // has a place to be: a spectator at the kerb, or someone marching in the parade
        const q = p.spot, dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy), go = q.v || 0; if (d < .6) { const k = Math.min(1, dt * 5); p.x += dx * k + Math.cos(q.h) * go * dt; p.y += dy * k + Math.sin(q.h) * go * dt; p.v = go; p.h = turnTo(p.h, q.h, dt * 6); if (q.gait !== undefined) { p.gait = q.gait; continue; } }
        else { p.v = Math.min(q.pace || 5.5, go + d * 1.3); p.h = turnTo(p.h, Math.atan2(dy, dx), dt * 8); p.x += dx / d * p.v * dt; p.y += dy / d * p.v * dt; } p.gait += p.v * dt * 4.4; continue; }
      const P = p.line, n = P.length / 2, ax = P[p.i * 2], ay = P[p.i * 2 + 1], j = Math.max(0, Math.min(n - 1, p.i - p.dir)), L = Math.hypot(ax - P[j * 2], ay - P[j * 2 + 1]) || 1, ox = -(ay - P[j * 2 + 1]) / L * p.off, oy = (ax - P[j * 2]) / L * p.off, tx = ax + ox - p.x, ty = ay + oy - p.y, d = Math.hypot(tx, ty);
      if (d < .5) { const i = p.i + p.dir; if (i < 0 || i >= n) onward(p, env.paths(p.x, p.y)); else p.i = i; continue; }
      if ((p.think -= dt) < 0) { p.think = .22 + rand() * .08; const ux = tx / d, uy = ty / d; p.hold = !!env.halt && env.halt(p, ux, uy); if (!p.hold && !env.road(p.x, p.y) && env.road(p.x + ux * 1.7, p.y + uy * 1.7)) for (const q of env.threats) { const ex = p.x + ux * 4 - q.x, ey = p.y + uy * 4 - q.y, r = Math.hypot(ex, ey), sp = Math.hypot(q.vx, q.vy); if (sp > 1.5 && r < (p.wait > 9 ? 9 : 12 + sp * 2.2) && ex * q.vx + ey * q.vy > 0) { p.hold = true; break; } } }
      if (p.hold) p.wait += dt; else p.wait = Math.max(0, p.wait - dt * 3); const want = p.hold ? 0 : p.pace * (env.road(p.x, p.y) ? 1.35 : 1); p.v += Math.max(-4 * dt, Math.min(3 * dt, want - p.v)); p.h = turnTo(p.h, Math.atan2(ty, tx), dt * 7); p.x += tx / d * p.v * dt; p.y += ty / d * p.v * dt; p.gait += p.v * dt * 4.4;
    }
  }
  return { list, spawn, step, make, look };
}
root.People = People; if (typeof module !== 'undefined') module.exports = People;
})(typeof window !== 'undefined' ? window : globalThis);
