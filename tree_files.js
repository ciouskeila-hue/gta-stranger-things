// Print the actual glTF + texture URLs and sizes for one Poly Haven tree.
const id = process.argv[2] || 'fir_tree_01';
const res = process.argv[3] || '2k';
(async () => {
  const j = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  const g = j.gltf?.[res]?.gltf;
  if (!g) { console.log('no gltf at', res, 'keys:', Object.keys(j.gltf || {})); return; }
  console.log('main:', g.url, (g.size / 1e6).toFixed(2), 'MB');
  const inc = g.include || {};
  for (const [k, v] of Object.entries(inc)) {
    console.log('  include:', v.url, (v.size / 1e6).toFixed(2), 'MB');
  }
  console.log('total MB:', ((g.size + Object.values(inc).reduce((a, b) => a + b.size, 0)) / 1e6).toFixed(1));
})();
