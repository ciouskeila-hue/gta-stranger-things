// neck_rim_probe.js <glb> — 头部网格下沿 / 身体脖子上沿的真实开口边（按位置焊接后只被一个三角形用的边），按方位统计高度、半径
const fs = require('fs');
const buf = Buffer.from(fs.readFileSync(process.argv[2]));
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView]; return { a, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride: bv.byteStride }; };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, CS = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 };
const rdA = (A, i, c) => { const { a, off } = A; const n = NC[a.type], cs = CS[a.componentType], st = A.stride || n * cs; const p = off + i * st + c * cs;
  if (a.componentType === 5126) return BIN.readFloatLE(p); if (a.componentType === 5125) return BIN.readUInt32LE(p); if (a.componentType === 5123) return BIN.readUInt16LE(p); return BIN.readUInt8(p); };
const skin = J.skins[0], names = skin.joints.map(j => J.nodes[j].name.replace(/^mixamorig:?/, ''));
const ib = acc(skin.inverseBindMatrices);
const jointPos = n => { const j = names.indexOf(n); const m = [...Array(16)].map((_, k) => BIN.readFloatLE(ib.off + j * 64 + k * 4));
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const inv = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
  const t = [m[12], m[13], m[14]]; return [-(inv[0] * t[0] + inv[1] * t[1] + inv[2] * t[2]), -(inv[3] * t[0] + inv[4] * t[1] + inv[5] * t[2]), -(inv[6] * t[0] + inv[7] * t[1] + inv[8] * t[2])]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], nrm = a => { const l = Math.hypot(...a); return a.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const neck = jointPos('Neck'), head = jointPos('Head'), axis = nrm(sub(head, neck));
let fwd = [0, 0, 1]; const fd = dot(fwd, axis); fwd = nrm([fwd[0] - axis[0] * fd, fwd[1] - axis[1] * fd, fwd[2] - axis[2] * fd]); const right = cross(axis, fwd);
const prims = []; for (const m of J.meshes) for (const p of m.primitives) prims.push(p);
const matName = p => J.materials[p.material].name;
const NS = 32;
function rim(p) {
  const P = acc(p.attributes.POSITION), I = acc(p.indices), n = P.a.count;
  const key = new Int32Array(n); const map = new Map(); let k = 0;
  const pos = []; for (let i = 0; i < n; i++) { const v = [rdA(P, i, 0), rdA(P, i, 1), rdA(P, i, 2)]; pos.push(v); const s = v.map(x => Math.round(x * 1e4)).join(','); if (!map.has(s)) map.set(s, k++); key[i] = map.get(s); }
  const ec = new Map(); const tri = I.a.count / 3;
  for (let t = 0; t < tri; t++) { const v = [0, 1, 2].map(c => rdA(I, t * 3 + c, 0)); for (let e = 0; e < 3; e++) { const a = key[v[e]], b = key[v[(e + 1) % 3]]; const s = a < b ? a + '_' + b : b + '_' + a; ec.set(s, (ec.get(s) || 0) + 1); } }
  const bset = new Set(); for (const [s, c] of ec) if (c === 1) { const [a, b] = s.split('_').map(Number); bset.add(a); bset.add(b); }
  const out = [];
  for (let i = 0; i < n; i++) if (bset.has(key[i])) { const d = sub(pos[i], neck), h = dot(d, axis), r = sub(d, axis.map(x => x * h)); const rr = Math.hypot(...r); if (h > -0.1 && h < 0.06 && rr < 0.12) out.push({ h, r: rr, ang: Math.atan2(dot(r, right), dot(r, fwd)) }); }
  return out;
}
const H = rim(prims.find(p => matName(p) === 'eleven_head')), S = rim(prims.find(p => matName(p) === 'eleven_skin'));
// 权重：头部 h < 3 cm、身体 −2 … +2.3 cm 的顶点，主要骨骼及权重
for (const [nm, lo, hi2] of [['eleven_head', -0.01, 0.03], ['eleven_skin', -0.02, 0.025]]) {
  const p = prims.find(q => matName(q) === nm), P = acc(p.attributes.POSITION), Jt = acc(p.attributes.JOINTS_0), Wt = acc(p.attributes.WEIGHTS_0);
  const agg = {}; let cnt = 0;
  for (let i = 0; i < P.a.count; i++) {
    const v = [rdA(P, i, 0), rdA(P, i, 1), rdA(P, i, 2)], d = sub(v, neck), h = dot(d, axis); if (h < lo || h > hi2) continue;
    const r = Math.hypot(...sub(d, axis.map(x => x * h))); if (r > 0.09) continue;
    cnt++;
    for (let c = 0; c < 4; c++) { const w = Wt.a.componentType === 5126 ? rdA(Wt, i, c) : rdA(Wt, i, c) / (Wt.a.componentType === 5121 ? 255 : 65535); if (w > 0.01) { const b = names[rdA(Jt, i, c)]; agg[b] = (agg[b] || 0) + w; } }
  }
  console.log(nm, 'verts', cnt, Object.entries(agg).sort((a, b) => b[1] - a[1]).map(([b, w]) => b + ':' + (w / cnt).toFixed(3)).join(' '));
}
console.log('head boundary verts', H.length, 'skin boundary verts (neck zone)', S.length);
const sec = a => Math.floor(((a + Math.PI) / (2 * Math.PI)) * NS) % NS;
const st = (L) => { const o = [...Array(NS)].map(() => []); for (const v of L) o[sec(v.ang)].push(v); return o; };
const hs = st(H), ss = st(S);
const f = x => x == null ? '   -  ' : (x * 100).toFixed(2).padStart(6);
console.log('sec  head: hmin  hmax  rmax | skin: hmin hmax  r@max');
for (let s = 0; s < NS; s++) {
  const a = hs[s], b = ss[s];
  const hmin = a.length ? Math.min(...a.map(v => v.h)) : null, hmax = a.length ? Math.max(...a.map(v => v.h)) : null, rmax = a.length ? Math.max(...a.map(v => v.r)) : null;
  const shmin = b.length ? Math.min(...b.map(v => v.h)) : null, shmax = b.length ? Math.max(...b.map(v => v.h)) : null;
  const rAt = b.length ? b.reduce((m, v) => v.h > m.h ? v : m).r : null;
  console.log(String(s).padStart(3), f(hmin), f(hmax), f(rmax), '|', f(shmin), f(shmax), f(rAt), a.length, b.length);
}
