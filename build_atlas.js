// Cut real facade and roof tiles out of the game's own stitched art and pack
// them into one atlas for the 3D city.
//
// The overworld is drawn as a tile kit: a "RedBrickMiddle" cell is a real
// brick wall, a "BlueRoofTopRight" cell is real shingles. Using those as the
// 3D material is what makes the extruded houses look like the game rather than
// like a grey box with a decal window. Each cell is 32x32 in the stitched
// image; a window or door tile is drawn at the same scale.
//
//   node build_atlas.js <worldDir> <artPNG> <outPNG> <outJSON>
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { decodePNG } = require('./png.js');

const [, , dir, artFile, outPNG, outJSON] = process.argv;
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8'));
const catgid = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_catgid.json'), 'utf8'));
const gids = JSON.parse(fs.readFileSync(path.join(dir, 'gids.json'), 'utf8'));
const { w: AW, h: AH, rgb } = decodePNG(fs.readFileSync(artFile));
const PT = AW / meta.cols;           // 32 px per tile
const W = meta.cols;

// Find one clean example of each tile kind: a cell whose decided gid is that
// tile and whose neighbours are the same tile, so a stray tree edge is not
// cropped into the texture.
// A window or door appears once per house, so demanding matching neighbours
// finds nothing for those. Two passes: first cells mid-run in a family (a
// brick wall must not be cropped from the corner of a wall), then any cell.
function findTile(re) {
  const strict = [], loose = [];
  for (let y = 1; y < meta.rows - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const k = y * W + x;
      const g = catgid[k];
      const img = g && gids[g] ? gids[g].image : '';
      const base = img.split('/').pop();
      if (!re.test(base)) continue;
      loose.push([x, y]);
      const ok = [-1, 1].every(dx => {
        const g2 = catgid[k + dx];
        const b2 = (g2 && gids[g2] ? gids[g2].image : '').split('/').pop();
        return re.test(b2);
      });
      if (ok) strict.push([x, y]);
    }
  }
  return strict.length ? strict : loose;
}

const KINDS = [
  ['roofBlue', /BlueRoof/i],
  ['roofRed', /RedRoof/i],
  ['roofGreen', /GreenRoof/i],
  ['roofGrey', /BuildingSquareRoof|RoofInstallation/i],
  ['brickRed', /RedBrick/i],
  ['brickWhite', /WhiteBrick/i],
  ['brickBrown', /BrownBrick/i],
  ['window', /^Window(Curtains|Blinds|Open)?\.png$/i],
  ['door', /DoorWing|openDoor/i],
  ['garage', /Garage/i],
  ['sidingGrey', /CorrigatedMetal/i],
  ['clapboard', /hawkinsExterior|NancyMikeHouse/i],
];

const picks = [];
for (const [id, re] of KINDS) {
  const c = findTile(re);
  if (!c.length) { console.log('MISS', id, re); continue; }
  // prefer the example closest to the middle of the map (town screens, cleanest art)
  const mid = c.map(([x, y]) => [x, y, Math.hypot(x - W / 2, y - meta.rows / 2)])
                .sort((a, b) => a[2] - b[2])[0];
  picks.push({ id, x: mid[0], y: mid[1] });
  console.log(`${id.padEnd(11)} from tile ${mid[0]},${mid[1]}`);
}

// Window and door tiles only appear where a house is drawn, which the
// classifier may have absorbed into a neighbouring wall run — so fall back to
// searching the raw gid table for the art name, and take the cell from there.
for (const [id, re] of [['window', /^Window(Curtains|Blinds|Open)?$/i],
                        ['door', /DoorWing|openDoor/i],
                        ['garage', /Garage/i],
                        ['brickBrown', /BrownBrick/i],
                        ['sidingGrey', /CorrigatedMetal/i]]) {
  if (picks.some(p => p.id === id)) continue;
  const cands = findTile(re);
  if (!cands.length) { console.log('still MISS', id); continue; }
  const p = cands[Math.floor(cands.length / 2)];
  picks.push({ id, x: p[0], y: p[1] });
  console.log(`${id.padEnd(11)} (loose) from tile ${p[0]},${p[1]}`);
}

// ---- pack into a 4 x 3 atlas of 256 px cells (8x upscale is not needed; 32 px
// is the game's native resolution, and the 3D view magnifies it anyway)
const CELL = 64;                       // 2x the native tile, mild sharpen on copy
const COLS = 4, ROWS = Math.ceil(picks.length / COLS);
const OW = COLS * CELL, OH = ROWS * CELL;
const out = Buffer.alloc(OW * OH * 3);

for (let i = 0; i < picks.length; i++) {
  const p = picks[i];
  const cx = (i % COLS) * CELL, cy = Math.floor(i / COLS) * CELL;
  for (let dy = 0; dy < CELL; dy++) {
    for (let dx = 0; dx < CELL; dx++) {
      const sx = Math.floor(p.x * PT + (dx + 0.5) * PT / CELL);
      const sy = Math.floor(p.y * PT + (dy + 0.5) * PT / CELL);
      const so = (Math.min(AH - 1, sy) * AW + Math.min(AW - 1, sx)) * 3;
      const dof = ((cy + dy) * OW + cx + dx) * 3;
      out[dof] = rgb[so]; out[dof + 1] = rgb[so + 1]; out[dof + 2] = rgb[so + 2];
    }
  }
}

// ---- PNG write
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
const raw = Buffer.alloc(OH * (1 + OW * 3));
for (let y = 0; y < OH; y++) {
  raw[y * (1 + OW * 3)] = 0;
  out.copy(raw, y * (1 + OW * 3) + 1, y * OW * 3, (y + 1) * OW * 3);
}
const ih = Buffer.alloc(13);
ih.writeUInt32BE(OW, 0); ih.writeUInt32BE(OH, 4); ih[8] = 8; ih[9] = 2;
fs.writeFileSync(outPNG, Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih),
  chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]));

// UV rect per kind, in top-left-origin texture space
const cells = {};
picks.forEach((p, i) => {
  cells[p.id] = {
    u0: (i % COLS) / COLS, v0: Math.floor(i / COLS) / ROWS,
    u1: ((i % COLS) + 1) / COLS, v1: (Math.floor(i / COLS) + 1) / ROWS,
  };
});
fs.writeFileSync(outJSON, JSON.stringify({ image: path.basename(outPNG), cols: COLS, rows: ROWS, cells }, null, 1));
console.log('wrote', outPNG, OW + 'x' + OH, 'cells', picks.length);