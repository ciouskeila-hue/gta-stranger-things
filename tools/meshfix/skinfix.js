// Fix arm→torso skin-weight bleed in a T-pose-bound Mixamo/Uthana GLB (in place copy).
// node gta-skinfix2.js <in.glb> <out.glb>
// Rule (bind = T-pose, arms along ±X):
//   forearm/hand weight is only legit for |x| >= elbowX - 0.05 (outer arm);
//   upper-arm weight is only legit for |x| >= shoulderX - 0.02, or right at the armpit (y >= shoulderY - 0.07).
//   Illegit weight → nearest spine bone (by height); soft fade over 4 cm so there's no crease.
const fs = require('fs');
const [IN, OUT] = process.argv.slice(2);
const buf = Buffer.from(fs.readFileSync(IN));
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const binStart = 20 + jl + 8, BIN = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jl));
const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView]; return { a, off: (bv.byteOffset || 0) + (a.byteOffset || 0), stride: bv.byteStride, ct: a.componentType }; };
const skin = J.skins[0], names = skin.joints.map(j => J.nodes[j].name.replace(/^mixamorig:?/, ''));
const ib = acc(skin.inverseBindMatrices);
// joint world pos in bind = -R^T t of IBM; for mixamo rigs IBM is (almost) pure translation + uniform scale → solve 3x3
const jp = names.map((_, j) => { const m = [...Array(16)].map((_, k) => BIN.readFloatLE(ib.off + j * 64 + k * 4));
  // solve M * p + t = 0  → p = -M^-1 t  (column-major 3x3 block)
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const inv = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
  const t = [m[12], m[13], m[14]];
  return [-(inv[0] * t[0] + inv[1] * t[1] + inv[2] * t[2]), -(inv[3] * t[0] + inv[4] * t[1] + inv[5] * t[2]), -(inv[6] * t[0] + inv[7] * t[1] + inv[8] * t[2])]; });
const ji = n => names.indexOf(n);
const side = s => ({ arm: ji(s + 'Arm'), fore: ji(s + 'ForeArm'), hand: ji(s + 'Hand') });
const L = side('Left'), R = side('Right');
const shoulderX = (Math.abs(jp[L.arm][0]) + Math.abs(jp[R.arm][0])) / 2, elbowX = (Math.abs(jp[L.fore][0]) + Math.abs(jp[R.fore][0])) / 2, shoulderY = (jp[L.arm][1] + jp[R.arm][1]) / 2;
const spines = ['Hips', 'Spine', 'Spine1', 'Spine2'].map(ji).filter(j => j >= 0);
console.log(JSON.stringify({ shoulderX: +shoulderX.toFixed(3), elbowX: +elbowX.toFixed(3), shoulderY: +shoulderY.toFixed(3), spineY: spines.map(j => +jp[j][1].toFixed(3)) }));
const cls = n => /Hand/.test(n) ? 'hand' : /ForeArm/.test(n) ? 'fore' : /(Left|Right)Arm$/.test(n) ? 'upper' : null;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
let changed = 0, movedW = 0;
for (const mesh of J.meshes) for (const prim of mesh.primitives) {
  if (prim.attributes.JOINTS_0 == null) continue;
  const P = acc(prim.attributes.POSITION), JJ = acc(prim.attributes.JOINTS_0), WW = acc(prim.attributes.WEIGHTS_0);
  if (JJ.ct !== 5121 || WW.ct !== 5126) { console.log('skip prim: types', JJ.ct, WW.ct); continue; }
  const ps = P.stride || 12, js = JJ.stride || 4, ws = WW.stride || 16;
  for (let i = 0; i < P.a.count; i++) {
    const x = BIN.readFloatLE(P.off + i * ps), y = BIN.readFloatLE(P.off + i * ps + 4), ax = Math.abs(x);
    const J4 = [0, 1, 2, 3].map(k => BIN.readUInt8(JJ.off + i * js + k)), W4 = [0, 1, 2, 3].map(k => BIN.readFloatLE(WW.off + i * ws + k * 4));
    let moved = 0;
    for (let k = 0; k < 4; k++) {
      if (W4[k] <= 0) continue;
      const c = cls(names[J4[k]]); if (!c) continue;
      let keep = 1;
      if (c === 'fore' || c === 'hand') keep = smooth(elbowX - 0.09, elbowX - 0.05, ax);
      else keep = Math.max(smooth(elbowX - 0.06, elbowX - 0.02, ax), smooth(shoulderY - 0.11, shoulderY - 0.07, y));   // 腋下以下的躯干侧面不归上臂管
      if (keep >= 0.999) continue;
      const d = W4[k] * (1 - keep); W4[k] -= d; moved += d;
    }
    if (moved < 1e-4) continue;
    // nearest spine bone by height
    let bj = spines[0], bd = 1e9; for (const j of spines) { const d = Math.abs(jp[j][1] - y); if (d < bd) { bd = d; bj = j; } }
    let slot = J4.indexOf(bj);
    if (slot < 0) { slot = W4.indexOf(Math.min(...W4)); moved += W4[slot]; W4[slot] = 0; J4[slot] = bj; }
    W4[slot] += moved;
    const s = W4.reduce((a, b) => a + b, 0);
    for (let k = 0; k < 4; k++) { BIN.writeUInt8(J4[k], JJ.off + i * js + k); BIN.writeFloatLE(W4[k] / s, WW.off + i * ws + k * 4); }
    changed++; movedW += moved;
  }
}
BIN.copy(buf, binStart);
fs.writeFileSync(OUT, buf);
console.log(JSON.stringify({ changed, movedW: +movedW.toFixed(1), out: OUT }));
