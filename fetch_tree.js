// Fetch one Poly Haven model's glTF + bin + 1k textures with curl, resuming
// partial downloads. Run one model per invocation; they are independent, so
// several can run in parallel.
//
//   node fetch_tree.js <id>
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const id = process.argv[2];
const API = 'https://api.polyhaven.com';
const OUT = path.join(__dirname, 'trees_raw', id);

fs.mkdirSync(path.join(OUT, 'textures'), { recursive: true });

function curl(url, dest) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      execFileSync('curl.exe', ['-s', '-L', '-m', '600', '--retry', '3', '--retry-delay', '2',
        '-C', '-', '-o', dest, url], { stdio: 'ignore' });
      const st = fs.statSync(dest);
      if (st.size > 0) return st.size;
    } catch (e) { /* retry */ }
  }
  throw new Error('failed ' + url);
}

(async () => {
  const meta = execFileSync('curl.exe', ['-s', '-L', '-m', '120', `${API}/files/${id}`], { maxBuffer: 1 << 28 });
  const files = JSON.parse(meta.toString());
  const v = files.gltf['1k'].gltf;
  const jobs = [[v.url, path.join(OUT, `${id}_1k.gltf`)]];
  for (const [rel, info] of Object.entries(v.include || {})) jobs.push([info.url, path.join(OUT, rel)]);
  let total = 0;
  for (const [url, dest] of jobs) {
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
      total += fs.statSync(dest).size;
      continue;
    }
    total += curl(url, dest);
    console.log(`${id}: ${path.basename(dest)} done`);
  }
  console.log(`${id}: ${jobs.length} files, ${(total / 1048576).toFixed(1)} MB`);
})().catch(e => { console.error(id, 'FAIL', e.message); process.exit(1); });