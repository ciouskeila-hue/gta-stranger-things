// Static GLB inspector: bone rest rotations, mesh bounds, skin bind matrices.
// No engine involved. Usage: node glbdump.js <file.glb> [boneFilterRegex]
const fs = require('fs');

function readGLB(p) {
  const b = fs.readFileSync(p);
  let off = 12, json = null, bin = null;
  while (off < b.length) {
    const len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
    const data = b.subarray(off + 8, off + 8 + len);
    if (type === 0x4E4F534A) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004E4942) bin = data;
    off += 8 + len + ((4 - (len % 4)) % 4);
  }
  return { json, bin };
}

const COMP = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2],
  5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function acc(g, i) {
  const a = g.json.accessors[i];
  const bv = g.json.bufferViews[a.bufferView];
  const [T, sz] = COMP[a.componentType];
  const n = NCOMP[a.type];
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || 0;
  const out = [];
  if (stride && stride !== n * sz) {
    for (let k = 0; k < a.count; k++) {
      const o = base + k * stride;
      const v = [];
      for (let c = 0; c < n; c++) v.push(new T(g.bin.buffer, g.bin.byteOffset + o + c * sz)[0]);
      out.push(v);
    }
  } else {
    const arr = new T(g.bin.buffer, g.bin.byteOffset + base, a.count * n);
    for (let k = 0; k < a.count; k++) out.push(Array.from(arr.subarray(k * n, k * n + n)));
  }
  return out;
}

function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const qinv = q => [-q[0], -q[1], -q[2], q[3]];
const qang = q => 2 * Math.acos(Math.min(1, Math.abs(q[3]))) * 180 / Math.PI;
const qrot = (q, v) => { // rotate vector
  const t = [2 * (q[1] * v[2] - q[2] * v[1]), 2 * (q[2] * v[0] - q[0] * v[2]), 2 * (q[0] * v[1] - q[1] * v[0])];
  return [v[0] + q[3] * t[0] + q[1] * t[2] - q[2] * t[1],
          v[1] + q[3] * t[1] + q[2] * t[0] - q[0] * t[2],
          v[2] + q[3] * t[2] + q[0] * t[1] - q[1] * t[0]];
};

function dump(path) {
  const g = readGLB(path);
  const s = g.json;
  console.log('== ' + path);
  const nodes = s.nodes;
  const parent = new Array(nodes.length).fill(-1);
  nodes.forEach((n, i) => (n.children || []).forEach(c => (parent[c] = i)));
  const idx = {};
  nodes.forEach((n, i) => { if (n.name) idx[n.name] = i; });
  const q = i => nodes[i].rotation || [0, 0, 0, 1];
  const t = i => nodes[i].translation || [0, 0, 0];
  const sc = i => nodes[i].scale || [1, 1, 1];
  function globalRot(i) { let chain = []; for (let k = i; k >= 0; k = parent[k]) chain.unshift(k); let r = [0, 0, 0, 1]; chain.forEach(k => (r = qmul(r, q(k)))); return r; }
  function globalTrans(i) { // ignores bone scale (all ~1)
    let chain = []; for (let k = i; k >= 0; k = parent[k]) chain.unshift(k);
    let pos = [0, 0, 0];
    for (const k of chain) { const p = qrot(globalRot(parent[k] >= 0 ? parent[k] : k), t(k)); /* recompute properly below */ }
    // proper: walk down applying parent's global rot to child's local translation
    let gpos = [0, 0, 0]; let grow = [0, 0, 0, 1];
    for (const k of chain) {
      const lt = t(k); const rp = qrot(grow, lt);
      gpos = [gpos[0] + rp[0], gpos[1] + rp[1], gpos[2] + rp[2]];
      grow = qmul(grow, q(k));
    }
    return gpos;
  }
  const names = Object.keys(idx);
  const want = /^(hip|spine_\d\d|neck|head|head_end|jaw|jaw_end|hand_[lr]|lowerarm_[lr]|upperarm_[lr]|forearm_[lr]|index_01_l|middle_01_l|thumb_01_l|upperleg_[lr]|lowerleg_[lr]|foot_[lr])$/;
  for (const n of names.sort()) {
    if (!want.test(n)) continue;
    const i = idx[n];
    const l = q(i), gr = globalRot(i), p = parent[i];
    const gscale = sc(i);
    console.log(`${n.padEnd(14)} local=${qang(l).toFixed(2).padStart(7)}deg  global=${qang(gr).toFixed(2).padStart(7)}deg  pos=(${globalTrans(i).map(v => v.toFixed(4)).join(',')})  localscale=[${gscale.map(v=>v.toFixed(3)).join(',')}]`);
  }
  // mesh bounds + joint weights for head/jaw
  const mesh = s.meshes[0];
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const prim = mesh.primitives[0];
  const pos = acc(g, prim.attributes.POSITION);
  for (const v of pos) for (let c = 0; c < 3; c++) { if (v[c] < lo[c]) lo[c] = v[c]; if (v[c] > hi[c]) hi[c] = v[c]; }
  console.log(`mesh bounds min=(${lo.map(v => v.toFixed(3))}) max=(${hi.map(v => v.toFixed(3))}) height=${(hi[1]-lo[1]).toFixed(3)}`);
  const skin = s.skins[0];
  console.log(`skin joints=${skin.joints.length} skeletonRoot=${skin.skeleton !== undefined ? nodes[skin.skeleton].name : 'none'}`);
  // joint index of head / jaw; and weight distribution
  const jn = skin.joints.map(j => nodes[j].name);
  ['head', 'jaw', 'head_end'].forEach(nm => console.log(`  joint '${nm}' at bind slot ${jn.indexOf(nm)}`));
  const W = acc(g, prim.attributes.WEIGHTS_0), J = acc(g, prim.attributes.JOINTS_0);
  const ji = jn.indexOf('head'), jj = jn.indexOf('jaw');
  let headVert = 0, jawVert = 0, headW = 0;
  for (let k = 0; k < pos.length; k++) {
    let wh = 0, wj = 0;
    for (let c = 0; c < 4; c++) { if (J[k][c] === ji) wh += W[k][c]; if (J[k][c] === jj) wj += W[k][c]; }
    if (wh > 0.35) { headVert++; headW += wh; }
    if (wj > 0.01) jawVert++;
  }
  console.log(`  verts=${pos.length} head-dominated(>0.35)=${headVert} jaw-weighted=${jawVert}`);
  // jaw rest geometry
  if (idx['jaw'] !== undefined) {
    const j = globalTrans(idx['jaw']), je = idx['jaw_end'] !== undefined ? globalTrans(idx['jaw_end']) : null;
    console.log(`  jaw rest origin=(${j.map(v => v.toFixed(4))})  jaw_end=(${je ? je.map(v => v.toFixed(4)) : 'n/a'})`);
  }
  if (mesh.primitives.length > 1) console.log('  NOTE: mesh has ' + mesh.primitives.length + ' primitives (rig.gd reads surface ARRAY_BONES only)');
}

for (const p of process.argv.slice(2)) dump(p);