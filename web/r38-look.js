import { R37_ON, R37K } from './r37-look.js';
import { WALK_RE } from './r36-look.js';
import { R27_MATS } from './r27-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R38_ON = R37_ON && query.get('r38') !== '0';
export const R38U = { value: R38_ON ? 1 : 0 };
export const R38K = { get value() { return R38U.value * R37K.value; } };
const parts = { road: 1, walk: 1 };
const uniforms = {
  road: { get value() { return R38K.value * parts.road; } },
  walk: { get value() { return R38K.value * parts.walk; } },
};

// Insert inside R37's road block, after its mottling and crack adjustment.
const ROAD_ANCHOR = '  }\n  float r36Gain =';
const ROAD = `    if (hkR38 > 0.5) {
      const vec2 cellSize = vec2(13.0, 8.0);
      vec2 grid = (strip + vec2(4.6, 2.3)) / cellSize;
      grid.x += 0.5 * mod(floor(grid.y), 2.0);
      vec2 cell = floor(grid);
      vec4 seed = fract(sin(dot(cell, vec2(127.1, 311.7)) + vec4(0.83, 2.19, 4.77, 6.31)) * 43758.5453);

      // Stagger broad resurfaced sections and longer, narrower repair bands.
      vec2 blockSize = mix(vec2(2.45, 1.45), vec2(3.90, 2.35), seed.xy);
      vec2 bandSize = mix(vec2(4.30, 0.65), vec2(5.40, 1.10), seed.xy);
      float band = step(0.64, fract(dot(seed.xy, vec2(9.73, 4.87))));
      vec2 halfSize = mix(blockSize, bandSize, band);
      vec2 center = (2.0 * seed.zw - 1.0) * (0.5 * cellSize - halfSize - 1.0);
      vec2 local = (fract(grid) - 0.5) * cellSize - center;
      float radius = mix(0.28, 0.55, seed.z);
      vec2 corner = abs(local) - halfSize + radius;
      float edgeDist = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius;
      edgeDist += 0.60 * (medium - 0.5) + 0.18 * (fine - 0.5);

      vec2 footprint = fwidth(strip);
      float pixelWidth = max(footprint.x, footprint.y);
      float feather = min(0.54, 0.13 + 0.5 * pixelWidth);
      float fill = 1.0 - smoothstep(-feather, feather, edgeDist);
      fill *= 1.0 - smoothstep(0.9, 3.5, pixelWidth);
      r36Patch -= fill * mix(0.20, 0.30, seed.w);
    }`;

// Use R37's slab coordinates and change the gain immediately before it is applied.
const WALK_ANCHOR = '    outgoingLight *= mix(1.0, gain, smoothstep(0.01, 0.10, width));';
const WALK = `    if (hkR38 > 0.5) {
      // Box-filter the dark core and soft bevel across the pixel footprint.
      vec2 halfWidths = vec2(0.034, 0.080);
      vec2 filterWidths = vec2(aa, aa + 0.038);
      vec2 coverage = clamp((halfWidths + filterWidths - dist) / (2.0 * filterWidths),
                            vec2(0.0), min(vec2(1.0), halfWidths / filterWidths));
      float unresolved = smoothstep(0.75, 1.8, pixel);
      coverage = mix(coverage, 2.0 * halfWidths / 1.8, unresolved);
      float slabTone = mix(0.84, 1.0, mix(shade, 0.5, unresolved));
      gain = slabTone * (1.0 - 0.46 * coverage.x - 0.17 * max(coverage.y, rim));
    }`;

export function build38(fragment, part) {
  if (!fragment.includes('#define R37_CH') || fragment.includes('#define R38_CH')) return null;
  if (part !== 'road' && part !== 'walk') return null;
  const road = part === 'road';
  const anchor = road ? ROAD_ANCHOR : WALK_ANCHOR;
  const index = fragment.indexOf(anchor);
  if (index < 0 || index !== fragment.lastIndexOf(anchor)) return null;
  return '#define R38_CH\nuniform float hkR38;\n'
    + fragment.slice(0, index) + (road ? ROAD : WALK) + '\n' + fragment.slice(index);
}

const CHAINED = new WeakSet();
export const R38_STATS = { chained: {}, compiled: {}, skipped: [] };

function chain38(material, key, part) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    const next = build38(shader.fragmentShader, part);
    if (next === null) {
      R38_STATS.skipped.push(key);
      return;
    }
    shader.fragmentShader = next;
    shader.uniforms.hkR38 = uniforms[part];
    R38_STATS.compiled[key] = (R38_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return prevKey.call(this) + '|r38-' + part; };
  CHAINED.add(material);
  material.needsUpdate = true;
  R38_STATS.chained[key] = (R38_STATS.chained[key] || 0) + 1;
}

export function installR38({ scene = null } = {}) {
  if (!R38_ON) return null;
  const hooked = [];
  function hook(material, key, part) {
    if (!material || CHAINED.has(material)) return;
    if (!(material.customProgramCacheKey?.() || '').includes('|r37-' + part)) return;
    chain38(material, key, part);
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
      installed: 1, on: R38U.value, eff: R38K.value, parts: { ...parts },
      hooked: [...hooked], chained: { ...R38_STATS.chained }, compiled: { ...R38_STATS.compiled }, skipped: [...R38_STATS.skipped],
    }),
  };
}
