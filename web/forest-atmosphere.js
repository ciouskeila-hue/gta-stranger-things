import * as THREE from './vendor/three.module.min.js';
import { buildPost33 } from './r33-look.js';

const HAZE_RANGE = 110;

const fullscreenVertex = `
  varying vec2 screenUV;

  void main() {
    screenUV = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const traceFragment = `
  #include <packing>

  varying vec2 screenUV;
  uniform sampler2D sceneDepth;
  uniform sampler2D sunDepth;
  uniform mat4 inverseProjection;
  uniform mat4 cameraMatrix;
  uniform mat4 shadowMatrix;
  uniform vec3 sunDirection;
  uniform float hazeRange;
  uniform bool hasShadow;

  float sunlightAt(vec3 point) {
    if (!hasShadow) return 1.0;
    vec3 projected = (shadowMatrix * vec4(point, 1.0)).xyz;
    vec3 border = min(projected, 1.0 - projected);
    float edge = min(border.x, min(border.y, border.z));
    if (edge <= 0.0) return 1.0;

    float blocker = unpackRGBAToDepth(texture2D(sunDepth, projected.xy));
    float shadow = smoothstep(0.00015, 0.00135, projected.z - blocker);
    return 1.0 - shadow * smoothstep(0.0, 0.065, edge);
  }

  vec3 viewPoint(vec2 uv, float depth) {
    vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 view = inverseProjection * clip;
    return view.xyz / view.w;
  }

  float contactShade(vec3 surface, vec3 normal, float noise) {
    float distanceFade = 1.0 - smoothstep(17.0, 38.0, -surface.z);
    if (distanceFade <= 0.0) return 0.0;

    vec2 projectionScale = vec2(inverseProjection[0][0], inverseProjection[1][1]);
    vec2 sampleRadius = 0.42 / (max(-surface.z, 0.42) * projectionScale);
    float shade = 0.0;
    for (int i = 0; i < 6; i++) {
      float angle = (float(i) + noise) * 1.047198;
      vec2 uv = screenUV + vec2(cos(angle), sin(angle)) * sampleRadius;
      if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) continue;
      vec3 delta = viewPoint(uv, texture2D(sceneDepth, uv).r) - surface;
      float gap = length(delta);
      float elevation = dot(normal, delta) / max(gap, 0.001);
      shade += smoothstep(0.10, 0.65, elevation) * (1.0 - smoothstep(0.48, 1.15, gap));
    }
    return shade / 6.0 * distanceFade;
  }

  void main() {
    float depth = texture2D(sceneDepth, screenUV).r;
    vec3 surface = viewPoint(screenUV, depth);
    vec3 viewNormal = cross(dFdx(surface), dFdy(surface));
    if (depth >= 1.0) {
      // Sky samples sit outside the encoded geometry depth range [0, 1].
      gl_FragColor = vec4(0.0, 0.0, 2.0, 0.0);
      return;
    }
    vec3 direction = normalize(mat3(cameraMatrix) * surface);
    vec3 eye = cameraMatrix[3].xyz;
    float stepSize = min(length(surface), hazeRange) / float(SCATTER_STEPS);
    float phase = 0.21 + 1.12 * pow(max(dot(direction, sunDirection), 0.0), 9.0);
    float offset = 0.2 + 0.6 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float transmission = 1.0;
    float sunshine = 0.0;

    for (int i = 0; i < SCATTER_STEPS; i++) {
      vec3 point = eye + direction * (float(i) + offset) * stepSize;
      float height = max(point.y, 0.0);
      float air = 0.0017 * exp(-height * 0.042);
      float mist = 0.0050 * exp(-height * 0.22);
      float haze = 1.0 - exp(-(air + mist) * stepSize);
      sunshine += transmission * haze * sunlightAt(point);
      transmission *= 1.0 - haze;
    }

    viewNormal /= max(length(viewNormal), 0.00001);
    gl_FragColor = vec4((1.0 - transmission) * 0.58, sunshine * phase * 0.56,
      clamp(-surface.z / hazeRange, 0.0, 1.0), contactShade(surface, viewNormal, offset));
  }
`;

const compositeFragment = `
  varying vec2 screenUV;
  uniform sampler2D sceneColor;
  uniform sampler2D sceneDepth;
  uniform sampler2D scatterMap;
  uniform vec2 scatterSize;
  uniform vec3 mistColor;
  uniform vec3 mistFar;
  uniform vec3 sunlightColor;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform float hazeRange;
  uniform float amount;
  uniform float hkIsoRaw;
  // R15 (game.js window.hkR15): crease AO from the depth buffer + film grade (exposure / S-curve / split tone / olive
  // greens / vignette). 0 = the R14b composite, bit for bit (every R15 term sits behind hkR15 > 0).
  uniform float hkR15;
  uniform float hkR15AO;
  uniform float hkR16;   // R16 (game.js shares R16U in here): near-field crease AO off faces
  uniform vec2 hkR15Proj;
  uniform vec2 hkR15Res;
  #ifdef R28_POST
  // R28 (brief_r28 #2; game.js binds R28KP.post = hkR28 x hkR27 x ... x part switch; define set only when R28_ON at boot, so
  // ?r28=0 compiles the R27 composite text unchanged). Ground fleck suppression + ground highlight shoulder, see main().
  uniform float hkR28;
  uniform vec3 hkR28Up;   // world up in view space (set per frame)
  float r28Lum(vec2 uv) { return dot(texture2D(sceneColor, uv).rgb, vec3(0.2126, 0.7152, 0.0722)); }
  #endif
  #ifdef R29_POST
  // R29 (brief_r29 #1; game.js binds R29KP.grade = hkR29 x hkR28 x ... x part switch; define set only when R29_ON at boot, so
  // ?r29=0 compiles the R28 composite text unchanged; R29_POST always comes with R28_POST = hkR28Up). Grade-curve change on ground.
  uniform float hkR29;
  float r29Lum(vec2 uv) { return dot(texture2D(sceneColor, uv).rgb, vec3(0.2126, 0.7152, 0.0722)); }
  #endif
  #ifdef R30_POST
  // R30 brief_r30 #1 / #2: game.js binds R30KP.deblue -> hkR30 and R30KP.lawn -> hkR30L; the define is set only when R30_ON at boot,
  // so ?r30=0 compiles the R29 composite text unchanged. R30_POST always comes with R29_POST / R28_POST = hkR28Up. Weights in main.
  uniform float hkR30;
  uniform float hkR30L;
  #endif
  #ifdef R31_POST
  // R31 brief_r31: game.js binds R31KP.speck -> hkR31S, R31KP.pale -> hkR31P and R31DBG -> hkR31Dbg (capture weight view only);
  // the define is set only when R31_ON at boot, so ?r31=0 compiles the R30 composite text unchanged. R31_POST always comes with
  // R30_POST / R29_POST / R28_POST (hkR28Up). No R31 block is nested in another round's block.
  uniform float hkR31S;
  uniform float hkR31P;
  uniform float hkR31Dbg;
  float r31Lum(vec2 uv) { return dot(texture2D(sceneColor, uv).rgb, vec3(0.2126, 0.7152, 0.0722)); }
  vec3 r31Pos(vec2 uv) { float z = texture2D(sceneDepth, uv).r; float d = cameraNear * cameraFar / (cameraFar - z * (cameraFar - cameraNear));
    vec2 n = uv * 2.0 - 1.0; return vec3(n.x * d / max(hkR15Proj.x, 1e-4), n.y * d / max(hkR15Proj.y, 1e-4), -d); }
  #endif

  float r15ViewZ(vec2 uv) {
    float z = texture2D(sceneDepth, uv).r;
    return cameraNear * cameraFar / (cameraFar - z * (cameraFar - cameraNear));
  }
  // crease occlusion: a tap pair at +-offset; 1/z is linear across a plane in screen space, so the pair's mean inverse
  // depth equals the centre's on any flat (or grazing) surface and only concave creases - tree / pole / wall / car /
  // body feet on the ground, wall-roof corners, window reveals - read as nearer on average. Range-checked so a
  // foreground silhouette never darkens the far background behind it.
  float r15Crease(float d, vec2 dir, float radius) {
    vec2 off = dir * radius * hkR15Proj / d * 0.5;
    float d1 = r15ViewZ(screenUV + off), d2 = r15ViewZ(screenUV - off);
    float dm = 2.0 / (1.0 / d1 + 1.0 / d2);
    float gap = d - dm;
    float range = 1.0 - smoothstep(radius * 2.5, radius * 5.0, d - min(d1, d2));
    return smoothstep(radius * 0.04, radius * 0.55, gap) * range;
  }
  float r15AO(vec2 uv) {
    float zc = texture2D(sceneDepth, uv).r;
    if (zc >= 1.0) return 1.0;
    float d = cameraNear * cameraFar / (cameraFar - zc * (cameraFar - cameraNear));
    float fade = 1.0 - smoothstep(45.0, 90.0, d);
    // R16 (npc_close faces black): at 2-4 m the 0.38 / 1.25 m tap pairs span a whole head, so hair cards in front of
    // the face read as a deep crease (hair-face gap 3-8 cm >> the 1.5 cm threshold). Near field: AO ramps in over 2.5-8 m.
    fade *= mix(1.0, 0.22 + 0.78 * smoothstep(2.5, 8.0, d), hkR16);
    if (fade <= 0.0) return 1.0;
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 0.785398;
    float occ = 0.0;
    #ifdef R15_COARSE
      for (int i = 0; i < 3; i++) { float a = j + float(i) * 1.047198; occ += r15Crease(d, vec2(cos(a), sin(a)), 0.7); }
      occ /= 3.0;
    #else
      for (int i = 0; i < 4; i++) { float a = j + float(i) * 0.785398; vec2 dir = vec2(cos(a), sin(a));
        occ += r15Crease(d, dir, 0.38) * 0.55 + r15Crease(d, dir, 1.25) * 0.45; }
      occ /= 4.0;
    #endif
    return 1.0 - hkR15AO * clamp(occ * 1.6, 0.0, 1.0) * fade;
  }

  void addSample(vec2 pixel, float bilinear, float depth, float tolerance,
    inout vec3 sum, inout float weightSum) {
    vec4 sampleValue = texture2D(scatterMap, (pixel + 0.5) / scatterSize);
    float offset = abs(sampleValue.b - depth) / tolerance;
    float weight = bilinear * exp(-offset * offset);
    sum += sampleValue.rga * weight;
    weightSum += weight;
  }

  void main() {
    vec4 base = texture2D(sceneColor, screenUV);
    // R14 layer isolation (game.js window.hkIso('id')): flat layer colours straight to the screen, no mist / tone
    // mapping / grading, so the capture can read which layer owns each pixel
    if (hkIsoRaw > 0.5) {
      gl_FragColor = vec4(base.rgb, 1.0);
      #include <colorspace_fragment>
      return;
    }
    #ifdef R28_POST
    // R28 ground fleck suppression (scene-linear, before mist / tone map / grade): on near-horizontal (depth-derived normal .
    // view-space up > ~0.8), low-saturation pixels > 1.5 m away, a pixel brighter than 1.18-1.55 x the SECOND-brightest of 4
    // taps at 1.6 px is pulled to 1.12 x that value. Isolated 1-3 px flecks only: a shadow edge / lit patch keeps >= 2 lit taps
    // and is untouched; saturated pixels (lawn, paint, people) are untouched. Derivatives / taps outside any non-uniform branch.
    float r28W = 0.0;
    if (hkR28 > 0.0) {
      float r28z = texture2D(sceneDepth, screenUV).r;
      float r28d = cameraNear * cameraFar / (cameraFar - r28z * (cameraFar - cameraNear));
      vec2 r28ndc = screenUV * 2.0 - 1.0;
      vec3 r28p = vec3(r28ndc.x * r28d / max(hkR15Proj.x, 1e-4), r28ndc.y * r28d / max(hkR15Proj.y, 1e-4), -r28d);
      vec3 r28n = normalize(cross(dFdx(r28p), dFdy(r28p)) + vec3(0.0, 0.0, 1e-9));
      float r28mx = max(max(base.r, base.g), base.b);
      float r28sa = (r28mx - min(min(base.r, base.g), base.b)) / max(r28mx, 1e-5);
      r28W = smoothstep(0.74, 0.86, abs(dot(r28n, hkR28Up))) * smoothstep(1.2, 1.8, r28d) * (1.0 - smoothstep(0.20, 0.38, r28sa))
        * step(r28z, 0.99999) * hkR28;
      vec2 r28t = 1.6 / max(hkR15Res, vec2(1.0));
      float r28a = r28Lum(screenUV + vec2(r28t.x, 0.0)), r28b = r28Lum(screenUV - vec2(r28t.x, 0.0));
      float r28e = r28Lum(screenUV + vec2(0.0, r28t.y)), r28f = r28Lum(screenUV - vec2(0.0, r28t.y));
      float r28s2 = max(min(max(r28a, r28b), max(r28e, r28f)), max(min(r28a, r28b), min(r28e, r28f)));   // 2nd brightest of 4
      float r28c = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
      float r28k = smoothstep(1.18, 1.55, r28c / max(r28s2, 1e-5)) * r28W;
      base.rgb *= mix(1.0, min(r28c, 1.12 * r28s2) / max(r28c, 1e-5), r28k);
    }
    #endif
    #ifdef R29_POST
    // R29 ground weight r29W (wider than R28's: |N . up| 0.62-0.80, sat < 0.24-0.42, d > 1.0-1.6 m) + scene-linear bright
    // compression toward the LOCAL MEAN (6 taps at 3 px x 0.55 + 6 taps at 7.5 px x 0.45): a ground pixel brighter than
    // 1.04-1.30 x that mean keeps only 40 % of its excess = lit texel patches up to ~15 px lose the 'snow' contrast, not only
    // 1-3 px points. Darker-than-mean pixels untouched here (no halo into shadows); the dark lift is the toe below.
    float r29W = 0.0;
    if (hkR29 > 0.0) {
      float r29z = texture2D(sceneDepth, screenUV).r;
      float r29d = cameraNear * cameraFar / (cameraFar - r29z * (cameraFar - cameraNear));
      vec2 r29ndc = screenUV * 2.0 - 1.0;
      vec3 r29p = vec3(r29ndc.x * r29d / max(hkR15Proj.x, 1e-4), r29ndc.y * r29d / max(hkR15Proj.y, 1e-4), -r29d);
      vec3 r29n = normalize(cross(dFdx(r29p), dFdy(r29p)) + vec3(0.0, 0.0, 1e-9));
      float r29mx = max(max(base.r, base.g), base.b);
      float r29sa = (r29mx - min(min(base.r, base.g), base.b)) / max(r29mx, 1e-5);
      r29W = smoothstep(0.62, 0.80, abs(dot(r29n, hkR28Up))) * smoothstep(1.0, 1.6, r29d) * (1.0 - smoothstep(0.24, 0.42, r29sa))
        * step(r29z, 0.99999) * hkR29;
      vec2 r29t = 1.0 / max(hkR15Res, vec2(1.0));
      float r29m1 = 0.0, r29m2 = 0.0;
      for (int i = 0; i < 6; i++) {
        float r29a = float(i) * 1.0472 + 0.2618;
        vec2 r29dd = vec2(cos(r29a), sin(r29a));
        r29m1 += r29Lum(screenUV + r29dd * 3.0 * r29t);
        r29m2 += r29Lum(screenUV + r29dd * 7.5 * r29t);
      }
      float r29m = r29m1 / 6.0 * 0.55 + r29m2 / 6.0 * 0.45;
      float r29c = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
      float r29r = r29c / max(r29m, 1e-5);
      float r29k = smoothstep(1.04, 1.30, r29r) * r29W;
      base.rgb *= mix(1.0, r29m * (1.0 + (r29r - 1.0) * 0.40) / max(r29c, 1e-5), r29k);
    }
    #endif
    #ifdef R31_POST
    // R31 weights, scene-linear, BEFORE R30's de-blue (the blue cast is the asphalt class test). Ground normal from +-3 px depth
    // taps (R30's 1 px dFdx normal is mostly vertical blades on the tuft-covered lawn: hkR31.dbg(2) shows R30's r30G coverage).
    // r31A (speck, brief_r31 #1) = R30 r30A class: horizontal, >= 0.9 m below the eye, b > r, sat < 0.55-0.75. R29's local-mean
    // compression is gated by sat < 0.24-0.42 here and never reached the sky-lit (still ~0.4 blue) street asphalt; R31 applies the
    // same 12-tap local mean on r31A: brighter than 1.02-1.20 x mean keeps 35 % of the excess (darker pixels untouched).
    // r31G (pale, brief_r31 #2) = ground with green over blue, |N.up| > 0.30-0.55, >= ~0.8 m below the eye; colour test at the end.
    float r31A = 0.0, r31G = 0.0;
    if (hkR31S + hkR31P + hkR31Dbg > 0.0) {
      vec2 r31t = 1.0 / max(hkR15Res, vec2(1.0));
      vec3 r31p = r31Pos(screenUV);
      vec3 r31n = normalize(cross(r31Pos(screenUV + vec2(3.0 * r31t.x, 0.0)) - r31Pos(screenUV - vec2(3.0 * r31t.x, 0.0)),
        r31Pos(screenUV + vec2(0.0, 3.0 * r31t.y)) - r31Pos(screenUV - vec2(0.0, 3.0 * r31t.y))) + vec3(0.0, 0.0, 1e-9));
      float r31u = abs(dot(r31n, hkR28Up)), r31h = dot(r31p, hkR28Up);
      float r31g = smoothstep(1.0, 1.6, -r31p.z) * step(texture2D(sceneDepth, screenUV).r, 0.99999);
      float r31mx = max(max(base.r, base.g), base.b);
      float r31sa = (r31mx - min(min(base.r, base.g), base.b)) / max(r31mx, 1e-5);
      r31A = r31g * smoothstep(0.62, 0.80, r31u) * (1.0 - smoothstep(-0.9, -0.4, r31h))
        * smoothstep(-0.02, 0.06, (base.b - base.r) / max(r31mx, 1e-5)) * (1.0 - smoothstep(0.55, 0.75, r31sa)) * hkR31S;
      r31G = r31g * smoothstep(0.30, 0.55, r31u) * (1.0 - smoothstep(-0.8, -0.4, r31h)) * smoothstep(0.0, 0.06, (base.g - base.b) / max(r31mx, 1e-5));
      if (hkR31S > 0.0) {
        float r31m1 = 0.0, r31m2 = 0.0;
        for (int i = 0; i < 6; i++) {
          float r31a = float(i) * 1.0472 + 0.2618;
          vec2 r31dd = vec2(cos(r31a), sin(r31a));
          r31m1 += r31Lum(screenUV + r31dd * 3.0 * r31t);
          r31m2 += r31Lum(screenUV + r31dd * 7.5 * r31t);
        }
        float r31m = r31m1 / 6.0 * 0.55 + r31m2 / 6.0 * 0.45;
        float r31c = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
        float r31r = r31c / max(r31m, 1e-5);
        base.rgb *= mix(1.0, r31m * (1.0 + (r31r - 1.0) * 0.35) / max(r31c, 1e-5), smoothstep(1.02, 1.20, r31r) * r31A);
      }
    }
    #endif
    #ifdef R30_POST
    // R30 ground weights, own depth normal, taps / derivatives in the uniform branch only: horizontal |N . up| 0.62-0.80, 1.0-1.6 m+
    // away and at least 0.9 m BELOW THE EYE = view-space p . up < -0.4 .. -0.9 m, so car roofs / canopy / porches stay out.
    // r30A = blue-cast ground, b > r and sat < 0.55-0.75: the R29 capture showed asphalt at hue ~217 / sat 0.43, ABOVE the r28W / r29W
    // saturation gates, so the R28 / R29 ground grade never reached it. r30G = green-dominant ground = lawn + grass tufts.
    float r30A = 0.0, r30G = 0.0;
    if (hkR30 + hkR30L > 0.0) {
      float r30z = texture2D(sceneDepth, screenUV).r;
      float r30d = cameraNear * cameraFar / (cameraFar - r30z * (cameraFar - cameraNear));
      vec2 r30ndc = screenUV * 2.0 - 1.0;
      vec3 r30p = vec3(r30ndc.x * r30d / max(hkR15Proj.x, 1e-4), r30ndc.y * r30d / max(hkR15Proj.y, 1e-4), -r30d);
      vec3 r30n = normalize(cross(dFdx(r30p), dFdy(r30p)) + vec3(0.0, 0.0, 1e-9));
      float r30hz = smoothstep(0.62, 0.80, abs(dot(r30n, hkR28Up))) * smoothstep(1.0, 1.6, r30d) * step(r30z, 0.99999)
        * (1.0 - smoothstep(-0.9, -0.4, dot(r30p, hkR28Up)));
      float r30mx = max(max(base.r, base.g), base.b);
      float r30sa = (r30mx - min(min(base.r, base.g), base.b)) / max(r30mx, 1e-5);
      r30A = r30hz * smoothstep(-0.02, 0.06, (base.b - base.r) / max(r30mx, 1e-5)) * (1.0 - smoothstep(0.55, 0.75, r30sa)) * hkR30;
      r30G = r30hz * smoothstep(0.0, 0.08, (base.g - max(base.r, base.b)) / max(r30mx, 1e-5)) * hkR30L;
      float r30l = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 r30c = vec3(r30l) * vec3(1.05, 1.00, 0.90) + (base.rgb - vec3(r30l)) * 0.30;   // warm neutral grey-brown, 30 % own chroma
      r30c = max(r30c * (r30l / max(dot(r30c, vec3(0.2126, 0.7152, 0.0722)), 1e-5)), vec3(0.0));   // same luma
      base.rgb = mix(base.rgb, r30c, r30A * 0.85);
    }
    #endif
    float z = amount > 0.005 ? texture2D(sceneDepth, screenUV).r : 1.0;
    if (z < 1.0) {
      float viewDepth = cameraNear * cameraFar / (cameraFar - z * (cameraFar - cameraNear));
      float depth = min(viewDepth / hazeRange, 1.0);
      float tolerance = 0.004 + depth * 0.08;
      vec2 pixel = screenUV * scatterSize - 0.5;
      vec2 first = floor(pixel);
      vec2 q = fract(pixel);
      vec3 sum = vec3(0.0);
      float weightSum = 0.0;

      // Depth-aware upsampling keeps fog behind nearby buildings and characters.
      addSample(first, (1.0 - q.x) * (1.0 - q.y), depth, tolerance, sum, weightSum);
      addSample(first + vec2(1.0, 0.0), q.x * (1.0 - q.y), depth, tolerance, sum, weightSum);
      addSample(first + vec2(0.0, 1.0), (1.0 - q.x) * q.y, depth, tolerance, sum, weightSum);
      addSample(first + vec2(1.0, 1.0), q.x * q.y, depth, tolerance, sum, weightSum);

      vec3 scatter = amount * sum / max(weightSum, 0.025);
      // R10 (white horizon band): every pixel past the haze range got the same mist + warm sun scatter, a flat pale
      // strip under the sky. Far pixels: mist -30 %, sunlit scatter -60 %, so the far woods / hills keep their value
      // steps and the horizon meets the sky colour instead of a white wall (near haze / depth cue unchanged).
      float hkFar = smoothstep(0.55, 1.0, depth);
      scatter.x *= 1.0 - 0.30 * hkFar;
      scatter.y *= 1.0 - 0.60 * hkFar;
      vec3 shaded = base.rgb * (1.0 - 0.9 * scatter.z);
      // R13 (white band): past the haze range the mist goes to mistFar (game.js: the ground-haze colour, = mistColor at
      // ?band=0 / in the woods), so far land no longer mists up to a value above the far treeline and hills
      base.rgb = mix(shaded, mix(mistColor, mistFar, hkFar), scatter.x) + sunlightColor * scatter.y;
    }
    if (hkR15 > 0.0) base.rgb *= mix(1.0, r15AO(screenUV), hkR15);
    gl_FragColor = base;
    #include <tonemapping_fragment>
    vec3 color = clamp(gl_FragColor.rgb, 0.0, 1.0);
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float lowest = min(color.r, min(color.g, color.b));
    float highest = max(color.r, max(color.g, color.b));
    float headroom = min(lowest / max(luma - lowest, 0.001), (1.0 - highest) / max(highest - luma, 0.001));
    float saturation = min(0.29 * smoothstep(0.018, 0.12, luma), headroom * 0.8);
    #ifdef R30_POST
    saturation *= 1.0 - 0.80 * r30A;   // R30: no R14b saturation boost on the de-blued ground
    #endif
    color += (color - luma) * saturation;
    float contrast = 0.18 * smoothstep(0.016, 0.16, luma);
    #ifdef R29_POST
    contrast *= 1.0 - 0.60 * r29W;   // R29: R14b smoothstep contrast x0.40 on ground (it pushed lit asphalt texels off the dark base)
    #endif
    gl_FragColor.rgb = mix(color, color * color * (3.0 - 2.0 * color), contrast);
    if (hkR15 > 0.0) {
      // R15 grade, on the R14b graded colour (linear, pre-sRGB)
      vec3 g = gl_FragColor.rgb;
      float gl0 = dot(g, vec3(0.2126, 0.7152, 0.0722));
      // greens toward olive / straw (the cartoon lawn), then a global pull-back of saturation
      float gG = g.g - max(g.r, g.b);
      float gm = smoothstep(0.0, 0.06, gG);
      #ifdef R30_POST
      g.g -= gm * gG * 0.42 * (1.0 - 0.60 * r30G);   // R30: lawn keeps 60 % of the green the R15 straw shift took = pale root cause
      g.r += gm * gG * 0.16 * (1.0 - 0.75 * r30G);
      g = mix(vec3(gl0), g, 0.70 + 0.10 * r30G);   // R30: lawn desat 0.70 -> 0.80
      #else
      g.g -= gm * gG * 0.42;
      g.r += gm * gG * 0.16;
      g = mix(vec3(gl0), g, 0.70);   // R15b: 0.80 -> 0.70
      #endif
      // perceptual S-curve: crushed-but-open toe, rolled shoulder, mid contrast up
      vec3 p = sqrt(max(g, 0.0));
      #ifdef R29_POST
      p = mix(p, p * p * (3.0 - 2.0 * p), 0.30 * (1.0 - 0.65 * r29W));   // R29: ground S-curve 0.30 -> 0.105 (local contrast on dark asphalt)
      #else
      p = mix(p, p * p * (3.0 - 2.0 * p), 0.30);   // R15b: 0.42 -> 0.30, the toe crushed the road / faces
      #endif
      p = p * 1.02 - 0.004;   // R15b: open the toe (was * 1.03 - 0.012)
      #ifdef R29_POST
      p = mix(p, p * 0.96 + 0.030, r29W);   // R29: lift dark ground (sqrt space: 0.2 -> 0.222, 0.5 -> 0.51, 0.8 -> 0.798)
      #endif
      g = max(p, 0.0) * max(p, 0.0);
      // split tone: teal shadows, warm amber highlights
      float gl1 = dot(g, vec3(0.2126, 0.7152, 0.0722));
      float hi = smoothstep(0.10, 0.55, sqrt(gl1));
      #ifdef R30_POST
      g *= mix(mix(vec3(0.94, 1.00, 1.04), vec3(1.0), r30A), vec3(1.05, 1.0, 0.92), hi);   // R30: no teal shadow tint on de-blued ground
      #else
      g *= mix(vec3(0.94, 1.00, 1.04), vec3(1.05, 1.0, 0.92), hi);   // R15b: softer (was 0.90/1.07 | 1.07/0.88)
      #endif
      // R15b: S-curve + split tone pushed saturation back UP past R14b; a final pull-back so the net is a real drop
      g = mix(vec3(dot(g, vec3(0.2126, 0.7152, 0.0722))), g, 0.88);
      // vignette (wide, oval, soft)
      vec2 vq = (screenUV - 0.5) * vec2(hkR15Res.x / max(hkR15Res.y, 1.0), 1.0) * 0.82;
      float vig = 1.0 - 0.17 * smoothstep(0.18, 0.78, dot(vq, vq) * 1.6);   // R15b: 0.34 -> 0.17
      g *= vig;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, clamp(g, 0.0, 1.0), hkR15);
    }
    #ifdef R28_POST
    // R28 ground highlight shoulder (display-linear, after the R14b grade + R15 S-curve): above 0.40 the slope is 0.45 on the
    // same low-sat ground pixels only (asphalt / concrete specks no longer clip to paper white); mids / shadows / sky untouched.
    if (hkR28 > 0.0) {
      float r28o = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      float r28h = r28o > 0.40 ? (0.40 + (r28o - 0.40) * 0.45) / r28o : 1.0;
      gl_FragColor.rgb *= mix(1.0, r28h, r28W);
    }
    #endif
    #ifdef R29_POST
    // R29 ground highlight shoulder (display-linear, after R28's): above 0.30 slope 0.40 on r29W pixels = sunlit asphalt / concrete
    // patches (not only flecks) stop reading as paper white; ground medianL (~0.05-0.12 display-linear) is below the knee.
    if (hkR29 > 0.0) {
      float r29o = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      float r29h = r29o > 0.30 ? (0.30 + (r29o - 0.30) * 0.40) / r29o : 1.0;
      gl_FragColor.rgb *= mix(1.0, r29h, r29W);
    }
    #endif
    #ifdef R30_POST
    // R30 lit-lawn knee, display-linear, after R29's shoulder: above 0.22 the slope is 0.40 on r30G pixels = sunlit lawn stops at ~L 140;
    // lawn mids / shadows below the knee untouched, so the lawn does not go dull.
    if (hkR30L > 0.0) {
      float r30o = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      float r30k = r30o > 0.22 ? (0.22 + (r30o - 0.22) * 0.40) / r30o : 1.0;
      gl_FragColor.rgb *= mix(1.0, r30k, r30G);
    }
    #endif
    #ifdef R31_POST
    // R31 pale (brief_r31 #2), display-linear, after R30's lawn knee, on the FINAL colour with the capture's isPale terms (8-bit
    // sRGB luma, HSV sat / hue): the lit yellow-green lawn L 147 / sat 0.33 / hue 76 sits inside the pale window (L > 140, hue
    // 35-80, sat < 0.60). On r31G ground, hue 32-100, L8 > 105-125, sat < 0.58-0.70: (a) luma shoulder above 0.17 slope 0.30
    // (L 147 -> ~124), (b) red toward mid(g, b) = hue ~76 -> ~88 (olive green, not straw), (c) HSV sat kept >= own, capped 0.52
    // (no escape through neon). Below the knee / outside the window / off the mask: unchanged (no global darkening / desat).
    float r31W = 0.0;
    if (hkR31P + hkR31Dbg > 0.0) {
      vec3 r31s = pow(clamp(gl_FragColor.rgb, 0.0, 1.0), vec3(1.0 / 2.2));   // ~sRGB, classification only
      float r31x = max(max(r31s.r, r31s.g), r31s.b);
      float r31q = r31x - min(min(r31s.r, r31s.g), r31s.b);
      float r31S = r31q / max(r31x, 1e-5);
      float r31H = 0.0;
      if (r31q > 1e-5) {
        if (r31x == r31s.g) r31H = 60.0 * ((r31s.b - r31s.r) / r31q + 2.0);
        else if (r31x == r31s.r) r31H = 60.0 * mod((r31s.g - r31s.b) / r31q, 6.0);
        else r31H = 60.0 * ((r31s.r - r31s.g) / r31q + 4.0);
      }
      float r31L8 = dot(r31s, vec3(0.2126, 0.7152, 0.0722)) * 255.0;
      r31W = r31G * smoothstep(28.0, 36.0, r31H) * (1.0 - smoothstep(98.0, 106.0, r31H)) * smoothstep(105.0, 125.0, r31L8)
        * smoothstep(0.10, 0.18, r31S) * (1.0 - smoothstep(0.58, 0.70, r31S)) * hkR31P;   // sat floor: warm grey concrete / sidewalk / de-blued asphalt stay
      if (r31W > 0.0) {
        vec3 r31c = gl_FragColor.rgb;
        float r31o = dot(r31c, vec3(0.2126, 0.7152, 0.0722));
        r31c *= r31o > 0.17 ? (0.17 + (r31o - 0.17) * 0.30) / r31o : 1.0;   // (a)
        vec3 r31v = pow(max(r31c, vec3(0.0)), vec3(1.0 / 2.2));
        r31v.r = mix(r31v.r, min(r31v.r, r31v.b + 0.5 * (r31v.g - r31v.b)), 0.85);   // (b)
        float r31vx = max(max(r31v.r, r31v.g), r31v.b), r31vq = r31vx - min(min(r31v.r, r31v.g), r31v.b);
        float r31S1 = r31vq / max(r31vx, 1e-5), r31St = min(max(r31S1, r31S), 0.52);   // (c)
        r31v = vec3(r31vx) - (vec3(r31vx) - r31v) * (r31St / max(r31S1, 1e-5));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, pow(max(r31v, vec3(0.0)), vec3(2.2)), r31W);
      }
    }
    if (hkR31Dbg > 0.5) {   // capture weight view: red = 1, blue = 0 (1 R31 pale, 2 R30 r30G, 3 R31 speck)
      float r31w = clamp(hkR31Dbg < 1.5 ? r31W : (hkR31Dbg < 2.5 ? r30G : r31A), 0.0, 1.0);
      gl_FragColor.rgb = vec3(r31w, 0.0, 1.0 - r31w) * 0.8;
    }
    #endif
    #include <colorspace_fragment>
  }
`;

export function createForestAtmosphere(renderer) {
  if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has('EXT_color_buffer_float')) {
    return {
      resize() {},
      prepareShaders(daylight, warm) { return warm(); },
      render(scene, camera) { renderer.render(scene, camera); },
      dispose() {},
    };
  }

  const coarse = matchMedia('(pointer: coarse)').matches;
  const colorTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: coarse ? 0 : Math.min(2, renderer.capabilities.maxSamples),
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  const scatterTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: false,
  });
  const trace = new THREE.ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: traceFragment,
    defines: { SCATTER_STEPS: coarse ? 9 : 15 },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      sceneDepth: { value: colorTarget.depthTexture },
      sunDepth: { value: null },
      inverseProjection: { value: new THREE.Matrix4() },
      cameraMatrix: { value: new THREE.Matrix4() },
      shadowMatrix: { value: new THREE.Matrix4() },
      sunDirection: { value: new THREE.Vector3() },
      hazeRange: { value: HAZE_RANGE },
      hasShadow: { value: false },
    },
  });
  const composite = new THREE.ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: compositeFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      sceneColor: { value: colorTarget.texture },
      sceneDepth: { value: colorTarget.depthTexture },
      scatterMap: { value: scatterTarget.texture },
      scatterSize: { value: new THREE.Vector2() },
      mistColor: { value: new THREE.Color('#7c9cb8') },   // R10: was #859fb3, toward the horizon sky blue
      mistFar: { value: new THREE.Color('#7c9cb8') },     // R13: far-end mist (set per frame by game.js)
      sunlightColor: { value: new THREE.Color('#ffdfb1') },
      cameraNear: { value: 0 },
      cameraFar: { value: 0 },
      hazeRange: { value: HAZE_RANGE },
      amount: { value: 0 },
      hkIsoRaw: { value: 0 },   // R14 iso id pass (game.js hkIso)
      hkR15: { value: 0 },      // R15 (game.js hkR15 shares its uniform object in here)
      hkR15AO: { value: 0.45 },   // R15b: 0.62 -> 0.45 (foreground road went black)
      hkR15Proj: { value: new THREE.Vector2(1, 1) },
      hkR15Res: { value: new THREE.Vector2(1, 1) },
      hkR16: { value: 0 },      // R16 (game.js swaps in the shared R16U object)
    },
  });
  if (coarse) composite.defines = { R15_COARSE: 1 };

  const quadGeometry = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(quadGeometry, trace);
  quad.frustumCulled = false;
  const screen = new THREE.Scene();
  screen.add(quad);
  const screenCamera = new THREE.Camera();
  const size = new THREE.Vector2();
  const lightTarget = new THREE.Vector3();

  function resize() {
    renderer.getDrawingBufferSize(size);
    const longest = Math.max(size.x, size.y);
    const sceneScale = Math.min(1, (coarse ? 1600 : 2560) / longest);
    const scatterScale = Math.min(coarse ? 0.31 : 0.42, (coarse ? 440 : 720) / longest);
    colorTarget.setSize(Math.max(1, Math.round(size.x * sceneScale)), Math.max(1, Math.round(size.y * sceneScale)));
    scatterTarget.setSize(Math.max(1, Math.round(size.x * scatterScale)), Math.max(1, Math.round(size.y * scatterScale)));
    composite.uniforms.scatterSize.value.set(scatterTarget.width, scatterTarget.height);
  }

  function prepareShaders(daylight, warm) {
    if (!daylight || renderer.getRenderTarget()) return warm();
    renderer.setRenderTarget(colorTarget);
    try {
      // compileAsync selects the render target's shader variants before polling readiness.
      return warm();
    } finally {
      renderer.setRenderTarget(null);
    }
  }

  function render(scene, camera, sun, daylight, amount) {
    if (!daylight || !camera.isPerspectiveCamera || renderer.getRenderTarget()) {
      renderer.render(scene, camera);
      return;
    }

    resize();
    const autoReset = renderer.info.autoReset;
    try {
      renderer.setRenderTarget(colorTarget);
      renderer.render(scene, camera);
      renderer.info.autoReset = false;

      if (amount > 0.005) {
        const uniforms = trace.uniforms;
        uniforms.inverseProjection.value = camera.projectionMatrixInverse;
        uniforms.cameraMatrix.value = camera.matrixWorld;
        uniforms.sunDirection.value.setFromMatrixPosition(sun.matrixWorld)
          .sub(lightTarget.setFromMatrixPosition(sun.target.matrixWorld)).normalize();
        const shadowMap = renderer.shadowMap.enabled && sun.castShadow && sun.shadow.map;
        uniforms.hasShadow.value = Boolean(shadowMap) && renderer.shadowMap.type !== THREE.VSMShadowMap;
        uniforms.sunDepth.value = uniforms.hasShadow.value ? shadowMap.texture : null;
        uniforms.shadowMatrix.value = sun.shadow.matrix;

        quad.material = trace;
        renderer.setRenderTarget(scatterTarget);
        renderer.render(screen, screenCamera);
      }

      composite.uniforms.cameraNear.value = camera.near;
      composite.uniforms.cameraFar.value = camera.far;
      composite.uniforms.amount.value = amount;
      composite.uniforms.hkR15Proj.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
      composite.uniforms.hkR15Res.value.set(colorTarget.width, colorTarget.height);
      if (composite.uniforms.hkR28Up) composite.uniforms.hkR28Up.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);   // R28
      quad.material = composite;
      renderer.setRenderTarget(null);
      renderer.render(screen, screenCamera);
    } finally {
      renderer.info.autoReset = autoReset;
      renderer.setRenderTarget(null);
    }
  }

  resize();
  return {
    mistColor: composite.uniforms.mistColor.value,
    farMist: composite.uniforms.mistFar.value,
    isoRaw: composite.uniforms.hkIsoRaw,   // R14
    r15: composite.uniforms,               // R15: hkR15 / hkR15AO (game.js swaps in the shared R15U object)
    // R28: game.js calls r28(R28KP.post) once before the first compile when R28_ON (never at ?r28=0 -> R27 composite)
    r28(u) {
      composite.defines = { ...(composite.defines || {}), R28_POST: 1 };
      composite.uniforms.hkR28 = u;
      composite.uniforms.hkR28Up = { value: new THREE.Vector3(0, 1, 0) };
      composite.needsUpdate = true;
      return true;
    },
    r28Info: () => ({ define: !!(composite.defines && composite.defines.R28_POST), k: composite.uniforms.hkR28 ? composite.uniforms.hkR28.value : null }),
    // R29: game.js calls r29(R29KP.grade) once before the first compile when R29_ON (never at ?r29=0 -> R28 composite). R29_POST
    // needs R28_POST (hkR28Up); if R28's hook has not run, it is added here with hkR28 = 0 (R28 terms inert).
    r29(u) {
      if (!composite.uniforms.hkR28) composite.uniforms.hkR28 = { value: 0 };
      if (!composite.uniforms.hkR28Up) composite.uniforms.hkR28Up = { value: new THREE.Vector3(0, 1, 0) };
      composite.defines = { ...(composite.defines || {}), R28_POST: 1, R29_POST: 1 };
      composite.uniforms.hkR29 = u;
      composite.needsUpdate = true;
      return true;
    },
    r29Info: () => ({ define: !!(composite.defines && composite.defines.R29_POST), k: composite.uniforms.hkR29 ? composite.uniforms.hkR29.value : null }),
    // R30: game.js calls r30(R30KP.deblue, R30KP.lawn) once before the first compile when R30_ON (never at ?r30=0 -> R29 composite).
    // R30_POST needs R29_POST / R28_POST; missing R28 / R29 uniforms are added inert (0) here.
    r30(uA, uL) {
      if (!composite.uniforms.hkR28) composite.uniforms.hkR28 = { value: 0 };
      if (!composite.uniforms.hkR28Up) composite.uniforms.hkR28Up = { value: new THREE.Vector3(0, 1, 0) };
      if (!composite.uniforms.hkR29) composite.uniforms.hkR29 = { value: 0 };
      composite.defines = { ...(composite.defines || {}), R28_POST: 1, R29_POST: 1, R30_POST: 1 };
      composite.uniforms.hkR30 = uA;
      composite.uniforms.hkR30L = uL;
      composite.needsUpdate = true;
      return true;
    },
    r30Info: () => ({ define: !!(composite.defines && composite.defines.R30_POST), deblue: composite.uniforms.hkR30 ? composite.uniforms.hkR30.value : null,
      lawn: composite.uniforms.hkR30L ? composite.uniforms.hkR30L.value : null }),
    // R31: game.js calls r31(R31KP.speck, R31KP.pale, R31DBG) once before the first compile when R31_ON (never at ?r31=0 -> R30
    // composite). R31_POST needs R30 / R29 / R28_POST; missing uniforms of those rounds are added inert (0) here.
    r31(uS, uP, uD) {
      for (const k of ['hkR28', 'hkR29', 'hkR30', 'hkR30L']) if (!composite.uniforms[k]) composite.uniforms[k] = { value: 0 };
      if (!composite.uniforms.hkR28Up) composite.uniforms.hkR28Up = { value: new THREE.Vector3(0, 1, 0) };
      composite.defines = { ...(composite.defines || {}), R28_POST: 1, R29_POST: 1, R30_POST: 1, R31_POST: 1 };
      composite.uniforms.hkR31S = uS;
      composite.uniforms.hkR31P = uP;
      composite.uniforms.hkR31Dbg = uD;
      composite.needsUpdate = true;
      return true;
    },
    r31Info: () => ({ define: !!(composite.defines && composite.defines.R31_POST), speck: composite.uniforms.hkR31S ? composite.uniforms.hkR31S.value : null,
      pale: composite.uniforms.hkR31P ? composite.uniforms.hkR31P.value : null, dbg: composite.uniforms.hkR31Dbg ? composite.uniforms.hkR31Dbg.value : null }),
    r33(uniforms) {
      const fragment = buildPost33(composite.fragmentShader);
      if (fragment === null) return false;
      composite.fragmentShader = fragment;
      Object.assign(composite.uniforms, uniforms);
      composite.needsUpdate = true;
      return true;
    },
    r33Info: () => ({
      define: composite.fragmentShader.includes('#define R33_POST'),
      road: composite.uniforms.hkR33Road?.value ?? null,
      pale: composite.uniforms.hkR33?.value ?? null,
      dbg: composite.uniforms.hkR33Dbg?.value ?? null,
    }),
    compositeShader: () => ({ fragmentShader: composite.fragmentShader, defines: { ...(composite.defines || {}) } }),   // R28 selftest / capture audit
    resize,
    prepareShaders,
    render,
    dispose() {
      colorTarget.dispose();
      scatterTarget.dispose();
      quadGeometry.dispose();
      trace.dispose();
      composite.dispose();
    },
  };
}
