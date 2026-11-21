// Restrict roof detection to the classified building cells, then split those
// cells into roofs by colour.
//
// The tileset-based footprints are bounding boxes of tile runs, which is why
// the city came out as a field of 1x1 boxes: one roof tile surrounded by drawn
// foliage is its own "building". The artwork itself has the answer — every
// roof is a flat colour area enclosed by the map's dark outline. So flood-fill
// colour regions *inside* building cells only, and take each region's box.
//
//   node roofmask.js <worldDir> <artPNG> <out.json>
const fs = require('fs');
const path = require('path');
const { decodePNG } = require('./png.js');

const [, , dir, artFile, outFile] = process.argv;
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8'));
const cat = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_cat.json'), 'utf8'));
const { w: AW, h: AH, rgb } = decodePNG(fs.readFileSync(artFile));
const COLS = meta.cols, ROWS = meta.rows;
const PT = AW / COLS;                 // art px per tile

// Building mask at art resolution, grown by 6 px only. Growing by a whole tile
// pulled in the tree canopies drawn around every house, and those dominate the
// region sizes; the map's own outline already closes a roof, so a few pixels is
// all the slack the classifier's tile edges need.
const GROW = 6;
const mask = new Uint8Array(AW * AH);
for (let y = 0; y < ROWS; y++) {
  for (let x = 0; x < COLS; x++) {
    if (cat[y * COLS + x] !== 'building') continue;
    const x0 = Math.max(0, x * PT - GROW), x1 = Math.min(AW, (x + 1) * PT + GROW);
    const y0 = Math.max(0, y * PT - GROW), y1 = Math.min(AH, (y + 1) * PT + GROW);
    for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) mask[py * AW + px] = 1;
  }
}

const hex = (r, g, b) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');

// Colour regions inside the mask. Two neighbouring pixels belong to one roof
// when their colours are close; the map's outline is near-black and separates
// them, and roofs of different colour stay separate even side by side.
const seen = new Uint8Array(AW * AH);
const roofs = [];
const MIN_PX = 120;                    // ~0.1 tile; anything smaller is trim
const TOL = 26;                        // per-channel colour distance

for (let sy = 0; sy < AH; sy++) {
  for (let sx = 0; sx < AW; sx++) {
    const s = sy * AW + sx;
    if (seen[s] || !mask[s]) continue;
    const r0 = rgb[s * 3], g0 = rgb[s * 3 + 1], b0 = rgb[s * 3 + 2];
    if (r0 + g0 + b0 < 110) { seen[s] = 1; continue; }   // outline
    const st = [s]; seen[s] = 1;
    let minX = sx, maxX = sx, minY = sy, maxY = sy, n = 0, rs = 0, gs = 0, bs = 0;
    for (let i = 0; i < st.length; i++) {
      const p = st[i], x = p % AW, y = (p / AW) | 0;
      n++;
      rs += rgb[p * 3]; gs += rgb[p * 3 + 1]; bs += rgb[p * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (const d of [p - 1, p + 1, p - AW, p + AW]) {
        if (d < 0 || d >= AW * AH) continue;
        const dx = d % AW;
        if (Math.abs(dx - x) > 1) continue;               // do not wrap rows
        if (seen[d] || !mask[d]) continue;
        const r = rgb[d * 3], g = rgb[d * 3 + 1], b = rgb[d * 3 + 2];
        if (Math.abs(r - r0) > TOL || Math.abs(g - g0) > TOL || Math.abs(b - b0) > TOL) continue;
        seen[d] = 1; st.push(d);
      }
    }
    if (n < MIN_PX) continue;
    const w = maxX - minX + 1, h = maxY - minY + 1;
    roofs.push({
      x: minX / PT, y: minY / PT, w: w / PT, h: h / PT,
      px: n, fill: n / (w * h),
      rgb: [Math.round(rs / n), Math.round(gs / n), Math.round(bs / n)],
      colour: hex(Math.round(rs / n), Math.round(gs / n), Math.round(bs / n)),
    });
  }
}

// A roof is a compact, solid, non-green blob. The classifier's building cells
// routinely include a tree drawn over a house, and a canopy is green and
// ragged; a commercial roof is grey/blue/red/brown and fills its box. So the
// filter is (a) not foliage-coloured, (b) reasonably rectangular, (c) big
// enough to be a building rather than a window frame.
const isFoliage = (r, g, b) => g > r * 1.06 && g > b * 1.06;

const kept = roofs.filter(r => {
  const [rr, gg, bb] = r.rgb;
  if (isFoliage(rr, gg, bb)) return false;
  if (r.fill < 0.48) return false;
  if (r.w * r.h < 3) return false;                  // tiles
  if (Math.max(r.w, r.h) > 40) return false;        // a whole screen is not a roof
  return true;
});
kept.sort((a, b) => b.px - a.px);

console.log('art', AW + 'x' + AH, 'building cells', cat.filter(c => c === 'building').length);
console.log('colour regions', roofs.length, 'kept as roofs', kept.length);
const areaHist = {};
for (const r of kept) {
  const t = r.w * r.h;
  const k = t < 2 ? '<2' : t < 4 ? '2-4' : t < 9 ? '4-9' : t < 20 ? '9-20' : t < 60 ? '20-60' : '60+';
  areaHist[k] = (areaHist[k] || 0) + 1;
}
console.log('roof area (tiles):', JSON.stringify(areaHist));
console.log('largest 12:', kept.slice(0, 12).map(r => `${r.w.toFixed(1)}x${r.h.toFixed(1)} f=${r.fill.toFixed(2)} ${r.colour}`).join('  '));
fs.writeFileSync(outFile, JSON.stringify({ art: AW + 'x' + AH, tiles: PT, roofs: kept }, null, 0));
console.log('wrote', outFile, (fs.statSync(outFile).size / 1024).toFixed(0) + ' KB');