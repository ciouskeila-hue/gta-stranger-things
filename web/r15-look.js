// R15 quality-leap round (combat_overhaul/outdoor_aaa/brief_r15.md): one switch for the whole "cinematic November
// afternoon" layer. ?r15=0 at boot = R14b look (every R15 shader term is multiplied by / branched on R15U.value, the
// lights / tufts / emissive keep their R14b values), window.hkR15(0|1) live A/B (game.js).
//   R15U      shared float uniform (0 / 1), the one gate every hook reads
//   R15T      shared float uniform, wind clock in seconds (game.js frame(); frozen sims still sway)
//   hookR15Trees(root)   woodland crowns: crown-depth occlusion, cluster hue / value breakup, wind sway + leaf flutter,
//                        trunk bark streaks + root grime
//   hookR15Crowd(m)      street crowd bodies: far white-cloth albedo cap (no ghost at any distance), down-facing cavity
//                        occlusion (eye sockets / under chin / under arms), warmer skin, hair strand breakup
import * as THREE from './vendor/three.module.min.js';
import { R16U, R16_DBG } from './r16-look.js';   // R16 (brief_r16): every R16 term below is x / branched on hkR16
import { R17U, r17FaceUniforms } from './r17-look.js';   // R17 (brief_r17): every R17 term below is x / branched on hkR17

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R15_ON = Q.get('r15') !== '0';
export const R15U = { value: R15_ON ? 1 : 0 };
export const R15T = { value: 0 };

const NOISE = `
  float r15Hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float r15Noise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    float a = r15Hash(vec3(i, 1.0)), b = r15Hash(vec3(i + vec2(1.0, 0.0), 1.0));
    float c = r15Hash(vec3(i + vec2(0.0, 1.0), 1.0)), d = r15Hash(vec3(i + vec2(1.0, 1.0), 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
`;
export const R15_NOISE_GLSL = NOISE;

// ---------------------------------------------------------------- trees
const treeDone = new WeakSet();
export const R15_TREE_STATS = { leaves: 0, trunks: 0 };
export function hookR15Trees(root) {
  if (!root) return 0;
  const mats = new Map();
  root.traverse(o => {
    if (!o.isMesh || !o.material || mats.has(o.material)) return;
    const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
    mats.set(o.material, g.boundingBox.clone());
  });
  let n = 0;
  for (const [m, bb] of mats) {
    if (treeDone.has(m) || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial)) continue;
    treeDone.add(m);
    const leaves = m.alphaTest > 0;
    if (leaves) { m.userData.r15Emissive14 = m.emissiveIntensity; R15_TREE_STATS.leaves++; } else R15_TREE_STATS.trunks++;
    const lo = { value: bb.min.clone() }, size = { value: bb.getSize(new THREE.Vector3()).max(new THREE.Vector3(1e-3, 1e-3, 1e-3)) };
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = function (sh, r) {
      prev.call(this, sh, r);
      if (sh.vertexShader.includes('vR15Loc')) return;
      sh.uniforms.hkR15 = R15U; sh.uniforms.hkR15Time = R15T; sh.uniforms.r15Lo = lo; sh.uniforms.r15Size = size;
      sh.uniforms.hkR16 = R16U;   // R16
      sh.uniforms.hkR17 = R17U;   // R17
      const img = m.map && m.map.image;
      sh.uniforms.r16MapSize = { value: new THREE.Vector2(img && img.width || 1024, img && img.height || 1024) };
      const head = 'uniform float hkR15;\nuniform float hkR15Time;\nuniform vec3 r15Lo;\nuniform vec3 r15Size;\nuniform float hkR16;\nuniform float hkR17;\nuniform vec2 r16MapSize;\nvarying vec3 vR15Loc;\nvarying vec2 vR15Inst;\n';
      sh.vertexShader = head + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vR15Loc = (position - r15Lo) / r15Size;
        vec3 r15Root = vec3(0.0);
        #ifdef USE_INSTANCING
          r15Root = instanceMatrix[3].xyz;
        #endif
        vR15Inst = r15Root.xz;
        {
          // coherent sway (same for trunk and crown at the same height, so the crown stays on its branches)
          float r15Up = smoothstep(0.25, 1.0, vR15Loc.y);
          float r15Ph = hkR15Time * 1.15 + r15Root.x * 0.21 + r15Root.z * 0.17;
          float r15Sw = sin(r15Ph) * 0.65 + sin(r15Ph * 2.3 + 1.7) * 0.25;
          transformed.x += hkR15 * r15Sw * 0.0105 * r15Up * r15Size.y;
          transformed.z += hkR15 * sin(r15Ph * 0.8 + 0.6) * 0.006 * r15Up * r15Size.y;
          ${leaves ? `// leaf flutter: per-card phase, along the card normal
          float r15F = sin(hkR15Time * 6.3 + dot(position, vec3(37.0, 17.0, 23.0)));
          transformed += objectNormal * hkR15 * r15F * 0.0035 * r15Size.y * r15Up;` : ''}
        }`);
      sh.fragmentShader = head + 'float r17Fis = 0.0;\nfloat r17Li = 0.0;\n' + NOISE + sh.fragmentShader
        .replace('#include <alphatest_fragment>', leaves ? `
        #ifdef USE_MAP
        if (hkR16 > 0.0) {
          // R16 (dot holes + bare trunks, root cause): a leaf texel mip is the AVERAGE of leaf and gap alpha, so past mip
          // ~2 crown cards fall under alphaTest 0.33 - near crowns go to a sieve, street / yard crowns at 640 px vanish
          // and only the bark is left. Rescale alpha by the mip level so the cut-out coverage of the small mips matches
          // mip 0 (the far-woods atlas already does this, hawkins-world hkMip).
          vec2 r16Tx = vMapUv * r16MapSize;
          float r16Mip = max(0.0, 0.5 * log2(max(max(dot(dFdx(r16Tx), dFdx(r16Tx)), dot(dFdy(r16Tx), dFdy(r16Tx))), 1e-8)));
          float r16A = min(1.0, diffuseColor.a * (1.0 + 0.30 * r16Mip) + 0.05 * clamp(r16Mip - 2.5, 0.0, 3.0));
          diffuseColor.a = mix(diffuseColor.a, r16A, hkR16 * hkR15);
        }
        #endif
        #include <alphatest_fragment>` : '#include <alphatest_fragment>')
        .replace('#include <color_fragment>', `#include <color_fragment>
        if (hkR15 > 0.0) {
          ${leaves ? `
          // cluster breakup: ~0.15-tree-unit clumps get their own value / warmth, so a crown is no longer one blob
          float r15C = r15Hash(floor(vR15Loc * 6.5) + vec3(floor(vR15Inst.x * 0.7) + floor(vR15Inst.y * 0.7) * 17.0));   // R16: was vec3(vec3, float) = 4 args -> leaf program failed to compile (GLSL "too many arguments")
          float r15C2 = r15Noise(vR15Loc.xz * 9.0 + vR15Loc.y * 5.0 + vR15Inst * 0.3);
          // R16 (dot holes): past ~14 m a pixel covers several 0.15-unit clumps, so the 0.74-1.16 value range read as dark
          // dot noise inside the crown; it fades to a narrow range by ~48 m (hue warmth kept at half)
          float r16Far = hkR16 * smoothstep(14.0, 48.0, length(vViewPosition));
          vec3 r15Col = diffuseColor.rgb * mix(mix(0.74, 1.16, r15C), mix(0.95, 1.04, r15C), r16Far) * mix(mix(0.9, 1.06, r15C2), 1.0, r16Far);
          r15Col *= mix(vec3(1.0), vec3(1.10, 0.96, 0.78), smoothstep(0.62, 0.95, r15C) * 0.8 * (1.0 - 0.5 * r16Far));   // sun-burnt / turned clumps
          r15Col *= mix(vec3(1.0), vec3(0.86, 0.96, 1.04), (1.0 - smoothstep(0.05, 0.35, r15C)) * 0.7 * (1.0 - r16Far)); // deep cool clumps
          diffuseColor.rgb = mix(diffuseColor.rgb, r15Col, hkR15);` : `
          // bark: vertical fissures + lichen, darker wet root collar
          float r15A = atan(vR15Loc.z - 0.5, vR15Loc.x - 0.5);
          float r15B = r15Noise(vec2(r15A * 5.0, vR15Loc.y * 70.0)) * 0.6 + r15Noise(vec2(r15A * 13.0, vR15Loc.y * 160.0)) * 0.4;
          float r15Fis = smoothstep(0.55, 0.85, r15B);
          vec3 r15Col = diffuseColor.rgb * mix(1.08, mix(0.55, 0.74, hkR16), r15Fis);   // R16: shallower fissures
          float r15Li = smoothstep(0.6, 0.8, r15Noise(vec2(r15A * 3.0, vR15Loc.y * 22.0)));
          r17Fis = r15Fis; r17Li = r15Li;   // R17: read again in the lighting stage
          r15Col = mix(r15Col, r15Col * vec3(0.95, 1.05, 0.86), r15Li * 0.5);
          r15Col *= mix(mix(0.62, 0.80, hkR16), 1.0, smoothstep(0.0, 0.09, vR15Loc.y));   // R16: lighter wet collar
          // R16 (dead-black poles): grey-brown bark value floor + lichen-grey ridges, so the lit side of a trunk has steps
          vec3 r16B = max(r15Col * 1.35, vec3(0.050, 0.043, 0.034));
          r16B = mix(r16B, vec3(0.17, 0.17, 0.14), r15Li * (1.0 - r15Fis) * 0.35);
          r15Col = mix(r15Col, r16B, hkR16);
          // R17 (#3 bark layering): ridges a step lighter, lichen grey-green readable on the ridges (not only in the dark)
          vec3 r17B = mix(r15Col * mix(1.0, 1.12, 1.0 - r15Fis), vec3(0.20, 0.22, 0.16), r15Li * (1.0 - r15Fis) * 0.40);
          r15Col = mix(r15Col, r17B, hkR17 * hkR16);
          diffuseColor.rgb = mix(diffuseColor.rgb, r15Col, hkR15);`}
        }`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        if (hkR15 > 0.0) {
          ${leaves ? `
          // crown-depth occlusion: inner and lower crown get far less sky / bounce than the outer shell
          vec3 r15D = (vR15Loc - vec3(0.5, 0.62, 0.5)) / vec3(0.5, 0.42, 0.5);
          float r15Shell = smoothstep(0.25, 1.05, length(r15D));
          float r15Occ = mix(0.42, 1.0, r15Shell) * mix(0.68, 1.06, smoothstep(0.2, 0.95, vR15Loc.y));
          // R16: far crowns keep a canopy floor (inner-crown black through the card gaps read as dark dots / holes)
          float r16FarO = hkR16 * smoothstep(14.0, 48.0, length(vViewPosition));
          r15Occ = mix(r15Occ, max(r15Occ, mix(0.80, 1.0, r15Shell)), r16FarO);
          reflectedLight.indirectDiffuse *= mix(1.0, r15Occ, hkR15);
          reflectedLight.directDiffuse *= mix(1.0, mix(mix(0.72, 0.90, r16FarO), 1.0, r15Shell), hkR15);` : `
          float r15Occ = mix(mix(0.55, 0.75, hkR16), 1.0, smoothstep(0.0, 0.2, vR15Loc.y));   // R16: lighter root occlusion
          reflectedLight.indirectDiffuse *= mix(1.0, r15Occ, hkR15);
          // R17 (#3): lit side gets ridge / fissure steps (direct light only), shade side lifted off dead black
          reflectedLight.directDiffuse *= 1.0 + hkR17 * hkR16 * hkR15 * (0.22 * (1.0 - r17Fis) - 0.20 * r17Fis);
          reflectedLight.indirectDiffuse *= 1.0 + hkR17 * hkR16 * hkR15 * (0.20 + 0.10 * r17Li);`}
        }`);
    };
    m.customProgramCacheKey = function () { return prevKey.call(this) + '|r15-tree' + (leaves ? 'L' : 'T') + '|r16|r17'; };
    m.needsUpdate = true;
    n++;
  }
  hookR15Trees.mats = (hookR15Trees.mats || []).concat([...mats.keys()].filter(m => m.userData.r15Emissive14 != null));
  return n;
}
// leaf emissive 0.17 (R10) flattened every crown into one tone; R15 0.07, the crown occlusion above does the rest
export function applyR15TreeEmissive(on) {
  for (const m of hookR15Trees.mats || []) m.emissiveIntensity = on ? Math.min(0.07, m.userData.r15Emissive14) : m.userData.r15Emissive14;
}

// ---------------------------------------------------------------- crowd
const CROWD_SKIP = /Eye|Cornea|Teeth|Tongue|Mouth|Moisture|Lash/i;
const HAIR = /hair|brow|beard|scalp/i;
export function hookR15Crowd(m, scan = null) {   // R17: scan = crowd scan key (per-scan face table)
  if (!m || !m.isMeshStandardMaterial || CROWD_SKIP.test(m.name || '') || m.userData.r15Crowd) return;
  m.userData.r15Crowd = 1;
  const hair = HAIR.test(m.name || '');
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    sh.uniforms.hkR15 = R15U;
    sh.uniforms.hkR16 = R16U; sh.uniforms.hkR16Dbg = R16_DBG;   // R16
    const r17F = r17FaceUniforms(scan);   // R17
    sh.uniforms.hkR17 = R17U; sh.uniforms.hkR17FaceFill = r17F.fill; sh.uniforms.hkR17FaceSpec = r17F.spec;
    if (sh.fragmentShader.includes('r15CrowdL')) return;
    const decl = (sh.fragmentShader.includes('uniform float hkR15;') ? '' : 'uniform float hkR15;\n') + 'uniform float hkR16;\nuniform float hkR16Dbg;\nuniform float hkR17;\nuniform float hkR17FaceFill;\nuniform float hkR17FaceSpec;\n';
    sh.fragmentShader = decl + NOISE + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      float r16Pale = 0.0, r16SkinM = 0.0;   // R16 masks, read again in the lighting stage below
      if (hkR15 > 0.0) {
        float r15Dist = length(vViewPosition);
        float r15CrowdL = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
        float r15S = (r15CrowdL - min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b)) / max(r15CrowdL, 1e-4);
        // white / pale-grey cloth: fold-keeping multiply, ramps in past talking range (no ghost at any distance)
        float r15W = smoothstep(0.26, 0.58, r15CrowdL) * (1.0 - smoothstep(0.10, 0.28, r15S));   // R15b: 0.30/0.62 -> 0.26/0.58
        diffuseColor.rgb *= 1.0 - hkR15 * r15W * mix(0.26, 0.50, smoothstep(3.0, 12.0, r15Dist));   // R15b: cap harder (was 0.18-0.40 over 4-14 m)
        // R16 (ghost, why the R15 / R15b cap never bit): this stage runs AFTER the R13 SCAN_TAME multiply, so a tamed white
        // shirt / camisole (0.99 x 0.50 x 0.78 = 0.39) sits low in the 0.26-0.58 ramp (r15W ~0.3) and an R15b 'harder'
        // cap moved nothing. The pale mask is keyed to the tamed range instead; it drives the lit-stage fix below.
        r16Pale = smoothstep(0.13, 0.32, r15CrowdL) * (1.0 - smoothstep(0.10, 0.28, r15S));
        // skin: warmer, a touch of blood under the surface (hands / face read as skin, not grey plastic)
        float r15Skin = smoothstep(0.12, 0.25, r15S) * (1.0 - smoothstep(0.55, 0.75, r15S)) * step(diffuseColor.b, diffuseColor.g) * step(diffuseColor.g, diffuseColor.r)
          * smoothstep(0.08, 0.2, r15CrowdL);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 0.97, 0.90), hkR15 * r15Skin);
        r16SkinM = r15Skin;
        ${hair ? `#ifdef USE_MAP
          float r15Str = r15Noise(vMapUv * vec2(60.0, 700.0)) * 0.6 + r15Noise(vMapUv * vec2(150.0, 1500.0)) * 0.4;
          diffuseColor.rgb *= mix(1.0, mix(0.72, 1.22, r15Str), hkR15);
        #endif` : ''}
      }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      if (hkR15 > 0.0) {
        // cavity occlusion from the world normal: down-facing surfaces (brow / eye sockets, under nose and chin, under
        // arms, hem undersides) lose sky light; up-facing (hair crown, shoulders) keep it
        vec3 r15N = inverseTransformDirection(normal, viewMatrix);
        float r15Down = smoothstep(0.05, -0.75, r15N.y);
        // R16 (black faces): on skin the cavity term keeps only the strongly down-facing sockets / under-chin, lighter
        r15Down = mix(r15Down, smoothstep(-0.30, -0.85, r15N.y) * 0.6, hkR16 * r16SkinM);
        reflectedLight.indirectDiffuse *= 1.0 - hkR15 * 0.30 * r15Down;   // R15b: 0.45 -> 0.30
        reflectedLight.indirectSpecular *= 1.0 - hkR15 * 0.40 * r15Down;   // R15b: 0.55 -> 0.40
        reflectedLight.directDiffuse *= 1.0 - hkR15 * 0.08 * r15Down;   // R15b: 0.15 -> 0.08
        // R15b weak sky fill (compare_r15: faces read black): a soft cool fill, stronger on skin, upper side a bit more
        float r15L2 = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
        float r15S2 = (r15L2 - min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b)) / max(r15L2, 1e-4);
        float r15Sk = smoothstep(0.10, 0.25, r15S2) * (1.0 - smoothstep(0.60, 0.80, r15S2)) * step(diffuseColor.b, diffuseColor.g) * step(diffuseColor.g, diffuseColor.r);
        float r15Up = 0.55 + 0.45 * clamp(r15N.y * 0.5 + 0.5, 0.0, 1.0);
        // R17 (#1 ghost): the R15b weak fill is sky fill too - far bodies lose it (skin keeps half), 6 -> 16 m
        float r17D = hkR17 * hkR16 * smoothstep(6.0, 16.0, length(vViewPosition));
        reflectedLight.indirectDiffuse += hkR15 * diffuseColor.rgb * vec3(0.66, 0.72, 0.82) * r15Up * mix(0.10, 0.24, r15Sk) * (1.0 - r17D * mix(1.0, 0.5, r16SkinM));
        if (hkR16 > 0.0) {
          float r16D = smoothstep(6.0, 16.0, length(vViewPosition));
          // (3) ghost: a pale body past talking range in tree / house shade is lit only by the unoccluded sky dome + IBL
          // (hemi and env know nothing about the crown overhead), so it glows flat blue-grey above the shaded asphalt.
          // Sky diffuse on pale cloth -> occluded + a little warmer, sky / env reflection (the grey sheen) mostly off.
          reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.62, 0.60, 0.56), hkR16 * r16Pale * r16D);
          reflectedLight.indirectSpecular *= 1.0 - hkR16 * r16D * (0.30 + 0.50 * r16Pale);
          // (5) faces: a soft warm fill from the viewer's side (bounce off the street / lawn in front of the face), so
          // hair shadow + sockets keep a readable value; diffuse only (no plastic sheen), fades past talking range
          float r16Front = max(dot(normal, normalize(-vViewPosition)), 0.0);
          reflectedLight.indirectDiffuse += hkR16 * diffuseColor.rgb * vec3(1.0, 0.88, 0.76) * r16SkinM * (0.10 + 0.30 * r16Front) * (1.0 - 0.5 * r16D);
        }
        if (hkR17 > 0.0) {
          // R17 (#1 white ghost, root cause from the R16 ablation: indirect diffuse = sky / hemi irradiance lifts the far
          // crowd; R16's pale-only x0.62 + lit knee left the box luma flat). Cut the sky fill BODY with distance on every
          // crowd texel (cloth -> 0.24, pale cloth -> 0.19, skin -> 0.50 at 16 m+), far IBL sheen mostly off. Talking range
          // (< 6 m) untouched, so near skin / cloth and the R16 face fill keep their value.
          float r17K = mix(0.24, 0.50, r16SkinM) * mix(1.0, 0.80, r16Pale);
          reflectedLight.indirectDiffuse *= mix(1.0, r17K, r17D);
          reflectedLight.indirectSpecular *= 1.0 - 0.65 * r17D;
          // R17 (#4 faces, per scan): warm frontal fill on skin at talking range + sheen trim (r17-look R17_FACE table)
          float r17Near = hkR17 * (1.0 - smoothstep(4.0, 9.0, length(vViewPosition)));
          float r17Fr = max(dot(normal, normalize(-vViewPosition)), 0.0);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.90, 0.80) * r16SkinM * r17Near * hkR17FaceFill * (0.6 + 0.4 * r17Fr);
          reflectedLight.indirectSpecular *= mix(1.0, hkR17FaceSpec, r16SkinM * r17Near);
        }
      }
      if (hkR16Dbg > 0.5) {   // R16 probe ablation (capture_r16 ghost hunt only, hkR16.dbg(k))
        if (hkR16Dbg < 1.5) reflectedLight.indirectSpecular *= 0.0;
        else if (hkR16Dbg < 2.5) reflectedLight.indirectDiffuse *= 0.0;
        else if (hkR16Dbg < 3.5) { reflectedLight.directDiffuse *= 0.0; reflectedLight.directSpecular *= 0.0; }
      }`)
      .replace('#include <opaque_fragment>', `{
        // R16 (3) ghost, lit stage: what is left of a pale far body in shade still rides on the R14b shoulder knee 0.12,
        // which a shaded shirt never reaches (R14b probe: body L81 vs asphalt L70, no clip). Pale texels only, distance
        // ramp 6-16 m, so talking-range cloth and every coloured / dark texel keep their value.
        float r16D2 = hkR16 * hkR15 * r16Pale * smoothstep(6.0, 16.0, length(vViewPosition));
        float r16L = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
        if (r16D2 > 0.0 && r16L > 0.06) { float r16X = r16L - 0.06; outgoingLight *= mix(1.0, (0.06 + r16X / (1.0 + r16X / 0.07)) / r16L, r16D2); }
      }
      #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `if (hkR16Dbg < 3.5 || hkR16Dbg > 4.5) {
      #include <fog_fragment>
      }`);
  };
  m.customProgramCacheKey = function () { return prevKey.call(this) + '|r15-crowd' + (hair ? 'h' : '') + '|r16|r17'; };
  m.needsUpdate = true;
}

// ---------------------------------------------------------------- crowd motion life (post-mixer, additive)
// arm swing synced to the measured thigh phase (opposite arm forward), weight shift / breathing / head look-around
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3();
function legFwd(thigh, shin, fwd) {
  if (!thigh || !shin) return 0;
  thigh.getWorldPosition(_a); shin.getWorldPosition(_b);
  _b.sub(_a); const l = _b.length() || 1;
  return _b.dot(fwd) / l;
}
export function r15CrowdLife(n, dt, addBoneDelta) {
  if (!R15U.value || !n.bones || n.dead || n.rag) return;
  const B = n.bones, t = n.t, s = n.speed || 0, seed = n.r15Seed ?? (n.r15Seed = Math.random() * 100);
  const walk = Math.min(1, Math.max(0, (s - 0.35) / 0.8));
  const idle = 1 - walk;
  if (walk > 0 && B.thighL && B.thighR) {
    const yaw = n.root.rotation.y;
    _f.set(Math.sin(yaw), 0, Math.cos(yaw));
    n.root.updateMatrixWorld(true);
    const d = legFwd(B.thighL, B.shinL, _f) - legFwd(B.thighR, B.shinR, _f);   // > 0: left leg forward
    n.r15Swing = (n.r15Swing ?? d) + (d - (n.r15Swing ?? d)) * Math.min(1, dt * 18);
    const k = 0.20 * walk;
    addBoneDelta(B.armR, -k * n.r15Swing, 0, 0);   // right arm forward with the left leg
    addBoneDelta(B.armL, k * n.r15Swing, 0, 0);
    addBoneDelta(B.chest, 0, -0.05 * walk * n.r15Swing, 0);   // shoulder counter-twist
  }
  // breathing + idle weight shift + head look-around (slow, two incommensurate sines per axis)
  addBoneDelta(B.chest, 0.012 * Math.sin(t * 1.55 + seed), 0, 0);
  addBoneDelta(B.spine, 0, 0, idle * 0.022 * Math.sin(t * 0.42 + seed));
  const hy = 0.10 * Math.sin(t * 0.31 + seed * 1.7) + 0.05 * Math.sin(t * 0.83 + seed);
  const hx = 0.035 * Math.sin(t * 0.57 + seed * 0.6) + 0.015 * Math.sin(t * 1.9 + seed);
  addBoneDelta(B.head, hx, hy * (0.45 + 0.55 * idle), 0.02 * Math.sin(t * 0.47 + seed * 2.3));
}
