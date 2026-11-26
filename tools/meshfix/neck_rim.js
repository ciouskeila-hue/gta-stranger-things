// neck_rim.js — 十一脖子接缝（第二版几何）：
//   1 头部下沿“锯齿”（原扫描的病号服领口残片：高低不齐的齿、往外翘的小片）按方位切成一条平滑的下沿曲线 hc(θ)：
//     低于 hc 的头部顶点挤到 hc 上（那一截三角形退化成零面积，看不见）
//   2 下沿以上 3.8 cm 的头部半径：下沿处比身体脖子“小”0.6 mm（头部的边藏在身体皮肤下面），往上 6 mm 变成比身体大 1.2 mm，
//     再往上平滑回到原来的形状 —— 两层皮在下沿上方 ~2.5 mm 处交叉，交叉线上两边颜色、法线、材质完全一样，看不出边
//     身体脖子在 hc + 2 mm 以上往里收 3 mm（藏在头部里面，转头时不穿出来）
//   3 头部下沿 2 cm 的法线换成正下方身体的法线；2.5 cm 的蒙皮权重向身体同一处的权重过渡（下沿跟着身体一起动，不撕开、不穿出）
//      —— 骨架、其他所有顶点的权重都不动
//   4 FACTORS=<neck_factors.json>：身体皮肤顶点色按方位调到头部的外观（接缝处全量，往下 12 cm 渐隐）
//   5 两种材质的高光强度统一
//   node neck_rim.js <in.glb> <out.glb>        环境变量 FACTORS
const fs = require('fs');
const [IN, OUT] = process.argv.slice(2);
const buf = Buffer.from(fs.readFileSync(IN));
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView]; return { a, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride: bv.byteStride }; };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, CS = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 };
const raw = (A, i, c) => { const { a, off } = A; const n = NC[a.type], cs = CS[a.componentType], st = A.stride || n * cs; const p = off + i * st + c * cs;
  if (a.componentType === 5126) return BIN.readFloatLE(p); if (a.componentType === 5125) return BIN.readUInt32LE(p); if (a.componentType === 5123) return BIN.readUInt16LE(p); return BIN.readUInt8(p); };
const nrmd = (A, i, c) => { const v = raw(A, i, c), t = A.a.componentType; return t === 5126 ? v : t === 5123 ? v / 65535 : v / 255; };
const wraw = (A, i, c, v) => { const { a, off } = A; const n = NC[a.type], cs = CS[a.componentType], st = A.stride || n * cs; const p = off + i * st + c * cs;
  if (a.componentType === 5126) BIN.writeFloatLE(v, p); else if (a.componentType === 5123) BIN.writeUInt16LE(v, p); else if (a.componentType === 5125) BIN.writeUInt32LE(v, p); else BIN.writeUInt8(v, p); };
const skin = J.skins[0], names = skin.joints.map(j => J.nodes[j].name.replace(/^mixamorig:?/, ''));
const ib = acc(skin.inverseBindMatrices);
const jointPos = n => { const j = names.indexOf(n); const m = [...Array(16)].map((_, k) => BIN.readFloatLE(ib.off + j * 64 + k * 4));
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const inv = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
  const t = [m[12], m[13], m[14]]; return [-(inv[0] * t[0] + inv[1] * t[1] + inv[2] * t[2]), -(inv[3] * t[0] + inv[4] * t[1] + inv[5] * t[2]), -(inv[6] * t[0] + inv[7] * t[1] + inv[8] * t[2])]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a);
const nrm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const neck = jointPos('Neck'), head = jointPos('Head'), axis = nrm(sub(head, neck));
const unit = 0.0534 / len(sub(head, neck));                      // 网格空间 → 米（和 neckseam.js 一致）
let fwd = [0, 0, 1]; { const d = dot(fwd, axis); fwd = nrm([fwd[0] - axis[0] * d, fwd[1] - axis[1] * d, fwd[2] - axis[2] * d]); } const right = cross(axis, fwd);
const matIdx = n => J.materials.findIndex(m => m.name === n);
const prims = []; for (const m of J.meshes) for (const p of m.primitives) prims.push(p);
const skinP = prims.find(p => p.material === matIdx('eleven_skin')), headP = prims.find(p => p.material === matIdx('eleven_head'));
const posS = acc(skinP.attributes.POSITION), posH = acc(headP.attributes.POSITION);
const geo = (P, i) => { const p = [raw(P, i, 0), raw(P, i, 1), raw(P, i, 2)]; const d = sub(p, neck), hh = dot(d, axis), rv = sub(d, axis.map(x => x * hh)); return { p, hh, h: hh * unit, rv, r: len(rv) * unit, ang: Math.atan2(dot(rv, right), dot(rv, fwd)) }; };
const nH = posH.a.count, nS = posS.a.count;
const GH = [...Array(nH)].map((_, i) => geo(posH, i)), GS = [...Array(nS)].map((_, i) => geo(posS, i));
let hmin = Infinity; for (const g of GH) hmin = Math.min(hmin, g.h);
const NS = 48, secF = a => ((a + Math.PI) / (2 * Math.PI)) * NS;
const ringAt = (R, a) => { const f = secF(a), s0 = Math.floor(f) % NS, s1 = (s0 + 1) % NS, t = f - Math.floor(f); return R[(s0 + NS) % NS] * (1 - t) + R[s1] * t; };
const fillRing = (R) => { for (let s = 0; s < NS; s++) if (R[s] == null) { for (let d = 1; d < NS; d++) { const a = R[(s + d) % NS] ?? R[(s - d + NS) % NS]; if (a != null) { R[s] = a; break; } } } return R; };
// ---- 1 头部真实开口边（按位置焊接）
function boundary(P, prim) {
  const I = acc(prim.indices), n = P.a.count, key = new Int32Array(n), map = new Map(); let k = 0;
  for (let i = 0; i < n; i++) { const s = [0, 1, 2].map(c => Math.round(raw(P, i, c) * 1e4)).join(','); if (!map.has(s)) map.set(s, k++); key[i] = map.get(s); }
  const ec = new Map(); for (let t = 0; t < I.a.count / 3; t++) { const v = [0, 1, 2].map(c => raw(I, t * 3 + c, 0)); for (let e = 0; e < 3; e++) { const a = key[v[e]], b = key[v[(e + 1) % 3]]; const s = a < b ? a * 1e6 + b : b * 1e6 + a; ec.set(s, (ec.get(s) || 0) + 1); } }
  const bk = new Set(); for (const [s, c] of ec) if (c === 1) { bk.add(Math.floor(s / 1e6)); bk.add(s % 1e6); }
  const out = []; for (let i = 0; i < n; i++) if (bk.has(key[i])) out.push(i); return out;
}
const bH = boundary(posH, headP).filter(i => GH[i].h - hmin < 0.04 && GH[i].r < 0.1);
const hcL = [...Array(NS)].map(() => []);
for (const i of bH) hcL[Math.floor(secF(GH[i].ang)) % NS].push(GH[i].h - hmin);
let hc = hcL.map(L => L.length ? Math.max(...L) : null); fillRing(hc);
const med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const hcMed = med(hc); hc = hc.map(v => Math.min(v, hcMed + 0.006));                 // 个别特别高的齿不让整条线跟着抬
hc = hc.map((_, s) => Math.max(hc[(s - 1 + NS) % NS], hc[s], hc[(s + 1) % NS]));      // 盖住两边的齿
for (let it = 0; it < 2; it++) hc = hc.map((_, s) => (hc[(s - 1 + NS) % NS] + 2 * hc[s] + hc[(s + 1) % NS]) / 4);
hc = hc.map(v => v + 0.0005);
console.log('cut hc(cm) by sector', hc.map(v => (v * 100).toFixed(2)).join(' '));
// ---- 身体脖子半径剖面 rB(θ, h)：每个方位、每 5 mm 一格的中位数
const HB0 = -0.03, HBS = 0.005, NB = 12;
const rbL = [...Array(NS)].map(() => [...Array(NB)].map(() => []));
for (const g of GS) { const h = g.h - hmin; if (h < HB0 || h >= HB0 + NB * HBS || g.r > 0.1) continue; rbL[Math.floor(secF(g.ang)) % NS][Math.floor((h - HB0) / HBS)].push(g.r); }
const rB = rbL.map(row => { const r = row.map(L => L.length ? med(L) : null); let last = null; for (let b = 0; b < NB; b++) { if (r[b] == null) r[b] = last; else last = r[b]; } last = null; for (let b = NB - 1; b >= 0; b--) { if (r[b] == null) r[b] = last; else last = r[b]; } return r; });
for (let b = 0; b < NB; b++) { const col = rB.map(r => r[b]); fillRing(col); col.forEach((v, s) => { rB[s][b] = v; }); }
const rBat = (a, h) => { const f = (h - HB0) / HBS - 0.5, b0 = Math.max(0, Math.min(NB - 1, Math.floor(f))), b1 = Math.min(NB - 1, b0 + 1), t = Math.max(0, Math.min(1, f - b0));
  const fs_ = secF(a), s0 = Math.floor(fs_) % NS, s1 = (s0 + 1) % NS, u = fs_ - Math.floor(fs_);
  const v0 = rB[s0][b0] * (1 - t) + rB[s0][b1] * t, v1 = rB[s1][b0] * (1 - t) + rB[s1][b1] * t; return v0 * (1 - u) + v1 * u; };
// ---- 2 头部下沿：切平 + 半径剖面
let squashed = 0, moved = 0, maxPull = 0;
const newH = new Float64Array(nH);
for (let i = 0; i < nH; i++) {
  const g = GH[i]; let h = g.h - hmin; const c = ringAt(hc, g.ang);
  newH[i] = h;
  // 正面 ±60°（下巴底下）只处理 2.2 cm；离身体脖子半径 2 cm 以外、又已经离下沿 1.2 cm 以上的点是下巴 / 下颌，不碰
  const top = Math.abs(g.ang) < Math.PI / 3 ? 0.022 : 0.038;
  if (h > c + top || g.r > 0.12 || g.r < 1e-5) continue;
  if (h - c > 0.012 && g.r > rBat(g.ang, Math.max(h, c)) + 0.02) continue;
  if (h < c) { h = c; squashed++; }
  const d = h - c;
  const off = -0.0006 + 0.0018 * smooth(0, 0.006, d);
  const rLow = rBat(g.ang, h) + off;
  const t = smooth(0.006, top, d);
  const rt = rLow * (1 - t) + g.r * t;
  maxPull = Math.max(maxPull, Math.abs(rt - g.r));
  const s = (rt / unit) / (g.r / unit), hh = (h + hmin) / unit;
  const np = [neck[0] + axis[0] * hh + g.rv[0] * s, neck[1] + axis[1] * hh + g.rv[1] * s, neck[2] + axis[2] * hh + g.rv[2] * s];
  for (let k = 0; k < 3; k++) BIN.writeFloatLE(np[k], posH.off + i * (posH.stride || 12) + k * 4);
  newH[i] = h; moved++;
}
console.log('head rim: squashed', squashed, 'moved', moved, 'max radial change (mm)', (maxPull * 1000).toFixed(1));
// 身体：hc + 2 mm 以上往里收 3 mm
let tucked = 0;
for (let i = 0; i < nS; i++) {
  const g = GS[i]; const h = g.h - hmin, c = ringAt(hc, g.ang);
  const k = smooth(c + 0.002, c + 0.008, h) * (1 - smooth(0.085, 0.11, g.r));
  if (k < 1e-4 || g.r < 1e-5) continue;
  const s = Math.max(0, g.r - 0.003 * k) / g.r;
  const np = [neck[0] + axis[0] * g.hh + g.rv[0] * s, neck[1] + axis[1] * g.hh + g.rv[1] * s, neck[2] + axis[2] * g.hh + g.rv[2] * s];
  for (let q = 0; q < 3; q++) BIN.writeFloatLE(np[q], posS.off + i * (posS.stride || 12) + q * 4);
  tucked++;
}
console.log('body neck tucked', tucked);
const bbox = (P) => { const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.a.count; i++) for (let c = 0; c < 3; c++) { const v = raw(P, i, c); mn[c] = Math.min(mn[c], v); mx[c] = Math.max(mx[c], v); } P.a.min = mn; P.a.max = mx; };
bbox(posH); bbox(posS);
// ---- 3 法线 + 权重：头部下沿 → 正下方身体
const nrmH = acc(headP.attributes.NORMAL), nrmS = acc(skinP.attributes.NORMAL);
const JH = acc(headP.attributes.JOINTS_0), WH = acc(headP.attributes.WEIGHTS_0), JS = acc(skinP.attributes.JOINTS_0), WS = acc(skinP.attributes.WEIGHTS_0);
const bodyPts = [];
for (let i = 0; i < nS; i++) { const g = GS[i], h = g.h - hmin; if (h > -0.02 && h < 0.03 && g.r < 0.1) bodyPts.push(i); }
const curS = i => [raw(posS, i, 0), raw(posS, i, 1), raw(posS, i, 2)];
const BP = bodyPts.map(i => ({ i, p: curS(i) }));
let nb = 0, wb = 0;
const wtype = WH.a.componentType, wmax = wtype === 5126 ? 1 : wtype === 5123 ? 65535 : 255;
for (let i = 0; i < nH; i++) {
  const d = newH[i] - ringAt(hc, GH[i].ang); if (d > 0.025) continue;
  const p = [raw(posH, i, 0), raw(posH, i, 1), raw(posH, i, 2)];
  // 同一处下方（高度不高于这个点）的身体顶点，最近 3 个
  const near = []; for (const b of BP) { const dd = Math.hypot(b.p[0] - p[0], b.p[1] - p[1], b.p[2] - p[2]); if (near.length < 3) { near.push([dd, b.i]); near.sort((x, y) => x[0] - y[0]); } else if (dd < near[2][0]) { near[2] = [dd, b.i]; near.sort((x, y) => x[0] - y[0]); } }
  if (!near.length) continue;
  const kn = 1 - smooth(0.003, 0.02, d);
  if (kn > 1e-3) {
    let nn = [0, 0, 0]; for (const [dd, bi] of near) { const w = 1 / Math.max(1e-4, dd); for (let c = 0; c < 3; c++) nn[c] += raw(nrmS, bi, c) * w; } nn = nrm(nn);
    const on = [raw(nrmH, i, 0), raw(nrmH, i, 1), raw(nrmH, i, 2)];
    const nw = nrm(on.map((v, c) => v * (1 - kn) + nn[c] * kn)); for (let c = 0; c < 3; c++) wraw(nrmH, i, c, nw[c]); nb++;
  }
  // 正面（喉咙到下巴底下很短）只过渡 1 cm，不然低头时喉咙那一截被身体拽住、折进下巴里
  const front = Math.abs(GH[i].ang) < Math.PI / 3;
  const kw = 1 - smooth(front ? 0.002 : 0.004, front ? 0.01 : 0.02, d);
  if (kw > 1e-3 && process.env.NOWEIGHT !== '1') {
    const m = new Map();
    for (let c = 0; c < 4; c++) { const w = nrmd(WH, i, c); if (w > 0) m.set(raw(JH, i, c), (m.get(raw(JH, i, c)) || 0) + w * (1 - kw)); }
    let ws = 0; const bw = new Map();
    for (const [dd, bi] of near) { const w = 1 / Math.max(1e-4, dd); ws += w; for (let c = 0; c < 4; c++) { const x = nrmd(WS, bi, c); if (x > 0) bw.set(raw(JS, bi, c), (bw.get(raw(JS, bi, c)) || 0) + x * w); } }
    for (const [j, w] of bw) m.set(j, (m.get(j) || 0) + w / ws * kw);
    const top = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4); const tot = top.reduce((a, b) => a + b[1], 0) || 1;
    const ws4 = [0, 1, 2, 3].map(c => top[c] ? top[c][1] / tot : 0);
    let wi = ws4;
    if (wtype !== 5126) { wi = ws4.map(w => Math.round(w * wmax)); const rem = wmax - wi.reduce((a, b) => a + b, 0); wi[0] += rem; }
    for (let c = 0; c < 4; c++) { wraw(JH, i, c, top[c] ? top[c][0] : 0); wraw(WH, i, c, wi[c]); }
    wb++;
  }
}
console.log('head rim normals blended', nb, 'weights blended', wb, 'weight type', wtype, 'joint type', JH.a.componentType);
// ---- 4 身体顶点色
const colS = acc(skinP.attributes.COLOR_0), ncol = NC[colS.a.type];
const C = new Float32Array(nS * 4);
for (let i = 0; i < nS; i++) { for (let c = 0; c < ncol; c++) C[i * 4 + c] = nrmd(colS, i, c); if (ncol === 3) C[i * 4 + 3] = 1; }
let nc = 0, maxF = 0;
if (process.env.FACTORS) {
  const F = JSON.parse(fs.readFileSync(process.env.FACTORS, 'utf8')), NSF = F.NS;
  for (let i = 0; i < nS; i++) {
    const g = GS[i]; const h = g.h - hmin; if (h < -0.125) continue;
    const w = smooth(-0.12, -0.02, h) * (1 - smooth(0.11, 0.17, g.r)); if (w < 1e-3) continue;
    const f = ((g.ang + Math.PI) / (2 * Math.PI)) * NSF, s0 = Math.floor(f) % NSF, s1 = (s0 + 1) % NSF, t = f - Math.floor(f);
    for (let c = 0; c < 3; c++) { const k = 1 + ((F.fac[s0][c] * (1 - t) + F.fac[s1][c] * t) - 1) * w; maxF = Math.max(maxF, k); C[i * 4 + c] *= k; }
    nc++;
  }
}
console.log('body colours adjusted', nc, 'max factor', maxF.toFixed(2));
// ---- 5 高光强度
{ const sm = J.materials[matIdx('eleven_skin')], hm = J.materials[matIdx('eleven_head')]; const hs = hm.extensions && hm.extensions.KHR_materials_specular; if (hs && sm.extensions && sm.extensions.KHR_materials_specular) sm.extensions.KHR_materials_specular.specularFactor = hs.specularFactor; }
// ---- 写出（身体 COLOR_0 换成浮点 VEC4）
const pad4 = b => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);
const binA = pad4(BIN), add = Buffer.from(C.buffer);
J.bufferViews.push({ buffer: 0, byteOffset: binA.length, byteLength: add.length, target: 34962 });
const mn = [Infinity, Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity, -Infinity];
for (let i = 0; i < nS; i++) for (let c = 0; c < 4; c++) { mn[c] = Math.min(mn[c], C[i * 4 + c]); mx[c] = Math.max(mx[c], C[i * 4 + c]); }
J.accessors.push({ bufferView: J.bufferViews.length - 1, componentType: 5126, count: nS, type: 'VEC4', min: mn, max: mx });
skinP.attributes.COLOR_0 = J.accessors.length - 1;
const newBin = pad4(Buffer.concat([binA, add])); J.buffers[0].byteLength = newBin.length;
let js = Buffer.from(JSON.stringify(J), 'utf8'); if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
const h12 = Buffer.alloc(12); h12.writeUInt32LE(0x46546c67, 0); h12.writeUInt32LE(2, 4); h12.writeUInt32LE(12 + 8 + js.length + 8 + newBin.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(newBin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(OUT, Buffer.concat([h12, jh, js, bh, newBin]));
console.log('wrote', OUT, fs.statSync(OUT).size);
