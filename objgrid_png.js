// Render a room's object grid (palette index per cell) to a PNG so the
// floorplan extraction can be eyeballed against the source sprite.
//   node objgrid_png.js <loc> <room> <out.png> [scale]
const fs = require('fs');
const zlib = require('zlib');

const [, , locName, roomIdx, outp, scaleArg] = process.argv;
const scale = +(scaleArg || 8);
const plans = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/assets/floorplans.json', 'utf8'));
const loc = plans.find(p => p.location.toLowerCase() === locName.toLowerCase());
const room = loc.rooms[+roomIdx || 0];
const gw = room.gw, gh = room.gh;

function decodeRLE(rows, gw) {
  const out = [];
  for (const row of rows) {
    const line = [];
    for (const tok of row.split(',')) {
      const n = parseInt(tok, 10);
      line.push(...new Array(Math.abs(n)).fill(n > 0 ? 1 : 0));
    }
    out.push(line.slice(0, gw));
  }
  return out;
}
const walk = decodeRLE(room.grid, gw);
const wall = decodeRLE(room.walls, gw);
const obj = room.objects.map(r => r.split(',').map(v => parseInt(v, 10)).slice(0, gw));

const pal = room.palette.map(h => {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
});

const ow = gw * scale, oh = gh * scale;
const raw = Buffer.alloc(oh * (1 + ow * 3));
for (let y = 0; y < oh; y++) {
  const gy = (y / scale) | 0;
  raw[y * (1 + ow * 3)] = 0;
  for (let x = 0; x < ow; x++) {
    const gx = (x / scale) | 0;
    let c = [0, 0, 0];
    if (obj[gy] && obj[gy][gx]) c = pal[obj[gy][gx] - 1] || [255, 0, 255];
    else if (wall[gy] && wall[gy][gx]) c = [40, 44, 60];
    else if (walk[gy] && walk[gy][gx]) c = [26, 30, 38];
    const o = y * (1 + ow * 3) + 1 + x * 3;
    raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
    // grid lines
    if (x % scale === 0 || y % scale === 0) { raw[o] = (raw[o] + 30) >> 0; }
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
console.log('wrote', outp, ow + 'x' + oh);