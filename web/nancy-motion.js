// nancy-motion.js — 南希（南溪）的基础动作：把 web/motions 里 UE5 Manny 骨架的
// 待机 / 走 / 跑 重定向到南希的 Mixamo 骨架（Uthana 绑骨，52 根），用
// AnimationMixer 按移动速度混合播放，替代原来的程序化摆臂摆腿（poseRig）。
//
// 重定向做法（世界空间增量 + 骨骼朝向校正）：
//   源骨每帧的世界旋转相对其静止姿态的增量 D = As · Rs⁻¹，换到目标角色坐标系
//   (F) 后作用到目标静止姿态上。两套骨架静止姿态不同（Manny 是 A-pose，南希是
//   T-pose），所以每根骨再乘一个校正 C⁻¹（把源骨静止方向转到目标骨静止方向），
//   保证肢体指向和源动作一致：  At = F·D·F⁻¹ · C⁻¹ · Rt
//   胯部位移按腿长比例缩放，水平前进量去掉（原地循环，前进由游戏物理负责）。
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';

const FPS = 24;
// loop = [起始帧, 结束帧]：在 6 秒素材里搜出的姿态误差最小的一整个步态周期
// idle 用 v1（双手自然下垂；v2 是抱臂、v3 抬手），取 5.6 秒长循环，避免短循环的抽动感
export const NANCY_MOTIONS = {
  idle: { url: 'motions/idle_v1/motion-only.glb', loop: [7, 141], locomotion: false },
  walk: { url: 'motions/walk_v1/motion-only.glb', loop: [55, 86], locomotion: true },
  run:  { url: 'motions/run_v3/motion-only.glb',  loop: [41, 68], locomotion: true },
};

// 目标骨（GLTFLoader 去掉冒号后的 Mixamo 名）← 源骨（UE5 Manny）
const MAP = {
  mixamorigHips: 'pelvis', mixamorigSpine: 'spine_02', mixamorigSpine1: 'spine_03',
  mixamorigSpine2: 'spine_05', mixamorigNeck: 'neck_01', mixamorigHead: 'head',
};
// 每根骨的“指向子骨”，用来算静止姿态方向校正；INHERIT 的末端骨沿用父骨校正
const AIM = {
  mixamorigHips: 'mixamorigSpine', mixamorigSpine: 'mixamorigSpine1',
  mixamorigSpine1: 'mixamorigSpine2', mixamorigSpine2: 'mixamorigNeck', mixamorigNeck: 'mixamorigHead',
};
const INHERIT = {};
for (const [S, s] of [['Left', 'l'], ['Right', 'r']]) {
  const m = n => `mixamorig${S}${n}`;
  Object.assign(MAP, {
    [m('Shoulder')]: `clavicle_${s}`, [m('Arm')]: `upperarm_${s}`, [m('ForeArm')]: `lowerarm_${s}`, [m('Hand')]: `hand_${s}`,
    [m('UpLeg')]: `thigh_${s}`, [m('Leg')]: `calf_${s}`, [m('Foot')]: `foot_${s}`, [m('ToeBase')]: `ball_${s}`,
  });
  Object.assign(AIM, {
    [m('Shoulder')]: m('Arm'), [m('Arm')]: m('ForeArm'), [m('ForeArm')]: m('Hand'), [m('Hand')]: m('HandMiddle1'),
    [m('UpLeg')]: m('Leg'), [m('Leg')]: m('Foot'), [m('Foot')]: m('ToeBase'),
  });
  INHERIT[m('ToeBase')] = m('Foot');
  for (const [F, f] of [['Thumb', 'thumb'], ['Index', 'index'], ['Middle', 'middle'], ['Ring', 'ring'], ['Pinky', 'pinky']]) {
    for (let i = 1; i <= 3; i++) MAP[m(`Hand${F}${i}`)] = `${f}_0${i}_${s}`;
    AIM[m(`Hand${F}1`)] = m(`Hand${F}2`);
    AIM[m(`Hand${F}2`)] = m(`Hand${F}3`);
    INHERIT[m(`Hand${F}3`)] = m(`Hand${F}2`);
  }
}

let SRC = null;                       // key -> gltf of the motion file
let loading = null;
export function loadNancyMotions() {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loading = Promise.all(Object.entries(NANCY_MOTIONS).map(([k, def]) =>
    loader.loadAsync(def.url).then(g => [k, g])))
    .then(list => { SRC = Object.fromEntries(list); return true; });
  return loading;
}
export function nancyMotionsReady() { return !!SRC; }

// ---------------------------------------------------------------- helpers
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
function findByName(root, name) {
  let b = null;
  root.traverse(o => { if (!b && o.name === name) b = o; });
  return b;
}
// 角色坐标系：右（lat）/ 上 / 后，两套骨架用同一个公式，F 才可比
function charBasis(P) {
  const up = P.head.clone().sub(P.pelvis).normalize();
  const lat = P.thighR.clone().sub(P.thighL).add(P.armR.clone().sub(P.armL));
  lat.addScaledVector(up, -lat.dot(up)).normalize();
  const back = new THREE.Vector3().crossVectors(lat, up).normalize();
  const m = new THREE.Matrix4().makeBasis(lat, up, back);
  return { q: new THREE.Quaternion().setFromRotationMatrix(m), up, lat, fwd: back.clone().negate() };
}
const wq = o => o.getWorldQuaternion(new THREE.Quaternion());
const wp = o => o.getWorldPosition(new THREE.Vector3());
const horiz = (v, up) => v.clone().addScaledVector(up, -v.dot(up));

// ---------------------------------------------------------------- target rest
function targetRest(scene) {
  scene.updateMatrixWorld(true);
  const bones = {};
  for (const name of Object.keys(MAP)) {
    const b = findByName(scene, name);
    if (b) bones[name] = b;
  }
  if (!bones.mixamorigHips || !bones.mixamorigHead) return null;
  const rest = {};
  for (const [n, b] of Object.entries(bones)) rest[n] = { q: wq(b), p: wp(b) };
  const P = {
    pelvis: rest.mixamorigHips.p, head: rest.mixamorigHead.p,
    thighL: rest.mixamorigLeftUpLeg.p, thighR: rest.mixamorigRightUpLeg.p,
    armL: rest.mixamorigLeftArm.p, armR: rest.mixamorigRightArm.p,
  };
  const basis = charBasis(P);
  const toeY = Math.min(rest.mixamorigLeftToeBase.p.dot(basis.up), rest.mixamorigRightToeBase.p.dot(basis.up));
  const hipH = P.pelvis.dot(basis.up) - toeY;
  // hierarchy order (parents before children) for the local conversion
  const order = [];
  scene.traverse(o => { if (bones[o.name] === o) order.push(o.name); });
  const hipsParent = bones.mixamorigHips.parent;
  return {
    bones, rest, basis, hipH, order,
    parentOf: n => (bones[n].parent && bones[bones[n].parent.name] === bones[n].parent) ? bones[n].parent.name : null,
    hipsParentQ: hipsParent ? wq(hipsParent) : new THREE.Quaternion(),
    hipsParentInv: hipsParent ? hipsParent.matrixWorld.clone().invert() : new THREE.Matrix4(),
  };
}

// ---------------------------------------------------------------- source sampling
function sampleSource(gltf, def) {
  const scene = gltf.scene;
  const names = new Set([...Object.values(MAP), 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'pelvis', 'head']);
  const bones = {};
  for (const n of names) { const b = findByName(scene, n); if (b) bones[n] = b; }
  scene.updateMatrixWorld(true);
  const rest = {};
  for (const [n, b] of Object.entries(bones)) rest[n] = { q: wq(b), p: wp(b) };
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(gltf.animations[0]);
  action.play();
  const frames = [];
  for (let k = def.loop[0]; k <= def.loop[1]; k++) {
    mixer.setTime(k / FPS);
    scene.updateMatrixWorld(true);
    const f = { q: {}, p: {} };
    for (const [n, b] of Object.entries(bones)) { f.q[n] = wq(b); f.p[n] = wp(b); }
    frames.push(f);
  }
  action.stop();
  mixer.uncacheRoot(scene);
  const P = {
    pelvis: rest.pelvis.p, head: rest.head.p, thighL: rest.thigh_l.p, thighR: rest.thigh_r.p,
    armL: rest.upperarm_l.p, armR: rest.upperarm_r.p,
  };
  const basis = charBasis(P);
  const toeY = Math.min(rest.ball_l.p.dot(basis.up), rest.ball_r.p.dot(basis.up));
  return { rest, frames, basis, hipH: P.pelvis.dot(basis.up) - toeY };
}

// ---------------------------------------------------------------- retarget one clip
function retargetClip(key, def, src, T) {
  const S = sampleSource(SRC[key], def);
  const up = S.basis.up;
  const N = S.frames.length - 1;                     // last frame == first (loop seam)
  const pel0 = S.rest.pelvis.p;

  // 1) 朝向校正 Y：让动作朝角色静止姿态的正前方（有的素材是朝 -Z 跑的）
  let heading;
  if (def.locomotion) heading = horiz(S.frames[N].p.pelvis.clone().sub(S.frames[0].p.pelvis), up);
  else {
    heading = new THREE.Vector3();
    for (const f of S.frames) {
      const D = f.q.pelvis.clone().multiply(S.rest.pelvis.q.clone().invert());
      heading.add(horiz(S.basis.fwd.clone().applyQuaternion(D), up));
    }
  }
  heading.normalize();
  const fwd = horiz(S.basis.fwd, up).normalize();
  const ang = Math.atan2(_v.crossVectors(heading, fwd).dot(up), heading.dot(fwd));
  const Y = new THREE.Quaternion().setFromAxisAngle(up, ang);

  // 2) 角色坐标系对齐 F，和每根骨的静止方向校正 C
  const F = T.basis.q.clone().multiply(S.basis.q.clone().invert());
  const Finv = F.clone().invert();
  const Cinv = {};
  for (const n of T.order) {
    if (INHERIT[n]) continue;
    const aim = AIM[n];
    if (!aim || !T.rest[aim] || !S.rest[MAP[aim]]) { Cinv[n] = new THREE.Quaternion(); continue; }
    const dt = T.rest[aim].p.clone().sub(T.rest[n].p).normalize();
    const ds = S.rest[MAP[aim]].p.clone().sub(S.rest[MAP[n]].p).applyQuaternion(F).normalize();
    Cinv[n] = new THREE.Quaternion().setFromUnitVectors(ds, dt).invert();
  }
  for (const n of T.order) if (INHERIT[n]) Cinv[n] = (Cinv[INHERIT[n]] || new THREE.Quaternion()).clone();

  // 3) 逐帧：世界旋转 → 局部旋转；胯部位移按腿长比例缩放
  const ratio = T.hipH / S.hipH;
  const local = {};                                   // bone -> [quat per frame]
  for (const n of T.order) local[n] = [];
  const hipsPos = [];
  const footFwd = [];                                 // left-minus-right foot along forward
  for (const f of S.frames) {
    const At = {};
    for (const n of T.order) {
      const s = MAP[n];
      if (!f.q[s]) At[n] = T.rest[n].q.clone();
      else {
        const D = Y.clone().multiply(f.q[s]).multiply(S.rest[s].q.clone().invert());
        At[n] = F.clone().multiply(D).multiply(Finv).multiply(Cinv[n]).multiply(T.rest[n].q);
      }
      const p = T.parentOf(n);
      const parentQ = p ? At[p] : T.hipsParentQ;
      local[n].push(parentQ.clone().invert().multiply(At[n]));
    }
    const d = f.p.pelvis.clone().sub(pel0).applyQuaternion(Y).applyQuaternion(F).multiplyScalar(ratio);
    hipsPos.push(d);
    footFwd.push(f.p.foot_l.clone().sub(f.p.foot_r).applyQuaternion(Y).dot(fwd));
  }

  // 4) 原地化 + 首尾无缝：把首尾残差线性摊到整个周期
  const travel = hipsPos[N].clone().sub(hipsPos[0]);
  const tUp = T.basis.up;
  const travelH = horiz(travel, tUp);
  const speed = travelH.length() / (N / FPS);
  for (let k = 0; k <= N; k++) hipsPos[k].addScaledVector(travel, -k / N);
  const mean = new THREE.Vector3();
  for (let k = 0; k < N; k++) mean.add(hipsPos[k]);
  mean.divideScalar(N);
  const meanH = horiz(mean, tUp);
  for (const p of hipsPos) p.sub(meanH);
  for (const n of T.order) {
    const arr = local[n];
    for (let k = 1; k <= N; k++) if (arr[k].dot(arr[k - 1]) < 0) arr[k].set(-arr[k].x, -arr[k].y, -arr[k].z, -arr[k].w);
    const resid = arr[0].clone().multiply(arr[N].clone().invert());
    for (let k = 0; k <= N; k++) arr[k] = new THREE.Quaternion().slerp(resid, k / N).multiply(arr[k]);
  }

  // 5) 步态相位对齐：循环从“左脚最靠前”那一帧开始，走和跑才能按同一相位混合
  let a = 0;
  if (def.locomotion) for (let k = 1; k < N; k++) if (footFwd[k] > footFwd[a]) a = k;
  const idx = [];
  for (let k = 0; k <= N; k++) idx.push((a + k) % N);

  const times = new Float32Array(N + 1);
  for (let k = 0; k <= N; k++) times[k] = k / FPS;
  const tracks = [];
  for (const n of T.order) {
    const vals = new Float32Array((N + 1) * 4);
    let prev = null;
    idx.forEach((src, k) => {
      const q = local[n][src].clone().normalize();
      if (prev && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      q.toArray(vals, k * 4);
      prev = q;
    });
    tracks.push(new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, vals));
  }
  const hipRest = T.rest.mixamorigHips.p;
  const pv = new Float32Array((N + 1) * 3);
  idx.forEach((src, k) => {
    _v.copy(hipRest).add(hipsPos[src]).applyMatrix4(T.hipsParentInv);
    _v.toArray(pv, k * 3);
  });
  tracks.push(new THREE.VectorKeyframeTrack('mixamorigHips.position', times, pv));
  const dur = N / FPS;
  return { clip: new THREE.AnimationClip('nancy_' + key, dur, tracks), dur, speed, stride: speed * dur };
}

// 贴地：两套骨架腿长比例不完全一样，只按胯高缩放时跑步会陷地几厘米。
// 在目标骨架上把整段循环播一遍，量每帧最低那只脚（脚踝 / 脚掌各相对自己的
// 静止高度），把胯部整体上下平移，让整个循环里最低点正好落在地面上。
function groundFix(R, T, targetScene) {
  const saved = T.order.map(n => [T.bones[n], T.bones[n].position.clone(), T.bones[n].quaternion.clone()]);
  const feet = ['mixamorigLeftFoot', 'mixamorigRightFoot', 'mixamorigLeftToeBase', 'mixamorigRightToeBase'];
  const restY = feet.map(n => T.rest[n].p.dot(T.basis.up));
  for (const k of Object.keys(NANCY_MOTIONS)) {
    const mixer = new THREE.AnimationMixer(targetScene);
    const act = mixer.clipAction(R[k].clip);
    act.play();
    let low = Infinity;
    const steps = Math.max(24, Math.round(R[k].dur * FPS));
    for (let i = 0; i < steps; i++) {
      mixer.setTime(i / steps * R[k].dur);
      targetScene.updateMatrixWorld(true);
      feet.forEach((n, j) => { low = Math.min(low, wp(T.bones[n]).dot(T.basis.up) - restY[j]); });
    }
    act.stop();
    mixer.uncacheRoot(targetScene);
    // 胯部轨道是 Armature 局部坐标：把世界空间的抬高量换到局部
    const lift = T.basis.up.clone().multiplyScalar(-low);
    const o = new THREE.Vector3().applyMatrix4(T.hipsParentInv);
    const dl = lift.applyMatrix4(T.hipsParentInv).sub(o);
    const tr = R[k].clip.tracks.find(t => t.name === 'mixamorigHips.position');
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dl.x; tr.values[i + 1] += dl.y; tr.values[i + 2] += dl.z; }
    R[k].groundLift = -low;
  }
  for (const [b, p, q] of saved) { b.position.copy(p); b.quaternion.copy(q); }
  targetScene.updateMatrixWorld(true);
}

const cache = new WeakMap();
function retargetFor(targetScene) {
  if (!SRC) return null;
  if (cache.has(targetScene)) return cache.get(targetScene);
  const T = targetRest(targetScene);
  if (!T) { cache.set(targetScene, null); return null; }
  const out = {};
  for (const [k, def] of Object.entries(NANCY_MOTIONS)) out[k] = retargetClip(k, def, SRC[k], T);
  groundFix(out, T, targetScene);
  out.info = { hipH: T.hipH, ratio: T.hipH / sampleSource(SRC.idle, NANCY_MOTIONS.idle).hipH,
    groundLift: Object.fromEntries(Object.keys(NANCY_MOTIONS).map(k => [k, +out[k].groundLift.toFixed(4)])) };
  cache.set(targetScene, out);
  return out;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// 步频上限：冲刺 10.5 m/s 时约 4.6 步/秒（接近真人冲刺步频），再快就让脚轻微滑步，
// 不让腿抡成风车
const MAX_RATE = 2.6;

// model: bindScanned 克隆出来的南希；targetScene: 原始 nancy.glb 场景（静止姿态）
export function createNancyMotion(model, targetScene) {
  const R = retargetFor(targetScene);
  if (!R) return null;
  // 步幅是在原始模型尺寸下量的；bindScanned 可能把南希整体缩放过
  const scale = model.scale.x || 1;
  const mixer = new THREE.AnimationMixer(model);
  const acts = {};
  for (const k of ['idle', 'walk', 'run']) {
    const a = mixer.clipAction(R[k].clip);
    a.setLoop(THREE.LoopRepeat, Infinity);
    a.play();
    a.setEffectiveWeight(k === 'idle' ? 1 : 0);
    acts[k] = a;
  }
  acts.walk.timeScale = 0;           // 走/跑由共享相位驱动，不靠 mixer 自己推进
  acts.run.timeScale = 0;
  const w = { idle: 1, walk: 0, run: 0 };
  let phase = 0;
  return {
    mixer, info: { ...R.info, walk: { speed: R.walk.speed, dur: R.walk.dur }, run: { speed: R.run.speed, dur: R.run.dur } },
    update(dt, speed) {
      const s = Math.max(0, speed || 0);
      const loco = smooth(0.15, 0.9, s);
      const r = smooth(1.6, 3.2, s);
      const tgt = { idle: 1 - loco, walk: loco * (1 - r), run: loco * r };
      const k = Math.min(1, dt * 9);
      let sum = 0;
      for (const n in w) { w[n] += (tgt[n] - w[n]) * k; sum += w[n]; }
      for (const n in w) w[n] /= sum || 1;
      // 混合步幅 → 每秒步态周期数 = 速度 / 步幅（脚底不打滑的播放速度）
      const lw = w.walk + w.run;
      const br = lw > 1e-4 ? w.run / lw : r;
      const stride = (R.walk.stride * (1 - br) + R.run.stride * br) * scale;
      const natural = 1 / (R.walk.dur * (1 - br) + R.run.dur * br);
      const rate = Math.min(Math.max(s / Math.max(stride, 1e-3), natural * 0.55), natural * MAX_RATE);
      phase = (phase + rate * dt) % 1;
      acts.walk.time = phase * R.walk.dur;
      acts.run.time = phase * R.run.dur;
      for (const n in w) acts[n].setEffectiveWeight(w[n]);
      mixer.update(dt);
    },
  };
}
