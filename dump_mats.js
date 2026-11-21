// Print, for every material of every source model: alpha mode, which texture
// it uses, which UV set, and any KHR_texture_transform. Used to design the bake
// configs (which texture to keep per material role).
const fs = require('fs');
const path = require('path');
const T = require('./tree_gltf.js');

const ids = process.argv.slice(2);
for (const id of ids) {
  const src = T.loadSource(id, 'C:/Users/pc/gta-web');
  console.log('==== ' + id);
  const seen = new Set();
  for (const p of T.enumeratePrimitives(src)) {
    const key = p.materialIndex;
    if (seen.has(key)) continue;
    seen.add(key);
    const m = p.material;
    const bc = m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture;
    const img = bc ? src.gltf.images[src.gltf.textures[bc.index].source] : null;
    const tf = bc && bc.extensions && bc.extensions.KHR_texture_transform;
    console.log(
      '  mat', p.materialIndex, JSON.stringify(m.name),
      'alpha', m.alphaMode || 'OPAQUE', 'cutoff', m.alphaCutoff,
      'double', !!m.doubleSided,
      'tex', img ? path.basename(img.uri) : '-',
      'uv', bc ? bc.texCoord || 0 : '-',
      'xform', tf ? JSON.stringify(tf) : '-'
    );
  }
}