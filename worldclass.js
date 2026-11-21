// Classify the stitched Hawkins art per tile, from pixels rather than from
// tileset image names.
//
// The name heuristic was unreliable: it produced 1597 "building" cells and
// almost everyone of them sampled green from the art, i.e. it was labelling
// woodland as houses. The art itself is unambiguous — a roof is a bright
// enclosed block ringed by a black outline — so the classification is done
// structurally on the stitched image and then reduced to one class per tile by
// majority vote.
//
//   node worldclass.js <worldDir> <art.png> <out.json>
const fs = require('fs');
const path = require('path');
const { decodePNG } = require('./png.js');
const { classify, CLASS } = require('./citymap.js');

const [, , worldDir, artFile, outFile] = process.argv;
const meta = JSON.parse(fs.readFileSync(path.join(worldDir, 'world.json'), 'utf8'));
const { w: AW, h: AH, rgb } = decodePNG(fs.readFileSync(artFile));
const PX = AW / meta.cols;
const N = meta.cols * meta.rows;
console.log('art', AW + 'x' + AH, 'tiles', meta.cols + 'x' + meta.rows, 'px/tile', PX);

const cls = classify(rgb, AW, AH);

const NAMES = ['void', 'veg', 'water', 'road', 'pave', 'roof', 'other'];
const tile = new Array(N).fill('void');
const votes = new Int32Array(N * 7);

for (let ty = 0; ty < meta.rows; ty++) {
  for (let tx = 0; tx < meta.cols; tx++) {
    const x0 = Math.round(tx * PX), y0 = Math.round(ty * PX);
    const x1 = Math.round((tx + 1) * PX), y1 = Math.round((ty + 1) * PX);
    const t = ty * meta.cols + tx;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) votes[t * 7 + cls[y * AW + x]]++;
    }
    let best = 0, bn = -1;
    for (let k = 0; k < 7; k++) if (votes[t * 7 + k] > bn) { bn = votes[t * 7 + k]; best = k; }
    tile[t] = NAMES[best];
  }
}

const counts = {};
for (const c of tile) counts[c] = (counts[c] || 0) + 1;
console.log('per-tile classes', JSON.stringify(counts));

// Roofs are what we actually want to extrude. Keep them as components so a
// single building is one box, not one box per tile.
const W = meta.cols, H = meta.rows;
const seen = new Uint8Array(N);
const comps = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const p = y * W + x;
  if (seen[p] || tile[p] !== 'roof') continue;
  const q = [p]; seen[p] = 1;
  let x0 = x, x1 = x, y0 = y, y1 = y, n = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i], cx = c % W, cy = (c / W) | 0;
    n++;
    if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
    if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const np = ny * W + nx;
      if (seen[np] || tile[np] !== 'roof') continue;
      seen[np] = 1; q.push(np);
    }
  }
  comps.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n, fill: n / ((x1 - x0 + 1) * (y1 - y0 + 1)) });
}
comps.sort((a, b) => b.n - a.n);
console.log('roof components', comps.length);
const areaHist = {};
for (const c of comps) { const k = c.w + 'x' + c.h; areaHist[k] = (areaHist[k] || 0) + 1; }
console.log('top footprints', Object.entries(areaHist).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k, v]) => k + '×' + v).join(' '));
console.log('comps with n>=6:', comps.filter(c => c.n >= 6).length, ' n>=12:', comps.filter(c => c.n >= 12).length);

fs.writeFileSync(outFile, JSON.stringify({ cols: W, rows: H, tile, roofs: comps }));
console.log('wrote', outFile);