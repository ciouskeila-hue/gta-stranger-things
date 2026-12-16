import { R41_ON, R41K } from './r41-look.js';
import { WALK_RE } from './r36-look.js';
import { R27_MATS } from './r27-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R42_ON = R41_ON && query.get('r42') !== '0';
export const R42U = { value: R42_ON ? 1 : 0 };
export const R42K = { get value() { return R42U.value * R41K.value; } };
const parts = { road: 1, walk: 1 };
const walkUniform = { get value() { return R42K.value * parts.walk; } };

const WALK_REPLACEMENTS = [
  [
    'float r18Gum = (1.0 - smoothstep(0.06, 0.11, length(r18GF))) * step(r19X(0.86, 0.76), r18Hash(r18GC + 1.0)) * r18Fine(r18Fw, 0.06);',
    `float r18Gum = (1.0 - smoothstep(mix(0.06, 0.025, hkR42), mix(0.11, 0.055, hkR42), length(r18GF)))
                 * step(mix(r19X(0.86, 0.76), 0.94, hkR42), r18Hash(r18GC + 1.0)) * r18Fine(r18Fw, 0.06);`,
  ],
  [
    'r18G = mix(r18G, vec3(0.025, 0.024, 0.024), r18Gum * 0.80);',
    `r18G = mix(r18G, vec3(mix(0.025, 0.085, hkR42), mix(0.024, 0.082, hkR42), mix(0.024, 0.080, hkR42)),
               r18Gum * mix(0.80, 0.55, hkR42));`,
  ],
  [
    'float r15Gum = step(0.94, hkHash(floor(hkUv * 9.0) + 3.0)) * hkFine * (1.0 - cSide);',
    'float r15Gum = step(mix(0.94, 0.985, hkR42), hkHash(floor(hkUv * 9.0) + 3.0)) * hkFine * (1.0 - cSide);',
  ],
  [
    'r15c *= 1.0 - r15Gum * 0.4;',
    'r15c *= 1.0 - r15Gum * mix(0.4, 0.18, hkR42);',
  ],
  [
    'float slab = floor(along / 1.8);',
    `float slabPeriod = mix(1.8, length(alongU ? uSpan : vSpan), hkR42);
    float slab = floor(along / slabPeriod);`,
  ],
  [
    'float dist = abs(fract(along / 1.8 + 0.5) - 0.5) * 1.8;',
    'float dist = abs(fract(along / slabPeriod + 0.5) - 0.5) * slabPeriod;',
  ],
];

export function build42(fragment, part) {
  if (part !== 'walk' || !fragment.includes('#define R41_CH') || fragment.includes('#define R42_CH')) return null;
  for (const [before, after] of WALK_REPLACEMENTS) {
    const index = fragment.indexOf(before);
    if (index < 0 || index !== fragment.lastIndexOf(before)) return null;
    fragment = fragment.slice(0, index) + after + fragment.slice(index + before.length);
  }
  return '#define R42_CH\nuniform float hkR42;\n' + fragment;
}

const CHAINED = new WeakSet();
export const R42_STATS = { chained: {}, compiled: {}, skipped: [] };

function chain42(material, key) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    const next = build42(shader.fragmentShader, 'walk');
    if (next === null) {
      R42_STATS.skipped.push(key);
      return;
    }
    shader.fragmentShader = next;
    shader.uniforms.hkR42 = walkUniform;
    R42_STATS.compiled[key] = (R42_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return prevKey.call(this) + '|r42-walk'; };
  CHAINED.add(material);
  material.needsUpdate = true;
  R42_STATS.chained[key] = (R42_STATS.chained[key] || 0) + 1;
}

export function installR42({ scene = null } = {}) {
  if (!R42_ON) return null;
  const hooked = [];
  function hook(material, key) {
    if (!material || CHAINED.has(material)) return;
    if (!(material.customProgramCacheKey?.() || '').includes('|r41-walk')) return;
    chain42(material, key);
    hooked.push(key);
  }
  function refresh() {
    for (const { m, key, kind } of R27_MATS) {
      if (WALK_RE.test(kind) || WALK_RE.test(key)) hook(m, key);
    }
    scene?.traverse(mesh => {
      if (!mesh.isMesh || !WALK_RE.test(mesh.name)) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) hook(material, mesh.name);
    });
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
    part(name, on = 1) {
      if (name !== 'road' && name !== 'walk') return { err: 'unknown part ' + name };
      parts[name] = +on ? 1 : 0;
      return { ...parts };
    },
    info: () => ({
      installed: 1, on: R42U.value, eff: R42K.value, parts: { ...parts },
      hooked: [...hooked], chained: { ...R42_STATS.chained }, compiled: { ...R42_STATS.compiled }, skipped: [...R42_STATS.skipped],
    }),
  };
}
