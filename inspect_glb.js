// Parse a GLB header and report what it actually contains.
const fs = require('fs');
const f = process.argv[2];
const buf = fs.readFileSync(f);
const magic = buf.readUInt32LE(0);
const ver = buf.readUInt32LE(4);
const total = buf.readUInt32LE(8);
let off = 12, json = null, binLen = 0;
while (off < buf.length) {
  const len = buf.readUInt32LE(off);
  const type = buf.readUInt32LE(off + 4);
  const body = buf.subarray(off + 8, off + 8 + len);
  if (type === 0x4E4F534A) json = JSON.parse(body.toString('utf8'));
  if (type === 0x004E4942) binLen = len;
  off += 8 + len;
}
console.log('file MB', (buf.length / 1e6).toFixed(2), 'version', ver, 'declared', total);
console.log('bin MB', (binLen / 1e6).toFixed(2));
console.log('meshes', json.meshes?.length, 'materials', json.materials?.length,
  'images', json.images?.length, 'nodes', json.nodes?.length);
for (const m of json.materials || []) {
  console.log(' mat', m.name, 'alphaMode=', m.alphaMode || 'OPAQUE',
    'doubleSided=', !!m.doubleSided,
    'baseColorTex=', m.pbrMetallicRoughness?.baseColorTexture?.index);
}
for (const i of json.images || []) {
  console.log(' img', i.name || '(unnamed)', i.mimeType, 'bv', i.bufferView);
}
let tris = 0;
for (const m of json.meshes || []) for (const p of m.primitives) {
  const acc = json.accessors[p.indices];
  if (acc) tris += acc.count / 3;
}
console.log('triangles', Math.round(tris));
const bvs = json.bufferViews || [];
let imgBytes = 0;
for (const i of json.images || []) {
  if (i.bufferView != null) imgBytes += bvs[i.bufferView].byteLength;
}
console.log('image bytes MB', (imgBytes / 1e6).toFixed(2));