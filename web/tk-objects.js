// tk-objects.js — 念力能举起来的散落物件：垃圾桶、邮筒、长椅、木箱、油桶、电视……
//
// 平时：每个物件是一个 fixed 刚体（默认碰撞组 = 静态世界），玩家会被挡住，
//       布娃娃 / 碎块会撞上它。画面用 InstancedMesh（每种物件每个部件一次 draw call）。
// 念力举起：刚体切成 dynamic，碰撞组换成“碎块”（撞静态 / 布娃娃 / 碎块，不撞玩家），
//       速度由 PD 拉向托举点；抛出后真实飞行、翻滚、弹跳。
// 落定：静止 1.2 秒后切回 fixed + 默认碰撞组，停在新的位置继续挡路。
import * as THREE from './vendor/three.module.min.js';
import { RAPIER, worldRef, GROUP_DEBRIS, applyBodyDefaults, tagCollider, BODY_DEFAULTS } from './physics.js';

const GROUP_DEFAULT = 0xffffffff;
const C = c => new THREE.Color(c);

// 部件：[形状, 中心 x,y,z（离地）, 尺寸 x,y,z, 颜色, 粗糙度, 金属度]
// 形状 box = 单位立方体，cyl = 直径 1、高 1 的圆柱
const KINDS = {
  trash: { name: '垃圾桶', density: 260, mat: 'metal', parts: [
    ['cyl', 0, 0.45, 0, 0.6, 0.9, 0.6, '#3e4a3a', 0.55, 0.45],
    ['cyl', 0, 0.925, 0, 0.66, 0.05, 0.66, '#4d5a4a', 0.5, 0.5],
    ['box', 0, 0.97, 0, 0.18, 0.05, 0.04, '#2c332b', 0.6, 0.4],
  ] },
  mailbox: { name: '邮筒', density: 380, mat: 'wood', parts: [
    ['box', 0, 0.5, 0, 0.1, 1.0, 0.1, '#6b5238', 0.9, 0],
    ['box', 0, 1.08, 0, 0.24, 0.24, 0.5, '#3a3d40', 0.45, 0.6],
    ['box', 0.13, 1.16, 0.05, 0.03, 0.14, 0.05, '#b02a20', 0.6, 0.2],
  ] },
  bench: { name: '长椅', density: 300, mat: 'wood', parts: [
    ['box', 0, 0.45, 0, 1.8, 0.08, 0.45, '#6b5238', 0.85, 0],
    ['box', 0, 0.75, -0.2, 1.8, 0.4, 0.06, '#6b5238', 0.85, 0],
    ['box', 0, 0.22, 0, 1.6, 0.44, 0.35, '#2a2a2a', 0.6, 0.5],
  ] },
  crate: { name: '木箱', density: 420, mat: 'wood', parts: [
    ['box', 0, 0.45, 0, 0.9, 0.9, 0.9, '#8a6a42', 0.9, 0],
    ['box', 0, 0.45, 0, 0.94, 0.12, 0.94, '#6a4e2e', 0.9, 0],
    ['box', 0, 0.45, 0, 0.12, 0.94, 0.94, '#6a4e2e', 0.9, 0],
  ] },
  barrel: { name: '油桶', density: 300, mat: 'metal', parts: [
    ['cyl', 0, 0.55, 0, 0.6, 1.1, 0.6, '#7a3d24', 0.6, 0.55],
    ['cyl', 0, 0.3, 0, 0.62, 0.06, 0.62, '#3a2a22', 0.5, 0.6],
    ['cyl', 0, 0.8, 0, 0.62, 0.06, 0.62, '#3a2a22', 0.5, 0.6],
  ] },
  chest: { name: '箱子', density: 400, mat: 'wood', parts: [
    ['box', 0, 0.35, 0, 1.0, 0.7, 0.6, '#7a5a2e', 0.85, 0],
    ['box', 0, 0.72, 0, 1.04, 0.08, 0.64, '#5a3e1e', 0.8, 0],
  ] },
  tv: { name: '电视', density: 500, mat: 'plastic', parts: [
    ['box', 0, 0.32, 0, 0.7, 0.55, 0.5, '#4a3a2a', 0.7, 0],
    ['box', 0, 0.34, 0.255, 0.5, 0.4, 0.02, '#1c2226', 0.2, 0.1],
  ] },
  toolbox: { name: '工具箱', density: 700, mat: 'metal', parts: [
    ['box', 0, 0.15, 0, 0.6, 0.3, 0.28, '#9a2a22', 0.5, 0.5],
    ['box', 0, 0.33, 0, 0.3, 0.05, 0.05, '#2a2a2a', 0.5, 0.6],
  ] },
  sawhorse: { name: '路障', density: 250, mat: 'wood', parts: [
    ['box', 0, 0.85, 0, 1.6, 0.18, 0.06, '#d8d0b8', 0.8, 0],
    ['box', -0.6, 0.42, 0, 0.08, 0.84, 0.45, '#8a7a5a', 0.9, 0],
    ['box', 0.6, 0.42, 0, 0.08, 0.84, 0.45, '#8a7a5a', 0.9, 0],
  ] },
  gnome: { name: '花园小矮人', density: 900, mat: 'plastic', parts: [
    ['cyl', 0, 0.2, 0, 0.3, 0.4, 0.3, '#3a5a8a', 0.6, 0],
    ['cyl', 0, 0.48, 0, 0.18, 0.18, 0.18, '#e0b898', 0.6, 0],
    ['cyl', 0, 0.66, 0, 0.12, 0.22, 0.12, '#b02a20', 0.6, 0],
  ] },
};

const geoBox = new THREE.BoxGeometry(1, 1, 1);
const geoCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);

export function createLooseObjects(scene, { surfaceY }) {
  const objs = [];
  const byKind = new Map();       // kind -> { list: [], meshes: [{ mesh, local }] }
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
  let built = false;

  function prep(kind) {
    const K = KINDS[kind];
    if (K.box) return K;
    // 包围盒 → 刚体中心 + 碰撞盒半尺寸；各部件换成相对刚体中心的局部矩阵
    const bb = new THREE.Box3();
    for (const [, x, y, z, sx, sy, sz] of K.parts) bb.union(new THREE.Box3(new THREE.Vector3(x - sx / 2, y - sy / 2, z - sz / 2), new THREE.Vector3(x + sx / 2, y + sy / 2, z + sz / 2)));
    const c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    K.box = { c, h };
    K.local = K.parts.map(([, x, y, z, sx, sy, sz]) => new THREE.Matrix4().compose(new THREE.Vector3(x - c.x, y - c.y, z - c.z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)));
    K.radius = Math.hypot(h.x, h.z);
    return K;
  }

  function add(kind, x, z, rot = 0) {
    if (!KINDS[kind] || built) return null;
    const K = prep(kind);
    const y0 = surfaceY(x, z);
    const o = { kind, K, name: K.name, i: 0, state: 'rest', t: 0, restT: 0,
      pos: new THREE.Vector3(x, y0 + K.box.c.y, z), quat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot),
      vel: new THREE.Vector3(), prevVel: new THREE.Vector3(), body: null, col: null, radius: K.radius, half: K.box.h };
    if (!byKind.has(kind)) byKind.set(kind, { list: [], meshes: [] });
    const g = byKind.get(kind);
    o.i = g.list.length;
    g.list.push(o);
    objs.push(o);
    return o;
  }

  // 全部 add 完之后建 InstancedMesh
  function build() {
    if (built) return;
    built = true;
    for (const [kind, g] of byKind) {
      const K = KINDS[kind];
      K.parts.forEach((p, pi) => {
        const [shape, , , , , , , color, rough, metal] = p;
        const mesh = new THREE.InstancedMesh(shape === 'cyl' ? geoCyl : geoBox,
          new THREE.MeshStandardMaterial({ color: C(color), roughness: rough, metalness: metal }), g.list.length);
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.name = 'loose_' + kind + '_' + pi;
        scene.add(mesh);
        g.meshes.push({ mesh, local: K.local[pi] });
      });
      for (const o of g.list) writeInstance(o);
    }
  }

  const _mi = new THREE.Matrix4();
  function writeInstance(o) {
    const g = byKind.get(o.kind);
    _m.compose(o.pos, o.quat, _s);
    for (const { mesh, local } of g.meshes) {
      mesh.setMatrixAt(o.i, _mi.multiplyMatrices(_m, local));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // 物理世界好了才建刚体（Rapier 初始化比场景晚）
  function ensureBodies() {
    const world = worldRef();
    if (!world || objs.length === 0 || objs[objs.length - 1].body) return !!world;
    for (const o of objs) {
      if (o.body) continue;
      o.body = world.createRigidBody(applyBodyDefaults(RAPIER.RigidBodyDesc.fixed().setTranslation(o.pos.x, o.pos.y, o.pos.z)
        .setRotation({ x: o.quat.x, y: o.quat.y, z: o.quat.z, w: o.quat.w }), 'prop'));
      const h = o.half;
      o.col = world.createCollider(RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setDensity(o.K.density)
        .setFriction(0.65).setRestitution(o.K.mat === 'metal' ? 0.28 : 0.18), o.body);
      let m = 50;
      try { m = o.col.mass(); } catch (e) {}
      tagCollider(o.col, { kind: 'prop', obj: o, ownerName: o.name }, BODY_DEFAULTS.prop.thresholdPerKg * m);
    }
    return true;
  }

  function wake(o) {
    if (!ensureBodies() || !o.body) return false;
    o.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    o.col.setCollisionGroups(GROUP_DEBRIS);
    o.body.wakeUp();
    return true;
  }
  function freeze(o) {
    o.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
    o.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
    o.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
    o.col.setCollisionGroups(GROUP_DEFAULT);
    o.state = 'rest';
  }

  // 视线前方最近的物件（和 tkPick 一样的打分）
  function pick(px, pz, fx, fz, range, cone) {
    let best = null, bestScore = Infinity, bestD = 0;
    for (const o of objs) {
      if (o.state === 'held') continue;
      const dx = o.pos.x - px, dz = o.pos.z - pz;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 0.2) continue;
      const dot = (dx * fx + dz * fz) / d;
      if (dot < cone) continue;
      const score = d * (1 + (1 - dot) * 4);
      if (score < bestScore) { bestScore = score; best = o; bestD = d; }
    }
    return best ? { o: best, score: bestScore, d: bestD } : null;
  }

  function lift(o) {
    if (!wake(o)) return false;
    o.state = 'held'; o.t = 0; o.restT = 0;
    o.spinSeed = Math.random() * 6.28;
    return true;
  }
  // 托举：PD 拉向目标点，慢慢转
  function hold(o, target, dt) {
    const t = o.body.translation();
    const k = Math.min(1, o.t / 0.5);
    const vx = (target.x - t.x) * 7, vy = (target.y - t.y) * 7, vz = (target.z - t.z) * 7;
    const cur = o.body.linvel();
    const a = 1 - Math.exp(-dt * 10);
    const L = Math.hypot(vx, vy, vz), cap = 16;
    const s = L > cap ? cap / L : 1;
    o.body.setLinvel({ x: cur.x + (vx * s - cur.x) * a, y: cur.y + (vy * s + 0.16 - cur.y) * a, z: cur.z + (vz * s - cur.z) * a }, true);
    const w = o.body.angvel();
    const tw = 0.5 * k;
    o.body.setAngvel({ x: w.x + (Math.sin(o.t * 0.9 + o.spinSeed) * tw - w.x) * a, y: w.y + (0.6 * k - w.y) * a, z: w.z + (Math.cos(o.t * 0.7 + o.spinSeed) * tw - w.z) * a }, true);
    o.t += dt;
  }
  function release(o, vel, spin) {
    if (vel) o.body.setLinvel(vel, true);
    if (spin) o.body.setAngvel(spin, true);
    o.state = 'flying'; o.t = 0; o.restT = 0; o.peak = 0;
    o.relPos = o.pos.clone();
    o.hitList = new Set();
  }

  // 每帧（物理步进之后）：刚体 → 画面；撞击回调；落定
  function update(dt, hooks = {}) {
    if (!built) build();
    if (!worldRef()) return;
    ensureBodies();
    for (const o of objs) {
      if (o.state === 'rest' || !o.body) continue;
      const t = o.body.translation(), r = o.body.rotation(), v = o.body.linvel(), w = o.body.angvel();
      o.prevPos = (o.prevPos || new THREE.Vector3()).copy(o.pos);
      o.pos.set(t.x, t.y, t.z); o.quat.set(r.x, r.y, r.z, r.w);
      o.prevVel.copy(o.vel); o.vel.set(v.x, v.y, v.z);
      writeInstance(o);
      if (o.state === 'flying') {
        o.t += dt;
        const dv = o.vel.distanceTo(o.prevVel);
        if (o.t > 0.05 && dv > 4) { o.peak = Math.max(o.peak, dv); hooks.impact?.(o, dv, o.prevVel.clone()); }
        const sp = o.vel.length();
        if (sp > 5) hooks.sweep?.(o, sp);
        const still = sp < 0.25 && Math.hypot(w.x, w.y, w.z) < 0.4;
        o.restT = still ? o.restT + dt : 0;
        if (o.restT > 1.2 || o.t > 14) { freeze(o); hooks.settle?.(o); }
        if (t.y < surfaceY(t.x, t.z) - 6) {        // 掉出世界：放回地面
          o.body.setTranslation({ x: t.x, y: surfaceY(t.x, t.z) + o.half.y + 0.05, z: t.z }, true);
          o.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        }
      }
    }
  }

  function list() { return objs; }
  function moving() { for (const o of objs) if (o.state !== 'rest') return true; return false; }
  function stats() {
    const k = {};
    for (const o of objs) k[o.kind] = (k[o.kind] || 0) + 1;
    return { count: objs.length, kinds: k, moving: objs.filter(o => o.state !== 'rest').length, drawCalls: [...byKind.values()].reduce((a, g) => a + g.meshes.length, 0) };
  }
  return { add, build, pick, lift, hold, release, update, list, moving, stats, kinds: KINDS };
}
