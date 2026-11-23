// Skin-weight audit / repair for Mixamo-rigged GLBs (bind pose).
//   node weightfix.js audit <in.glb>
//   node weightfix.js fix <in.glb> <out.glb>
// A weight is "far" when the vertex is much farther from that bone's segment than from the nearest segment of any
// bone in the same limb chain. Far weight is removed and handed to the nearest legit bone, then weights are smoothed
// over the mesh (only around changed vertices, welded across UV seams) so no crease appears. Max 4 influences, normalized.
const fs = require('fs');
const [MODE, IN, OUT] = process.argv.slice(2);
const buf = Buffer.from(fs.readFileSync(IN));
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView]; return { a, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride: bv.byteStride, ct: a.componentType }; };
const skin = J.skins[0], names = skin.joints.map(j => J.nodes[j].name.replace(/^mixamorig:?/, ''));
const NJ = names.length;
const ib = acc(skin.inverseBindMatrices);
const jp = names.map((_, j) => {
  const m = [...Array(16)].map((_, k) => BIN.readFloatLE(ib.off + j * 64 + k * 4));
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const inv = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
  const t = [m[12], m[13], m[14]];
  return [-(inv[0] * t[0] + inv[1] * t[1] + inv[2] * t[2]), -(inv[3] * t[0] + inv[4] * t[1] + inv[5] * t[2]), -(inv[6] * t[0] + inv[7] * t[1] + inv[8] * t[2])];
});
// parent / children inside the skin
const nodeToJ = new Map(skin.joints.map((n, j) => [n, j]));
const parent = new Array(NJ).fill(-1), kids = names.map(() => []);
skin.joints.forEach((n, j) => { for (const c of J.nodes[n].children || []) if (nodeToJ.has(c)) { parent[nodeToJ.get(c)] = j; kids[j].push(nodeToJ.get(c)); } });
// bone segment: joint → average of children (leaf: extend along parent direction by 60% of parent length)
const seg = names.map((_, j) => {
  const a = jp[j];
  if (kids[j].length) { const b = [0, 1, 2].map(k => kids[j].reduce((s, c) => s + jp[c][k], 0) / kids[j].length); return [a, b]; }
  const p = parent[j] >= 0 ? jp[parent[j]] : a; return [a, [0, 1, 2].map(k => a[k] + (a[k] - p[k]) * 0.6)];
});
const dseg = (p, j) => { const [a, b] = seg[j]; const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]; const L = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2; const t = L > 1e-12 ? Math.max(0, Math.min(1, (ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / L)) : 0; return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t); };
// height scale
const ys = jp.map(p => p[1]); const H = Math.max(...ys) - Math.min(...ys);
// bones we never weight to (end markers)
const dead = names.map(n => /_End$|Top_End|HeadTop/.test(n));
// skin chains: a weight to bone j is legit only if j is "near" relative to the closest bone
const FAR = 0.085 * H;          // absolute slack (≈ 13 cm on a 1.5 m kid)
const REL = 2.2;                // or more than 2.2× the nearest distance
let report = { H: +H.toFixed(4), bones: NJ, prims: 0, verts: 0, far: 0, farW: 0, byBone: {}, deadW: 0 };
const prims = [];
for (const mesh of J.meshes) for (const prim of mesh.primitives) {
  if (prim.attributes.JOINTS_0 == null) continue;
  const P = acc(prim.attributes.POSITION), JJ = acc(prim.attributes.JOINTS_0), WW = acc(prim.attributes.WEIGHTS_0);
  const n = P.a.count, ps = P.stride || 12;
  const jsz = JJ.ct === 5121 ? 1 : 2, js = JJ.stride || 4 * jsz, ws = WW.stride || 16;
  if (WW.ct !== 5126) { console.log('skip: weight type', WW.ct); continue; }
  const pos = new Float32Array(n * 3), jo = new Uint16Array(n * 4), we = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = BIN.readFloatLE(P.off + i * ps + k * 4);
    for (let k = 0; k < 4; k++) { jo[i * 4 + k] = jsz === 1 ? BIN.readUInt8(JJ.off + i * js + k) : BIN.readUInt16LE(JJ.off + i * js + k * 2); we[i * 4 + k] = BIN.readFloatLE(WW.off + i * ws + k * 4); }
  }
  const idx = prim.indices != null ? (() => { const I = acc(prim.indices); const out = new Uint32Array(I.a.count); for (let i = 0; i < I.a.count; i++) out[i] = I.ct === 5125 ? BIN.readUInt32LE(I.off + i * 4) : I.ct === 5123 ? BIN.readUInt16LE(I.off + i * 2) : BIN.readUInt8(I.off + i); return out; })() : Uint32Array.from({ length: n }, (_, i) => i);
  prims.push({ P, JJ, WW, n, ps, js, jsz, ws, pos, jo, we, idx });
  report.prims++; report.verts += n;
}
// classify
const farMask = [];
for (const pr of prims) {
  const { n, pos, jo, we } = pr, mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    let dmin = 1e9; for (let j = 0; j < NJ; j++) if (!dead[j]) dmin = Math.min(dmin, dseg(p, j));
    for (let k = 0; k < 4; k++) {
      const w = we[i * 4 + k]; if (w < 0.02) continue;
      const j = jo[i * 4 + k];
      if (dead[j]) { report.deadW += w; mask[i] = 1; continue; }
      const d = dseg(p, j);
      if (d > dmin + FAR && d > dmin * REL) { mask[i] = 1; report.far++; report.farW += w; report.byBone[names[j]] = (report.byBone[names[j]] || 0) + 1; }
    }
  }
  farMask.push(mask);
}
report.farW = +report.farW.toFixed(1); report.deadW = +report.deadW.toFixed(1);
report.byBone = Object.fromEntries(Object.entries(report.byBone).sort((a, b) => b[1] - a[1]).slice(0, 14));
report.flaggedVerts = farMask.reduce((s, m) => s + m.reduce((a, b) => a + b, 0), 0);
console.log(JSON.stringify(report));
if (MODE !== 'fix') process.exit(0);

// ---------------- repair
let fixedV = 0, smoothedV = 0;
prims.forEach((pr, pi) => {
  const { n, pos, jo, we, idx } = pr, mask = farMask[pi];
  // dense weights per vertex as sparse maps
  const W = Array.from({ length: n }, (_, i) => { const m = new Map(); for (let k = 0; k < 4; k++) { const w = we[i * 4 + k]; if (w > 0) m.set(jo[i * 4 + k], (m.get(jo[i * 4 + k]) || 0) + w); } return m; });
  // 1) remove far / dead weight, give it to nearest legit bones (inverse-distance among the 2 nearest, non-dead)
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const ds = names.map((_, j) => dead[j] ? 1e9 : dseg(p, j));
    const dmin = Math.min(...ds);
    let moved = 0;
    for (const [j, w] of [...W[i]]) { if (dead[j] || (ds[j] > dmin + FAR && ds[j] > dmin * REL)) { moved += w; W[i].delete(j); } }
    if (moved <= 0) continue;
    const near = ds.map((d, j) => [d, j]).sort((a, b) => a[0] - b[0]).slice(0, 2);
    const iw = near.map(([d]) => 1 / Math.max(d, 0.01 * H)), sw = iw[0] + iw[1];
    near.forEach(([, j], k) => W[i].set(j, (W[i].get(j) || 0) + moved * iw[k] / sw));
    fixedV++;
  }
  // 2) weld: vertices at the same bind position share weights (UV seams must deform identically)
  const key = i => Math.round(pos[i * 3] * 1e5) + ',' + Math.round(pos[i * 3 + 1] * 1e5) + ',' + Math.round(pos[i * 3 + 2] * 1e5);
  const groups = new Map(); for (let i = 0; i < n; i++) { const k = key(i); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
  const rep = new Int32Array(n); for (const g of groups.values()) for (const i of g) rep[i] = g[0];
  // adjacency on welded vertices
  const adj = new Map(); const add = (a, b) => { if (a === b) return; if (!adj.has(a)) adj.set(a, new Set()); adj.get(a).add(b); };
  for (let t = 0; t < idx.length; t += 3) { const a = rep[idx[t]], b = rep[idx[t + 1]], c = rep[idx[t + 2]]; add(a, b); add(b, a); add(b, c); add(c, b); add(a, c); add(c, a); }
  // 3) smooth region: changed verts + 3 rings
  let region = new Set(); for (let i = 0; i < n; i++) if (mask[i]) region.add(rep[i]);
  for (let r = 0; r < 3; r++) { const nx = new Set(region); for (const v of region) for (const u of adj.get(v) || []) nx.add(u); region = nx; }
  const RW = new Map(); for (const v of region) { const m = new Map(); for (const i of groups.get(key(v))) for (const [j, w] of W[i]) m.set(j, (m.get(j) || 0) + w / groups.get(key(v)).length); RW.set(v, m); }
  for (let it = 0; it < 4; it++) {
    const nx = new Map();
    for (const v of region) {
      const m = new Map(RW.get(v)), nb = adj.get(v) || [];
      let c = 0; const acc2 = new Map();
      for (const u of nb) { const mu = RW.get(u) || (() => { const mm = new Map(); for (const i of groups.get(key(u))) for (const [j, w] of W[i]) mm.set(j, (mm.get(j) || 0) + w / groups.get(key(u)).length); return mm; })(); for (const [j, w] of mu) acc2.set(j, (acc2.get(j) || 0) + w); c++; }
      if (c) for (const [j, w] of acc2) m.set(j, (m.get(j) || 0) * 0.5 + 0.5 * w / c); 
      for (const [j] of m) if (!acc2.has(j) && c) m.set(j, m.get(j) * 0.5);
      nx.set(v, m);
    }
    for (const [v, m] of nx) RW.set(v, m);
  }
  for (const v of region) { for (const i of groups.get(key(v))) W[i] = new Map(RW.get(v)); smoothedV++; }
  // 4) also weld every seam group outside the region (average)
  for (const g of groups.values()) if (g.length > 1 && !region.has(g[0])) { const m = new Map(); for (const i of g) for (const [j, w] of W[i]) m.set(j, (m.get(j) || 0) + w / g.length); for (const i of g) W[i] = new Map(m); }
  // 5) top-4, prune < 1%, normalize, write back
  for (let i = 0; i < n; i++) {
    let e = [...W[i]].filter(([j, w]) => w > 0.01 && !dead[j]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    if (!e.length) e = [[jo[i * 4], 1]];
    const s = e.reduce((a, [, w]) => a + w, 0);
    for (let k = 0; k < 4; k++) {
      const [j, w] = e[k] || [0, 0];
      if (pr.jsz === 1) BIN.writeUInt8(j, pr.JJ.off + i * pr.js + k); else BIN.writeUInt16LE(j, pr.JJ.off + i * pr.js + k * 2);
      BIN.writeFloatLE(w / s, pr.WW.off + i * pr.ws + k * 4);
    }
  }
});
fs.writeFileSync(OUT, buf);
console.log(JSON.stringify({ fixedV, smoothedV, out: OUT }));
