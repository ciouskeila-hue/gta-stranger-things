// Decode a meshopt-compressed Tripo GLB, decimate it, and write a plain GLB
// that three.js loads with no extra decoder.
//
//   node tripo_unpack.js <in.glb> <out.glb> [targetTris]
//
// Two facts drive this file:
//   1. EXT_meshopt_compression lives on the *bufferView*, not the accessor, and
//      the declared buffer it points at (buffer 1) is a placeholder — the real
//      bytes are in the extension's buffer.
//   2. Tripo returns ~1.8M triangles. A city needs a few thousand per house,
//      so the mesh is simplified with meshoptimizer and then re-indexed.
const fs = require('fs');
const path = require('path');

const MOPT = 'C:\\Users\\pc\\gta-web\\tools_pkg\\package';
const decoder = require(path.join(MOPT, 'meshopt_decoder.cjs'));
const simplifier = require(path.join(MOPT, 'meshopt_simplifier.js')).MeshoptSimplifier;

const [, , inFile, outFile, targetArg, errArg] = process.argv;
if (!inFile || !outFile) {
  console.error('usage: node tripo_unpack.js <in.glb> <out.glb> [targetTris] [maxError]');
  process.exit(2);
}
const TARGET = +(targetArg || 9000);
const MAXERR = +(errArg || 0.02);

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function readGlb(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
  const total = buf.readUInt32LE(8);
  let off = 12, json = null, bin = null;
  while (off < total) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  return { json, bin };
}

function writeGlb(json, bin) {
  let js = Buffer.from(JSON.stringify(json), 'utf8');
  while (js.length % 4) js = Buffer.concat([js, Buffer.from(' ')]);
  let bn = bin;
  while (bn.length % 4) bn = Buffer.concat([bn, Buffer.from([0])]);
  const total = 12 + 8 + js.length + 8 + bn.length;
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bn.length, 0x004e4942), bn]);
}

async function main() {
  const { json, bin } = readGlb(fs.readFileSync(inFile));
  await decoder.ready;
  await simplifier.ready;

  const prim = json.meshes[0].primitives[0];
  const attrs = prim.attributes;
  const getAcc = i => json.accessors[i];
  const getView = a => json.bufferViews[a.bufferView];

  // ---- decode one accessor (meshopt or plain) into a typed array ----
  function decodeAccessor(i) {
    const acc = getAcc(i);
    const bv = getView(acc);
    const ext = bv.extensions?.EXT_meshopt_compression;
    const n = acc.count * NCOMP[acc.type];
    const Ta = COMP[acc.componentType];
    if (ext) {
      const src = bin.subarray(ext.byteOffset, ext.byteOffset + ext.byteLength);
      // decodeGltfBuffer writes `count` elements of `byteStride` bytes. When the
      // stride is padded (int8 VEC3 normals are stored in 4 bytes) the result
      // must be de-interleaved, or every vertex picks up its neighbour's data.
      const raw = new Uint8Array(acc.count * ext.byteStride);
      decoder.decodeGltfBuffer(raw, acc.count, ext.byteStride, src, ext.mode, ext.filter || 'NONE');
      const elemBytes = Ta.BYTES_PER_ELEMENT * NCOMP[acc.type];
      const out = new Ta(n);
      if (ext.byteStride === elemBytes) {
        out.set(new Ta(raw.buffer, 0, n));
      } else {
        const row = new Ta(raw.buffer, 0, NCOMP[acc.type]);
        for (let k = 0; k < acc.count; k++) {
          const srcRow = new Ta(raw.buffer, k * ext.byteStride, NCOMP[acc.type]);
          out.set(srcRow, k * NCOMP[acc.type]);
        }
      }
      return out;
    }
    const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || (Ta.BYTES_PER_ELEMENT * NCOMP[acc.type]);
    const elem = Ta.BYTES_PER_ELEMENT * NCOMP[acc.type];
    if (stride === elem) return new Ta(bin.buffer, bin.byteOffset + base, n);
    // interleaved: Tripo pads int8 VEC3 normals to a 4-byte stride
    const out = new Ta(n);
    for (let k = 0; k < acc.count; k++) {
      const src = new Ta(bin.buffer, bin.byteOffset + base + k * stride, NCOMP[acc.type]);
      out.set(src, k * NCOMP[acc.type]);
    }
    return out;
  }

  const posAcc = getAcc(attrs.POSITION);
  const positions = decodeAccessor(attrs.POSITION);          // Float32 xyz
  const normals8 = attrs.NORMAL !== undefined ? decodeAccessor(attrs.NORMAL) : null;
  const uvs = attrs.TEXCOORD_0 !== undefined ? decodeAccessor(attrs.TEXCOORD_0) : null;
  const indices = decodeAccessor(prim.indices);              // Uint32

  const vcount = posAcc.count;
  const tcount = indices.length / 3;
  console.log(`source: ${vcount} verts, ${tcount} tris`);

  // ---- simplify ----
  // meshopt needs a tightly packed float position array; ours already is.
  const targetIdx = Math.min(indices.length, TARGET * 3);
  let simpleIdx = indices;
  try {
    const [outIdx, err] = simplifier.simplify(
      indices, positions, 3, targetIdx, MAXERR, ['LockBorder']
    );
    console.log(`simplified to ${outIdx.length / 3} tris (error ${err.toFixed(4)})`);
    simpleIdx = outIdx;
  } catch (e) {
    console.log('simplify failed, keeping original:', e.message);
  }

  // ---- drop unused vertices and build a compact mesh ----
  const remap = new Int32Array(vcount).fill(-1);
  const newIdx = new Uint32Array(simpleIdx.length);
  let nv = 0;
  for (let k = 0; k < simpleIdx.length; k++) {
    const v = simpleIdx[k];
    if (remap[v] === -1) remap[v] = nv++;
    newIdx[k] = remap[v];
  }

  const nPos = new Float32Array(nv * 3);
  const nNrm = new Float32Array(nv * 3);
  const nUV = new Float32Array(nv * 2);
  const nScale = 1 / 127;
  for (let v = 0; v < vcount; v++) {
    const d = remap[v];
    if (d === -1) continue;
    nPos[d * 3] = positions[v * 3];
    nPos[d * 3 + 1] = positions[v * 3 + 1];
    nPos[d * 3 + 2] = positions[v * 3 + 2];
    if (normals8) {
      nNrm[d * 3] = Math.max(-1, normals8[v * 3] * nScale);
      nNrm[d * 3 + 1] = Math.max(-1, normals8[v * 3 + 1] * nScale);
      nNrm[d * 3 + 2] = Math.max(-1, normals8[v * 3 + 2] * nScale);
    }
    if (uvs) { nUV[d * 2] = uvs[v * 2]; nUV[d * 2 + 1] = uvs[v * 2 + 1]; }
  }

  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < nv; v++) {
    for (let c = 0; c < 3; c++) {
      const x = nPos[v * 3 + c];
      if (x < mn[c]) mn[c] = x;
      if (x > mx[c]) mx[c] = x;
    }
  }

  // ---- pack: images first (bufferViews 0..2), then the new attributes ----
  const chunks = [];
  let cursor = 0;
  const pad4 = n => (n + 3) & ~3;
  const views = [];
  const push = (buf, target) => {
    const off = pad4(cursor);
    if (off > cursor) chunks.push(Buffer.alloc(off - cursor));
    chunks.push(buf);
    cursor = off + buf.length;
    views.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) });
    return views.length - 1;
  };

  // textures: copy the original image buffer views verbatim
  const images = (json.images || []).map(img => {
    const bv = json.bufferViews[img.bufferView];
    const bytes = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    const vi = push(Buffer.from(bytes), undefined);
    return { mimeType: img.mimeType, bufferView: vi };
  });

  const pv = push(Buffer.from(nPos.buffer, nPos.byteOffset, nPos.byteLength), 34962);
  const nvr = push(Buffer.from(nNrm.buffer, nNrm.byteOffset, nNrm.byteLength), 34962);
  const uvv = uvs ? push(Buffer.from(nUV.buffer, nUV.byteOffset, nUV.byteLength), 34962) : null;
  const iv = push(Buffer.from(newIdx.buffer, newIdx.byteOffset, newIdx.byteLength), 34963);

  const accessors = [
    { bufferView: pv, componentType: 5126, count: nv, type: 'VEC3', min: mn, max: mx },
    { bufferView: nvr, componentType: 5126, count: nv, type: 'VEC3' },
  ];
  const attributes = { POSITION: 0, NORMAL: 1 };
  if (uvs) { accessors.push({ bufferView: uvv, componentType: 5126, count: nv, type: 'VEC2' }); attributes.TEXCOORD_0 = 2; }
  const idxAcc = accessors.length;
  accessors.push({ bufferView: iv, componentType: 5125, count: newIdx.length, type: 'SCALAR' });

  const binOut = Buffer.concat(chunks);
  const gltf = {
    asset: { version: '2.0', generator: 'tripo_unpack' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes, indices: idxAcc, material: 0 }] }],
    materials: json.materials,
    textures: json.textures,
    images,
    samplers: json.samplers || [{ magFilter: 9729, minFilter: 9987 }],
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: binOut.length }],
  };
  for (const k of Object.keys(gltf)) if (gltf[k] === undefined) delete gltf[k];

  const outBuf = writeGlb(gltf, binOut);
  fs.writeFileSync(outFile, outBuf);
  console.log('wrote', outFile, (outBuf.length / 1048576).toFixed(2) + ' MB',
              `${nv} verts, ${newIdx.length / 3} tris, ${images.length} textures`);
}

main().catch(e => { console.error('FAIL ' + (e.stack || e.message)); process.exit(1); });