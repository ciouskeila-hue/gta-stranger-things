// Build compact interior stage definitions from the APK floor plan grids.
// Output: web/data/stages.json
//   { roomKey: { w,d,h, floor:[[cx,cz,w,d]], walls:[[cx,cz,w,d]], props:[...], lamps:[...], spawn, points } }
import fs from 'node:fs';
const src = fs.readFileSync('C:/Users/pc/gta-web/web/levels.js', 'utf8');
const m = src.match(/export const LEVELS = (\[[\s\S]*\]);\s*$/);
if (!m) throw new Error('LEVELS not found');
const LEVELS = JSON.parse(m[1]);

const CELL = 0.48;
const WALL_H = 3.0;

// roomKey -> [location, roomIndex]
const WANT = {
  home: ['HopperIntroInside', 0],
  lab: ['HawkinsLabNight', 0],
  morgue: ['Morgue', 0],
  school: ['MiddleSchoolDungeon', 12],
  gym: ['MiddleSchoolUD', 0],
  sewer: ['Sewers', 5],
  library: ['Library', 2],
  bunker: ['LabBunker05', 3],
  lair: ['CastleByers', 0],
  wheeler: ['WheelerHouse', 1],
  arcade: ['Arcade', 0],
};

// walk/wall are base64 of raw bytes (0/1), one byte per grid cell.
function decodeGrid(s, n) {
  const buf = Buffer.from(s, 'base64');
  const a = new Uint8Array(n);
  for (let i = 0; i < n; i++) a[i] = (buf[i] | 0) & 1;
  return a;
}

const out = {};
for (const [key, [loc, idx]] of Object.entries(WANT)) {
  const L = LEVELS.find(x => x.location === loc);
  if (!L) { console.log('missing level', loc); continue; }
  const r = L.rooms[idx];
  if (!r) { console.log('missing room', loc, idx); continue; }
  const gw = r.gw, gh = r.gh, N = gw * gh;
  const walk = decodeGrid(r.walk, N), wall = decodeGrid(r.wall, N);
  const objRows = (r.obj || '').split(';').map(row => row ? row.split(',').map(Number) : []);
  const palette = r.palette || [];

  let minX = gw, maxX = -1, minY = gh, maxY = -1;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const i = y * gw + x;
    if (walk[i] || wall[i]) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX < 0) { minX = 0; minY = 0; maxX = gw - 1; maxY = gh - 1; }
  const W = (maxX - minX + 1) * CELL, D = (maxY - minY + 1) * CELL;
  const ox = -W / 2 - minX * CELL, oz = -D / 2 - minY * CELL;

  const floor = [];
  for (let y = minY; y <= maxY; y++) {
    let x = minX;
    while (x <= maxX) {
      if (!walk[y * gw + x]) { x++; continue; }
      let len = 1;
      while (x + len <= maxX && walk[y * gw + x + len]) len++;
      floor.push([+(ox + (x + len / 2) * CELL).toFixed(3), +(oz + (y + 0.5) * CELL).toFixed(3),
        +(len * CELL).toFixed(3), +CELL.toFixed(3)]);
      x += len;
    }
  }

  const open = (x, y) => x >= 0 && y >= 0 && x < gw && y < gh && walk[y * gw + x] && !wall[y * gw + x];
  const walls = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!wall[y * gw + x]) continue;
      const x0 = ox + x * CELL, x1 = x0 + CELL, z0 = oz + y * CELL, z1 = z0 + CELL;
      if (open(x, y - 1)) walls.push([+(x0 + CELL / 2).toFixed(3), +z0.toFixed(3), +CELL.toFixed(3), 0]);
      if (open(x, y + 1)) walls.push([+(x0 + CELL / 2).toFixed(3), +z1.toFixed(3), +CELL.toFixed(3), 0]);
      if (open(x - 1, y)) walls.push([+x0.toFixed(3), +(z0 + CELL / 2).toFixed(3), 0, +CELL.toFixed(3)]);
      if (open(x + 1, y)) walls.push([+x1.toFixed(3), +(z0 + CELL / 2).toFixed(3), 0, +CELL.toFixed(3)]);
    }
  }

  const props = [];
  for (let y = 0; y < gh; y++) {
    const row = objRows[y] || [];
    for (let x = 0; x < gw; x++) {
      const p = row[x] | 0;
      if (!p) continue;
      // Tall palette cells (>=40) are wall-mounted cabinets / signage.
      const h = p >= 40 ? 1.9 : p >= 30 ? 1.15 : 0.62 + (p % 5) * 0.15;
      props.push([+(ox + (x + 0.5) * CELL).toFixed(3), +(oz + (y + 0.5) * CELL).toFixed(3),
        +(CELL * 0.94).toFixed(3), +h.toFixed(2),
        (palette[p - 1] || palette[p % palette.length] || '#6b6258')]);
    }
  }

  let bx = minX, by = minY, best = -1;
  for (let y = minY + 2; y < maxY - 2; y++) for (let x = minX + 2; x < maxX - 2; x++) {
    let n = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (open(x + dx, y + dy)) n++;
    if (n > best) { best = n; bx = x; by = y; }
  }
  const spawn = [+(ox + (bx + 0.5) * CELL).toFixed(2), +(oz + (by + 0.5) * CELL).toFixed(2)];
  // Stand points spread around the room. For a dialogue stage we need the two
  // speakers roughly 1.8-3 m apart with a clear line between them, so search
  // open cells within a ring of the centre rather than the full room.
  const points = [spawn];
  for (const rr of [3, 4, 5, 6]) {
    for (let a = 0; a < 8 && points.length < 6; a++) {
      const px = bx + Math.round(Math.cos(a / 8 * Math.PI * 2 + 0.4) * rr);
      const py = by + Math.round(Math.sin(a / 8 * Math.PI * 2 + 0.4) * rr);
      if (!open(px, py)) continue;
      const p = [+(ox + (px + 0.5) * CELL).toFixed(2), +(oz + (py + 0.5) * CELL).toFixed(2)];
      if (points.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) > 1.5)) points.push(p);
    }
  }
  const lamps = [];
  for (let k = 0; k < 3; k++) {
    const px = bx + Math.round(Math.cos(k / 3 * Math.PI * 2) * 3);
    const py = by + Math.round(Math.sin(k / 3 * Math.PI * 2) * 3);
    if (!open(px, py)) continue;
    lamps.push([+(ox + (px + 0.5) * CELL).toFixed(2), WALL_H - 0.2, +(oz + (py + 0.5) * CELL).toFixed(2)]);
  }
  lamps.push([spawn[0], WALL_H - 0.2, spawn[1]]);

  out[key] = {
    src: `${loc}/Room_${String(idx).padStart(2, '0')}`,
    w: +W.toFixed(2), d: +D.toFixed(2), h: WALL_H,
    floor, walls, props, lamps, spawn, points,
    palette: palette.slice(0, 12),
  };
  console.log(key.padEnd(8), out[key].src.padEnd(34), `${W.toFixed(1)}x${D.toFixed(1)}`,
    'floor', floor.length, 'walls', walls.length, 'props', props.length,
    'pts', points.length, 'open', best);
}
fs.writeFileSync('C:/Users/pc/gta-web/web/data/stages.json', JSON.stringify(out));
console.log('bytes', fs.statSync('C:/Users/pc/gta-web/web/data/stages.json').size);