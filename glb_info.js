// Dump the real triangle count of each tree GLB straight from the file, plus
// what its materials and textures actually are. The game was rendering 6.1 M
// twig triangles, which means whatever is installed is NOT a decimated model —
// MD5 already showed dl/out/fir_lod.glb and web/assets/models/trees/fir_tree.glb
// are byte-identical. This says how many triangles each primitive really has and
// whether the leaf texture carries an alpha channel (that decides whether
// billboard cards are even possible).
const fs = require('fs');
const path = require('path');

function readGLB(file) {
  const buf = fs.readFileSync(file);
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546C67) throw new Error('not a GLB: ' + file);
  let off = 12, json = null, bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 0x4E4F534A) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004E4942) bin = data;
    off += 8 + len + ((4 - (len % 4)) % 4);
  }
  return { json, bin, size: buf.length };
}

function triCount(g, prim) {
  const acc = g.accessors[prim.indices !== undefined ? prim.indices : prim.attributes.POSITION];
  return Math.floor(acc.count / 3);
}

function texInfo(g, bv, buf, ti) {
  const t = g.textures[ti];
  const src = t.source !== undefined ? g.images[t.source] : null;
  if (!src) return { name: t.name || ('tex' + ti), image: null };
  const v = g.bufferViews[src.bufferView];
  const bytes = buf.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
  // read PNG / JPEG header for width/height and channels
  let w = 0, h = 0, ch = 0, kind = 'raw';
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    kind = 'png';
    w = bytes.readUInt32BE(16); h = bytes.readUInt32BE(20);
    const ct = bytes[25]; // color type
    ch = ct === 6 ? 4 : ct === 2 ? 3 : ct === 0 ? 1 : 0;
  } else if (bytes[0] === 0xFF && bytes[1] === 0xD8) {
    kind = 'jpeg';
    let p = 2;
    while (p < bytes.length - 1) {
      if (bytes[p] !== 0xFF) { p++; continue; }
      const m = bytes[p + 1];
      if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
        h = bytes.readUInt16BE(p + 5); w = bytes.readUInt16BE(p + 7);
        ch = bytes[p + 9];
        break;
      }
      p += 2 + bytes.readUInt16BE(p + 2);
    }
  }
  return { name: src.name || ('img' + t.source), kind, w, h, ch, bytes: bytes.length };
}

for (const file of process.argv.slice(2)) {
  const { json: g, bin, size } = readGLB(file);
  let total = 0;
  const prims = [];
  for (const m of g.meshes || []) {
    for (const p of m.primitives) {
      const t = triCount(g, p);
      total += t;
      const mat = g.materials[p.material] || {};
      const pbr = mat.pbrMetallicRoughness || {};
      const alphaTex = pbr.baseColorTexture !== undefined
        ? (g.textures[pbr.baseColorTexture.index].source)
        : null;
      prims.push({
        mesh: m.name, mat: mat.name, tris: t,
        alphaMode: mat.alphaMode || 'OPAQUE',
        alphaCutoff: mat.alphaCutoff,
        doubleSided: !!mat.doubleSided,
        tex: alphaTex !== null ? (g.images[alphaTex] && g.images[alphaTex].name) : null,
      });
    }
  }
  console.log('=== ' + path.basename(file) + '  ' + (size / 1048576).toFixed(2) + ' MB  total tris ' + total);
  const by = new Map();
  for (const p of prims) {
    const e = by.get(p.mat) || { tris: 0, prims: 0, alphaMode: p.alphaMode, alphaCutoff: p.alphaCutoff, doubleSided: p.doubleSided, tex: p.tex };
    e.tris += p.tris; e.prims++;
    by.set(p.mat, e);
  }
  for (const [k, v] of [...by.entries()].sort((a, b) => b[1].tris - a[1].tris)) {
    console.log('   ' + String(v.tris).padStart(8) + '  ' + k.padEnd(28) +
      ' prims=' + v.prims + '  ' + v.alphaMode + (v.alphaCutoff !== undefined ? '/' + v.alphaCutoff : '') +
      (v.doubleSided ? ' 2-sided' : '') + '  tex=' + v.tex);
  }
  for (let i = 0; i < (g.images || []).length; i++) {
    const info = texInfo(g, null, bin, i);
    console.log('   tex[' + i + '] ' + info.name + '  ' + info.kind + ' ' + info.w + 'x' + info.h +
      ' ch=' + info.ch + '  ' + (info.bytes / 1024).toFixed(0) + ' KB' + (info.ch === 4 ? '  <-- HAS ALPHA' : ''));
  }
}
