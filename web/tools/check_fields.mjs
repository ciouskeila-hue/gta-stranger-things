import fs from 'fs';
const w = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/assets/world/world3d.json', 'utf8'));
const d = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/data/story.zh.json', 'utf8'));
const PAD = 0.42;
function blocked(x, z) {
  for (const b of w.buildings) {
    const bx0 = b.x - 336, bz0 = b.y - 192, bx1 = bx0 + b.w * 4, bz1 = bz0 + b.d * 4;
    if (x > bx0 - PAD && x < bx1 + PAD && z > bz0 - PAD && z < bz1 + PAD && b.h > 1.2) return true;
  }
  return false;
}
function onWater(x, z) {
  for (const wi of w.water) {
    const c = wi.c || 4;
    if (x > wi.x - 336 && x < wi.x - 336 + c && z > wi.y - 192 && z < wi.y - 192 + c) return true;
  }
  return false;
}
// nearest walkable point around the field centre; report its distance
function nearestFree(cx, cz, maxR = 12) {
  if (!blocked(cx, cz) && !onWater(cx, cz)) return [cx, cz, 0];
  let best = null, bd = 1e9;
  for (let r = 0.5; r <= maxR; r += 0.5) {
    for (let a = 0; a < 48; a++) {
      const th = a / 48 * Math.PI * 2;
      const x = +(cx + Math.cos(th) * r).toFixed(1);
      const z = +(cz + Math.sin(th) * r).toFixed(1);
      if (!blocked(x, z) && !onWater(x, z)) {
        const dd = Math.hypot(x - cx, z - cz);
        if (dd < bd) { bd = dd; best = [x, z]; }
      }
    }
  }
  return best ? [best[0], best[1], +bd.toFixed(1)] : null;
}
let bad = 0;
for (const ch of d.chapters) {
  for (const sc of ch.scenes) {
    const f = sc.field;
    if (!f) { console.log(sc.id, 'NO FIELD'); continue; }
    const res = nearestFree(f.x, f.z);
    if (!res) { console.log(sc.id, `field ${f.x},${f.z} UNREACHABLE`); bad++; continue; }
    const ok = res[2] <= (f.radius || 7.5) - 1.2;
    if (!ok) bad++;
    console.log(sc.id.padEnd(14), `field ${f.x},${f.z} r${f.radius} inside=${blocked(f.x, f.z)} nearest free ${res[0]},${res[1]} d=${res[2]}`, ok ? 'OK' : '<<< NEEDS MOVE');
  }
}
console.log('needs attention:', bad);