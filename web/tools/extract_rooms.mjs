import fs from 'node:fs';
const src = fs.readFileSync('C:/Users/pc/gta-web/web/levels.js', 'utf8');
const m = src.match(/export const LEVELS = (\[[\s\S]*\]);\s*$/);
if (!m) throw new Error('LEVELS not found');
const LEVELS = JSON.parse(m[1]);
const want = {
  HopperIntroInside: [0],
  HopperHome: [0],
  WheelerHouse: [0, 1],
  MiddleSchoolDungeon: [0, 12, 13, 5],
  MiddleSchoolUD: [0],
  HawkinsLab: [0, 1, 5],
  HawkinsLabNight: [0],
  Morgue: [0, 1],
  Sewers: [0, 5, 10],
  Library: [0, 2, 5],
  LibraryLit: [0],
  LabBunker05: [0, 3, 6],
  LabBunker: [0],
  CastleByers: [0],
  ByersHouse: [0],
  Arcade: [0],
};
const out = {};
for (const [loc, idxs] of Object.entries(want)) {
  const L = LEVELS.find(l => l.location === loc);
  if (!L) { console.log('missing', loc); continue; }
  out[loc] = idxs.filter(i => L.rooms[i]).map(i => {
    const r = L.rooms[i];
    return { name: r.name, gw: r.gw, gh: r.gh, floor: r.floor, palette: r.palette,
      walk: r.walk, wall: r.wall, obj: r.obj || null };
  });
}
const js = JSON.stringify(out);
fs.mkdirSync('C:/Users/pc/gta-web/web/data', { recursive: true });
fs.writeFileSync('C:/Users/pc/gta-web/web/data/story_rooms.json', js);
console.log('rooms', Object.values(out).reduce((a, b) => a + b.length, 0), 'bytes', js.length);
for (const [k, v] of Object.entries(out)) console.log(k, v.map(r => `${r.name}(${r.gw}x${r.gh})`).join(' '));