// Map every tileset gid to its source image, then report which gids the world
// map layers actually use. Tile art names are the only semantic label the data
// carries, so this is what tells roads from grass from buildings.
//
//   node tiledefs.js <mapsDir> <tilesetName>
const fs = require('fs');
const path = require('path');
const [, , dir, want] = process.argv;
const sum = JSON.parse(fs.readFileSync(path.join(dir, '_summary.json'), 'utf8'));
const hits = sum.filter(r => r.kind === 'tileset' && r.name === want);
const out = {};
for (const h of hits) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, h.file), 'utf8'));
  for (const [g, t] of Object.entries(d.tiles || {})) out[g] = t.image || '';
}
fs.writeFileSync(`tiledefs_${want}.json`, JSON.stringify(out, null, 0));
console.log(want, 'defs', Object.keys(out).length, 'files', hits.map(h => h.file).join(', '));
