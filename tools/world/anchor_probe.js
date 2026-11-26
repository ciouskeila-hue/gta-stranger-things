// tools/world/anchor_probe.js — 试几个锚点：铁路、塔、溪流映射到游戏里落在哪
const G = require('./geo.js');
const osm = G.loadOSM(__dirname + '/osm_jackson.json');
const dem = G.readTiff(__dirname + '/usgs_dem.tif', [-83.995, 33.270, -83.935, 33.320]);
console.log('DEM', dem.W, dem.H, dem.min.toFixed(1), dem.max.toFixed(1));
const cands = JSON.parse(process.argv[2] || '[]');
for (const a of cands) {
  const g = G.makeGeo(a);
  const rails = osm.ways.filter(w => w.tags.railway === 'rail');
  let rin = 0, rout = [], side = {};
  for (const w of rails) for (const [lat, lon] of w.pts) { const [x, z] = g.toLocal(lat, lon); if (G.inside(x, z)) { rin++; continue; } const c = G.compress(x, z); if (c[3] < 600) { rout.push([Math.round(c[0]), Math.round(c[1]), Math.round(c[3])]); const s = x < G.R.x0 ? 'W' : x > G.R.x1 ? 'E' : z < G.R.z0 ? 'N' : 'S'; side[s] = (side[s] || 0) + 1; } }
  const pois = osm.pois.filter(p => /tower|mast/.test(p.tags.man_made || '')).map(p => { const [x, z] = g.toLocal(p.lat, p.lon); const c = G.compress(x, z); return [p.tags.name || p.tags['tower:type'], c && c.map(v => Math.round(v))]; });
  const h0 = dem.sample(a.lat0, a.lon0);
  const ring = []; for (const [x, z] of [[-30 - 60, 18], [100, 60 + 60], [230 + 60, -60], [100, -250 - 60], [-30 - 90, -250 - 90], [230 + 90, 60 + 90]]) { const [rx, rz] = G.expand(x, z); const [lat, lon] = g.toLatLon(rx, rz); ring.push(Math.round(dem.sample(lat, lon) - h0)); }
  console.log(JSON.stringify(a), '\n  rail pts inside', rin, 'near-outside', rout.length, JSON.stringify(side), 'closest', JSON.stringify(rout.sort((p, q) => p[2] - q[2]).slice(0, 4)), '\n  towers', JSON.stringify(pois), '\n  h0', h0.toFixed(1), 'ring dh W,S,E,N,NW,SE', ring.join(','));
}
