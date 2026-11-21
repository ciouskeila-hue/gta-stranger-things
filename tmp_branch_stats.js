// For a bark/branch primitive: component extent percentiles and how many tris
// survive if we keep only components above a size threshold.
const T = require('./tree_gltf.js');
const id = process.argv[2], mat = process.argv[3];
const src = T.loadSource(id, 'C:/Users/pc/gta-web');
for (const p of T.enumeratePrimitives(src).filter(p => p.materialName === mat)) {
  const nv = p.positions.length / 3;
  const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
  const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  for (let t = 0; t < p.indices.length; t += 3) { uni(p.indices[t], p.indices[t + 1]); uni(p.indices[t + 1], p.indices[t + 2]); }
  const g = new Map();
  for (let t = 0; t < p.indices.length; t += 3) {
    const r = find(p.indices[t]);
    if (!g.has(r)) g.set(r, []);
    g.get(r).push(t / 3);
  }
  const comps = [];
  for (const [, tris] of g) {
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const v = p.indices[t * 3 + k];
      for (let c = 0; c < 3; c++) { const val = p.positions[v * 3 + c]; if (val < mn[c]) mn[c] = val; if (val > mx[c]) mx[c] = val; }
    }
    const ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
    comps.push({ tris: tris.length, ext, ymin: mn[1], ymax: mx[1] });
  }
  comps.sort((a, b) => b.ext - a.ext);
  const exts = comps.map(c => c.ext);
  const q = f => +exts[Math.min(exts.length - 1, Math.floor(f * exts.length))].toFixed(2);
  console.log(`### ${id} ${mat} comps ${comps.length} tris ${p.tris}`);
  console.log(`  extent p50 ${q(0.5)} p75 ${q(0.75)} p90 ${q(0.9)} p99 ${q(0.99)} max ${q(0.9999)}`);
  for (const th of [0.1, 0.2, 0.3, 0.5, 0.8]) {
    const keep = comps.filter(c => c.ext >= th);
    const tris = keep.reduce((s, c) => s + c.tris, 0);
    console.log(`  extent>=${th}m: comps ${keep.length} tris ${tris}`);
  }
}
