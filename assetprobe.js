// Inspect one raw Unity asset: report where the Tiled JSON document starts,
// where it ends, and whether the recovered slice parses.
//
//   node assetprobe.js <assetFile>
const fs = require('fs');
const [, , f] = process.argv;
const b = fs.readFileSync(f);
console.log('size', b.length);
const sigs = ['"tilewidth"', '"layers"', '"objectgroup"', '"tilelayer"', '"version"', '"width"', '"height"'];
for (const sig of sigs) {
  const buf = Buffer.from(sig);
  let i = -1, c = 0; const pos = [];
  while ((i = b.indexOf(buf, i + 1)) >= 0) { c++; if (pos.length < 8) pos.push(i); }
  console.log(sig.padEnd(16), 'count', c, 'at', pos.join(','));
}
const j = b.indexOf(Buffer.from('"layers"'));
if (j >= 0) {
  // find enclosing brace backwards
  let depth = 0, start = -1;
  for (let i = j; i >= 0; i--) { if (b[i] === 0x7d) depth++; else if (b[i] === 0x7b) { if (depth === 0) { start = i; break; } depth--; } }
  console.log('layers key at', j, 'enclosing brace at', start);
  const s = b.toString('utf8', Math.max(0, j - 260), j + 700);
  console.log(JSON.stringify(s));
}