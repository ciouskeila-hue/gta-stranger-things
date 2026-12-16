// R18 (combat_overhaul/outdoor_aaa/brief_r18.md): user direction 2026-12-14 - "nothing should look clean: random dust /
// grime everywhere, more detail, trees greener". Everything R18 lives in this file; game.js only wires it (import, gate,
// one installR18() in buildWorld, one update() per frame, window.hkR18). R15 / R16 / R17 files are NOT touched.
//   R18U   shared float uniform (0 / 1). ?r18=0 at boot or window.hkR18(0) live = the R17 look, same frame (every R18
//          term is mix(base, r18, hkR18), so the A/B toggle never recompiles). R18 only acts while R15 + R16 + R17 are on
//          (game.js: R18U = want && R17U > 0.5).
// What it hooks (chained onBeforeCompile: prev first, then inject; customProgramCacheKey + '|r18-<kind>'; WeakSet, no
// material is ever cloned - a clone would drop the chain):
//   surfaceDetail kinds (hawkins-world asphalt / concrete (walk) / wall (chunk + Tripo GLB) / roof / glass / shoulder):
//     the kind is read from the material's own cache key ('|hk-r12-<kind>'), code goes in before
//     #include <roughnessmap_fragment> where hkP / hkUv / hkAN / hkFine / hkMid / hkRough and the kind locals are in scope
//   buildingRoot merged walls / roofs (game.js houses, no surfaceDetail): own world-pos / normal varyings + a per-vertex
//     terrain height attribute (r18G = surfaceY under the vertex) so the wall-foot splash is metres above the ground
//   'Hawkins ground' (forest-environment shader): before #include <emissivemap_fragment> (lawn / paved / forest /
//     floorMetres in scope, after hookGroundSlope)
//   vehicles (hkRoot objects named 'vehicle:*', after vehiclesReady): the placed Tripo *_30k GLBs are ONE mesh with ONE
//     baked material each, so glass / tyre are keyed per pixel from the baked colour + height band (approximation)
//   tree leaves (woodland alphaTest > 0, after hookR15Trees) + 'far woods': greener crowns, before #include <alphamap_fragment>
//   debris: 4 InstancedMeshes (leaf clusters, gravel, kerb weeds, wall-foot clutter) in a camera ring, deterministic
//     world-cell hash, refilled when the camera moves > 6 m; coarse pointer = ~0.4x instances, smaller ring
// Noise: own hash / value noise / fbm with fixed seeds (reproducible); fine terms fade by pixel footprint (r18Fine).
// R19 (brief_r19): same file, same hkR18 gate (no new game.js wiring). hkR19 (R19U, ?r19=0 at boot, window.hkR19(0|1) live)
//   is a strength uniform: every R19 change is r19X(r18Value, r19Value) = mix(.., .., hkR19), so with hkR18 on the same
//   frame toggles R18 strength <-> R19 strength without a recompile; hkR18(0) is still the R17 look. Debris: hkR19 picks
//   R18 / R19 density + size at refill (a toggle forces a refill). Asphalt hook fixed (declaration-regex NEEDS check).
import * as THREE from './vendor/three.module.min.js';
import { R23_ON, R23U } from './r23-look.js';   // R23: stronger wall grime (r23X); ?r23=0 = r23X(a, b) == a, no uniform

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R18_ON = Q.get('r18') !== '0';
export const R18U = { value: R18_ON ? 1 : 0 };
export const R19_ON = Q.get('r19') !== '0';
export const R19U = { value: R19_ON ? 1 : 0 };   // R19 strength (0 = R18 strength, 1 = R19); only visible while hkR18 is on
let R19_REFRESH = null;
if (typeof window !== 'undefined') {
  window.hkR19 = v => { R19U.value = (v == null ? R19U.value < 0.5 : !!+v) ? 1 : 0; if (R19_REFRESH) R19_REFRESH(); return window.hkR19.info(); };
  window.hkR19.info = () => ({ r19: R19U.value, r18: R18U.value, boot: R19_ON ? 1 : 0 });
}
export const R18_STATS = { hooked: {}, injected: {}, skipped: {}, missing: {}, buildingVerts: 0, vehicleMats: 0, vehicles: 0, rescans: 0 };
const NL = String.fromCharCode(10);
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };

const LIB = `
uniform float hkR18;
uniform float hkR19;
float r19X(float a, float b) { return mix(a, b, hkR19); }
${R23_ON ? '#ifndef R23_UNI\n#define R23_UNI\nuniform float hkR23;\n#endif\nfloat r23X(float a, float b) { return mix(a, b, hkR23); }\nvec3 r23V(vec3 a, vec3 b) { return mix(a, b, hkR23); }' : 'float r23X(float a, float b) { return a; }\nvec3 r23V(vec3 a, vec3 b) { return a; }'}
float r18Hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + 0.0193); q += dot(q, q.yzx + 31.32); return fract((q.x + q.y) * q.z); }
float r18Noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(r18Hash(i), r18Hash(i + vec2(1.0, 0.0)), u.x), mix(r18Hash(i + vec2(0.0, 1.0)), r18Hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float r18Fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * r18Noise(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 13.7; a *= 0.5; }
  return s / 0.9375;
}
// 1 up close, 0 once a feature of size s (metres) shrinks under ~1 px (fw = metres per pixel): fine terms fade, no shimmer
float r18Fine(float fw, float s) { return 1.0 - smoothstep(s * 0.25, s * 0.9, fw); }
`;
const LW = 'vec3(0.2126, 0.7152, 0.0722)';

// ---------------------------------------------------------------- surfaceDetail kinds (in scope: hkP hkAN hkUv hkFine
// hkMid hkL hkRough + kind locals; diffuseColor is the R17 result of that kind)
const SURF = {
  // oil stains, tyre scuffs (two stretch directions mixed by a regional noise: the UV is world xz, there is no road
  // direction, so this is an approximation), random utility patches with a dust rim, macro dust, leaf-litter clusters,
  // a denser fine crack network
  asphalt: `{
    float r18K = hkR18; vec2 r18P = hkP.xz; vec3 r18C = diffuseColor.rgb;
    float r18Fw = max(length(fwidth(r18P)), 1e-4);
    vec2 r18W = r18P + (vec2(r18Noise(r18P * 0.31), r18Noise(r18P * 0.31 + 5.2)) - 0.5) * 2.4;
    float r18Oil = smoothstep(r19X(0.62, 0.52), r19X(0.78, 0.72), r18Fbm(r18W * 0.38 + 31.0)) * smoothstep(r19X(0.40, 0.22), r19X(0.62, 0.50), r18Noise(r18P * 0.06 + 2.0));
    r18Oil *= 0.6 + 0.4 * mix(0.5, r18Noise(r18P * 2.3 + 8.0), r18Fine(r18Fw, 0.45));
    float r18Dir = smoothstep(0.42, 0.58, r18Noise(r18P * 0.017 + 7.0));
    float r18S1 = r18Noise(vec2(r18P.x * 0.05, r18P.y * 3.1) + 3.0) * 0.7 + r18Noise(vec2(r18P.x * 0.13, r18P.y * 7.0)) * 0.3;
    float r18S2 = r18Noise(vec2(r18P.x * 3.1, r18P.y * 0.05) + 9.0) * 0.7 + r18Noise(vec2(r18P.x * 7.0, r18P.y * 0.13)) * 0.3;
    float r18SZ = smoothstep(r19X(0.40, 0.26), r19X(0.72, 0.60), r18Noise(r18P * 0.045 + 11.0));
    float r18Scuff = mix(r18SZ * 0.16, smoothstep(0.60, 0.84, mix(r18S1, r18S2, r18Dir)) * r18SZ, r18Fine(r18Fw, 0.32));
    vec2 r18Cell = floor(r18P / 6.5), r18F = fract(r18P / 6.5);
    float r18Has = step(r19X(0.70, 0.48), r18Hash(r18Cell + 3.1));
    vec2 r18A = 0.10 + 0.25 * vec2(r18Hash(r18Cell + 1.3), r18Hash(r18Cell + 2.7));
    vec2 r18B = r18A + 0.22 + 0.38 * vec2(r18Hash(r18Cell + 4.9), r18Hash(r18Cell + 5.3));
    vec2 r18In = min(r18F - r18A, r18B - r18F) * 6.5;
    float r18Ed = min(r18In.x, r18In.y);
    float r18Patch = smoothstep(-r18Fw, r18Fw, r18Ed) * r18Has;
    float r18Rim = (1.0 - smoothstep(0.0, 0.07 + r18Fw * 1.5, abs(r18Ed))) * r18Has * mix(0.75, r18Noise(r18P * 4.0), r18Fine(r18Fw, 0.25));
    float r18Dust = smoothstep(r19X(0.48, 0.34), r19X(0.80, 0.68), r18Fbm(r18P * 0.085 + 13.0));
    float r18Dust2 = smoothstep(r19X(0.55, 0.44), r19X(0.85, 0.76), r18Fbm(r18P * 0.42 + 19.0)) * mix(0.6, 1.0, r18Fine(r18Fw, 0.6));
    float r18LZ = smoothstep(r19X(0.60, 0.46), r19X(0.82, 0.72), r18Noise(r18P * 0.10 + 23.0));
    float r18Leaf = r18LZ * mix(0.22, step(0.70, r18Hash(floor(r18P * 6.0) + 41.0)), r18Fine(r18Fw, 0.17));
    float r18Crack = 0.0;
    #ifndef HK_COARSE
      float r18Cd = hkCrack(r18W * 0.85 + 3.0) / 0.85;
      float r18Cw = 0.006 + r18Fw * 0.7;
      r18Crack = (1.0 - smoothstep(0.0, r18Cw, r18Cd)) * smoothstep(0.45, 0.68, r18Noise(r18P * 0.11 + 29.0)) * min(1.0, 0.010 / r18Cw);
    #endif
    // R19: large-scale dirt mottling (dusty-light / greasy-dark regions) + long dust bands in the two stretch directions
    float r19Mot = (r18Fbm(r18P * 0.16 + 51.0) - 0.5) * 2.0 * hkR19;
    float r19Band = smoothstep(0.60, 0.84, mix(r18Noise(vec2(r18P.x * 0.9, r18P.y * 0.035) + 61.0), r18Noise(vec2(r18P.x * 0.035, r18P.y * 0.9) + 67.0), r18Dir)) * hkR19;
    vec3 r18G = mix(r18C, r18C * r19X(0.80, 0.64), r18Patch * r19X(0.8, 0.9));
    r18G *= 1.0 + r19Mot * 0.30;
    r18G = mix(r18G, r18G * vec3(1.45, 1.36, 1.18) + vec3(0.030, 0.026, 0.018), clamp(r18Dust * r19X(0.55, 0.80) + r18Dust2 * r19X(0.30, 0.50) + r18Rim * 0.85 + r19Band * 0.70, 0.0, 1.0));
    r18G = mix(r18G, r18G * r19X(0.62, 0.52), r18Scuff * r19X(0.75, 0.90));
    r18G = mix(r18G, vec3(0.010, 0.009, 0.010), r18Oil * r19X(0.70, 0.78));
    r18G = mix(r18G, vec3(0.105, 0.058, 0.026), r18Leaf * r19X(0.75, 0.88));
    r18G *= 1.0 - r18Crack * r19X(0.55, 0.70);
    diffuseColor.rgb = mix(r18C, r18G, r18K);
    hkRough *= mix(1.0, mix(1.0, 0.62, r18Oil) * mix(1.0, 1.06, r18Dust) * mix(1.0, 0.92, r18Scuff), r18K);
  }`,
  // kerb silt / sand drift + leaf flecks on the gravel shoulder strip
  shoulder: `{
    float r18K = hkR18; vec2 r18P = hkP.xz; vec3 r18C = diffuseColor.rgb;
    float r18Fw = max(length(fwidth(r18P)), 1e-4);
    float r18Sand = smoothstep(r19X(0.35, 0.24), r19X(0.75, 0.62), r18Fbm(r18P * 0.6 + 4.0));
    float r18LZ = smoothstep(r19X(0.50, 0.38), r19X(0.80, 0.70), r18Noise(r18P * 0.25 + 9.0));
    float r18Leaf = r18LZ * mix(0.30, step(0.62, r18Hash(floor(r18P * 7.0) + 17.0)), r18Fine(r18Fw, 0.14));
    vec3 r18G = mix(r18C, r18C * vec3(1.30, 1.12, 0.84) + vec3(0.030, 0.022, 0.010), r18Sand * r19X(0.65, 0.85));
    r18G = mix(r18G, vec3(0.100, 0.055, 0.024), r18Leaf * 0.70);
    diffuseColor.rgb = mix(r18C, r18G, r18K);
  }`,
  // stains, moss in joints / cracks, gum + tar dots, kerb silt, rain-wash streaks (vertical on kerb faces)
  concrete: `{
    float r18K = hkR18; vec2 r18P = hkUv; vec3 r18C = diffuseColor.rgb;
    float r18Fw = max(length(fwidth(r18P)), 1e-4);
    float r18Stain = smoothstep(r19X(0.50, 0.36), r19X(0.80, 0.70), r18Fbm(r18P * 0.20 + 7.0)) * 0.7
      + smoothstep(r19X(0.62, 0.50), r19X(0.86, 0.78), r18Fbm(r18P * 0.9 + 3.0)) * r19X(0.3, 0.45) * mix(0.5, 1.0, r18Fine(r18Fw, 0.5));
    float r18Moss = clamp(max(cJoint, cCrack) * 1.4, 0.0, 1.0) * smoothstep(0.40, 0.70, r18Noise(r18P * 0.35 + 21.0))
      + smoothstep(0.72, 0.90, r18Fbm(r18P * 0.6 + 33.0)) * 0.35;
    vec2 r18GC = floor(r18P * 5.0);
    vec2 r18GF = fract(r18P * 5.0) - 0.5 - (vec2(r18Hash(r18GC + 3.0), r18Hash(r18GC + 8.0)) - 0.5) * 0.5;
    float r18Gum = (1.0 - smoothstep(0.06, 0.11, length(r18GF))) * step(r19X(0.86, 0.76), r18Hash(r18GC + 1.0)) * r18Fine(r18Fw, 0.06);
    float r18Silt = clamp(cSide * 0.8 + cFoot + smoothstep(r19X(0.62, 0.48), r19X(0.85, 0.76), r18Noise(r18P * 0.18 + 15.0)) * r19X(0.5, 0.75), 0.0, 1.0);
    float r18Wash = smoothstep(0.58, 0.85, r18Noise(vec2(r18P.x * 2.2, r18P.y * 0.15) + 5.0)) * mix(0.35, 1.0, cSide) * mix(0.5, 1.0, r18Fine(r18Fw, 0.45));
    float r19Mot = (r18Fbm(r18P * 0.25 + 53.0) - 0.5) * 2.0 * hkR19;
    vec3 r18G = mix(r18C, r18C * vec3(0.70, 0.68, 0.62), r18Stain * r19X(0.65, 0.85));
    r18G *= 1.0 + r19Mot * 0.22;
    r18G = mix(r18G, r18G * vec3(0.80, 0.78, 0.72), r18Wash * r19X(0.45, 0.65));
    r18G = mix(r18G, r18G * vec3(0.86, 0.80, 0.68) + vec3(0.018, 0.013, 0.006), r18Silt * r19X(0.55, 0.75));
    r18G = mix(r18G, r18G * vec3(0.55, 0.74, 0.40), clamp(r18Moss, 0.0, 1.0) * r19X(0.70, 0.85));
    r18G = mix(r18G, vec3(0.025, 0.024, 0.024), r18Gum * 0.80);
    diffuseColor.rgb = mix(r18C, r18G, r18K);
    hkRough *= mix(1.0, mix(1.0, 0.85, r18Gum) * mix(1.0, 1.04, r18Stain), r18K);
  }`,
  // walls (chunk stand-ins + Tripo GLB houses; the GLB atlas also carries the roof texels, wRoof): long rain runs that
  // skip the panes (wPane / wTPane), foot splash + speckle (vHkH: GLB walls with a height span only - span-less chunk
  // walls get no foot term), large blotches, moss at the foot and on the lee side, dusty film on the panes
  wall: `{
    float r18K = hkR18; vec3 r18C = diffuseColor.rgb;
    float r18H = hkAN.x > hkAN.z ? hkP.z : hkP.x;
    vec2 r18Q = vec2(r18H, hkP.y);
    float r18Fw = max(length(fwidth(r18Q)), 1e-4);
    float r18Glass = clamp(max(wPane, wTPane), 0.0, 1.0);
    float r18Wall = wSide * (1.0 - r18Glass);
    float r18Run = r18Noise(vec2(r18H * 3.4, hkP.y * 0.09) + 2.0) * 0.65 + mix(0.175, r18Noise(vec2(r18H * 9.0, hkP.y * 0.25)) * 0.35, r18Fine(r18Fw, 0.12));
    float r18Hang = hkSpanY > 0.0 ? smoothstep(0.05, 0.85, vHkH) : 0.75;
    float r18Streak = smoothstep(r23X(r19X(0.56, 0.48), 0.42), r23X(r19X(0.80, 0.72), 0.68), r18Run) * smoothstep(r23X(r19X(0.30, 0.18), 0.12), r23X(r19X(0.62, 0.50), 0.44), r18Noise(vec2(r18H * 0.4, 3.0) + 7.0)) * r18Wall;
    float r18Foot = hkSpanY > 0.0 ? 1.0 - smoothstep(0.0, r23X(r19X(0.11, 0.17), 0.26), vHkH + (r18Noise(r18Q * 2.0) - 0.5) * r23X(r19X(0.04, 0.07), 0.10)) : 0.0;
    float r18Spk = step(0.80 - r18Foot * r23X(0.25, 0.40), r18Hash(floor(r18Q * 14.0) + 5.0));
    float r18Splash = r18Foot * (0.55 + 0.45 * mix(0.3, r18Spk, r18Fine(r18Fw, 0.07))) * wSide;
    float r18Blot = smoothstep(r23X(r19X(0.55, 0.42), 0.38), r23X(r19X(0.82, 0.74), 0.68), r18Fbm(r18Q * vec2(0.25, 0.4) + 11.0)) * r18Wall;
    float r18Lee = 0.5;
    #if NUM_DIR_LIGHTS > 0
      {
        vec3 r18Sun = inverseTransformDirection(directionalLights[0].direction, viewMatrix);
        r18Lee = 0.5 - 0.5 * dot(normalize(r18Sun.xz + vec2(1e-4)), normalize(normalize(vHkN).xz + vec2(1e-4)));
      }
    #endif
    float r18Low = 1.0 - smoothstep(0.1, 0.5, hkSpanY > 0.0 ? vHkH : 0.3);
    float r18Moss = (r18Foot * 0.8 + smoothstep(0.55, 0.90, r18Lee) * 0.45 * r18Low) * smoothstep(0.42, 0.72, r18Fbm(r18Q * 0.7 + 19.0)) * r18Wall;
    vec3 r18G = mix(r18C, r18C * r23V(vec3(0.62, 0.62, 0.58), vec3(0.52, 0.51, 0.47)), r18Streak * r18Hang * r23X(r19X(0.75, 0.90), 0.96));
    r18G = mix(r18G, r18G * r23V(vec3(0.74, 0.72, 0.66), vec3(0.64, 0.61, 0.54)), r18Blot * r23X(r19X(0.55, 0.72), 0.85));
    // R23: elongated water stains (vertical runs of 0.5-2 m, patchy), never on panes (r18Wall excludes them)
    float r23Stain = smoothstep(0.52, 0.80, r18Fbm(r18Q * vec2(0.55, 0.16) + 41.0)) * smoothstep(0.35, 0.65, r18Noise(r18Q * vec2(0.12, 0.05) + 3.0)) * r18Wall;
    r18G = mix(r18G, r18G * vec3(0.76, 0.73, 0.66), r23Stain * r23X(0.0, 0.72));
    r18G = mix(r18G, vec3(0.075, 0.058, 0.040) * (0.8 + 0.4 * hkL), r18Splash * r23X(r19X(0.55, 0.75), 0.88));
    r18G = mix(r18G, r18G * vec3(0.55, 0.70, 0.42), r18Moss * r19X(0.60, 0.78));
    r18G = mix(r18G, r18G * 0.85 + vec3(0.030, 0.030, 0.028), r18Glass * 0.35 * smoothstep(0.3, 0.7, r18Fbm(r18Q * 0.8 + 2.0)));
    float r18RS = smoothstep(0.55, 0.85, r18Noise(vec2(r18H * 2.2, hkP.y * 0.35) + 4.0));
    float r18RM = smoothstep(r19X(0.55, 0.42), r19X(0.80, 0.70), r18Fbm(hkP.xz * 0.5 + 27.0));
    float r18RL = smoothstep(r19X(0.66, 0.52), r19X(0.86, 0.76), r18Noise(hkP.xz * 0.9 + 31.0));
    vec3 r18R = r18C * mix(1.0, 0.70, r18RS * 0.7);
    r18R = mix(r18R, r18R * vec3(0.55, 0.72, 0.40) + vec3(0.0, 0.008, 0.0), r18RM * r19X(0.65, 0.80));
    r18R = mix(r18R, vec3(0.120, 0.065, 0.028), r18RL * r19X(0.55, 0.72));
    r18G = mix(r18G, r18R, wRoof);
    diffuseColor.rgb = mix(r18C, r18G, r18K);
    hkRough *= mix(1.0, mix(1.0, 1.06, r18Splash) * mix(1.0, 0.92, r18Streak), r18K);
  }`,
  // chunk roofs: moss (stronger), leaf piles at the eave (rM small) + random drifts, down-slope dirt streaks
  roof: `{
    float r18K = hkR18; vec3 r18C = diffuseColor.rgb;
    vec2 r18Q = vec2(rH, rM);
    float r18Fw = max(length(fwidth(r18Q)), 1e-4);
    float r18Moss = smoothstep(r19X(0.50, 0.38), r19X(0.78, 0.68), r18Fbm(hkP.xz * 0.45 + 17.0)) * rSlope;
    float r18MossF = mix(0.7, smoothstep(0.3, 0.7, r18Noise(hkP.xz * 6.0)), r18Fine(r18Fw, 0.16));
    float r18Streak = smoothstep(0.55, 0.82, r18Noise(vec2(rH * 2.6, rM * 0.22) + 6.0)) * rSlope;
    float r18Eave = (1.0 - smoothstep(0.0, 0.9, rM + (r18Noise(vec2(rH * 1.5, 0.0)) - 0.5) * 0.6)) * rSlope;
    float r18LZ = smoothstep(r19X(0.58, 0.46), r19X(0.82, 0.72), r18Noise(hkP.xz * 0.35 + 41.0));
    float r18Leaf = clamp(r18Eave * 0.8 + r18LZ * 0.6, 0.0, 1.0) * mix(0.35, step(0.62, r18Hash(floor(hkP.xz * 6.0) + 9.0)), r18Fine(r18Fw, 0.17)) * rSlope;
    vec3 r18G = mix(r18C, r18C * vec3(0.66, 0.68, 0.62), r18Streak * r19X(0.60, 0.78));
    r18G = mix(r18G, r18G * vec3(0.52, 0.70, 0.38) + vec3(0.004, 0.012, 0.0), r18Moss * r18MossF * r19X(0.75, 0.88));
    r18G = mix(r18G, vec3(0.115, 0.062, 0.026), r18Leaf * r19X(0.70, 0.85));
    diffuseColor.rgb = mix(r18C, r18G, r18K);
    hkRough *= mix(1.0, mix(1.0, 1.05, r18Moss), r18K);
  }`,
  // grey dust film, heavier toward the bottom of each 1.4 x 2.7 m facade cell (the same cells glass uses for gRoll) and
  // at the cell's side edges; glass carries no frame UVs, so the cell grid stands in for the pane edge
  glass: `{
    float r18K = hkR18; vec3 r18C = diffuseColor.rgb;
    float r18H = hkAN.x > hkAN.z ? hkP.z : hkP.x;
    float r18Cy = fract(hkP.y / 2.7), r18Cx = fract(r18H / 1.4);
    float r18Film = (0.25 + 0.75 * (1.0 - smoothstep(0.05, 0.45, r18Cy))) * smoothstep(0.30, 0.70, r18Fbm(vec2(r18H, hkP.y) * 0.9 + 5.0));
    r18Film = clamp(r18Film + (1.0 - smoothstep(0.0, 0.10, min(r18Cx, 1.0 - r18Cx))) * 0.4, 0.0, 1.0) * gVert;
    vec3 r18G = mix(r18C, r18C * 0.8 + vec3(0.045, 0.043, 0.038), r18Film * r19X(0.5, 0.68));
    diffuseColor.rgb = mix(r18C, r18G, r18K);
    hkRough *= mix(1.0, 1.0 + r18Film * 0.8, r18K);
  }`,
};
// identifiers each kind block reads from the surfaceDetail program (R19: derived from the block text - hk* / vHk* and the
// kind locals c* s* w* r* g* with a capital second letter - and matched against a real GLSL declaration: 'type name' or a
// later name in a comma list. The R18 literal 'float hkRough' never matched 'float hkHeight = 0.0, hkRough = 1.0, ...',
// so asphalt was always skipped; R18's 'float wTPane' also matched 'float wTPaneN'). Missing names: R18_STATS.missing.
const OWN_U = new Set(['hkR18', 'hkR19']);
const SURF_NEEDS = Object.fromEntries(Object.entries(SURF).map(([k, src]) =>
  [k, [...new Set(src.match(/\b(?:hk[A-Z]\w*|vHk\w+|[cswrg][A-Z]\w*)\b/g) || [])].filter(t => !OWN_U.has(t)).sort()]));
const declRe = id => new RegExp(String.raw`\b(?:float|int|vec[234])\s+(?:\w+\s*=[^,;]*,\s*)*` + id + String.raw`\s*[=;,(]`);
const missingDecl = (src, list) => list.filter(id => !declRe(id).test(src));
R18_STATS.needs = SURF_NEEDS;

// ---------------------------------------------------------------- game.js merged houses (buildingRoot): map + vertexColors,
// world-space geometry; walls / roofs split per fragment by the world normal (|ny| > 0.35 = roof)
const BLD_VERT_HEAD = `varying vec3 vR18W;
varying vec3 vR18N;
varying float vR18F;
#ifdef R18_GROUND
attribute float r18G;
#endif
`;
const BLD_VERT = `
  {
    vec4 r18Wp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      r18Wp = instanceMatrix * r18Wp;
    #endif
    r18Wp = modelMatrix * r18Wp;
    vR18W = r18Wp.xyz;
    vR18N = normalize(mat3(modelMatrix) * objectNormal);
    #ifdef R18_GROUND
      vR18F = vR18W.y - r18G;
    #else
      vR18F = 100.0;
    #endif
  }`;
const BLD_FRAG_HEAD = 'varying vec3 vR18W;' + NL + 'varying vec3 vR18N;' + NL + 'varying float vR18F;' + NL;
const BLD_FRAG = `{
    float r18K = hkR18; vec3 r18C = diffuseColor.rgb;
    vec3 r18N = normalize(vR18N), r18AN = abs(r18N);
    float r18H = r18AN.x > r18AN.z ? vR18W.z : vR18W.x;
    vec2 r18Q = vec2(r18H, vR18W.y);
    float r18Fw = max(length(fwidth(r18Q)), 1e-4);
    float r18Side = 1.0 - smoothstep(0.5, 0.8, r18AN.y);
    float r18Roof = smoothstep(0.35, 0.55, r18AN.y);
    float r18L = dot(r18C, ${LW});
    float r18Pane = (1.0 - smoothstep(0.05, 0.13, r18L)) * r18Side;   // painted dark panes / doors keep clear
    float r18Wall = r18Side * (1.0 - r18Pane);
    float r18Run = r18Noise(vec2(r18H * 3.4, vR18W.y * 0.09) + 2.0) * 0.65 + mix(0.175, r18Noise(vec2(r18H * 9.0, vR18W.y * 0.25)) * 0.35, r18Fine(r18Fw, 0.12));
    float r18Streak = smoothstep(r23X(r19X(0.56, 0.48), 0.42), r23X(r19X(0.80, 0.72), 0.68), r18Run) * smoothstep(r23X(r19X(0.30, 0.18), 0.12), r23X(r19X(0.62, 0.50), 0.44), r18Noise(vec2(r18H * 0.4, 3.0) + 7.0)) * r18Wall;
    float r18Foot = 1.0 - smoothstep(0.0, r23X(r19X(0.55, 0.85), 1.25), vR18F + (r18Noise(r18Q * 2.0) - 0.5) * r23X(r19X(0.18, 0.30), 0.42));   // metres above the terrain
    float r18Spk = step(0.80 - r18Foot * r23X(0.25, 0.40), r18Hash(floor(r18Q * 14.0) + 5.0));
    float r18Splash = r18Foot * (0.55 + 0.45 * mix(0.3, r18Spk, r18Fine(r18Fw, 0.07))) * r18Side;
    float r18Blot = smoothstep(r23X(r19X(0.55, 0.42), 0.38), r23X(r19X(0.82, 0.74), 0.68), r18Fbm(r18Q * vec2(0.25, 0.4) + 11.0)) * r18Wall;
    float r18Lee = 0.5;
    #if NUM_DIR_LIGHTS > 0
      {
        vec3 r18Sun = inverseTransformDirection(directionalLights[0].direction, viewMatrix);
        r18Lee = 0.5 - 0.5 * dot(normalize(r18Sun.xz + vec2(1e-4)), normalize(r18N.xz + vec2(1e-4)));
      }
    #endif
    float r18Low = 1.0 - smoothstep(0.5, 2.5, vR18F);
    float r18Moss = (r18Foot * 0.8 + smoothstep(0.55, 0.90, r18Lee) * 0.45 * r18Low) * smoothstep(0.42, 0.72, r18Fbm(r18Q * 0.7 + 19.0)) * r18Wall;
    vec3 r18G = mix(r18C, r18C * r23V(vec3(0.62, 0.62, 0.58), vec3(0.52, 0.51, 0.47)), r18Streak * r23X(r19X(0.70, 0.88), 0.95));
    r18G = mix(r18G, r18G * r23V(vec3(0.74, 0.72, 0.66), vec3(0.64, 0.61, 0.54)), r18Blot * r23X(r19X(0.55, 0.72), 0.85));
    // R23: elongated water stains (vertical runs of 0.5-2 m, patchy), never on panes (r18Wall excludes them)
    float r23Stain = smoothstep(0.52, 0.80, r18Fbm(r18Q * vec2(0.55, 0.16) + 41.0)) * smoothstep(0.35, 0.65, r18Noise(r18Q * vec2(0.12, 0.05) + 3.0)) * r18Wall;
    r18G = mix(r18G, r18G * vec3(0.76, 0.73, 0.66), r23Stain * r23X(0.0, 0.72));
    r18G = mix(r18G, vec3(0.075, 0.058, 0.040) * (0.8 + 0.4 * r18L), r18Splash * r23X(r19X(0.55, 0.75), 0.88));
    r18G = mix(r18G, r18G * vec3(0.55, 0.70, 0.42), r18Moss * r19X(0.60, 0.78));
    // roof: down-slope streaks (slope direction from the normal), moss patches, leaf drifts; flat decks: puddle stains
    vec2 r18D = normalize(r18N.xz + vec2(1e-4));
    float r18Al = dot(vR18W.xz, r18D), r18Ac = dot(vR18W.xz, vec2(-r18D.y, r18D.x));
    float r18Flat = smoothstep(0.93, 0.98, r18AN.y);
    float r18RS = smoothstep(0.55, 0.85, r18Noise(vec2(r18Ac * 2.4, r18Al * 0.22) + 4.0)) * (1.0 - r18Flat);
    float r18RM = smoothstep(r19X(0.52, 0.40), r19X(0.80, 0.70), r18Fbm(vR18W.xz * 0.45 + 27.0));
    float r18RL = smoothstep(r19X(0.62, 0.50), r19X(0.86, 0.76), r18Noise(vR18W.xz * 0.6 + 31.0)) * mix(0.35, step(0.6, r18Hash(floor(vR18W.xz * 6.0) + 9.0)), r18Fine(r18Fw, 0.17));
    float r18RP = smoothstep(0.55, 0.80, r18Fbm(vR18W.xz * 0.3 + 45.0)) * r18Flat;
    vec3 r18R = r18C * mix(1.0, 0.68, r18RS * 0.7);
    r18R = mix(r18R, r18R * vec3(0.55, 0.72, 0.40) + vec3(0.0, 0.008, 0.0), r18RM * r19X(0.65, 0.80));
    r18R = mix(r18R, vec3(0.120, 0.065, 0.028), r18RL * r19X(0.55, 0.72));
    r18R = mix(r18R, r18R * vec3(0.66, 0.64, 0.58), r18RP * 0.6);
    r18G = mix(r18G, r18R, r18Roof);
    diffuseColor.rgb = mix(r18C, r18G, r18K);
  }`;

// ---------------------------------------------------------------- ground (forest-environment): leaf debris spots, bare
// soil on the lawn (the lawn olive itself is untouched), pebbles, dust over the paved coverage
const GROUND_FRAG = `{
    float r18K = hkR18; vec3 r18C = diffuseColor.rgb;
    vec2 r18P = floorMetres;
    float r18Fw = max(length(fwidth(r18P)), 1e-4);
    float r18L = max(dot(r18C, ${LW}), 0.03);
    float r18Lawn = clamp(lawn, 0.0, 1.0), r18Pav = clamp(paved, 0.0, 1.0), r18For = clamp(forest, 0.0, 1.0);
    float r18LZ = smoothstep(r19X(0.50, 0.38), r19X(0.78, 0.68), r18Fbm(r18P * 0.15 + 3.0));
    vec2 r18LC = floor(r18P * 4.0);
    vec2 r18LF = fract(r18P * 4.0) - 0.5 - (vec2(r18Hash(r18LC), r18Hash(r18LC + 7.0)) - 0.5) * 0.5;
    float r18LD = (1.0 - smoothstep(r19X(0.10, 0.13), r19X(0.19, 0.24), length(r18LF))) * step(r19X(0.50, 0.36), r18Hash(r18LC + 13.0));
    float r18Leaf = r18LZ * mix(0.20, r18LD, r18Fine(r18Fw, 0.25));
    vec3 r18LCol = mix(vec3(1.70, 0.92, 0.42), vec3(1.30, 1.05, 0.45), r18Hash(r18LC + 21.0)) * r18L * 1.15;
    float r18Soil = smoothstep(r19X(0.60, 0.52), r19X(0.78, 0.70), r18Fbm(r18P * 0.06 + 9.0) + (r18Noise(r18P * 0.9 + 2.0) - 0.5) * mix(0.05, 0.22, r18Fine(r18Fw, 1.1))) * r18Lawn;
    vec3 r18SCol = vec3(1.22, 0.92, 0.62) * r18L * 0.95;
    float r18Peb = step(r19X(0.88, 0.80), r18Hash(floor(r18P * 9.0) + 31.0)) * r18Fine(r18Fw, 0.11);
    float r18PebA = clamp(r18Soil + r18Pav * 0.8 + r18For * 0.3 + 0.2, 0.0, 1.0);
    float r18PD = smoothstep(r19X(0.42, 0.32), r19X(0.78, 0.68), r18Fbm(r18P * 0.11 + 17.0)) * r18Pav;
    vec3 r18G = mix(r18C, r18SCol, r18Soil * r19X(0.75, 0.85));
    r18G = mix(r18G, r18G * vec3(1.30, 1.20, 1.02) + vec3(0.020, 0.016, 0.010), r18PD * r19X(0.55, 0.75));
    r18G = mix(r18G, r18LCol, r18Leaf * (r18Lawn * 0.85 + r18Pav * r19X(0.5, 0.7) + r18For * r19X(0.35, 0.6)));
    r18G = mix(r18G, vec3(r18L) * vec3(1.55, 1.50, 1.40), r18Peb * r18PebA * 0.6);
    diffuseColor.rgb = mix(r18C, r18G, r18K);
    R18_GROUND_ROUGH
  }`;

// ---------------------------------------------------------------- vehicles (one baked material per Tripo GLB): mud band +
// spatter low (object-space height 0..1 from the material's own geometry bounds, wheel-arch band = lowest 20 %), thin dust on
// up-facing roof / hood, grey film on glass texels (dark, low saturation, upper band). Mud pattern rides in object space so
// a driven car keeps it; the mud amount / line height vary per car from where the car is (modelMatrix origin).
const VEH_VERT_HEAD = `uniform float r18VMin;
uniform float r18VSpan;
varying vec3 vR18VN;
varying vec3 vR18VO;
varying float vR18VH;
varying vec2 vR18VS;
`;
const VEH_VERT = `
  vR18VN = normalize(mat3(modelMatrix) * objectNormal);
  vR18VH = (position.y - r18VMin) / max(r18VSpan, 1e-4);
  vR18VO = position * (1.5 / max(r18VSpan, 1e-4));
  vR18VS = modelMatrix[3].xz;`;
const VEH_FRAG_HEAD = 'varying vec3 vR18VN;' + NL + 'varying vec3 vR18VO;' + NL + 'varying float vR18VH;' + NL + 'varying vec2 vR18VS;' + NL;
const VEH_FRAG = `{
    float r18K = hkR18; vec3 r18C = diffuseColor.rgb;
    float r18L = dot(r18C, ${LW});
    float r18Mx = max(r18C.r, max(r18C.g, r18C.b)), r18Mn = min(r18C.r, min(r18C.g, r18C.b));
    float r18Sat = r18Mx > 1e-4 ? (r18Mx - r18Mn) / r18Mx : 0.0;
    float r18Ht = clamp(vR18VH, 0.0, 1.0);
    vec3 r18N = normalize(vR18VN);
    float r18Up = smoothstep(0.55, 0.90, r18N.y);
    float r18Sd = 1.0 - smoothstep(0.45, 0.85, abs(r18N.y));
    float r18Tyre = (1.0 - smoothstep(0.020, 0.045, r18L)) * (1.0 - smoothstep(0.22, 0.32, r18Ht)) * (1.0 - smoothstep(0.20, 0.40, r18Sat));
    float r18Glass = (1.0 - smoothstep(0.045, 0.090, r18L)) * smoothstep(0.42, 0.55, r18Ht) * (1.0 - smoothstep(0.25, 0.45, r18Sat)) * (1.0 - r18Up * 0.6);
    vec3 r18O = vR18VO;
    float r18Fw = max(length(fwidth(r18O)), 1e-4);
    float r18Amt = mix(r19X(0.55, 0.85), r19X(1.2, 1.5), r18Noise(vR18VS * 0.021 + 3.0));
    float r18Line = r19X(0.30, 0.42) + 0.10 * r18Noise(vR18VS * 0.017 + 9.0) + (r18Noise(vec2(r18O.x + r18O.z, r18O.y) * 2.2) - 0.5) * 0.10;
    float r18Band = 1.0 - smoothstep(r18Line - 0.10, r18Line + 0.06, r18Ht);
    float r18Arch = 1.0 - smoothstep(0.0, 0.20, r18Ht);
    float r18Blob = smoothstep(0.45, 0.70, r18Fbm(vec2(r18O.x + r18O.z * 0.7, r18O.y) * 2.6 + 1.0));
    vec3 r18SC = floor(r18O * 22.0);
    float r18Dot = step(r19X(0.78, 0.66), r18Hash(r18SC.xy + r18SC.z * 7.0 + 3.0));
    float r18Spatter = (1.0 - smoothstep(r18Line, r18Line + 0.22, r18Ht)) * mix(0.25, r18Dot, r18Fine(r18Fw, 0.045));
    float r18Mud = clamp((r18Band * (0.45 + 0.55 * r18Blob) + r18Arch * 0.35 + r18Spatter * 0.6) * r18Amt, 0.0, 1.0) * mix(0.6, 1.0, r18Sd);
    float r18Dust = r18Up * smoothstep(0.35, 0.65, r18Ht) * smoothstep(0.30, 0.75, r18Fbm(r18O.xz * 1.6 + 5.0)) * r18Amt;
    float r18Film = r18Glass * (0.30 + 0.70 * (1.0 - smoothstep(0.48, 0.70, r18Ht))) * smoothstep(0.25, 0.70, r18Fbm(vec2(r18O.x + r18O.z, r18O.y) * 3.0 + 7.0));
    vec3 r18Mc = mix(vec3(0.085, 0.066, 0.046), vec3(0.150, 0.125, 0.092), r18Noise(r18O.xy * 5.0 + r18O.z));
    vec3 r18G = mix(r18C, r18Mc, r18Mud * mix(r19X(0.78, 0.88), 0.45, r18Tyre) * (1.0 - r18Glass * 0.6));
    r18G = mix(r18G, r18G * 0.75 + vec3(0.075, 0.070, 0.060), r18Dust * r19X(0.45, 0.65) * (1.0 - r18Glass));
    r18G = mix(r18G, r18G * 0.70 + vec3(0.060, 0.058, 0.052), r18Film * 0.55);
    diffuseColor.rgb = mix(r18C, r18G, r18K);
    roughnessFactor = mix(roughnessFactor, clamp(max(roughnessFactor, mix(roughnessFactor, 0.95, r18Mud)) + r18Dust * 0.2 + r18Film * 0.35, 0.0, 1.0), r18K);
    metalnessFactor = mix(metalnessFactor, metalnessFactor * (1.0 - r18Mud * 0.8), r18K);
  }`;

// ---------------------------------------------------------------- tree crowns: saturation up, hue pulled toward leaf green
// at the same luminance (harder on brown / olive texels, lighter on texels already green), deep inner / bright outer shell
// from vR15Loc (r15-look varying, used only when the program declares it), sparse yellow-green clumps (~13 % of cells).
// far woods: same transform, softer (R18_FAR), no shell lift (keeps the R13 white-band / horizon layering)
const TREE_FRAG = `{
    float r18K = hkR18; vec3 r18C = diffuseColor.rgb;
    float r18L = dot(r18C, ${LW});
    float r18Out = 0.55, r18Clump = 0.0, r18Push = 1.0, r18Lift = 1.0;
    #ifdef R18_LOC
      vec3 r18D = (vR15Loc - vec3(0.5, 0.62, 0.5)) / vec3(0.5, 0.42, 0.5);
      r18Out = clamp(smoothstep(0.30, 1.0, length(r18D)) * 0.75 + smoothstep(0.55, 1.0, vR15Loc.y) * 0.45, 0.0, 1.0);
      r18Clump = step(0.87, r18Hash(floor(vR15Loc.xz * 6.0) + floor(vR15Loc.y * 5.0) * 7.0 + floor(vR15Inst * 0.6) * 13.0));
    #endif
    #ifdef R18_FAR
      r18Out = 0.36; r18Push = r19X(0.6, 0.75); r18Lift = r19X(0.97, 0.93);
    #endif
    float r18Green = smoothstep(0.0, 0.25, (r18C.g - max(r18C.r, r18C.b)) / max(r18L, 1e-3));
    vec3 r18S = max(mix(vec3(r18L), r18C, r19X(1.35, 1.60)), 0.0);
    vec3 r18T = mix(vec3(0.66, 1.16, 0.46), vec3(0.52, 1.21, 0.38), hkR19) * r18L;   // R19 target: luma 1.00, purer leaf green   // luma of (0.66, 1.16, 0.46) = 1.00: same brightness, leaf green
    vec3 r18G = mix(r18S, r18T, mix(r19X(0.62, 0.82), r19X(0.28, 0.52), r18Green) * r18Push);
    r18G *= mix(r19X(0.86, 0.80), r19X(1.24, 1.40), r18Out) * r18Lift * r19X(1.0, 1.05);   // R19: deeper inner, brighter outer shell
    r18G = mix(r18G, r18G * vec3(1.20, 1.08, 0.55), r18Clump * 0.5);
    diffuseColor.rgb = mix(r18C, r18G, r18K);
  }`;

// ---------------------------------------------------------------- hook plumbing
const DONE = new WeakSet(), SEEN = new WeakSet();
const mats = o => (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean);
function chain(m, kind, apply) {
  if (!m || DONE.has(m)) return false;
  DONE.add(m);
  const prev = m.onBeforeCompile;
  const ownKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const prevSrc = typeof prev === 'function' ? prev.toString() : '';
  m.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    if (sh.fragmentShader.includes('uniform float hkR18;')) return;
    let ok = false;
    try { ok = apply(sh) !== false; } catch (e) { console.warn('r18', kind, e); ok = false; }
    if (ok) { sh.uniforms.hkR18 = R18U; sh.uniforms.hkR19 = R19U; if (R23_ON) sh.uniforms.hkR23 = R23U; bump(R18_STATS.injected, kind); } else bump(R18_STATS.skipped, kind);
  };
  m.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + '|r18-' + kind; };
  m.needsUpdate = true;
  bump(R18_STATS.hooked, kind);
  return true;
}
const has = (s, list) => list.every(t => s.includes(t));
function hookSurface(m, kind) {
  return chain(m, kind, sh => {
    const A = '#include <roughnessmap_fragment>';
    if (!sh.fragmentShader.includes(A)) return false;
    const miss = missingDecl(sh.fragmentShader, SURF_NEEDS[kind] || []);
    if (miss.length) { const l = R18_STATS.missing[kind] = R18_STATS.missing[kind] || []; for (const t of miss) if (!l.includes(t)) l.push(t); return false; }
    sh.fragmentShader = LIB + sh.fragmentShader.replace(A, SURF[kind] + NL + A);
  });
}
function surfaceKind(m) {
  if (!m || typeof m.customProgramCacheKey !== 'function') return null;
  let k = ''; try { k = String(m.customProgramCacheKey()); } catch (e) { return null; }
  const i = k.indexOf('|hk-r12-'); if (i < 0) return null;
  const kind = k.slice(i + 8).split('|')[0].replace('-c', '');
  return SURF[kind] ? kind : null;
}
function hookBuilding(m, ground) {
  return chain(m, 'house', sh => {
    const V = '#include <project_vertex>', F = '#include <color_fragment>';
    if (!sh.vertexShader.includes(V) || !sh.fragmentShader.includes(F)) return false;
    sh.vertexShader = (ground ? '#define R18_GROUND' + NL : '') + BLD_VERT_HEAD + sh.vertexShader.replace(V, V + BLD_VERT);
    sh.fragmentShader = LIB + BLD_FRAG_HEAD + sh.fragmentShader.replace(F, F + NL + BLD_FRAG);
  });
}
function hookGround(m) {
  return chain(m, 'ground', sh => {
    const A = '#include <emissivemap_fragment>';
    if (!has(sh.fragmentShader, [A, 'vec2 floorMetres', 'float lawn', 'float paved', 'float forest'])) return false;
    const rough = sh.fragmentShader.includes('#include <roughnessmap_fragment>') ? 'roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor * (1.0 + r18Soil * 0.05), 0.0, 1.0), r18K);' : '';
    sh.fragmentShader = LIB + sh.fragmentShader.replace(A, GROUND_FRAG.replace('R18_GROUND_ROUGH', rough) + NL + A);
  });
}
const VEH_U = new WeakMap();
function hookVehicle(m) {
  if (!VEH_U.has(m)) VEH_U.set(m, { min: { value: 0 }, span: { value: 0.4 }, lo: Infinity, hi: -Infinity });
  const u = VEH_U.get(m);
  return chain(m, 'vehicle', sh => {
    const V = '#include <project_vertex>', F = '#include <normal_fragment_begin>';
    if (!sh.vertexShader.includes(V) || !sh.fragmentShader.includes(F) || !sh.fragmentShader.includes('#include <roughnessmap_fragment>') || !sh.fragmentShader.includes('#include <metalnessmap_fragment>')) return false;
    sh.uniforms.r18VMin = u.min; sh.uniforms.r18VSpan = u.span;
    sh.vertexShader = VEH_VERT_HEAD + sh.vertexShader.replace(V, V + VEH_VERT);
    sh.fragmentShader = LIB + VEH_FRAG_HEAD + sh.fragmentShader.replace(F, VEH_FRAG + NL + F);
  });
}
function hookTree(m, far) {
  return chain(m, far ? 'farwoods' : 'leaf', sh => {
    const A = '#include <alphamap_fragment>';
    if (!sh.fragmentShader.includes(A)) return false;
    const loc = !far && sh.fragmentShader.includes('varying vec3 vR15Loc') && sh.fragmentShader.includes('varying vec2 vR15Inst');
    sh.fragmentShader = (loc ? '#define R18_LOC' + NL : '') + (far ? '#define R18_FAR' + NL : '') + LIB + sh.fragmentShader.replace(A, TREE_FRAG + NL + A);
  });
}

// ---------------------------------------------------------------- debris geometry (one cluster per instance, metres)
const TAU = Math.PI * 2;
function H(a, b, c) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
function geo(p, n, c, ix) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  if (ix) g.setIndex(ix);
  g.computeBoundingSphere();
  return g;
}
const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
const hex = h => new THREE.Color(h);
// 6 fallen leaves (6-tri lobed blades, slight curl) scattered over a 0.5 m patch; grey tone, hue from instanceColor
function leafCluster(seed = 3) {
  const p = [], n = [], c = [], ix = []; let s = 0; const R = () => H(++s, 91, seed);
  const shape = [[0, 0.5], [0.42, 0.15], [0.36, -0.22], [0, -0.5], [-0.36, -0.22], [-0.42, 0.15]];
  for (let j = 0; j < 6; j++) {
    const r = Math.sqrt(R()) * 0.24, a = R() * TAU, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const yaw = R() * TAU, L = 0.055 + R() * 0.045, W = L * (0.85 + R() * 0.35), lift = 0.003 + j * 0.0016, tone = 0.75 + R() * 0.5;
    const cs = Math.cos(yaw), sn = Math.sin(yaw), v0 = p.length / 3;
    p.push(cx, lift + 0.004, cz); n.push(0, 1, 0); c.push(tone, tone, tone);
    for (const [u, v] of shape) {
      const lx = u * W, lz = v * L * 2, t = tone * 0.9;
      p.push(cx + lx * cs - lz * sn, lift + Math.abs(u) * 0.02, cz + lx * sn + lz * cs); n.push(0, 1, 0); c.push(t, t, t);
    }
    for (let k = 0; k < 6; k++) ix.push(v0, v0 + 1 + k, v0 + 1 + (k + 1) % 6);
  }
  return geo(p, n, c, ix);
}
// 6 half-buried flattened stones (octahedra) over a 0.35 m patch
function gravelCluster(seed = 5) {
  const p = [], n = [], c = [], ix = []; let s = 0; const R = () => H(++s, 57, seed);
  const V = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -0.3, 0], [0, 0, 1], [0, 0, -1]];
  const F = [[2, 4, 0], [2, 1, 4], [2, 5, 1], [2, 0, 5], [3, 0, 4], [3, 4, 1], [3, 1, 5], [3, 5, 0]];
  for (let j = 0; j < 6; j++) {
    const r = Math.sqrt(R()) * 0.17, a = R() * TAU, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const sz = 0.012 + R() * 0.03, sx = sz * (0.8 + R() * 0.4), sy = sz * (0.45 + R() * 0.35), yaw = R() * TAU;
    const cs = Math.cos(yaw), sn = Math.sin(yaw), tone = 0.7 + R() * 0.5, warm = R() < 0.4, v0 = p.length / 3;
    for (const [x, y, z] of V) {
      const lx = x * sx, lz = z * sz;
      p.push(cx + lx * cs - lz * sn, y * sy + sy * 0.3, cz + lx * sn + lz * cs);
      const nl = Math.hypot(x, y, z) || 1; n.push((x * cs - z * sn) / nl, y / nl, (x * sn + z * cs) / nl);
      const t = tone * (y > 0 ? 1.08 : 0.9);
      c.push(t * (warm ? 1.05 : 1), t * (warm ? 0.98 : 1), t * (warm ? 0.86 : 1));
    }
    for (const f of F) ix.push(v0 + f[0], v0 + f[1], v0 + f[2]);
  }
  return geo(p, n, c, ix);
}
// kerb / lawn-edge weed: 8 bent blades (3 tris each), dark base -> lighter tip, green and straw blades mixed
function weedTuft(seed = 9) {
  const p = [], n = [], c = [], ix = []; let s = 0; const R = () => H(++s, 33, seed);
  const PAL = ['#4f6a2a', '#5d7a32', '#6f8a3a', '#7a7a3e', '#9a8c5a'].map(hex);
  for (let j = 0; j < 8; j++) {
    const a = R() * TAU, r = R() * 0.06, bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const h = 0.10 + R() * 0.22, w = 0.010 + R() * 0.008, lean = 0.25 + R() * 0.5;
    const dx = Math.cos(a), dz = Math.sin(a), sa = a + Math.PI / 2 + (R() - 0.5) * 0.8, sx = Math.cos(sa), sz = Math.sin(sa);
    const col = PAL[Math.floor(R() * PAL.length)], v0 = p.length / 3;
    const nx = dx * 0.3, ny = 1, nz = dz * 0.3, nl = Math.hypot(nx, ny, nz);
    const pts = [[bx - sx * w, 0, bz - sz * w, 0.55], [bx + sx * w, 0, bz + sz * w, 0.55],
      [bx + dx * lean * h * 0.3 - sx * w * 0.7, h * 0.55, bz + dz * lean * h * 0.3 - sz * w * 0.7, 0.85],
      [bx + dx * lean * h * 0.3 + sx * w * 0.7, h * 0.55, bz + dz * lean * h * 0.3 + sz * w * 0.7, 0.85],
      [bx + dx * lean * h * 0.75, h * 0.92, bz + dz * lean * h * 0.75, 1.05]];
    for (const [x, y, z, k] of pts) { p.push(x, y, z); n.push(nx / nl, ny / nl, nz / nl); c.push(col.r * k, col.g * k, col.b * k); }
    ix.push(v0, v0 + 1, v0 + 3, v0, v0 + 3, v0 + 2, v0 + 2, v0 + 3, v0 + 4);
  }
  return geo(p, n, c, ix);
}
// wall-foot clutter: a low leaf heap + stone, brick, rusty can, a flattened scrap of paper
function clutterGeo(seed = 7) {
  const P = [], N = [], C = [];
  const add = (g, m4, colFn) => {
    const q = g.index ? g.toNonIndexed() : g;
    q.applyMatrix4(m4);
    const pa = q.attributes.position, na = q.attributes.normal;
    for (let i = 0; i < pa.count; i++) {
      P.push(pa.getX(i), pa.getY(i), pa.getZ(i)); N.push(na.getX(i), na.getY(i), na.getZ(i));
      const cc = colFn(Math.floor(i / 3)); C.push(cc.r, cc.g, cc.b);
    }
  };
  const heap = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), hp = heap.attributes.position;
  for (let i = 0; i < hp.count; i++) hp.setXYZ(i, hp.getX(i) * 0.36, Math.max(hp.getY(i), 0) * 0.11, hp.getZ(i) * 0.26);
  heap.computeVertexNormals();
  const BR = ['#6a4524', '#7d5428', '#8f6630', '#5a3c20', '#76683a'].map(hex);
  add(heap, new THREE.Matrix4(), f => BR[Math.floor(H(f, 3, seed) * BR.length)]);
  const M = (x, y, z, ry, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
  const one = h => { const k = hex(h); return () => k; };
  add(new THREE.BoxGeometry(0.11, 0.06, 0.08), M(0.26, 0.03, 0.12, 0.5), one('#7a7468'));
  add(new THREE.BoxGeometry(0.20, 0.055, 0.09), M(-0.22, 0.028, -0.05, 1.2), one('#8a4a36'));
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.11, 7), M(0.05, 0.03, -0.2, 0.7, 0, Math.PI / 2), one('#6d5236'));
  add(new THREE.BoxGeometry(0.17, 0.004, 0.12), M(-0.08, 0.006, 0.22, 0.3, 0.08), one('#bdb6a2'));
  return geo(P, N, C, null);
}
const LEAF_PAL = ['#6e4a26', '#835a2a', '#9a6a2c', '#5b3d22', '#8a7a3a', '#a58a3c', '#6a6a30', '#4e5a2a'].map(hex);
const GRAVEL_PAL = ['#8a857b', '#9a9384', '#77726a', '#a89e8c', '#6a645b'].map(hex);

// ---------------------------------------------------------------- install
export function installR18(o = {}) {
  const T0 = performance.now();
  const { hkRoot, buildingRoot, woodlandRoot, ground, vehiclesReady, surfaceY, coarse = false, U = R18U } = o;
  const get = v => (typeof v === 'function' ? v() : v) || [];
  const lawnAt = o.lawnAt || null;
  const Y = (x, z) => (surfaceY ? surfaceY(x, z) : 0);
  // ---- materials
  if (ground) for (const m of mats(ground)) hookGround(m);
  const v3 = new THREE.Vector3();
  if (buildingRoot) buildingRoot.traverse(ob => {
    if (!ob.isMesh || !ob.geometry || !ob.geometry.attributes.position) return;
    let gnd = !!ob.geometry.attributes.r18G;
    if (!gnd && surfaceY) {
      ob.updateWorldMatrix(true, false);
      const pa = ob.geometry.attributes.position, a = new Float32Array(pa.count);
      for (let i = 0; i < pa.count; i++) { v3.fromBufferAttribute(pa, i).applyMatrix4(ob.matrixWorld); a[i] = surfaceY(v3.x, v3.z); }
      ob.geometry.setAttribute('r18G', new THREE.BufferAttribute(a, 1));
      R18_STATS.buildingVerts += pa.count; gnd = true;
    }
    for (const m of mats(ob)) if (m.isMeshStandardMaterial) hookBuilding(m, gnd);
  });
  const scanTrees = () => woodlandRoot && woodlandRoot.traverse(c => {
    if (!c.isMesh) return;
    for (const m of mats(c)) if (m.alphaTest > 0 && m.map && (m.isMeshLambertMaterial || m.isMeshStandardMaterial)) hookTree(m, false);
  });
  const VEH = new WeakSet(), vehSeen = new WeakSet();
  const vehMesh = c => {
    if (!c.geometry) return;
    if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
    const bb = c.geometry.boundingBox;
    for (const m of mats(c)) {
      if (!m.isMeshStandardMaterial || m.transparent) continue;
      if (!VEH_U.has(m)) R18_STATS.vehicleMats++;
      hookVehicle(m);
      const u = VEH_U.get(m);
      u.lo = Math.min(u.lo, bb.min.y); u.hi = Math.max(u.hi, bb.max.y);
      u.min.value = u.lo; u.span.value = Math.max(1e-3, u.hi - u.lo);
    }
  };
  const scanHk = () => {
    if (!hkRoot) return;
    R18_STATS.rescans++;
    hkRoot.traverse(ob => {
      if (VEH.has(ob)) return;
      if (ob.name && ob.name.startsWith('vehicle:')) {
        if (!vehSeen.has(ob)) { vehSeen.add(ob); R18_STATS.vehicles++; }
        ob.traverse(c => { VEH.add(c); if (c.isMesh) vehMesh(c); });
        return;
      }
      if (ob.name === 'far woods') ob.traverse(c => { if (c.isMesh) for (const m of mats(c)) if (m.alphaTest > 0) hookTree(m, true); });
      if (!ob.isMesh) return;
      for (const m of mats(ob)) { if (DONE.has(m)) continue; const k = surfaceKind(m); if (k) hookSurface(m, k); }
    });
    scanTrees();
  };
  scanHk();
  if (vehiclesReady && vehiclesReady.then) vehiclesReady.then(() => { scanHk(); R18_STATS.vehiclesReady = 1; }).catch(e => { R18_STATS.vehiclesErr = String(e); });

  // ---- debris
  const D = coarse ? 0.4 : 1, radius = coarse ? 20 : 34;
  const caps = { leaf: Math.round(7000 * D), gravel: Math.round(5000 * D), weed: Math.round(4500 * D), clutter: Math.round(1200 * D) };   // R19 caps (R18: 4000 / 2200 / 2600 / 700)
  const geos = { leaf: leafCluster(), gravel: gravelCluster(), weed: weedTuft(), clutter: clutterGeo() };
  const group = new THREE.Group(); group.name = 'R18 debris';
  const ims = {}, n = {};
  for (const k of Object.keys(caps)) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: k === 'gravel' ? 0.92 : 0.84, metalness: 0, side: THREE.DoubleSide });
    m.name = 'r18 ' + k;
    const im = new THREE.InstancedMesh(geos[k], m, caps[k]);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(caps[k] * 3), 3);
    im.count = 0; im.castShadow = false; im.receiveShadow = true; im.name = 'r18 ' + k;
    group.add(im); ims[k] = im; n[k] = 0;
  }
  const trisPer = Object.fromEntries(Object.entries(geos).map(([k, g]) => [k, tris(g)]));
  const stats = { on: 0, radius, caps, counts: { ...n }, trisPer, tris: 0, calls: 0, refills: 0, lastMs: 0, coarse: coarse ? 1 : 0 };
  const OFF = [];
  for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) { const d2 = dx * dx + dz * dz; if (d2 <= radius * radius) OFF.push([d2, dx, dz]); }
  OFF.sort((a, b) => a[0] - b[0]);
  // building footprints (16 m grid) and crown cover (8 m grid), rebuilt when the lists change length
  let bGrid = new Map(), bLen = -1, tGrid = new Map(), tLen = -1;
  const key = (a, b) => a + ',' + b;
  const bIndex = () => {
    const L = get(o.buildings); if (L.length === bLen) return; bLen = L.length; bGrid = new Map();
    for (const b of L) for (let gx = Math.floor(b.minX / 16); gx <= Math.floor(b.maxX / 16); gx++) for (let gz = Math.floor(b.minZ / 16); gz <= Math.floor(b.maxZ / 16); gz++) {
      const k = key(gx, gz); if (!bGrid.has(k)) bGrid.set(k, []); bGrid.get(k).push(b);
    }
  };
  const inside = (x, z, m) => {
    const L = bGrid.get(key(Math.floor(x / 16), Math.floor(z / 16))); if (!L) return false;
    for (const b of L) if (x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m) return true;
    return false;
  };
  const tIndex = () => {
    let L = get(o.trees); if (!L.length) L = get(o.treeSpots);
    if (L.length === tLen) return; tLen = L.length; tGrid = new Map();
    for (const t of L) {
      const k = key(Math.floor(t.x / 8), Math.floor(t.z / 8)); if (!tGrid.has(k)) tGrid.set(k, []);
      tGrid.get(k).push({ x: t.x, z: t.z, cr: Math.min(6, Math.max(2, (t.width || 7) * 0.42)) });
    }
  };
  const cover = (x, z) => {
    let best = 0; const gx = Math.floor(x / 8), gz = Math.floor(z / 8);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const L = tGrid.get(key(gx + dx, gz + dz)); if (!L) continue;
      for (const t of L) { const v = 1 - Math.hypot(t.x - x, t.z - z) / t.cr; if (v > best) best = v; }
    }
    return best;
  };
  const o3 = new THREE.Object3D(), col = new THREE.Color();
  // R19: hkR19 on = denser + larger debris (size factor per kind, same geometry); off = the R18 rules exactly
  let K = false; const SZ = { leaf: 1, gravel: 1, weed: 1, clutter: 1 };
  const SZ19 = { leaf: 1.6, gravel: 1.9, weed: 1.45, clutter: 1.3 }, SZ18 = { leaf: 1, gravel: 1, weed: 1, clutter: 1 };
  const put = (k, x, z, lift, yaw, s, sy, tx, tz, c) => {
    const i = n[k]; if (i >= caps[k]) return false;
    s *= SZ[k];
    o3.position.set(x, Y(x, z) + lift, z);
    o3.rotation.set(tx, yaw, tz, 'YXZ'); o3.scale.set(s, s * sy, s); o3.updateMatrix();
    ims[k].setMatrixAt(i, o3.matrix); ims[k].setColorAt(i, c); n[k] = i + 1;
    return true;
  };
  const leafTint = h => col.copy(LEAF_PAL[Math.floor(h * LEAF_PAL.length) % LEAF_PAL.length]).multiplyScalar(K ? 0.70 + 0.65 * ((h * 7.31) % 1) : 0.85 + 0.3 * ((h * 7.31) % 1));
  function refill(cx, cz) {
    const t = performance.now();
    bIndex(); tIndex();
    K = R19U.value > 0.5; Object.assign(SZ, K ? SZ19 : SZ18);
    for (const k in n) n[k] = 0;
    // wall-foot first (perimeter of every footprint in range, 0.3-0.8 m outside): clutter + leaf drifts
    for (const b of get(o.buildings)) {
      const ex = Math.max(b.minX - cx, 0, cx - b.maxX), ez = Math.max(b.minZ - cz, 0, cz - b.maxZ);
      if (ex * ex + ez * ez > radius * radius) continue;
      const sides = [[b.minX, b.minZ, b.maxX, b.minZ, 0, -1], [b.maxX, b.minZ, b.maxX, b.maxZ, 1, 0], [b.maxX, b.maxZ, b.minX, b.maxZ, 0, 1], [b.minX, b.maxZ, b.minX, b.minZ, -1, 0]];
      for (const [x0, z0, x1, z1, nx, nz] of sides) {
        const len = Math.hypot(x1 - x0, z1 - z0), steps = Math.max(1, Math.floor(len / (K ? 0.55 : 0.9))), wy = Math.atan2(nx, nz);
        for (let s = 0; s < steps; s++) {
          const f = (s + 0.5) / steps, px = x0 + (x1 - x0) * f, pz = z0 + (z1 - z0) * f;
          const qx = Math.round(px * 2), qz = Math.round(pz * 2), off = 0.3 + 0.5 * H(qx, qz, 5);
          const x = px + nx * off, z = pz + nz * off;
          if ((x - cx) ** 2 + (z - cz) ** 2 > radius * radius || inside(x, z, 0.05)) continue;
          if (H(qx, qz, 51) < (K ? 0.62 : 0.42)) put('clutter', x, z, 0.0, wy + (H(qx, qz, 53) - 0.5) * 1.2, 0.8 + 0.5 * H(qx, qz, 54), 1, 0, 0, col.setRGB(1, 1, 1).multiplyScalar(0.85 + 0.3 * H(qx, qz, 55)));
          if (K && H(qx, qz, 50) < 0.45) put('weed', px + nx * 0.12, pz + nz * 0.12, 0.0, H(qx, qz, 49) * TAU, 0.9 + 0.5 * H(qx, qz, 48), 0.9 + 0.5 * H(qx, qz, 47), 0, 0, col.setRGB(0.95, 1.0, 0.9));   // R19 wall-foot weeds
          if (H(qx, qz, 52) < (K ? 0.8 : 0.5)) { const o2 = 0.15 + 0.35 * H(qx, qz, 56); put('leaf', px + nx * o2, pz + nz * o2, 0.03, H(qx, qz, 57) * TAU, 0.9 + 0.5 * H(qx, qz, 58), 1, 0, 0, leafTint(H(qx, qz, 59))); }
        }
      }
    }
    // camera ring of 1 m cells, nearest first (caps cut the far edge, never one side)
    const bx = Math.floor(cx), bz = Math.floor(cz);
    for (const [, dx, dz] of OFF) {
      const ix = bx + dx, iz = bz + dz, x = ix + 0.5, z = iz + 0.5;
      if (inside(x, z, 0.2)) continue;
      const lw = lawnAt ? lawnAt(x, z) : 1;
      const edge = lawnAt ? (lawnAt(x + 1.25, z) !== lw || lawnAt(x - 1.25, z) !== lw || lawnAt(x, z + 1.25) !== lw || lawnAt(x, z - 1.25) !== lw) : false;
      const cv = cover(x, z);
      const pL = (K ? 0.22 : 0.07) + (K ? 0.95 : 0.75) * cv + (edge ? (K ? 0.40 : 0.25) : 0);
      for (let j = 0; j < 3; j++) {
        if (H(ix, iz, 11 + j) >= pL - j * 0.55) break;
        const jx = x + (H(ix, iz, 21 + j) - 0.5) * 0.9, jz = z + (H(ix, iz, 24 + j) - 0.5) * 0.9;
        if (inside(jx, jz, 0.1)) continue;
        put('leaf', jx, jz, lw ? 0.02 : 0.03, H(ix, iz, 27 + j) * TAU, 0.8 + 0.6 * H(ix, iz, 30 + j), 1, (H(ix, iz, 33 + j) - 0.5) * 0.12, (H(ix, iz, 36 + j) - 0.5) * 0.12, leafTint(H(ix, iz, 39 + j)));
      }
      if (!lw && H(ix, iz, 61) < (edge ? (K ? 0.80 : 0.55) : (K ? 0.16 : 0.05))) {
        const g = GRAVEL_PAL[Math.floor(H(ix, iz, 62) * GRAVEL_PAL.length)];
        put('gravel', x + (H(ix, iz, 63) - 0.5) * 0.8, z + (H(ix, iz, 64) - 0.5) * 0.8, 0.02, H(ix, iz, 65) * TAU, 0.8 + 0.6 * H(ix, iz, 66), 1, 0, 0, col.copy(g).multiplyScalar(K ? 1.18 : 1));
      }
      if (edge && H(ix, iz, 71) < (lw ? (K ? 0.85 : 0.6) : (K ? 0.45 : 0.25))) {
        const nW = H(ix, iz, 72) < (K ? 0.6 : 0.35) ? 2 : 1;
        for (let j = 0; j < nW; j++) put('weed', x + (H(ix, iz, 73 + j) - 0.5) * 0.9, z + (H(ix, iz, 75 + j) - 0.5) * 0.9, 0.0, H(ix, iz, 77 + j) * TAU,
          0.8 + 0.6 * H(ix, iz, 79 + j), 0.8 + 0.5 * H(ix, iz, 81 + j), 0, 0, col.setRGB(0.9 + 0.2 * H(ix, iz, 83 + j), 0.9 + 0.2 * H(ix, iz, 85 + j), 0.85 + 0.2 * H(ix, iz, 87 + j)));
      }
    }
    let tr = 0, calls = 0;
    for (const k in ims) {
      const im = ims[k]; im.count = n[k];
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      tr += n[k] * trisPer[k]; if (n[k]) calls++;
    }
    stats.r19 = K ? 1 : 0; stats.counts = { ...n }; stats.tris = tr; stats.calls = calls; stats.refills++; stats.lastMs = +(performance.now() - t).toFixed(1);
  }
  let lx = Infinity, lz = Infinity, lastScan = performance.now();
  function update(camera) {
    const now = performance.now();
    if (now - lastScan > 5000) { lastScan = now; scanHk(); }
    const on = U.value > 0.5;
    group.visible = on; stats.on = on ? 1 : 0;
    if (!on || !camera) return;
    const x = camera.position.x, z = camera.position.z;
    if ((R19U.value > 0.5) === K && (x - lx) ** 2 + (z - lz) ** 2 < 36) return;   // R19 toggle = refill
    lx = x; lz = z;
    refill(x, z);
  }
  R19_REFRESH = () => { lx = Infinity; };
  const installMs = +(performance.now() - T0).toFixed(1);
  return {
    group, update, stats,
    refresh() { lx = Infinity; },
    rescan: scanHk,
    info: () => ({ installMs, hooks: JSON.parse(JSON.stringify(R18_STATS)), debris: JSON.parse(JSON.stringify(stats)) }),
  };
}
