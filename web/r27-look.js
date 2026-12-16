// R27 (combat_overhaul/outdoor_aaa/brief_r27.md): on top of R26. Gate in r27-gate.js: ?r27=0 (or ?r26=0 / ?r25=0 / ?r24=0 / ?r23=0)
// at boot = nothing installed / injected (exact R26 programs). window.hkR27(0|1) live = same-frame A/B: every R27 term is
// mix(r26, r27, hkR27) / x hkR27 through R27K (= hkR27 x hkR26 x ...), receiveShadow is a per-draw uniform in three r160
// (no recompile), the carriageway mask is a DataTexture (re-upload only). No geometry swaps, no recompile after boot.
// ROOT CAUSES (evidence: selftest_r27 CPU emulation + capture_r27 street ablation sheet):
//   1. road 'snow' = SCATTER, not asphalt albedo. R21 scatter ring puts 94 % gravel on every off-lawn cell (r21-ref.js
//      'asphalt: gravel, rare edge tuft', ~0.75 stones / m2 within 9 m), R20 PCG puts 42 % stones + 30 % twigs off-lawn, R18
//      drops gravel / leaf clusters on the road too. R20 / R21 meshes never set receiveShadow (default false) -> a stone stays
//      sun-lit inside tree / house shadow; flatShading facets face the low R15 sun (18.8 deg: road N.L 0.32, facet up to ~1),
//      plus emissive. 5-12 cm stones at 5-25 m = the 1-3 px white flecks. R26 capped their ALBEDO (0.10) = no effect on that.
//   2. pale grass = HUE under the warm sun, not albedo level: R26 grass26 (0.62, 1.0, 0.36) x sun 0xffcb92 (linear 1, .60, .29)
//      = yellow-olive (hue ~58-69 deg, inside the pale band 35-80), sun-facing blades get 3x the lawn's N.L at an 18.8 deg sun;
//      the tall R18 weed / R21 fan / lawn blades are the 'straw spikes'.
//   3. capture leaf mask 0 % = tone mapping: pure yellow / green through the composite ACES come out ~(232,228,112) /
//      ~(155,230,96) -> fail R26's isLeaf (B < .45 min(R,G)) / isBark (R < .5 G). R20 / R21 post-lighting terms are also
//      inserted AFTER the r26 mask line. R27: mask re-asserted last (here) + diff-based classifier in capture_r27.
// Parts (all x hkR27):
//   road     - carriageway mask (CPU roadDist of asphalt roads, 96 x 96 x 0.75 m, camera-centred) sampled in the VERTEX stage of
//              R18 / R20 / R21 scatter: ~85-100 % of instances on the carriageway collapsed, the rest shrunk + flattened and
//              asphalt-dark grey (low contrast); every scatter: receiveShadow on, emissive 0, normal bent to world up (no facet
//              glint), roughness 1, display knee. hk:asphalt: albedo untouched, roughness >= 0.95 (dry asphalt: the R20
//              env reflection gate smoothstep(0.95, 0.22, rough) = 0). Dark oil / cracks / patches / dust untouched.
//   grass    - lawn tufts (Lambert), R21 fan, R18 weed, R20 green class: deep blue-green ramp (hue ~130 deg, luma <= ~0.08,
//              tip never brighter than mid), blades 0.62 x height + outward curl, normal bent further to up, display knee.
//   stones / litter / clutter - luma caps 0.045 / 0.050 / 0.055 (R26: 0.10 / 0.085 / 0.14), desaturated, same lighting fixes.
//   trees    - r22-trees.js R27_KEEP (5-10 m floor 0.20 + crown-top bonus, 0.9 m cells); leaf mask re-assert here.
import * as THREE from './vendor/three.module.min.js';
import { R27_ON, R27U, R27K, R27_DECL, R27_ABL } from './r27-gate.js';
export { R27_ON, R27U, R27K, R27_ABL };
export const R27_MATS = [];   // R28: registry of every chained material { m, key, kind, road } (r28-look chains on top)
export const R27_STATS = { chained: {}, chainSkipped: [], late: 0, mask: 0, road: { builds: 0, ms: 0, onRoadPct: 0 } };
const LW = 'vec3(0.2126, 0.7152, 0.0722)';
const mats = o => (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);
export const RN = 96, RM = 0.75;   // carriageway mask texels / metres per texel (72 m square, rebuilt after 12 m of travel)
const ROAD_TEX = { value: null }, ROAD_O = { value: new THREE.Vector3(-1e6, -1e6, RN * RM) };   // .x / .y = world x0 / z0, .z = size

// ---------------------------------------------------------------- carriageway mask
export function makeRoadMask(roadAt, O = { value: new THREE.Vector3(-1e6, -1e6, RN * RM) }) {
  const data = new Uint8Array(RN * RN);
  const tex = new THREE.DataTexture(data, RN, RN, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  let cx = 1e9, cz = 1e9;
  function build(x, z) {
    const t = performance.now(), S = RN * RM, x0 = Math.round(x - S / 2), z0 = Math.round(z - S / 2); let on = 0;
    for (let j = 0; j < RN; j++) for (let i = 0; i < RN; i++) {
      let v = 0; try { v = roadAt ? +roadAt(x0 + (i + 0.5) * RM, z0 + (j + 0.5) * RM) || 0 : 0; } catch (e) { v = 0; }
      const b = Math.round(Math.min(1, Math.max(0, v)) * 255); data[j * RN + i] = b; if (b > 127) on++;
    }
    tex.needsUpdate = true; O.value.set(x0, z0, S); cx = x; cz = z;
    R27_STATS.road = { builds: R27_STATS.road.builds + 1, ms: +(performance.now() - t).toFixed(1), onRoadPct: +(on / (RN * RN) * 100).toFixed(1), origin: [x0, z0] };
  }
  const at = (x, z) => { const S = O.value.z, u = (x - O.value.x) / S, v = (z - O.value.y) / S; if (u < 0 || v < 0 || u > 1 || v > 1) return 0;
    return data[Math.min(RN - 1, Math.floor(v * RN)) * RN + Math.min(RN - 1, Math.floor(u * RN))] / 255; };
  return { tex, O, data, build, at, update: (x, z) => { if (Math.hypot(x - cx, z - cz) > 12) build(x, z); } };
}

// ---------------------------------------------------------------- colour / lighting chains (after R26's, before the lights chunk)
const GRASS = (v) => `mix(vec3(0.018, 0.052, 0.022), vec3(0.026, 0.085, 0.034), clamp(${v} / 0.10, 0.0, 1.0))`;
const STONE = `vec3(r27L) * vec3(1.03, 1.00, 0.94) * min(1.0, 0.045 / max(r27L, 1e-3))`;
export const CHAIN27 = {
  grass: `  r27c = ${GRASS('r27L')} * (0.85 + 0.30 * vR27Var);   // deep blue-green, root -> mid only (tip <= mid)`,
  stone: `  r27c = ${STONE} * (0.80 + 0.30 * vR27Var);
  r27c = mix(r27c, vec3(0.034, 0.034, 0.033), vR27Pv);   // on the carriageway: asphalt-dark, low contrast`,
  litter: `  r27c = vec3(r27L) * mix(vec3(1.25, 1.00, 0.60), vec3(1.00, 1.00, 0.58), step(0.5, vR27Var));
  r27c *= min(1.0, 0.050 / max(dot(r27c, ${LW}), 1e-3));
  r27c = mix(r27c, vec3(0.040, 0.033, 0.025), vR27Pv);`,
  cap: `  r27c = mix(vec3(r27L), r27c, 0.35) * vec3(1.02, 1.00, 0.94);
  r27c *= min(1.0, 0.055 / max(r27L, 1e-3));
  r27c = mix(r27c, vec3(0.036, 0.035, 0.033), vR27Pv);`,
  veg: `  float r27Mx = max(max(r27c.r, r27c.g), r27c.b), r27S = (r27Mx - min(min(r27c.r, r27c.g), r27c.b)) / max(r27Mx, 1e-3);
  float r27Or = step(0.18, r27S) * step(r27c.g * 1.12, r27c.r), r27Gn = step(0.18, r27S) * (1.0 - r27Or);
  vec3 r27Lt = vec3(r27L) * vec3(1.25, 1.00, 0.60); r27Lt *= min(1.0, 0.050 / max(dot(r27Lt, ${LW}), 1e-3));
  r27c = mix(mix(${STONE}, ${GRASS('r27L')}, r27Gn), r27Lt, r27Or);
  r27c = mix(r27c, vec3(0.034, 0.034, 0.033), vR27Pv);`,
  road: `  // no albedo change in R27: selftest_r27 sim says the residual local spots are lit asphalt, and asphalt albedo VARIATION is
  // the biggest sim lever (flat albedo ~halves the oracle metric) - NOT changed here until capture_r27 roadAlb confirms it;
  // only roughness >= 0.95 (dry asphalt, below) + the capture ablation uniforms`,
};
// emissive kill, normal bend to world up, roughness (physical only), display knee on outgoingLight (linear, pre tone map)
export const OPT27 = {
  grass: { emi: 1, flat: 0.45, rough: 1.0, knee: 0.10 }, stone: { emi: 1, flat: 0.75, rough: 1.0, knee: 0.07 },
  litter: { emi: 1, flat: 0.75, rough: 1.0, knee: 0.07 }, cap: { emi: 1, flat: 0.75, rough: 1.0, knee: 0.07 },
  veg: { emi: 1, flat: 0.70, rough: 1.0, knee: 0.08 }, road: { emi: 0, flat: 0, rough: 0.95, knee: 0 },
};
const LIGHTS = ['#include <lights_physical_fragment>', '#include <lights_lambert_fragment>', '#include <lights_phong_fragment>'];
const CH_DONE = new WeakSet(), MASK_DONE = new WeakSet();
const ROAD_V = keep => `
#ifdef USE_INSTANCING
  { vec3 r27I = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;   // instance root in world space
    vec2 r27Uv = (r27I.xz - r27RoadO.xy) / r27RoadO.z;
    float r27In = step(0.0, r27Uv.x) * step(0.0, r27Uv.y) * step(r27Uv.x, 1.0) * step(r27Uv.y, 1.0);
    vR27Pv = texture2D(r27Road, clamp(r27Uv, 0.0, 1.0)).r * r27In * hkR27;
    float r27Hh = fract(sin(dot(r27I.xz, vec2(41.31, 289.17))) * 15731.743);
    transformed *= 1.0 - step(${keep.toFixed(2)}, r27Hh) * step(0.5, vR27Pv);   // carriageway: most instances collapsed
    transformed.xz *= mix(1.0, 0.55, vR27Pv); transformed.y *= mix(1.0, 0.35, vR27Pv); }   // the rest: smaller + flat
#endif`;
// R29: exported (r29-look patches its curl / height terms by x (1 - hkR29) on grass)
export const SHAPE_V = `
  { float r27h = max(transformed.y, 0.0);   // short + curled blades (object space, before the instance matrix)
    transformed.y *= mix(1.0, 0.62, hkR27);
    float r27r = length(transformed.xz);
    if (r27r > 1e-4) transformed.xz += transformed.xz / r27r * (r27h * r27h * 0.9 * hkR27); }`;
// m = material, kind = CHAIN27 key, roadKeep = share of instances kept on the carriageway (null = no road part)
export function chain27(m, key, kind, roadKeep = null) {
  if (!R27_ON || !m || !CHAIN27[kind] || CH_DONE.has(m)) return false;
  CH_DONE.add(m);
  const prev = m.onBeforeCompile, o = OPT27[kind], road = roadKeep != null;
  R27_MATS.push({ m, key, kind, road });
  const ownKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const prevSrc = typeof prev === 'function' ? prev.toString() : '';
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R27_CH')) return;
    const L = LIGHTS.find(s => sh.fragmentShader.includes(s));
    const O = sh.fragmentShader.includes('#include <opaque_fragment>') ? '#include <opaque_fragment>' : sh.fragmentShader.includes('#include <output_fragment>') ? '#include <output_fragment>' : null;
    if (!L || !O || !sh.vertexShader.includes('#include <begin_vertex>')) { R27_STATS.chainSkipped.push(key); return; }
    const phys = L === LIGHTS[0];
    sh.uniforms.hkR27 = R27K;
    if (road) { sh.uniforms.r27Road = ROAD_TEX; sh.uniforms.r27RoadO = ROAD_O; }
    if (kind === 'road') { sh.uniforms.r27AblRoad = R27_ABL.road; sh.uniforms.r27AblSpec = R27_ABL.spec; sh.uniforms.r27AblRough = R27_ABL.rough; }
    sh.vertexShader = R27_DECL + (road ? 'uniform sampler2D r27Road;\nuniform vec3 r27RoadO;\n' : '') + 'varying float vR27Var;\nvarying float vR27Pv;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vR27Var = fract(sin(dot(instanceMatrix[3].xz, vec2(19.19, 47.11)) + 3.3) * 24634.6345);
#else
  vR27Var = 0.5;
#endif
  vR27Pv = 0.0;${road ? ROAD_V(roadKeep) : ''}${kind === 'grass' ? SHAPE_V : ''}`);
    const post = [];
    if (o.emi) post.push(`  totalEmissiveRadiance *= 1.0 - hkR27 * ${o.emi.toFixed(2)};`);
    if (o.flat) post.push(`  if (hkR27 > 0.0) normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), ${o.flat.toFixed(2)} * hkR27));`);
    if (phys && o.rough) post.push(`  roughnessFactor = mix(roughnessFactor, max(roughnessFactor, ${o.rough.toFixed(2)}), hkR27);`);
    if (kind === 'road') post.push(`  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.200, 0.200, 0.205), r27AblRoad);   // ablation: flat asphalt albedo at the road median level (~0.21)` +
      (phys ? `\n  roughnessFactor = mix(roughnessFactor, 1.0, r27AblRough);   // ablation roadRough: roughness 1 (GGX / IBL lobe stays)` : ''));
    let f = '#define R27_CH\n' + R27_DECL + (kind === 'road' ? 'uniform float r27AblRoad;\nuniform float r27AblSpec;\nuniform float r27AblRough;\n' : '') + 'varying float vR27Var;\nvarying float vR27Pv;\n' +
      sh.fragmentShader.replace(L, `{ vec3 r27c = diffuseColor.rgb; float r27L = dot(r27c, ${LW});
${CHAIN27[kind]}
  diffuseColor.rgb = mix(diffuseColor.rgb, r27c, hkR27);
${post.join('\n')}
}   // R28 fix: own line (the last post line can end in a // comment that swallowed this brace -> ERROR 0:2236 on hk:asphalt)
` + L);
    if (o.knee) f = f.replace(O, `{ float r27o = dot(outgoingLight, ${LW});   // R27 display knee (after R20 / R21 post-lighting terms)
  vec3 r27g = outgoingLight * (r27o > ${o.knee.toFixed(3)} ? (${o.knee.toFixed(3)} + (r27o - ${o.knee.toFixed(3)}) * 0.30) / r27o : 1.0);
  outgoingLight = mix(outgoingLight, r27g, hkR27); }
` + O);
    // ablation roadSpec: diffuse + emissive only, AFTER the output chunk (linear, pre tone map) so GGX sun, IBL, R10 wet spec /
    // FRESNEL_OUT and the R20 env term are all gone even when those hooks wrap this material later
    if (kind === 'road') f = f.replace(O, O + `
  gl_FragColor.rgb = mix(gl_FragColor.rgb, reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance, r27AblSpec);   // R27 roadSpec ablation`);
    sh.fragmentShader = f;
    R27_STATS.chained[key] = (R27_STATS.chained[key] || 0) + 1;
  };
  m.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + '|r27-' + kind + (road ? 'R' : ''); };
  m.needsUpdate = true;
  return true;
}
// r22 leaves / bark: re-assert the hkR26.leafMask colour as the LAST line before the output chunk (R20 / R21 wrap these
// materials after r26Patch, so their post-lighting terms ran after the mask colour and tinted it)
export function remask27(m, kind) {
  if (!R27_ON || !m || MASK_DONE.has(m)) return false;
  MASK_DONE.add(m); R27_STATS.mask++;   // materials hooked (info().maskMats); programs patched = R27_STATS.maskCompiled
  const prev = m.onBeforeCompile;
  const ownKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const prevSrc = typeof prev === 'function' ? prev.toString() : '';
  const col = kind === 'leaf' ? 'vec3(1.0, 1.0, 0.0)' : 'vec3(0.0, 1.0, 0.0)';
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R27_MK') || !sh.uniforms.r26LeafMask) return;
    const O = sh.fragmentShader.includes('#include <opaque_fragment>') ? '#include <opaque_fragment>' : '#include <output_fragment>';
    sh.fragmentShader = '#define R27_MK\n' + sh.fragmentShader.replace(O, `if (r26LeafMask > 0.5) outgoingLight = ${col};   // R27: mask after every post-lighting term\n` + O);
    R27_STATS.maskCompiled = (R27_STATS.maskCompiled || 0) + 1;
  };
  m.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + '|r27m'; };
  m.needsUpdate = true;
  return true;
}

// r18 = R18 debris group (or null), r20 / r21 = install results (parts()), lawn = createLawnTufts() result, scene = root,
// roadAt(x, z) -> 0..1 carriageway weight (game.js: hawkins-map roadDist over asphalt roads), post(v) = post ablation (isoRaw)
export const ROAD_KEEP = { 'r21-fan': 0.0, 'r21-pile': 0.20, 'r21-gravel': 0.12, 'r20-scatter': 0.12, 'r18-leaf': 0.25, 'r18-weed': 0.0, 'r18-gravel': 0.10, 'r18-clutter': 0.15 };
export function installR27({ scene = null, r18 = null, r20 = null, r21 = null, lawn = null, roadAt = null, post = null } = {}) {
  if (!R27_ON) return null;
  const hooked = [], add = (m, key, kind, rk) => { if (chain27(m, key, kind, rk)) hooked.push(key); };
  const rm = makeRoadMask(roadAt, ROAD_O); ROAD_TEX.value = rm.tex;
  const shadow0 = new Map(), addShadow = o => { if (o && o.isMesh && !shadow0.has(o)) shadow0.set(o, o.receiveShadow); };
  const p21 = r21 && r21.parts ? r21.parts() : null, p20 = r20 && r20.parts ? r20.parts() : null;
  const S21 = p21 && p21.scatter ? Object.values(p21.scatter).filter(Boolean) : [], S20 = p20 && p20.inst ? Object.values(p20.inst).filter(Boolean) : [];
  if (p21) { const M = p21.mats || {};
    if (M.fan) add(M.fan, 'r21-fan', 'grass', ROAD_KEEP['r21-fan']);
    if (M.pile) add(M.pile, 'r21-pile', 'litter', ROAD_KEEP['r21-pile']);
    if (M.gravel) add(M.gravel, 'r21-gravel', 'stone', ROAD_KEEP['r21-gravel']); }
  if (p20 && p20.mat) add(p20.mat, 'r20-scatter', 'veg', ROAD_KEEP['r20-scatter']);
  for (const o of [...S21, ...S20]) addShadow(o);
  const lawnObjs = [];
  if (lawn) {
    const seen = new Set();
    for (const m of lawn.meshes || []) { if (m) lawnObjs.push(m); if (m && m.material && !seen.has(m.material)) { seen.add(m.material); add(m.material, 'lawn-tufts', 'grass', null); } }
    if (lawn.litter) { lawnObjs.push(lawn.litter); if (lawn.litter.material) add(lawn.litter.material, 'lawn-litter', 'litter', null); }
    if (lawn.shrubs) lawnObjs.push(lawn.shrubs);
  }
  const want18 = { 'r18 leaf': 'litter', 'r18 weed': 'grass', 'r18 gravel': 'stone', 'r18 clutter': 'cap' }, got18 = {};
  const roadMats = new Set(); let g18 = r18;
  const scan = () => {
    if (!scene) return;
    if (!g18) g18 = scene.getObjectByName('R18 debris') || null;
    for (const [nm, kind] of Object.entries(want18)) if (!got18[nm]) {
      const o = scene.getObjectByName(nm), key = nm.replace(' ', '-');
      if (o && o.material) { got18[nm] = 1; for (const m of mats(o)) add(m, key, kind, ROAD_KEEP[key]); R27_STATS.late++; }
    }
    scene.traverse(o => {
      if (!o.isMesh) return;
      if (o.name && /^hk:asphalt/.test(o.name)) for (const m of mats(o)) if (!roadMats.has(m)) { roadMats.add(m); add(m, 'hk-asphalt', 'road', null); }
      for (const m of mats(o)) if (m.name === 'r22 leaves' || m.name === 'r22 bark') remask27(m, m.name === 'r22 leaves' ? 'leaf' : 'bark');
    });
  };
  scan();
  // ---- shadows (uniform per draw in three r160): on while R27K, originals restored on hkR27(0)
  const applyShadow = () => { const on = R27K.value > 0.5; for (const [o, v] of shadow0) o.receiveShadow = on ? true : v; };
  applyShadow();
  // ---- street ablation (capture): layer -> objects hidden / uniforms; re-asserted every frame after the owners' updates
  const ablated = new Map();   // layer -> Map(obj -> visible before)
  const layerObjs = { r18: () => (g18 ? [g18] : []), r20: () => S20, r21: () => S21, lawn: () => lawnObjs };
  layerObjs.scatter = () => [...layerObjs.r18(), ...S20, ...S21];
  const LAYERS = ['r18', 'r20', 'r21', 'lawn', 'scatter', 'roadAlb', 'roadRough', 'roadSpec', 'post'];
  function ablate(layer, on = 1) {
    on = !!+on;
    if (layer === 'none') { for (const l of [...ablated.keys()]) ablate(l, 0); R27_ABL.road.value = 0; R27_ABL.spec.value = 0; R27_ABL.rough.value = 0; if (post) post(0); return { ablated: [] }; }
    if (!LAYERS.includes(layer)) return { err: 'unknown layer ' + layer, layers: LAYERS };
    if (layer === 'roadAlb') R27_ABL.road.value = on ? 1 : 0;
    else if (layer === 'roadSpec') R27_ABL.spec.value = on ? 1 : 0;
    else if (layer === 'roadRough') R27_ABL.rough.value = on ? 1 : 0;
    else if (layer === 'post') { if (post) post(on ? 1 : 0); }
    else if (on && !ablated.has(layer)) { const m = new Map(); for (const o of layerObjs[layer]()) { m.set(o, o.visible); o.visible = false; } ablated.set(layer, m); }
    else if (!on && ablated.has(layer)) { for (const [o, v] of ablated.get(layer)) o.visible = v; ablated.delete(layer); }
    if (['roadAlb', 'roadRough', 'roadSpec', 'post'].includes(layer)) { if (on) ablated.set(layer, new Map()); else ablated.delete(layer); }
    return { ablated: [...ablated.keys()], roadAlb: R27_ABL.road.value, roadSpec: R27_ABL.spec.value, roadRough: R27_ABL.rough.value };
  }
  const t0 = performance.now(); let last = t0;
  function update(camera) {
    const now = performance.now();
    if (now - t0 < 60000 && now - last > 2000) { last = now; scan(); }
    if (camera && camera.position) rm.update(camera.position.x, camera.position.z);
    applyShadow();
    for (const m of ablated.values()) for (const o of m.keys()) o.visible = false;
  }
  return {
    update, refresh: applyShadow, ablate, roadMask: rm,
    info: () => ({ installed: 1, on: R27U.value, eff: R27K.value, hooked: [...hooked], roadMats: roadMats.size, maskMats: R27_STATS.mask,
      chained: { ...R27_STATS.chained }, chainSkipped: [...R27_STATS.chainSkipped], late: R27_STATS.late, shadowMeshes: shadow0.size,
      road: { ...R27_STATS.road }, roadKeep: { ...ROAD_KEEP }, ablated: [...ablated.keys()], layers: LAYERS,
      nearCull: { keep: 'max(ss(5, 16 m), (0.20 + 0.45 x ss(0.00, 0.25, worldElev)) x ss(2.5, 4.5 m), 0.80 x ss(0.50, 0.80, worldElev) x ss(3, 5 m))', cell: 0.9, barkFrom: '2.6-3.6 m above root (R26)', vsR26: 'keep27 >= keep26 everywhere' },
      grass: 'deep blue-green ramp luma <= ~0.08, height x0.62 + curl, knee 0.10', caps: { stone: 0.045, litter: 0.050, clutter: 0.055 } }),
  };
}
