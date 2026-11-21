// Per-colour spatial statistics inside the room silhouette. Floor tones appear
// in many small patches spread over the whole plan; prop colours sit in a few
// tight clusters. That difference is what separates them.
//   node colour_stats.js <file.png>
const fs = require('fs');
const { decodePNG } = require('./png.js');

const [, , file] = process.argv;
const { w, h, rgb } = decodePNG(fs.readFileSync(file));

const border = new Map();
const bump = (x, y) => {
  const i = y * w + x;
  const k = (rgb[i * 3] << 16) | (rgb[i * 3 + 1] << 8) | rgb[i * 3 + 2];
  border.set(k, (border.get(k) || 0) + 1);
};
for (let x = 0; x < w; x++) { bump(x, 0); bump(x, h - 1); }
for (let y = 0; y < h; y++) { bump(0, y); bump(w - 1, y); }
let outside = 0, bn = -1;
for (const [k, n] of border) if (n > bn) { bn = n; outside = k; }
const seen = new Uint8Array(w * h);
const q = [];
const push = (x, y) => {
  const p = y * w + x;
  if (seen[p]) return;
  const i = p * 3;
  if (((rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2]) !== outside) return;
  seen[p] = 1; q.push(p);
};
for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
for (let i = 0; i < q.length; i++) {
  const p = q[i], x = p % w, y = (p / w) | 0;
  if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y);
  if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1);
}

const bin = new Uint8Array(w * h);
for (let p = 0; p < w * h; p++) if (!seen[p]) bin[p] = 1;

// connected components of the whole silhouette; then for each colour, count
// components that are formed purely of that colour
const colourOf = p => (rgb[p * 3] << 16) | (rgb[p * 3 + 1] << 8) | rgb[p * 3 + 2];
const stats = new Map();   // k -> {n, minx,maxx,miny,maxy, comps}
for (let p = 0; p < w * h; p++) {
  if (!bin[p]) continue;
  const k = colourOf(p);
  let s = stats.get(k);
  if (!s) { s = { n: 0, minx: w, maxx: -1, miny: h, maxy: -1, comps: 0, big: 0 }; stats.set(k, s); }
  s.n++;
  const x = p % w, y = (p / w) | 0;
  if (x < s.minx) s.minx = x; if (x > s.maxx) s.maxx = x;
  if (y < s.miny) s.miny = y; if (y > s.maxy) s.maxy = y;
}
const done = new Uint8Array(w * h);
for (let p = 0; p < w * h; p++) {
  if (!bin[p] || done[p]) continue;
  const k = colourOf(p);
  const stack = [p]; done[p] = 1;
  let n = 0;
  while (stack.length) {
    const c = stack.pop(); n++;
    const x = c % w, y = (c / w) | 0;
    const nb = [];
    if (x > 0) nb.push(c - 1);
    if (x < w - 1) nb.push(c + 1);
    if (y > 0) nb.push(c - w);
    if (y < h - 1) nb.push(c + w);
    for (const d of nb) if (!done[d] && bin[d] && colourOf(d) === k) { done[d] = 1; stack.push(d); }
  }
  // only count components of at least 2 px, so single-pixel speckle does not
  // inflate the floor colours' component count
  if (n >= 2) {
    stats.get(k).comps++;
    if (n > stats.get(k).big) stats.get(k).big = n;
  }
}

const rows = [...stats.entries()].filter(e => e[1].n >= 8)
  .sort((a, b) => b[1].n - a[1].n);
console.log('colour            n  comps  biggest  bboxW bboxH  fill%');
for (const [k, s] of rows) {
  const bw = s.maxx - s.minx + 1, bh = s.maxy - s.miny + 1;
  console.log(`#${k.toString(16).padStart(6, '0')} ${String(s.n).padStart(6)} ${String(s.comps).padStart(6)} ${String(s.big).padStart(8)} ${String(bw).padStart(6)} ${String(bh).padStart(5)} ${(100 * s.n / (bw * bh)).toFixed(1).padStart(6)}`);
}
