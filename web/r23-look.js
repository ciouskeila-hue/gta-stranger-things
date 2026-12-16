// R23 (combat_overhaul/outdoor_aaa/brief_r23.md): one gate for everything R23 adds on top of R22.
//   ?r23=0 at boot = nothing installed / injected anywhere (R22 programs + geometry exactly);
//   window.hkR23(0|1) live = same-frame A/B: uniform hkR23 + geometry / visibility swaps, no recompile after boot.
// Parts:
//   1. trees  - r22-trees.js: leaves23 geometry (denser, size spread, own tilt per cluster, ragged notched shell, inward
//               fillers) + deep-green palette (yellow-green only on sunlit outer tips, blue capped = no cyan) in the
//               R22 leaf shader under hkR23.
//   2. walls  - r18-grime.js: r23X() strengths on the wall / building grime terms (streaks, blotches, foot splash,
//               new elongated water stains). Panes keep their R18 mask, so glass is not dirtied further.
//   3. shrubs - here: the R21 foundation shrub (4 dark icosa blobs = black ball) is replaced by a lumpy core with
//               lifted, up-tilted shading + leaf cards from the R22 atlas, same instance matrices / colours.
//   4. spikes - here: R20 PCG fan / pile were open cones with vertexColors on but no colour attribute (renders as
//               black needles); R21 dry-grass fans are sharp 3-segment spikes; lawn tufts backlight dark. R23 swaps in
//               blunt curved blade tufts / flat litter with colour, lower fans, and an albedo x ambient floor on
//               all of them (shadow side reads as grass colour, not black).
import * as THREE from './vendor/three.module.min.js';
import { R24_ON, R24U, R24_DECL } from './r24-gate.js';   // R24: optional hkR24 terms in addFloor (r24 opts); ?r24=0 = R23 strings exactly

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R23_ON = Q.get('r23') !== '0';
export const R23U = { value: R23_ON ? 1 : 0 };
export const R23_STATS = { floor: {}, shrubs: 0, shrubTris: [0, 0], tuftTris: [0, 0], swaps: 0, lawnMats: 0, r20: 0, r21: 0 };
const TAU = Math.PI * 2, V = THREE.Vector3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const randUnit = rnd => { const z = rnd() * 2 - 1, a = rnd() * TAU, r = Math.sqrt(1 - z * z); return new V(r * Math.cos(a), z, r * Math.sin(a)); };

// ---------------------------------------------------------------- ambient floor (chained onBeforeCompile)
// outgoingLight >= albedo x ambient, so a backlit blade / shrub underside stays its own colour instead of black.
// opts: amb (rgb), k (strength), twoSide (undo three's back-face normal flip under hkR23: both faces use the authored
// up / outward normal), upN (extra bend of the shading normal toward world up), squashY (vertex height scale).
// r24 (R24, only when R24_ON): { k, upN } multipliers mixed in by hkR24, tint (rgb) or varLo / varHi (per-instance random
// tint between two rgb), squash (extra height cut), all x hkR23 x hkR24. Without r24 / with ?r24=0 the code is R23's.
export function addFloor(mat, key, { amb = [0.34, 0.37, 0.30], k = 1, twoSide = false, upN = 0, squashY = 0, r24 = null } = {}) {
  if (!R23_ON || !mat || mat.userData.r23Floor) return mat;
  mat.userData.r23Floor = key;
  const R4 = R24_ON && r24 ? r24 : null;
  const m24 = x => (R4 && x != null && x !== 1 ? ` * mix(1.0, ${(+x).toFixed(2)}, hkR24)` : '');
  const v3 = a => a.map(x => (+x).toFixed(3)).join(', ');
  const prev = mat.onBeforeCompile;
  const prevKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : null;
  const prevSrc = typeof prev === 'function' ? prev.toString() : '';
  mat.onBeforeCompile = function (sh, r) {
    if (typeof prev === 'function') prev.call(this, sh, r);
    sh.uniforms.hkR23 = R23U;
    let f = sh.fragmentShader, v = sh.vertexShader;
    f = '#ifndef R23_UNI\n#define R23_UNI\nuniform float hkR23;\n#endif\n' + f;   // guarded: R18 LIB / R22 leaf may declare it too
    if (R4) { sh.uniforms.hkR24 = R24U; f = R24_DECL + (R4.varLo ? 'varying float vR24Var;\n' : '') + f; }
    if (twoSide) f = f.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n  normal = mix(normal, normal * faceDirection, hkR23);\n#endif');
    if (upN > 0) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), ${upN.toFixed(2)} * hkR23${m24(R4 && R4.upN)}));`);
    if (R4 && (R4.tint || R4.varLo)) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      diffuseColor.rgb *= mix(vec3(1.0), ${R4.varLo ? `mix(vec3(${v3(R4.varLo)}), vec3(${v3(R4.varHi)}), vR24Var)` : `vec3(${v3(R4.tint)})`}, hkR23 * hkR24);`);
    f = f.replace('#include <opaque_fragment>', `{ vec3 r23Amb = diffuseColor.rgb * vec3(${amb.map(x => x.toFixed(3)).join(', ')});
      outgoingLight = mix(outgoingLight, max(outgoingLight, r23Amb), hkR23 * ${k.toFixed(2)}${m24(R4 && R4.k)}); }
    #include <opaque_fragment>`);
    if (squashY > 0 || (R4 && (R4.squash || R4.varLo))) {
      v = '#ifndef R23_UNI\n#define R23_UNI\nuniform float hkR23;\n#endif\n' + (R4 ? R24_DECL + (R4.varLo ? 'varying float vR24Var;\n' : '') : '') + v;
      const sq = R4 && R4.squash ? `(${squashY.toFixed(2)} + ${(+R4.squash).toFixed(2)} * hkR24) * hkR23` : `${squashY.toFixed(2)} * hkR23`;
      const vr = R4 && R4.varLo ? `\n#ifdef USE_INSTANCING\n  vR24Var = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);\n#else\n  vR24Var = 0.5;\n#endif\n` : '';
      v = v.replace('#include <project_vertex>', (squashY > 0 || (R4 && R4.squash) ? `transformed.y *= 1.0 - ${sq};\n` : '') + vr + '#include <project_vertex>');
    }
    sh.fragmentShader = f; sh.vertexShader = v;
    R23_STATS.floor[key] = (R23_STATS.floor[key] || 0) + 1;
  };
  mat.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : prevSrc) + '|r23-' + key + (R4 ? '-r24' : ''); };
  mat.needsUpdate = true;
  return mat;
}

// ---------------------------------------------------------------- spike-free scatter geometry
// blunt, curved blade tuft: 2 segments per blade, tip keeps 35 % of the root width (no needle point), short
// (6-15 cm), lean curves out; colour attribute (olive / straw, lifted base) + up normals (lit like the ground).
export function tuftGeo23(coarse = false) {
  const rnd = mulberry(2323), pos = [], col = [];
  const B = coarse ? 9 : 12;
  for (let b = 0; b < B; b++) {
    const a = rnd() * TAU, lean = 0.08 + rnd() * 0.16, h = 0.06 + rnd() * 0.09, w = 0.020 + rnd() * 0.016;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, r0 = 0.02 + rnd() * 0.07;
    const bx = dx * r0, bz = dz * r0;
    const straw = rnd() < 0.48;
    const C = straw ? [[0.24, 0.20, 0.10], [0.36, 0.30, 0.15], [0.50, 0.42, 0.22]] : [[0.15, 0.19, 0.07], [0.23, 0.28, 0.10], [0.33, 0.36, 0.15]];
    const P = [0, 0.55, 1].map(t => {
      const o = lean * Math.pow(t, 1.6), y = h * t * (1 - 0.22 * t * lean / 0.24), ww = w * (1 - 0.65 * t);
      return [bx + dx * o, y, bz + dz * o, ww];
    });
    for (let s = 0; s < 2; s++) {
      const [x1, y1, z1, w1] = P[s], [x2, y2, z2, w2] = P[s + 1];
      const A = [x1 - px * w1, y1, z1 - pz * w1], Bq = [x1 + px * w1, y1, z1 + pz * w1];
      const Cq = [x2 - px * w2, y2, z2 - pz * w2], D = [x2 + px * w2, y2, z2 + pz * w2];
      pos.push(...A, ...Bq, ...Cq, ...Bq, ...D, ...Cq);
      col.push(...C[s], ...C[s], ...C[s + 1], ...C[s], ...C[s + 1], ...C[s + 1]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const n = new Float32Array(pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.name = 'r23-tuft';
  return g;
}
// flat irregular leaf / twig litter patch (replaces the R20 pile cone)
export function litterGeo23() {
  const pos = [], col = [], seg = 10, rim = [];
  const rnd = mulberry(2324);
  for (let i = 0; i < seg; i++) { const a = i / seg * TAU, r = 0.36 * (0.62 + rnd() * 0.6); rim.push([Math.cos(a) * r, 0.004 + rnd() * 0.012, Math.sin(a) * r * 0.82]); }
  const pal = [[0.40, 0.26, 0.12], [0.34, 0.27, 0.13], [0.46, 0.31, 0.14], [0.30, 0.27, 0.12]];
  for (let i = 0; i < seg; i++) { const A = rim[i], B = rim[(i + 1) % seg]; pos.push(0, 0.03, 0, ...A, ...B); col.push(0.36, 0.26, 0.13, ...pal[i % 4], ...pal[(i + 1) % 4]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const n = new Float32Array(pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.name = 'r23-litter';
  return g;
}
const withWhite = g => { const c = g.clone(), n = c.attributes.position.count; c.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); c.name = (g.name || g.type) + '-r23c'; return c; };

// ---------------------------------------------------------------- leafy foundation shrub (replaces the R21 black blob)
function shrubBlobs(coarse) {
  const rnd = mulberry(2301), N = coarse ? 5 : 7, blobs = [[0, 0.32, 0, 0.60, 0.44, 0.56]];
  for (let i = 1; i < N; i++) {
    const a = rnd() * TAU, d = 0.25 + rnd() * 0.32;
    blobs.push([Math.cos(a) * d, 0.18 + rnd() * 0.38, Math.sin(a) * d * 0.8, 0.26 + rnd() * 0.22, 0.22 + rnd() * 0.18, 0.24 + rnd() * 0.20]);
  }
  return blobs;
}
export function shrubCoreGeo(coarse = false) {
  const rnd = mulberry(2302), pos = [], col = [], idx = [];
  for (const [bx, by, bz, sx, sy, sz] of shrubBlobs(coarse)) {
    const g = new THREE.IcosahedronGeometry(1, 0), pa = g.attributes.position, seen = new Map();
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), key = `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;
      if (seen.has(key)) { idx.push(seen.get(key)); continue; }
      const vi = pos.length / 3; seen.set(key, vi); idx.push(vi);
      const nz = 0.80 + rnd() * 0.42, py = Math.max(0.02, by + y * sy * nz);
      pos.push(bx + x * sx * nz, py, bz + z * sz * nz);
      const t = clamp(py / 0.85, 0, 1), v = 0.85 + rnd() * 0.30;
      col.push((0.070 + 0.085 * t) * v, (0.120 + 0.150 * t) * v, (0.042 + 0.040 * t) * v);   // linear; R21 was 0.028-0.083
    }
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const nn = geo.attributes.normal, t = new V();
  for (let i = 0; i < nn.count; i++) { t.set(nn.getX(i), nn.getY(i) * 0.7 + 0.45, nn.getZ(i)).normalize(); nn.setXYZ(i, t.x, t.y, t.z); }   // soft, up-lit mass
  geo.name = 'r23-shrub-core';
  return geo;
}
// leaf cards (R22 atlas, 2x2 cells) on the blob shells: size spread, free tilt / roll, outward-up shading normal
export function shrubCardGeo(coarse = false) {
  const rnd = mulberry(2303), blobs = shrubBlobs(coarse), M = coarse ? 36 : 64;
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const wsum = blobs.reduce((s, b) => s + b[3] * b[5], 0);
  for (let i = 0; i < M; i++) {
    let pick = rnd() * wsum, B = blobs[0];
    for (const b of blobs) { pick -= b[3] * b[5]; if (pick <= 0) { B = b; break; } }
    const [bx, by, bz, sx, sy, sz] = B, u = randUnit(rnd);
    if (u.y < -0.35) u.y = -u.y * 0.5; u.normalize();
    const fr = 0.82 + rnd() * 0.36;
    const p = new V(bx + u.x * sx * fr, Math.max(0.05, by + u.y * sy * fr), bz + u.z * sz * fr);
    const s = rnd() < 0.15 ? 0.44 + rnd() * 0.14 : 0.20 + rnd() * 0.24;
    const nrm = u.clone().multiplyScalar(0.65).addScaledVector(randUnit(rnd), 0.7).normalize();
    let up = new V(0, 1, 0).addScaledVector(nrm, -nrm.y); if (up.lengthSq() < 0.04) up = new V(1, 0, 0).addScaledVector(nrm, -nrm.x); up.normalize();
    up.applyAxisAngle(nrm, (rnd() - 0.5) * 2.4);
    const right = new V().crossVectors(up, nrm).normalize();
    const sn = u.clone().multiplyScalar(0.6).add(new V(0, 0.5, 0)).normalize();
    const tH = clamp(p.y / 0.9, 0, 1), lit = clamp(u.y, 0, 1) * tH, k = 0.80 + rnd() * 0.30;
    let c = u.y < 0 ? [0.52 * k, 0.68 * k, 0.40 * k] : [(0.60 + 0.14 * tH) * k, (0.78 + 0.10 * tH) * k, (0.44 + 0.02 * tH) * k];
    if (lit > 0.55 && rnd() < 0.35) c = [1.02 * k, 1.00 * k, 0.54 * k];   // sunlit yellow-green tip only
    const cell = rnd() * 4 | 0, u0 = (cell & 1) * 0.5 + 0.004, u1 = u0 + 0.492, vT = (cell >> 1) * 0.5 + 0.004, vB = vT + 0.492;
    const base = pos.length / 3;
    for (const [a, b, U, Vv] of [[-0.5, -0.42, u0, vB], [0.5, -0.42, u1, vB], [0.5, 0.58, u1, vT], [-0.5, 0.58, u0, vT]]) {
      pos.push(p.x + (right.x * a + up.x * b) * s, p.y + (right.y * a + up.y * b) * s, p.z + (right.z * a + up.z * b) * s);
      nor.push(sn.x, sn.y, sn.z); uv.push(U, Vv); col.push(...c);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.name = 'r23-shrub-cards';
  return geo;
}

// ---------------------------------------------------------------- install (after R20 / R21 / R22, before the first frame)
// r20.parts() = { inst: {stone, twig, pile, fan}, mat }, r21.parts() = { shrub, scatter: {fan, gravel, pile}, mats },
// lawn = createLawnTufts() result ({ meshes, litter, shrubs }), atlas = R22 leaf atlas texture.
export function installR23({ r20 = null, r21 = null, lawn = null, atlas = null, coarse = false } = {}) {
  const swaps = [];   // { mesh, a (R22 geometry), b (R23 geometry) }
  const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  // --- R21 shrubs -> leafy shrubs (two instanced meshes copying the R21 matrices / colours)
  const p21 = r21 && r21.parts ? r21.parts() : null;
  let shrubSrc = null; const shrub23 = [];
  if (p21 && p21.shrub && p21.shrub.parent) {
    shrubSrc = p21.shrub;
    const n = shrubSrc.count, white = new THREE.Color(1, 1, 1);
    const coreMat = addFloor(new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0, vertexColors: true, emissive: 0x0b1606, emissiveIntensity: 0.6 }),
      'shrub-core', { amb: [0.30, 0.36, 0.24] });
    coreMat.name = 'r23 shrub core';
    const parts = [[shrubCoreGeo(coarse), coreMat, 'r23 shrub core']];
    if (atlas) {
      const cardMat = addFloor(new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.36, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9, metalness: 0,
        emissive: 0x0b1606, emissiveIntensity: 0.6 }), 'shrub-cards', { amb: [0.32, 0.38, 0.26], twoSide: true });
      cardMat.name = 'r23 shrub leaves';
      parts.push([shrubCardGeo(coarse), cardMat, 'r23 shrub leaves']);
    }
    for (const [g, m, name] of parts) {
      const im = new THREE.InstancedMesh(g, m, Math.max(1, n));
      im.instanceMatrix.array.set(shrubSrc.instanceMatrix.array.subarray(0, n * 16));
      im.setColorAt(0, white);
      if (shrubSrc.instanceColor) im.instanceColor.array.set(shrubSrc.instanceColor.array.subarray(0, n * 3));
      im.count = n; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; im.visible = false;
      im.userData.r21Own = 1; im.name = name;
      shrubSrc.parent.add(im); shrub23.push(im);
    }
    R23_STATS.shrubs = n; R23_STATS.shrubTris = parts.map(([g]) => tris(g));
  }
  // --- R21 dry-grass fans: blunt tuft geometry (+ lower instance heights in r21 refill) + floor on all R21 scatter
  const tuft = tuftGeo23(coarse);
  R23_STATS.tuftTris = [p21 && p21.scatter && p21.scatter.fan ? tris(p21.scatter.fan.geometry) : 0, tris(tuft)];
  if (p21 && p21.scatter) {
    if (p21.scatter.fan) swaps.push({ mesh: p21.scatter.fan, a: p21.scatter.fan.geometry, b: tuft });
    for (const [k, m] of Object.entries(p21.mats || {})) addFloor(m, 'r21-' + k, { amb: k === 'gravel' ? [0.30, 0.30, 0.28] : [0.36, 0.38, 0.28], twoSide: k === 'fan',
      r24: k === 'pile' ? { varLo: [0.62, 0.60, 0.50], varHi: [1.0, 0.94, 0.80] } : k === 'fan' ? { k: 0.75 } : null });   // R24: litter colour spread, tufts less lifted
    R23_STATS.r21 = 1;
  }
  // --- R20 PCG scatter: cones -> tuft / litter, colour attribute on stone / twig (vertexColors without one = black)
  const p20 = r20 && r20.parts ? r20.parts() : null;
  if (p20 && p20.inst) {
    const I = p20.inst;
    if (I.fan) swaps.push({ mesh: I.fan, a: I.fan.geometry, b: tuft });
    if (I.pile) swaps.push({ mesh: I.pile, a: I.pile.geometry, b: litterGeo23() });
    if (I.stone) swaps.push({ mesh: I.stone, a: I.stone.geometry, b: withWhite(I.stone.geometry) });
    if (I.twig) swaps.push({ mesh: I.twig, a: I.twig.geometry, b: withWhite(I.twig.geometry) });
    if (p20.mat) addFloor(p20.mat, 'r20-scatter', { amb: [0.34, 0.36, 0.28] });   // side untouched: hkR23(0) must stay the exact R22 material
    R23_STATS.r20 = 1;
  }
  // --- lawn tufts / litter / R15 shrubs: ambient floor, tufts bent further toward up-lit + 18 % lower
  if (lawn) {
    const seen = new Set();
    for (const m of lawn.meshes || []) if (m && m.material && !seen.has(m.material)) { seen.add(m.material); addFloor(m.material, 'lawn-tufts', { amb: [0.34, 0.37, 0.27], upN: 0.6, squashY: 0.18,
      r24: { upN: 0.35, k: 0.6, tint: [0.74, 0.88, 0.60], squash: 0.12 } /* R24: deeper green, lower, less up-lit */ }); R23_STATS.lawnMats++; }
    if (lawn.litter && lawn.litter.material) { addFloor(lawn.litter.material, 'lawn-litter', { amb: [0.34, 0.30, 0.24], r24: { k: 0.8, varLo: [0.52, 0.48, 0.38], varHi: [0.92, 0.82, 0.62] } /* R24: not one orange */ }); R23_STATS.lawnMats++; }
    if (lawn.shrubs && lawn.shrubs.material) { addFloor(lawn.shrubs.material, 'lawn-shrubs', { amb: [0.30, 0.36, 0.24] }); R23_STATS.lawnMats++; }
  }
  let state = null;
  function apply(on) {
    state = on;
    for (const s of swaps) s.mesh.geometry = on ? s.b : s.a;
    if (shrubSrc) { shrubSrc.visible = !on; for (const m of shrub23) m.visible = on; }
    if (r21 && r21.refresh) r21.refresh();   // r21 refill reads R23U for the lower fan heights
    R23_STATS.swaps++;
  }
  function update() {
    const on = R23U.value > 0.5;
    if (on !== state) apply(on);
  }
  update();
  return {
    update,
    refresh: () => { state = null; },
    parts: () => ({ swaps, shrub23 }),   // R24: geometry swaps on top of these
    info: () => ({ installed: 1, on: R23U.value, coarse: coarse ? 1 : 0, shrubs: R23_STATS.shrubs, shrubTris: [...R23_STATS.shrubTris],
      tuftTris: [...R23_STATS.tuftTris], swaps: swaps.length, applied: R23_STATS.swaps, r20: R23_STATS.r20, r21: R23_STATS.r21,
      lawnMats: R23_STATS.lawnMats, floor: { ...R23_STATS.floor } }),
  };
}
