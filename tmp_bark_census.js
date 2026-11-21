// Per-component census for bark/trunk primitives: bounds + tri counts, to find
// rocks/pots/ground clutter that must be dropped.
const T = require('./tree_gltf.js');
const id = process.argv[2];
const filter = process.argv[3]; // material name substring, optional
const src = T.loadSource(id, 'C:/Users/pc/gta-web');
const prims = T.enumeratePrimitives(src).filter(p =>
  !filter || p.materialName.includes(filter));
for (const p of prims) {
  if (p.materialName.includes('leaves') || p.materialName.includes('twig')) continue;
  const nv = p.positions.length / 3;
  const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
  const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  for (let t = 0; t < p.indices.length; t += 3) { uni(p.indices[t], p.indices[t + 1]); uni(p.indices[t + 1], p.indices[t + 2]); }
  const groups = new Map();
  for (let t = 0; t < p.indices.length; t += 3) {
    const r = find(p.indices[t]);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(t / 3);
  }
  const list = [];
  for (const [root, tris] of groups) {
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const v = p.indices[t * 3 + k];
      for (let c = 0; c < 3; c++) { const val = p.positions[v * 3 + c]; if (val < mn[c]) mn[c] = val; if (val > mx[c]) mx[c] = val; }
    }
    list.push({ tris: tris.length, mn, mx });
  }
  list.sort((a, b) => b.tris - a.tris);
  console.log('###', id, p.materialName, 'node', p.nodeName, 'primsize', p.tris, 'components', list.length);
  for (const c of list.slice(0, 12)) {
    console.log('   tris', c.tris,
      'y', +c.mn[1].toFixed(2), '..', +c.mx[1].toFixed(2),
      'x', +c.mn[0].toFixed(2), '..', +c.mx[0].toFixed(2),
      'z', +c.mn[2].toFixed(2), '..', +c.mx[2].toFixed(2));
  }
}