// R30 (combat_overhaul/outdoor_aaa/brief_r30.md): on top of R29. Gate in r30-gate.js: ?r30=0 (or ?r29=0 / ... / ?r23=0) at boot =
// nothing installed / injected (R29 programs, R29 composite text). window.hkR30(0|1) live = same-frame A/B: every R30 shader write
// is mix(r29, r30, hkR30) / x hkR30 through R30KP[part] (= hkR30 x hkR29 x ... x part switch); grass tuft geometry is rebuilt IN
// PLACE (the R29 BufferGeometry objects keep their identity, only their attribute set is switched in update() / refresh()), so
// R29's own geometry swap / R28 ramp-height bookkeeping is untouched. hkR30(0) = R29 output (selftest_r30 checks it numerically).
// Attribution (R29 capture + selftest_r30 CPU model, see codex_r30_summary.md):
//   blue  - R29 street asphalt hue ~217 / sat 0.43: ABOVE the r28W / r29W low-sat gates, so the R28 / R29 ground grade never ran
//           there, and the composite R14b saturation boost + R15 teal shadow split vec3(0.94, 1.00, 1.04) pushed it further blue.
//           Albedo is grey; the blue is grade + sky (IBL) on an even specular sheen. -> deblue (composite) + road (albedo tint).
//   pale  - R29 layer ablation (gLeaf / gDry / gStroke / gNormal / litter15) left paleGrass at 13.94-14.17 = not the layers. The
//           lit lawn BASE colour (L > 140, low sat) after the R15 green-to-straw shift (g -= 0.42, r += 0.16) + desat 0.70 is it.
//           -> lawn (composite). pale litter / stones: R29 x0.72 + knee 0.035 = dark blotches -> pale (lawn-olive blend, knee 0.09 + shoulder 0.16).
// Parts (R30P, 1 = on):
//   road   - hk:asphalt: R15 x1.40 aggregate speckle x (1 - hkR30); albedo = warm neutral grey-brown (1.06, 1.00, 0.90) at the
//            R28-capped luma (abs. cap 0.30), 25 % of the pre-R28 chroma, R29 dark-side lift dropped; dark-biased world-space grain
//            2-3 cm + 8-12 cm (footprint-faded), bright side capped at 1.16 x the grain-free albedo; roughness 0.84-1.0, specular
//            0.60-1.0 and a 1.6 mm bump all follow the same grain (no even plastic sheen).
//   deblue - composite (forest-atmosphere R30_POST, hkR30).   lawn - composite (R30_POST, hkR30L).
//   pale   - litter / cap / veg / stone: R29 x0.72 / 50 % desat -> 90 % chroma + 60 % lawn-olive (0.86, 1.08, 0.48) at the same luma x0.80; knee
//            0.035 / 0.20 -> 0.09 / 0.45 + shoulder 0.16 / 0.20 (the softer knee alone lifted sunlit litter to pale: sim 0 -> 22.7 %); litter / cap instances thinned 35 % (instance hash, collapsed in the vertex stage: no new
//            draw, no new tris; their shadow-depth pass is NOT thinned).
//   ground - Hawkins lawn: R29 leaf drift / single leaf (leafCol x0.55 = near black) -> mid olive-brown from the local lawn colour;
//            tuft self-shadow weight 0.85 -> 0.50 (tuftShade 0.64 floor = the dark near-field blotches).
//   grass  - R29 tufts rebuilt in place: 2 segments instead of 3, 16 blades (64 tris, was 108), lite 8 (32, was 60), phone 10 / 6.
import * as THREE from './vendor/three.module.min.js';
import { R30_ON, R30U, R30K, R30P, R30KP, R30_PARTS, R30_DECL } from './r30-gate.js';
import { R27_MATS } from './r27-look.js';
import { PRE28 } from './r28-look.js';
import { PRE29, OUT29 } from './r29-look.js';
export { R30_ON, R30U, R30K, R30P, R30KP, R30_PARTS };
export const R30_STATS = { chained: {}, compiled: {}, skipped: [], road: { speckle: 0, pre28: 0, pre29: 0 }, pale: { pre: 0, knee: 0, thin: 0 },
  ground: { hooked: 0, compiled: 0, replaced: 0, missing: [] }, grass: { geos: 0, switched: 0 } };
const LW = 'vec3(0.2126, 0.7152, 0.0722)';
const mats = o => (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);
const LIGHTS = ['#include <lights_physical_fragment>', '#include <lights_lambert_fragment>', '#include <lights_phong_fragment>'];
export const outOf = f => (f.includes('#include <opaque_fragment>') ? '#include <opaque_fragment>' : f.includes('#include <output_fragment>') ? '#include <output_fragment>' : null);
const keyOf = (m, prev) => { const own = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const src = typeof prev === 'function' ? prev.toString() : ''; return function () { return own ? own.call(this) : src; }; };
const TAU = Math.PI * 2;
function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ================================================================ road / pale chains (on top of R29, R27 registry)
export const PART30 = { road: 'road', stone: 'pale', litter: 'pale', cap: 'pale', veg: 'pale' };
export const THIN30 = { litter: 0.35, cap: 0.35 };
// sin-free hash (Hoskins hash12): stays stable at world coordinates x 50
export const NOISE30 = `float r30H(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float r30N(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(r30H(i), r30H(i + vec2(1.0, 0.0)), f.x), mix(r30H(i + vec2(0.0, 1.0)), r30H(i + 1.0), f.x), f.y); }
`;
// R15 asphalt aggregate speckle (hawkins-world surfaceDetail asphalt): exact substring, x (1 - hkR30)
export const SPECK15 = ['r15c *= 1.0 + r15Ag * 0.40;', 'r15c *= 1.0 + r15Ag * 0.40 * (1.0 - hkR30);'];
export const WP_V = `{ vec4 r30W = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  r30W = instanceMatrix * r30W;
#endif
  vR30Wp = (modelMatrix * r30W).xyz;
}
`;
export const THIN_V = k => `#if defined(USE_INSTANCING) && __VERSION__ >= 300
{ vec3 r30i = fract(vec3(float(gl_InstanceID)) * vec3(0.1031, 0.1030, 0.0973) + 0.37); r30i += dot(r30i, r30i.yzx + 33.33);
  if (fract((r30i.x + r30i.y) * r30i.z) < ${k.toFixed(2)} * hkR30) transformed = vec3(0.0);   // thinned instance: degenerate, no fragments
}
#endif
`;
export const ROAD30 = `{ float r30L = dot(r30Q, ${LW});   // R28-capped luma (pre-R29: no dark-side lift)
  float r30Lc = min(r30L, 0.30);
  float r30L0 = dot(r30Pre, ${LW});
  vec3 r30t = mix(vec3(r30Lc) * vec3(1.06, 1.00, 0.90), r30Pre * (r30Lc / max(r30L0, 1e-4)), 0.25);   // warm neutral grey-brown, 25 % pre-R28 chroma
  r30t *= r30Lc / max(dot(r30t, ${LW}), 1e-4);
  vec2 r30q = vR30Wp.xz;
  float r30fw = length(fwidth(r30q));
  float r30f1 = 1.0 - smoothstep(0.008, 0.035, r30fw);
  float r30f2 = 1.0 - smoothstep(0.03, 0.14, r30fw);
  float r30g1 = r30N(r30q * 33.0) * 0.65 + r30N(r30q * 52.0 + 7.1) * 0.35;   // 2-3 cm aggregate
  float r30g2 = r30N(r30q * 10.0 + 17.3);   // 8-12 cm
  r30Gr = (r30g1 - 0.5) * r30f1 * 0.55 + (r30g2 - 0.5) * r30f2 * 0.45;
  float r30m = r30Gr < 0.0 ? 1.0 + r30Gr * 0.85 : 1.0 + r30Gr * 0.30;   // dark-biased
  vec3 r30c = r30t * min(r30m, 1.16);   // bright cap 1.16 x the grain-free albedo
  diffuseColor.rgb = mix(diffuseColor.rgb, r30c, hkR30);
}
#ifdef STANDARD
roughnessFactor = mix(roughnessFactor, clamp(0.93 - r30Gr * 0.22, 0.84, 1.0), hkR30);
r30Spec = mix(1.0, clamp(0.85 + r30Gr * 0.50, 0.60, 1.0), hkR30);
{ vec3 r30px = dFdx(-vViewPosition), r30py = dFdy(-vViewPosition);
  float r30h = r30Gr * 0.0016;   // 1.6 mm grain bump (metres)
  float r30hx = dFdx(r30h), r30hy = dFdy(r30h);
  vec3 r30r1 = cross(r30py, normal), r30r2 = cross(normal, r30px);
  float r30det = dot(r30px, r30r1);
  vec3 r30bn = normalize(abs(r30det) * normal - sign(r30det) * (r30hx * r30r1 + r30hy * r30r2) + vec3(0.0, 0.0, 1e-9));
  if (hkR30 > 0.0) normal = normalize(mix(normal, r30bn, hkR30));
}
#endif
`;
export const ROAD30_POSTL = `#ifdef STANDARD
material.specularColor *= r30Spec;   // grain-driven specular (1.0 at hkR30 = 0)
#endif
`;
export const PALE30 = `{ float r29L = dot(diffuseColor.rgb, ${LW});
  vec3 r29c = mix(vec3(r29L), diffuseColor.rgb, 0.50) * vec3(0.92, 1.00, 0.84) * 0.72;   // R29 (kept at hkR30 = 0)
  vec3 r30o = vec3(0.86, 1.08, 0.48) * r29L;   // lawn olive at the same luma (hue ~70, not grey-beige)
  vec3 r30c = mix(mix(vec3(r29L), diffuseColor.rgb, 0.90), r30o, 0.60) * 0.80;   // 90 % chroma + 60 % olive: lit litter keeps sat ~0.3
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, r29c, hkR29), r30c, hkR30);
}`;
export const KNEE30 = `{ float r29o = dot(outgoingLight, ${LW});
  vec3 r29g = outgoingLight * (r29o > 0.035 ? (0.035 + (r29o - 0.035) * 0.20) / r29o : 1.0);
  float r30l = r29o > 0.09 ? 0.09 + (r29o - 0.09) * 0.45 : r29o;   // R30 knee 0.09 / 0.45 (soft: fewer dark blotches)
  r30l = r30l > 0.16 ? 0.16 + (r30l - 0.16) * 0.20 : r30l;   // shoulder 0.16 / 0.20: sunlit litter / stone stays under the lit lawn
  vec3 r30g = outgoingLight * (r30l / max(r29o, 1e-5));
  outgoingLight = mix(mix(outgoingLight, r29g, hkR29), r30g, hkR30);
}`;
// pure string build (selftest): null when an insert point is missing; st = optional counters
export function build30(v, f, kind, st = null) {
  const L = LIGHTS.find(s => f.includes(s)), O = outOf(f);
  if (!PART30[kind] || !L || !O || !v.includes('#include <project_vertex>')) return null;
  let vOut = v, fOut = f;
  if (kind === 'road') {
    vOut = 'varying vec3 vR30Wp;\n' + vOut.replace('#include <project_vertex>', WP_V + '#include <project_vertex>');
    if (fOut.includes(SPECK15[0])) { fOut = fOut.split(SPECK15[0]).join(SPECK15[1]); if (st) st.speckle++; }
    const has28 = fOut.includes(PRE28.road), has29 = fOut.includes(PRE29.road);
    if (has28) { fOut = fOut.replace(PRE28.road, 'vec3 r30Pre = diffuseColor.rgb;\n' + PRE28.road); if (st) st.pre28++; }
    if (has29) { fOut = fOut.replace(PRE29.road, 'vec3 r30Q = diffuseColor.rgb;\n' + PRE29.road); if (st) st.pre29++; }
    const head = (has28 ? '' : 'vec3 r30Pre = diffuseColor.rgb;\n') + (has29 ? '' : 'vec3 r30Q = diffuseColor.rgb;\n') + 'float r30Gr = 0.0;\nfloat r30Spec = 1.0;\n';
    fOut = fOut.replace(L, head + ROAD30 + L + '\n' + ROAD30_POSTL);
    fOut = NOISE30 + 'varying vec3 vR30Wp;\n' + fOut;
  } else {
    if (THIN30[kind]) { vOut = vOut.replace('#include <project_vertex>', THIN_V(THIN30[kind]) + '#include <project_vertex>'); if (st) st.thin++; }
    if (fOut.includes(PRE29[kind])) { fOut = fOut.replace(PRE29[kind], PALE30); if (st) st.pre++; }
    else fOut = fOut.replace(L, PALE30.replace(/hkR29\)/, '0.0)') + '\n' + L);   // R29 block absent: R30 only
    if (fOut.includes(OUT29[kind])) { fOut = fOut.replace(OUT29[kind], KNEE30); if (st) st.knee++; }
    else fOut = fOut.replace(O, KNEE30.replace(/r29g, hkR29\)/, 'r29g, 0.0)') + '\n' + O);
    if (!/uniform float hkR29;/.test(fOut)) fOut = 'uniform float hkR29;\n' + fOut;
  }
  vOut = R30_DECL + vOut;
  fOut = '#define R30_CH\n' + R30_DECL + fOut;
  return { v: vOut, f: fOut };
}
const CH30 = new WeakSet(), PULLED = new WeakSet();
const r29Chained = m => { try { return String(m.customProgramCacheKey ? m.customProgramCacheKey() : '').includes('|r29-'); } catch (e) { return false; } };
export function chain30(m, key, kind) {
  const part = PART30[kind];
  if (!R30_ON || !m || !part || CH30.has(m)) return false;
  CH30.add(m);
  const prev = m.onBeforeCompile, k0 = keyOf(m, prev);
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R30_CH')) return;
    const s = build30(sh.vertexShader, sh.fragmentShader, kind, kind === 'road' ? R30_STATS.road : R30_STATS.pale);
    if (!s) { R30_STATS.skipped.push(key); return; }
    sh.uniforms.hkR30 = R30KP[part];
    if (!sh.uniforms.hkR29) sh.uniforms.hkR29 = { value: 0 };
    sh.vertexShader = s.v; sh.fragmentShader = s.f;
    R30_STATS.compiled[key] = (R30_STATS.compiled[key] || 0) + 1;
  };
  m.customProgramCacheKey = function () { return k0.call(this) + '|r30-' + kind; };
  m.needsUpdate = true;
  R30_STATS.chained[key] = (R30_STATS.chained[key] || 0) + 1;
  return true;
}

// ================================================================ Hawkins ground (on top of R29's GROUND29 replacements)
// [exact R29-output substring, R30 replacement]; identity at hkR30 = 0
export const GROUND30 = [
  ['mix(leafTone, lawnCol * vec3(0.92, 0.84, 0.70) * 0.80, 0.75 * hkR29)',
    'mix(mix(leafTone, lawnCol * vec3(0.92, 0.84, 0.70) * 0.80, 0.75 * hkR29), lawnCol * vec3(1.00, 0.90, 0.66) * 0.92, hkR30)'],
  ['mix(leafCol, leafCol * 0.55, hkR29)',
    'mix(mix(leafCol, leafCol * 0.55, hkR29), lawnCol * vec3(0.96, 0.82, 0.56) * 0.85, hkR30)'],
  ['lawnCol *= mix(1.0, tuftShade, tuftFade * 0.85)',
    'lawnCol *= mix(1.0, tuftShade, tuftFade * mix(0.85, 0.50, hkR30))'],
];
export function buildGround30(f, st = null) {
  let o = f, n = 0; const miss = [];
  for (const [a, b] of GROUND30) { if (o.includes(a)) { o = o.split(a).join(b); n++; } else miss.push(a.slice(0, 48)); }
  if (!n) return null;
  if (st) { st.replaced = n; st.missing = miss; }
  return '#define R30_GR\n' + R30_DECL + o;
}
const GR_DONE = new WeakSet();
export function hookGround30(m) {
  if (!R30_ON || !m || GR_DONE.has(m)) return false;
  GR_DONE.add(m); R30_STATS.ground.hooked++;
  const prev = m.onBeforeCompile, k0 = keyOf(m, prev);
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R30_GR')) return;
    const f = buildGround30(sh.fragmentShader, R30_STATS.ground); if (!f) { R30_STATS.ground.missing = ['ALL']; return; }
    sh.uniforms.hkR30 = R30KP.ground; sh.fragmentShader = f; R30_STATS.ground.compiled++;
  };
  m.customProgramCacheKey = function () { return k0.call(this) + '|r30g'; };
  m.needsUpdate = true;
  return true;
}

// ================================================================ grass tuft geometry (2 segments, fewer blades)
// same blade model as tuftGeo29 (random yaw, arc lean t^1.8, droop, twist, 5-12 cm, 4.5 cm root disc, normals 55 % up, r29b),
// 2 segments at t = 0 / 0.55 / 1, half-width x1.12 to keep the coverage of the dropped blades
export const BLADES30 = { 18: 16, 12: 10, 10: 8, 7: 6 };
export function tuftGeo30(blades = 16, seed = 3030) {
  const rnd = mulberry(seed), pos = [], col = [], nor = [], bid = [];
  const G = [[0.05, 0.10, 0.035], [0.09, 0.165, 0.055], [0.13, 0.22, 0.07]];
  const O = [[0.08, 0.09, 0.035], [0.135, 0.145, 0.055], [0.17, 0.18, 0.07]];
  const T = [0, 0.55, 1];
  for (let b = 0; b < blades; b++) {
    const ra = rnd() * TAU, rr = 0.045 * Math.sqrt(rnd()), bx = Math.cos(ra) * rr, bz = Math.sin(ra) * rr;
    const yaw = rnd() * TAU, dx = Math.cos(yaw), dz = Math.sin(yaw);
    const h = 0.05 + rnd() * 0.07, w = (0.0025 + rnd() * 0.002) * 1.12, lean = 0.25 + rnd() * 0.60, droop = 0.10 + rnd() * 0.25, tw = (rnd() - 0.5) * 0.9;
    const v = 0.85 + rnd() * 0.30, C = (rnd() < 0.85 ? G : O).map(c => c.map(x => x * v)), id = rnd();
    const P = T.map(t => {
      const a = tw * t, sx = -Math.sin(yaw + a), sz = Math.cos(yaw + a);
      return [bx + dx * h * lean * Math.pow(t, 1.8), h * (t - droop * t * t * t), bz + dz * h * lean * Math.pow(t, 1.8), w * (1 - 0.86 * t), sx, sz];
    });
    for (let s = 0; s < 2; s++) {
      const [x1, y1, z1, w1, sx1, sz1] = P[s], [x2, y2, z2, w2, sx2, sz2] = P[s + 1];
      const A = [x1 - sx1 * w1, y1, z1 - sz1 * w1], B = [x1 + sx1 * w1, y1, z1 + sz1 * w1], Cq = [x2 - sx2 * w2, y2, z2 - sz2 * w2], D = [x2 + sx2 * w2, y2, z2 + sz2 * w2];
      const tx = x2 - x1, ty = y2 - y1, tz = z2 - z1;
      let nx = sz1 * ty, ny = sx1 * tz - sz1 * tx, nz = -sx1 * ty; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const nl = Math.hypot(nx, ny, nz) || 1; nx = nx / nl * 0.45; ny = ny / nl * 0.45 + 0.55; nz = nz / nl * 0.45; const nn = Math.hypot(nx, ny, nz);
      pos.push(...A, ...B, ...Cq, ...B, ...D, ...Cq);
      col.push(...C[s], ...C[s], ...C[s + 1], ...C[s], ...C[s + 1], ...C[s + 1]);
      for (let i = 0; i < 6; i++) { nor.push(nx / nn, ny / nn, nz / nn); bid.push(id); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('r29b', new THREE.Float32BufferAttribute(bid, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  g.name = 'r30-tuft-' + blades;
  return g;
}
export const tris = g => g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;
const attrSet = g => Object.fromEntries(Object.entries(g.attributes));
// in-place switch of a geometry's attribute set (same BufferGeometry object: R29 swap maps / R28 GRASS_H / three VAO cache key on it)
export function setAttrs(g, set, bb, bs) {
  for (const k of Object.keys(g.attributes)) if (!(k in set)) g.deleteAttribute(k);
  for (const [k, a] of Object.entries(set)) if (g.attributes[k] !== a) g.setAttribute(k, a);
  g.boundingBox = bb.clone(); g.boundingSphere = bs.clone();
}

// ================================================================ install
// scene = root, lawn = createLawnTufts() result, r21 = installR21() result (fan), r24 = installR24() (unused: R29 swaps), postInfo() -> composite
export function installR30({ scene = null, lawn = null, r21 = null, r24 = null, postInfo = null, coarse = false } = {}) {
  if (!R30_ON) return null;
  const hooked = [];
  const pull = () => { for (const e of R27_MATS) if (!PULLED.has(e.m) && r29Chained(e.m)) { PULLED.add(e.m); if (chain30(e.m, e.key, e.kind)) hooked.push(e.key); } };
  const geos = new Map();   // R29 tuft geometry -> { a29, a30, bb29, bs29, bb30, bs30, n29, n30 }
  const addGeo = g => {
    if (!g || geos.has(g) || !/^r29-tuft-\d+$/.test(g.name || '')) return;
    const n29 = +g.name.slice(9), n30 = BLADES30[n29] || Math.max(4, Math.round(n29 * 0.85));
    const g30 = tuftGeo30(n30, 3030 + n29);
    if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingSphere) g.computeBoundingSphere();
    geos.set(g, { a29: attrSet(g), a30: attrSet(g30), bb29: g.boundingBox.clone(), bs29: g.boundingSphere.clone(), bb30: g30.boundingBox.clone(), bs30: g30.boundingSphere.clone(),
      n29, n30, t29: tris(g), t30: tris(g30), on: false });
    R30_STATS.grass.geos++;
  };
  const scanGeo = () => {
    if (scene) scene.traverse(o => { if (o.isMesh && o.geometry) addGeo(o.geometry); });
    if (lawn) for (const m of lawn.meshes || []) if (m && m.geometry) addGeo(m.geometry);
    const p21 = r21 && r21.parts ? r21.parts() : null;
    if (p21 && p21.scatter && p21.scatter.fan && p21.scatter.fan.geometry) addGeo(p21.scatter.fan.geometry);
  };
  function applyGeo() {
    const on = R30KP.grass.value > 0.5;
    for (const [g, s] of geos) if (s.on !== on) {
      if (on) setAttrs(g, s.a30, s.bb30, s.bs30); else setAttrs(g, s.a29, s.bb29, s.bs29);
      s.on = on; R30_STATS.grass.switched++;
    }
  }
  const scan = () => { pull(); scanGeo(); };
  scan(); applyGeo();
  const t0 = performance.now(); let last = t0;
  function update() {
    const now = performance.now();
    if (now - last > (now - t0 < 180000 ? 3000 : 20000)) { last = now; scan(); }
    applyGeo();
  }
  function part(name, v = 1) { if (!R30P[name]) return { err: 'unknown part ' + name, parts: R30_PARTS }; R30P[name].value = +v ? 1 : 0; applyGeo(); return Object.fromEntries(Object.entries(R30P).map(([k, u]) => [k, u.value])); }
  return {
    update, part, refresh: () => { scan(); applyGeo(); },
    info: () => ({ installed: 1, on: R30U.value, eff: R30K.value, coarse: !!coarse, parts: Object.fromEntries(Object.entries(R30P).map(([k, u]) => [k, u.value])),
      hooked: [...hooked], chained: { ...R30_STATS.chained }, compiled: { ...R30_STATS.compiled }, skipped: [...R30_STATS.skipped],
      road: { ...R30_STATS.road }, pale: { ...R30_STATS.pale }, ground: JSON.parse(JSON.stringify(R30_STATS.ground)),
      grass: { ...R30_STATS.grass, tufts: [...geos.values()].map(s => ({ blades: s.n29 + '->' + s.n30, tris: s.t29 + '->' + s.t30, on: s.on })) },
      post: postInfo ? postInfo() : null,
      notes: { road: 'R15 speckle off, warm grey-brown (1.06,1,0.90) at R28-capped luma <= 0.30, dark-biased 2-3 / 8-12 cm grain, cap 1.16, rough 0.84-1 / spec 0.6-1 / 1.6 mm bump from the grain',
        deblue: 'composite: blue-cast horizontal ground >= 0.9 m below eye -> warm neutral, R14b sat x0.2, no teal shadow split', lawn: 'composite: R15 straw shift x0.40 / x0.25, desat 0.80, lit knee 0.22 / 0.40',
        pale: '90 % chroma + 60 % lawn olive x0.80, knee 0.09 / 0.45 + shoulder 0.16 / 0.20, litter / cap -35 % instances', ground: 'leaf drift / single leaf -> mid olive-brown, tuft shade 0.85 -> 0.50',
        grass: '2-segment tufts 16 / 8 blades (64 / 32 tris; phone 10 / 6)' } }),
  };
}
