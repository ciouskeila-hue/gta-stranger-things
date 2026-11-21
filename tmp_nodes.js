// Dump node names/TRS and per-primitive world bounds for models with several
// instances in one file (saplings, shrub_02), so the bake can pick one.
const T = require('./tree_gltf.js');
for (const id of process.argv.slice(2)) {
  const src = T.loadSource(id, 'C:/Users/pc/gta-web');
  console.log('=== ' + id);
  for (const n of src.gltf.nodes) {
    console.log(' node', JSON.stringify(n.name), 't', JSON.stringify(n.translation || [0,0,0]),
      'r', JSON.stringify(n.rotation || [0,0,0,1]), 's', JSON.stringify(n.scale || [1,1,1]), 'mesh', n.mesh);
  }
  for (const p of T.enumeratePrimitives(src)) {
    const f = v => v.map(x => +x.toFixed(2));
    console.log('  prim', JSON.stringify(p.nodeName), p.materialName, 'tris', p.tris,
      'min', JSON.stringify(f(p.worldMin)), 'max', JSON.stringify(f(p.worldMax)));
  }
}