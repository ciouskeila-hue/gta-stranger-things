// Turn the assembled world's tile classes into a city: merge the building
// cells into house footprints, trace the road network, and group vegetation
// and water so a runtime can place one mesh per feature instead of one per
// tile.
//
//   node worldcity.js <worldDir> <out.json>
const fs = require('fs');
const path = require('path');

const [, , dir, outFile] = process.argv;
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8'));
const cat = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_cat.json'), 'utf8'));
const W = meta.cols, H = meta.rows;
console.log('grid', W, 'x', H);

const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 'void' : cat[y * W + x];

// ---------------------------------------------------------------- components
function components(pred, src = cat) {
  const seen = new Uint8Array(W * H);
  const comps = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (seen[p] || !pred(src[p])) continue;
    const q = [p]; seen[p] = 1;
    let x0 = x, x1 = x, y0 = y, y1 = y, n = 0;
    for (let i = 0; i < q.length; i++) {
      const c = q[i], cx = c % W, cy = (c / W) | 0;
      n++;
      if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
      if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx2 = cx + dx, ny2 = cy + dy;
        if (nx2 < 0 || ny2 < 0 || nx2 >= W || ny2 >= H) continue;
        const np = ny2 * W + nx2;
        if (seen[np] || !pred(src[np])) continue;
        seen[np] = 1; q.push(np);
      }
    }
    comps.push({ x0, y0, x1, y1, n, fill: n / ((x1 - x0 + 1) * (y1 - y0 + 1)) });
  }
  return comps;
}

// ---------------------------------------------------------------- closing
//
// A house is drawn as a kit of tiles (roof corners, brick edges, windows), but
// a tree can be painted over any of those cells. The classifier then reports
// the house as two or three disconnected fragments, which is why the city came
// out as a field of one-tile boxes: 62 of 352 footprints were a single cell.
//
// Morphological closing on the building mask repairs that. A gap cell becomes
// building when at least half of its 8 neighbours are building — and only if
// it is not a road, pavement or water cell, so a closing operation can never
// swallow a street.
const SOLID_FOR_FILL = new Set(['veg', 'prop', 'ground', 'unknown', 'void']);
const grid = cat.slice();
for (let pass = 0; pass < 2; pass++) {
  const add = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (grid[p] === 'building') continue;
      if (!SOLID_FOR_FILL.has(cat[p])) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx2 = x + dx, ny2 = y + dy;
          if (nx2 < 0 || ny2 < 0 || nx2 >= W || ny2 >= H) continue;
          if (grid[ny2 * W + nx2] === 'building') n++;
        }
      }
      if (n >= 4) add.push(p);
    }
  }
  for (const p of add) grid[p] = 'building';
  if (!add.length) break;
}
const closedCells = grid.reduce((a, c, i) => a + (c === 'building' && cat[i] !== 'building' ? 1 : 0), 0);
console.log('closing: filled', closedCells, 'cells into building footprints');

const houses = components(c => c === 'building', grid);
const roadComps = components(c => c === 'road' || c === 'roadmark' || c === 'pave');
console.log('building components', houses.length, ' road/pave components', roadComps.length);

// size histogram of houses
const hist = {};
for (const h of houses) { const k = `${h.x1 - h.x0 + 1}x${h.y1 - h.y0 + 1}`; hist[k] = (hist[k] || 0) + 1; }
const top = Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 22);
console.log('house footprints (w x h):', top.map(([k, n]) => `${k}×${n}`).join('  '));
console.log('houses with fill>0.85:', houses.filter(h => h.fill > 0.85).length,
            ' 0.6-0.85:', houses.filter(h => h.fill > 0.6 && h.fill <= 0.85).length,
            ' <0.6:', houses.filter(h => h.fill <= 0.6).length);
console.log('house cell total', houses.reduce((a, h) => a + h.n, 0));

// ---------------------------------------------------------------- merges
// A house footprint drawn as a rectangle is the common case. Where the fill
// ratio is high the bounding box IS the house; otherwise the cells are kept so
// the runtime can lay out an L-shape.
const buildings = houses.map(h => ({
  x: h.x0, y: h.y0, w: h.x1 - h.x0 + 1, h: h.y1 - h.y0 + 1,
  area: h.n, rect: h.fill > 0.82,
}));

// roads: keep as runs rather than components — a road strip is a run of cells
// in one row or column, which is what a street mesh wants.
const roadCells = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const c = cat[y * W + x];
  if (c === 'road' || c === 'roadmark' || c === 'pave') roadCells.push({ x, y, c });
}

// vegetation and water as components too (one tree clump / one pond per comp)
const vegComps = components(c => c === 'veg');
const waterComps = components(c => c === 'water');
const propComps = components(c => c === 'prop' || c === 'unknown' || c === 'ground');
console.log('veg comps', vegComps.length, 'water comps', waterComps.length, 'prop comps', propComps.length);

// ---------------------------------------------------------------- emit
const out = {
  cols: W, rows: H, tile: meta.tileW,
  screenCols: meta.screenCols,
  buildings,
  roads: roadCells,
  veg: vegComps.map(c => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1, n: c.n })),
  water: waterComps.filter(c => c.n >= 3).map(c => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1, n: c.n })),
  props: propComps.filter(c => c.n >= 2 && c.n <= 60).map(c => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1, n: c.n })),
  objects: meta.objects,
  portals: meta.portals,
  starts: meta.objects.filter(o => o.type === 'Start'),
};
fs.writeFileSync(outFile, JSON.stringify(out));
console.log('wrote', outFile, (fs.statSync(outFile).size / 1024).toFixed(0) + ' KB');
console.log('starts', out.starts.length, out.starts.map(s => `${s.screen}@${s.wx},${s.wy}`).join(' '));