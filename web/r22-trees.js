// R22 (combat_overhaul/outdoor_aaa/brief_r22.md): procedural broadleaf trees replacing the GLB oak/elm crowns + the R21
// big canopy cards. Root cause of the R16-R21 "hanging curtain": GLB leaf cards are authored in a unit box and the
// instance scale (width, height, width) with height ~1.7x width stretched every card vertically, then LOD spread
// stretched them again. Here every tree is grown in METRES (trunk taper + 3 levels of forks, multi-lobe eccentric
// crown envelope), leaf clusters are 0.6-1.4 m cards cut from a canvas atlas of small individual leaves (twig
// skeleton, back->front dark->light layering, yellow-green sunlit tips, ~3% turned leaves), oriented outward from
// their lobe (not all vertical), and only then normalised by the species reference size, so instance scaling is
// near-uniform again. Shading normals point out of each lobe (soft multi-lobe light/dark), interior clusters darker.
// R22b (single-tree review of tree_close_r22_ref.jpg: lollipop crown, too dark / dead green, thin straight trunk, leaf
// clusters in clumps): wider eccentric 8-11-lobe crown with a ragged top, thick bowed trunk with a low 2-3 stem fork,
// ~2x smaller + ~2x more clusters (twigs may poke past the shell), brighter / raggier atlas, sun-facing yellow-green vs
// shaded deep-green tint (world normal . sun in the leaf shader) on top of the outer / up-facing vertex-colour lift.
// Gate: ?r22=0 at boot = not installed (R21 look); window.hkR22(0|1) live = same-frame A/B.
import * as THREE from './vendor/three.module.min.js';
import { R23_ON, R23U } from './r23-look.js';   // R23: leaves23 geometry + deep-green leaf tint under hkR23; ?r23=0 = exact R22
import { R24_ON, R24U, R24_DECL } from './r24-gate.js';   // R24: sunlit-leaf lift + near-camera card fade under hkR24 x hkR23; ?r24=0 = exact R23 leaf shader
import { R25_ON, R25K, R25_DECL } from './r25-gate.js';   // R25: stronger sun-side lift + back-light / far fill (no horizon silhouette) + 2-8 m near fade under hkR25 x hkR24 x hkR23; ?r25=0 = exact R24 leaf shader
import { R26_ON, R26K, R26_DECL, R26_LEAFMASK } from './r26-gate.js';   // R26: near-camera cluster cull 6-18 m (1.8 m cells) (leaves + upper bark, same world cells) + real foliage mask (hkR26.leafMask); ?r26=0 = exact R25 shaders
import { R27_ON, R27K, R27_DECL } from './r27-gate.js';   // R27: 5-10 m keep floor 0.20 + crown-top bonus on 0.9 m cells (keep27 >= keep26); ?r27=0 = exact R26 shaders

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R22_ON = Q.get('r22') !== '0';
export const R22U = { value: R22_ON ? 1 : 0 };
export const R22_FILES = new Set(['oak_large', 'elm_medium', 'oak_young']);
export const R22_STATS = { kit: {}, trees: {}, buckets: [0, 0, 0], rebuckets: 0 };
const V = THREE.Vector3;

function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const randUnit = rnd => { const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z); return new V(r * Math.cos(a), z, r * Math.sin(a)); };

// species (metres). W = mean instance width the forest-trees planter gives this file (height * type.width);
// crownK = real crown diameter / W (broad oak crowns), trunkTop = crown base / height.
export const SPECS = {
  // R22b: crownK up (crown wider than tall), crown base + fork lowered, r0 up (thicker trunk), 8-11 lobes with an
  // eccentric bias (ecc), 2-3 scaffold stems (scaf), smaller leaf cards x ~2 the count (fine, not clumped)
  oak_large: { H: 18.5, W: 18.5 * 0.55, crownK: 1.66, trunkTop: 0.24, fork: 0.17, scaf: 3, r0: 0.032, lobes: 11, ecc: 0.55, out: 0.80, up: 0.32, vase: 0, leaf: [0.42, 0.95], target: 2600, seed: 9101 },
  elm_medium: { H: 16, W: 16 * 0.64, crownK: 1.62, trunkTop: 0.28, fork: 0.21, scaf: 3, r0: 0.029, lobes: 10, ecc: 0.45, out: 0.55, up: 0.70, vase: 1, leaf: [0.42, 0.90], target: 2200, seed: 7207 },
  oak_young: { H: 12, W: 12 * 0.59, crownK: 1.74, trunkTop: 0.22, fork: 0.16, scaf: 2, r0: 0.033, lobes: 8, ecc: 0.60, out: 0.70, up: 0.45, vase: 0, leaf: [0.40, 0.82], target: 1650, seed: 5303 },
};

// ---------------------------------------------------------------- leaf atlas: 2x2 cells, each one leaf cluster
export function leafAtlas() {
  if (leafAtlas.tex) return leafAtlas.tex;
  const S = 1024, C = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const rnd = mulberry(4242);
  const drawLeaf = (lf, col) => {
    g.save(); g.translate(lf.x, lf.y); g.rotate(lf.a); g.fillStyle = col;
    g.beginPath(); g.moveTo(0, 0);
    const N = 12, ph = rnd() * 6.28;
    const hw = (t, p) => lf.w * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.04)), 0.85) * (lf.lobed ? 1 + 0.24 * Math.sin(t * 17 + p) : 1);
    for (let i = 1; i <= N; i++) { const t = i / N; g.lineTo(hw(t, ph), -lf.L * t); }
    for (let i = N - 1; i >= 1; i--) { const t = i / N; g.lineTo(-hw(t, ph + 1.3), -lf.L * t); }
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(205,225,150,0.14)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, -1); g.lineTo(0, -lf.L * 0.85); g.stroke();
    g.restore();
  };
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell & 1) * C, oy = (cell >> 1) * C;
    g.save(); g.beginPath(); g.rect(ox + 3, oy + 3, C - 6, C - 6); g.clip();
    const cx = ox + C / 2, cy = oy + C * 0.48;
    const p1 = rnd() * 6.28, p2 = rnd() * 6.28, p3 = rnd() * 6.28;
    const envR = a => C * 0.47 * (0.70 + 0.17 * Math.sin(3 * a + p1) + 0.10 * Math.sin(5 * a + p2) + 0.07 * Math.sin(9 * a + p3));   // R22b: ragged spray, not a blob
    const inEnv = (x, y) => { const dx = x - cx, dy = y - cy; return Math.hypot(dx, dy) < envR(Math.atan2(dy, dx)); };
    const spots = [];
    const twig = (x, y, ang, len, w, depth) => {
      const steps = 7; let px = x, py = y, a = ang;
      for (let s = 1; s <= steps; s++) {
        a += (rnd() - 0.5) * 0.22;
        const nx = px + Math.sin(a) * len / steps, ny = py - Math.cos(a) * len / steps;
        g.strokeStyle = `rgb(${58 + rnd() * 16 | 0},${46 + rnd() * 10 | 0},34)`; g.lineCap = 'round';
        g.lineWidth = Math.max(1.3, w * (1 - 0.55 * s / steps));
        g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
        px = nx; py = ny;
        if (s >= 2) spots.push({ x: px, y: py, a });
        if (depth < 2 && s >= 2 && s < steps && rnd() < 0.42)
          twig(px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.55), len * (0.42 + rnd() * 0.2), w * 0.6, depth + 1);
      }
    };
    const nMain = 2 + (rnd() * 2 | 0);
    for (let k = 0; k < nMain; k++)
      twig(cx + (rnd() - 0.5) * 30, oy + C * 0.98, (k - (nMain - 1) / 2) * 0.55 + (rnd() - 0.5) * 0.3, C * (0.62 + rnd() * 0.18), 7, 0);
    const leaves = [];
    for (const sp of spots) {
      const nL = 2 + (rnd() * 3 | 0);
      for (let j = 0; j < nL; j++) {
        const la = sp.a + (j % 2 ? 1 : -1) * (0.5 + rnd() * 0.8);
        const L = 36 + rnd() * 30, off = 3 + rnd() * 6;
        const x = sp.x + Math.sin(la) * off, y = sp.y - Math.cos(la) * off;
        if (!inEnv(x + Math.sin(la) * L * 0.6, y - Math.cos(la) * L * 0.6)) continue;
        leaves.push({ x, y, a: la + (rnd() - 0.5) * 0.4, L, w: L * (0.26 + rnd() * 0.12), layer: rnd(), lobed: rnd() < 0.5 });
      }
    }
    for (let k = 0, tries = 0; k < 45 && tries < 2000; tries++) {   // fill: loose leaves inside the ragged outline
      const x = cx + (rnd() - 0.5) * C, y = cy + (rnd() - 0.5) * C;
      if (!inEnv(x, y)) continue;
      const L = 34 + rnd() * 28, a = Math.atan2(x - cx, -(y - cy)) + (rnd() - 0.5) * 1.6;
      if (!inEnv(x + Math.sin(a) * L * 0.7, y - Math.cos(a) * L * 0.7)) continue;
      leaves.push({ x, y, a, L, w: L * (0.26 + rnd() * 0.12), layer: rnd() * 0.8, lobed: rnd() < 0.5 }); k++;
    }
    leaves.sort((a, b) => a.layer - b.layer);   // back (dark) -> front (light)
    for (const lf of leaves) {
      const dx = (lf.x - cx) / (C / 2), dy = (lf.y - cy) / (C / 2);
      const light = -0.35 * dx - 0.55 * dy;     // sun from the top-left of the cluster
      let h = 84 + rnd() * 22, s = 46 + rnd() * 18, l = 15 + lf.layer * 20 + light * 9 + (rnd() - 0.5) * 6;   // R22b: brighter, less dead
      const r = rnd();
      if (r < 0.03) { h = 30 + rnd() * 16; s = 66; l = 36 + rnd() * 10; }          // a turned leaf (sparse autumn)
      else if (r < 0.30 && lf.layer > 0.55) { h = 66 + rnd() * 12; s = 58; l += 9; }  // yellow-green sunlit tip
      drawLeaf(lf, `hsl(${h.toFixed(0)},${s.toFixed(0)}%,${Math.max(7, l).toFixed(1)}%)`);
    }
    g.restore();
  }
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let k = 0; k < d.length; k += 4) if (d[k + 3] < 10) { d[k] = 40; d[k + 1] = 60; d[k + 2] = 26; }   // mip bleed = dark green, not black
  const tex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.flipY = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4;
  tex.needsUpdate = true;
  leafAtlas.tex = tex; leafAtlas.canvas = cv;
  return tex;
}

// ---------------------------------------------------------------- skeleton + clusters (metres)
const ptAt = (b, t) => { const n = b.pts.length - 1, f = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(f), k = f - i; return b.pts[i].clone().lerp(b.pts[i + 1], k); };
const radAt = (b, t) => { const n = b.rads.length - 1, f = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(f), k = f - i; return b.rads[i] * (1 - k) + b.rads[i + 1] * k; };
const tanAt = (b, t) => { const n = b.pts.length - 1, i = Math.min(n - 1, Math.max(0, Math.floor(t * n))); return b.pts[i + 1].clone().sub(b.pts[i]).normalize(); };
function bez(p0, c, p1, segs, rnd, jit) {
  const out = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
    const p = new V(p0.x * a + c.x * b + p1.x * d, p0.y * a + c.y * b + p1.y * d, p0.z * a + c.z * b + p1.z * d);
    if (i > 0 && i < segs) p.add(randUnit(rnd).multiplyScalar(jit));
    out.push(p);
  }
  return out;
}
const taper = (n, r0, r1) => Array.from({ length: n }, (_, i) => r0 + (r1 - r0) * Math.pow(i / (n - 1), 0.85));

function genTree(spec) {
  const rnd = mulberry(spec.seed);
  const H = spec.H, R = spec.W * spec.crownK / 2, yb = spec.trunkTop * H, ch = H - yb;
  // R22b crown: a few top lobes at different heights (ragged top, no dome) + side lobes biased toward one random side
  // (ecc) and flatter than tall, so the silhouette is neither round nor symmetric
  const ecc = rnd() * Math.PI * 2, lobes = [];
  const nTop = spec.lobes >= 9 ? 3 : 2;
  for (let i = 0; i < nTop; i++) {
    const a = ecc + i / nTop * Math.PI * 2 + (rnd() - 0.5) * 1.2, d = R * (0.10 + rnd() * 0.30);
    const sh = R * spec.ecc * 0.30;   // top lobes lean to the heavy side too (crown visibly off-centre)
    lobes.push({ c: new V(Math.cos(a) * d + Math.cos(ecc) * sh, H - ch * (0.20 + rnd() * 0.20), Math.sin(a) * d + Math.sin(ecc) * sh),
      rh: R * (0.30 + rnd() * 0.16) * (spec.vase ? 1.15 : 1), rv: ch * (0.17 + rnd() * 0.08), top: 1 });
  }
  const nSide = spec.lobes - nTop;
  for (let i = 0; i < nSide; i++) {
    const a = ecc + i / nSide * Math.PI * 2 + (rnd() - 0.5) * 0.9;
    const bias = 1 + spec.ecc * Math.cos(a - ecc);
    const d = R * (0.34 + rnd() * 0.30) * bias;
    const cy = yb + ch * (spec.vase ? 0.42 + rnd() * 0.34 : 0.24 + rnd() * 0.42);
    const rh = R * (0.26 + rnd() * 0.20) * (0.8 + 0.25 * bias);
    const rv = Math.max(ch * 0.11, Math.min(ch * (0.15 + rnd() * 0.10), cy - (yb + ch * 0.04)));
    lobes.push({ c: new V(Math.cos(a) * d, cy, Math.sin(a) * d), rh, rv, top: 0 });
  }
  const field = p => { let best = -1e9, L0 = null; for (const L of lobes) { const dx = (p.x - L.c.x) / L.rh, dy = (p.y - L.c.y) / L.rv, dz = (p.z - L.c.z) / L.rh; const f = 1 - (dx * dx + dy * dy + dz * dz); if (f > best) { best = f; L0 = L; } } return { f: best, L: L0 }; };
  const branches = [], clusters = [];
  const r0 = spec.r0 * H;
  // R22b trunk: thick, low fork (spec.fork * H), bowed (two harmonics) and leaning toward the heavy side of the crown
  const fy = spec.fork * H;
  const lean = new V(Math.cos(ecc), 0, Math.sin(ecc)).multiplyScalar(R * 0.05 + rnd() * 0.25);
  const wob = randUnit(rnd).setY(0).normalize(), wob2 = randUnit(rnd).setY(0).normalize();
  const tpts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, s1 = Math.sin(t * Math.PI) * 0.30, s2 = Math.sin(t * Math.PI * 2) * 0.12;
    tpts.push(new V(lean.x * t * t + wob.x * s1 + wob2.x * s2, fy * t, lean.z * t * t + wob.z * s1 + wob2.z * s2));
  }
  const trunk = { pts: tpts, rads: taper(9, r0, r0 * 0.80), level: 0, len: fy };
  branches.push(trunk);
  // scaffold stems: 2-3 co-dominant limbs from the low fork, arching out then up; each owns a sector of lobes
  const scafs = [];
  for (let i = 0; i < spec.scaf; i++) {
    const a = ecc + (i + 0.5) / spec.scaf * Math.PI * 2 + (rnd() - 0.5) * 0.9, hd = new V(Math.cos(a), 0, Math.sin(a));
    const s = ptAt(trunk, 0.80 + i * 0.07 + rnd() * 0.05);
    const e = new V(hd.x * R * (0.30 + rnd() * 0.16), yb + ch * (spec.vase ? 0.50 : 0.36) + rnd() * ch * 0.14, hd.z * R * (0.30 + rnd() * 0.16));
    const dv = e.clone().sub(s), kh = spec.vase ? 0.25 : 0.62, kv = spec.vase ? 0.62 : 0.30;
    const c = s.clone().add(new V(dv.x * kh, dv.y * kv, dv.z * kh));
    const rs = r0 * (0.66 + rnd() * 0.10) * (spec.scaf === 2 ? 1.08 : 1);
    const b = { pts: bez(s, c, e, 8, rnd, 0.22), rads: taper(9, rs, rs * 0.55), level: 1, len: dv.length(), hd };
    branches.push(b); scafs.push(b);
  }
  // limbs: one per lobe, forking off the stem that faces it (no broom of limbs from a single trunk head)
  const limbs = [];
  for (const L of lobes) {
    const lh = new V(L.c.x, 0, L.c.z); if (lh.lengthSq() < 1e-4) lh.copy(randUnit(rnd).setY(0)); lh.normalize();
    let sc = scafs[0]; for (const b of scafs) if (b.hd.dot(lh) > sc.hd.dot(lh)) sc = b;
    const t0 = L.top ? 0.70 + rnd() * 0.30 : 0.35 + rnd() * 0.55, s = ptAt(sc, t0);
    const e = L.top ? L.c.clone().add(new V(0, L.rv * 0.30, 0)) : L.c.clone().addScaledVector(lh, L.rh * 0.35).add(new V(0, L.rv * 0.10, 0));
    const dv = e.clone().sub(s), kh = 0.45 + spec.out * 0.25;
    const c = s.clone().add(new V(dv.x * kh, dv.y * 0.38, dv.z * kh));
    const rl = radAt(sc, t0) * (L.top ? 0.74 : 0.60 + rnd() * 0.12);
    const b = { pts: bez(s, c, e, 6, rnd, 0.18), rads: taper(7, rl, rl * 0.28), level: 1, len: dv.length() };
    branches.push(b); limbs.push(b);
  }
  // level 2 / 3 forks, kept inside the crown envelope
  const outward = p => { const o = new V(p.x, 0, p.z); return o.lengthSq() < 0.01 ? randUnit(rnd).setY(0).normalize() : o.normalize(); };
  const grow = (parent, n, t0, lenK, radK, level, thr) => {
    const kids = [];
    for (let i = 0; i < n; i++) {
      const t = t0 + (i + rnd() * 0.8) / n * (1 - t0);
      const s = ptAt(parent, t), tg = tanAt(parent, t);
      const perp = randUnit(rnd).cross(tg).normalize();
      const dir = tg.clone().multiplyScalar(0.45).addScaledVector(perp, 0.75).addScaledVector(outward(s), spec.out * 0.6)
        .add(new V(0, spec.up * 0.35, 0)).normalize();
      let len = parent.len * (lenK + rnd() * 0.22), e = s.clone().addScaledVector(dir, len);
      for (let k = 0; k < 4 && field(e).f < thr; k++) { len *= 0.72; e = s.clone().addScaledVector(dir, len); }
      if (len < 0.25) continue;
      const c = s.clone().lerp(e, 0.5).add(new V(0, len * 0.08 * (rnd() - 0.35), 0));
      const rr = radAt(parent, t) * radK;
      const segs = level === 2 ? 4 : 3;
      const b = { pts: bez(s, c, e, segs, rnd, len * 0.03), rads: taper(segs + 1, rr, Math.max(0.006, rr * 0.35)), level, len };
      branches.push(b); kids.push(b);
    }
    return kids;
  };
  const l2 = [], l3 = [];
  for (const limb of limbs) l2.push(...grow(limb, 5 + (rnd() * 3 | 0), 0.28, 0.34, 0.56, 2, -0.25));
  for (const sc of scafs) l2.push(...grow(sc, 2 + (rnd() * 2 | 0), 0.45, 0.22, 0.42, 2, -0.25));   // R22b: side shoots on the stems
  // R22b: twigs may poke past the lobe shell (thr -0.45) so the outline is broken by sprays, not a smooth ball
  for (const b of l2) l3.push(...grow(b, 4 + (rnd() * 3 | 0), 0.28, 0.40, 0.52, 3, -0.45));
  // clusters
  const add = (p, sizeK = 1) => {
    if (p.y < yb + ch * 0.02) return;
    const { f, L } = field(p);
    const o = new V((p.x - L.c.x) / L.rh, (p.y - L.c.y) / L.rv, (p.z - L.c.z) / L.rh);
    if (o.lengthSq() < 1e-4) o.set(0, 1, 0); o.normalize();
    const shell = THREE.MathUtils.clamp(1 - f, 0, 1);
    // R22b: brighter base; outer + up-facing clusters lift (lit), interior / underside stay deep green
    let shade = 0.60 + 0.46 * shell + 0.16 * ((p.y - yb) / ch - 0.5);
    if (o.y < -0.25) shade *= 0.84;
    const lit = THREE.MathUtils.clamp(0.5 + 0.5 * o.y, 0, 1) * shell;
    const size = (spec.leaf[0] + rnd() * (spec.leaf[1] - spec.leaf[0])) * sizeK;
    clusters.push({ p, o, size, shade: THREE.MathUtils.clamp(shade, 0.50, 1.14), s: shell, lit, key: rnd(), r: rnd(), r2: rnd(), r3: rnd(), cell: rnd() * 4 | 0 });
  };
  for (const b of l3) for (const t of [0.55, 0.8, 1.0]) if (rnd() < 0.85) add(ptAt(b, t).add(randUnit(rnd).multiplyScalar(0.25)));
  for (const b of l2) add(ptAt(b, 1).add(randUnit(rnd).multiplyScalar(0.3)));
  const wsum = lobes.reduce((a, L) => a + L.rh * L.rh, 0);
  for (let tries = 0; clusters.length < spec.target && tries < spec.target * 20; tries++) {
    let pick = rnd() * wsum, L = lobes[0];
    for (const l of lobes) { pick -= l.rh * l.rh; if (pick <= 0) { L = l; break; } }
    const u = randUnit(rnd), interior = rnd() < 0.18, fr = interior ? 0.35 + rnd() * 0.35 : 0.66 + rnd() * 0.44;   // R22b: looser shell -> ragged outline
    const p = new V(L.c.x + u.x * L.rh * fr, L.c.y + u.y * L.rv * fr, L.c.z + u.z * L.rh * fr);
    if (!interior && field(p).f > 0.40 && rnd() < 0.85) continue;   // buried inside a neighbour lobe
    add(p);
  }
  return { branches, clusters, lobes, H, R, yb, fy, ecc };
}

// ---------------------------------------------------------------- geometry
function tube(out, b, radial, flare) {
  const pts = b.pts, n = pts.length;
  const T = pts.map((_, i) => pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize());
  let nr = new V().crossVectors(T[0], Math.abs(T[0].y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0)).normalize();
  const N = [nr.clone()], B = [new V().crossVectors(T[0], nr)];
  for (let i = 1; i < n; i++) {
    const ax = new V().crossVectors(T[i - 1], T[i]), p = N[i - 1].clone();
    if (ax.lengthSq() > 1e-10) p.applyAxisAngle(ax.normalize(), Math.acos(THREE.MathUtils.clamp(T[i - 1].dot(T[i]), -1, 1)));
    N.push(p); B.push(new V().crossVectors(T[i], p));
  }
  const base = out.pos.length / 3, uRep = Math.max(1, Math.round(2 * Math.PI * b.rads[0] / 0.9));
  let len = 0;
  for (let i = 0; i < n; i++) {
    if (i) len += pts[i].distanceTo(pts[i - 1]);
    let r = b.rads[i];
    if (flare && pts[i].y < 1.0) { const k = 1 - pts[i].y / 1.0; r *= 1 + 0.6 * k * k; }
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = N[i].x * c + B[i].x * s, ny = N[i].y * c + B[i].y * s, nz = N[i].z * c + B[i].z * s;
      const rr = r * (flare ? 1 + 0.07 * Math.sin(a * 5 + i * 0.9) * (pts[i].y < 1.2 ? 1.6 : 1) : 1);
      out.pos.push(pts[i].x + nx * rr, pts[i].y + ny * rr, pts[i].z + nz * rr);
      out.nor.push(nx, ny, nz);
      out.uv.push(j / radial * uRep, len / 1.4);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
    const a = base + i * (radial + 1) + j, b2 = a + radial + 1;
    out.idx.push(a, a + 1, b2, b2, a + 1, b2 + 1);
  }
}
function finish(out, spec, color = false) {
  const W = spec.W, H = spec.H, g = new THREE.BufferGeometry();
  for (let k = 0; k < out.pos.length; k += 3) {
    out.pos[k] /= W; out.pos[k + 1] /= H; out.pos[k + 2] /= W;
    // unit-space normal so that the instance (W,H,W) inverse-transpose gives the metre normal back
    const x = out.nor[k] * W, y = out.nor[k + 1] * H, z = out.nor[k + 2] * W, l = Math.hypot(x, y, z) || 1;
    out.nor[k] = x / l; out.nor[k + 1] = y / l; out.nor[k + 2] = z / l;
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  g.setIndex(out.idx);
  g.computeBoundingSphere();
  return g;
}
const BARK_LOD = [[10, 7, 5, 3], [7, 5, 4, 0], [5, 4, 0, 0]];
function barkGeo(tree, spec, lod) {
  const out = { pos: [], nor: [], uv: [], idx: [] };
  for (const b of tree.branches) {
    const radial = BARK_LOD[lod][b.level];
    if (!radial) continue;
    if (lod === 0 && b.level === 3 && b.rads[0] < 0.010) continue;
    if (lod > 0 && b.level >= 1) { const keep = b.pts.filter((_, i) => i % 2 === 0 || i === b.pts.length - 1); const kr = b.rads.filter((_, i) => i % 2 === 0 || i === b.rads.length - 1); tube(out, { ...b, pts: keep, rads: kr }, radial, false); }
    else tube(out, b, radial, b.level === 0);
  }
  return finish(out, spec);
}
const LEAF_LOD = { fine: [{ keep: 1, size: 1 }, { keep: 0.42, size: 1.34 }, { keep: 0.13, size: 1.95 }],
  coarse: [{ keep: 0.62, size: 1.18 }, { keep: 0.30, size: 1.55 }, { keep: 0.10, size: 2.15 }] };
function leafGeo(tree, spec, lod, coarse) {
  const P = (coarse ? LEAF_LOD.coarse : LEAF_LOD.fine)[lod];
  const out = { pos: [], nor: [], uv: [], idx: [], col: [] };
  const quad = (p, right, up, sn, s, cell, col) => {
    const u0 = (cell & 1) * 0.5 + 0.004, u1 = u0 + 0.492, vT = (cell >> 1) * 0.5 + 0.004, vB = vT + 0.492;
    const base = out.pos.length / 3;
    for (const [a, b, u, v] of [[-0.5, -0.42, u0, vB], [0.5, -0.42, u1, vB], [0.5, 0.58, u1, vT], [-0.5, 0.58, u0, vT]]) {
      out.pos.push(p.x + (right.x * a + up.x * b) * s, p.y + (right.y * a + up.y * b) * s, p.z + (right.z * a + up.z * b) * s);
      out.nor.push(sn.x, sn.y, sn.z); out.uv.push(u, v); out.col.push(col[0], col[1], col[2]);
    }
    out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  let n = 0;
  for (const c of tree.clusters) {
    if (P.keep < 1 && c.key > P.keep * (0.55 + 0.9 * c.s)) continue;
    n++;
    const rr = mulberry((c.key * 1e9) | 0);
    const nrm = c.o.clone().multiplyScalar(0.6).addScaledVector(randUnit(rr), 0.8).normalize();
    let up = c.o.clone().add(new V(0, 0.5, 0)); up.addScaledVector(nrm, -up.dot(nrm));
    if (up.lengthSq() < 0.04) up = new V().crossVectors(nrm, randUnit(rr)); up.normalize();
    up.applyAxisAngle(nrm, (rr() - 0.5) * 1.0);
    const right = new V().crossVectors(up, nrm).normalize();
    const sn = c.o.clone().multiplyScalar(0.75).addScaledVector(nrm, 0.25).normalize();
    const k = c.shade, lt = c.lit ?? 0.5;
    // R22b: deep green interior / underside -> yellow-green outer up-facing tips (sun side tint is added in the shader)
    let col = [(0.80 + 0.34 * lt) * k, (0.94 + 0.14 * lt) * k, (0.74 - 0.10 * lt) * k];
    if (c.r < 0.03) col = [1.22 * k, 0.92 * k, 0.48 * k];                         // sparse turned leaf
    else if (lt > 0.55 && c.r2 < 0.45) col = [1.22 * k, 1.16 * k, 0.56 * k];      // yellow-green sunlit tip
    const s = c.size * P.size;
    quad(c.p, right, up, sn, s, c.cell, col);
    const up2 = up.clone().applyAxisAngle(right, (rr() - 0.5) * 0.6), right2 = new V().crossVectors(up2, right).normalize();
    quad(c.p, right2, up2, sn, s * 0.86, (c.cell + 1 + (rr() * 3 | 0)) % 4, col);
  }
  const g = finish(out, spec, true);
  g.userData.clusters = n;
  return g;
}

// ---------------------------------------------------------------- R23 (brief_r23 #1): denser, less tidy clusters (gate hkR23)
// Every R22 cluster is kept (size x log-normal spread, 0.18 m position jitter, its own random tilt / free roll) and
// spawns 0-2 extra clusters: outward sprays past the shell or inward fillers behind it (closes sky holes, deep green).
// Low-frequency angular notches (3 + 5 lobes, height-twisted) drop part of the outer shell so the silhouette breaks
// into lobes instead of a lollipop ball. Palette: deep green dominates; yellow-green only on outer, up / sun facing
// tips (lit > 0.72, shell > 0.8, ~1 in 4 of those); blue kept low (R22 vertex blue 0.64-0.74 x k read as cyan).
const clamp23 = (v, a, b) => Math.min(b, Math.max(a, v));
function r23Clusters(tree, spec) {
  if (tree.r23) return tree.r23;
  const rnd = mulberry(spec.seed + 2323), out = [];
  const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += rnd(); return (s - 2) / 0.577; };
  const ph = [rnd() * 6.28, rnd() * 6.28];
  const notch = p => { const a = Math.atan2(p.z, p.x), b = p.y / tree.H; return 0.5 + 0.30 * Math.sin(3 * a + ph[0] + b * 4) + 0.20 * Math.sin(5 * a + ph[1] - b * 7); };
  const push = (c, p, size, shell, lit, kind) => out.push({ p, o: c.o, size, s: shell, lit, kind, key: rnd(), r: rnd(), r2: rnd(), cell: rnd() * 4 | 0,
    tilt: randUnit(rnd), tw: 0.55 + rnd() * 0.75, k: clamp23(0.66 + 0.30 * shell + 0.12 * ((c.shade ?? 0.8) - 0.8), 0.52, 1.02) });
  for (const c of tree.clusters) {
    const lit = c.lit ?? 0.5;
    if (c.s > 0.75 && notch(c.p) < 0.22 && rnd() < 0.7) continue;   // notch: ragged lobed outline
    push(c, c.p.clone().add(randUnit(rnd).multiplyScalar(0.18)), c.size * clamp23(Math.exp(0.38 * gauss()), 0.45, 1.9), c.s, lit, 0);
    const extra = (rnd() < 0.55 ? 1 : 0) + (rnd() < 0.18 ? 1 : 0);
    for (let e = 0; e < extra; e++) {
      const inward = c.s > 0.35 && rnd() < 0.45;
      const q = c.p.clone().addScaledVector(c.o, inward ? -(0.5 + rnd() * 1.1) : 0.25 + rnd() * 0.9).add(randUnit(rnd).multiplyScalar(0.35 + rnd() * 0.45));
      if (!inward && notch(q) < 0.30 && rnd() < 0.6) continue;
      push(c, q, c.size * clamp23(Math.exp(0.45 * gauss()) * (inward ? 1.15 : 0.8), 0.35, 2.0), inward ? c.s * 0.45 : Math.min(1, c.s + 0.1), inward ? lit * 0.3 : lit, inward ? 1 : 2);
    }
  }
  tree.r23 = out;
  return out;
}
// phone (coarse) keeps fewer: LOD0 cluster count ~1.25x R22 coarse, second card only on big / half the clusters
const LEAF_LOD23 = { fine: [{ keep: 1, size: 1 }, { keep: 0.40, size: 1.36 }, { keep: 0.12, size: 2.0 }],
  coarse: [{ keep: 0.46, size: 1.22 }, { keep: 0.24, size: 1.6 }, { keep: 0.08, size: 2.25 }] };
function leafGeo23(tree, spec, lod, coarse) {
  const P = (coarse ? LEAF_LOD23.coarse : LEAF_LOD23.fine)[lod];
  const out = { pos: [], nor: [], uv: [], idx: [], col: [] };
  const quad = (p, right, up, sn, s, cell, col) => {
    const u0 = (cell & 1) * 0.5 + 0.004, u1 = u0 + 0.492, vT = (cell >> 1) * 0.5 + 0.004, vB = vT + 0.492;
    const base = out.pos.length / 3;
    for (const [a, b, u, v] of [[-0.5, -0.42, u0, vB], [0.5, -0.42, u1, vB], [0.5, 0.58, u1, vT], [-0.5, 0.58, u0, vT]]) {
      out.pos.push(p.x + (right.x * a + up.x * b) * s, p.y + (right.y * a + up.y * b) * s, p.z + (right.z * a + up.z * b) * s);
      out.nor.push(sn.x, sn.y, sn.z); out.uv.push(u, v); out.col.push(col[0], col[1], col[2]);
    }
    out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  let n = 0;
  for (const c of r23Clusters(tree, spec)) {
    if (P.keep < 1 && c.key > P.keep * (0.55 + 0.9 * c.s)) continue;
    n++;
    const rr = mulberry((c.key * 1e9) | 0);
    const nrm = c.o.clone().multiplyScalar(0.45).addScaledVector(c.tilt, c.tw).normalize();   // own random tilt per cluster
    let up = c.o.clone().add(new V(0, 0.35, 0)); up.addScaledVector(nrm, -up.dot(nrm));
    if (up.lengthSq() < 0.04) up = new V().crossVectors(nrm, randUnit(rr)); up.normalize();
    up.applyAxisAngle(nrm, (rr() - 0.5) * 2.6);   // free roll: no combed rows of cards
    const right = new V().crossVectors(up, nrm).normalize();
    const sn = c.o.clone().multiplyScalar(0.75).addScaledVector(nrm, 0.25).normalize();
    const k = c.k, lt = c.lit;
    let col = c.s > 0.55 ? [(0.60 + 0.14 * lt) * k, (0.80 + 0.08 * lt) * k, (0.44 - 0.04 * lt) * k] : [0.56 * k, 0.76 * k, 0.41 * k];
    if (c.kind === 1) col = [0.46 * k, 0.64 * k, 0.35 * k];                              // inward filler: deep shade green
    if (c.r < 0.022) col = [1.10 * k, 0.84 * k, 0.42 * k];                               // sparse turned leaf
    else if (lt > 0.72 && c.s > 0.8 && c.r2 < 0.26) col = [1.02 * k, 1.00 * k, 0.48 * k];   // yellow-green: sunlit tips only
    const s = c.size * P.size;
    quad(c.p, right, up, sn, s, c.cell, col);
    if (c.size > 0.55 || rr() < 0.5) {
      const up2 = up.clone().applyAxisAngle(right, (rr() - 0.5) * 1.1), right2 = new V().crossVectors(up2, right).normalize();
      quad(c.p, right2, up2, sn, s * (0.70 + rr() * 0.3), (c.cell + 1 + (rr() * 3 | 0)) % 4, col);
    }
  }
  const g = finish(out, spec, true);
  g.userData.clusters = n;
  return g;
}

// ---------------------------------------------------------------- materials
// R24 (brief_r24 #1): lift ONLY sun-facing / up-facing (outer shell) leaves toward a warm yellow-green; the shade side keeps
// the R23 deep green (+5 %, layering not wash); blue stays capped at 0.56 x green (no cyan comes back).
const R24_LIFT = `
        { float r24Sun = smoothstep(0.10, 0.85, vR22Lit), r24Up = smoothstep(0.15, 0.85, vR24Up);
          float r24Lit = clamp(r24Sun * 0.8 + r24Up * r24Sun * 0.4 + r24Up * 0.15, 0.0, 1.0);
          vec3 r24C = diffuseColor.rgb * mix(vec3(1.05, 1.04, 1.0), vec3(1.50, 1.44, 1.02), r24Lit);
          float r24Lm = dot(r24C, vec3(0.2126, 0.7152, 0.0722));   // soft shoulder above 0.72 albedo: lift, not wash
          r24C *= r24Lm > 0.72 ? (0.72 + (r24Lm - 0.72) * 0.30) / r24Lm : 1.0;
          r24C.b = min(r24C.b, r24C.g * 0.56);
          diffuseColor.rgb = mix(diffuseColor.rgb, r24C, hkR24 * hkR23); }`;
// R24 (brief_r24 #2): near-camera cards erode from the edge (alpha x fade before the alpha test = they shrink) between
// 4.5 m and ~1.5 m and are gone below ~1.2 m: no giant black card in the face. Far cards untouched; the shadow (depth)
// material is three's own, so shadows / far coverage do not change.
const R24_FADE = `
        { float r24Fd = smoothstep(1.0, 4.5, length(vViewPosition));
          diffuseColor.a *= mix(1.0, r24Fd, hkR24 * hkR23); }`;
// R25 (brief_r25 #1): second, stronger sun-side lift ON TOP of R24 (R24 lift stays as is): sun-facing / up-facing leaves
// x up to 1.38 / 1.32 / 0.80 and red pulled toward 0.86 x green (yellow-green, not lime), albedo soft shoulder from 0.68
// with a hard ceiling of 0.84 (selftest: L > 0.85 share must stay ~0; first try with shoulder 0.80 washed 18-20 % out),
// blue <= 0.50 x green (no cyan). r25Lit ~ 0 on the shade side, so the deep R23 green there is untouched (no wash-out).
const R25_LIFT = `
        { float r25Sun = smoothstep(-0.05, 0.75, vR22Lit), r25Up = smoothstep(0.0, 0.80, vR24Up);
          float r25Lit = clamp(r25Sun * 0.75 + r25Up * 0.30 + r25Sun * r25Up * 0.30, 0.0, 1.0);
          vec3 r25C = diffuseColor.rgb * mix(vec3(1.0), vec3(1.38, 1.32, 0.80), r25Lit);
          r25C.r = mix(r25C.r, max(r25C.r, r25C.g * 0.86), r25Lit * 0.85);
          float r25Lm = dot(r25C, vec3(0.2126, 0.7152, 0.0722));
          r25C *= r25Lm > 0.68 ? min(0.68 + (r25Lm - 0.68) * 0.30, 0.84) / r25Lm : 1.0;
          r25C.b = min(r25C.b, r25C.g * 0.50);
          diffuseColor.rgb = mix(diffuseColor.rgb, r25C, hkR25); }`;
// R25 (brief_r25 #1, horizon silhouette): looking toward the sun the camera sees the shade side of every crown = black
// cut-out. Add a warm yellow-green transmission on shade-side leaves when the view runs toward the sun (pow 4 lobe) and a
// small far fill (18-70 m) so distant crowns keep a lit mid-tone; both as emissive (after the R23 / R24 damp), x albedo.
// Plus a sun-side fill (x0.30 albedo on sun / up-facing leaves): the R24 crowns render dark (crown meanL ~50 / 255) from
// in-canopy shadowing, and the albedo is already capped at 0.84 (wash-out guard), so the extra brightness comes as light.
const R25_EMI = `
{ vec3 r25V = vR25W - cameraPosition; float r25D = length(r25V); r25V /= max(r25D, 1e-3);
  float r25Shade = 1.0 - smoothstep(-0.10, 0.50, vR22Lit);
  float r25Back = pow(max(dot(r25V, normalize(r22Sun)), 0.0), 4.0);
  float r25Far = smoothstep(18.0, 70.0, r25D);
  float r25SunE = smoothstep(0.0, 0.70, vR22Lit) * (0.6 + 0.4 * smoothstep(0.0, 0.80, vR24Up));
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.95, 1.10, 0.42) * (r25Back * r25Shade * 0.90 + r25Far * 0.30 * (0.4 + 0.6 * r25Shade)) * hkR25;
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.00, 1.05, 0.70) * r25SunE * 0.30 * hkR25; }`;
// R25 (brief_r25 #2): near fade pushed to smoothstep(2, 8 m) (R24: 1-4.5 m): cards < ~4.5 m are gone after the alpha test,
// 4.5-8 m erode from the edge, >= 8 m untouched. Sky guard: cards high in the frame (view elevation > ~20-45 deg) and
// beyond 2.5-4.5 m keep >= 0.85 coverage, so the fade cannot punch sky holes overhead. Replaces R24_FADE when R25 is
// installed; at hkR25 = 0 it is exactly R24_FADE's value.
const R25_FADE = `
        { float r24D = length(vViewPosition), r24Fd = smoothstep(1.0, 4.5, r24D), r25Fd = smoothstep(2.0, 8.0, r24D);
          float r25Sky = smoothstep(0.35, 0.70, -vViewPosition.y / max(r24D, 1e-3)) * smoothstep(2.5, 4.5, r24D);
          r25Fd = max(r25Fd, 0.85 * r25Sky);
          diffuseColor.a *= mix(1.0, mix(r24Fd, r25Fd, hkR25), hkR24 * hkR23); }`;
const R25_V = `
        { vec4 r25P = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            r25P = instanceMatrix * r25P;
          #endif
          vR25W = (modelMatrix * r25P).xyz; }`;
// R26 (brief_r26 #1) ROOT CAUSE of 'R25 fade did not move coverPct': (a) the leaf atlas alpha is ~binary (1 inside a leaf),
// so alpha x fade only removes a card where fade < alphaTest 0.32, i.e. smoothstep(2, 8) cut at d < ~4.3 m only; 4.3-8 m cards
// pass unchanged; (b) the sky guard kept >= 0.85 for every card above ~20 deg in view elevation beyond 4.5 m, and the 02_street
// crown (camera 5 m up, crown 5-12 m away, upper-left of the frame) is exactly that; (c) bark was never faded (branch across
// the frame). (d) the capture metric counted any L < 40 pixel (shaded asphalt / lawn) as 'leaf', so even a real fade would
// barely move it (R25 blackPct 59 -> 45 at the same coverPct = leaves only turned from black to green).
// R26: whole leaf CLUSTERS are dropped by a stable world-cell hash (1.8 m cells) with keep = smoothstep(6, 18 m), floor 0.10
// beyond 3-5 m (a near crown keeps ~10 % of its clumps instead of going bare): discard is
// independent of the alpha map / alphaTest. Sky guard by WORLD elevation of the camera->leaf ray (overhead canopy: > ~30-53 deg,
// beyond 3-5 m) keeps >= 0.80, so looking up from under a crown cannot open sky holes; a crown seen level (street) is not guarded. Remaining 6-14 m cards shrink (alpha x 0.45-1). Upper bark (> ~2.6-3.6 m above the root) uses the SAME
// cells, so a removed leaf clump takes its twig along; the trunk is never culled. Shadows use three's depth material (no
// onBeforeCompile) = unchanged. hkR26 = 0: keep = 1, alpha x 1 = exactly R25.
const R26_KEEP = W => `float r26D = length(vViewPosition), r26El = (${W}.y - cameraPosition.y) / max(length(${W} - cameraPosition), 1e-3);
          float r26Keep = max(max(smoothstep(6.0, 18.0, r26D), 0.10 * smoothstep(3.0, 5.0, r26D)), 0.80 * smoothstep(0.50, 0.80, r26El) * smoothstep(3.0, 5.0, r26D));`;
const R26_FADE = `
        { ${R26_KEEP('vR25W')}
          float r26H = fract(sin(dot(floor(vR25W / 1.8), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          if (r26H > mix(1.0, r26Keep, hkR26)) discard;
          diffuseColor.a *= mix(1.0, 0.45 + 0.55 * smoothstep(6.0, 14.0, r26D), hkR26); }`;
const R26_BARK = `
        { ${R26_KEEP('vR26B.xyz')}
          float r26H = fract(sin(dot(floor(vR26B.xyz / 1.8), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          r26Keep = mix(1.0, r26Keep, smoothstep(2.6, 3.6, vR26B.w));   // trunk / low limbs never culled (no floating crowns)
          if (r26H > mix(1.0, r26Keep, hkR26)) discard; }`;
const R26_BV = `
      { vec4 r26P = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          r26P = instanceMatrix * r26P;
        #endif
        vec3 r26Wp = (modelMatrix * r26P).xyz;
        vR26B = vec4(r26Wp, r26Wp.y - (modelMatrix * vec4(r22B, 1.0)).y); }`;
// R27 (brief_r27 #3) near trees were bare at 5-8 m (R26 keep floor 0.10: hanging clumps on naked twigs). R27 keep =
// max(ss(5, 16 m), (0.20 + 0.45 x ss(0.00, 0.25, worldElev)) x ss(2.5, 4.5 m), R26 sky guard) on 0.9 m cells (R26: 1.8 m):
// 2x the clumps at 5-8 m seen level, crown parts above eye level kept up to 0.65 (full crown outline) while the low hanging part in
// front of the street stays sparse; smaller cells = many small gaps instead of a few huge holes. keep27 >= keep26 at every
// distance / elevation (sky-hole protection cannot regress). Bark uses the same 0.9 m cells (a removed clump takes its twig).
// hkR27 = 0: r26Keep / r26H are mixed back to the exact R26 values (mix(a, b, 0) = a).
const R27_KEEP = W => `
          { float r27Keep = max(max(smoothstep(5.0, 16.0, r26D), (0.20 + 0.45 * smoothstep(0.00, 0.25, r26El)) * smoothstep(2.5, 4.5, r26D)), 0.80 * smoothstep(0.50, 0.80, r26El) * smoothstep(3.0, 5.0, r26D));
            float r27H = fract(sin(dot(floor(${W} / 0.9), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            r26Keep = mix(r26Keep, r27Keep, hkR27); r26H = mix(r26H, r27H, hkR27); }`;
const R27_DISC = '\n          if (r26H > mix(1.0, r26Keep, hkR26)) discard;', R27_GUARD = '\n          r26Keep = mix(1.0, r26Keep, smoothstep(2.6, 3.6, vR26B.w));';
const R27_FADE = R26_FADE.replace(R27_DISC, R27_KEEP('vR25W') + R27_DISC);
const R27_BARK = R26_BARK.replace(R27_GUARD, R27_KEEP('vR26B.xyz') + R27_GUARD);
// hkR26.leafMask(1): leaves -> pure yellow, bark -> pure green (after the cull = what is really on screen)
function r26Patch(shader, kind) {
  shader.uniforms.hkR26 = R26K; shader.uniforms.r26LeafMask = R26_LEAFMASK; if (R27_ON) shader.uniforms.hkR27 = R27K;
  let f = shader.fragmentShader;
  if (kind === 'bark') f = R26_DECL + (R27_ON ? R27_DECL : '') + 'varying vec4 vR26B;\n' + f.replace('#include <alphatest_fragment>', (R27_ON ? R27_BARK : R26_BARK) + '\n        #include <alphatest_fragment>');
  else f = R26_DECL + (R27_ON ? R27_DECL : '') + f;
  const O = f.includes('#include <opaque_fragment>') ? '#include <opaque_fragment>' : '#include <output_fragment>';
  shader.fragmentShader = 'uniform float r26LeafMask;\n' + f.replace(O, `if (r26LeafMask > 0.5) outgoingLight = ${kind === 'leaf' ? 'vec3(1.0, 1.0, 0.0)' : 'vec3(0.0, 1.0, 0.0)'};\n` + O);
}
function patch(mat, kind, U) {
  mat.onBeforeCompile = shader => {
    shader.uniforms.r22T = U.time; shader.uniforms.r22Wind = U.wind;
    shader.uniforms.r22Sun = U.sun;
    if (R23_ON) shader.uniforms.hkR23 = R23U;
    if (R24_ON && kind === 'leaf') shader.uniforms.hkR24 = R24U;
    if (R25_ON && kind === 'leaf') shader.uniforms.hkR25 = R25K;
    shader.vertexShader = (R26_ON && kind === 'bark' ? 'varying vec4 vR26B;\n' : '') + 'uniform float r22T;\nuniform float r22Wind;\n' + (kind === 'leaf' ? 'uniform vec3 r22Sun;\nvarying float vR22Lit;\n' + (R24_ON ? 'varying float vR24Up;\n' : '') + (R25_ON ? 'varying vec3 vR25W;\n' : '') : '') + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    {
      #ifdef USE_INSTANCING
        vec3 r22B = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 r22B = vec3(0.0);
      #endif
      float r22Ph = dot(r22B.xz, vec2(0.37, 0.61));
      float r22H = clamp(position.y, 0.0, 1.2);
      float r22S = r22H * r22H * r22Wind;
      transformed.x += r22S * (0.010 * sin(r22T * 0.83 + r22Ph) + 0.004 * sin(r22T * 2.1 + r22Ph * 1.7));
      transformed.z += r22S * 0.008 * cos(r22T * 0.71 + r22Ph * 1.3);
      ${kind === 'leaf' ? 'transformed += r22H * 0.0035 * r22Wind * sin(r22T * 5.3 + dot(position, vec3(31.0, 17.0, 23.0))) * vec3(1.0, 0.5, 1.0);' : ''}
      ${kind === 'leaf' ? `{ vec3 r22N = objectNormal;   // R22b: world normal . sun (instance inverse-transpose like defaultnormal_vertex)
        #ifdef USE_INSTANCING
          mat3 r22M = mat3(instanceMatrix);
          r22N = r22M * (r22N / vec3(dot(r22M[0], r22M[0]), dot(r22M[1], r22M[1]), dot(r22M[2], r22M[2])));
        #endif
        vR22Lit = dot(normalize(mat3(modelMatrix) * r22N), r22Sun);${R24_ON ? '\n        vR24Up = normalize(mat3(modelMatrix) * r22N).y;' : ''}${R25_ON ? R25_V : ''} }` : ''}${R26_ON && kind === 'bark' ? R26_BV : ''}
    }`);
    if (kind === 'leaf') {
      shader.fragmentShader = 'varying float vR22Lit;\n' + (R23_ON ? '#ifndef R23_UNI\n#define R23_UNI\nuniform float hkR23;\n#endif\n' : '') + (R24_ON ? R24_DECL + 'varying float vR24Up;\n' : '') + (R25_ON ? R25_DECL + 'varying vec3 vR25W;\nuniform vec3 r22Sun;\n' : '') + shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
        { float r22L = smoothstep(-0.30, 0.80, vR22Lit);   // R22b: sun side yellow-green, shade side deep green
          ${R23_ON ? `// R23: deep green shade side, sun side only mildly yellow-green, blue capped vs green (no cyan cast)
          diffuseColor.rgb *= mix(mix(vec3(0.58, 0.74, 0.55), vec3(1.08, 1.08, 0.66), r22L),
            mix(vec3(0.56, 0.70, 0.42), vec3(1.00, 1.02, 0.62), smoothstep(-0.15, 0.90, vR22Lit)), hkR23);
          diffuseColor.b = mix(diffuseColor.b, min(diffuseColor.b, diffuseColor.g * 0.58), hkR23); }${R24_ON ? R24_LIFT : ''}${R25_ON ? R25_LIFT : ''}` :
          'diffuseColor.rgb *= mix(vec3(0.58, 0.74, 0.55), vec3(1.08, 1.08, 0.66), r22L); }'}`)
        .replace('#include <emissivemap_fragment>', R23_ON ? '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(1.0, 0.72, hkR23);' + (R24_ON ? '\ntotalEmissiveRadiance *= mix(1.0, 1.18, hkR24 * hkR23);   // R24: 0.72 x 1.18 = 0.85 damp' : '') + (R25_ON ? R25_EMI : '') : '#include <emissivemap_fragment>')
        .replace('#include <alphatest_fragment>', `
        #ifdef USE_MAP
        { vec2 r22d = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * 1024.0;   // keep coverage in the mips (no far sieve)
          float r22Mip = clamp(log2(max(max(r22d.x, r22d.y), 1.0)), 0.0, 5.0);
          diffuseColor.a = clamp(diffuseColor.a * (1.0 + ${R23_ON ? 'mix(0.30, 0.40, hkR23)' : '0.30'} * r22Mip), 0.0, 1.0); }
        #endif${R25_ON ? R25_FADE : R24_ON ? R24_FADE : ''}${R26_ON ? (R27_ON ? R27_FADE : R26_FADE) : ''}
        #include <alphatest_fragment>`)
        // both card faces keep the lobe-outward shading normal (no dark back face)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n  normal *= faceDirection;\n#endif');
    }
    if (R26_ON) r26Patch(shader, kind);
  };
  mat.customProgramCacheKey = () => 'r22b-' + kind + (R26_ON ? '-r26' : '') + (R27_ON ? '-r27' : '') + (R23_ON ? '-r23' : '') + (R24_ON && kind === 'leaf' ? '-r24' : '') + (R25_ON && kind === 'leaf' ? '-r25' : '');
}

export function buildR22Kit({ coarse = false, time = null } = {}) {
  const U = { time: time || { value: 0 }, wind: { value: 1 }, sun: { value: new V(-0.6, 0.55, -0.58).normalize() } };
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x7e766e, roughness: 1, metalness: 0 });
  barkMat.name = 'r22 bark';
  const leafMat = new THREE.MeshStandardMaterial({ map: leafAtlas(), alphaTest: 0.32, side: THREE.DoubleSide, vertexColors: true,
    roughness: 0.86, metalness: 0, emissive: 0x0e1a07, emissiveIntensity: 1 });
  leafMat.name = 'r22 leaves';
  patch(barkMat, 'bark', U); patch(leafMat, 'leaf', U);
  const loader = new THREE.TextureLoader();
  const T = n => loader.loadAsync(`./assets/textures/bark_brown_02_${n}_1k.jpg`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }).catch(() => null);
  const ready = Promise.all([T('diffuse'), T('nor_gl'), T('rough')]).then(([d, n, r]) => {
    if (d) { d.colorSpace = THREE.SRGBColorSpace; barkMat.map = d; }
    if (n) { barkMat.normalMap = n; barkMat.normalScale.set(1.4, 1.4); }
    if (r) barkMat.roughnessMap = r;
    barkMat.needsUpdate = true;
  });
  const types = {};
  for (const [file, spec] of Object.entries(SPECS)) {
    const tree = genTree(spec);
    const bark = [0, 1, 2].map(l => barkGeo(tree, spec, l));
    const leaves = [0, 1, 2].map(l => leafGeo(tree, spec, l, coarse));
    const leaves23 = R23_ON ? [0, 1, 2].map(l => leafGeo23(tree, spec, l, coarse)) : null;   // R23 swap-in (same attributes)
    const tris = g => g.index.count / 3;
    types[file] = { spec, bark, leaves, leaves23, tree };
    R22_STATS.kit[file] = { branches: tree.branches.length, clusters: leaves.map(g => g.userData.clusters), barkTris: bark.map(tris), leafTris: leaves.map(tris),
      ...(leaves23 ? { clusters23: leaves23.map(g => g.userData.clusters), leafTris23: leaves23.map(tris) } : {}) };
  }
  return { types, barkMat, leafMat, ready, uniforms: U, coarse, ownTime: !time };
}

// ---------------------------------------------------------------- scene install: per-type x 3 LOD instanced buckets
const dummy = new THREE.Object3D();
function restMatrix(t) {
  dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(t.lean || 0, t.yaw || 0, 0, 'YXZ'); dummy.scale.set(t.width, t.height, t.width);
  dummy.updateMatrix(); return dummy.matrix.clone();
}
const h01 = (x, z, s) => { const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v); };

export function installR22({ woodland, kit, coarse = false, far = 152, sunDir = null, r21Canopy = () => null, r17Group = () => null }) {
  if (sunDir && sunDir.isVector3) kit.uniforms.sun.value.copy(sunDir).normalize();
  const group = new THREE.Group();
  group.name = 'R22 trees';
  const byType = new Map();
  for (const t of woodland.trees || []) if (t && R22_FILES.has(t.file) && kit.types[t.file]) {
    if (!byType.has(t.file)) byType.set(t.file, []);
    byType.get(t.file).push(t);
  }
  const sets = [];
  const one = new THREE.Color(1, 1, 1);
  for (const [file, list] of byType) {
    const kt = kit.types[file];
    const lods = [0, 1, 2].map(l => {
      const mk = (geo, mat, leaf) => {
        const m = new THREE.InstancedMesh(geo, mat, list.length);
        m.setColorAt(0, one); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = l < 2;
        m.userData.r21Own = 1; m.name = `r22 ${file} ${leaf ? 'leaves' : 'bark'} lod${l}`;
        group.add(m); return m;
      };
      return { bark: mk(kt.bark[l], kit.barkMat, false), leaf: mk(kt.leaves[l], kit.leafMat, true) };
    });
    for (const t of list) {
      const h = t.hue ?? h01(t.x, t.z, 1), a = h01(t.x, t.z, 2), b = h01(t.x, t.z, 3);
      const sh = 0.96 + a * 0.20;   // R22b: brighter
      // deep green crowns with per-tree variety; only ~8% get a warm olive / turning cast (accent, never orange)
      const leaf = h > 0.92 ? new THREE.Color(1.10 * sh, 0.98 * sh, 0.70 * sh) : new THREE.Color((0.90 + b * 0.16) * sh, sh, (0.76 + (1 - b) * 0.16) * sh);
      const bk = 0.82 + b * 0.30;
      // R23: per-tree tint without the blue lift (R22 b 0.76-0.92 pushed whole crowns toward cyan); same brightness range as
      // R22 (selftest_r23: vertex x tint luminance already ~30 % lower from the deep-green palette, crowns must not go black)
      const s23 = 0.96 + a * 0.20;
      const leaf23 = h > 0.92 ? new THREE.Color(1.04 * s23, 0.92 * s23, 0.56 * s23) : new THREE.Color((0.86 + b * 0.14) * s23, s23, (0.60 + (1 - b) * 0.12) * s23);
      t._r22 = { rest: restMatrix(t), cur: null, leaf, leaf23, bark: new THREE.Color(bk, bk * 0.97, bk * 0.94) };
    }
    sets.push({ file, list, lods, kt });
    R22_STATS.trees[file] = list.length;
  }
  const where = new Map();
  woodland.onTreeMatrix?.((tree, m) => {
    if (!tree._r22) return;
    (tree._r22.cur || (tree._r22.cur = new THREE.Matrix4())).copy(m);
    const w = where.get(tree); if (!w) return;
    for (const { mesh, i } of w) { mesh.setMatrixAt(i, m); mesh.instanceMatrix.needsUpdate = true; }
  });
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), dir = new V(), lastDir = new V();
  let lastX = 1e9, lastZ = 1e9, frame = 0, force = true, use23 = false;   // R23: leaves23 + leaf23 tint while hkR23 is on
  const nearD = coarse ? 12 : 22, midD = coarse ? 42 : 62;
  function rebucket(camera) {
    camera.updateMatrixWorld(); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    where.clear();
    const cx = camera.position.x, cz = camera.position.z, tot = [0, 0, 0];
    for (const s of sets) {
      const n = [0, 0, 0];
      for (const t of s.list) {
        const r = Math.max(t.width * 0.75, t.height * 0.55), d = Math.hypot(t.x - cx, t.z - cz) - r;
        if (d > far) continue;
        if (d > 25) { sph.center.set(t.x, t.y + t.height * 0.55, t.z); sph.radius = r + 4; if (!frustum.intersectsSphere(sph)) continue; }
        const l = d < nearD ? 0 : d < midD ? 1 : 2, L = s.lods[l], i = n[l]++, m = t._r22.cur || t._r22.rest;
        L.bark.setMatrixAt(i, m); L.leaf.setMatrixAt(i, m);
        L.bark.setColorAt(i, t._r22.bark); L.leaf.setColorAt(i, use23 ? t._r22.leaf23 : t._r22.leaf);
        where.set(t, [{ mesh: L.bark, i }, { mesh: L.leaf, i }]);
      }
      for (let l = 0; l < 3; l++) {
        for (const m of [s.lods[l].bark, s.lods[l].leaf]) { m.count = n[l]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
        tot[l] += n[l];
      }
    }
    R22_STATS.buckets = tot; R22_STATS.rebuckets++;
  }
  function update(camera, day = true) {
    const on = R22U.value > 0.5;
    group.visible = on;
    const c21 = r21Canopy(!on); if (c21) c21.visible = !on;   // R21 big disc cards: never built while R22 is on, built lazily on hkR22(0)
    if (on) { const g17 = r17Group(); if (g17) g17.visible = false; }   // R17 twig forks belong to the GLB crowns
    const w23 = R23_ON && R23U.value > 0.5;
    if (w23 !== use23) {   // R23 A/B: swap leaf geometry (same attributes / material = no recompile) + re-tint on the next rebucket
      use23 = w23; force = true; R22_STATS.r23Swaps = (R22_STATS.r23Swaps || 0) + 1;
      for (const s of sets) if (s.kt.leaves23) s.lods.forEach((L, l) => { L.leaf.geometry = use23 ? s.kt.leaves23[l] : s.kt.leaves[l]; });
    }
    if (!on || !camera) return;
    if (kit.ownTime) kit.uniforms.time.value = performance.now() * 0.001;
    for (const s of sets) for (let l = 0; l < 2; l++) { s.lods[l].leaf.castShadow = day; s.lods[l].bark.castShadow = day; }
    frame++;
    camera.getWorldDirection(dir);
    if (force || Math.hypot(camera.position.x - lastX, camera.position.z - lastZ) > 2.5 || dir.dot(lastDir) < 0.985 || frame % 45 === 0) {
      rebucket(camera); force = false; lastX = camera.position.x; lastZ = camera.position.z; lastDir.copy(dir);
    }
  }
  return {
    group, update,
    refresh: () => { force = true; },
    info: () => ({ installed: 1, on: R22U.value, coarse: coarse ? 1 : 0, trees: { ...R22_STATS.trees }, buckets: [...R22_STATS.buckets],
      rebuckets: R22_STATS.rebuckets, kit: R22_STATS.kit, r23: { boot: R23_ON ? 1 : 0, leaves23: use23 ? 1 : 0, swaps: R22_STATS.r23Swaps || 0 } }),
    atlas: kit.leafMat.map,   // R23: leafy shrubs reuse the leaf atlas
  };
}
