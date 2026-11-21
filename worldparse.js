// Parse the game's Worlds.xml into a layout table and emit a world map JSON.
//
// The tile positions are not guesswork: every WorldMap section carries
// <LoadData MapPack="WorldMap" Column="N" Index="M"/>. Column/Index ARE the
// world-grid coordinates the game itself uses, so the map assembles exactly.
// (An earlier attempt at edge-matching the tile pixels failed because the
// forest colours are identical on every edge; the game told us the answer.)
//
//   node worldparse.js <Worlds.xml> <out.json>
const fs = require('fs');

const [, , inp, outp] = process.argv;
const xml = fs.readFileSync(inp, 'utf8');

const worlds = [];
const re = /<World\s+Name="([^"]+)"([^>]*)>([\s\S]*?)<\/World>/g;
let m;
while ((m = re.exec(xml))) {
  const name = m[1];
  const attrs = m[2];
  const body = m[3];
  const grab = (tag, attr) => {
    const r = new RegExp('<' + tag + '[^>]*?\\b' + attr + '="([^"]*)"', 'i');
    const mm = body.match(r);
    return mm ? mm[1] : null;
  };
  const load = body.match(/<LoadData([^>]*)\/?>/i);
  const ld = {};
  if (load) {
    for (const kv of load[1].matchAll(/(\w+)="([^"]*)"/g)) ld[kv[1]] = kv[2];
  }
  worlds.push({
    name,
    mapFile: grab('MapFile', 'Name'),
    tileset: grab('TileSet', 'Name'),
    music: grab('ThemeMusic', 'Name'),
    special: grab('SpecialMapType', 'Name'),
    mapPack: ld.MapPack || null,
    column: ld.Column !== undefined ? +ld.Column : null,
    index: ld.Index !== undefined ? +ld.Index : null,
    saveUnitStates: /SaveUnitStates="true"/i.test(attrs),
    upsideDown: /UpsideDown="true"/i.test(attrs) || /UpsideDown/i.test(name),
  });
}

const mapTiles = worlds.filter(w => w.mapPack === 'WorldMap' && w.column !== null);
const interiors = worlds.filter(w => w.mapPack !== 'WorldMap');

const cols = [...new Set(mapTiles.map(w => w.column))].sort((a, b) => a - b);
const idx = [...new Set(mapTiles.map(w => w.index))].sort((a, b) => a - b);
console.log(`world sections : ${mapTiles.length}  grid ${cols.length} cols x ${idx.length} rows`);
console.log(`interiors      : ${interiors.length}`);
console.log(`tilesets       : ${[...new Set(worlds.map(w => w.tileset))].join(', ')}`);

// emit a grid so the layout is readable and the runtime can place tiles
const grid = idx.map(r => cols.map(c => {
  const t = mapTiles.find(w => w.column === c && w.index === r);
  return t ? t.name : null;
}));
for (const row of grid) console.log('  ' + row.map(n => (n || '.').padEnd(12)).join(''));

fs.writeFileSync(outp, JSON.stringify({ worlds, mapTiles, grid, cols, rows: idx, interiors }, null, 1));
console.log('wrote', outp);
