// Unity stores TextAsset payloads inside its serialized asset files, directly
// after a small binary header. Recover every XML/JSON document by scanning for
// the first '<' that starts well-formed text and taking the balanced tail.
//
//   node extract_xml.js <dir> <outDir>
const fs = require('fs');
const path = require('path');

const [, , dir, outDir] = process.argv;
fs.mkdirSync(outDir, { recursive: true });

const files = fs.readdirSync(dir).filter(f => {
  const p = path.join(dir, f);
  try { return fs.statSync(p).isFile() && fs.statSync(p).size > 1000; } catch { return false; }
});

let found = 0;
for (const f of files) {
  const buf = fs.readFileSync(path.join(dir, f));
  // find the first plausible document start
  let start = -1;
  for (const sig of ['<?xml', '<Worlds', '<map', '<Map', '<Proto', '<Root', '<Data']) {
    const i = buf.indexOf(Buffer.from(sig, 'latin1'));
    if (i >= 0 && (start < 0 || i < start)) start = i;
  }
  if (start < 0) continue;

  // the payload runs to the last '>' in the file; Unity appends a short
  // binary trailer, so trim anything after the final closing tag
  let end = buf.lastIndexOf(0x3e);
  if (end <= start) continue;
  const text = buf.slice(start, end + 1).toString('utf8');
  // reject binary noise: a real XML asset is nearly all printable
  let bad = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 9 || (c > 13 && c < 32)) bad++;
  }
  if (bad > text.length * 0.002) continue;

  const root = (text.match(/^<\?xml[^>]*\?>\s*<([\w:]+)/) || text.match(/^<([\w:]+)/) || [])[1] || 'doc';
  const name = root.toLowerCase() + '_' + f.slice(0, 8) + '.xml';
  fs.writeFileSync(path.join(outDir, name), text, 'utf8');
  found++;
  const head = text.slice(0, 110).replace(/\s+/g, ' ');
  console.log(`${name.padEnd(28)} ${String(text.length).padStart(8)}  ${head}`);
}
console.log(`\nrecovered ${found} documents from ${files.length} assets`);
