// debris.js — 真实刚体碎块：拳头打树崩出的树皮木屑、打墙崩下的墙渣、
// 人被扔到墙上撞下来的碎块。每块都是 Rapier 动态刚体（会弹、会滚、会被
// 布娃娃压住），十几秒后沉进地里消失。上限 160 块，超出时最早的先回收。
import * as THREE from './vendor/three.module.min.js';
import { RAPIER, worldRef, GROUP_DEBRIS } from './physics.js';

const MAX = 160;
const live = [];
const geoBox = new THREE.BoxGeometry(1, 1, 1);
const geoChip = (() => {           // 不规则的小石块：随机挤压过的二十面体
  const g = new THREE.IcosahedronGeometry(0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.75 + Math.random() * 0.5), p.getY(i) * (0.6 + Math.random() * 0.5), p.getZ(i) * (0.75 + Math.random() * 0.5));
  g.computeVertexNormals();
  return g;
})();
const mats = new Map();
function mat(color, rough) {
  const k = color + ':' + rough;
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }));
  return mats.get(k);
}

export const DEBRIS = {
  // dims：三个轴相对 size 的比例范围 —— 树皮是薄片，木屑是细长的刺，墙渣是块
  bark:     { colors: [0x3b2a1c, 0x4a3524, 0x2e2117, 0x5c4330], size: [0.03, 0.075], dims: [[0.7, 1.3], [0.12, 0.25], [0.9, 1.8]], density: 650, geo: 'box', rough: 0.95 },
  wood:     { colors: [0xb89a6e, 0xa3865c, 0xc4a87c], size: [0.02, 0.045], dims: [[0.15, 0.3], [0.12, 0.25], [1.4, 2.6]], density: 600, geo: 'box', rough: 0.85 },
  concrete: { colors: [0x9a958c, 0x8a857d, 0xb0aaa0, 0x77726b], size: [0.03, 0.1], dims: [[0.8, 1.2], [0.6, 1], [0.6, 1.1]], density: 2300, geo: 'chip', rough: 0.98 },
  brick:    { colors: [0x8e4a35, 0x9c5a42, 0x7a3d2c], size: [0.035, 0.1], dims: [[0.8, 1.2], [0.5, 0.9], [0.6, 1.1]], density: 1900, geo: 'chip', rough: 0.95 },
};

// pos：崩出点；n：表面法线（碎块主要往法线方向飞）；opts.speed：初速度
export function spawnDebris(scene, pos, n, kind = 'concrete', count = 10, opts = {}) {
  const world = worldRef();
  if (!world) return 0;
  const T = DEBRIS[kind] || DEBRIS.concrete;
  const sp = opts.speed ?? 4;
  for (let i = 0; i < count; i++) {
    const s = T.size[0] + Math.random() * (T.size[1] - T.size[0]);
    const R = ([a, b]) => s * (a + Math.random() * (b - a));
    const hx = R(T.dims[0]), hy = R(T.dims[1]), hz = R(T.dims[2]);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
    const px = pos.x + n.x * 0.04 + (Math.random() - 0.5) * 0.12;
    const py = pos.y + n.y * 0.04 + (Math.random() - 0.5) * 0.12;
    const pz = pos.z + n.z * 0.04 + (Math.random() - 0.5) * 0.12;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(px, py, pz)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinearDamping(0.05).setAngularDamping(0.25)
      .setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setDensity(T.density)
      .setFriction(0.7).setRestitution(0.22 + Math.random() * 0.12).setCollisionGroups(GROUP_DEBRIS), body);
    // 速度：沿法线 + 随机锥形散开 + 一点上抛
    const v = new THREE.Vector3(n.x, n.y, n.z).multiplyScalar(sp * (0.45 + Math.random() * 0.75));
    v.x += (Math.random() - 0.5) * sp * 0.9; v.y += Math.random() * sp * 0.6 + 0.6; v.z += (Math.random() - 0.5) * sp * 0.9;
    if (opts.vel) v.add(opts.vel);
    body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    body.setAngvel({ x: (Math.random() - 0.5) * 30, y: (Math.random() - 0.5) * 30, z: (Math.random() - 0.5) * 30 }, true);
    const mesh = new THREE.Mesh(T.geo === 'chip' ? geoChip : geoBox, mat(T.colors[(Math.random() * T.colors.length) | 0], T.rough));
    mesh.scale.set(hx * (T.geo === 'chip' ? 2.2 : 2), hy * (T.geo === 'chip' ? 2.2 : 2), hz * (T.geo === 'chip' ? 2.2 : 2));
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    live.push({ body, mesh, t: 0, life: 12 + Math.random() * 6, base: mesh.scale.clone() });
    while (live.length > MAX) kill(live.shift(), scene);
  }
  return count;
}

function kill(d, scene) {
  scene.remove(d.mesh);
  try { worldRef()?.removeRigidBody(d.body); } catch (e) {}
}

export function updateDebris(scene, dt) {
  for (let i = live.length - 1; i >= 0; i--) {
    const d = live[i];
    d.t += dt;
    const t = d.body.translation(), r = d.body.rotation();
    d.mesh.position.set(t.x, t.y, t.z);
    d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    if (d.t > d.life) {
      // 最后 1.5 秒慢慢缩小（像被草和土盖住），然后回收
      const f = Math.min(1, (d.t - d.life) / 1.5);
      d.mesh.scale.copy(d.base).multiplyScalar(1 - f);
      if (f >= 1) { kill(d, scene); live.splice(i, 1); }
    }
    if (t.y < -50) { kill(d, scene); live.splice(i, 1); }
  }
}
export function debrisCount() { return live.length; }
