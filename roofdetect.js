// Find building roofs in the stitched Hawkins art as enclosed regions.
//
// The citymap.js colour rules were tuned on a different tile set and find no
// roofs here: this map's roofs are coloured (red, blue, green, brown), not
// light grey. What every roof does share is *structure* — a solid coloured
// area ringed by the map's black outline, which cannot be reached from the
// open ground. So the detector floods from the map border through everything
// that is not dark outline, and treats every unreached region above a minimum
// size as a building footprint.
//
//   node roofdetect.js <art.png> <cols> <rows> <out.json>
const fs = require('fs');
const { decodePNG } = require('./png.js');

const [, , artFile, colsArg, rowsArg, outFile] = process.argv;
const COLS = +colsArg, ROWS = +rowsArg;
const { w: AW, h: AH, rgb } = decodePNG(fs.readFileSync(artFile));

const outline = new Uint8Array(AW * AH);
for (let p = 0; p < AW * AH; p++) {
  const r = rgb[p * 3], g = rgb[p * 3 + 1], b = rgb[p * 3 + 2];
  // the map's outline is a near-black stroke plus a soft shadow beside it
  if (r + g + b < 96) outline[p] = 1;
}

// flood from the border across all non-outline pixels
const reach = new Uint8Array(AW * AH);
const q = [];
const push = p => { if (reach[p] || outline[p]) return; reach[p] = 1; q.push(p); };
for (let x = 0; x < AW; x++) { push(x); push((AH - 1) * AW + x); }
for (let y = 0; y < AH; y++) { push(y * AW); push(y * AW + AW - 1); }
for (let i = 0; i < q.length; i++) {
  const p = q[i], x = p % AW, y = (p / AW) | 0;
  if (x > 0) push(p - 1);
  if (x < AW - 1) push(p + 1);
  if (y > 0) push(p - AW);
  if (y < AH - 1) push(p + AW);
}
let unreached = 0;
for (let p = 0; p < AW * AH; p++) if (!reach[p] && !outline[p]) unreached++;
console.log('art', AW + 'x' + AH, 'outline px', outline.reduce((a, b) => a + b, 0), 'enclosed px', unreached);

// components of enclosed pixels
const seen = new Uint8Array(AW * AH);
const comps = [];
const MIN_PX = 16;                      // report everything; filtering happens later
for (let y0 = 0; y0 < AH; y0++) {
  for (let x0 = 0; x0 < AW; x0++) {
    const s = y0 * AW + x0;
    if (seen[s] || reach[s] || outline[s]) continue;
    const st = [s]; seen[s] = 1;
    let minX = x0, maxX = x0, minY = y0, maxY = y0, n = 0;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < st.length; i++) {
      const p = st[i], x = p % AW, y = (p / AW) | 0;
      n++;
      r += rgb[p * 3]; g += rgb[p * 3 + 1]; b += rgb[p * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (const d of [p - 1, p + 1, p - AW, p + AW]) {
        if (d < 0 || d >= AW * AH) continue;
        const dx = d % AW;
        if (Math.abs(dx - x) > 1) continue;      // no wrap across rows
        if (seen[d] || reach[d] || outline[d]) continue;
        seen[d] = 1; st.push(d);
      }
    }
    if (n < MIN_PX) continue;
    const w = maxX - minX + 1, h = maxY - minY + 1;
    comps.push({ x: minX, y: minY, w, h, n, fill: n / (w * h),
                 r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) });
  }
}

// A roof is a compact, well-filled rectangle. Long thin enclosed runs are
// hedges, road medians or roof trims; junk-yard piles are irregular.
const roofs = comps
  .filter(c => c.fill >= 0.55 && c.w >= 14 && c.h >= 14 && c.w <= 520 && c.h <= 520)
  .sort((a, b) => b.n - a.n);
console.log('enclosed components', comps.length, 'kept as roofs', roofs.length);
console.log('largest 12:');
for (const c of roofs.slice(0, 12)) {
  console.log(`  ${c.w}x${c.h} fill=${c.fill.toFixed(2)} rgb=${c.r},${c.g},${c.b}`);
}
const fillHist = {};
for (const c of comps) { const k = (Math.floor(c.fill * 10) / 10).toFixed(1); fillHist[k] = (fillHist[k] || 0) + 1; }
console.log('fill histogram', JSON.stringify(fillHist));

fs.writeFileSync(outFile, JSON.stringify({ art: AW + 'x' + AH, cols: COLS, rows: ROWS, roofs }));
console.log('wrote', outFile);