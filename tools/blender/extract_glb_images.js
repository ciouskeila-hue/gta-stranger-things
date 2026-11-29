// Extract embedded images from a GLB to PNG/JPG files
const fs = require('fs');
const path = require('path');

const file = process.argv[2];
const outDir = process.argv[3] || '.';
if (!file) { console.error('usage: node extract_glb_images.js <file.glb> [outDir]'); process.exit(1); }

const buf = fs.readFileSync(file);
const magic = buf.readUInt32LE(0);
if (magic !== 0x46546C67) { console.error('not a glb'); process.exit(1); }
let offset = 12;
let json = null, bin = null;
while (offset < buf.length) {
  const chunkLength = buf.readUInt32LE(offset);
  const chunkType = buf.readUInt32LE(offset + 4);
  const chunkData = buf.slice(offset + 8, offset + 8 + chunkLength);
  if (chunkType === 0x4E4F534A) {
    json = JSON.parse(chunkData.toString('utf8'));
  } else if (chunkType === 0x004E4942) {
    bin = chunkData;
  }
  offset += 8 + chunkLength;
}

const baseName = path.basename(file, path.extname(file));
fs.mkdirSync(outDir, { recursive: true });

(json.images || []).forEach((img, i) => {
  if (img.bufferView === undefined) return;
  const bv = json.bufferViews[img.bufferView];
  const data = bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  const ext = img.mimeType === 'image/png' ? 'png' : 'jpg';
  const outPath = path.join(outDir, `${baseName}_img${i}_${(img.name||'unnamed').replace(/[^a-zA-Z0-9_]/g,'_')}.${ext}`);
  fs.writeFileSync(outPath, data);
  console.log('wrote', outPath, data.length, 'bytes');
});
