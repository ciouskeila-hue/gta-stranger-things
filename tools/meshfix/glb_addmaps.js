// node gta-glbaddmaps.js target.glb source.glb materialName out.glb
// Copies the source's first material's normalTexture + metallicRoughnessTexture images into target and
// attaches them to target material `materialName` (UVs of that material must use the same atlas).
const fs = require('fs');
function parse(f) {
  const b = fs.readFileSync(f); const jl = b.readUInt32LE(12);
  const J = JSON.parse(b.slice(20, 20 + jl).toString().replace(/\0+$/, '').trim());
  const bl = b.readUInt32LE(20 + jl); const bin = b.slice(28 + jl, 28 + jl + bl);
  return { J, bin };
}
const [tgtF, srcF, matName, outF] = process.argv.slice(2);
const T = parse(tgtF), S = parse(srcF);
const sm = S.J.materials[0];
const pad4 = n => (n + 3) & ~3;
let bin = T.bin; const chunks = [bin]; let off = bin.length;
function copyImage(texIndex) {
  const tex = S.J.textures[texIndex]; const im = S.J.images[tex.source]; const bv = S.J.bufferViews[im.bufferView];
  const data = S.bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  const p = pad4(off) - off; if (p) { chunks.push(Buffer.alloc(p)); off += p; }
  chunks.push(data);
  T.J.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: data.length }); off += data.length;
  T.J.images.push({ name: im.name, mimeType: im.mimeType, bufferView: T.J.bufferViews.length - 1 });
  T.J.textures.push({ sampler: 0, source: T.J.images.length - 1 });
  return T.J.textures.length - 1;
}
const m = T.J.materials.find(x => x.name === matName);
if (!m) throw new Error('no material ' + matName);
if (process.env.SINGLE) for (const x of T.J.materials) if (process.env.SINGLE === 'all' || x.name === matName) x.doubleSided = false;
if (sm.normalTexture) m.normalTexture = { index: copyImage(sm.normalTexture.index), scale: +(process.env.NSCALE || 1) };
if (sm.pbrMetallicRoughness && sm.pbrMetallicRoughness.metallicRoughnessTexture) {
  m.pbrMetallicRoughness.metallicRoughnessTexture = { index: copyImage(sm.pbrMetallicRoughness.metallicRoughnessTexture.index) };
  m.pbrMetallicRoughness.metallicFactor = sm.pbrMetallicRoughness.metallicFactor ?? 1;
  m.pbrMetallicRoughness.roughnessFactor = sm.pbrMetallicRoughness.roughnessFactor ?? 1;
}
let newBin = Buffer.concat(chunks); const bp = pad4(newBin.length) - newBin.length; if (bp) newBin = Buffer.concat([newBin, Buffer.alloc(bp)]);
T.J.buffers[0].byteLength = newBin.length;
let js = Buffer.from(JSON.stringify(T.J)); const jp = pad4(js.length) - js.length; if (jp) js = Buffer.concat([js, Buffer.alloc(jp, 0x20)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + newBin.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4E4F534A, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(newBin.length, 0); bh.writeUInt32LE(0x004E4942, 4);
fs.writeFileSync(outF, Buffer.concat([head, jh, js, bh, newBin]));
console.log('wrote', outF, 'material', matName, JSON.stringify(m));
