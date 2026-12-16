// R28 (combat_overhaul/outdoor_aaa/brief_r28.md): on top of R27. Gate in r28-gate.js: ?r28=0 (or ?r27=0 / ... / ?r23=0) at boot =
// nothing installed / injected. window.hkR28(0|1) live = same-frame A/B: every R28 write is mix(r27, r28, hkR28) / x hkR28 through
// R28KP[part] (= hkR28 x hkR27 x ... x part switch); the composite term sits behind 'hkR28 > 0.0' (uniform branch). No geometry
// swap, no recompile after boot.
// FINDINGS (brief_r28 #1 shader error): capture_r27 'ERROR 0:2236 syntax error' = r27-look.js chain27 closed its colour block with
//   `${post.join(newline)} }` - for kind 'road' the last post line is the roadAlb / roadRough ablation line ending in a // comment,
//   so the closing brace was commented out: main() one '}' short -> hk:asphalt (the only 'road' material) failed to compile in
//   R27 (in both hkR27 states: one program). Fixed in r27-look.js (brace on its own line). R26 captures had 0 errors.
//   Regression guard: selftest_r28 resolves every chain27 / chain28 / remask27 / surf / composite shader (standard, lambert, phong),
//   strips comments and checks the brace / paren balance equals the base ShaderLib's, no brace inside an injected // comment, no
//   empty statement / 'undefined' / unresolved template, and greps web/r2*.js for the join-then-brace pattern.
// Parts:
//   road  (hk:asphalt): albedo 2x2-quad bright-outlier low-pass (each texel capped at 1.10 x the mean of its quad neighbours, via
//          dFdx / dFdy with gl_FragCoord parity) + 25 % desaturation = the R15 aggregate speckle (x1.40 on 12 % of 2.6 cm cells),
//          R2 grain (0.82-1.16) and canvas speckle lose their isolated white texels; absolute albedo cap 0.34 (~p99,
//          median ~0.21); specular-only quad cap (1.12 x neighbours, STANDARD only) = GGX / bump grain sparkle (a cap on the full
//          outgoingLight darkened sunlit pixels next to shadow: removed). Medians ~unchanged (only outliers move).
//   post  (forest-atmosphere composite, R28_POST define): on near-horizontal pixels (depth-derived normal . view-space up > 0.8,
//          d > 1.5 m) a pixel brighter than 1.18-1.55 x the SECOND-BRIGHTEST of 4 taps at 1.6 px and low-sat is pulled to 1.12 x it
//          (isolated 1-3 px flecks; shadow edges keep >= 2 lit taps -> untouched), + a highlight shoulder (display-linear > 0.40,
//          x0.45 above) on the same low-sat ground pixels after the R15 S-curve. Nothing else in the frame is touched.
//   grass (lawn tufts, R21 fan, R18 weed): blades bent into an arc (lateral offset 0.38 x H x s^2 along a twisted outward direction, tip
//          drops 22 %, s = height / tuft height measured from the live geometry) = curved leaf, not straight spike; deep green
//          root -> mid ramp with per-tuft blue-green .. yellow-green hue variation (luma ~0.05-0.06, R27 level kept).
//   stone (R21 / R18 gravel): albedo luma cap 0.026 (R27 0.045), warm grey-brown (no sky-blue), facet normals mixed back in
//          (R27 bent them to world up -> every flake one flat lit disc), 30 % smaller / 40 % flatter, 55 % of instances dropped;
//          low-sat outgoing knee 0.045 + warm desaturation.
//   pale  (lawn / R21 litter, R18 clutter, R20 mixed scatter): low-sat outgoing knee 0.05 + warm desaturation (flakes only;
//          saturated green / brown fragments keep their value).
//   surf  (capture mask): asphalt red, hk concrete / shoulder / line / gravel / dirt blue (paleGrass excludes them,
//          whiteSpotLocal uses asphalt only).
import { R28_ON, R28U, R28K, R28P, R28KP, R28_PARTS, R28_DECL } from './r28-gate.js';
import { R27_MATS } from './r27-look.js';
export { R28_ON, R28U, R28K, R28P, R28KP, R28_PARTS };
export const R28_STATS = { chained: {}, compiled: {}, skipped: [], surf: 0, surfCompiled: 0 };
const LW = 'vec3(0.2126, 0.7152, 0.0722)';
const mats = o => (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);
const LIGHTS = ['#include <lights_physical_fragment>', '#include <lights_lambert_fragment>', '#include <lights_phong_fragment>'];
export const outOf = f => (f.includes('#include <opaque_fragment>') ? '#include <opaque_fragment>' : f.includes('#include <output_fragment>') ? '#include <output_fragment>' : null);
export const PART28 = { road: 'road', grass: 'grass', stone: 'stone', litter: 'pale', cap: 'pale', veg: 'pale' };
export const KNEE28 = { stone: 0.045, litter: 0.050, cap: 0.050, veg: 0.050 };
export const SURF_RE = /^hk:(concrete|gravel|dirt|line|shoulder|walk|trail)/;   // hawkins-world 'hk:' + acc key (walk = sidewalks / kerbs)
const QUAD = 'vec2(mod(floor(gl_FragCoord.x), 2.0) < 0.5 ? 0.5 : -0.5, mod(floor(gl_FragCoord.y), 2.0) < 0.5 ? 0.5 : -0.5)';
const SAT = v => `float r28mx = max(max(${v}.r, ${v}.g), ${v}.b);
  float r28sa = (r28mx - min(min(${v}.r, ${v}.g), ${v}.b)) / max(r28mx, 1e-5);`;
// ---------------------------------------------------------------- fragment parts
export const PRE28 = {   // before the lights chunk (after R27's colour block)
  road: `{ float r28L = dot(diffuseColor.rgb, ${LW});
  vec2 r28q = ${QUAD};
  float r28Lq = max(r28L + r28q.x * dFdx(r28L) + r28q.y * dFdy(r28L), 1e-4);
  vec3 r28c = diffuseColor.rgb * (min(r28L, min(r28Lq * 1.10, 0.34)) / max(r28L, 1e-4));   // + absolute p99-style cap (median ~0.21)
  r28c = mix(vec3(dot(r28c, ${LW})), r28c, 0.75);
  diffuseColor.rgb = mix(diffuseColor.rgb, r28c, hkR28);
}`,
  grass: `{ vec3 r28lo = vec3(0.011, 0.028, 0.013);
  vec3 r28mid = mix(vec3(0.019, 0.064, 0.030), vec3(0.036, 0.070, 0.019), vR28Var);
  vec3 r28c = mix(r28lo, r28mid, smoothstep(0.0, 0.55, vR28S)) * (0.85 + 0.30 * fract(vR28Var * 7.13));
  diffuseColor.rgb = mix(diffuseColor.rgb, r28c, hkR28);
}`,
  stone: `{ float r28L = dot(diffuseColor.rgb, ${LW});
  vec3 r28c = vec3(r28L) * vec3(1.06, 1.00, 0.86) * min(1.0, 0.026 / max(r28L, 1e-3)) * (0.75 + 0.40 * vR28Var);
  diffuseColor.rgb = mix(diffuseColor.rgb, r28c, hkR28);
  vec3 r28fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  normal = normalize(mix(normal, r28fn, 0.55 * hkR28));
}`,
};
const KNEE = k => `{ float r28o = dot(outgoingLight, ${LW});
  ${SAT('outgoingLight')}
  vec3 r28g = outgoingLight * (r28o > ${k.toFixed(3)} ? (${k.toFixed(3)} + (r28o - ${k.toFixed(3)}) * 0.25) / r28o : 1.0);
  r28g = mix(vec3(dot(r28g, ${LW})) * vec3(1.05, 1.00, 0.88), r28g, 0.6);
  outgoingLight = mix(outgoingLight, r28g, hkR28 * (1.0 - smoothstep(0.20, 0.45, r28sa)));
}`;
export const OUT28 = {   // before the output chunk (after R27's knee)
  // lit fleck low-pass on the SPECULAR part only (GGX / bump grain sparkle): a full-outgoingLight quad cap darkened sunlit pixels
  // whose 2x2-quad partner is in shadow (1 px staircase on every shadow edge, selftest_r28 sim 17 % of edge pixels). Only
  // MeshStandard / Physical (STANDARD) has totalSpecular -> lambert / phong skip it (hk:asphalt is MeshStandard).
  road: `#ifdef STANDARD
{ float r28s = dot(totalSpecular, ${LW});
  vec2 r28q = ${QUAD};
  float r28sq = max(r28s + r28q.x * dFdx(r28s) + r28q.y * dFdy(r28s), 0.0);
  float r28cap = min(r28s, r28sq * 1.12 + 0.002);
  outgoingLight -= totalSpecular * ((r28s - r28cap) / max(r28s, 1e-5)) * hkR28 * 0.85;
}
#endif`,
  stone: KNEE(KNEE28.stone), litter: KNEE(KNEE28.litter), cap: KNEE(KNEE28.cap), veg: KNEE(KNEE28.veg),
};
export const SURF_LINE = col => `if (r28Surf > 0.5) outgoingLight = ${col};
`;
// ---------------------------------------------------------------- vertex parts (before project_vertex, after R27's shape)
const VAR_V = `#ifdef USE_INSTANCING
  vR28Var = fract(sin(dot(instanceMatrix[3].xz, vec2(27.17, 61.93)) + 1.7) * 31415.927);
#else
  vR28Var = 0.5;
#endif
  vR28S = 0.0;
`;
export const VERT28 = {
  grass: `{ float r28H = max(r28Hgt * 0.62, 1e-3);
  float r28h = max(transformed.y, 0.0);
  float r28s = clamp(r28h / r28H, 0.0, 1.0);
  vR28S = r28s;
  float r28r = length(transformed.xz);
  vec2 r28d = r28r > 1e-4 ? transformed.xz / r28r : vec2(cos(vR28Var * 6.2832), sin(vR28Var * 6.2832));
  float r28tw = (vR28Var - 0.5) * 1.6 * r28s;
  r28d = vec2(r28d.x * cos(r28tw) - r28d.y * sin(r28tw), r28d.x * sin(r28tw) + r28d.y * cos(r28tw));
  transformed.xz += r28d * (r28H * 0.38 * r28s * r28s * hkR28);   // arched leaf (tip ~60-70 deg off vertical with R27's curl)
  transformed.y -= r28h * 0.22 * r28s * r28s * hkR28;
}
`,
  stone: `#ifdef USE_INSTANCING
{ float r28k = fract(sin(dot(instanceMatrix[3].xz, vec2(12.71, 311.37))) * 43758.545);
  transformed *= 1.0 - step(0.45, r28k) * hkR28;
}
#endif
  transformed.xz *= 1.0 - 0.30 * hkR28;
  transformed.y *= 1.0 - 0.40 * hkR28;
`,
};
// pure string build (selftest): returns null when an insert point is missing
export function build28(v, f, kind) {
  const L = LIGHTS.find(s => f.includes(s)), O = outOf(f);
  if (!PART28[kind] || !L || !O || !v.includes('#include <project_vertex>')) return null;
  const VARY = `varying float vR28Var;
varying float vR28S;
`;
  const vOut = R28_DECL + VARY + (kind === 'grass' ? `uniform float r28Hgt;
` : '') + v.replace('#include <project_vertex>', VAR_V + (VERT28[kind] || '') + '#include <project_vertex>');
  let fOut = f;
  if (PRE28[kind]) fOut = fOut.replace(L, PRE28[kind] + `
` + L);
  const out = (OUT28[kind] ? OUT28[kind] + `
` : '') + (kind === 'road' ? SURF_LINE('vec3(1.0, 0.0, 0.0)') : '');
  if (out) fOut = fOut.replace(O, out + O);
  fOut = `#define R28_CH
` + R28_DECL + VARY + (kind === 'road' ? `uniform float r28Surf;
` : '') + fOut;
  return { v: vOut, f: fOut };
}
export function buildSurf28(f) {
  const O = outOf(f); if (!O) return null;
  return `#define R28_SF
uniform float r28Surf;
` + f.replace(O, SURF_LINE('vec3(0.0, 0.0, 1.0)') + O);
}
const CH28 = new WeakSet(), SURF = new WeakSet(), PULLED = new WeakSet();
export const GRASS_H = new Map();   // grass material -> { value: tuft height (object space, live geometry) }
const keyOf = (m, prev) => { const own = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const src = typeof prev === 'function' ? prev.toString() : ''; return function () { return own ? own.call(this) : src; }; };
export function chain28(m, key, kind) {
  const part = PART28[kind];
  if (!R28_ON || !m || !part || CH28.has(m)) return false;
  CH28.add(m);
  const prev = m.onBeforeCompile, k0 = keyOf(m, prev);
  let H = null; if (kind === 'grass') { if (!GRASS_H.has(m)) GRASS_H.set(m, { value: 0.25 }); H = GRASS_H.get(m); }
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R28_CH')) return;
    const s = build28(sh.vertexShader, sh.fragmentShader, kind);
    if (!s) { R28_STATS.skipped.push(key); return; }
    sh.uniforms.hkR28 = R28KP[part];
    if (H) sh.uniforms.r28Hgt = H;
    if (kind === 'road') sh.uniforms.r28Surf = R28P.surf;
    sh.vertexShader = s.v; sh.fragmentShader = s.f;
    R28_STATS.compiled[key] = (R28_STATS.compiled[key] || 0) + 1;
  };
  m.customProgramCacheKey = function () { return k0.call(this) + '|r28-' + kind; };
  m.needsUpdate = true;
  R28_STATS.chained[key] = (R28_STATS.chained[key] || 0) + 1;
  return true;
}
export function surf28(m) {
  if (!R28_ON || !m || SURF.has(m)) return false;
  SURF.add(m); R28_STATS.surf++;
  const prev = m.onBeforeCompile, k0 = keyOf(m, prev);
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R28_SF') || sh.fragmentShader.includes('#define R28_CH')) return;
    const f = buildSurf28(sh.fragmentShader); if (!f) return;
    sh.uniforms.r28Surf = R28P.surf; sh.fragmentShader = f; R28_STATS.surfCompiled++;
  };
  m.customProgramCacheKey = function () { return k0.call(this) + '|r28s'; };
  m.needsUpdate = true;
  return true;
}
// scene = root; postInfo() -> composite R28 state (game.js: forest-atmosphere define / uniform)
export function installR28({ scene = null, postInfo = null } = {}) {
  if (!R28_ON) return null;
  const hooked = [], grassMeshes = new Map();
  const pull = () => { for (const e of R27_MATS) if (!PULLED.has(e.m)) { PULLED.add(e.m); if (chain28(e.m, e.key, e.kind)) hooked.push(e.key); } };
  const scan = () => {
    pull(); if (!scene) return;
    scene.traverse(o => {
      if (!o.isMesh) return;
      if (o.name && SURF_RE.test(o.name)) for (const m of mats(o)) surf28(m);
      for (const m of mats(o)) if (GRASS_H.has(m)) { if (!grassMeshes.has(m)) grassMeshes.set(m, new Set()); grassMeshes.get(m).add(o); }
    });
  };
  const heights = () => {
    for (const [m, set] of grassMeshes) { let h = 0;
      for (const o of set) { const g = o.geometry; if (!g || !g.attributes || !g.attributes.position) continue; if (!g.boundingBox) g.computeBoundingBox(); h = Math.max(h, g.boundingBox.max.y); }
      if (h > 1e-4 && h < 5) GRASS_H.get(m).value = h; }
  };
  scan(); heights();
  const t0 = performance.now(); let last = t0, lastH = t0;
  function update() {
    const now = performance.now();
    if (now - t0 < 90000 && now - last > 2000) { last = now; scan(); }
    if (now - lastH > 3000) { lastH = now; heights(); }
  }
  function part(name, v = 1) { if (name === 'surf') R28P.surf.value = +v ? 1 : 0; else if (R28P[name]) R28P[name].value = +v ? 1 : 0; else return { err: 'unknown part ' + name, parts: [...R28_PARTS, 'surf'] };
    return Object.fromEntries(Object.entries(R28P).map(([k, u]) => [k, u.value])); }
  return {
    update, part, surfMask: v => part('surf', v), refresh: scan,
    info: () => ({ installed: 1, on: R28U.value, eff: R28K.value, parts: Object.fromEntries(Object.entries(R28P).map(([k, u]) => [k, u.value])),
      hooked: [...hooked], chained: { ...R28_STATS.chained }, compiled: { ...R28_STATS.compiled }, skipped: [...R28_STATS.skipped],
      surfMats: R28_STATS.surf, surfCompiled: R28_STATS.surfCompiled, grassH: [...GRASS_H.values()].map(u => +u.value.toFixed(3)),
      post: postInfo ? postInfo() : null,
      notes: { road: 'albedo 2x2-quad outlier cap 1.10 x neighbours + absolute 0.34, 25 % desat; specular-only quad cap 1.12 (STANDARD only)', post: 'ground fleck vs 2nd-brightest of 4 taps + highlight shoulder 0.40', grass: 'arc bend 0.38 H s^2 + twist, tip -22 %, deep green root->mid, per-tuft hue', stone: 'luma 0.026 warm, facet normals, x0.7 / y0.6, keep 45 %', pale: 'low-sat knee 0.05 + warm desat' } }),
  };
}
