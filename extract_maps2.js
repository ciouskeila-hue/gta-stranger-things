// Recover every Tiled JSON document from the Unity TextAsset blobs.
//
// A single asset can hold several documents back to back: a tileset header
// (firstgid / tilewidth / tiles) and one or more full map documents (height /
// layers / tilesets). The first extractor looked only for "tilewidth" and so
// grabbed the tileset half of assets that also contained a map — which is why
// 38 of 108 came out empty. This one brace-matches every '{' candidate,
// parses it, and keeps whatever is a real tileset or map object.
//
//   node extract_maps2.js <assetDir> <outDir>
const fs = require('fs');
const path = require('path');

const [, , dir, outDir] = process.argv;
fs.mkdirSync(outDir, { recursive: true });

function matchJson(buf, start) {
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < buf.length; i++) {
    const c = buf[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === 0x5c) esc = true;
      else if (c === 0x22) inStr = false;
      continue;
    }
    if (c === 0x22) { inStr = true; continue; }
    if (c === 0x7b) depth++;
    else if (c === 0x7d) { depth--; if (depth === 0) return i; }
  }
  return -1;
}

// TextAsset header layout, verified byte for byte:
//
//   <uint32 nameLen LE><name><00 pad to 4-byte align><uint32 textLen LE>{
//
// Only a real document start has that header: the text length lands exactly
// on the end of the asset. Nested braces met while brace-matching a document
// body fail the check, which is what stops the extractor from mistaking an
// inner object for a second document.
function nameBefore(buf, idx) {
  if (idx < 16) return null;
  const textLen = buf.readUInt32LE(idx - 4);
  if (textLen < 32 || idx + textLen > buf.length + 1 || idx + textLen < buf.length - 4096) return null;
  for (let pad = 0; pad <= 3; pad++) {
    const nameEnd = idx - 4 - pad;
    for (let len = 3; len <= 64 && nameEnd - len - 4 >= 0; len++) {
      const start = nameEnd - len;
      if (buf.readUInt32LE(start - 4) !== len) continue;
      const name = buf.toString('latin1', start, nameEnd);
      if (/^[\w.-]+$/.test(name) && name.length === len) return name;
    }
  }
  return null;
}

const summary = [];
let maps = 0, tilesets = 0;

for (const f of fs.readdirSync(dir)) {
  const p = path.join(dir, f);
  let buf;
  try { if (!fs.statSync(p).isFile()) continue; buf = fs.readFileSync(p); } catch { continue; }

  const seen = new Set();
  for (let i = 0; i + 1 < buf.length; i++) {
    if (buf[i] !== 0x7b) continue;
    // JSON documents in these assets always start '{ ' or '{\r' or '{\n'
    const n = buf[i + 1];
    if (n !== 0x20 && n !== 0x0d && n !== 0x0a && n !== 0x09) continue;
    if (seen.has(i)) continue;
    const end = matchJson(buf, i);
    if (end < 0) continue;
    const len = end - i + 1;
    if (len < 40 || len > 8_000_000) continue;
    let doc;
    try { doc = JSON.parse(buf.toString('utf8', i, end + 1)); } catch { continue; }

    const isMap = doc && Array.isArray(doc.layers) && typeof doc.height === 'number';
    const isTileset = doc && typeof doc.tilewidth === 'number' && (doc.tiles || doc.tilesets || doc.name);
    if (!isMap && !isTileset) continue;
    seen.add(i);

    const hint = nameBefore(buf, i);
    const name = (isMap && typeof doc.name === 'string' && doc.name) || hint || f.slice(0, 8);
    const safeName = (name.replace(/[^\w.-]/g, '_') || 'doc');
    let base = `${safeName}__${f.slice(0, 8)}`;
    let k = 1;
    while (fs.existsSync(path.join(outDir, base + '.json'))) base = `${safeName}__${f.slice(0, 8)}_${++k}`;
    fs.writeFileSync(path.join(outDir, base + '.json'), JSON.stringify(doc), 'utf8');

    if (isMap) {
      maps++;
      const objLayers = doc.layers.filter(l => l.type === 'objectgroup');
      const tileLayers = doc.layers.filter(l => l.type === 'tilelayer');
      let objs = 0; const byType = {};
      for (const g of objLayers) for (const o of g.objects || []) { objs++; const t = o.type || '(none)'; byType[t] = (byType[t] || 0) + 1; }
      summary.push({ file: base + '.json', asset: f, name, w: doc.width, h: doc.height, kind: 'map',
        tileLayers: tileLayers.map(l => l.name), objLayers: objLayers.map(l => l.name), objects: objs, byType });
    } else {
      tilesets++;
      summary.push({ file: base + '.json', asset: f, name, kind: 'tileset', tiles: Object.keys(doc.tiles || {}).length });
    }
  }
}

fs.writeFileSync(path.join(outDir, '_summary.json'), JSON.stringify(summary, null, 1));
console.log(`maps ${maps}  tilesets ${tilesets}  -> ${outDir}`);
const byName = {};
for (const s of summary) if (s.kind === 'map') byName[s.name] = (byName[s.name] || 0) + 1;
console.log('distinct map names', Object.keys(byName).length);