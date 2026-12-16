// R25 (combat_overhaul/outdoor_aaa/brief_r25.md): on top of R24. Gate in r25-gate.js: ?r25=0 (or ?r24=0 / ?r23=0) at boot =
// nothing installed / injected (exact R24 programs + geometry). window.hkR25(0|1) live = same-frame A/B: shaders read
// R25K (= hkR25 x hkR24 x hkR23, a getter), geometry picks go through R24's own swap lists (s.b25), no recompile after boot.
// Parts:
//   1. crowns     - r22-trees.js leaf shader R25_LIFT (stronger sun / up-facing yellow-green lift, shoulder 0.80, blue cap)
//                   + R25_EMI (shade-side back-light transmission toward the sun + 18-70 m far fill = no horizon silhouette).
//   2. near fade  - r22-trees.js R25_FADE: alpha x smoothstep(2, 8 m) (R24 1-4.5 m), sky guard for cards high in frame.
//   3. walls      - r24-look.js WALL_F25: grime x2-3 on the landmark facade (same fields as R24 + soot band + dirt gradient).
//   4. shrubs / grass / litter - HERE: new geometry for the R24 swap slots (deep-green layered shrub sprigs, short curled
//                   dark tufts, curled dark leaves) + colour chains on the materials that still showed pale / orange:
//                   R18 debris 'r18 leaf' (LEAF_PAL orange-tan) / 'r18 weed', R15 lawn litter + lawn tufts + lawn shrubs,
//                   R21 fan (straw) + pile, R23/R24 shrub core + cards (albedo cap, roughness 1 = no pale sheen).
//                   r21-ref.js ground 'fallen-leaf litter' patches (flat orange x(1.5, 0.85, 0.4)) -> olive-brown under hkR25.
//                   Not touched: R20 scatter (one material shared by stone / twig / pile / fan; its pile is already the
//                   R24 litter geometry x dark instance colour).
import * as THREE from './vendor/three.module.min.js';
import { R25_ON, R25U, R25K, R25_DECL } from './r25-gate.js';
import { shrubCoreGeo } from './r23-look.js';
export { R25_ON, R25U, R25K };
export const R25_STATS = { b25: { geo: 0, shrub: 0 }, chained: {}, chainSkipped: [], late: 0 };
const TAU = Math.PI * 2, V = THREE.Vector3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const randUnit = rnd => { const z = rnd() * 2 - 1, a = rnd() * TAU, r = Math.sqrt(1 - z * z); return new V(r * Math.cos(a), z, r * Math.sin(a)); };
const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
const mats = o => (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);

// ================================================================ 4a. shrubs
function shrubBlobs(coarse) {   // same blobs as r23 / r24 (seed 2301): R25 sprigs sit on the same mass
  const rnd = mulberry(2301), N = coarse ? 5 : 7, blobs = [[0, 0.32, 0, 0.60, 0.44, 0.56]];
  for (let i = 1; i < N; i++) {
    const a = rnd() * TAU, d = 0.25 + rnd() * 0.32;
    blobs.push([Math.cos(a) * d, 0.18 + rnd() * 0.38, Math.sin(a) * d * 0.8, 0.26 + rnd() * 0.22, 0.22 + rnd() * 0.18, 0.24 + rnd() * 0.20]);
  }
  return blobs;
}
// core: R23 core (deep), shrunk a little, green pushed (R24 lifted it x1.65 = the pale lump)
export function shrubCoreGeo25(coarse = false) {
  const g = shrubCoreGeo(coarse).clone(), p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) * 0.82, p.getY(i) * 0.88, p.getZ(i) * 0.82);
    c.setXYZ(i, c.getX(i) * 1.05, c.getY(i) * 1.30, c.getZ(i) * 0.90);
  }
  g.computeBoundingSphere();
  g.name = 'r25-shrub-core';
  return g;
}
// cards: 8 outer sprigs (stand off the mass: lobed outline) + 4 inner sprigs (inside the shell: dark depth layer), 9 cards
// each. Palette in deep greens: under / inner 0.15-0.24 g, mid 0.38, sunlit top 0.51 yellow-green (luma <= ~0.50), 3 % dead.
export const SHRUB25_PAL = { inner: [0.13, 0.21, 0.08], under: [0.15, 0.24, 0.09], mid: [0.24, 0.38, 0.13], lit: [0.38, 0.51, 0.16], dead: [0.30, 0.25, 0.13] };
export function shrubCardGeo25(coarse = false) {
  const rnd = mulberry(2503), blobs = shrubBlobs(coarse), SO = coarse ? 6 : 8, SI = coarse ? 2 : 4, per = coarse ? 6 : 9;
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const sun = new V(-0.6, 0.55, -0.58).normalize(), P = SHRUB25_PAL;
  const wsum = blobs.reduce((s, b) => s + b[3] * b[5], 0);
  for (let si = 0; si < SO + SI; si++) {
    const inner = si >= SO;
    let pick = rnd() * wsum, B = blobs[0];
    for (const b of blobs) { pick -= b[3] * b[5]; if (pick <= 0) { B = b; break; } }
    const [bx, by, bz, sx, sy, sz] = B, u = randUnit(rnd);
    if (u.y < -0.2) u.y = -u.y * 0.4; u.normalize();
    const out = inner ? 0.55 + rnd() * 0.35 : 1.0 + rnd() * 0.45;
    const c0 = new V(bx + u.x * sx * out, Math.max(0.08, by + u.y * sy * out), bz + u.z * sz * out);
    const sr = inner ? 0.10 + rnd() * 0.08 : 0.07 + rnd() * 0.09;
    const lit = clamp(0.25 + u.y * 0.6 + u.dot(sun) * 0.35, 0, 1);
    for (let j = 0; j < per; j++) {
      const p = c0.clone().addScaledVector(randUnit(rnd), sr * (0.25 + 0.75 * rnd())).addScaledVector(u, sr * 0.3 * rnd());
      p.y = Math.max(0.04, p.y);
      const s = j === 0 && rnd() < 0.4 ? 0.26 + rnd() * 0.10 : 0.12 + rnd() * 0.14;
      const nrm = u.clone().multiplyScalar(0.55).addScaledVector(randUnit(rnd), 0.8).normalize();
      let up = new V(0, 1, 0).addScaledVector(nrm, -nrm.y); if (up.lengthSq() < 0.04) up = new V(1, 0, 0).addScaledVector(nrm, -nrm.x); up.normalize();
      up.applyAxisAngle(nrm, (rnd() - 0.5) * 2.8);
      const right = new V().crossVectors(up, nrm).normalize();
      const sn = u.clone().multiplyScalar(0.65).add(new V(0, 0.55, 0)).normalize();
      const k = 0.85 + rnd() * 0.25, under = p.y < by * 0.55 || u.y < -0.05;
      let c = inner ? P.inner : under ? P.under : P.mid;
      if (!inner && !under && lit > 0.50 && rnd() < 0.55) c = P.lit;
      if (rnd() < 0.03) c = P.dead;
      c = c.map(x => x * k);
      const cell = rnd() * 4 | 0, u0 = (cell & 1) * 0.5 + 0.004, u1 = u0 + 0.492, vT = (cell >> 1) * 0.5 + 0.004, vB = vT + 0.492;
      const base = pos.length / 3;
      for (const [a, b, U, Vv] of [[-0.5, -0.42, u0, vB], [0.5, -0.42, u1, vB], [0.5, 0.58, u1, vT], [-0.5, 0.58, u0, vT]]) {
        pos.push(p.x + (right.x * a + up.x * b) * s, p.y + (right.y * a + up.y * b) * s, p.z + (right.z * a + up.z * b) * s);
        nor.push(sn.x, sn.y, sn.z); uv.push(U, Vv); col.push(...c);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  geo.name = 'r25-shrub-leaves';
  return geo;
}

// ================================================================ 4b. grass tuft
// 14 blades (coarse 9) over an 8 cm disc, own random facing, 3 segments along a curve whose angle from vertical grows
// from 0.15-0.40 rad to 0.9-1.6 rad (low arc, bends over: not an upright pale spike), 3-8 cm tall, width tapers to 40 %.
// Colour per vertex: root x0.65, mid x1, tip x0.88 (tip DARKER than the mid, no pale tip), 92 % deep green, 8 % dull dry.
export const TUFT25_G = [[0.050, 0.090, 0.030], [0.075, 0.135, 0.045], [0.100, 0.180, 0.060], [0.090, 0.165, 0.055]];
export const TUFT25_DRY = [0.16, 0.14, 0.07];
export function tuftGeo25(coarse = false) {
  const rnd = mulberry(2524), pos = [], col = [], nor = [];
  const B = coarse ? 9 : 14, SEG = 3;
  for (let b = 0; b < B; b++) {
    const ra = rnd() * TAU, rr = 0.08 * Math.sqrt(rnd()), bx = Math.cos(ra) * rr, bz = Math.sin(ra) * rr;
    const yaw = rnd() * TAU, dx = Math.cos(yaw), dz = Math.sin(yaw), px = -dz, pz = dx;
    const h = 0.03 + rnd() * 0.05, w = 0.008 + rnd() * 0.007, a0 = 0.15 + rnd() * 0.25, a1 = 0.9 + rnd() * 0.7;
    const base = rnd() < 0.08 ? TUFT25_DRY : TUFT25_G[rnd() * TUFT25_G.length | 0], v = 0.85 + rnd() * 0.3;
    const C = [0.65, 0.85, 1.0, 0.88].map(m => base.map(x => x * m * v));
    const P = [[bx, 0, bz]];
    for (let s = 0; s < SEG; s++) {
      const t = (s + 0.5) / SEG, ang = a0 + (a1 - a0) * t, L = h / SEG * 1.15, q = P[s];
      P.push([q[0] + dx * Math.sin(ang) * L, q[1] + Math.cos(ang) * L, q[2] + dz * Math.sin(ang) * L]);
    }
    for (let s = 0; s < SEG; s++) {
      const wa = w * (1 - 0.6 * s / SEG) * 0.5, wb = w * (1 - 0.6 * (s + 1) / SEG) * 0.5, A = P[s], Bq = P[s + 1];
      const l0 = [A[0] - px * wa, A[1], A[2] - pz * wa], r0 = [A[0] + px * wa, A[1], A[2] + pz * wa];
      const l1 = [Bq[0] - px * wb, Bq[1], Bq[2] - pz * wb], r1 = [Bq[0] + px * wb, Bq[1], Bq[2] + pz * wb];
      pos.push(...l0, ...r0, ...r1, ...l0, ...r1, ...l1);
      col.push(...C[s], ...C[s], ...C[s + 1], ...C[s], ...C[s + 1], ...C[s + 1]);
      const fn = new V(-dx * 0.35, 1, -dz * 0.35).normalize();
      for (let i = 0; i < 6; i++) nor.push(fn.x, fn.y, fn.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  g.name = 'r25-tuft';
  return g;
}

// ================================================================ 4c. litter
// 9 separate leaves over a 0.30 m patch, curled (tips / edges lift 1-2.5 cm) and tilted (not a flat plate), dark brown /
// olive palette (max channel 0.30, r/g <= 1.30 = no orange).
export const LITTER25_PAL = [[0.22, 0.17, 0.09], [0.19, 0.17, 0.09], [0.26, 0.22, 0.12], [0.15, 0.13, 0.08], [0.24, 0.23, 0.12], [0.30, 0.24, 0.13], [0.13, 0.12, 0.07]];
export function litterGeo25() {
  const rnd = mulberry(2525), pos = [], col = [], nor = [], idx = [];
  const shape = [[0, 0.5], [0.42, 0.15], [0.36, -0.22], [0, -0.5], [-0.36, -0.22], [-0.42, 0.15]];
  for (let j = 0; j < 9; j++) {
    const r = Math.sqrt(rnd()) * 0.30, a = rnd() * TAU, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const yaw = rnd() * TAU, L = 0.04 + rnd() * 0.035, W = L * (0.45 + rnd() * 0.4), curl = 0.010 + rnd() * 0.015, tipUp = rnd() * 0.012;
    const tx = (rnd() - 0.5) * 1.1, tz = (rnd() - 0.5) * 1.1, lift = 0.004 + j * 0.0012;
    const v = 0.85 + rnd() * 0.3, c = LITTER25_PAL[rnd() * LITTER25_PAL.length | 0].map(x => x * v);
    const cs = Math.cos(yaw), sn = Math.sin(yaw), v0 = pos.length / 3;
    const n = new V(-tx * 0.5, 1, -tz * 0.5).normalize();
    const Pt = (lx, lz, y) => { const x = lx * cs - lz * sn, z = lx * sn + lz * cs; pos.push(cx + x, lift + y + x * tx * 0.3 + z * tz * 0.3, cz + z); nor.push(n.x, n.y, n.z); };
    Pt(0, 0, 0.002); col.push(...c);
    for (const [u, w] of shape) { Pt(u * W, w * L * 2, Math.abs(u) * curl * 2.0 + Math.max(0, w) * tipUp * 2); col.push(c[0] * 0.90, c[1] * 0.90, c[2] * 0.90); }
    for (let k = 0; k < 6; k++) idx.push(v0, v0 + 1 + k, v0 + 1 + (k + 1) % 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  g.name = 'r25-litter';
  return g;
}

// ================================================================ 4d. colour chains (albedo remap / cap, x hkR25)
// Inserted right before the lights chunk (after every earlier albedo edit incl. R23 / R24 tints), so the result is the
// final albedo. vR25Var = per-instance hash (0.5 without instancing). GLSL bodies edit r25c (start = diffuseColor.rgb).
export const CHAIN = {
  litter: `  vec3 r25T = mix(vec3(1.16, 1.00, 0.56), vec3(0.92, 1.00, 0.50), step(0.55, vR25Var));   // brown vs olive, never orange
  r25c = vec3(r25L) * r25T * (0.66 + 0.24 * vR25Var);
  r25c *= min(1.0, 0.26 / max(dot(r25c, vec3(0.2126, 0.7152, 0.0722)), 1e-3));`,
  grass: `  r25c = mix(r25c, vec3(r25L) * vec3(0.70, 1.06, 0.46), 0.60);                            // deep green, little straw
  r25c *= min(1.0, 0.22 / max(dot(r25c, vec3(0.2126, 0.7152, 0.0722)), 1e-3)) * (0.85 + 0.25 * vR25Var);   // albedo cap: no pale tips`,
  shrub: `  r25c *= min(1.0, 0.30 / max(r25L, 1e-3));                                              // albedo cap: no pale lump
  r25c.b = min(r25c.b, r25c.g * 0.55);`,
};
const LIGHTS = ['#include <lights_physical_fragment>', '#include <lights_lambert_fragment>', '#include <lights_phong_fragment>'];
const CH_DONE = new WeakSet();
export function chain25(m, key, kind) {
  if (!R25_ON || !m || !CHAIN[kind] || CH_DONE.has(m)) return false;
  CH_DONE.add(m);
  const prev = m.onBeforeCompile;
  const ownKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const prevSrc = typeof prev === 'function' ? prev.toString() : '';
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R25_CH')) return;
    const L = LIGHTS.find(s => sh.fragmentShader.includes(s));
    if (!L || !sh.vertexShader.includes('#include <begin_vertex>')) { R25_STATS.chainSkipped.push(key); return; }
    const rough = L === LIGHTS[0] && kind !== 'litter' ? '\n  roughnessFactor = mix(roughnessFactor, 1.0, hkR25);' : '';
    sh.uniforms.hkR25 = R25K;
    sh.vertexShader = 'varying float vR25Var;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vR25Var = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233)) + 3.1) * 43758.5453);
#else
  vR25Var = 0.5;
#endif`);
    sh.fragmentShader = '#define R25_CH\n' + R25_DECL + 'varying float vR25Var;\n' + sh.fragmentShader.replace(L, `{ vec3 r25c = diffuseColor.rgb; float r25L = dot(r25c, vec3(0.2126, 0.7152, 0.0722));
${CHAIN[kind]}
  diffuseColor.rgb = mix(diffuseColor.rgb, r25c, hkR25);${rough} }
` + L);
    R25_STATS.chained[key] = (R25_STATS.chained[key] || 0) + 1;
  };
  m.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + '|r25-' + kind; };
  m.needsUpdate = true;
  return true;
}

// ================================================================ install
// r24 = installR24() result (parts(): geoSwaps / shrubSwaps; R24's update picks s.b25 while R25K is on), r21 = installR21()
// (parts().mats fan / pile), lawn = createLawnTufts() result (meshes / litter / shrubs), scene = root (R18 debris by name).
export function installR25({ scene = null, r24 = null, r21 = null, lawn = null, coarse = false } = {}) {
  if (!R25_ON || !r24 || !r24.parts) return null;
  const p24 = r24.parts(), T = {}, hooked = [];
  const tuft25 = tuftGeo25(coarse), lit25 = litterGeo25(), core25 = shrubCoreGeo25(coarse), card25 = shrubCardGeo25(coarse);
  for (const s of p24.geoSwaps || []) {
    const nm = s.b24 && s.b24.name;
    if (nm === 'r24-tuft') { s.b25 = tuft25; T.tuft = [tris(s.b24), tris(tuft25)]; R25_STATS.b25.geo++; }
    else if (nm === 'r24-litter') { s.b25 = lit25; T.litter = [tris(s.b24), tris(lit25)]; R25_STATS.b25.geo++; }
  }
  for (const s of p24.shrubSwaps || []) {
    const core = /core/.test(s.b24 && s.b24.name || '');
    s.b25 = core ? core25 : card25; R25_STATS.b25.shrub++;
    T[core ? 'shrubCore' : 'shrubLeaves'] = [tris(s.b24), tris(s.b25)];
    for (const m of mats(s.mesh)) if (chain25(m, core ? 'shrub-core' : 'shrub-cards', 'shrub')) hooked.push(core ? 'shrub-core' : 'shrub-cards');
  }
  const p21 = r21 && r21.parts ? r21.parts() : null;
  if (p21 && p21.mats) {
    if (p21.mats.fan && chain25(p21.mats.fan, 'r21-fan', 'grass')) hooked.push('r21-fan');
    if (p21.mats.pile && chain25(p21.mats.pile, 'r21-pile', 'litter')) hooked.push('r21-pile');
  }
  if (lawn) {
    const seen = new Set();
    for (const m of lawn.meshes || []) if (m && m.material && !seen.has(m.material)) { seen.add(m.material); if (chain25(m.material, 'lawn-tufts', 'grass')) hooked.push('lawn-tufts'); }
    if (lawn.litter && lawn.litter.material && chain25(lawn.litter.material, 'lawn-litter', 'litter')) hooked.push('lawn-litter');
    if (lawn.shrubs && lawn.shrubs.material && chain25(lawn.shrubs.material, 'lawn-shrubs', 'shrub')) hooked.push('lawn-shrubs');
  }
  const want18 = { 'r18 leaf': 'litter', 'r18 weed': 'grass' }, got18 = {};
  const find18 = () => {
    if (!scene) return;
    for (const [nm, kind] of Object.entries(want18)) if (!got18[nm]) {
      const o = scene.getObjectByName(nm);
      if (o && o.material && chain25(o.material, nm.replace(' ', '-'), kind)) { got18[nm] = 1; hooked.push(nm.replace(' ', '-')); R25_STATS.late++; }
    }
  };
  find18();
  const t0 = performance.now(); let last = t0;
  function update() {   // only late R18 lookup (first minute); geometry picks happen in r24.update (s.b25), colours via R25K
    const now = performance.now();
    if (now - t0 < 60000 && now - last > 2000 && Object.keys(got18).length < 2) { last = now; find18(); }
  }
  const refresh = () => { if (r24.refresh) r24.refresh(); };
  refresh();
  return {
    update, refresh,
    parts: () => ({ geos: { tuft25, lit25, core25, card25 }, hooked: [...hooked] }),
    info: () => ({ installed: 1, on: R25U.value, eff: R25K.value, coarse: coarse ? 1 : 0, b25: { ...R25_STATS.b25 },
      tris: JSON.parse(JSON.stringify(T)), chained: { ...R25_STATS.chained }, hooked: [...hooked], chainSkipped: [...R25_STATS.chainSkipped],
      fade: [2.0, 8.0], wallGrime: 'r24-look WALL_F25 x hkR25' }),
  };
}
