import { R36_ON, R36K, WALK_RE } from './r36-look.js';
import { R27_MATS } from './r27-look.js';
import { SURF_LINE } from './r28-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R37_ON = R36_ON && query.get('r37') !== '0';
export const R37U = { value: R37_ON ? 1 : 0 };
export const R37K = { get value() { return R37U.value * R36K.value; } };
const parts = { road: 1, walk: 1 };
const uniforms = {
  road: { get value() { return R37K.value * parts.road; } },
  walk: { get value() { return R37K.value * parts.walk; } },
};

// Change only the patch factor feeding R36's midtone lift and highlight rolloff.
const ROAD_ANCHOR = '  float r36Gain =';
const ROAD = `  if (hkR37 > 0.5) {
    vec2 warp = vec2(r30N(r36p * 0.11 + vec2(5.2, 1.9)),
                     r30N(r36p.yx * 0.08 + vec2(8.1, 4.6))) - 0.5;
    vec2 q = r36p + 3.8 * warp;
    float activity = smoothstep(0.30, 0.73, r30N(r36p * 0.047 + vec2(3.7, 6.1)));
    float coarse = r30N(q * 0.095 + vec2(1.4, 8.2));
    float medium = r30N(q.yx * 0.37 + vec2(7.6, 2.5));
    float fine = r30N(q * 1.21 + vec2(2.3, 5.9));
    float mottling = dot(vec3(coarse, medium, fine) - 0.5, vec3(0.52, 0.33, 0.15));
    r36Patch = 1.01 + mix(0.02, 0.42, activity) * mottling;

    vec2 strip = vec2(dot(q, vec2(0.89, 0.46)), dot(q, vec2(-0.46, 0.89)));
    float trace = r30N(strip * vec2(0.18, 1.28) + vec2(6.2, 1.7)) - 0.48;
    float aa = max(fwidth(trace), 0.001);
    float crack = (1.0 - smoothstep(0.005, 0.018 + aa, abs(trace))) * min(1.0, 0.025 / aa);
    float repair = 1.0 - smoothstep(0.018, 0.085, abs(trace));
    float coverage = activity * smoothstep(0.52, 0.76, medium);
    r36Patch *= 1.0 - coverage * (0.11 * repair + 0.24 * crack);
  }`;

const WALK_VARYING = 'varying vec4 vR37Walk;\n';
const PROJECT = '#include <project_vertex>';
// Recover world XZ after projection setup, including any instance transform.
const WALK_VERTEX = `${PROJECT}
  vR37Walk = vec4((mvPosition.xyz * mat3(viewMatrix) + cameraPosition).xz, uv);`;
const WALK_ANCHOR = SURF_LINE('vec3(0.0, 0.0, 1.0)');
const WALK = `if (hkR37 > 0.5) {
  vec2 dx = dFdx(vR37Walk.xy), dy = dFdy(vR37Walk.xy);
  vec2 uvDx = dFdx(vR37Walk.zw), uvDy = dFdy(vR37Walk.zw);
  float det = uvDx.x * uvDy.y - uvDx.y * uvDy.x;
  // A unit UV step spans more metres along the strip than across its width.
  vec2 uSpan = dx * uvDy.y - dy * uvDx.y;
  vec2 vSpan = dy * uvDx.x - dx * uvDy.x;
  if (abs(det) > 1e-12) {
    uSpan /= det;
    vSpan /= det;
    bool alongU = dot(uSpan, uSpan) > dot(vSpan, vSpan);
    float along = alongU ? vR37Walk.z * length(uSpan) : vR37Walk.w * length(vSpan);
    float pixel = alongU ? (abs(uvDx.x) + abs(uvDy.x)) * length(uSpan)
                         : (abs(uvDx.y) + abs(uvDy.y)) * length(vSpan);
    float across = alongU ? vR37Walk.w : vR37Walk.z;
    float width = length(alongU ? vSpan : uSpan);
    float side = min(abs(across), abs(1.0 - across)) * width;
    float slab = floor(along / 1.8);
    float dist = abs(fract(along / 1.8 + 0.5) - 0.5) * 1.8;
    float aa = max(0.5 * pixel, 0.001);
    float joint = (1.0 - smoothstep(0.010 - aa, 0.010 + aa, dist)) * min(1.0, 0.010 / aa);
    float bevel = (1.0 - smoothstep(0.012, 0.042 + aa, dist)) * min(1.0, 0.042 / aa);
    float rim = 1.0 - smoothstep(0.0, 0.035, side);
    vec2 origin = floor(vR37Walk.xy - vR37Walk.z * uSpan - vR37Walk.w * vSpan + 0.5);
    float shade = fract(sin(dot(origin, vec2(0.73, 2.17)) + slab * 12.9898) * 43758.5453);
    float gain = mix(0.96, 1.04, shade) * (1.0 - 0.32 * joint - 0.10 * max(bevel, rim));
    outgoingLight *= mix(1.0, gain, smoothstep(0.01, 0.10, width));
  }
}`;

export function build37(fragment, part) {
  if (!fragment.includes('#define R36_CH') || fragment.includes('#define R37_CH')) return null;
  if (part !== 'road' && part !== 'walk') return null;
  const road = part === 'road';
  const anchor = road ? ROAD_ANCHOR : WALK_ANCHOR;
  const index = fragment.indexOf(anchor);
  if (index < 0 || index !== fragment.lastIndexOf(anchor)) return null;
  return '#define R37_CH\nuniform float hkR37;\n' + (road ? '' : WALK_VARYING)
    + fragment.slice(0, index) + (road ? ROAD : WALK) + '\n' + fragment.slice(index);
}

const CHAINED = new WeakSet();
export const R37_STATS = { chained: {}, compiled: {}, skipped: [] };

function chain37(material, key, part) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    const next = build37(shader.fragmentShader, part);
    if (next === null || (part === 'walk' && !shader.vertexShader.includes(PROJECT))) {
      R37_STATS.skipped.push(key);
      return;
    }
    if (part === 'walk') shader.vertexShader = WALK_VARYING + shader.vertexShader.replace(PROJECT, WALK_VERTEX);
    shader.fragmentShader = next;
    shader.uniforms.hkR37 = uniforms[part];
    R37_STATS.compiled[key] = (R37_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return prevKey.call(this) + '|r37-' + part; };
  CHAINED.add(material);
  material.needsUpdate = true;
  R37_STATS.chained[key] = (R37_STATS.chained[key] || 0) + 1;
}

export function installR37({ scene = null } = {}) {
  if (!R37_ON) return null;
  const hooked = [];
  function hook(material, key, part) {
    if (!material || CHAINED.has(material)) return;
    if (!(material.customProgramCacheKey?.() || '').includes('|r36-' + part)) return;
    chain37(material, key, part);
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
      installed: 1, on: R37U.value, eff: R37K.value, parts: { ...parts },
      hooked: [...hooked], chained: { ...R37_STATS.chained }, compiled: { ...R37_STATS.compiled }, skipped: [...R37_STATS.skipped],
    }),
  };
}
