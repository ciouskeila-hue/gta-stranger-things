// debris.js — 真实刚体碎块：拳头打树崩出的树皮木屑、打墙崩下的墙渣、
// 人被扔到墙上撞下来的碎块。每块都是 Rapier 动态刚体（会弹、会滚、会被
// 布娃娃压住），十几秒后沉进地里消失。上限 160 块，超出时最早的先回收。
import * as THREE from './vendor/three.module.min.js';
import { RAPIER, worldRef, GROUP_DEBRIS } from './physics.js';

const MAX = 160;
const live = [];
const geoBox = new THREE.BoxGeometry(1, 1, 1);
const geoCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const geoChip = (() => {           // 不规则的小石块：随机挤压过的二十面体
  const g = new THREE.IcosahedronGeometry(0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.75 + Math.random() * 0.5), p.getY(i) * (0.6 + Math.random() * 0.5), p.getZ(i) * (0.75 + Math.random() * 0.5));
  g.computeVertexNormals();
  return g;
})();
const mats = new Map();
function mat(color, rough, metal = 0) {
  const k = color + ':' + rough + ':' + metal;
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  return mats.get(k);
}

export const DEBRIS = {
  // dims：三个轴相对 size 的比例范围 —— 树皮是薄片，木屑是细长的刺，墙渣是块
  bark:     { colors: [0x3b2a1c, 0x4a3524, 0x2e2117, 0x5c4330], size: [0.03, 0.075], dims: [[0.7, 1.3], [0.12, 0.25], [0.9, 1.8]], density: 650, geo: 'box', rough: 0.95 },
  wood:     { colors: [0xb89a6e, 0xa3865c, 0xc4a87c], size: [0.02, 0.045], dims: [[0.15, 0.3], [0.12, 0.25], [1.4, 2.6]], density: 600, geo: 'box', rough: 0.85 },
  concrete: { colors: [0x9a958c, 0x8a857d, 0xb0aaa0, 0x77726b], size: [0.03, 0.1], dims: [[0.8, 1.2], [0.6, 1], [0.6, 1.1]], density: 2300, geo: 'chip', rough: 0.98 },
  brick:    { colors: [0x8e4a35, 0x9c5a42, 0x7a3d2c], size: [0.035, 0.1], dims: [[0.8, 1.2], [0.5, 0.9], [0.6, 1.1]], density: 1900, geo: 'chip', rough: 0.95 },
  // 9mm 弹壳：直径 1 cm、长 1.9 cm 的黄铜管（会弹跳、滚动）
  brass:    { colors: [0xd2aa50, 0xc09a42], size: [0.005, 0.0052], dims: [[1, 1], [1.9, 1.9], [1, 1]], density: 8500, geo: 'cyl', rough: 0.3, metal: 0.55, bounce: 0.45, life: 25 },
  // 子弹打进土里翻出来的土块
  dirt:     { colors: [0x4a3a28, 0x5a4832, 0x3a2e20], size: [0.01, 0.026], dims: [[0.8, 1.2], [0.6, 1], [0.8, 1.2]], density: 1500, geo: 'chip', rough: 1, life: 6 },
};

// pos：崩出点；n：表面法线（碎块主要往法线方向飞）；opts.speed：初速度
export function spawnDebris(scene, pos, n, kind = 'concrete', count = 10, opts = {}) {
  const world = worldRef();
  if (!world) return 0;
  const T = DEBRIS[kind] || DEBRIS.concrete;
  const sp = opts.speed ?? 4;
  for (let i = 0; i < count; i++) {
    const s = (T.size[0] + Math.random() * (T.size[1] - T.size[0])) * (opts.scale ?? 1);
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
      .setFriction(0.7).setRestitution((T.bounce ?? 0.22) + Math.random() * 0.12).setCollisionGroups(GROUP_DEBRIS), body);
    // 速度：沿法线 + 随机锥形散开 + 一点上抛
    const v = new THREE.Vector3(n.x, n.y, n.z).multiplyScalar(sp * (0.45 + Math.random() * 0.75));
    v.x += (Math.random() - 0.5) * sp * 0.9; v.y += Math.random() * sp * 0.6 + 0.6; v.z += (Math.random() - 0.5) * sp * 0.9;
    if (opts.vel) v.add(opts.vel);
    body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    const spin = opts.spin ?? 30;
    body.setAngvel({ x: (Math.random() - 0.5) * spin, y: (Math.random() - 0.5) * spin, z: (Math.random() - 0.5) * spin }, true);
    const geo = T.geo === 'chip' ? geoChip : T.geo === 'cyl' ? geoCyl : geoBox;
    const mesh = new THREE.Mesh(geo, mat(T.colors[(Math.random() * T.colors.length) | 0], T.rough, T.metal || 0));
    const k = T.geo === 'chip' ? 2.2 : 2;
    mesh.scale.set(hx * k, hy * k, hz * k);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    live.push({ body, mesh, t: 0, life: (T.life ?? 12) + Math.random() * 6, base: mesh.scale.clone() });
    while (live.length > MAX) kill(live.shift(), scene);
  }
  return count;
}

// 把一个现成的物体（比如枪手手里的枪）变成刚体丢出去：mesh 已经在世界坐标里摆好
export function spawnProp(scene, mesh, halfExtents, vel, angvel, density = 1200, life = 40) {
  const world = worldRef();
  if (!world) return null;
  mesh.updateMatrixWorld(true);
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  mesh.matrixWorld.decompose(p, q, s);
  if (mesh.parent) mesh.parent.remove(mesh);
  mesh.position.copy(p); mesh.quaternion.copy(q); mesh.scale.copy(s);
  scene.add(mesh);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
    .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinearDamping(0.05).setAngularDamping(0.3).setCcdEnabled(true));
  const [hx, hy, hz] = halfExtents;
  // 碰撞盒中心不一定在物体原点（枪的原点在握把上）
  const c = mesh.userData.boxCenter || [0, 0, 0];
  world.createCollider(RAPIER.ColliderDesc.cuboid(hx * s.x, hy * s.y, hz * s.z).setTranslation(c[0], c[1], c[2])
    .setDensity(density).setFriction(0.6).setRestitution(0.25).setCollisionGroups(GROUP_DEBRIS), body);
  if (vel) body.setLinvel({ x: vel.x, y: vel.y, z: vel.z }, true);
  if (angvel) body.setAngvel({ x: angvel.x, y: angvel.y, z: angvel.z }, true);
  const d = { body, mesh, t: 0, life, base: mesh.scale.clone(), prop: true };
  live.push(d);
  return d;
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
