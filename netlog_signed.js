// Print every signed tripo-data asset URL (full, with query string) from the netlog.
const n = require('./netlog.json');
const hits = n.requests.filter(r => /tripo-data\.|tripo-public\./.test(r.url) && /\.(fbx|glb|gltf|obj|zip)\b/i.test(r.url));
const seen = new Set();
for (const r of hits) {
  const base = r.url.split('?')[0];
  if (seen.has(base)) continue;
  seen.add(base);
  console.log(base.split('/').slice(-1)[0] + '  <=  ' + r.url.length + ' chars');
}
require('fs').writeFileSync('signed_urls.json', JSON.stringify(hits.map(r => r.url), null, 1));
console.log('wrote signed_urls.json', hits.length);