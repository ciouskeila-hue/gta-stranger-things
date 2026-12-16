// ===========================================================================
//  HAWKINS WORLD - builds the 3D overworld from hawkins-map.js
//
//    roads      ribbon meshes along the map polylines (asphalt / concrete /
//               gravel / dirt), painted centre and edge lines, cul-de-sacs
//    ground     sidewalks + curbs downtown, parking lots with stalls, decks,
//               the pool, the pond and the flooded quarry
//    buildings  the procedural town comes from game.js buildCity (bodies);
//               this file adds the parts that make them read as buildings:
//               doors, porches, garage doors, storefront glass, awnings,
//               signs, steeple, clock tower
//    landmarks  Wheeler / Byers / police / lab / school / Melvald's / Benny's
//               / library / Harrington / Hopper's trailer get their own group:
//               a procedural stand-in until a hand-built GLB appears in
//               assets/town/manifest.json, which then replaces it in place
//    props      80s cars, mailboxes, utility poles with sagging wires, street
//               lamps, lab fence, signs, goal posts, bleachers, Castle Byers...
//    far woods  one draw call of crossed-card trees with a dithered near fade,
//               so the forest reads to the horizon past the instanced trees
//
//  Static geometry is merged per material into 160 m chunks, so a frame
//  draws a few dozen meshes and the far chunks are frustum culled.
// ===========================================================================
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import * as HM from './hawkins-map.js';
import { RT_UNIFORMS } from './outdoor-rt.js';
import { R15U } from './r15-look.js';   // R15 material layer gate (?r15=0 / window.hkR15)
import { R16U } from './r16-look.js';   // R16 far-woods handoff without screen-door dither (?r16=0 / window.hkR16)

const CHUNK = 160;
const TILE_M = 3.6;

// ---------------------------------------------------------------- geometry accumulation
class Acc {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  add(geo, m, color) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    const col = color || WHITE;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      if (u) this.u.push(u.getX(i), u.getY(i)); else this.u.push(0, 0);
      this.c.push(col.r, col.g, col.b);
    }
  }
  get empty() { return this.p.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
const WHITE = new THREE.Color(1, 1, 1);
const C = hex => new THREE.Color(hex);
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3(), E = new THREE.Euler();
function mat(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  E.set(rx, ry, rz, 'YXZ'); Q.setFromEuler(E); V.set(x, y, z);
  return new THREE.Matrix4().compose(V, Q, new THREE.Vector3(sx, sy, sz));
}
// box with real-metre UVs (TILE_M per texture repeat)
function boxUV(w, h, d, t = TILE_M) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] / t, uv.getY(i) * dims[f][1] / t);
  }
  return g;
}
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1);
const UNIT_CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1);
const UNIT_CONE4 = new THREE.ConeGeometry(0.7071, 1, 4, 1).rotateY(Math.PI / 4);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
const UNIT_SPH = new THREE.SphereGeometry(0.5, 10, 7);

// gable roof (ridge along the longer side), UVs in metres
function gableGeo(w, d, rise) {
  const hw = w / 2, hd = d / 2, pos = [], nrm = [], uv = [], K = 1 / TILE_M;
  const alongX = w >= d;
  const tri = (a, b, c, ua, ub, uc, n) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) nrm.push(...n); uv.push(...ua, ...ub, ...uc); };
  if (alongX) {
    const sl = Math.hypot(hd, rise), L = w * K, R = sl * K;
    const nF = [0, hd / sl, rise / sl], nB = [0, hd / sl, -rise / sl];
    tri([-hw, 0, hd], [hw, 0, hd], [hw, rise, 0], [0, 0], [L, 0], [L, R], nF);
    tri([-hw, 0, hd], [hw, rise, 0], [-hw, rise, 0], [0, 0], [L, R], [0, R], nF);
    tri([hw, 0, -hd], [-hw, 0, -hd], [-hw, rise, 0], [0, 0], [L, 0], [L, R], nB);
    tri([hw, 0, -hd], [-hw, rise, 0], [hw, rise, 0], [0, 0], [L, R], [0, R], nB);
  } else {
    const sl = Math.hypot(hw, rise), L = d * K, R = sl * K;
    const nR = [rise / sl, hw / sl, 0], nL = [-rise / sl, hw / sl, 0];
    tri([hw, 0, hd], [hw, 0, -hd], [0, rise, -hd], [0, 0], [L, 0], [L, R], nR);
    tri([hw, 0, hd], [0, rise, -hd], [0, rise, hd], [0, 0], [L, R], [0, R], nR);
    tri([-hw, 0, -hd], [-hw, 0, hd], [0, rise, hd], [0, 0], [L, 0], [L, R], nL);
    tri([-hw, 0, -hd], [0, rise, hd], [0, rise, -hd], [0, 0], [L, R], [0, R], nL);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function gableEndsGeo(w, d, rise) {
  const hw = w / 2, hd = d / 2, pos = [], nrm = [], uv = [], K = 1 / TILE_M;
  const tri = (a, b, c, n, ax) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) nrm.push(...n); for (const p of [a, b, c]) uv.push(p[ax] * K, p[1] * K); };
  if (w >= d) { tri([hw, 0, hd], [hw, 0, -hd], [hw, rise, 0], [1, 0, 0], 2); tri([-hw, 0, -hd], [-hw, 0, hd], [-hw, rise, 0], [-1, 0, 0], 2); }
  else { tri([-hw, 0, hd], [hw, 0, hd], [0, rise, hd], [0, 0, 1], 0); tri([hw, 0, -hd], [-hw, 0, -hd], [0, rise, -hd], [0, 0, -1], 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// ---------------------------------------------------------------- canvas textures
function canvasTex(w, h, draw, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
function speckle(g, w, h, base, n, lo, hi, a = 0.5) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = lo + Math.random() * (hi - lo);
    g.fillStyle = `rgba(${v | 0},${(v * 0.98) | 0},${(v * 0.94) | 0},${a * Math.random()})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
// ---------------------------------------------------------------- procedural surface detail
// World-space detail layered over the small tiling canvas maps (and over the
// baked textures of the building GLBs): macro tone variation, cracks, crack
// sealant, stains, grime, roughness variation and a derivative bump, so
// asphalt, concrete and walls carry relief instead of a flat base colour.
// Fine features fade with the pixel footprint so nothing shimmers far away.
let DETAIL_COARSE = false;
const DETAIL_DONE = new WeakSet();
// R4 rt (outdoor-rt.js): wall-foot contact AO + soft eave occlusion on facades that carry a
// height span (GLB walls via prepWallDetail); span-less stand-in walls are skipped. 0 at ?rt=0.
const RT_AO_HEAD = 'uniform float rtWallAO;\nuniform float rtEaveAO;\n';
const HK_WALL_RT_AO = `
        float rtAOok = step(0.01, hkSpanY) * (1.0 - smoothstep(0.5, 0.8, hkAN.y));
        diffuseColor.rgb *= 1.0 - rtAOok * (rtWallAO * 0.32 * (1.0 - smoothstep(0.0, 0.075, vHkH))
          + rtEaveAO * 0.12 * smoothstep(0.88, 0.985, vHkH));
`;
const HK_DETAIL_GLSL = `
  float hkHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 hkHash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float hkNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hkHash(i), hkHash(i + vec2(1.0, 0.0)), u.x), mix(hkHash(i + vec2(0.0, 1.0)), hkHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float hkFbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * hkNoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.0; a *= 0.5; }
    return s / 0.9375;
  }
  // distance (in cells) to the nearest Voronoi border: a crack network
  float hkCrack(vec2 p) {
    vec2 i = floor(p), f = fract(p), mr = vec2(0.0), mg = vec2(0.0);
    float md = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)), r = g + hkHash2(i + g) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
    md = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = mg + vec2(float(x), float(y)), r = g + hkHash2(i + g) - f, e = r - mr;
      if (dot(e, e) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(e)));
    }
    return md;
  }
  // derivative bump from a height in metres (view space position and normal)
  vec3 hkBump(vec3 pos, vec3 n, float h) {
    vec3 dpx = dFdx(pos), dpy = dFdy(pos);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    vec3 b = abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return length(b) > 0.0 ? normalize(b) : n;
  }
`;
const HK_DETAIL = {
  asphalt: `
    float aMacro = hkFbm(hkUv * 0.11);
    float aPatch = smoothstep(0.64, 0.70, hkNoise(hkUv * 0.045 + 3.7));
    float aDust = smoothstep(0.62, 0.90, hkFbm(hkUv * 0.42 + 11.0));
    float aOil = smoothstep(0.80, 0.93, hkNoise(hkUv * 0.75 + 5.3)) * hkMid;
    float aGrain = hkNoise(hkUv * 26.0) * 0.6 + hkNoise(hkUv * 61.0) * 0.4;
    vec2 aWarp = hkUv + (vec2(hkNoise(hkUv * 0.9), hkNoise(hkUv * 0.9 + 7.1)) - 0.5) * 0.9;
    float aZone = smoothstep(0.72, 0.88, hkNoise(hkUv * 0.09 + 1.3));
    float aSealZone = smoothstep(0.78, 0.92, hkNoise(hkUv * 0.05 + 20.0));
    float aDist = hkCrack(aWarp * 0.32) / 0.32;
    float aWidth = 0.0022 + hkFw * 0.35;
    float aCrack = (1.0 - smoothstep(0.0, aWidth, aDist)) * aZone * min(1.0, 0.0022 / aWidth + 0.03);
    float aSeal = (1.0 - smoothstep(0.005, 0.012 + hkFw * 0.25, aDist)) * aZone * aSealZone * hkMid;
    #ifndef HK_COARSE
      float aCrocDist = hkCrack(aWarp * 1.7) / 1.7;
      float aCrocW = 0.0014 + hkFw * 0.35;
      float aCroc = (1.0 - smoothstep(0.0, aCrocW, aCrocDist)) * smoothstep(0.88, 0.97, hkNoise(hkUv * 0.16 + 9.0)) * min(1.0, 0.0014 / aCrocW + 0.02);
    #else
      float aCroc = 0.0;
    #endif
    float aCut = max(aCrack, aCroc) * (1.0 - aSeal);
    vec3 aCol = diffuseColor.rgb * mix(0.84, 1.12, aMacro) * mix(1.0, 0.74, aPatch);
    aCol = mix(aCol, aCol * vec3(1.05, 1.05, 1.04), aDust * 0.25 * (1.0 - aCut) * (1.0 - aSeal));   // neutral dust, never on cracks
    aCol = mix(aCol, vec3(0.012, 0.012, 0.013), aOil * 0.5);
    aCol *= mix(1.0, mix(0.82, 1.16, aGrain), hkFine);
    aCol = mix(aCol, vec3(0.006, 0.006, 0.007), aSeal * 0.8);
    aCol *= 1.0 - aCut * 0.70;   // cracks only darken
    diffuseColor.rgb = aCol;
    hkHeight = (aGrain - 0.5) * 0.0016 * hkFine - aCut * 0.00015;   // R2: crack/seal relief ~0 so the bump cannot rim-light them
    hkRough = mix(1.0, 0.86, aPatch) * mix(1.0, 0.6, aOil) * mix(1.0, 1.04, aSeal) * mix(0.93, 1.04, aGrain) * mix(1.0, 1.10, aCut);   // sealant matte: no sun glint
  `,
  concrete: `
    float cMacro = hkFbm(hkUv * 0.23 + 4.0);
    float cDirt = smoothstep(0.50, 0.85, hkFbm(hkUv * 0.6 + 2.0));
    float cRust = smoothstep(0.78, 0.92, hkNoise(hkUv * 1.1 + 8.0)) * hkMid;
    float cPit = hkNoise(hkUv * 34.0) * 0.5 + hkNoise(hkUv * 85.0) * 0.5;
    vec2 cWarp = hkUv + (vec2(hkNoise(hkUv * 1.3 + 2.0), hkNoise(hkUv * 1.3 + 9.0)) - 0.5) * 0.5;
    float cDist = hkCrack(cWarp * 0.55) / 0.55;
    float cWidth = 0.002 + hkFw * 0.5;
    float cCrack = (1.0 - smoothstep(0.0, cWidth, cDist)) * smoothstep(0.58, 0.80, hkNoise(hkUv * 0.18 + 6.0)) * min(1.0, 0.002 / cWidth + 0.12);
    float cSide = 1.0 - smoothstep(0.55, 0.85, hkAN.y);   // curb / slab sides
    // expansion joints on the slab grid (UVs are in slab units) and a dusty curb foot
    #ifdef USE_UV
      vec2 cJf = abs(fract(vHkUv + 0.5) - 0.5);
      vec2 cJw = max(fwidth(vHkUv), vec2(1e-4));
      vec2 cJl = (1.0 - smoothstep(-cJw, cJw, cJf - 0.008)) * min(vec2(1.0), 0.016 / cJw);
      float cJoint = max(cJl.x, cJl.y) * hkMid;
      float cFoot = cSide * (1.0 - smoothstep(0.0, 0.06, vHkUv.y));
    #else
      float cJoint = 0.0, cFoot = 0.0;
    #endif
    vec3 cCol = diffuseColor.rgb * mix(0.86, 1.08, cMacro);
    cCol = mix(cCol, cCol * vec3(0.74, 0.72, 0.66), cDirt * 0.5);
    cCol = mix(cCol, cCol * vec3(0.62, 0.60, 0.55), cSide * 0.55);
    cCol = mix(cCol, cCol * vec3(0.92, 0.82, 0.66), cFoot * 0.5);
    cCol = mix(cCol, cCol * vec3(1.0, 0.80, 0.62), cRust * 0.35);
    cCol *= mix(1.0, mix(0.88, 1.08, cPit), hkFine);
    cCol *= (1.0 - cCrack * 0.45) * (1.0 - cJoint * 0.58);
    diffuseColor.rgb = cCol;
    hkHeight = (cPit - 0.5) * 0.0012 * hkFine - cCrack * 0.0006 - cJoint * 0.0006;
    hkRough = mix(0.90, 1.05, cMacro) * mix(1.0, 0.92, cDirt);
  `,
  wall: `
    float wSide = 1.0 - smoothstep(0.55, 0.85, hkAN.y);
    float wTone = hkFbm(hkUv * vec2(0.35, 0.5) + 2.0);
    float wStreak = hkNoise(vec2(hkUv.x * 2.4, hkUv.y * 0.22)) * 0.7 + hkNoise(vec2(hkUv.x * 7.0, hkUv.y * 0.6)) * 0.3;
    float wFall = hkSpanY > 0.0 ? mix(0.35, 1.0, smoothstep(0.15, 0.92, vHkH)) : 1.0;   // streaks run down from eaves/sills and fade
    float wStain = smoothstep(0.50, 0.80, wStreak) * smoothstep(0.30, 0.66, hkNoise(hkUv * 0.25 + 1.0)) * wSide * wFall;
    float wBase = hkSpanY > 0.0 ? (1.0 - smoothstep(0.0, 0.12, vHkH)) * wSide : 0.0;
    wBase *= 0.65 + 0.35 * hkNoise(hkUv * vec2(3.0, 9.0));
    float wPore = hkNoise(hkUv * 40.0);
    vec3 wCol = diffuseColor.rgb * mix(0.92, 1.06, wTone);
    wCol = mix(wCol, wCol * vec3(0.66, 0.64, 0.60), wStain * 0.55);
    wCol = mix(wCol, wCol * vec3(0.58, 0.53, 0.46), wBase * 0.66);
    // dark unsaturated facade texels (panes, shutters): faint sky sheen, stronger at grazing angles
    float wSat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
    float wPane = (1.0 - smoothstep(0.06, 0.15, hkL)) * (1.0 - smoothstep(0.025, 0.06, wSat)) * wSide * hkMid;
    vec3 wView = normalize(cameraPosition - hkP);
    float wFres = pow(1.0 - clamp(abs(dot(wView, normalize(vHkN))), 0.0, 1.0), 3.0);
    float wSheen = (0.22 + 0.78 * wFres) * mix(0.55, 1.0, hkNoise(vec2(hkUv.x * 0.7 + hkUv.y * 0.5, 3.0)));
    // R3 windows: grey-white frames with a dark inner lip, sky-gradient glass (light top, dark bottom)
    // with a slanted sheen, a slow per-window interior tint, and a faint AO streak under sills.
    float wTrim = smoothstep(0.58, 0.80, hkL) * (1.0 - smoothstep(0.05, 0.12, wSat)) * wSide;
    float wNearDark = 0.0, wNearLite = 0.0, wTopLite = 0.0, wBotLite = 0.0, wSillAbove = 0.0;
    #if defined(USE_MAP) && !defined(HK_COARSE) && __VERSION__ >= 300
      vec2 wTs = 1.0 / vec2(textureSize(map, 0));
      vec2 wSy = vec2(dFdx(hkP.y), dFdy(hkP.y));
      vec2 wUp = dFdx(vMapUv) * wSy.x + dFdy(vMapUv) * wSy.y;   // texture direction of world up
      wUp = dot(wUp, wUp) > 1e-14 ? normalize(wUp) : vec2(0.0, -1.0);
      vec3 wLw = vec3(0.2126, 0.7152, 0.0722);
      float wL0 = dot(texture2D(map, vMapUv + vec2(wTs.x * 3.0, 0.0)).rgb, wLw);
      float wL1 = dot(texture2D(map, vMapUv - vec2(wTs.x * 3.0, 0.0)).rgb, wLw);
      float wL2 = dot(texture2D(map, vMapUv + vec2(0.0, wTs.y * 3.0)).rgb, wLw);
      float wL3 = dot(texture2D(map, vMapUv - vec2(0.0, wTs.y * 3.0)).rgb, wLw);
      wNearDark = 1.0 - smoothstep(0.05, 0.14, min(min(wL0, wL1), min(wL2, wL3)));
      wNearLite = smoothstep(0.50, 0.75, max(max(wL0, wL1), max(wL2, wL3)));
      float wLu = dot(texture2D(map, vMapUv + wUp * wTs * 8.0).rgb, wLw);
      float wLd = dot(texture2D(map, vMapUv - wUp * wTs * 8.0).rgb, wLw);
      float wLs = dot(texture2D(map, vMapUv + wUp * wTs * 14.0).rgb, wLw);
      wTopLite = smoothstep(0.50, 0.75, wLu);
      wBotLite = smoothstep(0.50, 0.75, wLd);
      wSillAbove = max(smoothstep(0.55, 0.80, wLu), smoothstep(0.55, 0.80, wLs) * 0.6);
    #endif
    float wFrame = wTrim * (1.0 - wPane);
    wCol *= mix(1.0, mix(0.94, 0.85, wNearDark), wFrame);   // frames grey-white, not paper white
    wCol *= 1.0 - wFrame * wNearDark * 0.18;                // dark inner lip against the glass
    float wGrad = clamp(0.5 + 0.5 * (wTopLite - wBotLite) + (hkNoise(vec2(hkUv.x * 0.5, hkUv.y * 1.3)) - 0.5) * 0.3, 0.0, 1.0);
    vec3 wSkyRef = mix(vec3(0.045, 0.055, 0.065), vec3(0.24, 0.29, 0.35), wGrad) * (0.85 + 0.3 * wFres);
    float wDiagT = fract((hkUv.x + hkUv.y) * 0.42 + hkNoise(hkUv * 0.2) * 0.5);
    float wDiag = smoothstep(0.0, 0.05, wDiagT) * (1.0 - smoothstep(0.09, 0.20, wDiagT));
    float wRoom = smoothstep(0.60, 0.86, hkNoise(hkUv * 0.33 + 21.0));
    vec3 wInside = mix(vec3(0.075, 0.060, 0.042), vec3(0.11, 0.095, 0.075), hkNoise(hkUv * 0.21 + 4.0)) * wRoom;
    vec3 wGlass = (wSkyRef + wInside * 0.8 + vec3(0.05, 0.055, 0.06) * wDiag) * (1.0 - wNearLite * 0.30);
    wCol = mix(wCol, wGlass, wPane * mix(0.30, 0.70, wSheen));
    wCol *= 1.0 - (1.0 - wTrim) * (1.0 - wPane) * wSillAbove * 0.16 * mix(0.6, 1.0, hkNoise(vec2(hkUv.x * 6.0, hkUv.y * 0.8)));
    // R11 Tripo atlas windows: the baked panes are cool light-grey texels (texel b - r ~ 0.10 linear: 192,192,208 /
    // 192,208,208 sRGB, measured on house_colonial / ranch / capecod) inside neutral white trim, so they read as white
    // sticker grids. The texel is recovered from the tinted colour factor (TRIPO_TINTED lerps material.color to the wall
    // paint), so painted siding never keys as glass. Panes -> dark glass with a street / sky reflection gradient, a
    // deterministic per-window interior (dark room / blinds / curtain, fixed facade cell hash, no time term), an inner
    // frame shadow on the pane edge and a dark reveal line on the trim next to it (reads as frame depth).
    vec3 wTex = diffuseColor.rgb / max(diffuse, vec3(0.02));
    // R12 far houses (LOD1 past 70 m): at mip 3-5 a 512 atlas averages each pane with its white trim and the UV-island
    // neighbours, so b - r falls under the 0.022 key and the far panes stayed white grids. The key relaxes with
    // distance (siding of all five tinted house atlases is neutral or warm, b - r <= 0, measured offline).
    float wFarD = smoothstep(45.0, 100.0, distance(cameraPosition, hkP));
    float wTPane = hkSpanY > 0.0 ? smoothstep(mix(0.022, 0.010, wFarD), mix(0.06, 0.032, wFarD), wTex.b - wTex.r) * smoothstep(0.14, 0.30, dot(wTex, vec3(0.2126, 0.7152, 0.0722))) * wSide : 0.0;
    float wTPaneN = 0.0, wTPaneMin = 1.0;
    #if defined(USE_MAP) && !defined(HK_COARSE) && __VERSION__ >= 300
      if (hkSpanY > 0.0) {
        vec2 wTs2 = 4.0 / vec2(textureSize(map, 0));
        for (int i = 0; i < 4; i++) {
          vec2 o = i == 0 ? vec2(wTs2.x, 0.0) : i == 1 ? vec2(-wTs2.x, 0.0) : i == 2 ? vec2(0.0, wTs2.y) : vec2(0.0, -wTs2.y);
          vec3 t = texture2D(map, vMapUv + o).rgb;
          float c = smoothstep(0.022, 0.06, t.b - t.r) * smoothstep(0.14, 0.30, dot(t, vec3(0.2126, 0.7152, 0.0722)));
          wTPaneN = max(wTPaneN, c); wTPaneMin = min(wTPaneMin, c);
        }
      }
    #endif
    vec3 wTRv = reflect(-wView, normalize(vHkN));
    vec3 wTSky = mix(vec3(0.030, 0.036, 0.040), vec3(0.15, 0.18, 0.22), smoothstep(-0.05, 0.55, wTRv.y));
    wTSky = mix(wTSky, vec3(0.035, 0.042, 0.030), (1.0 - smoothstep(0.02, 0.22, wTRv.y)) * 0.7);   // houses / trees across the street
    wTSky *= 0.8 + 0.5 * wFres;
    float wTH = hkAN.x > hkAN.z ? hkP.z : hkP.x;
    vec2 wTCell = floor(vec2(wTH / 1.5, hkP.y / 2.7));
    float wTRoll = hkHash(wTCell + 41.0);
    vec3 wTGlass = wTSky * mix(1.0, 0.5, step(wTRoll, 0.28));                                     // dark room
    float wTSlat = mix(0.5, step(0.5, fract(hkP.y / 0.07)), hkFine);
    wTGlass = mix(wTGlass, vec3(0.30, 0.29, 0.26) * mix(0.72, 1.0, wTSlat), step(0.28, wTRoll) * step(wTRoll, 0.40) * 0.55);   // blinds
    vec3 wTCurt = mix(vec3(0.20, 0.17, 0.12), vec3(0.17, 0.16, 0.14), hkHash(wTCell + 7.0)) * (0.82 + 0.18 * sin(wTH * 23.0));
    wTGlass = mix(wTGlass, wTCurt, step(0.66, wTRoll) * 0.7);                                       // curtains
    wTGlass *= 1.0 - (1.0 - wTPaneMin) * 0.35 * hkMid;                                              // frame shadow on the pane edge
    wCol = mix(wCol, wTGlass, wTPane * 0.92);
    wCol *= 1.0 - (1.0 - wTPane) * wTPaneN * 0.32 * hkMid;                                          // dark reveal on the trim
    // R11 soffit: wall texels just under this material's eave line (hkEaveH, prepWallDetail) sit in the overhang shadow
    float wSoffit = hkEaveH > 0.0 ? smoothstep(hkEaveH - 0.07, hkEaveH - 0.005, vHkH) * (1.0 - step(hkEaveH + 0.01, vHkH)) * wSide : 0.0;
    wCol *= 1.0 - wSoffit * 0.30;
    // sloped roof texels of the baked GLBs: tone variation and down-slope algae streaks
    float wRoof = hkSpanY > 0.0 ? smoothstep(0.35, 0.55, hkAN.y) * (1.0 - smoothstep(0.93, 0.99, hkAN.y)) : 0.0;
    float wRH = hkAN.x > hkAN.z ? hkP.z : hkP.x;
    float wRStreak = smoothstep(0.52, 0.84, hkNoise(vec2(wRH * 1.6, hkP.y * 0.5)));
    // R3 shingles: courses every 0.15 m of rise (~0.3 m along a 30 deg slope), faded by the course
    // coordinate's own footprint; tab tones, per-house hue, ridge darkening, moss and water marks (no bump)
    float wRRow = hkP.y / 0.15;
    float wRVis = 1.0 - smoothstep(0.22, 0.55, fwidth(wRRow));
    float wRCourse = (1.0 - smoothstep(0.0, 0.38, fract(wRRow))) * wRVis;
    float wRTab = hkHash(vec2(floor(wRH / 0.42 + floor(wRRow) * 0.5), floor(wRRow)));
    vec3 wRHue = mix(vec3(0.93, 0.95, 1.03), vec3(1.07, 1.00, 0.90), hkHash(floor(hkP.xz / 18.0) + 3.0));
    float wRRidge = hkSpanY > 0.0 ? smoothstep(0.955, 0.995, vHkH) : 0.0;
    float wRMoss = smoothstep(0.60, 0.84, hkFbm(hkP.xz * 0.55 + 7.0));
    vec3 wRCol = wCol * wRHue * mix(0.74, 1.10, hkFbm(hkP.xz * 0.45 + 3.0));
    wRCol *= (1.0 - wRCourse * 0.34) * mix(1.0, mix(0.84, 1.10, wRTab), wRVis);
    wRCol *= 1.0 - wRRidge * 0.28;
    wRCol = mix(wRCol, wRCol * vec3(0.82, 0.90, 0.70), wRMoss * 0.40);
    wRCol = mix(wRCol, wRCol * vec3(0.76, 0.78, 0.72), wRStreak * 0.6 * mix(0.45, 1.0, hkMid));
    // R11 roofs (read as flat brown card at street distance): a 0.6 m course band that survives where the 0.15 m
    // courses fade, mottled replacement-shingle patches, tab grain, sun-facing / away slope contrast, eave + ridge AO
    float wRBandC = hkP.y / 0.6;
    float wRBand = (1.0 - smoothstep(0.0, 0.22, fract(wRBandC))) * (1.0 - smoothstep(0.35, 0.9, fwidth(wRBandC)));
    float wRPatch = hkHash(floor(vec2(wRH / 1.3, hkP.y / 0.45)) + 13.0);
    wRCol *= (1.0 - wRBand * 0.16) * mix(0.90, 1.08, wRPatch);
    wRCol *= mix(1.0, mix(0.90, 1.06, hkNoise(vec2(wRH * 2.4, wRRow))), wRVis);
    float wRFace = 0.5;
    #if NUM_DIR_LIGHTS > 0
      {
        vec3 hkSunW = inverseTransformDirection(directionalLights[0].direction, viewMatrix);
        wRFace = 0.5 + 0.5 * dot(normalize(hkSunW.xz + vec2(1e-4)), normalize(normalize(vHkN).xz + vec2(1e-4)));
      }
    #endif
    // R12 far roofs (still one flat card on the far house rows): slope contrast grows with distance, a per-roof value
    // step (9 m world cells) and a wider eave / ridge band that keep reading once courses / tabs are sub-pixel
    wRCol *= mix(mix(0.84, 0.74, wFarD), mix(1.10, 1.14, wFarD), wRFace);
    wRCol *= mix(1.0, mix(0.86, 1.10, hkHash(floor(hkP.xz / 9.0) + 29.0)), wFarD);
    float wREave = hkEaveH > 0.0 ? 1.0 - smoothstep(0.0, mix(0.045, 0.10, wFarD), vHkH - hkEaveH) : 0.0;
    float wRRidgeF = hkSpanY > 0.0 ? smoothstep(0.90, 0.985, vHkH) * wFarD : 0.0;
    wRCol *= (1.0 - wREave * 0.38) * (1.0 - wRRidge * 0.14) * (1.0 - wRRidgeF * 0.22);
    wCol = mix(wCol, wRCol, wRoof);
    // R12 far walls: sub-pixel trim / sticker panes / white boards average into a pale grid brighter than the fogged
    // street; neutral bright wall texels step down with distance (saturated paint untouched)
    float wFarLum = dot(wCol, vec3(0.2126, 0.7152, 0.0722));
    float wFarSat = max(wCol.r, max(wCol.g, wCol.b)) - min(wCol.r, min(wCol.g, wCol.b));
    wCol *= 1.0 - wFarD * wSide * (1.0 - wRoof) * smoothstep(0.30, 0.62, wFarLum) * (1.0 - smoothstep(0.05, 0.15, wFarSat)) * 0.22;
    diffuseColor.rgb = wCol;
    // albedo-derived relief: mortar joints / board shadows sink, plus fine pores
    hkHeight = (-hkL * 0.006 + (wPore - 0.5) * 0.0008 * hkFine) * hkMid - wTPane * 0.0025 * hkMid;   // R11 panes sit back
    hkRough = mix(0.94, 1.05, wTone) * mix(1.0, 0.9, wStain) * mix(1.0, 0.62, wPane) * mix(1.0, 0.40, wTPane);
  `,
  roof: `
    // gable UVs run up-slope from the eave in tile units: shingle courses, tab tones, dark eave lip
    float rSlope = (1.0 - smoothstep(0.96, 0.995, hkAN.y)) * smoothstep(0.3, 0.5, hkAN.y);
    float rM = vHkUv.y * ${TILE_M.toFixed(2)};
    float rRow = rM / 0.14;
    float rH = hkAN.x > hkAN.z ? hkP.z : hkP.x;
    float rTab = hkHash(vec2(floor(rH / 0.34 + floor(rRow) * 0.5), floor(rRow)));
    float rLine = (1.0 - smoothstep(0.0, 0.22, fract(rRow))) * hkMid * rSlope;
    float rEave = (1.0 - smoothstep(0.0, 0.5, rM)) * rSlope;
    float rStreak = smoothstep(0.60, 0.90, hkNoise(vec2(rH * 1.8, rM * 0.25))) * rSlope;
    vec3 rCol = diffuseColor.rgb * mix(0.84, 1.08, hkFbm(hkP.xz * 0.35 + 5.0));
    rCol *= mix(1.0, mix(0.86, 1.10, rTab), hkMid * rSlope);
    rCol *= (1.0 - rLine * 0.28) * (1.0 - rEave * 0.30);
    rCol = mix(rCol, rCol * vec3(0.78, 0.80, 0.74), rStreak * 0.35);
    // R11: 0.56 m band + replacement patches that survive distance, slope contrast, heavier eave lip
    float rBandC = rM / 0.56;
    float rBand = (1.0 - smoothstep(0.0, 0.2, fract(rBandC))) * (1.0 - smoothstep(0.3, 0.9, fwidth(rBandC))) * rSlope;
    float rPatch = hkHash(floor(vec2(rH / 1.2, rM / 0.42)) + 13.0);
    rCol *= (1.0 - rBand * 0.15) * mix(1.0, mix(0.90, 1.08, rPatch), rSlope);
    float rFace = 0.5;
    #if NUM_DIR_LIGHTS > 0
      {
        vec3 hkSunW = inverseTransformDirection(directionalLights[0].direction, viewMatrix);
        rFace = 0.5 + 0.5 * dot(normalize(hkSunW.xz + vec2(1e-4)), normalize(normalize(vHkN).xz + vec2(1e-4)));
      }
    #endif
    rCol *= mix(1.0, mix(0.84, 1.10, rFace), rSlope);
    rCol *= 1.0 - (1.0 - smoothstep(0.0, 0.7, rM)) * rSlope * 0.14;
    diffuseColor.rgb = rCol;
    hkHeight = (-rLine * 0.004 + (rTab - 0.5) * 0.002 * hkMid * rSlope);
    hkRough = mix(0.92, 1.05, rTab);
  `,
  glass: `
    // vertical panes: faint sky gradient + fresnel; bright lamp / lit-shop glass untouched
    vec3 gV = normalize(cameraPosition - hkP);
    float gFres = pow(1.0 - clamp(abs(dot(gV, normalize(vHkN))), 0.0, 1.0), 3.0);
    float gBand = hkNoise(vec2((hkUv.x + hkUv.y * 0.6) * 0.7, 0.0));
    float gVert = (1.0 - smoothstep(0.4, 0.6, hkAN.y)) * (1.0 - step(0.5, hkL));
    vec3 gSky = mix(vec3(0.16, 0.20, 0.24), vec3(0.42, 0.50, 0.58), gFres);
    diffuseColor.rgb = mix(diffuseColor.rgb, gSky * mix(0.75, 1.1, gBand), gVert * (0.18 + 0.4 * gFres));
    // R11: deterministic per-window interior (fixed facade cell hash): dark room / curtain
    float gRoll = hkHash(floor(vec2((hkAN.x > hkAN.z ? hkP.z : hkP.x) / 1.4, hkP.y / 2.7)) + 41.0);
    diffuseColor.rgb *= mix(1.0, 0.55, step(gRoll, 0.3) * gVert);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.17, 0.12) * (0.85 + 0.15 * sin(hkP.x * 23.0 + hkP.z * 23.0)), step(0.72, gRoll) * gVert * 0.6);
  `,
  shoulder: `
    float sOuter = clamp((abs(vHkUv.x) - vHkUv.y) / max(1.0 - vHkUv.y, 0.001), 0.0, 1.0);
    float sN = hkNoise(hkP.xz * 1.4 + 3.0) * 0.6 + hkNoise(hkP.xz * 5.5) * 0.4;
    hkClip = step(0.25 + 0.75 * sN, sOuter);
    float sGrit = hkNoise(hkP.xz * 30.0);
    float sPebble = step(0.8, hkHash(floor(hkP.xz * 18.0))) * hkFine;
    vec3 sSoil = mix(vec3(0.070, 0.056, 0.040), vec3(0.125, 0.105, 0.080), hkNoise(hkP.xz * 2.3));
    vec3 sCol = mix(vec3(0.040, 0.040, 0.042), sSoil, smoothstep(0.0, 0.45, sOuter + (sN - 0.5) * 0.4));
    sCol *= mix(1.0, mix(0.8, 1.18, sGrit), hkFine);
    sCol = mix(sCol, vec3(0.20, 0.19, 0.17), sPebble * 0.6);
    float sTuft = smoothstep(0.55, 0.80, hkNoise(hkP.xz * 3.1 + 9.0)) * smoothstep(0.2, 0.9, sOuter);
    sCol = mix(sCol, vec3(0.10, 0.115, 0.05), sTuft * 0.55);
    diffuseColor.rgb = sCol;
    hkHeight = ((sGrit - 0.5) * 0.003 + sPebble * 0.002) * hkFine;
  `,
};
// R15 (brief_r15 #3, "road flat / dark, houses toy-like"): a second layer on top of each kind, all behind hkR15 (0 = R14b
// exactly). asphalt: oxidised-grey lift + sun-bleached / damp swaths, rectangular utility-cut patches with a sealed rim,
// light aggregate speckle, cracks that survive mid distance; concrete: water stains, moss in joints / cracks, gum spots,
// curb-face grime; wall: long rain runs from sills / eaves, per-facade tone drift, foundation splash; roof: moss /
// lichen on the lee slopes, deeper course shadows, stronger tab and sun / lee contrast; glass: reflected sky gradient
// with a dark reflected treeline and a sharper fresnel.
const HK_R15 = {
  asphalt: `
    if (hkR15 > 0.0) {
      vec3 r15c = diffuseColor.rgb;
      float r15Sw = hkFbm(hkUv * 0.035 + 31.0);
      r15c = mix(r15c, r15c * vec3(1.24, 1.22, 1.19) + vec3(0.010), 0.8) * mix(0.80, 1.15, r15Sw);
      vec2 r15Cs = vec2(4.5, 2.6);
      vec2 r15Fr = fract(hkUv / r15Cs);
      vec2 r15In = step(vec2(0.18, 0.22), r15Fr) * step(r15Fr, vec2(0.78, 0.70));
      float r15Patch = r15In.x * r15In.y * step(0.82, hkHash(floor(hkUv / r15Cs) + 71.0)) * hkMid;
      vec2 r15E = min(r15Fr - vec2(0.18, 0.22), vec2(0.78, 0.70) - r15Fr) * r15Cs;
      float r15Rim = r15Patch * (1.0 - smoothstep(0.0, 0.05 + hkFw * 0.4, min(r15E.x, r15E.y)));
      r15c = mix(r15c, diffuseColor.rgb * 0.80, r15Patch * 0.85);
      r15c = mix(r15c, vec3(0.010), r15Rim * 0.7);
      float r15Ag = step(0.88, hkHash(floor(hkUv * 38.0))) * hkFine;
      r15c *= 1.0 + r15Ag * 0.40;
      r15c *= 1.0 - aCut * 0.25;
      diffuseColor.rgb = mix(diffuseColor.rgb, r15c, hkR15);
    }
  `,
  concrete: `
    if (hkR15 > 0.0) {
      vec3 r15c = diffuseColor.rgb;
      float r15St = smoothstep(0.55, 0.85, hkFbm(hkUv * 0.9 + 40.0));
      r15c *= mix(1.0, 0.78, r15St);
      r15c = mix(r15c, r15c * vec3(0.66, 0.76, 0.52), clamp(cJoint * 0.7 + cCrack * 0.5, 0.0, 1.0));
      float r15Gum = step(0.94, hkHash(floor(hkUv * 9.0) + 3.0)) * hkFine * (1.0 - cSide);
      r15c *= 1.0 - r15Gum * 0.4;
      r15c = mix(r15c, r15c * vec3(0.60, 0.56, 0.50), cSide * 0.35);
      diffuseColor.rgb = mix(diffuseColor.rgb, r15c, hkR15);
    }
  `,
  wall: `
    if (hkR15 > 0.0) {
      vec3 r15c = diffuseColor.rgb;
      float r15H = hkSpanY > 0.0 ? vHkH : 0.5;
      float r15Run = hkNoise(vec2(hkUv.x * 3.1 + 5.0, hkUv.y * 0.12)) * 0.65 + hkNoise(vec2(hkUv.x * 11.0, hkUv.y * 0.5)) * 0.35;
      float r15Rain = smoothstep(0.55, 0.85, r15Run) * wSide * (1.0 - wPane) * smoothstep(0.08, 0.85, r15H);
      r15c *= 1.0 - r15Rain * 0.24;
      r15c *= mix(0.90, 1.06, hkFbm(hkUv * 0.08 + 13.0));
      float r15Base = hkSpanY > 0.0 ? 1.0 - smoothstep(0.0, 0.09, vHkH) : 0.0;
      r15c = mix(r15c, r15c * vec3(0.60, 0.56, 0.48), r15Base * 0.75 * wSide);
      diffuseColor.rgb = mix(diffuseColor.rgb, r15c, hkR15);
    }
  `,
  roof: `
    if (hkR15 > 0.0) {
      vec3 r15c = diffuseColor.rgb;
      float r15Moss = smoothstep(0.55, 0.85, hkFbm(vec2(rH * 0.5, rM * 0.9) + 50.0)) * rSlope * (1.0 - rFace * 0.6);
      r15c = mix(r15c, r15c * vec3(0.72, 0.80, 0.58), r15Moss * 0.55);
      r15c *= 1.0 - rLine * 0.22 - rBand * 0.12;
      float r15Tab = hkHash(vec2(floor(rH / 0.34 + floor(rRow) * 0.5), floor(rRow)) + 7.0);
      r15c *= mix(1.0, mix(0.80, 1.14, r15Tab), hkMid * rSlope * 0.8);
      r15c *= mix(1.0, mix(0.80, 1.12, rFace), rSlope);
      diffuseColor.rgb = mix(diffuseColor.rgb, r15c, hkR15);
    }
  `,
  glass: `
    if (hkR15 > 0.0) {
      vec3 r15c = diffuseColor.rgb;
      vec3 r15R = reflect(-gV, normalize(vHkN));
      vec3 r15Sky = mix(vec3(0.30, 0.34, 0.38), vec3(0.55, 0.62, 0.70), smoothstep(-0.05, 0.5, r15R.y));
      float r15Tree = 1.0 - smoothstep(0.02, 0.16 + 0.1 * hkNoise(vec2(atan(r15R.z, r15R.x) * 8.0, 0.0)), r15R.y);
      r15Sky = mix(r15Sky, vec3(0.05, 0.06, 0.045), r15Tree * 0.85);
      r15c = mix(r15c, r15Sky, gVert * (0.22 + 0.5 * gFres));
      diffuseColor.rgb = mix(diffuseColor.rgb, r15c, hkR15);
    }
  `,
};
function surfaceDetail(material, kind, { minY = 0, spanY = 0, eaveH = 0 } = {}) {
  if (!material || DETAIL_DONE.has(material)) return material;
  DETAIL_DONE.add(material);
  const coarse = DETAIL_COARSE;
  const min = { value: minY }, span = { value: spanY }, eave = { value: eaveH };   // R11 eave: roof foot, 0..1 of span (0 = none)
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey;
  const head = 'uniform float hkSpanY;\nvarying vec3 vHkPos;\nvarying vec3 vHkN;\nvarying float vHkH;\nvarying vec2 vHkUv;\n';
  material.onBeforeCompile = function (sh, renderer) {
    prev.call(this, sh, renderer);
    if (sh.vertexShader.includes('vHkPos')) return;   // a cloned material may carry it already
    sh.uniforms.hkMinY = min; sh.uniforms.hkSpanY = span; sh.uniforms.hkEaveH = eave;
    sh.uniforms.rtWallAO = RT_UNIFORMS.rtWallAO; sh.uniforms.rtEaveAO = RT_UNIFORMS.rtEaveAO;
    sh.uniforms.hkR15 = R15U;   // R15
    sh.vertexShader = 'uniform float hkMinY;\n' + head + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 hkW = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        hkW = instanceMatrix * hkW;
      #endif
      hkW = modelMatrix * hkW;
      vHkPos = hkW.xyz;
      vHkN = mat3(modelMatrix) * objectNormal;
      vHkH = (position.y - hkMinY) / max(hkSpanY, 0.001);
      #ifdef USE_UV
        vHkUv = uv;
      #else
        vHkUv = vec2(0.0);
      #endif
      `);
    sh.fragmentShader = (coarse ? '#define HK_COARSE\n' : '') + 'uniform float hkEaveH;\nuniform float hkR15;\n' + head + RT_AO_HEAD + HK_DETAIL_GLSL + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 hkP = vHkPos;
        vec3 hkAN = abs(normalize(vHkN));
        vec2 hkUv = hkAN.y > 0.7 ? hkP.xz : (hkAN.x > hkAN.z ? hkP.zy : hkP.xy);
        float hkFw = length(fwidth(hkUv));
        float hkFine = 1.0 - smoothstep(0.006, 0.035, hkFw);
        float hkMid = 1.0 - smoothstep(0.03, 0.16, hkFw);
        float hkL = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        float hkHeight = 0.0, hkRough = 1.0, hkClip = 0.0;
        ${HK_DETAIL[kind]}
        ${HK_R15[kind] || ''}
        ${kind === 'wall' ? HK_WALL_RT_AO : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * hkRough, 0.05, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = hkBump(-vViewPosition, normal, hkHeight);
        if (hkClip > 0.5) discard;`);
  };
  material.customProgramCacheKey = function () { return prevKey.call(this) + '|hk-r12-' + kind + (coarse ? '-c' : '') + '|r15'; };
  material.needsUpdate = true;
  return material;
}
// building GLBs: opaque, non-metal facade materials get the wall detail;
// hkSpan is the material's local height range so ground grime sits at the base
function prepWallDetail(scene) {
  const spans = new Map();
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || !m.isMeshStandardMaterial || m.transparent || m.metalness > 0.5 || /glass|window/i.test(m.name || '')) continue;
      const s = spans.get(m) || { lo: Infinity, hi: -Infinity };
      s.lo = Math.min(s.lo, bb.min.y); s.hi = Math.max(s.hi, bb.max.y);
      spans.set(m, s);
    }
  });
  // R11 eave line per material: area-weighted 25th percentile of the sloped (roof) triangles' lowest corner, as a
  // fraction of the material's height span (0 = no roof found, eave / soffit AO off). Local space, so the Tripo
  // placement scale does not matter.
  const roofTris = new Map();
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const g = o.geometry, P = g.attributes.position, I = g.index;
    const groups = g.groups && g.groups.length ? g.groups : [{ start: 0, count: I ? I.count : P.count, materialIndex: 0 }];
    for (const gr of groups) {
      const m = mats[gr.materialIndex || 0];
      if (!spans.has(m)) continue;
      let r = roofTris.get(m); if (!r) { r = { list: [], total: 0, all: 0 }; roofTris.set(m, r); }
      for (let k = gr.start; k + 2 < gr.start + gr.count; k += 3) {
        const a = I ? I.getX(k) : k, b = I ? I.getX(k + 1) : k + 1, c = I ? I.getX(k + 2) : k + 2;
        va.fromBufferAttribute(P, a); vb.fromBufferAttribute(P, b); vc.fromBufferAttribute(P, c);
        e1.subVectors(vb, va); e2.subVectors(vc, va); e1.cross(e2);
        const area = e1.length() * 0.5; if (area <= 0) continue;
        r.all += area;
        const ny = Math.abs(e1.y) / (area * 2);
        if (ny > 0.35 && ny < 0.93) { r.list.push([Math.min(va.y, vb.y, vc.y), area]); r.total += area; }
      }
    }
  });
  for (const [m, s] of spans) {
    const spanY = Math.max(0.001, s.hi - s.lo);
    let eaveH = 0;
    const r = roofTris.get(m);
    if (r && r.total > r.all * 0.03) {
      r.list.sort((p, q) => p[0] - q[0]);
      let acc = 0; for (const [y, a] of r.list) { acc += a; if (acc >= r.total * 0.25) { eaveH = (y - s.lo) / spanY; break; } }
      if (!(eaveH > 0.2 && eaveH < 0.95)) eaveH = 0;
    }
    m.userData.hkSpan = { minY: s.lo, spanY, eaveH };
    surfaceDetail(m, 'wall', m.userData.hkSpan);
  }
}
// R11 memory: LOD1 GLBs (shown past 70 m) ship their own full-size atlases. Downscale every map of a far-only scene
// to maxPx (canvas copy, source ImageBitmap closed). Near LOD0 untouched. Returns the bytes saved (RGBA + mips).
const LOD1_TEX_MAX = 512;
// R11: phone (coarse pointer) texture caps; desktop keeps every near-view size
// R12: ?mobile=1 forces the phone path on a desktop browser (capture probe: vehicle / scene texture MB)
const MOBILE_Q = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mobile') === '1';
const COARSE_TEX = MOBILE_Q || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
// building mobile cap: on by default on the phone path (COARSE_TEX); ?bldcap=0 = off even on mobile (A/B), ?bldcap=1 = on on desktop
const BLD_Q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('bldcap') : null;
const BLD_CAP = BLD_Q === '0' ? false : BLD_Q === '1' ? true : COARSE_TEX;
// veh = bytes saved vs the desktop caps; vehDesk = vehicle GPU bytes at desktop caps; vehGpu = actually uploaded
// bld* = same for building GLBs (Tripo + town landmarks, LOD0 + LOD1): bld = bytes saved vs desktop behaviour, bldN = shrunk
// or dropped, bldDrop = normal maps dropped, bldDesk = GPU bytes at desktop behaviour, bldGpu = actually uploaded, bldCap = on
export const TEX_SAVINGS = { lod1: 0, n: 0, veh: 0, vehN: 0, vehDrop: 0, vehDesk: 0, vehGpu: 0, mobile: COARSE_TEX, mobileQuery: MOBILE_Q,
  bld: 0, bldN: 0, bldDrop: 0, bldDesk: 0, bldGpu: 0, bldCap: BLD_CAP };
function shrinkFarTextures(root, maxPx) {
  const done = new Set();
  let saved = 0;
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
        const t = m[k];
        if (!t || !t.image || done.has(t)) continue;
        done.add(t);
        const img = t.image, w = img.width, h = img.height;
        if (!(w > maxPx || h > maxPx) || typeof document === 'undefined') continue;
        const sc = maxPx / Math.max(w, h);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        if (img.close) img.close();
        t.image = c; t.needsUpdate = true;
        saved += (w * h - c.width * c.height) * 4 * 4 / 3;
        TEX_SAVINGS.n++;
      }
    }
  });
  TEX_SAVINGS.lod1 += saved;
  return saved;
}
// building mobile cap (mirrors the vehicle phone policy in loadVehicleGLBs): map / emissiveMap max 512, ORM
// (roughness / metalness / ao) max 256, normalMap dropped (flat shading normal). lod1 = far-only LOD scene.
// Desktop (cap off): lod1 -> exactly shrinkFarTextures(root, LOD1_TEX_MAX), LOD0 -> untouched; only the bld stats are tallied.
// Refs are collected first and grouped per texture object: a texture used ONLY as normalMap is dropped from every
// material; one shared with another slot is kept, capped at its most permissive non-normal slot (512 beats 256).
// LOD1 map stays 512 with shrinkFarTextures' rounding, so swapFarAtlas' size check still matches the baked far jpg.
// TEX_SAVINGS.lod1 / n keep their meaning (native -> desktop LOD1 512 savings) on both paths; bld = desktop -> actual.
const BLD_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
function capBuildingTextures(root, lod1) {
  const refs = new Map();   // texture -> { slots: Set<slot>, uses: [material, slot][] }
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      for (const k of BLD_SLOTS) {
        const t = m[k];
        if (!t || !t.image) continue;
        let r = refs.get(t);
        if (!r) refs.set(t, r = { slots: new Set(), uses: [] });
        r.slots.add(k); r.uses.push([m, k]);
      }
    }
  });
  const B = (w, h) => w * h * 16 / 3;
  const fit = (w, h, lim) => {   // same rounding as shrinkFarTextures
    if (!(w > lim || h > lim)) return [w, h];
    const sc = lim / Math.max(w, h);
    return [Math.max(1, Math.round(w * sc)), Math.max(1, Math.round(h * sc))];
  };
  const desk = (w, h) => (lod1 ? fit(w, h, LOD1_TEX_MAX) : [w, h]);
  if (!BLD_CAP) {
    const dims = [];
    for (const t of refs.keys()) dims.push([t, t.image.width, t.image.height]);
    const saved = lod1 ? shrinkFarTextures(root, LOD1_TEX_MAX) : 0;
    for (const [t, w, h] of dims) {
      if (!w || !h) continue;
      const [dw, dh] = desk(w, h);
      TEX_SAVINGS.bldDesk += B(dw, dh);
      TEX_SAVINGS.bldGpu += B(t.image.width, t.image.height);
    }
    return saved;
  }
  // a source image can back several texture objects (GLTFLoader shares an image across samplers): close it only
  // once no texture in this scene still reads it
  const imgUsers = new Map();
  for (const t of refs.keys()) imgUsers.set(t.image, (imgUsers.get(t.image) || 0) + 1);
  const release = img => {
    const n = imgUsers.get(img) - 1;
    imgUsers.set(img, n);
    if (n <= 0 && img.close) img.close();
  };
  const canCanvas = typeof document !== 'undefined';
  let saved = 0;
  for (const [t, r] of refs) {
    const img = t.image, w = img.width, h = img.height;
    if (!w || !h) continue;
    const [dw, dh] = desk(w, h), deskB = B(dw, dh);
    TEX_SAVINGS.bldDesk += deskB;
    if (lod1 && (dw !== w || dh !== h)) { TEX_SAVINGS.lod1 += B(w, h) - deskB; TEX_SAVINGS.n++; }
    if (r.slots.size === 1 && r.slots.has('normalMap')) {
      for (const [m, k] of r.uses) { m[k] = null; m.needsUpdate = true; }
      release(img);
      t.dispose();
      TEX_SAVINGS.bld += deskB; TEX_SAVINGS.bldN++; TEX_SAVINGS.bldDrop++;
      saved += deskB;
      continue;
    }
    let lim = 0;
    for (const k of r.slots) if (k !== 'normalMap') lim = Math.max(lim, k === 'map' || k === 'emissiveMap' ? 512 : 256);
    if (lod1) lim = Math.min(lim, LOD1_TEX_MAX);
    const [cw, ch] = canCanvas ? fit(w, h, lim) : [w, h];
    if (cw !== w || ch !== h) {
      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      c.getContext('2d').drawImage(img, 0, 0, cw, ch);
      release(img);
      t.image = c; t.needsUpdate = true;
    }
    const gpuB = B(cw, ch);
    TEX_SAVINGS.bldGpu += gpuB;
    if (gpuB < deskB) { TEX_SAVINGS.bld += deskB - gpuB; TEX_SAVINGS.bldN++; saved += deskB - gpuB; }
  }
  return saved;
}
// R13 far-house atlas (item 2, far windows = white grid / roofs = flat brown): the LOD1 base-colour atlas is swapped for a
// pre-baked far version (web/far-atlas.js via combat_overhaul/outdoor_aaa/far_atlas_r13.mjs --write ->
// assets/models/buildings/far/<variant>_lod1_far.jpg): dark per-pane glass, grey frames / trim, pale siding toned toward
// mid-grey, roof courses / tabs / mottling / per-slope value step, gutters filled. Baked offline (0.1-1.5 s per atlas on
// the main thread otherwise). LOD1 only (shown past 70 m); LOD0 atlases untouched. ?faratlas=0 = R12 atlas (A/B).
const FAR_ATLAS = typeof location === 'undefined' || new URLSearchParams(location.search).get('faratlas') !== '0';
export const FAR_ATLAS_STATS = { on: FAR_ATLAS, swapped: 0, skipped: 0, missing: 0, files: [] };
if (typeof window !== 'undefined') window.__farAtlas = FAR_ATLAS_STATS;
async function swapFarAtlas(root, glbUrl) {
  if (!FAR_ATLAS || typeof Image === 'undefined') return;
  const mm = /([^/]+)_lod1\.glb$/.exec(glbUrl || '');
  if (!mm || !glbUrl.includes('/models/buildings/')) { FAR_ATLAS_STATS.skipped++; return; }   // baked set = the Tripo buildings only (town landmarks keep theirs, no 404)
  const maps = new Set();
  root.traverse(o => { if (o.isMesh && o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.map) maps.add(m.map); });
  if (maps.size !== 1) { FAR_ATLAS_STATS.skipped++; return; }   // the bake assumes the one-mesh / one-atlas Tripo LOD1
  const t = [...maps][0], url = glbUrl.replace(/[^/]+_lod1\.glb$/, 'far/' + mm[1] + '_lod1_far.jpg');
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const old = t.image;
    if (old && old.width && (img.width !== old.width || img.height !== old.height)) { FAR_ATLAS_STATS.skipped++; return; }   // UV-space bake: size must match
    if (old && old.close) old.close();
    t.image = img; t.needsUpdate = true;
    FAR_ATLAS_STATS.swapped++; FAR_ATLAS_STATS.files.push(mm[1]);
  } catch (e) { FAR_ATLAS_STATS.missing++; }   // no baked file: keep the shipped atlas
}
const TEX = {};
function textures() {
  if (TEX.asphalt) return TEX;
  TEX.asphalt = canvasTex(256, 256, (g, w, h) => {
    speckle(g, w, h, '#3b3d40', 6000, 30, 90);
    g.strokeStyle = 'rgba(0,0,0,.32)'; g.lineWidth = 1;
    for (let i = 0; i < 9; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 50; y += (Math.random() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(20,20,22,${0.08 + Math.random() * 0.1})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 30, 6 + Math.random() * 16, Math.random() * 3, 0, 6.3); g.fill(); }
  });
  TEX.concrete = canvasTex(256, 256, (g, w, h) => {
    speckle(g, w, h, '#a19e95', 4000, 120, 190, 0.35);
    g.strokeStyle = 'rgba(60,58,52,.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 1); g.lineTo(w, 1); g.moveTo(1, 0); g.lineTo(1, h); g.stroke();
  });
  TEX.gravel = canvasTex(256, 256, (g, w, h) => { speckle(g, w, h, '#857b66', 9000, 70, 200, 0.7); });
  TEX.dirt = canvasTex(256, 256, (g, w, h) => {
    speckle(g, w, h, '#6b563c', 5000, 50, 150, 0.45);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(40,30,18,${Math.random() * 0.25})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 6 + Math.random() * 20, 4 + Math.random() * 10, Math.random() * 3, 0, 6.3); g.fill(); }
  });
  TEX.chain = canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(170,172,168,1)'; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.moveTo(-w / 2, h / 2); g.lineTo(w / 2, -h / 2); g.moveTo(w / 2, h * 1.5); g.lineTo(w * 1.5, h / 2); g.stroke();
  });
  TEX.trees = canvasTex(1024, 512, drawTreeAtlas, { repeat: false });
  return TEX;
}
// Far-wood impostor atlas: four broadleaf crowns (no conifers) in 256x512
// cells. Each crown is built from lobes lit from the upper right, with a darker
// under-crown, sky gaps, limbs and a ragged leaf fringe, so the crossed cards
// read as rounded trees instead of flat discs. Seeded, so it is stable.
function drawTreeAtlas(g) {
  g.clearRect(0, 0, 1024, 512);
  let seed = 0x2f6b3a91;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const blob = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); };
  const SUN = [0.62, -0.78];   // canvas space: up and to the right
  const crown = (cell, pal, { top, base, rx, lobes: nLobes, gaps }) => {
    const ox = cell * 256, cx = ox + 128, cy = (top + base) / 2, ry = (base - top) / 2;
    // trunk and limbs
    g.fillStyle = '#2a2017';   // R3 darker trunks
    g.beginPath(); g.moveTo(cx - 10, 512); g.lineTo(cx - 5, base - 20); g.lineTo(cx + 5, base - 20); g.lineTo(cx + 11, 512); g.closePath(); g.fill();
    g.strokeStyle = '#281e16'; g.lineCap = 'round';
    const limbs = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1, y0 = base - 10 - rnd() * 50;
      const x1 = cx + side * (20 + rnd() * rx * 0.7), y1 = cy - ry * (0.1 + rnd() * 0.6);
      limbs.push([cx, y0, x1, y1]);
      g.lineWidth = 6 - i * 0.6; g.beginPath(); g.moveTo(cx, y0); g.quadraticCurveTo(cx + side * 8, (y0 + y1) / 2, x1, y1); g.stroke();
    }
    // lobes, lower ones first so the upper ones overlap them
    const lobes = [];
    for (let i = 0; i < nLobes; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.62, r = (0.30 + rnd() * 0.22) * Math.min(rx, ry);
      const x = Math.max(ox + 10 + r, Math.min(ox + 246 - r, cx + Math.cos(a) * d * rx));
      const y = Math.max(10 + r, cy + Math.sin(a) * d * ry);
      lobes.push({ x, y, r });
    }
    lobes.sort((p, q) => q.y - p.y);
    for (const L of lobes) {
      for (let k = 0; k < 26; k++) {   // shadowed body with a ragged rim
        const a = rnd() * 6.283, d = L.r * (0.75 + rnd() * 0.3);
        blob(L.x + Math.cos(a) * d, L.y + Math.sin(a) * d, L.r * (0.14 + rnd() * 0.16), pal[0]);
      }
      blob(L.x, L.y, L.r * 0.9, pal[0]);
      const n = Math.round(L.r * 2.4);   // leaf clusters, lighter toward the sun
      for (let k = 0; k < n; k++) {
        const a = rnd() * 6.283, d = Math.sqrt(rnd()) * L.r * 0.92, px = Math.cos(a) * d, py = Math.sin(a) * d;
        const lit = (px * SUN[0] + py * SUN[1]) / L.r + (rnd() - 0.5) * 0.5;
        blob(L.x + px, L.y + py, 2.5 + rnd() * 5.5, lit > 0.45 ? pal[3] : lit > 0.05 ? pal[2] : lit > -0.4 ? pal[1] : pal[0]);
      }
    }
    for (let k = 0; k < 160; k++) {   // single leaf clumps past the lobe outlines
      const L = lobes[(rnd() * lobes.length) | 0], a = rnd() * 6.283, d = L.r * (0.95 + rnd() * 0.25);
      const x = L.x + Math.cos(a) * d, y = L.y + Math.sin(a) * d;
      if (x < ox + 4 || x > ox + 252 || y < 4) continue;
      blob(x, y, 1.4 + rnd() * 2.6, Math.cos(a) * SUN[0] + Math.sin(a) * SUN[1] > 0.3 ? pal[2] : pal[1]);
    }
    // under-crown shadow, inner occlusion and a warm sun-side lift (leaves only)
    g.save(); g.globalCompositeOperation = 'source-atop';
    const grad = g.createLinearGradient(0, top, 0, base);
    grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(0.55, 'rgba(8,10,4,0.12)'); grad.addColorStop(1, 'rgba(8,10,4,0.42)');
    g.fillStyle = grad; g.fillRect(ox, 0, 256, base + 30);
    const rad = g.createRadialGradient(cx + rx * 0.25, cy - ry * 0.3, 4, cx, cy, Math.max(rx, ry) * 1.05);
    rad.addColorStop(0, 'rgba(255,240,190,0.10)'); rad.addColorStop(0.6, 'rgba(0,0,0,0)'); rad.addColorStop(1, 'rgba(0,0,0,0.18)');
    g.fillStyle = rad; g.fillRect(ox, 0, 256, base + 30);
    g.restore();
    // sky gaps through the crown, then twigs showing inside them
    g.save(); g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < gaps; k++) {
      const a = rnd() * 6.283, d = 0.35 + rnd() * 0.45;
      blob(cx + Math.cos(a) * d * rx * 0.85, cy + Math.sin(a) * d * ry * 0.8, 3 + rnd() * 7, '#000');
    }
    g.restore();
    g.strokeStyle = 'rgba(34,26,18,0.9)';
    for (const [x0, , x1, y1] of limbs) {
      g.lineWidth = 2.2; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 + (x1 - x0) * 0.25 + (rnd() - 0.5) * 20, y1 - 18 - rnd() * 26); g.stroke();
    }
  };
  // two greens (cells 0/1), the turning olive (2) and the rust crown (3)
  crown(0, ['#26301a', '#3a4a22', '#55652e', '#76833f'], { top: 22, base: 330, rx: 112, lobes: 9, gaps: 6 });
  crown(1, ['#222c18', '#34431f', '#4c5c2a', '#6a7838'], { top: 14, base: 312, rx: 98, lobes: 8, gaps: 5 });
  crown(2, ['#3c3a1c', '#58542a', '#776e34', '#988c46'], { top: 30, base: 336, rx: 114, lobes: 9, gaps: 7 });
  crown(3, ['#4a301a', '#6c4424', '#8f5c2c', '#b07c3a'], { top: 26, base: 328, rx: 108, lobes: 9, gaps: 7 });
}

// ---------------------------------------------------------------- signs atlas
function makeSignAtlas(list) {
  const cols = 2, cw = 512, ch = 64;
  const rows = Math.ceil(list.length / cols);
  const H = 64 * Math.max(1, rows);
  const index = new Map();
  const tex = canvasTex(cols * cw, THREE.MathUtils.ceilPowerOfTwo(H), (g) => {
    list.forEach((s, i) => {
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      g.fillStyle = s.bg || '#f1ead8'; g.fillRect(x, y, cw, ch);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, cw - 4, ch - 4);
      g.fillStyle = s.fg || '#2a1e18';
      let size = 40;
      g.font = `bold ${size}px ${s.font || 'Georgia, "Times New Roman", serif'}`;
      while (g.measureText(s.text).width > cw - 30 && size > 14) { size -= 2; g.font = `bold ${size}px ${s.font || 'Georgia, serif'}`; }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(s.text, x + cw / 2, y + ch / 2 + 2);
      index.set(s.key, i);
    });
  }, { repeat: false });
  tex.userData = { cols, rows: tex.image.height / ch, index };
  return tex;
}
function signUV(tex, key) {
  const { cols, rows, index } = tex.userData;
  const i = index.get(key) ?? 0;
  const u0 = (i % cols) / cols, u1 = u0 + 1 / cols;
  const r = Math.floor(i / cols);
  const v1 = 1 - r / rows, v0 = v1 - 1 / rows;
  return [u0, v0, u1, v1];
}
function signPlane(tex, key) {
  const g = UNIT_PLANE.clone();
  const [u0, v0, u1, v1] = signUV(tex, key);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
  return g;
}

// ---------------------------------------------------------------- car models
const CAR_COLORS = ['#6a1f24', '#22304e', '#c8b894', '#5a3a26', '#2f4a32', '#7f8f9c', '#e6e2d6', '#b08a2c',
  '#3a3a3c', '#a88456', '#eeeeea', '#5e1a22', '#b09048', '#1e2022', '#2a2c30'];
function carGeo(model) {
  const acc = new Acc();
  const body = WHITE, glass = C('#1b2328'), tyre = C('#151515'), chrome = C('#b8b8b4'), red = C('#8a1a14'), lamp = C('#e8e4c8');
  const box = (w, h, d, x, y, z, col) => acc.add(UNIT_BOX, mat(x, y, z, 0, w, h, d), col);
  const wheel = (x, z, r = 0.33) => acc.add(UNIT_CYL, mat(x, r, z, 0, r * 2, 0.22, r * 2, 0, Math.PI / 2), tyre);
  let L = 4.9, Wd = 1.82;
  if (model === 'bus') {
    L = 11; Wd = 2.45;
    box(Wd, 2.3, L, 0, 1.75, 0, body); box(Wd + 0.02, 0.8, L - 2.6, 0, 2.3, 0.6, glass); box(Wd + 0.04, 0.12, L, 0, 1.3, 0, C('#1a1a1a'));
    box(Wd * 0.9, 0.6, 1.8, 0, 0.95, -L / 2 - 0.5, body); box(Wd * 0.85, 0.55, 0.06, 0, 1.75, -L / 2 - 0.02, glass);
    for (const z of [-3.6, 3.4]) { wheel(-Wd / 2 + 0.1, z, 0.5); wheel(Wd / 2 - 0.1, z, 0.5); }
    return { geo: acc.build(), L: L + 1.4, W: Wd };
  }
  if (model === 'pinto') { L = 4.2; Wd = 1.7; }
  if (model === 'bmw') { L = 4.4; Wd = 1.66; }
  if (model === 'van') { L = 4.9; Wd = 1.95; }
  if (model === 'blazer') { L = 4.7; Wd = 1.95; }
  const tall = model === 'blazer' || model === 'van' ? 0.25 : 0;
  box(Wd, 0.6 + tall, L, 0, 0.62 + tall / 2, 0, body);                         // lower body
  box(Wd + 0.04, 0.12, L + 0.06, 0, 0.42, 0, chrome);                          // bumper band
  box(Wd * 0.7, 0.1, 0.05, 0, 0.75 + tall / 2, L / 2 + 0.01, chrome);           // grille
  for (const s of [-1, 1]) {
    box(0.32, 0.14, 0.05, s * (Wd / 2 - 0.25), 0.78 + tall / 2, L / 2 + 0.02, lamp);
    box(0.32, 0.14, 0.05, s * (Wd / 2 - 0.25), 0.78 + tall / 2, -L / 2 - 0.02, red);
  }
  const top = 0.92 + tall;
  if (model === 'truck') {
    box(Wd * 0.92, 0.55, 1.5, 0, top + 0.27, 0.55, glass); box(Wd * 0.94, 0.06, 1.6, 0, top + 0.56, 0.55, body);
    box(0.08, 0.4, 2.0, -Wd / 2 + 0.04, top + 0.2, -1.2, body); box(0.08, 0.4, 2.0, Wd / 2 - 0.04, top + 0.2, -1.2, body); box(Wd, 0.4, 0.08, 0, top + 0.2, -2.2, body);
  } else if (model === 'van') {
    box(Wd * 0.98, 0.95, L * 0.8, 0, top + 0.47, -0.35, body); box(Wd + 0.01, 0.45, L * 0.5, 0, top + 0.55, 0.2, glass);
    box(Wd * 0.9, 0.5, 0.06, 0, top + 0.4, L * 0.4 - 0.35 + 0.02, glass);
  } else {
    const back = model === 'wagon' || model === 'blazer' ? 0.75 : model === 'pinto' ? 0.62 : 0.5;
    const len = L * back, off = model === 'wagon' || model === 'blazer' ? -L * 0.1 : -L * 0.06;
    box(Wd * 0.9, 0.5, len, 0, top + 0.25, off, glass);
    box(Wd * 0.92, 0.06, len + 0.06, 0, top + 0.52, off, model === 'blazer' ? C('#efe9dc') : body);
    for (const s of [-1, 1]) box(0.06, 0.5, 0.1, s * Wd * 0.45, top + 0.25, off + len / 2 - 0.05, body);
  }
  const wz = L / 2 - 0.85;
  for (const z of [-wz, wz]) { wheel(-Wd / 2 + 0.08, z); wheel(Wd / 2 - 0.08, z); }
  return { geo: acc.build(), L, W: Wd };
}

// ---------------------------------------------------------------- main builder
export function buildHawkins(scene, opts) {
  const { renderer, surfaceY = () => 0, coarse = false, wallSurface, roofSurface, buildingRoot } = opts;
  const T = textures();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const k of ['asphalt', 'concrete', 'gravel', 'dirt']) T[k].anisotropy = aniso;
  const root = new THREE.Group(); root.name = 'Hawkins layout'; scene.add(root);
  const colliders = [];
  const collide = (x0, z0, x1, z1, h, y = 0) => colliders.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), h, y });
  const collideRot = (x, z, L, Wd, rot, h, y = 0) => {
    const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
    const hx = (Wd * c + L * s) / 2, hz = (Wd * s + L * c) / 2;
    collide(x - hx, z - hz, x + hx, z + hz, h, y);
  };

  // ---- materials ----
  const decal = (map, order, color = 0xffffff) => {
    const m = new THREE.MeshStandardMaterial({ map, color, roughness: 0.95, metalness: 0, vertexColors: true,
      polygonOffset: true, polygonOffsetFactor: -2 - order, polygonOffsetUnits: -4 - order * 2, depthWrite: false });
    m.userData.order = order;
    return m;
  };
  const MAT = {
    dirt: decal(T.dirt, 1), gravel: decal(T.gravel, 2), asphalt: decal(T.asphalt, 3), concrete: decal(T.concrete, 4),
    line: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16, depthWrite: false }),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }),
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.35 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.55 }),
    walk: new THREE.MeshStandardMaterial({ map: T.concrete, vertexColors: true, roughness: 0.92 }),
    chain: new THREE.MeshStandardMaterial({ map: T.chain, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6, color: 0xbfc2c0 }),
    water: new THREE.MeshStandardMaterial({ color: 0x1a2a2c, roughness: 0.22, metalness: 0.0, transparent: true, opacity: 0.95 }),
    pool: new THREE.MeshStandardMaterial({ color: 0x3f8aa0, roughness: 0.05, metalness: 0.1 }),
  };
  MAT.line.userData.order = 8;
  // procedural world-space detail over the tiling canvas maps
  DETAIL_COARSE = coarse;
  surfaceDetail(MAT.asphalt, 'asphalt');
  surfaceDetail(MAT.concrete, 'concrete');
  surfaceDetail(MAT.walk, 'concrete');
  surfaceDetail(MAT.glass, 'glass');
  // frayed gravel / soil shoulder under the asphalt edge (asphalt draws over it)
  MAT.shoulder = surfaceDetail(decal(T.dirt, 2), 'shoulder'); // map only to define USE_UV; shader writes absolute colour

  // ---- chunked accumulators ----
  const accs = new Map();
  const acc = (key, x, z) => {
    const k = `${key}|${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let a = accs.get(k);
    if (!a) { a = new Acc(); a.key = key; accs.set(k, a); }
    return a;
  };

  // ---------------------------------------------------------------- roads
  const decalY = 0.025;
  function ribbon(pts, w, key, y0, uvScale, colour, closed) {
    // subdivide so the ribbon follows the terrain
    const P = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6));
      for (let k = 0; k < n; k++) P.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
    }
    P.push(pts[pts.length - 1]);
    const hw = w / 2;
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1];
      const dir = (j) => {
        const a = P[Math.max(0, j - 1)], b = P[Math.min(P.length - 1, j + 1)];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        return [-dz / l, dx / l];
      };
      const [nax, naz] = dir(i), [nbx, nbz] = dir(i + 1);
      const a = acc(key, ax, az);
      const q = [
        [ax + nax * hw, az + naz * hw], [ax - nax * hw, az - naz * hw],
        [bx - nbx * hw, bz - nbz * hw], [bx + nbx * hw, bz + nbz * hw],
      ];
      pushQuad(a, q, y0, uvScale, colour);
    }
  }
  // shoulder strip: uv.x runs -1..1 across, uv.y is where the asphalt ends
  function shoulder(pts, w, extra) {
    const P = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6));
      for (let k = 0; k < n; k++) P.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
    }
    P.push(pts[pts.length - 1]);
    const hw = w / 2 + extra, t0 = (w / 2) / hw;
    const dir = j => {
      const a = P[Math.max(0, j - 1)], b = P[Math.min(P.length - 1, j + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      return [-dz / l, dx / l];
    };
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1];
      const [nax, naz] = dir(i), [nbx, nbz] = dir(i + 1);
      const a = acc('shoulder', ax, az);
      const q = [[ax + nax * hw, az + naz * hw, 1], [ax - nax * hw, az - naz * hw, -1], [bx - nbx * hw, bz - nbz * hw, -1], [bx + nbx * hw, bz + nbz * hw, 1]];
      for (const k of [0, 2, 1, 0, 3, 2]) {
        const [x, z, side] = q[k];
        a.p.push(x, surfaceY(x, z) + decalY - 0.001, z); a.n.push(0, 1, 0); a.u.push(side, t0); a.c.push(1, 1, 1);
      }
    }
  }
  function pushQuad(a, q, y0, uvScale = 0.125, colour = WHITE) {
    const ys = q.map(([x, z]) => surfaceY(x, z) + y0);
    const tri = [0, 2, 1, 0, 3, 2];
    for (const i of tri) {
      a.p.push(q[i][0], ys[i], q[i][1]); a.n.push(0, 1, 0);
      a.u.push(q[i][0] * uvScale, q[i][1] * uvScale); a.c.push(colour.r, colour.g, colour.b);
    }
  }
  function disc(key, x, z, r, y0, colour = WHITE) {
    const a = acc(key, x, z), n = 24;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
      const pts = [[x, z], [x + Math.cos(a1) * r, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, z + Math.sin(a0) * r]];
      for (const [px, pz] of pts) { a.p.push(px, surfaceY(px, pz) + y0, pz); a.n.push(0, 1, 0); a.u.push(px * 0.125, pz * 0.125); a.c.push(colour.r, colour.g, colour.b); }
    }
  }
  const surfKey = { asphalt: 'asphalt', concrete: 'concrete', gravel: 'gravel', dirt: 'dirt' };
  const yellow = C('#d4a63a'), whiteLine = C('#e6e4da');
  const centrePts = HM.ROADS.filter(r => r.kind !== 'trail');
  const nearOtherRoad = (x, z, self, pad) => centrePts.some(r => r !== self && ['main', 'street', 'county', 'highway'].includes(r.kind) && HM.roadDist(x, z, q => q === r).d < pad);
  for (const r of HM.ROADS) {
    const kind = HM.ROAD_KINDS[r.kind];
    if (r.kind === 'trail') continue;
    const w = HM.roadWidth(r);
    ribbon(r.pts, w, surfKey[kind.surf], decalY, 0.125);
    if (kind.surf === 'asphalt' && r.kind !== 'main') shoulder(r.pts, w, 0.55);
    if (r.bulb) disc(surfKey[kind.surf], r.bulb[0], r.bulb[1], r.bulb[2], decalY);
    // painted lines
    if (kind.centre || kind.edges) {
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz, nz = ux;
        const step = 3;
        for (let s = 0; s < len; s += step) {
          const x = ax + ux * s, z = az + uz * s;
          if (nearOtherRoad(x, z, r, 2.5)) continue;
          const seg = (off, l, col, wd) => {
            const cx = x + nx * off, cz = z + nz * off, e = Math.min(l, len - s);
            pushQuad(acc('line', cx, cz), [[cx + nx * wd, cz + nz * wd], [cx - nx * wd, cz - nz * wd], [cx - nx * wd + ux * e, cz - nz * wd + uz * e], [cx + nx * wd + ux * e, cz + nz * wd + uz * e]], decalY + 0.004, 0.125, col);
          };
          if (r.kind === 'main') { seg(-0.16, step, yellow, 0.06); seg(0.16, step, yellow, 0.06); }
          else if (kind.centre && (Math.floor(s / step) % 3 === 0)) seg(0, step, yellow, 0.06);
          if (kind.edges && r.kind !== 'main') { seg(w / 2 - 0.35, step, whiteLine, 0.06); seg(-(w / 2 - 0.35), step, whiteLine, 0.06); }
        }
      }
    }
  }
  // driveways and front walks (concrete)
  // R8: drives and front walks climb the house terraces, so they are cut into ~1 m strips that follow the ground
  const strip = (key, x0, x1, z0, z1, uv) => {
    const n = Math.max(1, Math.ceil((z1 - z0) / 1.0));
    for (let k = 0; k < n; k++) {
      const za = z0 + (z1 - z0) * k / n, zb = z0 + (z1 - z0) * (k + 1) / n;
      pushQuad(acc(key, (x0 + x1) / 2, z0), [[x0, za], [x1, za], [x1, zb], [x0, zb]], decalY + 0.002, uv);
    }
  };
  for (const dv of HM.DRIVES) strip('concrete', dv.x - dv.w / 2, dv.x + dv.w / 2, Math.min(dv.z0, dv.z1), Math.max(dv.z0, dv.z1), 0.25);
  for (const wk of HM.WALKS) strip('concrete', wk.x0 - 0.6, wk.x0 + 0.6, Math.min(wk.z0, wk.z1), Math.max(wk.z0, wk.z1), 0.4);

  // ---------------------------------------------------------------- areas
  const SIDEWALK_H = 0.15;
  for (const a of HM.AREAS) {
    if (!a.r) continue;
    const [x0, z0, x1, z1] = a.r;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (a.k === 'lot') {
      pushQuad(acc('asphalt', cx, cz), [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], decalY + 0.001, 0.125);
      // stalls along the long sides
      const alongX = (x1 - x0) >= (z1 - z0);
      const L = alongX ? x1 - x0 : z1 - z0, Wd = alongX ? z1 - z0 : x1 - x0;
      if (Wd >= 11) for (let s = 1.5; s < L - 1; s += 2.8) for (const side of [0, 1]) {
        const lx = alongX ? x0 + s : (side ? x1 - 5 : x0), lz = alongX ? (side ? z1 - 5 : z0) : z0 + s;
        const q = alongX ? [[lx - 0.06, lz], [lx + 0.06, lz], [lx + 0.06, lz + 5], [lx - 0.06, lz + 5]] : [[lx, lz - 0.06], [lx + 5, lz - 0.06], [lx + 5, lz + 0.06], [lx, lz + 0.06]];
        pushQuad(acc('line', lx, lz), q, decalY + 0.006, 0.125, whiteLine);
      }
    } else if (a.k === 'gravel') {
      pushQuad(acc('gravel', cx, cz), [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], decalY, 0.2);
    } else if (a.k === 'sidewalk') {
      const y = surfaceY(cx, cz);
      acc('walk', cx, cz).add(boxUV(x1 - x0, SIDEWALK_H, z1 - z0, 1.5), mat(cx, y + SIDEWALK_H / 2, cz), C('#d8d4ca'));
    } else if (a.k === 'deck') {
      acc('walk', cx, cz).add(boxUV(x1 - x0, 0.2, z1 - z0, 1.2), mat(cx, surfaceY(cx, cz) + 0.1, cz), C('#cfc6b0'));
    } else if (a.k === 'water' && a.pool) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), MAT.pool);
      m.position.set(cx, surfaceY(cx, cz) + 0.22, cz); root.add(m);
      collide(x0, z0, x1, z1, 1.3);   // keep people out of the pool (no swimming)
    }
  }
  for (const w of HM.WATERS) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), MAT.water);
    m.scale.set(w.rx, 1, w.rz); m.position.set(w.x, w.y, w.z); m.receiveShadow = true; root.add(m);
  }

  // ---------------------------------------------------------------- signs
  const signList = [];
  const addSign = (key, text, o = {}) => { if (!signList.some(s => s.key === key)) signList.push({ key, text, ...o }); };
  for (const b of HM.BUILDINGS) if (b.sign) addSign(b.id, b.sign.toUpperCase(), {
    bg: b.kind === 'theater' ? '#1d1a18' : b.signColor ? '#f4efe2' : b.kind === 'lab' ? '#e8e8e2' : b.kind === 'school' ? '#e8e2d0' : '#2a2624',
    fg: b.kind === 'theater' ? '#f2c94c' : b.signColor || (b.kind === 'lab' || b.kind === 'school' ? '#1e2a4a' : '#efe6cf'),
  });
  addSign('mirk1', 'CORNWALLIS', { bg: '#1f5a36', fg: '#f2f2ea', font: 'Arial, sans-serif' });
  addSign('mirk2', 'KERLEY', { bg: '#1f5a36', fg: '#f2f2ea', font: 'Arial, sans-serif' });
  addSign('welcome', 'WELCOME TO HAWKINS', { bg: '#2a4a3a', fg: '#efe8d0' });
  addSign('labsign', 'HAWKINS NATIONAL LABORATORY', { bg: '#efefe8', fg: '#1d2a48', font: 'Arial, sans-serif' });
  addSign('labwarn', 'RESTRICTED AREA - NO TRESPASSING', { bg: '#d8c23a', fg: '#151515', font: 'Arial, sans-serif' });
  addSign('benny1', "BENNY'S BURGERS", { bg: '#f1ead8', fg: '#b82b24' });
  addSign('quarry', 'DANGER - KEEP OUT', { bg: '#efe8d8', fg: '#b01e1e', font: 'Arial, sans-serif' });
  addSign('bus', 'SCHOOL BUS', { bg: '#e2b22a', fg: '#111', font: 'Arial, sans-serif' });
  addSign('police', 'POLICE', { bg: '#efefe8', fg: '#1d2a48', font: 'Arial, sans-serif' });
  const signTex = makeSignAtlas(signList);
  MAT.sign = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.12 });
  const putSign = (a, key, x, y, z, rot, w, h) => a.add(signPlane(signTex, key), mat(x, y, z, rot, w, h, 1));

  // ---------------------------------------------------------------- buildings: details
  const landmarkGroups = new Map();
  const doorCol = C('#4a3226'), trim = C('#ece8dc'), dark = C('#2a2522');
  function detailsFor(b, A) {
    // A(key, x, z) returns the accumulator for that material
    const [fx, fz] = HM.FACE_VEC[b.face || 'S'];
    const rot = HM.FACE_ROT[b.face || 'S'];
    const half = fx ? b.w / 2 : b.d / 2, span = fx ? b.d : b.w;
    const y0 = surfaceY(b.x, b.z);
    // point on the facade: along = offset along the facade (local +x when facing +z), out = metres outside
    // facade frame: f = outward normal, r = (fz, -fx) runs left->right seen from outside
    const rx = fz, rz = -fx;
    const at = (along, out) => [b.x + fx * (half + out) + rx * along, b.z + fz * (half + out) + rz * along];
    const put = (key, geo, along, out, y, sx, sy, sz, col) => { const [x, z] = at(along, out); A(key, x, z).add(geo, mat(x, y0 + y, z, rot, sx, sy, sz), col); };
    const door = b.doorOff || 0;
    if (b.kind === 'house' || b.kind === 'trailer') {
      put('paint', UNIT_BOX, door, 0.04, 1.05, 1.0, 2.1, 0.08, doorCol);
      put('paint', UNIT_BOX, door, 0.06, 1.1, 1.24, 2.28, 0.04, trim);
      if (b.porch) {
        const pw = Math.min(span * 0.6, 7), pd = 2.2;
        put('paint', UNIT_BOX, door, pd / 2, 0.15, pw, 0.3, pd, C('#9a958a'));                 // slab
        put('paint', UNIT_BOX, door, pd / 2, 2.62, pw + 0.3, 0.14, pd + 0.2, C(b.roof));          // porch roof
        for (const s of [-1, 1]) put('paint', UNIT_BOX, door + s * (pw / 2 - 0.15), pd - 0.15, 1.4, 0.14, 2.4, 0.14, trim);
      } else {
        put('paint', UNIT_BOX, door, 0.6, 0.12, 1.6, 0.24, 1.2, C('#9a958a'));
      }
    } else if (b.kind === 'garage') {
      put('paint', UNIT_BOX, 0, 0.03, 1.1, Math.min(span - 1.2, 5), 2.15, 0.06, C('#e4e0d4'));
      for (let k = 1; k < 4; k++) put('paint', UNIT_BOX, 0, 0.065, k * 0.54, Math.min(span - 1.2, 5), 0.03, 0.02, C('#b8b4a8'));
    } else if (b.kind === 'shop' || b.kind === 'theater' || b.kind === 'diner') {
      const gw = span - 1.6;
      put('glass', UNIT_BOX, 0, 0.03, 1.55, gw, 2.3, 0.06, C('#2a3034'));
      put('paint', UNIT_BOX, 0, 0.05, 0.3, gw + 0.3, 0.6, 0.1, C('#3a3330'));        // bulkhead
      put('paint', UNIT_BOX, gw * 0.3, 0.07, 1.25, 1.1, 2.3, 0.06, doorCol);
      if (b.awning) {
        const [x, z] = at(0, 0.9);
        A('paint', x, z).add(UNIT_BOX, mat(x, y0 + 3.15, z, rot, gw + 0.4, 0.08, 1.9, 0.32), C(b.awning));
        put('paint', UNIT_BOX, 0, 1.78, 2.8, gw + 0.4, 0.36, 0.04, C(b.awning));
      }
      if (b.sign && b.kind !== 'theater') put('sign', signPlane(signTex, b.id), 0, b.awning ? 0.09 : 0.09, Math.min(b.h - 0.7, 3.95), Math.min(gw, 9), Math.min(gw, 9) / 8, 1);
      if (b.kind === 'theater') {
        const [x, z] = at(0, 1.2);
        A('paint', x, z).add(UNIT_BOX, mat(x, y0 + 3.6, z, rot, span - 3, 1.2, 2.4), C('#2a2220'));      // marquee
        A('glass', x, z).add(UNIT_BOX, mat(x, y0 + 3.6, z, rot, span - 3.1, 0.9, 2.45), C('#e8d8a0'));
        put('sign', signPlane(signTex, b.id), 0, 2.43, 3.6, span - 4, (span - 4) / 8, 1);
        // vertical blade sign
        const [bx, bz] = at(0, 0.8);
        A('paint', bx, bz).add(UNIT_BOX, mat(bx, y0 + 6.5, bz, rot, 0.3, 3.6, 1.2), C('#1d1a18'));
      }
    } else if (b.kind === 'civic' || b.kind === 'school' || b.kind === 'lab') {
      put('glass', UNIT_BOX, door, 0.03, 1.3, 2.6, 2.4, 0.06, C('#262c30'));
      put('paint', UNIT_BOX, door, 0.05, 1.3, 2.9, 2.7, 0.04, trim);
      put('paint', UNIT_BOX, door, 1.4, 3.0, 5.2, 0.3, 3.0, C(b.kind === 'lab' ? '#b8b2a6' : '#d8d2c4'));     // entrance canopy
      for (const s of [-1, 1]) put('paint', UNIT_BOX, door + s * 2.4, 2.7, 1.5, 0.3, 3.0, 0.3, C('#d8d2c4'));
      if (b.sign) put('sign', signPlane(signTex, b.id), door, 0.08, Math.min(b.h - 1, 4.4), Math.min(span * 0.6, 12), Math.min(span * 0.6, 12) / 8, 1);
      if (b.kind === 'school') {
        const [x, z] = at(-14, 8);
        A('paint', x, z).add(UNIT_BOX, mat(x, y0 + 0.6, z, rot, 4.6, 1.2, 0.4), C('#8e543e'));
        A('sign', x, z).add(signPlane(signTex, b.id), mat(x + Math.sin(rot) * 0.21, y0 + 0.75, z + Math.cos(rot) * 0.21, rot, 4.2, 0.55, 1));
      }
    } else if (b.kind === 'church') {
      put('paint', UNIT_BOX, 0, 0.04, 1.3, 1.8, 2.6, 0.08, doorCol);
      const [x, z] = at(0, -2.5);
      A('paint', x, z).add(UNIT_BOX, mat(x, y0 + b.h + 2.4, z, 0, 3.2, 4.8, 3.2), C(b.wall));
      A('paint', x, z).add(UNIT_CONE4, mat(x, y0 + b.h + 4.8 + 3, z, 0, 3.4, 6, 3.4), C('#3a3a3c'));
    } else if (b.kind === 'barn') {
      put('paint', UNIT_BOX, 0, 0.04, 2.0, 4.2, 4.0, 0.08, C('#5e1e18'));
      put('paint', UNIT_BOX, 0, 0.09, 2.0, 4.4, 0.18, 0.04, trim);
    }
    if (b.tower) {
      // the clock tower over the library
      const x = b.x, z = b.z, top = y0 + b.h;
      A('paint', x, z).add(UNIT_BOX, mat(x, top + 3.4, z, 0, 6.2, 6.8, 6.2), C(b.wall));
      A('paint', x, z).add(UNIT_BOX, mat(x, top + 7.1, z, 0, 6.8, 0.6, 6.8), trim);
      A('paint', x, z).add(UNIT_BOX, mat(x, top + 8.8, z, 0, 4.2, 2.8, 4.2), trim);
      A('paint', x, z).add(UNIT_CONE4, mat(x, top + 11.6, z, 0, 5, 2.8, 5), C('#5a6a5e'));
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        A('paint', x, z).add(UNIT_CYL, mat(x + Math.sin(a) * 3.12, top + 4.6, z + Math.cos(a) * 3.12, a, 2.4, 0.06, 2.4, Math.PI / 2), C('#f2efe6'));
        A('paint', x, z).add(UNIT_BOX, mat(x + Math.sin(a) * 3.17, top + 4.85, z + Math.cos(a) * 3.17, a, 0.08, 0.9, 0.02), dark);
        A('paint', x, z).add(UNIT_BOX, mat(x + Math.sin(a) * 3.17, top + 4.6, z + Math.cos(a) * 3.17, a + 0.0, 0.6, 0.07, 0.02), dark);
      }
      // white columns at the north entrance
      for (let k = -2; k <= 2; k++) A('paint', x, z).add(UNIT_CYL, mat(x + k * 2.2, y0 + 3, b.z - b.d / 2 - 1.6, 0, 0.7, 6, 0.7), trim);
      A('paint', x, z).add(UNIT_BOX, mat(x, y0 + 6.3, b.z - b.d / 2 - 1.6, 0, 11.5, 0.6, 3.2), trim);
    }
  }

  // body for buildings this file owns (landmark stand-ins, silo)
  const wallKind = b => b.kind === 'house' ? (b.worn ? 'batten' : 'clapboard') : b.kind === 'lab' ? 'stucco' : b.kind === 'trailer' ? 'batten' : 'brick';
  function bodyFor(b, A, sink) {
    const y0 = surfaceY(b.x, b.z);
    const wk = wallKind(b);
    const wkey = `wall:${wk}:${b.w > 6.5 ? 2 : 1}`;
    A(wkey, b.x, b.z).add(boxUV(b.w, b.h, b.d), mat(b.x, y0 + b.h / 2, b.z), C(b.wall));
    if (b.kind === 'house' || b.kind === 'garage' || b.kind === 'shed') {
      const rise = Math.min(3.4, Math.max(1.5, Math.min(b.w, b.d) * 0.28));
      A(wkey, b.x, b.z).add(gableEndsGeo(b.w * 0.995, b.d * 0.995, rise), mat(b.x, y0 + b.h, b.z), C(b.wall));
      A('roof:shingle', b.x, b.z).add(gableGeo(b.w * 1.07, b.d * 1.07, rise), mat(b.x, y0 + b.h, b.z), C(b.roof));
      if (b.kind === 'house') A(wkey, b.x, b.z).add(boxUV(0.7, rise + 1.2, 0.7), mat(b.x - b.w * 0.3, y0 + b.h + rise * 0.5, b.z + b.d * 0.1), C('#7a4a3a'));
    } else {
      A('roof:asphalt', b.x, b.z).add(boxUV(b.w, 0.05, b.d), mat(b.x, y0 + b.h + 0.02, b.z), C(b.roof));
      A(wkey, b.x, b.z).add(boxUV(b.w + 0.3, 0.5, b.d + 0.3), mat(b.x, y0 + b.h + 0.2, b.z), C(b.wall).multiplyScalar(0.85));
      if (b.kind === 'lab') {
        // dark window bands on every floor
        for (let f = 0; f < b.floors; f++) for (const s of [-1, 1]) {
          A('glass', b.x, b.z).add(UNIT_BOX, mat(b.x, y0 + 1.6 + f * 3.3, b.z + s * (b.d / 2 + 0.02), 0, b.w - 2, 1.2, 0.04), C('#2a3236'));
          A('glass', b.x, b.z).add(UNIT_BOX, mat(b.x + s * (b.w / 2 + 0.02), y0 + 1.6 + f * 3.3, b.z, 0, 0.04, 1.2, b.d - 2), C('#2a3236'));
        }
      }
    }
    sink.push({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2, h: b.h, y: 0 });
  }

  const globalA = (key, x, z) => acc(key, x, z);
  // Tripo GLB buildings: each gets its own stand-in group (hidden once its
  // GLB variant loads). The footprint collider always comes from bodyFor.
  const tripoGroups = [];
  for (const b of HM.BUILDINGS) {
    if (b.kind === 'silo') {
      const y0 = surfaceY(b.x, b.z);
      globalA('paint', b.x, b.z).add(UNIT_CYL, mat(b.x, y0 + b.h / 2, b.z, 0, b.w, b.h, b.d), C(b.wall));
      globalA('paint', b.x, b.z).add(UNIT_SPH, mat(b.x, y0 + b.h, b.z, 0, b.w, b.w * 0.7, b.d), C(b.roof));
      collide(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, b.h);
      continue;
    }
    if (b.landmark) {
      const lid = b.landmark.replace('__part', '');
      let L = landmarkGroups.get(lid);
      if (!L) { L = { id: lid, main: null, parts: [], accs: new Map(), colliders: [] }; landmarkGroups.set(lid, L); }
      if (b.landmark.endsWith('__part')) L.parts.push(b); else L.main = b;
      const A = (key) => { let a = L.accs.get(key); if (!a) { a = new Acc(); L.accs.set(key, a); } return a; };
      bodyFor(b, A, L.colliders);
      detailsFor(b, A);
      continue;
    }
    if (b.tripo) {
      const T = { b, accs: new Map(), colliders: [] };
      const A = (key) => { let a = T.accs.get(key); if (!a) { a = new Acc(); T.accs.set(key, a); } return a; };
      bodyFor(b, A, T.colliders);
      detailsFor(b, A);
      tripoGroups.push(T);
      continue;
    }
    detailsFor(b, globalA);
  }

  // ---------------------------------------------------------------- props
  // Hero vehicle GLBs (Tripo 1980s batch, decimated to ~30k tris) replace the
  // procedural box cars at these spots; every other car stays procedural.
  // GLB facts (measured): length 0.98 along X (wagon along Z), ground y=0.
  // len = real-world length in metres; scale = len / 0.98.
  // frontX: true when the GLB nose points +X (procedural cars face +Z).
  const VEHICLE_GLB = {
    'sedan-1983': { len: 4.9, frontX: true },
    'police-1983': { len: 5.2, frontX: true },
    'schoolbus-1983': { len: 8.3, frontX: true },
    'beetle-1983': { len: 4.1, frontX: true },
    'pickup-1983': { len: 5.0, frontX: true },
    'wagon-1983': { len: 5.0, frontX: false },
    'van-1983': { len: 4.9, frontX: true },
    'ambulance-1983': { len: 5.6, frontX: true },
    'motorcycle-1983': { len: 2.3, frontX: true },
    'musclecar-1983': { len: 4.7, frontX: true },
    'pinto-1983': { len: 4.2, frontX: true },
    'sedan_b-1983': { len: 5.0, frontX: true },
    'boxtruck-1983': { len: 6.5, frontX: true },
    'wagon_b-1983': { len: 5.0, frontX: true },
  };
  // Every parked car/bus in the open world is a real GLB now (2026-12-09
  // vehicle batch); the procedural carGeo survives only for collider dims.
  const VEHICLE_BY_MODEL = {
    bus: ['schoolbus-1983'],
    sedan: ['sedan-1983', 'sedan_b-1983', 'musclecar-1983'],
    wagon: ['wagon-1983', 'wagon_b-1983'],
    truck: ['pickup-1983', 'boxtruck-1983'],
    blazer: ['pickup-1983'],
    bmw: ['sedan_b-1983'],
    pinto: ['pinto-1983'],
    van: ['van-1983'],
  };
  const HERO_VEHICLES = [
    { x: 98, z: 138, glb: 'police-1983' },     // police lot
    { x: 98, z: 144, glb: 'sedan-1983' },      // police lot
    { x: 335, z: 216, glb: 'schoolbus-1983' }, // school lot
    { x: 323, z: 216, glb: 'schoolbus-1983' }, // school lot
    { x: 142, z: -26, glb: 'sedan-1983' },     // downtown Main
    { x: 282, z: -52, glb: 'beetle-1983' },    // Bradley's lot
    { x: 297, z: -52, glb: 'wagon-1983' },     // Bradley's lot
    { x: 344, z: -17, glb: 'pickup-1983' },    // auto repair
  ];
  const heroVehicleAt = (x, z, model) => {
    const hit = HERO_VEHICLES.find(h => h.x === x && h.z === z);
    if (hit) return hit;
    if (model === 'wagon') { // Wheeler driveway wagon
      const wh = HM.BUILDINGS.find(b => b.id === 'wheeler_house');
      if (wh && Math.abs(x - wh.x) < 22 && Math.abs(z - wh.z) < 22) return { x, z, glb: 'wagon-1983' };
    }
    return null;
  };
  const contactBlobs = [];   // R3 contact AO under cars / poles / lamps: {x,z,rot,hx,hz,fall,str}
  const heroVehicles = [];   // {x,z,rot,glb,color} filled in the props loop
  const carModels = new Map();
  const carGeoOf = m => { if (!carModels.has(m)) carModels.set(m, carGeo(m)); return carModels.get(m); };
  const loose = [];             // 念力物件：{kind,x,z,rot}
  const mb = C('#3a3d40'), wood = C('#6b5238'), pole = C('#5a4a3a'), green = C('#2e3a32'), lampBase = C('#252b27');
  for (const p of HM.PROPS) {
    const y = p.x != null ? surfaceY(p.x, p.z) : 0;
    const A = k => acc(k, p.x, p.z);
    switch (p.t) {
      case 'car': case 'bus': {
        const model = p.t === 'bus' ? 'bus' : p.model || 'sedan';
        const g = carGeoOf(model);
        const hero = heroVehicleAt(p.x, p.z, model);
        const variants = VEHICLE_BY_MODEL[model] || VEHICLE_BY_MODEL.sedan;
        const glb = hero ? hero.glb : variants[Math.abs(Math.round(p.x * 7 + p.z * 13)) % variants.length];
        heroVehicles.push({ x: p.x, z: p.z, rot: p.rot || 0, glb,
          color: model === 'bus' ? null : CAR_COLORS[p.color % CAR_COLORS.length] });
        collideRot(p.x, p.z, g.L, g.W, p.rot || 0, model === 'bus' ? 3 : 1.5);
        contactBlobs.push({ x: p.x, z: p.z, rot: p.rot || 0, hx: g.W / 2, hz: g.L / 2, fall: model === 'bus' ? 1.0 : 0.75, str: 0.42 });
        break;
      }
      case 'mailbox':   // 念力能举起的散落物件：交给 tk-objects.js（game.js 建）
        loose.push({ kind: 'mailbox', x: p.x, z: p.z, rot: p.rot || 0 });
        break;
      case 'lamp':
        A('paint').add(UNIT_CYL6, mat(p.x, y + 2.2, p.z, 0, 0.14, 4.4, 0.14), green);
        A('paint').add(UNIT_BOX, mat(p.x, y + 4.45, p.z, 0, 0.5, 0.35, 0.5), green);
        A('paint').add(UNIT_CYL6, mat(p.x, y + 0.3, p.z, 0, 0.26, 0.6, 0.26), lampBase);   // cast base
        A('paint').add(UNIT_CONE4, mat(p.x, y + 4.74, p.z, 0, 0.62, 0.24, 0.62), green);   // hood
        A('glass').add(UNIT_BOX, mat(p.x, y + 4.2, p.z, 0, 0.42, 0.25, 0.42), C('#e8e0b8'));
        collide(p.x - 0.12, p.z - 0.12, p.x + 0.12, p.z + 0.12, 4.4);
        contactBlobs.push({ x: p.x, z: p.z, rot: 0, hx: 0.13, hz: 0.13, fall: 0.5, str: 0.32 });
        break;
      case 'bench':
        loose.push({ kind: 'bench', x: p.x, z: p.z, rot: p.rot || 0 });
        break;
      case 'flag':
        A('paint').add(UNIT_CYL6, mat(p.x, y + 4.5, p.z, 0, 0.1, 9, 0.1), C('#c8c8c4'));
        A('paint').add(UNIT_BOX, mat(p.x + 0.8, y + 8.3, p.z, 0, 1.5, 0.9, 0.02), C('#a8282a'));
        A('paint').add(UNIT_BOX, mat(p.x + 0.4, y + 8.52, p.z + 0.012, 0, 0.7, 0.45, 0.02), C('#24366a'));
        collide(p.x - 0.1, p.z - 0.1, p.x + 0.1, p.z + 0.1, 9);
        break;
      case 'hydrant':
        A('paint').add(UNIT_CYL, mat(p.x, y + 0.35, p.z, 0, 0.28, 0.7, 0.28), C('#b8a02a'));
        break;
      case 'trash':
        loose.push({ kind: 'trash', x: p.x, z: p.z, rot: p.rot || 0 });
        break;
      case 'phone':
        A('paint').add(UNIT_BOX, mat(p.x, y + 1.15, p.z, 0, 0.9, 2.3, 0.9), C('#8a8f94'));
        A('glass').add(UNIT_BOX, mat(p.x, y + 1.3, p.z, 0, 0.92, 1.4, 0.92), C('#2a3034'));
        collide(p.x - 0.45, p.z - 0.45, p.x + 0.45, p.z + 0.45, 2.3);
        break;
      case 'goal':
        for (const s of [-1, 1]) A('paint').add(UNIT_CYL6, mat(p.x, y + 4, p.z + s * 2.8, 0, 0.12, 8, 0.12), C('#e0c83a'));
        A('paint').add(UNIT_CYL6, mat(p.x, y + 3, p.z, 0, 0.12, 5.6, 0.12, Math.PI / 2), C('#e0c83a'));
        A('paint').add(UNIT_CYL6, mat(p.x, y + 1.5, p.z, 0, 0.2, 3, 0.2), C('#e0c83a'));
        break;
      case 'bleachers':
        for (let k = 0; k < 5; k++) A('paint').add(UNIT_BOX, mat(p.x, y + 0.35 + k * 0.45, p.z - k * 0.8, 0, 30, 0.08, 0.5), C('#a8acb0'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 1.0, p.z - 1.6, 0, 30, 2.0, 4.0), C('#5a5e62'));
        collide(p.x - 15, p.z - 3.6, p.x + 15, p.z + 0.4, 2.4);
        break;
      case 'bikerack':
        for (let k = 0; k < 6; k++) A('paint').add(UNIT_BOX, mat(p.x - 2.5 + k, y + 0.4, p.z, 0, 0.05, 0.8, 0.6), C('#8a8a88'));
        break;
      case 'barrier':
        A('paint').add(UNIT_BOX, mat(p.x, y + 1.0, p.z - 4, 0, 0.12, 0.12, 7.6), C('#e8e2d0'));
        for (let k = 0; k < 4; k++) A('paint').add(UNIT_BOX, mat(p.x, y + 1.0, p.z - 1 - k * 2, 0, 0.13, 0.13, 0.8), C('#b82a24'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.5, p.z - 4.3, 0, 0.4, 1.0, 0.4), C('#5a5a58'));
        break;
      case 'labsign': case 'welcome': case 'pylon_sign': case 'warn_sign': {
        const key = p.t === 'labsign' ? 'labsign' : p.t === 'welcome' ? 'welcome' : p.t === 'pylon_sign' ? 'benny1' : 'quarry';
        const w = p.t === 'pylon_sign' ? 4.4 : p.t === 'warn_sign' ? 2.2 : 5.2, h = w / 8 * (p.t === 'pylon_sign' ? 2 : 2.4);
        const hy = p.t === 'pylon_sign' ? 5.2 : p.t === 'warn_sign' ? 1.3 : 1.5;
        const rot = p.rot || 0;
        for (const s of [-0.6, 0.6]) A('paint').add(UNIT_BOX, mat(p.x + Math.cos(rot) * s * w * 0.7, y + hy / 2, p.z - Math.sin(rot) * s * w * 0.7, rot, 0.14, hy + h / 2, 0.14), wood);
        A('paint').add(UNIT_BOX, mat(p.x, y + hy + h / 2, p.z, rot, w + 0.2, h + 0.2, 0.12), C('#3a3a38'));
        putSign(A('sign'), key, p.x + Math.sin(rot) * 0.07, y + hy + h / 2, p.z + Math.cos(rot) * 0.07, rot, w, h);
        putSign(A('sign'), key, p.x - Math.sin(rot) * 0.07, y + hy + h / 2, p.z - Math.cos(rot) * 0.07, rot + Math.PI, w, h);
        if (p.t === 'labsign') putSign(A('sign'), 'labwarn', p.x + 6 * Math.cos(rot) + Math.sin(rot) * 0.07, y + 1.6, p.z, rot, 3, 0.38);
        break;
      }
      case 'streetsign':
        A('paint').add(UNIT_CYL6, mat(p.x, y + 1.4, p.z, 0, 0.07, 2.8, 0.07), C('#8a8a88'));
        putSign(A('sign'), 'mirk1', p.x, y + 2.75, p.z, 0.15, 1.1, 0.2);
        putSign(A('sign'), 'mirk1', p.x, y + 2.75, p.z, 0.15 + Math.PI, 1.1, 0.2);
        putSign(A('sign'), 'mirk2', p.x, y + 2.52, p.z, 0.15 + Math.PI / 2, 1.0, 0.18);
        putSign(A('sign'), 'mirk2', p.x, y + 2.52, p.z, 0.15 - Math.PI / 2, 1.0, 0.18);
        break;
      case 'bike': {
        const r = p.rot;
        for (const s of [-0.5, 0.5]) A('paint').add(new THREE.TorusGeometry(0.33, 0.03, 5, 14), mat(p.x + Math.cos(r) * s, y + 0.09, p.z - Math.sin(r) * s, r, 1, 1, 1, -Math.PI / 2), C('#1a1a1a'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.1, p.z, r, 0.9, 0.05, 0.05), C('#9a2a24'));
        break;
      }
      case 'castle_byers': {
        // a lean-to fort of branches and boards, a flag on top
        const r = p.rot;
        for (let k = 0; k < 9; k++) {
          const a = r + k * 0.35 - 1.4;
          A('paint').add(UNIT_CYL6, mat(p.x + Math.sin(a) * 1.4, y + 1.1, p.z + Math.cos(a) * 1.4, a, 0.12, 2.4, 0.12, 0.25), wood);
        }
        A('paint').add(UNIT_BOX, mat(p.x, y + 2.25, p.z, r, 3.0, 0.08, 2.6, 0.06), C('#5e4a36'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 2.0, p.z + 1.4, r, 1.4, 0.3, 0.04), C('#d8c8a0'));
        A('paint').add(UNIT_CYL6, mat(p.x, y + 3.0, p.z, 0, 0.04, 1.6, 0.04), wood);
        A('paint').add(UNIT_BOX, mat(p.x + 0.3, y + 3.55, p.z, 0, 0.6, 0.35, 0.02), C('#b02a20'));
        collide(p.x - 1.6, p.z - 1.6, p.x + 1.6, p.z + 1.6, 2.2);
        break;
      }
      case 'culvert':
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.9, p.z - 0.6, 0, 4.2, 1.8, 0.6), C('#8a8780'));
        A('paint').add(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 14, 1, true), mat(p.x, y + 0.8, p.z, 0, 1, 1, 1, Math.PI / 2), C('#4a4844'));
        A('glass').add(UNIT_CYL, mat(p.x, y + 0.8, p.z - 0.25, 0, 1.4, 0.02, 1.4, Math.PI / 2), C('#0a0a0a'));
        collide(p.x - 2.1, p.z - 0.9, p.x + 2.1, p.z - 0.3, 1.8);
        break;
      case 'dish':
        A('paint').add(UNIT_CYL6, mat(p.x, y + 2, p.z, 0, 0.5, 4, 0.5), C('#9a9a96'));
        A('paint').add(new THREE.SphereGeometry(2.4, 14, 6, 0, Math.PI * 2, 0, 1.0), mat(p.x, y + 3.6, p.z, 0.6, 1, 1, 1, -1.0), C('#e6e4de'));
        collide(p.x - 0.5, p.z - 0.5, p.x + 0.5, p.z + 0.5, 4);
        break;
      case 'dock':
        A('paint').add(UNIT_BOX, mat(p.x + 5, y + 0.25, p.z, 0, 10, 0.12, 1.6), wood);
        for (let k = 0; k < 4; k++) A('paint').add(UNIT_CYL6, mat(p.x + 1 + k * 3, y - 0.2, p.z + 0.7, 0, 0.14, 1, 0.14), wood);
        break;
      case 'canopy':
        A('paint').add(UNIT_BOX, mat(p.x, y + 4.4, p.z, 0, 7, 0.6, 14), C('#e8e4da'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 4.4, p.z, 0, 7.05, 0.25, 14.05), C('#b8282a'));
        for (const s of [-1, 1]) A('paint').add(UNIT_BOX, mat(p.x, y + 2.1, p.z + s * 5, 0, 0.35, 4.2, 0.35), C('#e8e4da'));
        collide(p.x - 0.2, p.z - 5.2, p.x + 0.2, p.z - 4.8, 4.2); collide(p.x - 0.2, p.z + 4.8, p.x + 0.2, p.z + 5.2, 4.2);
        break;
      case 'pump':
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.8, p.z, 0, 0.6, 1.6, 0.9), C('#d8d2c2'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 1.3, p.z, 0, 0.62, 0.3, 0.92), C('#b8282a'));
        collide(p.x - 0.3, p.z - 0.45, p.x + 0.3, p.z + 0.45, 1.6);
        break;
      case 'hay':
        A('paint').add(UNIT_CYL, mat(p.x, y + 0.7, p.z, 0.4, 1.4, 1.5, 1.4, Math.PI / 2), C('#b8a060'));
        collide(p.x - 0.75, p.z - 0.75, p.x + 0.75, p.z + 0.75, 1.4);
        break;
      case 'cellar': {
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.25, p.z, p.rot, 2.4, 0.5, 2.0, -0.25), C('#7a6a50'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.53, p.z, p.rot, 0.05, 0.03, 2.0, -0.25), dark);
        break;
      }
      default: break;
    }
  }
  // pumpkins in the patch (instanced spheres)
  {
    const pf = HM.AREAS.find(a => a.k === 'pumpkin');
    const list = [];
    for (let x = pf.r[0] + 1; x < pf.r[2] - 1; x += 1.6) for (let z = pf.r[1] + 1; z < pf.r[3] - 1; z += 3.2) {
      const h = HM.hash(x, z, 9);
      if (h < 0.42) list.push([x + (h - 0.2) * 2, z + HM.hash(z, x, 3) * 1.5, 0.35 + HM.hash(x, z, 4) * 0.35]);
    }
    const g = new THREE.SphereGeometry(0.5, 9, 6).scale(1, 0.72, 1);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xd2701e, roughness: 0.6 }), list.length);
    const d = new THREE.Object3D();
    list.forEach(([x, z, s], i) => { d.position.set(x, surfaceY(x, z) + s * 0.34, z); d.scale.setScalar(s * 1.8); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
    m.receiveShadow = true; root.add(m);
  }
  // cars as instanced meshes, one per model
  // quarry: broken limestone ledges around the pit walls, so it reads as a cut
  // quarry and not a smooth bowl
  {
    const q = HM.QUARRY, list = [];
    for (const [ring, n, s0] of [[1.0, 90, 1.5], [0.92, 80, 1.9], [0.8, 70, 1.7], [0.64, 54, 1.3]]) {
      for (let i = 0; i < n; i++) {
        const a = (i + HM.hash(i, ring, 7)) / n * Math.PI * 2;
        const r = ring + (HM.hash(i, ring, 8) - 0.5) * 0.05;
        const x = q.x + Math.cos(a) * q.rx * r, z = q.z + Math.sin(a) * q.rz * r;
        list.push([x, surfaceY(x, z), z, s0 * (0.6 + HM.hash(i, ring, 9) * 0.8), a]);
      }
    }
    const g = new THREE.IcosahedronGeometry(1, 0);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x8e897e, roughness: 0.95, flatShading: true }), list.length);
    const d = new THREE.Object3D(), col = new THREE.Color();
    list.forEach(([x, y, z, s, a], i) => {
      d.position.set(x, y + s * 0.2, z); d.rotation.set(HM.hash(i, 1) * 3, a, HM.hash(i, 2) * 3);
      d.scale.set(s * 1.6, s, s * 1.2); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      const v = 0.75 + HM.hash(i, 3) * 0.3; m.setColorAt(i, col.setRGB(v, v * 0.97, v * 0.9));
    });
    m.castShadow = true; m.receiveShadow = true; m.name = 'quarry ledges'; root.add(m);
  }
  // (parked cars are GLB clones placed by loadVehicleGLBs below)
  // utility poles + wires
  {
    const wirePos = [];
    const POLE_TONES = [pole, C('#4d4136'), C('#625545'), C('#55504a')], INSUL = C('#8c9690');
    for (const line of HM.POLE_LINES) {
      line.forEach(([x, z], i) => {
        const y = surfaceY(x, z);
        const nx = line[Math.min(i + 1, line.length - 1)][0] - line[Math.max(i - 1, 0)][0];
        const nz = line[Math.min(i + 1, line.length - 1)][1] - line[Math.max(i - 1, 0)][1];
        const a = Math.atan2(nx, nz);
        // weathered creosote tones vary pole to pole; second crossarm on some, ceramic insulators
        const ph = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
        const pc = POLE_TONES[Math.floor(ph * POLE_TONES.length)];
        acc('paint', x, z).add(UNIT_CYL6, mat(x, y + 4.6, z, 0, 0.26, 9.2, 0.26), pc);
        acc('paint', x, z).add(UNIT_BOX, mat(x, y + 8.6, z, a, 2.2, 0.12, 0.12), pc);
        if (ph > 0.45) acc('paint', x, z).add(UNIT_BOX, mat(x, y + 7.95, z, a, 1.5, 0.1, 0.1), pc);
        for (const off of [-0.95, 0.95]) acc('paint', x, z).add(UNIT_CYL6, mat(x + Math.cos(a) * off, y + 8.73, z - Math.sin(a) * off, 0, 0.07, 0.14, 0.07), INSUL);
        if (i % 5 === 2) acc('paint', x, z).add(UNIT_CYL, mat(x + 0.3, y + 7.6, z, 0, 0.5, 0.9, 0.5), C('#6a6e70'));
        collide(x - 0.14, z - 0.14, x + 0.14, z + 0.14, 9);
        contactBlobs.push({ x, z, rot: 0, hx: 0.13, hz: 0.13, fall: 0.55, str: 0.30 });
        if (i === 0) return;
        const [px, pz] = line[i - 1];
        const py = surfaceY(px, pz);
        for (const off of [-0.95, 0, 0.95]) {
          const ox = Math.cos(a) * off, oz = -Math.sin(a) * off;
          const N = 8;
          for (let k = 0; k < N; k++) {
            const t0 = k / N, t1 = (k + 1) / N;
            const sag = t => -0.9 * 4 * t * (1 - t);
            wirePos.push(px + (x - px) * t0 + ox, py + (y - py) * t0 + 8.68 + sag(t0), pz + (z - pz) * t0 + oz,
              px + (x - px) * t1 + ox, py + (y - py) * t1 + 8.68 + sag(t1), pz + (z - pz) * t1 + oz);
          }
        }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(wirePos, 3));
    const wires = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.8 }));
    wires.name = 'power lines'; root.add(wires);
  }
  // lab chain-link fence
  {
    const posts = [], panel = new Acc();
    for (const f of HM.FENCES) for (let i = 0; i < f.pts.length - 1; i++) {
      const [ax, az] = f.pts[i], [bx, bz] = f.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const a = Math.atan2(bx - ax, bz - az);
      const cx = (ax + bx) / 2, cz = (az + bz) / 2;
      const g = new THREE.PlaneGeometry(len, 2.6);
      const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * len / 0.9, uv.getY(k) * 2.6 / 0.9);
      panel.add(g, mat(cx, surfaceY(cx, cz) + 1.3, cz, a + Math.PI / 2));
      for (let s = 0; s <= len; s += 3) posts.push([ax + (bx - ax) * s / len, az + (bz - az) * s / len]);
      // barbed wire: three strands on outriggers
      collide(Math.min(ax, bx) - 0.08, Math.min(az, bz) - 0.08, Math.max(ax, bx) + 0.08, Math.max(az, bz) + 0.08, 2.6);
    }
    const pm = new THREE.Mesh(panel.build(), MAT.chain); pm.castShadow = false; pm.receiveShadow = true; pm.name = 'lab fence'; root.add(pm);
    for (const [x, z] of posts) {
      acc('paint', x, z).add(UNIT_CYL6, mat(x, surfaceY(x, z) + 1.45, z, 0, 0.08, 2.9, 0.08), C('#9a9c9a'));
      acc('paint', x, z).add(UNIT_BOX, mat(x, surfaceY(x, z) + 2.95, z, 0, 0.05, 0.4, 0.05, 0.6), C('#7a7c7a'));
    }
  }

  // R3 contact AO: one merged, multiply-blended mesh of soft rounded-rect blobs under parked cars,
  // utility poles and street lamps (positions from the placement data above). One draw call.
  let contactAOCount = 0;
  {
    const walks = HM.AREAS.filter(a => a.k === 'sidewalk' && a.r).map(a => [Math.min(a.r[0], a.r[2]), Math.min(a.r[1], a.r[3]), Math.max(a.r[0], a.r[2]), Math.max(a.r[1], a.r[3])]);
    const lift = (x, z) => (walks.some(r => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) ? 0.15 : 0) + (typeof decalY === 'number' ? decalY : 0.02) + 0.03;
    const pos = [], loc = [], prm = [];
    for (const b of contactBlobs) {
      const ex = b.hx + b.fall, ez = b.hz + b.fall, c = Math.cos(b.rot), s = Math.sin(b.rot);
      const n = ex > 1.2 || ez > 1.2 ? 3 : 1;   // car-sized blobs follow the ground on a 3x3 grid
      const y0 = lift(b.x, b.z), P = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const lx = -ex + 2 * ex * i / n, lz = -ez + 2 * ez * j / n;
        const wx = b.x + lx * c + lz * s, wz = b.z - lx * s + lz * c;
        P.push([wx, surfaceY(wx, wz) + y0, wz, lx, lz]);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        for (const k of [a, a + 1, a + n + 2, a, a + n + 2, a + n + 1]) {
          const v = P[k];
          pos.push(v[0], v[1], v[2]); loc.push(v[3], v[4]); prm.push(b.hx, b.hz, b.fall, b.str);
        }
      }
      contactAOCount++;
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aoLocal', new THREE.Float32BufferAttribute(loc, 2));
      g.setAttribute('aoParam', new THREE.Float32BufferAttribute(prm, 4));
      g.computeBoundingSphere();
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        vertexShader: `
          attribute vec2 aoLocal;
          attribute vec4 aoParam;
          varying vec2 vLocal;
          varying vec4 vParam;
          varying float vDist;
          void main() {
            vLocal = aoLocal; vParam = aoParam;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vDist = -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          varying vec2 vLocal;
          varying vec4 vParam;
          varying float vDist;
          void main() {
            vec2 q = abs(vLocal) - vParam.xy;
            float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);   // rounded-rect distance in metres
            float ao = 1.0 - smoothstep(-0.25, vParam.z, d);
            ao *= ao * vParam.w * (1.0 - smoothstep(55.0, 100.0, vDist));
            gl_FragColor = vec4(vec3(1.0 - ao), 1.0);
          }`,
      });
      const mesh = new THREE.Mesh(g, m);
      mesh.name = 'contact ao'; mesh.renderOrder = 1; mesh.frustumCulled = false;
      root.add(mesh);
    }
  }

  // R4 rt: soft occlusion ring on the ground around every building foot. One merged mesh,
  // one draw call; outdoor-rt.js shows it at ?rt=1/2 and hides it at ?rt=0 (not drawn).
  // The ring fades out 0.9 m inside the footprint so walk-in floors never darken.
  let footAO = null;
  {
    const pos = [], loc = [], prm = [];
    const fall = 1.6, y0 = decalY + 0.035;
    for (const b of HM.BUILDINGS) {
      if (!(b.w > 0 && b.d > 0)) continue;
      const hx = b.w / 2, hz = b.d / 2, ex = hx + fall, ez = hz + fall;
      const nx = Math.max(2, Math.min(10, Math.ceil(2 * ex / 5))), nz = Math.max(2, Math.min(10, Math.ceil(2 * ez / 5)));
      const P = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const lx = -ex + 2 * ex * i / nx, lz = -ez + 2 * ez * j / nz, wx = b.x + lx, wz = b.z + lz;
        P.push([wx, surfaceY(wx, wz) + y0, wz, lx, lz]);
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, c0 = P[a], c1 = P[a + nx + 2];
        if (Math.max(Math.abs(c0[3]), Math.abs(c1[3])) < hx - 0.9 && Math.max(Math.abs(c0[4]), Math.abs(c1[4])) < hz - 0.9) continue;
        for (const k of [a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1]) {
          const v = P[k];
          pos.push(v[0], v[1], v[2]); loc.push(v[3], v[4]); prm.push(hx, hz, fall, 0.34);
        }
      }
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aoLocal', new THREE.Float32BufferAttribute(loc, 2));
      g.setAttribute('aoParam', new THREE.Float32BufferAttribute(prm, 4));
      g.computeBoundingSphere();
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        uniforms: { rtFootAO: RT_UNIFORMS.rtFootAO },
        vertexShader: `
          attribute vec2 aoLocal;
          attribute vec4 aoParam;
          varying vec2 vLocal;
          varying vec4 vParam;
          varying float vDist;
          void main() {
            vLocal = aoLocal; vParam = aoParam;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vDist = -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform float rtFootAO;
          varying vec2 vLocal;
          varying vec4 vParam;
          varying float vDist;
          void main() {
            vec2 q = abs(vLocal) - vParam.xy;
            float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
            float ao = 1.0 - smoothstep(-0.25, vParam.z, d);
            ao *= ao * vParam.w * rtFootAO * smoothstep(-0.9, -0.3, d) * (1.0 - smoothstep(55.0, 100.0, vDist));
            gl_FragColor = vec4(vec3(1.0 - ao), 1.0);
          }`,
      });
      footAO = new THREE.Mesh(g, m);
      footAO.name = 'rt foot ao'; footAO.renderOrder = 1; footAO.frustumCulled = false; footAO.visible = false;
      root.add(footAO);
    }
  }

  // ---------------------------------------------------------------- build the merged meshes
  const wallTex = (kind, windows) => wallSurface ? wallSurface(kind, { windows }) : null;
  const roofTex = kind => roofSurface ? roofSurface(kind) : null;
  const matCache = new Map();
  function materialFor(key) {
    if (MAT[key]) return MAT[key];
    if (matCache.has(key)) return matCache.get(key);
    let m;
    if (key.startsWith('wall:')) { const [, kind, win] = key.split(':'); m = surfaceDetail(new THREE.MeshStandardMaterial({ map: wallTex(kind, +win), vertexColors: true, roughness: 0.9 }), 'wall'); }
    else if (key.startsWith('roof:')) m = surfaceDetail(new THREE.MeshStandardMaterial({ map: roofTex(key.slice(5)), vertexColors: true, roughness: 0.95 }), 'roof');
    else m = MAT.paint;
    matCache.set(key, m);
    return m;
  }
  const meshes = [];
  for (const a of accs.values()) {
    if (a.empty) continue;
    const m = new THREE.Mesh(a.build(), materialFor(a.key));
    const order = m.material.userData.order;
    if (order != null) { m.renderOrder = order; m.receiveShadow = true; }
    else { m.castShadow = a.key !== 'line' && a.key !== 'sign'; m.receiveShadow = true; }
    m.name = 'hk:' + a.key;
    root.add(m); meshes.push(m);
  }
  // landmark groups
  for (const L of landmarkGroups.values()) {
    const g = new THREE.Group(); g.name = 'landmark:' + L.id;
    for (const [key, a] of L.accs) {
      if (a.empty) continue;
      const m = new THREE.Mesh(a.build(), materialFor(key));
      m.castShadow = key !== 'sign'; m.receiveShadow = true;
      g.add(m);
    }
    root.add(g); L.group = g;
  }
  // tripo stand-in groups (hidden per building once its GLB lands)
  for (const T of tripoGroups) {
    const g = new THREE.Group(); g.name = 'tripo-standin:' + T.b.id;
    for (const [key, a] of T.accs) {
      if (a.empty) continue;
      const m = new THREE.Mesh(a.build(), materialFor(key));
      m.castShadow = key !== 'sign'; m.receiveShadow = true;
      g.add(m);
    }
    root.add(g); T.group = g;
  }

  // ---------------------------------------------------------------- R8 roadside works + knoll dressing
  // Low retaining walls where a lawn / terrace bank rises off the verge (cut), concrete gutters (lipped channel,
  // dark wet floor) along stretches of the flat residential verges. Everything is ONE merged vertex-coloured mesh
  // (1 draw call, no shadow pass); rocks and shrubs on the knolls / treeline banks are two InstancedMeshes.
  const r8 = { wallM: 0, gutterM: 0, wallColliders: 0, rocks: 0, shrubs: 0, tris: 0, calls: 0 };
  {
    const BIN = 8, bins = new Map();
    const binAdd = (x, z, rad) => { const k = Math.floor(x / BIN) + ',' + Math.floor(z / BIN); if (!bins.has(k)) bins.set(k, []); bins.get(k).push([x, z, rad]); };
    for (const p of HM.PROPS) if (p.x != null && p.t !== 'car' && p.t !== 'bus') binAdd(p.x, p.z, 1.3);
    for (const t of HM.YARD_TREES) binAdd(t.x, t.z, 1.6);
    const blockedAt = (x, z) => {
      const i = Math.floor(x / BIN), j = Math.floor(z / BIN);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const L = bins.get((i + di) + ',' + (j + dj));
        if (L && L.some(([px, pz, r]) => Math.hypot(px - x, pz - z) < r)) return true;
      }
      return false;
    };
    const onDrive = (x, z) => HM.DRIVES.some(dv => Math.abs(x - dv.x) < dv.w / 2 + 1.2 && z > Math.min(dv.z0, dv.z1) - 1.2 && z < Math.max(dv.z0, dv.z1) + 1.2)
      || HM.WALKS.some(wk => Math.abs(x - wk.x0) < 1.8 && z > Math.min(wk.z0, wk.z1) - 1.2 && z < Math.max(wk.z0, wk.z1) + 1.2);
    const pos = [], col = [];
    const cv = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
    const scl = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
    const quad = (a, b, c, d, ca, cb, cc, cd) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); col.push(...ca, ...cb, ...cc, ...ca, ...cc, ...cd); };
    const CONC = cv('#a39e93'), STONE = cv('#8b8072'), GUT_IN = cv('#4b4943'), GUT_WET = cv('#262b27');
    const STEP = 1.5;
    for (const r of HM.ROADS) {
      if (r.kind !== 'street' && r.kind !== 'county') continue;
      const hw = HM.roadWidth(r) / 2;
      for (const side of [-1, 1]) {
        // sample the polyline
        const S = [];
        let along = 0;
        for (let i = 0; i < r.pts.length - 1; i++) {
          const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
          const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz * side, nz = ux * side;
          for (let s = (i === 0 ? 0 : STEP / 2); s < len; s += STEP, along += STEP) {
            const x = ax + ux * s, z = az + uz * s;
            const at = o => [x + nx * o, z + nz * o];
            const [wx, wz] = at(hw + 1.25);
            let type = 0;
            const skip = HM.isForestAt(wx, wz) || HM.roadDist(wx, wz, q => q !== r && q.kind !== 'trail').d < 3.2
              || HM.roadDist(wx, wz, q => q === r).d < 0.9 || onDrive(wx, wz) || blockedAt(wx, wz)
              || Math.abs(wx) > HM.HW - 30 || Math.abs(wz) > HM.HD - 30;
            const yToe = surfaceY(wx, wz);
            const yTop = Math.max(...[2.5, 4, 5.5].map(o => surfaceY(...at(hw + o))));
            const rise = yTop - yToe;
            if (!skip) {
              if (rise > 0.45) type = 1;
              else if (r.kind === 'street' && Math.abs(rise) < 0.25 && HM.hash(Math.floor(along / 36), side, r.id.length * 31 + r.pts.length) < 0.55) type = 2;
            }
            S.push({ x, z, nx, nz, ux, uz, type, at, yToe, back: Math.max(surfaceY(...at(hw + 1.7)), surfaceY(...at(hw + 2.5))) });
          }
        }
        // drop runs shorter than 6 m
        for (let i = 0; i < S.length;) {
          let j = i; while (j < S.length && S[j].type === S[i].type) j++;
          if (S[i].type && j - i < 4) for (let k = i; k < j; k++) S[k].type = 0;
          i = j;
        }
        // walls: smoothed top line, stone or concrete per run
        for (let i = 0; i < S.length;) {
          let j = i; while (j < S.length && S[j].type === S[i].type) j++;
          const T = S[i].type;
          if (T === 1) {
            const run = S.slice(i, j), stone = HM.hash(run[0].x, run[0].z, 77) < 0.5;
            const base = stone ? STONE : CONC;
            const top = run.map(p => Math.min(p.yToe + 1.3, Math.max(p.yToe + 0.38, p.back + 0.28)));
            const sm = top.map((v, k) => (top[Math.max(0, k - 1)] + v * 2 + top[Math.min(top.length - 1, k + 1)]) / 4);
            const P = run.map((p, k) => {
              const [fx, fz] = p.at(hw + 1.25), [bx, bz] = p.at(hw + 1.55);
              return { fx, fz, bx, bz, yb: p.yToe - 0.14, yt: sm[k] };
            });
            for (let k = 0; k < P.length - 1; k++) {
              const a = P[k], b = P[k + 1];
              const dk = scl(base, 0.6), lt = scl(base, 1.06), md = scl(base, 0.92);
              quad([a.fx, a.yb, a.fz], [b.fx, b.yb, b.fz], [b.fx, b.yt, b.fz], [a.fx, a.yt, a.fz], dk, dk, md, md);   // road face, wet foot
              quad([a.fx, a.yt, a.fz], [b.fx, b.yt, b.fz], [b.bx, b.yt + 0.02, b.bz], [a.bx, a.yt + 0.02, a.bz], lt, lt, lt, lt);   // coping
              quad([a.bx, a.yt + 0.02, a.bz], [b.bx, b.yt + 0.02, b.bz], [b.bx, a.yb, b.bz], [a.bx, a.yb, a.bz], md, md, dk, dk);   // soil face
              r8.wallM += STEP;
            }
            for (const e of [P[0], P[P.length - 1]]) quad([e.fx, e.yb, e.fz], [e.bx, e.yb, e.bz], [e.bx, e.yt, e.bz], [e.fx, e.yt, e.fz], scl(base, 0.7), scl(base, 0.7), scl(base, 0.92), scl(base, 0.92));
            // colliders in <= 6 m pieces
            for (let k = 0; k < P.length - 1; k += 4) {
              const e = Math.min(P.length - 1, k + 4), a = P[k], b = P[e];
              const cx = (a.fx + b.fx + a.bx + b.bx) / 4, cz = (a.fz + b.fz + a.bz + b.bz) / 4;
              const L = Math.hypot(b.fx - a.fx, b.fz - a.fz), yb = Math.min(a.yb, b.yb);
              collideRot(cx, cz, L, 0.4, Math.atan2(b.fx - a.fx, b.fz - a.fz), Math.max(a.yt, b.yt) - yb, yb);
              r8.wallColliders++;
            }
          } else if (T === 2) {
            const run = S.slice(i, j);
            const O = [0.7, 0.82, 1.38, 1.5].map(o => hw + o);
            const G = run.map(p => O.map(o => { const [x, z] = p.at(o); return [x, surfaceY(x, z), z]; }));
            const up = (v, h) => [v[0], v[1] + h, v[2]];
            for (let k = 0; k < G.length - 1; k++) {
              const a = G[k], b = G[k + 1], L = 0.09, F = 0.015;
              quad(up(a[0], 0), up(b[0], 0), up(b[0], L), up(a[0], L), GUT_IN, GUT_IN, CONC, CONC);                 // road-side lip face
              quad(up(a[0], L), up(b[0], L), up(b[1], L), up(a[1], L), CONC, CONC, CONC, CONC);                     // lip top
              quad(up(a[1], L), up(b[1], L), up(b[1], F), up(a[1], F), CONC, CONC, GUT_IN, GUT_IN);                 // inner face
              quad(up(a[1], F), up(b[1], F), up(b[2], F), up(a[2], F), GUT_WET, GUT_WET, GUT_WET, GUT_WET);         // wet floor
              quad(up(a[2], F), up(b[2], F), up(b[2], L), up(a[2], L), GUT_IN, GUT_IN, CONC, CONC);                 // inner face
              quad(up(a[2], L), up(b[2], L), up(b[3], L), up(a[3], L), CONC, CONC, CONC, CONC);                     // lip top
              quad(up(a[3], L), up(b[3], L), up(b[3], 0), up(a[3], 0), CONC, CONC, GUT_IN, GUT_IN);                 // lawn-side face
              r8.gutterM += STEP;
            }
          }
          i = j;
        }
      }
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, side: THREE.DoubleSide }));
      m.name = 'R8 roadside works'; m.receiveShadow = true; m.castShadow = false;
      root.add(m);
      r8.tris += pos.length / 9; r8.calls++;
    }
    // rocks / shrubs (two instanced draws, no shadow casting)
    const dress = HM.reliefDress ? HM.reliefDress() : [];
    const cap = { rock: coarse ? 60 : 130, shrub: coarse ? 45 : 100 };
    const pick = { rock: [], shrub: [] };
    for (const d of dress) if (pick[d.k].length < cap[d.k] && !blockedAt(d.x, d.z) && !onDrive(d.x, d.z)) pick[d.k].push(d);
    const dummy = new THREE.Object3D(), c = new THREE.Color();
    const inst = (list, geo, mat, set, tint) => {
      if (!list.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((d, i) => { set(d); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); c.set(tint(d)); im.setColorAt(i, c); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.receiveShadow = true; im.castShadow = false; im.computeBoundingSphere();
      root.add(im); r8.calls++; r8.tris += list.length * (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
      return im;
    };
    const ROCK_T = ['#7d776c', '#8a8378', '#6e695f', '#948c7c'], SHRUB_T = ['#3b4a2a', '#45512c', '#34402a', '#525a30'];
    inst(pick.rock, new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, flatShading: true }), d => {
      dummy.position.set(d.x, surfaceY(d.x, d.z) + d.s * 0.12, d.z); dummy.rotation.set(0.3 * Math.sin(d.rot), d.rot, 0.25 * Math.cos(d.rot)); dummy.scale.set(d.s * 1.25, d.s * 0.62, d.s);
      if (d.s > 0.55) collide(d.x - d.s, d.z - d.s, d.x + d.s, d.z + d.s, d.s * 0.7, surfaceY(d.x, d.z));
    }, d => ROCK_T[Math.floor(Math.abs(d.x * 3 + d.z)) % 4]);
    inst(pick.shrub, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), d => {
      dummy.position.set(d.x, surfaceY(d.x, d.z) + d.s * 0.42, d.z); dummy.rotation.set(0, d.rot, 0); dummy.scale.set(d.s * 1.15, d.s * 0.72, d.s);
    }, d => SHRUB_T[Math.floor(Math.abs(d.x + d.z * 3)) % 4]);
    r8.rocks = pick.rock.length; r8.shrubs = pick.shrub.length; r8.tris = Math.round(r8.tris);
  }

  // ---------------------------------------------------------------- far woods
  const far = buildFarWoods(surfaceY, coarse, T.trees);
  root.add(far.mesh);

  // ---------------------------------------------------------------- GLB landmarks
  const glbState = { manifest: null, placed: [], errors: [] };
  // ---------------------------------------------------------------- 2D art
  const { mapArt, mapScale: MAP_S, groundArt } = opts.art || makeHawkinsArt();
  // Landmark colliders join `colliders` once we know whether a hand-built GLB
  // replaced the stand-in (its own collider boxes) or not (the stand-in box).
  // A placed GLB is also repainted onto the map art with its real footprint.
  // Vehicles pop in when loaded; they must not stall boot or collider setup.
  const vehiclesReady = loadVehicleGLBs(root, heroVehicles, VEHICLE_GLB, glbState, surfaceY).catch(e => { glbState.errors.push(String(e)); });
  const tripoReady = loadTripoGLBs(tripoGroups, glbState, surfaceY, root).catch(e => { glbState.errors.push('tripo: ' + String(e)); });
  const ready = Promise.all([
    loadManifestGLBs(landmarkGroups, glbState, surfaceY).catch(e => { glbState.errors.push(String(e)); }),
    tripoReady,
  ]).then(() => {
    for (const T of tripoGroups) colliders.push(...T.colliders);
    const ctx = mapArt.getContext('2d');
    for (const L of landmarkGroups.values()) {
      if (L.glbColliders && L.glbColliders.length) {
        for (const b of [L.main, ...L.parts]) {
          const [x0, z0] = HM.worldToArt(b.x - b.w / 2 - 0.5, b.z - b.d / 2 - 0.5, MAP_S);
          ctx.fillStyle = '#8a9a62'; ctx.fillRect(x0, z0, (b.w + 1) * MAP_S, (b.d + 1) * MAP_S);
        }
        for (const c of L.glbColliders) {
          const [x0, z0] = HM.worldToArt(c.minX, c.minZ, MAP_S);
          ctx.fillStyle = '#c9563c'; ctx.fillRect(x0, z0, (c.maxX - c.minX) * MAP_S, (c.maxZ - c.minZ) * MAP_S);
          ctx.strokeStyle = 'rgba(20,16,12,.75)'; ctx.lineWidth = 1; ctx.strokeRect(x0, z0, (c.maxX - c.minX) * MAP_S, (c.maxZ - c.minZ) * MAP_S);
        }
        colliders.push(...L.glbColliders);
      } else colliders.push(...L.colliders);
    }
  });

  return {
    root, colliders, meshes, landmarkGroups, glbState, ready, mapArt, mapScale: MAP_S, groundArt, loose,
    materials: MAT, vehiclesReady, footAO,   // R4: outdoor-rt.js hooks these
    update(camera) { far.update(camera); },
    stats() { return { r8, contactAO: contactAOCount, footAOVerts: footAO ? footAO.geometry.attributes.position.count : 0, meshes: meshes.length, landmarks: landmarkGroups.size, colliders: colliders.length, farTrees: far.count, glb: glbState.placed.slice(), glbErrors: glbState.errors.slice() }; },
  };
}

// ---------------------------------------------------------------- 2D art
// mapArt: the minimap / Z-map drawing. groundArt: the terrain colour texture.
// Both come from hawkins-map.js drawMapArt, so ground, minimap and full map
// are the same drawing at the same scale.
export function makeHawkinsArt(mapScale = 2, groundScale = 2) {
  const mapArt = document.createElement('canvas');
  mapArt.width = HM.W * mapScale; mapArt.height = HM.D * mapScale;
  HM.drawMapArt(mapArt.getContext('2d', { willReadFrequently: true }), mapScale);
  const groundArt = document.createElement('canvas');
  groundArt.width = HM.W * groundScale; groundArt.height = HM.D * groundScale;
  HM.drawMapArt(groundArt.getContext('2d'), groundScale, { ground: true });
  return { mapArt, mapScale, groundArt, groundScale };
}

// ---------------------------------------------------------------- far woods
const HK_WOODS_FOG = { value: new THREE.Color(0x7c9fbf) };   // R13: R12 DAY.fog, far-woods aerial tint reference
function buildFarWoods(surfaceY, coarse, atlas) {
  // crossed-card normals lean out along the card and up toward the crown top,
  // so one half of each crown faces the sun and the other falls into shade
  const cardNormals = a => {
    const c = Math.cos(a), s = Math.sin(a), n = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
    return [n(-c * 0.62, 0.45, -s * 0.62), n(c * 0.62, 0.45, s * 0.62), n(c * 0.5, 0.82, s * 0.5), n(-c * 0.5, 0.82, -s * 0.5)];
  };
  const step = coarse ? 11 : 8.5;
  const margin = 260;
  // bucketed into 280 m chunks so the frustum culls what is behind the camera
  const FCH = 280, buckets = new Map();
  let count = 0;
  for (let z = -HM.HD - margin; z < HM.HD + margin; z += step) for (let x = -HM.HW - margin; x < HM.HW + margin; x += step) {
    const jx = x + (HM.hash(x, z, 1) - 0.5) * step * 0.9, jz = z + (HM.hash(x, z, 2) - 0.5) * step * 0.9;
    const inside = Math.abs(jx) < HM.HW && Math.abs(jz) < HM.HD;
    if (inside && !HM.isForestAt(jx, jz)) continue;
    // keep off the roads that leave the map
    if (!inside && (Math.abs(jx - 520) < 10 || Math.abs(jz + 30) < 10 && jx > 0)) continue;
    const pick = HM.hash(x, z, 3), cell = pick < 0.32 ? 0 : pick < 0.58 ? 1 : pick < 0.82 ? 2 : 3;
    const h = 12 + HM.hash(x, z, 4) * 8;
    const w = h * 0.62;
    const y = inside ? surfaceY(jx, jz) : -0.6;
    const u0 = cell / 4, u1 = u0 + 0.25;
    const bk = `${Math.floor(jx / FCH)},${Math.floor(jz / FCH)}`;
    let B = buckets.get(bk);
    if (!B) { B = { pos: [], uv: [], nrm: [], col: [], wd: [] }; buckets.set(bk, B); }
    for (const a of [HM.hash(x, z, 5) * Math.PI, HM.hash(x, z, 5) * Math.PI + Math.PI / 2]) {
      const dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2;
      const q = [[jx - dx, y, jz - dz], [jx + dx, y, jz + dz], [jx + dx, y + h, jz + dz], [jx - dx, y + h, jz - dz]];
      const qu = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
      const qn = cardNormals(a);
      for (const i of [0, 1, 2, 0, 2, 3]) { B.pos.push(...q[i]); B.uv.push(...qu[i]); B.nrm.push(...qn[i]); B.col.push(1, 1, 1); B.wd.push(1); }   // R12 wd: forest card
    }
    count++;
  }
  // 镇上的行道树 / 后院树也要有远景替身：不然顺着一条长街看过去，82 m 外的树一下子全没了。
  // 阔叶树一半是秋天的黄 / 橙 / 褐色（和近处实例树的配色一致）
  for (const t of HM.YARD_TREES) {
    const hue = HM.hash(t.x * 3.1, t.z * 1.7, 9);
    const cell = hue < 0.42 ? (HM.hash(t.x, t.z, 11) < 0.5 ? 0 : 1) : hue < 0.62 ? 2 : 3;
    const h = 13 + hue * 7;
    const w = h * 0.66;
    const y = surfaceY(t.x, t.z);
    const u0 = cell / 4, u1 = u0 + 0.25;
    const bk = `${Math.floor(t.x / FCH)},${Math.floor(t.z / FCH)}`;
    let B = buckets.get(bk);
    if (!B) { B = { pos: [], uv: [], nrm: [], col: [], wd: [] }; buckets.set(bk, B); }
    const autumn = hue > 0.42;
    const k = autumn ? (hue - 0.42) / 0.58 : 0;
    // R11: per-card value spread (fixed hash of the position) so the far crowns step in depth instead of one flat tone
    const cv = 0.80 + 0.30 * (((Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1 + 1) % 1);
    const c = (autumn ? [1.12 + k * 0.1, 0.80 - k * 0.12, 0.48 - k * 0.1] : [0.96, 1, 0.92]).map(v => v * cv);
    const a0 = hue * Math.PI;
    for (const a of [a0, a0 + Math.PI / 2]) {
      const dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2;
      const q = [[t.x - dx, y, t.z - dz], [t.x + dx, y, t.z + dz], [t.x + dx, y + h, t.z + dz], [t.x - dx, y + h, t.z - dz]];
      const qu = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
      const qn = cardNormals(a);
      for (const i of [0, 1, 2, 0, 2, 3]) { B.pos.push(...q[i]); B.uv.push(...qu[i]); B.nrm.push(...qn[i]); B.col.push(...c); B.wd.push(0); }   // yard tree: no fill
    }
    count++;
  }
  const near = { value: coarse ? 56 : 70 };
  const m = new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide, color: 0x7f8c6a, vertexColors: true, alphaToCoverage: !coarse });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFarNear = near;
    sh.uniforms.hkR16 = R16U;   // R16
    sh.vertexShader = 'attribute float hkWood;\nvarying float vHkWood;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHkWood = hkWood;');
    sh.fragmentShader = `uniform float uFarNear;
      uniform float hkR16;
      varying float vHkWood;
      float hkBayer2(vec2 a) { a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
      float hkBayer4(vec2 a) { return hkBayer2(0.5 * a) * 0.25 + hkBayer2(a); }
    ` + sh.fragmentShader
      .replace('#include <alphatest_fragment>', `
        // keep crowns from thinning out in the small mips; find the leaf fringe
        vec2 hkTexel = vMapUv * vec2(1024.0, 512.0);
        float hkMip = max(0.0, 0.5 * log2(max(dot(dFdx(hkTexel), dFdx(hkTexel)), dot(dFdy(hkTexel), dFdy(hkTexel)))));
        float hkRim = (1.0 - smoothstep(0.5, 0.96, diffuseColor.a)) * (1.0 - smoothstep(1.5, 4.0, hkMip));
        diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + hkMip * 0.2));
        // R16 (regular dot-matrix holes in the far crowns, street / horizon): the near handoff below was a 4x4 Bayer
        // screen door over 70-90 m and the understory fill another one over 85-150 m - in a frozen frame both read as a
        // sieve. R16: the handoff erodes the alpha instead (the crown grows from its core, the fringe last), BEFORE the
        // coverage sharpening, so it stays a clean silhouette at every step; the understory grows up from the ground.
        float hkFade = smoothstep(uFarNear, uFarNear + 20.0, length(vViewPosition));
        diffuseColor.a -= hkR16 * (1.0 - hkFade) * 0.62;
        // R3: sharpened coverage, so crowns are solid silhouettes instead of translucent paper
        // R10: past ~160 m the edge is left soft (alpha-to-coverage feathers it) - hard cut-out cards read as paper
        float hkSoftA = smoothstep(160.0, 320.0, length(vViewPosition));
        diffuseColor.a = mix(clamp((diffuseColor.a - 0.5) / max(fwidth(diffuseColor.a), 0.0001) + 0.5, 0.0, 1.0), diffuseColor.a, hkSoftA * 0.7);
        // ordered-dither handoff from the instanced trees, fringe erodes first
        if (hkR16 < 0.5 && hkBayer4(gl_FragCoord.xy) >= hkFade) discard;
        diffuseColor.a -= (1.0 - hkR16) * (1.0 - hkFade) * 0.35;
        // R12 (white band under the far crowns / white trunk pillars): below the crown base (atlas v ~0.36) a forest
        // card is bare trunk + transparency, so the bright horizon sky showed between the trunks and the fogged trunks
        // read as pale columns. Forest cards (not yard trees) fill that zone with a dark understory past 85-150 m
        // (ordered-dither fade-in, ragged top edge), the way a real far treeline is solid down to the ground.
        float hkUnderTop = 0.30 + 0.09 * fract(sin(floor(vMapUv.x * 96.0) * 12.9898) * 43758.5453);
        float hkUnderD = vHkWood * smoothstep(85.0, 150.0, length(vViewPosition));
        hkUnderTop = mix(hkUnderTop, hkUnderTop * hkUnderD, hkR16);   // R16: solid, grows up with distance (no dither)
        float hkUnderS = mix(step(hkBayer4(gl_FragCoord.xy + vec2(2.0, 1.0)), hkUnderD * 1.001 - 0.001), step(0.001, hkUnderD), hkR16);
        float hkUnder = (1.0 - smoothstep(hkUnderTop - 0.05, hkUnderTop, vMapUv.y)) * hkUnderS;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(0.085, 0.105, 0.060), hkUnder * (1.0 - clamp(diffuseColor.a, 0.0, 1.0)));
        diffuseColor.a = max(diffuseColor.a, hkUnder);
        #include <alphatest_fragment>`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(0.46, 1.0, smoothstep(0.05, 0.55, vMapUv.y));
        // R11: under-crown darker than the lit top (depth inside the silhouette); trunk zone stays bark-dark
        diffuseColor.rgb *= mix(0.80, 1.06, smoothstep(0.55, 0.95, vMapUv.y));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // sky light on the fringe, sun glow through it when looking toward the sun
        reflectedLight.indirectDiffuse += diffuseColor.rgb * irradiance * hkRim * 0.04;   // R5: was 0.08, lit fringe read as card edges
        #if NUM_DIR_LIGHTS > 0
          float hkToward = pow(max(dot(normalize(-vViewPosition), directionalLights[0].direction), 0.0), 4.0);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.55, 0.46, 0.2) * hkToward * (0.2 + 0.8 * hkRim) * 0.45;
        #endif`);
  };
  // R3: far woods take ~0.74x fog density and fog toward a darker green-blue until the fog is
  // nearly full, so the treeline reads as a dark green silhouette that fades into the haze
  const hkFarCompile = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    hkFarCompile(sh, r);
    // R13: scene fog became the darker ground haze (game.js DAY.fog, white band); the far-woods aerial tint keeps
    // its R12 reference (0x7c9fbf) so the treeline value does not move with it
    sh.uniforms.hkWoodsFog = HK_WOODS_FOG;
    sh.fragmentShader = 'uniform vec3 hkWoodsFog;\n' + sh.fragmentShader.replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        #ifdef FOG_EXP2
          float hkFogF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth * 0.55);
        #else
          float hkFogF = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        // R10 (white band + card silhouettes): the card foot sits in the ground haze (fogs ~35 % more), the crown keeps
        // the darker green-blue aerial tint up to the far end (never the flat fog colour), capped at 0.9 so the far
        // treeline steps into the hills instead of a pale strip
        // R11 (white trunk pillars): the R10 +35 % foot fog turned every trunk into a pale fog-coloured column. The foot
        // now fogs like the crown but toward a darker ground-haze tint, the cap drops to 0.86 (no pale strip, fog kept).
        float hkFoot = 1.0 - smoothstep(0.05, 0.6, vMapUv.y);
        // R12: the foot / understory zone caps lower (0.80) and fogs toward a darker, less blue ground haze; the crown
        // keeps the R11 curve. Fog stays on everywhere (only the tint / cap of the foot changed).
        hkFogF = min(mix(0.86, 0.80, hkFoot), hkFogF);
        vec3 hkFogTint = mix(hkWoodsFog * vec3(0.62, 0.74, 0.70), hkWoodsFog * vec3(0.84, 0.91, 0.94), smoothstep(0.65, 0.95, hkFogF) * (1.0 - hkFoot));
        hkFogTint *= mix(1.0, 0.62, hkFoot);
        hkFogTint = mix(hkFogTint, hkFogTint * vec3(1.06, 1.0, 0.80), hkFoot);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, hkFogTint, hkFogF);
      #endif`);
  };
  m.customProgramCacheKey = () => 'hk-farwoods-v10';   // R13 (hkWoodsFog)
  const mesh = new THREE.Group();
  mesh.name = 'far woods';
  for (const B of buckets.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
    g.setAttribute('hkWood', new THREE.Float32BufferAttribute(B.wd, 1));   // R12
    g.computeBoundingSphere();
    const c = new THREE.Mesh(g, m); c.name = 'far woods';
    mesh.add(c);
  }
  return { mesh, count, update() {} };
}

// ---------------------------------------------------------------- vehicle GLBs
// Parked hero vehicles: load each 8k GLB once, clone per placement, shrink
// textures to 1024 (props never fill the screen). Colliders already exist
// from the procedural placements, so only the visual is swapped in.
async function loadVehicleGLBs(root, heroes, specs, st, surfaceY) {
  if (!heroes.length) return;
  const loader = new GLTFLoader();
  const cache = new Map();
  const shrink = scene => {
    const done = new Set();
    scene.traverse(o => {
      if (!o.isMesh || !o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
          const t = m[k];
          if (!t || !t.image || done.has(t)) continue;
          done.add(t);
          const img = t.image, w = img.width, h = img.height;
          const deskB = Math.min(w, 1024) * Math.min(h, 1024) * 16 / 3;
          TEX_SAVINGS.vehDesk += deskB;
          // R12 phone (2.9 GB static estimate, vehicles the largest share): no normal map (flat shading normal),
          // paint / emissive 1024 -> 512, ORM 512 -> 256 (kept: the factors are 1.0, so a flat ORM would turn every
          // car into rough metal, and outdoor-rt CAR_ROUGH reads tyres / trim from it). Desktop unchanged.
          if (COARSE_TEX && k === 'normalMap') {
            m.normalMap = null; m.needsUpdate = true;
            if (img.close) img.close();
            t.dispose();
            TEX_SAVINGS.veh += deskB; TEX_SAVINGS.vehN++; TEX_SAVINGS.vehDrop++;
            continue;
          }
          const lim = COARSE_TEX ? (k === 'map' || k === 'emissiveMap' ? 512 : 256) : 1024;
          if (!(w > lim || h > lim)) { TEX_SAVINGS.vehGpu += w * h * 16 / 3; continue; }
          const s = lim / Math.max(w, h);
          const c = document.createElement('canvas');
          c.width = Math.round(w * s); c.height = Math.round(h * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          if (img.close) img.close();
          t.image = c; t.needsUpdate = true;
          TEX_SAVINGS.vehGpu += c.width * c.height * 16 / 3;
          if (lim < 1024) { TEX_SAVINGS.veh += deskB - c.width * c.height * 16 / 3; TEX_SAVINGS.vehN++; }
        }
      }
    });
  };
  for (const h of heroes) {
    const spec = specs[h.glb];
    if (!spec) continue;
    try {
      if (!cache.has(h.glb)) {
        const g = await loader.loadAsync(`./assets/models/vehicles/${h.glb}_30k.glb`);
        shrink(g.scene);
        cache.set(h.glb, g.scene);
      }
      const obj = cache.get(h.glb).clone(true);
      const scale = spec.len / 0.98;
      obj.scale.setScalar(scale);
      if (h.color) {   // mild paint tint so same-model cars differ
        const tint = new THREE.Color(h.color).lerp(new THREE.Color(0xffffff), 0.72);
        obj.traverse(o => {
          if (!o.isMesh || !o.material) return;
          o.material = Array.isArray(o.material) ? o.material.map(m => { const c = m.clone(); c.color.multiply(tint); return c; })
            : (() => { const c = o.material.clone(); c.color.multiply(tint); return c; })();
        });
      }
      // procedural cars: length along Z, nose +Z. GLB: length along X
      // (wagon along Z). Rotate so the nose matches the placement rot.
      obj.rotation.y = h.rot + (spec.frontX ? -Math.PI / 2 : 0);
      obj.position.set(h.x, surfaceY(h.x, h.z), h.z);
      {   // R8: sit on the ground plane under the wheelbase (drives now ramp up the house terraces)
        const fx = Math.sin(h.rot), fz = Math.cos(h.rot), L2 = spec.len * 0.38, W2 = 0.8;
        const yF = surfaceY(h.x + fx * L2, h.z + fz * L2), yB = surfaceY(h.x - fx * L2, h.z - fz * L2);
        const yR = surfaceY(h.x + fz * W2, h.z - fx * W2), yL = surfaceY(h.x - fz * W2, h.z + fx * W2);
        const gF = (yF - yB) / (2 * L2), gR = (yR - yL) / (2 * W2);
        if (Math.abs(gF) > 0.009 || Math.abs(gR) > 0.009) {
          // world gradient from the car-frame gradients, then tilt the yawed car onto that plane
          const gx = gF * fx + gR * fz, gz = gF * fz - gR * fx;
          const n = new THREE.Vector3(-gx, 1, -gz).normalize();
          obj.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n));
          obj.position.y = Math.min((yF + yB + yL + yR) / 4, obj.position.y) ;
        }
      }
      obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      obj.name = 'vehicle:' + h.glb;
      root.add(obj);
      st.placed.push({ id: 'vehicle:' + h.glb, file: h.glb + '_30k.glb' });
    } catch (err) { st.errors.push('vehicle ' + h.glb + ': ' + (err && err.message || err)); }
  }
}

// ---------------------------------------------------------------- Tripo GLB buildings
// Variant GLBs in assets/models/buildings/. Measured convention (Blender
// renders of the shipped files): nine variants face +X with the facade
// spanning Z and depth 1.0 along X; diner faces +Z with the facade
// spanning X. The wrapper below re-centres every model to the placement
// convention: origin = front-door ground centre, front faces +Z,
// building extends -Z.
// The 2026-12-09 variant batch (storefront_b/c/d, house_splitlevel,
// house_capecod, house_farmhouse, motel, library, fire_station,
// water_tower) was normalised with the quaternion-mode rotation fix, so
// those GLBs already face +Z with facade width 1.0 along X and must NOT
// go through the +X wrapper rotation.
const TRIPO_TINTED = new Set(['house_ranch', 'house_colonial', 'storefront_a', 'storefront_b', 'storefront_c', 'storefront_d', 'house_splitlevel', 'house_capecod', 'house_farmhouse']);
const TRIPO_FRONT_X = new Set(['bank', 'storefront_a', 'gas_station', 'house_ranch', 'house_colonial', 'school', 'police_station', 'church', 'supermarket']);
async function loadTripoGLBs(groups, st, surfaceY, root) {
  if (!groups.length) return;
  const loader = new GLTFLoader();
  const variants = [...new Set(groups.map(T => T.b.tripo))];
  const models = new Map();
  for (const v of variants) {
    try {
      const [g0, g1] = await Promise.all([
        loader.loadAsync('./assets/models/buildings/' + v + '.glb'),
        loader.loadAsync('./assets/models/buildings/' + v + '_lod1.glb').catch(() => null),
      ]);
      capBuildingTextures(g0.scene, false); prepWallDetail(g0.scene);   // building mobile cap (desktop: no-op)
      if (g1) { capBuildingTextures(g1.scene, true); prepWallDetail(g1.scene); await swapFarAtlas(g1.scene, './assets/models/buildings/' + v + '_lod1.glb'); }   // R11: far LOD maps 1024 -> 512 (+ building mobile cap); R13: baked far atlas
      const box = new THREE.Box3().setFromObject(g0.scene);
      const size = box.getSize(new THREE.Vector3());
      const frontX = TRIPO_FRONT_X.has(v);
      models.set(v, {
        g0: g0.scene, g1: g1 && g1.scene, frontX,
        facadeW: frontX ? size.z : size.x, depthD: frontX ? size.x : size.z, h: size.y,
        box0: box, box1: g1 ? new THREE.Box3().setFromObject(g1.scene) : box,
      });
    } catch (err) { st.errors.push('tripo ' + v + ': ' + (err && err.message || err)); }
  }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  for (const T of groups) {
    const b = T.b, M = models.get(b.tripo);
    if (!M) continue;
    const [fx] = HM.FACE_VEC[b.face || 'S'];
    const span = fx ? b.d : b.w, depth = fx ? b.w : b.d;
    let targetH = b.h;
    if (b.kind === 'house') targetH = b.h + Math.min(3.4, Math.max(1.5, Math.min(b.w, b.d) * 0.28));
    if (b.kind === 'church') targetH = b.h + 6.5;
    const sy = targetH / M.h;
    let sx, sz;
    if (b.kind === 'house') {
      sx = clamp(span / M.facadeW, sy * 0.8, sy * 1.3);
      // the model is centred on the door point; keep its walls inside the
      // footprint so a colonial never grows into its attached garage
      sx = Math.max(sy * 0.7, Math.min(sx, (span - 2 * Math.abs(b.doorOff || 0) + 0.6) / M.facadeW));
      sz = clamp(depth / M.depthD, sx * 0.5, sx * 1.3);
    } else {
      sx = span / M.facadeW;
      // wide standalone civic buildings: cap the horizontal stretch and let
      // the model sit centred with open ground at the sides instead of
      // smearing the facade 3x+ (row buildings keep full span)
      if (b.id === 'library' || b.id === 'police_station' || b.id === 'high_school' || b.id === 'fire_station' || b.id === 'motel') sx = Math.min(sx, sy * 2.2);
      // depth fits the footprint; the clamp only bounds axis distortion
      // (a shallower model leaves a hidden gap at the back of the block)
      sz = clamp(depth / M.depthD, sx * 0.5, sx * 2);
    }
    const mk = (src, box) => {
      const inner = src.clone(true);
      inner.traverse(m => {
        if (m.isMesh) {
          m.castShadow = true; m.receiveShadow = true;
          if (TRIPO_TINTED.has(b.tripo)) {
            m.material = m.material.clone();
            m.material.color.lerp(new THREE.Color(b.wall), 0.22);
            if (m.material.userData.hkSpan) surfaceDetail(m.material, 'wall', m.material.userData.hkSpan);
          }
        }
      });
      const wrap = new THREE.Group();
      if (M.frontX) {
        // front plane x=box.max.x, facade centre z, ground y -> origin; +X -> +Z
        inner.position.set(-box.max.x, -box.min.y, -(box.min.z + box.max.z) / 2);
        wrap.rotation.y = -Math.PI / 2;
      } else {
        inner.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -box.max.z);
      }
      wrap.add(inner);
      return wrap;
    };
    let obj = mk(M.g0, M.box0);
    if (M.g1) {
      const lod = new THREE.LOD();
      lod.addLevel(obj, 0);
      lod.addLevel(mk(M.g1, M.box1), 70);
      obj = lod;
    }
    const door = HM.doorOf(b, 0);
    obj.position.set(door.x, surfaceY(door.x, door.z), door.z);
    obj.rotation.y = HM.FACE_ROT[b.face || 'S'];
    obj.scale.set(sx, sy, sz);
    obj.name = 'tripo:' + b.id;
    obj.userData.hkTripo = b.tripo;   // R29: Tripo variant (r29-look siding hook picks the house_* atlases)
    root.add(obj);
    T.group.visible = false;
    T.glb = obj;
    st.placed.push({ id: b.id, file: b.tripo });
  }
}

// ---------------------------------------------------------------- GLB manifest
const LANDMARK_KEYS = {
  wheeler_house: ['wheeler'], byers_house: ['byershouse', 'byers'], police_station: ['police'], hawkins_lab: ['hawkinslab', 'lab', 'laboratory'],
  middle_school: ['middleschool', 'school'], melvalds: ['melvald'], bennys: ['benny'], library: ['library', 'courthouse'],
  harrington_house: ['harrington'], hopper_trailer: ['hopper', 'trailer'],
};
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function loadManifestGLBs(groups, st, surfaceY) {
  let man;
  try {
    const r = await fetch('./assets/town/manifest.json', { cache: 'no-store' });
    if (!r.ok) return;
    man = await r.json();
  } catch (e) { return; }
  st.manifest = man;
  let entries = Array.isArray(man) ? man : Array.isArray(man.buildings) ? man.buildings : Array.isArray(man.assets) ? man.assets
    : Object.entries(man.buildings || man).map(([k, v]) => (typeof v === 'object' ? { id: k, ...v } : null)).filter(Boolean);
  const loader = new GLTFLoader();
  for (const e of entries) {
    const key = norm(e.id || e.name || e.key || e.file);
    const lid = Object.keys(LANDMARK_KEYS).find(l => LANDMARK_KEYS[l].some(k => key.includes(k)) && !(l === 'byers_house' && key.includes('castle')));
    const L = lid && groups.get(lid);
    if (!L || L.glb) continue;
    const resolve = f => {
      if (!f) return null;
      if (f.startsWith('web/')) return './' + f.slice(4);
      if (f.startsWith('assets/')) return './' + f;
      if (/^(\.|\/|https?:)/.test(f)) return f;
      return './assets/town/' + f;
    };
    const file = resolve(e.file || e.glb || e.path || e.url || e.model);
    if (!file) continue;
    const lod1 = resolve(e.lod1);
    try {
      const [gltf, gl1] = await Promise.all([loader.loadAsync(file), lod1 ? loader.loadAsync(lod1).catch(() => null) : null]);
      capBuildingTextures(gltf.scene, false);   // building mobile cap (desktop: no-op)
      if (gl1) { capBuildingTextures(gl1.scene, true); await swapFarAtlas(gl1.scene, lod1); }   // R11: far-only LOD maps (+ building mobile cap); R13: baked far atlas
      const b = L.main;
      const door = HM.doorOf(b, 0);
      let obj = gltf.scene;
      if (gl1) {
        // near: full model, past 70 m the lighter LOD1
        const lod = new THREE.LOD();
        lod.addLevel(gltf.scene, 0);
        lod.addLevel(gl1.scene, 70);
        obj = lod;
      }
      obj.position.set(door.x, surfaceY(door.x, door.z), door.z);
      const rot = HM.FACE_ROT[b.face] + (+e.rotY || 0);
      obj.rotation.y = rot;
      if (e.scale) obj.scale.setScalar(+e.scale);
      obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      obj.name = 'glb:' + lid;
      L.group.parent.add(obj);
      L.group.visible = false;
      L.glb = obj;
      // collider boxes in model space -> world AABBs (rotations are multiples of 90 deg)
      const boxes = Array.isArray(e.colliders) && e.colliders.length ? e.colliders
        : e.bbox ? [e.bbox] : null;
      if (boxes) {
        const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot)), k = +e.scale || 1;
        L.glbColliders = boxes.map(bx => {
          const pts = [[bx.min[0], bx.min[2]], [bx.max[0], bx.max[2]]].map(([x, z]) => [door.x + (x * c + z * s) * k, door.z + (-x * s + z * c) * k]);
          return { minX: Math.min(pts[0][0], pts[1][0]), maxX: Math.max(pts[0][0], pts[1][0]), minZ: Math.min(pts[0][1], pts[1][1]), maxZ: Math.max(pts[0][1], pts[1][1]), h: (bx.max[1] - bx.min[1]) * k, y: 0 };
        });
      }
      st.placed.push({ id: lid, file });
    } catch (err) { st.errors.push(lid + ': ' + (err && err.message || err)); }
  }
}

// ---------------------------------------------------------------- alignment check
// For every landmark and a sample of roads: is the map art painting a
// building / road at that world point, and does a vertical ray in the 3D
// world hit a building / road there? Returns per-item pixel coordinates too.
export function alignCheck(world, extraRoots = []) {
  const ctx = world.mapArt.getContext('2d');
  const s = world.mapScale;
  const ray = new THREE.Raycaster();
  const roots = [world.root, ...extraRoots];
  const hitY = (x, z, filter) => {
    ray.set(new THREE.Vector3(x, 80, z), new THREE.Vector3(0, -1, 0));
    ray.far = 200;
    const shown = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const hits = ray.intersectObjects(roots, true).filter(h => shown(h.object) && (!filter || filter(h.object)));
    return hits.length ? hits[0].point.y : null;
  };
  const out = { landmarks: [], roads: { n: 0, artOk: 0, worldOk: 0 }, buildings: { n: 0, artOk: 0, worldOk: 0 } };
  const isRoof = px => !(px[1] > px[0] + 10 && px[1] > px[2]);   // not a green ground pixel
  for (const b of HM.BUILDINGS) {
    const [ax, az] = HM.worldToArt(b.x, b.z, s);
    const px = ctx.getImageData(Math.round(ax), Math.round(az), 1, 1).data;
    const y = hitY(b.x, b.z, o => !/far woods|hk:(asphalt|concrete|gravel|dirt|line|shoulder)/.test(o.name));
    const artOk = isRoof(px), worldOk = y != null && y > 1.5;
    out.buildings.n++; if (artOk) out.buildings.artOk++; if (worldOk) out.buildings.worldOk++;
    if (b.landmark && !b.landmark.endsWith('__part')) out.landmarks.push({ id: b.id, world: [+b.x.toFixed(1), +b.z.toFixed(1)], artPx: [Math.round(ax), Math.round(az)], artRGB: [px[0], px[1], px[2]], roofY: y && +y.toFixed(2), ok: artOk && worldOk });
  }
  for (const r of HM.ROADS) {
    if (r.kind === 'trail') continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x0, z0] = r.pts[i], [x1, z1] = r.pts[i + 1];
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
      const [ax, az] = HM.worldToArt(x, z, s);
      const px = ctx.getImageData(Math.round(ax), Math.round(az), 1, 1).data;
      const artOk = Math.abs(px[0] - px[1]) < 24 && Math.abs(px[1] - px[2]) < 30 || px[0] > px[1];   // grey or brown, not green
      const y = hitY(x, z, o => /hk:(asphalt|concrete|gravel|dirt|line|shoulder)/.test(o.name));
      out.roads.n++; if (artOk) out.roads.artOk++; if (y != null) out.roads.worldOk++;
    }
  }
  return out;
}
