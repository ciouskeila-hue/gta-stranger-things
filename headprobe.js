// Show the raw bytes immediately before each JSON document in an asset, to
// learn exactly how Unity lays out the name/length header.
//
//   node headprobe.js <assetFile>
const fs = require('fs');
const [, , f] = process.argv;
const b = fs.readFileSync(f);
for (let i = 0; i + 1 < b.length; i++) {
  if (b[i] !== 0x7b) continue;
  const n = b[i + 1];
  if (n !== 0x20 && n !== 0x0d && n !== 0x0a && n !== 0x09) continue;
  // crude: only report braces whose next 40 chars look like JSON keys
  const peek = b.toString('latin1', i + 1, i + 40);
  if (!/"(height|firstgid|tilewidth|version)"/.test(peek)) continue;
  const from = Math.max(0, i - 48);
  const hex = [], asc = [];
  for (let k = from; k < i; k++) {
    hex.push(b[k].toString(16).padStart(2, '0'));
    asc.push(b[k] >= 0x20 && b[k] < 0x7f ? String.fromCharCode(b[k]) : '.');
  }
  console.log('at', i, '|', asc.join(''), '|', hex.join(' '));
}