// Find sprite cells in a foliage atlas by connected components of the alpha
// mask, then write a debug image with the boxes drawn and print the cell list.
//   node tmp_atlas_cells.js <diff> <alpha> <out.png> [minAreaPct]
const I = require('./tree_img.js');
const [diffPath, alphaPath, outPath, minPctArg] = process.argv.slice(2);
const minPct = +(minPctArg || 0.4);

const D = I.readPNG(diffPath);
const A = I.readPNG(alphaPath);
const W = D.w, H = D.h;
const n = W * H;
const alpha = new Uint8Array(n);
const rgba = Buffer.alloc(n * 4);
for (let i = 0; i < n; i++) {
  const a = alphaPath ? A.data[i * 4] : D.data[i * 4 + 3];
  alpha[i] = a;
  const al = a / 255;
  rgba[i * 4] = D.data[i * 4] * al + 255 * (1 - al);
  rgba[i * 4 + 1] = D.data[i * 4 + 1] * al + 255 * (1 - al);
  rgba[i * 4 + 2] = D.data[i * 4 + 2] * al + 255 * (1 - al);
  rgba[i * 4 + 3] = 255;
}
const par = new Int32Array(n);
for (let i = 0; i < n; i++) par[i] = i;
const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
const TH = 100;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (alpha[i] < TH) continue;
    if (x + 1 < W && alpha[i + 1] >= TH) uni(i, i + 1);
    if (y + 1 < H && alpha[i + W] >= TH) uni(i, i + W);
  }
}
const comps = new Map();
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (alpha[i] < TH) continue;
    const r = find(i);
    let c = comps.get(r);
    if (!c) comps.set(r, c = { px: 0, x0: x, y0: y, x1: x, y1: y });
    c.px++;
    if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
    if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
  }
}
const list = [...comps.values()].filter(c => 100 * c.px / n >= minPct)
  .sort((a, b) => b.px - a.px);
console.log('atlas', W, 'x', H, 'components >=', minPct + '%', list.length);
list.slice(0, 40).forEach((c, i) => {
  const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
  console.log(`  #${i} px ${c.px} (${(100 * c.px / n).toFixed(1)}%) box ${c.x0},${c.y0} ${w}x${h} aspect ${(w / h).toFixed(2)}`);
});
// draw boxes
const pal = [[255, 0, 0], [0, 160, 255], [255, 0, 255], [0, 255, 0], [255, 160, 0]];
list.slice(0, 40).forEach((c, i) => {
  const col = pal[i % pal.length];
  for (let x = c.x0; x <= c.x1; x++) {
    for (const y of [c.y0, c.y1]) { const o = (y * W + x) * 4; rgba[o] = col[0]; rgba[o + 1] = col[1]; rgba[o + 2] = col[2]; }
  }
  for (let y = c.y0; y <= c.y1; y++) {
    for (const x of [c.x0, c.x1]) { const o = (y * W + x) * 4; rgba[o] = col[0]; rgba[o + 1] = col[1]; rgba[o + 2] = col[2]; }
  }
});
I.savePNG(outPath, W, H, rgba);
