// neck_folds.js <glb> — 头部网格脖子一带（下沿以上 0–10 cm）里“几何法线和顶点法线对不上”的三角形（折叠 / 反向的小片）
const fs = require('fs');
const buf = Buffer.from(fs.readFileSync(process.argv[2]));
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView]; return { a, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride: bv.byteStride }; };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, CS = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 };
const raw = (A, i, c) => { const { a, off } = A; const n = NC[a.type], cs = CS[a.componentType], st = A.stride || n * cs; const p = off + i * st + c * cs;
  if (a.componentType === 5126) return BIN.readFloatLE(p); if (a.componentType === 5125) return BIN.readUInt32LE(p); if (a.componentType === 5123) return BIN.readUInt16LE(p); return BIN.readUInt8(p); };
const skin = J.skins[0], names = skin.joints.map(j => J.nodes[j].name.replace(/^mixamorig:?/, ''));
const ib = acc(skin.inverseBindMatrices);
const jointPos = n => { const j = names.indexOf(n); const m = [...Array(16)].map((_, k) => BIN.readFloatLE(ib.off + j * 64 + k * 4));
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const inv = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
  const t = [m[12], m[13], m[14]]; return [-(inv[0] * t[0] + inv[1] * t[1] + inv[2] * t[2]), -(inv[3] * t[0] + inv[4] * t[1] + inv[5] * t[2]), -(inv[6] * t[0] + inv[7] * t[1] + inv[8] * t[2])]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(...a), nrm = a => { const l = len(a) || 1; return a.map(x => x / l); };
const neck = jointPos('Neck'), head = jointPos('Head'), axis = nrm(sub(head, neck));
let fwd = [0, 0, 1]; { const d = dot(fwd, axis); fwd = nrm([fwd[0] - axis[0] * d, fwd[1] - axis[1] * d, fwd[2] - axis[2] * d]); } const right = cross(axis, fwd);
const p = J.meshes.flatMap(m => m.primitives).find(q => J.materials[q.material].name === 'eleven_head');
const P = acc(p.attributes.POSITION), N = acc(p.attributes.NORMAL), I = acc(p.indices);
let hmin = Infinity; for (let i = 0; i < P.a.count; i++) hmin = Math.min(hmin, dot(sub([raw(P, i, 0), raw(P, i, 1), raw(P, i, 2)], neck), axis));
const bins = {}; let bad = 0, tot = 0; const ex = [];
for (let t = 0; t < I.a.count / 3; t++) {
  const v = [0, 1, 2].map(c => raw(I, t * 3 + c, 0)), q = v.map(i => [raw(P, i, 0), raw(P, i, 1), raw(P, i, 2)]);
  const c = q.reduce((a, b) => [a[0] + b[0] / 3, a[1] + b[1] / 3, a[2] + b[2] / 3], [0, 0, 0]);
  const d = sub(c, neck), h = dot(d, axis) - hmin; if (h > 0.10) continue;
  const rv = sub(d, axis.map(x => x * dot(d, axis))); if (len(rv) > 0.11) continue;
  tot++;
  const gn = cross(sub(q[1], q[0]), sub(q[2], q[0])), area = len(gn) / 2; const g = nrm(gn);
  const vn = nrm(v.map(i => [raw(N, i, 0), raw(N, i, 1), raw(N, i, 2)]).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]));
  const k = dot(g, vn), out = dot(g, nrm(rv));
  if (k < 0.3 || out < -0.2) { bad++; const ang = Math.atan2(dot(rv, right), dot(rv, fwd)) * 180 / Math.PI; const key = `h${Math.floor(h * 100)}cm a${Math.round(ang / 30) * 30}`; bins[key] = (bins[key] || 0) + 1; if (ex.length < 12) ex.push({ t, h: +(h * 100).toFixed(1), ang: Math.round(ang), k: +k.toFixed(2), out: +out.toFixed(2), area_mm2: +(area * 1e6).toFixed(2) }); }
}
console.log('tris in neck zone', tot, 'suspicious', bad);
console.log(JSON.stringify(bins));
console.log(JSON.stringify(ex));
