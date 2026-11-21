// Recover the Tiled JSON map files from Unity TextAsset blobs.
//
// The maps are not .tmx: they are Tiled's JSON export, stored with a short
// Unity header and a binary trailer. Each document starts with a map name
// followed by '{ "version": 1', ends at the final '}', and carries its widths,
// tile layers and object layers. Recovered maps are renamed by their own map
// name (the first line below the header) so they can be matched to Worlds.xml.
//
//   node extract_maps.js <dir> <outDir>
const fs = require('fs');
const path = require('path');

const [, , dir, outDir] = process.argv;
fs.mkdirSync(outDir, { recursive: true });

let n = 0;
const summary = [];

function sliceJson(buf, at) {
  // brace-match from the first '{' after `at`, respecting strings and escapes
  const s = buf.toString('utf8', at);
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return { text: s.slice(start, i + 1), lead: s.slice(0, start) }; }
  }
  return null;
}

for (const f of fs.readdirSync(dir)) {
  const p = path.join(dir, f);
  let buf;
  try { if (!fs.statSync(p).isFile()) continue; buf = fs.readFileSync(p); } catch { continue; }
  const at = buf.indexOf(Buffer.from('"tilewidth"'));
  if (at < 0) continue;
  // back up to the opening brace: the header holds "Name  <len> {" then JSON
  const head = buf.toString('latin1', Math.max(0, at - 400), at);
  const br = head.lastIndexOf('{');
  if (br < 0) continue;
  const jsonStart = Math.max(0, at - 400) + br;
  const doc = sliceJson(buf, jsonStart);
  if (!doc) continue;
  let map;
  try { map = JSON.parse(doc.text); } catch { continue; }

  // map name sits just before the opening brace in the binary header
  const before = buf.toString('utf8', Math.max(0, jsonStart - 80), jsonStart)
    .replace(/[^\x20-\x7e]/g, ' ').trim();
  const guessed = before.split(/\s+/).filter(Boolean).pop() || f.slice(0, 8);
  const tsName = map.tilesets && map.tilesets[0] ? map.tilesets[0].name : '';
  const name = (guessed.length > 2 && /^[\w.-]+$/.test(guessed)) ? guessed : (tsName || f.slice(0, 8));

  // Several maps are internally named "Outdoors"/"HouseIndoors", so the
  // filename has to stay the asset hash; the real map name goes in the index.
  const safe = f + '.json';
  fs.writeFileSync(path.join(outDir, safe), doc.text, 'utf8');
  n++;

  const tileLayers = (map.layers || []).filter(l => l.type === 'tilelayer');
  const objLayers = (map.layers || []).filter(l => l.type === 'objectgroup');
  let objs = 0;
  const byType = {};
  for (const g of objLayers) {
    for (const o of (g.objects || [])) {
      objs++;
      const t = o.type || o.class || '(none)';
      byType[t] = (byType[t] || 0) + 1;
    }
  }
  summary.push({ file: safe, name, w: map.width, h: map.height, tilesets: (map.tilesets || []).map(t => t.name),
    tileLayers: tileLayers.map(l => l.name), objLayers: objLayers.map(l => l.name), objects: objs, byType });
  console.log(`${safe.padEnd(26)} ${String(map.width).padStart(3)}x${String(map.height).padEnd(3)} ` +
    `tiles=[${tileLayers.map(l => l.name).join(',')}] objs=${objs}`);
}
fs.writeFileSync(path.join(outDir, '_summary.json'), JSON.stringify(summary, null, 1));
console.log(`\nrecovered ${n} maps`);