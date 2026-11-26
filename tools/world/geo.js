// tools/world/geo.js — 真实世界 → 游戏坐标的映射（共用）
//   1) 经纬度 → 以锚点为原点的米（等距圆柱近似，x 东、z 南，和游戏一致），可选旋转 rot（弧度，绕 y）
//   2) 游戏地图本体（buildTown 的地面 R = x[−30, 230] × z[−250, 60]）里面是手搭的霍金斯，真实数据只用在 R 外面：
//      R 外一点到 R 的最近边界点 b，离开距离 d（真实米）压缩成 d' = D·(1 − e^(−d/D))，方向不变。
//      近处几乎 1:1，远处（几公里）被压进 D 米的环带，镜头远裁剪面（260 m）以内看得到山脊线。
const fs = require('fs'), path = require('path');
const R = { x0: -30, x1: 230, z0: -250, z1: 60 };
// 第二版：不再压缩，R 外按真实 1:1（D 取极大值，compress / expand 退化成恒等映射；第一版是 D = 105，几公里压进 105 m，近处全平、起伏挤在外缘）
const D = 1e7;
const M_LAT = 110574, mLon = lat => 111320 * Math.cos(lat * Math.PI / 180);
function makeGeo(anchor) {
  const { lat0, lon0, rot = 0, ox = 0, oz = 0 } = anchor;   // (ox, oz)：锚点对应的游戏坐标
  const c = Math.cos(rot), s = Math.sin(rot), ml = mLon(lat0);
  const toLocal = (lat, lon) => { const e = (lon - lon0) * ml, n = (lat - lat0) * M_LAT; const x = e, z = -n; return [ox + x * c - z * s, oz + x * s + z * c]; };
  const toLatLon = (x, z) => { x -= ox; z -= oz; const lx = x * c + z * s, lz = -x * s + z * c; return [lat0 - lz / M_LAT, lon0 + lx / ml]; };
  return { toLocal, toLatLon };
}
const clampR = (x, z) => [Math.max(R.x0, Math.min(R.x1, x)), Math.max(R.z0, Math.min(R.z1, z))];
const inside = (x, z) => x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1;
// 真实（已换成游戏朝向的米）→ 游戏：R 内返回 null
function compress(x, z) { if (inside(x, z)) return null; const [bx, bz] = clampR(x, z); const dx = x - bx, dz = z - bz, d = Math.hypot(dx, dz); if (d < 1e-6) return [bx, bz, 0, 0]; const d2 = D * (1 - Math.exp(-d / D)); return [bx + dx / d * d2, bz + dz / d * d2, d2, d]; }
// 游戏 → 真实（只对 R 外、离边界 < D 的点）
function expand(x, z) { const [bx, bz] = clampR(x, z); const dx = x - bx, dz = z - bz, d2 = Math.hypot(dx, dz); if (d2 < 1e-6) return [bx, bz, 0]; const d = -D * Math.log(Math.max(1e-6, 1 - Math.min(d2, D * 0.999) / D)); return [bx + dx / d2 * d, bz + dz / d2 * d, d]; }
// USGS 3DEP 导出的 GeoTIFF（未压缩 float32，单条带或多条带）
function readTiff(file, bbox) {
  const b = fs.readFileSync(file); const le = b.toString('ascii', 0, 2) === 'II';
  const u16 = o => le ? b.readUInt16LE(o) : b.readUInt16BE(o), u32 = o => le ? b.readUInt32LE(o) : b.readUInt32BE(o);
  const ifd = u32(4), n = u16(ifd), tags = {};
  for (let i = 0; i < n; i++) { const o = ifd + 2 + i * 12, tag = u16(o), type = u16(o + 2), cnt = u32(o + 4); const sz = { 3: 2, 4: 4 }[type] || 4; let vals = []; const at = cnt * sz <= 4 ? o + 8 : u32(o + 8); for (let k = 0; k < Math.min(cnt, 4096); k++) vals.push(type === 3 ? u16(at + k * 2) : u32(at + k * 4)); tags[tag] = vals; }
  const W = tags[256][0], H = tags[257][0], offs = tags[273], rps = (tags[278] || [H])[0], comp = (tags[259] || [1])[0], fmt = (tags[339] || [1])[0], bps = (tags[258] || [32])[0];
  if (comp !== 1 || fmt !== 3 || bps !== 32) throw new Error(`unsupported tiff comp=${comp} fmt=${fmt} bps=${bps}`);
  const data = new Float32Array(W * H);
  const rd = o => le ? b.readFloatLE(o) : b.readFloatBE(o);
  if (tags[324]) {   // 分块（tiled）
    const tw = tags[322][0], th = tags[323][0], toffs = tags[324], tx = Math.ceil(W / tw);
    for (let t = 0; t < toffs.length; t++) { const c0 = (t % tx) * tw, r0 = Math.floor(t / tx) * th; for (let r = 0; r < th; r++) for (let x = 0; x < tw; x++) { const X = c0 + x, Y = r0 + r; if (X < W && Y < H) data[Y * W + X] = rd(toffs[t] + (r * tw + x) * 4); } }
  } else for (let si = 0; si < offs.length; si++) for (let r = 0; r < rps && si * rps + r < H; r++) for (let x = 0; x < W; x++) { const i = (si * rps + r) * W + x; data[i] = rd(offs[si] + (r * W + x) * 4); }
  const [w0, s0, e0, n0] = bbox;
  const sample = (lat, lon) => { const fx = (lon - w0) / (e0 - w0) * W - 0.5, fy = (n0 - lat) / (n0 - s0) * H - 0.5; const x0 = Math.max(0, Math.min(W - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(H - 2, Math.floor(fy))); const tx = Math.max(0, Math.min(1, fx - x0)), ty = Math.max(0, Math.min(1, fy - y0)); const g = (x, y) => data[y * W + x]; return (g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx) * (1 - ty) + (g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx) * ty; };
  let mn = 1e9, mx = -1e9; for (const v of data) { if (v > -1000) { mn = Math.min(mn, v); mx = Math.max(mx, v); } }
  return { W, H, sample, min: mn, max: mx };
}
function loadOSM(file) { const d = JSON.parse(fs.readFileSync(file, 'utf8')); const nodes = new Map(); for (const e of d.elements) if (e.type === 'node') nodes.set(e.id, e); const ways = d.elements.filter(e => e.type === 'way').map(w => ({ id: w.id, tags: w.tags || {}, pts: (w.nodes || []).map(id => nodes.get(id)).filter(Boolean).map(p => [p.lat, p.lon]) })); const pois = d.elements.filter(e => e.type === 'node' && e.tags); return { ways, pois, meta: d.osm3s || {} }; }
module.exports = { R, D, makeGeo, compress, expand, inside, clampR, readTiff, loadOSM };
