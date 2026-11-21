/**
 * tex.js — procedural material library, generated at runtime.
 *
 * Nothing here is downloaded: every texture is synthesised from tileable value
 * noise so a room can have plaster, concrete, wood and fabric at 512² with
 * matching normal maps, without shipping a single image file. All noise is
 * periodic, so the maps tile seamlessly when repeated across a floor.
 */
'use strict';

const TEX_SIZE = 512;

// ---------------------------------------------------------------------------
// noise
// ---------------------------------------------------------------------------
function hash2(ix, iy, seed) {
  // integer hash → [0,1); cheap and stable across runs
  let h = ix * 374761393 + iy * 668265263 + seed * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

const smooth = t => t * t * (3 - 2 * t);

/** periodic lattice value noise; `period` makes it tile seamlessly */
function valueNoise(x, y, period, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  const top = a + (b - a) * fx;
  const bot = c + (d - c) * fx;
  return top + (bot - top) * fy;
}

/** fractal sum of value noise, normalised to [0,1] */
function fbm(u, v, basePeriod, octaves, seed, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0, p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(u * p, v * p, p, seed + o * 101);
    norm += amp;
    amp *= gain;
    p *= 2;
  }
  return sum / norm;
}

// ---------------------------------------------------------------------------
// height field → colour + normal maps
// ---------------------------------------------------------------------------
function normalFromHeight(h, size, strength) {
  const n = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    const y0 = ((y - 1 + size) % size) * size;
    const y1 = ((y + 1) % size) * size;
    const yr = y * size;
    for (let x = 0; x < size; x++) {
      const x0 = (x - 1 + size) % size;
      const x1 = (x + 1) % size;
      const dx = (h[yr + x1] - h[yr + x0]) * strength;
      const dy = (h[y1 + x] - h[y0 + x]) * strength;
      // (dx, dy, 1) normalised into 0..255
      const len = Math.hypot(dx, dy, 1);
      const i = (yr + x) * 4;
      n[i] = (dx / len * 0.5 + 0.5) * 255;
      n[i + 1] = (dy / len * 0.5 + 0.5) * 255;
      n[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      n[i + 3] = 255;
    }
  }
  return n;
}

function toCanvas(data, size) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  cv.getContext('2d').putImageData(new ImageData(data, size, size), 0, 0);
  return cv;
}

// ---------------------------------------------------------------------------
// recipes
// ---------------------------------------------------------------------------
const RECIPES = {
  /**
   * Painted plaster: broad patches of tone, fine grain, a few hairline cracks.
   * The tint stays neutral so the material colour drives the hue.
   */
  plaster(u, v, s) {
    const broad = fbm(u, v, 3, 3, 11);
    const grain = fbm(u, v, 96, 2, 27);
    // Faint sweep marks left by a trowel — a wide, low-contrast band rather
    // than cracks. An earlier version drew isocontours of a noise field, which
    // on screen became metre-thick black veining; keep this subtle.
    const trowel = Math.sin((u * 5 + fbm(u, v, 6, 2, 71) * 3) * Math.PI * 2) * 0.5 + 0.5;
    const tone = 0.845 + 0.075 * broad + 0.045 * grain + 0.02 * trowel;
    return { h: 0.5 + 0.16 * (broad - 0.5) + 0.08 * (grain - 0.5), tone };
  },

  /** Concrete: coarse aggregate specks over a flat grey, faint form-board lines. */
  concrete(u, v, s) {
    const patch = fbm(u, v, 4, 3, 3);
    const grit = fbm(u, v, 128, 2, 61);
    const speck = grit > 0.72 ? 0.72 : 1.0;
    const board = Math.abs(((v * 8) % 1) - 0.5) < 0.012 ? 0.9 : 1.0;
    return { h: 0.5 + 0.3 * (grit - 0.5), tone: (0.62 + 0.24 * patch + 0.12 * grit) * speck * board };
  },

  /** Varnished wood: long grain streaks along u, a warm neutral tone. */
  wood(u, v, s) {
    const warp = fbm(u, v, 4, 3, 7) * 1.4;
    const grain = Math.sin((v * 26 + warp * 7) * Math.PI * 2) * 0.5 + 0.5;
    const rings = Math.sin((v * 7 + warp * 2.2) * Math.PI * 2) * 0.5 + 0.5;
    const fibre = fbm(u, v, 180, 1, 19);
    const tone = 0.52 + 0.20 * rings + 0.16 * grain + 0.08 * fibre;
    return { h: 0.5 + 0.24 * (grain - 0.5) + 0.12 * (ringTone(v, warp) - 0.5), tone };
  },

  /** Floor tile / linoleum: flat field, subtle mottling, grout-free (the
   *  checkerboard is drawn separately by the caller). */
  tile(u, v, s) {
    const mottle = fbm(u, v, 6, 3, 5);
    const grain = fbm(u, v, 160, 1, 23);
    return { h: 0.5 + 0.06 * (grain - 0.5), tone: 0.9 + 0.1 * mottle };
  },

  /** Brushed metal for fixtures: fine directional streaks. */
  metal(u, v, s) {
    const streak = fbm(u * 1.0, v * 24.0, 64, 2, 13);
    const blotch = fbm(u, v, 5, 2, 33);
    return { h: 0.5 + 0.35 * (streak - 0.5), tone: 0.72 + 0.24 * streak + 0.06 * blotch };
  },

  /** Upholstery / fabric: tight weave, soft handling. */
  fabric(u, v, s) {
    const weave = (Math.sin(u * 512 * Math.PI) * 0.5 + 0.5) *
                  (Math.sin(v * 512 * Math.PI) * 0.5 + 0.5);
    const nap = fbm(u, v, 40, 2, 51);
    return { h: 0.5 + 0.12 * (weave - 0.5) + 0.05 * (nap - 0.5), tone: 0.86 + 0.1 * nap + 0.06 * weave };
  },
};

// helper referenced above; wood rings need a second domain warp
function ringTone(v, warp) {
  return Math.sin((v * 7 + warp * 2.2) * Math.PI * 2) * 0.5 + 0.5;
}

const cache = new Map();

/**
 * Build (and memoise) a material texture set.
 * @param {string} kind  key of RECIPES
 * @param {number} strength normal-map intensity
 * @returns {{ map: HTMLCanvasElement, normal: HTMLCanvasElement }}
 */
export function makeMaterialTextures(kind, strength = 2.2) {
  const ck = kind + ':' + strength;
  if (cache.has(ck)) return cache.get(ck);

  const rec = RECIPES[kind] || RECIPES.plaster;
  const S = TEX_SIZE;
  const col = new Uint8ClampedArray(S * S * 4);
  const h = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const { h: hh, tone } = rec(u, v, S);
      h[y * S + x] = hh;
      const c = Math.round(Math.max(0, Math.min(1, tone)) * 255);
      const i = (y * S + x) * 4;
      // green/blue are very slightly cooler so tinted instance colours do not
      // read as pure grey when multiplied
      col[i] = c;
      col[i + 1] = Math.round(c * 0.995);
      col[i + 2] = Math.round(c * 0.985);
      col[i + 3] = 255;
    }
  }

  const out = {
    map: toCanvas(col, S),
    normal: toCanvas(normalFromHeight(h, S, strength), S),
    width: S,
  };
  cache.set(ck, out);
  return out;
}

/** Reset cache — used by the ?regen=1 debug flag. */
export function clearTextureCache() { cache.clear(); }
