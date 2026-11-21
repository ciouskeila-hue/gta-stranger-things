// Assemble the game's real overworld from its 14 WorldMap screens.
//
// The screens are not an approximate grid: Worlds.xml gives each one a
// Column and an Index, and the screens inside a column stack to exactly the
// same total height (column 0/1: 32+32+32 = 96; column 1: 24+24+32+16 = 96;
// column 2: 16+32+16+32 = 96; column 3: 32+32+32 = 96). Widths are 36 tiles
// for columns 0-1 and 48 for columns 2-3, so the assembled world is exactly
// 168 x 96 tiles = 5376 x 3072 px at the game's 32 px tile size.
//
//   node worldbuild.js <mapsDir> <worldInfo> <outDir>
const fs = require('fs');
const path = require('path');

const [, , mapsDir, worldInfoPath, outDir] = process.argv;
const sum = JSON.parse(fs.readFileSync(path.join(mapsDir, '_summary.json'), 'utf8'));
const info = JSON.parse(fs.readFileSync(worldInfoPath, 'utf8'));

// ---------------------------------------------------------------- tileset defs
// gid -> image path, per tileset name. The Outdoors tileset is the only one the
// world map uses, but the lookup is generic so interiors can reuse it.
const tilesetDefs = new Map();
for (const r of sum.filter(x => x.kind === 'tileset')) {
  const d = JSON.parse(fs.readFileSync(path.join(mapsDir, r.file), 'utf8'));
  let m = tilesetDefs.get(r.name);
  if (!m) { m = new Map(); tilesetDefs.set(r.name, m); }
  for (const [g, t] of Object.entries(d.tiles || {})) if (!m.has(+g)) m.set(+g, t.image || '');
  if (d.tilecount && !m.size) for (let g = 0; g < d.tilecount; g++) if (!m.has(g)) m.set(g, '');
}

// ---------------------------------------------------------------- classification
//
// The tileset *folder* is the strongest label in this data: every building kit
// ships as its own folder (GenericHouses, HawkinsSquare, WheelersHouse, …) and
// so does every terrain type (Roads, newForest, Quarry, Mirkwood). Classifying
// on the file name alone was a trap: an earlier rule matched /ui/ to catch
// HUD art and thereby swallowed every "B**ui**lding" tile, which is the whole
// of the town's commercial block. Folder first, then a file-name override for
// the props that live inside a building folder (cars, dumpsters, signs).
// "interior" is deliberately absent: the Interior tileset is floor stains,
// beer cans and a stove, and treating it as architecture put a beer can on the
// skyline. "house" would match HoppersHouse walls, which is right, but it also
// matches nothing else in the data, so it is kept and "interior" is not.
const BUILDING_FOLDERS = /hawkins|generic|wheelers|hoppers|middleschool|middle school|castlebyers|arcade|starcourt|laboratory|police|highschool|school|house/i;
const PROP_NAMES = /^(car|dumpster|trash|tire|cone|sign|hydrant|bench|lamp|pole|mailbox|planter|pebbles|fence|reeds|log|crate|barrel|junk|dead|bush|scarecrow|tombstone|grave|barbwire|stairs|bike|tv|unit|cave|interior|door0|manhole|sewer)/i;
const FOLIAGE_NAMES = /tree|bush|grass|flower|reeds|shrub|vine|creep|hedge|leaf|pumpkin|corn|stump|maze/i;
const GROUND_NAMES = /cliff|rock|gravel|dirt|ground|quarry|sand|stone/i;

function classify(image) {
  if (!image) return 'unknown';
  const parts = image.split('/');
  const folder = parts.length > 1 ? parts[parts.length - 2] : '';
  const base = parts[parts.length - 1].replace(/\.png$/i, '');

  // ---- roads: their own folder, unambiguous
  if (/^roads$/i.test(folder)) {
    if (/yellow|stripe|diag|mark|crossing/i.test(base) && !/zebra|corner|elbow|top|bottom|left|right/i.test(base)) return 'roadmark';
    if (/sidewalk|curb|parking/i.test(base)) return /parking/i.test(base) ? 'pave' : 'pave';
    return 'road';
  }

  // ---- water lives in the forest kit under water*.png
  if (/^water/i.test(base) || /water_inside/i.test(base)) return 'water';

  // ---- pavement / paths
  if (/sidewalk|pavement|concrete|driveway/i.test(base)) return 'pave';

  // ---- foliage before anything architectural
  if (FOLIAGE_NAMES.test(base)) {
    if (/planter|pebbles|log|reeds|fence|stump/i.test(base)) return 'prop';
    if (GROUND_NAMES.test(base)) return 'ground';
    return 'veg';
  }

  // ---- terrain
  if (GROUND_NAMES.test(base)) return 'ground';

  // ---- a prop standing on a building tileset (a car parked in the square)
  if (PROP_NAMES.test(base)) return 'prop';

  // ---- buildings: the folder is the tell
  if (BUILDING_FOLDERS.test(folder)) return 'building';

  // ---- fallbacks for folders we do not recognise
  if (/roof|brick|siding|shingle|window|door|porch|garage|wall|building/i.test(base)) return 'building';
  if (/fence|mirkwood/i.test(folder)) return 'prop';
  if (/junk|car|truck|bus|barrel|crate|tire|cone|sign|hydrant|bench|trash|lamp|pole|mailbox|dumpster|stairs/i.test(base)) return 'prop';
  return 'unknown';
}

// ---------------------------------------------------------------- screens
const screens = [];
for (const w of info.mapTiles) {
  // UpsideDownWorldMap4C vs UpsideDownWorldMap4C: match case-insensitively
  const want = w.mapFile.toLowerCase();
  const hit = sum.find(r => r.kind === 'map' && r.name.toLowerCase() === want);
  if (!hit) { console.log('MISSING screen', w.name, '->', w.mapFile); continue; }
  const doc = JSON.parse(fs.readFileSync(path.join(mapsDir, hit.file), 'utf8'));
  screens.push({ name: w.name, column: w.column, index: w.index, file: hit.file, doc });
}
screens.sort((a, b) => a.column - b.column || a.index - b.index);

// column x origins and per-screen y origins, verified against the height sums
const W = 32, H = 32;
const colX = new Map();
let cx = 0;
for (let c = 0; c < 4; c++) {
  colX.set(c, cx);
  const colScreens = screens.filter(s => s.column === c);
  const wmax = Math.max(...colScreens.map(s => s.doc.width));
  cx += wmax;
}
const totalW = cx;
let totalH = 0;
for (let c = 0; c < 4; c++) {
  const colScreens = screens.filter(s => s.column === c);
  let y = 0, hs = [];
  for (const s of colScreens.sort((a, b) => a.index - b.index)) { s.y0 = y; y += s.doc.height; hs.push(s.doc.height); }
  if (y > totalH) totalH = y;
  console.log(`column ${c}: x0=${colX.get(c)} widths=${colScreens.map(s => s.doc.width).join('+')} heights=${hs.join('+')}=${y}`);
}
console.log(`assembled world: ${totalW} x ${totalH} tiles  = ${totalW * W} x ${totalH * H} px`);
if (totalH !== 96) console.log('WARNING: column heights disagree (' + totalH + ')');

// ---------------------------------------------------------------- compose
// A cell can carry several layers, and the layers are not nested scenery: the
// Cosmetic layers draw trees *over* buildings, so "last gid wins" turned every
// wooded building into forest. What a cell needs is its strongest structural
// class, so each layer votes and the vote is resolved by a fixed priority.
const PRIORITY = ['building', 'water', 'road', 'roadmark', 'pave', 'prop', 'ground', 'veg', 'unknown'];
const rank = c => { const i = PRIORITY.indexOf(c); return i < 0 ? PRIORITY.length : i; };

const gidGrid = new Int32Array(totalW * totalH);       // topmost gid, for reference
const catGid = new Int32Array(totalW * totalH);        // gid that decided the class
const catGrid = new Array(totalW * totalH).fill('void');
const layerGrid = new Int16Array(totalW * totalH);
let painted = 0;
const catCount = {};

const outdoors = tilesetDefs.get('Outdoors') || new Map();

for (const s of screens) {
  const doc = s.doc, ox = colX.get(s.column), oy = s.y0;
  if (ox + doc.width > totalW) console.log('screen overflows world width', s.name);
  doc.layers.forEach((L, li) => {
    if (L.type !== 'tilelayer' || !L.data) return;
    for (let ty = 0; ty < L.height; ty++) {
      for (let tx = 0; tx < L.width; tx++) {
        const raw = L.data[ty * L.width + tx];
        if (!raw) continue;
        const g = raw & 0x1fffffff;
        if (!g) continue;
        const wx = ox + tx, wy = oy + ty;
        if (wx < 0 || wy < 0 || wx >= totalW || wy >= totalH) continue;
        const k = wy * totalW + wx;
        const c = classify(outdoors.get(g) || '');
        const cur = catGrid[k];
        if (cur === 'void' || rank(c) < rank(cur)) { catGrid[k] = c; catGid[k] = g; }
        gidGrid[k] = g; layerGrid[k] = li;
      }
    }
  });
}

for (let k = 0; k < catGrid.length; k++) {
  if (catGrid[k] === 'void') continue;
  catCount[catGrid[k]] = (catCount[catGrid[k]] || 0) + 1;
  painted++;
}
console.log('painted cells', painted, 'of', gidGrid.length);
console.log('categories', JSON.stringify(catCount));

// ---------------------------------------------------------------- objects
const objects = [];
for (const s of screens) {
  const ox = colX.get(s.column), oy = s.y0;
  for (const L of s.doc.layers) {
    if (L.type !== 'objectgroup') continue;
    for (const o of L.objects || []) {
      const p = o.properties;
      let props = {};
      if (Array.isArray(p)) for (const x of p) props[x.name] = x.value;
      else if (p) props = p;
      objects.push({
        screen: s.name, layer: L.name, type: o.type || '', name: o.name || '',
        x: o.x + ox * W, y: o.y + oy * H, w: o.width || 0, h: o.height || 0,
        wx: ox + Math.floor((o.x || 0) / W), wy: oy + Math.floor((o.y || 0) / H),
        props,
      });
    }
  }
}
const objsByType = {};
for (const o of objects) objsByType[o.type || '(none)'] = (objsByType[o.type || '(none)'] || 0) + 1;
console.log('objects', objects.length, JSON.stringify(objsByType));

// portal graph: Entry objects with a LeadsTo
const portals = objects.filter(o => o.props.LeadsTo && /^WorldMap/.test(o.props.LeadsTo));
console.log('portals between WorldMap screens', portals.length);
const unitProtos = {};
for (const o of objects) if (o.type === 'Unit' && o.props.Proto) unitProtos[o.props.Proto] = (unitProtos[o.props.Proto] || 0) + 1;
console.log('world unit protos', Object.keys(unitProtos).length, JSON.stringify(Object.entries(unitProtos).sort((a, b) => b[1] - a[1]).slice(0, 12)));

// ---------------------------------------------------------------- emit
fs.mkdirSync(outDir, { recursive: true });
const out = {
  tileW: W, tileH: H, cols: totalW, rows: totalH,
  screenCols: [0, 1, 2, 3].map(c => colX.get(c)),
  screens: screens.map(s => ({ name: s.name, column: s.column, index: s.index, file: s.file,
    x0: colX.get(s.column) * W, y0: s.y0 * H,
    w: s.doc.width * W, h: s.doc.height * H,
    pxPerTile: W })),
  categories: catCount,
  objects, portals,
  unitProtos,
};
fs.writeFileSync(path.join(outDir, 'world.json'), JSON.stringify(out));

// compact grids for the runtime
const gidArr = Array.from(gidGrid);
fs.writeFileSync(path.join(outDir, 'tiles_gid.json'), JSON.stringify(gidArr));
fs.writeFileSync(path.join(outDir, 'tiles_catgid.json'), JSON.stringify(Array.from(catGid)));
fs.writeFileSync(path.join(outDir, 'tiles_cat.json'), JSON.stringify(catGrid));

// per-gid image table for the runtime's tile atlas / 3D builder
const gidTable = {};
for (const g of new Set(gidArr)) { if (g) gidTable[g] = { image: outdoors.get(g) || '', cat: classify(outdoors.get(g) || '') }; }
fs.writeFileSync(path.join(outDir, 'gids.json'), JSON.stringify(gidTable, null, 0));
console.log('wrote', outDir);