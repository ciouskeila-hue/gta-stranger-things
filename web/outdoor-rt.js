// outdoor-rt.js - R4 outdoor "fake ray tracing" for the Hawkins overworld.
//
// No real ray tracing and no post pass. Cheap approximations, all switchable at
// runtime so the same camera can be shot with them on and off:
//   1. environment: a tiny CPU-baked sky / treeline / ground cube (64 or 128 px)
//      through PMREM, fed per material only (car paint, chrome, glass). The ground,
//      lawn, forest floor, walls and characters do NOT get it.
//   2. wet asphalt / concrete: fresnel reflection of an analytic sky + treeline,
//      damp darkening, puddle patches with low roughness so the real (already
//      shadowed) sun specular makes the glint. A damp road with puddles, not a mirror.
//   3. pond / quarry / pool water: ripple normals, near-mirror roughness, fresnel sky.
//   4. contact AO / bounce: wall-foot + eave darkening in the wall shader
//      (hawkins-world surfaceDetail), a soft occlusion ring on the ground around
//      every building (one merged mesh, one draw call), greener ground bounce and
//      bluer sky fill in shade, and at the high tier an unshadowed bounce light from
//      below / the anti-sun side.
//
//   5. R7 car paint clearcoat: fresnel sky / treeline / ground reflection + roughness clamp
//      (rtCar), so car bodies carry a visible sky-to-treeline gradient with rt on.
//   6. R7 glass (house windows MAT.glass + vehicle glass): fresnel sky reflection with a
//      soft per-pane variation (rtGlass); bright lamp lenses are masked out.
//   7. R7 shade sky-fill: where a surface faces the sun but the sun is shadowed (or faces
//      away), indirect diffuse is pushed blue and lifted slightly (rtShade, day only).
//      Shadow amount = (directDiffuse - other dir lights) / unshadowed sun term, so no
//      extra shadow-map taps. Ground: lawn / paving only (never the forest floor).
//
//   R7b: Tripo vehicle GLBs carry ONE atlas material (tripo_material_*, metalness/roughness 1.0
//   x map). R7 classed it 'chrome' (metalness >= 0.5) so no car got the clearcoat; atlas
//   materials are now car paint, weighted per texel (rough / dark texels = tyres, trim) .
//   R7b: shade sky-fill only on large outdoor surfaces (ground, roads / pavement via wet,
//   procedural house walls + roofs, GLB facades with hkSpan). Props, NPCs, far woods, lamps
//   etc. are left alone. Every R7 hook (car / glass / shade) and every live 0 <-> on swap is
//   applied lazily by update(): a few materials per frame, one at a time while new programs
//   are compiling, so the main thread never stalls on a whole-scene recompile (software GL /
//   phones). While a material waits its turn the uniforms already make it look right.
//
// R10 (rt0 / rt1 proof): ?rteager=1 = fixed rt program set, tiers are uniforms only. Every hook (wet, water, car,
//   glass, shade; the masked ground only with ?rtground=1) is at its full level before the boot shader warm, the
//   sky env is baked at construction and bound with the materials, and set(0|1|2) never touches a program again:
//   rt0 = every rt uniform 0 + env intensity 0 (= the stock look), so the same frame can be shot rt1 / rt0 / rt1
//   with pending 0. Late materials (streamed vehicles) still queue for the pump (one variant per frame with
//   ?rtforce=1). Default (no ?rteager) is unchanged: lazy hooks, pumped after activate().
//   Shade sky-fill is now a hue shift (luminance held to +4%): blue in shadow, not a white lift.
// ?rt=0 off · ?rt=1 mid · ?rt=2 high. No ?rt: 1, or 0 on touch / deviceMemory <= 4.
// window.hkRT.set(0|1|2) switches live (first env bake / bounce light recompile once).
// Off really is off: every shader term multiplies a uniform that is 0, env intensity
// is 0 (env never baked when the page starts at 0), the foot-AO mesh is hidden
// (no draw call) and the bounce light is hidden (not counted as a light).
import * as THREE from './vendor/three.module.min.js';

export const RT_UNIFORMS = {
  rtWet: { value: 0 }, rtWater: { value: 0 }, rtWallAO: { value: 0 }, rtEaveAO: { value: 0 }, rtFootAO: { value: 0 },
  rtTime: { value: 0 }, rtSkyGain: { value: 1 },
  rtCar: { value: 0 }, rtGlass: { value: 0 }, rtShade: { value: 0 },   // R7
  rtSkyTop: { value: new THREE.Color(0x6f9fd0) }, rtSkyHor: { value: new THREE.Color(0x82a6c2) },
  rtTree: { value: new THREE.Color(0x2e3c33) }, rtGround: { value: new THREE.Color(0x4f5a3a) },
};

// env: cube face px (PMREM output 3*max(env,112) x 4*env RGBA16F); envK scales ENV_BASE
export const RT_TIERS = [
  { name: 'off',  env: 0,   envK: 0,    wet: 0,   water: 0,    wallAO: 0,    eaveAO: 0, footAO: 0,   light: 0, bounce: 0, car: 0,    glass: 0,   shade: 0 },
  { name: 'mid',  env: 64,  envK: 1,    wet: 1,   water: 1,    wallAO: 1,    eaveAO: 0, footAO: 1,   light: 1, bounce: 0, car: 1,    glass: 1,   shade: 1 },
  { name: 'high', env: 128, envK: 1.15, wet: 1.3, water: 1.25, wallAO: 1.25, eaveAO: 1, footAO: 1.2, light: 1, bounce: 1, car: 1.25, glass: 1.2, shade: 1.25 },
];
const ENV_BASE = { car: 1.0, chrome: 1.0, glass: 0.7 };   // R7: car 0.8 -> 1.0 (with the clearcoat roughness clamp below)

export function pickRtTier(coarse) {
  const q = new URLSearchParams(location.search).get('rt');
  if (q === '0' || q === '1' || q === '2') return { tier: +q, auto: false };
  const mem = navigator.deviceMemory || 8;
  return { tier: coarse || mem <= 4 ? 0 : 1, auto: true };
}

// ---------------------------------------------------------------- GLSL
const RT_VERT = `
  vec4 rtW4 = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    rtW4 = instanceMatrix * rtW4;
  #endif
  vRtW = (modelMatrix * rtW4).xyz;
`;
const RT_FRAG_HEAD = `
uniform vec3 rtSkyTop;
uniform vec3 rtSkyHor;
uniform vec3 rtTree;
uniform vec3 rtGround;
uniform float rtSkyGain;
varying vec3 vRtW;
float rtHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rtNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rtHash(i), rtHash(i + vec2(1.0, 0.0)), f.x), mix(rtHash(i + vec2(0.0, 1.0)), rtHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// analytic reflection: sky gradient, a ragged treeline band at the horizon, ground below
vec3 rtSkyCol(vec3 r) {
  float y = r.y;
  vec3 c = mix(rtSkyHor, rtSkyTop, smoothstep(0.02, 0.6, y));
  float az = atan(r.z, r.x);
  float tl = 0.055 + 0.035 * rtNoise(vec2(az * 9.0, 0.0)) + 0.025 * rtNoise(vec2(az * 31.0, 3.0));
  c = mix(c, rtTree, (1.0 - smoothstep(tl - 0.03, tl, y)) * 0.85);
  c = mix(c, rtGround, 1.0 - smoothstep(-0.15, 0.0, y));
  return c * rtSkyGain;
}
`;
const WET_ROUGH = `
  vec3 rtGN = normalize(cross(dFdx(vRtW), dFdy(vRtW)));
  float rtUp = smoothstep(0.75, 0.95, abs(rtGN.y));
  // R5: dry sunny asphalt. Rare small broken-edged damp spots (was 0.60..0.72 -> ~25% of the road),
  // faint overall damp (-70%), no near-mirror roughness, mild darkening.
  float rtPud = rtNoise(vRtW.xz * 0.11) * 0.55 + rtNoise(vRtW.xz * 0.43 + 7.0) * 0.30 + rtNoise(vRtW.xz * 1.7 + 2.0) * 0.15;
  float rtPuddle = smoothstep(0.78, 0.86, rtPud) * min(rtWet, 1.0) * rtWetK * rtUp;
  float rtDamp = (0.06 + 0.05 * rtNoise(vRtW.xz * 0.045 + 3.0)) * rtWet * rtWetK * rtUp;
  float rtWetM = clamp(rtDamp + rtPuddle * 0.45, 0.0, 1.0);
  roughnessFactor = mix(roughnessFactor * (1.0 - 0.12 * rtDamp), 0.36, rtPuddle * 0.75);   // R10: 0.26 -> 0.36, dry asphalt never a mirror
  diffuseColor.rgb *= 1.0 - 0.18 * rtWetM;
`;
const WET_NORMAL = `
  normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), rtPuddle * 0.45));
`;
// R5: sun glint small and dim: puddle specular scaled down, then every wet pixel's direct specular
// is hard-capped so no glint can bloom into a white sheet (the R4 'headlight pool').
const WET_SPEC = `
  {
    reflectedLight.directSpecular *= 1.0 - 0.65 * rtPuddle;
    float rtSL = max(max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.g), reflectedLight.directSpecular.b);
    reflectedLight.directSpecular *= mix(1.0, min(1.0, 0.35 / max(rtSL, 1e-4)), step(1e-3, rtWet));   // R7b: off = stock
  }
`;
const FRESNEL_OUT = (amount, cap) => `
  {
    vec3 rtV = normalize(cameraPosition - vRtW);
    vec3 rtN = inverseTransformDirection(normal, viewMatrix);
    float rtF = 0.02 + 0.98 * pow(1.0 - clamp(dot(rtN, rtV), 0.0, 1.0), 5.0);
    outgoingLight = mix(outgoingLight, rtSkyCol(reflect(-rtV, rtN)), clamp(rtF * ${amount}, 0.0, ${cap}));
  }
`;
const WATER_ROUGH = `
  roughnessFactor = mix(roughnessFactor, 0.05, min(rtWater, 1.0));
`;
const WATER_NORMAL = `
  {
    vec2 rp = vRtW.xz;
    float rt = rtTime;
    vec2 rg = vec2(cos(rp.x * 1.7 + rt * 1.3 + sin(rp.y * 0.6)) * 0.6 + cos((rp.x + rp.y) * 2.9 - rt * 1.9) * 0.4,
                   cos(rp.y * 1.9 - rt * 1.1 + sin(rp.x * 0.5)) * 0.6 + cos((rp.x - rp.y) * 3.3 + rt * 1.6) * 0.4);
    float rfade = (1.0 - smoothstep(25.0, 90.0, length(cameraPosition - vRtW))) * 0.07;
    vec3 rwn = normalize(vec3(-rg.x * rfade, 1.0, -rg.y * rfade));
    normal = normalize(mix(normal, normalize((viewMatrix * vec4(rwn, 0.0)).xyz), min(rtWater, 1.0)));
  }
`;

// ---------------------------------------------------------------- R7 car / glass / shade
// car paint: clearcoat-like. Roughness pulled toward 0.30 so the PMREM env reads as a sharp
// sky / treeline, plus an analytic fresnel layer (sky up, dark treeline at the horizon, olive
// ground below). Energy-conserving mix, capped at 0.55: never a white sheet.
// R7b atlas (Tripo, one material for body + tyres + glass + trim): rtPaint fades the coat on
// very rough texels (tyres, rubber) and on near-black ones (trim keeps 35%, windows still read).
const CAR_ROUGH = atlas => (atlas ? `
  float rtPaint = (1.0 - 0.75 * smoothstep(0.72, 0.95, roughnessFactor))
    * mix(0.35, 1.0, smoothstep(0.035, 0.14, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))));
` : `
  float rtPaint = 1.0;
`) + `
  roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.30), min(rtCar, 1.0) * rtPaint);
`;
const CAR_OUT = `
  {
    vec3 rtV = normalize(cameraPosition - vRtW);
    vec3 rtN = inverseTransformDirection(normal, viewMatrix);
    float rtF = 0.04 + 0.96 * pow(1.0 - clamp(dot(rtN, rtV), 0.0, 1.0), 5.0);
    vec3 rtC = rtSkyCol(reflect(-rtV, rtN)) * 0.9;
    float rtA = clamp((0.16 + 0.84 * rtF) * rtCar * rtPaint, 0.0, 0.55);
    outgoingLight = outgoingLight * (1.0 - 0.6 * rtA) + rtC * rtA;
  }
`;
// glass: fresnel sky with a soft per-pane lightness drift; weight fades on bright lenses
// (lamp glass is vertex-coloured near white), cap 0.55.
const GLASS_OUT = `
  {
    vec3 rtV = normalize(cameraPosition - vRtW);
    vec3 rtN = inverseTransformDirection(normal, viewMatrix);
    float rtF = 0.04 + 0.96 * pow(1.0 - clamp(abs(dot(rtN, rtV)), 0.0, 1.0), 5.0);
    float rtPane = 0.70 + 0.45 * rtNoise(vRtW.xz * 0.23 + vec2(vRtW.y * 0.37, 5.0));
    vec3 rtC = rtSkyCol(reflect(-rtV, rtN)) * rtPane * 0.85;
    float rtDark = 1.0 - smoothstep(0.18, 0.55, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
    float rtA = clamp((0.30 + 0.70 * rtF) * rtGlass * rtDark, 0.0, 0.55);
    #ifdef RT_GLASS_BLDG
      // R11 house / shop panes (white-grid windows in R10): a facade window mostly reflects the opposite street
      // (houses, trees), sky only for steep upward rays; reflection weight capped 0.40. Per-window interior from a fixed
      // facade cell hash (1.4 m x 2.7 m, no time term, so nothing flickers): ~30 % dark rooms, ~28 % curtains.
      vec3 rtRr = reflect(-rtV, rtN);
      rtC = mix(rtC * 0.62, rtTree * 0.9 * rtSkyGain, (1.0 - smoothstep(0.04, 0.30, rtRr.y)) * 0.6);
      float rtWH = abs(rtN.x) > abs(rtN.z) ? vRtW.z : vRtW.x;
      float rtRoll = rtHash(floor(vec2(rtWH / 1.4, vRtW.y / 2.7)) + 41.0);
      outgoingLight *= mix(1.0, 0.55, step(rtRoll, 0.3) * rtDark);
      outgoingLight = mix(outgoingLight, rtSkyHor * vec3(0.55, 0.45, 0.32) * rtSkyGain * 0.35, step(0.72, rtRoll) * 0.55 * rtDark);
      rtA = min(rtA, 0.40);
    #endif
    outgoingLight = mix(outgoingLight, rtC, rtA);
  }
`;
// shade sky-fill. directionalLights[0] is the shadow-casting sun (three sorts castShadow
// lights first). rtLit = how much of the unshadowed sun term actually arrived.
const SHADE_SKY = mask => `
#if NUM_DIR_LIGHTS > 0
  if (rtShade > 0.0) {
    vec3 rtDA = BRDF_Lambert(material.diffuseColor);
    float rtNoL = saturate(dot(normal, directionalLights[0].direction));
    vec3 rtSunU = rtNoL * directionalLights[0].color * rtDA;
    vec3 rtOth = vec3(0.0);
    #if NUM_DIR_LIGHTS > 1
    #pragma unroll_loop_start
    for ( int i = 1; i < NUM_DIR_LIGHTS; i ++ ) {
      rtOth += saturate(dot(normal, directionalLights[ i ].direction)) * directionalLights[ i ].color * rtDA;
    }
    #pragma unroll_loop_end
    #endif
    vec3 rtLw = vec3(0.2126, 0.7152, 0.0722);
    float rtLit = clamp((dot(reflectedLight.directDiffuse, rtLw) - dot(rtOth, rtLw)) / max(dot(rtSunU, rtLw), 1e-5), 0.0, 1.0);
    float rtSh = (1.0 - rtLit * smoothstep(0.0, 0.12, rtNoL)) * rtShade * clamp(${mask}, 0.0, 1.0);
    vec3 rtInd = reflectedLight.indirectDiffuse;
    // R10: sky-blue hue in shadow, not a lift: the tinted fill is rescaled to at most +4% of the stock luminance
    vec3 rtB = mix(rtInd, rtInd * vec3(0.78, 0.95, 1.40), clamp(rtSh, 0.0, 1.3) * 0.8) + rtDA * vec3(0.0, 0.035, 0.15) * rtSh;
    float rtL0 = dot(rtInd, rtLw), rtL1 = dot(rtB, rtLw);
    reflectedLight.indirectDiffuse = rtB * min(1.0, rtL0 * (1.0 + 0.04 * clamp(rtSh, 0.0, 1.0)) / max(rtL1, 1e-5));
  }
#endif
`;
function addShade(sh, mask = '1.0') {
  if (sh.fragmentShader.includes('uniform float rtShade;')) return;
  sh.uniforms.rtShade = RT_UNIFORMS.rtShade;
  sh.fragmentShader = 'uniform float rtShade;\n' + sh.fragmentShader
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SHADE_SKY(mask));
}

// ---------------------------------------------------------------- env bake
function bakeSkyEnv(renderer, size, sunDir) {
  const S = [-sunDir.x, sunDir.y, sunDir.z];   // CubeTexture is sampled x-flipped
  const top = [111, 159, 208], hor = [130, 166, 194], tree = [50, 64, 54], grd = [88, 98, 64], nadir = [62, 70, 47], sunC = [255, 240, 214];
  const dirOf = [
    (u, v) => [1, -v, -u], (u, v) => [-1, -v, u], (u, v) => [u, 1, v],
    (u, v) => [u, -1, -v], (u, v) => [u, -v, 1], (u, v) => [-u, -v, -1],
  ];
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const faces = [];
  for (let f = 0; f < 6; f++) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), img = g.createImageData(size, size), px = img.data;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      let [x, y, z] = dirOf[f](2 * (i + 0.5) / size - 1, 2 * (j + 0.5) / size - 1);
      const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
      let col;
      if (y >= 0) {
        col = mix3(hor, top, ss(0, 0.6, y));
        const az = Math.atan2(z, x);
        const tl = 0.05 + 0.035 * Math.sin(az * 7 + 1.3) * Math.sin(az * 3) + 0.02 * Math.sin(az * 19);
        col = mix3(col, tree, (1 - ss(tl - 0.025, tl, y)) * 0.85);
        const sd = Math.max(0, x * S[0] + y * S[1] + z * S[2]);
        col = mix3(col, sunC, Math.min(1, Math.pow(sd, 8) * 0.25 + Math.pow(sd, 400)));
      } else col = mix3(mix3(tree, grd, ss(0, 0.06, -y)), nadir, ss(0.1, 0.9, -y));
      const k = (j * size + i) * 4;
      px[k] = col[0]; px[k + 1] = col[1]; px[k + 2] = col[2]; px[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    faces.push(c);
  }
  const cube = new THREE.CubeTexture(faces);
  cube.colorSpace = THREE.SRGBColorSpace;
  cube.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer);
  const target = pm.fromCubemap(cube);
  pm.dispose();
  cube.dispose();
  return target;
}

// ---------------------------------------------------------------- controller
// R8b load-freeze fix. Why R7 / R7b / R8 froze (R6 did not): the rt hooks moved new GPU programs onto the
// boot / first-frame path and onto live switches, and three.js links a program synchronously the first time it
// draws with it. On SwiftShader one big program costs seconds to tens of seconds; queued behind each other in the
// GPU process they blocked the main thread past the 300 s eval timeout (and tripped the GPU watchdog, exit 9).
//  - hooking alone changed every hooked material's cache key even with rt GLSL off (three's default key is the
//    onBeforeCompile source, and every rt wrapper had the same new source), so hooked and unhooked twins split
//    into extra programs and vehicles hooked after their first draw recompiled;
//  - wet roads carried the shade sky-fill at boot, the R7b pump flipped materials straight into needsUpdate (sync
//    compile inside the render, one per frame), vehicle env binds recompiled on arrival, rt2 re-baked a bigger env
//    (envMapCubeUVHeight -> every env material recompiles) and added a light (NUM_DIR_LIGHTS -> whole scene).
// Now:
//  - level 0 keeps the exact stock key (wrapper.toString = previous source): hooking adds no program;
//  - boot = the R6 program set: only wet / water carry rt GLSL (level 1, R4-R6 code); wet's sky-fill is level 2;
//  - car / glass / shade / wet-shade / late env binds wait for activate() (game ready) + idle + 5 fast frames,
//    then go ONE program variant at a time: a clone of one material per distinct key is compiled off-screen with
//    renderer.compileAsync (KHR_parallel_shader_compile when present; else the GPU process links it in the
//    background while frames run), and every material of that variant flips after 3 frames under budget
//    (max(50 ms, 1.6 x 30th-percentile frame)); a slow frame stops the pump;
//  - live tier switches never recompile the scene: env baked once (size fixed at first bake) and dimmed to 0 at
//    rt=0, the bounce light exists only when the page boots at rt=2 (intensity-switched), levels swap back to
//    programs that are already cached;
//  - ground (forest-masked lawn) sky-fill is the biggest program in the game: high tier + parallel compile only
//    (?rtground=1 forces it, ?rtground=0 turns it off).
// R9 (first-frame freeze, SwiftShader / no KHR_parallel_shader_compile): the boot program set is now the STOCK set.
//  - wet / water are lazy too (were eager level 1 at boot): they go 0 -> 2 in one pumped variant after activate()
//    (R8b: 1 at boot, then 2 = a second program each); ?rteager=1 restores the R8b boot behaviour;
//  - env binds never happen at boot (attach() used to bindEnv car / chrome / glass synchronously while !armed:
//    one ENVMAP program per car / glass / chrome kind on the first frame) - they queue for the pump;
//  - the sky env (CubeCamera-free CPU bake + PMREM, own blur programs) is baked at activation, not at construction;
//  - pump precompile links the variant right away when there is no parallel compile (getUniforms on the clone's
//    program: one bounded block at a time of our choosing, the flip / first draw is then free);
//  - info(): rtVariantsBoot (programs the hooks had at boot), rtVariantsLive (now), rtVariants (target tier).
// R9c (SwiftShader slow frames, 2-50 s each): the fast-frame gates are relative (budget = max(50 ms, 1.6 x p30 of the
//    last 30 frames)), so steady slow frames do count as fast once 8 frames are in; but every outlier (context loss,
//    a link, a GC) resets fastRun, and each variant then waits 3 + 3 fast frames on top of its own link.
//  - ?rtforce=1 (screenshots / weak GPUs): no fast-frame gates - activation after delay + idle, then still ONE
//    variant step per rendered frame (precompile -> next frame flip -> next frame next precompile). Default unchanged.
//  - info().rtPrograms: force, fastRun, frameMedianMs, frameP30Ms, frames, activeAt (diagnostics);
//    a one-time console warning when armed but not active for 60 s with median frame > 2 s.
export function createOutdoorRT({ renderer, scene, hemi, fill, sunDir, tier = 1, auto = false }) {
  const U = RT_UNIFORMS;
  const Q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const sky = () => ({ rtSkyTop: U.rtSkyTop, rtSkyHor: U.rtSkyHor, rtTree: U.rtTree, rtGround: U.rtGround, rtSkyGain: U.rtSkyGain });
  const clampT = t => Math.max(0, Math.min(2, Math.round(+t || 0)));
  const bootTier = clampT(tier);
  const ENV_SIZE = RT_TIERS[Math.max(1, bootTier)].env;   // R8b: one bake, never re-baked live
  const GROUND = Q.get('rtground');                         // '1' force · '0' off · else high tier + parallel compile
  const EAGER = Q.get('rteager') === '1';
  const FORCE = Q.get('rtforce') === '1';                    // R9c: skip the fast-frame gates (one variant step per frame)                   // R9: '1' = R8b boot (wet / water level 1 + env bound at boot)
  let PARALLEL = false;
  try { PARALLEL = !!(renderer.extensions && renderer.extensions.has('KHR_parallel_shader_compile')); } catch (e) { /* old three */ }
  let cur = 0, env = null, envSize = 0, day = true, base = null, bounceAdded = false;
  let armed = false, active = false, idleOk = false, activateAt = 0, camera = null, prepare = fn => fn(), gen = 0;
  const envMats = new Map();        // material -> 'car' | 'chrome' | 'glass'
  const envBound = new WeakSet();   // R8b: envMap === our env (bound once, dimmed by intensity afterwards)
  const done = new WeakSet();
  const recs = new Map();           // hooked material -> { tag, lvl, eager, max, high }
  const reps = new Map();           // R8b: material -> one mesh that draws it (geometry / instancing for the precompile)
  const queue = new Set();          // R8b: materials whose level / env bind must follow the tier (pumped by update)
  const keyCache = new WeakMap();
  const hooked = { wet: 0, water: 0, car: 0, glass: 0, shade: 0 };
  const shadeBy = { ground: 0, facade: 0, building: 0 };
  const veh = { state: 'none', groups: 0 };
  const frames = [];
  let lastT = 0, fastRun = 0, bootSnap = null;
  const st = { inflight: null, ready: null, compiled: new Set(), keep: [], precompiled: 0, flips: 0, direct: 0, failed: 0, waits: 0, lastMs: 0, maxMs: 0, totalMs: 0,
    frame: 0, lastAct: -1, armedAt: 0, activeAt: 0, slowWarned: false };
  const footMeshes = new Set();
  const BOUNCE_I = 0.32;
  const bounce = new THREE.DirectionalLight(0xa89a72, 0);
  bounce.name = 'rt bounce'; bounce.castShadow = false;
  bounce.position.set(-sunDir.x * 80, -45, -sunDir.z * 80);   // from below / anti-sun: lights shaded walls + undersides, never the lawn
  if (bootTier === 2) { scene.add(bounce); bounceAdded = true; }   // R8b: boot-only, so the light count never changes live

  // eager (wet / water): level 1 in the program at boot, as in R4-R6 (warmed with the scene).
  // lazy (car / glass / shade): level 0 = stock program + stock key until activate().
  const lvlOf = (o, rec) => (o.userData && o.userData.__rtLvl != null ? o.userData.__rtLvl : rec.lvl);
  function chain(m, tag, edit, { lazy = false, max = 1, high = false } = {}) {
    if (!m || !m.isMeshStandardMaterial || done.has(m)) return false;
    done.add(m);
    const rec = { tag, lvl: 0, eager: EAGER || !lazy, max, high };   // R10: ?rteager=1 -> every hook
    recs.set(m, rec);
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey, prevSrc = prev.toString();
    const wrapped = function (sh, r) {
      prev.call(this, sh, r);
      const lvl = lvlOf(this, rec);
      if (lvl > 0) edit(sh, lvl);
    };
    wrapped.toString = () => prevSrc;   // R8b: three's default key is this source -> level 0 keeps the stock key
    m.onBeforeCompile = wrapped;
    m.customProgramCacheKey = function () {
      const lvl = lvlOf(this, rec);
      return prevKey.call(this) + (lvl > 0 ? '|rt8b-' + tag + '-' + lvl : '');   // R8b cache bump (was rt7b)
    };
    if (!armed) { const t = targetLvl(rec); if (t !== rec.lvl) { rec.lvl = t; m.needsUpdate = true; } }   // R10: was eager && cur > 0 -> 1 (same unless EAGER)
    else queue.add(m);
    return true;
  }
  const highOff = (rec, t) => rec.high && GROUND !== '1' && !(GROUND !== '0' && t === 2 && PARALLEL);
  function targetLvl(rec) {
    if (EAGER) return highOff(rec, bootTier) ? 0 : rec.max;   // R10: fixed program set, tiers only move uniforms
    if (cur === 0) return 0;
    if (!active) return rec.eager ? 1 : 0;
    if (highOff(rec, cur)) return 0;
    return rec.max;
  }
  const wantEnv = m => !!(env && (cur > 0 || EAGER) && envMats.has(m) && !envBound.has(m));   // R10: EAGER binds at rt0 too (intensity 0)
  function needs(m) { const rec = recs.get(m); return !!(rec && rec.lvl !== targetLvl(rec)) || wantEnv(m); }

  function hookWet(m, k) {
    const kU = { value: k };
    if (chain(m, 'wet', (sh, lvl) => {
      if (sh.fragmentShader.includes('vRtW')) return;
      Object.assign(sh.uniforms, sky(), { rtWet: U.rtWet, rtWetK: kU });
      sh.vertexShader = 'varying vec3 vRtW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + RT_VERT);
      sh.fragmentShader = RT_FRAG_HEAD + 'uniform float rtWet;\nuniform float rtWetK;\n' + sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + WET_ROUGH)
        .replace('#include <emissivemap_fragment>', WET_NORMAL + '\n#include <emissivemap_fragment>')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + WET_SPEC)
        .replace('#include <opaque_fragment>', FRESNEL_OUT('rtWetM * 0.35', '0.12') + '\n#include <opaque_fragment>');   // R5: was 0.9 / cap 0.85
      if (lvl >= 2) addShade(sh);   // R7 blue sky-fill in road / pavement shadows (R8b: level 2, after ready)
    }, { max: 2, lazy: !EAGER })) hooked.wet++;   // R9: lazy (0 at boot, 2 after activate)
  }
  function hookWater(m) {
    if (chain(m, 'water', sh => {
      if (sh.fragmentShader.includes('vRtW')) return;
      Object.assign(sh.uniforms, sky(), { rtWater: U.rtWater, rtTime: U.rtTime });
      sh.vertexShader = 'varying vec3 vRtW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + RT_VERT);
      sh.fragmentShader = RT_FRAG_HEAD + 'uniform float rtWater;\nuniform float rtTime;\n' + sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + WATER_ROUGH)
        .replace('#include <emissivemap_fragment>', WATER_NORMAL + '\n#include <emissivemap_fragment>')
        .replace('#include <opaque_fragment>', FRESNEL_OUT('rtWater', '0.9') + '\n#include <opaque_fragment>');
    }, { lazy: !EAGER })) hooked.water++;   // R9: lazy
  }
  // R7: car paint clearcoat
  function hookCar(m, atlas = false) {
    if (chain(m, atlas ? 'car-atlas' : 'car', sh => {
      if (sh.fragmentShader.includes('vRtW')) return;
      Object.assign(sh.uniforms, sky(), { rtCar: U.rtCar });
      sh.vertexShader = 'varying vec3 vRtW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + RT_VERT);
      sh.fragmentShader = RT_FRAG_HEAD + 'uniform float rtCar;\n' + sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + CAR_ROUGH(atlas))
        .replace('#include <opaque_fragment>', CAR_OUT + '\n#include <opaque_fragment>');
    }, { lazy: true })) hooked.car++;
  }
  // R7: window / windscreen sky reflection
  // R11: bldg = facade glass (house / shop windows, MAT.glass): darker street reflection + per-window interior
  function hookGlass(m, bldg = false) {
    if (chain(m, bldg ? 'glass-b' : 'glass', sh => {
      if (sh.fragmentShader.includes('vRtW')) return;
      Object.assign(sh.uniforms, sky(), { rtGlass: U.rtGlass });
      sh.vertexShader = 'varying vec3 vRtW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + RT_VERT);
      sh.fragmentShader = (bldg ? '#define RT_GLASS_BLDG\n' : '') + RT_FRAG_HEAD + 'uniform float rtGlass;\n' + sh.fragmentShader
        .replace('#include <opaque_fragment>', GLASS_OUT + '\n#include <opaque_fragment>');
    }, { lazy: true })) hooked.glass++;
  }
  // R7: shade sky-fill only. maskVar names a float already declared by the material's own
  // shader (ground: 'forest' -> weight 1-forest); missing -> no injection at all.
  // kind: 'ground' | 'facade' | 'building' (info only). R8b: the masked ground variant is high-tier only.
  function hookShade(m, maskVar = '', kind = 'ground') {
    if (m && (m.transparent || m.alphaTest > 0)) return false;
    const ok = chain(m, 'shade' + (maskVar ? '-' + maskVar : ''), sh => {
      if (maskVar && !sh.fragmentShader.includes('float ' + maskVar + ' =')) return;
      addShade(sh, maskVar ? `(1.0 - ${maskVar})` : '1.0');
    }, { lazy: true, high: !!maskVar });
    if (ok) { hooked.shade++; shadeBy[kind] = (shadeBy[kind] || 0) + 1; }
    return ok;
  }
  function register(m, kind) {
    if (!m || !m.isMeshStandardMaterial || envMats.has(m)) return;
    if (m.envMap && !(env && m.envMap === env.texture)) return;   // somebody else's env: leave it
    envMats.set(m, kind);
    if (env && m.envMap === env.texture) envBound.add(m);
  }
  function ensureEnv() {
    if (env) return;
    env = bakeSkyEnv(renderer, ENV_SIZE, sunDir);
    envSize = ENV_SIZE; gen++;
  }
  function envIntensity(m) {
    const kind = envMats.get(m);
    if (kind && envBound.has(m)) m.envMapIntensity = ENV_BASE[kind] * RT_TIERS[cur].envK * (day ? 1 : 0.25);
  }
  function bindEnv(m) { m.envMap = env.texture; envBound.add(m); envIntensity(m); m.needsUpdate = true; }
  function applyEnv() { for (const m of envMats.keys()) envIntensity(m); }   // R8b: intensity only, binds go via sync()
  // R8b: before activate() (boot, warmed with the scene) changes apply at once, as in R4-R6; afterwards they queue
  function sync() {
    for (const [m, rec] of recs) {
      const t = targetLvl(rec);
      if (rec.lvl === t) continue;
      if (!armed) { rec.lvl = t; m.needsUpdate = true; } else queue.add(m);
    }
    // R9: env binds always go through the pump (a boot bind = an extra ENVMAP program on the first frame)
    for (const m of envMats.keys()) if (wantEnv(m)) { if (!armed && EAGER) bindEnv(m); else queue.add(m); }
  }
  function setSky(p) {
    U.rtSkyHor.value.setHex(p && p.skyHor != null ? p.skyHor : p && p.fog != null ? p.fog : 0x82a6c2);   // R13: DAY.skyHor (fog is now the darker ground haze)
    if (day) {
      U.rtSkyTop.value.setHex(0x6f9fd0); U.rtTree.value.setHex(0x2e3c33); U.rtGround.value.setHex(0x4f5a3a); U.rtSkyGain.value = 1;
    } else {
      U.rtSkyTop.value.setHex(p && p.sky != null ? p.sky : 0x05070a);
      U.rtTree.value.copy(U.rtSkyHor.value).multiplyScalar(0.3);
      U.rtGround.value.copy(U.rtSkyHor.value).multiplyScalar(0.25);
      U.rtSkyGain.value = 0.7;
    }
  }
  function relight() {
    const T = RT_TIERS[cur];
    bounce.intensity = bounceAdded && T.bounce && day ? BOUNCE_I : 0;   // R8b: intensity, never visible / add (light count)
    U.rtShade.value = day ? T.shade : 0;   // R7: the blue sky-fill is a daylight effect
    if (!base) return;
    hemi.color.setHex(base.hc); hemi.groundColor.setHex(base.hg); hemi.intensity = base.hi;
    fill.color.setHex(base.fc); fill.intensity = base.fi;
    if (T.light && day) {
      // shade picks up sky blue, the underside / ground bounce reads grass-green-brown
      hemi.color.setHex(0xb4d2f2); hemi.groundColor.setHex(0x7b7b50); hemi.intensity = base.hi;   // R5: was x1.05 (white NPCs blew out)
      fill.color.setHex(0xa9c5e8); fill.intensity = base.fi;   // R5: was x1.1; rt shifts the shade colour only, not exposure
    }
  }
  function set(t) {
    cur = clampT(t);
    const T = RT_TIERS[cur];
    if ((T.env || EAGER) && (armed || EAGER)) ensureEnv();   // R10: EAGER bakes even when booting at rt0   // R8b: live 0 keeps the env bound at intensity 0; R9: first bake at activation
    U.rtWet.value = T.wet; U.rtWater.value = T.water;
    U.rtWallAO.value = T.wallAO; U.rtEaveAO.value = T.eaveAO; U.rtFootAO.value = T.footAO;
    U.rtCar.value = T.car; U.rtGlass.value = T.glass;   // R7 (rtShade: relight, day only)
    for (const m of footMeshes) m.visible = T.footAO > 0;
    gen++;
    applyEnv();
    relight();
    sync();   // every rt term multiplies a uniform: the look switches now, the programs follow over frames
    return info();
  }
  // applyPalette() calls this after it has set the palette's own lights
  function applyLights(p, isDay) {
    base = { hc: hemi.color.getHex(), hg: hemi.groundColor.getHex(), hi: hemi.intensity, fc: fill.color.getHex(), fi: fill.intensity };
    day = !!isDay;
    setSky(p);
    applyEnv();
    relight();
  }
  // root: hk.root; MAT: hk.materials. Safe to call again (vehicles stream in later).
  // opts.shade: 'facade' (default: only GLB facade materials, userData.hkSpan, on big meshes)
  // | 'building' (every opaque material under root: buildingRoot = merged walls + roofs) | false.
  function attach(root, MAT, opts = {}) {
    const shadeMode = opts.shade === undefined ? 'facade' : opts.shade;
    const bb = new THREE.Box3(), sz = new THREE.Vector3();
    if (MAT) {
      hookWet(MAT.asphalt, 1.0); hookWet(MAT.concrete, 0.55); hookWet(MAT.walk, 0.4);
      hookWater(MAT.water); hookWater(MAT.pool);
      register(MAT.glass, 'glass'); register(MAT.gloss, 'chrome');
      hookGlass(MAT.glass, true);   // R7 (R11: facade variant)
    }
    let vgroups = 0;
    if (root) root.traverse(o => {
      if (o.name === 'rt foot ao') { footMeshes.add(o); return; }
      if (o.name && o.name.startsWith('vehicle:')) vgroups++;
      if (!o.isMesh || !o.material) return;
      let vehicle = false;
      for (let p = o; p; p = p.parent) if (p.name && p.name.startsWith('vehicle:')) { vehicle = true; break; }
      let big = null;   // lazily: world-space size of this mesh (facades must be >= 4 m)
      const isBig = () => {
        if (big === null) {
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          o.updateWorldMatrix(true, false);
          bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).getSize(sz);
          big = Math.max(sz.x, sz.y, sz.z) >= 4;
        }
        return big;
      };
      const plain = !o.isSkinnedMesh && !o.isInstancedMesh && !o.isPoints && !o.isLine;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || !m.isMeshStandardMaterial) continue;
        const n = (m.name || '') + ' ' + (o.name || '');
        const glass = /glass|window|windshield|screen/i.test(n) || (m.transparent && m.opacity < 0.95 && !m.alphaTest);
        if (vehicle) {
          // R7b: Tripo atlas = whole car in one material (factors 1.0 x maps): paint, not chrome
          const atlas = /^tripo_material/i.test(m.name || '') || !!(m.map && m.roughnessMap && m.metalnessMap && m.roughnessMap === m.metalnessMap);
          if (atlas) { if (envMats.get(m) === 'chrome') envMats.delete(m); register(m, 'car'); hookCar(m, true); }
          else if (glass) { register(m, 'glass'); hookGlass(m); }
          else if (m.metalness >= 0.5 || /chrome|bumper|rim|metal/i.test(n)) register(m, 'chrome');
          else if (!/tire|tyre|rubber|wheel/i.test(n) && m.roughness <= 0.85) { register(m, 'car'); hookCar(m); }
        } else if (glass && !m.transparent) { register(m, 'glass'); hookGlass(m, true); }   // R11: non-vehicle = facade glass
        else if (!glass && !envMats.has(m) && plain && shadeMode) {
          // R7b: large outdoor surfaces only (was: every material in the scene -> 262)
          if (shadeMode === 'building') hookShade(m, '', 'building');
          else if (shadeMode === 'facade' && m.userData && m.userData.hkSpan && isBig()) hookShade(m, '', 'facade');
        }
        if (!reps.has(m) && (recs.has(m) || envMats.has(m))) reps.set(m, o);
      }
    });
    veh.groups = Math.max(veh.groups, vgroups);
    gen++;
    applyEnv();
    sync();
  }
  // R7b: vehicles stream in after boot; info() says whether they have been hooked yet
  function trackVehicles(p) {
    if (!p || typeof p.then !== 'function') return p;
    veh.state = 'loading';
    return p.then(r => { veh.state = 'attached'; return r; }, e => { veh.state = 'failed'; throw e; });
  }

  // ---------------------------------------------------------------- R8b variant pump
  const hashStr = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ':' + s.length; };
  const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap'];
  // approximate three program key of m at its TARGET state (one compile per distinct value)
  function groupKey(m) {
    const c = keyCache.get(m);
    if (c && c.gen === gen) return c.key;
    const rec = recs.get(m), lvl = rec ? targetLvl(rec) : 0;
    const rep = reps.get(m), g = rep && rep.geometry, a = (g && g.attributes) || {};
    const ud = m.userData || (m.userData = {});
    ud.__rtLvl = lvl;
    let ck = '';
    try { ck = m.customProgramCacheKey(); } finally { delete ud.__rtLvl; }
    const key = [m.type, ...MAPS.map(k => (m[k] ? 1 : 0)), m.vertexColors ? 1 : 0, m.side, m.flatShading ? 1 : 0, m.transparent ? 1 : 0,
      m.alphaTest > 0 ? 1 : 0, m.fog ? 1 : 0, envBound.has(m) || wantEnv(m) ? 1 : 0,
      rep ? (rep.isInstancedMesh ? 'I' + (rep.instanceColor ? 'c' : '') : rep.isSkinnedMesh ? 'S' : 'M') : '?',
      a.color ? a.color.itemSize : 0, a.tangent ? 1 : 0, a.uv1 ? 1 : 0, g && g.morphAttributes && g.morphAttributes.position ? 1 : 0, hashStr(ck)].join(',');
    keyCache.set(m, { gen, key });
    return key;
  }
  // compile m's target program on an off-screen clone (same geometry / flags); resolves when it is linked
  function precompile(m) {
    const rep = reps.get(m);
    if (!rep || !rep.geometry || rep.isSkinnedMesh || !camera || typeof renderer.compileAsync !== 'function') return null;
    const rec = recs.get(m);
    const c = m.clone();
    c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey;
    c.userData = Object.assign({}, m.userData, { __rtLvl: rec ? targetLvl(rec) : 0 });
    if (envBound.has(m) || wantEnv(m)) c.envMap = env.texture;
    let px;
    if (rep.isInstancedMesh) { px = new THREE.InstancedMesh(rep.geometry, c, 1); if (rep.instanceColor) px.instanceColor = rep.instanceColor; }
    else px = new THREE.Mesh(rep.geometry, c);
    st.keep.push(c);   // holds the program (usedTimes) until the real materials pick it up from three's cache
    const p = prepare(() => renderer.compileAsync(px, camera, scene));   // scene: lights / fog; prepare: render target
    // R9: no parallel compile -> isReady() is always true in three r160; link this one program now (bounded block)
    const linked = PARALLEL ? Promise.resolve(p) : Promise.resolve(p).then(r => {
      const pr = renderer.properties && renderer.properties.get(c), prog = pr && pr.currentProgram;
      if (prog && typeof prog.getUniforms === 'function') prog.getUniforms();
      return r;
    });
    return Promise.race([linked, new Promise(r => setTimeout(r, 120000))]);
  }
  function apply(m) {
    const rec = recs.get(m);
    if (rec) rec.lvl = targetLvl(rec);
    if (wantEnv(m)) { m.envMap = env.texture; envBound.add(m); envIntensity(m); }
    m.needsUpdate = true;
  }
  function flip(key) {
    let n = 0;
    for (const m of queue) {
      if (!needs(m)) { queue.delete(m); continue; }
      if (groupKey(m) !== key) continue;
      apply(m); queue.delete(m); n++;
    }
    st.flips += n;
    return n;
  }
  function budget() {
    if (frames.length < 8) return 50;
    const s = frames.slice().sort((x, y) => x - y);
    return Math.max(50, s[Math.floor(s.length * 0.3)] * 1.6);
  }
  const pct = q => { if (!frames.length) return 0; const s = frames.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
  // R9c: fast-frame gate; FORCE = at least one rendered frame since the last pump action
  const gate = n => (FORCE ? st.frame > st.lastAct : fastRun >= n);
  function pump() {
    const now = performance.now();
    st.frame++;
    if (lastT) {
      const ft = now - lastT;
      frames.push(ft); if (frames.length > 30) frames.shift();
      fastRun = ft <= budget() ? fastRun + 1 : 0;   // a slow frame stops the pump until 3+ fast frames again
    }
    lastT = now;
    if (!armed) return;
    if (!active) {
      if (!FORCE && !st.slowWarned && now - st.armedAt > 60000 && frames.length >= 8 && pct(0.5) > 2000) {
        st.slowWarned = true;
        console.warn(`rt pump: armed 60 s, not active (median frame ${Math.round(pct(0.5))} ms, fastRun ${fastRun}) - ?rtforce=1 skips the fast-frame gates`);
      }
      if (!idleOk || now < activateAt || !gate(5)) return;
      active = true; gen++; st.activeAt = Math.round(now - st.armedAt); st.lastAct = st.frame;
      if (RT_TIERS[cur].env) ensureEnv();   // R9: first env bake here (PMREM restores the render target)
      scene.traverse(o => {
        if (!o.material) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && !reps.has(m) && (recs.has(m) || envMats.has(m))) reps.set(m, o);
      });
      sync();
      return;
    }
    if (st.inflight) return;
    if (st.ready) {   // linked: flip its materials once frames are back under budget (no-ext: the GPU process is done)
      if (!gate(3)) { st.waits++; return; }
      flip(st.ready); st.ready = null; st.lastAct = st.frame; return;
    }
    if (!queue.size) return;
    if (!gate(3)) { st.waits++; return; }
    st.lastAct = st.frame;
    let pick = null;
    for (const m of queue) { if (needs(m)) { pick = m; break; } queue.delete(m); }
    if (!pick) return;
    const key = groupKey(pick);
    if (st.compiled.has(key)) { flip(key); return; }   // program already in three's cache: free
    let p = null;
    try { p = precompile(pick); } catch (e) { p = null; }
    if (!p) { st.compiled.add(key); st.direct++; flip(key); return; }   // no rep / skinned: compiles on first draw
    st.inflight = key;
    p.then(() => {
      const ms = Math.round(performance.now() - now);
      st.lastMs = ms; st.maxMs = Math.max(st.maxMs, ms); st.totalMs += ms; st.precompiled++;
    }, e => { st.failed++; console.warn('rt precompile', e); })
      .then(() => { st.inflight = null; st.compiled.add(key); st.ready = key; fastRun = 0; st.lastAct = st.frame; });
  }
  // game: call once the page is ready. opts.camera (light layers), opts.prepare(fn) runs fn with the render
  // target the scene is really drawn into (forest-atmosphere), opts.delayMs settle time (default 1500).
  function activate(opts = {}) {
    if (armed) return info();
    bootSnap = variants(true);   // R9: what the hooks put into the boot / first-frame program set
    armed = true; st.armedAt = performance.now();
    camera = opts.camera || camera;
    if (typeof opts.prepare === 'function') prepare = opts.prepare;
    activateAt = performance.now() + (opts.delayMs != null ? opts.delayMs : 1500);
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => { idleOk = true; }, { timeout: 4000 });
    else idleOk = true;
    return info();
  }
  function pendingCount() { let n = 0; for (const m of queue) if (needs(m)) n++; return n + (st.inflight ? 1 : 0) + (st.ready ? 1 : 0); }
  // resolves when every rt variant of the current tier is applied (screenshot scripts)
  function whenIdle(timeoutMs = 600000) {
    const t0 = performance.now();
    return new Promise(res => {
      const tick = () => {
        if ((active && pendingCount() === 0) || cur === 0 && pendingCount() === 0 || EAGER && pendingCount() === 0 || performance.now() - t0 > timeoutMs) res(info());
        else setTimeout(tick, 250);
      };
      tick();
    });
  }
  function update(dt) { U.rtTime.value = (U.rtTime.value + dt) % 1000; pump(); }
  // distinct programs the rt hooks add at the current tier (approximate three key, see groupKey)
  // R9: live = what the materials carry right now (rec.lvl / env actually bound), else the target of the tier
  function variants(live = false) {
    const fam = { car: new Set(), glass: new Set(), shade: new Set(), wet: new Set(), water: new Set(), env: new Set() };
    const tag = (m, rec, lvl) => rec.tag + ':' + lvl + ':' + (envBound.has(m) ? 1 : 0) + ':' + m.type + ':' + (m.map ? 1 : 0) + (m.normalMap ? 1 : 0) + (m.vertexColors ? 1 : 0);
    for (const [m, rec] of recs) {
      const lvl = live ? rec.lvl : targetLvl(rec);
      if (lvl > 0) fam[rec.tag.split('-')[0]].add(live ? (needs(m) ? tag(m, rec, lvl) : groupKey(m)) : groupKey(m));   // R10: settled = same key as the target -> live === target at pending 0
    }
    for (const m of envMats.keys()) {
      const ek = live ? (needs(m) ? 'e' + m.type + (m.map ? 1 : 0) : groupKey(m)) : groupKey(m);   // R10: settled -> target key
      if (recs.has(m) && !(live ? recs.get(m).lvl > 0 : targetLvl(recs.get(m)) > 0) && (live ? envBound.has(m) : envBound.has(m) || wantEnv(m))) fam.env.add(ek);
      else if (!recs.has(m) && (live ? envBound.has(m) : envBound.has(m) || wantEnv(m))) fam.env.add(ek);
    }
    const r = { total: 0 };
    for (const k in fam) { r[k] = fam[k].size; r.total += fam[k].size; }
    return r;
  }
  // R10: env binds + mean envMapIntensity per kind (proof logs: rt0 must read 0, rt1 > 0)
  function envStats() {
    const r = {};
    for (const [m, kind] of envMats) {
      const e = r[kind] || (r[kind] = { n: 0, bound: 0, mean: 0 });
      e.n++;
      if (envBound.has(m)) { e.bound++; e.mean += m.envMapIntensity; }
    }
    for (const k in r) r[k].mean = r[k].bound ? +(r[k].mean / r[k].bound).toFixed(3) : 0;
    return r;
  }
  function info() {
    const T = RT_TIERS[cur];
    const w = 3 * Math.max(envSize, 112), h = 4 * envSize;
    let footVerts = 0, footOn = 0, lvlOn = 0;
    for (const m of footMeshes) { footVerts += m.geometry.attributes.position.count; if (m.visible) footOn++; }
    for (const rec of recs.values()) if (rec.lvl > 0) lvlOn++;
    const pending = pendingCount();
    return {
      tier: cur, name: T.name, auto,
      env: env ? `${envSize}px cube -> PMREM ${w}x${h} RGBA16F` : 'not baked',
      envMB: env ? +(w * h * 8 / 1048576).toFixed(2) : 0,
      envMaterials: envMats.size, wetMaterials: hooked.wet, waterMaterials: hooked.water,
      carMaterials: hooked.car, glassMaterials: hooked.glass, shadeMaterials: hooked.shade, shadeBy: { ...shadeBy },
      vehicles: { state: veh.state, groups: veh.groups },   // R7b: carMaterials is final once state = 'attached'
      rtVariants: variants(), rtPending: pending,           // R8b (target tier)
      rtVariantsBoot: bootSnap || variants(true), rtVariantsLive: variants(true), eagerBoot: EAGER,   // R9
      rtPrograms: {
        programs: renderer.info && renderer.info.programs ? renderer.info.programs.length : null,
        materialsOn: lvlOn, pending, armed, active, parallelCompile: PARALLEL, budgetMs: Math.round(budget()),
        precompiled: st.precompiled, variantsDone: st.compiled.size, flips: st.flips, direct: st.direct, failed: st.failed,
        heldFrames: st.waits, lastMs: st.lastMs, maxMs: st.maxMs, totalMs: st.totalMs,
        force: FORCE, fastRun, frames: frames.length, frameMedianMs: Math.round(pct(0.5)), frameP30Ms: Math.round(pct(0.3)),
        activeAt: active ? st.activeAt : null,   // R9c: ms from activate() to the pump going active
      },
      eager: EAGER, force: FORCE,   // R10: eager = uniform-only tier switches (fixed program set)
      envIntensity: envStats(),
      groundShade: GROUND === '1' ? 'forced' : GROUND === '0' ? 'off' : 'high tier + parallel compile',
      footAO: { meshes: footMeshes.size, visible: footOn, verts: footVerts, MB: +(footVerts * 36 / 1048576).toFixed(2) },
      bounceLight: bounceAdded && bounce.intensity > 0, bounceMode: bounceAdded ? 'boot rt=2' : 'off (boot rt=2 only)', addedDrawCalls: footOn,
      uniforms: { wet: U.rtWet.value, water: U.rtWater.value, wallAO: U.rtWallAO.value, eaveAO: U.rtEaveAO.value, footAO: U.rtFootAO.value,
        car: U.rtCar.value, glass: U.rtGlass.value, shade: U.rtShade.value },
    };
  }
  set(bootTier);
  const api = { set, get: () => cur, info, attach, applyLights, update, hookShade, trackVehicles, activate, whenIdle, tiers: RT_TIERS };
  if (typeof window !== 'undefined') window.hkRT = { set, get: api.get, info, whenIdle, tiers: RT_TIERS };
  return api;
}
