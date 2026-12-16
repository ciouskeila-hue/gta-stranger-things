// R20 (combat_overhaul/outdoor_aaa/brief_r20.md): learn UE5/UE6 realism, web approximations.
// UE realism = Nanite density + Lumen GI/reflections + VSM contact shadows + Substrate layered
// materials + MegaLights + PCG scatter + SSS. None of that runs literally in WebGL2 on a phone,
// so each system gets an analytic approximation here, all behind one gate:
//   ?r20=0 at boot = not installed; window.hkR20(0|1) live = same-frame A/B (uniform + group
//   visibility, never a recompile). hkR20(0) is the R19 look.
// Hooks: chained onBeforeCompile on MeshStandard/Physical materials found in the scene at install
// (prev first, then inject; customProgramCacheKey + '|r20-<kind>'; no material is cloned).
//   substrate layers after <roughnessmap_fragment> (dust on up-facing, wet patches/streaks,
//   micro wear noise on roughness + albedo, footprint-faded so it cannot shimmer)
//   Lumen-ish bounce + fresnel env reflection + leaf/skin SSS before <opaque_fragment>
// Scene additions (one group, toggled with the gate):
//   contact-shadow discs under trees (merged geometry, 1 call) - VSM contact grounding approx
//   PCG scatter ring (stones / twigs / leaf piles / grass fans, instanced, deterministic cell
//     hash, density falls with distance = Nanite-ish detail grading, refilled on camera move)
//   MegaLights approx: warm porch glow sprites on buildings + a pool of 8 real PointLights
//     reassigned to the lamp spots nearest the camera
import * as THREE from './vendor/three.module.min.js';

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R20_ON = Q.get('r20') !== '0';
export const R20U = { value: R20_ON ? 1 : 0 };
export const R20_STATS = { hooked: {}, skipped: 0, scatter: {}, lamps: 0, contactDiscs: 0 };

const LIB = `
uniform float hkR20;
uniform vec3 hkR20Sun;
varying vec3 vR20W;
varying vec3 vR20N;
float r20Hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + 0.0193); q += dot(q, q.yzx + 31.32); return fract((q.x + q.y) * q.z); }
float r20Noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(r20Hash(i), r20Hash(i + vec2(1.0, 0.0)), u.x), mix(r20Hash(i + vec2(0.0, 1.0)), r20Hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float r20Fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * r20Noise(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 17.3; a *= 0.5; }
  return s / 0.875;
}
`;

// kind strengths: gi, refl, sss, dust, wet
const KIND = {
  leaf:   { gi: 0.85, refl: 0.25, sss: 0.60, dust: 0.25, wet: 0.30 },
  skin:   { gi: 0.70, refl: 0.35, sss: 0.38, dust: 0.05, wet: 0.05 },
  glass:  { gi: 0.25, refl: 0.30, sss: 0.0,  dust: 0.35, wet: 0.20 },
  ground: { gi: 0.80, refl: 0.45, sss: 0.0,  dust: 0.45, wet: 0.85 },
  generic:{ gi: 1.0,  refl: 0.70, sss: 0.0,  dust: 0.80, wet: 0.80 },
};

function substrateGLSL(k) {
  const s = KIND[k];
  return `{
    float r20K = hkR20;
    vec3 r20Nw = normalize(vR20N);
    float r20Up = clamp(r20Nw.y, 0.0, 1.0);
    // triplanar-ish projection pick (dominant axis) so walls get vertical streaks, roofs get plan noise
    vec2 r20P = abs(r20Nw.y) > 0.55 ? vR20W.xz : (abs(r20Nw.x) > abs(r20Nw.z) ? vec2(vR20W.z, vR20W.y) : vec2(vR20W.x, vR20W.y));
    float r20Fw = max(length(fwidth(vR20W.xz)), 1e-4);
    float r20Fine = 1.0 - smoothstep(0.03, 0.14, r20Fw);          // micro detail only where a pixel is small
    float r20Mid = 1.0 - smoothstep(0.10, 0.45, r20Fw);
    // Substrate dust layer: settles on up-facing surfaces, patchy at two scales, lightens warm, roughens
    float r20Dust = pow(r20Up, 1.6) * smoothstep(0.38, 0.78, r20Fbm(r20P * 0.55 + 4.0)) * ${s.dust.toFixed(2)};
    r20Dust *= 0.65 + 0.35 * mix(0.5, r20Noise(r20P * 6.0), r20Mid);
    // Substrate wet layer: damp patches (plan) + rain streaks running down walls; darkens, smooths
    float r20WetP = smoothstep(0.58, 0.86, r20Fbm(vR20W.xz * 0.16 + 23.0)) * r20Up;
    float r20Streak = smoothstep(0.55, 0.88, r20Noise(vec2(r20P.x * 2.6, vR20W.y * 0.10) + 9.0)) * (1.0 - r20Up) * smoothstep(0.35, 0.75, r20Fbm(r20P * 0.22 + 31.0));
    float r20Wet = clamp(r20WetP + r20Streak * 0.8, 0.0, 1.0) * ${s.wet.toFixed(2)};
    // wear micro-noise: albedo + roughness breakup (Nanite-era surfaces are never uniform)
    float r20Micro = (r20Noise(r20P * 11.0) - 0.5) * r20Fine + (r20Noise(r20P * 2.7 + 7.0) - 0.5) * 0.7 * r20Mid;
    vec3 r20C = diffuseColor.rgb;
    r20C *= 1.0 + r20Micro * 0.16 * r20K;
    r20C = mix(r20C, r20C * vec3(1.32, 1.22, 1.05) + vec3(0.022, 0.018, 0.011), clamp(r20Dust, 0.0, 1.0) * 0.75 * r20K);
    r20C *= 1.0 - 0.34 * r20Wet * r20K;
    diffuseColor.rgb = r20C;
    roughnessFactor = clamp(roughnessFactor
      + r20Micro * 0.20 * r20K
      + r20Dust * 0.25 * r20K
      - r20Wet * 0.42 * r20K, 0.05, 1.0);
  }`;
}

function lumenGLSL(k) {
  const s = KIND[k];
  return `{
    float r20K = hkR20;
    if (r20K > 0.001) {
      vec3 r20N = inverseTransformDirection(normal, viewMatrix);
      vec3 r20V = normalize(cameraPosition - vR20W);
      vec3 r20Alb = diffuseColor.rgb;
      // Lumen diffuse bounce approx: sky from above, olive-warm ground from below, warm side
      // bounce on sun-facing verticals / cool on the away side. Scaled by albedo, and faded
      // where the surface is already bright so sunlit areas do not wash out.
      float r20Lum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
      float r20Dark = 1.0 - smoothstep(0.10, 0.55, r20Lum);
      vec3 r20Bounce = vec3(0.36, 0.47, 0.62) * pow(clamp(r20N.y, 0.0, 1.0), 1.4) * 0.16
        + vec3(0.42, 0.40, 0.24) * pow(clamp(-r20N.y, 0.0, 1.0), 1.1) * 0.30
        + mix(vec3(0.30, 0.38, 0.50), vec3(0.62, 0.48, 0.30),
              clamp(dot(normalize(vec3(r20N.x, 0.0, r20N.z) + vec3(1e-4)), normalize(vec3(hkR20Sun.x, 0.0, hkR20Sun.z))) * 0.5 + 0.5, 0.0, 1.0))
          * pow(1.0 - abs(r20N.y), 2.0) * 0.13;
      outgoingLight += r20Alb * r20Bounce * (${s.gi.toFixed(2)} * (0.35 + 0.65 * r20Dark)) * r20K;
      // Lumen reflection approx: analytic sky/ground env by reflected ray, fresnel + roughness gated
      vec3 r20R = reflect(-r20V, r20N);
      vec3 r20Env = mix(vec3(0.16, 0.18, 0.12), vec3(0.42, 0.56, 0.72), smoothstep(-0.25, 0.55, r20R.y));
      r20Env += vec3(1.0, 0.82, 0.58) * pow(clamp(dot(r20R, hkR20Sun), 0.0, 1.0), 24.0) * 0.55;
      float r20F = 0.03 + 0.97 * pow(1.0 - clamp(dot(r20N, r20V), 0.0, 1.0), 5.0);
      float r20Refl = r20F * smoothstep(0.95, 0.22, roughnessFactor) * ${s.refl.toFixed(2)} * 0.38;
      outgoingLight = mix(outgoingLight, r20Env, clamp(r20Refl, 0.0, 0.30) * r20K);
      // SSS / translucency: light through leaves and skin when looking toward the sun
      float r20Back = pow(clamp(dot(r20V, -hkR20Sun) * 0.5 + 0.5, 0.0, 1.0), 3.0);
      float r20Wrap = clamp((dot(r20N, hkR20Sun) + 0.55) / 1.55, 0.0, 1.0);
      outgoingLight += r20Alb * vec3(1.0, 0.78, 0.52) * r20Back * r20Wrap * ${(s.sss * 0.55).toFixed(3)} * r20K;
    }
  }`;
}

function classify(mesh, mat) {
  const name = `${mesh?.name || ''} ${mat.name || ''}`.toLowerCase();
  if ((mat.alphaTest || 0) > 0.1 || /leaf|leaves|tree|canopy|far woods|foliage/.test(name)) return 'leaf';
  if (/skin|face|head|hand|ear|neck/.test(name)) return 'skin';
  if (/glass|window|pane/.test(name)) return 'glass';
  if (/ground|lawn|terrain|road|asphalt|walk|shoulder/.test(name)) return 'ground';
  return 'generic';
}

const hash2 = (x, z, s = 0) => {
  let h = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

export function installR20({ scene, sunDir, surfaceY, buildings = () => [], treeSpots = () => [], lawnAt = null, coarse = false, renderer = null }) {
  const group = new THREE.Group();
  group.name = 'R20 UE approx';
  const sunU = { value: sunDir };
  const seen = new WeakSet();

  // ---- material hooks (Lumen bounce/reflection, Substrate layers, SSS) + anisotropy (detail)
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  let frameNo = 0;
  const hookScene = () => scene.traverse(o => {
    if (!o.isMesh && !o.isSkinnedMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      if (!mat.isMeshStandardMaterial) { R20_STATS.skipped++; continue; }
      if (mat.transparent && (mat.opacity ?? 1) < 0.45 && !/glass|window/.test((mat.name || '').toLowerCase())) { R20_STATS.skipped++; continue; }
      const kind = classify(o, mat);
      R20_STATS.hooked[kind] = (R20_STATS.hooked[kind] || 0) + 1;
      if (mat.map && mat.map.anisotropy < maxAniso) { mat.map.anisotropy = maxAniso; mat.map.needsUpdate = true; }
      const prev = mat.onBeforeCompile;
      const prevKey = mat.customProgramCacheKey;
      mat.onBeforeCompile = (shader, r) => {
        if (prev) prev.call(mat, shader, r);   // chained hooks (outdoor-rt) read `this` as the material
        shader.uniforms.hkR20 = R20U;
        shader.uniforms.hkR20Sun = sunU;
        shader.vertexShader = 'varying vec3 vR20W;\nvarying vec3 vR20N;\n' + shader.vertexShader.replace(
          '#include <worldpos_vertex>', `#include <worldpos_vertex>
          { vec4 r20WP = vec4(transformed, 1.0); vec3 r20ON = objectNormal;
            #ifdef USE_INSTANCING
              r20WP = instanceMatrix * r20WP; r20ON = mat3(instanceMatrix) * r20ON;
            #endif
            vR20W = (modelMatrix * r20WP).xyz;
            vR20N = normalize(mat3(modelMatrix) * r20ON); }`);
        shader.fragmentShader = LIB + shader.fragmentShader
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + substrateGLSL(kind))
          .replace('#include <opaque_fragment>', lumenGLSL(kind) + '\n#include <opaque_fragment>');
      };
      mat.customProgramCacheKey = function () {
        return (prevKey ? prevKey.call(this) : '') + '|r20-' + kind;
      };
      mat.needsUpdate = true;
    }
  });
  hookScene();   // NPC / vehicle materials stream in after install: update() rescans periodically

  // ---- VSM contact grounding: radial discs under trees (merged, 1 draw call)
  {
    const spots = treeSpots() || [];
    const pos = [], uv = [], idx = [];
    let n = 0;
    for (const t of spots) {
      const r = 1.05 + (t.radius || 0.3) * 1.5;
      const y = surfaceY(t.x, t.z) + 0.03;
      const base = n * 4;
      pos.push(t.x - r, y, t.z - r, t.x + r, y, t.z - r, t.x + r, y, t.z + r, t.x - r, y, t.z + r);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      n++;
    }
    if (n) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const cx = cv.getContext('2d');
      const grad = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
      grad.addColorStop(0, 'rgba(8,10,6,0.34)'); grad.addColorStop(0.55, 'rgba(8,10,6,0.18)'); grad.addColorStop(1, 'rgba(8,10,6,0)');
      cx.fillStyle = grad; cx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(cv);
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const mesh = new THREE.Mesh(g, m);
      mesh.renderOrder = 1;
      mesh.frustumCulled = false;
      group.add(mesh);
      R20_STATS.contactDiscs = n;
    }
  }

  // ---- MegaLights approx: porch glow sprites + pooled real point lights
  const lampSpots = [];
  {
    const list = buildings() || [];
    const pos = [];
    for (const b of list) {
      if (!b || b.h < 2.5) continue;
      const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
      if (hash2(cx, cz, 5) < 0.45) continue;                 // ~55% of houses have a porch light on
      const side = Math.floor(hash2(cx, cz, 6) * 4);
      const x = side === 0 ? b.minX - 0.4 : side === 1 ? b.maxX + 0.4 : cx + (hash2(cx, cz, 7) - 0.5) * (b.maxX - b.minX) * 0.6;
      const z = side === 2 ? b.minZ - 0.4 : side === 3 ? b.maxZ + 0.4 : cz + (hash2(cx, cz, 8) - 0.5) * (b.maxZ - b.minZ) * 0.6;
      const y = surfaceY(x, z) + 2.3;
      lampSpots.push(new THREE.Vector3(x, y, z));
      pos.push(x, y, z);
    }
    R20_STATS.lamps = lampSpots.length;
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const cx2 = cv.getContext('2d');
      const grad = cx2.createRadialGradient(32, 32, 1, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,214,150,0.95)'); grad.addColorStop(0.25, 'rgba(255,190,110,0.42)'); grad.addColorStop(1, 'rgba(255,180,90,0)');
      cx2.fillStyle = grad; cx2.fillRect(0, 0, 64, 64);
      const m = new THREE.PointsMaterial({ size: 1.15, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, opacity: 0.75 });
      const pts = new THREE.Points(g, m);
      pts.frustumCulled = false;
      group.add(pts);
    }
  }
  const pool = [];
  for (let i = 0; i < 8; i++) {
    const pl = new THREE.PointLight(0xffc98a, 0, 13, 2);
    group.add(pl);
    pool.push(pl);
  }

  // ---- PCG scatter ring (Nanite-ish density grading): stones / twigs / leaf piles / grass fans
  const RING = coarse ? 20 : 30;
  const CAP = coarse ? { stone: 700, twig: 500, pile: 600, fan: 900 } : { stone: 1800, twig: 1300, pile: 1500, fan: 2400 };
  const scatterMat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true });
  const geos = {
    stone: new THREE.IcosahedronGeometry(0.09, 0),
    twig: new THREE.CylinderGeometry(0.012, 0.02, 0.55, 5),
    pile: new THREE.ConeGeometry(0.42, 0.07, 8),
    fan: new THREE.ConeGeometry(0.13, 0.26, 6, 1, true),
  };
  const inst = {};
  for (const k of Object.keys(CAP)) {
    const im = new THREE.InstancedMesh(geos[k], scatterMat, CAP[k]);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.count = 0;
    group.add(im);
    inst[k] = im;
  }
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let lastCx = 1e9, lastCz = 1e9;
  function refill(cx, cz) {
    const counts = { stone: 0, twig: 0, pile: 0, fan: 0 };
    const cell = 1.6;
    const x0 = Math.floor((cx - RING) / cell), x1 = Math.floor((cx + RING) / cell);
    const z0 = Math.floor((cz - RING) / cell), z1 = Math.floor((cz + RING) / cell);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const wx = ix * cell, wz = iz * cell;
      const d = Math.hypot(wx - cx, wz - cz);
      if (d > RING) continue;
      const density = d < 9 ? 1 : d < 18 ? 0.55 : 0.28;      // detail grading with distance
      const lawn = lawnAt ? lawnAt(wx, wz) : 0.5;
      for (let s = 0; s < 3; s++) {
        const h = hash2(ix, iz, s * 13 + 1);
        if (h > density * 0.62) continue;
        const jx = wx + hash2(ix, iz, s + 21) * cell, jz = wz + hash2(ix, iz, s + 31) * cell;
        const pick = hash2(ix, iz, s + 41);
        // PCG rules: grass fans + leaf piles on lawn/forest floor, stones/twigs anywhere but denser off-lawn
        const kind = lawn > 0.35
          ? (pick < 0.52 ? 'fan' : pick < 0.78 ? 'pile' : pick < 0.92 ? 'twig' : 'stone')
          : (pick < 0.42 ? 'stone' : pick < 0.72 ? 'twig' : pick < 0.9 ? 'pile' : 'fan');
        if (counts[kind] >= CAP[kind]) continue;
        const y = surfaceY(jx, jz);
        const sc = 0.6 + hash2(ix, iz, s + 51) * 1.15;
        dummy.position.set(jx, y + (kind === 'twig' ? 0.03 : kind === 'stone' ? 0.02 : 0.05), jz);
        dummy.rotation.set(kind === 'twig' ? Math.PI / 2 + (hash2(ix, iz, s + 61) - 0.5) * 0.35 : (hash2(ix, iz, s + 61) - 0.5) * 0.3,
          hash2(ix, iz, s + 71) * Math.PI * 2, (hash2(ix, iz, s + 81) - 0.5) * 0.3);
        dummy.scale.set(sc, sc * (kind === 'stone' ? 0.55 : kind === 'pile' ? 0.5 : 1), sc);
        dummy.updateMatrix();
        const im = inst[kind];
        im.setMatrixAt(counts[kind], dummy.matrix);
        const v = 0.75 + hash2(ix, iz, s + 91) * 0.5;
        if (kind === 'fan') col.setRGB(0.22 * v, 0.38 * v, 0.14 * v);
        else if (kind === 'pile') col.setRGB(0.48 * v, 0.30 * v, 0.13 * v);
        else if (kind === 'twig') col.setRGB(0.23 * v, 0.16 * v, 0.10 * v);
        else col.setRGB(0.34 * v, 0.34 * v, 0.32 * v);
        im.setColorAt(counts[kind], col);
        counts[kind]++;
      }
    }
    for (const k of Object.keys(CAP)) {
      inst[k].count = counts[k];
      inst[k].instanceMatrix.needsUpdate = true;
      if (inst[k].instanceColor) inst[k].instanceColor.needsUpdate = true;
    }
    R20_STATS.scatter = { ...counts, tris: counts.stone * 20 + counts.twig * 20 + counts.pile * 14 + counts.fan * 12 };
    lastCx = cx; lastCz = cz;
  }

  function update(camera) {
    const on = R20U.value > 0.5;
    // group itself stays visible: hiding it would drop the 8 pool PointLights from the light
    // count and recompile every program on toggle. Toggle only the visual children instead.
    for (const c of group.children) if (!c.isPointLight) c.visible = on;
    if (!on) { for (const pl of pool) pl.intensity = 0; return; }
    if (!camera) return;
    if (++frameNo % 300 === 0) hookScene();
    const cx = camera.position.x, cz = camera.position.z;
    if (Math.hypot(cx - lastCx, cz - lastCz) > 6) refill(cx, cz);
    // MegaLights pool: 8 nearest porch lights get real point lights
    if (lampSpots.length) {
      const near = lampSpots
        .map(p => [p.distanceToSquared(camera.position), p])
        .sort((a, b) => a[0] - b[0]).slice(0, pool.length);
      pool.forEach((pl, i) => {
        if (near[i] && near[i][0] < 45 * 45) { pl.position.copy(near[i][1]); pl.intensity = 14; }
        else pl.intensity = 0;
      });
    }
  }
  refill(0, 0);
  return {
    group, update,
    refresh: () => { lastCx = 1e9; },
    parts: () => ({ inst, mat: scatterMat }),   // R23: geometry swaps + ambient floor on the PCG scatter
    info: () => ({ installed: 1, hooked: { ...R20_STATS.hooked }, skipped: R20_STATS.skipped,
      scatter: { ...R20_STATS.scatter }, lamps: R20_STATS.lamps, contactDiscs: R20_STATS.contactDiscs,
      poolLights: pool.filter(p => p.intensity > 0).length }),
  };
}
