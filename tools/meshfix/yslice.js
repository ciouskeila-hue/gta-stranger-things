// y-distribution of vertices in |x| slices (T-pose) to find sleeve bottom vs membrane.  node gta-yslice.js <glb>
const fs = require('fs');
const buf = fs.readFileSync(process.argv[2]);
const jl = buf.readUInt32LE(12), J = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
const BIN = buf.slice(20 + jl + 8);
const prim = J.meshes[0].primitives[0], a = J.accessors[prim.attributes.POSITION], bv = J.bufferViews[a.bufferView];
const off = (bv.byteOffset || 0) + (a.byteOffset || 0), st = bv.byteStride || 12;
const S = {};
for (let i = 0; i < a.count; i++) {
  const x = Math.abs(BIN.readFloatLE(off + i * st)), y = BIN.readFloatLE(off + i * st + 4);
  const xs = Math.floor(x * 50) / 50; if (xs < 0.1 || xs > 0.42) continue;
  const ys = Math.floor(y * 50) / 50; if (ys < -0.2 || ys > 0.36) continue;
  const k = xs.toFixed(2); (S[k] ||= {})[ys.toFixed(2)] = ((S[k] || {})[ys.toFixed(2)] || 0) + 1;
}
const ysAll = []; for (let y = -0.2; y <= 0.36; y += 0.02) ysAll.push((Math.floor(y * 50 + 1e-6) / 50).toFixed(2));
console.log('|x|\\y  ' + ysAll.map(y => y.padStart(5)).join(''));
for (const k of Object.keys(S).sort()) console.log(k.padEnd(6) + ysAll.map(y => String(S[k][y] || '').padStart(5)).join(''));
