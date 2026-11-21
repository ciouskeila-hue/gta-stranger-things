// Inspect one component's planarity and UV mapping: fit a plane, report
// residual, extents, and the affine (plane coords -> UV) fit quality.
const T = require('./tree_gltf.js');
const id = process.argv[2], mat = process.argv[3], node = process.argv[4], which = +(process.argv[5] || 0);
const src = T.loadSource(id, 'C:/Users/pc/gta-web');
const p = T.enumeratePrimitives(src).filter(p => p.materialName === mat && (!node || p.nodeName === node))[0];
const nv = p.positions.length / 3;
const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
const nTri = p.indices.length / 3;
for (let t = 0; t < nTri; t++) { uni(p.indices[t * 3], p.indices[t * 3 + 1]); uni(p.indices[t * 3 + 1], p.indices[t * 3 + 2]); }
const g = new Map();
for (let t = 0; t < nTri; t++) {
  const r = find(p.indices[t * 3]);
  if (!g.has(r)) g.set(r, []);
  g.get(r).push(t);
}
const keys = [...g.keys()].sort((a, b) => g.get(b).length - g.get(a).length);
const k = keys[which];
const tris = g.get(k);
const vs = new Set();
for (const t of tris) { vs.add(p.indices[t * 3]); vs.add(p.indices[t * 3 + 1]); vs.add(p.indices[t * 3 + 2]); }
const c = [0, 0, 0];
for (const v of vs) for (let i = 0; i < 3; i++) c[i] += p.positions[v * 3 + i] / vs.size;
// area-weighted normal
const n = [0, 0, 0];
for (const t of tris) {
  const a = p.indices[t * 3], b = p.indices[t * 3 + 1], cc = p.indices[t * 3 + 2];
  const ax = p.positions[a * 3], ay = p.positions[a * 3 + 1], az = p.positions[a * 3 + 2];
  const e1 = [p.positions[b * 3] - ax, p.positions[b * 3 + 1] - ay, p.positions[b * 3 + 2] - az];
  const e2 = [p.positions[cc * 3] - ax, p.positions[cc * 3 + 1] - ay, p.positions[cc * 3 + 2] - az];
  const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
  n[0] += nx; n[1] += ny; n[2] += nz;
}
const nl = Math.hypot(n[0], n[1], n[2]) || 1;
const nn = n.map(x => x / nl);
let dev = 0, maxdev = 0, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (const v of vs) {
  const d = (p.positions[v * 3] - c[0]) * nn[0] + (p.positions[v * 3 + 1] - c[1]) * nn[1] + (p.positions[v * 3 + 2] - c[2]) * nn[2];
  dev += Math.abs(d); if (Math.abs(d) > maxdev) maxdev = Math.abs(d);
  for (let i = 0; i < 3; i++) {
    const val = p.positions[v * 3 + i];
    if (val < mn[i]) mn[i] = val; if (val > mx[i]) mx[i] = val;
  }
}
console.log(`comp ${which} tris ${tris.length} verts ${vs.size}`);
console.log('  bbox size', [0, 1, 2].map(i => +(mx[i] - mn[i]).toFixed(3)));
console.log('  plane normal', nn.map(x => +x.toFixed(2)), 'mean|dev|', (dev / vs.size).toFixed(4), 'max|dev|', maxdev.toFixed(4));
let um = [1e9, 1e9], uM = [-1e9, -1e9];
for (const v of vs) {
  um[0] = Math.min(um[0], p.uvs[v * 2]); uM[0] = Math.max(uM[0], p.uvs[v * 2]);
  um[1] = Math.min(um[1], p.uvs[v * 2 + 1]); uM[1] = Math.max(uM[1], p.uvs[v * 2 + 1]);
}
console.log('  uv rect', um.map(x => +x.toFixed(3)), uM.map(x => +x.toFixed(3)),
  'px@1024', [Math.round((uM[0] - um[0]) * 1024), Math.round((uM[1] - um[1]) * 1024)]);