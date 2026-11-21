// Prototype: build a "leaf spray" cluster texture (512x512 RGBA) from the
// sprite cells found in a Poly Haven foliage atlas, arranged along a stem.
const I = require('./tree_img.js');
const [diffPath, alphaPath, outPath, kindArg] = process.argv.slice(2);
const kind = kindArg || 'broadleaf';
const S = 512;

const D = I.readPNG(diffPath);
const A = alphaPath ? I.readPNG(alphaPath) : null;
const W = D.w, H = D.h;
const n = W * H;
const src = Buffer.alloc(n * 4);
for (let i = 0; i < n; i++) {
  src[i * 4] = D.data[i * 4];
  src[i * 4 + 1] = D.data[i * 4 + 1];
  src[i * 4 + 2] = D.data[i * 4 + 2];
  src[i * 4 + 3] = A ? A.data[i * 4] : D.data[i * 4 + 3];
}
// sprite cells = connected components of alpha > 100
const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
const TH = 100;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x;
  if (src[i * 4 + 3] < TH) continue;
  if (x + 1 < W && src[(i + 1) * 4 + 3] >= TH) uni(i, i + 1);
  if (y + 1 < H && src[(i + W) * 4 + 3] >= TH) uni(i, i + W);
}
const comps = new Map();
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x;
  if (src[i * 4 + 3] < TH) continue;
  const r = find(i);
  let c = comps.get(r);
  if (!c) comps.set(r, c = { px: 0, x0: x, y0: y, x1: x, y1: y });
  c.px++;
  if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
  if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
}
let cells = [...comps.values()].filter(c => c.px > 400);
// discard cells that are the atlas background (touch all 4 edges / huge)
cells = cells.filter(c => !(c.x0 === 0 && c.y0 === 0 && c.x1 === W - 1 && c.y1 === H - 1));
cells.sort((a, b) => b.px - a.px);
console.log('cells', cells.length, cells.slice(0, 12).map(c => `${c.x1 - c.x0 + 1}x${c.y1 - c.y0 + 1}`).join(' '));

// alpha-composite a sprite onto the canvas with rotation about its centre
function drawSprite(dst, sp, cx, cy, scale, angle) {
  const sw = sp.w, sh = sp.h;
  const dw = Math.max(1, Math.round(sw * scale)), dh = Math.max(1, Math.round(sh * scale));
  const tex = I.resize(sp.data, sw, sh, dw, dh);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const rad = 0.5 * Math.hypot(dw, dh);
  const x0 = Math.floor(cx - rad), x1 = Math.ceil(cx + rad);
  const y0 = Math.floor(cy - rad), y1 = Math.ceil(cy + rad);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x - cx, dy = y - cy;
    const u = ca * dx + sa * dy + dw / 2, v = -sa * dx + ca * dy + dh / 2;
    if (u < 0 || v < 0 || u >= dw || v >= dh) continue;
    const si = (Math.floor(v) * dw + Math.floor(u)) * 4;
    const a = tex[si + 3];
    if (!a) continue;
    if (x < 0 || y < 0 || x >= S || y >= S) continue;
    const di = (y * S + x) * 4;
    const sa2 = a / 255, da = dst[di + 3] / 255;
    const oa = sa2 + da * (1 - sa2);
    dst[di] = (tex[si] * sa2 + dst[di] * da * (1 - sa2)) / (oa || 1);
    dst[di + 1] = (tex[si + 1] * sa2 + dst[di + 1] * da * (1 - sa2)) / (oa || 1);
    dst[di + 2] = (tex[si + 2] * sa2 + dst[di + 2] * da * (1 - sa2)) / (oa || 1);
    dst[di + 3] = oa * 255;
  }
}

function cropCell(c) {
  const sw = c.x1 - c.x0 + 1, sh = c.y1 - c.y0 + 1;
  const b = Buffer.alloc(sw * sh * 4);
  for (let y = 0; y < sh; y++) {
    src.copy(b, y * sw * 4, ((c.y0 + y) * W + c.x0) * 4, ((c.y0 + y) * W + c.x0 + sw) * 4);
  }
  return { data: b, w: sw, h: sh };
}

// deterministic RNG
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

const out = Buffer.alloc(S * S * 4); // transparent
if (kind === 'conifer') {
  // Conifer: overlay several needle twigs radiating from a central stem.
  const pick = cells.slice(0, Math.min(cells.length, 40));
  const count = 22;
  for (let k = 0; k < count; k++) {
    const c = pick[Math.floor(rnd() * pick.length)];
    const sp = cropCell(c);
    const ang = -Math.PI / 2 + (rnd() - 0.5) * 2.6;
    const dist = 0.10 + 0.34 * rnd();
    const cx = S * (0.5 + Math.cos(ang) * dist);
    const cy = S * (0.55 + Math.sin(ang) * dist);
    // scale so the long axis of the sprite is 35-70% of the canvas
    const scale = (0.35 + 0.35 * rnd()) * S / Math.max(sp.w, sp.h);
    drawSprite(out, sp, cx, cy, scale, ang + Math.PI / 2 + (rnd() - 0.5) * 0.9);
  }
} else {
  // Broadleaf: leaves hanging from a central twig, top-to-bottom.
  const pick = cells.slice(0, Math.min(cells.length, 30));
  const cols = 4, rows = 5;
  for (let r = 0; r < rows; r++) {
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      const c = pick[Math.floor(rnd() * pick.length)];
      const sp = cropCell(c);
      const u = (cIdx + 0.5 + (rnd() - 0.5) * 0.7) / cols;
      const v = (r + 0.55 + (rnd() - 0.5) * 0.4) / rows;
      const cx = S * u, cy = S * v;
      const targetH = S * (0.34 + 0.12 * rnd());
      const scale = targetH / sp.h;
      drawSprite(out, sp, cx, cy, scale, (rnd() - 0.5) * 1.1);
    }
  }
  // central stem
  for (let y = Math.round(S * 0.03); y < S * 0.98; y++) {
    for (let x = Math.round(S * 0.495); x <= Math.round(S * 0.505); x++) {
      const di = (y * S + x) * 4;
      out[di] = 92; out[di + 1] = 74; out[di + 2] = 48; out[di + 3] = 255;
    }
  }
}
// preview over grey
const prev = Buffer.alloc(S * S * 4);
for (let i = 0; i < S * S; i++) {
  const a = out[i * 4 + 3] / 255;
  prev[i * 4] = out[i * 4] * a + 200 * (1 - a);
  prev[i * 4 + 1] = out[i * 4 + 1] * a + 200 * (1 - a);
  prev[i * 4 + 2] = out[i * 4 + 2] * a + 200 * (1 - a);
  prev[i * 4 + 3] = 255;
}
let opaque = 0;
for (let i = 0; i < S * S; i++) if (out[i * 4 + 3] > 102) opaque++;
console.log('opaque coverage %', (100 * opaque / (S * S)).toFixed(1));
I.savePNG(outPath, S, S, prev);
