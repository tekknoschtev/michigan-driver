// Play checks for the year, in the page: load tools/play.js and this file, then  await YEAR()
window.YEAR = async () => {
  const G = GAME, res = {}, wait = ms => new Promise(r => setTimeout(r, ms)), keep = localStorage.getItem('michigan-driver-year'), run = (n, dt) => { for (let i = 0; i < n; i++) G.tick(dt || 1 / 60); }, trouble = [], months = new Set();
  for (let i = 0; i < 14; i++) {                       // random starts: on dry land, in the open, with a ride close by and your own cars at the Chapel
    G.newYear(); await G.settle(25000); run(3); const c = G.car, r = G.room(c.x, c.y), ride = G.all.concat(G.strays).filter(o => o.t === 'car' && o.ok).map(o => Math.hypot(o.x - c.x, o.y - c.y)).sort((a, b) => a - b)[0]; months.add(G.yr.m);
    if (r.in || r.kind === 'water' || !(ride < 30) || G.carId !== 'foot' || G.garaged.length !== G.rides.length || G.garaged.some(o => Math.hypot(o.x - G.HOME.x, o.y - G.HOME.y) > 30)) trouble.push([c.x | 0, c.y | 0, r.kind, r.in, ride && ride.toFixed(0), G.garaged.length]);
  }
  res.starts = '14 starts in ' + months.size + ' different months, trouble at ' + JSON.stringify(trouble);
  G.car.x = G.HOME.x; G.car.y = G.HOME.y - 6; await G.settle(25000); run(30); const own = G.garaged[0], gap = o => { const r = G.room(o.x, o.y); return r.kind + ' walls ' + r.e.toFixed(1) + ' trees ' + r.t.toFixed(1); }; res.home = G.garaged.map(o => o.kind + ' on ' + gap(o)).join(', ');
  G.car.x = own.x; G.car.y = own.y - 2; run(70); G.swap(); res.own = G.carId + ' ' + G.riding;
  const at = [G.car.x, G.car.y]; G.yr = { y: 3, m: 9, d: 2, hour: 15.25 }; G.saveYear(); const o = G.savedYear(); G.newYear(); await G.settle(25000); run(3); G.goOn(o); await G.settle(25000); run(3); res.loaded = [G.carId, G.riding, G.yr.y, G.yr.m, G.yr.d, G.yr.hour.toFixed(1), 'moved ' + Math.hypot(G.car.x - at[0], G.car.y - at[1]).toFixed(1) + ' m', 'own cars ' + G.garaged.length].join(' ');
  const t0 = G.yr.hour; run(60 * 30); res.pace = (G.yr.hour - t0).toFixed(2) + ' hours in 30 s';
  G.sleepTo({ y: 3, m: 9, d: 5, hour: 11.95 }); await G.settle(25000); run(60 * 4); const first = G.ev && G.ev.id, h = G.yr.hour; run(60 * 30); res.game = first + ', clock moved ' + (G.yr.hour - h).toFixed(2) + ' hours in 30 s'; G.yr.hour = 15.999; run(60 * 2); res.after = String(G.ev && G.ev.id);
  G.sleepTo({ y: 3, m: 10, d: 6, hour: 23.98 }); await G.settle(25000); run(60); res.newMonth = [G.yr.m, G.yr.d, G.air.hour.toFixed(1)].join(' '); await G.settle(25000); run(10); res.winter = G.surface(G.HOME.x, G.HOME.y).kind;
  G.sleepTo({ y: 3, m: 11, d: 6, hour: 22.6 }); await G.settle(25000); run(60); res.eve = String(G.ev && G.ev.id); G.yr.hour = 23.999; run(60); res.nextYear = [G.yr.y, G.yr.m, G.yr.d].join(' ');
  const job = async n => { G.startJob(G.JOBS.find(J => J.id === n)); await G.settle(25000); run(60 * 5); const a = G.carId + ' ' + G.riding; G.endJob(); run(5); return a + ', then ' + G.carId + ' ' + G.riding + ', own cars ' + G.garaged.length; }; G.getOut(); run(60); res.raceOnFoot = await job('loop'); res.bus = await job('buscampus'); res.plow = await job('plowcampus') + ', season ' + G.yr.m;
  G.freePlay(); res.free = String(G.yr); G.garage(false); await G.settle(25000); run(3); res.freeCars = G.garaged.length + ' own cars, ' + G.garaged.map(o => Math.hypot(o.x - G.car.x, o.y - G.car.y).toFixed(0) + ' m').join(' ');
  if (keep) localStorage.setItem('michigan-driver-year', keep); else localStorage.removeItem('michigan-driver-year'); return res;
};
