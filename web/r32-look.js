// R32 (combat_overhaul/outdoor_aaa/brief_r32.md) builds on R31.
import { R31_ON, R31K } from './r31-gate.js';
import { G31, LW31 } from './r31-look.js';
import { R27_MATS } from './r27-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R32_ON = R31_ON && query.get('r32') !== '0';
export const R32U = { value: R32_ON ? 1 : 0 };
export const R32K = { get value() { return R32U.value * R31K.value; } };
export const R32_PARTS = ['road', 'near', 'pale'];
export const R32P = Object.fromEntries(R32_PARTS.map(name => [name, { value: 1 }]));
export const R32KP = Object.fromEntries(R32_PARTS.map(name => [name, {
  get value() { return R32K.value * R32P[name].value; },
}]));
export const R32DBG = { value: 0 };
export const R32_POST_UNIFORMS = { hkR32: R32KP.pale, hkR32Road: R32KP.road, hkR32Dbg: R32DBG };
const DECL32 = 'uniform float hkR32;\n';

function replaceOnce(source, anchor, replacement) {
  const start = source.indexOf(anchor);
  if (start < 0 || source.indexOf(anchor, start + anchor.length) >= 0) return null;
  return source.slice(0, start) + replacement + source.slice(start + anchor.length);
}

// Estimated tuning for hf 2.2–2.6: raise the dark-side albedo gain from 0.42 to 0.70.
// A tighter bright cap and a smaller speck excess in the composite limit the bright tail.
const grain31 = `min(r31m, ${G31.capM.toFixed(2)})`;
const road31 = `vec3 r30c = mix(r30t * min(r30m, 1.16), r30t * (r31Lt / max(r30Lc, 1e-4)) * ${grain31}, hkR31);`;
export const ROAD32 = [
  road31,
  `float r32m = 1.0 + r30Gr * (r30Gr < 0.0 ? 0.70 : 0.18);
  ${road31.replace(grain31, `mix(${grain31}, min(r32m, 1.05), hkR32)`)}`,
];

export function build32(fragment) {
  if (!fragment.includes('#define R31_CH') || fragment.includes('#define R32_CH')) return null;
  const next = replaceOnce(fragment, ...ROAD32);
  return next === null ? null : '#define R32_CH\n' + DECL32 + next;
}

// Reduce the area of nearby flat scatter in object space and retain its R30 lighting.
const NEAR_SCALE = { litter: 0.45, cap: 0.52, stone: 0.67, veg: 0.45 };
const PROJECT = '#include <project_vertex>';
export function buildNear32(vertex, fragment, kind) {
  if (!Object.hasOwn(NEAR_SCALE, kind) || !fragment.includes('#define R30_CH') || vertex.includes('#define R32_NEAR')) return null;
  // The R20 pile shares a material with its fans, twigs and stones. The pile's instance Y scale is 0.50 × X.
  const pile = kind === 'veg' ? ' * step(length(instanceMatrix[1].xyz), 0.525 * length(instanceMatrix[0].xyz))' : '';
  const next = replaceOnce(vertex, PROJECT, `
#ifdef USE_INSTANCING
{
  vec3 r32Root = (modelMatrix * instanceMatrix[3]).xyz;
  float r32Near = 1.0 - smoothstep(5.0, 13.0, distance(cameraPosition, r32Root));
  transformed.xz *= mix(1.0, ${NEAR_SCALE[kind].toFixed(2)}, r32Near * hkR32${pile});
}
#endif
${PROJECT}`);
  return next === null ? null : '#define R32_NEAR\n' + DECL32 + next;
}

// The opaque terrain carries its lawn coverage above 1.0 in the half-float sceneColor alpha.
// The composite reads the tag from the visible pixel, including on slopes above eye level.
export function buildGround32(fragment) {
  if (!fragment.includes('float lawn =') || fragment.includes('#define R32_GROUND')) return null;
  const opaque = '#include <opaque_fragment>';
  const next = replaceOnce(fragment, opaque, opaque + '\n  gl_FragColor.a += lawn * step(1e-5, hkR32);');
  return next === null ? null : '#define R32_GROUND\n' + DECL32 + next;
}

export const PALE32 = `
  #ifdef R31_POST
  if (hkR31Dbg < 0.5 && (hkR32 > 0.0 || hkR32Dbg > 0.5)) {
    float r32Lawn = smoothstep(0.12, 0.85, base.a - 1.0);
    float r32Window = 0.0;
    float r32Weight = 0.0;
    if (r32Lawn > 0.0) {
      vec3 r32Color = clamp(gl_FragColor.rgb, 0.0, 1.0);
      vec3 r32Srgb = mix(12.92 * r32Color, 1.055 * pow(r32Color, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), r32Color));
      float r32Max = max(max(r32Srgb.r, r32Srgb.g), r32Srgb.b);
      float r32Sat = (r32Max - min(min(r32Srgb.r, r32Srgb.g), r32Srgb.b)) / max(r32Max, 1e-5);
      float r32L8 = 255.0 * dot(r32Srgb, ${LW31});
      r32Window = smoothstep(123.0, 144.0, r32L8) * (1.0 - smoothstep(0.50, 0.68, r32Sat))
        * smoothstep(-0.04, 0.01, r32Srgb.g - r32Srgb.b) * (1.0 - smoothstep(0.06, 0.16, r32Srgb.r - r32Srgb.g));
      r32Weight = r32Window * r32Lawn * hkR32;
      float r32L = dot(r32Color, ${LW31});
      float r32Shoulder = r32L - max(r32L - 0.215, 0.0) * 0.80;
      const vec3 r32Olive = vec3(0.79, 1.10, 0.60);
      vec3 r32Target = mix(r32Color * (r32Shoulder / max(r32L, 1e-5)), r32Olive * (r32Shoulder / dot(r32Olive, ${LW31})), 0.25);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, r32Target, r32Weight);
    }
    if (hkR32Dbg > 0.5) {
      float r32Debug = hkR32Dbg < 1.5 ? r32Weight : (hkR32Dbg < 2.5 ? r32Lawn : r32Window);
      gl_FragColor.rgb = vec3(r32Debug, 0.0, 1.0 - r32Debug) * 0.8;
    }
  }
  #endif
`;

export function buildPost32(fragment) {
  if (!fragment.includes('#ifdef R31_POST') || fragment.includes('#define R32_POST')) return null;
  const speck = replaceOnce(fragment, '1.0 + (r31r - 1.0) * 0.35', '1.0 + (r31r - 1.0) * mix(0.35, 0.26, hkR32Road)');
  if (speck === null) return null;
  const end = '    #include <colorspace_fragment>\n  }';
  const next = replaceOnce(speck, end, PALE32 + end);
  return next === null ? null : '#define R32_POST\n' + DECL32 + 'uniform float hkR32Road;\nuniform float hkR32Dbg;\n' + next;
}

const CHAINED = new WeakSet();
export const R32_STATS = { chained: {}, compiled: {}, skipped: [] };
function chain32(material, key, part, build) {
  if (!R32_ON || !material || CHAINED.has(material)) return false;
  CHAINED.add(material);
  const prev = material.onBeforeCompile;
  const ownKey = Object.prototype.hasOwnProperty.call(material, 'customProgramCacheKey') ? material.customProgramCacheKey : null;
  const prevSource = typeof prev === 'function' ? prev.toString() : '';
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    if (!build(shader)) {
      R32_STATS.skipped.push(key);
      return;
    }
    shader.uniforms.hkR32 = R32KP[part];
    R32_STATS.compiled[key] = (R32_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSource) + '|r32-' + part; };
  material.needsUpdate = true;
  R32_STATS.chained[key] = (R32_STATS.chained[key] || 0) + 1;
  return true;
}

function patchFragment(shader, build) {
  const next = build(shader.fragmentShader);
  if (next === null) return false;
  shader.fragmentShader = next;
  return true;
}

export function hookGround32(material) {
  return chain32(material, 'hk-ground', 'pale', shader => patchFragment(shader, buildGround32));
}

const DBG32 = { 0: 'off', 1: 'effective pale weight', 2: 'visible lawn coverage', 3: 'pale color window on lawn' };
export function installR32({ groundMat = null, postInfo = null } = {}) {
  if (!R32_ON) return null;
  const hooked = [];
  if (hookGround32(groundMat)) hooked.push('hk-ground');
  function refresh() {
    for (const { m, key, kind } of R27_MATS) {
      if (!m || CHAINED.has(m)) continue;
      const cacheKey = m.customProgramCacheKey?.() || '';
      if (kind === 'road' && cacheKey.includes('|r31-road')) {
        if (chain32(m, key, 'road', shader => patchFragment(shader, build32))) hooked.push(key);
      } else if (Object.hasOwn(NEAR_SCALE, kind) && cacheKey.includes('|r30-' + kind)) {
        if (chain32(m, key, 'near', shader => {
          const next = buildNear32(shader.vertexShader, shader.fragmentShader, kind);
          if (next === null) return false;
          shader.vertexShader = next;
          return true;
        })) hooked.push(key);
      }
    }
  }
  refresh();
  const start = performance.now();
  let last = start;
  const parts = () => Object.fromEntries(R32_PARTS.map(name => [name, R32P[name].value]));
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
      if (!R32_PARTS.includes(name)) return { err: 'unknown part ' + name, parts: R32_PARTS };
      R32P[name].value = +value ? 1 : 0;
      return parts();
    },
    dbg(mode = 0) {
      const value = +mode;
      R32DBG.value = Object.hasOwn(DBG32, value) ? value : 0;
      return { dbg: R32DBG.value, what: DBG32[R32DBG.value] };
    },
    info: () => ({
      installed: 1, on: R32U.value, eff: R32K.value, parts: parts(), dbg: R32DBG.value,
      hooked: [...hooked], chained: { ...R32_STATS.chained }, compiled: { ...R32_STATS.compiled },
      skipped: [...R32_STATS.skipped], post: postInfo ? postInfo() : null,
    }),
  };
}
