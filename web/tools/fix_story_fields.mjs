import fs from 'node:fs';
const p = 'C:/Users/pc/gta-web/web/data/story.zh.json';
const d = JSON.parse(fs.readFileSync(p, 'utf8'));
const world = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/assets/world/world3d.json', 'utf8'));

// Trigger points must be reachable on foot. Buildings block the player, so the
// safest anchor is the nearest road cell — which the map data already marks.
function walkable(sx, sz) {
  for (const b of world.buildings) {
    const bx0 = b.x - 336, bz0 = b.y - 192, bx1 = bx0 + b.w * 4, bz1 = bz0 + b.d * 4;
    if (sx > bx0 - 0.6 && sx < bx1 + 0.6 && sz > bz0 - 0.6 && sz < bz1 + 0.6 && b.h > 1.2) return false;
  }
  return true;
}
function free(sx, sz) {
  // 1. the point itself is clear and off the water
  if (walkable(sx, sz)) {
    let onWater = false;
    for (const w of world.water) {
      const c = w.c || 4;
      if (sx > w.x - 336 && sx < w.x - 336 + c && sz > w.y - 192 && sz < w.y - 192 + c) { onWater = true; break; }
    }
    if (!onWater) return [sx, sz, 0];
  }
  // 2. nearest road cell (roads are 4 m cells in map coords)
  let best = null, bestD = 1e9;
  for (const r of world.roads) {
    const x = r.x - 336 + 2, z = r.y - 192 + 2;
    const d = (x - sx) ** 2 + (z - sz) ** 2;
    if (d < bestD && walkable(x, z)) { bestD = d; best = [x, z]; }
  }
  if (best) return [+best[0].toFixed(1), +best[1].toFixed(1), +Math.sqrt(bestD).toFixed(1)];
  // 3. spiral fallback
  for (let r = 1; r <= 40; r += 1) {
    for (let a = 0; a < 32; a++) {
      const th = a / 32 * Math.PI * 2;
      const x = +(sx + Math.cos(th) * r).toFixed(1), z = +(sz + Math.sin(th) * r).toFixed(1);
      if (walkable(x, z)) return [x, z, r];
    }
  }
  return [sx, sz, -1];
}

// landmark scene coords (mx-336, my-192)
const LM = {
  home: [-252, 104], powell: [52, 140], lab: [252, -128], steve: [268, -28],
  mirkwood: [-220, -60], morgue: [96, -24], school: [-160, 20], gym: [-150, 34],
  sewer: [-80, -180], quarry: [28, 167], library: [16, -64], marissa: [16, -156],
  bunker: [208, -92],
};
const FIELD = {
  c1_call: LM.home, c1_powell: LM.powell, c1_lab: LM.lab, c1_lab_in: LM.lab,
  c2_steve: LM.steve, c2_gate: LM.mirkwood, c2_morgue: LM.morgue, c2_ud: LM.mirkwood,
  c3_school: LM.school, c3_basement: LM.school, c3_mike: LM.gym,
  c4_sewer: LM.sewer, c4_quarry: LM.quarry, c4_blast: LM.sewer, c4_sewer_in: LM.sewer,
  c5_library: LM.library, c5_marissa: LM.marissa, c5_library_in: LM.library,
  c6_bunker: LM.bunker, c6_boss: LM.mirkwood, c6_end: LM.mirkwood,
};
const CHAIN = new Set(['c1_lab_in', 'c3_basement', 'c3_mike', 'c4_sewer_in', 'c6_boss', 'c6_end']);
// c1_powell is triggered automatically by the opening scene; no walking needed.
const AUTO = new Set(['c1_call']);

const outPts = {};
for (const c of d.chapters) {
  for (const sc of c.scenes) {
    const [sx, sz] = FIELD[sc.id];
    const [x, z, r] = free(sx, sz);
    outPts[sc.id] = [x, z, r];
    sc.field = { x, z, radius: sc.id === 'c1_lab' ? 6.5 : 7.5 };
    if (AUTO.has(sc.id)) sc.auto = true;
    if (CHAIN.has(sc.id)) sc.chain = true;
    delete sc.stage.x; delete sc.stage.z; delete sc.stage.h;
  }
}
// typo + missing face reference
for (const c of d.chapters) for (const sc of c.scenes) {
  for (const m of sc.cast) {
    if (m.face === 'hoppper') m.face = 'hopper';
    if (!m.face) m.face = sc.cast.find(o => o.id !== m.id)?.id || null;
  }
}
// enemies for fight gates: next-scene field, offsets in metres
const FIGHTS = {
  c2_steve: ['c2_gate', [{ x: 0, z: 3.4, hp: 80 }, { x: -4.2, z: 6.2, hp: 80 }]],
  c3_school: ['c3_basement', [{ x: 3, z: 2, hp: 90 }, { x: -3.5, z: 4.5, hp: 90 }, { x: 5, z: -2, hp: 110 }]],
  c4_sewer: ['c4_quarry', [{ x: -3, z: 3, hp: 90 }, { x: 4, z: -3, hp: 90 }]],
  c6_bunker: ['c6_boss', [{ x: 0, z: 4, hp: 320, scale: 1.85, boss: true }, { x: -5, z: 7, hp: 100 }, { x: 5, z: 6, hp: 100 }, { x: 0, z: -6, hp: 100 }]],
};
for (const c of d.chapters) for (const sc of c.scenes) {
  if (FIGHTS[sc.id]) {
    sc.outcome.objective.kind = 'fight';
    sc.outcome.objective.enemies = FIGHTS[sc.id][1].map(e => ({ ...e }));
  }
}
// make the opening scene auto play and give it a short establishing beat
const first = d.chapters[0].scenes[0];
first.auto = true;
fs.writeFileSync(p, JSON.stringify(d, null, 2));
console.log('fields:');
for (const [k, v] of Object.entries(outPts)) console.log(k.padEnd(16), v.join(', '));
console.log('scenes', d.chapters.reduce((a, c) => a + c.scenes.length, 0));