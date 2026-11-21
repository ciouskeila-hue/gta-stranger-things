// Download Poly Haven CC0 tree models (glTF 1k) plus their textures.
//
// Poly Haven publishes every model under CC0, so these can ship in the game.
// The 1k variant is used: the trees are seen at 5-40 m and a 1k albedo is
// already more detail than the screen can show at this scale.
//
//   node dl_trees.js <id> [<id> ...]
const fs = require('fs');
const path = require('path');
const https = require('https');

const IDS = process.argv.slice(2);
const OUT = path.join(__dirname, 'trees_raw');
const API = 'https://api.polyhaven.com';

function get(url, redirects = 0) {
  return new Promise((res, rej) => {
    https.get(url, { headers: { 'User-Agent': 'hawkins-rebuild/1.0' } }, r => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && redirects < 5) {
        r.resume();
        return get(r.headers.location, redirects + 1).then(res, rej);
      }
      if (r.statusCode !== 200) { r.resume(); return rej(new Error(url + ' -> ' + r.statusCode)); }
      const chunks = [];
      r.on('data', c => chunks.push(c));
      r.on('end', () => res(Buffer.concat(chunks)));
    }).on('error', rej);
  });
}

(async () => {
  for (const id of IDS) {
    const dir = path.join(OUT, id);
    fs.mkdirSync(path.join(dir, 'textures'), { recursive: true });
    const files = JSON.parse((await get(`${API}/files/${id}`)).toString());
    const variant = files.gltf['1k'].gltf;
    const jobs = [[variant.url, path.join(dir, `${id}_1k.gltf`)]];
    for (const [rel, info] of Object.entries(variant.include || {})) {
      jobs.push([info.url, path.join(dir, rel)]);
    }
    let bytes = 0;
    for (const [url, dest] of jobs) {
      const buf = await get(url);
      fs.writeFileSync(dest, buf);
      bytes += buf.length;
    }
    console.log(`${id}: ${jobs.length} files, ${(bytes / 1048576).toFixed(1)} MB`);
  }
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
