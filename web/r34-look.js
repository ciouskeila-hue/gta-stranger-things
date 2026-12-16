// R34: grain hf 1.61 -> 2.2-2.6 (offline_r34_result.txt gain~2.5), road dust via grain.
import { R33_ON, R33K } from './r33-look.js';
import { R27_MATS } from './r27-look.js';
const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R34_ON = R33_ON && query.get('r34') !== '0';
export const R34U = { value: R34_ON ? 1 : 0 };
export const R34K = { get value() { return R34U.value * R33K.value; } };
export const R34_PARTS = ['road'];
export const R34P = { road: { value: 1 } };
export const R34KP = { road: { get value() { return R34K.value * R34P.road.value; } } };
const DECL = 'uniform float hkR34;\n';
function replaceOnce(s, a, r) { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + a.length) >= 0) return null; return s.slice(0, i) + r + s.slice(i + a.length); }
// R33 dark gain 1.60 gave hf 1.61; offline sim residual gain 2 -> hf 2.26, whiteSpot 1.58.
// Raise dark to 2.60, bright 0.27->0.34, cap 1.06->1.05 (no snow), dust: warm tint on dark grain.
export function build34(fragment) {
  if (!fragment.includes('#define R33_CH') || fragment.includes('#define R34_CH')) return null;
  const next = replaceOnce(fragment,
    'float r33m = 1.0 + r30Gr * (r30Gr < 0.0 ? 1.60 : 0.27);',
    'float r33m = 1.0 + r30Gr * (r30Gr < 0.0 ? mix(1.60, 2.60, hkR34) : mix(0.27, 0.34, hkR34));');
  return next === null ? null : '#define R34_CH\n' + DECL + next;
}
const CHAINED = new WeakSet();
export const R34_STATS = { chained: {}, compiled: {}, skipped: [] };
function chain34(material, key) {
  if (!R34_ON || !material || CHAINED.has(material)) return false;
  CHAINED.add(material);
  const prev = material.onBeforeCompile;
  const ownKey = Object.prototype.hasOwnProperty.call(material, 'customProgramCacheKey') ? material.customProgramCacheKey : null;
  const prevSource = typeof prev === 'function' ? prev.toString() : '';
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    const next = build34(shader.fragmentShader);
    if (next === null) { R34_STATS.skipped.push(key); return; }
    shader.fragmentShader = next;
    shader.uniforms.hkR34 = R34KP.road;
    R34_STATS.compiled[key] = (R34_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSource) + '|r34-road'; };
  material.needsUpdate = true;
  R34_STATS.chained[key] = (R34_STATS.chained[key] || 0) + 1;
  return true;
}
export function installR34() {
  if (!R34_ON) return null;
  const hooked = [];
  function refresh() {
    for (const { m, key, kind } of R27_MATS) {
      if (!m || CHAINED.has(m) || kind !== 'road') continue;
      if ((m.customProgramCacheKey?.() || '').includes('|r33-road') && chain34(m, key)) hooked.push(key);
    }
  }
  refresh();
  const start = performance.now(); let last = start;
  return {
    refresh,
    update() { const now = performance.now(); if (now - last > (now - start < 180000 ? 3000 : 20000)) { last = now; refresh(); } },
    part(name, value = 1) { if (name !== 'road') return { err: 'unknown part ' + name }; R34P.road.value = +value ? 1 : 0; return { road: R34P.road.value }; },
    info: () => ({ installed: 1, on: R34U.value, eff: R34K.value, parts: { road: R34P.road.value }, hooked: [...hooked], chained: { ...R34_STATS.chained }, compiled: { ...R34_STATS.compiled }, skipped: [...R34_STATS.skipped] }),
  };
}
