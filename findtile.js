// Print tile coordinates of every cell whose art name matches a regex.
//   node findtile.js <worldDir> <regex> [limit]
const fs = require('fs');
const path = require('path');

const [, , dir, pattern, limitArg] = process.argv;
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8'));
const catgid = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_catgid.json'), 'utf8'));
const cat = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_cat.json'), 'utf8'));
const gids = JSON.parse(fs.readFileSync(path.join(dir, 'gids.json'), 'utf8'));
const re = new RegExp(pattern, 'i');
const limit = +(limitArg || 40);
const W = meta.cols;

const hits = [];
for (let k = 0; k < catgid.length; k++) {
  const g = catgid[k];
  const img = g && gids[g] ? gids[g].image : '';
  if (!re.test(img)) continue;
  hits.push({ x: k % W, y: (k / W) | 0, img: img.split('/').pop(), cat: cat[k] });
}
console.log('hits', hits.length);
const bb = hits.reduce((a, h) => ({
  x0: Math.min(a.x0, h.x), x1: Math.max(a.x1, h.x),
  y0: Math.min(a.y0, h.y), y1: Math.max(a.y1, h.y),
}), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });
console.log('bbox', JSON.stringify(bb));
for (const h of hits.slice(0, limit)) console.log(`${h.x},${h.y} ${h.cat.padEnd(9)} ${h.img}`);