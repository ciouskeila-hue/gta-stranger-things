// R21 (combat_overhaul/outdoor_aaa/brief_r21.md): reference-photo approach round.
// Refs: Byers house (dense green canopy, dappled shade, dry grass, porch chairs/bike/old car),
// Victorian house (detail/porch/shrubs/gravel/dapple), bike street (autumn trees, low sun, warm),
// Eleven quarry (mud/puddles/dry grass/rock). Measured gap: refs mean 85-99 dark% 15-40 green% up
// to 38; game R19 mean ~63 dark% ~60 green% ~4. So: brighter warm sun + blue sky fill, denser
// greener crowns, dappled shade on ground/road/walls, dry-grass/dirt ground, lived-in props.
// Gate: ?r21=0 at boot = not installed; window.hkR21(0|1) live = same-frame A/B back to the R20
// look (uniform + group visibility + light/exposure restore, never a recompile).
import * as THREE from './vendor/three.module.min.js';
import { R23U } from './r23-look.js';
import { R25_ON, R25K, R25_DECL } from './r25-gate.js';   // R25 (brief_r25 #4): ground 'fallen-leaf litter' patches dark olive-brown instead of orange (hkR25); ?r25=0 = exact R24 strings   // R23: lower / blunter dry-grass fans while hkR23 is on (refill only)

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R21_ON = Q.get('r21') !== '0';
export const R21U = { value: R21_ON ? 1 : 0 };
export const R21_STATS = { hooked: {}, skipped: 0, canopyCards: 0, shrubs: 0, chairs: 0, bikes: 0, clutter: 0, scatter: {} };

const LIB = `
uniform float hkR21;
uniform vec3 hkR21Sun;
varying vec3 vR21W;
varying vec3 vR21N;
float r21Hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + 0.0193); q += dot(q, q.yzx + 31.32); return fract((q.x + q.y) * q.z); }
float r21Noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(r21Hash(i), r21Hash(i + vec2(1.0, 0.0)), u.x), mix(r21Hash(i + vec2(0.0, 1.0)), r21Hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float r21Fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * r21Noise(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 17.3; a *= 0.5; }
  return s / 0.875;
}
`;

// albedo stage (after R18/R19/R20 colour work, at roughnessmap_fragment): reference palette push
function albedoGLSL(kind) {
  const body = {
    leaf: `
      float r21Lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(r21Lum), c, 1.38);                                   // saturation (ref sat ~0.49)
      c *= vec3(0.80, 1.16, 0.66);                                      // dense green, not olive-grey
      float r21Aut = smoothstep(0.58, 0.86, r21Fbm(w.xz * 0.055 + w.y * 0.045 + 3.0));
      c = mix(c, c * vec3(1.55, 0.98, 0.42), r21Aut * 0.55);            // autumn-turned clumps (bike ref)
      c *= 1.0 + 0.20 * clamp(n.y, 0.0, 1.0);                           // sunlit crown top
      c *= 1.16;`,
    ground: `
      float r21Dry = smoothstep(0.44, 0.76, r21Fbm(w.xz * 0.042) * 0.68 + r21Fbm(w.xz * 0.34 + 9.0) * 0.32);
      c *= mix(vec3(1.0), vec3(1.62, 1.34, 0.60), r21Dry * 0.80);       // dry straw patches (Byers yard)
      float r21Dirt = smoothstep(0.60, 0.84, r21Fbm(w.xz * 0.10 + 31.0));
      c = mix(c, c * vec3(1.30, 0.98, 0.62) + vec3(0.014, 0.009, 0.003), r21Dirt * 0.62); // bare dirt
      float r21Gr = step(0.86, r21Noise(w.xz * 7.0));
      c = mix(c, vec3(0.30, 0.29, 0.26), r21Gr * 0.35);                 // gravel speckle
      float r21Lf = step(0.80, r21Noise(w.xz * 3.1 + 47.0)) * smoothstep(0.4, 0.7, r21Fbm(w.xz * 0.07 + 51.0));
      c = mix(c, c * ${R25_ON ? 'mix(vec3(1.5, 0.85, 0.4), vec3(0.78, 0.74, 0.50), hkR25)' : 'vec3(1.5, 0.85, 0.4)'}, r21Lf * 0.55);               // fallen-leaf litter
      c *= 1.10;`,
    road: `
      float r21Dust = smoothstep(0.36, 0.74, r21Fbm(w.xz * 0.06 + 13.0) * 0.7 + r21Fbm(w.xz * 0.5) * 0.3);
      c *= mix(vec3(1.0), vec3(1.34, 1.22, 1.0), r21Dust * 0.72);       // warm dirt dust on asphalt
      float r21Gr2 = step(0.88, r21Noise(w.xz * 9.0 + 5.0));
      c = mix(c, vec3(0.34, 0.33, 0.30), r21Gr2 * 0.30);                // gravel
      c *= 1.08;`,
    wall: `
      float r21Streak = smoothstep(0.52, 0.90, r21Noise(vec2((w.x + w.z) * 1.35, w.y * 0.10) + 7.0));
      c *= 1.0 - 0.20 * r21Streak;                                      // rain streaks / grime
      float r21Patch = smoothstep(0.55, 0.85, r21Fbm(vec2(w.x + w.z, w.y) * 0.16 + 19.0));
      c *= mix(vec3(1.0), vec3(0.88, 0.86, 0.78), r21Patch * 0.55);     // weathered patches
      c *= vec3(1.10, 1.07, 1.02);                                      // warm sunlit siding lift`,
    roof: `
      c *= 0.82 + 0.42 * r21Fbm(w.xz * 0.85);                            // shingle value breakup
      float r21Moss = smoothstep(0.58, 0.86, r21Fbm(w.xz * 0.14 + 23.0));
      c = mix(c, c * vec3(0.62, 1.05, 0.55), r21Moss * 0.45);           // moss
      c *= 1.12;`,
    skin: `c *= vec3(1.06, 1.02, 0.98);`,
    glass: `c *= vec3(1.05, 1.08, 1.12);`,
    generic: `
      float r21Lum2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(r21Lum2), c, 1.16);
      c *= vec3(1.07, 1.05, 1.0);`,
  }[kind] || '';
  return `if (hkR21 > 0.001) {
    vec3 c = diffuseColor.rgb;
    vec3 w = vR21W;
    vec3 n = normalize(vR21N);
    ${body}
    diffuseColor.rgb = mix(diffuseColor.rgb, c, hkR21);
  }`;
}

// final stage (after R20 lumen, before opaque_fragment): brightness lift toward ref mean,
// dappled tree shade, highlight knee (no wash-out), far pale-cloth anti-ghost cap.
function finalGLSL(kind) {
  const dapple = { ground: 0.52, road: 0.58, wall: 0.48, roof: 0.34, generic: 0.22 }[kind] || 0;
  const lift = { leaf: 1.10, ground: 1.13, road: 1.12, wall: 1.10, roof: 1.08, skin: 1.05, glass: 1.04, generic: 1.09 }[kind] || 1.08;
  return `if (hkR21 > 0.001) {
    vec3 r21N = normalize(vR21N);
    float r21L = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
    float r21Dark = 1.0 - smoothstep(0.04, 0.42, r21L);
    // sky-blue fill from above + warm ground bounce below, albedo-scaled, dark areas only
    vec3 r21Fill = vec3(0.10, 0.14, 0.20) * clamp(r21N.y * 0.5 + 0.5, 0.0, 1.0)
                 + vec3(0.11, 0.085, 0.045) * clamp(-r21N.y, 0.0, 1.0);
    vec3 r21Out = outgoingLight * ${lift.toFixed(2)} + diffuseColor.rgb * r21Fill * (0.35 + 0.85 * r21Dark);
    ${dapple ? `
    // dappled tree shade: large canopy-cover mask x fine leaf-gap pattern, projected along the sun
    vec2 r21P = vR21W.xz + hkR21Sun.xz / max(hkR21Sun.y, 0.18) * vR21W.y * 0.55;
    float r21Cover = smoothstep(0.48, 0.78, r21Fbm(vR21W.xz * 0.016 + 7.0));
    float r21Pat = r21Fbm(r21P * 1.55) * 0.62 + r21Noise(r21P * 4.6) * 0.38;
    float r21Shade = smoothstep(0.47, 0.69, r21Pat) * r21Cover * ${dapple.toFixed(2)};
    float r21Up = ${kind === 'wall' ? '0.85' : 'clamp(r21N.y, 0.0, 1.0)'};
    r21Out *= mix(1.06, 0.79, r21Shade * r21Up);                        // bright warm gaps / cool shade
    r21Out = mix(r21Out, r21Out * vec3(0.92, 0.98, 1.10), r21Shade * r21Up * 0.6);` : ''}
    ${(kind === 'generic' || kind === 'skin') ? `
    // anti-ghost: far pale low-saturation cloth must not glow after the lift (R17 lesson)
    float r21AlbL = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
    float r21AlbS = (r21AlbL - min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b)) / max(r21AlbL, 1e-4);
    float r21Pale = smoothstep(0.10, 0.30, r21AlbL) * (1.0 - smoothstep(0.08, 0.25, r21AlbS));
    r21Out *= 1.0 - 0.38 * r21Pale * smoothstep(8.0, 18.0, length(vViewPosition));` : ''}
    // highlight soft knee: lift shadows/mids, do not wash sunlit areas white
    float r21L2 = dot(r21Out, vec3(0.2126, 0.7152, 0.0722));
    r21Out = mix(r21Out, r21Out * (0.85 + (r21L2 - 0.85) * 0.55) / max(r21L2, 1e-4), smoothstep(0.85, 1.35, r21L2));
    outgoingLight = mix(outgoingLight, r21Out, hkR21);
  }`;
}

function classify(mesh, mat) {
  const mn = (mesh?.name || '').toLowerCase();
  const name = `${mn} ${(mat.name || '').toLowerCase()}`;
  if (mn.startsWith('hk:wall') || mn.startsWith('hk:trim')) return 'wall';
  if (mn.startsWith('hk:roof')) return 'roof';
  if (/hk:(asphalt|concrete|shoulder|line)/.test(mn)) return 'road';
  if (/hk:(gravel|dirt|lawn|ground)/.test(mn)) return 'ground';
  if (mat.vertexColors && mat.map && mesh.geometry) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    if (bb && (bb.max.x - bb.min.x) > 40 && (bb.max.z - bb.min.z) > 40)
      return (mat.roughness || 0) > 0.93 ? 'roof' : 'wall';
  }
  if ((mat.alphaTest || 0) > 0.1 || /leaf|leaves|tree|canopy|far woods|foliage/.test(name)) return 'leaf';
  if (/skin|face|head|hand|ear|neck/.test(name)) return 'skin';
  if (/glass|window|pane/.test(name)) return 'glass';
  if (/ground|lawn|terrain/.test(name)) return 'ground';
  if (/road|asphalt|walk|shoulder/.test(name)) return 'road';
  return 'generic';
}

const hash2 = (x, z, s = 0) => {
  const h = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

export function installR21({ scene, sunDir, surfaceY, buildings = () => [], trees = () => [],
  lawnAt = null, coarse = false, lights = null, canopy = true }) {
  const group = new THREE.Group();
  group.name = 'R21 reference approach';
  const sunU = { value: sunDir };
  const seen = new WeakSet();
  let frameNo = 0;

  // ---- material hooks (chained after R15-R20; hkR21(0) = exact R20 shading, no recompile)
  const hookScene = () => scene.traverse(o => {
    if (!o.isMesh && !o.isSkinnedMesh) return;
    if (o.userData.r21Own) return;   // our own scatter/props keep their authored colours
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      if (!mat.isMeshStandardMaterial) { R21_STATS.skipped++; continue; }
      if (mat.transparent && (mat.opacity ?? 1) < 0.45 && !/glass|window/.test((mat.name || '').toLowerCase())) { R21_STATS.skipped++; continue; }
      const kind = classify(o, mat);
      R21_STATS.hooked[kind] = (R21_STATS.hooked[kind] || 0) + 1;
      const prev = mat.onBeforeCompile;
      const prevKey = mat.customProgramCacheKey;
      mat.onBeforeCompile = (shader, r) => {
        if (prev) prev.call(mat, shader, r);
        shader.uniforms.hkR21 = R21U;
        shader.uniforms.hkR21Sun = sunU;
        if (R25_ON && kind === 'ground') shader.uniforms.hkR25 = R25K;
        shader.vertexShader = 'varying vec3 vR21W;\nvarying vec3 vR21N;\n' + shader.vertexShader.replace(
          '#include <worldpos_vertex>', `#include <worldpos_vertex>
          { vec4 r21WP = vec4(transformed, 1.0); vec3 r21ON = objectNormal;
            #ifdef USE_INSTANCING
              r21WP = instanceMatrix * r21WP; r21ON = mat3(instanceMatrix) * r21ON;
            #endif
            vR21W = (modelMatrix * r21WP).xyz;
            vR21N = normalize(mat3(modelMatrix) * r21ON); }`);
        let frag = (R25_ON && kind === 'ground' ? R25_DECL : '') + LIB + shader.fragmentShader;
        if (kind === 'leaf') {
          // fatter crowns: alpha coverage boost so leaf cards close up (dense canopy, ref #1)
          frag = frag.replace('#include <alphatest_fragment>',
            'diffuseColor.a = mix(diffuseColor.a, min(1.0, diffuseColor.a * 1.45 + 0.10), hkR21);\n#include <alphatest_fragment>');
        }
        frag = frag
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + albedoGLSL(kind))
          .replace('#include <opaque_fragment>', finalGLSL(kind) + '\n#include <opaque_fragment>');
        shader.fragmentShader = frag;
      };
      mat.customProgramCacheKey = function () {
        return (prevKey ? prevKey.call(this) : '') + '|r21-' + kind + (R25_ON && kind === 'ground' ? '-r25' : '');
      };
      mat.needsUpdate = true;
    }
  });
  hookScene();

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const own = m => { m.userData.r21Own = 1; group.add(m); return m; };

  // ---- dense canopy fill: procedural leaf-cluster cards inside existing crowns
  // R22: these big disc cards are not built while the R22 trees are on at boot (canopy=false); canopy(true) builds
  // them lazily for a live hkR22(0) A/B, so ?r22=0 / hkR22(0) still give the R21 look.
  let canopyMesh = null;
  function buildCanopy() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const cx = cv.getContext('2d');
    cx.clearRect(0, 0, 256, 256);
    let seed = 12345;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // irregular multi-lobe cluster with holes: no circular disc silhouette
    const lobes = [];
    for (let i = 0; i < 11; i++) {
      const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.7) * 62;
      lobes.push([128 + Math.cos(a) * d, 128 + Math.sin(a) * d * 0.88, 26 + rnd() * 44]);
    }
    for (let i = 0; i < 3400; i++) {
      const L = lobes[(rnd() * lobes.length) | 0];
      const x = L[0] + (rnd() + rnd() - 1) * L[2], y = L[1] + (rnd() + rnd() - 1) * L[2] * 0.9;
      const dx = (x - 128) / 122, dy = (y - 128) / 112, rr = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
      const edge = 0.80 + 0.13 * Math.sin(ang * 3 + 1.7) + 0.08 * Math.sin(ang * 7 + 0.4) + 0.05 * Math.sin(ang * 13);
      if (rr > edge) continue;                                   // ragged outline, not a disc
      if (Math.sin(x * 0.11 + y * 0.07) * Math.sin(y * 0.13 - x * 0.05) > 0.72 && rnd() < 0.75) continue; // sky holes
      const g = 88 + rnd() * 118, warm = rnd();
      const fade = rr > edge - 0.16 ? 0.55 : 0.95;               // sparse fringe
      cx.fillStyle = warm > 0.84
        ? `rgba(${165 + rnd() * 70 | 0},${112 + rnd() * 48 | 0},34,${fade})`
        : `rgba(${34 + rnd() * 52 | 0},${g | 0},${26 + rnd() * 42 | 0},${fade})`;
      cx.beginPath();
      cx.ellipse(x, y, 1.7 + rnd() * 4.6, 1.2 + rnd() * 2.8, rnd() * Math.PI, 0, Math.PI * 2);
      cx.fill();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 1, metalness: 0, emissive: 0x0e1c09, emissiveIntensity: 0.55 });
    mat.name = 'r21 canopy';
    const list = (trees() || []).filter(t => t && t.height > 3);
    const keep = coarse ? 0.22 : 0.45;
    const spots = list.filter(t => hash2(t.x, t.z, 101) < keep);
    const per = coarse ? 2 : 3;
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, Math.max(1, spots.length * per));
    let n = 0;
    for (const t of spots) {
      const w = (t.width || 6) * 0.78, h = t.height || 9;
      for (let k = 0; k < per; k++) {
        const yaw = hash2(t.x, t.z, 110 + k) * Math.PI;
        dummy.position.set(
          t.x + (hash2(t.x, t.z, 120 + k) - 0.5) * w * 0.35,
          t.y + h * (0.64 + hash2(t.x, t.z, 130 + k) * 0.18),
          t.z + (hash2(t.x, t.z, 140 + k) - 0.5) * w * 0.35);
        if (k === 2) dummy.rotation.set(-Math.PI / 2 + (hash2(t.x, t.z, 150) - 0.5) * 0.5, 0, yaw);
        else dummy.rotation.set((hash2(t.x, t.z, 160 + k) - 0.5) * 0.35, yaw, (hash2(t.x, t.z, 170 + k) - 0.5) * 0.3);
        dummy.scale.set(w * (0.68 + hash2(t.x, t.z, 180 + k) * 0.42), h * (0.34 + hash2(t.x, t.z, 185 + k) * 0.16), 1);
        dummy.updateMatrix();
        im.setMatrixAt(n, dummy.matrix);
        const hue = t.hue ?? hash2(t.x, t.z, 190);
        if (hue > 0.62) col.setRGB(1.25, 0.92, 0.55);        // autumn crown tint
        else col.setRGB(0.92 + hue * 0.22, 1.14, 0.80 + hue * 0.2);
        im.setColorAt(n, col);
        n++;
      }
    }
    im.count = n;
    im.frustumCulled = false;
    own(im);
    R21_STATS.canopyCards = n;
    im.name = 'r21 canopy cards';
    canopyMesh = im;
    return im;
  }
  if (canopy) buildCanopy();

  let shrubMesh = null;   // R23: the leafy shrub copies these instance matrices / colours
  // ---- lived-in props along house walls: shrubs, chairs, bicycles, crates/barrels (avoid roads)
  {
    const list = (buildings() || []).filter(b => b && b.h > 2.4 && b.h < 20
      && (b.maxX - b.minX) > 2.5 && (b.maxX - b.minX) < 45 && (b.maxZ - b.minZ) > 2.5 && (b.maxZ - b.minZ) < 45);
    const shrubSpots = [], chairSpots = [], bikeSpots = [], clutterSpots = [];
    const okSpot = (x, z) => !lawnAt || lawnAt(x, z) > 0.02;
    for (const b of list) {
      const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
      // pick the side with the most lawn (front yard), hash-rotated tie-break; road sides score 0
      let side = Math.floor(hash2(cx, cz, 201) * 4), bestScore = -1;
      for (let k = 0; k < 4; k++) {
        const sd = (side + k) % 4, ax = sd >= 2;
        const px = ax ? cx : (sd === 0 ? b.minX - 1.6 : b.maxX + 1.6);
        const pz = ax ? (sd === 2 ? b.minZ - 1.6 : b.maxZ + 1.6) : cz;
        const score = lawnAt ? lawnAt(px, pz) : 0.5;
        if (score > bestScore) { bestScore = score; side = sd; }
      }
      const alongX = side >= 2;
      const len = alongX ? b.maxX - b.minX : b.maxZ - b.minZ;
      const at = (t, off) => alongX
        ? [b.minX + t * (b.maxX - b.minX), (side === 2 ? b.minZ - off : b.maxZ + off)]
        : [(side === 0 ? b.minX - off : b.maxX + off), b.minZ + t * (b.maxZ - b.minZ)];
      const faceYaw = alongX ? (side === 2 ? Math.PI : 0) : (side === 0 ? -Math.PI / 2 : Math.PI / 2);
      // shrubs along the wall (Victorian ref: foundation planting)
      const nS = Math.max(2, Math.floor(len / 1.7));
      for (let i = 0; i < nS; i++) {
        if (hash2(cx + i, cz, 210) < 0.22) continue;
        const [x, z] = at((i + 0.5) / nS + (hash2(cx, cz + i, 211) - 0.5) * 0.04, 0.75 + hash2(cx + i, cz, 212) * 0.5);
        shrubSpots.push({ x, z, s: 0.55 + hash2(x, z, 213) * 0.75, yaw: hash2(x, z, 214) * 6.28 });
      }
      if (hash2(cx, cz, 220) < (coarse ? 0.30 : 0.48)) {   // porch chairs
        const nc = hash2(cx, cz, 221) < 0.5 ? 2 : 1;
        for (let i = 0; i < nc; i++) {
          const [x, z] = at(0.3 + i * 0.16 + hash2(cx, cz, 222 + i) * 0.1, 1.25);
          if (okSpot(x, z)) chairSpots.push({ x, z, yaw: faceYaw + (hash2(x, z, 223) - 0.5) * 0.7 });
        }
      }
      if (hash2(cx, cz, 230) < (coarse ? 0.18 : 0.32)) {   // bicycle leaning on wall
        const [x, z] = at(0.55 + hash2(cx, cz, 231) * 0.3, 0.55);
        if (okSpot(x, z)) bikeSpots.push({ x, z, yaw: faceYaw + Math.PI / 2 + (hash2(x, z, 232) - 0.5) * 0.4 });
      }
      if (hash2(cx, cz, 240) < 0.42) {                     // crate / barrel clutter
        const [x, z] = at(0.12 + hash2(cx, cz, 241) * 0.2, 0.9);
        if (okSpot(x, z)) clutterSpots.push({ x, z, yaw: hash2(x, z, 242) * 6.28, barrel: hash2(x, z, 243) < 0.5 });
      }
    }
    const std = (color, rough = 0.92) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
    const fill = (geo, mat, spots, place) => {
      if (!spots.length) return 0;
      const im = new THREE.InstancedMesh(geo, mat, spots.length);
      spots.forEach((s, i) => { place(s, i); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); if (s.c) im.setColorAt(i, s.c); });
      im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true;
      own(im); fill.last = im;
      return spots.length;
    };
    // shrubs: 4 merged noise-displaced blobs, vertex-colour layers (dark base -> sunlit
    // yellow-green top, warm tips) so they read as foliage, never a black ball.
    const shrubGeo = (() => {
      const pos = [], colA = [], idx = [];
      const blobs = [[0, 0.30, 0, 0.62, 0.46, 0.58], [-0.42, 0.22, 0.14, 0.42, 0.34, 0.40],
        [0.44, 0.24, -0.10, 0.44, 0.36, 0.42], [0.05, 0.52, 0.18, 0.40, 0.32, 0.38]];
      blobs.forEach(([bx, by, bz, sx, sy, sz], bi) => {
        const g = new THREE.IcosahedronGeometry(1, 0);   // non-indexed, detail0: same tri budget as before: dedupe for smooth normals
        const pa = g.attributes.position, seen = new Map();
        for (let i = 0; i < pa.count; i++) {
          let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
          const key = `${bi}|${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;
          if (seen.has(key)) { idx.push(seen.get(key)); continue; }
          seen.set(key, pos.length / 3); idx.push(pos.length / 3);
          const nz = 0.78 + hash2(Math.round(x * 6) + bx * 10, Math.round(z * 6) + Math.round(y * 6), 260) * 0.48;
          x *= sx * nz; y *= sy * nz; z *= sz * nz;
          pos.push(bx + x, by + y, bz + z);
          const t = Math.min(1, Math.max(0, (by + y) / 0.85));
          const spk = 0.65 + hash2(Math.round(x * 22), Math.round(z * 22) + Math.round(y * 22), 261) * 0.85;
          const warm = hash2(Math.round(x * 14), Math.round(y * 14), 262) > 0.90 ? 1 : 0;
          // linear-space deep greens (authored bright values washed out to sage in sRGB)
          colA.push((0.028 + t * 0.055 + warm * 0.05) * spk, (0.085 + t * 0.14) * spk, (0.024 + t * 0.035) * spk);
        }
        g.dispose();
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      geo.name = 'r21-shrub';
      return geo;
    })();
    for (const s of shrubSpots) {
      const v = hash2(s.x, s.z, 250);
      s.c = new THREE.Color(0.88 + v * 0.28, 0.98 + v * 0.24, 0.86 + v * 0.2);
    }
    const shrubMat = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, vertexColors: true,
      emissive: 0x050d03, emissiveIntensity: 0.5 });
    R21_STATS.shrubs = fill(shrubGeo, shrubMat, shrubSpots, s => {
      dummy.position.set(s.x, surfaceY(s.x, s.z) + 0.02, s.z);
      dummy.rotation.set(0, s.yaw, 0); dummy.scale.set(s.s * 1.18, s.s * 0.95, s.s * 1.05);
    });
    if (R21_STATS.shrubs) shrubMesh = fill.last;
    // chairs: seat + back + legs as three instanced parts (white porch chairs, Byers ref)
    for (const s of chairSpots) s.c = new THREE.Color(0.82, 0.80, 0.74);
    const chairPart = (geo, dx, dy, dz, rx = 0) => fill(geo, std(0xffffff, 0.8), chairSpots, s => {
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
      dummy.position.set(s.x + dx * cos + dz * sin, surfaceY(s.x, s.z) + dy, s.z - dx * sin + dz * cos);
      dummy.rotation.set(rx, s.yaw, 0); dummy.scale.set(1, 1, 1);
    });
    R21_STATS.chairs = chairSpots.length;
    chairPart(new THREE.BoxGeometry(0.46, 0.04, 0.44), 0, 0.45, 0);
    chairPart(new THREE.BoxGeometry(0.46, 0.55, 0.04), 0, 0.78, -0.22, -0.12);
    for (const [lx, lz] of [[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19], [0.2, 0.19]])
      chairPart(new THREE.BoxGeometry(0.04, 0.45, 0.04), lx, 0.225, lz);
    // bicycles: two torus wheels + frame bar + handlebar, leaning
    for (const s of bikeSpots) s.c = new THREE.Color(0.16, 0.20, 0.30);
    const bikePart = (geo, dx, dy, dz, rx = 0, rz = 0) => fill(geo, std(0xffffff, 0.55), bikeSpots, s => {
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
      dummy.position.set(s.x + dx * cos + dz * sin, surfaceY(s.x, s.z) + dy, s.z - dx * sin + dz * cos);
      dummy.rotation.set(rx, s.yaw, rz + 0.16); dummy.scale.set(1, 1, 1);
    });
    R21_STATS.bikes = bikeSpots.length;
    bikePart(new THREE.TorusGeometry(0.34, 0.022, 6, 18), -0.52, 0.34, 0);
    bikePart(new THREE.TorusGeometry(0.34, 0.022, 6, 18), 0.52, 0.34, 0);
    bikePart(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 5), 0, 0.62, 0, 0, Math.PI / 2 - 0.18);
    bikePart(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 5), 0.52, 0.92, 0, Math.PI / 2, 0);
    bikePart(new THREE.BoxGeometry(0.26, 0.05, 0.09), -0.42, 0.88, 0);
    // crates + barrels
    const crates = clutterSpots.filter(s => !s.barrel), barrels = clutterSpots.filter(s => s.barrel);
    for (const s of crates) s.c = new THREE.Color(0.42, 0.31, 0.19);
    for (const s of barrels) s.c = new THREE.Color(0.30, 0.34, 0.38);
    fill(new THREE.BoxGeometry(0.55, 0.55, 0.55), std(0xffffff), crates, s => {
      dummy.position.set(s.x, surfaceY(s.x, s.z) + 0.28, s.z); dummy.rotation.set(0, s.yaw, 0); dummy.scale.set(1, 1, 1);
    });
    fill(new THREE.CylinderGeometry(0.30, 0.30, 0.85, 10), std(0xffffff, 0.7), barrels, s => {
      dummy.position.set(s.x, surfaceY(s.x, s.z) + 0.43, s.z); dummy.rotation.set(0, s.yaw, 0); dummy.scale.set(1, 1, 1);
    });
    R21_STATS.clutter = clutterSpots.length;
  }

  // ---- near-ground scatter ring: dry grass fans / gravel / leaf piles (refill on camera move)
  const RING = coarse ? 18 : 28;
  const CAP = coarse ? { fan: 900, gravel: 700, pile: 600 } : { fan: 2200, gravel: 1600, pile: 1400 };
  // Scatter geometry (R21 fix round): NO cones. Dry-grass tufts = bent tapered blades,
  // leaf litter = flat irregular ground patch, gravel = squashed stones. Authored vertex
  // colours (olive/straw/tan, never black) + up-normals on blades/litter so the shadow
  // side cannot turn into a black spike; slight emissive lifts shade.
  const mkGeo = (pos, colA, upNormals) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3));
    if (upNormals) {
      const n = new Float32Array(pos.length);
      for (let i = 1; i < n.length; i += 3) n[i] = 1;
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    } else geo.computeVertexNormals();
    return geo;
  };
  const tuftGeo = (() => {
    const pos = [], colA = [];
    let seed = 777;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let b = 0; b < 11; b++) {
      const a = rnd() * Math.PI * 2, lean = 0.06 + rnd() * 0.14, h = 0.10 + rnd() * 0.11;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, w = 0.013 + rnd() * 0.011;
      const bx = dx * rnd() * 0.05, bz = dz * rnd() * 0.05;
      const mx = bx + dx * lean * 0.45, mz = bz + dz * lean * 0.45, my = h * 0.58;
      const tx = bx + dx * lean, tz = bz + dz * lean;
      const green = rnd() < 0.42;
      const cB = green ? [0.10, 0.15, 0.05] : [0.16, 0.14, 0.07];
      const cM = green ? [0.17, 0.24, 0.08] : [0.30, 0.24, 0.11];
      const cT = green ? [0.26, 0.32, 0.13] : [0.46, 0.35, 0.17];
      const quad = (x1, y1, z1, x2, y2, z2, x3, y3, z3, x4, y4, z4, c1, c2) => {
        pos.push(x1, y1, z1, x2, y2, z2, x3, y3, z3, x2, y2, z2, x4, y4, z4, x3, y3, z3);
        colA.push(...c1, ...c1, ...c2, ...c1, ...c2, ...c2);
      };
      quad(bx - px * w, 0, bz - pz * w, bx + px * w, 0, bz + pz * w,
        mx - px * w * 0.6, my, mz - pz * w * 0.6, mx + px * w * 0.6, my, mz + pz * w * 0.6, cB, cM);
      pos.push(mx - px * w * 0.6, my, mz - pz * w * 0.6, mx + px * w * 0.6, my, mz + pz * w * 0.6, tx, h, tz);
      colA.push(...cM, ...cM, ...cT);
    }
    return mkGeo(pos, colA, true);
  })();
  const litterGeo = (() => {
    const pos = [], colA = [];
    const seg = 11, rim = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, r = 0.24 * (0.68 + hash2(i, 7, 401) * 0.62);
      rim.push([Math.cos(a) * r, 0.004 + hash2(i, 8, 402) * 0.010, Math.sin(a) * r * 0.8]);
    }
    const palette = [[0.26, 0.16, 0.07], [0.22, 0.18, 0.08], [0.32, 0.21, 0.09], [0.18, 0.17, 0.07], [0.24, 0.14, 0.06]];
    for (let i = 0; i < seg; i++) {
      const A = rim[i], B = rim[(i + 1) % seg], c = palette[i % palette.length];
      pos.push(0, 0.022, 0, A[0], A[1], A[2], B[0], B[1], B[2]);
      colA.push(0.23, 0.17, 0.09, ...c, ...palette[(i + 2) % palette.length]);
    }
    return mkGeo(pos, colA, true);
  })();
  const gravelGeo = (() => {
    const g = new THREE.IcosahedronGeometry(0.06, 0);
    const pa = g.attributes.position, pos = [], colA = [];
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i) * 0.5, z = pa.getZ(i);
      pos.push(x, y + 0.02, z);
      const t = Math.min(1, Math.max(0, y / 0.075 + 0.5)), v = 0.85 + hash2(i, 3, 403) * 0.3;
      colA.push((0.17 + t * 0.10) * v, (0.16 + t * 0.09) * v, (0.15 + t * 0.08) * v);
    }
    g.dispose();
    return mkGeo(pos, colA, false);
  })();
  const scatterMats = {
    fan: new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, vertexColors: true,
      side: THREE.DoubleSide, emissive: 0x171106, emissiveIntensity: 0.4 }),
    pile: new THREE.MeshStandardMaterial({ roughness: 0.98, metalness: 0, vertexColors: true,
      emissive: 0x140e05, emissiveIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -1 }),
    gravel: new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true,
      flatShading: true, emissive: 0x0d0c0a, emissiveIntensity: 0.6 }),
  };
  const geos = { fan: tuftGeo, gravel: gravelGeo, pile: litterGeo };
  const inst = {};
  for (const k of Object.keys(CAP)) {
    const im = new THREE.InstancedMesh(geos[k], scatterMats[k], CAP[k]);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false; im.count = 0;
    own(im);
    inst[k] = im;
  }
  let lastCx = 1e9, lastCz = 1e9;
  function refill(cx, cz) {
    const counts = { fan: 0, gravel: 0, pile: 0 };
    const cell = 1.5;
    for (let ix = Math.floor((cx - RING) / cell); ix <= Math.floor((cx + RING) / cell); ix++)
      for (let iz = Math.floor((cz - RING) / cell); iz <= Math.floor((cz + RING) / cell); iz++) {
        const wx = ix * cell, wz = iz * cell;
        const d = Math.hypot(wx - cx, wz - cz);
        if (d > RING) continue;
        const density = d < 9 ? 1 : d < 18 ? 0.55 : 0.28;
        const lawn = lawnAt ? lawnAt(wx, wz) : 0.5;
        for (let s = 0; s < 3; s++) {
          if (hash2(ix, iz, s * 17 + 301) > density * 0.6) continue;
          const jx = wx + hash2(ix, iz, s + 311) * cell, jz = wz + hash2(ix, iz, s + 321) * cell;
          const pick = hash2(ix, iz, s + 331);
          const kind = lawn > 0.3
            ? (pick < 0.55 ? 'fan' : pick < 0.82 ? 'pile' : 'gravel')
            : (pick < 0.94 ? 'gravel' : 'fan');   // asphalt: gravel, rare edge tuft, no litter
          if (counts[kind] >= CAP[kind]) continue;
          const sc = 0.75 + hash2(ix, iz, s + 341) * 1.15;
          dummy.position.set(jx, surfaceY(jx, jz) + (kind === 'pile' ? 0.015 : 0.01), jz);
          // tufts lean a little; litter/gravel stay flat (yaw only, no spike silhouette)
          dummy.rotation.set(kind === 'fan' ? (hash2(ix, iz, s + 351) - 0.5) * 0.22 : 0,
            hash2(ix, iz, s + 361) * 6.28,
            kind === 'fan' ? (hash2(ix, iz, s + 371) - 0.5) * 0.22 : 0);
          if (kind === 'fan' && R23U.value > 0.5)   // R23: wider, capped height (R21 fans reached 0.4 m = backlit spikes)
            dummy.scale.set(sc * 0.95, Math.min(sc, 1.25) * (0.55 + hash2(ix, iz, s + 345) * 0.3), sc * 0.95);
          else if (kind === 'fan') dummy.scale.set(sc * 0.85, sc * (0.7 + hash2(ix, iz, s + 345) * 0.4), sc * 0.85);
          else if (kind === 'pile') dummy.scale.set(sc * 1.05, 1, sc * (0.75 + hash2(ix, iz, s + 346) * 0.45));
          else dummy.scale.set(sc, sc * 0.8, sc);
          dummy.updateMatrix();
          const im = inst[kind];
          im.setMatrixAt(counts[kind], dummy.matrix);
          const v = 0.88 + hash2(ix, iz, s + 381) * 0.34;
          if (kind === 'fan') {   // straw vs olive tuft tint
            if (hash2(ix, iz, s + 382) < 0.45) col.setRGB(0.82 * v, 1.02 * v, 0.72 * v);
            else col.setRGB(1.06 * v, 0.96 * v, 0.74 * v);
          } else if (kind === 'pile') col.setRGB(1.02 * v, 0.94 * v, 0.80 * v);
          else col.setRGB(0.98 * v, 0.96 * v, 0.92 * v);
          im.setColorAt(counts[kind], col);
          counts[kind]++;
        }
      }
    for (const k of Object.keys(CAP)) {
      inst[k].count = counts[k];
      inst[k].instanceMatrix.needsUpdate = true;
      if (inst[k].instanceColor) inst[k].instanceColor.needsUpdate = true;
    }
    R21_STATS.scatter = { ...counts };
    lastCx = cx; lastCz = cz;
  }

  // ---- light/exposure lift (warm sun + blue sky fill), restored exactly on hkR21(0) / night
  const base = lights ? {
    hemiI: lights.hemi.intensity, hemiC: lights.hemi.color.getHex(), groundC: lights.hemi.groundColor.getHex(),
    fillI: lights.fill.intensity, sunI: lights.sun.intensity, sunC: lights.sun.color.getHex(),
    exposure: lights.day.exposure,
  } : null;
  let lightsOn = false;
  function applyLights(on) {
    if (!lights || on === lightsOn) return;
    lightsOn = on;
    if (on) {
      lights.hemi.intensity = base.hemiI * 1.30;
      lights.hemi.color.setHex(0xc4dcf2);            // blue sky fill
      lights.hemi.groundColor.setHex(0x8a764f);      // warm bounce
      lights.fill.intensity = base.fillI * 1.32;
      lights.sun.intensity = base.sunI * 1.12;
      lights.sun.color.setHex(0xffd9a3);             // warm low sun
      lights.day.exposure = base.exposure * 1.09;
    } else {
      lights.hemi.intensity = base.hemiI;
      lights.hemi.color.setHex(base.hemiC);
      lights.hemi.groundColor.setHex(base.groundC);
      lights.fill.intensity = base.fillI;
      lights.sun.intensity = base.sunI;
      lights.sun.color.setHex(base.sunC);
      lights.day.exposure = base.exposure;
    }
  }

  let r20Scatter = null, r20Hidden = false;
  function update(camera) {
    const on = R21U.value > 0.5;
    const day = !lights || !lights.isDay || lights.isDay();
    applyLights(on && day);
    group.visible = on && day;
    if (!r20Scatter) {
      const g20 = scene.getObjectByName('R20 UE approx');
      if (g20) r20Scatter = g20.children.filter(c => c.isInstancedMesh);
    }
    if (r20Scatter && r20Scatter.length) {
      if (on && day) { for (const m of r20Scatter) m.visible = false; r20Hidden = true; }
      else if (r20Hidden) { for (const m of r20Scatter) m.visible = true; r20Hidden = false; }
    }
    if (!on || !camera) return;
    if (++frameNo % 300 === 0) hookScene();          // streamed NPC/vehicle materials
    if (Math.hypot(camera.position.x - lastCx, camera.position.z - lastCz) > 6)
      refill(camera.position.x, camera.position.z);
  }
  refill(0, 0);
  return {
    group, update,
    refresh: () => { lastCx = 1e9; },
    canopy: (build = false) => canopyMesh || (build ? buildCanopy() : null),   // R22
    parts: () => ({ shrub: shrubMesh, scatter: inst, mats: scatterMats }),   // R23
    info: () => ({ installed: 1, hooked: { ...R21_STATS.hooked }, skipped: R21_STATS.skipped,
      canopyCards: R21_STATS.canopyCards, shrubs: R21_STATS.shrubs, chairs: R21_STATS.chairs,
      bikes: R21_STATS.bikes, clutter: R21_STATS.clutter, scatter: { ...R21_STATS.scatter },
      lights: lightsOn ? 1 : 0, coarse: coarse ? 1 : 0 }),
  };
}
