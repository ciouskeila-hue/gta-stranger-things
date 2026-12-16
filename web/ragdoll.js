// ragdoll.js — 布娃娃（Rapier 刚体 + 关节），给念力举起 / 抛飞的路人用。
//
// 做法：
//   · 按角色当前姿态，在每段骨（胯 / 腰 / 胸 / 头 / 上臂 / 前臂 / 大腿 / 小腿）上
//     建一个胶囊刚体，密度按人体（≈1000 kg/m³），整个人约 60–80 kg；
//   · 所有刚体初始朝向都取角色根节点朝向（R0），于是关节的“零位”就是被举起
//     那一刻的姿态，关节限位可以直接按角色自己的轴写（X=左右轴、Y=上、Z=前）：
//       膝 / 肘是铰链（只能往一个方向弯），髋 / 肩 / 腰 / 颈是球关节加三轴限位；
//   · 关节上挂角度马达当“肌肉张力”：活人被举着会蹬腿挣扎，摔晕 / 死了就松掉；
//   · 每帧把刚体姿态写回骨骼（骨骼世界矩阵 = 刚体矩阵 × 建立时的偏移），
//     只改旋转（胯部连位置），骨长不变，皮肤不会被拉长。
//   · 碰撞组：布娃娃只和静态世界（地形 / 建筑 / 树）碰，不和玩家胶囊、
//     也不和自己的其他肢体碰（相邻肢体的穿插由关节限位挡住）。
import * as THREE from './vendor/three.module.min.js';
import { RAPIER, worldRef, GROUP_RAGDOLL, applyBodyDefaults, tagCollider, untagCollider, BODY_DEFAULTS, trackGroup, untrackGroup } from './physics.js';

// v3: segment masses from anthropometric fractions (Winter, hand merged into forearm, foot into shin)
// instead of 985 kg/m³ × capsule volume — the slim capsules gave a 26 kg adult.
const MASS_FRAC = { head: 0.081, chest: 0.216, abdomen: 0.139, pelvis: 0.142, armL: 0.028, armR: 0.028,
  foreL: 0.022, foreR: 0.022, thighL: 0.100, thighR: 0.100, shinL: 0.061, shinR: 0.061 };   // Σ = 1.000
const MASS_REF = 70, MASS_MIN = 45, MASS_MAX = 95;   // kg: total = clamp(70·s³, 45, 95), s = height / 1.75 m
const PELVIS_R_MIN = 0.115;                           // m: lying pelvis bone stays ≥ ~0.11 m above ground
const capVol = (half, r) => Math.PI * r * r * 2 * half + 4 / 3 * Math.PI * r * r * r;
const ballVol = r => 4 / 3 * Math.PI * r * r * r;
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const _sc = new THREE.Vector3(), _sv = new THREE.Vector3(), _sq = new THREE.Quaternion(), _su = new THREE.Vector3();
const GROUP_OF = { abdomen: 'trunk', chest: 'trunk', head: 'neck', armL: 'shoulder', armR: 'shoulder',
  foreL: 'elbow', foreR: 'elbow', thighL: 'hip', thighR: 'hip', shinL: 'knee', shinR: 'knee' };

const wp = (o, out = new THREE.Vector3()) => o.getWorldPosition(out);
const firstBoneChild = b => b && b.children.find(c => c.isBone);

// 关节限位（弧度，按角色轴；正 AngX = 下垂的肢体往后摆 / 朝上的躯干往前弯）
const LIM = {
  spine:    [[-0.30, 0.65], [-0.40, 0.40], [-0.32, 0.32]],
  chest:    [[-0.25, 0.55], [-0.35, 0.35], [-0.28, 0.28]],
  neck:     [[-0.55, 0.85], [-0.90, 0.90], [-0.45, 0.45]],
  shoulder: [[-2.40, 0.95], [-0.75, 0.75], [-1.45, 1.45]],
  hip:      [[-1.75, 0.45], [-0.45, 0.45], [-0.65, 0.65]],
  knee:     [-0.03, 2.35],     // 铰链，绕 +X，正方向小腿往后弯
  elbow:    [-2.35, 0.03],     // 铰链，绕 +X，负方向前臂往前弯
};

export function createRagdoll(root, bones, opts = {}) {
  const world = worldRef();
  if (!world) return null;
  const need = ['hips', 'spine', 'chest', 'head', 'armL', 'armR', 'forearmL', 'forearmR', 'thighL', 'thighR', 'shinL', 'shinR'];
  if (need.some(k => !bones[k])) return null;
  root.updateMatrixWorld(true);

  const R0 = root.getWorldQuaternion(new THREE.Quaternion());
  const R0i = R0.clone().invert();
  const P = k => wp(bones[k]);
  const footL = bones.footL || firstBoneChild(bones.shinL);
  const footR = bones.footR || firstBoneChild(bones.shinR);
  const handL = firstBoneChild(bones.forearmL);
  const handR = firstBoneChild(bones.forearmR);
  // 身高比例（扫描的人 1.5–1.9 m 不等）
  const headP = P('head');
  const footY = Math.min(footL ? wp(footL).y : root.position.y, footR ? wp(footR).y : root.position.y);
  const s = THREE.MathUtils.clamp((headP.y - footY + 0.12) / 1.75, 0.6, 1.3);
  const neckP = bones.neck ? P('neck') : P('chest').lerp(headP, 0.7);

  const parts = {};
  const bodies = [];
  const colliders = [];
  const ccd = opts.ccd !== false;
  const TH = BODY_DEFAULTS.ragdoll.threshold;
  const MTOT = THREE.MathUtils.clamp(opts.mass ?? MASS_REF * s * s * s, MASS_MIN, MASS_MAX);
  const gkey = { rd: null };                        // physics momentum group: the whole ragdoll
  // 建一段：bone 是这段的根骨（关节点就在它的世界位置），a→b 是胶囊两端（世界坐标）
  function part(name, bone, a, b, r, extra) {
    const origin = wp(bone);
    const desc = applyBodyDefaults(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(origin.x, origin.y, origin.z)
      .setRotation({ x: R0.x, y: R0.y, z: R0.z, w: R0.w }), 'ragdoll');
    if (!ccd) desc.setCcdEnabled(false);
    const body = world.createRigidBody(desc);
    const la = a.clone().sub(origin).applyQuaternion(R0i);
    const lb = b.clone().sub(origin).applyQuaternion(R0i);
    const dir = lb.clone().sub(la);
    const len = dir.length();
    const mid = la.clone().add(lb).multiplyScalar(0.5);
    // shapes first, then one density per part so the part weighs MTOT · MASS_FRAC[name]
    let cd, vol;
    if (len < r * 0.5) { cd = RAPIER.ColliderDesc.ball(r); vol = ballVol(r); }
    else {
      const half = Math.max(0.01, len / 2 - r * 0.35);
      const qc = new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize());
      cd = RAPIER.ColliderDesc.capsule(half, r).setRotation({ x: qc.x, y: qc.y, z: qc.z, w: qc.w });
      vol = capVol(half, r);
    }
    if (extra) for (const e of extra) vol += ballVol(e.r);
    const density = MTOT * (MASS_FRAC[name] || 0.05) / Math.max(1e-5, vol);
    cd.setTranslation(mid.x, mid.y, mid.z)
      .setDensity(density).setFriction(0.85).setRestitution(0.08)
      .setCollisionGroups(GROUP_RAGDOLL);
    const tag = { kind: 'ragdoll', part: name, rd: null, group: gkey };
    const col = world.createCollider(cd, body);
    tagCollider(col, tag, TH);
    colliders.push({ col, tag });
    if (extra) for (const e of extra) {
      const le = e.p.clone().sub(origin).applyQuaternion(R0i);
      const ec = world.createCollider(RAPIER.ColliderDesc.ball(e.r).setTranslation(le.x, le.y, le.z)
        .setDensity(density).setFriction(0.9).setRestitution(0.05).setCollisionGroups(GROUP_RAGDOLL), body);
      const et = { kind: 'ragdoll', part: name, rd: null, group: gkey };
      tagCollider(ec, et, TH);
      colliders.push({ col: ec, tag: et });
    }
    // 骨骼相对刚体的偏移（含骨骼自身的旋转和缩放），每帧用它把刚体姿态换回骨骼
    _m.compose(origin, R0, _s.set(1, 1, 1));
    const offset = _m.clone().invert().multiply(bone.matrixWorld);
    const pr = { name, bone, body, offset, origin: origin.clone(), vPrev: new THREE.Vector3(), mass: 0 };
    parts[name] = pr;
    bodies.push(pr);
    return pr;
  }

  const hipL = P('thighL'), hipR = P('thighR');
  const hipsP = P('hips');
  const spineP = P('spine'), chestP = P('chest');
  const up = headP.clone().sub(hipsP).normalize();
  part('pelvis', bones.hips, hipL.clone().addScaledVector(up, 0.04 * s), hipR.clone().addScaledVector(up, 0.04 * s), Math.max(PELVIS_R_MIN, 0.125 * s));
  part('abdomen', bones.spine, spineP, chestP, 0.12 * s);
  part('chest', bones.chest, chestP.clone().addScaledVector(up, 0.03 * s), neckP.clone().addScaledVector(up, -0.06 * s), 0.15 * s);
  const headTop = headP.clone().addScaledVector(headP.clone().sub(neckP).normalize(), 0.1 * s);
  part('head', bones.head, headTop, headTop, 0.105 * s);
  for (const S of ['L', 'R']) {
    const arm = P('arm' + S), fore = P('forearm' + S);
    const hand = (S === 'L' ? handL : handR) ? wp(S === 'L' ? handL : handR) : fore.clone().add(fore.clone().sub(arm).multiplyScalar(0.9));
    const handTip = hand.clone().add(hand.clone().sub(fore).normalize().multiplyScalar(0.07 * s));
    part('arm' + S, bones['arm' + S], arm, fore, 0.05 * s);
    part('fore' + S, bones['forearm' + S], fore, handTip, 0.043 * s);
    const thigh = P('thigh' + S), shin = P('shin' + S);
    const foot = (S === 'L' ? footL : footR) ? wp(S === 'L' ? footL : footR) : shin.clone().add(shin.clone().sub(thigh));
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(R0);
    part('thigh' + S, bones['thigh' + S], thigh, shin, 0.075 * s);
    part('shin' + S, bones['shin' + S], shin, foot, 0.052 * s,
      [{ p: foot.clone().addScaledVector(fwd, 0.09 * s).setY(foot.y - 0.03 * s), r: 0.045 * s }]);
  }
  // 站立时胸 / 头在胯上方多高：托举时按这个把人竖着吊住
  const dChest = THREE.MathUtils.clamp(parts.chest.origin.y - parts.pelvis.origin.y, 0.2, 0.6);
  const dHead = THREE.MathUtils.clamp(parts.head.origin.y - parts.pelvis.origin.y, 0.4, 0.9);
  let total = 0;
  for (const pr of bodies) { pr.mass = pr.body.mass(); total += pr.mass; }
  trackGroup(gkey, bodies.map(pr => pr.body), 'ragdoll');

  // ---- 关节
  const joints = [];
  function joint(parentName, childName, kind, lim) {
    const A = parts[parentName], B = parts[childName];
    const pivot = B.origin;
    const a1 = pivot.clone().sub(A.origin).applyQuaternion(R0i);
    let data;
    if (kind === 'hinge') data = RAPIER.JointData.revolute({ x: a1.x, y: a1.y, z: a1.z }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    else data = RAPIER.JointData.spherical({ x: a1.x, y: a1.y, z: a1.z }, { x: 0, y: 0, z: 0 });
    const j = world.createImpulseJoint(data, A.body, B.body, true);
    j.setContactsEnabled(false);
    const axes = [];
    if (kind === 'hinge') {
      j.setLimits(lim[0], lim[1]);
      axes.push(RAPIER.JointAxis.AngX);
    } else {
      const AX = [RAPIER.JointAxis.AngX, RAPIER.JointAxis.AngY, RAPIER.JointAxis.AngZ];
      lim.forEach(([lo, hi], i) => j.rawSet.jointSetLimits(j.handle, AX[i], lo, hi));
      axes.push(...AX);
    }
    const rec = { j, kind, axes, child: childName, mass: B.mass, group: GROUP_OF[childName] };
    joints.push(rec);
    return rec;
  }
  joint('pelvis', 'abdomen', 'ball', LIM.spine);
  joint('abdomen', 'chest', 'ball', LIM.chest);
  joint('chest', 'head', 'ball', LIM.neck);
  for (const S of ['L', 'R']) {
    // 左右镜像：外展方向（AngZ）和扭转（AngY）的符号相反，限位是对称的所以不用翻
    joint('chest', 'arm' + S, 'ball', LIM.shoulder);
    joint('arm' + S, 'fore' + S, 'hinge', LIM.elbow);
    joint('pelvis', 'thigh' + S, 'ball', LIM.hip);
    joint('thigh' + S, 'shin' + S, 'hinge', LIM.knee);
  }

  // 肌肉：每个关节的每个角轴一个位置马达（目标 0 = 被举起时的姿态）
  // tone=1：清醒、肢体有张力；tone≈0：昏迷 / 死亡，全身瘫软
  function setMotor(rec, axis, target, stiff, damp) {
    if (rec.kind === 'hinge') rec.j.configureMotorPosition(target, stiff, damp);
    else rec.j.rawSet.jointConfigureMotorPosition(rec.j.handle, axis, target, stiff, damp);
  }
  let tone = 0;
  function setTone(t, targets) {
    tone = t;
    for (const rec of joints) {
      // Rapier 默认是“加速度型”马达（与质量无关）：k 决定肢体回位的快慢，
      // c 是关节里的阻尼（t=0 时只剩一点点关节摩擦，全身软掉）
      const k = 70 * t, c = 0.7 + 7 * t;
      rec.axes.forEach((ax, i) => setMotor(rec, ax, targets?.[rec.child]?.[i] ?? 0, k, c));
    }
  }
  setTone(opts.tone ?? 0.4);
  function setJointTones(tones, targets) {
    let sum = 0;
    for (const rec of joints) {
      const kc = tones[rec.group] || tones.trunk;
      sum += kc[0];
      rec.axes.forEach((ax, i) => setMotor(rec, ax, targets?.[rec.child]?.[i] ?? 0, kc[0], kc[1]));
    }
    tone = Math.min(1, sum / (joints.length * 70));
  }

  // ---- 刚体 → 骨骼
  const order = ['pelvis', 'abdomen', 'chest', 'head', 'armL', 'foreL', 'armR', 'foreR', 'thighL', 'shinL', 'thighR', 'shinR'];
  function sync() {
    root.updateMatrixWorld(true);
    for (const n of order) {
      const pr = parts[n];
      const t = pr.body.translation(), r = pr.body.rotation();
      _m.compose(_p.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(1, 1, 1)).multiply(pr.offset);
      const parent = pr.bone.parent;
      _m2.copy(parent.matrixWorld).invert().multiply(_m);
      _m2.decompose(_p, _q, _s);
      pr.bone.quaternion.copy(_q);
      if (n === 'pelvis') pr.bone.position.copy(_p);
      pr.bone.updateMatrixWorld(true);
    }
  }

  const rd = {
    parts, bodies, joints, total, scale: s,
    get tone() { return tone; },
    owner: opts.owner || null,
    setTone,
    setJointTones,
    sync,
    center(out = new THREE.Vector3()) {
      const a = parts.pelvis.body.translation(), b = parts.chest.body.translation();
      return out.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    },
    pos(name, out = new THREE.Vector3()) { const t = parts[name].body.translation(); return out.set(t.x, t.y, t.z); },
    vel(name, out = new THREE.Vector3()) { const v = parts[name].body.linvel(); return out.set(v.x, v.y, v.z); },
    // 整体速度（质量加权）
    linvel(out = new THREE.Vector3()) {
      out.set(0, 0, 0);
      for (const pr of bodies) { const v = pr.body.linvel(); out.x += v.x * pr.mass; out.y += v.y * pr.mass; out.z += v.z * pr.mass; }
      return out.multiplyScalar(1 / total);
    },
    setVelocity(v, spin) {
      const c = rd.center(_v2);
      for (const pr of bodies) {
        let vx = v.x, vy = v.y, vz = v.z;
        if (spin) {
          // 刚体整体转动：v = v0 + ω × r
          const t = pr.body.translation();
          const rx = t.x - c.x, ry = t.y - c.y, rz = t.z - c.z;
          vx += spin.y * rz - spin.z * ry; vy += spin.z * rx - spin.x * rz; vz += spin.x * ry - spin.y * rx;
          pr.body.setAngvel({ x: spin.x, y: spin.y, z: spin.z }, true);
        }
        pr.body.setLinvel({ x: vx, y: vy, z: vz }, true);
        pr.vPrev.set(vx, vy, vz);
      }
    },
    // 撞到东西后整体减速（动量分给了被撞的人）
    scaleVelocity(k) {
      for (const pr of bodies) {
        const v = pr.body.linvel();
        pr.body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
        pr.vPrev.set(v.x * k, v.y * k, v.z * k);
      }
    },
    // 念力托举：胯和胸按 PD 拉向目标点，再补上全身重力，四肢自然下垂
    hold(target, upDir, dt, strength = 1) {
      const pairs = [['pelvis', target, 1], ['chest', _v.copy(target).addScaledVector(upDir, dChest), 1.25],
        ['head', _v3.copy(target).addScaledVector(upDir, dHead), 0.8]];
      const mHeld = parts.pelvis.mass + parts.chest.mass;
      for (const [n, tgt, gain] of pairs) {
        const b = parts[n].body, m = parts[n].mass;
        const t = b.translation(), v = b.linvel();
        const ex = tgt.x - t.x, ey = tgt.y - t.y, ez = tgt.z - t.z;
        // 期望速度：离得远就快点拉过来（上限 9 m/s），近了慢慢稳住；胸和头也拉向
        // 各自的目标点，人是竖着吊在半空，而不是横着漂
        const k = 5.5 * strength * gain;
        let dvx = ex * k, dvy = ey * k, dvz = ez * k;
        const dl = Math.hypot(dvx, dvy, dvz);
        if (dl > 9) { dvx *= 9 / dl; dvy *= 9 / dl; dvz *= 9 / dl; }
        const a = Math.min(1, 7 * dt);
        const g = n === 'head' ? 0 : total * 9.81 * dt * (m / mHeld) * strength;
        b.applyImpulse({ x: m * (dvx - v.x) * a, y: m * (dvy - v.y) * a + g, z: m * (dvz - v.z) * a }, true);
      }
    },
    // 念力托举（每个物理子步调用一次，h = 子步时长）：质心（骨盆+胸）按弹簧-阻尼拉向目标，
    //   a = k·(x_t − x) − c·(v − v_t) + a_t，|a| ≤ aMax，再加 gComp·g 抵消全身重力；
    //   力只作用在骨盆和胸上（按两者质量分配），四肢不补重力 → 自然下垂、带惯性滞后。
    //   朝向：骨盆+胸的偏航角按 kFace/cFace 慢慢转向 faceYaw；直立：按 kUp/cUp 轻扶，允许摆荡。
    tkSpring(p, h) {
      const c = rd.center(_sc), v = rd.linvel(_sv);
      let ax = p.k * (p.target.x - c.x) - p.c * (v.x - p.vt.x) + p.at.x;
      let ay = p.k * (p.target.y - c.y) - p.c * (v.y - p.vt.y) + p.at.y;
      let az = p.k * (p.target.z - c.z) - p.c * (v.z - p.vt.z) + p.at.z;
      const L = Math.hypot(ax, ay, az);
      if (L > p.aMax) { const s = p.aMax / L; ax *= s; ay *= s; az *= s; }
      ay += 9.81 * p.gComp;
      const mHeld = parts.pelvis.mass + parts.chest.mass;
      const J = total * h / mHeld;
      for (const n of ['pelvis', 'chest']) {
        const pr = parts[n], m = pr.mass;
        pr.body.applyImpulse({ x: m * ax * J, y: m * ay * J, z: m * az * J }, true);
      }
      // 偏航（面向十一）+ 直立：直接改角速度（与质量无关，稳定）
      const yaw = rd.heading();
      const err = Math.atan2(Math.sin(p.faceYaw - yaw), Math.cos(p.faceYaw - yaw));
      for (const n of ['pelvis', 'chest']) {
        const b = parts[n].body, w = b.angvel(), r = b.rotation();
        _su.set(0, 1, 0).applyQuaternion(_sq.set(r.x, r.y, r.z, r.w));
        const dwy = (p.kFace * err - p.cFace * w.y) * h;
        const dwx = (p.kUp * -_su.z - p.cUp * w.x) * h;
        const dwz = (p.kUp * _su.x - p.cUp * w.z) * h;
        b.setAngvel({ x: w.x + dwx, y: w.y + dwy, z: w.z + dwz }, true);
      }
    },
    // 骨盆朝向（角色 +Z 为前）
    heading() {
      const r = parts.pelvis.body.rotation();
      _su.set(0, 0, 1).applyQuaternion(_sq.set(r.x, r.y, r.z, r.w));
      return Math.atan2(_su.x, _su.z);
    },
    // 给某段肢体一个速度增量 dv（m/s），冲量 = 质量 × dv
    kick(name, dvx, dvy, dvz) {
      const pr = parts[name];
      if (!pr) return;
      pr.body.applyImpulse({ x: pr.mass * dvx, y: pr.mass * dvy, z: pr.mass * dvz }, true);
    },
    addSpin(name, wx, wy, wz) {
      const pr = parts[name];
      if (!pr) return;
      const w = pr.body.angvel();
      pr.body.setAngvel({ x: w.x + wx, y: w.y + wy, z: w.z + wz }, true);
    },
    // 一段肢体相对竖直向下的夹角（度）：a 是近端刚体、b 是远端刚体（取两者关节点连线）
    limbAngle(a, b) {
      const pa = parts[a].body.translation(), pb = parts[b].body.translation();
      const dx = pb.x - pa.x, dy = pb.y - pa.y, dz = pb.z - pa.z;
      const L = Math.hypot(dx, dy, dz) || 1;
      return Math.acos(Math.max(-1, Math.min(1, -dy / L))) * 180 / Math.PI;
    },
    lowestY() {
      let m = Infinity;
      for (const pr of bodies) { const t = pr.body.translation(); if (t.y < m) m = t.y; }
      return m;
    },
    // 本帧最大的速度突变（撞地 / 撞墙），用于伤害和特效。只看躯干、头和大腿：
    // 前臂 / 小腿很轻，关节一拽速度就跳，会把一次普通落地算成重击
    impacts() {
      let best = null;
      for (const pr of bodies) {
        const v = pr.body.linvel();
        _v.set(v.x, v.y, v.z);
        const dv = _v.distanceTo(pr.vPrev);
        const sp = pr.vPrev.length();
        const core = !/^(fore|arm|shin)/.test(pr.name);
        if (core && (!best || dv > best.dv)) best = { dv, speed: sp, part: pr.name, pos: rd.pos(pr.name), dir: pr.vPrev.clone() };
        pr.vPrev.copy(_v);
      }
      return best;
    },
    // 全身都几乎不动了（或者 Rapier 已经让它休眠）
    resting(th = 0.3) {
      return bodies.every(pr => {
        if (pr.body.isSleeping()) return true;
        const v = pr.body.linvel();
        return Math.hypot(v.x, v.y, v.z) < th;
      });
    },
    destroy() {
      const w = worldRef();
      if (!w) return;
      untrackGroup(gkey);
      for (const c of colliders) untagCollider(c.col);
      colliders.length = 0;
      for (const rec of joints) { try { w.removeImpulseJoint(rec.j, true); } catch (e) {} }
      for (const pr of bodies) { try { w.removeRigidBody(pr.body); } catch (e) {} }
      bodies.length = 0; joints.length = 0;
    },
  };
  for (const c of colliders) c.tag.rd = rd;
  gkey.rd = rd;
  rd.gkey = gkey;
  return rd;
}
