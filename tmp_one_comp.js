// Print one component's vertices and UVs to understand leaf-card construction.
const T = require('./tree_gltf.js');
const id = process.argv[2], mat = process.argv[3], which = +(process.argv[4] || 0);
const src = T.loadSource(id, 'C:/Users/pc/gta-web');
const p = T.enumeratePrimitives(src).filter(p => p.materialName === mat)[0];
const nv = p.positions.length / 3;
const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
for (let t = 0; t < p.indices.length; t += 3) { uni(p.indices[t], p.indices[t + 1]); uni(p.indices[t + 1], p.indices[t + 2]); }
const groups = new Map();
for (let t = 0; t < p.indices.length; t += 3) {
  const r = find(p.indices[t]);
  if (!groups.has(r)) groups.set(r, []);
  groups.get(r).push(t);
}
const keys = [...groups.keys()];
const vset = new Set();
for (const t of groups.get(keys[which])) { vset.add(p.indices[t]); vset.add(p.indices[t + 1]); vset.add(p.indices[t + 2]); }
console.log('comp', which, 'verts', vset.size, 'tris', groups.get(keys[which]).length);
for (const v of vset) {
  console.log('  v', v, 'pos', [0, 1, 2].map(k => +p.positions[v * 3 + k].toFixed(4)),
    'uv', [+(p.uvs[v * 2]).toFixed(3), +(p.uvs[v * 2 + 1]).toFixed(3)]);
}
console.log('indices', [...groups.get(keys[which])].map(t => [p.indices[t], p.indices[t+1], p.indices[t+2]].join(',')).join(' | '));