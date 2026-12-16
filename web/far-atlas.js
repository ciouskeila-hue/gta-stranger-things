// R13 far-house atlas bake (LOD1 GLBs, shown past 70 m). Pure JS, no deps (offline-testable:
// combat_overhaul/outdoor_aaa/far_atlas_r13.mjs runs the same code on the shipped LOD1 atlases).
//
// Why: every Tripo LOD1 is ONE mesh / ONE material / ONE baked atlas. The runtime wall hook keys window panes on
// b - r of the sampled texel, but at 70-230 m the 512 atlas is sampled at mip 3-5, where each pane is averaged with its
// white trim and its UV-island neighbours -> the key misses and far windows stay a white grid; roofs are one smooth
// brown island whose shingle detail is sub-texel -> a flat brown card. Shader keys cannot recover what the mip chain
// has already averaged away, so the fix is baked into the atlas itself (full resolution, before the 512 downscale):
//   walls: pane texels (cool light-grey glass: linear b - r > 0.022, luma > 0.12) -> dark glass with a per-pane
//          reflection / room value; neutral white trim within 3 texels of a pane -> grey (frames, not paper)
//   roofs: (sloped triangles, 0.35 < |ny| < 0.93) height-based shingle courses + tab noise + patch mottling +
//          eave / ridge darkening + a fixed per-slope (normal azimuth) value step, so the two faces of a gable differ
// Classification comes from rasterising the mesh triangles into atlas space (face normal + interpolated height), so
// painted siding / roof never keys by colour alone. Near LOD0 atlases are never touched.
const lin = new Float32Array(256);
for (let i = 0; i < 256; i++) { const v = i / 255; lin[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
const enc = v => { v = v <= 0 ? 0 : v >= 1 ? 1 : v; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vnoise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
};

// geo: { pos: Float32Array (xyz), uv: Float32Array (uv, glTF top-left), index: Uint16/32Array | null }
// px: RGBA bytes (sRGB) of the base-colour atlas, modified in place. Returns stats.
export function bakeFarAtlas(px, w, h, geo, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { pos, uv } = geo, idx = geo.index;
  const nTri = (idx ? idx.length : pos.length / 3) / 3;
  const cls = new Uint8Array(w * h);        // 0 none, 1 wall, 2 roof, 3 flat
  const hgt = new Float32Array(w * h);      // local y at the texel
  const az = new Uint8Array(w * h);         // roof slope azimuth bucket (0..7)
  let yLo = Infinity, yHi = -Infinity;
  for (let i = 1; i < pos.length; i += 3) { if (pos[i] < yLo) yLo = pos[i]; if (pos[i] > yHi) yHi = pos[i]; }
  const span = Math.max(1e-4, yHi - yLo);
  let roofYLo = Infinity, roofYHi = -Infinity;
  for (let t = 0; t < nTri; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az0 = pos[a * 3 + 2], bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2], cx = pos[c * 3], cy = pos[c * 3 + 1], cz = pos[c * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az0, e2x = cx - ax, e2y = cy - ay, e2z = cz - az0;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    if (Math.hypot(nx, ny, nz) < 1e-12) continue;
    const N = geo.nrm;
    if (N) {   // shipped vertex normals: immune to the triangle winding
      const sx = N[a * 3] + N[b * 3] + N[c * 3], sy = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], sz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
      if (sx * nx + sy * ny + sz * nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      if (Math.hypot(sx, sy, sz) > 1e-6) { nx = sx; ny = sy; nz = sz; }
    }
    const nl = Math.hypot(nx, ny, nz);
    const any = Math.abs(ny) / nl;
    const k = any < 0.35 ? 1 : any < 0.93 && ny > 0 ? 2 : 3;
    if (k === 2) { roofYLo = Math.min(roofYLo, ay, by, cy); roofYHi = Math.max(roofYHi, ay, by, cy); }
    const azb = k === 2 ? (Math.round((Math.atan2(nz, nx) / (Math.PI * 2) + 1) * 8) % 8) : 0;
    // texel-space triangle
    const u0 = uv[a * 2] * w - 0.5, v0 = uv[a * 2 + 1] * h - 0.5, u1 = uv[b * 2] * w - 0.5, v1 = uv[b * 2 + 1] * h - 0.5, u2 = uv[c * 2] * w - 0.5, v2 = uv[c * 2 + 1] * h - 0.5;
    const den = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2);
    if (Math.abs(den) < 1e-9) continue;
    // 1-texel conservative pad so island borders (sampled by bilinear / mips) get the same class
    const x0 = Math.max(0, Math.floor(Math.min(u0, u1, u2) - 1)), x1 = Math.min(w - 1, Math.ceil(Math.max(u0, u1, u2) + 1));
    const y0 = Math.max(0, Math.floor(Math.min(v0, v1, v2) - 1)), y1 = Math.min(h - 1, Math.ceil(Math.max(v0, v1, v2) + 1));
    const pad = 1.0 / Math.max(1e-6, Math.sqrt(Math.abs(den)));   // ~1 texel in barycentric units
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const l0 = ((v1 - v2) * (x - u2) + (u2 - u1) * (y - v2)) / den, l1 = ((v2 - v0) * (x - u2) + (u0 - u2) * (y - v2)) / den, l2 = 1 - l0 - l1;
      if (l0 < -pad || l1 < -pad || l2 < -pad) continue;
      const i = y * w + x, inside = l0 >= 0 && l1 >= 0 && l2 >= 0;
      if (cls[i] && !inside) continue;   // padding never overwrites a real hit
      cls[i] = k; hgt[i] = l0 * ay + l1 * by + l2 * cy; az[i] = azb;
    }
  }
  // ---- pane key (walls only)
  const pane = new Uint8Array(w * h);
  let nWall = 0, nRoof = 0, nPane = 0, nTrim = 0, nSiding = 0, nRoofKnee = 0;
  const lumBefore = { wall: 0, roof: 0, pane: 0 }, lumAfter = { wall: 0, roof: 0, pane: 0 };
  const L = i => 0.2126 * lin[px[i * 4]] + 0.7152 * lin[px[i * 4 + 1]] + 0.0722 * lin[px[i * 4 + 2]];
  // wall charts (4-connected UV islands): mean luma / saturation / cool share decide what is glass, frame or siding
  const chart = new Int32Array(w * h).fill(-1), CH = [], stack = new Int32Array(w * h);
  const TX = { r: 0, g: 0, b: 0, l: 0, sat: 0, cool: false };   // R13b: reused scratch (no per-texel allocation)
  const texel = i => { const r = lin[px[i * 4]], g = lin[px[i * 4 + 1]], b = lin[px[i * 4 + 2]], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; TX.r = r; TX.g = g; TX.b = b; TX.l = l; TX.sat = (mx - mn) / Math.max(mx, 1e-4); TX.cool = b - r > 0.022 && l > 0.12; return TX; };
  for (let s0 = 0; s0 < w * h; s0++) {
    if (cls[s0] !== 1 || chart[s0] >= 0) continue;
    const id = CH.length, C = { n: 0, l: 0, sat: 0, cool: 0 }; CH.push(C);
    let sp = 0; stack[sp++] = s0; chart[s0] = id;
    while (sp) { const i = stack[--sp], t = texel(i); C.n++; C.l += t.l; C.sat += t.sat; C.cool += t.cool ? 1 : 0;
      const x = i % w, y = (i / w) | 0;
      if (x > 0 && cls[i - 1] === 1 && chart[i - 1] < 0) { chart[i - 1] = id; stack[sp++] = i - 1; }
      if (x < w - 1 && cls[i + 1] === 1 && chart[i + 1] < 0) { chart[i + 1] = id; stack[sp++] = i + 1; }
      if (y > 0 && cls[i - w] === 1 && chart[i - w] < 0) { chart[i - w] = id; stack[sp++] = i - w; }
      if (y < h - 1 && cls[i + w] === 1 && chart[i + w] < 0) { chart[i + w] = id; stack[sp++] = i + w; } }
    C.l /= C.n; C.sat /= C.n; C.cool /= C.n;
  }
  const frame = new Uint8Array(w * h);
  let nFrame = 0, nCoolSkip = 0;
  for (let i = 0; i < w * h; i++) {
    if (cls[i] === 1) {
      nWall++; const t = texel(i), C = CH[chart[i]]; lumBefore.wall += t.l;
      // glass: cool light-grey texel, but not on a chart that is mostly cool (= painted cool siding, e.g. the church)
      if (t.cool && C.cool < 0.35) { pane[i] = 1; nPane++; lumBefore.pane += t.l; }
      else if (t.cool) nCoolSkip++;
      // white frame / sticker pane standing out of a darker or coloured chart (brick ranch, storefronts); white siding
      // charts (bright neutral mean) are left alone
      else if (t.l > 0.40 && t.sat < 0.12 && t.l > C.l * 1.6) { frame[i] = 1; nFrame++; }
    } else if (cls[i] === 2) { nRoof++; lumBefore.roof += L(i); }
  }
  // R14b (after_r14_48: far walls grey-white and streaky, "burnt"): isolated cool texels on pale siding keyed as glass ->
  // scattered near-black specks, each with a 3-texel grey trim halo, and the siding knee pulled the rest to flat grey.
  // A pane texel now needs >= paneMinN pane texels in its 5x5 (real panes are solid blocks >= ~4x4 texels at 1024);
  // singles / 1-2 px streaks revert to siding. opts.r14b === false = the R13b bake (offline A/B).
  const R14B = opts.r14b !== false;
  let nPaneDrop = 0;
  if (R14B) {
    const minN = opts.paneMinN ?? 11, keep = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!pane[i]) continue; let n = 0;
      for (let dy = -2; dy <= 2; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -2; dx <= 2; dx++) { const xx = x + dx; if (xx >= 0 && xx < w && pane[yy * w + xx]) n++; } }
      keep[i] = n >= minN ? 1 : 0;
    }
    for (let i = 0; i < w * h; i++) if (pane[i] && !keep[i]) { pane[i] = 0; nPane--; nPaneDrop++; lumBefore.pane -= texel(i).l; }
  }
  // pane distance (<= 3 texels) for the trim pass
  const near = new Uint8Array(w * h);
  const R = opts.trimR || (R14B ? 2 : 3);   // R14b: 2-texel trim halo
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!pane[y * w + x]) continue;
    for (let dy = -R; dy <= R; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -R; dx <= R; dx++) { const xx = x + dx; if (xx >= 0 && xx < w) near[yy * w + xx] = 1; } }
  }
  const cellPx = Math.max(4, Math.round(w / 64));   // ~one pane cell at 1024
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, k = cls[i];
    if (k === 1) {
      let r = lin[px[i * 4]], g = lin[px[i * 4 + 1]], b = lin[px[i * 4 + 2]];
      if (pane[i]) {
        // dark glass: per-cell reflection / dark room / curtain value, a soft vertical sky gradient, original detail at 25 %
        const cx = Math.floor(x / cellPx), cy = Math.floor(y / cellPx), roll = hash(cx + 17, cy + 91);
        const grad = 0.75 + 0.5 * vnoise(x / (cellPx * 2.0), y / (cellPx * 0.7));
        let gr = 0.040 * grad, gg = 0.048 * grad, gb = 0.058 * grad;                  // sky / street reflection
        if (roll < 0.30) { gr *= 0.55; gg *= 0.55; gb *= 0.55; }                       // dark room
        else if (roll > 0.72) { gr = 0.060; gg = 0.050; gb = 0.036; }                  // curtain
        const keep = 0.25;
        r = gr + (r - gr) * keep * 0.3; g = gg + (g - gg) * keep * 0.3; b = gb + (b - gb) * keep * 0.3;
      } else if (frame[i]) {
        const s = opts.frameS || 0.38; r *= s; g *= s; b *= s;                                          // white frame -> grey-white at far
      } else if (near[i]) {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const sat = (mx - mn) / Math.max(mx, 1e-4);
        if (l > 0.30 && sat < 0.14) {   // R14b: on a white-siding chart the "trim" ring is siding: keep it light (0.80, R13 0.48)
          const C = CH[chart[i]], paleChart = !!C && C.l > 0.40 && C.sat < 0.12;
          const s = opts.trimS || (R14B && paleChart ? 0.80 : 0.48); r *= s; g *= s; b *= s; nTrim++; }   // white frame -> grey
      }
      if (!pane[i]) {
        // R13b far siding tone: pale-neutral siding charts are what the mip chain turns into the far grey-white grid
        // (frames are only a few % of the wall). Soft knee toward mid-grey, weighted out by saturation so brick / paint
        // keeps its value. Far-only atlas (LOD1 > 70 m); LOD0 never baked.
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (mx - mn) / Math.max(mx, 1e-4);
        const K = opts.sidingKnee ?? (R14B ? 0.28 : 0.22), G = opts.sidingGain ?? (R14B ? 0.62 : 0.50);   // R14b: softer knee (less flat grey, still under the R12 white grid)
        if (l > K && sat < 0.20) { const wt = 1 - sat / 0.20, s2 = 1 + ((K + (l - K) * G) / l - 1) * wt; r *= s2; g *= s2; b *= s2; nSiding++; }
      }
      px[i * 4] = enc(r); px[i * 4 + 1] = enc(g); px[i * 4 + 2] = enc(b);
      const la = 0.2126 * r + 0.7152 * g + 0.0722 * b; lumAfter.wall += la; if (pane[i]) lumAfter.pane += la;
    } else if (k === 2) {
      let r = lin[px[i * 4]], g = lin[px[i * 4 + 1]], b = lin[px[i * 4 + 2]];
      const yy = hgt[i], fr = (yy - roofYLo) / Math.max(1e-4, roofYHi - roofYLo);
      // courses every opts.course of local height (~0.5 m on a ~9 m house), dark bottom lip of each course
      const cH = (opts.course || 0.055) * span, c = yy / cH, cf = c - Math.floor(c);
      const lip = cf < 0.22 ? 0.70 + 0.30 * (cf / 0.22) : 1.0;
      const tab = 0.82 + 0.30 * hash(Math.floor(x / Math.max(2, cellPx * 0.6) + Math.floor(c) * 0.5), Math.floor(c) + 7);
      const patch = (0.86 + 0.26 * vnoise(x / (cellPx * 3), y / (cellPx * 3))) * (0.78 + 0.40 * vnoise(x / (cellPx * 8) + 31, y / (cellPx * 8) + 17));   // R13b: + large octave (survives mip 3-4)
      const face = (R14B ? [1.24, 1.10, 0.90, 0.72, 0.58, 0.72, 0.90, 1.10] : [1.16, 1.07, 0.93, 0.80, 0.70, 0.80, 0.93, 1.07])[az[i]];   // R14b: wider gable step      // fixed azimuth step: gable faces differ
      const eave = fr < 0.08 ? (R14B ? 0.50 : 0.62) + (R14B ? 0.50 : 0.38) * fr / 0.08 : 1.0, ridge = fr > 0.94 ? (R14B ? 0.74 : 0.80) : 1.0;
      const m = lip * tab * patch * face * eave * ridge;
      if (R14B) {   // R14b (roofs read flat pale grey at far): pale unsaturated roof texels a flat value step down (tone ratios
        // kept, no knee: a knee compressed the source contrast, roofStd 0.187 -> 0.125 offline) and the course / tab /
        // patch / face / eave modulation 1.6x deeper, so the far roof gets light-dark structure instead of one grey card
        const l0 = 0.2126 * r + 0.7152 * g + 0.0722 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (mx - mn) / Math.max(mx, 1e-4);
        const pale = l0 > 0.12 && sat < 0.30 ? 1 - sat / 0.30 : 0;
        const s3 = (1 - (opts.roofDark ?? 0.22) * pale) * Math.max(0.25, 1 + (m - 1) * (opts.roofDepth ?? 1.6)) / m;
        r *= s3; g *= s3; b *= s3; if (pale > 0) nRoofKnee++;
      }
      r *= m; g *= m; b *= m;
      px[i * 4] = enc(r); px[i * 4 + 1] = enc(g); px[i * 4 + 2] = enc(b);
      lumAfter.roof += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
  }
  // R13b gutter fill: unclassified texels bordering a chart take the mean of their filled 4-neighbours (opts.gutter
  // rings), so black / white atlas gutters stop bleeding into the islands at mip 3-5
  let nGutter = 0;
  {
    const G = opts.gutter ?? 4, done = new Uint8Array(w * h), add = new Int32Array(w * h * 4);
    for (let i = 0; i < w * h; i++) if (cls[i]) done[i] = 1;
    for (let p = 0; p < G; p++) {
      let na = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (done[i]) continue;
        let n = 0, r = 0, g = 0, b = 0;
        if (x > 0 && done[i - 1]) { n++; r += px[i * 4 - 4]; g += px[i * 4 - 3]; b += px[i * 4 - 2]; }
        if (x < w - 1 && done[i + 1]) { n++; r += px[i * 4 + 4]; g += px[i * 4 + 5]; b += px[i * 4 + 6]; }
        if (y > 0 && done[i - w]) { const j = (i - w) * 4; n++; r += px[j]; g += px[j + 1]; b += px[j + 2]; }
        if (y < h - 1 && done[i + w]) { const j = (i + w) * 4; n++; r += px[j]; g += px[j + 1]; b += px[j + 2]; }
        if (n) { add[na++] = i; add[na++] = Math.round(r / n); add[na++] = Math.round(g / n); add[na++] = Math.round(b / n); }
      }
      for (let k = 0; k < na; k += 4) { const i = add[k]; px[i * 4] = add[k + 1]; px[i * 4 + 1] = add[k + 2]; px[i * 4 + 2] = add[k + 3]; done[i] = 1; nGutter++; }
    }
  }
  const f = (s, n) => n ? +(s / n).toFixed(3) : null;
  if (opts.census) {
    // offline census: class shares and what the wall texels are (before the bake: opts.census = copy of the source)
    const src = opts.census, cnt = [0, 0, 0, 0]; let nb = 0, cool = 0, warmSat = 0;
    for (let i = 0; i < w * h; i++) { cnt[cls[i]]++; if (cls[i] !== 1) continue;
      const r = lin[src[i * 4]], g = lin[src[i * 4 + 1]], b = lin[src[i * 4 + 2]], l = 0.2126 * r + 0.7152 * g + 0.0722 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (mx - mn) / Math.max(mx, 1e-4);
      if (l > 0.45 && sat < 0.10) nb++; if (b - r > 0.022 && l > 0.12) cool++; if (sat > 0.25) warmSat++; }
    // dark specks ("burnt"): non-pane wall texels under 0.55 x their 5x5 wall mean (relative, so a brighter wall does not count more)
    let speck = 0, nW = 0;
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (cls[i] !== 1 || pane[i]) continue; nW++;
      let sm = 0, sn = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = i + dy * w + dx; if (cls[j] === 1) { sm += L(j); sn++; } }
      if (sn && L(i) < 0.55 * sm / sn) speck++; }
    let rS = 0, rS2 = 0, rN = 0;
    for (let i = 0; i < w * h; i++) if (cls[i] === 2) { const l = L(i); rS += l; rS2 += l * l; rN++; }
    var census = { wallSpeckPct: nW ? +(speck / nW * 100).toFixed(2) : 0, roofStd: rN ? +Math.sqrt(Math.max(0, rS2 / rN - (rS / rN) ** 2)).toFixed(3) : 0, cls: cnt.map(c => +(c / (w * h) * 100).toFixed(1)), wallNeutralBrightPct: nWall ? +(nb / nWall * 100).toFixed(1) : 0, wallCoolPct: nWall ? +(cool / nWall * 100).toFixed(1) : 0, wallSatPct: nWall ? +(warmSat / nWall * 100).toFixed(1) : 0 };
  }
  return {
    w, h, tris: nTri, wallPct: +(nWall / (w * h) * 100).toFixed(1), roofPct: +(nRoof / (w * h) * 100).toFixed(1),
    panePctOfWall: nWall ? +(nPane / nWall * 100).toFixed(1) : 0, framePctOfWall: nWall ? +(nFrame / nWall * 100).toFixed(1) : 0, coolSkipPct: nWall ? +(nCoolSkip / nWall * 100).toFixed(1) : 0, charts: CH.length, trimPx: nTrim, sidingPctOfWall: nWall ? +(nSiding / nWall * 100).toFixed(1) : 0, gutterPx: nGutter, paneDrop: nPaneDrop, roofKneePx: nRoofKnee, r14b: R14B,
    lum: { wall: [f(lumBefore.wall, nWall), f(lumAfter.wall, nWall)], pane: [f(lumBefore.pane, nPane), f(lumAfter.pane, nPane)], roof: [f(lumBefore.roof, nRoof), f(lumAfter.roof, nRoof)] },
    census: typeof census !== 'undefined' ? census : undefined,
    ms: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0),
  };
}
