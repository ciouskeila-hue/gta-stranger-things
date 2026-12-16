import { R35_ON, R35K } from './r35-look.js';
import { R27_MATS } from './r27-look.js';
import { SURF_LINE } from './r28-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R36_ON = R35_ON && query.get('r36') !== '0';
export const R36U = { value: R36_ON ? 1 : 0 };
export const R36K = { get value() { return R36U.value * R35K.value; } };
const parts = { road: 1, walk: 1 };
const uniforms = {
  road: { get value() { return R36K.value * parts.road; } },
  walk: { get value() { return R36K.value * parts.walk; } },
};

export const WALK_RE = /^hk:(?:walk|concrete)/;
const luma = 'vec3(0.2126, 0.7152, 0.0722)';
// Apply the midtone offset to the lit grain. A common offset across neighbours
// retains the fine relief, while the two noise fields vary over 6.25 and 3.2 m.
const ROAD = `if (hkR36 > 0.5) {
  float r36L = dot(outgoingLight, ${luma});
  vec2 r36p = vR30Wp.xz;
  float r36n = 0.72 * r30N(r36p * 0.16 + vec2(2.7, 9.1))
             + 0.28 * r30N(r36p.yx * 0.31 + vec2(8.3, 4.6));
  float r36Patch = mix(0.92, 1.10, smoothstep(0.22, 0.78, r36n));
  float r36Lift = 0.010 * smoothstep(0.0, 0.035, r36L);
  float r36Gain = (1.0 + r36Lift / max(r36L, 1e-5)) * r36Patch;
  outgoingLight *= mix(r36Gain, 1.0, smoothstep(0.14, 0.32, r36L));
}`;
// Work on lit concrete so joints, the kerb face and its foot retain their shading.
const WALK = `if (hkR36 > 0.5) {
  float r36L = dot(outgoingLight, ${luma});
  float r36Gain = mix(0.77, 0.65, smoothstep(0.06, 0.27, r36L));
  outgoingLight = mix(outgoingLight, vec3(r36L), 0.12) * r36Gain;
}`;

// Insert before the R28 ID output so its flat surface colours still win.
function insertBeforeMask(fragment, parent, mask, block) {
  if (!fragment.includes(parent) || fragment.includes('#define R36_CH')) return null;
  const index = fragment.indexOf(mask);
  if (index < 0 || index !== fragment.lastIndexOf(mask)) return null;
  return '#define R36_CH\nuniform float hkR36;\n'
    + fragment.slice(0, index) + block + '\n' + fragment.slice(index);
}
export function build36(fragment, part) {
  if (part === 'road') return insertBeforeMask(fragment, '#define R35_CH', SURF_LINE('vec3(1.0, 0.0, 0.0)'), ROAD);
  if (part === 'walk') return insertBeforeMask(fragment, '#define R28_SF', SURF_LINE('vec3(0.0, 0.0, 1.0)'), WALK);
  return null;
}

const CHAINED = new WeakSet();
export const R36_STATS = { chained: {}, compiled: {}, skipped: [] };

function chain36(material, key, part) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    const next = build36(shader.fragmentShader, part);
    if (next === null) {
      R36_STATS.skipped.push(key);
      return;
    }
    shader.fragmentShader = next;
    shader.uniforms.hkR36 = uniforms[part];
    R36_STATS.compiled[key] = (R36_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return prevKey.call(this) + '|r36-' + part; };
  CHAINED.add(material);
  material.needsUpdate = true;
  R36_STATS.chained[key] = (R36_STATS.chained[key] || 0) + 1;
}

export function installR36({ scene = null } = {}) {
  if (!R36_ON) return null;
  const hooked = [];
  function hook(material, key, part) {
    if (!material || CHAINED.has(material)) return;
    const marker = part === 'road' ? '|r35-road' : '|r28s';
    if (!(material.customProgramCacheKey?.() || '').includes(marker)) return;
    chain36(material, key, part);
    hooked.push(key);
  }
  function refresh() {
    for (const { m, key, kind } of R27_MATS) {
      if (kind === 'road') hook(m, key, 'road');
      if (WALK_RE.test(kind) || WALK_RE.test(key)) hook(m, key, 'walk');
    }
    // R28 also tags walk surfaces by mesh name during its scene scan.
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
      installed: 1, on: R36U.value, eff: R36K.value, parts: { ...parts },
      hooked: [...hooked], chained: { ...R36_STATS.chained }, compiled: { ...R36_STATS.compiled }, skipped: [...R36_STATS.skipped],
    }),
  };
}
