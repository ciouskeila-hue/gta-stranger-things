// 裆部中缝修复（穿裤子的 Mixamo 角色）：
//   自动绑骨把身体中线两侧的顶点硬分给 LeftUpLeg / RightUpLeg，腿一分开中缝的一排三角形就被扯开。
//   weightsmooth.js 的 SKIRT 模式是给裙子 / 病号服用的（整片大腿内侧交给骨盆），用在裤子上坐下 / 弯腰会更糟。
//   这里只动中缝：找出三个顶点主骨跨左右大腿的三角形 → 以它们的顶点为种子，沿网格往外扩 RINGS 圈，
//   圈内按离种子的圈数渐弱做拉普拉斯平滑（左右腿权重在缝上变成一半一半，缝顶再给一点 Hips）。
//   node crotchfix.js <in.glb> <out.glb>   env RINGS=4 ITERS=30 HIPS=0.25
const fs = require('fs');
const [IN, OUT] = process.argv.slice(2);
const RINGS = +(process.env.RINGS || 4), ITERS = +(process.env.ITERS || 30), HIPSK = +(process.env.HIPS ?? 0.25);
const buf = Buffer.from(fs.readFileSync(IN));
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView]; return { a, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride: bv.byteStride, ct: a.componentType }; };
const skin = J.skins[0], names = skin.joints.map(j => J.nodes[j].name.replace(/^mixamorig:?/, ''));
// 骨头名可以用环境变量换（逗号分隔）：Mixamo 默认 LeftUpLeg / RightUpLeg / Hips；
//   人群扫描模型（carla / eric / claudia，88 骨）用 LBONES=upperleg_l,upperleg_twist_l RBONES=upperleg_r,upperleg_twist_r HIPBONE=hip
const LSET = new Set((process.env.LBONES || 'LeftUpLeg').split(',').map(n => names.indexOf(n)).filter(i => i >= 0));
const RSET = new Set((process.env.RBONES || 'RightUpLeg').split(',').map(n => names.indexOf(n)).filter(i => i >= 0));
const HIPS = names.indexOf(process.env.HIPBONE || 'Hips');
if (!LSET.size || !RSET.size || HIPS < 0) { console.error('bones not found', { L: [...LSET], R: [...RSET], HIPS, sample: names.slice(0, 12) }); process.exit(1); }
const prim = J.meshes[0].primitives[0];
const PA = acc(prim.attributes.POSITION), JJ = acc(prim.attributes.JOINTS_0), WW = acc(prim.attributes.WEIGHTS_0), IA = acc(prim.indices);
const n = PA.a.count, ps = PA.stride || 12, jsz = JJ.ct === 5121 ? 1 : 2, js = JJ.stride || 4 * jsz, ws = WW.stride || 16;
const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = BIN.readFloatLE(PA.off + i * ps + k * 4);
const rdJ = (i, k) => jsz === 1 ? BIN.readUInt8(JJ.off + i * js + k) : BIN.readUInt16LE(JJ.off + i * js + k * 2);
const W = Array.from({ length: n }, (_, i) => { const m = new Map(); for (let k = 0; k < 4; k++) { const w = BIN.readFloatLE(WW.off + i * ws + k * 4); if (w > 0) m.set(rdJ(i, k), (m.get(rdJ(i, k)) || 0) + w); } return m; });
const dom = i => { let b = -1, bw = -1; for (const [j, w] of W[i]) if (w > bw) { bw = w; b = j; } return b; };
const isz = { 5121: 1, 5123: 2, 5125: 4 }[IA.ct], rd = isz === 4 ? o => BIN.readUInt32LE(o) : isz === 2 ? o => BIN.readUInt16LE(o) : o => BIN.readUInt8(o);
const idx = new Uint32Array(IA.a.count); for (let i = 0; i < IA.a.count; i++) idx[i] = rd(IA.off + i * isz);
// 按位置焊接（UV 接缝处的重复顶点算同一个点，权重一起改）
const key = i => Math.round(pos[i * 3] * 2e4) + ',' + Math.round(pos[i * 3 + 1] * 2e4) + ',' + Math.round(pos[i * 3 + 2] * 2e4);
const grp = new Map(); for (let i = 0; i < n; i++) { const k = key(i); if (!grp.has(k)) grp.set(k, []); grp.get(k).push(i); }
const rep = new Int32Array(n); for (const g of grp.values()) for (const i of g) rep[i] = g[0];
const adj = new Map(); for (const g of grp.values()) adj.set(g[0], new Set());
for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[idx[t + e]], b = rep[idx[t + (e + 1) % 3]]; if (a !== b) { adj.get(a).add(b); adj.get(b).add(a); } }
// 种子：跨左右大腿的三角形的顶点
const ring = new Map(); let seedTris = 0;
for (let t = 0; t < idx.length; t += 3) {
  const d = [dom(idx[t]), dom(idx[t + 1]), dom(idx[t + 2])];
  if (d.some(b => LSET.has(b)) && d.some(b => RSET.has(b))) { seedTris++; for (let e = 0; e < 3; e++) ring.set(rep[idx[t + e]], 0); }
}
// 往外扩 RINGS 圈（只扩到主骨是大腿 / 骨盆的顶点，不会顺着网格爬到手上）
let front = [...ring.keys()];
for (let r = 1; r <= RINGS; r++) {
  const nx = [];
  for (const v of front) for (const u of adj.get(v)) if (!ring.has(u) && (LSET.has(dom(u)) || RSET.has(dom(u)) || dom(u) === HIPS)) { ring.set(u, r); nx.push(u); }
  front = nx;
}
const zone = new Map([...ring].map(([v, r]) => [v, 1 - r / (RINGS + 1)]));
let cur = new Map([...adj.keys()].map(v => [v, new Map(W[v])]));
for (let it = 0; it < ITERS; it++) {
  const nx = new Map();
  for (const [v, z] of zone) {
    const nb = adj.get(v); if (!nb.size) continue;
    const avg = new Map(); for (const u of nb) for (const [j, w] of cur.get(u)) avg.set(j, (avg.get(j) || 0) + w / nb.size);
    const a = 0.5 * z, m = new Map();
    for (const [j, w] of cur.get(v)) m.set(j, w * (1 - a));
    for (const [j, w] of avg) m.set(j, (m.get(j) || 0) + w * a);
    nx.set(v, m);
  }
  for (const [v, m] of nx) cur.set(v, m);
}
// 缝上（第 0、1 圈）再给一点 Hips：骨盆带着裆部，左右腿各拉一半时不会被撕开
if (HIPSK > 0) for (const [v, r] of ring) if (r <= 1) {
  const m = cur.get(v), s = HIPSK * (r === 0 ? 1 : 0.5);
  for (const [j, w] of m) m.set(j, w * (1 - s));
  m.set(HIPS, (m.get(HIPS) || 0) + s);
}
let changed = 0;
for (const v of zone.keys()) {
  const e = [...cur.get(v)].filter(([, w]) => w > 0.01).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s = e.reduce((a, [, w]) => a + w, 0);
  for (const i of grp.get(key(v))) {
    for (let k = 0; k < 4; k++) {
      const [j, w] = e[k] || [0, 0];
      if (jsz === 1) BIN.writeUInt8(j, JJ.off + i * js + k); else BIN.writeUInt16LE(j, JJ.off + i * js + k * 2);
      BIN.writeFloatLE(w / s, WW.off + i * ws + k * 4);
    }
    changed++;
  }
}
fs.writeFileSync(OUT, buf);
console.log(JSON.stringify({ seedTris, seedVerts: [...ring.values()].filter(r => r === 0).length, zoneVerts: zone.size, changed, rings: RINGS, iters: ITERS, hips: HIPSK }));
