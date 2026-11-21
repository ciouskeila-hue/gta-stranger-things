// Crop a rectangle out of a PNG and write it scaled up, for visual inspection.
//   node crop.js <in.png> <x> <y> <w> <h> <scale> <out.png>
const fs = require('fs');
const zlib = require('zlib');
const { decodePNG } = require('./png.js');

const [, , f, X, Y, Wd, Ht, S, out] = process.argv;
const x0 = +X, y0 = +Y, w = +Wd, h = +Ht, s = +S;
const { w: AW, h: AH, rgb } = decodePNG(fs.readFileSync(f));

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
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
const raw = Buffer.alloc(OH * (1 + OW * 3));
for (let y = 0; y < OH; y++) {
  raw[y * (1 + OW * 3)] = 0;
  const sy = y0 + Math.floor(y / s);
  for (let x = 0; x < OW; x++) {
    const sx = x0 + Math.floor(x / s);
    const o = (sy * AW + sx) * 3;
    const d = y * (1 + OW * 3) + 1 + x * 3;
    raw[d] = rgb[o]; raw[d + 1] = rgb[o + 1]; raw[d + 2] = rgb[o + 2];
  }
}
const ih = Buffer.alloc(13);
ih.writeUInt32BE(OW, 0); ih.writeUInt32BE(OH, 4); ih[8] = 8; ih[9] = 2;
fs.writeFileSync(out, Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih),
  chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]));
console.log('wrote', out, OW + 'x' + OH);