// Image helpers for the tree bake: JPEG decode/encode (via jpeg-js), PNG decode
// for 8- and 16-bit inputs, area-average resize, and a small PNG writer.
const fs = require('fs');
const zlib = require('zlib');
const jpeg = require('jpeg-js');
const { encodePNG, crc32 } = require('./tree_gltf.js');

function readJPG(file) {
  const img = jpeg.decode(fs.readFileSync(file), { useTArray: true, formatAsRGBA: true });
  return { w: img.width, h: img.height, data: Buffer.from(img.data) };
}

function writeJPG(file, w, h, rgba, quality) {
  const out = jpeg.encode({ data: Buffer.from(rgba), width: w, height: h }, quality);
  fs.writeFileSync(file, out.data);
  return out.data.length;
}

// Generic PNG decode: 8 or 16 bit, grey / RGB / grey+alpha / RGBA, non-interlaced.
// Returns RGBA8 (16-bit samples take their high byte).
function readPNG(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG: ' + file);
  let off = 8, w = 0, h = 0, bd = 0, ct = 0, il = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bd = data[8]; ct = data[9]; il = data[12]; }
    else if (type === 'IDAT') idat.push(Buffer.from(data));
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (il) throw new Error('interlaced PNG unsupported: ' + file);
  if (bd !== 8 && bd !== 16) throw new Error('PNG bitDepth ' + bd + ' unsupported: ' + file);
  const chan = { 0: 1, 2: 3, 4: 2, 6: 4 }[ct];
  if (!chan) throw new Error('PNG colorType ' + ct + ' unsupported: ' + file);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bytes = bd / 8;
  const bpp = chan * bytes;
  const stride = w * bpp;
  const px = Buffer.alloc(stride * h);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[p++];
    const line = Buffer.from(raw.subarray(p, p + stride));
    p += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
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
    line.copy(px, y * stride);
    prev = line;
  }
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = y * stride + x * bpp;
      const o = (y * w + x) * 4;
      const g = (i) => px[s + i * bytes]; // high byte for 16-bit
      if (ct === 6) { data[o] = g(0); data[o + 1] = g(1); data[o + 2] = g(2); data[o + 3] = g(3); }
      else if (ct === 2) { data[o] = g(0); data[o + 1] = g(1); data[o + 2] = g(2); data[o + 3] = 255; }
      else if (ct === 4) { data[o] = data[o + 1] = data[o + 2] = g(0); data[o + 3] = g(1); }
      else { data[o] = data[o + 1] = data[o + 2] = g(0); data[o + 3] = 255; }
    }
  }
  return { w, h, data, bitDepth: bd, colorType: ct };
}

// Box-filter resize to exactly dw x dh. Alpha is averaged separately so leaf
// cutouts keep clean edges instead of dark fringes.
function resize(src, sw, sh, dw, dh) {
  if (sw === dw && sh === dh) return Buffer.from(src);
  const out = Buffer.alloc(dw * dh * 4);
  const fx = sw / dw, fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.min(sh, Math.ceil((y + 1) * fy)));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.min(sw, Math.ceil((x + 1) * fx)));
      let r = 0, g = 0, b = 0, a = 0, aw = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * sw + xx) * 4;
          const al = src[i + 3];
          r += src[i] * al; g += src[i + 1] * al; b += src[i + 2] * al;
          a += al; aw++;
        }
      }
      const o = (y * dw + x) * 4;
      if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
      out[o + 3] = a / aw;
    }
  }
  return out;
}

// Crop a sub-rectangle (in pixels) into a new RGBA buffer.
function crop(src, sw, x0, y0, cw, ch) {
  const out = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    src.copy(out, y * cw * 4, ((y0 + y) * sw + x0) * 4, ((y0 + y) * sw + x0 + cw) * 4);
  }
  return out;
}

function savePNG(file, w, h, rgba) {
  fs.writeFileSync(file, encodePNG(w, h, rgba));
}

module.exports = { readJPG, writeJPG, readPNG, resize, crop, savePNG, encodePNG };