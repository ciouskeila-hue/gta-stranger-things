// neck_swapimg.js — 一次换掉一个材质的多张贴图（底色 / 法线 / 金属粗糙度），重新打包 BIN，旧图字节去掉
//   node neck_swapimg.js <in.glb> <out.glb> <material> base=<img> [normal=<img>] [orm=<img>]
//   不动网格、骨骼、权重；只换 images[] 指向的字节和 mimeType
const fs = require('fs');
const [IN, OUT, MAT, ...pairs] = process.argv.slice(2);
const buf = fs.readFileSync(IN);
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const m = J.materials.find(x => x.name === MAT);
if (!m) throw new Error('material not found ' + MAT);
const slotTex = { base: m.pbrMetallicRoughness.baseColorTexture, normal: m.normalTexture, orm: m.pbrMetallicRoughness.metallicRoughnessTexture };
const swap = new Map();     // bufferView index → new bytes
for (const p of pairs) {
  const [k, f] = p.split('='); const t = slotTex[k]; if (!t) throw new Error('no slot ' + k);
  const ii = J.textures[t.index].source, bv = J.images[ii].bufferView;
  const users = J.images.filter(im => im.bufferView === bv).length; if (users > 1) throw new Error('image buffer shared');
  const img = fs.readFileSync(f);
  J.images[ii].mimeType = f.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
  swap.set(bv, img);
  console.log('slot', k, 'image', ii, '←', f, img.length, 'bytes');
}
const parts = []; let off = 0; const pad = n => (4 - (n % 4)) % 4;
J.bufferViews.forEach((bv, i) => {
  const src = swap.has(i) ? swap.get(i) : BIN.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  bv.byteOffset = off; bv.byteLength = src.length; parts.push(src); off += src.length;
  const p = pad(off); if (p) { parts.push(Buffer.alloc(p)); off += p; }
});
const nb = Buffer.concat(parts); J.buffers[0].byteLength = nb.length;
let js = Buffer.from(JSON.stringify(J), 'utf8'); if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + nb.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(nb.length, 0); bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(OUT, Buffer.concat([h, jh, js, bh, nb]));
console.log('wrote', OUT, fs.statSync(OUT).size);
