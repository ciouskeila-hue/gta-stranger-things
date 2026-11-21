// Classify a world-map tile into road / building / vegetation / water, and
// write a false-colour PNG so the rules can be checked against the original.
//
//   node citymap.js probe <tile.png>
//
// These tiles are the game's own city map: they are drawn as a lit top-down
// view, so the classes are separable by colour family. Buildings are the hard
// case — a roof is the same light grey as a pavement — so roofs are also
// detected structurally: a flat block of light colour that is *enclosed by a
// dark outline* is a roof, an open run of light colour is pavement.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { decodePNG } = require('./png.js');

function lum(r, g, b) { return 0.299 * r + 0.587 * g + 0.114 * b; }

const CLASS = { void: 0, veg: 1, water: 2, road: 3, pave: 4, roof: 5, other: 6 };
const DEBUG_RGB = {
  0: [10, 10, 14], 1: [30, 130, 60], 2: [40, 90, 200],
  3: [235, 60, 60], 4: [240, 220, 90], 5: [255, 255, 255], 6: [150, 90, 200],
};

function classify(rgb, w, h) {
  const N = w * h;
  const cls = new Uint8Array(N);
  const sat = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);
  for (let p = 0; p < N; p++) {
    const r = rgb[p * 3], g = rgb[p * 3 + 1], b = rgb[p * 3 + 2];
    const L = lum(r, g, b), S = sat(r, g, b);
    if (L < 26) { cls[p] = CLASS.void; continue; }
    if (g > r * 1.06 && g > b * 1.06 && g > 38) { cls[p] = CLASS.veg; continue; }
    if (b > r * 1.25 && b > g * 1.10 && b > 55) { cls[p] = CLASS.water; continue; }
    if (S < 26 && L >= 70 && L <= 118) { cls[p] = CLASS.road; continue; }
    if (S < 30 && L > 118) { cls[p] = CLASS.pave; continue; }
    cls[p] = CLASS.other;
  }

  // roofs: light/grey cells enclosed by the dark outline. Flood every non-dark
  // cell from the tile border; anything the border flood cannot reach is
  // enclosed, and if it is light-coloured it is a roof rather than pavement.
  const reach = new Uint8Array(N);
  const q = [];
  const push = p => {
    if (reach[p]) return;
    if (cls[p] === CLASS.void) return;
    reach[p] = 1; q.push(p);
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  for (let i = 0; i < q.length; i++) {
    const p = q[i], x = p % w, y = (p / w) | 0;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  for (let p = 0; p < N; p++) {
    if (reach[p]) continue;
    if (cls[p] === CLASS.pave) cls[p] = CLASS.roof;
  }
  return cls;
}

function writePNG(file, w, h, rgb) {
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
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    rgb.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih),
    chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

if (require.main === module) {
  const [, , cmd, file, outp] = process.argv;
  if (cmd !== 'probe') { console.error('usage: node citymap.js probe <tile.png> [out.png]'); process.exit(1); }
  const { w, h, rgb } = decodePNG(fs.readFileSync(file));
  const cls = classify(rgb, w, h);
  const counts = new Array(7).fill(0);
  for (let p = 0; p < w * h; p++) counts[cls[p]]++;
  const names = ['void', 'veg', 'water', 'road', 'pave', 'roof', 'other'];
  names.forEach((n, i) => console.log(n.padEnd(6), counts[i], (100 * counts[i] / (w * h)).toFixed(1) + '%'));
  const out = Buffer.alloc(w * h * 3);
  for (let p = 0; p < w * h; p++) {
    const c = DEBUG_RGB[cls[p]];
    out[p * 3] = c[0]; out[p * 3 + 1] = c[1]; out[p * 3 + 2] = c[2];
  }
  fs.writeFileSync(outp || path.join(__dirname, 'classmap.png'), writePNG(outp || 'classmap.png', w, h, out));
  console.log('wrote', outp || 'classmap.png');
}

module.exports = { classify, writePNG, CLASS, lum };
