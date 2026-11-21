// Enumerate the bones of the player scan. The player's upper arm measures
// 0.113 m where the crowd's is 0.278 m, which either means SCAN_BONE_MAP is
// picking a hand/finger bone for `forearmR` on this model, or its rig really is
// that proportioned. Either way the gesture has almost no lever arm.
const fs = require('fs');
const path = 'web/assets/models/people/mike_real.glb';

const buf = fs.readFileSync(path);
const total = buf.readUInt32LE(8);
let off = 12;
let json = null;
while (off < total) {
  const len = buf.readUInt32LE(off);
  const type = buf.readUInt32LE(off + 4);
  if (type === 0x4E4F534A) json = JSON.parse(buf.slice(off + 8, off + 8 + len).toString('utf8'));
  off += 8 + len + ((4 - (len % 4)) % 4) * 0;
  off += (4 - (len % 4)) % 4;
}
const nodes = json.nodes || [];
const bones = [];
nodes.forEach((n, i) => {
  if (n.mesh === undefined && n.children) bones.push(`${i} ${n.name} children=${n.children.length}`);
});
console.log('nodes:', nodes.length, 'skins:', (json.skins || []).length);
(json.skins || []).forEach((s, i) => console.log('skin', i, 'joints', s.joints.length));
// print all node names that are bone joints
const jointSet = new Set();
(json.skins || []).forEach(s => s.joints.forEach(j => jointSet.add(j)));
console.log('--- joints ---');
[...jointSet].forEach(j => {
  const n = nodes[j];
  const t = (n.translation || [0,0,0]).map(v => +v.toFixed(3));
  console.log(j, n.name, 't=', JSON.stringify(t));
});