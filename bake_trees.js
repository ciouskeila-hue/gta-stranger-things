// Bake game-ready tree GLBs from the Poly Haven source models in trees_raw/.
//
//   node bake_trees.js                 bake every configured species
//   node bake_trees.js --only oak_large,elm_medium
//   node bake_trees.js --diag          print per-species stats, export nothing
//
// Pipeline per species
//   1. read the source glTF + 8k .bin and enumerate world-space primitives
//   2. bark: merge trunk + branch primitives into one mesh, bake the per-material
//      KHR_texture_transform into UVs, drop rocks / ground discs / tiny twigs,
//      then decimate with meshoptimizer WASM
//   3. foliage: treat every connected leaf component (a leaf-spray card) as a
//      point sample, thin them with a stratified spatial pass (keeps the
//      silhouette, unlike blind decimation), and rebuild each survivor as two
//      crossed alpha-tested quads mapped to a sprite cut from the source atlas
//   4. normalise: base of trunk at the origin, +Y up, 1 unit tall
//   5. write <species>.glb + textures, then update manifest.json
//
// Output: web/assets/trees/*.glb, web/assets/trees/manifest.json
const fs = require('fs');
const path = require('path');
const T = require('./tree_gltf.js');
const I = require('./tree_img.js');
const Meshopt = require('./tmp_threex/package/meshopt_simplifier.js');

const ROOT = 'C:/Users/pc/gta-web';
const OUT = path.join(ROOT, 'web/assets/trees');
const RAW = path.join(ROOT, 'trees_raw');

// ---------------------------------------------------------------------------
// species table
// ---------------------------------------------------------------------------
// alpha: 'native' = RGBA diffuse, 'map' = separate greyscale mask, 'rgba' =
// diffuse PNG that already carries alpha.
// foliageMode: 'spray' = rebuild cards from a sprite cut out of the atlas,
// 'intact' = keep the original card shapes but decimate the leaf meshes.
const SPECIES = [
  {
    id: 'oak_large', src: 'island_tree_01', kind: 'broadleaf', heightM: 14,
    bark: ['island_tree_01', 'island_tree_01_branches'],
    foliage: ['island_tree_01_leaves'],
    barkTex: 'island_tree_01/textures/island_tree_01_diff_1k.jpg',
    leafTex: '_alpha/island_tree_01_leaves_diff_1k.png',
    leafAlpha: null, alpha: 'rgba',
    foliageMode: 'spray', cardScale: 1.0, cards: 900, barkTarget: 2600,
    dumpTextures: true,
  },
  {
    id: 'oak_medium', src: 'island_tree_02', kind: 'broadleaf', heightM: 11,
    bark: ['island_tree_02', 'island_tree_02_branches'],
    foliage: ['island_tree_02_leaves'],
    barkTex: 'island_tree_02/textures/island_tree_02_diff_1k.jpg',
    // the three island trees share one leaf atlas (identical files upstream)
    leafTex: '_alpha/island_tree_01_leaves_diff_1k.png',
    leafAlpha: null, alpha: 'rgba',
    foliageMode: 'spray', cardScale: 1.0, cards: 800, barkTarget: 2200,
  },
  {
    id: 'oak_young', src: 'island_tree_03', kind: 'broadleaf', heightM: 7,
    bark: ['island_tree_03', 'island_tree_03_branches'],
    foliage: ['island_tree_03_leaves'],
    barkTex: 'island_tree_03/textures/island_tree_03_diff_1k.jpg',
    leafTex: '_alpha/island_tree_01_leaves_diff_1k.png',
    leafAlpha: null, alpha: 'rgba',
    foliageMode: 'spray', cardScale: 1.0, cards: 700, barkTarget: 2000,
  },
  {
    id: 'elm_medium', src: 'tree_small_02', kind: 'broadleaf', heightM: 13,
    bark: ['tree_small_02_branches', 'tree_small_02_trunk'],
    foliage: ['tree_small_02_leaves'],
    barkTex: 'tree_small_02/textures/tree_small_02_diff_1k.jpg',
    leafTex: '_alpha/tree_small_02_leaves_diff_1k.png',
    leafAlpha: null, alpha: 'rgba',
    foliageMode: 'spray', cardScale: 1.0, cards: 900, barkTarget: 2600,
  },
  {
    id: 'pine_tall', src: 'pine_sapling_medium', kind: 'conifer', heightM: 11.3,
    nodes: ['pine_sapling_medium_a_LOD0'],
    bark: ['pine_sapling_medium_bark'],
    foliage: ['pine_sapling_medium_twig'],
    barkTex: 'pine_sapling_medium/textures/pine_sapling_medium_bark_diff_1k.jpg',
    leafTex: '_alpha/pine_sapling_medium_twig_diff_1k.png',
    leafAlpha: '_alpha/pine_sapling_medium_twig_alpha_1k.png', alpha: 'rgba',
    foliageMode: 'spray', cardScale: 1.35, cards: 1100, barkTarget: 3000,
  },
  {
    id: 'fir_medium', src: 'fir_sapling_medium', kind: 'conifer', heightM: 8.7,
    nodes: ['fir_sapling_medium_a_LOD0'],
    bark: ['fir_sapling_medium_branches'],
    foliage: ['fir_sapling_medium_twigs'],
    barkTex: 'fir_sapling_medium/textures/fir_sapling_medium_branches_diff_1k.jpg',
    leafTex: '_alpha/fir_sapling_medium_twigs_diff_1k.png',
    leafAlpha: null, alpha: 'rgba',
    foliageMode: 'spray', cardScale: 1.4, cards: 900, barkTarget: 2800,
  },
  {
    id: 'pine_sapling', src: 'pine_sapling_small', kind: 'conifer', heightM: 1.3,
    nodes: ['pine_sapling_small_a'],
    bark: ['pine_sapling_small_bark'],
    foliage: ['pine_sapling_small_twig'],
    barkTex: 'pine_sapling_small/textures/pine_sapling_small_bark_diff_1k.jpg',
    leafTex: '_alpha/pine_sapling_small_twig_diff_1k.png',
    leafAlpha: '_alpha/pine_sapling_small_twig_alpha_1k.png', alpha: 'map',
    foliageMode: 'spray', cardScale: 1.2, cards: 260, barkTarget: 900, shrub: true,
  },
  {
    id: 'fir_sapling', src: 'fir_sapling', kind: 'conifer', heightM: 1.3,
    nodes: ['fir_sapling_a'],
    bark: ['fir_sapling_branches'],
    foliage: ['fir_sapling_twigs'],
    barkTex: 'fir_sapling/textures/fir_sapling_branches_diff_1k.jpg',
    leafTex: '_alpha/fir_sapling_twigs_diff_1k.png',
    leafAlpha: '_alpha/fir_sapling_twigs_alpha_1k.png', alpha: 'map',
    foliageMode: 'spray', cardScale: 1.2, cards: 240, barkTarget: 900, shrub: true,
  },
  {
    id: 'shrub_bush', src: 'shrub_02', kind: 'shrub', heightM: 1.7,
    nodes: ['shrub_02_c'],
    bark: [],
    foliage: ['shrub_02'],
    barkTex: '',
    leafTex: '_alpha/shrub_02_diff_1k.png',
    leafAlpha: '_alpha/shrub_02_alpha_1k.png', alpha: 'map',
    foliageMode: 'spray', cardScale: 1.1, cards: 260, shrub: true,
  },
  {
    id: 'shrub_groundcover', src: 'shrub_01', kind: 'shrub', heightM: 0.4,
    bark: [],
    foliage: ['shrub_01'],
    barkTex: '',
    leafTex: '_alpha/shrub_01_diff_1k.png',
    leafAlpha: '_alpha/shrub_01_alpha_1k.png', alpha: 'map',
    foliageMode: 'spray', cardScale: 1.0, cards: 300, shrub: true,
  },
  {
    id: 'shrub_small', src: 'shrub_04', kind: 'shrub', heightM: 0.22,
    bark: [],
    foliage: ['shrub_04'],
    barkTex: '',
    leafTex: '_alpha/shrub_04_diff_1k.png',
    leafAlpha: '_alpha/shrub_04_alpha_1k.png', alpha: 'map',
    foliageMode: 'spray', cardScale: 1.0, cards: 220, shrub: true,
  },
  {
    id: 'dead_log', src: 'dead_tree_trunk_02', kind: 'dead', heightM: 1.06,
    bark: ['dead_tree_trunk_02'],
    foliage: [],
    barkTex: 'dead_tree_trunk_02/textures/dead_tree_trunk_02_diff_1k.jpg',
    leafTex: '', leafAlpha: null, alpha: 'none',
    foliageMode: 'none', barkTarget: 1800,
  },
  {
    id: 'stump', src: 'tree_stump_01', kind: 'dead', heightM: 0.57,
    bark: ['tree_stump_01'],
    foliage: [],
    barkTex: 'tree_stump_01/textures/tree_stump_01_diff_1k.jpg',
    leafTex: '', leafAlpha: null, alpha: 'none',
    foliageMode: 'none', barkTarget: 1600,
  },
];

// ---------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------

// Connected components of a primitive, as triangle-index lists.
function components(prim) {
  const nv = prim.positions.length / 3;
  const par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = i;
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const nTri = prim.indices.length / 3;
  for (let t = 0; t < nTri; t++) {
    uni(prim.indices[t * 3], prim.indices[t * 3 + 1]);
    uni(prim.indices[t * 3 + 1], prim.indices[t * 3 + 2]);
  }
  const map = new Map();
  for (let t = 0; t < nTri; t++) {
    const r = find(prim.indices[t * 3]);
    let a = map.get(r);
    if (!a) map.set(r, a = []);
    a.push(t);
  }
  return [...map.values()];
}

function triArea(P, a, b, c) {
  const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
  const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
  const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
  return 0.5 * Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);
}

// Per-component summary: centroid, extent, area, area-weighted normal, uv rect.
function describeComponents(prim) {
  const P = prim.positions;
  const out = [];
  for (const trisList of components(prim)) {
    const tris = trisList;
    const verts = new Set();
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    let area = 0, nx = 0, ny = 0, nz = 0;
    let umn = [Infinity, Infinity], umx = [-Infinity, -Infinity];
    for (const t of tris) {
      const a = prim.indices[t * 3], b = prim.indices[t * 3 + 1], c = prim.indices[t * 3 + 2];
      verts.add(a); verts.add(b); verts.add(c);
      area += triArea(P, a, b, c);
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
      const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
      nx += e1y * e2z - e1z * e2y;
      ny += e1z * e2x - e1x * e2z;
      nz += e1x * e2y - e1y * e2x;
    }
    let cx = 0, cy = 0, cz = 0;
    for (const v of verts) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      cx += x; cy += y; cz += z;
      if (x < mn[0]) mn[0] = x; if (x > mx[0]) mx[0] = x;
      if (y < mn[1]) mn[1] = y; if (y > mx[1]) mx[1] = y;
      if (z < mn[2]) mn[2] = z; if (z > mx[2]) mx[2] = z;
      if (prim.uvs) {
        const u = prim.uvs[v * 2], w = prim.uvs[v * 2 + 1];
        if (u < umn[0]) umn[0] = u; if (u > umx[0]) umx[0] = u;
        if (w < umn[1]) umn[1] = w; if (w > umx[1]) umx[1] = w;
      }
    }
    const n = Math.hypot(nx, ny, nz) || 1;
    out.push({
      tris,
      area,
      verts,
      centroid: [cx / verts.size, cy / verts.size, cz / verts.size],
      min: mn, max: mx,
      extent: Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]),
      normal: [nx / n, ny / n, nz / n],
      uvMin: umn, uvMax: umx,
    });
  }
  return out;
}

// Deterministic RNG so repeated bakes produce identical files.
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// texture preparation
// ---------------------------------------------------------------------------

// Load an RGBA source image (JPEG opaque or PNG with alpha / separate mask).
function loadRGBA(diffPath, alphaPath) {
  const abs = path.join(RAW, diffPath);
  let img;
  if (/\.jpe?g$/i.test(abs)) img = I.readJPG(abs);
  else img = I.readPNG(abs);
  const data = Buffer.from(img.data);
  if (alphaPath) {
    const a = I.readPNG(path.join(RAW, alphaPath));
    for (let i = 0; i < img.w * img.h; i++) data[i * 4 + 3] = a.data[i * 4];
  }
  return { w: img.w, h: img.h, data };
}

// Downscale to `size` and return RGBA. Alpha is averaged on its own so cutouts
// keep crisp, unfringed edges.
function prepareTex(img, size) {
  if (img.w === size && img.h === size) return img.data;
  return I.resize(img.data, img.w, img.h, size, size);
}

// Split an RGBA buffer into a full-colour RGB buffer and a greyscale alpha
// buffer (both 8-bit, `size` square) — used for the two textures of a leaf
// material when we keep colour and coverage separate.
function packTexForGLB(rgba, w, h) {
  const rgb = Buffer.alloc(w * h * 3);
  const alpha = Buffer.alloc(w * h);
  let opaque = 0;
  for (let i = 0; i < w * h; i++) {
    // Premultiply-free straight alpha; JPEG has no alpha so the colour must be
    // the leaf colour even where alpha is 0.
    rgb[i * 3] = rgba[i * 4];
    rgb[i * 3 + 1] = rgba[i * 4 + 1];
    rgb[i * 3 + 2] = rgba[i * 4 + 2];
    alpha[i] = rgba[i * 4 + 3];
    if (rgba[i * 4 + 3] > 102) opaque++;
  }
  return { rgb, alpha, opaque: opaque / (w * h) };
}

// Largest alpha islands of a leaf atlas: these are the "leaf sprays" that make
// up the canopy. Each becomes one sprite cell of the baked foliage texture.
function findSprayCells(img, maxCells) {
  const { w: W, h: H, data } = img;
  const n = W * H;
  const par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const TH = 100;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (data[i * 4 + 3] < TH) continue;
      if (x + 1 < W && data[(i + 1) * 4 + 3] >= TH) uni(i, i + 1);
      if (y + 1 < H && data[(i + W) * 4 + 3] >= TH) uni(i, i + W);
    }
  }
  const comps = new Map();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (data[i * 4 + 3] < TH) continue;
      const r = find(i);
      let c = comps.get(r);
      if (!c) comps.set(r, c = { px: 0, x0: x, y0: y, x1: x, y1: y });
      c.px++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
    }
  }
  const list = [...comps.values()]
    // the atlas background / bleed sheet spans the whole image — skip it
    .filter((c) => !(c.x0 <= 1 && c.y0 <= 1 && c.x1 >= W - 2 && c.y1 >= H - 2))
    .filter((c) => c.px > 0.002 * n)
    .sort((a, b) => b.px - a.px);
  return list.slice(0, maxCells);
}

// Alpha-composite one sprite onto a square canvas at an arbitrary rotation.
function drawSprite(dst, dstW, dstH, sprite, cx, cy, scale, angle) {
  const sw = sprite.w, sh = sprite.h;
  const dw = Math.max(1, Math.round(sw * scale)), dh = Math.max(1, Math.round(sh * scale));
  const tex = I.resize(sprite.data, sw, sh, dw, dh);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const rad = 0.5 * Math.hypot(dw, dh);
  const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(dstW - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(dstH - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      const u = ca * dx + sa * dy + dw / 2, v = -sa * dx + ca * dy + dh / 2;
      if (u < 0 || v < 0 || u >= dw || v >= dh) continue;
      const si = (Math.floor(v) * dw + Math.floor(u)) * 4;
      const a = tex[si + 3];
      if (a < 8) continue;
      const di = (y * dstW + x) * 4;
      const sa2 = a / 255, da = dst[di + 3] / 255;
      const oa = sa2 + da * (1 - sa2);
      dst[di] = (tex[si] * sa2 + dst[di] * da * (1 - sa2)) / oa;
      dst[di + 1] = (tex[si + 1] * sa2 + dst[di + 1] * da * (1 - sa2)) / oa;
      dst[di + 2] = (tex[si + 2] * sa2 + dst[di + 2] * da * (1 - sa2)) / oa;
      dst[di + 3] = oa * 255;
    }
  }
}

// Build a size x size foliage texture of `cols` x `rows` "leaf sprays". Each
// spray is a handful of source leaves arranged along a twig, so one card shows
// a believable cluster instead of one giant leaf.
function buildFoliageAtlas(img, cells, size, cols, rows, rng, kind) {
  const out = Buffer.alloc(size * size * 4);
  const cw = Math.floor(size / cols), ch = Math.floor(size / rows);
  const sprites = cells.map((c) => {
    const sw = c.x1 - c.x0 + 1, sh = c.y1 - c.y0 + 1;
    return { w: sw, h: sh, data: I.crop(img.data, img.w, c.x0, c.y0, sw, sh) };
  });
  const placed = [];
  const n = Math.min(cells.length, cols * rows);
  for (let k = 0; k < n; k++) {
    const cell = Buffer.alloc(cw * ch * 4);
    // leaves hang from a stem running down the middle of the cell
    const leafCount = 7 + Math.floor(rng() * 5);
    for (let i = 0; i < leafCount; i++) {
      const sp = sprites[Math.floor(rng() * sprites.length)];
      // spread along the vertical stem, alternating sides
      const t = (i + 0.5) / leafCount;
      const side = i % 2 ? 1 : -1;
      const cx = cw * (0.5 + side * (0.10 + 0.22 * rng()));
      const cy = ch * (0.08 + 0.84 * t + (rng() - 0.5) * 0.06);
      const targetH = ch * (0.26 + 0.14 * rng());
      const scale = targetH / sp.h;
      const ang = side * (0.5 + 0.7 * rng()) + (rng() - 0.5) * 0.4;
      drawSprite(cell, cw, ch, sp, cx, cy, scale, ang);
    }
    // stem
    for (let y = Math.round(ch * 0.02); y < ch * 0.99; y++) {
      for (let x = Math.round(cw * 0.495); x <= Math.round(cw * 0.505); x++) {
        const di = (y * cw + x) * 4;
        if (cell[di + 3] < 200) { cell[di] = 96; cell[di + 1] = 78; cell[di + 2] = 52; cell[di + 3] = 255; }
      }
    }
    const gx = (k % cols) * cw, gy = Math.floor(k / cols) * ch;
    let opaque = 0;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const si = (y * cw + x) * 4, di = ((gy + y) * size + gx + x) * 4;
        out[di] = cell[si]; out[di + 1] = cell[si + 1];
        out[di + 2] = cell[si + 2]; out[di + 3] = cell[si + 3];
        if (cell[si + 3] > 102) opaque++;
      }
    }
    placed.push({
      // UV rect of this cell inside the packed atlas (glTF v is bottom-up)
      u0: gx / size, u1: (gx + cw) / size,
      v0: 1 - (gy + ch) / size, v1: 1 - gy / size,
      coverage: opaque / (cw * ch),
    });
  }
  return { data: out, cells: placed };
}

// ---------------------------------------------------------------------------
// foliage synthesis
// ---------------------------------------------------------------------------
// Every source leaf component is a small, nearly flat spray. We keep a thinned
// subset (stratified on a 3D grid so the canopy silhouette survives) and replace
// each survivor with two crossed quads sized to the spray's real area, textured
// with one of the packed sprites.
function buildFoliage(cfg, prims, atlas, rng) {
  // Primitive node transforms are already applied by enumeratePrimitives, but a
  // model may hold several instances side by side (saplings, shrubs). `nodes`
  // in the config selects one; otherwise a vertical-cut split is used.
  const samples = [];
  for (const prim of prims) {
    for (const c of describeComponents(prim)) {
      if (c.extent < 0.012) continue;          // degenerate shards
      if (c.centroid[1] < -0.02) continue;      // buried cards
      samples.push(c);
    }
  }
  if (!samples.length) return { positions: new Float32Array(0), uvs: new Float32Array(0), indices: new Uint32Array(0), cards: 0, keptArea: 0, totalArea: 0 };

  const totalArea = samples.reduce((s, c) => s + c.area, 0);
  const target = Math.min(cfg.cards, samples.length);

  // Stratified thinning: bucket on a grid sized so the mean occupancy is ~1 for
  // the requested card count, keep the largest card in each bucket first.
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const s of samples) {
    for (let k = 0; k < 3; k++) {
      if (s.centroid[k] < mn[k]) mn[k] = s.centroid[k];
      if (s.centroid[k] > mx[k]) mx[k] = s.centroid[k];
    }
  }
  const vol = Math.max(1e-6, (mx[0] - mn[0]) * (mx[1] - mn[1]) * (mx[2] - mn[2]));
  const cell = Math.cbrt(vol / target);
  const buckets = new Map();
  for (const s of samples) {
    const ix = Math.floor((s.centroid[0] - mn[0]) / cell);
    const iy = Math.floor((s.centroid[1] - mn[1]) / cell);
    const iz = Math.floor((s.centroid[2] - mn[2]) / cell);
    const key = ix + ',' + iy + ',' + iz;
    let b = buckets.get(key);
    if (!b) buckets.set(key, b = { best: s, area: 0, count: 0 });
    b.area += s.area;
    b.count++;
    if (s.area > b.best.area) b.best = s;
  }
  // If the buckets overshoot the target (non-uniform density), take the
  // highest-area buckets. If they undershoot, top up from the discard pile.
  const bucketList = [...buckets.values()].sort((a, b) => b.area - a.area);
  const kept = [];
  for (const b of bucketList) {
    if (kept.length >= target) break;
    kept.push(b.best);
  }
  if (kept.length < target) {
    const have = new Set(kept);
    const rest = samples.filter((s) => !have.has(s)).sort((a, b) => b.area - a.area);
    for (const s of rest) {
      if (kept.length >= target) break;
      kept.push(s);
    }
  }

  const nCells = atlas.cells.length;
  const pickSprite = () => atlas.cells[Math.min(nCells - 1, Math.floor(rng() * nCells))];
  // coverage of a typical sprite; a card of nominal area A shows roughly
  // A * coverage of opaque leaf pixels, so inflate A to match source foliage
  const meanCoverage = atlas.cells.reduce((s, c) => s + c.coverage, 0) / Math.max(1, nCells);

  // Card size comes from the TOTAL source leaf area divided over the kept
  // cards. Sizing each card from its own source area instead would shrink the
  // canopy by the thinning factor and leave a see-through tree.
  const cardSide = Math.sqrt(totalArea / Math.max(1, kept.length * meanCoverage)) * cfg.cardScale;

  const pos = [], uv = [], idx = [];
  const keptArea = kept.reduce((s, c) => s + c.area, 0);
  for (const c of kept) {
    // double-sided crossed quads: 2 quads x 2 tris = 4 tris per card
    const side = cardSide * (0.75 + 0.5 * rng());
    const half = side / 2;
    const sprite = pickSprite(1);
    const u0 = sprite.u0, u1 = sprite.u1, v0 = sprite.v0, v1 = sprite.v1;
    const [cx, cy, cz] = c.centroid;
    // rotate the card around Y so crossed planes face different directions
    const a = rng() * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a);
    // plane axes: horizontal (rotated) and vertical, tilted slightly so cards
    // are not perfectly axis-aligned billboards
    const tilt = (rng() - 0.5) * 0.5;
    const base = pos.length / 3;
    const ax = ca * half, az = sa * half;              // quad A spans X
    const bx = -sa * half, bz = ca * half;             // quad B spans Z
    const hy = half * Math.cos(tilt);
    // quad A
    pos.push(cx - ax, cy - hy, cz - az, cx + ax, cy - hy, cz + az,
             cx + ax, cy + hy, cz + az, cx - ax, cy + hy, cz - az);
    // quad B
    pos.push(cx - bx, cy - hy, cz - bz, cx + bx, cy - hy, cz + bz,
             cx + bx, cy + hy, cz + bz, cx - bx, cy + hy, cz - bz);
    for (let q = 0; q < 2; q++) {
      const o = base + q * 4;
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  return {
    positions: new Float32Array(pos),
    uvs: new Float32Array(uv),
    indices: new Uint32Array(idx),
    cards: kept.length,
    cardSide,
    keptArea, totalArea,
  };
}

// ---------------------------------------------------------------------------
// bark build: merge, clean, UV-bake, decimate
// ---------------------------------------------------------------------------
function buildBark(cfg, prims, targetTris) {
  const pos = [], uv = [];
  let sourceTris = 0;
  // Gather every bark component once; the extent / flatness filters below are
  // applied to this list at several thresholds without redoing union-find.
  const allComps = [];
  for (const prim of prims) {
    const base = pos.length / 3;
    for (let v = 0; v < prim.positions.length; v++) pos.push(prim.positions[v]);
    // Bake KHR_texture_transform into UV0 so the single output material can use
    // one plain texture with REPEAT wrapping.
    const bb = prim.material && prim.material.pbrMetallicRoughness &&
      prim.material.pbrMetallicRoughness.baseColorTexture;
    const tf = bb && bb.extensions && bb.extensions.KHR_texture_transform;
    const off = tf && tf.offset ? tf.offset : [0, 0];
    const scl = tf && tf.scale ? tf.scale : [1, 1];
    // Some materials sample TEXCOORD_1 (tree_small_02 branches), so pick the
    // UV set the base colour actually reads before baking the transform in.
    const uvSrc = (bb && bb.texCoord === 1 && prim.uvs1) ? prim.uvs1 : prim.uvs;
    for (let v = 0; v < prim.positions.length / 3; v++) {
      uv.push(uvSrc[v * 2] * scl[0] + off[0], uvSrc[v * 2 + 1] * scl[1] + off[1]);
    }
    sourceTris += prim.tris;
    for (const c of describeComponents(prim)) {
      // Drop base rocks and ground discs: flat pieces lying at the tree's foot.
      // (A fallen log is flat too, so dead wood sets barkKeepAll.)
      const width = Math.max(c.max[0] - c.min[0], c.max[2] - c.min[2]);
      const flat = (c.max[1] - c.min[1]) / Math.max(1e-6, width);
      if (!cfg.barkKeepAll && flat < 0.35 && c.centroid[1] < 0.1) continue;
      const triIdx = new Uint32Array(c.tris.length * 3);
      for (let i = 0; i < c.tris.length; i++) {
        const t = c.tris[i];
        triIdx[i * 3] = base + prim.indices[t * 3];
        triIdx[i * 3 + 1] = base + prim.indices[t * 3 + 1];
        triIdx[i * 3 + 2] = base + prim.indices[t * 3 + 2];
      }
      allComps.push({ extent: c.extent, idx: triIdx });
    }
  }
  const P = new Float32Array(pos);
  const U = new Float32Array(uv);

  // meshoptimizer cannot merge disconnected islands, so a cloud of stubby
  // twigs sets a hard floor on the triangle count. Raise the minimum component
  // size only until the merged mesh is small enough for the simplifier to
  // work with (a few times the target); going further would delete the branch
  // structure the silhouette depends on.
  const thresholds = cfg.barkThresholds ||
    [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.6, 0.75, 1.0];
  const mergeCap = cfg.barkMergeCap || Math.max(20000, targetTris * 20);
  let chosen = thresholds[0], chosenIdx = null;
  for (const th of thresholds) {
    const keep = allComps.filter((c) => c.extent >= th);
    const n = keep.reduce((s, c) => s + c.idx.length / 3, 0);
    chosen = th; chosenIdx = keep;
    if (n <= mergeCap) break;
  }
  const keptComps = chosenIdx;
  const mergedTris = keptComps.reduce((s, c) => s + c.idx.length / 3, 0);
  let IDX = new Uint32Array(mergedTris * 3);
  let at = 0;
  for (const c of keptComps) { IDX.set(c.idx, at); at += c.idx.length; }

  let report = { merged: mergedTris, after: mergedTris, error: 0, threshold: chosen };
  if (targetTris && IDX.length / 3 > targetTris) {
    // meshoptimizer's `simplify` returns indices into the ORIGINAL vertex set,
    // so UVs and positions stay valid. Raise the error bound until the target
    // is met, then compact the mesh.
    let best = null;
    for (const err of [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.4, 1.0]) {
      const [out, e] = Meshopt.simplify(IDX, P, 3, targetTris * 3, err, []);
      best = { out, e, err };
      if (out.length / 3 <= targetTris) break;
    }
    IDX = best.out;
    report = { merged: mergedTris, after: IDX.length / 3, error: best.e, threshold: chosen };
  }
  // Compact: drop vertices no triangle references, so the GLB stays small.
  const used = new Int32Array(P.length / 3).fill(-1);
  const newP = [], newU = [], newIdx = new Uint32Array(IDX.length);
  for (let i = 0; i < IDX.length; i++) {
    const v = IDX[i];
    if (used[v] < 0) {
      used[v] = newP.length / 3;
      newP.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      newU.push(U[v * 2], U[v * 2 + 1]);
    }
    newIdx[i] = used[v];
  }
  return {
    positions: new Float32Array(newP),
    uvs: new Float32Array(newU),
    indices: newIdx,
    sourceTris, simplify: report, compsKept: keptComps.length,
  };
}

// ---------------------------------------------------------------------------
// normalisation and GLB assembly
// ---------------------------------------------------------------------------

// Translate so the trunk base sits at the origin and scale so the tree is
// exactly 1 unit tall. Both meshes of a species share one transform.
function makeNormaliser(parts) {
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    for (let v = 0; v < p.positions.length; v += 3) {
      for (let k = 0; k < 3; k++) {
        const val = p.positions[v + k];
        if (val < mn[k]) mn[k] = val;
        if (val > mx[k]) mx[k] = val;
      }
    }
  }
  const height = mx[1] - mn[1];
  // centre on the trunk footprint (bark mesh if present) in XZ, not on the
  // canopy, so the pivot lines up with the visible trunk
  const foot = parts[0];
  let fx = 0, fz = 0, fn = 0;
  for (let v = 0; v < foot.positions.length; v += 3) {
    if (foot.positions[v + 1] < mn[1] + height * 0.08) {
      fx += foot.positions[v]; fz += foot.positions[v + 2]; fn++;
    }
  }
  const cx = fn ? fx / fn : (mn[0] + mx[0]) / 2;
  const cz = fn ? fz / fn : (mn[2] + mx[2]) / 2;
  const scale = 1 / height;
  return {
    height, scale, minY: mn[1],
    apply(positions) {
      const out = new Float32Array(positions.length);
      for (let v = 0; v < positions.length; v += 3) {
        out[v] = (positions[v] - cx) * scale;
        out[v + 1] = (positions[v + 1] - mn[1]) * scale;
        out[v + 2] = (positions[v + 2] - cz) * scale;
      }
      return out;
    },
  };
}

// Compute smooth vertex normals (area-weighted), since decimation drops them.
function computeNormals(positions, indices) {
  const n = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const e1x = positions[b] - positions[a], e1y = positions[b + 1] - positions[a + 1], e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a], e2y = positions[c + 1] - positions[a + 1], e2z = positions[c + 2] - positions[a + 2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    n[a] += nx; n[a + 1] += ny; n[a + 2] += nz;
    n[b] += nx; n[b + 1] += ny; n[b + 2] += nz;
    n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

// Flat normals per quad (each quad is its own 4-vertex island), so leaf cards
// read as two crisp planes instead of a smooth blob.
function flatQuadNormals(positions, indices) {
  const n = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const e1x = positions[b] - positions[a], e1y = positions[b + 1] - positions[a + 1], e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a], e2y = positions[c + 1] - positions[a + 1], e2z = positions[c + 2] - positions[a + 2];
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const v of [a, b, c]) { n[v] = nx; n[v + 1] = ny; n[v + 2] = nz; }
  }
  return n;
}

// Assemble a single-file GLB.
//   meshes: [{ positions, normals, uvs, indices, material }]
//   materials: [{ name, alphaMode, alphaCutoff, doubleSided, baseColorTex }]
//   images: [{ name, mimeType, data }]
function writeGLB(file, meshes, materials, images) {
  const bin = [];
  let offset = 0;
  const pad4 = (n) => (4 - (n % 4)) % 4;
  const push = (buf) => {
    const pad = pad4(offset);
    if (pad) { bin.push(Buffer.alloc(pad)); offset += pad; }
    const view = { bufferView: undefined };
    const at = offset;
    bin.push(buf);
    offset += buf.length;
    return { at, length: buf.length };
  };

  const bufferViews = [];
  const accessors = [];
  const addAccessor = (array, componentType, type, count, target, minMax) => {
    const buf = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    const { at, length } = push(buf);
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: length, ...(target ? { target } : {}) });
    const a = { bufferView: bufferViews.length - 1, componentType, count, type };
    if (minMax) { a.min = minMax.min; a.max = minMax.max; }
    accessors.push(a);
    return accessors.length - 1;
  };

  const gltfMeshes = [];
  for (const m of meshes) {
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < m.positions.length; v += 3) {
      for (let k = 0; k < 3; k++) {
        const val = m.positions[v + k];
        if (val < mn[k]) mn[k] = val;
        if (val > mx[k]) mx[k] = val;
      }
    }
    const posAcc = addAccessor(m.positions, 5126, 'VEC3', m.positions.length / 3, 34962, { min: mn, max: mx });
    const nrmAcc = addAccessor(m.normals, 5126, 'VEC3', m.normals.length / 3, 34962);
    const uvAcc = addAccessor(m.uvs, 5126, 'VEC2', m.uvs.length / 2, 34962);
    const idxAcc = addAccessor(m.indices, 5125, 'SCALAR', m.indices.length, 34963);
    gltfMeshes.push({
      name: m.name,
      primitives: [{
        attributes: { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc },
        indices: idxAcc,
        material: m.material,
      }],
    });
  }

  const gltfImages = images.map((im, i) => {
    const { at, length } = push(im.data);
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: length });
    return { name: im.name, mimeType: im.mimeType, bufferView: bufferViews.length - 1 };
  });
  const sampler = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];

  const gltf = {
    asset: { version: '2.0', generator: 'gta-web bake_trees.js' },
    scene: 0,
    scenes: [{ nodes: meshes.map((_, i) => i) }],
    nodes: meshes.map((m, i) => ({ mesh: i, name: m.name })),
    meshes: gltfMeshes,
    materials,
    images: gltfImages,
    textures: gltfImages.map((_, i) => ({ sampler: 0, source: i })),
    samplers: sampler,
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  };

  let json = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jpad = pad4(json.length);
  if (jpad) json = Buffer.concat([json, Buffer.alloc(jpad, 0x20)]);
  const binBuf = Buffer.concat(bin);
  const bpad = pad4(binBuf.length);
  const binOut = bpad ? Buffer.concat([binBuf, Buffer.alloc(bpad)]) : binBuf;

  const total = 12 + 8 + json.length + 8 + binOut.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(json.length, 0);
  jsonHdr.writeUInt32LE(0x4e4f534a, 4); // 'JSON'
  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binOut.length, 0);
  binHdr.writeUInt32LE(0x004e4942, 4); // 'BIN\0'
  fs.writeFileSync(file, Buffer.concat([header, jsonHdr, json, binHdr, binOut]));
  return total;
}

// JPEG encode into a GLB buffer (jpeg-js writes a Buffer).
function encodeJPEG(rgba, w, h, quality) {
  const jpeg = require('jpeg-js');
  const out = jpeg.encode({ data: Buffer.from(rgba), width: w, height: h }, quality);
  return Buffer.from(out.data);
}

// ---------------------------------------------------------------------------
// per-species bake
// ---------------------------------------------------------------------------
async function bakeSpecies(cfg, diag) {
  const t0 = Date.now();
  const src = T.loadSource(cfg.src, ROOT);
  const opts = { normals: true };
  if (cfg.nodes) opts.onlyNodes = cfg.nodes;
  const prims = T.enumeratePrimitives(src, opts);
  const barkPrims = cfg.bark.length ? prims.filter((p) => cfg.bark.includes(p.materialName)) : [];
  const leafPrims = cfg.foliage.length ? prims.filter((p) => cfg.foliage.includes(p.materialName)) : [];

  const log = [];
  const say = (s) => { log.push(s); if (diag) console.log('  ' + s); };

  // --- textures ---------------------------------------------------------
  const TEX = 512;
  let barkImg = null, leafImg = null, atlas = null;
  if (barkPrims.length) {
    barkImg = loadRGBA(cfg.barkTex, null);
    say(`bark tex ${barkImg.w}x${barkImg.h}`);
  }
  if (leafPrims.length) {
    leafImg = loadRGBA(cfg.leafTex, cfg.leafAlpha || null);
    const cells = findSprayCells(leafImg, 16);
    say(`leaf atlas ${leafImg.w}x${leafImg.h} -> ${cells.length} spray cells ` +
      cells.map((c) => `${c.x1 - c.x0 + 1}x${c.y1 - c.y0 + 1}`).join(' '));
    const n = cells.length;
    const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
    atlas = buildFoliageAtlas(leafImg, cells, TEX, cols, rows,
      makeRng(9001 + cfg.id.length), cfg.kind);
    atlas.grid = `${cols}x${rows}`;
    say(`packed foliage ${atlas.grid} coverage ` +
      atlas.cells.map((c) => (100 * c.coverage).toFixed(0) + '%').join(' '));
  }

  // --- geometry ---------------------------------------------------------
  const rng = makeRng(cfg.id.length * 7919 + cfg.src.length * 104729);
  const bark = barkPrims.length ? buildBark(cfg, barkPrims, cfg.barkTarget) : null;
  if (bark) {
    say(`bark source ${bark.sourceTris} tris -> merged ${bark.simplify.merged} -> ` +
      `${bark.indices.length / 3} tris (${bark.compsKept} comps from ${bark.simplify.threshold} m, ` +
      `simplify error ${bark.simplify.error.toFixed(3)})`);
  }
  const foliage = leafPrims.length ? buildFoliage(cfg, leafPrims, atlas, rng) : null;
  if (foliage) {
    say(`foliage ${foliage.cards} cards, ${foliage.indices.length / 3} tris, ` +
      `area kept ${(100 * foliage.keptArea / Math.max(1e-6, foliage.totalArea)).toFixed(1)}% of source`);
  }

  // --- normalise --------------------------------------------------------
  // Parts order matters: the normaliser uses the first part (bark) for the
  // trunk-footprint pivot.
  const parts = [];
  if (bark) parts.push(bark);
  if (foliage) parts.push(foliage);
  if (!parts.length) throw new Error(cfg.id + ': nothing to bake');
  const norm = makeNormaliser(parts);

  const meshes = [];
  const materials = [];
  const images = [];
  const texRefs = {};

  if (bark) {
    const P = norm.apply(bark.positions);
    const U = bark.uvs;
    const I_ = bark.indices;
    const N = computeNormals(P, I_);
    // The baked transform makes the atlas sample with REPEAT, so the bark
    // texture must be a plain opaque albedo. JPEG keeps it small.
    const rgba = prepareTex(barkImg, TEX);
    const jpg = encodeJPEG(rgba, TEX, TEX, 82);
    images.push({ name: 'bark', mimeType: 'image/jpeg', data: jpg });
    if (cfg.dumpTextures) fs.writeFileSync(path.join(ROOT, `tmp_tex_${cfg.id}_bark.jpg`), jpg);
    materials.push({
      name: cfg.id + '_bark',
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        metallicFactor: 0,
        roughnessFactor: 0.9,
      },
      doubleSided: true,
    });
    meshes.push({ name: cfg.id + '_bark', positions: P, normals: N, uvs: U, indices: I_, material: 0 });
  }

  if (foliage) {
    const P = norm.apply(foliage.positions);
    const U = foliage.uvs;
    const I_ = foliage.indices;
    const N = flatQuadNormals(P, I_);
    // Foliage albedo keeps its alpha channel (PNG), and the material uses MASK
    // so instancing needs no transparency sorting. JPEG would lose the cutout.
    const png = I.encodePNG(TEX, TEX, atlas.data);
    if (cfg.dumpTextures) fs.writeFileSync(path.join(ROOT, `tmp_tex_${cfg.id}_foliage.png`), png);
    const texIndex = images.length;
    images.push({ name: 'foliage', mimeType: 'image/png', data: png });
    const matIndex = materials.length;
    materials.push({
      name: cfg.id + '_leaves',
      pbrMetallicRoughness: {
        baseColorTexture: { index: texIndex },
        metallicFactor: 0,
        roughnessFactor: 1,
      },
      alphaMode: 'MASK',
      alphaCutoff: 0.4,
      doubleSided: true,
    });
    meshes.push({ name: cfg.id + '_leaves', positions: P, normals: N, uvs: U, indices: I_, material: matIndex });
  }

  const tris = meshes.reduce((s, m) => s + m.indices.length / 3, 0);
  say(`total ${tris} tris, height ${norm.height.toFixed(2)} m -> scaled to 1.0`);

  if (diag) return { cfg, tris, bark, foliage, norm, meshes, materials, images, log, ms: Date.now() - t0 };

  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, cfg.id + '.glb');
  const size = writeGLB(file, meshes, materials, images);
  const ms = Date.now() - t0;
  console.log(`OK ${cfg.id.padEnd(18)} ${String(tris).padStart(5)} tris  ${(size / 1048576).toFixed(2)} MB  ${ms} ms`);
  return {
    entry: {
      id: cfg.id,
      file: cfg.id + '.glb',
      species: cfg.src,
      kind: cfg.kind,
      heightM: cfg.heightM,
      tris,
      materials: materials.length,
      sizeBytes: size,
    },
    cfg, tris, size,
  };
}

function rgbaFromRGB(rgb, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    out[i * 4] = rgb[i * 3]; out[i * 4 + 1] = rgb[i * 3 + 1]; out[i * 4 + 2] = rgb[i * 3 + 2]; out[i * 4 + 3] = 255;
  }
  return out;
}
function grayToRGBA(g, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = g[i]; out[i * 4 + 3] = 255; }
  return out;
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
(async () => {
  await Meshopt.ready;
  const args = process.argv.slice(2);
  const diag = args.includes('--diag');
  const onlyArg = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
  const only = onlyArg ? new Set(onlyArg.split(',')) : null;
  const list = SPECIES.filter((s) => !only || only.has(s.id));
  if (!list.length) { console.error('no species matched'); process.exit(1); }

  if (!diag) fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  for (const cfg of list) {
    try {
      const r = await bakeSpecies(cfg, diag);
      results.push(r);
    } catch (e) {
      console.error(`FAIL ${cfg.id}: ${e.message}`);
    }
  }
  if (diag) return;

  // Merge with any existing manifest so baking a subset never drops species.
  const manifestPath = path.join(OUT, 'manifest.json');
  let manifest = { trees: [] };
  if (fs.existsSync(manifestPath)) {
    try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { manifest = { trees: [] }; }
  }
  for (const r of results) {
    const at = manifest.trees.findIndex((t) => t.id === r.entry.id);
    if (at >= 0) manifest.trees[at] = r.entry; else manifest.trees.push(r.entry);
  }
  manifest.trees.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`\nmanifest: ${manifest.trees.length} trees -> ${manifestPath}`);
})();