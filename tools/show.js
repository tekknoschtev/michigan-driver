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
