// hero-motion.js — 主角的动捕动作：把 web/motions 里 UE5 Manny 骨架的待机 / 走 / 跑
// 和 R 菜单里的单次动作，重定向到每个主角自己的骨架，用 AnimationMixer 按移动
// 速度混合播放，替代程序化摆臂摆腿（poseRig）。
//
// 支持两种目标骨架（PROFILES）：
//   mixamo — 南希（Uthana 自动绑骨，mixamorig 命名，52 根骨）
//   scan   — 麦克 / 霍普 / 十一（RenderPeople 风格命名 hip / spine_01 / upperarm_l…）
//
// 重定向做法（世界空间增量 + 骨骼朝向校正）：
//   源骨每帧的世界旋转相对其静止姿态的增量 D = As · Rs⁻¹，换到目标角色坐标系
//   (F) 后作用到目标静止姿态上。两套骨架静止姿态不同（Manny 是 A-pose，扫描是
//   T-pose），所以每根骨再乘一个校正 C⁻¹（把源骨静止方向转到目标骨静止方向），
//   保证肢体指向和源动作一致：  At = F·D·F⁻¹ · C⁻¹ · Rt
//   胯部位移按腿长比例缩放，水平前进量去掉（原地循环，前进由游戏物理负责）。
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { createLife } from './motion-life.js';
import { attachTalkGesture } from './talk-gesture.js';   // 主角有配音台词：音频驱动手势 / 点头 / 眼神
import { onVoice } from './voice-over.js';
import { COMBAT_CLIPS, COMBAT_FPS } from './combat-clips.js';
export { setMotionCamera, setMotionLife, motionLifeOn, setMotionAttention } from './motion-life.js';

const FPS = COMBAT_FPS;
// loop = [起始帧, 结束帧]：在 6 秒素材里搜出的姿态误差最小的一整个步态周期
// idle 用 v1（双手自然下垂；v2 是抱臂、v3 抬手），取 5.6 秒长循环，避免短循环的抽动感
export const LOCOMOTION = {
  idle: { url: 'motions/idle_v1/motion-only.glb', loop: [7, 141], locomotion: false },
  walk: { url: 'motions/walk_v1/motion-only.glb', loop: [55, 86], locomotion: true },
  run:  { url: 'motions/run_v3/motion-only.glb',  loop: [41, 68], locomotion: true },
};

// 按 R 选的动作：只挑原地、站着就能做、和故事搭的。loop 是 24fps 下截取的
// [起始帧, 结束帧]（按动作幅度找出的有效段，去掉了素材首尾的静止空帧）。
// 播一次，前后各约 0.3 秒和走跑待机混合过渡；一走动就自动取消。
export const HERO_ACTIONS = [
  // 挥手素材后半段都是边挥边走，只截开头原地举手挥的 1.6 秒
  { id: 'wave',   name: '挥手',     url: 'motions/wave_goodbye_v3/motion-only.glb',      loop: [0, 38] },
  { id: 'knock',  name: '敲门',     url: 'motions/knock_pattern_v3/motion-only.glb',     loop: [24, 84] },
  { id: 'photo',  name: '拍照',     url: 'motions/take_photo_v2/motion-only.glb',        loop: [0, 94] },
  { id: 'pickup', name: '捡东西',   url: 'motions/pick_up_v1/motion-only.glb',           loop: [0, 106] },
  { id: 'radio',  name: '对讲机',   url: 'motions/radio_talk_v1/motion-only.glb',        loop: [20, 96] },
  { id: 'push',   name: '意念推',   url: 'motions/telekinesis_push_v3/motion-only.glb',  loop: [0, 80] },
  { id: 'fear',   name: '惊恐抬头', url: 'motions/look_up_fear_v2/motion-only.glb',      loop: [21, 96] },
  { id: 'fight',  name: '出拳格挡', url: 'motions/punch_block_v3/motion-only.glb',       loop: [0, 116] },
].map(a => ({ ...a, oneShot: true, locomotion: false }));
// 超能力姿态（不进 R 菜单）：只取上半身，叠在走 / 跑 / 待机上，腿照常走路。
// 念力托举用 telekinesis_hold_v1 中段，来回（ping-pong）播放，手一直举着
export const POWER_POSES = [
  { id: 'tk_hold', url: 'motions/telekinesis_hold_v1/motion-only.glb', loop: [12, 108] },
  // 坐着也能做的举手叫停（只取上半身）
  { id: 'wave_up', url: 'motions/wave_goodbye_v3/motion-only.glb', loop: [6, 30] },
  // 枪手举枪瞄准（双手持枪，手在下巴高度往前伸）
  { id: 'aim_pistol', url: 'motions/aim_pistol_v1/motion-only.glb', loop: [20, 110] },
  // 第一幕：霍普举着手电往前照（只取上半身，腿照常走）
  { id: 'flashlight', url: 'motions/flashlight_search_v1/motion-only.glb', loop: [30, 90] },
].map(a => ({ ...a, oneShot: true, locomotion: false, overlay: true }));
// 全身姿态（序章用）：坐着（可以一直保持）、从椅子上站起来
// sit_stand_v1：0–1 s 坐下，1–2 s 端坐（头在骨盆正上方，手搭在大腿上），2–3.5 s 站起来，之后走开
// （v2 的“坐着”是弯腰低头埋向膝盖的姿势，不适合端坐在试验桌前）
export const BODY_POSES = [
  { id: 'sit',      url: 'motions/sit_stand_v1/motion-only.glb', loop: [26, 46] },
  { id: 'stand_up', url: 'motions/sit_stand_v1/motion-only.glb', loop: [48, 84] },
  // 第一幕：骑车（整段循环）、开车（坐着握方向盘）、蹲下查地面、开门
  { id: 'cycle',    url: 'motions/cycle_v1/motion-only.glb', loop: [0, 144] },
  { id: 'drive',    url: 'motions/drive_car_v1/motion-only.glb', loop: [0, 30] },
  { id: 'search',   url: 'motions/search_ground_v1/motion-only.glb', loop: [0, 120] },
  { id: 'opendoor', url: 'motions/open_door_v1/motion-only.glb', loop: [0, 90] },
  // 钻铁丝网：蹲下 → 从网下钻过去 → 站起来（5.3 秒，前进 1.17 m）
  { id: 'crawl',    url: 'motions/crawl_fence_v1/motion-only.glb', loop: [0, 128] },
  // 被念力扔出去摔在地上：telekinesis_collapse_v2 第 84 帧之后整个人瘫在地上（骨盆离地 ~35 cm）
  { id: 'knocked',  url: 'motions/telekinesis_collapse_v2/motion-only.glb', loop: [84, 144] },
  // 被念力举着时撑不住掉下来：瘫坐在地上（telekinesis_collapse_v1 第 60 帧之后）
  { id: 'slump',    url: 'motions/telekinesis_collapse_v1/motion-only.glb', loop: [60, 144] },
].map(a => ({ ...a, oneShot: true, locomotion: false }));
// 站着做的单次动作：播的时候脚由程序化层钉在地上（锁脚 + 待机踏步），身子转向 / 被挪动时脚不在地上滑
//   （原来动作期间腿 IK 整个关掉：乔伊斯拿着电话转身、霍普开门、麦克敲门时脚底在地上平移 1–2.5 m/s）
//   搜地面（search）是跪 / 蹲在地上的动作，不锁（锁了以后跪姿的脚尖被按在地面高度上，m04 脚穿地从 0.9 s 变成 4 s）
const PLANT_ACTS = new Set(['wave', 'knock', 'photo', 'pickup', 'radio', 'push', 'fear', 'opendoor']);
// 说话手势（只取上半身，不含头颈——头交给“看向”）：hand = 用哪只手（r / l / b 双手），
// kind = 语气（calm 平静 / beat 打拍子 / explain 解释 / open 摊手递出 / shrug 耸肩 / point 指）
// talk_* 是用 Uthana text-to-motion-3.0-lite 生成的 5 秒素材（站着说话的手势，素材库里原来没有）
export const GESTURES = [
  { id: 'g_calm',    url: 'motions/talk_calm_v1/motion-only.glb',    loop: [0, 64],  hand: 'b', kind: 'calm' },
  { id: 'g_explain', url: 'motions/talk_explain_v1/motion-only.glb', loop: [20, 92], hand: 'r', kind: 'explain' },
  { id: 'g_shrug',   url: 'motions/talk_shrug_v1/motion-only.glb',   loop: [10, 84], hand: 'b', kind: 'shrug', amp: 0.9 },
  { id: 'g_beat_l',  url: 'motions/talk_beat_l_v1/motion-only.glb',  loop: [0, 76],  hand: 'l', kind: 'beat' },
  // 素材库里的：手伸向对方（搭肩动作的前半段，按半幅播 = 递出 / 摊开的手）、往前指（争执）
  { id: 'g_reach',   url: 'motions/hand_on_shoulder_v1/motion-only.glb', loop: [4, 40], hand: 'r', kind: 'open', amp: 0.7 },
  { id: 'g_point',   url: 'motions/argue_point_v2/motion-only.glb',      loop: [8, 66], hand: 'r', kind: 'point', amp: 0.75 },
].map(a => ({ ...a, oneShot: true, locomotion: false, gesture: true }));
// 听人说话时的站姿（来回慢放，叠在待机上）：抱臂、双手在身前交叠
export const STANCES = [
  { id: 'st_cross', url: 'motions/idle_v2/motion-only.glb', loop: [10, 130] },
  { id: 'st_clasp', url: 'motions/idle_v3/motion-only.glb', loop: [10, 130] },
].map(a => ({ ...a, oneShot: true, locomotion: false, gesture: true }));
const COMBAT_DEFS = Object.fromEntries(Object.entries(COMBAT_CLIPS).map(([id, def]) =>
  ['c_' + id, { ...def, oneShot: true, combat: true }]));
const ALL_DEFS = { ...COMBAT_DEFS, ...LOCOMOTION, ...Object.fromEntries([...HERO_ACTIONS, ...POWER_POSES, ...BODY_POSES, ...GESTURES, ...STANCES].map(a => [a.id, a])) };
// 上半身叠加时不碰的骨：胯、腿、脚
const LOWER_BODY = /hip|pelvis|leg|thigh|calf|knee|foot|ball|toe/i;
// POWER_POSES 叠加轨道专用过滤器：在 LOWER_BODY 基础上再排除颈/头——
// 与 motion-life.js 的手势/站姿叠加层 UPPER 过滤器保持一致（头颈交给“看向”系统 life.post()，
// 叠加姿态自带的头颈旋转不应该再叠一层，参见 tests/node_probe/REPORT.md「改动后复测」一节）。
const OVERLAY_EXCLUDE = /hip|pelvis|leg|thigh|calf|knee|foot|ball|toe|neck|head/i;

// ---------------------------------------------------------------- skeleton profiles
// map:     目标骨 ← 源骨（UE5 Manny）
// aim:     每根骨的“指向子骨”，用来算静止姿态方向校正
// inherit: 末端骨沿用父骨的校正
// roles:   重定向和贴地需要知道的关键骨
// arms:    手臂相关骨（口袋造型的衣服要压低摆臂幅度）
function buildMixamo() {
  const map = {
    mixamorigHips: 'pelvis', mixamorigSpine: 'spine_02', mixamorigSpine1: 'spine_03',
    mixamorigSpine2: 'spine_05', mixamorigNeck: 'neck_01', mixamorigHead: 'head',
  };
  const aim = {
    mixamorigHips: 'mixamorigSpine', mixamorigSpine: 'mixamorigSpine1',
    mixamorigSpine1: 'mixamorigSpine2', mixamorigSpine2: 'mixamorigNeck', mixamorigNeck: 'mixamorigHead',
  };
  const inherit = {}, arms = [];
  for (const [S, s] of [['Left', 'l'], ['Right', 'r']]) {
    const m = n => `mixamorig${S}${n}`;
    Object.assign(map, {
      [m('Shoulder')]: `clavicle_${s}`, [m('Arm')]: `upperarm_${s}`, [m('ForeArm')]: `lowerarm_${s}`, [m('Hand')]: `hand_${s}`,
      [m('UpLeg')]: `thigh_${s}`, [m('Leg')]: `calf_${s}`, [m('Foot')]: `foot_${s}`, [m('ToeBase')]: `ball_${s}`,
    });
    Object.assign(aim, {
      [m('Shoulder')]: m('Arm'), [m('Arm')]: m('ForeArm'), [m('ForeArm')]: m('Hand'), [m('Hand')]: m('HandMiddle1'),
      [m('UpLeg')]: m('Leg'), [m('Leg')]: m('Foot'), [m('Foot')]: m('ToeBase'),
    });
    inherit[m('ToeBase')] = m('Foot');
    arms.push(m('Shoulder'), m('Arm'), m('ForeArm'), m('Hand'));
    for (const [F, f] of [['Thumb', 'thumb'], ['Index', 'index'], ['Middle', 'middle'], ['Ring', 'ring'], ['Pinky', 'pinky']]) {
      for (let i = 1; i <= 3; i++) map[m(`Hand${F}${i}`)] = `${f}_0${i}_${s}`;
      aim[m(`Hand${F}1`)] = m(`Hand${F}2`);
      aim[m(`Hand${F}2`)] = m(`Hand${F}3`);
      inherit[m(`Hand${F}3`)] = m(`Hand${F}2`);
    }
  }
  return {
    map, aim, inherit, arms,
    roles: { hips: 'mixamorigHips', head: 'mixamorigHead', thighL: 'mixamorigLeftUpLeg', thighR: 'mixamorigRightUpLeg',
      armL: 'mixamorigLeftArm', armR: 'mixamorigRightArm', footL: 'mixamorigLeftFoot', footR: 'mixamorigRightFoot',
      toeL: 'mixamorigLeftToeBase', toeR: 'mixamorigRightToeBase',
      spine: ['mixamorigSpine', 'mixamorigSpine1', 'mixamorigSpine2'], neck: 'mixamorigNeck' },
  };
}
function buildScan() {
  const map = { hip: 'pelvis', spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'spine_05', neck: 'neck_01', head: 'head' };
  const aim = { hip: 'spine_01', spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck', neck: 'head' };
  const inherit = {}, arms = [];
  for (const s of ['l', 'r']) {
    Object.assign(map, {
      [`shoulder_${s}`]: `clavicle_${s}`, [`upperarm_${s}`]: `upperarm_${s}`, [`lowerarm_${s}`]: `lowerarm_${s}`, [`hand_${s}`]: `hand_${s}`,
      [`upperleg_${s}`]: `thigh_${s}`, [`lowerleg_${s}`]: `calf_${s}`, [`foot_${s}`]: `foot_${s}`, [`ball_${s}`]: `ball_${s}`,
    });
    Object.assign(aim, {
      [`shoulder_${s}`]: `upperarm_${s}`, [`upperarm_${s}`]: `lowerarm_${s}`, [`lowerarm_${s}`]: `hand_${s}`, [`hand_${s}`]: `middle_01_${s}`,
      [`upperleg_${s}`]: `lowerleg_${s}`, [`lowerleg_${s}`]: `foot_${s}`, [`foot_${s}`]: `ball_${s}`,
    });
    inherit[`ball_${s}`] = `foot_${s}`;
    arms.push(`shoulder_${s}`, `upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`);
    for (const f of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
      for (let i = 1; i <= 3; i++) map[`${f}_0${i}_${s}`] = `${f}_0${i}_${s}`;
      aim[`${f}_01_${s}`] = `${f}_02_${s}`;
      aim[`${f}_02_${s}`] = `${f}_03_${s}`;
      inherit[`${f}_03_${s}`] = `${f}_02_${s}`;
    }
  }
  return {
    map, aim, inherit, arms,
    roles: { hips: 'hip', head: 'head', thighL: 'upperleg_l', thighR: 'upperleg_r', armL: 'upperarm_l', armR: 'upperarm_r',
      footL: 'foot_l', footR: 'foot_r', toeL: 'ball_l', toeR: 'ball_r',
      spine: ['spine_01', 'spine_02', 'spine_03'], neck: 'neck' },
  };
}
export const PROFILES = { mixamo: buildMixamo(), scan: buildScan() };
// 源骨（UE5 Manny）里重定向会读到的骨
const SRC_BONES = new Set(['pelvis', 'head', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'thigh_l', 'thigh_r', 'upperarm_l', 'upperarm_r',
  ...Object.values(PROFILES.mixamo.map), ...Object.values(PROFILES.scan.map)]);

const MIXAMO_SOURCE = Object.fromEntries(Object.entries(PROFILES.mixamo.map).map(([mixamo, manny]) => [manny, mixamo]));

let SRC = null;                       // key -> gltf of the motion file
let loading = null;
export function loadHeroMotions() {
  if (loading) return loading;
  const loader = new GLTFLoader();
  // 走跑待机必须有；单个动作载入失败只是菜单里少一项
  const files = new Map();
  loading = Promise.all(Object.entries(ALL_DEFS).map(([k, def]) => {
    if (!files.has(def.url)) files.set(def.url, loader.loadAsync(def.url));
    return files.get(def.url).then(g => [k, g], err => {
      if (!def.oneShot) throw err;
      console.warn('hero action failed', k, err);
      return null;
    });
  }))
    .then(list => { SRC = Object.fromEntries(list.filter(Boolean)); return true; });
  return loading;
}
export function heroMotionsReady() { return !!SRC; }

// ---------------------------------------------------------------- helpers
const _v = new THREE.Vector3();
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
function targetRest(scene, prof) {
  scene.updateMatrixWorld(true);
  const R = { ...prof.roles };
  const bones = {};
  for (const name of Object.keys(prof.map)) {
    const b = findByName(scene, name);
    if (b && b.isBone !== false) bones[name] = b;
  }
  if (!bones[R.toeL] || !bones[R.toeR]) { R.toeL = R.footL; R.toeR = R.footR; }   // 没有脚掌骨（麦克）
  for (const k of ['hips', 'head', 'thighL', 'thighR', 'armL', 'armR', 'footL', 'footR']) if (!bones[R[k]]) return null;
  const rest = {};
  for (const [n, b] of Object.entries(bones)) rest[n] = { q: wq(b), p: wp(b) };
  const P = {
    pelvis: rest[R.hips].p, head: rest[R.head].p, thighL: rest[R.thighL].p, thighR: rest[R.thighR].p,
    armL: rest[R.armL].p, armR: rest[R.armR].p,
  };
  const basis = charBasis(P);
  const toeY = Math.min(rest[R.toeL].p.dot(basis.up), rest[R.toeR].p.dot(basis.up));
  const hipH = P.pelvis.dot(basis.up) - toeY;
  // hierarchy order (parents before children) for the local conversion
  const order = [];
  scene.traverse(o => { if (bones[o.name] === o) order.push(o.name); });
  const hipsParent = bones[R.hips].parent;
  // CC 骨架在映射骨之間有中間骨（Pelvis / NeckTwist02 / FacialBone…）：
  // parentOf 找最近的映射祖先，並帶上中間鏈的靜止相對旋轉，否則局部旋轉算錯、四肢拉伸
  const parentInfo = {};
  for (const n of Object.keys(bones)) {
    let anc = bones[n].parent;
    while (anc && bones[anc.name] !== anc) anc = anc.parent;
    const parent = bones[n].parent;
    const parentRestQ = parent ? wq(parent) : new THREE.Quaternion();
    parentInfo[n] = anc
      ? { anc: anc.name, relQ: rest[anc.name].q.clone().invert().multiply(parentRestQ) }
      : { anc: null, relQ: parentRestQ };
  }
  return {
    prof, roles: R, bones, rest, basis, hipH, order, parentInfo,
    parentOf: n => parentInfo[n] ? parentInfo[n].anc : null,
    hipsParentQ: hipsParent ? wq(hipsParent) : new THREE.Quaternion(),
    hipsParentInv: hipsParent ? hipsParent.matrixWorld.clone().invert() : new THREE.Matrix4(),
  };
}

// ---------------------------------------------------------------- source sampling
const srcCache = new Map();
function sampleSource(key) {
  if (srcCache.has(key)) return srcCache.get(key);
  const gltf = SRC[key], def = ALL_DEFS[key];
  const scene = gltf.scene;
  const bones = {};
  const mixamo = !!findByName(scene, 'mixamorigHips');
  for (const n of SRC_BONES) {
    const b = findByName(scene, mixamo ? MIXAMO_SOURCE[n] : n);
    if (b) bones[n] = b;
  }
  scene.updateMatrixWorld(true);
  const rest = {};
  for (const [n, b] of Object.entries(bones)) rest[n] = { q: wq(b), p: wp(b) };
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(gltf.animations[0]);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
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
  const toeY = Math.min((rest.ball_l || rest.foot_l).p.dot(basis.up), (rest.ball_r || rest.foot_r).p.dot(basis.up));
  const out = { rest, frames, basis, hipH: P.pelvis.dot(basis.up) - toeY };
  srcCache.set(key, out);
  return out;
}

// overlay loop window: frames [i, j] (at least 20 apart) whose first and last pose are closest
function seamWindow(tr) {
  const n = tr.length ? tr[0].times.length : 0, minLen = Math.min(Math.max(n - 1, 0), 20);
  let bi = 0, bj = Math.max(n - 1, 0), best = Infinity;
  for (let i = 0; i + minLen < n; i++) {
    for (let j = i + minLen; j < n; j++) {
      let m = 0;
      for (const t of tr) {
        const v = t.values, a = i * 4, b = j * 4;
        const d = Math.abs(v[a] * v[b] + v[a + 1] * v[b + 1] + v[a + 2] * v[b + 2] + v[a + 3] * v[b + 3]);
        m = Math.max(m, 2 * Math.acos(Math.min(1, d)));
      }
      const score = m - 0.002 * (j - i);
      if (score < best) { best = score; bi = i; bj = j; }
    }
  }
  return [bi, bj];
}

// ---------------------------------------------------------------- retarget one clip
function retargetClip(key, T, opts) {
  const def = ALL_DEFS[key];
  const MAP = T.prof.map, AIM = T.prof.aim, INHERIT = T.prof.inherit, R = T.roles;
  const S = sampleSource(key);
  const up = S.basis.up;
  const N = S.frames.length - 1;                     // last frame == first (loop seam)
  const pel0 = S.rest.pelvis.p;

  // 1) 朝向校正 Y：让动作朝角色静止姿态的正前方（有的素材是朝 -Z 跑的）
  let heading;
  if (def.headingFrame != null) {
    const p = S.frames[def.headingFrame - def.loop[0]].p;
    const lat = p.thigh_r.clone().sub(p.thigh_l).add(p.upperarm_r).sub(p.upperarm_l);
    heading = new THREE.Vector3().crossVectors(up, lat);
  } else if (def.locomotion) heading = horiz(S.frames[N].p.pelvis.clone().sub(S.frames[0].p.pelvis), up);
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
    if (INHERIT[n] && T.bones[INHERIT[n]]) continue;
    const aim = AIM[n];
    if (!aim || !T.rest[aim] || !S.rest[MAP[aim]] || !S.rest[MAP[n]]) { Cinv[n] = new THREE.Quaternion(); continue; }
    const dt = T.rest[aim].p.clone().sub(T.rest[n].p).normalize();
    const ds = S.rest[MAP[aim]].p.clone().sub(S.rest[MAP[n]].p).applyQuaternion(F).normalize();
    Cinv[n] = new THREE.Quaternion().setFromUnitVectors(ds, dt).invert();
  }
  for (const n of T.order) if (!Cinv[n]) Cinv[n] = (Cinv[INHERIT[n]] || new THREE.Quaternion()).clone();

  // 3) 逐帧：世界旋转 → 局部旋转；胯部位移按腿长比例缩放
  const ratio = T.hipH / S.hipH;
  const local = {};                                   // bone -> [quat per frame]
  for (const n of T.order) local[n] = [];
  const hipsPos = [];
  const footFwd = [];                                 // left-minus-right foot along forward
  const restLocal = {};
  for (const n of T.order) restLocal[n] = T.bones[n].quaternion.clone();
  const damp = new Set(opts.armDamp && !def.combat ? T.prof.arms : []);
  for (const f of S.frames) {
    const At = {};
    for (const n of T.order) {
      const s = MAP[n];
      if (!f.q[s]) At[n] = null;
      else {
        const D = Y.clone().multiply(f.q[s]).multiply(S.rest[s].q.clone().invert());
        At[n] = F.clone().multiply(D).multiply(Finv).multiply(Cinv[n]).multiply(T.rest[n].q);
      }
      const p = T.parentOf(n);
      const relQ = T.parentInfo && T.parentInfo[n] ? T.parentInfo[n].relQ : null;
      const parentQ = relQ ? (p ? At[p].clone().multiply(relQ) : relQ.clone())
                           : (p ? At[p] : T.hipsParentQ);
      if (!At[n]) {                                   // 源里没有这根骨：保持静止局部姿态
        local[n].push(restLocal[n].clone());
        At[n] = parentQ.clone().multiply(restLocal[n]);
        continue;
      }
      let lq = parentQ.clone().invert().multiply(At[n]);
      // 口袋造型（麦克的夹克袖子和衣身是一块布）：手臂向静止姿态收一半，免得扯破衣摆
      if (damp.has(n)) { lq = restLocal[n].clone().slerp(lq, opts.armDamp); At[n] = parentQ.clone().multiply(lq); }
      local[n].push(lq);
    }
    const d = f.p.pelvis.clone().sub(pel0).applyQuaternion(Y).applyQuaternion(F).multiplyScalar(ratio);
    hipsPos.push(d);
    footFwd.push(f.p.foot_l.clone().sub(f.p.foot_r).applyQuaternion(Y).dot(fwd));
  }

  // 4) 原地化
  const travel = hipsPos[N].clone().sub(hipsPos[0]);
  const tUp = T.basis.up;
  const travelH = horiz(travel, tUp);
  const speed = travelH.length() / (N / FPS);
  let rootMotion = null;
  if (def.root) {
    const origin = hipsPos[0].clone();
    rootMotion = new Float32Array((N + 1) * 2);
    const clipTravel = def.rootLimit && def.contact != null
      ? horiz(hipsPos[def.contact - def.loop[0]].clone().sub(origin), tUp).length() : 0;
    const rootScale = clipTravel > def.rootLimit ? def.rootLimit / clipTravel : 1;
    for (let k = 0; k <= N; k++) {
      const delta = hipsPos[k].clone().sub(origin);
      const x = -delta.dot(T.basis.lat) * rootScale, z = delta.dot(T.basis.fwd) * rootScale;
      rootMotion[2 * k] = x;
      rootMotion[2 * k + 1] = z;
      // keep only the vertical hip track (copy() used to run before dot(), so every root clip got a constant +1 and lost its crouch / fall)
      const h = hipsPos[k].dot(tUp);
      hipsPos[k].copy(tUp).multiplyScalar(h);
    }
  } else if (def.oneShot) {
    // 单次动作：从原点起步，动作里的小幅重心晃动保留，净位移（退一步、
    // 转身挪脚）按平滑曲线扣掉，免得播完角色被物理位置一把拽回去
    const h0 = horiz(hipsPos[0], tUp);
    for (let k = 0; k <= N; k++) {
      const x = k / N, e = x * x * (3 - 2 * x);
      hipsPos[k].sub(h0).addScaledVector(travelH, -e);
    }
  } else {
    // 循环：首尾残差线性摊到整个周期，保证无缝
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
  }

  // 5) 步态相位对齐：循环从“左脚最靠前”那一帧开始，走和跑才能按同一相位混合
  let a = 0;
  if (def.locomotion) for (let k = 1; k < N; k++) if (footFwd[k] > footFwd[a]) a = k;
  const idx = [];
  for (let k = 0; k <= N; k++) idx.push(def.oneShot ? k : (a + k) % N);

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
  const hipRest = T.rest[R.hips].p;
  const pv = new Float32Array((N + 1) * 3);
  idx.forEach((src, k) => {
    _v.copy(hipRest).add(hipsPos[src]).applyMatrix4(T.hipsParentInv);
    _v.toArray(pv, k * 3);
  });
  tracks.push(new THREE.VectorKeyframeTrack(`${R.hips}.position`, times, pv));
  const dur = N / FPS;
  return { clip: new THREE.AnimationClip('hero_' + key, dur, tracks), dur, speed, stride: speed * dur, rootMotion };
}

// 贴地：两套骨架腿长比例不完全一样，只按胯高缩放时跑步会陷地几厘米。
// 在目标骨架上把整段播一遍，量每帧最低那只脚（脚踝 / 脚掌各相对自己的
// 静止高度），把胯部整体上下平移，让整段里最低点正好落在地面上。
function groundFix(out, T, targetScene, keys) {
  const R = T.roles;
  const saved = T.order.map(n => [T.bones[n], T.bones[n].position.clone(), T.bones[n].quaternion.clone()]);
  const feet = [...new Set([R.footL, R.footR, R.toeL, R.toeR])];
  const restY = feet.map(n => T.rest[n].p.dot(T.basis.up));
  for (const k of keys) {
    const mixer = new THREE.AnimationMixer(targetScene);
    const act = mixer.clipAction(out[k].clip);
    act.play();
    let low = Infinity;
    const steps = Math.max(24, Math.round(out[k].dur * FPS));
    for (let i = 0; i < steps; i++) {
      mixer.setTime(i / steps * out[k].dur);
      targetScene.updateMatrixWorld(true);
      feet.forEach((n, j) => { low = Math.min(low, wp(T.bones[n]).dot(T.basis.up) - restY[j]); });
    }
    act.stop();
    mixer.uncacheRoot(targetScene);
    // 胯部轨道是父骨局部坐标：把世界空间的抬高量换到局部
    const lift = T.basis.up.clone().multiplyScalar(-low);
    const o = new THREE.Vector3().applyMatrix4(T.hipsParentInv);
    const dl = lift.applyMatrix4(T.hipsParentInv).sub(o);
    const tr = out[k].clip.tracks.find(t => t.name === `${R.hips}.position`);
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dl.x; tr.values[i + 1] += dl.y; tr.values[i + 2] += dl.z; }
    out[k].groundLift = -low;
  }
  for (const [b, p, q] of saved) { b.position.copy(p); b.quaternion.copy(q); }
  targetScene.updateMatrixWorld(true);
}

// 着地相位：在目标骨架上把走 / 跑循环按相位采 48 个点，脚踝离最低点不到几厘米、
// 而且正在往后走（原地循环里着地的脚相对身体往后移）就算着地。锁脚 IK 按这条曲线决定
// 什么时候把脚钉在地上、什么时候放开让它迈出去。
const CONTACT_N = 48;
function contactCurves(out, T, targetScene) {
  const R = T.roles, up = T.basis.up, fwd = T.basis.fwd;
  const saved = T.order.map(n => [T.bones[n], T.bones[n].position.clone(), T.bones[n].quaternion.clone()]);
  for (const k of ['walk', 'run']) {
    if (!out[k]) continue;
    const mixer = new THREE.AnimationMixer(targetScene), act = mixer.clipAction(out[k].clip); act.play();
    const H = { L: [], R: [] }, F = { L: [], R: [] };
    for (let i = 0; i < CONTACT_N; i++) {
      mixer.setTime(i / CONTACT_N * out[k].dur); targetScene.updateMatrixWorld(true);
      for (const s of ['L', 'R']) { const p = wp(T.bones[R['foot' + s]]); H[s].push(p.dot(up)); F[s].push(p.dot(fwd)); }
    }
    act.stop(); mixer.uncacheRoot(targetScene);
    const thr = (k === 'run' ? 0.06 : 0.04) * T.hipH / 0.95;
    const c = {};
    for (const s of ['L', 'R']) {
      const lo = Math.min(...H[s]), arr = new Float32Array(CONTACT_N);
      for (let i = 0; i < CONTACT_N; i++) {
        const v = F[s][(i + 1) % CONTACT_N] - F[s][(i + CONTACT_N - 1) % CONTACT_N];
        arr[i] = H[s][i] < lo + thr && v < 0.004 * T.hipH ? 1 : 0;
      }
      // 去掉孤立的单点抖动
      const sm = arr.slice();
      for (let i = 0; i < CONTACT_N; i++) { const a = arr[(i + CONTACT_N - 1) % CONTACT_N], b = arr[(i + 1) % CONTACT_N]; if (a === b && arr[i] !== a) sm[i] = a; }
      c[s] = sm;
    }
    out[k].contact = c;
    // 着地脚相对身体往后移的实际速度（中位数）：重定向后腿的比例和源骨架不同，按胯部位移算的
    // 步幅和脚真正扫过的距离对不上（脚会滑）。播放时按这个速度匹配步频，脚底才真正不打滑。
    const dts = out[k].dur / CONTACT_N, vs = [];
    for (const s of ['L', 'R']) for (let i = 0; i < CONTACT_N; i++) {
      if (!c[s][i] || !c[s][(i + 1) % CONTACT_N] || !c[s][(i + CONTACT_N - 1) % CONTACT_N]) continue;
      vs.push(-(F[s][(i + 1) % CONTACT_N] - F[s][(i + CONTACT_N - 1) % CONTACT_N]) / (2 * dts));
    }
    vs.sort((a, b) => a - b);
    if (vs.length >= 6) { const v = vs[vs.length >> 1]; if (v > 0) { out[k].footSpeed = v; out[k].footStride = v * out[k].dur; } }
  }
  for (const [b, p, q] of saved) { b.position.copy(p); b.quaternion.copy(q); }
  targetScene.updateMatrixWorld(true);
}

const cache = new WeakMap();

// ---------------------------------------------------------------- posture
// 动捕素材本身是含胸、低头的（UE5 Manny 的待机 / 走路，头比脚靠前二三十厘米、
// 视线朝地），重定向后每个角色都像在看手机。这里在目标骨架上把走 / 跑 / 待机
// 各播一遍，量出平均的
//   lean：脖子相对胯部往前倾多少度（躯干驼背）
//   gaze：脸的朝向相对静止姿态往下多少度（低头）
// 播放时按当前走跑权重，把躯干往后扳、头往上抬到自然的角度（只扣掉平均偏差，
// 动作本身的起伏和摆动都保留）。
const POSTURE_TARGET = {            // 度：正常人站 / 走 / 跑时躯干略前倾、视线略向下
  idle: { lean: 2, gaze: -3 },
  walk: { lean: 4, gaze: -5 },
  run:  { lean: 9, gaze: -6 },
};
const DEG = Math.PI / 180;
function postureOf(T, B, restHeadQ, rootQ) {
  const R = T.roles;
  const P = n => wp(B[n]);
  const neck = P(B[R.neck] ? R.neck : R.head), hips = P(R.hips), head = P(R.head);
  // 角色坐标系（世界空间）：左右轴从两条大腿 + 两只手臂量，上 = 世界 Y
  const up = new THREE.Vector3(0, 1, 0);
  const lat = P(R.thighR).sub(P(R.thighL)).add(P(R.armR).sub(P(R.armL)));
  lat.addScaledVector(up, -lat.dot(up)).normalize();
  const fwd = new THREE.Vector3().crossVectors(up, lat);
  const v = neck.clone().sub(hips);
  const lean = Math.atan2(v.dot(fwd), v.dot(up)) / DEG;
  // 视线：静止姿态下脸朝角色正前方，现在的头相对静止姿态转了多少
  const q = wq(B[R.head]).multiply(rootQ.clone().multiply(restHeadQ).invert());
  const g = T.basis.fwd.clone().applyQuaternion(rootQ).applyQuaternion(q);
  const gaze = Math.asin(Math.max(-1, Math.min(1, g.dot(up)))) / DEG;
  const feet = P(R.footL).add(P(R.footR)).multiplyScalar(0.5);
  return { lean, gaze, ahead: head.clone().sub(feet).dot(fwd), lat, up };
}
// 体态的几何量（世界空间）：每节脊椎 / 脖子的前倾角、肩膀比颈根低多少
const SEG_TARGET = [0, 2, 6];        // 度：腰 → 胸 → 上背，自然站立时越往上越略前倾（再多就是驼背）
function postureExtra(T, get) {
  const R = T.roles, P = n => wp(get(n));
  const up = new THREE.Vector3(0, 1, 0);
  const lat = P(R.thighR).sub(P(R.thighL)).add(P(R.armR).sub(P(R.armL)));
  lat.addScaledVector(up, -lat.dot(up)).normalize();
  const fwd = new THREE.Vector3().crossVectors(up, lat);
  const ang = v => Math.atan2(v.dot(fwd), v.dot(up)) / DEG;
  const chain = [...R.spine, get(R.neck) ? R.neck : R.head];
  const seg = [];
  for (let i = 0; i < R.spine.length; i++) seg.push(ang(P(chain[i + 1]).sub(P(chain[i]))));
  const neck = get(R.neck) ? P(R.neck) : null, head = P(R.head);
  const arm = P(R.armL).add(P(R.armR)).multiplyScalar(0.5);
  return { seg, neckTilt: neck ? ang(head.clone().sub(neck)) : 0, drop: (neck || head).y - arm.y };
}
// 锁骨：上臂骨的父骨（名字里带 shoulder / clavicle 的才算）
function clavicleOf(arm) { const p = arm && arm.parent; return p && p.isBone && /shoulder|clav/i.test(p.name) ? p : null; }
// 绕世界轴转一根骨（连带子骨）
function rotWorldB(bone, axis, angle) {
  if (!bone || !angle) return;
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis.clone().applyQuaternion(pq.invert()), angle));
  bone.updateMatrixWorld(true);
}
// 把一组校正量加到骨架上（标定和播放共用同一个函数，量出来的和用上去的一致）
function applyFixTo(T, get, f, k, lat) {
  const R = T.roles, up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3();
  if (!lat) {
    lat = wp(get(R.thighR)).sub(wp(get(R.thighL))).add(wp(get(R.armR)).sub(wp(get(R.armL))));
    lat.addScaledVector(up, -lat.dot(up)).normalize();
  }
  R.spine.forEach((n, i) => rotWorldB(get(n), lat, (f.r[i] || 0) * k));
  if (f.chi && get(R.neck)) rotWorldB(get(R.neck), lat, f.chi * k);
  if (f.sh) for (const s of ['armL', 'armR']) {
    const arm = get(R[s]), cl = clavicleOf(arm); if (!cl) continue;
    const dir = arm.getWorldPosition(a).sub(cl.getWorldPosition(b)).normalize();
    const ax = new THREE.Vector3().crossVectors(dir, up); if (ax.lengthSq() < 1e-6) continue;
    rotWorldB(cl, ax.normalize(), f.sh * k);
  }
  if (f.psi) rotWorldB(get(R.head), lat, f.psi * k);
}
function postureCalib(out, T, targetScene) {
  const R = T.roles;
  if (!R.spine || !T.bones[R.head]) return null;
  const get = n => n && T.bones[n];
  const saved = T.order.map(n => [T.bones[n], T.bones[n].position.clone(), T.bones[n].quaternion.clone()]);
  const I = new THREE.Quaternion();
  targetScene.updateMatrixWorld(true);
  // 模型自己的静止姿态：肩膀该在多高、脖子本来多直
  const rest = postureExtra(T, get);
  const clav = clavicleOf(get(R.armL));
  const clavLen = clav ? wp(clav).distanceTo(wp(get(R.armL))) : 0;
  const restore = () => { for (const [b, p, q] of saved) { b.position.copy(p); b.quaternion.copy(q); } targetScene.updateMatrixWorld(true); };
  const run = (k, perFrame) => {
    const mixer = new THREE.AnimationMixer(targetScene), act = mixer.clipAction(out[k].clip); act.play();
    const steps = Math.max(24, Math.round(out[k].dur * FPS));
    for (let i = 0; i < steps; i++) { mixer.setTime(i / steps * out[k].dur); targetScene.updateMatrixWorld(true); perFrame(); }
    act.stop(); mixer.uncacheRoot(targetScene); restore();
    return steps;
  };
  const res = {}, fix = {};
  for (const k of Object.keys(LOCOMOTION)) {
    if (!out[k]) continue;
    const t = POSTURE_TARGET[k];
    // 第一遍：原始动捕的各节前倾
    let lean = 0, gaze = 0, seg = R.spine.map(() => 0);
    const n1 = run(k, () => { const p = postureOf(T, T.bones, T.rest[R.head].q, I), e = postureExtra(T, get); lean += p.lean; gaze += p.gaze; e.seg.forEach((v, i) => seg[i] += v); });
    seg = seg.map(v => v / n1);
    // 每节要往后扳多少：由下往上解（下面一节转了，上面整串都跟着转）；跑步时整体多前倾一点
    const extra = Math.max(0, t.lean - POSTURE_TARGET.idle.lean), w = [0.5, 0.3, 0.2];
    const r = []; let acc = 0;
    seg.forEach((m, i) => { const tg = (SEG_TARGET[i] ?? 4) + extra * (w[i] ?? 0.2); const ri = THREE.MathUtils.clamp(m - acc - tg, -8, 20); r.push(ri * DEG); acc += ri; });
    // 第二遍：扳完脊椎以后量脖子、肩膀、视线
    let neckT = 0, drop = 0, g2 = 0;
    const f0 = { r };
    const n2 = run(k, () => { applyFixTo(T, get, f0, 1); const e = postureExtra(T, get), p = postureOf(T, T.bones, T.rest[R.head].q, I); neckT += e.neckTilt; drop += e.drop; g2 += p.gaze; });
    neckT /= n2; drop /= n2; g2 /= n2;
    const tNeck = THREE.MathUtils.clamp(rest.neckTilt, 3, 10);
    const chi = get(R.neck) ? THREE.MathUtils.clamp(neckT - tNeck, -6, 30) : 0;
    const sh = clavLen > 0.02 ? Math.asin(THREE.MathUtils.clamp((drop - rest.drop) / clavLen, 0, 0.26)) : 0;
    const psi = THREE.MathUtils.clamp(t.gaze - (g2 + chi), -30, 28);
    fix[k] = { r, chi: chi * DEG, sh, psi: psi * DEG, phi: acc * DEG };
    res[k] = { lean: lean / n1, gaze: gaze / n1, seg: seg.map(v => +v.toFixed(1)), neck: +neckT.toFixed(1), drop: +drop.toFixed(3), restDrop: +rest.drop.toFixed(3), restNeck: +rest.neckTilt.toFixed(1) };
  }
  return { measured: res, fix, tNeck: THREE.MathUtils.clamp(rest.neckTilt, 3, 10), restDrop: rest.drop, clavLen };
}

function retargetFor(targetScene, profKey, opts) {
  if (!SRC) return null;
  if (cache.has(targetScene)) return cache.get(targetScene);
  const T = targetRest(targetScene, PROFILES[profKey]);
  if (!T) { cache.set(targetScene, null); return null; }
  const out = {};
  const keys = Object.keys(ALL_DEFS).filter(k => SRC[k] && !ALL_DEFS[k].combat);
  const _t0 = performance.now(), per = {};
  for (const k of keys) {
    const t1 = performance.now();
    try { out[k] = retargetClip(k, T, opts); }
    catch (err) { if (!ALL_DEFS[k].oneShot) throw err; console.warn('hero action retarget failed', k, err); }
    per[k] = Math.round(performance.now() - t1);
  }
  const _t1 = performance.now();
  groundFix(out, T, targetScene, keys.filter(k => out[k] && !ALL_DEFS[k].gesture));
  const _t2 = performance.now();
  contactCurves(out, T, targetScene);
  const _t3 = performance.now();
  out.posture = postureCalib(out, T, targetScene);
  const _t4 = performance.now();
  (globalThis.__rtTiming || (globalThis.__rtTiming = [])).push({ prof: profKey, clips: Math.round(_t1 - _t0), groundFix: Math.round(_t2 - _t1), contact: Math.round(_t3 - _t2), posture: Math.round(_t4 - _t3),
    top: Object.entries(per).sort((a, b) => b[1] - a[1]).slice(0, 5) });
  out.T = T;
  out.info = { profile: profKey, hipH: T.hipH, ratio: T.hipH / sampleSource('idle').hipH,
    contact: Object.fromEntries(['walk', 'run'].filter(k => out[k] && out[k].contact).map(k => [k, Object.fromEntries(['L', 'R'].map(s => [s, Array.from(out[k].contact[s]).join('')]))])),
    groundLift: Object.fromEntries(Object.keys(LOCOMOTION).map(k => [k, +out[k].groundLift.toFixed(4)])),
    posture: out.posture && Object.fromEntries(Object.entries(out.posture.measured).map(([k, m]) =>
      [k, { lean: +m.lean.toFixed(1), gaze: +m.gaze.toFixed(1), seg: m.seg, neck: m.neck }])) };
  cache.set(targetScene, out);
  return out;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// 步频上限：再快就让脚轻微滑步，不让腿抡成风车
const MAX_RATE = 2.6;
const STOP_ARM_SPEED = 0.8;    // m/s，超过此速度后才跟踪下一次停步
const STOP_ENTER_SPEED = 0.25; // m/s，降到此速度以下时选定双脚支撑相位
const STOP_SETTLE_TIME = 0.12; // 秒，步频与剩余相位差的指数衰减时间常数

// model: bindScanned 克隆出来的主角；targetScene: 原始 glb 场景（静止姿态）
// profKey: 'mixamo' | 'scan'；opts.armDamp: 0..1，手臂动作幅度（口袋造型用）
export function createHeroMotion(model, targetScene, profKey, opts = {}) {
  const R = retargetFor(targetScene, profKey, opts);
  if (!R) return null;
  // 步幅是在原始模型尺寸下量的；bindScanned 可能把模型整体缩放过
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
  // 单次动作
  const one = {};
  for (const def of [...HERO_ACTIONS, ...BODY_POSES]) {
    if (!R[def.id]) continue;
    const a = mixer.clipAction(R[def.id].clip);
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    one[def.id] = a;
  }
  let cur = null, curId = null, curT = 0, aw = 0, leaving = false, holdCur = false, fadeIn = 9;
  // 动作换动作时，上一个不立刻停：带着当时的权重淡出（原来 cur.stop() 会让姿势一帧跳过去）
  let prev = null, prevW = 0;
  const FADE_OUT = 0.35;
  const stopAction = () => { if (cur) cur.stop(); cur = null; curId = null; aw = 0; leaving = false; holdCur = false; };
  // 上半身叠加姿态：单独一个 mixer，只含上半身旋转轨道；先让主 mixer 写出走跑
  // 姿态，记下来，再让叠加 mixer 覆盖上半身，最后按权重从走跑姿态 slerp 过去
  const ovMixer = new THREE.AnimationMixer(model);
  const ovActs = {}, ovBones = {};
  for (const def of POWER_POSES) {
    if (!R[def.id]) continue;
    // overlay loop: find the window whose first/last pose are closest, spread the residual over it, play with LoopRepeat
    const srcTracks = R[def.id].clip.tracks.filter(t => t.name.endsWith('.quaternion') && !OVERLAY_EXCLUDE.test(t.name.split('.')[0]));
    let maxRes = 0; const sw = seamWindow(srcTracks), bi = sw[0], bj = sw[1];
    const seamed = srcTracks.map(t => {
      const cnt = bj - bi + 1, vals = t.values.slice(bi * 4, (bj + 1) * 4), times = t.times.slice(bi, bj + 1).map(x => x - t.times[bi]);
      if (cnt < 3) return t;
      const q0 = new THREE.Quaternion().fromArray(vals, 0), qN = new THREE.Quaternion().fromArray(vals, (cnt - 1) * 4);
      const resid = q0.clone().multiply(qN.clone().invert());
      maxRes = Math.max(maxRes, 2 * Math.acos(Math.min(1, Math.abs(resid.w))));
      for (let k = 0; k < cnt; k++) {
        const qk = new THREE.Quaternion().fromArray(vals, k * 4);
        new THREE.Quaternion().slerp(resid, k / (cnt - 1)).multiply(qk).normalize().toArray(vals, k * 4);
      }
      return new THREE.QuaternionKeyframeTrack(t.name, times, vals);
    });
    const seamOK = maxRes < 0.35;
    console.info('overlay seam', def.id, 'maxResidual(rad)=' + maxRes.toFixed(3), seamOK ? 'LoopRepeat' : 'PingPong');
    const clip = new THREE.AnimationClip('ov_' + def.id, seamOK ? -1 : R[def.id].dur, seamOK ? seamed : srcTracks);
    const a = ovMixer.clipAction(clip);
    a.setLoop(seamOK ? THREE.LoopRepeat : THREE.LoopPingPong, Infinity);
    const tracks = srcTracks;
    ovActs[def.id] = a;
    ovBones[def.id] = tracks.map(t => model.getObjectByName(t.name.split('.')[0])).filter(Boolean);
  }
  let ovId = null, ovW = 0, ovTarget = 0, ovNext = null;
  // 停叠加动作：叠加层有自己的 mixer，停掉后 three.js 会把这个 mixer 记下的旧姿势写回骨骼（restoreOriginalState），
  // 那一帧上半身跳回去。停之前记下当前值、停完写回
  const ovStop = id => { const a = ovActs[id]; if (!a) return; const bs = ovBones[id], keep = bs.map(b => b.quaternion.clone()); a.stop(); for (let i = 0; i < bs.length; i++) bs[i].quaternion.copy(keep[i]); };
  const ovSaved = [];
  // 体态校正用到的骨（克隆出来的模型里按名字找）
  const T = R.T, RR = T.roles;
  const MB = {};
  for (const n of [RR.hips, RR.head, RR.neck, RR.thighL, RR.thighR, RR.armL, RR.armR, RR.footL, RR.footR, ...(RR.spine || [])]) {
    const b = n && model.getObjectByName(n);
    if (b) MB[n] = b;
  }
  const spineChain = (RR.spine || []).map(n => MB[n]).filter(Boolean);
  const neckB = MB[RR.neck], headB = MB[RR.head];
  const postureOk = !!(R.posture && spineChain.length && headB && MB[RR.thighL] && MB[RR.thighR] && MB[RR.armL] && MB[RR.armR]);
  const _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _ax = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0), _lat = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
  // 绕世界空间轴转一根骨（连带它的子骨）：local' = parent⁻¹ · R · parent · local
  const rotWorld = (bone, axis, angle) => {
    if (!bone || !angle) return;
    bone.parent.getWorldQuaternion(_pq);
    _ax.copy(axis).applyQuaternion(_pq.clone().invert());
    _rq.setFromAxisAngle(_ax, angle);
    bone.quaternion.premultiply(_rq);
    bone.updateMatrixWorld(true);
  };
  let postureOn = true;
  const getMB = n => n && MB[n];
  const _f = { r: [0, 0, 0], chi: 0, sh: 0, psi: 0 };
  const _rq0 = new THREE.Quaternion();
  const GAZE_BAND = 5;          // 度：视线在目标 ±5° 以内不管（保留动作本身的抬头低头）
  const applyPosture = (k) => {
    if (!postureOk || !postureOn || k <= 0) return;
    const PD = R.posture, F = PD.fix;
    _f.r.fill(0); _f.chi = 0; _f.sh = 0; _f.psi = 0;
    let tg = 0;
    for (const n of ['idle', 'walk', 'run']) if (F[n]) {
      const f = F[n], wn = w[n];
      for (let i = 0; i < _f.r.length; i++) _f.r[i] += (f.r[i] || 0) * wn;
      tg += POSTURE_TARGET[n].gaze * wn;
    }
    model.updateMatrixWorld(true);
    // 1) 腰 → 胸 → 上背逐节扳直（标定出来的平均偏差）
    applyFixTo(T, getMB, _f, k);
    // 2) 按这一帧的实际姿态：脖子前探多了就竖回来，肩膀塌了就抬回静止姿态的高度（闭环，不会过头）
    const e = postureExtra(T, getMB);
    _f.r.fill(0);
    _f.chi = THREE.MathUtils.clamp(e.neckTilt - PD.tNeck, -6, 30) * DEG;
    _f.sh = PD.clavLen > 0.02 ? Math.asin(THREE.MathUtils.clamp((e.drop - PD.restDrop) / PD.clavLen, 0, 0.26)) : 0;
    applyFixTo(T, getMB, _f, k);
    // 3) 视线：超出目标 ±5° 的部分才扳回来
    const g = postureOf(T, MB, T.rest[RR.head].q, model.getWorldQuaternion(_rq0)).gaze;
    let fixG = 0;
    if (g < tg - GAZE_BAND) fixG = tg - GAZE_BAND - g; else if (g > tg + GAZE_BAND) fixG = tg + GAZE_BAND - g;
    if (fixG) { _f.chi = 0; _f.sh = 0; _f.psi = THREE.MathUtils.clamp(fixG, -30, 28) * DEG; applyFixTo(T, getMB, _f, k); _f.psi = 0; }
  };
  const combat = {};
  let combatCur = null, combatPrev = null, combatFade = 1, combatPrevWeight = 0;
  const combatTip = new THREE.Vector3(), combatFrom = new THREE.Vector3(), combatRoot = new THREE.Vector3();
  const w = { idle: 1, walk: 0, run: 0 };
  let phase = 0;
  let stopArmed = false, stopPhase = null, stopRateScale = 1;
  // 路人不能所有人同一拍晃：待机和步态从随机相位开始
  if (opts.randomPhase) { acts.idle.time = Math.random() * R.idle.dur; phase = Math.random(); }
  // 程序化层：锁脚 IK / 倾斜 / 呼吸换重心 / 看向 / 说话手势（motion-life.js）
  let life = null;
  try {
    life = createLife(model, targetScene, T, R, { gestures: GESTURES.filter(g => R[g.id]), stances: STANCES.filter(s => R[s.id]).map(s => s.id) },
      { groundY: opts.groundY });
    if (!life.ok) life = null;
  } catch (err) { console.warn('motion life failed', err); life = null; }
  const lifeSt = { speed: 0, w, phase: 0, aw: 0, ovW: 0 };
  // ---- 音频驱动说话手势（talk-gesture.js）：开放世界主角有配音的台词，手势 / 点头 / 眼神跟着声音走
  //   懒建立：第一次要用才 attachTalkGesture；骨架不合（null）记住不再试，退回 motion-life 文字节奏手势
  //   只有 setVoiceIdentity(名字) 过的 motion 才订阅配音通知（game.js 主角）；NPC / levelkit 演员从不设 → 不订阅、零开销
  let tg = null, tgTried = false, tgPending = false, tgPendT = 0, tgEl = null, tgTok = null, tgText = '', tgBusy = '', tgUntil = 0;
  let boundFace = null, boundMouth = null, voiceName = null, voiceLook = null, voiceUnsub = null, lastGateBad = false;
  const talkActor = { get motion() { return { life }; }, get faceLife() { return boundFace; }, get mouth() { return boundMouth; } };
  const ensureTG = () => {
    if (tg || tgTried) return tg;
    tgTried = true;
    try { tg = attachTalkGesture(model, talkActor) || null; } catch (err) { console.warn('talk gesture attach failed', err); tg = null; }
    return tg;
  };
  const tgBusyNow = () => tgPending || !!(tg && tg.active);
  // 收手：talk-gesture.stop() 清 audioGest / 眼神 drive / 下巴；分析中的那句也作废（内部 token）
  const stopTalkG = () => {
    tgTok = null; tgPending = false; tgEl = null;
    if (tg) tg.stop();
    if (life) life.audioGest = false;
  };
  // 音频手势起不来（分析失败 / 被拦自动播放）：放开 audioGest，剩下的时间补文字节奏手势兜底
  const fallbackText = () => {
    tgTok = null; tgPending = false; tgEl = null;
    if (!life) return;
    life.audioGest = false;
    const rem = (tgUntil - Date.now()) / 1000;
    if (rem > 0.6) life.talk(rem, tgText, { busy: tgBusy });
  };
  // 时钟同 levelkit：播放中跟音频走；自然播完 null（继续按帧收手）；中途被停 NaN（收手）
  const clockOf = el => () => (el.ended ? null : el.paused ? NaN : el.currentTime);
  // v: { url, text, el, sec }（voice-over 的 onVoice 起播事件）
  const startAudio = (v, o = {}) => {
    if (!v || !v.url || !v.el || !life) return false;
    if ((o.busy || '') === 'b' || lastGateBad) return false;   // 双手拿着东西 / 正在走跑打斗：不起音频手势
    const g = ensureTG(); if (!g) return false;
    const el = v.el, my = tgTok = {};
    tgPending = true; tgPendT = 0; tgEl = el; tgText = v.text || ''; tgBusy = o.busy || '';
    tgUntil = Date.now() + (v.sec > 0 ? v.sec : 3) * 1000;
    life.audioGest = true;
    const look = o.look || voiceLook || null;
    // t 用 getter：分析完 start 时才读，从当前播放位置接上
    g.startFromVoice(v.url, tgText, { get t() { return el.currentTime || 0; }, clock: clockOf(el), look })
      .then(plan => {
        if (tgTok !== my) return;
        if (!plan) { fallbackText(); return; }
        if (el.paused && !el.ended) { g.stop(); fallbackText(); return; }   // 已经被按掉 / 浏览器拦了自动播放
        tgPending = false;
      })
      .catch(() => { if (tgTok === my) { if (tg) tg.stop(); fallbackText(); } });
    return true;
  };
  let seatLift = 0;   // 坐姿抬高（米）：椅子比素材的椅子高时，胯抬起来、脚 IK 钉在地上（motion-life）
  let fromSit = false;
  let startFoot = Math.random() < 0.5, strideK = 1;
  return {
    prepareCombat() {
      for (const id in COMBAT_CLIPS) {
        const key = 'c_' + id, def = COMBAT_CLIPS[id];
        if (combat[id] || !SRC[key]) continue;
        if (!R[key]) {
          R[key] = retargetClip(key, T, opts);
          if (id !== 'fall') groundFix(R, T, targetScene, [key]);
        }
        const data = R[key];
        const action = mixer.clipAction(data.clip);
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.timeScale = 0;
        combat[id] = { action, data, def };
      }
    },
    combatRoot(id, time, out) {
      const data = combat[id]?.data;
      const track = data?.rootMotion;
      if (!track) return out.set(0, 0, 0);
      const last = track.length / 2 - 1;
      const frame = Math.max(0, Math.min(last, time * FPS));
      const i = Math.floor(frame), next = Math.min(i + 1, last), t = frame - i;
      const x = THREE.MathUtils.lerp(track[2 * i], track[2 * next], t);
      const z = THREE.MathUtils.lerp(track[2 * i + 1], track[2 * next + 1], t);
      return out.set(x * scale, 0, z * scale);
    },
    // Sample endpoints on the retargeted skeleton once per model. Points are
    // expressed in the actor's +Z-forward space, in metres above its feet.
    combatMarker(id) {
      const item = combat[id];
      if (!item?.def.limb) return null;
      if (item.data.marker?.scale === scale) return item.data.marker;
      const { def, data } = item;
      const role = def.limb, right = role.endsWith('R'), foot = role.startsWith('toe');
      const s = right ? 'r' : 'l', side = right ? 'Right' : 'Left';
      const tipName = foot ? RR[role] : (profKey === 'mixamo' ? `mixamorig${side}Hand` : `hand_${s}`);
      const fromName = foot ? RR[right ? 'footR' : 'footL']
        : (profKey === 'mixamo' ? `mixamorig${side}ForeArm` : `lowerarm_${s}`);
      const tip = T.bones[tipName], from = T.bones[fromName];
      if (!tip || !from) return null;
      const probe = new THREE.AnimationMixer(targetScene), action = probe.clipAction(data.clip).play();
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      const time = (def.contact - def.loop[0]) / FPS;
      probe.setTime(time);
      tip.getWorldPosition(combatTip);
      from.getWorldPosition(combatFrom);
      combatTip.addScaledVector(combatFrom.sub(combatTip).normalize(), -(foot ? 0.045 : 0.074) / scale);
      // Original model-space origin may be above the feet (Uthana scans).
      combatFrom.copy(T.rest[RR.hips].p);
      const y0 = Math.min(T.rest[RR.toeL].p.dot(T.basis.up), T.rest[RR.toeR].p.dot(T.basis.up));
      const x = -combatTip.clone().sub(combatFrom).dot(T.basis.lat) * scale;
      const z = combatTip.clone().sub(combatFrom).dot(T.basis.fwd) * scale;
      const y = (combatTip.dot(T.basis.up) - y0) * scale;
      action.stop();
      probe.uncacheRoot(targetScene);
      this.combatRoot(id, time, combatRoot);
      return (data.marker = { x: x + combatRoot.x, y, z: z + combatRoot.z, time, frame: def.contact, scale });
    },
    combatPose(id, time = 0) {
      const next = (id && combat[id]) || null;
      if (next !== combatCur) {
        if (combatPrev && combatPrev !== next) combatPrev.action.stop();
        combatPrevWeight = combatCur ? combatFade : 0;
        combatPrev = combatCur;
        combatCur = next;
        combatFade = 0;
        if (next) {
          if (cur) stopAction();
          next.action.reset().setEffectiveWeight(0).play();
        }
      }
      if (next) next.action.time = THREE.MathUtils.clamp(time, 0, next.data.dur);
    },
    get combatPlaying() { return combatCur?.action.getClip().name || null; },
    mixer, info: { ...R.info, walk: { speed: R.walk.speed * scale, dur: R.walk.dur, footSpeed: (R.walk.footSpeed || 0) * scale }, run: { speed: R.run.speed * scale, dur: R.run.dur, footSpeed: (R.run.footSpeed || 0) * scale } },
    // ---- 程序化层的接口（没有时都是空操作）
    // lookAt(Vector3 | Object3D | (out)=>Vector3 | null, { hold, delay, weight })：头 / 脖子 / 胸看过去（有转动限制和平滑）
    lookAt(target, o) { if (life) life.lookAt(target, o); return this; },
    // talk(秒, 台词)：按台词标点节奏触发手势、头随音节点；o.busy = 'r' | 'l' | 'b' 手里拿着东西的那只手不比划
    // o.audio = true：这句有配音（音频手势由 setVoiceIdentity 的起播通知启动，这里先压住文字手势）；o.voice = { url, text, el }：直接按这段音频起手势
    //   没配音：照旧文字节奏手势，上一句残留的音频手势收掉；o.busy === 'b' 双手忙不起音频手势
    talk(sec, text, o) {
      o = o || {};
      const v = o.voice && o.voice.url && o.voice.el ? o.voice : null;
      const audio = !!life && !!(o.audio || v) && o.busy !== 'b';
      if (!audio) { if (tgBusyNow()) stopTalkG(); if (life) life.talk(sec, text, { ...o, audio: false }); return this; }
      if (v) startAudio({ ...v, text: v.text || text, sec: v.sec || sec }, o);
      // 音频手势起不来（骨架不合 / 正在走跑 / 没收到起播）：文字手势兜底，不让 audioGest 卡在 true
      if (!tgBusyNow()) { life.audioGest = false; life.talk(sec, text, { ...o, audio: false }); return this; }
      life.talk(sec, text, { ...o, audio: true });
      tgUntil = Date.now() + sec * 1000; tgText = text || tgText; tgBusy = o.busy || '';
      return this;
    },
    // game.js：faceLife 建好后绑上（talk-gesture 驱动眼神 / 眨眼）；levelkit 不调，不受影响
    bindFace(faceLife, mouth = null) { boundFace = faceLife || null; boundMouth = mouth || null; return this; },
    // 说话人名字：懒订阅配音通知；name = null 退订并收手
    setVoiceIdentity(name, lookFn = null) {
      if (!name) { if (voiceUnsub) { voiceUnsub(); voiceUnsub = null; } voiceName = null; voiceLook = null; stopTalkG(); return this; }
      voiceName = name; voiceLook = lookFn || null;
      if (!voiceUnsub) voiceUnsub = onVoice(ev => {
        if (!ev || !voiceName) return;
        if (ev.type === 'start' && ev.who === voiceName) startAudio(ev);
        else if (tgBusyNow()) stopTalkG();   // 别人开口 / 停播：主角收手
      });
      return this;
    },
    stopTalk() { stopTalkG(); return this; },
    get talkGestureActive() { return !!(tg && tg.active); },
    get talkGestureBusy() { return tgBusyNow(); },
    get talkDebug() { return { has: !!tg, tried: tgTried, active: !!(tg && tg.active), pending: tgPending, identity: voiceName, audioGest: !!(life && life.audioGest), gateBad: lastGateBad }; },
    // listen(说话人的头位置, 秒)：看着说话的人，偶尔点头、换重心、抱臂
    listen(target, sec, o) { if (life) life.listen(target, sec, o); return this; },
    convLookAt(target, sec) { if (life) life.convLookAt(target, sec); return this; },
    nod(n, at, amp) { if (life) life.nod(n, at, amp); return this; },
    gesture(id, amp, rate) { return life ? life.gesture(id, amp, rate) : false; },
    setStance(id, amp) { return life ? life.setStance(id, amp) : false; },
    get gestures() { return GESTURES.filter(g => R[g.id]).map(g => g.id); },
    get life() { return life; },
    get lifeDebug() { return life ? { ...life.debug, phase: +phase.toFixed(3), strideK: +strideK.toFixed(2) } : null; },
    set headLife(v) { if (life) life.headLife = !!v; },
    // 主角：头顺着镜头方向看（第三人称自由走动时由游戏每帧设置）
    set camLook(v) { if (life) life.camLook = !!v; },
    set ikOn(v) { if (life) life.ikOn = !!v; },
    // 测试：关掉 / 打开体态校正，量当前姿态
    set postureOn(v) { postureOn = !!v; },
    get postureOn() { return postureOn; },
    get postureData() { return R.posture; },
    measure() {
      if (!postureOk) return null;
      model.updateMatrixWorld(true);
      const p = postureOf(T, MB, T.rest[RR.head].q, model.getWorldQuaternion(new THREE.Quaternion()));
      return { lean: +p.lean.toFixed(1), gaze: +p.gaze.toFixed(1), ahead: +p.ahead.toFixed(3) };
    },
    actions: HERO_ACTIONS.map(d => ({ id: d.id, name: d.name, ok: !!one[d.id], dur: R[d.id] ? R[d.id].dur : 0 })),
    // 单次动作在原素材里前进了多少米（播放时被扣掉了，需要的话由调用方把人往前挪）
    travelOf(id) { return R[id] ? R[id].speed * R[id].dur * scale : 0; },
    durOf(id) { return R[id] ? R[id].dur : 0; },
    get playing() { return leaving ? null : curId; },
    get weights() { return { ...w, action: aw }; },
    // 手够东西（motion-life 的两段骨 IK）：reach('L' | 'R' | 'auto', 目标, { dur, lean, keepRot })；目标传 null 放开
    reach(side, target, o) { return life ? life.reach(side, target, o) : false; },
    // 坐着时胯抬高 h 米（0 关掉）；只对 sit 生效，起身时自动放掉
    seatLift(h) { seatLift = Math.max(0, +h || 0); },
    // hold=true：一直保持（坐着），不会因为播完或走动自动淡出，cancel() 才放开；
    // instant=true：权重直接到 1（开场时人已经坐在椅子上，不要看到“坐下去”的过程）
    // fade=秒：淡入时间（默认约 0.25 s；拿起电话 / 对讲机这种抬手动作给慢一点）
    play(id, opts = {}) {
      if (!one[id]) return false;
      // 已经在保持同一个姿势（坐着、拿着电话）：不要 reset 回第一帧（会一帧跳回去）
      if (cur === one[id] && holdCur && opts.hold && !leaving) { if (opts.rate != null) cur.timeScale = opts.rate; return true; }
      if (cur && cur !== one[id]) {
        if (prev && prev !== one[id]) prev.stop();
        if (aw > 0.02 && !opts.instant) { prev = cur; prevW = aw; aw = 0; } else { cur.stop(); }
      }
      if (prev === one[id]) { prev = null; prevW = 0; }
      // 从坐姿起身：坐姿抬高（seatLift）跟着起身动作的前半段慢慢放掉（原来一起身就按 0.3 s 放掉，起身头几帧胯陷进椅面）
      fromSit = id === 'stand_up' && curId === 'sit';
      cur = one[id]; curId = id; curT = 0; leaving = false; holdCur = !!opts.hold;
      fadeIn = opts.fade ? 2.5 / opts.fade : 9;
      if (opts.instant) { aw = 1; if (prev) { prev.stop(); prev = null; prevW = 0; } }
      // loop=true：整段循环（骑车蹬踏）；hold 默认来回播（坐着的微动）
      cur.setLoop(holdCur ? (opts.loop ? THREE.LoopRepeat : THREE.LoopPingPong) : THREE.LoopOnce, holdCur ? Infinity : 1);
      cur.reset(); cur.setEffectiveWeight(aw); cur.play();
      if (opts.rate != null) cur.timeScale = opts.rate; else cur.timeScale = 1;
      return true;
    },
    // 骑车时按车速调蹬踏快慢
    setRate(r) { if (cur) cur.timeScale = r; },
    cancel() { if (cur) leaving = true; },
    // 上半身叠加：setOverlay('tk_hold') 淡入，setOverlay(null) 淡出
    setOverlay(id) {
      if (id && !ovActs[id]) return false;
      // 已经叠着另一个姿态、权重还不小：先淡出再换（原来当场 stop 旧的、新的直接顶上，手臂一帧跳 90°）
      if (id && ovId && id !== ovId && ovW > 0.05) { ovNext = id; ovTarget = 0; return true; }
      ovNext = null;
      if (id && id !== ovId) {
        if (ovId && ovActs[ovId]) ovStop(ovId);
        ovId = id; ovActs[id].reset().play();
      }
      ovTarget = id ? 1 : 0;
      return true;
    },
    get overlay() { return ovNext || (ovTarget > 0 ? ovId : null); },
    get overlayWeight() { return ovW; },
    update(dt, speed, fighting = false) {
      const s = Math.abs(speed || 0);
      // 动作权重：淡入 → 保持 → 结尾前淡出；一走动就淡出取消
      if (cur) {
        curT += dt;
        if (s > 0.6 && !holdCur) leaving = true;
        const fo = THREE.MathUtils.clamp(R[curId].dur * 0.12, 0.3, 0.6); if (!holdCur && curT > R[curId].dur - fo) leaving = true;
        const target = leaving ? 0 : 1;
        aw += (target - aw) * Math.min(1, dt * (leaving ? (!holdCur && s <= 0.6 ? 2.5 / fo : 7) : fadeIn));
        if (leaving && aw < 0.02) stopAction();
      }
      if (prev) {
        prevW += (0 - prevW) * Math.min(1, dt * Math.min(9, fadeIn));   // 上一个动作淡出和新动作淡入同速（新动作淡入慢时不让待机姿势插进来，蹲着的人不会一下子弹起来）
        if (prevW < 0.02) { prev.stop(); prev = null; prevW = 0; } else prev.setEffectiveWeight(prevW);
      }
      const busy = Math.min(1, aw + prevW);
      // 走 → 跑的混合区间：慢走（默认 1.7 m/s）几乎纯走路动画，按住 Shift 才是跑步
      // 起步：从站着开始走时步态相位从“双脚着地、一只脚在前”起，第一步由后脚迈出
      // （站着时双脚被锁在地上，后脚抬起前不会被拖着滑）
      if (w.idle > 0.92 && s > 0.12 && lifeSt.speed <= 0.12) {
        // 哪只脚在后面就让它先离地：相位放到后脚“离地”那一帧之前一点（着地曲线里 1→0 的位置）
        const back = life && life.backFoot ? life.backFoot() : (startFoot ? 'L' : 'R');
        const c = R.walk.contact && R.walk.contact[back];
        if (c) { const N = c.length; let i0 = -1; for (let i = 0; i < N; i++) if (c[i] && !c[(i + 1) % N]) { i0 = i; break; } phase = i0 >= 0 ? ((i0 - 1 + N) % N) / N : (back === 'L' ? 0.5 : 0); }
        else phase = startFoot ? 0.5 : 0.0;
        startFoot = !startFoot;
      }
      const loco = smooth(0.15, 0.9, s);
      const r = smooth(2.2, 4.4, s);
      // 幀率無關指數平滑：k = 1 - exp(-dt / tau)（原 k = min(1, dt*9) 隨幀率變化，連續極限 tau = 1/9 ≈ 0.11s）
      // LOCO_TAU = 0.11s：站 ↔ 走（運動總權重 walk+run）平滑時間常數，等效原手感
      // GAIT_TAU = 0.16s：走 ↔ 跑（運動內跑步佔比 run/(walk+run)）平滑時間常數，略慢一點
      const LOCO_TAU = 0.11, GAIT_TAU = 0.16;
      const kLoco = 1 - Math.exp(-dt / LOCO_TAU);
      const kGait = 1 - Math.exp(-dt / GAIT_TAU);
      const lw0 = w.walk + w.run;
      const br0 = lw0 > 1e-4 ? w.run / lw0 : r;
      const lwN = lw0 + (loco - lw0) * kLoco;
      const brN = br0 + (r - br0) * kGait;
      w.idle = 1 - lwN;
      w.walk = lwN * (1 - brN);
      w.run = lwN * brN;
      const sum = w.idle + w.walk + w.run;
      w.idle /= sum || 1;
      w.walk /= sum || 1;
      w.run /= sum || 1;
      // 混合步幅 → 每秒步态周期数 = 速度 / 步幅（脚底不打滑的播放速度）
      const lw = w.walk + w.run;
      const br = lw > 1e-4 ? w.run / lw : r;
      const stride = ((R.walk.footStride || R.walk.stride) * (1 - br) + (R.run.footStride || R.run.stride) * br) * scale;
      const natural = 1 / (R.walk.dur * (1 - br) + R.run.dur * br);
      // 比素材快的时候：一半靠加大步幅（程序化层把脚在前后方向拉远），一半靠加快步频
      const kT = life && life.warpOK ? THREE.MathUtils.clamp(Math.sqrt(s / Math.max(stride * natural, 1e-3)), 1, 1.3) : 1;
      strideK += (kT - strideK) * Math.min(1, dt * 6);
      lifeSt.strideK = strideK;
      const rate = fighting ? s / Math.max(stride, 1e-3)
        : Math.min(Math.max(s / Math.max(stride * strideK, 1e-3) * (life ? life.rateAdj : 1), natural * 0.55), natural * MAX_RATE);
      if (s > STOP_ARM_SPEED) stopArmed = true;
      if (s > lifeSt.speed) {
        stopPhase = null; // 速度回升的这一帧就恢复正常步频
      } else if (stopArmed && s < STOP_ENTER_SPEED) {
        stopPhase = Math.round(phase * 2) / 2; // 最近的半周期支撑点，1 与 0 重合
        stopArmed = false;
        stopRateScale = 1;
      }
      let step = rate * dt * (speed < 0 ? -1 : 1);
      if (stopPhase !== null) {
        const decay = Math.exp(-dt / STOP_SETTLE_TIME);
        stopRateScale *= decay;
        const gap = stopPhase - phase;
        const toSupport = gap - Math.round(gap); // 跨过 0/1 时也沿最短方向收脚
        // 衰减后的步频只推进到支撑点，剩下的距离平滑收拢。
        const advance = THREE.MathUtils.clamp(step * stopRateScale, Math.min(0, toSupport), Math.max(0, toSupport));
        step = THREE.MathUtils.lerp(advance, toSupport, 1 - decay);
      }
      phase = (phase + step + 1) % 1;
      acts.walk.time = phase * R.walk.dur;
      acts.run.time = phase * R.run.dur;
      combatFade = Math.min(1, combatFade + dt / 0.15);
      const cw = combatCur ? combatFade : 0;
      const pw = combatPrev ? (1 - combatFade) * combatPrevWeight : 0;
      if (combatPrev) {
        if (pw > 0) combatPrev.action.setEffectiveWeight(pw);
        else { combatPrev.action.stop(); combatPrev = null; }
      }
      if (combatCur) combatCur.action.setEffectiveWeight(cw);
      const base = (1 - busy) * (1 - cw - pw);
      for (const n in w) acts[n].setEffectiveWeight(w[n] * base);
      if (cur) cur.setEffectiveWeight(aw * (1 - cw - pw));
      if (life) life.pre();
      mixer.update(dt);
      // 说话手势 gate：打斗 / 战斗动作 / 走跑 / 单次动作 / 上半身叠加（念力、举枪、手电）抢手臂时，音频手势收手、也不新起
      lastGateBad = !!(fighting || cw + pw > 0.02 || s > 0.6 || aw + prevW > 0.25 || ovW > 0.25);
      if (lastGateBad && tgBusyNow()) stopTalkG();
      if (fighting || cw + pw > 0) {
        if (tgBusyNow()) stopTalkG();   // 全身战斗动作接管：先收手再 return
        // Full-body fight clips own the pose. Retargeted stride drives the
        // locomotion phase and avoids incidental gesture and IK work here.
        lifeSt.speed = s;
        return;
      }
      lifeSt.speed = s; lifeSt.phase = phase; lifeSt.aw = aw; lifeSt.ovW = ovW;
      lifeSt.seatW = curId === 'sit' && !leaving ? aw : 0; lifeSt.seatLift = seatLift;
      // 起身：前 55% 里抬高量按动作进度放掉；脚钉在起身前的位置（standing），身体从脚上方站起来，不在地上蹭
      const sp = curId === 'stand_up' && R.stand_up ? curT / R.stand_up.dur : 1;
      lifeSt.liftW = curId === 'sit' ? (leaving ? 0 : aw) : fromSit && curId === 'stand_up' ? Math.min(1, aw + prevW) * (1 - smooth(0.12, 0.55, sp)) : 0;
      lifeSt.standing = leaving ? 0 : curId === 'stand_up' ? 1 : PLANT_ACTS.has(curId) ? 2 : 0;
      // 单次动作 / 坐姿正在淡出（回到站立待机）：程序化层把脚先钉在动作结束时的位置，再按待机踏步收回来
      //   （原来动作和待机两个姿势的脚位置直接混过去，起身、捡完东西那 0.3 s 脚在地上滑 10 cm 左右）
      lifeSt.fading = leaving && aw > 0.02 ? 1 : 0;
      if (life) life.layers(dt, lifeSt);
      ovW += (ovTarget - ovW) * Math.min(1, dt * (ovTarget > ovW ? 7 : ovNext ? 9 : 5));
      if (ovNext && ovW < 0.04) {
        if (ovId && ovActs[ovId]) ovStop(ovId);
        ovId = ovNext; ovNext = null; ovActs[ovId].reset().play(); ovTarget = 1;
      }
      if (ovId && ovW > 0.002) {
        const bs = ovBones[ovId];
        for (let i = 0; i < bs.length; i++) (ovSaved[i] || (ovSaved[i] = new THREE.Quaternion())).copy(bs[i].quaternion);
        ovMixer.update(dt);
        if (ovW < 0.999) for (let i = 0; i < bs.length; i++) bs[i].quaternion.slerpQuaternions(ovSaved[i], bs[i].quaternion.clone(), ovW);
      } else if (ovId && ovTarget === 0) { ovStop(ovId); ovId = null; ovW = 0; }
      // 单次动作（捡东西、拍照……）本身就要弯腰，校正减半；叠加姿态（念力 / 举枪）照常校正
      applyPosture(1 - aw * 0.5);
      // search_ground_v1（跪地搜索）素材重定向后头相对胸口会探得过深（head-chest 竖直分量
      // 实测可低至 0.06-0.19，探针阈值 0.25——其他动作如 pickup 不会跌破），只对这一条动作、
      // 这一帧的头/颈做上限夹紧，不改动画素材本身、不影响任何其他 clip 或角色
      // （严格用 curId==='search' 门控，其余路径完全不执行这段代码）。迭代而不是单次旋转，
      // 保证无论原始低头幅度多深都能收敛到安全线，角度全程限幅，不会单帧转太猛。
      // 参见 tests/node_probe/REPORT.md「改动后复测」一节的量化前后对比。
      if (curId === 'search' && headB && spineChain.length) {
        const chestB2 = spineChain[spineChain.length - 1];
        const SAFE_UP = 0.30; // 留余量，确保稳定 >= 0.25 的探测阈值（含浮点误差）
        const MAX_STEP = 10 * DEG; // 单次迭代最大旋转角，避免瞬间甩头
        for (let iter = 0; iter < 18; iter++) {
          model.updateMatrixWorld(true);
          const hp = wp(headB), cp = wp(chestB2);
          const dist = Math.max(1e-6, hp.distanceTo(cp));
          const upVal = (hp.y - cp.y) / dist;
          if (upVal >= SAFE_UP) break;
          const lat = _lat.copy(wp(MB[RR.thighR] || headB)).sub(wp(MB[RR.thighL] || cp))
            .add(wp(MB[RR.armR] || headB).sub(wp(MB[RR.armL] || cp)));
          lat.addScaledVector(_up, -lat.dot(_up));
          if (lat.lengthSq() < 1e-8) break;
          lat.normalize();
          const deficit = THREE.MathUtils.clamp(SAFE_UP - upVal, 0, 1);
          const angle = THREE.MathUtils.clamp(deficit * 1.6, 0, MAX_STEP);
          if (angle <= 0) break;
          if (neckB) rotWorld(neckB, lat, angle * 0.5);
          rotWorld(headB, lat, angle * 0.5);
        }
      }
      if (life) { lifeSt.ovW = ovW; life.post(dt, lifeSt); }
      if (life && life.hands) life.hands(dt);
      // 音频手势层放最后（叠在动捕 + 程序化层之上；game.js 的 faceLife.update 在这之后，眼睛按转过的头算）
      if (tg) {
        if (tgPending) { tgPendT += dt; if (tgPendT > 2 && tgEl && (tgEl.ended || tgEl.paused)) stopTalkG(); }   // 逾时保护：2 s 还没起来且音频已停
        tg.update(dt);
      }
    },
  };
}
