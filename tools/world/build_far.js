// tools/world/build_far.js — 第一批「远景」的数据：地图边界外的环带（山丘、树林、玉米地、铁路、水塔、电台塔）
//   底子：
//     · 高程：USGS 3DEP（The National Map 3DEP Elevation ImageServer，公有领域），usgs_dem.tif，约 19 × 22 m 一格
//     · 道路 / 铁路 / 溪流 / 塔：OpenStreetMap（© OpenStreetMap contributors，ODbL 1.0），osm_jackson.json（Overpass 抽取）
//     · 锚点：游戏里惠勒家 (0, 0) ↔ 佐治亚州杰克逊镇 Lummus St 一带 33.2982 N, 83.9577 W（霍金斯的主要取景地），正北 = 游戏 −z
//   映射见 geo.js：地图本体 R 里面是手搭的霍金斯不动；R 外的真实地形按离边距离指数压缩进 105 m 宽的环带，高程 ×VEX 夸张（夜里才读得出山脊线）。
//   OSM 在这片没有标林地 / 农田：林地按「溪流两侧 90 m 内 + 陡坡」推断（佐治亚山麓带的典型分布），北 / 东两侧接游戏里的米尔克伍德林子，整片是林；
//   玉米地放在推断为开阔、平坦、离镇子最近的一块；水塔放在开阔地的最高处（OSM 没标水塔，造型按美国小镇常见的四腿球罐）。
//   每个物体有一个 id（地形块 / 树 / 玉米地分块 / 铁路分段 / 电杆 / 塔）：
//     · tools/world/zones.json 里的禁区（主角、NPC 轨迹 + 关卡坐标外扩 5 m）压到的物体直接不生成
//     · id 也给 tests/world_probe.js 用：从过场机位渲染 id 缓冲，统计「不藏的话过场里会拍到哪些」（结论：很多，所以运行时过场期间整组隐藏，见 world-far.js）
//   输出 web/world-far-data.js
const fs = require('fs'), path = require('path');
const G = require('./geo.js');
const OUT = path.join(__dirname, '..', '..', 'web', 'world-far-data.js');
// 第三版：真实地图挪过、转过（tools/world/align.js 搜出来的），让 US 23 / GA 16 / GA 42（杰克逊镇的 3rd Street）正好从游戏主街西口进、东去县道东口出
const ALIGN = JSON.parse(fs.readFileSync(path.join(__dirname, 'align.json'), 'utf8'));
const ANCHOR = { lat0: ALIGN.lat0, lon0: ALIGN.lon0, rot: ALIGN.rot, ox: ALIGN.ox, oz: ALIGN.oz };
const BBOX = [-83.995, 33.270, -83.935, 33.320];
const VEX = 1.0;          // 第二版：真实高差，不夸张（第一版 ×2）
const BAND = 1200;        // R 外按 1:1 铺到 1.2 km（DEM 覆盖到 2–3.5 km）
const TREE_D = 150;       // 单棵远景树只到离边 150 m；再远是连片林冠（地形抬高 + 林冠颜色），远处看起来就是树冠线
const geo = G.makeGeo(ANCHOR);
const dem = G.readTiff(path.join(__dirname, 'usgs_dem.tif'), BBOX);
const osm = G.loadOSM(path.join(__dirname, 'osm_jackson.json'));
const { R, D } = G;
let seed = 1983; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// ---------------------------------------------------------------- 高程：游戏点 → 真实点 → DEM
const hAtLocal = (x, z) => { const [lat, lon] = geo.toLatLon(x, z); return dem.sample(lat, lon); };
function dh(x, z) {   // 相对地图边界点的高差（米，已夸张），越靠边越压平
  const [bx, bz] = G.clampR(x, z); const [rx, rz, d] = G.expand(x, z);
  const d2 = Math.hypot(x - bx, z - bz);
  return (hAtLocal(rx, rz) - hAtLocal(bx, bz)) * VEX * smooth(0, 14, d2);
}
const distOut = (x, z) => { const [bx, bz] = G.clampR(x, z); return Math.hypot(x - bx, z - bz); };
const sideOf = (x, z) => { if (x < R.x0) return z > R.z1 ? 'SW' : z < R.z0 ? 'NW' : 'W'; if (x > R.x1) return z > R.z1 ? 'SE' : z < R.z0 ? 'NE' : 'E'; return z < R.z0 ? 'N' : 'S'; };
// 游戏里的林区：z < −40 是米尔克伍德；环带北侧、东侧（z < −40 段）、西北角接着是林
const forestSide = (x, z) => z < -40 && (z < R.z0 || x > R.x1 || x < R.x0);
// ---------------------------------------------------------------- OSM：溪流、铁路、塔（真实米坐标）
const ways = osm.ways.map(w => ({ ...w, loc: w.pts.map(([la, lo]) => geo.toLocal(la, lo)) }));
const streams = ways.filter(w => /stream|river|ditch/.test(w.tags.waterway || '') || w.tags.natural === 'water');
const rails = ways.filter(w => w.tags.railway === 'rail');
const roadsReal = ways.filter(w => /primary|secondary|tertiary|residential|unclassified/.test(w.tags.highway || ''));
const segDist = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L2)); return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t); };
function gridIndex(list, cell = 60) { const g = new Map(); for (const w of list) for (let i = 1; i < w.loc.length; i++) { const a = w.loc[i - 1], b = w.loc[i]; const x0 = Math.floor(Math.min(a[0], b[0]) / cell), x1 = Math.floor(Math.max(a[0], b[0]) / cell), z0 = Math.floor(Math.min(a[1], b[1]) / cell), z1 = Math.floor(Math.max(a[1], b[1]) / cell); for (let X = x0; X <= x1; X++) for (let Z = z0; Z <= z1; Z++) { const k = X + ',' + Z; if (!g.has(k)) g.set(k, []); g.get(k).push([a, b]); } } return (x, z, r) => { let best = 1e9; const X0 = Math.floor((x - r) / cell), X1 = Math.floor((x + r) / cell), Z0 = Math.floor((z - r) / cell), Z1 = Math.floor((z + r) / cell); for (let X = X0; X <= X1; X++) for (let Z = Z0; Z <= Z1; Z++) for (const [a, b] of g.get(X + ',' + Z) || []) best = Math.min(best, segDist(x, z, a, b)); return best; }; }
const nearStream = gridIndex(streams), nearRoadReal = gridIndex(roadsReal);
const slopeAt = (rx, rz) => Math.hypot(hAtLocal(rx + 15, rz) - hAtLocal(rx - 15, rz), hAtLocal(rx, rz + 15) - hAtLocal(rx, rz - 15)) / 30;
const HOLD = {};   // 后面才建好的查询（nearRoad）放这里，wooded() 用得到
function wooded(x, z) {
  if (forestSide(x, z)) return true;
  const [rx, rz] = G.expand(x, z);
  if (nearStream(rx, rz, 90) < 90) return true;
  if (slopeAt(rx, rz) > 0.07) return true;
  // 佐治亚山麓带（Piedmont）六成是林子：OSM 这片没标林地，按 150–260 m 的地块一半一半分林地 / 牧场，
  //   离地图边 45 m 内、离干道 30 m 内（路边的院子、草地）不算；第 3 版只有溪边和陡坡是林，南边一眼望去全是平草地
  if (distOut(x, z) > 45 && parcelForest(x, z) && !(HOLD.nearRoad && HOLD.nearRoad(x, z, 40) < 30)) return true;
  return false;
}
function parcelForest(x, z) {
  const h = (i, j) => { const s = Math.sin(i * 91.7 + j * 47.3 + 13.1) * 43758.5453; return s - Math.floor(s); };
  const u = x * 0.96 + z * 0.28, v = -x * 0.28 + z * 0.96;
  const su = 150 + 110 * h(Math.floor(v / 200), 5), sv = 160 + 100 * h(Math.floor(u / 210), 9);
  return h(Math.floor(u / su), Math.floor(v / sv)) < 0.5;
}
// ---------------------------------------------------------------- 禁区（主角 / NPC 轨迹外扩）
let zones = null; try { zones = JSON.parse(fs.readFileSync(path.join(__dirname, 'zones.json'), 'utf8')); } catch (e) {}
const inZone = (x, z, r = 0) => { if (!zones) return false; const { x0, z0, cell, w, h, rows } = zones; for (let dz = -r; dz <= r; dz += cell) for (let dx = -r; dx <= r; dx += cell) { const i = Math.floor((x + dx - x0) / cell), j = Math.floor((z + dz - z0) / cell); if (i < 0 || j < 0 || i >= w || j >= h) continue; if (rows[j][i] === '#') return true; } return false; };
let zoneSkipped = 0;
// ---------------------------------------------------------------- id
let nid = 0; const ID = () => ++nid; const kinds = {};
const tag = (k, id) => { (kinds[k] = kinds[k] || [id, id]); kinds[k][1] = id; return id; };
// ---------------------------------------------------------------- 真实道路（OSM 路网，按 align.json 对齐过）：
//   1) 干道（primary / secondary / tertiary / unclassified）按 OSM 的节点建图，每条边切成 ≤ 6 m
//   2) 进地图本体 R 的部分剪掉，在 R 边上留一个「边界点」；出 BAND 的剪掉（那头是真的往远处去了）
//   3) 游戏主街西口 / 东去县道东口：最近的边界点挪到出口上，最后 80 m 平滑过渡、方向拉直、宽度收到游戏路的宽度、高度接游戏路面
//   4) 其他边界点 = 断头：沿路剪回上一个路口（第 2 版的路在地图边上断开、冲进草地，就是这个）
//   5) 拆成路段（度 ≠ 2 的点断开）+ 路口（度 ≥ 3）
const ROADW = t => /primary_link/.test(t) ? 5.5 : /primary/.test(t) ? 9 : /secondary/.test(t) ? 7.5 : /tertiary/.test(t) ? 6.5 : 5.5;
const EXITS = [{ name: 'W', p: [-30, 18], out: [-1, 0], w: 7, y: 0.02 }, { name: 'E', p: [228, -60], out: [1, 0], w: 6, y: 0.02 }];
const roads = [], junctions = [];
{
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'osm_jackson.json'), 'utf8'));
  const nodeLL = new Map(); for (const e of raw.elements) if (e.type === 'node') nodeLL.set(e.id, e);
  const V = new Map(); let vid = 0;   // 顶点：{ x, z, adj: Map(vid → { w, name }), b: 边界点, end: 环带外缘 }
  const vOf = new Map();               // OSM 节点 id → 顶点 id
  const mk = (x, z, f = {}) => { const id = ++vid; V.set(id, { x, z, adj: new Map(), ...f }); return id; };
  const link = (a, b, e) => { if (a === b) return; V.get(a).adj.set(b, e); V.get(b).adj.set(a, e); };
  const BX0 = R.x0 - BAND + 8, BX1 = R.x1 + BAND - 8, BZ0 = R.z0 - BAND + 8, BZ1 = R.z1 + BAND - 8;
  // Liang–Barsky：线段 a→b 在矩形里的参数区间
  const clipT = (ax, az, bx, bz, x0, z0, x1, z1) => { let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az; for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dz, az - z0], [dz, z1 - az]]) { if (p === 0) { if (q < 0) return null; continue; } const r = q / p; if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } } return [t0, t1]; };
  for (const e of raw.elements) {
    if (e.type !== 'way' || !e.tags || !/^(primary|primary_link|secondary|tertiary|unclassified)$/.test(e.tags.highway || '')) continue;
    const ed = { w: ROADW(e.tags.highway), cls: e.tags.highway, name: e.tags.name || e.tags.ref || '' };
    const ids = (e.nodes || []).filter(id => nodeLL.has(id));
    for (let i = 1; i < ids.length; i++) {
      const A = nodeLL.get(ids[i - 1]), B = nodeLL.get(ids[i]);
      const [ax, az] = geo.toLocal(A.lat, A.lon), [bx, bz] = geo.toLocal(B.lat, B.lon);
      const band = clipT(ax, az, bx, bz, BX0, BZ0, BX1, BZ1); if (!band || band[1] - band[0] < 1e-6) continue;
      const P = t => [ax + (bx - ax) * t, az + (bz - az) * t];
      // 去掉 R 里面的部分：环带里的区间 [band0, band1] 减去 R 的区间
      const rin = clipT(ax, az, bx, bz, R.x0, R.z0, R.x1, R.z1);
      const pieces = [];
      if (!rin || rin[1] <= band[0] || rin[0] >= band[1] || rin[1] - rin[0] < 1e-9) pieces.push([band[0], band[1], false, false]);
      else { if (rin[0] > band[0]) pieces.push([band[0], rin[0], false, true]); if (rin[1] < band[1]) pieces.push([rin[1], band[1], true, false]); }
      for (const [t0, t1, bStart, bEnd] of pieces) {
        const L = Math.hypot(bx - ax, bz - az) * (t1 - t0); if (L < 0.5) continue;
        const endpoint = (t, isB, osmId) => {
          if (isB) return mk(...P(t), { b: true });
          if (t > 1e-6 && t < 1 - 1e-6) return mk(...P(t), { end: true });   // 环带外缘
          if (!vOf.has(osmId)) vOf.set(osmId, mk(...P(t))); return vOf.get(osmId);
        };
        const va = endpoint(t0, bStart, ids[i - 1]), vb = endpoint(t1, bEnd, ids[i]);
        const n = Math.max(1, Math.ceil(L / 6)); let prev = va;
        for (let k = 1; k < n; k++) { const q = P(t0 + (t1 - t0) * k / n), v = mk(q[0], q[1]); link(prev, v, ed); prev = v; }
        link(prev, vb, ed);
      }
    }
  }
  const del = id => { const v = V.get(id); if (!v) return; for (const n of v.adj.keys()) V.get(n).adj.delete(id); V.delete(id); };
  // 3) 出口
  const exitOf = new Map();
  for (const X of EXITS) {
    let best = null; for (const [id, v] of V) if (v.b && !exitOf.has(id)) { const d = Math.hypot(v.x - X.p[0], v.z - X.p[1]); const w = [...v.adj.values()][0]?.w || 0; if (d < 45 && (!best || d - w * 3 < best.s)) best = { id, s: d - w * 3, d }; }
    if (!best) { console.warn('exit', X.name, 'no road nearby'); continue; }
    exitOf.set(best.id, X);
    // 沿路往外走 160 m，按弧长 s 平移：s = 0 正好在出口，越远越回到真实位置；最后 50 m 拉直到出口方向（第 3 版只有 80 / 30 m，出口外一个急 S 弯）
    const v0 = V.get(best.id), dx = X.p[0] - v0.x, dz = X.p[1] - v0.z;
    let cur = best.id, prev = null, s = 0;
    while (cur != null && s <= 160) {
      const v = V.get(cur), k = 1 - smooth(0, 160, s);
      const sx = v.x + dx * k, sz = v.z + dz * k, kl = 1 - smooth(0, 50, s);
      v.gx = sx + (X.p[0] + X.out[0] * s - sx) * kl; v.gz = sz + (X.p[1] + X.out[1] * s - sz) * kl;
      v.exitS = s; v.exit = X;
      const nx = [...v.adj.keys()].filter(n => n !== prev); if (nx.length !== 1 && cur !== best.id) break;
      const nn = nx[0]; if (nn == null) break; const nv = V.get(nn); s += Math.hypot(nv.x - v.x, nv.z - v.z); prev = cur; cur = nn;
    }
    for (const v of V.values()) if (v.gx != null) { v.x = v.gx; v.z = v.gz; delete v.gx; delete v.gz; }
    v0.b = false; v0.exitEnd = true;
  }
  // 4) 剪断头：从边界点（不是出口）沿路剪回上一个路口
  let pruned = 0;
  for (const [id, v] of [...V]) { if (!v.b || !V.has(id)) continue; let cur = id; while (cur != null) { const c = V.get(cur); if (!c || c.adj.size > 1 || c.exitEnd) break; const nb = [...c.adj.keys()][0]; del(cur); pruned++; cur = nb != null && V.get(nb) && V.get(nb).adj.size <= 1 && !V.get(nb).end ? nb : null; } }
  // 5) 拆路段
  const isBreak = v => v.adj.size !== 2 || v.exitEnd || v.end || (() => { const [a, b] = [...v.adj.values()]; return a.w !== b.w; })();
  const seen = new Set(), ekey = (a, b) => a < b ? a + '-' + b : b + '-' + a;
  const chains = [];
  for (const [id, v] of V) {
    if (!isBreak(v)) continue;
    for (const [n, e] of v.adj) {
      if (seen.has(ekey(id, n))) continue;
      const pts = [id]; let prev = id, cur = n; seen.add(ekey(id, n));
      while (true) { pts.push(cur); const c = V.get(cur); if (isBreak(c)) break; const nx = [...c.adj.keys()].find(k => k !== prev); if (nx == null || seen.has(ekey(cur, nx))) break; seen.add(ekey(cur, nx)); prev = cur; cur = nx; }
      chains.push({ e, pts });
    }
  }
  // 单独的小环（没有断点的闭合路）
  for (const [id, v] of V) for (const [n, e] of v.adj) { if (seen.has(ekey(id, n))) continue; const pts = [id]; let prev = id, cur = n; seen.add(ekey(id, n)); while (cur !== id) { pts.push(cur); const c = V.get(cur); const nx = [...c.adj.keys()].find(k => k !== prev && !seen.has(ekey(cur, k))); if (nx == null) break; seen.add(ekey(cur, nx)); prev = cur; cur = nx; } pts.push(cur); chains.push({ e, pts }); }
  for (const c of chains) {
    let L = 0; for (let i = 1; i < c.pts.length; i++) { const a = V.get(c.pts[i - 1]), b = V.get(c.pts[i]); L += Math.hypot(b.x - a.x, b.z - a.z); }
    const ends = [V.get(c.pts[0]), V.get(c.pts[c.pts.length - 1])];
    if (L < 25 && ends.every(v => v.adj.size <= 1 && !v.exitEnd && !v.end)) continue;   // 剪剩下的碎段
    // 出口段：让出口那头在前面（pts[0] = 出口）
    if (V.get(c.pts[c.pts.length - 1]).exitEnd) c.pts.reverse();
    const ex = V.get(c.pts[0]).exitEnd ? V.get(c.pts[0]).exit : null;
    const pts = c.pts.map(id => { const v = V.get(id); const p = [r2(v.x), r2(v.z)]; if (ex && v.exitS != null) { p.push(r2(c.e.w + (ex.w - c.e.w) * (1 - smooth(0, 45, v.exitS)))); p.push(r2(1 - smooth(0, 25, v.exitS))); } return p; });
    roads.push({ id: tag('road', ID()), w: c.e.w, cls: c.e.cls, name: c.e.name, pts, ...(ex ? { exit: ex.name, exitY: ex.y } : {}) });
  }
  for (const [id, v] of V) if (v.adj.size >= 3) { let w = 0; for (const e of v.adj.values()) w = Math.max(w, e.w); junctions.push([r2(v.x), r2(v.z), 0, r2(w / 2 + 1.4)]); }
  console.log(JSON.stringify({ roadGraph: { verts: V.size, chains: roads.length, junctions: junctions.length, prunedVerts: pruned, exits: [...exitOf.values()].map(x => x.name) } }));
}
const roadPts = roads.flatMap(r => r.pts.map(p => [p[0], p[1], r.w]));
HOLD.nearRoad = (x, z, r) => nearRoad(x, z, r);
// 离某点最近的路中心点（地形压平用）：{ dist, x, z, w }
const nearRoadPt = (() => { const cell = 40, g = new Map(); for (const p of roadPts) { const k = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
  return (x, z, r = 20) => { let best = null; for (let X = Math.floor((x - r) / cell); X <= Math.floor((x + r) / cell); X++) for (let Z = Math.floor((z - r) / cell); Z <= Math.floor((z + r) / cell); Z++) for (const p of g.get(X + ',' + Z) || []) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < r && (!best || d < best.dist)) best = { dist: d, x: p[0], z: p[1], w: p[2] }; } return best; }; })();
const nearRoad = (() => { const cell = 40, g = new Map(); for (const p of roadPts) { const k = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
  return (x, z, r = 60) => { let best = 1e9; for (let X = Math.floor((x - r) / cell); X <= Math.floor((x + r) / cell); X++) for (let Z = Math.floor((z - r) / cell); Z <= Math.floor((z + r) / cell); Z++) for (const p of g.get(X + ',' + Z) || []) best = Math.min(best, Math.hypot(p[0] - x, p[1] - z) - p[2] / 2); return best; }; })();
// ---------------------------------------------------------------- 地表：林冠权重（0..1，离边 105–150 m 渐入，路两侧留出来）和牧场 / 农田
const vnoise = (x, z) => Math.sin(x * 0.051 + z * 0.033) * Math.sin(x * 0.021 - z * 0.047) * 0.6 + Math.sin(x * 0.13 - z * 0.11) * 0.4;
function cover(x, z, step) {
  const d = distOut(x, z);
  let fr = 0; for (const [a, b] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]]) fr += wooded(x + a, z + b) ? 0.2 : 0;
  const rd = nearRoad(x, z, 6 + step + 10);
  const clear = smooth(4 + step * 0.5, 10 + step, rd);
  const w = fr * smooth(105, 150, d) * clear;
  const f = !wooded(x, z) ? 1 : 0;
  return { w, f, ch: w * (15 + 4 * vnoise(x, z)) };
}
// ---------------------------------------------------------------- 地形环带（分块；近处 3 m 网格，越远越粗；块边带裙边）
const RING = [15, 35, 65, 105, 160, 240, 360, 520, 750, 1000, BAND];
const xs = [...RING.slice().reverse().map(r => R.x0 - r), R.x0]; for (let i = 1; i <= 10; i++) xs.push(R.x0 + i * 26); xs.push(...RING.map(r => R.x1 + r));
const zs = [...RING.slice().reverse().map(r => R.z0 - r), R.z0]; for (let i = 1; i <= 10; i++) zs.push(R.z0 + i * 31); zs.push(...RING.map(r => R.z1 + r));
const tiles = [];
for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
  const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1];
  if (x0 >= R.x0 && x1 <= R.x1 && z0 >= R.z0 && z1 <= R.z1) continue;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, d = distOut(cx, cz);
  const step = d < 20 ? 3 : d < 50 ? 5 : d < 110 ? 7.5 : d < 250 ? 15 : d < 600 ? 25 : 40;
  const nx = Math.max(2, Math.ceil((x1 - x0) / step)), nz = Math.max(2, Math.ceil((z1 - z0) / step));
  const h = [], cw = [], cf = [];
  for (let b = 0; b <= nz; b++) for (let a = 0; a <= nx; a++) { const x = x0 + (x1 - x0) * a / nx, z = z0 + (z1 - z0) * b / nz; const c = cover(x, z, step);
    // 路基：路面和两边各 1.6 m 压平到路中心的高度（低 5 cm），再往外 4.5 m 渐变回自然地形 —— 横坡上路边不再被地面盖住
    let hv = dh(x, z) + c.ch; const rr = nearRoadPt(x, z, 18 + step); if (rr) { const t = 1 - smooth(rr.w / 2 + 1.6, rr.w / 2 + 6 + step * 0.5, rr.dist); if (t > 0) hv += (dh(rr.x, rr.z) - 0.05 - hv) * t; }
    h.push(r2(hv)); cw.push(r2(c.w)); cf.push(c.f); }
  const id = tag('terrain', ID());
  tiles.push({ id, x0, z0, x1, z1, nx, nz, h, cw, cf, outer: [i === 0, j === 0, i === xs.length - 2, j === zs.length - 2] });
}
for (const r of roads) r.pts = r.pts.map(p => [p[0], p[1], r2(dh(p[0], p[1])), ...p.slice(2)]);
for (const j of junctions) j[2] = r2(dh(j[0], j[1]));
// ---------------------------------------------------------------- 铁路（NS Atlanta South District），压缩到环带里
const railPaths = [];
for (const w of rails) {
  const pts = []; let prev = null;
  const push = (x, z) => { const c = G.compress(x, z); if (!c) return; if (c[2] < 6 || c[2] > BAND - 10) { if (pts.length > 1) railPaths.push(pts.splice(0)); else pts.length = 0; return; } pts.push([c[0], c[1]]); };
  for (const p of w.loc) { if (prev) { const L = Math.hypot(p[0] - prev[0], p[1] - prev[1]), n = Math.ceil(L / 6); for (let k = 1; k <= n; k++) push(prev[0] + (p[0] - prev[0]) * k / n, prev[1] + (p[1] - prev[1]) * k / n); } else push(p[0], p[1]); prev = p; }
  if (pts.length > 1) railPaths.push(pts);
}
// 合并首尾相接的段，按弧长每 2 m 重采样，平滑；每 12 m 一个 id 段
function resample(pts, step) { const out = [pts[0]]; let acc = 0; for (let i = 1; i < pts.length; i++) { let [ax, az] = pts[i - 1]; const [bx, bz] = pts[i]; let L = Math.hypot(bx - ax, bz - az); while (acc + L >= step) { const t = (step - acc) / L; ax += (bx - ax) * t; az += (bz - az) * t; out.push([ax, az]); L = Math.hypot(bx - ax, bz - az); acc = 0; } acc += L; } return out; }
const railOut = [];
for (let pts of railPaths) {
  pts = resample(pts, 2); if (pts.length < 8) continue;
  for (let it = 0; it < 6; it++) pts = pts.map((p, i) => i === 0 || i === pts.length - 1 ? p : [(pts[i - 1][0] + p[0] * 2 + pts[i + 1][0]) / 4, (pts[i - 1][1] + p[1] * 2 + pts[i + 1][1]) / 4]);
  const segs = []; for (let i = 0; i < pts.length; i += 6) { const sp = pts.slice(i, i + 7); if (sp.length < 2) break; if (sp.some(p => inZone(p[0], p[1], 3))) { zoneSkipped++; continue; } segs.push({ id: tag('rail', ID()), pts: sp.map(p => [r2(p[0]), r2(p[1]), r2(dh(p[0], p[1]))]) }); }
  railOut.push(segs);
}
const railPts = railOut.flat().flatMap(s => s.pts);
const nearRail = (x, z) => { let b = 1e9; for (const p of railPts) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < b) b = d; } return Math.sqrt(b); };
// 铁路边的电报杆线（80 年代铁路沿线的木杆 + 横担），45 m 一根，偏到路基北 / 西侧 4.5 m
const poles = [];
for (const segs of railOut) { const pts = segs.flatMap(s => s.pts); let acc = 0; for (let i = 1; i < pts.length; i++) { acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (acc >= 45) { acc = 0; const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1], L = Math.hypot(dx, dz) || 1; const x = pts[i][0] - dz / L * 4.5, z = pts[i][1] + dx / L * 4.5; if (inZone(x, z, 2)) { zoneSkipped++; continue; } poles.push({ id: tag('pole', ID()), x: r2(x), z: r2(z), y: r2(dh(x, z)), yaw: r2(Math.atan2(dx, dz)) }); } } }
// ---------------------------------------------------------------- 玉米地：西 / 南侧开阔、平坦、离镇子最近的一块（36 × 24 m）
let corn = null;
{
  const cands = [];
  for (let z = R.z1 - 40; z < R.z1 + 70; z += 4) for (let x = R.x0 - 70; x < R.x1 + 10; x += 4) {
    const s = sideOf(x, z); if (!/^(S|SW|W)$/.test(s)) continue;
    const W2 = 18, H2 = 12; let ok = true, hs = [];
    for (let b = -H2; b <= H2 && ok; b += 6) for (let a = -W2; a <= W2 && ok; a += 6) { const px = x + a, pz = z + b; if (G.inside(px, pz) || distOut(px, pz) < 8 || distOut(px, pz) > 60 || wooded(px, pz) || nearRail(px, pz) < 14 || nearRoad(px, pz) < 5 || inZone(px, pz, 3)) ok = false; else hs.push(dh(px, pz)); }
    if (!ok) continue; const sp = Math.max(...hs) - Math.min(...hs); if (sp > 3.5) continue;
    cands.push({ x, z, d: Math.hypot(x, z - 18), sp });
  }
  cands.sort((a, b) => a.d - b.d);
  const c = cands[0];
  if (c) {
    const rows = [], W2 = 18, H2 = 12; let chunk = null;
    for (let a = -W2; a <= W2; a += 0.95) {   // 一垄（南北向）
      if (!chunk || a - chunk.a0 > 6) { chunk = { id: tag('corn', ID()), a0: a, p: [] }; rows.push(chunk); }
      for (let b = -H2; b <= H2; b += 0.7) { if (rnd() < 0.12) continue; const x = c.x + a + (rnd() - 0.5) * 0.15, z = c.z + b + (rnd() - 0.5) * 0.2; chunk.p.push([r2(x), r2(z), r2(dh(x, z)), r2(1.7 + rnd() * 0.7), Math.floor(rnd() * 4)]); }
    }
    corn = { x: c.x, z: c.z, w: W2 * 2, d: H2 * 2, chunks: rows.map(r => ({ id: r.id, p: r.p })) };
  }
}
const inCorn = (x, z, m = 3) => corn && Math.abs(x - corn.x) < corn.w / 2 + m && Math.abs(z - corn.z) < corn.d / 2 + m;
// ---------------------------------------------------------------- 水塔：开阔地的最高处（离边 25–90 m，西 / 南 / 东南），周围 22 m 内不能有林子（第 2 版立在林子里，树干穿过塔腿）
let waterTower = null;
const openAround = (x, z, r) => { for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; if (wooded(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false; } return !wooded(x, z); };
{
  let best = null;
  for (let z = R.z0 - 90; z < R.z1 + 95; z += 5) for (let x = R.x0 - 95; x < R.x1 + 95; x += 5) {
    if (G.inside(x, z)) continue; const d = distOut(x, z); if (d < 25 || d > 90) continue;
    if (!/^(S|SW|W|SE)$/.test(sideOf(x, z)) || !openAround(x, z, 22) || !openAround(x, z, 12) || nearRail(x, z) < 20 || nearRoad(x, z) < 12 || inCorn(x, z, 12) || inZone(x, z, 6)) continue;
    const v = dh(x, z) - d * 0.02; if (!best || v > best.v) best = { x, z, v };
  }
  if (best) waterTower = { id: tag('waterTower', ID()), x: best.x, z: best.z, y: r2(dh(best.x, best.z)), h: 30 };
}
// ---------------------------------------------------------------- 电台塔（OSM：WJGA-FM (Jackson)，红色航空障碍灯），压到环带外缘
const radio = [];
for (const p of osm.pois) { if (p.tags.man_made !== 'tower' && p.tags.man_made !== 'mast') continue; const [x, z] = geo.toLocal(p.lat, p.lon); const c = G.compress(x, z); if (!c || c[2] < 40 || c[2] > BAND - 20) continue; const px = c[0], pz = c[1]; if (inZone(px, pz, 4)) { zoneSkipped++; continue; } radio.push({ id: tag('radio', ID()), name: p.tags.name || p.tags['tower:type'] || 'tower', osm: p.id, x: r2(px), z: r2(pz), y: r2(dh(px, pz)), h: p.tags.name ? 46 : 34, realM: Math.round(c[3]) }); }
// ---------------------------------------------------------------- 树（远景替身，只到离边 TREE_D；再远是林冠地形）
const trees = [];
const near = (list, x, z, r) => list.some(t => Math.abs(t[0] - x) < r && Math.abs(t[1] - z) < r);
for (let z = R.z0 - TREE_D + 2; z < R.z1 + TREE_D - 2; z += 6) for (let x = R.x0 - TREE_D + 2; x < R.x1 + TREE_D - 2; x += 6) {
  const jx = x + (rnd() - 0.5) * 5.4, jz = z + (rnd() - 0.5) * 5.4, roll = rnd(), kroll = rnd(), hroll = rnd();
  if (G.inside(jx, jz)) continue; const d = distOut(jx, jz); if (d < 6 || d > TREE_D - 3) continue;
  const w = wooded(jx, jz);
  const p = (w ? (d < 12 ? 0.55 : 0.9) : 0.03) * (1 - 0.45 * smooth(115, TREE_D, d));
  if (roll > p) continue;
  if (nearRail(jx, jz) < 9 || nearRoad(jx, jz, 12) < 3 || inCorn(jx, jz) || (waterTower && Math.hypot(jx - waterTower.x, jz - waterTower.z) < 20) || radio.some(r => Math.hypot(jx - r.x, jz - r.z) < 8)) continue;
  if (inZone(jx, jz, 4)) { zoneSkipped++; continue; }
  const north = jz < -40;
  const kind = north ? (kroll < 0.45 ? 0 : kroll < 0.7 ? 1 : kroll < 0.88 ? 2 : 3) : (kroll < 0.3 ? 0 : kroll < 0.42 ? 1 : kroll < 0.75 ? 2 : 3);
  const h = (kind < 2 ? 13 : 11) + hroll * 9;
  trees.push([r1(jx), r1(jz), r1(dh(jx, jz)), r1(h), kind, tag('tree', ID())]);
}
const DATA = {
  version: 1,
  sources: {
    elevation: 'USGS 3D Elevation Program (3DEP), The National Map Elevation ImageServer exportImage, bbox ' + BBOX.join(',') + ' (public domain)',
    osm: '© OpenStreetMap contributors, ODbL 1.0 — Overpass extract ' + (osm.meta.timestamp_osm_base || '') + ' (railway=rail NS Atlanta South District, waterway=stream, man_made=tower WJGA-FM)',
    anchor: ANCHOR, mapping: 'outside R: 1:1 real scale to ' + BAND + ' m (no compression), elevation ×' + VEX + ' relative to the nearest R edge point; canopy = terrain raised 11–19 m where wooded beyond 105–150 m',
  },
  R, D, BAND, kinds, nid,
  tiles, rail: railOut, poles, corn, waterTower, radio, trees, roads, junctions,
};
const js = '// 自动生成：tools/world/build_far.js（不要手改）。数据来源见 FAR.sources。\nexport const FAR = ' + JSON.stringify(DATA) + ';\n';
fs.writeFileSync(OUT, js);
console.log(JSON.stringify({ out: OUT, bytes: js.length, tiles: tiles.length, verts: tiles.reduce((s, t) => s + t.h.length, 0), trees: trees.length, railSegs: railOut.flat().length, railM: Math.round(railPts.length * 2), poles: poles.length, corn: corn && { x: corn.x, z: corn.z, plants: corn.chunks.reduce((s, c) => s + c.p.length, 0), chunks: corn.chunks.length }, waterTower, radio, kinds, zones: !!zones, zoneSkipped, demRange: [dem.min, dem.max] }, null, 1));
