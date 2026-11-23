// glb_swapimg.js — 把 GLB 里某个材质的颜色贴图换成一张新的 JPEG / PNG（重新打包 BIN，旧图的字节去掉）
//   node glb_swapimg.js <in.glb> <material name> <new image> <out.glb>
const fs = require('fs');
const [IN, MAT, IMG, OUT] = process.argv.slice(2);
const buf = fs.readFileSync(IN);
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const m = J.materials.find(x => x.name === MAT);
if (!m) throw new Error('material not found ' + MAT);
const ti = m.pbrMetallicRoughness.baseColorTexture.index;
const ii = J.textures[ti].source;
const old = J.images[ii].bufferView;
const users = J.images.filter(im => im.bufferView === old).length;
if (users > 1) throw new Error('image buffer shared');
const img = fs.readFileSync(IMG);
const mime = IMG.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
// 重新打包：所有 bufferView 按顺序拷贝，被换掉的那一个换成新图
const parts = []; let off = 0;
const pad = n => (4 - (n % 4)) % 4;
J.bufferViews.forEach((bv, i) => {
  const src = i === old ? img : BIN.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  bv.byteOffset = off; bv.byteLength = src.length;
  parts.push(src); off += src.length;
  const p = pad(off); if (p) { parts.push(Buffer.alloc(p)); off += p; }
});
J.images[ii].mimeType = mime;
const nb = Buffer.concat(parts);
J.buffers[0].byteLength = nb.length;
let js = Buffer.from(JSON.stringify(J), 'utf8'); if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + nb.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(nb.length, 0); bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(OUT, Buffer.concat([h, jh, js, bh, nb]));
console.log('swapped image', ii, 'of', MAT, '→', mime, img.length, 'bytes; glb', fs.statSync(OUT).size);
