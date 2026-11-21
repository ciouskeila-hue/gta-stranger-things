// Dump the classification of a tile-space rectangle, with the art name behind
// each decided cell. Used to see why a drawn house fragments into 1x1 pieces.
//   node tilemap.js <worldDir> <x> <y> <w> <h>
const fs = require('fs');
const path = require('path');

const [, , dir, X, Y, Wd, Ht] = process.argv;
const x0 = +X, y0 = +Y, w = +Wd, h = +Ht;
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8'));
const cat = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_cat.json'), 'utf8'));
const catgid = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_catgid.json'), 'utf8'));
const gids = JSON.parse(fs.readFileSync(path.join(dir, 'gids.json'), 'utf8'));
const W = meta.cols;

const code = { building: 'B', road: 'r', roadmark: 'R', pave: 'p', water: 'w',
               veg: 'v', prop: 'P', ground: 'g', void: '.', unknown: '?' };

const counts = {};
for (let y = y0; y < y0 + h; y++) {
  let row = '';
  for (let x = x0; x < x0 + w; x++) {
    const k = y * W + x;
    const c = cat[k];
    row += code[c] || '#';
    const g = catgid[k];
    const name = g && gids[g] ? gids[g].image.split('/').pop() : '';
    counts[c] = counts[c] || {};
    counts[c][name] = (counts[c][name] || 0) + 1;
  }
  console.log(String(y).padStart(3), row);
}
console.log(JSON.stringify(counts, null, 1).slice(0, 4000));