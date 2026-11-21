// Which tileset does each map document reference, and does the world grid
// resolve gids against the right one? Interior tiles showing up in the
// overworld would mean gids are being read from another screen's tileset.
//   node screentiles.js <mapsDir>
const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
const sum = JSON.parse(fs.readFileSync(path.join(dir, '_summary.json'), 'utf8'));
const maps = sum.filter(r => r.kind === 'map');
const seen = new Map();
for (const m of maps) {
  const doc = JSON.parse(fs.readFileSync(path.join(dir, m.file), 'utf8'));
  const ts = (doc.tilesets || []).map(t => `${t.firstgid}:${t.name || t.source || '?'}`);
  const key = ts.join(' ');
  seen.set(key, (seen.get(key) || []).concat(m.name));
}
for (const [k, v] of seen) {
  console.log(`${String(v.length).padStart(3)} maps | tilesets ${k}`);
  console.log('      e.g. ' + v.slice(0, 6).join(', '));
}