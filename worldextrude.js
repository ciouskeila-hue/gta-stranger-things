// Turn the stitched Hawkins map into 3D city data.
//
// The stitched art is the game's own top-down drawing, so the building
// footprints in city.json land exactly on it. For every footprint we sample
// the art to get its real roof colour, and derive a height from the
// footprint size. Ground, water and vegetation come from the same art, so the
// 3D city is coloured from the source rather than invented.
//
//   node worldextrude.js <worldDir> <artPNG> <out.json>
const fs = require('fs');
const path = require('path');
const { decodePNG } = require('./png.js');

const [, , worldDir, artFile, outFile] = process.argv;
const city = JSON.parse(fs.readFileSync(path.join(worldDir, 'city.json'), 'utf8'));
const meta = JSON.parse(fs.readFileSync(path.join(worldDir, 'world.json'), 'utf8'));
const { w: AW, h: AH, rgb } = decodePNG(fs.readFileSync(artFile));
console.log('art', AW + 'x' + AH, 'grid', meta.cols + 'x' + meta.rows);
const ART_PX = AW / meta.cols;      // art pixels per tile (8)
console.log('art px per tile', ART_PX);
const COLS = meta.cols;
const catGid = JSON.parse(fs.readFileSync(path.join(worldDir, 'tiles_catgid.json'), 'utf8'));

// Average colour of the art under a tile-space rect.
//
// A plain mode picks whichever shade covers most pixels, and on these maps
// that is usually the black shadow line around a roof rather than the roof
// itself — the first extrusion came out almost entirely black. Averaging the
// bright half of the pixels skips shadow and outline and lands on the actual
// roof or lawn tone.
function sample(x, y, w, h) {
  const x0 = Math.round(x * ART_PX), y0 = Math.round(y * ART_PX);
  const x1 = Math.round((x + w) * ART_PX), y1 = Math.round((y + h) * ART_PX);
  const px = [];
  for (let py = y0; py < y1; py++) {
    if (py < 0 || py >= AH) continue;
    for (let qx = x0; qx < x1; qx++) {
      if (qx < 0 || qx >= AW) continue;
      const o = (py * AW + qx) * 3;
      const r = rgb[o], g = rgb[o + 1], b = rgb[o + 2];
      px.push({ r, g, b, l: 0.299 * r + 0.587 * g + 0.114 * b });
    }
  }
  if (!px.length) return null;
  px.sort((a, b) => a.l - b.l);
  const take = px.slice(Math.floor(px.length * 0.45));       // discard shadow/outline
  let r = 0, g = 0, b = 0;
  for (const p of take) { r += p.r; g += p.g; b += p.b; }
  return [Math.round(r / take.length), Math.round(g / take.length), Math.round(b / take.length)];
}

// The map draws roofs lit from above; a wall in shadow is that tone pulled
// down and desaturated a little, which keeps every building inside the game's
// own palette instead of inventing a second one.
function wallTone(rgb3) {
  if (!rgb3) return [150, 146, 138];
  const g = (rgb3[0] + rgb3[1] + rgb3[2]) / 3;
  return rgb3.map(c => Math.max(46, Math.round((c * 0.72 + g * 0.28) * 0.9)));
}

// ---------------------------------------------------------------- palette
//
// Sampling the art under a footprint is right for a free-standing roof, but
// most footprints in these screens are drawn with a tree canopied over them,
// and averaging the bright pixels then returns the tree's green rather than
// the shingles. 260 of 352 roofs came out dark green that way, which is why
// the city read as a forest of boxes. So the sample is used only when it is
// plausible roofwork: not foliage-green, not near-black. Otherwise the
// building takes a colour from a fixed Midwest palette, keyed off its index
// so the same footprint always gets the same house.
const PALETTE = arr => arr.map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
const ROOF_PALETTE = PALETTE(['#7d3a2e', '#6b5544', '#8a8378', '#5c6266', '#7a6a52',
                              '#8c5a3c', '#3f4a55', '#94734f', '#5a4736', '#6e747a']);
const WALL_PALETTE = PALETTE(['#d9d2c2', '#cfc0a4', '#b8583f', '#9fb0ba', '#c8c3b2',
                              '#94a086', '#e2ded2', '#a89f90', '#bfae8f', '#7f8a92']);

const hashOf = n => ((n * 2654435761) >>> 0);
const lum = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const isFoliage = c => c[1] > c[0] * 1.06 && c[1] > c[2] * 1.06;

function roofColour(c, i) {
  if (!c) return ROOF_PALETTE[hashOf(i) % ROOF_PALETTE.length];
  if (isFoliage(c) || lum(c) < 74) return ROOF_PALETTE[hashOf(i) % ROOF_PALETTE.length];
  // believable roof, but darken/lighten toward a sane band so that nothing
  // renders as a black slab under a bright sun
  const target = Math.min(0.46, Math.max(0.30, lum(c) / 255));
  const k = target / (lum(c) / 255 || 0.3);
  return c.map(v => Math.min(255, Math.round(v * k)));
}

function wallColour(i) {
  return WALL_PALETTE[hashOf(i + 77) % WALL_PALETTE.length];
}

// ---------------------------------------------------------------- tile roles
//
// The overworld art is drawn in three-quarter view: a house is a row of roof
// tiles above a row of brick/facade tiles, with a door and a garage. Sampling
// the whole footprint therefore mixes shingles with lawn and canopy and lands
// on mud. But the tile images name their own role — "BlueRoofTopRight",
// "RedBrickMiddle", "WhiteBrickLeft" — so every cell can be tagged roof or
// wall, and each surface is sampled only from the pixels that belong to it.
const tileRole = new Map();          // gid -> 'roof' | 'wall'
{
  const gids = JSON.parse(fs.readFileSync(path.join(worldDir, 'gids.json'), 'utf8'));
  for (const [g, info] of Object.entries(gids)) {
    const base = (info.image || '').split('/').pop().replace(/\.png$/i, '');
    if (/roof/i.test(base)) tileRole.set(+g, 'roof');
    else if (/brick|siding|wall|window|door|shed|garage/i.test(base)) tileRole.set(+g, 'wall');
  }
  console.log('tile roles: roof', [...tileRole.values()].filter(r => r === 'roof').length,
              'wall', [...tileRole.values()].filter(r => r === 'wall').length);
}

// Average colour of the art under a set of tile cells, using the same
// bright-half rule as sample() but restricted to cells of one role.
function sampleCells(cells) {
  const px = [];
  for (const [tx, ty] of cells) {
    const x0 = Math.round(tx * ART_PX), y0 = Math.round(ty * ART_PX);
    const x1 = Math.round((tx + 1) * ART_PX), y1 = Math.round((ty + 1) * ART_PX);
    for (let py = y0; py < y1; py++) {
      for (let qx = x0; qx < x1; qx++) {
        if (px.length > 20000) break;
        const o = (py * AW + qx) * 3;
        const r = rgb[o], g = rgb[o + 1], b = rgb[o + 2];
        px.push({ r, g, b, l: 0.299 * r + 0.587 * g + 0.114 * b });
      }
    }
  }
  if (!px.length) return null;
  px.sort((a, b) => a.l - b.l);
  const take = px.slice(Math.floor(px.length * 0.5));
  let r = 0, g = 0, b = 0;
  for (const p of take) { r += p.r; g += p.g; b += p.b; }
  return [Math.round(r / take.length), Math.round(g / take.length), Math.round(b / take.length)];
}

const TILE_M = 4;                   // metres per map tile (168x96 tiles = 672x384 m)
const PX_PER_TILE = 32;             // map object coordinates are in 32 px tiles

// Forest tiles: vegetation cells whose art is dark green. The veg class also
// covers lawns and brown grass, which must not sprout trees, so the decision
// uses the actual drawn tone.
const forest = [];
{
  const cat = JSON.parse(fs.readFileSync(path.join(worldDir, 'tiles_cat.json'), 'utf8'));
  const meta2 = meta;
  for (let y = 0; y < meta2.rows; y++) {
    for (let x = 0; x < meta2.cols; x++) {
      if (cat[y * meta2.cols + x] !== 'veg') continue;
      const c = sample(x, y, 1, 1);
      if (!c) continue;
      const [r, g, b] = c;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (g > r * 1.08 && g > b * 1.08 && lum < 96) forest.push({ x, y, c: '#' + c.map(v => v.toString(16).padStart(2, '0')).join('') });
    }
  }
}
console.log('forest tiles', forest.length);

const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

const buildings = city.buildings.map((b, i) => {
  const tiles = b.w * b.h;

  // Split this footprint's cells by the role their tile art declares.
  const roofCells = [], wallCells = [];
  for (let ty = b.y; ty < b.y + b.h; ty++) {
    for (let tx = b.x; tx < b.x + b.w; tx++) {
      const g = catGid[ty * COLS + tx];
      const role = g ? tileRole.get(g) : null;
      if (role === 'roof') roofCells.push([tx, ty]);
      else if (role === 'wall') wallCells.push([tx, ty]);
    }
  }

  const roofSample = roofCells.length ? sampleCells(roofCells) : sample(b.x, b.y, b.w, b.h);
  const wallSample = wallCells.length ? sampleCells(wallCells) : null;

  // Height in storeys. A shop row drawn as one wall strip is one storey above
  // the pavement; a footprint several rows deep is a multi-storey block.
  let floors = 1;
  if (tiles >= 6) floors = 2;
  if (tiles >= 24) floors = 3;
  if (tiles >= 60) floors = 4;
  // A wall strip that spans the footprint depth at least twice reads as an
  // upper storey over ground floor even in a small shop.
  if (wallCells.length >= Math.max(4, b.w * 2)) floors = Math.max(floors, 2);
  // Deterministic jitter so the skyline is not a repeated height.
  if (tiles >= 4 && (i * 2654435761 % 97) < 34) floors++;
  const height = floors * 3.3 + 0.4;      // + foundation

  // A wide, deep footprint reads as a shop row / office; a compact one as a
  // house. The two get different roofs and facades at build time.
  const aspect = Math.max(b.w, b.h) / Math.min(b.w, b.h);
  const style = (tiles >= 18 || aspect >= 3.2) ? 'block' : 'house';

  const rc = roofColour(roofSample, i);
  // Walls: use the drawn brick/facade tone when it is plausible masonry, and
  // otherwise let the palette pick. Brick red and painted siding are both
  // "not foliage, not near-black".
  let wc;
  if (wallSample && !isFoliage(wallSample) && lum(wallSample) > 60 && lum(wallSample) < 235) {
    wc = wallSample;
  } else {
    wc = wallColour(i);
  }

  return {
    x: b.x * TILE_M, y: b.y * TILE_M,
    w: b.w * TILE_M, d: b.h * TILE_M,
    h: height, floors, style,
    roof: hex(rc),
    wall: hex(wc),
    // keep the raw samples so a later pass can judge the substitution
    roofTiles: roofCells.length, wallTiles: wallCells.length,
    sampled: roofSample ? hex(roofSample) : null,
    rect: b.rect, area: b.area, tiles,
  };
});

const roadRuns = city.roads.map(r => ({ x: r.x * TILE_M, y: r.y * TILE_M, c: r.c }));

// ground tones sampled in a coarse grid, so the terrain isn't one flat colour
const groundGrid = [];
for (let gy = 0; gy < meta.rows; gy += 4) {
  for (let gx = 0; gx < meta.cols; gx += 4) {
    const c = sample(gx, gy, 4, 4) || [58, 74, 46];
    groundGrid.push({ x: gx, y: gy, c: '#' + c.map(v => v.toString(16).padStart(2, '0')).join('') });
  }
}

// Water: one quad per water cell, not one per component.
//
// A lake is an irregular blob, so a component's bounding box covers the woods
// and the shoreline around it too — the first cook put an entire forest
// underwater. Per-cell quads follow the drawn shoreline exactly, and 1,700
// instanced quads cost nothing.
const waterCells = [];
{
  const cat = JSON.parse(fs.readFileSync(path.join(worldDir, 'tiles_cat.json'), 'utf8'));
  for (let y = 0; y < meta.rows; y++) {
    for (let x = 0; x < meta.cols; x++) {
      if (cat[y * meta.cols + x] !== 'water') continue;
      waterCells.push({ x: x * TILE_M, y: y * TILE_M, c: TILE_M });
    }
  }
}
console.log('water cells', waterCells.length);

const out = {
  tileM: TILE_M, cols: meta.cols, rows: meta.rows,
  worldW: meta.cols * TILE_M, worldD: meta.rows * TILE_M,
  art: 'assets/world/hawkins_world.png', artPx: ART_PX,
  buildings, roads: roadRuns, ground: groundGrid, forest,
  water: waterCells,
  veg: city.veg.filter(v => v.n >= 2).map(v => ({ x: v.x * TILE_M, y: v.y * TILE_M, w: v.w * TILE_M, d: v.h * TILE_M, n: v.n })),
  // Objects come out of the Tiled data in map pixels (32 px per tile). The
  // runtime works in metres, so convert here once: px / 32 * TILE_M.
  objects: city.objects.map(o => ({ ...o, mx: o.x / PX_PER_TILE * TILE_M, my: o.y / PX_PER_TILE * TILE_M })),
  portals: city.portals.map(o => ({ ...o, screen: o.screen, leadsTo: o.props.LeadsTo,
    mx: o.x / PX_PER_TILE * TILE_M, my: o.y / PX_PER_TILE * TILE_M })),
  starts: city.starts.map(o => ({ ...o, mx: o.wx * TILE_M, my: o.wy * TILE_M })),
  screens: meta.screens,
};
fs.writeFileSync(outFile, JSON.stringify(out));
console.log('buildings', buildings.length, 'roads', roadRuns.length, 'veg', out.veg.length, 'water', out.water.length);
console.log('wrote', outFile, (fs.statSync(outFile).size / 1024).toFixed(0) + ' KB');
const cs = {};
for (const b of buildings) cs[b.roof] = (cs[b.roof] || 0) + 1;
console.log('distinct roof colours', Object.keys(cs).length);
console.log('sample heights', [...new Set(buildings.map(b => b.h))].sort((a, b) => a - b).join(' '));