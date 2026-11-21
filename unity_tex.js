// Pull the raw pixel block out of a Unity 5.x (serialized file v17-ish) Texture2D
// asset and write a PNG.
//
//   node unity_tex.js <asset> <width> <height> <format> <out.png> [scale]
//
// format 3 = RGB24, 4 = RGBA32, 5 = ARGB32 (Unity "RGBA32" for these packs is 4).
// Unity stores the image bottom-up; the PNG is written top-down, so rows flip.
const fs = require('fs');
const zlib = require('zlib');

const [, , file, W, H, FMT, out, S] = process.argv;
const w = +W, h = +H, fmt = +FMT, s = +(S || 1);
const BPP = { 3: 3, 4: 4, 5: 4 }[fmt];
if (!BPP) throw new Error('format ' + fmt + ' not handled');

const buf = fs.readFileSync(file);
const n = w * h * BPP;

// The pixel block is preceded by a 32-bit size equal to its own length and the
// block itself is RGBA-ish. Find that marker, then take the run that follows.
let start = -1;
for (let i = 0; i + 4 + n <= buf.length; i += 4) {
  if (buf.readUInt32LE(i) !== n) continue;
  // sanity: the first pixel of a character portrait is either transparent or a
  // plausible colour, not an ASCII name
  const a = buf[i + 4 + (BPP - 1)];
  if (fmt === 4 && a !== 0 && a !== 255) continue;
  start = i + 4;
  break;
}
if (start < 0) throw new Error('no pixel block of ' + n + ' bytes found');

function crc32(b) {
  let c, crc = 0xffffffff;
  for (let i = 0; i < b.length; i++) {
    c = (crc ^ b[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = c ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(t, d) {
  const l = Buffer.alloc(4); l.writeUInt32BE(d.length);
  const td = Buffer.concat([Buffer.from(t, 'ascii'), d]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td));
  return Buffer.concat([l, td, c]);
}

const OW = w * s, OH = h * s;
// RGBA output so transparency survives
const raw = Buffer.alloc(OH * (1 + OW * 4));
for (let y = 0; y < OH; y++) {
  raw[y * (1 + OW * 4)] = 0;
  const sy = h - 1 - Math.floor(y / s);          // flip: Unity is bottom-up
  for (let x = 0; x < OW; x++) {
    const sx = Math.floor(x / s);
    const o = start + (sy * w + sx) * BPP;
    const d = y * (1 + OW * 4) + 1 + x * 4;
    if (fmt === 3) {
      raw[d] = buf[o]; raw[d + 1] = buf[o + 1]; raw[d + 2] = buf[o + 2]; raw[d + 3] = 255;
    } else {
      raw[d] = buf[o]; raw[d + 1] = buf[o + 1]; raw[d + 2] = buf[o + 2]; raw[d + 3] = buf[o + 3];
    }
  }
}
const ih = Buffer.alloc(13);
ih.writeUInt32BE(OW, 0); ih.writeUInt32BE(OH, 4); ih[8] = 8; ih[9] = 6;
fs.writeFileSync(out, Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih),
  chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]));
console.log('wrote', out, OW + 'x' + OH, 'from', start);