// R29 (combat_overhaul/outdoor_aaa/brief_r29.md): on top of R28. Gate in r29-gate.js: ?r29=0 (or ?r28=0 / ... / ?r23=0) at boot =
// nothing installed / injected. window.hkR29(0|1) live = same-frame A/B: every R29 shader write is mix(r28, r29, hkR29) / x hkR29
// through R29KP[part] (= hkR29 x hkR28 x ... x part switch); geometry (grass tufts) is swapped in update() / refresh() (no
// recompile after boot). hkR29(0) = R28 output: every R29 term is identity at hkR29 = 0 (selftest_r29 checks the strings).
// Parts:
//   grade  - forest-atmosphere.js R29_POST (composite). R28 capture ablation: whole grade chain off -> ground local 0.91 /
//            medianL 66, i.e. the R14b contrast + R15 S-curve crush the dark asphalt and push the lit texels away from it (the
//            'snow' is grade-made local contrast, not isolated 1-3 px points). R29 on near-horizontal low-sat ground (r29W):
//            (a) scene-linear bright compression toward the 6+6-tap LOCAL MEAN at 3 / 7.5 px (excess x0.40 above 1.04-1.30 x the
//            mean = patches up to ~15 px, not only 1-3 px), (b) R14b contrast x0.40, R15 S-curve 0.30 -> 0.105, (c) toe lift
//            p -> mix(p, 0.96 p + 0.030, r29W) (dark ground up, highlights ~unchanged), (d) highlight shoulder 0.30 / slope 0.40
//            on the same pixels after R28's. Sky / foliage / walls / people (sat or non-horizontal) untouched -> canopy green kept.
//   road   - hk:asphalt albedo: around the ~0.21 median, bright side x0.50, dark side x0.75, 20 % desat (texture high-frequency).
//   grass  - geometry: tuftGeo29 = 18 (fan / weed: 10) thin bent blades (half-width 2.5-4.5 mm, 5-12 cm, own random yaw, arc +
//            droop + twist, 3 segments) on a 4.5 cm root disc, swapped on lawn tufts (R24 geoSwaps r24-tuft), R21 fan, R18 weed.
//            Shader: R27 radial curl + 0.62 height and R28 radial arc x (1 - hkR29) (those two radial terms ARE the star splay),
//            blade ramp vR28S from the R29 geometry height, per-blade deep green (attribute r29b).
//   pale   - litter / cap / veg / stone (R27 registry, after R28): albedo x0.72, 50 % desat toward lawn olive, knee 0.035.
//   ground - Hawkins ground (forest-environment lawn): leaf drifts / single leaves / R17 leaf spots darker + weaker, thatch / dead
//            flecks / R17 straw / kerb grit toward dark olive, yellow strokes x0.3, litter normal map on the lawn x0.40, leaf
//            roughness dip off. Layer ablation R29_GABL (leaf / dry / normal / stroke) for the capture's pale attribution.
//   wall   - siding: landmark materials named *siding* / clapboard / batten / shingle (whole material) + Tripo house atlases
//            (pale low-sat wall-facing texels: luma 0.20-0.36 ramp, sat < 0.20-0.34, |N.y| < 0.45-0.75) -> albedo
//            0.08 + (L - 0.08) x 0.16 (white 0.70 -> 0.18) grey-brown (1.06, 0.99, 0.86), per-board value drift, dust / water
//            stain streaks (world space), roughness >= 0.90, lit highlight shoulder (0.38 / 0.40). Trim / door: shoulder only.
//            Brick: mask only (no colour change). R29_MASK: siding magenta, other hooked facade cyan.
import * as THREE from './vendor/three.module.min.js';
import { R29_ON, R29U, R29K, R29P, R29KP, R29_PARTS, R29_GABL, R29_MASK, R29_DECL } from './r29-gate.js';
import { R27_MATS, SHAPE_V } from './r27-look.js';
import { VERT28, GRASS_H } from './r28-look.js';
export { R29_ON, R29U, R29K, R29P, R29KP, R29_GABL, R29_MASK };
if (!R29_GABL.value.isVector4 || !(R29_GABL.value instanceof THREE.Vector4)) R29_GABL.value = new THREE.Vector4(0, 0, 0, 0);
export const R29_STATS = { chained: {}, compiled: {}, skipped: [], ground: { hooked: 0, compiled: 0, replaced: 0, missing: [] },
  wall: { hooked: { siding: 0, tripo: 0, trim: 0, brick: 0 }, compiled: 0, skipped: 0, names: [] }, grassPatch: { shape27: 0, vert28: 0 }, swaps: 0 };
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

// ================================================================ grass / road / pale chains (on top of R28, R27 registry)
export const PART29 = { road: 'road', grass: 'grass', stone: 'pale', litter: 'pale', cap: 'pale', veg: 'pale' };
export const GRASS_H29 = 0.09;   // tuftGeo29 ramp height (object space, measured: 18-blade tuft 8.9 cm, 10-blade 7.5 cm): vR28S = position.y / GRASS_H29 under hkR29
// R27 / R28 radial shape terms x (1 - hkR29): exact substrings of SHAPE_V (r27-look) / VERT28.grass (r28-look)
export const PATCH29 = [
  ['transformed.y *= mix(1.0, 0.62, hkR27);', 'transformed.y *= mix(1.0, 0.62, hkR27 * (1.0 - hkR29));', 'shape27'],
  ['(r27h * r27h * 0.9 * hkR27)', '(r27h * r27h * 0.9 * hkR27 * (1.0 - hkR29))', 'shape27'],
  ['(r28H * 0.38 * r28s * r28s * hkR28)', '(r28H * 0.38 * r28s * r28s * hkR28 * (1.0 - hkR29))', 'vert28'],
  ['transformed.y -= r28h * 0.22 * r28s * r28s * hkR28;', 'transformed.y -= r28h * 0.22 * r28s * r28s * hkR28 * (1.0 - hkR29);', 'vert28'],
];
export const PRE29 = {   // before the lights chunk (after R28's colour block)
  road: `{ float r29L = dot(diffuseColor.rgb, ${LW});
  float r29n = r29L > 0.21 ? 0.21 + (r29L - 0.21) * 0.50 : 0.21 - (0.21 - r29L) * 0.75;   // texture high-frequency contrast around the median
  vec3 r29c = diffuseColor.rgb * (r29n / max(r29L, 1e-4));
  r29c = mix(vec3(dot(r29c, ${LW})), r29c, 0.80);
  diffuseColor.rgb = mix(diffuseColor.rgb, r29c, hkR29);
}`,
  grass: `{ float r29v = fract(vR29B * 13.71 + vR28Var * 3.17);
  vec3 r29lo = vec3(0.010, 0.027, 0.012);
  vec3 r29mid = mix(vec3(0.019, 0.066, 0.027), vec3(0.033, 0.072, 0.021), r29v);
  vec3 r29c = mix(r29lo, r29mid, smoothstep(0.0, 0.6, vR28S)) * (0.80 + 0.40 * fract(vR29B * 7.31));
  diffuseColor.rgb = mix(diffuseColor.rgb, r29c, hkR29);
}`,
};
const PALE_PRE = `{ float r29L = dot(diffuseColor.rgb, ${LW});
  vec3 r29c = mix(vec3(r29L), diffuseColor.rgb, 0.50) * vec3(0.92, 1.00, 0.84) * 0.72;   // darker, toward lawn olive
  diffuseColor.rgb = mix(diffuseColor.rgb, r29c, hkR29);
}`;
const KNEE29 = `{ float r29o = dot(outgoingLight, ${LW});
  vec3 r29g = outgoingLight * (r29o > 0.035 ? (0.035 + (r29o - 0.035) * 0.20) / r29o : 1.0);
  outgoingLight = mix(outgoingLight, r29g, hkR29);
}`;
for (const k of ['stone', 'litter', 'cap', 'veg']) PRE29[k] = PALE_PRE;
export const OUT29 = { stone: KNEE29, litter: KNEE29, cap: KNEE29, veg: KNEE29 };
// pure string build (selftest): returns null when an insert point is missing; st = optional patch counter
export function build29(v, f, kind, st = null) {
  const L = LIGHTS.find(s => f.includes(s)), O = outOf(f);
  if (!PART29[kind] || !L || !O || !v.includes('#include <project_vertex>')) return null;
  let vOut = v;
  if (kind === 'grass') {
    for (const [a, b, tag] of PATCH29) if (vOut.includes(a)) { vOut = vOut.split(a).join(b); if (st) st[tag] = (st[tag] || 0) + 1; }
    const hasR28 = vOut.includes('varying float vR28S;');
    vOut = 'attribute float r29b;\nvarying float vR29B;\n' + vOut.replace('#include <project_vertex>', `vR29B = r29b;
` + (hasR28 ? `vR28S = mix(vR28S, clamp(position.y / ${GRASS_H29.toFixed(3)}, 0.0, 1.0), hkR29);
` : '') + '#include <project_vertex>');
  }
  vOut = R29_DECL + vOut;
  let fOut = f;
  if (kind === 'grass' && !fOut.includes('varying float vR28S;')) return null;   // grass colour needs R28's ramp varyings
  if (PRE29[kind]) fOut = fOut.replace(L, PRE29[kind] + '\n' + L);
  if (OUT29[kind]) fOut = fOut.replace(O, OUT29[kind] + '\n' + O);
  fOut = '#define R29_CH\n' + R29_DECL + (kind === 'grass' ? 'varying float vR29B;\n' : '') + fOut;
  return { v: vOut, f: fOut };
}
const CH29 = new WeakSet(), PULLED = new WeakSet();
const r28Chained = m => { try { return String(m.customProgramCacheKey ? m.customProgramCacheKey() : '').includes('|r28-'); } catch (e) { return false; } };
export function chain29(m, key, kind) {
  const part = PART29[kind];
  if (!R29_ON || !m || !part || CH29.has(m)) return false;
  CH29.add(m);
  const prev = m.onBeforeCompile, k0 = keyOf(m, prev);
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R29_CH')) return;
    const s = build29(sh.vertexShader, sh.fragmentShader, kind, R29_STATS.grassPatch);
    if (!s) { R29_STATS.skipped.push(key); return; }
    sh.uniforms.hkR29 = R29KP[part];
    sh.vertexShader = s.v; sh.fragmentShader = s.f;
    R29_STATS.compiled[key] = (R29_STATS.compiled[key] || 0) + 1;
  };
  m.customProgramCacheKey = function () { return k0.call(this) + '|r29-' + kind; };
  m.needsUpdate = true;
  R29_STATS.chained[key] = (R29_STATS.chained[key] || 0) + 1;
  return true;
}

// ================================================================ Hawkins ground (forest-environment lawn layers)
// [exact R28-era substring, R29 replacement]; every replacement is identity at hkR29 = 0 and r29GAbl = 0
export const GROUND29 = [
  ['lawnCol = mix(lawnCol, thatch, dryPatch);',
    `lawnCol = mix(lawnCol, mix(thatch, mix(lawnCol * 0.86, vec3(dot(thatch, ${LW})) * vec3(0.80, 0.92, 0.55), 0.35), hkR29), dryPatch * (1.0 - r29GAbl.y));`],
  ['lawnCol = mix(lawnCol, thatch * 0.94, deadFleck * 0.35);',
    'lawnCol = mix(lawnCol, thatch * 0.94, deadFleck * 0.35 * (1.0 - r29GAbl.y) * (1.0 - 0.60 * hkR29));'],
  ['vec3 r17C = mix(lawnCol, thatch * vec3(1.06, 0.98, 0.86), r17Straw * 0.55);',
    'vec3 r17C = mix(lawnCol, thatch * vec3(1.06, 0.98, 0.86), r17Straw * 0.55 * (1.0 - r29GAbl.y) * (1.0 - 0.65 * hkR29));'],
  ['r17C = mix(r17C, vec3(lumMap) * vec3(0.95, 0.62, 0.34) * 0.85, r17Leaf * 0.45);',
    'r17C = mix(r17C, vec3(lumMap) * vec3(0.95, 0.62, 0.34) * 0.85, r17Leaf * 0.45 * (1.0 - r29GAbl.x) * (1.0 - 0.70 * hkR29));'],
  ['lawnCol = mix(lawnCol, lawnCol * vec3(1.10, 1.06, 0.82), smoothstep(0.72, 0.95, strokes) * strokeFade * 0.35);',
    'lawnCol = mix(lawnCol, lawnCol * vec3(1.10, 1.06, 0.82), smoothstep(0.72, 0.95, strokes) * strokeFade * 0.35 * (1.0 - r29GAbl.w) * (1.0 - 0.70 * hkR29));'],
  ['lawnCol = mix(lawnCol, leafTone, leafMask * 0.40 * (1.0 - distanceFade));',
    'lawnCol = mix(lawnCol, mix(leafTone, lawnCol * vec3(0.92, 0.84, 0.70) * 0.80, 0.75 * hkR29), leafMask * 0.40 * (1.0 - distanceFade) * (1.0 - r29GAbl.x));'],
  ['lawnCol = mix(lawnCol, leafCol, leafOne * 0.85);',
    'lawnCol = mix(lawnCol, mix(leafCol, leafCol * 0.55, hkR29), leafOne * 0.85 * (1.0 - r29GAbl.x) * (1.0 - 0.45 * hkR29));'],
  ['lawnCol = mix(lawnCol, vec3(lumMap) * vec3(1.15, 1.12, 1.05), grit * 0.5);',
    'lawnCol = mix(lawnCol, vec3(lumMap) * vec3(1.15, 1.12, 1.05), grit * 0.5 * (1.0 - r29GAbl.y) * (1.0 - 0.70 * hkR29));'],
  ['floorNormal.xy *= normalScale * (forest + lawn * 0.95)',
    'floorNormal.xy *= normalScale * (forest + lawn * 0.95 * (1.0 - r29GAbl.z) * (1.0 - 0.60 * hkR29))'],
  ['- leafOne * 0.12, lawn', '- leafOne * 0.12 * (1.0 - hkR29), lawn'],
];
export function buildGround29(f, st = null) {
  let o = f, n = 0; const miss = [];
  for (const [a, b] of GROUND29) { if (o.includes(a)) { o = o.split(a).join(b); n++; } else miss.push(a.slice(0, 48)); }
  if (!n) return null;
  if (st) { st.replaced = n; st.missing = miss; }
  return '#define R29_GR\n' + R29_DECL + 'uniform vec4 r29GAbl;\n' + o;
}
const GR_DONE = new WeakSet();
export function hookGround29(m) {
  if (!R29_ON || !m || GR_DONE.has(m)) return false;
  GR_DONE.add(m); R29_STATS.ground.hooked++;
  const prev = m.onBeforeCompile, k0 = keyOf(m, prev);
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R29_GR')) return;
    const f = buildGround29(sh.fragmentShader, R29_STATS.ground); if (!f) { R29_STATS.ground.missing = ['ALL']; return; }
    sh.uniforms.hkR29 = R29KP.ground; sh.uniforms.r29GAbl = R29_GABL; sh.fragmentShader = f; R29_STATS.ground.compiled++;
  };
  m.customProgramCacheKey = function () { return k0.call(this) + '|r29g'; };
  m.needsUpdate = true;
  return true;
}

// ================================================================ walls (siding)
const NOISE29 = `float r29H(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float r29N(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(r29H(i), r29H(i + vec2(1.0, 0.0)), f.x), mix(r29H(i + vec2(0.0, 1.0)), r29H(i + 1.0), f.x), f.y); }
`;
export const SIDMASK29 = {
  siding: '1.0',
  tripo: `smoothstep(0.20, 0.36, r29L) * (1.0 - smoothstep(0.20, 0.34, r29sa))`,
  trim: '0.0', brick: '0.0',
};
export function buildWall29(v, f, kind) {
  const O = outOf(f), L = '#include <lights_physical_fragment>';
  if (!SIDMASK29[kind] || !O || !f.includes(L) || !v.includes('#include <project_vertex>') || !v.includes('#include <beginnormal_vertex>')) return null;
  const vOut = 'varying vec3 vR29Wp;\nvarying float vR29Ny;\n' + v.replace('#include <project_vertex>',
    'vR29Wp = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvR29Ny = normalize(mat3(modelMatrix) * objectNormal + vec3(0.0, 1e-6, 0.0)).y;\n#include <project_vertex>');
  const colour = kind === 'siding' || kind === 'tripo';
  const pre = `float r29Sid = 0.0;
{ float r29L = dot(diffuseColor.rgb, ${LW});
  float r29mx = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
  float r29sa = (r29mx - min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b)) / max(r29mx, 1e-5);
  r29Sid = ${SIDMASK29[kind]} * (1.0 - smoothstep(0.45, 0.75, abs(vR29Ny)));
` + (colour ? `  float r29along = vR29Wp.x * 0.71 + vR29Wp.z * 0.70;
  float r29n = r29L > 0.08 ? 0.08 + (r29L - 0.08) * 0.16 : r29L;   // bugfix1: white paint 0.70 -> 0.18 (was 0.23): old grey-brown boards
  vec3 r29c = mix(vec3(r29n) * vec3(1.06, 0.99, 0.86), diffuseColor.rgb * (r29n / max(r29L, 1e-4)), 0.20);
  r29c *= 0.90 + 0.20 * r29H(vec2(floor(vR29Wp.y / 0.17), floor(r29along / 2.3)));   // per-board value drift
  float r29st = smoothstep(0.52, 0.86, r29N(vec2(r29along * 2.6, vR29Wp.y * 0.30)) * 0.7 + r29N(vec2(r29along * 9.0, vR29Wp.y * 0.9)) * 0.3);
  float r29du = smoothstep(0.45, 0.80, r29N(vR29Wp.xz * 0.9 + vR29Wp.y * 1.7));
  r29c = mix(r29c, r29c * vec3(0.70, 0.68, 0.62), r29st * 0.65);   // water-stain runs
  r29c = mix(r29c, vec3(0.16, 0.145, 0.12), r29du * 0.25);   // dust film
  diffuseColor.rgb = mix(diffuseColor.rgb, r29c, r29Sid * hkR29);
  roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.90), r29Sid * hkR29);
` : '') + `}
`;
  const knee = colour ? ['0.38', '0.40', 'r29Sid'] : kind === 'trim' ? ['0.60', '0.50', '1.0'] : null;
  const out = (knee ? `{ float r29o = dot(outgoingLight, ${LW});
  float r29h = r29o > ${knee[0]} ? (${knee[0]} + (r29o - ${knee[0]}) * ${knee[1]}) / r29o : 1.0;   // lit-side highlight shoulder
  outgoingLight *= mix(1.0, r29h, ${knee[2]} * hkR29);
}
` : '') + `if (r29Mask > 0.5) outgoingLight = r29Sid > 0.5 ? vec3(1.0, 0.0, 1.0) : vec3(0.0, 1.0, 1.0);
`;
  const fOut = '#define R29_WL\n' + R29_DECL + 'uniform float r29Mask;\nvarying vec3 vR29Wp;\nvarying float vR29Ny;\n' + NOISE29 +
    f.replace(L, pre + L).replace(O, out + O);
  return { v: vOut, f: fOut };
}
const SIDING_RE = /siding|clapboard|batten|shingle|weatherboard/i, BRICK_RE = /brick/i, TRIM_RE = /trim|door|sill/i, NOWALL_RE = /glass|window|pane|roof|metal|lamp|shutter|conc/i;
export function wallKind29(m, owner) {
  if (!m || !m.isMeshStandardMaterial || m.transparent || m.metalness > 0.5) return null;
  const n = m.name || '';
  if (owner === 'glb') { if (NOWALL_RE.test(n)) return null; if (SIDING_RE.test(n)) return 'siding'; if (BRICK_RE.test(n)) return 'brick'; if (TRIM_RE.test(n)) return 'trim'; return null; }
  if (owner === 'tripo') return m.map ? 'tripo' : null;
  return null;
}
const WL_DONE = new WeakSet();
export function hookWall29(m, kind) {
  if (!R29_ON || !m || !kind || WL_DONE.has(m)) return false;
  WL_DONE.add(m); R29_STATS.wall.hooked[kind]++; if (R29_STATS.wall.names.length < 24) R29_STATS.wall.names.push(kind + ':' + (m.name || '?').slice(0, 40));
  const prev = m.onBeforeCompile, k0 = keyOf(m, prev);
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R29_WL')) return;
    const s = buildWall29(sh.vertexShader, sh.fragmentShader, kind); if (!s) { R29_STATS.wall.skipped++; return; }
    sh.uniforms.hkR29 = R29KP.wall; sh.uniforms.r29Mask = R29_MASK; sh.vertexShader = s.v; sh.fragmentShader = s.f; R29_STATS.wall.compiled++;
  };
  m.customProgramCacheKey = function () { return k0.call(this) + '|r29w-' + kind; };
  m.needsUpdate = true;
  return true;
}
const OWN_SEEN = new WeakSet();
export function scanWalls29(root) {
  if (!R29_ON || !root) return 0;
  let n = 0; const found = [];
  root.traverse(o => { if (o.name && /^(glb|tripo):/.test(o.name) && !OWN_SEEN.has(o)) found.push(o); });
  for (const o of found) {
    OWN_SEEN.add(o); const owner = o.name.startsWith('glb:') ? 'glb' : 'tripo';
    if (owner === 'tripo' && !/^house_/.test(o.userData.hkTripo || '') && !/house/i.test(o.name)) continue;   // Tripo HOUSES only (house_* variant; shops / civic keep R28)
    o.traverse(c => { if (c.isMesh) for (const m of mats(c)) if (hookWall29(m, wallKind29(m, owner))) n++; });
  }
  return n;
}

// ================================================================ grass tuft geometry
// blades rooted over a 4.5 cm disc, each with its own random yaw (not radial), half-width 2.5-4.5 mm -> tip 0.6 mm, 5-12 cm,
// arc lean 0.25-0.85 x h with t^1.8, droop 0.10-0.35, slight twist; 3 segments; normals 55 % toward up; per-blade r29b
export function tuftGeo29(blades = 18, seed = 2929) {
  const rnd = mulberry(seed), pos = [], col = [], nor = [], bid = [];
  const G = [[0.05, 0.10, 0.035], [0.08, 0.15, 0.05], [0.11, 0.19, 0.06], [0.13, 0.22, 0.07]];
  const O = [[0.08, 0.09, 0.035], [0.12, 0.13, 0.05], [0.15, 0.16, 0.06], [0.17, 0.18, 0.07]];   // dark olive (not straw)
  for (let b = 0; b < blades; b++) {
    const ra = rnd() * TAU, rr = 0.045 * Math.sqrt(rnd()), bx = Math.cos(ra) * rr, bz = Math.sin(ra) * rr;
    const yaw = rnd() * TAU, dx = Math.cos(yaw), dz = Math.sin(yaw);
    const h = 0.05 + rnd() * 0.07, w = 0.0025 + rnd() * 0.002, lean = 0.25 + rnd() * 0.60, droop = 0.10 + rnd() * 0.25, tw = (rnd() - 0.5) * 0.9;
    const v = 0.85 + rnd() * 0.30, C = (rnd() < 0.85 ? G : O).map(c => c.map(x => x * v)), id = rnd();
    const P = [0, 1 / 3, 2 / 3, 1].map(t => {
      const a = tw * t, sx = -Math.sin(yaw + a), sz = Math.cos(yaw + a);   // side vector twists along the blade
      return [bx + dx * h * lean * Math.pow(t, 1.8), h * (t - droop * t * t * t), bz + dz * h * lean * Math.pow(t, 1.8), w * (1 - 0.86 * t), sx, sz];
    });
    for (let s = 0; s < 3; s++) {
      const [x1, y1, z1, w1, sx1, sz1] = P[s], [x2, y2, z2, w2, sx2, sz2] = P[s + 1];
      const A = [x1 - sx1 * w1, y1, z1 - sz1 * w1], B = [x1 + sx1 * w1, y1, z1 + sz1 * w1], Cq = [x2 - sx2 * w2, y2, z2 - sz2 * w2], D = [x2 + sx2 * w2, y2, z2 + sz2 * w2];
      const tx = x2 - x1, ty = y2 - y1, tz = z2 - z1;   // face normal = side x tangent, blended toward up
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
  g.name = 'r29-tuft-' + blades;
  return g;
}
const tris = g => g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;

// ================================================================ install
// scene = root, lawn = createLawnTufts() result, r21 = installR21() result, r24 = installR24() result (geoSwaps),
// postInfo() -> composite R29 state, iso = composite hkIsoRaw uniform (wall mask frame), coarse = phone
export function installR29({ scene = null, lawn = null, r21 = null, r24 = null, postInfo = null, iso = null, coarse = false } = {}) {
  if (!R29_ON) return null;
  const hooked = [], tuft = tuftGeo29(coarse ? 12 : 18, 2929), tuftLite = tuftGeo29(coarse ? 7 : 10, 2930);
  const swaps = new Map();   // mesh -> { geo29, label }
  const addSwap = (mesh, geo, label) => { if (mesh && mesh.isMesh && !swaps.has(mesh)) swaps.set(mesh, { geo, label }); };
  const pull = () => { for (const e of R27_MATS) if (!PULLED.has(e.m) && r28Chained(e.m)) { PULLED.add(e.m); if (chain29(e.m, e.key, e.kind)) hooked.push(e.key); } };
  const scanSwaps = () => {
    const gs = r24 && r24.parts ? r24.parts().geoSwaps || [] : [];
    for (const s of gs) if (s.b24 && s.b24.name === 'r24-tuft') addSwap(s.mesh, tuft, 'lawn-tuft');
    if (lawn) for (const m of lawn.meshes || []) addSwap(m, tuft, 'lawn-tuft');
    const p21 = r21 && r21.parts ? r21.parts() : null;
    if (p21 && p21.scatter && p21.scatter.fan) addSwap(p21.scatter.fan, tuftLite, 'r21-fan');
    if (scene) { const w = scene.getObjectByName('R18 debris'); if (w) w.traverse(o => { if (o.isInstancedMesh && o.name === 'r18 weed') addSwap(o, tuftLite, 'r18-weed'); }); }
  };
  const scan = () => { pull(); scanSwaps(); scanWalls29(scene); };
  const orig = new Map();   // mesh -> last non-R29 geometry (owners keep re-asserting theirs; we only override while on)
  function applySwaps() {
    const on = R29KP.grass.value > 0.5;
    const hMax = new Map();   // grass material -> tallest shown geometry (several swapped meshes can share one material)
    for (const [mesh, s] of swaps) {
      if (mesh.geometry !== s.geo) orig.set(mesh, mesh.geometry);
      const want = on ? s.geo : orig.get(mesh) || mesh.geometry;
      if (mesh.geometry !== want) { mesh.geometry = want; R29_STATS.swaps++; }
      const m0 = mats(mesh)[0];
      if (want && GRASS_H.has(m0)) { if (!want.boundingBox) want.computeBoundingBox(); hMax.set(m0, Math.max(hMax.get(m0) || 0, want.boundingBox.max.y)); }
    }
    for (const [m0, h] of hMax) GRASS_H.get(m0).value = Math.max(1e-3, h);   // keep R28's ramp height = the shown geometry's (R28 re-measures every 3 s)
  }
  scan(); applySwaps();
  const t0 = performance.now(); let last = t0;
  function update() {
    const now = performance.now();
    if (now - last > (now - t0 < 180000 ? 3000 : 20000)) { last = now; scan(); }
    applySwaps();
  }
  function part(name, v = 1) { if (!R29P[name]) return { err: 'unknown part ' + name, parts: R29_PARTS }; R29P[name].value = +v ? 1 : 0; applySwaps(); return Object.fromEntries(Object.entries(R29P).map(([k, u]) => [k, u.value])); }
  const GL = { gLeaf: 'x', gDry: 'y', gNormal: 'z', gStroke: 'w' };
  const hidden = new Map();   // object layers hidden for the pale ablation
  const objLayers = { litter15: () => (lawn && lawn.litter ? [lawn.litter] : []), shrubs15: () => (lawn && lawn.shrubs ? [lawn.shrubs] : []) };
  function ablate(layer, on = 1) {
    on = !!+on;
    if (layer === 'none') { for (const k of Object.values(GL)) R29_GABL.value[k] = 0; for (const l of [...hidden.keys()]) ablate(l, 0); return ablInfo(); }
    if (GL[layer]) R29_GABL.value[GL[layer]] = on ? 1 : 0;
    else if (objLayers[layer]) {
      if (on && !hidden.has(layer)) { const m = new Map(); for (const o of objLayers[layer]()) { m.set(o, o.visible); o.visible = false; } hidden.set(layer, m); }
      else if (!on && hidden.has(layer)) { for (const [o, v] of hidden.get(layer)) o.visible = v; hidden.delete(layer); }
    } else return { err: 'unknown layer ' + layer, layers: [...Object.keys(GL), ...Object.keys(objLayers), 'none'] };
    return ablInfo();
  }
  const ablInfo = () => ({ ground: { leaf: R29_GABL.value.x, dry: R29_GABL.value.y, normal: R29_GABL.value.z, stroke: R29_GABL.value.w }, hidden: [...hidden.keys()] });
  let isoPrev = null;
  function wallMask(v) {
    const on = !!+v; R29_MASK.value = on ? 1 : 0;
    if (iso) { if (on && isoPrev == null) { isoPrev = iso.value; iso.value = 1; } else if (!on && isoPrev != null) { iso.value = isoPrev; isoPrev = null; } }
    return { mask: R29_MASK.value, iso: iso ? iso.value : null };
  }
  return {
    update, part, ablate, wallMask, refresh: () => { scan(); applySwaps(); },
    info: () => ({ installed: 1, on: R29U.value, eff: R29K.value, parts: Object.fromEntries(Object.entries(R29P).map(([k, u]) => [k, u.value])),
      hooked: [...hooked], chained: { ...R29_STATS.chained }, compiled: { ...R29_STATS.compiled }, skipped: [...R29_STATS.skipped], grassPatch: { ...R29_STATS.grassPatch },
      ground: JSON.parse(JSON.stringify(R29_STATS.ground)), wall: JSON.parse(JSON.stringify(R29_STATS.wall)), mask: R29_MASK.value, abl: ablInfo(),
      swaps: [...swaps.values()].reduce((a, s) => { a[s.label] = (a[s.label] || 0) + 1; return a; }, {}), swapsApplied: R29_STATS.swaps,
      tris: { tuft29: tris(tuft), tuftLite29: tris(tuftLite), was: [...new Set([...orig.values()].map(g => (g.name || '?') + ':' + tris(g)))] },
      post: postInfo ? postInfo() : null,
      notes: { grade: 'ground local-mean bright compression x0.40 (3 / 7.5 px) + R14b contrast x0.40 + S-curve 0.30->0.105 + toe lift + shoulder 0.30/0.40',
        road: 'albedo HF contrast around 0.21: bright x0.50, dark x0.75, 20 % desat', grass: 'tuftGeo29 thin bent blades, R27 curl / R28 arc x (1-hkR29), per-blade green',
        pale: 'x0.72 + 50 % desat toward olive, knee 0.035', ground: 'leaf / straw / stroke / grit weaker + darker, lawn normal map x0.40',
        wall: 'siding 0.08 + (L-0.08) x 0.16 grey-brown, board drift, stain runs, dust, rough >= 0.90, shoulder 0.38; trim shoulder 0.60; brick mask only' } }),
  };
}
