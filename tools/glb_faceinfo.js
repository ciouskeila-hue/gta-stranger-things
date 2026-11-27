// tools/glb_faceinfo.js — 列出 glb 里每个网格的形态键（morph target）数量和名字、有没有下颌/牙齿骨骼
//   node tools/glb_faceinfo.js <a.glb|a.gltf> [...]
const fs = require('fs');
for (const f of process.argv.slice(2)) {
  let J;
  if (f.endsWith('.gltf')) J = JSON.parse(fs.readFileSync(f, 'utf8'));
  else { const b = fs.readFileSync(f), len = b.readUInt32LE(12); J = JSON.parse(b.slice(20, 20 + len).toString('utf8')); }
  const meshes = (J.meshes || []).map(m => {
    const t = (m.primitives || []).reduce((n, p) => Math.max(n, (p.targets || []).length), 0);
    const names = (m.extras && m.extras.targetNames) || [];
    return `${m.name}:${t}${names.length ? '[' + names.slice(0, 12).join(',') + (names.length > 12 ? ',…' : '') + ']' : ''}`;
  });
  const bones = (J.nodes || []).map(n => n.name || '').filter(n => /jaw|teeth|tongue|mouth|lip|eye/i.test(n));
  console.log('==', f.split(/[\\/]/).pop(), '| nodes', (J.nodes || []).length, '| skins', (J.skins || []).length);
  console.log('   meshes:', meshes.join('  '));
  console.log('   face bones:', bones.join(', ') || '(none)');
  const nm = (J.meshes || []).map(m => m.name); const keys = new Set(); (J.meshes || []).forEach(m => ((m.extras && m.extras.targetNames) || []).forEach(k => keys.add(k)));
  console.log('   BONESEYE keys:', [...keys].join(',') || '-', '| meshes:', nm.join(','));
}
