// Compare each water-classified cell against the colour of the art under it.
// If the art is blue, the water is real; if it is green, the grid and the
// stitched image disagree and one of them is stale.
const fs = require('fs');
const path = require('path');
const { decodePNG } = require('./png.js');

const dir = 'web/assets/world';
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8'));
const cat = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_cat.json'), 'utf8'));
const { w: AW, h: AH, rgb } = decodePNG(fs.readFileSync(path.join(dir, 'hawkins_world.png')));
const PT = AW / meta.cols;

let water = 0, blue = 0, green = 0, other = 0;
const samples = [];
for (let y = 0; y < meta.rows; y++) {
  for (let x = 0; x < meta.cols; x++) {
    if (cat[y * meta.cols + x] !== 'water') continue;
    water++;
    // centre pixel of the cell
    const px = Math.floor((x + 0.5) * PT), py = Math.floor((y + 0.5) * PT);
    const o = (py * AW + px) * 3;
    const r = rgb[o], g = rgb[o + 1], b = rgb[o + 2];
    if (b > r * 1.25 && b > g * 1.15) blue++;
    else if (g > r * 1.08 && g > b * 1.08) green++;
    else other++;
    if (samples.length < 8) samples.push(`${x},${y} rgb(${r},${g},${b})`);
  }
}
console.log('water cells', water, 'blue', blue, 'green', green, 'other', other);
console.log(samples.join(' | '));

// and the reverse: where does the ART look like water regardless of class?
let artBlue = 0;
for (let y = 0; y < meta.rows; y++) {
  for (let x = 0; x < meta.cols; x++) {
    const px = Math.floor((x + 0.5) * PT), py = Math.floor((y + 0.5) * PT);
    const o = (py * AW + px) * 3;
    const r = rgb[o], g = rgb[o + 1], b = rgb[o + 2];
    if (b > r * 1.25 && b > g * 1.15) artBlue++;
  }
}
console.log('cells whose art centre is blue:', artBlue);