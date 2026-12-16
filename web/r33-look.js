// R33 (combat_overhaul/outdoor_aaa/brief_r33.md) builds on R31.
import { R31_ON, R31K } from './r31-gate.js';
import { G31, LW31 } from './r31-look.js';
import { R27_MATS } from './r27-look.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const R33_ON = R31_ON && query.get('r33') !== '0';
export const R33U = { value: R33_ON ? 1 : 0 };
export const R33K = { get value() { return R33U.value * R31K.value; } };
export const R33_PARTS = ['road', 'near', 'pale'];
export const R33P = Object.fromEntries(R33_PARTS.map(name => [name, { value: 1 }]));
export const R33KP = Object.fromEntries(R33_PARTS.map(name => [name, {
  get value() { return R33K.value * R33P[name].value; },
}]));
export const R33DBG = { value: 0 };
export const R33_POST_UNIFORMS = { hkR33: R33KP.pale, hkR33Road: R33KP.road, hkR33Dbg: R33DBG };
const DECL33 = 'uniform float hkR33;\n';

function replaceOnce(source, anchor, replacement) {
  const start = source.indexOf(anchor);
  if (start < 0 || source.indexOf(anchor, start + anchor.length) >= 0) return null;
  return source.slice(0, start) + replacement + source.slice(start + anchor.length);
}

// Estimated tuning for hf 2.2–2.6: raise the dark-side albedo gain from 0.42 to 1.60.
// A tighter bright cap and a smaller speck excess in the composite limit the bright tail.
const grain31 = `min(r31m, ${G31.capM.toFixed(2)})`;
const road31 = `vec3 r30c = mix(r30t * min(r30m, 1.16), r30t * (r31Lt / max(r30Lc, 1e-4)) * ${grain31}, hkR31);`;
export const ROAD33 = [
  road31,
  `float r33m = 1.0 + r30Gr * (r30Gr < 0.0 ? 1.60 : 0.27);
  ${road31.replace(grain31, `mix(${grain31}, min(r33m, 1.06), hkR33)`)}`,
];

export function build33(fragment) {
  if (!fragment.includes('#define R31_CH') || fragment.includes('#define R33_CH')) return null;
  const next = replaceOnce(fragment, ...ROAD33);
  return next === null ? null : '#define R33_CH\n' + DECL33 + next;
}

// Reduce the area of nearby flat scatter in object space and retain its R30 lighting.
const NEAR_SCALE = { litter: 0.45, cap: 0.52, stone: 0.67, veg: 0.45 };
const PROJECT = '#include <project_vertex>';
export function buildNear33(vertex, fragment, kind) {
  if (!Object.hasOwn(NEAR_SCALE, kind) || !fragment.includes('#define R30_CH') || vertex.includes('#define R33_NEAR')) return null;
  // The R20 pile shares a material with its fans, twigs and stones. The pile's instance Y scale is 0.50 × X.
  const pile = kind === 'veg' ? ' * step(length(instanceMatrix[1].xyz), 0.525 * length(instanceMatrix[0].xyz))' : '';
  const next = replaceOnce(vertex, PROJECT, `
#ifdef USE_INSTANCING
{
  vec3 r33Root = (modelMatrix * instanceMatrix[3]).xyz;
  float r33Near = 1.0 - smoothstep(5.0, 13.0, distance(cameraPosition, r33Root));
  transformed.xz *= mix(1.0, ${NEAR_SCALE[kind].toFixed(2)}, r33Near * hkR33${pile});
}
#endif
${PROJECT}`);
  return next === null ? null : '#define R33_NEAR\n' + DECL33 + next;
}

// The opaque terrain carries its lawn coverage above 1.0 in the half-float sceneColor alpha.
// The composite reads the tag from the visible pixel, including on slopes above eye level.
export function buildGround33(fragment) {
  if (!fragment.includes('float lawn =') || fragment.includes('#define R33_GROUND')) return null;
  const opaque = '#include <opaque_fragment>';
  const next = replaceOnce(fragment, opaque, opaque + '\n  gl_FragColor.a += lawn * step(1e-5, hkR33);');
  return next === null ? null : '#define R33_GROUND\n' + DECL33 + next;
}

export const PALE33 = `
  #ifdef R31_POST
  if (hkR31Dbg < 0.5 && (hkR33 > 0.0 || hkR33Dbg > 0.5)) {
    float r33Lawn = smoothstep(0.12, 0.85, base.a - 1.0);
    float r33Window = 0.0;
    float r33Weight = 0.0;
    if (r33Lawn > 0.0) {
      vec3 r33Color = clamp(gl_FragColor.rgb, 0.0, 1.0);
      vec3 r33Srgb = mix(12.92 * r33Color, 1.055 * pow(r33Color, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), r33Color));
      float r33Max = max(max(r33Srgb.r, r33Srgb.g), r33Srgb.b);
      float r33Sat = (r33Max - min(min(r33Srgb.r, r33Srgb.g), r33Srgb.b)) / max(r33Max, 1e-5);
      float r33L8 = 255.0 * dot(r33Srgb, ${LW31});
      r33Window = smoothstep(123.0, 144.0, r33L8) * (1.0 - smoothstep(0.50, 0.68, r33Sat))
        * smoothstep(-0.04, 0.01, r33Srgb.g - r33Srgb.b) * (1.0 - smoothstep(0.06, 0.16, r33Srgb.r - r33Srgb.g));
      r33Weight = r33Window * r33Lawn * hkR33;
      float r33L = dot(r33Color, ${LW31});
      float r33Shoulder = r33L - max(r33L - 0.215, 0.0) * 0.80;
      const vec3 r33Olive = vec3(0.79, 1.10, 0.60);
      vec3 r33Target = mix(r33Color * (r33Shoulder / max(r33L, 1e-5)), r33Olive * (r33Shoulder / dot(r33Olive, ${LW31})), 0.25);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, r33Target, r33Weight);
    }
    if (hkR33Dbg > 0.5) {
      float r33Debug = hkR33Dbg < 1.5 ? r33Weight : (hkR33Dbg < 2.5 ? r33Lawn : r33Window);
      gl_FragColor.rgb = vec3(r33Debug, 0.0, 1.0 - r33Debug) * 0.8;
    }
  }
  #endif
`;

export function buildPost33(fragment) {
  if (!fragment.includes('#ifdef R31_POST') || fragment.includes('#define R33_POST')) return null;
  const speck = replaceOnce(fragment, '1.0 + (r31r - 1.0) * 0.35', '1.0 + (r31r - 1.0) * mix(0.35, 0.26, hkR33Road)');
  if (speck === null) return null;
  const end = '    #include <colorspace_fragment>\n  }';
  const next = replaceOnce(speck, end, PALE33 + end);
  return next === null ? null : '#define R33_POST\n' + DECL33 + 'uniform float hkR33Road;\nuniform float hkR33Dbg;\n' + next;
}

const CHAINED = new WeakSet();
export const R33_STATS = { chained: {}, compiled: {}, skipped: [] };
function chain33(material, key, part, build) {
  if (!R33_ON || !material || CHAINED.has(material)) return false;
  CHAINED.add(material);
  const prev = material.onBeforeCompile;
  const ownKey = Object.prototype.hasOwnProperty.call(material, 'customProgramCacheKey') ? material.customProgramCacheKey : null;
  const prevSource = typeof prev === 'function' ? prev.toString() : '';
  material.onBeforeCompile = function (shader, renderer) {
    if (typeof prev === 'function') prev.call(this, shader, renderer);
    if (!build(shader)) {
      R33_STATS.skipped.push(key);
      return;
    }
    shader.uniforms.hkR33 = R33KP[part];
    R33_STATS.compiled[key] = (R33_STATS.compiled[key] || 0) + 1;
  };
  material.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSource) + '|r33-' + part; };
  material.needsUpdate = true;
  R33_STATS.chained[key] = (R33_STATS.chained[key] || 0) + 1;
  return true;
}

function patchFragment(shader, build) {
  const next = build(shader.fragmentShader);
  if (next === null) return false;
  shader.fragmentShader = next;
  return true;
}

export function hookGround33(material) {
  return chain33(material, 'hk-ground', 'pale', shader => patchFragment(shader, buildGround33));
}

const DBG33 = { 0: 'off', 1: 'effective pale weight', 2: 'visible lawn coverage', 3: 'pale color window on lawn' };
export function installR33({ groundMat = null, postInfo = null } = {}) {
  if (!R33_ON) return null;
  const hooked = [];
  if (hookGround33(groundMat)) hooked.push('hk-ground');
  function refresh() {
    for (const { m, key, kind } of R27_MATS) {
      if (!m || CHAINED.has(m)) continue;
      const cacheKey = m.customProgramCacheKey?.() || '';
      if (kind === 'road' && cacheKey.includes('|r31-road')) {
        if (chain33(m, key, 'road', shader => patchFragment(shader, build33))) hooked.push(key);
      } else if (Object.hasOwn(NEAR_SCALE, kind) && cacheKey.includes('|r30-' + kind)) {
        if (chain33(m, key, 'near', shader => {
          const next = buildNear33(shader.vertexShader, shader.fragmentShader, kind);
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
  const parts = () => Object.fromEntries(R33_PARTS.map(name => [name, R33P[name].value]));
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
      if (!R33_PARTS.includes(name)) return { err: 'unknown part ' + name, parts: R33_PARTS };
      R33P[name].value = +value ? 1 : 0;
      return parts();
    },
    dbg(mode = 0) {
      const value = +mode;
      R33DBG.value = Object.hasOwn(DBG33, value) ? value : 0;
      return { dbg: R33DBG.value, what: DBG33[R33DBG.value] };
    },
    info: () => ({
      installed: 1, on: R33U.value, eff: R33K.value, parts: parts(), dbg: R33DBG.value,
      hooked: [...hooked], chained: { ...R33_STATS.chained }, compiled: { ...R33_STATS.compiled },
      skipped: [...R33_STATS.skipped], post: postInfo ? postInfo() : null,
    }),
  };
}
