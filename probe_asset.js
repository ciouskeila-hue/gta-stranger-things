// Dump the 48 bytes preceding every candidate document start in an asset.
//   node probe_asset.js <assetFile>
const fs = require('fs');
const b = fs.readFileSync(process.argv[2]);
const needle = Buffer.from('{ "height"');
let i = -1;
while ((i = b.indexOf(needle, i + 1)) >= 0) {
  const from = Math.max(0, i - 40);
  const hex = [], asc = [];
  for (let k = from; k < i; k++) {
    hex.push(b[k].toString(16).padStart(2, '0'));
    asc.push(b[k] >= 0x20 && b[k] < 0x7f ? String.fromCharCode(b[k]) : '.');
  }
  console.log('brace', i, 'textLen@i-4', i >= 4 ? b.readUInt32LE(i - 4) : -1);
  console.log('  asc:', asc.join(''));
  console.log('  hex:', hex.join(' '));
}