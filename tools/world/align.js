// tools/world/align.js — 真实地图对齐游戏道路：找一个旋转 θ + 平移 o（game = Rot(θ)·real + o），让
//   · 一条真实干道从游戏主街西口 (−30, 18) 往西出去，另一条（最好是同一条路）从东去县道东口 (228, −60) 往东出去；
//   · 其他干道 / 铁路尽量不穿过地图本体 R 的边（穿过的会在边上断头，build_far 会把断头剪回上一个路口）；
//   · R 外 BAND 米的环带都落在 USGS 高程数据的范围里。
//   输出 tools/world/align.json（build_far.js 读它）。real = 以 33.2982 N, 83.9577 W 为原点的米（x 东、z 南）。
const fs = require('fs'), path = require('path');
const R = { x0: -30, x1: 230, z0: -250, z1: 60 }, BAND = 1200;
const EXITS = [{ name: 'W', p: [-30, 18], out: [-1, 0] }, { name: 'E', p: [228, -60], out: [1, 0] }];
const DEMBOX = [-83.995, 33.270, -83.935, 33.320];
const lat0 = 33.2982, lon0 = -83.9577, M_LAT = 110574, ml = 111320 * Math.cos(lat0 * Math.PI / 180);
const toL = (lat, lon) => [(lon - lon0) * ml, -(lat - lat0) * M_LAT];
const toLL = (x, z) => [lat0 - z / M_LAT, lon0 + x / ml];
const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'osm_jackson.json'), 'utf8'));
const nodes = new Map(); for (const e of d.elements) if (e.type === 'node') nodes.set(e.id, e);
const W = { primary: 3, secondary: 2, tertiary: 1.2, unclassified: 0.6 };
const segs = [];   // [ax, az, bx, bz, weight, ref]
for (const e of d.elements) {
  if (e.type !== 'way' || !e.tags) continue;
  const hw = e.tags.highway, rail = e.tags.railway === 'rail';
  const w = rail ? 2 : W[hw]; if (!w) continue;
  const pts = (e.nodes || []).map(id => nodes.get(id)).filter(Boolean).map(n => toL(n.lat, n.lon));
  for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w, rail ? 'rail' : (e.tags.ref || e.tags.name || hw), rail]);
}
// 候选：干道上每 8 m 一个点 + 两个方向
const cand = [];
for (const s of segs) { if (s[6] || s[4] < 1) continue; const L = Math.hypot(s[2] - s[0], s[3] - s[1]); if (L < 1) continue; const ux = (s[2] - s[0]) / L, uz = (s[3] - s[1]) / L; for (let t = 0; t < L; t += 8) { const x = s[0] + ux * t, z = s[1] + uz * t; cand.push([x, z, ux, uz, s]); cand.push([x, z, -ux, -uz, s]); } }
// 最近路段查询（网格索引）
const CELL = 50, grid = new Map();
segs.forEach((s, i) => { if (s[6]) return; const x0 = Math.floor(Math.min(s[0], s[2]) / CELL), x1 = Math.floor(Math.max(s[0], s[2]) / CELL), z0 = Math.floor(Math.min(s[1], s[3]) / CELL), z1 = Math.floor(Math.max(s[1], s[3]) / CELL); for (let X = x0; X <= x1; X++) for (let Z = z0; Z <= z1; Z++) { const k = X + ',' + Z; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); } });
const nearest = (x, z, r) => { let best = null; for (let X = Math.floor((x - r) / CELL); X <= Math.floor((x + r) / CELL); X++) for (let Z = Math.floor((z - r) / CELL); Z <= Math.floor((z + r) / CELL); Z++) for (const i of grid.get(X + ',' + Z) || []) { const s = segs[i]; if (s[4] < 1) continue; const dx = s[2] - s[0], dz = s[3] - s[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / L2)); const dd = Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t); if (!best || dd < best.d) best = { d: dd, s, ux: dx / Math.sqrt(L2), uz: dz / Math.sqrt(L2) }; } return best; };
const inR = (x, z) => x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1;
const results = [];
const W0 = EXITS[0], E0 = EXITS[1];
for (const [qx, qz, ux, uz, s0] of cand) {
  // θ：把真实方向 u 转到游戏方向 W.out；o：把 q 移到 W.p
  const th = Math.atan2(W0.out[1], W0.out[0]) - Math.atan2(uz, ux), c = Math.cos(th), sn = Math.sin(th);
  const ox = W0.p[0] - (qx * c - qz * sn), oz = W0.p[1] - (qx * sn + qz * c);
  const toReal = (gx, gz) => { const x = gx - ox, z = gz - oz; return [x * c + z * sn, -x * sn + z * c]; };
  const toGame = (x, z) => [ox + x * c - z * sn, oz + x * sn + z * c];
  // 东口：东口外 15 m 处离真实干道多近、方向对不对
  const pe = toReal(E0.p[0] + 15, E0.p[1]); const ne = nearest(pe[0], pe[1], 70); if (!ne || ne.d > 60) continue;
  const oe = [E0.out[0] * c + E0.out[1] * sn, -E0.out[0] * sn + E0.out[1] * c];   // 东口朝外方向（真实坐标）
  const angE = Math.acos(Math.min(1, Math.abs(ne.ux * oe[0] + ne.uz * oe[1])));
  if (angE > 0.6) continue;
  // 高程覆盖：环带外缘一圈 24 个点
  let demOut = 0; for (let k = 0; k < 24; k++) { const t = k / 24 * 4, sd = Math.floor(t), f = t - sd; const X0 = R.x0 - BAND, X1 = R.x1 + BAND, Z0 = R.z0 - BAND, Z1 = R.z1 + BAND; const P = sd === 0 ? [X0 + (X1 - X0) * f, Z0] : sd === 1 ? [X1, Z0 + (Z1 - Z0) * f] : sd === 2 ? [X1 - (X1 - X0) * f, Z1] : [X0, Z1 - (Z1 - Z0) * f]; const [la, lo] = toLL(...toReal(P[0], P[1])); if (lo < DEMBOX[0] + 0.0005 || lo > DEMBOX[2] - 0.0005 || la < DEMBOX[1] + 0.0005 || la > DEMBOX[3] - 0.0005) demOut++; }
  results.push({ th, ox, oz, qx, qz, wRef: s0[5], eRef: ne.s[5], eD: ne.d, angE, demOut, toGame });
}
console.log('candidates passing exit test', results.length);
// 对通过的候选再算穿边：真实干道 / 铁路的段一头在 R 里、一头在外，且不在两个出口 35 m 内
for (const r of results) {
  let pen = 0; const cut = {};
  for (const s of segs) { const a = r.toGame(s[0], s[1]), b = r.toGame(s[2], s[3]); const ia = inR(a[0], a[1]), ib = inR(b[0], b[1]); if (ia === ib) continue;
    const m = ia ? b : a; if (EXITS.some(e => Math.hypot(m[0] - e.p[0], m[1] - e.p[1]) < 35)) continue;
    pen += s[4]; cut[s[5]] = (cut[s[5]] || 0) + 1; }
  r.cutPen = pen; r.cut = cut;
  r.score = r.eD + 60 * r.angE + 55 * pen + 80 * r.demOut + (r.wRef === r.eRef ? -25 : 0);
}
results.sort((a, b) => a.score - b.score);
const show = r => ({ rotDeg: +(r.th * 180 / Math.PI).toFixed(1), ox: +r.ox.toFixed(1), oz: +r.oz.toFixed(1), W: r.wRef, E: r.eRef, eD: +r.eD.toFixed(1), angEdeg: +(r.angE * 180 / Math.PI).toFixed(1), cutPen: r.cutPen, cut: r.cut, demOut: r.demOut, score: +r.score.toFixed(1) });
// 去重：旋转差 < 4° 且平移差 < 40 m 的只留最好的
const top = []; for (const r of results) { if (top.some(t => Math.abs(t.th - r.th) < 0.07 && Math.hypot(t.ox - r.ox, t.oz - r.oz) < 40)) continue; top.push(r); if (top.length >= 8) break; }
for (const r of top) console.log(JSON.stringify(show(r)));
if (top[0]) { const b = top[0]; fs.writeFileSync(path.join(__dirname, 'align.json'), JSON.stringify({ lat0, lon0, rot: b.th, ox: b.ox, oz: b.oz, ...show(b), exits: EXITS }, null, 1)); console.log('wrote align.json'); }
