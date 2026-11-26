// tools/world/osm_survey.js — 看一眼 OSM 抽取里都有什么（铁路、水塔、主要道路、土地利用）
const fs = require('fs');
const d = JSON.parse(fs.readFileSync(__dirname + '/osm_jackson.json', 'utf8'));
const nodes = new Map(); for (const e of d.elements) if (e.type === 'node') nodes.set(e.id, e);
const C = {};
for (const e of d.elements) { const t = e.tags || {}; for (const k of ['highway', 'railway', 'landuse', 'natural', 'man_made', 'waterway']) if (t[k]) { const key = e.type + ' ' + k + '=' + t[k]; C[key] = (C[key] || 0) + 1; } }
console.log(Object.entries(C).sort((a, b) => b[1] - a[1]).slice(0, 50).map(x => x.join(' ')).join('\n'));
const cen = w => { let x = 0, y = 0, n = 0; for (const id of w.nodes || []) { const p = nodes.get(id); if (p) { x += p.lon; y += p.lat; n++; } } return n ? [+(y / n).toFixed(5), +(x / n).toFixed(5)] : null; };
for (const e of d.elements) { const t = e.tags || {}; if (/water_tower|tower|mast|storage_tank/.test(t.man_made || '')) console.log('TOWER', e.type, e.id, e.lat ?? cen(e), JSON.stringify(t)); }
for (const e of d.elements) { const t = e.tags || {}; if (t.railway && e.type === 'way') console.log('RAIL', e.id, t.railway, t.name || '', t.operator || '', (e.nodes || []).length, cen(e)); }
const names = {}; for (const e of d.elements) { const t = e.tags || {}; if (e.type === 'way' && t.highway && t.name && /primary|secondary|tertiary|residential|unclassified/.test(t.highway)) { names[t.name] = names[t.name] || { hw: t.highway, n: 0, c: cen(e) }; names[t.name].n++; } }
console.log(Object.entries(names).slice(0, 80).map(([k, v]) => `${k} [${v.hw}] x${v.n} ${v.c}`).join('\n'));
