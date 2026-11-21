// Visualise the floorplan classifier: void / wall / floor / prop.
//   node classify_png.js <png> <out.png>
const fs = require('fs');
const zlib = require('zlib');
const { decodePNG } = require('./png.js');

const [, , inp, outp] = process.argv;
const { w, h, rgb } = decodePNG(fs.readFileSync(inp));

// mirror of floorplan.js
function dominantBorder(rgb, w, h) {
  const m = new Map();
  const bump = (x, y) => {
    const i = (y * w + x) * 3;
    const k = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
    m.set(k, (m.get(k) || 0) + 1);
  };
  for (let x = 0; x < w; x++) { bump(x, 0); bump(x, h - 1); }
  for (let y = 0; y < h; y++) { bump(0, y); bump(w - 1, y); }
  let best = 0, n = -1;
  for (const [k, c] of m) if (c > n) { n = c; best = k; }
  return best;
}
const keyOf = (rgb, p) => (rgb[p * 3] << 16) | (rgb[p * 3 + 1] << 8) | rgb[p * 3 + 2];
function outsideMask(rgb, w, h, outsideKey) {
  const seen = new Uint8Array(w * h);
  const q = [];
  const push = (x, y) => {
    const p = y * w + x;
    if (seen[p] || keyOf(rgb, p) !== outsideKey) return;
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
  return seen;
}
const isWallPx = (r, g, b) => (r < 18 && g < 18 && b < 18) ||
  0.299 * r + 0.587 * g + 0.114 * b < 66;

const outsideKey = dominantBorder(rgb, w, h);
const voidSeen = outsideMask(rgb, w, h, outsideKey);
const walls = new Uint8Array(w * h);
for (let p = 0; p < w * h; p++) {
  if (voidSeen[p]) continue;
  if (isWallPx(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2])) walls[p] = 1;
}
{
  const ring = new Map();
  const boundary = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (voidSeen[p] || walls[p]) continue;
    let edge = false;
    if (x > 0 && voidSeen[p - 1]) edge = true;
    if (x < w - 1 && voidSeen[p + 1]) edge = true;
    if (y > 0 && voidSeen[p - w]) edge = true;
    if (y < h - 1 && voidSeen[p + w]) edge = true;
    if (!edge) continue;
    boundary.push(p);
    const k = keyOf(rgb, p); ring.set(k, (ring.get(k) || 0) + 1);
  }
  let trimKey = -1, best = 0;
  for (const [k, n] of ring) if (n > best) { best = n; trimKey = k; }
  if (trimKey >= 0) {
    const q = boundary.filter(p => keyOf(rgb, p) === trimKey);
    for (const p of q) walls[p] = 1;
    for (let i = 0; i < q.length; i++) {
      const p = q[i], x = p % w, y = (p / w) | 0;
      const push = d => {
        if (voidSeen[d] || walls[d] || keyOf(rgb, d) !== trimKey) return;
        walls[d] = 1; q.push(d);
      };
      if (x > 0) push(p - 1);
      if (x < w - 1) push(p + 1);
      if (y > 0) push(p - w);
      if (y < h - 1) push(p + w);
    }
  }
}
const inside = new Uint8Array(w * h);
for (let p = 0; p < w * h; p++) inside[p] = voidSeen[p] || walls[p] ? 0 : 1;

// floor colour set
const stats = new Map();
for (let p = 0; p < w * h; p++) {
  if (!inside[p]) continue;
  const k = keyOf(rgb, p);
  let s = stats.get(k);
  if (!s) { s = { n: 0, minx: w, maxx: -1, miny: h, maxy: -1, comps: 0 }; stats.set(k, s); }
  s.n++;
  const x = p % w, y = (p / w) | 0;
  if (x < s.minx) s.minx = x; if (x > s.maxx) s.maxx = x;
  if (y < s.miny) s.miny = y; if (y > s.maxy) s.maxy = y;
}
const doneC = new Uint8Array(w * h);
for (let p = 0; p < w * h; p++) {
  if (!inside[p] || doneC[p]) continue;
  const k = keyOf(rgb, p);
  const stack = [p]; doneC[p] = 1;
  let n = 0;
  while (stack.length) {
    const c = stack.pop(); n++;
    const x = c % w, y = (c / w) | 0;
    if (x > 0 && !doneC[c - 1] && inside[c - 1] && keyOf(rgb, c - 1) === k) { doneC[c - 1] = 1; stack.push(c - 1); }
    if (x < w - 1 && !doneC[c + 1] && inside[c + 1] && keyOf(rgb, c + 1) === k) { doneC[c + 1] = 1; stack.push(c + 1); }
    if (y > 0 && !doneC[c - w] && inside[c - w] && keyOf(rgb, c - w) === k) { doneC[c - w] = 1; stack.push(c - w); }
    if (y < h - 1 && !doneC[c + w] && inside[c + w] && keyOf(rgb, c + w) === k) { doneC[c + w] = 1; stack.push(c + w); }
  }
  if (n >= 2) stats.get(k).comps++;
}
const floorSet = new Set();
for (const [k, s] of stats) {
  const bw = s.maxx - s.minx + 1, bh = s.maxy - s.miny + 1;
  const spread = (bw * bh) / Math.max(1, s.n);
  if (s.n >= 8 && (s.comps >= 40 || spread < 12)) floorSet.add(k);
}
const floor = new Uint8Array(w * h);
for (let p = 0; p < w * h; p++) {
  if (!inside[p]) continue;
  if (floorSet.has(keyOf(rgb, p))) floor[p] = 1;
}
const objMask = new Uint8Array(w * h);
for (let p = 0; p < w * h; p++) if (inside[p] && !floor[p]) objMask[p] = 1;

const col = p => {
  if (voidSeen[p]) return [0, 0, 0];
  if (walls[p]) return [50, 55, 75];
  if (floor[p]) return [36, 110, 52];
  return [250, 190, 40];
};
const raw = Buffer.alloc(h * (1 + w * 3));
for (let y = 0; y < h; y++) {
  raw[y * (1 + w * 3)] = 0;
  for (let x = 0; x < w; x++) {
    const c = col(y * w + x);
    const o = y * (1 + w * 3) + 1 + x * 3;
    raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
  }
}
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = c ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
ihdr[8] = 8; ihdr[9] = 2;
fs.writeFileSync(outp, Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]));
console.log('wrote', outp);
