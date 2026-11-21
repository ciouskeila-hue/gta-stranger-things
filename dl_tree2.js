// Download a Poly Haven tree into dl/trees/<id>/ with textures/ in the right
// place, and report the glTF's polygon count so the choice is informed.
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');

const id = process.argv[2];
const res = process.argv[3] || '1k';
const outDir = path.join(__dirname, 'dl', 'trees', id);
fs.mkdirSync(path.join(outDir, 'textures'), { recursive: true });

async function dl(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    console.log('skip', path.basename(dest));
    return;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(dest));
  console.log('got', path.basename(dest), (fs.statSync(dest).size / 1e6).toFixed(1), 'MB');
}

(async () => {
  const meta = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  const g = meta.gltf?.[res]?.gltf;
  if (!g) throw new Error('no gltf');
  const main = path.join(outDir, path.basename(g.url));
  await dl(g.url, main);
  for (const [, v] of Object.entries(g.include || {})) {
    const name = path.basename(v.url);
    const dest = /\.(jpg|png|exr|hdr)$/i.test(name)
      ? path.join(outDir, 'textures', name)
      : path.join(outDir, name);
    await dl(v.url, dest);
  }
  // how heavy is the model itself?
  const j = JSON.parse(fs.readFileSync(main, 'utf8'));
  let tris = 0;
  for (const m of j.meshes || []) for (const p of m.primitives) {
    const a = j.accessors?.[p.indices];
    if (a) tris += a.count / 3;
  }
  console.log('DONE', id, 'tris', Math.round(tris), 'meshes', (j.meshes || []).length);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });