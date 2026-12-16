// R24 (combat_overhaul/outdoor_aaa/brief_r24.md): on top of R23. Gate in r24-gate.js: ?r24=0 (or ?r23=0) at boot = nothing
// installed / injected (exact R23 programs + geometry); window.hkR24(0|1) live = same-frame A/B (uniform hkR24 + geometry
// swaps, no recompile after boot). Every R24 term is multiplied by hkR23 too: hkR23(0) = R22 look regardless of hkR24.
// Parts:
//   1. crowns   - r22-trees.js leaf shader: lift ONLY sun-facing / up-facing leaves toward yellow-green (blue capped, no cyan),
//                 shade side keeps the R23 deep green (+5 %), emissive damp relaxed 0.72 -> 0.85 for shade layering.
//   2. near fade - r22-trees.js leaf shader: alpha x smoothstep(1.0, 4.5, view distance) before the alpha test, so cards
//                 within ~1-4.5 m erode from the edge (shrink) and vanish < ~1.5 m; far cards untouched; shadows untouched.
//   3. walls    - HERE. Why R23 grime never showed: the house in 60_house / 45_near_ground is the Wheeler house, a
//                 manifest landmark GLB (hawkins-world loadManifestGLBs). Landmarks never go through prepWallDetail /
//                 surfaceDetail, so R18 / R19 / R23 wall grime (all hooked on '|hk-r12-wall' or buildingRoot) was never
//                 injected into wheeler_house_brick / _siding at all. Plus the 60_house 'wall' ROI box was ~45 % foliage
//                 (greenPct 44.5), so the metric could not see walls either. R24 hooks landmark facade materials by name
//                 (brick / siding / wall ..., never glass / window / roof / trim / door / shutter / metal / lamp) with
//                 world-space rain runs per storey, blotches, elongated stains, wall-foot splash + speckle; glass only gets
//                 the debug mask. hkR24.mask(1): wall pixels = magenta, glass = cyan (capture builds a real wall mask).
//   4. shrubs / grass / litter - HERE: R23 shrub (core + 64 cards) -> smaller brighter core + 10 ragged sprigs x 11 cards
//                 (lit top, deep underside, few dead leaves); R23 tuft (12 radial blades = pale star) -> 13 short blades,
//                 random facing (not radial), drooping tips, 80 % deep green; R23 litter disc / R21 pile disc (orange flat
//                 plate) -> 9 separate small leaves, random yaw / tilt / curl, dull brown / olive / dark palette.
//                 Lawn tufts / litter get hkR24 shader terms through r23-look addFloor (deeper green, lower, less up-bend).
import * as THREE from './vendor/three.module.min.js';
import { R24_ON, R24U, R24_DECL, R23_DECL } from './r24-gate.js';
import { R25_ON, R25K, R25_DECL } from './r25-gate.js';   // R25: wall grime x2-3 (WALL_F25) + b25 geometry picks (r25-look sets s.b25); ?r25=0 = exact R24
import { R26_ON, R26K, R26_DECL } from './r26-gate.js';   // R26: wall grime toward mid grey-brown (reads on white siding AND dark brick) + drip columns / splash / mildew; ?r26=0 = exact R25
import { R23U, shrubCoreGeo } from './r23-look.js';
export { R24_ON, R24U };
export const R24_MASK = { value: 0 };
export const R24_STATS = { scans: 0, landmarks: [], hooked: { wall: 0, glass: 0 }, injected: { wall: 0, glass: 0 }, skipped: 0, applied: 0 };
const TAU = Math.PI * 2, V = THREE.Vector3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const randUnit = rnd => { const z = rnd() * 2 - 1, a = rnd() * TAU, r = Math.sqrt(1 - z * z); return new V(r * Math.cos(a), z, r * Math.sin(a)); };
const mats = o => (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);
const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ================================================================ 3. landmark facade grime
const NOISE = `float r24H1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float r24N(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(r24H1(i), r24H1(i + vec2(1.0, 0.0)), f.x), mix(r24H1(i + vec2(0.0, 1.0)), r24H1(i + vec2(1.0, 1.0)), f.x), f.y); }
float r24F(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * r24N(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s / 0.9375; }
`;
const WALL_V_HEAD = 'varying vec3 vR24W;\nvarying vec3 vR24N;\n';
const WALL_V = `
  { vec4 r24Wp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      r24Wp = instanceMatrix * r24Wp;
    #endif
    r24Wp = modelMatrix * r24Wp; vR24W = r24Wp.xyz; vR24N = normalize(mat3(modelMatrix) * objectNormal); }`;
// r24Base = world y of the landmark origin (= terrain at the front door), so r24Ht is metres above the yard
const WALL_F = `
  { float r24K = hkR24 * hkR23; vec3 r24C = diffuseColor.rgb;
    vec3 r24AN = abs(normalize(vR24N));
    float r24Side = 1.0 - smoothstep(0.45, 0.75, r24AN.y);
    float r24U = r24AN.x > r24AN.z ? vR24W.z : vR24W.x;
    float r24Ht = vR24W.y - r24Base;
    vec2 r24Q = vec2(r24U, vR24W.y);
    float r24Fine = 1.0 - smoothstep(0.02, 0.12, max(length(fwidth(r24Q)), 1e-4));
    // rain runs: narrow in u, long in y, hanging from each storey line (sills / eave ~2.75 m) and fading downward
    float r24St = fract((r24Ht - 0.15) / 2.75);
    float r24Run = r24N(vec2(r24U * 3.1, vR24W.y * 0.08) + 5.0) * 0.7 + r24N(vec2(r24U * 9.0, vR24W.y * 0.2)) * 0.3;
    float r24Streak = smoothstep(0.50, 0.74, r24Run) * smoothstep(0.25, 0.60, r24N(vec2(r24U * 0.45, 2.0))) * mix(0.45, 1.0, 1.0 - r24St);
    float r24Blot = smoothstep(0.46, 0.76, r24F(r24Q * vec2(0.30, 0.45) + 13.0));
    float r24Stain = smoothstep(0.50, 0.78, r24F(r24Q * vec2(0.65, 0.14) + 37.0)) * smoothstep(0.30, 0.62, r24N(r24Q * vec2(0.10, 0.05) + 4.0));
    float r24Foot = 1.0 - smoothstep(0.0, 0.45 + 0.35 * r24N(vec2(r24U * 1.3, 7.0)), r24Ht);
    float r24Spk = step(0.78 - 0.30 * r24Foot, r24H1(floor(r24Q * 16.0) + 3.0)) * r24Fine;
    float r24Splash = clamp(r24Foot * (0.65 + 0.35 * r24Spk), 0.0, 1.0);
    float r24L = dot(r24C, vec3(0.2126, 0.7152, 0.0722));
    vec3 r24G = mix(r24C, vec3(r24L), 0.10);                          // weathered: a little less saturated
    r24G *= 0.92 + 0.10 * r24F(r24Q * 0.18 + 61.0);                     // low-frequency tone drift
    r24G = mix(r24G, r24G * vec3(0.58, 0.56, 0.52), r24Streak * 0.85);
    r24G = mix(r24G, r24G * vec3(0.70, 0.67, 0.60), r24Blot * 0.70);
    r24G = mix(r24G, r24G * vec3(0.74, 0.70, 0.62), r24Stain * 0.75);
    r24G = mix(r24G, vec3(0.10, 0.078, 0.055) * (0.75 + 0.5 * r24L), r24Splash * 0.85);
    diffuseColor.rgb = mix(r24C, r24G, r24K * r24Side); }`;
// R25 (brief_r25 #3): grime x2-3 on the SAME streak / blot / stain / foot fields as R24 (same positions, so the A/B shows
// strength, not a new pattern) + a soot band under every storey line (sill / eave drip zone), a ground-up dirt gradient to
// 1.6 m and grey-brown dirt instead of pure darkening (red brick gets brown-grey streaks, white siding dirty grey).
// Spliced in front of R24's final mix only when R25 is installed; final = mix(r24C, mix(r24G, r25G, hkR25), r24K x side).
const WALL_F24_END = '    diffuseColor.rgb = mix(r24C, r24G, r24K * r24Side); }';
const WALL_F25 = `
    float r25Streak = smoothstep(0.40, 0.66, r24Run) * smoothstep(0.12, 0.50, r24N(vec2(r24U * 0.45, 2.0))) * mix(0.55, 1.0, 1.0 - r24St);
    float r25Soot = smoothstep(0.70, 0.98, r24St) * (0.45 + 0.55 * r24N(vec2(r24U * 1.7, 3.0)));
    float r25Blot = smoothstep(0.38, 0.70, r24F(r24Q * vec2(0.30, 0.45) + 13.0));
    float r25Stain = smoothstep(0.42, 0.72, r24F(r24Q * vec2(0.65, 0.14) + 37.0)) * smoothstep(0.22, 0.55, r24N(r24Q * vec2(0.10, 0.05) + 4.0));
    float r25Foot = 1.0 - smoothstep(0.0, 0.70 + 0.45 * r24N(vec2(r24U * 1.3, 7.0)), r24Ht);
    float r25Splash = clamp(r25Foot * (0.70 + 0.30 * r24Spk) + r24Spk * (1.0 - smoothstep(0.0, 1.3, r24Ht)) * 0.6, 0.0, 1.0);
    vec3 r25Dirt = vec3(0.30, 0.27, 0.22) * (0.55 + 0.6 * r24L);
    vec3 r25G = mix(r24C, vec3(r24L), 0.18);
    r25G *= 0.88 + 0.16 * r24F(r24Q * 0.18 + 61.0);
    r25G *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 1.6, r24Ht));
    r25G = mix(r25G, mix(r25G * 0.40, r25Dirt, 0.45), r25Streak * 0.95);
    r25G = mix(r25G, r25G * vec3(0.50, 0.47, 0.42), r25Soot * 0.75);
    r25G = mix(r25G, mix(r25G * 0.55, r25Dirt, 0.35), r25Blot * 0.85);
    r25G = mix(r25G, r25G * vec3(0.55, 0.52, 0.44), r25Stain * 0.90);
    r25G = mix(r25G, vec3(0.085, 0.066, 0.046) * (0.7 + 0.5 * r24L), r25Splash * 0.92);
    diffuseColor.rgb = mix(r24C, mix(r24G, r25G, hkR25), r24K * r24Side); }`;
// R26 (brief_r26 #2). R25 only DARKENED (x0.40-0.55): on the dark red brick (albedo luma ~0.1) darker = invisible, on white
// siding the streak fields were too sparse. R26 pulls grime TOWARD a mid grey-brown (darker than white paint, lighter + greyer
// than brick), in 1 m wide drip columns hanging from every storey line (sills / eaves) with fine vertical striation, mildew
// blotches, and a mud band + splatter up to ~0.9 m. Spliced in front of R25's final mix: r25G = mix(r25G, r26G, hkR26), so
// hkR26 = 0 is exactly R25 (and the R25 final line / selftest_r25 strings stay as they are). Glass is a different kind = untouched.
const WALL_F26 = `
    float r26Col = smoothstep(0.26, 0.50, r24N(vec2(r24U * 0.85 + 3.0, 11.0)));
    float r26Str = r24N(vec2(r24U * 18.0, vR24W.y * 0.30) + 3.0) * 0.6 + r24N(vec2(r24U * 46.0, vR24W.y * 0.8) + 9.0) * 0.4;
    float r26Drip = r26Col * mix(0.55, smoothstep(0.40, 0.68, r26Str), r24Fine) * smoothstep(0.10, 0.92, r24St);
    float r26Mold = smoothstep(0.52, 0.80, r24F(r24Q * vec2(0.42, 0.30) + 71.0));
    float r26Mud = 1.0 - smoothstep(0.05, 0.85 + 0.25 * r24N(vec2(r24U * 2.1, 5.0)), r24Ht);
    float r26Spl = step(0.66, r24H1(floor(r24Q * 30.0) + 7.0)) * r24Fine * (1.0 - smoothstep(0.2, 1.1, r24Ht));
    float r26Lt = smoothstep(0.10, 0.30, r24L);   // contrast per wall: dark brick gets pale lime/dust runs, light siding dark soot runs
    vec3 r26Dirt = mix(vec3(0.42, 0.39, 0.33), vec3(0.080, 0.074, 0.062), r26Lt) * (0.80 + 0.35 * r24N(r24Q * 1.7 + 2.0));
    vec3 r26G = mix(r25G, r26Dirt, r26Drip * 0.95);
    r26G = mix(r26G, mix(vec3(0.30, 0.30, 0.23), vec3(0.075, 0.080, 0.060), r26Lt) * (0.8 + 0.4 * r24L), r26Mold * 0.75);
    r26G = mix(r26G, vec3(0.075, 0.058, 0.040), clamp(r26Mud * 0.80 + r26Spl * 0.70, 0.0, 1.0));
    r25G = mix(r25G, r26G, hkR26);`;
const WALL_F25_END = '    diffuseColor.rgb = mix(r24C, mix(r24G, r25G, hkR25), r24K * r24Side); }';
const WALL_FX = R25_ON ? WALL_F.replace(WALL_F24_END, (R26_ON ? WALL_F25.replace(WALL_F25_END, WALL_F26.slice(1) + '\n' + WALL_F25_END) : WALL_F25).slice(1)) : WALL_F;
const GLASS_RE = /glass|window|pane/i;
const SKIP_RE = /roof|shutter|door|trim|metal|lamp|sign|neon|light|frame|gutter|rail|porch|step|chimney|conc/i;
const WALL_RE = /brick|siding|wall|stucco|plaster|clapboard|board|facade|paint|wood|block|stone/i;
export function landmarkKind(m) {
  if (!m || !m.isMeshStandardMaterial) return null;
  const n = m.name || '';
  if (GLASS_RE.test(n)) return 'glass';
  if (m.transparent || m.metalness > 0.5 || SKIP_RE.test(n)) return null;
  return WALL_RE.test(n) ? 'wall' : null;
}
const LM_DONE = new WeakSet();
export function hookLandmark(m, kind, base = 0) {
  if (!R24_ON || !m || LM_DONE.has(m)) return false;
  LM_DONE.add(m);
  const prev = m.onBeforeCompile;
  const ownKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const prevSrc = typeof prev === 'function' ? prev.toString() : '';
  const uBase = { value: base };
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R24_LM')) return;
    const F = '#include <color_fragment>', VX = '#include <project_vertex>';
    const O = sh.fragmentShader.includes('#include <opaque_fragment>') ? '#include <opaque_fragment>' : '#include <output_fragment>';
    if (!sh.fragmentShader.includes(F) || !sh.fragmentShader.includes(O) || !sh.vertexShader.includes(VX)) { R24_STATS.skipped++; return; }
    sh.uniforms.hkR24 = R24U; sh.uniforms.hkR23 = R23U; sh.uniforms.r24Mask = R24_MASK;
    let f = '#define R24_LM\n' + R24_DECL + R23_DECL + 'uniform float r24Mask;\n' + sh.fragmentShader;
    if (kind === 'wall') {
      sh.uniforms.r24Base = uBase;
      sh.vertexShader = WALL_V_HEAD + sh.vertexShader.replace(VX, VX + WALL_V);
      f = 'uniform float r24Base;\n' + WALL_V_HEAD + NOISE + f.replace(F, F + WALL_FX);
      if (R25_ON) { sh.uniforms.hkR25 = R25K; f = R25_DECL + f; }
      if (R26_ON) { sh.uniforms.hkR26 = R26K; f = R26_DECL + f; }
    }
    f = f.replace(O, `if (r24Mask > 0.5) outgoingLight = ${kind === 'wall' ? 'vec3(1.0, 0.0, 1.0)' : 'vec3(0.0, 1.0, 1.0)'};\n` + O);
    sh.fragmentShader = f;
    R24_STATS.injected[kind]++;
  };
  m.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + '|r24-lm-' + kind + (R25_ON && kind === 'wall' ? '-r25' : ''); };
  m.needsUpdate = true;
  R24_STATS.hooked[kind]++;
  return true;
}
const LM_SEEN = new WeakSet();
// landmarks are objects named 'glb:<id>' (loadManifestGLBs; loaded async, so this is re-run until they are all in)
export function scanLandmarks(root) {
  if (!R24_ON || !root) return 0;
  R24_STATS.scans++;
  let n = 0; const found = [];
  root.traverse(o => { if (o.name && o.name.startsWith('glb:') && !LM_SEEN.has(o)) found.push(o); });
  for (const o of found) {
    LM_SEEN.add(o);
    o.updateWorldMatrix(true, true);
    const base = o.getWorldPosition(new V()).y;
    const rec = { id: o.name.slice(4), base: +base.toFixed(2), wall: [], glass: [] };
    o.traverse(c => {
      if (!c.isMesh) return;
      for (const m of mats(c)) { const k = landmarkKind(m); if (k && hookLandmark(m, k, base)) { rec[k].push(m.name || '?'); n++; } }
    });
    R24_STATS.landmarks.push(rec);
  }
  return n;
}

// ================================================================ 4. shrubs / grass / litter geometry
function shrubBlobs(coarse) {   // same blobs as r23-look (seed 2301), so the R24 sprigs sit on the R23 mass
  const rnd = mulberry(2301), N = coarse ? 5 : 7, blobs = [[0, 0.32, 0, 0.60, 0.44, 0.56]];
  for (let i = 1; i < N; i++) {
    const a = rnd() * TAU, d = 0.25 + rnd() * 0.32;
    blobs.push([Math.cos(a) * d, 0.18 + rnd() * 0.38, Math.sin(a) * d * 0.8, 0.26 + rnd() * 0.22, 0.22 + rnd() * 0.18, 0.24 + rnd() * 0.20]);
  }
  return blobs;
}
// core: R23 lumpy core shrunk (cards cover it) and lifted out of near-black (R23 0.07-0.155 r -> ~0.12-0.26)
export function shrubCoreGeo24(coarse = false) {
  const g = shrubCoreGeo(coarse).clone(), p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) * 0.80, p.getY(i) * 0.86, p.getZ(i) * 0.80);
    c.setXYZ(i, c.getX(i) * 1.65, c.getY(i) * 1.60, c.getZ(i) * 1.45);
  }
  g.computeBoundingSphere();
  g.name = 'r24-shrub-core';
  return g;
}
// cards in ragged sprigs: each sprig sits 1.05-1.6 x outside its blob shell (broken silhouette, lobes), 6-9 cards around it
export function shrubCardGeo24(coarse = false) {
  const rnd = mulberry(2403), blobs = shrubBlobs(coarse), S = coarse ? 8 : 10, per = coarse ? 6 : 11;   // fewer, tighter sprigs = lobed outline (outline CV 0.17 -> ~0.30, selftest_r24)
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const sun = new V(-0.6, 0.55, -0.58).normalize();
  const wsum = blobs.reduce((s, b) => s + b[3] * b[5], 0);
  for (let si = 0; si < S; si++) {
    let pick = rnd() * wsum, B = blobs[0];
    for (const b of blobs) { pick -= b[3] * b[5]; if (pick <= 0) { B = b; break; } }
    const [bx, by, bz, sx, sy, sz] = B, u = randUnit(rnd);
    if (u.y < -0.2) u.y = -u.y * 0.4; u.normalize();
    const out = 1.05 + rnd() * 0.55;   // sprigs stand off the mass (lobes / notches in the outline)
    const c0 = new V(bx + u.x * sx * out, Math.max(0.08, by + u.y * sy * out), bz + u.z * sz * out);
    const sr = 0.07 + rnd() * 0.09;   // tight sprig: separate lobes, gaps between them
    const lit = clamp(0.25 + u.y * 0.6 + u.dot(sun) * 0.35, 0, 1);
    for (let j = 0; j < per; j++) {
      const p = c0.clone().addScaledVector(randUnit(rnd), sr * (0.25 + 0.75 * rnd())).addScaledVector(u, sr * 0.3 * rnd());
      p.y = Math.max(0.04, p.y);
      const s = j === 0 && rnd() < 0.5 ? 0.30 + rnd() * 0.10 : 0.13 + rnd() * 0.15;
      const nrm = u.clone().multiplyScalar(0.55).addScaledVector(randUnit(rnd), 0.8).normalize();
      let up = new V(0, 1, 0).addScaledVector(nrm, -nrm.y); if (up.lengthSq() < 0.04) up = new V(1, 0, 0).addScaledVector(nrm, -nrm.x); up.normalize();
      up.applyAxisAngle(nrm, (rnd() - 0.5) * 2.8);
      const right = new V().crossVectors(up, nrm).normalize();
      const sn = u.clone().multiplyScalar(0.65).add(new V(0, 0.55, 0)).normalize();
      const k = 0.85 + rnd() * 0.30, under = p.y < by * 0.55 || u.y < -0.05;
      let c = under ? [0.40 * k, 0.55 * k, 0.30 * k] : [0.62 * k, 0.80 * k, 0.44 * k];
      if (!under && lit > 0.55 && rnd() < 0.45) c = [0.80 * k, 0.88 * k, 0.46 * k];   // sunlit top of the sprig (yellow-green, < 1.0 so the atlas keeps texture)
      if (rnd() < 0.04) c = [0.80 * k, 0.66 * k, 0.40 * k];                            // a few dead leaves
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
  geo.name = 'r24-shrub-leaves';
  return geo;
}
// grass tuft: blades rooted over a 7.5 cm disc, each with its OWN random facing (not radial -> no star), 3 segments,
// tip droops (bends back down), 3.5-9 cm, tip keeps 45 % width; 80 % deep green, 20 % dull straw; normals mostly up
export function tuftGeo24(coarse = false) {
  const rnd = mulberry(2424), pos = [], col = [], nor = [];
  const B = coarse ? 9 : 13;
  const G = [[0.07, 0.11, 0.035], [0.10, 0.16, 0.05], [0.14, 0.21, 0.065], [0.18, 0.25, 0.085]];
  const S = [[0.13, 0.11, 0.055], [0.19, 0.16, 0.08], [0.25, 0.21, 0.11], [0.29, 0.25, 0.13]];
  for (let b = 0; b < B; b++) {
    const ra = rnd() * TAU, rr = 0.075 * Math.sqrt(rnd()), bx = Math.cos(ra) * rr, bz = Math.sin(ra) * rr;
    const yaw = rnd() * TAU, dx = Math.cos(yaw), dz = Math.sin(yaw), px = -dz, pz = dx;
    const h = 0.035 + rnd() * 0.055, w = 0.009 + rnd() * 0.008, lean = 0.35 + rnd() * 0.55, droop = 0.20 + rnd() * 0.45;
    const v = 0.85 + rnd() * 0.30, C = (rnd() < 0.8 ? G : S).map(c => c.map(x => x * v));
    const P = [0, 0.4, 0.75, 1].map(t => [bx + dx * h * lean * Math.pow(t, 1.4) * 1.6, h * (Math.sin(t * Math.PI * 0.45) / Math.sin(Math.PI * 0.45) - droop * t * t * t), bz + dz * h * lean * Math.pow(t, 1.4) * 1.6, w * (1 - 0.55 * t)]);
    const fn = new V(dx * 0.25, 1, dz * 0.25).normalize();
    for (let s = 0; s < 3; s++) {
      const [x1, y1, z1, w1] = P[s], [x2, y2, z2, w2] = P[s + 1];
      const A = [x1 - px * w1, y1, z1 - pz * w1], Bq = [x1 + px * w1, y1, z1 + pz * w1], Cq = [x2 - px * w2, y2, z2 - pz * w2], D = [x2 + px * w2, y2, z2 + pz * w2];
      pos.push(...A, ...Bq, ...Cq, ...Bq, ...D, ...Cq);
      col.push(...C[s], ...C[s], ...C[s + 1], ...C[s], ...C[s + 1], ...C[s + 1]);
      for (let i = 0; i < 6; i++) nor.push(fn.x, fn.y, fn.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  g.name = 'r24-tuft';
  return g;
}
// litter: 9 separate small leaves (4-7.5 cm, 6-tri lobed blades) over a 0.30 m patch, random yaw / tilt / curl, dull palette
export function litterGeo24() {
  const rnd = mulberry(2425), pos = [], col = [], nor = [], idx = [];
  const PAL = [[0.30, 0.22, 0.12], [0.24, 0.21, 0.11], [0.36, 0.30, 0.16], [0.20, 0.17, 0.10], [0.40, 0.34, 0.19], [0.27, 0.25, 0.14], [0.17, 0.16, 0.09]];
  const shape = [[0, 0.5], [0.42, 0.15], [0.36, -0.22], [0, -0.5], [-0.36, -0.22], [-0.42, 0.15]];
  for (let j = 0; j < 9; j++) {
    const r = Math.sqrt(rnd()) * 0.30, a = rnd() * TAU, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const yaw = rnd() * TAU, L = 0.04 + rnd() * 0.035, W = L * (0.5 + rnd() * 0.4), curl = 0.006 + rnd() * 0.014;
    const tx = (rnd() - 0.5) * 0.9, tz = (rnd() - 0.5) * 0.9, lift = 0.004 + j * 0.0012;   // tilt slope (rad-ish)
    const v = 0.85 + rnd() * 0.3, c = PAL[rnd() * PAL.length | 0].map(x => x * v);
    const cs = Math.cos(yaw), sn = Math.sin(yaw), v0 = pos.length / 3;
    const n = new V(-tx * 0.5, 1, -tz * 0.5).normalize();
    const P = (lx, lz, y) => { const x = lx * cs - lz * sn, z = lx * sn + lz * cs; pos.push(cx + x, lift + y + x * tx * 0.3 + z * tz * 0.3, cz + z); nor.push(n.x, n.y, n.z); };
    P(0, 0, 0.002); col.push(...c);
    for (const [u, w] of shape) { P(u * W, w * L * 2, Math.abs(u) * curl * 1.6); col.push(c[0] * 0.92, c[1] * 0.92, c[2] * 0.92); }
    for (let k = 0; k < 6; k++) idx.push(v0, v0 + 1 + k, v0 + 1 + (k + 1) % 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  g.name = 'r24-litter';
  return g;
}

// ================================================================ install
// r23 = installR23() result (parts(): { swaps, shrub23 }), r21 = installR21() result (its pile is swapped too), scene = root
// to scan for landmark GLBs (re-scanned every 4 s for 3 min, then every 20 s: they load async).
export function installR24({ scene = null, r23 = null, r21 = null, coarse = false } = {}) {
  if (!R24_ON) return null;
  const p23 = r23 && r23.parts ? r23.parts() : { swaps: [], shrub23: [] };
  const tuft24 = tuftGeo24(coarse), lit24 = litterGeo24();
  const geoSwaps = [], shrubSwaps = [], T = {};
  for (const s of p23.swaps || []) {
    const nm = s.b && s.b.name;
    if (nm === 'r23-tuft') { geoSwaps.push({ mesh: s.mesh, a: s.a, b23: s.b, b24: tuft24 }); T.tuft = [tris(s.b), tris(tuft24)]; }
    else if (nm === 'r23-litter') { geoSwaps.push({ mesh: s.mesh, a: s.a, b23: s.b, b24: lit24 }); T.litter = [tris(s.b), tris(lit24)]; }
  }
  const p21 = r21 && r21.parts ? r21.parts() : null;
  const pile = p21 && p21.scatter && p21.scatter.pile;
  if (pile) { geoSwaps.push({ mesh: pile, a: pile.geometry, b23: pile.geometry, b24: lit24 }); T.r21pile = [tris(pile.geometry), tris(lit24)]; }
  for (const m of p23.shrub23 || []) {
    const b24 = /core/.test(m.name) ? shrubCoreGeo24(coarse) : shrubCardGeo24(coarse);
    shrubSwaps.push({ mesh: m, b23: m.geometry, b24 });
    T[/core/.test(m.name) ? 'shrubCore' : 'shrubLeaves'] = [tris(m.geometry), tris(b24)];
  }
  const t0 = performance.now(); let lastScan = -1e9;
  scanLandmarks(scene);
  function update() {
    const on23 = R23U.value > 0.5, on = on23 && R24U.value > 0.5;
    for (const s of geoSwaps) { const want = on23 ? (on ? (s.b25 && R25K.value > 0.5 ? s.b25 : s.b24) : s.b23) : s.a; if (s.mesh.geometry !== want) { s.mesh.geometry = want; R24_STATS.applied++; } }
    for (const s of shrubSwaps) { const want = on ? (s.b25 && R25K.value > 0.5 ? s.b25 : s.b24) : s.b23; if (s.mesh.geometry !== want) { s.mesh.geometry = want; R24_STATS.applied++; } }
    const now = performance.now();
    if (now - lastScan > (now - t0 < 180000 ? 4000 : 20000)) { lastScan = now; scanLandmarks(scene); }
  }
  update();
  return {
    update,
    refresh: () => update(),
    parts: () => ({ geoSwaps, shrubSwaps }),
    info: () => ({ installed: 1, on: R24U.value, r23: R23U.value, coarse: coarse ? 1 : 0, mask: R24_MASK.value,
      geoSwaps: geoSwaps.length, shrubSwaps: shrubSwaps.length, applied: R24_STATS.applied, tris: JSON.parse(JSON.stringify(T)),
      scans: R24_STATS.scans, hooked: { ...R24_STATS.hooked }, injected: { ...R24_STATS.injected }, skipped: R24_STATS.skipped,
      landmarks: R24_STATS.landmarks.map(l => ({ id: l.id, base: l.base, wall: l.wall.length, glass: l.glass.length, names: [...l.wall, ...l.glass].slice(0, 6) })) }),
  };
}
