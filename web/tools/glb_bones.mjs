import fs from 'node:fs';
for (const f of process.argv.slice(2)) {
  const buf = fs.readFileSync(f);
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546C67) { console.log(f, 'not glb'); continue; }
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const names = (json.nodes || []).map(n => n.name).filter(Boolean);
  const bones = names.filter(n => /jaw|mouth|eye|lip|tongue|head|neck/i.test(n));
  console.log(f.split(/[\\/]/).pop(), 'nodes', names.length, 'bonesMatch', bones.length);
  console.log('  ', bones.join(', '));
  console.log('  nodes sample:', names.slice(0, 30).join(', '));
}