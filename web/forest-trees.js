import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';

const CHUNK = 36;
const TREES = [
  { file: 'oak_large', min: 15, max: 22, width: 0.55 },
  { file: 'elm_medium', min: 13, max: 19, width: 0.64 },
  { file: 'oak_young', min: 9, max: 15, width: 0.59 },
];
const SAPLINGS = [
  { file: 'oak_young', min: 2, max: 4, width: 0.60 },
  { file: 'oak_young', min: 3, max: 6, width: 0.60 },
];
const DEADWOOD = { file: 'dead_log' };
const SHRUB = { file: 'shrub_bush' };
const CROWN_LIFT = { oak_large: 0.31, elm_medium: 0.14, oak_young: 0.25 };

function random(x, z, salt) {
  let bits = Math.imul(x, 0x19ba5ae5) ^ Math.imul(z, 0x97c39e0b) ^ Math.imul(salt, 0xa65102ad);
  bits = Math.imul(bits ^ (bits >>> 16), 0x85ebca6b);
  return ((bits ^ (bits >>> 13)) >>> 0) / 0x100000000;
}

function plantTrees(data, sampleCover, surfaceY, blocked, nearBuilding) {
  const chunks = new Map();
  const trunks = [];
  const add = (model, tree) => {
    tree.file = model.file;   // R17: twig layer picks the mature broadleaf trees
    const key = `${Math.floor(tree.x / CHUNK)},${Math.floor(tree.z / CHUNK)},${model.file}`;
    if (!chunks.has(key)) chunks.set(key, { model, trees: [] });
    chunks.get(key).trees.push(tree);
  };

  for (const { x: col, y: row } of data.forest || []) {
    const sample = salt => random(col, row, salt);
    const x = (col + 0.18 + 0.64 * sample(1)) * data.tileM - data.worldW / 2;
    const z = (row + 0.18 + 0.64 * sample(2)) * data.tileM - data.worldD / 2;
    if (!sampleCover(x, z) || blocked(x, z, 0.65)) continue;

    const grove = Math.sin(x * 0.061 + 1.5 * Math.sin(z * 0.033)) * Math.cos(z * 0.057);
    // data.treeDensity thins the woods for the much larger Hawkins layout
    const mature = sample(3) < (0.35 + 0.15 * grove) * (data.treeDensity || 1) && !nearBuilding(x, z, 8.5);
    const young = !mature && sample(4) < 0.16;
    if (!mature && !young && sample(5) > 0.025) continue;
    const type = mature
      ? TREES[Math.floor(sample(7) * TREES.length)]
      : SAPLINGS[sample(6) < 0.25 + grove * 0.19 ? 0 : 1];
    const y = surfaceY(x, z);
    const yaw = sample(8) * Math.PI * 2;
    const hue = sample(9);

    if (!mature && !young) {
      if (blocked(x, z, 2.3) || !sampleCover(x + 1.5, z) || !sampleCover(x - 1.5, z)
          || !sampleCover(x, z + 1.5) || !sampleCover(x, z - 1.5)) continue;
      const scale = 0.4 + sample(10) * 0.46;
      add(DEADWOOD, { x, y: y - 0.05, z, yaw, hue, width: scale, height: scale });
      continue;
    }

    const height = type.min + sample(10) * (type.max - type.min);
    const width = height * type.width * (0.83 + sample(11) * 0.29);
    add(type, {
      x, y: y - 0.045, z, yaw, hue, width, height,
      lean: (sample(12) - 0.5) * 0.17,
    });
    if (mature) trunks.push({ x, y, z, radius: THREE.MathUtils.clamp(width * 0.046, 0.24, 0.5) });
  }
  // Hawkins yard / street / hedgerow trees (hawkins-map.js YARD_TREES): always
  // a mature tree, at an exact spot, mostly broadleaf - big old maples and oaks
  // over the lawns, the way the show's streets look.
  for (const t of data.yardTrees || []) {
    const sx = Math.round(t.x * 10), sz = Math.round(t.z * 10);
    const sample = salt => random(sx, sz, salt + 40);
    const { x, z } = t;
    if (blocked(x, z, 1.0)) continue;
    const type = TREES[Math.floor(sample(7) * TREES.length)];
    const y = surfaceY(x, z);
    const height = type.min + sample(10) * (type.max - type.min);
    const width = height * type.width * (0.92 + sample(11) * 0.3);
    add(type, { x, y: y - 0.045, z, yaw: sample(8) * Math.PI * 2, hue: sample(9), width, height, lean: (sample(12) - 0.5) * 0.08 });
    trunks.push({ x, y, z, radius: THREE.MathUtils.clamp(width * 0.046, 0.24, 0.5) });
  }
  for (const unit of data.objects || []) {
    if (unit.type !== 'Unit' || unit.props?.Proto !== 'Bush') continue;
    const x = unit.mx - data.worldW / 2;
    const z = unit.my - data.worldD / 2;
    const hue = random(unit.mx, unit.my, 14);
    add(SHRUB, {
      x, y: surfaceY(x, z) - 0.03, z, hue,
      yaw: random(unit.mx, unit.my, 15) * Math.PI * 2,
      width: 0.72 + hue * 0.46, height: 0.63 + hue * 0.47,
    });
  }
  return { chunks, trunks };
}

// Each leaf primitive in the woodland assets stores its alpha-masked cards
// as separate groups of four vertices. Keep complete cards at lower LODs, so
// the UV silhouette stays intact when the crown is viewed from afar.
function leafCards(source, count, spread) {
  const p = source.attributes.position;
  const cards = p.count / 4;
  if (cards <= count || !Number.isInteger(cards) || source.index?.count !== cards * 6) return source;

  const n = source.attributes.normal;
  const uv = source.attributes.uv;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i < count; i++) {
    const card = Math.floor((i + random(i, count, 39)) * cards / count) * 4;
    let cx = 0, cy = 0, cz = 0;
    for (let j = card; j < card + 4; j++) {
      cx += p.getX(j) * 0.25;
      cy += p.getY(j) * 0.25;
      cz += p.getZ(j) * 0.25;
    }
    for (let j = card; j < card + 4; j++) {
      positions.push(cx + (p.getX(j) - cx) * spread, cy + (p.getY(j) - cy) * spread, cz + (p.getZ(j) - cz) * spread);
      normals.push(n.getX(j), n.getY(j), n.getZ(j));
      uvs.push(uv.getX(j), uv.getY(j));
    }
    const vertex = i * 4;
    indices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

async function loadTree(loader, file, coarse) {
  const gltf = await loader.loadAsync(`./assets/trees/${file}.glb`);
  const parts = [];
  gltf.scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { geometry, material } = mesh;
    const leaves = material.alphaTest > 0;
    const crownLift = CROWN_LIFT[file];
    if (crownLift) {
      // The woodland models include low branches designed for solitary trees.
      // Lift the entire branch profile for a taller, walk-through canopy.
      const positions = geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const y = positions.getY(i);
        const z = positions.getZ(i);
        const lift = crownLift * THREE.MathUtils.smoothstep(y, 0.07, 0.22) * (1 - y);
        if (!leaves && y < 0.30) {
          const radius = Math.hypot(x, z);
          const limit = THREE.MathUtils.lerp(0.072, 0.5, THREE.MathUtils.smoothstep(y, 0.11, 0.30));
          if (radius > limit) {
            positions.setX(i, x * limit / radius);
            positions.setZ(i, z * limit / radius);
          }
        }
        positions.setY(i, y + lift);
      }
      if (!leaves) geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
    if (leaves) {
      material.alphaTest = 0.33;
      material.roughness = 0.92;
      material.emissive.setHex(0x405a2a);
      material.emissiveIntensity = 0.17;
    }
    let levels = [geometry, geometry, geometry], levels16 = null, levels17 = null;
    if (leaves) {
      levels = [
        leafCards(geometry, coarse ? 660 : 1050, 1.28),
        leafCards(geometry, coarse ? 260 : 395, 1.82),
        leafCards(geometry, coarse ? 100 : 155, 2.42),
      ];
      // R16 (sieve crowns past LOD1): ~1.35x the cards, a little bigger, so the far crown is a closed mass (with the
      // r15-look mip-coverage alpha). Same near level. Picked in update() while opts.r16() is true.
      levels16 = [
        levels[0],
        leafCards(geometry, coarse ? 340 : 530, 1.95),
        leafCards(geometry, coarse ? 140 : 215, 2.70),
      ];
      // R17 (hanging-curtain crowns, horizon / street): R16 stretched every far card 1.95x / 2.7x, so the leaf strips
      // hung down like a weeping-willow curtain; R17 keeps the cards near source size (1.45x / 1.9x) and uses more of them.
      levels17 = [levels[0], leafCards(geometry, coarse ? 400 : 700, 1.45), leafCards(geometry, coarse ? 180 : 300, 1.90)];
    } else if (file !== DEADWOOD.file) {
      const stem = new THREE.CylinderGeometry(0.016, 0.043, 0.84, 7, 1).translate(0, 0.42, 0);
      levels = [geometry, stem, stem];
    }
    parts.push({ levels, levels16, levels17, material, leaves });
  });
  return parts;
}

export function createWoodland(scene, data, { coarse, sampleCover, surfaceY, blocked, nearBuilding, r16 = null, r17 = null, r22 = null, r22Files = null }) {
  const { chunks, trunks } = plantTrees(data, sampleCover, surfaceY, blocked, nearBuilding);
  const group = new THREE.Group();
  group.name = 'Hawkins woodland';
  scene.add(group);
  const loader = new GLTFLoader();
  const matrix = new THREE.Object3D();
  const tint = new THREE.Color();
  const batches = [];
  // 每棵树对应哪些实例（树干、树冠各一个 InstancedMesh），用来让单独一棵树晃
  const instancesOf = new Map();
  const allTrees = [];
  const shakes = [];
  const matrixHooks = [];   // R22: the procedural trees follow the per-tree shake matrix
  const files = new Set(Array.from(chunks.values(), chunk => chunk.model.file));
  const ready = Promise.all(Array.from(files, async file => {
    try {
      return [file, await loadTree(loader, file, coarse)];
    } catch (error) {
      console.warn(`Woodland model failed: ${file}`, error);
      return [file, null];
    }
  })).then(entries => {
    const models = new Map(entries);
    for (const { model, trees } of chunks.values()) {
      const parts = models.get(model.file);
      if (!parts) continue;
      for (const part of parts) {
        const mesh = new THREE.InstancedMesh(part.levels[0], part.material, trees.length);
        for (const [i, tree] of trees.entries()) {
          matrix.position.set(tree.x, tree.y, tree.z);
          matrix.rotation.set(tree.lean || 0, tree.yaw, 0, 'YXZ');
          matrix.scale.set(tree.width, tree.height, tree.width);
          matrix.updateMatrix();
          mesh.setMatrixAt(i, matrix.matrix);
          if (!instancesOf.has(tree)) { instancesOf.set(tree, []); allTrees.push(tree); }
          instancesOf.get(tree).push({ mesh, i });
          const shade = 0.77 + tree.hue * 0.28;
          tint.setRGB(shade * (0.86 + tree.hue * 0.16), shade, shade * (0.81 + (1 - tree.hue) * 0.20));
          // November in Indiana: about half the broadleaf crowns have turned
          if (part.leaves && tree.hue > 0.42) {
            const k = (tree.hue - 0.42) / 0.58;
            tint.setRGB(shade * (1.08 + k * 0.12), shade * (0.80 - k * 0.12), shade * (0.46 - k * 0.1));
          }
          mesh.setColorAt(i, tint);
        }
        mesh.computeBoundingSphere();
        mesh.boundingSphere.radius += 2;
        mesh.receiveShadow = true;
        group.add(mesh);
        batches.push({ mesh, ...part, file: model.file });
      }
    }
  });

  return {
    ready,
    trunks,
    get trees() { return allTrees; },   // R17
    onTreeMatrix(cb) { matrixHooks.push(cb); },   // R22
    get shaking() { return shakes.map(s => ({ x: +s.tree.x.toFixed(2), z: +s.tree.z.toFixed(2), amp: +(s.amp * Math.exp(-s.t * 2.1)).toFixed(3) })); },
    // 一棵树被打 / 被撞：绕树根往受力方向弯，然后阻尼回摆。strength ≈ 弧度
    shake(x, z, dx, dz, strength = 0.05) {
      let best = null, bd = 1.2;
      for (const t of allTrees) {
        const d = Math.hypot(t.x - x, t.z - z);
        if (d < bd) { bd = d; best = t; }
      }
      if (!best) return false;
      const l = Math.hypot(dx, dz) || 1;
      // 越矮越细的树晃得越厉害
      const k = strength * THREE.MathUtils.clamp(9 / (best.height || 9), 0.5, 2.2);
      const cur = shakes.find(s => s.tree === best);
      if (cur) { cur.amp = Math.min(0.22, cur.amp * Math.exp(-cur.t * 2.1) + k); cur.t = 0; cur.ax = dz / l; cur.az = -dx / l; }
      else shakes.push({ tree: best, t: 0, amp: Math.min(0.22, k), ax: dz / l, az: -dx / l, freq: 5 + 14 / (best.height || 9) });
      return { height: best.height, x: best.x, z: best.z };
    },
    update(camera, day) {
      const now = performance.now();
      const dt = Math.min(0.05, (now - (this._last || now)) / 1000);
      this._last = now;
      for (let s = shakes.length - 1; s >= 0; s--) {
        const sh = shakes[s];
        sh.t += dt;
        const a = sh.amp * Math.exp(-sh.t * 2.1) * Math.cos(sh.t * sh.freq * Math.PI * 2 * 0.25);
        const done = sh.t > 3.2;
        const tr = sh.tree;
        matrix.position.set(tr.x, tr.y, tr.z);
        matrix.rotation.set(tr.lean || 0, tr.yaw, 0, 'YXZ');
        matrix.scale.set(tr.width, tr.height, tr.width);
        matrix.updateMatrix();
        if (!done) {
          // 绕过树根、垂直于受力方向的水平轴转 a
          const bend = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(sh.ax, 0, sh.az), a);
          const T = new THREE.Matrix4().makeTranslation(tr.x, tr.y, tr.z);
          const Ti = new THREE.Matrix4().makeTranslation(-tr.x, -tr.y, -tr.z);
          matrix.matrix.premultiply(Ti).premultiply(bend).premultiply(T);
        }
        for (const { mesh, i } of instancesOf.get(tr) || []) { mesh.setMatrixAt(i, matrix.matrix); mesh.instanceMatrix.needsUpdate = true; }
        for (const cb of matrixHooks) cb(tr, matrix.matrix);
        if (done) shakes.splice(s, 1);
      }
      // data.treeFar: the Hawkins layout hands the far woods to crossed-card
      // impostors (hawkins-world.js), so the instanced trees can stop sooner
      const far = data.treeFar ? (coarse ? data.treeFar * 0.8 : data.treeFar) : (coarse ? 112 : 152);
      const on16 = !!(r16 && r16()), on17 = !!(r17 && r17()), on22 = !!(r22Files && r22 && r22());
      for (const { mesh, levels: lv0, levels16, levels17, leaves, file } of batches) {
        if (on22 && r22Files.has(file)) { mesh.visible = false; continue; }   // R22: GLB oak/elm crown replaced by r22-trees.js
        const levels = on17 && levels17 ? levels17 : on16 && levels16 ? levels16 : lv0;
        const sphere = mesh.boundingSphere;
        const edge = Math.hypot(camera.position.x - sphere.center.x, camera.position.z - sphere.center.z) - sphere.radius;
        mesh.visible = edge < far;
        if (!mesh.visible) continue;
        mesh.geometry = levels[edge < (coarse ? 9 : 14) ? 0 : edge < (data.treeLod1 || 49) ? 1 : 2];
        mesh.castShadow = day && edge < (leaves ? (coarse ? 19 : 30) : 40);
      }
    },
  };
}
