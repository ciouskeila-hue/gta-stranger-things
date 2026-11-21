// Shared helpers for reading Poly Haven source glTF (separate .bin + external
// textures) and writing single-file GLBs.
//
// Loaded by bake_trees.js and verify_trees.js. No npm dependencies.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CT = {
  5120: Int8Array, 5121: Uint8Array, 5122: Int16Array,
  5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array,
};
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const CSIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

// Read one accessor as a typed array of `count * components` values.
function readAccessor(gltf, bin, index) {
  const a = gltf.accessors[index];
  const bv = gltf.bufferViews[a.bufferView];
  const C = CT[a.componentType];
  const n = NC[a.type];
  if (!C || !n) throw new Error('accessor ' + index + ': unsupported ' + a.componentType + '/' + a.type);
  const elem = CSIZE[a.componentType] * n;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || 0;
  const out = new C(a.count * n);
  // DataView reads: Node Buffers are not guaranteed to be aligned for typed
  // array views, and a misaligned Float32Array view throws.
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.length);
  const read = {
    5120: (o) => dv.getInt8(o),
    5121: (o) => dv.getUint8(o),
    5122: (o) => dv.getInt16(o, true),
    5123: (o) => dv.getUint16(o, true),
    5125: (o) => dv.getUint32(o, true),
    5126: (o) => dv.getFloat32(o, true),
  }[a.componentType];
  const s = stride || elem;
  for (let e = 0; e < a.count; e++) {
    const o = base + e * s;
    for (let k = 0; k < n; k++) out[e * n + k] = read(o + k * CSIZE[a.componentType]);
  }
  return out;
}

// Column-major 4x4 from a glTF node's TRS or matrix.
function nodeMatrix(n) {
  if (n.matrix) return n.matrix.slice();
  const t = n.translation || [0, 0, 0];
  const q = n.rotation || [0, 0, 0, 1];
  const s = n.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function multiply(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let v = 0;
      for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = v;
    }
  }
  return o;
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// Transform points by a matrix (column-major glTF convention).
function transformPoint(m, x, y, z, out, o) {
  out[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
  out[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
  out[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
}

// Read a source model directory: <dir>/<id>_1k.gltf + <id>.bin.
function loadSource(id, root) {
  const dir = path.join(root, 'trees_raw', id);
  const gltfPath = path.join(dir, `${id}_1k.gltf`);
  const gltf = JSON.parse(fs.readFileSync(gltfPath, 'utf8'));
  if (gltf.buffers.length !== 1) throw new Error(id + ': expected a single buffer');
  const binPath = path.join(dir, gltf.buffers[0].uri);
  const bin = fs.readFileSync(binPath);
  if (bin.length !== gltf.buffers[0].byteLength) {
    throw new Error(`${id}: bin is ${bin.length} bytes, glTF declares ${gltf.buffers[0].byteLength}`);
  }
  return { id, dir, gltf, bin };
}

// Enumerate every mesh primitive as world-space geometry, resolving node TRS.
// Returns [{ meshName, materialIndex, materialName, tris, positions:[x,y,z...],
//            uvs:[[u,v]...], uvs1, worldMin, worldMax }]
function enumeratePrimitives(src, opts) {
  const { gltf } = src;
  const wantNormals = !!(opts && opts.normals);
  const onlyNodes = opts && opts.onlyNodes ? new Set(opts.onlyNodes) : null;
  const out = [];
  const scene = gltf.scenes[gltf.scene || 0];
  const visit = (nodeIndex, parent) => {
    const node = gltf.nodes[nodeIndex];
    const world = multiply(parent, nodeMatrix(node));
    if (node.mesh !== undefined && (!onlyNodes || onlyNodes.has(node.name))) {
      const mesh = gltf.meshes[node.mesh];
      for (const prim of mesh.primitives) {
        const pos = readAccessor(gltf, src.bin, prim.attributes.POSITION);
        const idx = readAccessor(gltf, src.bin, prim.indices);
        const uv0 = prim.attributes.TEXCOORD_0 !== undefined
          ? readAccessor(gltf, src.bin, prim.attributes.TEXCOORD_0) : null;
        const uv1 = prim.attributes.TEXCOORD_1 !== undefined
          ? readAccessor(gltf, src.bin, prim.attributes.TEXCOORD_1) : null;
        let nrm = null;
        if (wantNormals && prim.attributes.NORMAL !== undefined) {
          const rn = readAccessor(gltf, src.bin, prim.attributes.NORMAL);
          nrm = new Float32Array(rn.length);
          const w = world;
          for (let v = 0; v < nrm.length / 3; v++) {
            const x = rn[v * 3], y = rn[v * 3 + 1], z = rn[v * 3 + 2];
            let nx = w[0] * x + w[4] * y + w[8] * z;
            let ny = w[1] * x + w[5] * y + w[9] * z;
            let nz = w[2] * x + w[6] * y + w[10] * z;
            const l = Math.hypot(nx, ny, nz) || 1;
            nrm[v * 3] = nx / l; nrm[v * 3 + 1] = ny / l; nrm[v * 3 + 2] = nz / l;
          }
        }
        const nv = pos.length / 3;
        const p = new Float32Array(nv * 3);
        for (let v = 0; v < nv; v++) {
          transformPoint(world, pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], p, v * 3);
        }
        // world-space normal flip risk: Poly Haven models have no mirrored nodes,
        // so vertex order is preserved as-is.
        const mat = gltf.materials[prim.material];
        let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let v = 0; v < nv; v++) {
          for (let k = 0; k < 3; k++) {
            if (p[v * 3 + k] < mn[k]) mn[k] = p[v * 3 + k];
            if (p[v * 3 + k] > mx[k]) mx[k] = p[v * 3 + k];
          }
        }
        out.push({
          meshName: mesh.name,
          nodeName: node.name || ('node' + nodeIndex),
          materialIndex: prim.material,
          materialName: mat.name,
          material: mat,
          tris: idx.length / 3,
          indices: idx,
          positions: p,
          normals: nrm,
          uvs: uv0,
          uvs1: uv1,
          worldMin: mn,
          worldMax: mx,
        });
      }
    }
    for (const c of node.children || []) visit(c, world);
  };
  for (const n of scene.nodes) visit(n, IDENTITY);
  return out;
}

// ---------------------------------------------------------------------------
// minimal PNG writer (RGBA8) and reader helpers for the texture pipeline
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function decodePNGtoRGBA(buf) {
  // 8-bit grey / RGB / RGBA non-interlaced only — sufficient for the masks we use.
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8, w = 0, h = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(Buffer.from(data));
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error('png bitDepth ' + bitDepth + ' unsupported');
  if (interlace) throw new Error('interlaced png unsupported');
  const chan = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!chan) throw new Error('png colorType ' + colorType);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * chan;
  const rgba = new Uint8Array(w * h * 4);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[p++];
    const line = Buffer.from(raw.subarray(p, p + stride));
    p += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= chan ? line[i - chan] : 0;
      const b = prev[i];
      const c = i >= chan ? prev[i - chan] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      line[i] = v & 0xff;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (chan === 4) {
        rgba[o] = line[x * 4]; rgba[o + 1] = line[x * 4 + 1];
        rgba[o + 2] = line[x * 4 + 2]; rgba[o + 3] = line[x * 4 + 3];
      } else if (chan === 3) {
        rgba[o] = line[x * 3]; rgba[o + 1] = line[x * 3 + 1];
        rgba[o + 2] = line[x * 3 + 2]; rgba[o + 3] = 255;
      } else if (chan === 2) {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = line[x * 2];
        rgba[o + 3] = line[x * 2 + 1];
      } else {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = rgba[o + 3] = line[x];
      }
    }
    prev = line;
  }
  return { width: w, height: h, data: rgba };
}

module.exports = {
  readAccessor, nodeMatrix, multiply, transformPoint, IDENTITY,
  loadSource, enumeratePrimitives,
  encodePNG, decodePNGtoRGBA, crc32,
};