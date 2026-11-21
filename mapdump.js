// Summarise one recovered map document: grid size, per-layer tile statistics,
// tileset gids, and the object list.
//
//   node mapdump.js <mapsDir> <name> [--objects]
const fs = require('fs');
const path = require('path');
const [, , dir, want, flag] = process.argv;
const sum = JSON.parse(fs.readFileSync(path.join(dir, '_summary.json'), 'utf8'));
const rows = sum.filter(r => r.kind === 'map' && r.name === want);
if (!rows.length) { console.log('no such map'); process.exit(1); }
const doc = JSON.parse(fs.readFileSync(path.join(dir, rows[0].file), 'utf8'));
console.log(`${want}  ${doc.width}x${doc.height}  tile ${doc.tilewidth}x${doc.tileheight}`);
console.log('tilesets:', JSON.stringify((doc.tilesets || []).map(t => ({ firstgid: t.firstgid, name: t.name, source: t.source }))));
for (const L of doc.layers) {
  if (L.type === 'tilelayer') {
    const hist = {};
    for (const g of L.data) { const base = g & 0x1fffffff; hist[base] = (hist[base] || 0) + 1; }
    const top = Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.log(`tilelayer "${L.name}" ${L.width}x${L.height} distinct=${Object.keys(hist).length}`);
    console.log('   ', top.map(([g, n]) => `${g}×${n}`).join(' '));
  } else if (L.type === 'objectgroup') {
    console.log(`objectgroup "${L.name}" objects=${(L.objects || []).length}`);
    if (flag === '--objects') {
      for (const o of L.objects || []) {
        const p = o.properties;
        let ps = '';
        if (Array.isArray(p)) ps = p.map(x => x.name + '=' + x.value).join(',');
        else if (p) ps = Object.entries(p).map(([k, v]) => k + '=' + v).join(',');
        console.log(`   ${String(o.type || '').padEnd(10)} ${String(o.name || '').padEnd(14)} @${String(o.x).padStart(5)},${String(o.y).padStart(5)} ${o.width || ''}x${o.height || ''} ${ps}`);
      }
    }
  }
}