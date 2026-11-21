// Colour histogram of a room sprite, split by whether the pixel is inside the
// room silhouette or not.
//   node colour_hist.js <file.png> [topN]
const fs = require('fs');
const { decodePNG } = require('./png.js');

const [, , file, topN = '24'] = process.argv;
const { w, h, rgb } = decodePNG(fs.readFileSync(file));

const border = new Map();
const bumpB = (x, y) => {
  const i = (y * w + x) * 3;
  const k = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
  border.set(k, (border.get(k) || 0) + 1);
};
for (let x = 0; x < w; x++) { bumpB(x, 0); bumpB(x, h - 1); }
for (let y = 0; y < h; y++) { bumpB(0, y); bumpB(w - 1, y); }
let outside = 0, bn = -1;
for (const [k, n] of border) if (n > bn) { bn = n; outside = k; }

// flood the void
const seen = new Uint8Array(w * h);
const q = [];
const push = (x, y) => {
  const p = y * w + x;
  if (seen[p]) return;
  const i = p * 3;
  const k = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
  if (k !== outside) return;
  seen[p] = 1; q.push(p);
};
for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
for (let i = 0; i < q.length; i++) {
  const p = q[i], x = p % w, y = (p / w) | 0;
  if (x > 0) push(x - 1, y);
  if (x < w - 1) push(x + 1, y);
  if (y > 0) push(x, y - 1);
  if (y < h - 1) push(x, y + 1);
}

const inside = new Map();
for (let p = 0; p < w * h; p++) {
  if (seen[p]) continue;
  const i = p * 3;
  const k = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
  inside.set(k, (inside.get(k) || 0) + 1);
}
const fmt = ([k, n]) => {
  const r = (k >> 16) & 255, g = (k >> 8) & 255, b = k & 255;
  const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  return `#${k.toString(16).padStart(6, '0')} n=${n} lum=${lum}`;
};
const total = w * h - q.length;
console.log(`sprite ${w}x${h}  void=#${outside.toString(16).padStart(6, '0')} (${q.length}px)  inside=${total}px`);
console.log('top colours inside silhouette:');
[...inside.entries()].sort((a, b) => b[1] - a[1])
  .slice(0, +topN).forEach((e, i) => console.log(`  ${i + 1}. ${fmt(e)}`));
