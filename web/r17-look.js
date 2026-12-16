// R17 (combat_overhaul/outdoor_aaa/brief_r17.md): five root-cause fixes on top of R16. One gate, same pattern as R16:
//   R17U      shared float uniform (0 / 1); ?r17=0 at boot or window.hkR17(0) live = the R16 look (game.js). R17 only
//             acts while R15 AND R16 are on (game.js keeps R17U at 0 otherwise).
//   R17_FACE  per-scan face fill / sheen table (one uniform pair per crowd scan; hookR15Crowd(m, scan) binds them), so a
//             face that still reads black / plastic is fixed for that model only (hkR17.face(scan, fill, spec) live).
// Fixes (each one lives next to the code it changes):
//   1 white ghost   r15-look hookR15Crowd: far sky fill cut at the source - the indirect diffuse (hemi / sky irradiance)
//                   body AND the R15b weak cool fill, 6 m -> 16 m full, skin weaker; far IBL sheen off
//   2 lawn          forest-ground-cover: denser near ring (inner zone), 12-blade clump tufts with straw blades, more
//                   straw between clumps; forest-environment: mid-range straw / leaf / damp mottle (no flat carpet)
//   3 trees         createR17Canopy (below): November twig forks + sparse residual leaf clumps on the near trees;
//                   r15-look trunks: lit-side ridge / fissure layering, lifted shade side, lichen; forest-trees: far leaf
//                   LOD cards smaller and more of them (R16's 2.7x stretched cards hung like curtains)
//   4 faces         R17_FACE + hookR15Crowd near-range per-scan fill / sheen
import * as THREE from './vendor/three.module.min.js';

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R17_ON = Q.get('r17') !== '0';
export const R17U = { value: R17_ON ? 1 : 0 };
// fill: extra warm diffuse fill on skin at talking range (x albedo); spec: multiplier on skin sky / env sheen (1 = keep)
const FACE_DEFAULT = { fill: 0.0, spec: 1.0 };
export const R17_FACE = {};
export function r17FaceUniforms(scan) {
  const k = scan || 'default';
  if (!R17_FACE[k]) R17_FACE[k] = { fill: { value: FACE_DEFAULT.fill }, spec: { value: FACE_DEFAULT.spec } };
  return R17_FACE[k];
}
export function setR17Face(scan, fill, spec) {
  const u = r17FaceUniforms(scan);
  if (fill != null) u.fill.value = +fill;
  if (spec != null) u.spec.value = +spec;
  return { scan, fill: u.fill.value, spec: u.spec.value };
}
export function r17FaceTable() {
  return Object.fromEntries(Object.entries(R17_FACE).map(([k, u]) => [k, { fill: u.fill.value, spec: u.spec.value }]));
}

// ---------------------------------------------------------------- November twigs + residual leaf clumps
// One procedural crown in tree units (the woodland instances scale x / z by tree.width and y by tree.height, the GLB
// trees are ~1 unit tall), so the same InstancedMesh matrix as the tree puts the twigs inside its crown. Limbs leave the
// trunk at 0.40-0.54, fork 2-3 ways per level with an upward bias (deciduous, never weeping), stay inside the crown
// envelope; 40 % of the tips carry a small clump of turned leaves (warm brown / olive). Two InstancedMeshes (+2 calls),
// a ring of the nearest mature trees around the camera, no shadow casting.
const TAU = Math.PI * 2;
function hash(a, b, c) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
function buildCrown(coarse) {
  const tw = { p: [], n: [], c: [], i: [] }, lf = { p: [], n: [], c: [], i: [] };
  let s = 0; const R = () => hash(++s, 17, coarse ? 5 : 31);
  const C = new THREE.Vector3(0, 0.66, 0), E = new THREE.Vector3(0.47, 0.32, 0.47);
  const env = q => ((q.x - C.x) / E.x) ** 2 + ((q.y - C.y) / E.y) ** 2 + ((q.z - C.z) / E.z) ** 2;
  const bark = [new THREE.Color('#4c4438'), new THREE.Color('#665d4e'), new THREE.Color('#7d735f'), new THREE.Color('#8a806b')];
  const up = new THREE.Vector3(0, 1, 0);
  const ribbon = (a, b, w0, w1, tone) => {
    const d = b.clone().sub(a).normalize();
    const s1 = up.clone().cross(d); if (s1.lengthSq() < 1e-6) s1.set(1, 0, 0); s1.normalize();
    const s2 = d.clone().cross(s1).normalize();
    for (const side of [s1, s2]) {
      const v0 = tw.p.length / 3;
      const nn = side.clone().cross(d).normalize().multiplyScalar(0.45).add(new THREE.Vector3(0, 0.55, 0)).normalize();
      for (const [pt, w, t] of [[a, w0, 0], [b, w1, 1]]) for (const sg of [-1, 1]) {
        tw.p.push(pt.x + side.x * w * sg, pt.y + side.y * w * sg, pt.z + side.z * w * sg);
        tw.n.push(nn.x, nn.y, nn.z);
        const k = 0.88 + 0.12 * t;
        tw.c.push(tone.r * k, tone.g * k, tone.b * k);
      }
      tw.i.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
    }
  };
  const LEAF = ['#7b5a2c', '#8e6b33', '#6e6a36', '#5f5a2a', '#a07a3a', '#74502a'].map(c => new THREE.Color(c));
  const clump = tip => {
    const n = 4 + Math.floor(R() * 3);
    for (let j = 0; j < n; j++) {
      const c = tip.clone().add(new THREE.Vector3((R() - 0.5) * 0.035, (R() - 0.5) * 0.02, (R() - 0.5) * 0.035));
      const nrm = new THREE.Vector3(R() - 0.5, R() * 0.8 + 0.2, R() - 0.5).normalize();
      const u = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).cross(nrm).normalize(), v = nrm.clone().cross(u);
      const sz = 0.010 + R() * 0.007, tone = LEAF[Math.floor(R() * LEAF.length)], br = 0.85 + R() * 0.3;
      const v0 = lf.p.length / 3, nl = nrm.clone().multiplyScalar(0.5).add(new THREE.Vector3(0, 0.5, 0)).normalize();
      for (const [a, b] of [[1, 0], [0, 0.55], [-1, 0], [0, -0.55]]) {
        lf.p.push(c.x + (u.x * a + v.x * b) * sz, c.y + (u.y * a + v.y * b) * sz, c.z + (u.z * a + v.z * b) * sz);
        lf.n.push(nl.x, nl.y, nl.z);
        lf.c.push(tone.r * br, tone.g * br, tone.b * br);
      }
      lf.i.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
    }
  };
  const LIMBS = coarse ? 5 : 7, DEPTH = coarse ? 2 : 3, LEAFY = coarse ? 0.35 : 0.40;
  let segs = 0, tips = 0, clumps = 0;
  const grow = (a, dir, len, w, depth) => {
    let b = a.clone().addScaledVector(dir, len);
    const k = env(b);
    if (k > 1.05) b = C.clone().add(b.clone().sub(C).multiplyScalar(1.02 / Math.sqrt(k)));
    ribbon(a, b, w, w * 0.62, bark[Math.min(3, depth)]); segs++;
    if (depth >= DEPTH) { tips++; if (R() < LEAFY) { clump(b); clumps++; } return; }
    const kids = 2 + (R() < 0.45 ? 1 : 0);
    for (let j = 0; j < kids; j++) {
      const ang = (0.42 + R() * 0.38) * (j % 2 ? 1 : -1);
      const axis = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).cross(dir).normalize();
      const nd = dir.clone().applyAxisAngle(axis, ang); nd.y += 0.18; nd.normalize();
      grow(b, nd, len * (0.58 + R() * 0.14), w * 0.6, depth + 1);
    }
  };
  for (let l = 0; l < LIMBS; l++) {
    const yaw = (l + R() * 0.6) * TAU / LIMBS, el = 0.50 + R() * 0.45;
    const dir = new THREE.Vector3(Math.cos(yaw) * Math.cos(el), Math.sin(el), Math.sin(yaw) * Math.cos(el));
    grow(new THREE.Vector3(0, 0.40 + R() * 0.14, 0), dir, 0.20 + R() * 0.07, 0.010, 0);
  }
  const mk = o => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
    g.setIndex(o.i);
    g.computeBoundingSphere();
    return g;
  };
  return { twig: mk(tw), leaf: mk(lf), segs, tips, clumps };
}
// R15 crown sway, same formula as r15-look hookR15Trees (r15Size.y ~1 for the 1-unit GLB trees), so twigs ride with the crown
function swayMaterial(T, name) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.name = name;
  m.onBeforeCompile = sh => {
    sh.uniforms.hkR15Time = T;
    sh.vertexShader = 'uniform float hkR15Time;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec3 r17Root = vec3(0.0);
        #ifdef USE_INSTANCING
          r17Root = instanceMatrix[3].xyz;
        #endif
        float r17Up = smoothstep(0.25, 1.0, position.y);
        float r17Ph = hkR15Time * 1.15 + r17Root.x * 0.21 + r17Root.z * 0.17;
        transformed.x += (sin(r17Ph) * 0.65 + sin(r17Ph * 2.3 + 1.7) * 0.25) * 0.0105 * r17Up;
        transformed.z += sin(r17Ph * 0.8 + 0.6) * 0.006 * r17Up;
      }`);
  };
  m.customProgramCacheKey = () => 'r17-' + name;
  return m;
}
const MATURE = new Set(['oak_large', 'elm_medium', 'oak_young']);
export function createR17Canopy({ trees, coarse = false, U = R17U, T = { value: 0 } } = {}) {
  const crown = buildCrown(coarse);
  const radius = coarse ? 36 : 55, cap = coarse ? 90 : 220;
  const group = new THREE.Group(); group.name = 'R17 twigs';
  const mk = (g, m, name) => {
    const im = new THREE.InstancedMesh(g, m, cap);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.count = 0; im.castShadow = false; im.receiveShadow = true; im.name = name;
    group.add(im); return im;
  };
  const twigs = mk(crown.twig, swayMaterial(T, 'twigs'), 'r17 twigs');
  const leaves = mk(crown.leaf, swayMaterial(T, 'leaf-clumps'), 'r17 leaf clumps');
  leaves.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  const trisTwig = crown.twig.index.count / 3, trisLeaf = crown.leaf.index.count / 3;
  const stats = { on: 0, trees: 0, cap, radius, calls: 2, trisPerTree: trisTwig + trisLeaf, trisTwig, trisLeaf, segs: crown.segs, tips: crown.tips, clumps: crown.clumps, tris: 0 };
  const o = new THREE.Object3D(), tint = new THREE.Color();
  let lx = Infinity, lz = Infinity, ln = -1;
  function update(camera) {
    const on = U.value > 0.5;
    group.visible = on; stats.on = on ? 1 : 0;
    if (!on) return;
    const list = (typeof trees === 'function' ? trees() : trees) || [];
    const x = camera.position.x, z = camera.position.z;
    if ((x - lx) ** 2 + (z - lz) ** 2 < 36 && list.length === ln) return;
    lx = x; lz = z; ln = list.length;
    const near = [];
    for (const t of list) {
      if (!MATURE.has(t.file) || !(t.height > 7)) continue;
      const d2 = (t.x - x) ** 2 + (t.z - z) ** 2;
      if (d2 < radius * radius) near.push([d2, t]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const n = Math.min(cap, near.length);
    for (let i = 0; i < n; i++) {
      const t = near[i][1];
      o.position.set(t.x, t.y, t.z);
      o.rotation.set(t.lean || 0, t.yaw, 0, 'YXZ');
      o.scale.set(t.width, t.height, t.width);
      o.updateMatrix();
      twigs.setMatrixAt(i, o.matrix); leaves.setMatrixAt(i, o.matrix);
      // turned crowns (hue > 0.42, forest-trees tint) keep browner residual leaves, green ones olive
      const h = t.hue ?? 0.5;
      if (h > 0.42) tint.setRGB(1.06, 0.92, 0.80); else tint.setRGB(0.90, 1.0, 0.86);
      tint.multiplyScalar(0.85 + 0.3 * hash(Math.round(t.x * 10), Math.round(t.z * 10), 7));
      leaves.setColorAt(i, tint);
    }
    twigs.count = leaves.count = n;
    twigs.instanceMatrix.needsUpdate = leaves.instanceMatrix.needsUpdate = true;
    leaves.instanceColor.needsUpdate = true;
    twigs.computeBoundingSphere(); leaves.computeBoundingSphere();
    stats.trees = n; stats.tris = n * stats.trisPerTree;
  }
  return { group, update, stats, refresh() { lx = Infinity; } };
}
