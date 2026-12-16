import { R40_ON, R40K } from './r40-look.js';
import { WALK_RE } from './r36-look.js';
import { R27_MATS } from './r27-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R41_ON = R40_ON && query.get('r41') !== '0';
export const R41U = { value: R41_ON ? 1 : 0 };
export const R41K = { get value() { return R41U.value * R40K.value; } };
const parts = { road: 1, walk: 1 };
const walkUniform = { get value() { return R41K.value * parts.walk; } };

// Insert after R40, before applying the sidewalk gain.
const WALK_ANCHOR = '    }\n    outgoingLight *= mix(1.0, gain, smoothstep(0.01, 0.10, width));';
const WALK = `      if (hkR41 > 0.5) {
        float nearWeight = 1.0 - smoothstep(0.02, 0.06, pixel);
        float luminance = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
        float dark = 1.0 - smoothstep(0.02, 0.15, luminance);
        float slabInterior = smoothstep(0.05 + aa, 0.12 + aa, dist)
                           * smoothstep(0.035, 0.11, side)
                           * smoothstep(0.01, 0.10, width);
        outgoingLight += vec3(0.03 * nearWeight * dark * slabInterior);

        const float coreHalfWidth = 0.09;
        float coreCoverage = clamp((coreHalfWidth + aa - dist) / (2.0 * aa),
                                   0.0, min(1.0, coreHalfWidth / aa));
        float unresolved41 = smoothstep(0.75, 1.8, pixel);
        coreCoverage = mix(coreCoverage, 2.0 * coreHalfWidth / 1.8, unresolved41);
        float farWeight = smoothstep(0.015, 0.05, pixel);
        gain *= 1.0 - 0.48 * farWeight * coreCoverage;
      }`;

export function build41(fragment, part) {
  if (part !== 'walk' || !fragment.includes('#define R40_CH') || fragment.includes('#define R41_CH')) return null;
  const index = fragment.indexOf(WALK_ANCHOR);
  if (index < 0 || index !== fragment.lastIndexOf(WALK_ANCHOR)) return null;
  return '#define R41_CH\nuniform float hkR41;\n'
    + fragment.slice(0, index) + WALK + '\n' + fragment.slice(index);
}

const CHAINED = new WeakSet();
export const R41_STATS = { chained: {}, compiled: {}, skipped: [] };

function chain41(material, key) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    const next = build41(shader.fragmentShader, 'walk');
    if (next === null) {
      R41_STATS.skipped.push(key);
      return;
    }
    shader.fragmentShader = next;
    shader.uniforms.hkR41 = walkUniform;
    R41_STATS.compiled[key] = (R41_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return prevKey.call(this) + '|r41-walk'; };
  CHAINED.add(material);
  material.needsUpdate = true;
  R41_STATS.chained[key] = (R41_STATS.chained[key] || 0) + 1;
}

export function installR41({ scene = null } = {}) {
  if (!R41_ON) return null;
  const hooked = [];
  function hook(material, key) {
    if (!material || CHAINED.has(material)) return;
    if (!(material.customProgramCacheKey?.() || '').includes('|r40-walk')) return;
    chain41(material, key);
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
      installed: 1, on: R41U.value, eff: R41K.value, parts: { ...parts },
      hooked: [...hooked], chained: { ...R41_STATS.chained }, compiled: { ...R41_STATS.compiled }, skipped: [...R41_STATS.skipped],
    }),
  };
}
