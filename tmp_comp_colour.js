// Classify bark components by mean albedo colour sampled from their UVs, to
// tell grey rocks from brown bark.
const T = require('./tree_gltf.js');
const I = require('./tree_img.js');
const id = process.argv[2], mat = process.argv[3], texPath = process.argv[4];
const src = T.loadSource(id, 'C:/Users/pc/gta-web');
const tex = I.readJPG('C:/Users/pc/gta-web/trees_raw/' + texPath);
const p = T.enumeratePrimitives(src).find((q) => q.materialName === mat);
const bb = p.material.pbrMetallicRoughness.baseColorTexture;
const tf = bb.extensions && bb.extensions.KHR_texture_transform;
const off = tf ? tf.offset : [0, 0], scl = tf ? tf.scale : [1, 1];

const nv = p.positions.length / 3;
const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
const u = (a, b) => { a = f(a); b = f(b); if (a !== b) par[a] = b; };
const nt = p.indices.length / 3;
for (let t = 0; t < nt; t++) { u(p.indices[t * 3], p.indices[t * 3 + 1]); u(p.indices[t * 3 + 1], p.indices[t * 3 + 2]); }
const m = new Map();
for (let t = 0; t < nt; t++) {
  const r = f(p.indices[t * 3]);
  if (!m.has(r)) m.set(r, { tris: [], verts: new Set(), mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] });
  const c = m.get(r);
  c.tris.push(t);
  for (let k = 0; k < 3; k++) {
    const v = p.indices[t * 3 + k];
    c.verts.add(v);
    for (let a = 0; a < 3; a++) {
      const q = p.positions[v * 3 + a];
      if (q < c.mn[a]) c.mn[a] = q;
      if (q > c.mx[a]) c.mx[a] = q;
    }
  }
}
const rows = [];
for (const [, c] of m) {
  let r = 0, g = 0, b = 0, n = 0;
  for (const v of c.verts) {
    const uu = p.uvs[v * 2] * scl[0] + off[0];
    const vv = p.uvs[v * 2 + 1] * scl[1] + off[1];
    const x = Math.abs(Math.floor(((uu % 1) + 1) % 1 * tex.w));
    const y = Math.abs(Math.floor(((vv % 1) + 1) % 1 * tex.h));
    const i = (Math.min(tex.h - 1, y) * tex.w + Math.min(tex.w - 1, x)) * 4;
    r += tex.data[i]; g += tex.data[i + 1]; b += tex.data[i + 2]; n++;
  }
  r /= n; g /= n; b /= n;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const sat = mx ? (mx - mn) / mx : 0;
  const ext = Math.max(c.mx[0] - c.mn[0], c.mx[1] - c.mn[1], c.mx[2] - c.mn[2]);
  rows.push({ tris: c.tris.length, ext, ymin: c.mn[1], ymax: c.mx[1], r, g, b, sat });
}
rows.sort((a, b) => b.ext - a.ext);
console.log(`${id} ${mat}: ${rows.length} comps`);
for (const x of rows.slice(0, 22)) {
  console.log(`  ext ${x.ext.toFixed(2).padStart(5)} y ${x.ymin.toFixed(2).padStart(5)}..${x.ymax.toFixed(2).padStart(5)} ` +
    `rgb ${x.r.toFixed(0).padStart(3)},${x.g.toFixed(0).padStart(3)},${x.b.toFixed(0).padStart(3)} sat ${x.sat.toFixed(2)} tris ${x.tris}`);
}
const grey = rows.filter((x) => x.sat < 0.15);
console.log('  grey comps', grey.length, 'tris', grey.reduce((s, x) => s + x.tris, 0));
