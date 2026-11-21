import fs from 'node:fs';
const d = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/assets/world/world3d.json', 'utf8'));
const seen = new Map();
for (const o of d.objects) {
  const key = o.name || o.type || '?';
  if (!seen.has(key)) seen.set(key, []);
  seen.get(key).push(`${o.mx},${o.my}`);
}
const rows = [...seen.entries()].sort();
for (const [k, v] of rows) {
  if (v.length <= 8) console.log(k.padEnd(34), v.join(' '));
  else console.log(k.padEnd(34), v.slice(0, 8).join(' '), `…(${v.length})`);
}
console.log('starts', JSON.stringify(d.starts));