// Contact sheets for checking artwork. In the page's console: load this file, then
//   await SHOW.sheet([['church', -6003, 2082], ['fire station', -5747, 1158]], 2)      (name, x, y; zoom step 0 near to 5 far)
window.SHOW = { sheet: async (list, zoom, cols) => {
  const G = window.GAME, n = cols || 4, rows = Math.ceil(list.length / n), v = document.getElementById('view'), W = Math.floor(innerWidth / n), H = Math.floor(innerHeight / rows), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W * n; c.height = H * rows; g.imageSmoothingEnabled = false; G.garage(false);
  for (let i = 0; i < list.length; i++) {
    const [name, x, y] = list[i]; G.car = G.newState(x, y, 0); G.zoomTo(zoom === undefined ? 2 : zoom); await G.settle(20000); G.car = G.newState(x, y - 60, 0); G.traffic.length = 0; G.cam.x = x; G.cam.y = y; G.weatherNow(0, true); G.render(); G.zoomTo(zoom === undefined ? 2 : zoom); G.render();
    { const k = Math.min(v.width / W, v.height / H); g.drawImage(v, (v.width - W * k) / 2, (v.height - H * k) / 2, W * k, H * k, i % n * W, Math.floor(i / n) * H, W, H); } g.fillStyle = '#000c'; g.fillRect(i % n * W, Math.floor(i / n) * H, W, 15); g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(name, i % n * W + 4, Math.floor(i / n) * H + 11);
  }
  const old = document.getElementById('sheetView'); if (old) old.remove(); c.id = 'sheetView'; c.style.cssText = 'position:fixed;left:0;top:0;z-index:99'; document.body.append(c); return list.length;
} };
// Two-wheelers up close: three angles of each, the last one in a turn.
SHOW.bikes = async () => { const G = GAME, cv = document.createElement('canvas'), g = cv.getContext('2d'), v = document.getElementById('view'); cv.width = 1020; cv.height = 740; g.imageSmoothingEnabled = false; let i = 0; G.garage(false); G.zoomTo(0);
  for (const k of ['cruiser', 'sportbike', 'moped', 'bicycle']) for (const h of [0, 1.57, 2.5]) { const r = G.onRoad(-420, 330, 1); G.car = r; await G.settle(20000); G.enter(k, G.tintFor(k), r.x, r.y, h, Math.cos(h) * 9, Math.sin(h) * 9); G.traffic.length = 0; G.keys.gas = true; G.keys.left = i % 3 === 2; for (let n = 0; n < 24; n++) G.tick(1 / 60); G.keys.gas = G.keys.left = false; G.puffs.length = G.bits.length = 0; G.cam.x = G.car.x; G.cam.y = G.car.y; G.render(); g.drawImage(v, v.width / 2 - 85, v.height / 2 - 70, 170, 92, i % 3 * 340, Math.floor(i / 3) * 185, 340, 185); i++; }
  cv.id = 'sheetView'; cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99'; document.body.append(cv); return i; };
// People up close: walking eight ways, waving, running, lying down, and the riders.   await SHOW.people()
SHOW.people = async () => { const G = GAME, cv = document.createElement('canvas'), g = cv.getContext('2d'), v = document.getElementById('view'); cv.width = 1200; cv.height = 750; g.imageSmoothingEnabled = false; await PLAY.to(-420, 330); G.zoomTo(0); const r = G.onRoad(-420, 330, 1); let i = 0;
  const snap = () => { G.cam.x = G.car.x; G.cam.y = G.car.y; G.render(); const w = v.width * .17, h = w * .625; g.drawImage(v, v.width / 2 - w / 2, v.height / 2 - h * .62, w, h, i % 5 * 240, Math.floor(i / 5) * 150, 240, 150); i++; };
  G.traffic.length = 0; for (let n = 0; n < 15; n++) { G.enter('foot', null, r.x + 400, r.y, 0, 0, 0); G.folk.list.length = 0; G.car = G.newState(r.x, r.y, 0); for (let k = 0; k < 4; k++) { const p = G.folk.make(r.x - 2.1 + k * 1.4, r.y + (k % 2 ? .8 : -.8), [0, 0, 1, 1], 0, 1); p.e = 0; p.h = n * .785 + k; p.v = n % 4 === 3 ? 0 : 1.5; p.gait = k * 1.6 + n; if (n % 4 === 3) p.state = k % 2 ? 'wave' : 'down'; } G.car.x += .01; snap(); }
  for (const k of ['cruiser', 'sportbike', 'moped', 'bicycle', 'snowmobile']) { G.folk.list.length = 0; G.enter(k, G.tintFor(k), r.x, r.y, 2.6, 0, 0); snap(); }
  cv.id = 'sheetView'; cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99'; const old = document.getElementById('sheetView'); if (old) old.remove(); document.body.append(cv); return i; };
