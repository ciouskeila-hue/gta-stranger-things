// Convert the extracted top-down room sprites into structured floor plans.
//
// Each sprite is a 2D orthographic room map. Turning it into geometry needs
// three separations, and these sprites encode each one differently:
//
//   void  vs  building   flood from the sprite border on its dominant colour
//   trim  vs  room       the painted edge band, found by dominant boundary colour
//   floor vs  furniture  per-colour patch statistics (a checker consists of
//                        dozens of small patches; a prop is one big patch)
//
// Getting the last one right is the difference between a room that reads as a
// room and a room full of free-standing boxes. An earlier version compared each
// pixel against the room's *average* floor tone, which fails on any room whose
// two wings have different checker palettes: one wing's floor fell outside the
// tolerance and the entire floor became "furniture".
//
//   node floorplan.js build <assetsDir> <out.json>
//   node floorplan.js show <assetsDir> <file.png>
const fs = require('fs');
const path = require('path');
const { decodePNG } = require('./png.js');

const keyOf = (rgb, p) => (rgb[p * 3] << 16) | (rgb[p * 3 + 1] << 8) | rgb[p * 3 + 2];

function dominantBorder(rgb, w, h) {
  const m = new Map();
  const bump = (x, y) => {
    const k = keyOf(rgb, y * w + x);
    m.set(k, (m.get(k) || 0) + 1);
  };
  for (let x = 0; x < w; x++) { bump(x, 0); bump(x, h - 1); }
  for (let y = 0; y < h; y++) { bump(0, y); bump(w - 1, y); }
  let best = 0, n = -1;
  for (const [k, c] of m) if (c > n) { n = c; best = k; }
  return best;
}

/** BFS from the border; anything reached is "outside" (the void between rooms). */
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

/**
 * The painted trim band every room sprite draws just inside the void. It is a
 * saturated orange/brown, so a luminance test misses it entirely; it is found
 * instead by taking the colour that dominates the silhouette boundary and
 * flooding through it. Trim is structural and never furniture.
 */
function trimMask(rgb, w, h, voidSeen) {
  const m = new Uint8Array(w * h);
  const ring = new Map();
  const boundary = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (voidSeen[p]) continue;
      const edge = (x > 0 && voidSeen[p - 1]) || (x < w - 1 && voidSeen[p + 1]) ||
                   (y > 0 && voidSeen[p - w]) || (y < h - 1 && voidSeen[p + w]);
      if (!edge) continue;
      boundary.push(p);
      const k = keyOf(rgb, p);
      ring.set(k, (ring.get(k) || 0) + 1);
    }
  }
  if (!ring.size) return m;

  // The band is drawn with a lit top edge and a shadowed side, so it is
  // usually two colours. Take every boundary colour that carries a meaningful
  // share of the outline; a stray one-pixel accent must not count.
  const sorted = [...ring.entries()].sort((a, b) => b[1] - a[1]);
  const topN = sorted[0][1];
  const trimKeys = new Set(sorted.filter(([, n]) => n >= topN * 0.15).map(([k]) => k));
  const isTrim = p => trimKeys.has(keyOf(rgb, p));

  const q = boundary.filter(isTrim);
  for (const p of q) m[p] = 1;
  for (let i = 0; i < q.length; i++) {
    const p = q[i], x = p % w, y = (p / w) | 0;
    const push = d => {
      if (voidSeen[d] || m[d] || !isTrim(d)) return;
      m[d] = 1; q.push(d);
    };
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  return m;
}

/**
 * Floor tones, by colour statistics.
 *
 * A room's floor is a checkerboard: several tones, each appearing in dozens of
 * separate small patches scattered across the plan. Furniture is the opposite —
 * a colour appears in one or two large solid patches. So for every colour
 * inside the silhouette we count its connected patches, and a colour that forms
 * many is floor. Nothing about the room's average tone is involved, which is
 * what makes it work on multi-palette rooms.
 */
function floorColourSet(rgb, w, h, sil) {
  const N = w * h;
  const stats = new Map();
  for (let p = 0; p < N; p++) {
    if (!sil[p]) continue;
    const k = keyOf(rgb, p);
    stats.set(k, (stats.get(k) || 0) + 1);
  }
  const done = new Uint8Array(N);
  const comps = new Map();
  const biggest = new Map();
  for (let p = 0; p < N; p++) {
    if (!sil[p] || done[p]) continue;
    const k = keyOf(rgb, p);
    const stack = [p]; done[p] = 1;
    let n = 0;
    while (stack.length) {
      const c = stack.pop(); n++;
      const x = c % w, y = (c / w) | 0;
      const nb = [];
      if (x > 0) nb.push(c - 1);
      if (x < w - 1) nb.push(c + 1);
      if (y > 0) nb.push(c - w);
      if (y < h - 1) nb.push(c + w);
      for (const d of nb) {
        if (!done[d] && sil[d] && keyOf(rgb, d) === k) { done[d] = 1; stack.push(d); }
      }
    }
    if (n >= 2) {
      comps.set(k, (comps.get(k) || 0) + 1);
      if (n > (biggest.get(k) || 0)) biggest.set(k, n);
    }
  }
  // Two independent ways a colour can be floor:
  //   * it forms many separate patches (comps >= 40) — a checker
  //   * it covers a lot of ground but never in a big patch — a fine pattern
  //     (a fragment of a carpet, a grout shade). The pixel-count floor matters:
  //     without it a small yellow campaign poster with a jagged silhouette
  //     would satisfy "no big patch" and get erased from a room's furniture.
  const TILE_PX = 64;
  const set = new Set();
  for (const [k, n] of stats) {
    if (n < 8) continue;
    const c = comps.get(k) || 0;
    if (c >= 40 || (n >= 200 && (biggest.get(k) || 0) <= TILE_PX)) set.add(k);
  }
  return set;
}

// Luminance test used to find drawn outlines and dark structure.
function isDark(r, g, b) {
  if (r < 18 && g < 18 && b < 18) return true;   // unwalkable void
  return 0.299 * r + 0.587 * g + 0.114 * b < 66;
}

/**
 * Walls: dark pixels that are structurally connected to the outside of the
 * building. These sprites outline *everything* in near-black — arcade cabinets
 * included — so a plain luminance threshold turns furniture into wall.
 *
 * The fix is reachability: flood the dark set inward from pixels that touch the
 * trim. Whatever the flood reaches is real structure; a dark blob fully
 * enclosed by floor is a prop outline and goes back to the furniture pass.
 */
function wallMask(rgb, w, h, voidSeen, trimSeen) {
  const N = w * h;
  const m = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (voidSeen[p] || trimSeen[p]) continue;
    if (isDark(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2])) m[p] = 1;
  }

  const q = [];
  const reached = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (!m[p]) continue;
    const x = p % w, y = (p / w) | 0;
    if ((x > 0 && (trimSeen[p - 1] || voidSeen[p - 1])) ||
        (x < w - 1 && (trimSeen[p + 1] || voidSeen[p + 1])) ||
        (y > 0 && (trimSeen[p - w] || voidSeen[p - w])) ||
        (y < h - 1 && (trimSeen[p + w] || voidSeen[p + w]))) {
      reached[p] = 1; q.push(p);
    }
  }
  for (let i = 0; i < q.length; i++) {
    const p = q[i], x = p % w, y = (p / w) | 0;
    const push = d => { if (m[d] && !reached[d]) { reached[d] = 1; q.push(d); } };
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  for (let p = 0; p < N; p++) if (m[p] && !reached[p]) m[p] = 0;
  return m;
}

// Walkable = inside the silhouette and not a wall pixel. Furniture is walkable
// here on purpose: the room has to stay one connected region for navigation,
// and furniture footprints ride on top as their own layer.
function walkableMask(w, h, voidSeen, wallSeen) {
  const walk = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (voidSeen[p] || wallSeen[p]) continue;
    walk[p] = 1;
  }
  return walk;
}

// Label 4-connected walkable regions; keep the ones big enough to be rooms.
function labelRooms(walk, w, h) {
  const label = new Int32Array(w * h).fill(-1);
  const rooms = [];
  for (let p = 0; p < w * h; p++) {
    if (!walk[p] || label[p] !== -1) continue;
    const id = rooms.length;
    const q = [p]; label[p] = id;
    let minX = w, maxX = -1, minY = h, maxY = -1, area = 0;
    for (let i = 0; i < q.length; i++) {
      const c = q[i], x = c % w, y = (c / w) | 0;
      area++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x > 0 && walk[c - 1] && label[c - 1] === -1) { label[c - 1] = id; q.push(c - 1); }
      if (x < w - 1 && walk[c + 1] && label[c + 1] === -1) { label[c + 1] = id; q.push(c + 1); }
      if (y > 0 && walk[c - w] && label[c - w] === -1) { label[c - w] = id; q.push(c - w); }
      if (y < h - 1 && walk[c + w] && label[c + w] === -1) { label[c + w] = id; q.push(c + w); }
    }
    rooms.push({ id, area, minX, maxX, minY, maxY, pixels: q });
  }
  return { label, rooms };
}

// Reduce a full-resolution mask to a compact grid the 3D builder can extrude.
function downsample(mask, w, h, cell) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  const grid = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let on = 0, tot = 0;
      for (let y = gy * cell; y < Math.min((gy + 1) * cell, h); y++) {
        for (let x = gx * cell; x < Math.min((gx + 1) * cell, w); x++) {
          tot++; if (mask[y * w + x]) on++;
        }
      }
      grid[gy * gw + gx] = tot && on / tot >= 0.5 ? 1 : 0;
    }
  }
  return { grid, gw, gh };
}

function parseSprite(file) {
  const { w, h, rgb } = decodePNG(fs.readFileSync(file));
  const N = w * h;
  const outsideKey = dominantBorder(rgb, w, h);
  const voidSeen = outsideMask(rgb, w, h, outsideKey);
  const trimSeen = trimMask(rgb, w, h, voidSeen);

  // silhouette = everything inside the trim
  const sil = new Uint8Array(N);
  for (let p = 0; p < N; p++) sil[p] = voidSeen[p] ? 0 : 1;

  const floorSet = floorColourSet(rgb, w, h, sil);
  const floor = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (sil[p] && !trimSeen[p] && floorSet.has(keyOf(rgb, p))) floor[p] = 1;
  }

  // The trim band IS the building's outer wall — it is drawn where a wall
  // would be seen from outside. It has to go into the wall grid, or the 3D
  // room has no enclosing wall at all on any edge that the sprite paints with
  // trim rather than a dark line.
  const walls = wallMask(rgb, w, h, voidSeen, trimSeen);
  for (let p = 0; p < N; p++) if (trimSeen[p]) walls[p] = 1;
  const walk = walkableMask(w, h, voidSeen, walls);
  const { rooms } = labelRooms(walk, w, h);

  const MIN_ROOM = 24;   // px², roughly a 5x5 tile closet
  const kept = rooms.filter(r => r.area >= MIN_ROOM)
    .sort((a, b) => b.area - a.area);

  // Average *floor* colour inside the largest room drives the 3D material
  // tone. Measured over floor pixels only — including the props was pulling
  // every room's floor toward a muddy average of its furniture.
  let fr = 0, fg = 0, fb = 0, fn = 0;
  if (kept.length) {
    for (const p of kept[0].pixels) {
      if (!floor[p]) continue;
      fr += rgb[p * 3]; fg += rgb[p * 3 + 1]; fb += rgb[p * 3 + 2]; fn++;
    }
  }
  const floorColor = fn
    ? '#' + [fr / fn, fg / fn, fb / fn].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
    : '#6b5a44';

  // The individual floor tones, by area, for the 3D material. A single average
  // tone turns every checker into a flat pink mush; the sprite's floor is
  // several distinct tones and the render needs the same ones to read as the
  // same floor.
  const toneMap = new Map();
  for (let p = 0; p < N; p++) {
    if (!floor[p]) continue;
    const k = keyOf(rgb, p);
    toneMap.set(k, (toneMap.get(k) || 0) + 1);
  }
  const toneTotal = [...toneMap.values()].reduce((a, b) => a + b, 0) || 1;
  const floorColours = [...toneMap.entries()]
    .sort((a, b) => b[1] - a[1]).slice(0, 4)
    .map(([k, n]) => ({
      hex: '#' + k.toString(16).padStart(6, '0'),
      pct: +(100 * n / toneTotal).toFixed(1),
    }));

  // The trim band is the sprite's stand-in for the wall surface, so its colour
  // is the best available guess at what the walls are painted. Several rooms
  // paint it a warm tan, others a dark plank brown; keeping it makes the 3D
  // room read as the same room instead of a generic white box.
  const trimTone = new Map();
  for (let p = 0; p < N; p++) {
    if (!trimSeen[p]) continue;
    const k = keyOf(rgb, p);
    trimTone.set(k, (trimTone.get(k) || 0) + 1);
  }
  let wallColor = null;
  if (trimTone.size) {
    const [k] = [...trimTone.entries()].sort((a, b) => b[1] - a[1])[0];
    wallColor = '#' + k.toString(16).padStart(6, '0');
  }

  const CELL = 2;
  const ds = downsample(walk, w, h, CELL);
  const dsWall = downsample(walls, w, h, CELL);

  // ---- furniture: inside the room, not floor, not wall, not trim ----
  const objMask = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (voidSeen[p] || trimSeen[p] || walls[p] || floor[p]) continue;
    objMask[p] = 1;
  }

  // quantise prop colours so a room with 20 chairs does not need 20 entries
  const qk = c => (c[0] >> 4 << 8) | (c[1] >> 4 << 4) | (c[2] >> 4);
  const palMap = new Map();
  const palette = [];
  const objIdx = new Int16Array(N);
  for (let p = 0; p < N; p++) {
    if (!objMask[p]) { objIdx[p] = 0; continue; }
    const c = [rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]];
    const k = qk(c);
    if (!palMap.has(k)) {
      palMap.set(k, palette.length + 1);
      palette.push('#' + c.map(v => v.toString(16).padStart(2, '0')).join(''));
    }
    objIdx[p] = palMap.get(k);
  }

  const objCell = new Int16Array(ds.gw * ds.gh);
  for (let gy = 0; gy < ds.gh; gy++) {
    for (let gx = 0; gx < ds.gw; gx++) {
      const counts = new Map();
      for (let y = gy * CELL; y < Math.min((gy + 1) * CELL, h); y++) {
        for (let x = gx * CELL; x < Math.min((gx + 1) * CELL, w); x++) {
          const v = objIdx[y * w + x];
          if (v) counts.set(v, (counts.get(v) || 0) + 1);
        }
      }
      let bi = 0, bn = 1;   // require >= 2 of the 4 sub-pixels
      for (const [k, n] of counts) if (n > bn) { bn = n; bi = k; }
      objCell[gy * ds.gw + gx] = bi;
    }
  }

  const objRows = [];
  for (let gy = 0; gy < ds.gh; gy++) {
    const row = [];
    for (let gx = 0; gx < ds.gw; gx++) row.push(objCell[gy * ds.gw + gx]);
    objRows.push(row.join(','));
  }
  // Run-length encode each row as signed counts: positive = floor,
  // negative = not floor. A compact, exact description of the plan.
  const rle = mask => {
    const rows = [];
    for (let gy = 0; gy < ds.gh; gy++) {
      const runs = [];
      let run = mask.grid[gy * ds.gw], len = 0;
      for (let gx = 0; gx < ds.gw; gx++) {
        const v = mask.grid[gy * ds.gw + gx];
        if (v === run) len++;
        else { runs.push(run ? len : -len); run = v; len = 1; }
      }
      runs.push(run ? len : -len);
      rows.push(runs.join(','));
    }
    return rows;
  };
  const rows = rle(ds);
  const wallRows = rle(dsWall);

  return {
    w, h, cell: CELL, gw: ds.gw, gh: ds.gh,
    walkablePct: +(100 * walk.reduce((a, b) => a + b, 0) / N).toFixed(1),
    wallPct: +(100 * walls.reduce((a, b) => a + b, 0) / N).toFixed(1),
    roomCount: kept.length,
    biggestRoomPct: kept.length
      ? +(100 * kept[0].area / N).toFixed(1) : 0,
    floorColor,
    floorColours,
    wallColor,
    rooms: kept.slice(0, 12).map(r => ({
      x: r.minX, y: r.minY, w: r.maxX - r.minX + 1, h: r.maxY - r.minY + 1,
      area: r.area,
    })),
    grid: rows,
    walls: wallRows,
    palette,
    objects: objRows,
  };
}

if (require.main === module) {
  const [, , cmd, dir, arg] = process.argv;
  if (cmd === 'show') {
    const p = path.isAbsolute(arg) ? arg : path.join(dir, arg);
    console.log(JSON.stringify(parseSprite(p), null, 2));
  } else if (cmd === 'build') {
    const out = arg || path.join(path.dirname(dir), 'floorplans.json');
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    const result = [];
    let done = 0;
    for (const loc of manifest) {
      const rooms = [];
      for (const r of loc.rooms) {
        const abs = path.join(dir, path.basename(r.file));
        // r.file is like "assets/buildings/Arcade/Room_00.png"
        const real = path.join(path.dirname(dir), '..', r.file);
        const target = fs.existsSync(real) ? real : abs;
        try {
          rooms.push({ name: r.name, ...parseSprite(target) });
        } catch (e) {
          rooms.push({ name: r.name, error: e.message });
        }
        if (++done % 40 === 0) process.stderr.write(`  ${done}...\n`);
      }
      result.push({ location: loc.location, rooms });
    }
    fs.writeFileSync(out, JSON.stringify(result));
    console.log(`wrote ${out} — ${result.length} locations, ` +
      result.reduce((a, l) => a + l.rooms.length, 0) + ' rooms');
  } else {
    console.error('usage: node floorplan.js build <assetsDir> <out.json> | show <assetsDir> <file>');
  }
}
module.exports = { parseSprite };
