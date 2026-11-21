// Download a Poly Haven tree (gltf + bin + textures) into dl/trees/<id>/.
// Runs in the background; prints progress so a stalled download is visible.
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');

const id = process.argv[2] || 'fir_tree_01';
const res = process.argv[3] || '1k';
const outDir = path.join(__dirname, 'dl', 'trees', id);
fs.mkdirSync(outDir, { recursive: true });

async function dl(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    console.log('skip (exists)', path.basename(dest), (fs.statSync(dest).size / 1e6).toFixed(1), 'MB');
    return;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const total = +(r.headers.get('content-length') || 0);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(dest));
  const got = fs.statSync(dest).size;
  console.log('got', path.basename(dest), (got / 1e6).toFixed(1), 'MB',
    total ? `of ${(total / 1e6).toFixed(1)}` : '');
}

(async () => {
  const meta = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  const g = meta.gltf?.[res]?.gltf;
  if (!g) throw new Error('no gltf for ' + res);
  await dl(g.url, path.join(outDir, path.basename(g.url)));
  const inc = g.include || {};
  for (const [k, v] of Object.entries(inc)) {
    await dl(v.url, path.join(outDir, path.basename(v.url)));
  }
  console.log('DONE', id);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });