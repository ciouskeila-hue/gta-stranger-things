// R31 (combat_overhaul/outdoor_aaa/brief_r31.md): on top of R30. Gate in r31-gate.js: ?r31=0 (or ?r30=0 / ... / ?r23=0) at boot =
// nothing installed / injected (R30 programs; composite compiled without R31_POST = R30 text). window.hkR31(0|1) = same-frame A/B:
// every R31 write is mix(r30, r31, hkR31) / x hkR31 through R31KP[part] (= hkR31 x hkR30 x ... x part). hkR31(0) = R30 output.
// Attribution (R30 capture = capture_r30_summary.json, REAL renders; the pale mask point is an INFERENCE, see below):
//   snow  - R30 street asphaltLocal 5.62, abl_road (road part off) 1.66, abl_deblue 1.46: R30's grain + 1.6 mm bump specular only
//           read as white flecks once the de-blue has taken the saturation away. R29's local-mean compression never ran on the
//           sky-lit street asphalt: its gate is scene-linear sat < 0.24-0.42 and the asphalt is still ~0.4 blue at that point.
//   dark  - asphaltMedianL 60 -> 40 (street) / 57 -> 34 (horizon): R30 dropped R29's dark-side albedo lift + dark-biased grain.
//   pale  - paleGrass 14.15 -> 14.09 although the R30 lawn knee 0.22 / 0.40 alone would take the lit lawn L 147 -> ~137 (< 140 =
//           out of the window): the R30 lawn weight r30G (1 px dFdx depth normal, |N.up| 0.62-0.80) does not reach the tuft-covered
//           lit lawn (blades near vertical). INFERENCE, not measured: capture_r31 records hkR31.dbg(2) = r30G on the pale pixels.
// Parts (R31P, 1 = on):
//   road  - hk:asphalt R30 chain, exact R30 ROAD30 substrings (all-or-nothing): about half of R29's albedo lift back (linear luma
//           mix 0.55 toward the R29 luma, abs. cap 0.30), grain contrast x0.5 (dark 0.85 -> 0.42, bright 0.30 -> 0.15, cap
//           1.16 -> 1.06), roughness 0.84-1.0 -> 0.90-1.0, grain specular 0.60-1.0 -> 0.74-0.92, bump 1.6 -> 0.6 mm (glints).
//   speck - composite (forest-atmosphere R31_POST, hkR31S): blue-cast horizontal ground (R30 r30A class, +-3 px depth normal)
//           brighter than 1.02-1.20 x the local mean (R29 taps: 6 @ 3 px x 0.55 + 6 @ 7.5 px x 0.45) keeps 35 % of the excess.
//   pale  - composite (R31_POST, hkR31P), end of the grade on the FINAL colour with the capture's isPale terms: ground with
//           green over blue (+-3 px normal |N.up| > 0.30-0.55, >= ~0.8 m below the eye), hue 32-100, L8 > 105-125, sat < 0.58-0.70
//           -> luma shoulder 0.17 / 0.30 (L 147 -> ~124) + red toward mid(g, b) (hue ~76 -> ~88) + HSV sat kept >= own, cap 0.52.
//           Below the knee / outside the window / off the mask nothing changes (no global darkening / desaturation).
import { R31_ON, R31U, R31K, R31P, R31KP, R31_PARTS, R31_DECL, R31DBG } from './r31-gate.js';
import { R27_MATS } from './r27-look.js';
export { R31_ON, R31U, R31K, R31P, R31KP, R31_PARTS, R31DBG };
export const R31_STATS = { chained: {}, compiled: {}, skipped: [], road: { rep: 0, miss: [] } };
export const LW31 = 'vec3(0.2126, 0.7152, 0.0722)';
export const G31 = { lift: 0.55, cap: 0.30, dark: 0.42, bright: 0.15, capM: 1.06 };
const f2 = v => v.toFixed(2);
// [exact R30 ROAD30 substring, R31 replacement]; every R31 value is mix(<the R30 expression verbatim>, r31, hkR31)
export const ROAD31 = [
  [`{ float r30L = dot(r30Q, ${LW31});`,
    `{ float r31L29 = dot(diffuseColor.rgb, ${LW31});   // R31: R29 albedo luma at this point (with R29's dark-side lift)\n  float r30L = dot(r30Q, ${LW31});`],
  ['vec3 r30c = r30t * min(r30m, 1.16);',
    `float r31m = r30Gr < 0.0 ? 1.0 + r30Gr * ${f2(G31.dark)} : 1.0 + r30Gr * ${f2(G31.bright)};   // R31: grain contrast x0.5\n` +
    `  float r31Lt = min(mix(r30Lc, max(r30Lc, r31L29), ${f2(G31.lift)}), ${f2(G31.cap)});   // R31: about half of R29's lift back\n` +
    `  vec3 r30c = mix(r30t * min(r30m, 1.16), r30t * (r31Lt / max(r30Lc, 1e-4)) * min(r31m, ${f2(G31.capM)}), hkR31);`],
  ['clamp(0.93 - r30Gr * 0.22, 0.84, 1.0)', 'mix(clamp(0.93 - r30Gr * 0.22, 0.84, 1.0), clamp(0.95 - r30Gr * 0.10, 0.90, 1.0), hkR31)'],
  ['clamp(0.85 + r30Gr * 0.50, 0.60, 1.0)', 'mix(clamp(0.85 + r30Gr * 0.50, 0.60, 1.0), clamp(0.84 + r30Gr * 0.20, 0.74, 0.92), hkR31)'],
  ['float r30h = r30Gr * 0.0016;', 'float r30h = r30Gr * mix(0.0016, 0.0006, hkR31);'],
];
// pure string build (selftest): null unless the text is an R30 road chain with every ROAD31 anchor exactly once
export function build31(f, st = null) {
  if (typeof f !== 'string' || !f.includes('#define R30_CH') || f.includes('#define R31_CH')) return null;
  const miss = ROAD31.filter(([a]) => f.split(a).length !== 2).map(([a]) => a.slice(0, 48));
  if (miss.length) { if (st) st.miss.push(...miss); return null; }
  let o = f; for (const [a, b] of ROAD31) o = o.split(a).join(b);
  if (st) st.rep++;
  return '#define R31_CH\n' + R31_DECL + o;
}
const keyOf = (m, prev) => { const own = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const src = typeof prev === 'function' ? prev.toString() : ''; return function () { return own ? own.call(this) : src; }; };
const CH31 = new WeakSet(), PULLED = new WeakSet();
export const r30Road = m => { try { return String(m.customProgramCacheKey ? m.customProgramCacheKey() : '').includes('|r30-road'); } catch (e) { return false; } };
export function chain31(m, key) {
  if (!R31_ON || !m || CH31.has(m)) return false;
  CH31.add(m);
  const prev = m.onBeforeCompile, k0 = keyOf(m, prev);
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('#define R31_CH')) return;
    const f = build31(sh.fragmentShader, R31_STATS.road);
    if (!f) { R31_STATS.skipped.push(key); return; }
    sh.uniforms.hkR31 = R31KP.road;
    sh.fragmentShader = f;
    R31_STATS.compiled[key] = (R31_STATS.compiled[key] || 0) + 1;
  };
  m.customProgramCacheKey = function () { return k0.call(this) + '|r31-road'; };
  m.needsUpdate = true;
  R31_STATS.chained[key] = (R31_STATS.chained[key] || 0) + 1;
  return true;
}
export const DBG31 = { 0: 'off', 1: 'R31 pale weight (red)', 2: 'R30 lawn weight r30G (red)', 3: 'R31 speck weight (red)' };
// postInfo() -> composite (forest-atmosphere r31Info)
export function installR31({ postInfo = null } = {}) {
  if (!R31_ON) return null;
  const hooked = [];
  const pull = () => { for (const e of R27_MATS) if (e && e.kind === 'road' && e.m && !PULLED.has(e.m) && r30Road(e.m)) { PULLED.add(e.m); if (chain31(e.m, e.key)) hooked.push(e.key); } };
  pull();
  const t0 = performance.now(); let last = t0;
  return {
    update() { const now = performance.now(); if (now - last > (now - t0 < 180000 ? 3000 : 20000)) { last = now; pull(); } },
    refresh: pull,
    part(name, v = 1) { if (!R31P[name]) return { err: 'unknown part ' + name, parts: R31_PARTS }; R31P[name].value = +v ? 1 : 0; return Object.fromEntries(Object.entries(R31P).map(([k, u]) => [k, u.value])); },
    dbg(mode = 0) { const m = +mode; R31DBG.value = m === 1 || m === 2 || m === 3 ? m : 0; return { dbg: R31DBG.value, what: DBG31[R31DBG.value] }; },
    info: () => ({ installed: 1, on: R31U.value, eff: R31K.value, parts: Object.fromEntries(Object.entries(R31P).map(([k, u]) => [k, u.value])), dbg: R31DBG.value,
      hooked: [...hooked], chained: { ...R31_STATS.chained }, compiled: { ...R31_STATS.compiled }, skipped: [...R31_STATS.skipped],
      road: { rep: R31_STATS.road.rep, miss: [...new Set(R31_STATS.road.miss)] }, post: postInfo ? postInfo() : null,
      notes: { road: 'half of R29 albedo lift back (luma mix 0.55, cap 0.30), grain x0.5 (0.42 / 0.15, cap 1.06), rough 0.90-1, spec 0.74-0.92, bump 0.6 mm',
        speck: 'composite: blue-cast horizontal ground > 1.02-1.20 x local mean keeps 35 % of the excess',
        pale: 'composite end: lit yellow-green ground hue 32-100 / L8 > 105-125 -> luma shoulder 0.17 / 0.30 + red to mid(g,b) + sat kept, cap 0.52' } }),
  };
}
