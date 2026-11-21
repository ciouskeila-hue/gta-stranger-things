// Characterise the foliage primitive of a model: connected components (leaf
// cards / needle clusters), tris per component, world size, UV bbox, and how
// much of the 1k atlas each card covers.
const T = require('./tree_gltf.js');

function comps(p) {
  const nv = p.positions.length / 3;
  const parent = new Int32Array(nv);
  for (let i = 0; i < nv; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  for (let t = 0; t < p.indices.length; t += 3) {
    uni(p.indices[t], p.indices[t + 1]);
    uni(p.indices[t + 1], p.indices[t + 2]);
  }
  const groups = new Map();
  for (let t = 0; t < p.indices.length; t += 3) {
    const r = find(p.indices[t]);
    let g = groups.get(r);
    if (!g) groups.set(r, g = []);
    g.push(t / 3);
  }
  return groups;
}

const id = process.argv[2];
const matName = process.argv[3];
const src = T.loadSource(id, 'C:/Users/pc/gta-web');
const prims = T.enumeratePrimitives(src).filter(p => p.materialName === matName);
console.log(id, matName, 'prims', prims.length);
for (const p of prims) {
  const g = comps(p);
  const sizes = [...g.keys()];
  const triCounts = new Map();
  let uvmin = [Infinity, Infinity], uvmax = [-Infinity, -Infinity];
  for (const slot of src.gltf.materials[p.materialIndex].pbrMetallicRoughness.baseColorTexture.texCoord !== undefined ? [0] : [0]) {}
  for (let i = 0; i < p.uvs.length; i += 2) {
    uvmin[0] = Math.min(uvmin[0], p.uvs[i]); uvmax[0] = Math.max(uvmax[0], p.uvs[i]);
    uvmin[1] = Math.min(uvmin[1], p.uvs[i + 1]); uvmax[1] = Math.max(uvmax[1], p.uvs[i + 1]);
  }
  const perComp = new Map();
  for (const [root, tris] of g) {
    const vset = new Set();
    for (const t of tris) { vset.add(p.indices[t * 3]); vset.add(p.indices[t * 3 + 1]); vset.add(p.indices[t * 3 + 2]); }
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    let um = [Infinity, Infinity], uM = [-Infinity, -Infinity];
    for (const v of vset) {
      for (let k = 0; k < 3; k++) {
        const val = p.positions[v * 3 + k];
        if (val < mn[k]) mn[k] = val; if (val > mx[k]) mx[k] = val;
      }
      if (p.uvs) {
        um[0] = Math.min(um[0], p.uvs[v * 2]); uM[0] = Math.max(uM[0], p.uvs[v * 2]);
        um[1] = Math.min(um[1], p.uvs[v * 2 + 1]); uM[1] = Math.max(uM[1], p.uvs[v * 2 + 1]);
      }
    }
    perComp.set(root, { tris: tris.length, mn, mx, um, uM });
  }
  const all = [...perComp.values()];
  const tc = new Map();
  for (const c of all) tc.set(c.tris, (tc.get(c.tris) || 0) + 1);
  console.log('  components', all.length, 'uv-range', uvmin.map(v => +v.toFixed(2)), uvmax.map(v => +v.toFixed(2)));
  console.log('  tris/component histogram', [...tc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(e => e[0] + 'x' + e[1]).join(' '));
  const ext = all.map(c => Math.max(c.mx[0] - c.mn[0], c.mx[1] - c.mn[1], c.mx[2] - c.mn[2]));
  ext.sort((a, b) => a - b);
  const q = f => +ext[Math.floor(f * (ext.length - 1))].toFixed(3);
  console.log('  comp world extent p10/p50/p90/max', q(0.1), q(0.5), q(0.9), q(1));
  const uw = all.map(c => Math.max(c.uM[0] - c.um[0], c.uM[1] - c.um[1]));
  uw.sort((a, b) => a - b);
  const qu = f => +(uw[Math.floor(f * (uw.length - 1))]).toFixed(4);
  console.log('  comp uv extent p10/p50/p90', qu(0.1), qu(0.5), qu(0.9), '(x1024 =', Math.round(qu(0.5) * 1024), 'px)');
  const ymin = Math.min(...all.map(c => c.mn[1]));
  const below = all.filter(c => c.mx[1] < 0.05).length;
  console.log('  comp ymin', ymin.toFixed(2), 'cards fully below y=0.05:', below);
}
