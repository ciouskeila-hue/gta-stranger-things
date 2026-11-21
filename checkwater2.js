// Map the water class in a rect and show, per cell, both the class and what
// the stitched art actually shows there. Disagreement means the class grid and
// the image are out of sync (stale build), not that the classifier is wrong.
const fs = require('fs');
const path = require('path');
const { decodePNG } = require('./png.js');

const dir = 'web/assets/world';
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8'));
const cat = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_cat.json'), 'utf8'));
const catgid = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_catgid.json'), 'utf8'));
const gids = JSON.parse(fs.readFileSync(path.join(dir, 'gids.json'), 'utf8'));
const { w: AW, h: AH, rgb } = decodePNG(fs.readFileSync(path.join(dir, 'hawkins_world.png')));
const PT = AW / meta.cols, W = meta.cols;

const x0 = +(process.argv[2] || 60), y0 = +(process.argv[3] || 40);
const w = +(process.argv[4] || 24), h = +(process.argv[5] || 14);

for (let y = y0; y < y0 + h; y++) {
  let cls = '', art = '';
  for (let x = x0; x < x0 + w; x++) {
    const k = y * W + x;
    cls += cat[k][0];
    const px = Math.floor((x + 0.5) * PT), py = Math.floor((y + 0.5) * PT);
    const o = (py * AW + px) * 3;
    const r = rgb[o], g = rgb[o + 1], b = rgb[o + 2];
    art += (b > r * 1.25 && b > g * 1.15) ? '~'
         : (g > r * 1.08 && g > b * 1.08) ? 'v'
         : (r + g + b < 120) ? '#'
         : (Math.abs(r - g) < 18 && Math.abs(g - b) < 22) ? 'g'
         : 'o';
  }
  console.log(String(y).padStart(3), cls, '|', art);
}
console.log('class:', [...new Set(cat.filter(c => c))].join(' '));
console.log('legend: b=building r=road p=pave v=veg w=water . =void   art: ~=blue v=green g=grey #=dark o=other');