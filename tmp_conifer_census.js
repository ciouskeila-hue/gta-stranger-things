// Component census for one instance of a conifer twig primitive, plus area and
// UV-rect statistics. Memory-friendly: works on index triples only.
const T = require('./tree_gltf.js');
const id = process.argv[2], mat = process.argv[3], node = process.argv[4];
const src = T.loadSource(id, 'C:/Users/pc/gta-web');
const p = T.enumeratePrimitives(src).find(p => p.materialName === mat && p.nodeName === node);
if (!p) { console.log('not found', mat, node); process.exit(1); }
const nv = p.positions.length / 3;
const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
const nTri = p.indices.length / 3;
for (let t = 0; t < nTri; t++) {
  const a = p.indices[t * 3], b = p.indices[t * 3 + 1], c = p.indices[t * 3 + 2];
  uni(a, b); uni(b, c);
}
const stat = new Map();
for (let t = 0; t < nTri; t++) {
  const r = find(p.indices[t * 3]);
  let s = stat.get(r);
  if (!s) stat.set(r, s = { n: 0, mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9], area: 0, umn: [1e9, 1e9], umx: [-1e9, -1e9] });
  s.n++;
  for (let k = 0; k < 3; k++) {
    const v = p.indices[t * 3 + k];
    for (let c = 0; c < 3; c++) { const val = p.positions[v * 3 + c]; if (val < s.mn[c]) s.mn[c] = val; if (val > s.mx[c]) s.mx[c] = val; }
    if (p.uvs) {
      const u = p.uvs[v * 2], w = p.uvs[v * 2 + 1];
      if (u < s.umn[0]) s.umn[0] = u; if (u > s.umx[0]) s.umx[0] = u;
      if (w < s.umn[1]) s.umn[1] = w; if (w > s.umx[1]) s.umx[1] = w;
    }
    const ax = p.positions[p.indices[t * 3] * 3], ay = p.positions[p.indices[t * 3] * 3 + 1], az = p.positions[p.indices[t * 3] * 3 + 2];
    const e1 = [p.positions[p.indices[t * 3 + 1] * 3] - ax, p.positions[p.indices[t * 3 + 1] * 3 + 1] - ay, p.positions[p.indices[t * 3 + 1] * 3 + 2] - az];
    const e2 = [p.positions[p.indices[t * 3 + 2] * 3] - ax, p.positions[p.indices[t * 3 + 2] * 3 + 1] - ay, p.positions[p.indices[t * 3 + 2] * 3 + 2] - az];
    s.area += 0.5 * Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
  }
}
const arr = [...stat.values()];
const tc = new Map();
for (const s of arr) tc.set(s.n, (tc.get(s.n) || 0) + 1);
const exts = arr.map(s => Math.max(s.mx[0] - s.mn[0], s.mx[1] - s.mn[1], s.mx[2] - s.mn[2])).sort((a, b) => a - b);
const q = (a, f) => +(a[Math.min(a.length - 1, Math.floor(f * a.length))]).toFixed(3);
const totalArea = arr.reduce((s, c) => s + c.area, 0);
console.log(`### ${id} ${mat} ${node}: comps ${arr.length} tris ${p.tris}`);
console.log('  tris/comp hist', [...tc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(e => e[0] + 'x' + e[1]).join(' '));
console.log('  extent p25/p50/p90/p99/max', q(exts, 0.25), q(exts, 0.5), q(exts, 0.9), q(exts, 0.99), q(exts, 0.9999));
console.log('  total area', totalArea.toFixed(2));
for (const th of [0.05, 0.1, 0.15, 0.2, 0.3]) {
  const keep = arr.filter(s => Math.max(s.mx[0] - s.mn[0], s.mx[1] - s.mn[1], s.mx[2] - s.mn[2]) >= th);
  const tris = keep.reduce((a, s) => a + s.n, 0), ar = keep.reduce((a, s) => a + s.area, 0);
  console.log(`  extent>=${th}: comps ${keep.length} tris ${tris} area ${(100 * ar / totalArea).toFixed(1)}%`);
}
const uws = arr.map(s => Math.max(s.umx[0] - s.umn[0], s.umx[1] - s.umn[1])).sort((a, b) => a - b);
console.log('  uv extent p25/p50/p90', q(uws, 0.25), q(uws, 0.5), q(uws, 0.9));
