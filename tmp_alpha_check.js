// Verify which alpha source aligns with each foliage diffuse atlas:
// native alpha in the PNG diffuse, or the separate alpha map.
const I = require('./tree_img.js');

function preview(diffPath, alphaPath, out) {
  const d = I.readPNG(diffPath);
  let a = null;
  if (alphaPath) a = I.readPNG(alphaPath);
  return { d, a };
}

const cases = [
  ['shrub_01', 'trees_raw/shrub_01/textures/shrub_01_diff_1k.jpg', 'trees_raw/_alpha/shrub_01_alpha_1k.png', 'jpg'],
  ['shrub_02', 'trees_raw/shrub_02/textures/shrub_02_diff_1k.jpg', 'trees_raw/_alpha/shrub_02_alpha_1k.png', 'jpg'],
  ['shrub_04', 'trees_raw/shrub_04/textures/shrub_04_diff_1k.jpg', 'trees_raw/_alpha/shrub_04_alpha_1k.png', 'jpg'],
  ['island_tree_01', 'trees_raw/_alpha/island_tree_01_leaves_diff_1k.png', 'trees_raw/_alpha/island_tree_01_leaves_alpha_1k.png', 'png'],
];

const S = 384;
const out = Buffer.alloc(S * cases.length * S * 4);
cases.forEach((c, k) => {
  const d = c[3] === 'jpg' ? I.readJPG(c[1]) : I.readPNG(c[1]);
  const a = I.readPNG(c[2]);
  const rgba = Buffer.alloc(d.w * d.h * 4);
  let alphaFromPng = null;
  if (c[3] === 'png') alphaFromPng = d.data;
  for (let i = 0; i < d.w * d.h; i++) {
    rgba[i * 4] = d.data[i * 4];
    rgba[i * 4 + 1] = d.data[i * 4 + 1];
    rgba[i * 4 + 2] = d.data[i * 4 + 2];
    rgba[i * 4 + 3] = c[3] === 'png' ? d.data[i * 4 + 3] : a.data[i * 4];
  }
  let mismatch = 0, n = 0;
  if (alphaFromPng) {
    for (let i = 0; i < d.w * d.h; i++) {
      const nat = alphaFromPng[i * 4 + 3] > 127;
      const map = a.data[i * 4] > 127;
      if (nat !== map) mismatch++;
      n++;
    }
  }
  const rs = I.resize(rgba, d.w, d.h, S, S);
  const prev = Buffer.alloc(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    const al = rs[i * 4 + 3] / 255;
    prev[i * 4] = rs[i * 4] * al + 255 * (1 - al);
    prev[i * 4 + 1] = rs[i * 4 + 1] * al;
    prev[i * 4 + 2] = rs[i * 4 + 2] * al + 255 * (1 - al);
    prev[i * 4 + 3] = 255;
  }
  for (let y = 0; y < S; y++) {
    prev.copy(out, (y * S * cases.length + k * S) * 4, y * S * 4, (y + 1) * S * 4);
  }
  console.log(c[0], 'diff', d.w + 'x' + d.h, 'mismatch%', alphaFromPng ? (100 * mismatch / n).toFixed(1) : 'n/a');
});
I.savePNG('trees_alpha_check.png', S * cases.length, S, out);