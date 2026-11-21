// Find how the WorldMap* tile sprites fit together.
//
// The game's world map is delivered as separate rectangular tiles with no
// placement metadata. Two tiles that are neighbours share a run of identical
// pixels along the edge they touch (terrain is continuous across the cut), so
// the offset is recoverable: slide every tile against every other and score the
// overlapping strip. A good score needs both a strong match and a long strip,
// otherwise noise (flat forest green) wins on two-pixel overlaps.
//
//   node stitch.js [--out stitched.json]
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { decodePNG } = require('./png.js');

const DIR = path.join(__dirname, 'web/assets/buildings');
const names = fs.readdirSync(DIR).filter(n => /^WorldMap\d[A-D]$/.test(n)).sort();

const tiles = [];
for (const n of names) {
  // Room_00 is the largest piece of each named tile; the extra Room_0N files
  // of some names are separate sub-areas, handled the same way.
  for (const f of fs.readdirSync(path.join(DIR, n)).sort()) {
    if (!f.endsWith('.png')) continue;
    const im = decodePNG(fs.readFileSync(path.join(DIR, n, f)));
    if (im.w < 64 || im.h < 64) continue;   // icons / legends, not map
    tiles.push({ id: n + '/' + f.replace('.png', ''), w: im.w, h: im.h, rgb: im.rgb });
  }
}

const px = (t, x, y) => {
  const i = (y * t.w + x) * 3;
  return (t.rgb[i] << 16) | (t.rgb[i + 1] << 8) | t.rgb[i + 2];
};

// score placing b at (ox,oy) relative to a; ox in [-b.w+MIN, a.w-MIN]
function score(a, b, ox, oy, minStrip) {
  const x0 = Math.max(0, ox), x1 = Math.min(a.w, ox + b.w);
  const y0 = Math.max(0, oy), y1 = Math.min(a.h, oy + b.h);
  if (x1 - x0 < minStrip || y1 - y0 < minStrip) return -1;
  let eq = 0, tot = 0;
  // subsample: every 2nd pixel in the overlap is plenty at this scale
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      tot++;
      if (px(a, x, y) === px(b, x - ox, y - oy)) eq++;
    }
  }
  return eq / tot;
}

const MIN = 24;          // don't accept overlaps shorter than 24 px
const PLACE = [];        // {id, x, y}
const placed = new Map();

// anchor the biggest tile at the origin, then greedily attach the tile with the
// best-fitting edge to anything already placed
const first = tiles.slice().sort((p, q) => q.w * q.h - p.w * p.h)[0];
placed.set(first.id, { x: 0, y: 0, t: first });
const queue = tiles.filter(t => t.id !== first.id);

while (queue.length) {
  let best = null;
  for (const b of queue) {
    for (const [, a] of placed) {
      // candidate offsets around every corner-touching placement
      for (let ox = -b.w + MIN; ox <= a.t.w - MIN; ox += 4) {
        for (const oy of [-b.h + MIN, a.t.h - MIN]) {
          const s = score(a.t, b, ox - a.x, oy - a.y, MIN);
          if (s > 0 && (!best || s > best.s)) best = { s, b, x: a.x + ox, y: a.y + oy };
        }
      }
      for (let oy = -b.h + MIN; oy <= a.t.h - MIN; oy += 4) {
        for (const ox of [-b.w + MIN, a.t.w - MIN]) {
          const s = score(a.t, b, ox - a.x, oy - a.y, MIN);
          if (s > 0 && (!best || s > best.s)) best = { s, b, x: a.x + ox, y: a.y + oy };
        }
      }
    }
  }
  if (!best || best.s < 0.55) {
    // nothing fits: park the rest in a row so they are at least visible
    let x = 0;
    for (const b of queue) { placed.set(b.id, { x, y: 4000, t: b }); x += b.w + 16; }
    queue.length = 0;
    break;
  }
  placed.set(best.b.id, { x: best.x, y: best.y, t: best.b });
  console.log(`  fit ${best.b.id} at (${best.x},${best.y}) score ${best.s.toFixed(3)}`);
  queue.splice(queue.indexOf(best.b), 1);
}

let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (const [, p] of placed) {
  minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
  maxX = Math.max(maxX, p.x + p.t.w); maxY = Math.max(maxY, p.y + p.t.h);
}
const W = maxX - minX, H = maxY - minY;
console.log(`world ${W}x${H} from ${placed.size} tiles`);

const buf = Buffer.alloc(W * H * 3, 0);
for (const [, p] of placed) {
  const ox = p.x - minX, oy = p.y - minY;
  for (let y = 0; y < p.t.h; y++) {
    p.t.rgb.copy(buf, ((oy + y) * W + ox) * 3, y * p.t.w * 3, (y + 1) * p.t.w * 3);
  }
}

function crc32(b) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < b.length; n++) {
    c = (crc ^ b[n]) & 0xff;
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
ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) { raw[y * (1 + W * 3)] = 0; buf.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3); }
fs.writeFileSync(path.join(__dirname, 'world_stitched.png'), Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih),
  chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]));

const out = [...placed].map(([id, p]) => ({ id, x: p.x - minX, y: p.y - minY, w: p.t.w, h: p.t.h }));
fs.writeFileSync(path.join(__dirname, 'world_stitched.json'),
  JSON.stringify({ W, H, tiles: out }, null, 1));
console.log('wrote world_stitched.png / world_stitched.json');
