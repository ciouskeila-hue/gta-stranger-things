// neckseam.js — 十一脖子接缝：按“绕脖子的方位”把身体皮肤在接缝下面的颜色调到和头部贴图一样，
// 沿脖子往下 7 cm 渐隐、离脖子轴 10–16 cm 以外（肩膀、手臂）不动。只改身体皮肤那个图元的顶点色 COLOR_0。
//   node neckseam.js <in.glb> <neck_profile.json> <out.glb>
//   neck_profile.json 来自 tools/blender/neck_profile.py：键 "S|方位|高度格" / "H|方位|高度格" → [r,g,b,样本数]
//   方位 0..7 = 前、左前、左、左后、后、右后、右、右前；高度格 = floor(h / 0.5 cm)，h 从头部材质最低处量起
const fs = require('fs');
const [IN, PROF, OUT] = process.argv.slice(2);
const buf = Buffer.from(fs.readFileSync(IN));
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView]; return { a, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride: bv.byteStride }; };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const CS = { 5126: 4, 5123: 2, 5121: 1 };
const rd = (A, i, c) => { const { a, off } = A; const n = NC[a.type], cs = CS[a.componentType], st = A.stride || n * cs; const p = off + i * st + c * cs;
  if (a.componentType === 5126) return BIN.readFloatLE(p); if (a.componentType === 5123) return BIN.readUInt16LE(p) / 65535; return BIN.readUInt8(p) / 255; };
const wr = (A, i, c, v) => { const { a, off } = A; const n = NC[a.type], cs = CS[a.componentType], st = A.stride || n * cs; const p = off + i * st + c * cs; v = Math.max(0, v);
  if (a.componentType === 5126) BIN.writeFloatLE(v, p); else if (a.componentType === 5123) BIN.writeUInt16LE(Math.min(65535, Math.round(v * 65535)), p); else BIN.writeUInt8(Math.min(255, Math.round(v * 255)), p); };
// 关节位置（网格空间）= inverseBindMatrix 的逆的平移
const skin = J.skins[0], names = skin.joints.map(j => J.nodes[j].name.replace(/^mixamorig:?/, ''));
const ib = acc(skin.inverseBindMatrices);
const jointPos = n => {
  const j = names.indexOf(n); const m = [...Array(16)].map((_, k) => BIN.readFloatLE(ib.off + j * 64 + k * 4));
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const inv = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
  const t = [m[12], m[13], m[14]];
  return [-(inv[0] * t[0] + inv[1] * t[1] + inv[2] * t[2]), -(inv[3] * t[0] + inv[4] * t[1] + inv[5] * t[2]), -(inv[6] * t[0] + inv[7] * t[1] + inv[8] * t[2])];
};
const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: a => Math.hypot(...a),
  norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s] };
const neck = jointPos('Neck'), head = jointPos('Head');
const axis = V.norm(V.sub(head, neck));
const unit = 0.0534 / V.len(V.sub(head, neck));           // 网格空间 → 米（neck_profile 量出来脖子到头 5.34 cm）
let fwd = [0, 0, 1]; fwd = V.norm(V.sub(fwd, V.mul(axis, V.dot(fwd, axis)))); const right = V.cross(axis, fwd);
// 材质 → 图元
const matIdx = n => J.materials.findIndex(m => m.name === n);
const prims = [];
for (const m of J.meshes) for (const p of m.primitives) prims.push(p);
const skinP = prims.find(p => p.material === matIdx('eleven_skin')), headP = prims.find(p => p.material === matIdx('eleven_head'));
if (!skinP || !headP) throw new Error('skin/head primitive not found');
if (skinP.attributes.COLOR_0 == null) throw new Error('skin primitive has no COLOR_0');
const posS = acc(skinP.attributes.POSITION), posH = acc(headP.attributes.POSITION), colS = acc(skinP.attributes.COLOR_0);
const hOf = (P, i) => { const p = [rd(P, i, 0), rd(P, i, 1), rd(P, i, 2)]; const d = V.sub(p, neck); const h = V.dot(d, axis); const r = V.sub(d, V.mul(axis, h)); return { h: h * unit, r: V.len(r) * unit, ang: Math.atan2(V.dot(r, right), V.dot(r, fwd)) }; };
let hmin = Infinity; for (let i = 0; i < posH.a.count; i++) hmin = Math.min(hmin, hOf(posH, i).h);
// 每个方位的目标倍率：头部 0.5–2 cm 的平均颜色 / 身体 -1–0 cm 的平均颜色（身体这里已经包含现有顶点色）
// NOCOLOR=1：头部下沿的贴图已经按身体的颜色画好（neck_paint2.py），身体不再调色
const NOCOLOR = process.env.NOCOLOR === '1';
const prof = NOCOLOR ? {} : JSON.parse(fs.readFileSync(PROF, 'utf8'));
const avg = (m, s, b0, b1) => { const a = [0, 0, 0]; let n = 0; for (let b = b0; b <= b1; b++) { const v = prof[`${m}|${s}|${b}`]; if (v && v[3] >= 2) { for (let c = 0; c < 3; c++) a[c] += v[c] * v[3]; n += v[3]; } } return n ? a.map(x => x / n) : null; };
const fac = [];
for (let s = 0; s < 8; s++) {
  const H = avg('H', s, 1, 4), S = avg('S', s, -2, 0) || avg('S', s, -4, 0);
  fac.push(H && S ? H.map((x, c) => Math.max(0.7, Math.min(1.5, x / Math.max(1e-4, S[c])))) : [1, 1, 1]);
}
console.log('unit', unit.toFixed(5), 'hmin(m)', hmin.toFixed(4));
console.log('sector factors', fac.map((f, s) => `${['前', '左前', '左', '左后', '后', '右后', '右', '右前'][s]}:${f.map(x => x.toFixed(2)).join('/')}`).join('  '));
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// 原来的 COLOR_0 是 0–1 的定点数（已经是 1 的地方没法再调亮）：读成浮点，调好后作为新的浮点 COLOR_0 写回
const nV = posS.a.count, ncol = NC[colS.a.type];
const C = new Float32Array(nV * 4);
for (let i = 0; i < nV; i++) { for (let c = 0; c < ncol; c++) C[i * 4 + c] = rd(colS, i, c); if (ncol === 3) C[i * 4 + 3] = 1; }
let n = 0, maxF = 0;
// FACTORS=<neck_factors.json>（neck_paint2.py 写的）：每个方位 头部外观 / 身体外观 的倍率，接缝处（h ≥ −2 cm）全量，
// 往下到 −12 cm 渐隐，离脖子轴 11–17 cm 以外（肩头、手臂）不动
if (process.env.FACTORS) {
  const F = JSON.parse(fs.readFileSync(process.env.FACTORS, 'utf8')), NSF = F.NS;
  for (let i = 0; i < nV; i++) {
    const q = hOf(posS, i); const h = q.h - hmin;
    if (h < -0.125) continue;
    const w = smooth(-0.12, -0.02, h) * (1 - smooth(0.11, 0.17, q.r));
    if (w < 1e-3) continue;
    const f = ((q.ang + Math.PI) / (2 * Math.PI)) * NSF, s0 = Math.floor(f) % NSF, s1 = (s0 + 1) % NSF, t = f - Math.floor(f);
    for (let c = 0; c < 3; c++) { const k = 1 + ((F.fac[s0][c] * (1 - t) + F.fac[s1][c] * t) - 1) * w; maxF = Math.max(maxF, k); C[i * 4 + c] *= k; }
    n++;
  }
}
for (let i = 0; i < nV; i++) {
  const q = hOf(posS, i); const h = q.h - hmin;
  if (NOCOLOR || h < -0.08 || h > 0.03) continue;
  const w = smooth(-0.075, -0.004, h) * (1 - smooth(0.10, 0.16, q.r));
  if (w < 1e-3) continue;
  // 方位连续插值（profile 里的方位 s 对应角度 -s·45°）
  let sf = ((-q.ang / (Math.PI / 4)) % 8 + 8) % 8; const s0 = Math.floor(sf), s1 = (s0 + 1) % 8, t = sf - s0;
  const tt = t * t * (3 - 2 * t);
  for (let c = 0; c < 3; c++) {
    const f = fac[s0][c] * (1 - tt) + fac[s1][c] * tt;
    const k = 1 + (f - 1) * w; maxF = Math.max(maxF, k);
    C[i * 4 + c] *= k;
  }
  n++;
}
console.log('adjusted', n, 'skin verts of', nV, 'max factor', maxF.toFixed(2), 'old color type', colS.a.componentType, colS.a.type);
// 身体脖子在头部下沿以上的部分往里收（默认 4 mm）：头部下沿是包在身体脖子外面的，两层面贴得太近，动起来
// 就会互相穿出来（锯齿状的一条交线）。收进去以后头部那一层一定在外面；h ≤ -2 mm 不动，下沿不会露缝
const TUCK = +(process.env.TUCK || 0.004);
let tucked = 0;
if (TUCK > 0 && posS.a.componentType === 5126) {
  const pmn = [Infinity, Infinity, Infinity], pmx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nV; i++) {
    const p = [rd(posS, i, 0), rd(posS, i, 1), rd(posS, i, 2)];
    const d = V.sub(p, neck), hh = V.dot(d, axis), rv = V.sub(d, V.mul(axis, hh)), r = V.len(rv);
    const h = hh * unit - hmin;
    const k = smooth(-0.002, 0.006, h) * (1 - smooth(0.085, 0.11, r * unit));
    if (k > 1e-4 && r > 1e-6) {
      const s = Math.max(0, r - (TUCK / unit) * k) / r;
      const np = [neck[0] + axis[0] * hh + rv[0] * s, neck[1] + axis[1] * hh + rv[1] * s, neck[2] + axis[2] * hh + rv[2] * s];
      for (let c = 0; c < 3; c++) BIN.writeFloatLE(np[c], posS.off + i * (posS.stride || 12) + c * 4);
      tucked++;
    }
    const pp = [rd(posS, i, 0), rd(posS, i, 1), rd(posS, i, 2)];
    for (let c = 0; c < 3; c++) { pmn[c] = Math.min(pmn[c], pp[c]); pmx[c] = Math.max(pmx[c], pp[c]); }
  }
  posS.a.min = pmn; posS.a.max = pmx;
}
console.log('tucked', tucked, 'neck verts by up to', (TUCK * 1000).toFixed(1), 'mm');
// 头部下沿 3.8 cm 内残留的病号服领口碎片（翘起来的薄片、往里折的褶）：按方位把半径拉回一个光滑的脖子面——
// 下沿处 = 身体脖子的半径 + 0.9 mm，3.8 cm 处 = 头部自己干净的脖子半径，中间平滑过渡。
// 正面 ±60° 只处理 2 cm 以内（再往上就是下巴，不能动）
const NSEC = 32, secOf = ang => ((Math.round(ang / (2 * Math.PI) * NSEC) % NSEC) + NSEC) % NSEC;
const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const rLowL = [...Array(NSEC)].map(() => []), rHighL = [...Array(NSEC)].map(() => []);
for (let i = 0; i < nV; i++) { const q = hOf(posS, i); const h = q.h - hmin; if (h > -0.012 && h < -0.001 && q.r < 0.1) rLowL[secOf(q.ang)].push(q.r); }
for (let i = 0; i < posH.a.count; i++) { const q = hOf(posH, i); const h = q.h - hmin; if (h > 0.038 && h < 0.052 && q.r < 0.1) rHighL[secOf(q.ang)].push(q.r); }
const fillRing = L => { const r = L.map(med); for (let s = 0; s < NSEC; s++) if (r[s] == null) { for (let d = 1; d < NSEC; d++) { const a = r[(s + d) % NSEC] ?? r[(s - d + NSEC) % NSEC]; if (a != null) { r[s] = a; break; } } }
  return r.map((_, s) => (r[(s - 1 + NSEC) % NSEC] + 2 * r[s] + r[(s + 1) % NSEC]) / 4); };
const rLow = fillRing(rLowL).map(r => r + 0.0009), rHigh = fillRing(rHighL);
const ringAt = (R, ang) => { const f = ((ang / (2 * Math.PI)) * NSEC % NSEC + NSEC) % NSEC, s0 = Math.floor(f), s1 = (s0 + 1) % NSEC, t = f - s0; return R[s0] * (1 - t) + R[s1] * t; };
let flattened = 0, maxPull = 0;
const nrmH0 = headP.attributes.NORMAL != null ? acc(headP.attributes.NORMAL) : null;
if (posH.a.componentType === 5126) {
  const hmn = [Infinity, Infinity, Infinity], hmx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < posH.a.count; i++) {
    const p = [rd(posH, i, 0), rd(posH, i, 1), rd(posH, i, 2)];
    const d = V.sub(p, neck), hh = V.dot(d, axis), rv = V.sub(d, V.mul(axis, hh)), r = V.len(rv) * unit;
    const h = hh * unit - hmin, ang = Math.atan2(V.dot(rv, right), V.dot(rv, fwd));
    const front = Math.abs(ang) < Math.PI / 3;
    const top = front ? 0.02 : 0.038;
    if (h < top && r > 1e-4) {
      const t = smooth(0, 0.038, h);
      const rt = ringAt(rLow, ang) * (1 - t) + ringAt(rHigh, ang) * t;
      const w = 1 - smooth(top - 0.01, top, h);
      const rn = r + (rt - r) * w;
      maxPull = Math.max(maxPull, Math.abs(rn - r));
      const s = rn / r;
      const np = [neck[0] + axis[0] * hh + rv[0] * s, neck[1] + axis[1] * hh + rv[1] * s, neck[2] + axis[2] * hh + rv[2] * s];
      for (let c = 0; c < 3; c++) BIN.writeFloatLE(np[c], posH.off + i * (posH.stride || 12) + c * 4);
      // 法线也换成光滑脖子面的法线（径向，按半径随高度的变化稍微倾斜）
      if (nrmH0 && nrmH0.a.componentType === 5126) {
        const dr = (ringAt(rHigh, ang) - ringAt(rLow, ang)) / 0.038 * (t > 0 && t < 1 ? 1.5 * (1 - Math.abs(2 * t - 1)) : 0);
        const radial = V.norm(rv);
        const ns = V.norm([radial[0] - axis[0] * dr, radial[1] - axis[1] * dr, radial[2] - axis[2] * dr]);
        const on = [rd(nrmH0, i, 0), rd(nrmH0, i, 1), rd(nrmH0, i, 2)];
        const nw = V.norm([on[0] * (1 - w) + ns[0] * w, on[1] * (1 - w) + ns[1] * w, on[2] * (1 - w) + ns[2] * w]);
        for (let c = 0; c < 3; c++) BIN.writeFloatLE(nw[c], nrmH0.off + i * (nrmH0.stride || 12) + c * 4);
      }
      flattened++;
    }
    const pp = [rd(posH, i, 0), rd(posH, i, 1), rd(posH, i, 2)];
    for (let c = 0; c < 3; c++) { hmn[c] = Math.min(hmn[c], pp[c]); hmx[c] = Math.max(hmx[c], pp[c]); }
  }
  posH.a.min = hmn; posH.a.max = hmx;
}
console.log('flattened', flattened, 'head verts; max radial pull', (maxPull * 1000).toFixed(1), 'mm');
// 头部下沿的法线：往身体脖子的法线过渡（下沿处完全一致，往上 2 cm 渐隐）—— 接缝处明暗不再断开
const nrmH = headP.attributes.NORMAL != null ? acc(headP.attributes.NORMAL) : null, nrmS = skinP.attributes.NORMAL != null ? acc(skinP.attributes.NORMAL) : null;
let blended = 0;
if (nrmH && nrmS && nrmH.a.componentType === 5126) {
  const bodyPts = [];
  for (let i = 0; i < nV; i++) { const q = hOf(posS, i); const h = q.h - hmin; if (h > -0.03 && h < 0.02 && q.r < 0.1) bodyPts.push([rd(posS, i, 0), rd(posS, i, 1), rd(posS, i, 2), rd(nrmS, i, 0), rd(nrmS, i, 1), rd(nrmS, i, 2), h]); }
  const bodyBelow = bodyPts.filter(b => b[6] < 0.0005);
  for (let i = 0; i < posH.a.count; i++) {
    const q = hOf(posH, i); const h = q.h - hmin;
    if (h > 0.022) continue;
    const k = 1 - smooth(0.003, 0.02, h);
    if (k < 1e-3) continue;
    const p = [rd(posH, i, 0), rd(posH, i, 1), rd(posH, i, 2)];
    // 同一方位、下沿正下方的身体顶点（取最近的 3 个按距离加权）
    const near = bodyBelow.map(b => [Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]), b]).sort((a, b) => a[0] - b[0]).slice(0, 3);
    if (!near.length) continue;
    let nn = [0, 0, 0];
    for (const [d, b] of near) { const w = 1 / Math.max(1e-4, d); nn[0] += b[3] * w; nn[1] += b[4] * w; nn[2] += b[5] * w; }
    nn = V.norm(nn);
    const on = [rd(nrmH, i, 0), rd(nrmH, i, 1), rd(nrmH, i, 2)];
    const nw = V.norm([on[0] * (1 - k) + nn[0] * k, on[1] * (1 - k) + nn[1] * k, on[2] * (1 - k) + nn[2] * k]);
    for (let c = 0; c < 3; c++) BIN.writeFloatLE(nw[c], nrmH.off + i * (nrmH.stride || 12) + c * 4);
    blended++;
  }
}
console.log('blended normals on', blended, 'head verts');
// 两种材质的高光强度（KHR_materials_specular）统一成头部的值：接缝两边高光一样亮
{
  const sm = J.materials[matIdx('eleven_skin')], hm = J.materials[matIdx('eleven_head')];
  const hs = hm.extensions && hm.extensions.KHR_materials_specular;
  if (hs && sm.extensions && sm.extensions.KHR_materials_specular) { sm.extensions.KHR_materials_specular.specularFactor = hs.specularFactor; console.log('skin specularFactor →', hs.specularFactor); }
}
// 新的 bufferView + accessor（浮点 VEC4），只挂到身体皮肤图元上
const pad4 = b => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);
const binA = pad4(BIN);
const add = Buffer.from(C.buffer);
J.bufferViews.push({ buffer: 0, byteOffset: binA.length, byteLength: add.length, target: 34962 });
let mn = [Infinity, Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity, -Infinity];
for (let i = 0; i < nV; i++) for (let c = 0; c < 4; c++) { mn[c] = Math.min(mn[c], C[i * 4 + c]); mx[c] = Math.max(mx[c], C[i * 4 + c]); }
J.accessors.push({ bufferView: J.bufferViews.length - 1, componentType: 5126, count: nV, type: 'VEC4', min: mn, max: mx });
skinP.attributes.COLOR_0 = J.accessors.length - 1;
const newBin = pad4(Buffer.concat([binA, add]));
J.buffers[0].byteLength = newBin.length;
let js = Buffer.from(JSON.stringify(J), 'utf8'); if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
const head12 = Buffer.alloc(12); head12.writeUInt32LE(0x46546c67, 0); head12.writeUInt32LE(2, 4); head12.writeUInt32LE(12 + 8 + js.length + 8 + newBin.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(newBin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(OUT, Buffer.concat([head12, jh, js, bh, newBin]));
console.log('wrote', OUT, 'color max', mx.slice(0, 3).map(x => x.toFixed(2)).join('/'));
