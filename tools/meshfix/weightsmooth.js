// Zone weight smoothing for T-pose Mixamo characters in loose clothing (gown/dress).
//   node weightsmooth.js <in.glb> <out.glb>   env ITERS=40 SKIRT=1 SHOULDER=1
// Laplacian-smooths skin weights over the welded mesh graph inside zones where hard bone borders tear:
//   shoulder band (around each upper-arm joint), underarm/side panel, and the gown hem between the legs.
// Outside the zones weights are pinned, so the blend fades in. Hem also gets a Hips share toward the centre line,
// so the cloth between the legs follows the pelvis instead of splitting left/right. Max 4 influences, normalized.
const fs = require('fs');
const [IN, OUT] = process.argv.slice(2);
const ITERS = +(process.env.ITERS || 40);
const buf = Buffer.from(fs.readFileSync(IN));
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView]; return { a, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride: bv.byteStride, ct: a.componentType }; };
const skin = J.skins[0], names = skin.joints.map(j => J.nodes[j].name.replace(/^mixamorig:?/, ''));
const ib = acc(skin.inverseBindMatrices);
const jp = names.map((_, j) => {
  const m = [...Array(16)].map((_, k) => BIN.readFloatLE(ib.off + j * 64 + k * 4));
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const inv = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
  const t = [m[12], m[13], m[14]];
  return [-(inv[0] * t[0] + inv[1] * t[1] + inv[2] * t[2]), -(inv[3] * t[0] + inv[4] * t[1] + inv[5] * t[2]), -(inv[6] * t[0] + inv[7] * t[1] + inv[8] * t[2])];
});
const ji = n => names.indexOf(n), P = n => jp[ji(n)];
const H = P('Head')[1] - Math.min(P('LeftFoot')[1], P('RightFoot')[1]);   // foot→head in GLB units
const armL = P('LeftArm'), armR = P('RightArm'), hips = P('Hips'), kneeY = (P('LeftLeg')[1] + P('RightLeg')[1]) / 2;
const shX = (Math.abs(armL[0]) + Math.abs(armR[0])) / 2, shY = (armL[1] + armR[1]) / 2;
const elX = (Math.abs(P('LeftForeArm')[0]) + Math.abs(P('RightForeArm')[0])) / 2;
const HIPS = ji('Hips');
const prim = J.meshes[0].primitives[0];
const PA = acc(prim.attributes.POSITION), JJ = acc(prim.attributes.JOINTS_0), WW = acc(prim.attributes.WEIGHTS_0), IA = acc(prim.indices);
const n = PA.a.count, ps = PA.stride || 12, jsz = JJ.ct === 5121 ? 1 : 2, js = JJ.stride || 4 * jsz, ws = WW.stride || 16;
const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = BIN.readFloatLE(PA.off + i * ps + k * 4);
const rdJ = (i, k) => jsz === 1 ? BIN.readUInt8(JJ.off + i * js + k) : BIN.readUInt16LE(JJ.off + i * js + k * 2);
const W = Array.from({ length: n }, (_, i) => { const m = new Map(); for (let k = 0; k < 4; k++) { const w = BIN.readFloatLE(WW.off + i * ws + k * 4); if (w > 0) m.set(rdJ(i, k), (m.get(rdJ(i, k)) || 0) + w); } return m; });
const isz = { 5121: 1, 5123: 2, 5125: 4 }[IA.ct], rd = isz === 4 ? o => BIN.readUInt32LE(o) : isz === 2 ? o => BIN.readUInt16LE(o) : o => BIN.readUInt8(o);
const idx = new Uint32Array(IA.a.count); for (let i = 0; i < IA.a.count; i++) idx[i] = rd(IA.off + i * isz);
// weld
const key = i => Math.round(pos[i * 3] * 2e4) + ',' + Math.round(pos[i * 3 + 1] * 2e4) + ',' + Math.round(pos[i * 3 + 2] * 2e4);
const grp = new Map(); for (let i = 0; i < n; i++) { const k = key(i); if (!grp.has(k)) grp.set(k, []); grp.get(k).push(i); }
const rep = new Int32Array(n); for (const g of grp.values()) for (const i of g) rep[i] = g[0];
const reps = [...grp.values()].map(g => g[0]);
const adj = new Map(reps.map(r => [r, new Set()]));
for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[idx[t + e]], b = rep[idx[t + (e + 1) % 3]]; if (a !== b) { adj.get(a).add(b); adj.get(b).add(a); } }
// zone strength 0..1 (smoothstep fades so the blend has no hard border)
const ss = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const zone = new Float32Array(n), hem = new Float32Array(n);
for (const r of reps) {
  const x = pos[r * 3], y = pos[r * 3 + 1], z = pos[r * 3 + 2], ax = Math.abs(x);
  let s = 0;
  if (process.env.SHOULDER !== '0') {
    // shoulder ball: around the upper-arm joint
    const a = x > 0 ? armL : armR; const d = Math.hypot(x - (x > 0 ? Math.abs(a[0]) : -Math.abs(a[0])), y - a[1], z - a[2]);
    s = Math.max(s, 1 - ss(0.07 * H, 0.13 * H, d));
    // side panel under the arm (sleeve underside ↔ gown side), from armpit down to the waist
    if (ax > shX * 0.55 && ax < elX * 1.05 && y < shY + 0.01 * H && y > hips[1] - 0.02 * H) s = Math.max(s, ss(shX * 0.55, shX * 0.85, ax) * (1 - ss(elX * 0.85, elX * 1.05, ax)) * ss(hips[1] - 0.02 * H, hips[1] + 0.06 * H, y));
  }
  if (process.env.SKIRT !== '0') {
    // gown hem between the legs: centre band from crotch down to just above the knees
    const crotch = hips[1] - 0.06 * H;
    if (y < crotch + 0.04 * H && y > kneeY + 0.03 * H) { const h = (1 - ss(0.04 * H, 0.09 * H, ax)) * ss(kneeY + 0.03 * H, kneeY + 0.1 * H, y); hem[r] = h; s = Math.max(s, h); }
  }
  for (const i of grp.get(key(r))) { zone[i] = s; }
}
// Laplacian smoothing inside zones
let cur = new Map(reps.map(r => [r, new Map(W[r])]));
const zr = reps.filter(r => zone[r] > 0.01);
for (let it = 0; it < ITERS; it++) {
  const nx = new Map();
  for (const r of zr) {
    const nb = adj.get(r); if (!nb.size) continue;
    const avg = new Map(); for (const u of nb) for (const [j, w] of cur.get(u)) avg.set(j, (avg.get(j) || 0) + w / nb.size);
    const a = 0.5 * zone[r], m = new Map();
    for (const [j, w] of cur.get(r)) m.set(j, w * (1 - a));
    for (const [j, w] of avg) m.set(j, (m.get(j) || 0) + w * a);
    nx.set(r, m);
  }
  for (const [r, m] of nx) cur.set(r, m);
}
// hem: give the centre a Hips share (pelvis carries the cloth between the legs)
let hemV = 0;
for (const r of reps) if (hem[r] > 0.01) {
  const m = cur.get(r), share = 0.55 * hem[r];
  for (const [j, w] of m) m.set(j, w * (1 - share));
  m.set(HIPS, (m.get(HIPS) || 0) + share); hemV++;
}
// write back (top 4, prune, normalize), same weights for every welded copy
let changed = 0;
for (const r of reps) {
  if (zone[r] <= 0.01) continue;
  let e = [...cur.get(r)].filter(([, w]) => w > 0.01).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s = e.reduce((a, [, w]) => a + w, 0);
  for (const i of grp.get(key(r))) {
    for (let k = 0; k < 4; k++) {
      const [j, w] = e[k] || [0, 0];
      if (jsz === 1) BIN.writeUInt8(j, JJ.off + i * js + k); else BIN.writeUInt16LE(j, JJ.off + i * js + k * 2);
      BIN.writeFloatLE(w / s, WW.off + i * ws + k * 4);
    }
    changed++;
  }
}
fs.writeFileSync(OUT, buf);
console.log(JSON.stringify({ H: +H.toFixed(3), shX: +shX.toFixed(3), shY: +shY.toFixed(3), elX: +elX.toFixed(3), hipsY: +hips[1].toFixed(3), kneeY: +kneeY.toFixed(3), zoneVerts: zr.length, hemV, changed, iters: ITERS }));
