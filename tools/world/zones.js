// tools/world/zones.js — 禁区图：静态坐标（zones_static.json）+ 运行时轨迹（traces/*-watch.json，每帧 / ≥ 0.1 s 一个采样）
//   · 主角、NPC、单车、汽车：相邻两个采样连成线段（自动通关会瞬移，连线就是「走过去」的路），外扩 R_ACT 米
//   · 关卡代码里的 walkTo / place / 骑车路线 / 布景点：外扩 R_ACT 米
//   · 过场机位本身（摄像机走过的路）：外扩 R_CAM 米
//   过场镜头「拍得到的画面」不在这里算（那要看遮挡和视锥），由 tests/world_probe.js 渲染判定。
//   输出 tools/world/zones.json（1 m 栅格，'#' = 禁区）和统计
const fs = require('fs'), path = require('path');
const R_ACT = 5, R_CAM = 3, CELL = 1;
const X0 = -180, X1 = 380, Z0 = -400, Z1 = 210;
const w = Math.ceil((X1 - X0) / CELL), h = Math.ceil((Z1 - Z0) / CELL);
const g = new Uint8Array(w * h);
const disk = (x, z, r, v = 1) => { const i0 = Math.floor((x - r - X0) / CELL), i1 = Math.floor((x + r - X0) / CELL), j0 = Math.floor((z - r - Z0) / CELL), j1 = Math.floor((z + r - Z0) / CELL); for (let j = Math.max(0, j0); j <= Math.min(h - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(w - 1, i1); i++) { const cx = X0 + (i + 0.5) * CELL, cz = Z0 + (j + 0.5) * CELL; if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r) g[j * w + i] |= v; } };
const line = (a, b, r, v) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / (CELL * 0.7))); for (let k = 0; k <= n; k++) disk(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, r, v); };
const st = JSON.parse(fs.readFileSync(path.join(__dirname, 'zones_static.json'), 'utf8'));
const stat = { staticPts: 0, staticPaths: 0, staticCams: 0, traces: {}, actorSegs: 0, camPts: 0 };
for (const p of st.points) { disk(p.x, p.z, R_ACT, 1); stat.staticPts++; }
for (const p of st.paths) { for (let i = 1; i < p.pts.length; i++) line(p.pts[i - 1], p.pts[i], R_ACT, 1); stat.staticPaths++; }
for (const c of st.cams) { disk(c.x, c.z, R_CAM, 2); stat.staticCams++; }
const tdir = path.join(__dirname, 'traces');
const bounds = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
for (const f of fs.readdirSync(tdir).filter(f => /-watch\.json$/.test(f))) {
  const T = JSON.parse(fs.readFileSync(path.join(tdir, f), 'utf8'));
  const town = s => s.id === T.id;   // 关卡换成下一关（m02 / m06）以后的采样不算
  const last = {};
  let n = 0, segs = 0, cams = 0;
  for (const s of T.samples) {
    if (!town(s)) continue; n++;
    const ents = [...s.a.map(a => ['a:' + a[0], a[1], a[2]]), ...s.v.map((v, k) => ['v:' + v[0] + k, v[1], v[2]])];
    for (const [k, x, z] of ents) { bounds.x0 = Math.min(bounds.x0, x); bounds.x1 = Math.max(bounds.x1, x); bounds.z0 = Math.min(bounds.z0, z); bounds.z1 = Math.max(bounds.z1, z); const p = last[k]; if (p && Math.hypot(x - p[0], z - p[1]) < 60) { line(p, [x, z], R_ACT, 1); segs++; } else disk(x, z, R_ACT, 1); last[k] = [x, z]; }
    if (s.c) { disk(s.p[0], s.p[2], R_CAM, 2); cams++; }
  }
  stat.traces[f] = { samples: n, actorSegs: segs, cineCamPts: cams, span: +((T.samples[T.samples.length - 1] || { t: 0 }).t / 1000).toFixed(0) + ' s', mode: T.mode };
}
const rows = []; let cnt = 0; for (let j = 0; j < h; j++) { let s = ''; for (let i = 0; i < w; i++) { const v = g[j * w + i]; s += v ? '#' : '.'; if (v) cnt++; } rows.push(s); }
// 和地图本体 R 的关系：禁区里有多少格落在 R 外
const R = { x0: -30, x1: 230, z0: -250, z1: 60 }; let outside = 0;
for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (g[j * w + i]) { const x = X0 + (i + 0.5) * CELL, z = Z0 + (j + 0.5) * CELL; if (x < R.x0 || x > R.x1 || z < R.z0 || z > R.z1) outside++; }
fs.writeFileSync(path.join(__dirname, 'zones.json'), JSON.stringify({ x0: X0, z0: Z0, cell: CELL, w, h, rActor: R_ACT, rCam: R_CAM, cells: cnt, outsideR: outside, stat, actorBounds: bounds, rows }));
console.log(JSON.stringify({ cells: cnt, m2: cnt * CELL * CELL, outsideR: outside, actorBounds: bounds, stat }, null, 1));
