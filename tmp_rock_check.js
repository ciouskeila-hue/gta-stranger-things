// List every connected component of a primitive with bbox, area and tri count,
// sorted by Y extent, to spot rocks / pots / ground props.
const T = require('./tree_gltf.js');
const id = process.argv[2], mat = process.argv[3];
const src = T.loadSource(id, 'C:/Users/pc/gta-web');
const p = T.enumeratePrimitives(src).filter(p => p.materialName === mat)[0];
if (!p) { console.log('no prim', mat); process.exit(1); }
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
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], area = 0;
  for (const t of tris) {
    const a = p.indices[t * 3], b = p.indices[t * 3 + 1], c = p.indices[t * 3 + 2];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) {
      const val = p.positions[v * 3 + k];
      if (val < mn[k]) mn[k] = val; if (val > mx[k]) mx[k] = val;
    }
    const ax = p.positions[a * 3], ay = p.positions[a * 3 + 1], az = p.positions[a * 3 + 2];
    const e1 = [p.positions[b * 3] - ax, p.positions[b * 3 + 1] - ay, p.positions[b * 3 + 2] - az];
    const e2 = [p.positions[c * 3] - ax, p.positions[c * 3 + 1] - ay, p.positions[c * 3 + 2] - az];
    area += 0.5 * Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
  }
  list.push({ tris: tris.length, mn, mx, area });
}
list.sort((a, b) => (b.mx[1] - b.mn[1]) - (a.mx[1] - a.mn[1]));
console.log('###', id, mat, 'components', list.length);
let cum = 0;
for (const c of list) {
  const h = c.mx[1] - c.mn[1], w = Math.max(c.mx[0] - c.mn[0], c.mx[2] - c.mn[2]);
  cum += c.tris;
  console.log('  tris', String(c.tris).padStart(5), 'cum', String(cum).padStart(6),
    'h', h.toFixed(2).padStart(5), 'w', w.toFixed(2).padStart(5), 'flat', (h / (w || 1)).toFixed(2).padStart(5),
    'y', c.mn[1].toFixed(2).padStart(6), '..', c.mx[1].toFixed(2).padStart(5),
    'area', c.area.toFixed(2));
}