// R35 raises the road grain gain and the two fine aggregate frequencies.
import { R34_ON, R34K } from './r34-look.js';
import { R27_MATS } from './r27-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R35_ON = R34_ON && query.get('r35') !== '0';
export const R35U = { value: R35_ON ? 1 : 0 };
export const R35K = { get value() { return R35U.value * R34K.value; } };
export const R35_PARTS = ['road'];
export const R35P = { road: { value: 1 } };
export const R35KP = { road: { get value() { return R35K.value * R35P.road.value; } } };

export function build35(fragment) {
  if (!fragment.includes('#define R34_CH') || fragment.includes('#define R35_CH')) return null;
  const gain34 = 'float r33m = 1.0 + r30Gr * (r30Gr < 0.0 ? mix(1.60, 2.60, hkR34) : mix(0.27, 0.34, hkR34));';
  const index = fragment.indexOf(gain34);
  if (index < 0 || index !== fragment.lastIndexOf(gain34)) return null;

  const gain35 = gain34.replace('2.60', 'mix(2.60, 4.50, hkR35)').replace('0.34', 'mix(0.34, 0.48, hkR35)');
  const next = fragment.replace(gain34, gain35).replace(
    'float r30g1 = r30N(r30q * 33.0) * 0.65 + r30N(r30q * 52.0 + 7.1) * 0.35;',
    'float r30g1 = r30N(r30q * mix(33.0, 48.0, hkR35)) * 0.65 + r30N(r30q * mix(52.0, 76.0, hkR35) + 7.1) * 0.35;');
  return '#define R35_CH\nuniform float hkR35;\n' + next;
}

const CHAINED = new WeakSet();
export const R35_STATS = { chained: {}, compiled: {}, skipped: [] };

function chain35(material, key) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    const next = build35(shader.fragmentShader);
    if (next === null) {
      R35_STATS.skipped.push(key);
      return;
    }
    shader.fragmentShader = next;
    shader.uniforms.hkR35 = R35KP.road;
    R35_STATS.compiled[key] = (R35_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return prevKey.call(this) + '|r35-road'; };
  CHAINED.add(material);
  material.needsUpdate = true;
  R35_STATS.chained[key] = (R35_STATS.chained[key] || 0) + 1;
}

export function installR35() {
  if (!R35_ON) return null;
  const hooked = [];
  function refresh() {
    for (const { m, key, kind } of R27_MATS) {
      if (kind !== 'road' || !m || CHAINED.has(m)) continue;
      if (!(m.customProgramCacheKey?.() || '').includes('|r34-road')) continue;
      chain35(m, key);
      hooked.push(key);
    }
  }
  refresh();
  const start = performance.now();
  let last = start;
  return {
    refresh,
    update() {
      const now = performance.now();
      if (now - last > (now - start < 180000 ? 3000 : 20000)) {
        last = now;
        refresh();
      }
    },
    part(name, value = 1) {
      if (name !== 'road') return { err: 'unknown part ' + name };
      R35P.road.value = +value ? 1 : 0;
      return { road: R35P.road.value };
    },
    info: () => ({
      installed: 1, on: R35U.value, eff: R35K.value, parts: { road: R35P.road.value },
      hooked: [...hooked], chained: { ...R35_STATS.chained }, compiled: { ...R35_STATS.compiled }, skipped: [...R35_STATS.skipped],
    }),
  };
}
