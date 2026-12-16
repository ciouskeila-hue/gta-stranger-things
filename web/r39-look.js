import { R38_ON, R38K } from './r38-look.js';
import { WALK_RE } from './r36-look.js';
import { R27_MATS } from './r27-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R39_ON = R38_ON && query.get('r39') !== '0';
export const R39U = { value: R39_ON ? 1 : 0 };
export const R39K = { get value() { return R39U.value * R38K.value; } };
const parts = { road: 1, walk: 1 };
const uniforms = {
  road: { get value() { return R39K.value * parts.road; } },
  walk: { get value() { return R39K.value * parts.walk; } },
};

const ROAD_ANCHOR = '      r36Patch -= fill * mix(0.20, 0.30, seed.w);';
const ROAD = `      if (hkR39 > 0.5) {
        // Follow the warped R38 boundary with a worn seal just inside the repair.
        float wear = smoothstep(0.24, 0.76, medium);
        float halfWidth = mix(0.18, 0.11, wear);
        float filterWidth = max(0.07, 0.5 * pixelWidth);
        float sealDist = abs(edgeDist + 0.10);
        float seal = clamp((halfWidth + filterWidth - sealDist) / (2.0 * filterWidth),
                           0.0, min(1.0, halfWidth / filterWidth));
        seal *= 1.0 - smoothstep(0.9, 3.5, pixelWidth);

        float midtones = 1.0 - smoothstep(0.06, 0.16, r36L);
        r36Patch += 0.085 * midtones * (1.0 - fill);
        r36Patch *= 1.0 - fill * mix(0.10, 0.06, wear);
        r36Patch *= 1.0 - seal * mix(0.25, 0.16, wear);
        outgoingLight *= mix(vec3(1.0), vec3(1.0, 0.985, 0.96), fill * midtones);
      }`;

const WALK_ANCHOR = '      gain = slabTone * (1.0 - 0.46 * coverage.x - 0.17 * max(coverage.y, rim));';
const WALK = `      if (hkR39 > 0.5) {
        // Every fourth slab boundary has a wider expansion joint and shoulder.
        const float period = 4.0 * 1.8;
        float jointDist = abs(mod(along + 0.5 * period, period) - 0.5 * period);
        vec2 halfWidth = vec2(0.115, 0.21);
        vec2 filterWidth = aa + vec2(0.02, 0.06);
        vec2 jointCoverage = clamp((halfWidth + filterWidth - jointDist) / (2.0 * filterWidth),
                                   vec2(0.0), min(vec2(1.0), halfWidth / filterWidth));
        jointCoverage = mix(jointCoverage, 2.0 * halfWidth / period,
                            smoothstep(0.5 * period, period, pixel));
        float jointGain = 1.0 - dot(jointCoverage, vec2(0.56, 0.20));
        gain = min(gain, slabTone * jointGain);
      }`;

export function build39(fragment, part) {
  if (!fragment.includes('#define R38_CH') || fragment.includes('#define R39_CH')) return null;
  if (part !== 'road' && part !== 'walk') return null;
  const road = part === 'road';
  const anchor = road ? ROAD_ANCHOR : WALK_ANCHOR;
  const index = fragment.indexOf(anchor);
  if (index < 0 || index !== fragment.lastIndexOf(anchor)) return null;
  const end = index + anchor.length;
  return '#define R39_CH\nuniform float hkR39;\n'
    + fragment.slice(0, end) + '\n' + (road ? ROAD : WALK) + fragment.slice(end);
}

const CHAINED = new WeakSet();
export const R39_STATS = { chained: {}, compiled: {}, skipped: [] };

function chain39(material, key, part) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    const next = build39(shader.fragmentShader, part);
    if (next === null) {
      R39_STATS.skipped.push(key);
      return;
    }
    shader.fragmentShader = next;
    shader.uniforms.hkR39 = uniforms[part];
    R39_STATS.compiled[key] = (R39_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return prevKey.call(this) + '|r39-' + part; };
  CHAINED.add(material);
  material.needsUpdate = true;
  R39_STATS.chained[key] = (R39_STATS.chained[key] || 0) + 1;
}

export function installR39({ scene = null } = {}) {
  if (!R39_ON) return null;
  const hooked = [];
  function hook(material, key, part) {
    if (!material || CHAINED.has(material)) return;
    if (!(material.customProgramCacheKey?.() || '').includes('|r38-' + part)) return;
    chain39(material, key, part);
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
      installed: 1, on: R39U.value, eff: R39K.value, parts: { ...parts },
      hooked: [...hooked], chained: { ...R39_STATS.chained }, compiled: { ...R39_STATS.compiled }, skipped: [...R39_STATS.skipped],
    }),
  };
}
