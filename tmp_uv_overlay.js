// Overlay the UV bounding rectangles of the first N foliage cards on the atlas,
// to see whether each card's UV rect maps to a clean leaf-spray cell.
const T = require('./tree_gltf.js');
const I = require('./tree_img.js');
const id = process.argv[2], mat = process.argv[3], n = +(process.argv[4] || 40);
const diffPath = process.argv[5];
const alphaPath = process.argv[6];
const src = T.loadSource(id, 'C:/Users/pc/gta-web');
const p = T.enumeratePrimitives(src).filter(p => p.materialName === mat)[0];
const nv = p.positions.length / 3;
const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
const nTri = p.indices.length / 3;
for (let t = 0; t < nTri; t++) uni(p.indices[t * 3], p.indices[t * 3 + 1]);
for (let t = 0; t < nTri; t++) uni(p.indices[t * 3 + 1], p.indices[t * 3 + 2]);
const groups = new Map();
for (let t = 0; t < nTri; t++) {
  const r = find(p.indices[t * 3]);
  if (!groups.has(r)) groups.set(r, new Set());
  const s = groups.get(r);
  s.add(p.indices[t * 3]); s.add(p.indices[t * 3 + 1]); s.add(p.indices[t * 3 + 2]);
}
const D = I.readPNG(diffPath), A = I.readPNG(alphaPath);
const S = D.w;
const out = Buffer.alloc(S * S * 4);
for (let i = 0; i < S * S; i++) {
  const al = A.data[i * 4] / 255;
  out[i * 4] = D.data[i * 4] * al + 255 * (1 - al);
  out[i * 4 + 1] = D.data[i * 4 + 1] * al;
  out[i * 4 + 2] = D.data[i * 4 + 2] * al + 255 * (1 - al);
  out[i * 4 + 3] = 255;
}
const keys = [...groups.keys()].slice(0, n);
keys.forEach((k, ci) => {
  const vset = groups.get(k);
  let um = [1e9, 1e9], uM = [-1e9, -1e9];
  for (const v of vset) {
    um[0] = Math.min(um[0], p.uvs[v * 2]); uM[0] = Math.max(uM[0], p.uvs[v * 2]);
    um[1] = Math.min(um[1], p.uvs[v * 2 + 1]); uM[1] = Math.max(uM[1], p.uvs[v * 2 + 1]);
  }
  // flip V: glTF v=0 at top; image row 0 at top
  const x0 = Math.round(um[0] * S), x1 = Math.round(uM[0] * S);
  const y0 = Math.round((1 - uM[1]) * S), y1 = Math.round((1 - um[1]) * S);
  const col = [255, 0, 0];
  for (let x = x0; x <= x1; x++) {
    for (const y of [y0, y1]) {
      if (x >= 0 && x < S && y >= 0 && y < S) { const o = (y * S + x) * 4; out[o] = col[0]; out[o + 1] = col[1]; out[o + 2] = col[2]; }
    }
  }
  for (let y = y0; y <= y1; y++) {
    for (const x of [x0, x1]) {
      if (x >= 0 && x < S && y >= 0 && y < S) { const o = (y * S + x) * 4; out[o] = col[0]; out[o + 1] = col[1]; out[o + 2] = col[2]; }
    }
  }
});
I.savePNG('tmp_uv_overlay.png', S, S, out);
console.log('rects', keys.length, 'atlas', S);
keys.slice(0, 8).forEach(k => {
  const vset = groups.get(k);
  let um = [1e9, 1e9], uM = [-1e9, -1e9];
  for (const v of vset) {
    um[0] = Math.min(um[0], p.uvs[v * 2]); uM[0] = Math.max(uM[0], p.uvs[v * 2]);
    um[1] = Math.min(um[1], p.uvs[v * 2 + 1]); uM[1] = Math.max(uM[1], p.uvs[v * 2 + 1]);
  }
  console.log('  uv', um.map(v => +v.toFixed(3)), uM.map(v => +v.toFixed(3)));
});