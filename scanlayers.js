// Count, per Unity asset, how many Tiled map documents it holds and whether
// they contain object layers. Used to work out why some worlds have no tile
// data while their tilesets do.
//
//   node scanlayers.js <DataDir>
const fs = require('fs');
const path = require('path');
const [, , dir] = process.argv;
const files = fs.readdirSync(dir);
let maps = 0, tilesets = 0, both = 0;
const rows = [];
for (const f of files) {
  const p = path.join(dir, f);
  let b;
  try { if (!fs.statSync(p).isFile()) continue; b = fs.readFileSync(p); } catch { continue; }
  const tw = b.indexOf(Buffer.from('"tilewidth"'));
  if (tw < 0) continue;
  const nLayers = (b.toString('latin1').match(/"layers"/g) || []).length;
  const nObj = (b.toString('latin1').match(/"objectgroup"/g) || []).length;
  if (nLayers || nObj) { maps++; rows.push([f, b.length, nLayers, nObj]); } else tilesets++;
}
rows.sort((a, b) => b[1] - a[1]);
console.log('assets with map data:', maps, ' tileset-only assets:', tilesets);
for (const r of rows.slice(0, 20)) console.log(' ', r.join('\t'));
fs.writeFileSync('layerscan.json', JSON.stringify(rows));