import { R39_ON, R39K } from './r39-look.js';
import { WALK_RE } from './r36-look.js';
import { R27_MATS } from './r27-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R40_ON = R39_ON && query.get('r40') !== '0';
export const R40U = { value: R40_ON ? 1 : 0 };
export const R40K = { get value() { return R40U.value * R39K.value; } };
const parts = { road: 1, walk: 1 };
const uniforms = {
  road: { get value() { return R40K.value * parts.road; } },
  walk: { get value() { return R40K.value * parts.walk; } },
};

const ROAD_ANCHOR = '        outgoingLight *= mix(vec3(1.0), vec3(1.0, 0.985, 0.96), fill * midtones);';
const ROAD = `        if (hkR40 > 0.5) {
          float nearWeight = 1.0 - smoothstep(0.02, 0.25, pixelWidth);
          r36Patch = mix(r36Patch, 1.0, 0.18 * nearWeight);
          r36Patch += 0.025 * nearWeight * midtones;
        }`;

const WALK_ANCHOR = '        gain = min(gain, slabTone * jointGain);';
const WALK = `        if (hkR40 > 0.5) {
          const vec2 seamHalfWidth = vec2(0.055, 0.13);
          vec2 seamCoverage = clamp((seamHalfWidth + aa - dist) / (2.0 * aa),
                                    vec2(0.0), min(vec2(1.0), seamHalfWidth / aa));
          // R38's unresolved weight blends each band to its mean over a 1.8 m slab.
          seamCoverage = mix(seamCoverage, 2.0 * seamHalfWidth / 1.8, unresolved);
          gain = min(gain, slabTone * (1.0 - 0.52 * seamCoverage.x - 0.20 * seamCoverage.y));
        }`;

export function build40(fragment, part) {
  const r39Index = fragment.indexOf('#define R39_CH');
  if (r39Index < 0 || fragment.includes('#define R40_CH')) return null;
  if (part !== 'road' && part !== 'walk') return null;
  const road = part === 'road';
  const anchor = road ? ROAD_ANCHOR : WALK_ANCHOR;
  const index = fragment.indexOf(anchor);
  if (index <= r39Index || index !== fragment.lastIndexOf(anchor)) return null;
  const end = index + anchor.length;
  return '#define R40_CH\nuniform float hkR40;\n'
    + fragment.slice(0, end) + '\n' + (road ? ROAD : WALK) + fragment.slice(end);
}

const CHAINED = new WeakSet();
export const R40_STATS = { chained: {}, compiled: {}, skipped: [] };

function chain40(material, key, part) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    const next = build40(shader.fragmentShader, part);
    if (next === null) {
      R40_STATS.skipped.push(key);
      return;
    }
    shader.fragmentShader = next;
    shader.uniforms.hkR40 = uniforms[part];
    R40_STATS.compiled[key] = (R40_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return prevKey.call(this) + '|r40-' + part; };
  CHAINED.add(material);
  material.needsUpdate = true;
  R40_STATS.chained[key] = (R40_STATS.chained[key] || 0) + 1;
}

export function installR40({ scene = null } = {}) {
  if (!R40_ON) return null;
  const hooked = [];
  function hook(material, key, part) {
    if (!material || CHAINED.has(material)) return;
    if (!(material.customProgramCacheKey?.() || '').includes('|r39-' + part)) return;
    chain40(material, key, part);
    hooked.push(key);
  }
  function refresh() {
    for (const { m, key, kind } of R27_MATS) {
      if (kind === 'road') hook(m, key, 'road');
      if (WALK_RE.test(kind) || WALK_RE.test(key)) hook(m, key, 'walk');
    }
    scene?.traverse(mesh => {
      if (!mesh.isMesh || !WALK_RE.test(mesh.name)) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) hook(material, mesh.name, 'walk');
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
      installed: 1, on: R40U.value, eff: R40K.value, parts: { ...parts },
      hooked: [...hooked], chained: { ...R40_STATS.chained }, compiled: { ...R40_STATS.compiled }, skipped: [...R40_STATS.skipped],
    }),
  };
}
