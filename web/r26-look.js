// R26 (combat_overhaul/outdoor_aaa/brief_r26.md): on top of R25. Gate in r26-gate.js: ?r26=0 (or ?r25=0 / ?r24=0 / ?r23=0) at
// boot = nothing installed / injected (exact R25 programs). window.hkR26(0|1) live = same-frame A/B: every R26 term is
// mix(r25, r26, hkR26) through R26K (= hkR26 x hkR25 x hkR24 x hkR23, a getter); no geometry swaps, no recompile after boot.
// Parts:
//   1. near foliage  - r22-trees.js R26_FADE / R26_BARK: world-cell cluster cull 4-12 m (independent of alphaTest), sky guard
//                      only when looking up, upper bark in the same cells; R26_LEAFMASK = real foliage mask for the capture.
//   2. walls         - r24-look.js WALL_F26 (grime toward mid grey-brown, drip columns, splash, mildew).
//   3. shrubs / grass / litter / stones - HERE: final-albedo chains (inserted before the lights chunk, after R25's chain):
//        grass26  lawn tufts (R11/R15), R21 fan, R18 weed: deep green ramp, albedo luma <= ~0.12, roughness 1 (no pale tip)
//        shrub26  R23/R24/R25 shrub core + cards, R15 lawn shrubs, R21 shrubs (NOT hooked by R25 = the pale lumps in
//                 60_house): dark -> lit deep-green ramp by luma + up-facing normal, luma <= ~0.15
//        litter26 R21 pile, R15 lawn litter, R18 leaf: dark brown / olive, luma <= ~0.085
//        stone26  R21 gravel, R18 gravel: dark grey-brown, luma <= ~0.10 (the white chips on the lawn)
//        cap26    R18 clutter: any colour, luma <= ~0.14 (no white paper-snow)
//        veg26    R20 PCG scatter (ONE material for stone / twig / pile / fan): classified by colour (orange -> litter,
//                 yellow / straw -> grass, low saturation -> stone)
//   4. road          - road26 on the hk:asphalt materials: soft shoulder on the final albedo (knee 0.25 linear luma, slope
//                      0.20, ceiling 0.27; knee sits ABOVE the emulated road median ~0.21, so the body of the road keeps
//                      its tone) so R15 speckle / R18 dust + rim / R19 bands / R21 dust can no longer stack into
//                      white blotches; bright parts pulled to a warm dust grey; roughness >= 0.86 (no wet-patch sky
//                      glints). Dark oil / cracks / scuffs / patch darkening are below the knee = untouched.
import * as THREE from './vendor/three.module.min.js';
import { R26_ON, R26U, R26K, R26_DECL, R26_LEAFMASK } from './r26-gate.js';
export { R26_ON, R26U, R26K, R26_LEAFMASK };
export const R26_STATS = { chained: {}, chainSkipped: [], late: 0 };
const LW = 'vec3(0.2126, 0.7152, 0.0722)';
const mats = o => (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);
// GLSL bodies edit r26c (start = diffuseColor.rgb = R25 result); r26L = its luma; vR26Var = per-instance hash.
export const CHAIN26 = {
  grass: `  float r26G = (0.045 + 0.075 * clamp(r26L / 0.22, 0.0, 1.0)) * (0.85 + 0.30 * vR26Var);   // keeps root -> mid shading, tip <= mid
  r26c = vec3(0.62, 1.0, 0.36) * r26G;`,
  shrub: `  float r26Up = clamp(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0, 1.0);
  float r26T = clamp(clamp(r26L / 0.30, 0.0, 1.0) * 0.60 + r26Up * 0.50, 0.0, 1.0);
  r26c = mix(vec3(0.030, 0.060, 0.020), vec3(0.105, 0.165, 0.045), r26T) * (0.85 + 0.30 * vR26Var);`,
  litter: `  r26c = vec3(r26L) * mix(vec3(1.20, 1.00, 0.62), vec3(0.95, 1.00, 0.55), step(0.5, vR26Var));
  r26c *= min(1.0, 0.085 / max(dot(r26c, ${LW}), 1e-3));`,
  stone: `  r26c = vec3(r26L) * vec3(1.04, 1.00, 0.92);
  r26c *= min(1.0, 0.10 / max(r26L, 1e-3));`,
  cap: `  r26c *= min(1.0, 0.14 / max(r26L, 1e-3));`,
  veg: `  float r26Mx = max(max(r26c.r, r26c.g), r26c.b), r26S = (r26Mx - min(min(r26c.r, r26c.g), r26c.b)) / max(r26Mx, 1e-3);
  float r26Or = step(0.18, r26S) * step(r26c.g * 1.12, r26c.r);                       // orange / red-brown -> litter
  float r26Ye = step(0.18, r26S) * (1.0 - r26Or);                                     // yellow / straw / green -> grass
  vec3 r26Lt = vec3(r26L) * vec3(1.20, 1.00, 0.62); r26Lt *= min(1.0, 0.085 / max(dot(r26Lt, ${LW}), 1e-3));
  vec3 r26Gr = vec3(0.62, 1.0, 0.36) * (0.045 + 0.075 * clamp(r26L / 0.22, 0.0, 1.0)) * (0.85 + 0.30 * vR26Var);
  vec3 r26St = vec3(r26L) * vec3(1.04, 1.00, 0.92); r26St *= min(1.0, 0.10 / max(r26L, 1e-3));
  r26c = mix(mix(r26St, r26Gr, r26Ye), r26Lt, r26Or);`,
  road: `  float r26N = r26L > 0.25 ? min(0.25 + (r26L - 0.25) * 0.20, 0.27) : r26L;
  r26c = mix(r26c, vec3(r26L) * vec3(1.05, 1.00, 0.92), smoothstep(0.22, 0.30, r26L) * 0.6) * (r26N / max(r26L, 1e-4));`,
};
const ROUGH = { grass: 1.0, shrub: 1.0, stone: 0.95, veg: 1.0, road: 0.86 };   // roughness floor (max) under hkR26
const LIGHTS = ['#include <lights_physical_fragment>', '#include <lights_lambert_fragment>', '#include <lights_phong_fragment>'];
const CH_DONE = new WeakSet();
export function chain26(m, key, kind) {
  if (!R26_ON || !m || !CHAIN26[kind] || CH_DONE.has(m)) return false;
  CH_DONE.add(m);
  const prev = m.onBeforeCompile;
  const ownKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const prevSrc = typeof prev === 'function' ? prev.toString() : '';
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R26_CH')) return;
    const L = LIGHTS.find(s => sh.fragmentShader.includes(s));
    if (!L || !sh.vertexShader.includes('#include <begin_vertex>')) { R26_STATS.chainSkipped.push(key); return; }
    const rough = L === LIGHTS[0] && ROUGH[kind] ? `\n  roughnessFactor = mix(roughnessFactor, max(roughnessFactor, ${ROUGH[kind].toFixed(2)}), hkR26);` : '';
    sh.uniforms.hkR26 = R26K;
    sh.vertexShader = 'varying float vR26Var;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vR26Var = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233)) + 7.7) * 43758.5453);
#else
  vR26Var = 0.5;
#endif`);
    sh.fragmentShader = '#define R26_CH\n' + R26_DECL + 'varying float vR26Var;\n' + sh.fragmentShader.replace(L, `{ vec3 r26c = diffuseColor.rgb; float r26L = dot(r26c, ${LW});
${CHAIN26[kind]}
  diffuseColor.rgb = mix(diffuseColor.rgb, r26c, hkR26);${rough} }
` + L);
    R26_STATS.chained[key] = (R26_STATS.chained[key] || 0) + 1;
  };
  m.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + '|r26-' + kind; };
  m.needsUpdate = true;
  return true;
}

// r20 / r21 / r24 = install results (parts()), lawn = createLawnTufts() result, scene = root (R18 debris by name, hk:asphalt).
export function installR26({ scene = null, r20 = null, r21 = null, r24 = null, lawn = null } = {}) {
  if (!R26_ON) return null;
  const hooked = [], add = (m, key, kind) => { if (chain26(m, key, kind)) hooked.push(key); };
  const p24 = r24 && r24.parts ? r24.parts() : null;
  if (p24) for (const s of p24.shrubSwaps || []) for (const m of mats(s.mesh)) add(m, /core/.test((s.b24 && s.b24.name) || '') ? 'shrub-core' : 'shrub-cards', 'shrub');
  const p21 = r21 && r21.parts ? r21.parts() : null;
  if (p21) {
    if (p21.shrub) for (const m of mats(p21.shrub)) add(m, 'r21-shrub', 'shrub');
    const M = p21.mats || {};
    if (M.fan) add(M.fan, 'r21-fan', 'grass');
    if (M.pile) add(M.pile, 'r21-pile', 'litter');
    if (M.gravel) add(M.gravel, 'r21-gravel', 'stone');
  }
  const p20 = r20 && r20.parts ? r20.parts() : null;
  if (p20 && p20.mat) add(p20.mat, 'r20-scatter', 'veg');
  if (lawn) {
    const seen = new Set();
    for (const m of lawn.meshes || []) if (m && m.material && !seen.has(m.material)) { seen.add(m.material); add(m.material, 'lawn-tufts', 'grass'); }
    if (lawn.litter && lawn.litter.material) add(lawn.litter.material, 'lawn-litter', 'litter');
    if (lawn.shrubs && lawn.shrubs.material) add(lawn.shrubs.material, 'lawn-shrubs', 'shrub');
  }
  // late scans (first minute): R18 debris by name, hk:asphalt road materials (built async with the map)
  const want18 = { 'r18 leaf': 'litter', 'r18 weed': 'grass', 'r18 gravel': 'stone', 'r18 clutter': 'cap' }, got18 = {};
  const roadMats = new Set();
  const scan = () => {
    if (!scene) return;
    for (const [nm, kind] of Object.entries(want18)) if (!got18[nm]) {
      const o = scene.getObjectByName(nm);
      if (o && o.material) { got18[nm] = 1; for (const m of mats(o)) add(m, nm.replace(' ', '-'), kind); R26_STATS.late++; }
    }
    scene.traverse(o => { if (o.isMesh && o.name && /^hk:asphalt/.test(o.name)) for (const m of mats(o)) if (!roadMats.has(m)) { roadMats.add(m); add(m, 'hk-asphalt', 'road'); } });
  };
  scan();
  const t0 = performance.now(); let last = t0;
  function update() {
    const now = performance.now();
    if (now - t0 < 60000 && now - last > 2000) { last = now; scan(); }
  }
  return {
    update, refresh: () => {},
    info: () => ({ installed: 1, on: R26U.value, eff: R26K.value, leafMask: R26_LEAFMASK.value, hooked: [...hooked], roadMats: roadMats.size,
      chained: { ...R26_STATS.chained }, chainSkipped: [...R26_STATS.chainSkipped], late: R26_STATS.late,
      nearCull: { keep: 'max(ss(6, 18 m), 0.10 x ss(3, 5 m), 0.80 x ss(0.50, 0.80, worldElev) x ss(3, 5 m))', cell: 1.8, shrink: 'alpha x (0.45 + 0.55 ss(6, 14 m))', barkFrom: '2.6-3.6 m above root' },
      wallGrime: 'r24-look WALL_F26 x hkR26' }),
  };
}
