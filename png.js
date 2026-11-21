// Minimal PNG decoder (8-bit RGB/RGBA, non-interlaced) + tile analysis.
//   node png.js analyze <file.png>
//   node png.js masks <dir> <out.json>
const fs = require('fs');
const zlib = require('zlib');

function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8, w = 0, h = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  let palette = null, trns = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'PLTE') palette = Buffer.from(data);
    else if (type === 'tRNS') trns = Buffer.from(data);
    else if (type === 'IDAT') idat.push(Buffer.from(data));
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error('bitDepth ' + bitDepth + ' unsupported');
  if (interlace) throw new Error('interlaced unsupported');

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const chan = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!chan) throw new Error('colorType ' + colorType);

  const stride = w * chan;
  const out = Buffer.alloc(w * h * 3);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[p++];
    const line = Buffer.from(raw.subarray(p, p + stride));
    p += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= chan ? line[i - chan] : 0;
      const b = prev[i];
      const c = i >= chan ? prev[i - chan] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      line[i] = v & 0xff;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      if (colorType === 3) {
        const idx = line[x];
        out[o] = palette[idx * 3]; out[o + 1] = palette[idx * 3 + 1]; out[o + 2] = palette[idx * 3 + 2];
      } else if (chan >= 3) {
        out[o] = line[x * chan]; out[o + 1] = line[x * chan + 1]; out[o + 2] = line[x * chan + 2];
      } else {
        out[o] = out[o + 1] = out[o + 2] = line[x * chan];
      }
    }
    prev = line;
  }
  return { w, h, rgb: out, colorType };
}

function analyze(file) {
  const { w, h, rgb } = decodePNG(fs.readFileSync(file));
  const hist = new Map();
  let transparentCorners = 0;
  for (let i = 0; i < w * h; i++) {
    const k = (rgb[i * 3] << 16) | (rgb[i * 3 + 1] << 8) | rgb[i * 3 + 2];
    hist.set(k, (hist.get(k) || 0) + 1);
  }
  // "outside" colour = most common colour touching any border
  const border = new Map();
  const bump = (x, y) => {
    const i = (y * w + x) * 3;
    const k = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
    border.set(k, (border.get(k) || 0) + 1);
  };
  for (let x = 0; x < w; x++) { bump(x, 0); bump(x, h - 1); }
  for (let y = 0; y < h; y++) { bump(0, y); bump(w - 1, y); }
  let outside = 0, outsideN = -1;
  for (const [k, n] of border) if (n > outsideN) { outsideN = n; outside = k; }

  // wall candidates: dark, and not the outside colour
  let wall = 0, floor = 0, outsidePx = 0;
  for (let i = 0; i < w * h; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const k = (r << 16) | (g << 8) | b;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (k === outside) outsidePx++;
    else if (lum < 46) wall++;
    else floor++;
  }
  const top = [...hist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([k, n]) => '#' + k.toString(16).padStart(6, '0') + ' x' + n);
  return {
    w, h, colors: hist.size,
    outside: '#' + outside.toString(16).padStart(6, '0'),
    outsidePct: +(100 * outsidePx / (w * h)).toFixed(1),
    wallPct: +(100 * wall / (w * h)).toFixed(1),
    floorPct: +(100 * floor / (w * h)).toFixed(1),
    top,
  };
}

if (require.main === module) {
  const [, , cmd, file] = process.argv;
  if (cmd === 'analyze') console.log(JSON.stringify(analyze(file), null, 2));
  else console.error('usage: node png.js analyze <file.png>');
}
module.exports = { decodePNG, analyze };