import fs from 'node:fs';
const g = fs.readFileSync('C:/Users/pc/gta-web/web/game.js', 'utf8');
const d = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/assets/world/world3d.json', 'utf8'));
function findFree(sx, sz, prefer = 'z') {
  for (let r = 0; r <= 40; r += 2) {
    for (let a = 0; a < 16; a++) {
      const th = a / 16 * Math.PI * 2;
      for (const sgn of [-1, 1]) {
        const x = +(sx + Math.cos(th) * r * (prefer === 'z' ? 1 : 0.3)).toFixed(1);
        const z = +(sz + Math.sin(th) * r * (prefer === 'z' ? 0.3 : 1) + sgn * r * 0.6).toFixed(1);
        let ok = true;
        for (const b of d.buildings) {
          const bx0 = b.x - 336, bz0 = b.y - 192, bx1 = bx0 + b.w * 4, bz1 = bz0 + b.d * 4;
          if (x > bx0 - 2.5 && x < bx1 + 2.5 && z > bz0 - 2.5 && z < bz1 + 2.5 && b.h > 1.2) { ok = false; break; }
        }
        if (ok) return [x, z, r];
      }
    }
  }
  return [sx, sz, -1];
}
const candidates = [
  ['WorldMap1A', 72, 80], ['WorldMap1B', 68, 232], ['WorldMap1C', 84, 296],
  ['WorldMap2A', 260, 16], ['WorldMap2B', 252, 136], ['WorldMap2C', 176, 212], ['WorldMap2D', 236, 368],
  ['WorldMap3A', 300, 40], ['WorldMap3B', 352, 132], ['WorldMap3C', 312, 220], ['WorldMap3D', 396, 340],
  ['WorldMap4A', 544, 100], ['WorldMap4B', 600, 156], ['WorldMap4C', 512, 296],
];
const result = [];
for (const [name, mx, my] of candidates) {
  const [x, z, r] = findFree(mx - 336, my - 192);
  result.push({ name, mx, my, x, z, shift: r });
  console.log(name.padEnd(10), 'start', (mx - 336).toFixed(1), (my - 192).toFixed(1), '->', x, z, 'shift', r);
}
fs.writeFileSync('C:/Users/pc/gta-web/web/tools/stage_points.json', JSON.stringify(result, null, 1));