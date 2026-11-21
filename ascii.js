// Render a sprite as ASCII so the tile structure is readable in text.
//   node ascii.js <file.png> [maxWidth] [mode]
// mode: lum (default) | classes
const { decodePNG } = require('./png.js');

const [, , file, wArg, mode = 'lum'] = process.argv;
const { w, h, rgb } = decodePNG(require('fs').readFileSync(file));

const maxW = parseInt(wArg || '72', 10);
const step = Math.max(1, Math.ceil(w / maxW));

// Most common border colour == the "void" outside the map.
const border = new Map();
const bump = (x, y) => {
  const i = (y * w + x) * 3;
  const k = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
  border.set(k, (border.get(k) || 0) + 1);
};
for (let x = 0; x < w; x++) { bump(x, 0); bump(x, h - 1); }
for (let y = 0; y < h; y++) { bump(0, y); bump(w - 1, y); }
let outside = 0, bn = -1;
for (const [k, n] of border) if (n > bn) { bn = n; outside = k; }

const lines = [];
for (let y = 0; y < h; y += step) {
  let s = '';
  for (let x = 0; x < w; x += step) {
    const i = (y * w + x) * 3;
    const k = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
    const lum = 0.299 * rgb[i] + 0.587 * rgb[i + 1] + 0.114 * rgb[i + 2];
    if (k === outside) { s += ' '; continue; }
    if (mode === 'classes') {
      // quantise hue/lum into a few readable classes
      const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      if (sat < 0.18 && lum < 70) s += '#';        // dark neutral = wall
      else if (sat < 0.18) s += '.';               // light neutral = floor
      else if (g >= r && g >= b) s += 'g';         // green
      else if (r > g && r > b) s += 'r';           // brown/red
      else s += 'b';                                // blue
    } else {
      s += lum < 34 ? '#' : lum < 62 ? '+' : lum < 92 ? ':' : lum < 130 ? '.' : ' ';
    }
  }
  lines.push(s);
}
console.log(`${file}  ${w}x${h}  step=${step}  outside=#${outside.toString(16).padStart(6, '0')}`);
console.log('+' + '-'.repeat(lines[0].length) + '+');
for (const l of lines) console.log('|' + l + '|');
console.log('+' + '-'.repeat(lines[0].length) + '+');