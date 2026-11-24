// 找跨左右大腿的三角形（三个顶点的主骨分别是 LeftUpLeg / RightUpLeg）：位置、边长、和裆部的距离
//   node crotch_probe.js <in.glb>
const fs = require('fs');
const IN = process.argv[2];
const buf = fs.readFileSync(IN);
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView]; return { a, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride: bv.byteStride, ct: a.componentType }; };
const skin = J.skins[0], names = skin.joints.map(j => J.nodes[j].name.replace(/^mixamorig:?/, ''));
const prim = J.meshes[0].primitives[0];
const PA = acc(prim.attributes.POSITION), JJ = acc(prim.attributes.JOINTS_0), WW = acc(prim.attributes.WEIGHTS_0), IA = acc(prim.indices);
const n = PA.a.count, ps = PA.stride || 12, jsz = JJ.ct === 5121 ? 1 : 2, js = JJ.stride || 4 * jsz, ws = WW.stride || 16;
const pos = i => [0, 1, 2].map(k => BIN.readFloatLE(PA.off + i * ps + k * 4));
const rdJ = (i, k) => jsz === 1 ? BIN.readUInt8(JJ.off + i * js + k) : BIN.readUInt16LE(JJ.off + i * js + k * 2);
const dom = i => { let b = -1, bw = -1; for (let k = 0; k < 4; k++) { const w = BIN.readFloatLE(WW.off + i * ws + k * 4); if (w > bw) { bw = w; b = rdJ(i, k); } } return names[b]; };
const isz = { 5121: 1, 5123: 2, 5125: 4 }[IA.ct], rd = isz === 4 ? o => BIN.readUInt32LE(o) : isz === 2 ? o => BIN.readUInt16LE(o) : o => BIN.readUInt8(o);
const idx = []; for (let i = 0; i < IA.a.count; i++) idx.push(rd(IA.off + i * isz));
let ymin = 1e9, ymax = -1e9; for (let i = 0; i < n; i++) { const y = pos(i)[1]; ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
const H = ymax - ymin;
const bad = [];
for (let t = 0; t < idx.length; t += 3) {
  const d = [idx[t], idx[t + 1], idx[t + 2]].map(dom);
  if (!(d.includes('LeftUpLeg') && d.includes('RightUpLeg'))) continue;
  const p = [idx[t], idx[t + 1], idx[t + 2]].map(pos);
  const L = [0, 1, 2].map(e => Math.hypot(...[0, 1, 2].map(k => p[e][k] - p[(e + 1) % 3][k])));
  const c = [0, 1, 2].map(k => (p[0][k] + p[1][k] + p[2][k]) / 3);
  bad.push({ t, maxL: Math.max(...L) / H, c: [c[0] / H, (c[1] - ymin) / H, c[2] / H] });
}
const hist = {}; for (const b of bad) { const k = b.maxL.toFixed(2); hist[k] = (hist[k] || 0) + 1; }
const xs = bad.map(b => b.c[0]), ys = bad.map(b => b.c[1]), zs = bad.map(b => b.c[2]);
const rng = a => a.length ? [Math.min(...a).toFixed(3), Math.max(...a).toFixed(3)] : null;
// 同一高度带里所有三角形的典型边长（对比用）
let sum = 0, cnt = 0; for (let t = 0; t < idx.length; t += 3) { const p = [idx[t], idx[t + 1], idx[t + 2]].map(pos); const cy = (p[0][1] + p[1][1] + p[2][1]) / 3; if (Math.abs((cy - ymin) / H - 0.4) < 0.05) { sum += Math.hypot(...[0, 1, 2].map(k => p[0][k] - p[1][k])); cnt++; } }
console.log(JSON.stringify({ H: +H.toFixed(3), units: 'fraction of height', count: bad.length, x: rng(xs), y: rng(ys), z: rng(zs), maxEdgeHist: hist, typicalEdgeAt0p4: +(sum / cnt / H).toFixed(4) }));
