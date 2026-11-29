// Inspect GLB JSON chunk: nodes, skins, meshes, morph targets, materials, textures
const fs = require('fs');
const path = require('path');

const file = process.argv[2];
if (!file) { console.error('usage: node inspect_glb.js <file.glb>'); process.exit(1); }

const buf = fs.readFileSync(file);
const magic = buf.readUInt32LE(0);
if (magic !== 0x46546C67) { console.error('not a glb'); process.exit(1); }
let offset = 12;
let json = null, bin = null;
while (offset < buf.length) {
  const chunkLength = buf.readUInt32LE(offset);
  const chunkType = buf.readUInt32LE(offset + 4);
  const chunkData = buf.slice(offset + 8, offset + 8 + chunkLength);
  if (chunkType === 0x4E4F534A) {
    json = JSON.parse(chunkData.toString('utf8'));
  } else if (chunkType === 0x004E4942) {
    bin = chunkData;
  }
  offset += 8 + chunkLength;
}

console.log('=== FILE:', path.basename(file), '===');
console.log('Nodes:', json.nodes ? json.nodes.length : 0);
(json.nodes || []).forEach((n, i) => {
  const kids = n.children ? ` children=[${n.children}]` : '';
  const mesh = n.mesh !== undefined ? ` mesh=${n.mesh}` : '';
  const skin = n.skin !== undefined ? ` skin=${n.skin}` : '';
  console.log(`  node[${i}] name="${n.name}"${mesh}${skin}${kids}${n.translation ? ' t=' + JSON.stringify(n.translation.map(x=>+x.toFixed(4))) : ''}`);
});

console.log('\nSkins:', json.skins ? json.skins.length : 0);
(json.skins || []).forEach((s, i) => {
  console.log(`  skin[${i}] name="${s.name}" joints=${JSON.stringify(s.joints)}`);
});

console.log('\nMeshes:', json.meshes ? json.meshes.length : 0);
(json.meshes || []).forEach((m, i) => {
  console.log(`  mesh[${i}] name="${m.name}"`);
  (m.primitives || []).forEach((p, pi) => {
    const attrs = Object.keys(p.attributes || {});
    const targets = p.targets ? p.targets.length : 0;
    const vcount = p.attributes && p.attributes.POSITION !== undefined ? json.accessors[p.attributes.POSITION].count : '?';
    console.log(`    prim[${pi}] attrs=${attrs.join(',')} morphTargets=${targets} vertexCount=${vcount} material=${p.material}`);
  });
  if (m.extras) console.log('    extras:', JSON.stringify(m.extras));
  if (m.weights) console.log('    weights:', m.weights);
});

console.log('\nMaterials:', json.materials ? json.materials.length : 0);
(json.materials || []).forEach((mat, i) => {
  console.log(`  mat[${i}] name="${mat.name}"`, JSON.stringify(mat.pbrMetallicRoughness || {}));
});

console.log('\nImages:', json.images ? json.images.length : 0);
(json.images || []).forEach((img, i) => {
  console.log(`  img[${i}] name="${img.name}" uri=${img.uri} mimeType=${img.mimeType} bufferView=${img.bufferView}`);
});

console.log('\nMesh extras (morph target names):');
(json.meshes || []).forEach((m, i) => {
  if (m.extras && m.extras.targetNames) {
    console.log(`  mesh[${i}] "${m.name}" targetNames=`, m.extras.targetNames);
  }
});

console.log('\nScene root nodes:', json.scenes && json.scenes[0] ? json.scenes[0].nodes : null);
