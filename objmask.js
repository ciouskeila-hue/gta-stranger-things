// Prototype the furniture mask: a flood fill of the room floor that stops at
// the dark outline every prop in these sprites is drawn with. Anything the
// fill cannot reach is a prop, not floor.
//   node objmask.js <in.png> <out.png> [cell]
const fs = require('fs');
const zlib = require('zlib');
const { decodePNG } = require('./png.js');

const [, , inp, outp] = process.argv;
const { w, h, rgb } = decodePNG(fs.readFileSync(inp));

const lum = i => 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2];

// void = flood from border on the dominant border colour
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

const VOID = 1, WALL = 2, FLOOR = 3, PROP = 4;
const cls = new Uint8Array(w * h);
const voidq = [];
const pushVoid = (x, y) => {
  const p = y * w + x;
  if (cls[p]) return;
  const k = (rgb[p * 3] << 16) | (rgb[p * 3 + 1] << 8) | rgb[p * 3 + 2];
  if (k !== outside) return;
  cls[p] = VOID; voidq.push(p);
};
for (let x = 0; x < w; x++) { pushVoid(x, 0); pushVoid(x, h - 1); }
for (let y = 0; y < h; y++) { pushVoid(0, y); pushVoid(w - 1, y); }
for (let i = 0; i < voidq.length; i++) {
  const p = voidq[i], x = p % w, y = (p / w) | 0;
  if (x > 0) pushVoid(x - 1, y);
  if (x < w - 1) pushVoid(x + 1, y);
  if (y > 0) pushVoid(x, y - 1);
  if (y < h - 1) pushVoid(x, y + 1);
}

// walls: dark, inside silhouette
for (let p = 0; p < w * h; p++) {
  if (cls[p]) continue;
  if (lum(p) < 66) cls[p] = WALL;
}

// floor fill: seeds are wall-adjacent non-wall pixels, then spread through
// non-wall non-void. This deliberately does NOT cross dark lines.
const floorq = [];
for (let p = 0; p < w * h; p++) {
  if (cls[p]) continue;
  const x = p % w, y = (p / w) | 0;
  let adj = false;
  if (x > 0 && cls[p - 1] === WALL) adj = true;
  if (x < w - 1 && cls[p + 1] === WALL) adj = true;
  if (y > 0 && cls[p - w] === WALL) adj = true;
  if (y < h - 1 && cls[p + w] === WALL) adj = true;
  if (adj) { cls[p] = FLOOR; floorq.push(p); }
}
for (let i = 0; i < floorq.length; i++) {
  const p = floorq[i], x = p % w, y = (p / w) | 0;
  const tryPush = q => { if (!cls[q]) { cls[q] = FLOOR; floorq.push(q); } };
  if (x > 0) tryPush(p - 1);
  if (x < w - 1) tryPush(p + 1);
  if (y > 0) tryPush(p - w);
  if (y < h - 1) tryPush(p + w);
}

for (let p = 0; p < w * h; p++) if (!cls[p]) cls[p] = PROP;

const counts = { VOID: 0, WALL: 0, FLOOR: 0, PROP: 0 };
for (let p = 0; p < w * h; p++) {
  counts[['', 'VOID', 'WALL', 'FLOOR', 'PROP'][cls[p]]]++;
}
console.log(counts);

// debug png
const col = {
  [VOID]: [0, 0, 0],
  [WALL]: [40, 40, 60],
  [FLOOR]: [30, 90, 40],
  [PROP]: [240, 180, 40],
};
const ow = w, oh = h;
const raw = Buffer.alloc(oh * (1 + ow * 3));
for (let y = 0; y < oh; y++) {
  raw[y * (1 + ow * 3)] = 0;
  for (let x = 0; x < ow; x++) {
    const c = col[cls[y * w + x]];
    const o = y * (1 + ow * 3) + 1 + x * 3;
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
ihdr.writeUInt32BE(ow, 0); ihdr.writeUInt32BE(oh, 4);
ihdr[8] = 8; ihdr[9] = 2;
fs.writeFileSync(outp, Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]));
console.log('wrote', outp);
