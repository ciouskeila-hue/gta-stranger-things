// Inspect the structure of a glTF mesh primitive: is the foliage a set of
// independent leaf cards (many repeated corner positions) or one continuous
// surface? That decides whether we can thin leaves card-by-card instead of
// decimating and destroying them.
const fs = require('fs');
const path = require('path');

const file = process.argv[2];
const gltf = JSON.parse(fs.readFileSync(file, 'utf8'));
const base = path.dirname(file);

function readAccessor(i) {
  const a = gltf.accessors[i];
  const bv = gltf.bufferViews[a.bufferView];
  const buf = fs.readFileSync(path.join(base, gltf.buffers[bv.buffer].uri));
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const compType = a.componentType, type = a.type;
  const nComp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
  const CTOR = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[compType];
  const stride = bv.byteStride || 0;
  if (!stride) return new CTOR(buf.buffer, buf.byteOffset + off, a.count * nComp);
  const out = new CTOR(a.count * nComp);
  for (let e = 0; e < a.count; e++) {
    const src = new CTOR(buf.buffer, buf.byteOffset + off + e * stride, nComp);
    out.set(src, e * nComp);
  }
  return out;
}

for (const mesh of gltf.meshes) {
  for (const p of mesh.primitives) {
    const pos = readAccessor(p.attributes.POSITION);
    const idxAcc = gltf.accessors[p.indices];
    const idx = readAccessor(p.indices);
    const nv = pos.length / 3;
    // how many distinct positions are shared by more than one triangle?
    const used = new Uint32Array(nv);
    for (let i = 0; i < idx.length; i++) used[idx[i]]++;
    let perTriReuse = 0;
    for (let v = 0; v < nv; v++) if (used[v] > 6) perTriReuse++;
    // count triangles whose three corners form a thin quad pair via shared verts
    const mat = gltf.materials[p.material];
    console.log(
      `${mesh.name} | ${mat && mat.name} | tris ${idxAcc.count / 3} | verts ${nv} | ` +
      `vertsUsed>6 ${perTriReuse} (${(100 * perTriReuse / nv).toFixed(1)}%)`
    );
  }
}