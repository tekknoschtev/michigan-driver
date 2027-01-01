// In the page's console: load play.js, bot.js and this file, then  await TAXI()  : take a cab in the street, earn a fare by hand, and try the ways out.
window.TAXI = async () => {
  const G = GAME, res = {}, run = n => { for (let i = 0; i < n; i++) G.tick(1 / 60); }; if (G.job) G.endJob(); G.enter('models', [1, 1, 1], G.car.x, G.car.y, 0, 0, 0); run(3); G.setSky('event', 'none');
  const starts = [[-300, 800], [-5900, 800], [4700, -250], [1467, -551], [-2440, 1022]], found = []; let inRoad = 0;
  for (const [x, y] of starts) { await PLAY.to(x, y); G.enter('taxi', [1, .78, .16], G.car.x, G.car.y, G.car.h, 0, 0); run(90); const j = G.job; found.push(j ? j.target.name + ' ' + Math.round(j.path.len) + ' m' : 'none'); if (j && G.surface(j.rider.x, j.rider.y).kind === 'road') inRoad++; G.endJob(); G.enter('models', [1, 1, 1], G.car.x, G.car.y, 0, 0, 0); run(3); }
  res.hails = found.join('; ') + '; standing in a road: ' + inRoad;
  // one fare: put the cab at each stop
  await PLAY.to(-300, 800); G.enter('taxi', [1, .78, .16], G.car.x, G.car.y, G.car.h, 0, 0); run(90); const stop = () => { const q = G.job.target, e = G.router.near(q.x, q.y); G.car = G.newState(q.x, q.y, e.h); }, log = [];
  log.push('idle ' + G.job.idle); stop(); await G.settle(); run(260); log.push('seated ' + !!G.job.seat + ', to ' + G.job.target.name + ' for $' + G.job.seat.fare + ', clock ' + Math.round(G.job.left)); const n0 = G.folk.list.length; stop(); await G.settle(); run(60); log.push('paid $' + G.job.cash + ', fares ' + G.job.n + ', next ' + (G.job.target || {}).name); res.fare = log.join('; ');
  G.getOut(); run(5); res.leave = 'on ' + G.carId + ', job ' + !!G.job; run(120); G.swap(); run(120); res.again = 'on ' + G.carId + ', job ' + !!G.job;
  if (!G.job) { G.enter('taxi', [1, .78, .16], G.car.x, G.car.y, 0, 0, 0); run(90); } G.startChase(); run(10); res.chase = 'chase ' + !!G.chase + ', job ' + !!G.job; G.garage(true); G.garage(false); G.arrive = false; return res;
};
