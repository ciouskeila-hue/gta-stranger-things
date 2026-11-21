// Compare the map documents the Worlds.xml asks for against what was actually
// recovered from the assets. Reports which worlds have real tile data.
//
//   node worldcheck.js <worldinfo.json> <mapsSummary.json>
const fs = require('fs');
const [, , wj, mj] = process.argv;
const w = JSON.parse(fs.readFileSync(wj, 'utf8'));
const s = JSON.parse(fs.readFileSync(mj, 'utf8')).filter(x => x.kind === 'map');

const byName = new Map();
for (const m of s) { if (!byName.has(m.name)) byName.set(m.name, []); byName.get(m.name).push(m); }

const want = w.worlds.map(x => ({ world: x.name, file: x.mapFile, pack: x.mapPack, col: x.column, idx: x.index })).filter(x => x.file);
const missing = [];
console.log('worlds needing a map:', want.length);
for (const x of want) {
  const hit = byName.get(x.file);
  if (!hit || !hit.length) { missing.push(x.world + ' -> ' + x.file); continue; }
  const m = hit[0];
  const dup = hit.length > 1 ? ` (+${hit.length - 1} dup)` : '';
  console.log(`${x.world.padEnd(26)} ${String(m.w).padStart(3)}x${String(m.h).padEnd(3)} objs=${String(m.objects).padStart(3)} ${m.file}${dup}`);
}
console.log('\nmissing:', missing.length);
console.log(missing.join('\n'));