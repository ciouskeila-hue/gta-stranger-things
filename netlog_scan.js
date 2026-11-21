// Grep the CDP network log for model asset URLs.
const n = require('./netlog.json');
const re = /https?:\/\/[^\s"'\\]+?\.(?:glb|gltf|fbx|obj|zip|usdz?)(?:\?[^\s"'\\]*)?/g;
const seen = new Set();
for (const g of n.grabbed) {
  const hits = g.snippet.match(re) || [];
  const uniq = [...new Set(hits)];
  console.log('---', g.url.slice(0, 110));
  if (!uniq.length) console.log('    (no model file)');
  for (const u of uniq) { if (!seen.has(u)) { seen.add(u); console.log('    ' + u.slice(0, 240)); } }
}
console.log('\nunique model urls:', seen.size);
// also show keys that smell like asset fields
const keyRe = /"(pbr_model|model|base_model|glb|gltf|model_url|mesh_url|asset_url|download_url|file_url)"\s*:\s*"([^"]{10,300})"/g;
const keys = new Map();
for (const g of n.grabbed) {
  let m; while ((m = keyRe.exec(g.snippet))) {
    keys.set(m[1] + '|' + m[2], true);
  }
}
console.log('\nasset-ish fields:', keys.size);
for (const k of [...keys.keys()].slice(0, 40)) console.log('  ' + k.slice(0, 260));