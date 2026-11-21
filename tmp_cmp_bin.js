// Compare the local .bin against the bytes dl.polyhaven.org serves, to detect
// download corruption (get_bin.js has been seen to append duplicated tails).
//   node tmp_cmp_bin.js <id>
const fs = require('fs');
const { execFileSync } = require('child_process');

const id = process.argv[2] || 'tree_small_02';
const local = fs.readFileSync(`C:/Users/pc/gta-web/trees_raw/${id}/${id}.bin`);
const url = `https://dl.polyhaven.org/file/ph-assets/Models/gltf/8k/${id}/${id}.bin`;

function remote(off, len) {
  const f = `C:/Users/pc/gta-web/tmp_cmp_${id}.bin`;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      execFileSync('curl.exe', ['-s', '-L', '--http1.1', '--retry', '3', '-m', '60',
        '-r', `${off}-${off + len - 1}`, '-o', f, url]);
      const b = fs.readFileSync(f);
      if (b.length === len) return b;
    } catch { /* retry */ }
  }
  throw new Error(`could not fetch range ${off}`);
}
console.log('local length', local.length);
const probes = [];
const step = Math.floor(local.length / 24);
for (let off = 0; off + 64 <= local.length; off += step) probes.push(off);
for (const off of probes) {
  const r = remote(off, 64);
  let same = 0;
  for (let i = 0; i < 64; i++) if (r[i] === local[off + i]) same++;
  console.log(`  off ${String(off).padStart(10)}  match ${same}/64  remote-first ${r.subarray(0, 8).toString('hex')}  local-first ${local.subarray(off, off + 8).toString('hex')}`);
}