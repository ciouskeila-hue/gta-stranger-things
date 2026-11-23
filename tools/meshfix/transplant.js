// Put a re-built skinned mesh (from Blender) back onto the ORIGINAL GLB's skeleton, so bones / bind pose /
// node transforms stay byte-identical and only the mesh (positions, normals, UVs, joints, weights, indices) changes.
//   node transplant.js <orig.glb> <blender.glb> <out.glb>
// Joints are matched by name (mixamorig:Hips == mixamorigHips). Mesh space is mapped with a similarity transform
// fitted on the bind joint positions of both files (Blender may export the mesh in a differently scaled space).
const fs = require('fs');
const [A, B, OUT] = process.argv.slice(2);
function readGlb(p) {
  const buf = fs.readFileSync(p), jl = buf.readUInt32LE(12);
  const J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
  const bo = 20 + jl; const BIN = buf.slice(bo + 8, bo + 8 + buf.readUInt32LE(bo));
  return { J, BIN };
}
const CT = { 5120: [1, 'readInt8'], 5121: [1, 'readUInt8'], 5122: [2, 'readInt16LE'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function readAcc(G, i) {
  const a = G.J.accessors[i], bv = G.J.bufferViews[a.bufferView], [sz, fn] = CT[a.componentType], nc = NC[a.type];
  const stride = bv.byteStride || sz * nc, off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const out = new Float64Array(a.count * nc);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < nc; c++) {
    let v = G.BIN[fn](off + k * stride + c * sz);
    if (a.normalized) v = a.componentType === 5121 ? v / 255 : a.componentType === 5123 ? v / 65535 : v;
    out[k * nc + c] = v;
  }
  return { a, data: out, nc };
}
const nm = s => s.replace(/^mixamorig:?/, '');
const G0 = readGlb(A), G1 = readGlb(B);
const sk0 = G0.J.skins[0], sk1 = G1.J.skins[0];
const names0 = sk0.joints.map(j => nm(G0.J.nodes[j].name)), names1 = sk1.joints.map(j => nm(G1.J.nodes[j].name));
const remap = names1.map(n => names0.indexOf(n === 'neutral_bone' ? 'Hips' : n));
if (remap.some(r => r < 0)) throw new Error('joint missing in original: ' + names1.filter((n, i) => remap[i] < 0).join(','));
// bind joint positions in each file's mesh space (from inverse bind matrices)
function jointPos(G, sk) {
  const ib = readAcc(G, sk.inverseBindMatrices).data;
  return sk.joints.map((_, j) => {
    const m = ib.slice(j * 16, j * 16 + 16);
    const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    const inv = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
    const t = [m[12], m[13], m[14]];
    return [0, 1, 2].map(r => -(inv[r * 3] * t[0] + inv[r * 3 + 1] * t[1] + inv[r * 3 + 2] * t[2]));
  });
}
const jp0 = jointPos(G0, sk0), jp1 = jointPos(G1, sk1);
const pairs = names1.map((_, i) => [jp1[i], jp0[remap[i]]]).filter((_, i) => names1[i] !== 'neutral_bone');
const cen = k => [0, 1, 2].map(c => pairs.reduce((s, p) => s + p[k][c], 0) / pairs.length);
const c1 = cen(0), c0 = cen(1);
const v1 = pairs.reduce((s, p) => s + (p[0][0] - c1[0]) ** 2 + (p[0][1] - c1[1]) ** 2 + (p[0][2] - c1[2]) ** 2, 0);
const v0 = pairs.reduce((s, p) => s + (p[1][0] - c0[0]) ** 2 + (p[1][1] - c0[1]) ** 2 + (p[1][2] - c0[2]) ** 2, 0);
const S = Math.sqrt(v0 / v1);
const map = p => [0, 1, 2].map(c => (p[c] - c1[c]) * S + c0[c]);
const resid = Math.sqrt(pairs.reduce((s, p) => { const q = map(p[0]); return s + (q[0] - p[1][0]) ** 2 + (q[1] - p[1][1]) ** 2 + (q[2] - p[1][2]) ** 2; }, 0) / pairs.length);
const height0 = Math.max(...jp0.map(p => p[1])) - Math.min(...jp0.map(p => p[1]));
console.log(JSON.stringify({ scale: +S.toFixed(6), resid: +resid.toExponential(2), residRel: +(resid / height0).toExponential(2) }));
if (resid / height0 > 2e-3) throw new Error('joint fit residual too large — skeletons differ (rotation?)');
// new mesh data
const pr1 = G1.J.meshes[0].primitives[0], pr0i = G0.J.meshes.findIndex(m => m.primitives.some(p => p.attributes.JOINTS_0 != null));
const pr0 = G0.J.meshes[pr0i].primitives.find(p => p.attributes.JOINTS_0 != null);
const POS = readAcc(G1, pr1.attributes.POSITION).data, NRM = readAcc(G1, pr1.attributes.NORMAL).data, UV = readAcc(G1, pr1.attributes.TEXCOORD_0).data;
const JO = readAcc(G1, pr1.attributes.JOINTS_0).data, WE = readAcc(G1, pr1.attributes.WEIGHTS_0).data, IDX = readAcc(G1, pr1.indices).data;
const n = POS.length / 3;
const pos = new Float32Array(n * 3), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (let i = 0; i < n; i++) { const q = map([POS[i * 3], POS[i * 3 + 1], POS[i * 3 + 2]]); for (let c = 0; c < 3; c++) { pos[i * 3 + c] = q[c]; mn[c] = Math.min(mn[c], q[c]); mx[c] = Math.max(mx[c], q[c]); } }
const jo = new Uint16Array(n * 4); for (let i = 0; i < n * 4; i++) jo[i] = remap[JO[i]];
const we = new Float32Array(n * 4); for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 4; k++) s += WE[i * 4 + k]; for (let k = 0; k < 4; k++) we[i * 4 + k] = WE[i * 4 + k] / (s || 1); }
// ---- rebuild original GLB: keep every bufferView still in use, drop the old mesh data, append the new
const J = G0.J;
const newData = [
  ['POSITION', Buffer.from(pos.buffer), 5126, 'VEC3', n, { min: mn, max: mx }],
  ['NORMAL', Buffer.from(new Float32Array(NRM).buffer), 5126, 'VEC3', n],
  ['TEXCOORD_0', Buffer.from(new Float32Array(UV).buffer), 5126, 'VEC2', n],
  ['JOINTS_0', Buffer.from(jo.buffer), 5123, 'VEC4', n],
  ['WEIGHTS_0', Buffer.from(we.buffer), 5126, 'VEC4', n],
  ['indices', Buffer.from(new Uint32Array(IDX).buffer), 5125, 'SCALAR', IDX.length],
];
const oldAcc = new Set([...Object.values(pr0.attributes), pr0.indices]);
for (const k of Object.keys(pr0.attributes)) if (!['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].includes(k)) delete pr0.attributes[k];
delete pr0.targets;
// referenced accessors / bufferViews after the swap
const accUsed = new Set();
for (const m of J.meshes) for (const p of m.primitives) { if (p === pr0) continue; Object.values(p.attributes).forEach(a => accUsed.add(a)); if (p.indices != null) accUsed.add(p.indices); (p.targets || []).forEach(t => Object.values(t).forEach(a => accUsed.add(a))); }
for (const s of J.skins || []) if (s.inverseBindMatrices != null) accUsed.add(s.inverseBindMatrices);
for (const an of J.animations || []) for (const s of an.samplers) { accUsed.add(s.input); accUsed.add(s.output); }
const bvUsed = new Set([...accUsed].map(a => J.accessors[a].bufferView));
for (const im of J.images || []) if (im.bufferView != null) bvUsed.add(im.bufferView);
// new BIN
const chunks = []; let off = 0;
const bvMap = new Map(), bvs = [];
const pad = () => { const p = (4 - off % 4) % 4; if (p) { chunks.push(Buffer.alloc(p)); off += p; } };
[...bvUsed].sort((a, b) => a - b).forEach(i => { const bv = J.bufferViews[i]; pad(); const data = G0.BIN.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength); bvMap.set(i, bvs.length); bvs.push({ ...bv, buffer: 0, byteOffset: off }); chunks.push(data); off += data.length; });
const accMap = new Map(), accs = [];
[...accUsed].sort((a, b) => a - b).forEach(i => { accMap.set(i, accs.length); accs.push({ ...J.accessors[i], bufferView: bvMap.get(J.accessors[i].bufferView) }); });
const newAcc = {};
for (const [k, data, ct, type, count, mm] of newData) {
  pad(); const bvi = bvs.length;
  bvs.push({ buffer: 0, byteOffset: off, byteLength: data.length, target: k === 'indices' ? 34963 : 34962 });
  chunks.push(data); off += data.length;
  newAcc[k] = accs.length; accs.push({ bufferView: bvi, componentType: ct, count, type, ...(mm || {}) });
}
pad();
for (const m of J.meshes) for (const p of m.primitives) {
  if (p === pr0) { for (const k of Object.keys(p.attributes)) p.attributes[k] = newAcc[k]; p.indices = newAcc.indices; continue; }
  for (const k of Object.keys(p.attributes)) p.attributes[k] = accMap.get(p.attributes[k]);
  if (p.indices != null) p.indices = accMap.get(p.indices);
  (p.targets || []).forEach(t => { for (const k of Object.keys(t)) t[k] = accMap.get(t[k]); });
}
for (const s of J.skins || []) if (s.inverseBindMatrices != null) s.inverseBindMatrices = accMap.get(s.inverseBindMatrices);
for (const an of J.animations || []) for (const s of an.samplers) { s.input = accMap.get(s.input); s.output = accMap.get(s.output); }
for (const im of J.images || []) if (im.bufferView != null) im.bufferView = bvMap.get(im.bufferView);
J.accessors = accs; J.bufferViews = bvs;
const BIN = Buffer.concat(chunks); J.buffers = [{ byteLength: BIN.length }];
let js = Buffer.from(JSON.stringify(J), 'utf8'); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + BIN.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4E4F534A, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(BIN.length, 0); bh.writeUInt32LE(0x004E4942, 4);
fs.writeFileSync(OUT, Buffer.concat([head, jh, js, bh, BIN]));
console.log(JSON.stringify({ verts: n, tris: IDX.length / 3, out: OUT, mb: +(fs.statSync(OUT).size / 1048576).toFixed(2) }));
