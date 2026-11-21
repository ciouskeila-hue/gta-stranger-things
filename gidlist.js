// Every distinct tile image used by the assembled world, with its category and
// how many cells it decided. This is the ground truth for the classifier.
//   node gidlist.js <worldDir>
const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
const cat = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_cat.json'), 'utf8'));
const catgid = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_catgid.json'), 'utf8'));
const gids = JSON.parse(fs.readFileSync(path.join(dir, 'gids.json'), 'utf8'));

const byImage = new Map();
for (let k = 0; k < cat.length; k++) {
  const g = catgid[k];
  if (!g) continue;
  const info = gids[g];
  const img = info ? info.image : '';
  const name = img.split('/').slice(-2).join('/');
  let e = byImage.get(name);
  if (!e) { e = { name, cells: 0, cats: {} }; byImage.set(name, e); }
  e.cells++;
  e.cats[cat[k]] = (e.cats[cat[k]] || 0) + 1;
}
const rows = [...byImage.values()].sort((a, b) => b.cells - a.cells);
for (const r of rows) {
  const c = Object.entries(r.cats).map(([k, n]) => `${k}:${n}`).join(',');
  console.log(String(r.cells).padStart(5), c.padEnd(18), r.name);
}
console.log('distinct images', rows.length);