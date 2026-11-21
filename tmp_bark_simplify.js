// Prototype: merge bark primitives (trunk + branches) with baked UVs, drop tiny
// disconnected twigs, then simplify with meshoptimizer at increasing error and
// report achievable triangle counts.
const T = require('./tree_gltf.js');
const Meshopt = require('./tmp_threex/package/meshopt_simplifier.js');

function comps(prim) {
  const nv = prim.positions.length / 3;
  const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
  const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const nTri = prim.indices.length / 3;
  for (let t = 0; t < nTri; t++) { uni(prim.indices[t * 3], prim.indices[t * 3 + 1]); uni(prim.indices[t * 3 + 1], prim.indices[t * 3 + 2]); }
  const map = new Map();
  for (let t = 0; t < nTri; t++) {
    const r = find(prim.indices[t * 3]);
    if (!map.has(r)) map.set(r, { tris: [], mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] });
    map.get(r).tris.push(t);
  }
  for (const [, c] of map) for (const t of c.tris) for (let k = 0; k < 3; k++) {
    const v = prim.indices[t * 3 + k];
    for (let a = 0; a < 3; a++) {
      const val = prim.positions[v * 3 + a];
      if (val < c.mn[a]) c.mn[a] = val; if (val > c.mx[a]) c.mx[a] = val;
    }
  }
  return [...map.values()];
}

(async () => {
  await Meshopt.ready;
  const id = process.argv[2] || 'island_tree_01';
  const minExtent = +(process.argv[3] || 0.25);
  const src = T.loadSource(id, 'C:/Users/pc/gta-web');
  const prims = T.enumeratePrimitives(src).filter(p => !/leaves|twig/.test(p.materialName));
  const pos = [], uv = [], idx = [];
  let keptTris = 0;
  for (const p of prims) {
    const cs = comps(p);
    let keep = 0;
    const base = pos.length / 3;
    for (let v = 0; v < p.positions.length; v++) pos.push(p.positions[v]);
    for (let v = 0; v < p.uvs.length; v++) uv.push(p.uvs[v]);
    for (const c of cs) {
      const ext = Math.max(c.mx[0] - c.mn[0], c.mx[1] - c.mn[1], c.mx[2] - c.mn[2]);
      if (ext < minExtent) continue;
      keep++;
      for (const t of c.tris) {
        idx.push(base + p.indices[t * 3], base + p.indices[t * 3 + 1], base + p.indices[t * 3 + 2]);
        keptTris++;
      }
    }
    console.log('prim', p.materialName, 'comps', cs.length, 'kept', keep);
  }
  console.log('merged tris', keptTris, 'verts', pos.length / 3);
  const P = new Float32Array(pos), I0 = new Uint32Array(idx);
  for (const err of [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.4, 1.0]) {
    for (const target of [800, 1200, 2000, 3000]) {
      const [out, e] = Meshopt.simplify(I0, P, 3, target * 3, err, []);
      console.log(`  target ${target} err ${err} -> ${out.length / 3} tris (returned err ${e.toFixed(4)})`);
    }
  }
})();