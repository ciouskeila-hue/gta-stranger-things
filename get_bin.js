// Resumable downloader for Poly Haven model binaries.
//
// dl.polyhaven.org serves through Cloudflare and drops out on large files
// (the 8k .bin for these trees runs 40-900 MB). curl's own --retry does not
// resume, and a 0-byte placeholder left behind by an aborted run makes
// `curl -C -` fail. So this drives byte ranges itself: ask for the remaining
// bytes, append, and repeat until the file is whole.
//
//   node get_bin.js <id> [<id> ...]
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const IDS = process.argv.slice(2);
const OUT = path.join(__dirname, 'trees_raw');
const BASE = 'https://dl.polyhaven.org/file/ph-assets/Models/gltf/8k';

function sizeOf(p) { try { return fs.statSync(p).size; } catch { return 0; } }

function head(url) {
  const out = execFileSync('curl.exe', ['-sI', '-L', '-m', '60', url]).toString();
  const m = out.match(/content-length:\s*(\d+)/i);
  return m ? +m[1] : 0;
}

function getRange(id, url, dest, total) {
  let stalls = 0;
  while (true) {
    const have = sizeOf(dest);
    if (have >= total && total > 0) return have;
    if (stalls >= 8) throw new Error(`${id}: stalled at ${have}/${total}`);
    const before = have;
    try {
      execFileSync('curl.exe', ['-s', '-L', '--http1.1', '-m', '240',
        '-r', `${have}-`, '-o', dest + '.part', url,
        '-w', '%{size_download}'], { stdio: ['ignore', 'ignore', 'ignore'] });
      // curl appends nothing with -r unless we merge ourselves
    } catch (e) { /* connection drop: fall through and retry */ }
    if (fs.existsSync(dest + '.part')) {
      const part = fs.readFileSync(dest + '.part');
      fs.appendFileSync(dest, part);
      fs.unlinkSync(dest + '.part');
    }
    const after = sizeOf(dest);
    if (after === before) stalls++; else stalls = 0;
    process.stdout.write(`${id}: ${(after / 1048576).toFixed(1)}/${(total / 1048576).toFixed(1)} MB\n`);
  }
}

(async () => {
  for (const id of IDS) {
    const dir = path.join(OUT, id);
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `${id}.bin`);
    const url = `${BASE}/${id}/${id}.bin`;
    const total = head(url);
    if (!total) { console.log(`${id}: no content-length, skipping`); continue; }
    if (sizeOf(dest) >= total) { console.log(`${id}: already complete`); continue; }
    if (sizeOf(dest) === 0) { try { fs.unlinkSync(dest); } catch {} }
    const got = getRange(id, url, dest, total);
    console.log(`${id}: complete ${(got / 1048576).toFixed(1)} MB`);
  }
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });