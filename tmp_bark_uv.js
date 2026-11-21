// UV bbox per bark/branch primitive (raw UV0), to plan atlas packing.
const T = require('./tree_gltf.js');
for (const id of process.argv.slice(2)) {
  const src = T.loadSource(id, 'C:/Users/pc/gta-web');
  console.log('===', id);
  for (const p of T.enumeratePrimitives(src)) {
    const n = p.materialName;
    if (/leaves|twig/.test(n)) continue;
    if (!p.uvs) { console.log('  ', n, 'no uvs'); continue; }
    let mn = [1e9, 1e9], mx = [-1e9, -1e9];
    for (let i = 0; i < p.uvs.length; i += 2) {
      if (p.uvs[i] < mn[0]) mn[0] = p.uvs[i];
      if (p.uvs[i] > mx[0]) mx[0] = p.uvs[i];
      if (p.uvs[i + 1] < mn[1]) mn[1] = p.uvs[i + 1];
      if (p.uvs[i + 1] > mx[1]) mx[1] = p.uvs[i + 1];
    }
    console.log('  ', n.padEnd(30), 'tris', String(p.tris).padStart(6),
      'uv', mn.map(v => +v.toFixed(2)), mx.map(v => +v.toFixed(2)));
  }
}