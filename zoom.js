// Zoom a PNG region (nearest-neighbour) so the source art can be inspected.
//   node zoom.js <in.png> <out.png> <x> <y> <w> <h> <scale>
const fs = require('fs');
const { decodePNG } = require('./png.js');

const [, , inp, outp, xs, ys, ws, hs, ss] = process.argv;
const x0 = +xs, y0 = +ys, w = +ws, h = +hs, s = +(ss || 4);
const { w: W, h: H, rgb } = decodePNG(fs.readFileSync(inp));
const ow = w * s, oh = h * s;

// minimal PNG writer (RGB, filter 0)
const zlib = require('zlib');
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
ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const raw = Buffer.alloc(oh * (1 + ow * 3));
for (let y = 0; y < oh; y++) {
  const sy = y0 + Math.floor(y / s);
  const o = y * (1 + ow * 3);
  raw[o] = 0;
  for (let x = 0; x < ow; x++) {
    const sx = x0 + Math.floor(x / s);
    const si = (Math.min(H - 1, sy) * W + Math.min(W - 1, sx)) * 3;
    raw[o + 1 + x * 3] = rgb[si];
    raw[o + 2 + x * 3] = rgb[si + 1];
    raw[o + 3 + x * 3] = rgb[si + 2];
  }
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);
fs.writeFileSync(outp, png);
console.log(`wrote ${outp} ${ow}x${oh}`);