// Post-process a tree GLB: force the alpha-card material to MASK and write the
// corrected JSON chunk back. Blender's exporter ignores blend_method for this
// asset, so patching the chunk is the reliable route.
const fs = require('fs');
const f = process.argv[2];
const buf = fs.readFileSync(f);

// --- read chunks ---
let off = 12, json = null, bin = null, jsonStart = 0, jsonLen = 0;
while (off < buf.length) {
  const len = buf.readUInt32LE(off);
  const type = buf.readUInt32LE(off + 4);
  const body = buf.subarray(off + 8, off + 8 + len);
  if (type === 0x4E4F534A) { json = JSON.parse(body.toString('utf8')); jsonStart = off + 8; jsonLen = len; }
  if (type === 0x004E4942) bin = body;
  off += 8 + len;
}

// Alpha cards: BLEND sorts badly, but MASK at a high cutoff deletes the thin
// needles that make up most of a leaf texture — the tree turns into bare
// twigs. Keep a low cutoff so only genuinely empty texels vanish.
let changed = 0;
for (const m of json.materials || []) {
  if (m.alphaMode === 'BLEND' || m.alphaMode === 'MASK') {
    m.alphaMode = 'MASK';
    m.alphaCutoff = 0.12;   // low: leaf cards are mostly translucent needles
    changed++;
  }
}
console.log('patched materials:', changed);

// --- rebuild the GLB ---
let jsonStr = JSON.stringify(json);
while (jsonStr.length % 4) jsonStr += ' ';
const jsonBuf = Buffer.from(jsonStr, 'utf8');
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546C67, 0);
header.writeUInt32LE(2, 4);
const jh = Buffer.alloc(8);
jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4E4F534A, 4);
const bh = Buffer.alloc(8);
bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004E4942, 4);
const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
header.writeUInt32LE(total, 8);
const out = Buffer.concat([header, jh, jsonBuf, bh, bin]);
fs.writeFileSync(f, out);
console.log('wrote', f, (out.length / 1e6).toFixed(2), 'MB');