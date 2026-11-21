// Print the building-tile family behind each cell in a rect, so a house drawn
// as a 3x3 art kit can be seen as it really is in the data.
//   node housemap.js <worldDir> <x> <y> <w> <h>
const fs = require('fs');
const path = require('path');

const [, , dir, X, Y, Wd, Ht] = process.argv;
const x0 = +X, y0 = +Y, w = +Wd, h = +Ht;
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'), 'utf8'));
const cat = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_cat.json'), 'utf8'));
const catgid = JSON.parse(fs.readFileSync(path.join(dir, 'tiles_catgid.json'), 'utf8'));
const gids = JSON.parse(fs.readFileSync(path.join(dir, 'gids.json'), 'utf8'));
const W = meta.cols;

// short tag per tile image, so a grid of cells still fits on a line
const tagOf = img => {
  if (!img) return '?';
  const b = img.split('/').pop().replace(/\.png$/i, '');
  let m;
  if ((m = b.match(/^(Blue|Red|Green|Brown|White)(Roof|Brick)(Top|Bottom)?(Left|Middle|Right|LRight)$/))) {
    return m[1][0] + (m[2] === 'Roof' ? 'R' : 'B') + (m[3] ? m[3][0] : '-') + (m[4] === 'Middle' ? 'M' : m[4][0]);
  }
  if (/^Melvalds-/.test(b)) return 'Mel';
  if (/^NancyMikeHouse/.test(b)) return 'WMH';
  if (/^BuildingSquare/.test(b)) return 'Sq' + (b.match(/(\d+)$/) || ['', ''])[1].slice(-1);
  if (/^Hawkins/.test(b)) return 'HS';
  if (/Roof/.test(b)) return 'Rf';
  if (/Brick/.test(b)) return 'Br';
  if (/Window|Door/.test(b)) return 'Wd';
  if (/^water/.test(b)) return '~~';
  if (/trees|flowers|grass|bush/i.test(b)) return 'tt';
  if (/^Road/.test(b)) return 'Rd';
  if (/Sidewalk/.test(b)) return 'Sw';
  if (/dirt/i.test(b)) return 'dr';
  return b.slice(0, 2);
};

for (let y = y0; y < y0 + h; y++) {
  let row = '';
  for (let x = x0; x < x0 + w; x++) {
    const k = y * W + x;
    const g = catgid[k];
    const img = g && gids[g] ? gids[g].image : '';
    row += (cat[k] === 'building' ? '[' : ' ') + tagOf(img).padEnd(3);
  }
  console.log(String(y).padStart(3), row);
}