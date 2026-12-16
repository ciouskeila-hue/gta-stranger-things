// motion-life.js — 动捕之上的程序化“活人”层（每个角色一份，由 hero-motion 的 update 调用）
//
//   脚：两段骨 IK 贴地 / 锁脚（着地相位里脚钉在世界坐标不滑、不陷），胯部随地形和够不着的腿下沉，
//       原地转身时脚一只一只挪过去（转身踏步），起步 / 停步时锁住的脚不被拖着走
//   身体：转弯向弯心侧倾、加速前倾 / 减速后仰（绕着地点整体倾斜），待机时重心左右换腿、呼吸
//   头：看向说话的人 / 兴趣点（转动限制 + 弹簧平滑，脖子 / 胸分担），待机时偶尔四处看看，
//       转身时头先转过去
//   说话：按台词节奏（标点分句）挑手势（上半身叠加层，随机幅度 / 速度、不重复），
//       头随音节轻点、句首加重；听的人看着说话的人、偶尔点头、换重心、抱臂 / 手交叠站着
import * as THREE from './vendor/three.module.min.js';

const DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = x => x * x * (3 - 2 * x);
const dk = (lambda, dt) => 1 - Math.exp(-lambda * dt);
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const rand = (a, b) => a + Math.random() * (b - a);
const UP = new THREE.Vector3(0, 1, 0);

// 相机（可选）：离得远的角色跳过 IK / 看向，省 CPU
let CAM = null;
export function setMotionCamera(cam) { CAM = cam; }
// 全局开关（测试对比用）：import('./hero-motion.js').then(m => m.setMotionLife(false)) 看原始动捕
let LIFE_ON = true;
export function setMotionLife(on) { LIFE_ON = !!on; }
export function motionLifeOn() { return LIFE_ON; }
// 分项开关（改前 / 改后对比截图用：同一机位、同一时刻把某一项关掉再拍一张）。游戏里全开；测试里 window.__lifeFix.seatFeet = false
export const LIFE_FIX = { seatFeet: true, seatHips: true, seatLife: true, grip: true, plant: true, avoid: true, rise: true, stand: true, elbow: true, actPlant: true, standHands: true, actGround: true };
if (typeof window !== 'undefined') window.__lifeFix = LIFE_FIX;
// 留意目标（主角的头）：游戏每帧调用 setMotionAttention(out => Vector3)，超过 0.25 秒没更新就当没有
// （切到序章 / 关卡后不会留着一个过期的目标）
let ATT = null;
const ATT_BOX = { fn: null, at: 0 };
export function setMotionAttention(fn) { if (fn) { ATT_BOX.fn = fn; ATT_BOX.at = performance.now(); ATT = ATT_BOX; } else ATT = null; }

const _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _ax = new THREE.Vector3();
// 绕世界轴转一根骨（连带子骨）：local' = P⁻¹·R·P·local
function rotWorld(bone, axis, angle) {
  if (!bone || !angle) return;
  bone.parent.getWorldQuaternion(_pq).invert();
  _ax.copy(axis).applyQuaternion(_pq).normalize();
  _rq.setFromAxisAngle(_ax, angle);
  bone.quaternion.premultiply(_rq);
  bone.updateMatrixWorld(true);
}
function rotWorldQ(bone, q) {
  bone.parent.getWorldQuaternion(_pq);
  _rq.copy(_pq).invert().multiply(q).multiply(_pq);
  bone.quaternion.premultiply(_rq);
  bone.updateMatrixWorld(true);
}
function setWorldQuat(bone, q) {
  bone.parent.getWorldQuaternion(_pq).invert();
  bone.quaternion.copy(_pq).multiply(q);
  bone.updateMatrixWorld(true);
}
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function moveWorld(bone, delta) {
  const p = bone.parent;
  p.updateWorldMatrix(true, false);
  _o.setFromMatrixPosition(p.matrixWorld);
  p.worldToLocal(_d.copy(_o).add(delta));
  p.worldToLocal(_o);
  bone.position.add(_d.sub(_o));
  bone.updateMatrixWorld(true);
}

// 两段骨 IK：大腿-小腿-脚踝，膝盖保持动画里的弯曲平面
const _h = new THREE.Vector3(), _k = new THREE.Vector3(), _a = new THREE.Vector3(), _t = new THREE.Vector3();
const _u = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion();
function solveLeg(thigh, calf, foot, target, fwd) {
  thigh.getWorldPosition(_h); calf.getWorldPosition(_k); foot.getWorldPosition(_a);
  const la = _h.distanceTo(_k), lb = _k.distanceTo(_a);
  _t.copy(target).sub(_h);
  let d = _t.length();
  const dmax = (la + lb) * 0.9985, dmin = Math.abs(la - lb) + 0.02;
  if (d > dmax) { _t.multiplyScalar(dmax / d); d = dmax; } else if (d < dmin) { _t.multiplyScalar(dmin / Math.max(d, 1e-4)); d = dmin; }
  _u.subVectors(_k, _h).normalize();
  _w.subVectors(_a, _k).normalize();
  const bend = Math.acos(clamp(_u.dot(_w), -1, 1));
  const want = Math.PI - Math.acos(clamp((la * la + lb * lb - d * d) / (2 * la * lb), -1, 1));
  _n.crossVectors(_u, _w);
  if (_n.lengthSq() < 1e-6) _n.crossVectors(fwd, _u);
  if (_n.lengthSq() > 1e-10) rotWorld(calf, _n.normalize(), want - bend);
  foot.getWorldPosition(_a);
  _u.subVectors(_a, _h).normalize();
  _q.setFromUnitVectors(_u, _t.normalize());
  rotWorldQ(thigh, _q);
}

// ---------------------------------------------------------------- 上半身叠加层（手势 / 站姿）
// 主 mixer 写完全身后：记下当前姿态 → 本层 mixer 覆盖 → 按权重（每根骨再乘系数）slerp 回去
class PoseLayer {
  constructor(model, clips, boneFilter, boneW, loop) {
    this.mixer = new THREE.AnimationMixer(model);
    this.acts = {}; this.bones = {}; this.bw = {}; this.dur = {};
    for (const [id, c] of Object.entries(clips)) {
      const tracks = c.clip.tracks.filter(t => t.name.endsWith('.quaternion') && boneFilter(t.name.split('.')[0]));
      if (!tracks.length) continue;
      const a = this.mixer.clipAction(new THREE.AnimationClip('ly_' + id, c.dur, tracks));
      if (loop) a.setLoop(THREE.LoopPingPong, Infinity); else { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.acts[id] = a; this.dur[id] = c.dur;
      const bs = tracks.map(t => model.getObjectByName(t.name.split('.')[0])).filter(Boolean);
      this.bones[id] = bs;
      this.bw[id] = bs.map(b => boneW(b.name));
    }
    this.id = null; this.w = 0; this.target = 0; this.saved = []; this.tmp = new THREE.Quaternion();
    this.rate = 1; this.t = 0; this.release = 0.45; this.inL = 6; this.outL = 4.5;
  }
  has(id) { return !!this.acts[id]; }
  // 停掉本层 mixer 里的动作：three.js 在一根骨不再被任何动作使用时会 restoreOriginalState()，
  // 把这个 mixer 开始用它时记下的旧姿势写回骨骼（那一帧手臂 / 脖子突然跳回几秒前的样子，下一帧又跳回来）。
  // 所以停之前记下当前值、停完写回去
  stopAct(id) {
    const a = this.acts[id], bs = this.bones[id]; if (!a) return;
    const keep = bs.map(b => b.quaternion.clone());
    a.stop();
    for (let i = 0; i < bs.length; i++) bs[i].quaternion.copy(keep[i]);
  }
  // 正在播着另一个（或同一个）手势 / 站姿、权重还不小时：不当场换（会一帧跳到新姿势），
  // 先把当前的快速淡出，淡到几乎为 0 再从头起新的
  start(id, amp = 1, rate = 1, offset = 0) {
    if (!this.acts[id]) return false;
    if (this.id && this.w > 0.05) { this.queued = [id, amp, rate, offset]; this.target = 0; return true; }
    return this.begin(id, amp, rate, offset);
  }
  begin(id, amp, rate, offset) {
    this.queued = null;
    if (this.id && this.id !== id) this.stopAct(this.id);
    this.id = id; this.target = amp; this.rate = rate; this.t = offset;
    const a = this.acts[id]; a.reset(); a.time = offset; a.timeScale = rate; a.setEffectiveWeight(1); a.play();
    return true;
  }
  stop() { this.target = 0; this.queued = null; }
  get busy() { return (!!this.id && this.w > 0.06) || !!this.queued; }
  // gain：外部压低（走路 / 动作 / 超能力姿态时）
  apply(dt, gain, oneShot) {
    if (this.queued && (!this.id || this.w < 0.05)) this.begin(...this.queued);
    if (!this.id) return;
    this.t += dt * this.rate;
    if (oneShot && this.t > this.dur[this.id] - this.release * this.rate) this.target = 0;
    const tg = this.target * gain;
    this.w += (tg - this.w) * dk(tg > this.w ? this.inL : (this.queued ? Math.max(this.outL, 9) : this.outL), dt);
    if (this.target === 0 && this.w < 0.01 && !this.queued) { this.stopAct(this.id); this.id = null; this.w = 0; return; }
    const bs = this.bones[this.id], bw = this.bw[this.id];
    for (let i = 0; i < bs.length; i++) (this.saved[i] || (this.saved[i] = new THREE.Quaternion())).copy(bs[i].quaternion);
    this.mixer.update(dt);
    const w = ease(clamp(this.w, 0, 1));
    for (let i = 0; i < bs.length; i++) {
      this.tmp.copy(bs[i].quaternion);
      bs[i].quaternion.copy(this.saved[i]).slerp(this.tmp, w * bw[i]);
    }
  }
}

// 临界阻尼弹簧（头转动用：起停都有加减速，不会像线性插值那样“机械”）
class Spring {
  constructor(w) { this.x = 0; this.v = 0; this.w = w; }
  step(target, dt) {
    const w = this.w, n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (w * w * (target - this.x) - 2 * w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}

const PUNCT = /[，,。.！!？?、…—；;：:\n]/;
const STRONG = /[！!]/, ASK = /[？?]/;

// ---------------------------------------------------------------- 主体
// model：克隆出来的角色；T：hero-motion 的目标骨架信息；R：重定向结果（clip / contact 曲线）
// targetScene：原始 glb 场景；lib：{ gestures: [{id, hand, kind}], stances: [ids] }
export function createLife(model, targetScene, T, R, lib, opts = {}) {
  const RR = T.roles, get = n => (n ? model.getObjectByName(n) : null);
  const hips = get(RR.hips), head = get(RR.head), neck = get(RR.neck);
  const spine = (RR.spine || []).map(get).filter(Boolean);
  const chest = spine[spine.length - 1] || null;
  // 腿：按源骨名（UE5 Manny）反查目标骨名，找不到就沿父子链
  const rev = {};
  for (const [tn, sn] of Object.entries(T.prof.map)) rev[sn] = tn;
  const leg = s => {
    const foot = get(RR['foot' + s]);
    const calf = get(rev['calf_' + s.toLowerCase()]) || (foot && foot.parent);
    const thigh = get(RR['thigh' + s]) || (calf && calf.parent);
    return foot && calf && thigh ? { s, foot, calf, thigh, lockPos: new THREE.Vector3(), locked: false, lw: 0, lockYaw: 0, drift: 0,
      step: null, anim: new THREE.Vector3(), base: new THREE.Vector3(), tgt: new THREE.Vector3(), q: new THREE.Quaternion(), contact: 1 } : null;
  };
  const legs = [leg('L'), leg('R')].filter(Boolean);
  // 手臂：上臂-前臂-手腕（够东西用的两段骨 IK）
  const armOf = s => {
    const up = get(RR['arm' + s]); if (!up) return null;
    const lo = get(rev['lowerarm_' + s.toLowerCase()]) || up.children.find(c => c.isBone);
    const hd = lo && (get(rev['hand_' + s.toLowerCase()]) || lo.children.find(c => c.isBone));
    return lo && hd ? { s, up, lo, hd, tg: null, w: 0, tw: 0, inT: 0.35, outT: 0.35, lean: 0.4, keepRot: 0.7 } : null;
  };
  const arms = { L: armOf('L'), R: armOf('R') };
  const clavs = [get(RR.armL), get(RR.armR)].map(a => (a && a.parent && a.parent.isBone && /shoulder|clav/i.test(a.parent.name) ? a.parent : null)).filter(Boolean);
  const ok = !!(hips && head && legs.length === 2);
  // 眼球（有眼骨的模型：威尔 / 卢卡斯 / 达斯汀 / 乔伊斯 / 霍普 / 值班副手；麦克的模型没有眼骨）：
  //   看向目标时眼睛先到、头再跟过去（头有弹簧延迟，眼睛几乎是跳过去的）；盯着人时在对方脸上小范围扫视，发呆时幅度大一点。
  //   fwd：静止姿态里“角色正前方”在眼骨局部空间里的方向（和头的 headFwdLocal 一个做法）
  const eyes = [];
  model.traverse(o => { if (o.isBone && /(left|right)eye$|^eye_[lr]$/i.test(o.name) && T.rest[o.name]) eyes.push({ b: o, fwd: T.basis.fwd.clone().applyQuaternion(T.rest[o.name].q.clone().invert()), y: 0, p: 0 }); });
  // 鞋底顶点（坐着贴地用）：第一次需要时在当前（坐着的）姿势里挑蒙皮网格最低 5 cm 的顶点，按离哪只脚骨近分给左右脚，每只最多 120 个
  let soles = null;
  const _sv = new THREE.Vector3();
  const pickSoles = () => {
    const all = []; let lo = Infinity;
    model.updateMatrixWorld(true);
    model.traverse(m => {
      if (!m.isSkinnedMesh || !m.visible || !m.applyBoneTransform) return;
      const P = m.geometry.attributes.position;
      for (let i = 0; i < P.count; i += 3) { _sv.fromBufferAttribute(P, i); m.applyBoneTransform(i, _sv); _sv.applyMatrix4(m.matrixWorld); all.push([m, i, _sv.x, _sv.y, _sv.z]); if (_sv.y < lo) lo = _sv.y; }
    });
    const fp = legs.map(l => l.foot.getWorldPosition(new THREE.Vector3()));
    const out = legs.map(() => []);
    for (const r of all) if (r[3] < lo + 0.05) { const d0 = (r[2] - fp[0].x) ** 2 + (r[4] - fp[0].z) ** 2, d1 = (r[2] - fp[1].x) ** 2 + (r[4] - fp[1].z) ** 2; out[d0 < d1 ? 0 : 1].push([r[0], r[1]]); }
    for (const o of out) while (o.length > 120) o.splice(Math.floor(Math.random() * o.length), 1);
    return out.every(o => o.length) ? out : [];
  };
  const soleLow = k => {
    let lo = Infinity;
    for (const [m, i] of soles[k]) { _sv.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, _sv); _sv.applyMatrix4(m.matrixWorld); if (_sv.y < lo) lo = _sv.y; }
    return lo;
  };
  // 小腿 / 脚的顶点（单次动作贴地用）：蒙皮权重最大的骨是小腿、脚、脚尖的顶点，每条腿最多 90 个
  let shinV = null;
  const pickShins = () => {
    const want = new Map();
    for (const l of legs) { want.set(l.calf, 1); want.set(l.foot, 1); for (const c of l.foot.children) if (c.isBone) want.set(c, 1); }
    const out = [];
    model.traverse(m => {
      if (!m.isSkinnedMesh || !m.visible || !m.applyBoneTransform || !m.skeleton) return;
      const SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight, P = m.geometry.attributes.position;
      if (!SI || !SW) return;
      for (let i = 0; i < P.count; i += 3) {
        let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; bi = SI.getComponent(i, k); } }
        if (want.has(m.skeleton.bones[bi])) out.push([m, i]);
      }
    });
    while (out.length > 180) out.splice(Math.floor(Math.random() * out.length), 1);
    return out;
  };
  // 小腿 / 脚最低的那个顶点离它正下方地面多高（负 = 陷进地里）
  const shinClear = gfn => {
    let lo = Infinity;
    for (const [m, i] of shinV) { _sv.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, _sv); _sv.applyMatrix4(m.matrixWorld); const d = _sv.y - gfn(_sv.x, _sv.z); if (d < lo) lo = d; }
    return lo;
  };

  // 原始场景（静止姿态）坐标 → 模型局部坐标
  targetScene.updateMatrixWorld(true);
  const sceneInv = targetScene.matrixWorld.clone().invert();
  const sceneQinv = targetScene.getWorldQuaternion(new THREE.Quaternion()).invert();
  const toLocal = p => p.clone().applyMatrix4(sceneInv);
  const fwdLocal = T.basis.fwd.clone().applyQuaternion(sceneQinv);
  const toeY = Math.min(toLocal(T.rest[RR.toeL].p).y, toLocal(T.rest[RR.toeR].p).y);
  const ankleY = (toLocal(T.rest[RR.footL].p).y + toLocal(T.rest[RR.footR].p).y) / 2;
  const hipY = toLocal(T.rest[RR.hips].p).y;
  const headFwdLocal = T.basis.fwd.clone().applyQuaternion(T.rest[RR.head].q.clone().invert());   // 头骨局部空间里的“脸朝向”
  // 脚掌的两个支点（脚骨朝向坐标系里的偏移，模型局部长度）：脚跟（踝正下方地面）、脚尖。
  // 走路时着地的脚不是踝骨不动，而是先脚跟、后脚尖不动（踝绕着它们滚过去）——锁脚锁的是支点
  for (const l of legs) {
    const fr = T.rest[RR['foot' + l.s]], tr = T.rest[RR['toe' + l.s]];
    const qi = sceneQinv.clone().multiply(fr.q).invert();
    const fp = toLocal(fr.p);
    l.toeOff = tr ? toLocal(tr.p).sub(fp).applyQuaternion(qi) : new THREE.Vector3();
    l.heelOff = new THREE.Vector3(0, toeY - fp.y, 0).applyQuaternion(qi);
    l.aHeel = new THREE.Vector3(); l.aToe = new THREE.Vector3(); l.lHeel = new THREE.Vector3(); l.lToe = new THREE.Vector3(); l.walkLock = false;
  }
  const contact = { walk: R.walk && R.walk.contact, run: R.run && R.run.contact };

  // 叠加层：手势不碰胯 / 腿 / 头颈（头交给看向）；站姿连脊椎也不碰
  const UPPER = n => !/hip|pelvis|leg|thigh|calf|knee|foot|ball|toe|neck|head/i.test(n);
  const SPINE_W = n => (/spine|chest/i.test(n) ? 0.45 : 1);
  const gClips = {}, sClips = {};
  for (const g of lib.gestures) if (R[g.id]) gClips[g.id] = R[g.id];
  for (const s of lib.stances) if (R[s]) sClips[s] = R[s];
  const gest = new PoseLayer(model, gClips, UPPER, SPINE_W, false);
  // 坐着说话的手势：同一套素材，只用肩膀以下的手臂（脊椎 / 胸不动，坐姿的上身不会被扳成站姿）、幅度压低
  const gestSeat = new PoseLayer(model, gClips, n => UPPER(n) && !/spine|chest/i.test(n), () => 1, false);
  const SEAT_GEST = 0.7;
  const stance = new PoseLayer(model, sClips, n => UPPER(n) && !/spine/i.test(n), () => 1, true);
  stance.inL = 2.2; stance.outL = 2.6;
  const gestures = lib.gestures.filter(g => gest.has(g.id));

  // 状态
  const S = {
    t: Math.random() * 10, prevPos: new THREE.Vector3(), prevYaw: 0, init: false, yawRate: 0, accel: 0, prevSpeed: 0,
    acc: new THREE.Vector3(), tilt: 0, tiltAxis: new THREE.Vector3(1, 0, 0), drop: 0,
    shift: 0, shiftT: 0, shiftNext: rand(3, 8), breath: Math.random() * 6, breathRate: rand(0.21, 0.27), exert: 0,
    sacNext: 0, sacY: 0, sacP: 0, seatK: 0, seatLean: 0, seatKick: 0, seatRoll: 0, seatRollT: 0, seatLeanT: 0, seatNext: rand(3, 7),
    look: null, convLook: null, lookW: new Spring(7), yaw: new Spring(8.5), pitch: new Spring(8.5),
    gaze: null, gazeNext: rand(1.5, 5),
    nods: [], accentNext: 0, roll: new Spring(5), rollT: 0,
    talkUntil: -1, phrases: [], busy: '', lastG: [], listenUntil: -1, stanceUntil: -1, lineKind: 'calm',
    ikW: 0, legLen: 0, legLenK: 1, moveT: -9, stepEnd: -9, steps: 0, ankleH: 0,
    attend: null, attendNext: rand(1, 3), stale: 0, rateAdj: 1, lift: 0,
  };
  const _f = new THREE.Vector3(), _l = new THREE.Vector3(), _p = new THREE.Vector3(), _g = new THREE.Vector3();
  const _hqD = new THREE.Quaternion();
  const _mq = new THREE.Quaternion(), _mq2 = new THREE.Quaternion(), _hq = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
  const sampleC = (c, phase) => {
    if (!c) return 1;
    const n = c.length, x = (((phase % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i;
    return c[i % n] * (1 - f) + c[(i + 1) % n] * f;
  };
  const resolve = (tg, out) => {
    if (!tg) return null;
    if (typeof tg === 'function') { const r = tg(out); return r && r.isVector3 ? (r === out ? out : out.copy(r)) : null; }
    if (tg.isVector3) return out.copy(tg);
    if (tg.isObject3D) return tg.getWorldPosition(out);
    return null;
  };

  // ---------------------------------------------------------------- 对外：看 / 说 / 听
  const api = {
    headLife: true, ikOn: true, camLook: false, eyesOn: false, audioGest: false,
    get ok() { return ok; },
    // target: Vector3 | Object3D | (out)=>Vector3 | null；o.hold 秒后自动放开，o.delay 反应延迟
    lookAt(target, o = {}) {
      S.look = target ? { tg: target, from: S.t + (o.delay || 0), until: o.hold != null ? S.t + (o.delay || 0) + o.hold : Infinity, w: o.weight ?? 1 } : null;
    },
    talk(dur, text = '', o = {}) {
      S.talkUntil = S.t + dur; S.busy = o.busy || '';
      if (stance.target > 0) stance.stop();
      const parts = []; let cur = 0;
      for (const ch of String(text)) {
        if (PUNCT.test(ch)) { if (cur > 0) parts.push({ len: cur, p: ch }); else if (parts.length) parts[parts.length - 1].p += ch; cur = 0; } else cur++;
      }
      if (cur > 0) parts.push({ len: cur, p: '' });
      if (!parts.length) parts.push({ len: 6, p: '' });
      const total = parts.reduce((s, x) => s + x.len, 0) || 1;
      const speak = Math.max(0.8, dur - 0.55);
      let acc = 0;
      S.phrases = parts.map((x, i) => {
        const ph = { t: S.t + 0.06 + (acc / total) * speak + (i ? rand(-0.05, 0.12) : 0), len: x.len, p: x.p, first: i === 0, done: false,
          end: S.t + 0.06 + ((acc + x.len) / total) * speak };
        acc += x.len; return ph;
      });
      // 整句的语气：有感叹号 → 激动；问号 → 疑问
      S.lineKind = STRONG.test(text) ? 'strong' : ASK.test(text) ? 'ask' : 'calm';
      S.accentNext = S.t + 0.1;
      // o.audio：这句有配音、由 talk-gesture.js 的音频手势接管 → 立刻压住文字手势 / 点头（音频分析完成前也不触发）
      if (o && o.audio) { api.audioGest = true; for (const ph of S.phrases) ph.done = true; }
    },
    listen(target, dur, o = {}) {
      S.listenUntil = S.t + dur;
      S.convLook = { tg: target, from: S.t + (o.delay ?? rand(0.12, 0.55)), until: S.t + dur + rand(0.8, 2.0) };
      // 偶尔点头（不是每句都点）
      if (Math.random() < 0.6) api.nod(Math.random() < 0.4 ? 2 : 1, S.t + rand(0.7, Math.max(0.9, dur - 0.2)), rand(3, 5.5));
      if (Math.random() < 0.35) S.shiftNext = S.t + rand(0.2, 1.2);
      // 站着听：有时抱臂 / 手交叠（手里没拿东西、没在比划时）
      if (!o.busy && stance.target === 0 && !gest.busy && Math.random() < (o.stanceP ?? 0.3) && lib.stances.length) {
        const id = lib.stances[Math.floor(Math.random() * lib.stances.length)];
        if (stance.start(id, rand(0.75, 0.95), rand(0.25, 0.4), rand(0, 2))) S.stanceUntil = S.t + dur + rand(4, 9);
      } else if (stance.target > 0) S.stanceUntil = Math.max(S.stanceUntil, S.t + dur + rand(3, 6));
    },
    // 对话里的视线（临时）：说话的人看着听的人
    convLookAt(target, dur) { S.convLook = target ? { tg: target, from: S.t + rand(0, 0.25), until: S.t + dur + rand(0.6, 1.6) } : null; },
    nod(n = 1, at = null, amp = 4.5) {
      const t0 = at ?? S.t;
      for (let i = 0; i < n; i++) S.nods.push({ t: t0 + i * rand(0.34, 0.42), d: rand(0.3, 0.38), a: amp * (i ? 0.7 : 1) * DEG });
    },
    gesture(id, amp = 0.8, rate = 1) { return gest.start(id, amp, rate); },
    setStance(id, amp = 0.9) { if (!id) { stance.stop(); S.stanceUntil = -1; return true; } const r = stance.start(id, amp, 0.3, 0); S.stanceUntil = Infinity; return r; },
    get talking() { return S.t < S.talkUntil; },
    // 调试 / 体检用：脸现在朝向的世界方向（头骨 × 静止姿态里的“脸朝向”）
    headDir(out = new THREE.Vector3()) { if (!head) return out.set(0, 0, 1); head.getWorldQuaternion(_hqD); return out.copy(headFwdLocal).applyQuaternion(_hqD); },
    // 步频微调系数（锁脚测出来的动画脚 / 地面速度差的反馈），hero-motion 乘到步态播放速度上
    get rateAdj() { return LIFE_ON && S.ikW > 0.5 ? S.rateAdj : 1; },
    // 起步用：沿身体朝向更靠后的那只脚（锁脚位置）
    backFoot() {
      if (!S.fw) return Math.random() < 0.5 ? 'L' : 'R';
      const a = legs[0], b = legs[1];
      const da = a.tgt.x * S.fw.x + a.tgt.z * S.fw.z, db = b.tgt.x * S.fw.x + b.tgt.z * S.fw.z;
      return Math.abs(da - db) < 0.01 ? (Math.random() < 0.5 ? 'L' : 'R') : (da < db ? a.s : b.s);
    },
    get debug() {
      return { ikW: +S.ikW.toFixed(2), drop: +S.drop.toFixed(3), tilt: +(S.tilt / DEG).toFixed(1), yawRate: +S.yawRate.toFixed(2), shift: +S.shift.toFixed(2),
        look: !!(S.look || S.convLook), lookW: +S.lookW.x.toFixed(2), lookDeg: S.dbgLook, attend: !!S.attend, steps: S.steps, stale: S.stale, rateAdj: +S.rateAdj.toFixed(3), talking: S.t < S.talkUntil, nods: S.nods.length, audioGest: !!api.audioGest,
        gaitW: +(S.gaitW || 0).toFixed(2), gaitSwing: +(S.gaitSwing || 0).toFixed(2), gesture: gest.id, gW: +gest.w.toFixed(2), stance: stance.id, sW: +stance.w.toFixed(2),
        act: [+(S.actLift || 0).toFixed(3), S.actWhy || ''],
        feet: legs.map(l => ({ c: +l.contact.toFixed(2), lock: l.locked, lw: +l.lw.toFixed(2), step: !!l.step, dr: +l.drift.toFixed(3), y: l.dbg, gy: l.gy, gok: l.gok, ankleH: +S.ankleH.toFixed(3), tg: [l.tgt.x, l.tgt.z].map(v => +v.toFixed(3)) })) };
    },
  };

  // ---------------------------------------------------------------- 叠加层（主 mixer 之后、超能力姿态 / 体态校正之前）
  // three.js 的 mixer 只在算出来的值和它上一次写的值不一样时才写回骨骼（PropertyMixer.apply）。
  // 动画值某一帧没变时，骨骼上还留着上一帧程序化层 / 体态校正改过的结果，会一帧帧累加（头越转越偏、
  // 看向的测量来回跳）。所以每帧开头：骨骼值和上一帧最终写出的值一模一样 → 说明 mixer 没写，恢复成上一次的动画值
  const GB = []; model.traverse(o => { if (o.isBone) GB.push(o); });
  const gAnim = GB.map(b => b.quaternion.clone()), gFin = GB.map(() => new THREE.Quaternion(NaN, NaN, NaN, NaN));
  const hipAnim = hips ? hips.position.clone() : null, hipFin = new THREE.Vector3(NaN, NaN, NaN);
  const eqQ = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z && a.w === b.w;
  const guardIn = () => {
    for (let i = 0; i < GB.length; i++) {
      const q = GB[i].quaternion;
      if (eqQ(q, gFin[i])) { q.copy(gAnim[i]); S.stale++; } else gAnim[i].copy(q);
    }
    if (hips) { const p = hips.position; if (p.x === hipFin.x && p.y === hipFin.y && p.z === hipFin.z) p.copy(hipAnim); else hipAnim.copy(p); }
  };
  const guardOut = () => {
    for (let i = 0; i < GB.length; i++) gFin[i].copy(GB[i].quaternion);
    if (hips) hipFin.copy(hips.position);
  };
  // hero-motion 在 mixer.update 之前调用：记下上一帧最终的骨骼值（包括游戏在之后叠加的受击 / 挥拳偏移）
  api.pre = () => { if (ok) guardOut(); };
  api.layers = (dt, st) => {
    if (!ok) return;
    guardIn();
    dt = Math.min(dt, 0.1);
    const moving = clamp((st.speed - 0.3) / 0.8, 0, 1);
    const gain = LIFE_ON ? (1 - st.ovW) * (1 - clamp(st.aw * 1.6, 0, 1)) : 0;
    const seated = clamp((st.seatW || 0) * 2 - 1, 0, 1);
    // 站姿：走起来 / 时间到就放下
    if (stance.id && (S.t > S.stanceUntil || moving > 0.3)) stance.stop();
    stance.apply(dt, gain * (1 - moving), false);
    gest.apply(dt, gain * (1 - moving * 0.5), true);
    gestSeat.apply(dt, LIFE_ON && LIFE_FIX.seatLife ? (1 - st.ovW) * seated * SEAT_GEST : 0, true);
  };

  // 手势挑选：按语气筛、避开刚用过的、避开手里拿着东西的那只手
  const pickGesture = kind => {
    const pref = { strong: ['point', 'explain', 'beat'], ask: ['shrug', 'open', 'explain'], calm: ['calm', 'beat', 'explain', 'open'] }[kind] || ['calm'];
    let cand = gestures.filter(g => pref.includes(g.kind) && !(S.busy === 'b' || (g.hand !== 'l' && S.busy === 'r') || (g.hand !== 'r' && S.busy === 'l')));
    if (!cand.length) return null;
    const fresh = cand.filter(g => !S.lastG.includes(g.id));
    if (fresh.length) cand = fresh;
    const ws = cand.map(g => 1 + (pref.length - pref.indexOf(g.kind)) * 0.6);
    let r = Math.random() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < cand.length; i++) { r -= ws[i]; if (r <= 0) return cand[i]; }
    return cand[cand.length - 1];
  };

  // ---------------------------------------------------------------- 程序化（体态校正之后）
  api.post = (dt, st) => {
    if (!ok) return;
    dt = Math.min(Math.max(dt, 1e-4), 0.1);
    S.t += dt;
    model.updateWorldMatrix(true, false);
    model.getWorldQuaternion(_mq);
    model.getWorldPosition(_p);
    _f.copy(fwdLocal).applyQuaternion(_mq); _f.y = 0; _f.normalize();
    _l.crossVectors(_f, UP).normalize();                    // 右
    const yaw = Math.atan2(_f.x, _f.z);
    (S.fw || (S.fw = new THREE.Vector3())).copy(_f);
    const kS = model.getWorldScale(_s).y || 1;               // 模型局部长度 → 世界长度
    // 瞬移（place / 切镜头）或刚创建：重置锁脚和平滑量
    //   阈值按这一帧正常能走多远算（原来固定 1.5 m：挪 0.5–1.4 m 的 place() 不算瞬移，锁住的脚被拖着走，小腿一帧拧 60–120°）
    const jumpD = Math.min(1.5, 0.35 + (st.speed || 0) * 0.15);
    const jumped = !S.init || _p.distanceTo(S.prevPos) > jumpD || Math.abs(wrap(yaw - S.prevYaw)) > 1.3;
    if (jumped) { for (const l of legs) { l.locked = false; l.lw = 0; l.step = null; } S.yawRate = 0; S.accel = 0; S.acc.set(0, 0, 0); S.init = true; S.prevSpeed = st.speed; }
    S.yawRate += ((jumped ? 0 : wrap(yaw - S.prevYaw) / dt) - S.yawRate) * dk(10, dt);
    S.accel += (((st.speed - S.prevSpeed) / dt) - S.accel) * dk(5, dt);
    S.prevPos.copy(_p); S.prevYaw = yaw; S.prevSpeed = st.speed;
    if (st.speed > 0.45) S.moveT = S.t;
    S.rateAdj += (1 - S.rateAdj) * dk(st.speed < 0.3 ? 2 : 0.15, dt);
    // 坐姿抬高：坐的素材按矮椅子做的，m01 的折叠椅面高 0.465 m，屁股 / 大腿会陷进椅面 10–14 cm。
    //   胯整体往上抬 seatLift，脚用两段骨 IK 钉回动画里的位置（不飘在空中）；只在坐着（sit）时生效，
    //   起身时慢慢放掉，不会一帧掉下去
    {
      const sw = st.seatW || 0;
      const lt = (st.seatLift || 0) * (LIFE_FIX.seatHips && st.liftW != null ? st.liftW : sw);
      S.lift = lt >= S.lift ? lt : S.lift + (lt - S.lift) * dk(LIFE_FIX.seatHips ? 10 : 3, dt);
      // 坐着时脚掌贴地：坐的素材的脚和地面对不上（麦克鞋底陷进地板 4 cm，威尔 / 卢卡斯 / 达斯汀悬空 3–5 cm）。
      //   每只脚取脚跟 / 脚尖两个支点里低的那个，差多少就把脚 IK 挪多少；差超过 8 cm（翘脚、脚尖点地）不管。
      //   只在人确实站在地面这一层上时做（坐进车里时根节点不在地面上）；起身时 0.3 s 左右放掉
      let onFloor = true;
      if (opts.groundY) { const g = opts.groundY(_p.x, _p.z); onFloor = Math.abs(g - _p.y) < 0.06; }
      const sk = onFloor && LIFE_FIX.seatFeet ? sw : 0;
      S.seatK += (sk - S.seatK) * dk(sk > S.seatK ? 12 : 3, dt);
      if ((S.lift > 1e-4 || S.seatK > 0.01) && hips) {
        for (const l of legs) { l.foot.getWorldPosition(l.anim); l.foot.getWorldQuaternion(l.q); }
        if (S.seatK > 0.01) {
          // 按鞋底网格量（骨骼算的脚跟 / 脚尖支点不准：麦克的模型没有脚掌骨，鞋尖比踝骨低好几厘米）
          if (!soles || (!soles.length && S.t > (S.soleRetry || 0))) { soles = pickSoles(); S.soleRetry = S.t + 2; }
          if (soles.length) {
            model.updateMatrixWorld(true);
            for (let k = 0; k < legs.length; k++) {
              const l = legs[k], gy = opts.groundY ? opts.groundY(l.anim.x, l.anim.z) : _p.y;
              const dy = gy - soleLow(k);
              l.seatDy = (l.seatDy || 0) + ((Math.abs(dy) < 0.08 ? dy : 0) - (l.seatDy || 0)) * dk(10, dt);
              l.anim.y += l.seatDy * S.seatK;
            }
          }
        }
        if (S.lift > 1e-4) moveWorld(hips, _v.set(0, S.lift, 0));
        for (const l of legs) { solveLeg(l.thigh, l.calf, l.foot, l.anim, _f); setWorldQuat(l.foot, l.q); }
      }
    }
    if (!LIFE_ON) { api.warpOK = false; return; }
    // ---- 0) 单次动作贴地（跪下搜地面、蹲下捡东西）：素材按 UE5 小人的腿长做的，换到我们的人身上跪下时小腿陷进地里
    //   （m04 / m05 霍普跪下：平地上小腿穿地 11 cm，坡上 25 cm）。这时 IK 是关的（stillBody = 0）。
    //   量小腿 / 脚的网格顶点离它正下方地面多高，陷进去多少就把整个人往上抬多少（只抬不压，最多 25 cm）
    //   用脚下的地面基准 plane0（localToWorld 量脚尖骨），不能直接拿 _p.y 比：Mixamo 绑的模型（南希/十一/
    //   布伦纳/新霍普）bindScanned 里 model.position.y 把模型整体往上抬了（站立姿势量出来的脚到模型原点的距离，
    //   新霍普这里有 1.06 m），model 原点本来就不在地面上，_p.y 和地面差一截是正常的，不是真的「离地」
    if (LIFE_FIX.actGround && opts.groundY && hips && !(st.seatW > 0.01) && st.aw > 0.05 && !(CAM && CAM.position.distanceToSquared(_p) > 30 * 30)) {
      model.localToWorld(_g.set(0, toeY, 0)); const plane0 = _g.y;
      const gr = opts.groundY(_p.x, _p.z);
      let need = 0;
      S.actWhy = 'dy ' + (gr - plane0).toFixed(3);
      if (Math.abs(gr - plane0) < 0.12) {
        if (!shinV) shinV = pickShins();
        S.actWhy += ' v' + shinV.length;
        if (shinV.length) {
          model.updateMatrixWorld(true);
          need = Math.max(0, 0.006 - shinClear(opts.groundY));   // 量的是这一帧动画原样的姿势（抬高在下面才加）
          S.actWhy += ' need ' + need.toFixed(3);
        }
      }
      need = Math.min(need, 0.25) * clamp(st.aw * 1.5, 0, 1);
      S.actLift = (S.actLift || 0) + (need - (S.actLift || 0)) * dk(need > (S.actLift || 0) ? 14 : 4, dt);
    } else if (S.actLift) S.actLift += (0 - S.actLift) * dk(4, dt);
    if (S.actLift > 1e-4 && hips) { moveWorld(hips, _v.set(0, S.actLift, 0)); }
    const far = !!CAM && CAM.position.distanceToSquared(_p) > 30 * 30;
    const idleW = st.w.idle;
    const stillBody = clamp(1 - st.aw * 1.6, 0, 1);          // 单次动作 / 坐着时关掉腿和倾斜
    S.exert = clamp(S.exert + (st.w.run > 0.5 ? dt * 0.12 : -dt * 0.035), 0, 1);
    // 动画本身的脚位置 / 朝向（在任何程序化修改之前读，倾斜和换重心不会让锁住的脚“漂”）
    for (const l of legs) { l.foot.getWorldPosition(l.anim); l.foot.getWorldQuaternion(l.q); }
    hips.getWorldPosition(S.hip0 || (S.hip0 = new THREE.Vector3()));
    const hipH = (hipY - toeY) * kS;
    const hk = hipH / 0.95;                                  // 按腿长缩放的距离阈值

    // ---- 1) 身体倾斜：朝加速度方向（转弯 → 向心，加速 → 前倾），绕着地点整体转
    const speed = st.speed;
    _v.crossVectors(UP, _f).multiplyScalar(S.yawRate * speed * 0.75);       // 向心加速度
    _v.addScaledVector(_f, clamp(S.accel, -4, 4) * 0.45);
    S.acc.lerp(_v, dk(6, dt));
    const aL = S.acc.length();
    const tiltT = Math.min(0.15, Math.atan(aL / 9.8) * 0.9) * stillBody * (far ? 0 : 1);
    S.tilt += (tiltT - S.tilt) * dk(8, dt);
    if (aL > 1e-3) S.tiltAxis.crossVectors(UP, S.acc).normalize();
    if (S.tilt > 1e-4 && !far) {
      const tp = S.tilt * 0.55;
      rotWorld(hips, S.tiltAxis, tp);
      if (aL > 1e-3) moveWorld(hips, _v2.copy(S.acc).normalize().multiplyScalar(hipH * Math.sin(tp)));
      if (spine[0]) rotWorld(spine[0], S.tiltAxis, S.tilt * 0.45);
    }
    // ---- 1b) 坡面姿态：骨盆顺着坡面 pitch / roll，上坡身子前倾、下坡后仰（只在站着 / 走路、没坐着时）
    //   SL_D        0.35 m：在角色根节点前后 / 左右各采样这么远，中心差分求坡度（太短会被地形小起伏带着抖）
    //   SL_FIT      0.45  ：骨盆贴合坡面的比例（坡角 × 0.45），pitch / roll 各自限幅 SL_FIT_MAX 12°
    //   SL_LEAN     0.25  ：上坡前倾 / 下坡后仰的比例（前后坡角 × 0.25），限幅 SL_LEAN_MAX 6°，加在 spine[0] 上
    //   上身：spine[0] 先反转骨盆贴合的量（上身保持竖直，不跟着骨盆往后仰 / 侧歪），再叠前倾 / 后仰；没有 spine[0] 时上身跟骨盆一起转
    //   平滑：坡度先 dk(SL_K_GRAD=8) 低通（滤掉地形三角面接缝的跳变），角度再 dk(SL_K_ANG=4) 过渡；
    //         离开站 / 走（跑、单次动作、坐下）时目标乘 gate 归 0，按同样速度回正；瞬移时坡度直接取新值
    //   gate = (idle + walk 权重) × stillBody × 上一帧 ikW：腿 IK 不在时不转骨盆（否则脚会跟着骨盆甩）
    //   地形只在人确实站在这块地形上时用（和 4) 一样：|地形 − 脚下平面| < 0.12·hipH），否则当平地
    {
      const SL_D = 0.35, SL_FIT = 0.45, SL_FIT_MAX = 12 * DEG, SL_LEAN = 0.25, SL_LEAN_MAX = 6 * DEG, SL_K_GRAD = 8, SL_K_ANG = 4;
      const gfn = opts.groundY;
      let gF = 0, gR = 0, gate = 0;
      if (gfn && !far && !(st.seatW > 0.01)) {
        model.localToWorld(_g.set(0, toeY, 0));
        const g0 = gfn(_p.x, _p.z);
        if (Math.abs(g0 - _g.y) < 0.12 * hipH) {
          const fF = gfn(_p.x + _f.x * SL_D, _p.z + _f.z * SL_D), fB = gfn(_p.x - _f.x * SL_D, _p.z - _f.z * SL_D);
          const rR = gfn(_p.x + _l.x * SL_D, _p.z + _l.z * SL_D), rL = gfn(_p.x - _l.x * SL_D, _p.z - _l.z * SL_D);
          gF = (fF - fB) / (2 * SL_D);                       // 前方高为正（上坡）
          gR = (rR - rL) / (2 * SL_D);                       // 右边高为正
          if (Number.isFinite(gF) && Number.isFinite(gR)) gate = clamp(idleW + (st.w.walk || 0), 0, 1) * stillBody * clamp(S.ikW, 0, 1);
          else gF = gR = 0;
        }
      }
      if (jumped || S.slGF == null) { S.slGF = gF; S.slGR = gR; S.slP = S.slP || 0; S.slR = S.slR || 0; S.slL = S.slL || 0; }
      S.slGF += (gF - S.slGF) * dk(SL_K_GRAD, dt);
      S.slGR += (gR - S.slGR) * dk(SL_K_GRAD, dt);
      const aF = Math.atan(S.slGF), aR = Math.atan(S.slGR);
      const pT = clamp(aF * SL_FIT, -SL_FIT_MAX, SL_FIT_MAX) * gate;
      const rT = clamp(aR * SL_FIT, -SL_FIT_MAX, SL_FIT_MAX) * gate;
      const lT = clamp(aF * SL_LEAN, -SL_LEAN_MAX, SL_LEAN_MAX) * gate;
      S.slP += (pT - S.slP) * dk(SL_K_ANG, dt);
      S.slR += (rT - S.slR) * dk(SL_K_ANG, dt);
      S.slL += (lT - S.slL) * dk(SL_K_ANG, dt);
      if (!far && (Math.abs(S.slP) > 1e-5 || Math.abs(S.slR) > 1e-5 || Math.abs(S.slL) > 1e-5)) {
        // 方向：绕右轴 _l 转正角 = 上方向往后倒（1) 里加速前倾是反方向）；绕前轴 _f 转正角 = 上方向往右倒
        //   上坡（aF>0）坡面法线朝后上 → 骨盆绕 _l 转 +slP；右边高（aR>0）法线朝左 → 骨盆绕 _f 转 −slR
        rotWorld(hips, _l, S.slP);
        rotWorld(hips, _f, -S.slR);
        if (spine[0]) {
          // 先撤 roll 再撤 pitch（骨盆是先 pitch 后 roll，逆序才能完全抵消），前倾直接并进 pitch：上坡 slL>0 → 往前
          rotWorld(spine[0], _f, S.slR);
          rotWorld(spine[0], _l, -S.slP - S.slL);
        }
      }
    }
    // ---- 2) 待机：换重心（胯左右挪 + 胯滚动 + 脊椎反向，脚由 IK 钉住，膝盖自然弯）
    if (idleW > 0.7 && S.t > S.shiftNext && !far) {
      const choice = [-1, 1, -0.6, 0.6, 0];
      let n = choice[Math.floor(Math.random() * choice.length)];
      if (Math.abs(n - S.shiftT) < 0.5) n = -S.shiftT || (Math.random() < 0.5 ? -1 : 1);
      S.shiftT = n; S.shiftNext = S.t + rand(5, 12);
    }
    const shiftTarget = S.shiftT * idleW * stillBody;
    S.shift += (shiftTarget - S.shift) * dk(1.6, dt);
    if (Math.abs(S.shift) > 1e-3 && !far) {
      moveWorld(hips, _v2.copy(_l).multiplyScalar(S.shift * 0.024 * hk));
      rotWorld(hips, _f, -S.shift * 2.2 * DEG);
      if (spine[1]) rotWorld(spine[1], _f, S.shift * 1.6 * DEG);
    }
    // ---- 3) 呼吸：胸口微抬、肩膀跟着起落；跑完一阵喘得快、幅度大
    S.breath += dt * (S.breathRate + S.exert * 0.35) * Math.PI * 2;
    const b = Math.sin(S.breath), amp = (0.35 + 0.65 * idleW) * (1 + S.exert * 1.8);
    if (chest && !far) rotWorld(chest, _l, b * 0.7 * DEG * amp);
    if (!far) for (const c of clavs) {
      c.getWorldPosition(_v); const arm = c.children.find(x => x.isBone); if (!arm) continue;
      arm.getWorldPosition(_v2); _v2.sub(_v).normalize();
      const ax = _v.crossVectors(_v2, UP); if (ax.lengthSq() < 1e-6) continue;
      rotWorld(c, ax.normalize(), (b * 0.5 + 0.5) * 1.1 * DEG * amp);
    }
    // ---- 3b) 坐着：说话时上身往前探（句首重音再探一下）、听的时候微微前倾，隔几秒换一下坐姿（上身左右歪一点、前后靠一点）。
    //   站着时这些由换重心 / 手势负责；坐着时原来整个人除了点头一动不动
    const seatedW = clamp((st.seatW || 0) * 2 - 1, 0, 1);
    if (seatedW > 0.01 && !far && spine.length && LIFE_FIX.seatLife) {
      if (S.t > S.seatNext) { S.seatRollT = rand(-1.6, 1.6); S.seatLeanT = rand(-1.5, 2.5); S.seatNext = S.t + rand(4, 9); }
      const tk = S.t < S.talkUntil, ls = S.t < S.listenUntil;
      S.seatKick += (0 - S.seatKick) * dk(2.2, dt);
      const lean = S.seatLeanT + (tk ? 3.2 : ls ? 1.4 : 0) + S.seatKick;
      S.seatLean += (lean - S.seatLean) * dk(2.5, dt);
      S.seatRoll += (S.seatRollT - S.seatRoll) * dk(1.2, dt);
      _v.crossVectors(UP, _f).normalize();
      rotWorld(spine[0], _v, S.seatLean * 0.6 * DEG * seatedW);
      if (spine[1]) rotWorld(spine[1], _v, S.seatLean * 0.4 * DEG * seatedW);
      rotWorld(spine[0], _f, S.seatRoll * DEG * seatedW);
    }

    // ---- 4) 脚：着地锁定 + 贴地 + 转身踏步，然后两段骨 IK
    // 动作淡出回待机（plant）：IK 马上接管，脚锁在动作结束时的位置（之后按待机踏步收回站姿），不跟着两个姿势的混合在地上滑
    const plant = LIFE_FIX.plant && (st.fading || (st.standing === 1 && LIFE_FIX.stand) || (st.standing === 2 && LIFE_FIX.actPlant)) && st.speed < 0.3 && !(st.seatW > 0.01) ? 1 : 0;
    const ikTarget = (api.ikOn && !far ? 1 : 0) * Math.max(stillBody, plant);
    S.ikW += (ikTarget - S.ikW) * dk(ikTarget > S.ikW ? (plant ? 30 : 6) : 12, dt);
    api.warpOK = S.ikW > 0.5;
    if (S.ikW > 0.01) {
      model.localToWorld(_g.set(0, toeY, 0));
      const plane = _g.y, ankleH = (ankleY - toeY) * kS;
      S.ankleH = ankleH;
      // 地形函数只在“人确实站在这块地形上”时用（站在台阶 / 屋顶 / 箱子上时地形高度和脚下平面对不上，
      // 那时只按角色自己的平面贴地，不把脚拉到下面的地形上）
      let gfn = opts.groundY;
      let gr = plane;
      if (gfn) { gr = gfn(_p.x, _p.z); if (!(Math.abs(gr - plane) < 0.12 * hipH)) { gfn = null; gr = plane; } }
      if (!S.legLen) { const l = legs[0]; S.legLen = l.thigh.getWorldPosition(_v).distanceTo(l.calf.getWorldPosition(_v2)) + l.calf.getWorldPosition(_v).distanceTo(l.foot.getWorldPosition(_v2)); S.legLenK = kS; }
      const legLen = S.legLen * kS / S.legLenK;
      const ph = st.phase;
      const turning = Math.abs(S.yawRate) > 0.5;
      for (const l of legs) {
        l.contact = idleW + st.w.walk * sampleC(contact.walk && contact.walk[l.s], ph) + st.w.run * sampleC(contact.run && contact.run[l.s], ph);
        // 步幅放大：快走 / 快跑时不只加快步频，脚在前后方向上离胯部更远（像真人一样一半靠步幅）
        const k = st.strideK || 1;
        if (k !== 1) { const along = (l.anim.x - S.hip0.x) * _f.x + (l.anim.z - S.hip0.z) * _f.z; l.anim.x += _f.x * along * (k - 1); l.anim.z += _f.z * along * (k - 1); }
        // 地形：脚下的地面比角色站的平面高 / 低多少
        const gl = gfn ? gfn(l.anim.x, l.anim.z) : plane;
        l.gy = gl; l.gok = !!gfn;
        const gd = gfn ? clamp(gl - gr, -0.3 * hipH, 0.3 * hipH) : 0;
        l.base.copy(l.anim); l.base.y += gd;
        const floor = plane + gd + ankleH * 0.9;
        // 摆动脚的离地间隙：落地前脚还在比身体快得多地往前送（素材步幅被拉长、步频加快时最明显），
        // 动画里它已经贴着地面了 —— 看起来是脚在地上蹭着滑进下一步。按“比身体快多少”和“还没着地”
        // 给它留 2 cm 左右的间隙，越接近着地越小，着地时为 0（不影响锁脚）
        if (l.animPrev && !jumped && dt > 1e-4) {
          const hv = Math.hypot(l.anim.x - l.animPrev.x, l.anim.z - l.animPrev.z) / dt;
          const rel = clamp((hv - Math.max(speed, 0.5) * 1.15) / 1.2, 0, 1);
          const swing = 1 - clamp(l.contact * 1.4, 0, 1);
          l.liftT = rel * swing * 0.045 * hk;
        } else l.liftT = 0;
        l.lift = (l.lift || 0) + (l.liftT - (l.lift || 0)) * dk(l.liftT > (l.lift || 0) ? 40 : 22, dt);
        (l.animPrev || (l.animPrev = new THREE.Vector3())).copy(l.anim);
        const clear = plane + gd + ankleH + l.lift;
        if (l.lift > 1e-4 && l.base.y < clear) l.base.y = clear;
        l.dbg = [+(l.anim.y - plane).toFixed(3), +(floor - plane).toFixed(3)];
        if (l.base.y < floor) l.base.y = floor;
        l.aHeel.copy(l.heelOff).applyQuaternion(l.q).multiplyScalar(kS).add(l.base);
        l.aToe.copy(l.toeOff).applyQuaternion(l.q).multiplyScalar(kS).add(l.base);
        // 坡面法线（脚掌顺着坡贴地）：前后 / 左右各差一点取高度差
        if (gfn) {
          const e = 0.12 * hk;
          const sx = (gfn(l.anim.x + e, l.anim.z) - gfn(l.anim.x - e, l.anim.z)) / (2 * e);
          const sz = (gfn(l.anim.x, l.anim.z + e) - gfn(l.anim.x, l.anim.z - e)) / (2 * e);
          // 限幅 FOOT_SLOPE_MAX 15°：法线偏离竖直超过 15° 时按比例收回（整体限，pitch / roll 合起来不超过 15°）
          const FOOT_SLOPE_MAX = 15 * DEG;
          let nx = -sx, nz = -sz; const nt = Math.hypot(nx, nz), ntm = Math.tan(FOOT_SLOPE_MAX);
          if (!Number.isFinite(nt)) nx = nz = 0; else if (nt > ntm) { nx *= ntm / nt; nz *= ntm / nt; }
          (l.nrm || (l.nrm = new THREE.Vector3())).set(nx, 1, nz).normalize();
        } else if (l.nrm) l.nrm.set(0, 1, 0);
      }
      // 待机 / 低速急转：锁脚的位置或朝向偏差过大时踏一步（一次只动一只）
      const lowSpeedTurn = Math.abs(S.yawRate) > 0.9 && speed < 0.6; // 转速绝对值超过 0.9 rad/s，移速低于 0.6 m/s
      const stepMode = lowSpeedTurn || (idleW > 0.6 && speed < 0.35);
      for (const l of legs) {
        const other = legs[0] === l ? legs[1] : legs[0];
        if (l.step) {
          l.step.s += dt / l.step.d;
          if (l.step.s >= 1) { l.step = null; l.locked = true; l.lockPos.copy(l.base); l.lockYaw = yaw; l.lw = 1; S.stepEnd = S.t; }
          continue;
        }
        if (l.contact > 0.5) {
          if (!l.locked) {
            // 刚着地：如果还在从上一次锁定的位置松开（lw>0），就锁在脚现在看起来的位置（上一帧的目标点），不跳
            if (l.lw > 0.05) { l.lockPos.copy(l.tgt); l.lockYaw = yaw + wrap(l.lockYaw - yaw) * l.lw; l.lw = 1; } else { l.lockPos.copy(l.base); l.lockYaw = yaw; }
            l.locked = true; l.walkLock = false; l.lockT = S.t;
          }
          if (!stepMode) {
            // 走 / 跑：锁的是支点（脚跟 → 脚尖），踝骨按动画绕支点滚动
            _v.subVectors(l.lockPos, l.base);
            if (!l.walkLock) { l.lHeel.copy(l.aHeel).add(_v); l.lToe.copy(l.aToe).add(_v); l.walkLock = true; }
            const wToe = clamp((l.aHeel.y - l.aToe.y - 0.004 * hk) / (0.018 * hk), 0, 1);
            // 支点换到脚尖的那一刻，脚尖的锁点按当时脚实际的位置重定（不跳）
            if (wToe < 0.02) l.lToe.copy(l.aToe).add(_v);
            const hx = l.lHeel.x - l.aHeel.x, hz = l.lHeel.z - l.aHeel.z, tx = l.lToe.x - l.aToe.x, tz = l.lToe.z - l.aToe.z;
            l.lockPos.x = l.base.x + hx + (tx - hx) * wToe; l.lockPos.z = l.base.z + hz + (tz - hz) * wToe;
            if (wToe > 0.98) l.lHeel.copy(l.aHeel).add(_v.subVectors(l.lockPos, l.base));
          } else l.walkLock = false;
          const drift = Math.hypot(l.lockPos.x - l.base.x, l.lockPos.z - l.base.z);
          const ydrift = Math.abs(wrap(yaw - l.lockYaw));
          l.drift = drift;
          if (stepMode) {
            l.lw += (1 - l.lw) * dk(20, dt);
            // 刚停下的 1.4 秒里阈值降低：停步时后脚 / 偏开的脚收一步回到站姿（停步过渡），之后才放宽
            const settling = S.t - S.moveT < 1.4;
            const idleThr = settling ? 0.035 : 0.085;
            // 低速急转时，水平偏差超过 2.5 cm（按腿长缩放）或朝向偏差超过 12° 就换步
            const thr = (lowSpeedTurn ? 0.025 : idleThr) * hk;
            const yawThr = (lowSpeedTurn ? 12 : 26) * DEG;
            if (!other.step && S.t - S.stepEnd > 0.06 && (drift > thr || ydrift > yawThr)) {
              // 两只都超了先挪偏得多的那只
              const od = Math.hypot(other.lockPos.x - other.base.x, other.lockPos.z - other.base.z);
              if (!(other.locked && od > drift * 1.15 && od > thr)) {
                l.step = { from: l.tgt.clone(), fromYaw: l.lockYaw, s: 0, d: clamp(0.36 - Math.abs(S.yawRate) * 0.04, 0.24, 0.36) * (settling ? 0.85 : 1), h: clamp(drift * 0.35, 0.03, 0.07) * hk };
                l.locked = false;
                S.steps++;
              }
            }
          } else {
            // 走 / 跑：着地期间锁住支点；只有偏得太多（素材步幅和实际速度差太大）才逐渐松开，不让腿被拉长
            const soft = 1 - clamp((drift - 0.1 * hk) / (0.12 * hk), 0, 1);
            l.lw += (soft - l.lw) * dk(soft > l.lw ? 40 : 14, dt);
            if (drift > 0.3 * hk) l.locked = false;
          }
        } else if (l.locked) {
          // 一步结束（脚离地）：看锁点和动画脚差了多少（沿前进方向、带符号）→ 微调步频，让下一步的动画脚速度和实际速度对上
          if (l.walkLock && !stepMode && speed > 0.5 && S.t - l.lockT > 0.12) {
            const d = (l.lockPos.x - l.base.x) * _f.x + (l.lockPos.z - l.base.z) * _f.z;   // >0：动画脚往后走得比地面快
            const e = d / (S.t - l.lockT) / Math.max(speed, 0.5);
            S.rateAdj = clamp(S.rateAdj * (1 - clamp(e, -0.25, 0.25) * 0.5), 0.85, 1.2);
          }
          l.locked = false; l.walkLock = false;
        }
        if (!l.locked && !l.step) l.lw += (0 - l.lw) * dk(turning ? 18 : 13, dt);
      }
      // 目标点
      let drop = 0;
      for (const l of legs) {
        if (l.step) {
          const e = ease(clamp(l.step.s, 0, 1));
          l.tgt.lerpVectors(l.step.from, l.base, e); l.tgt.y = l.base.y + Math.sin(Math.PI * clamp(l.step.s, 0, 1)) * l.step.h;
        } else if (l.lw > 1e-3) {
          l.tgt.copy(l.base); l.tgt.x += (l.lockPos.x - l.base.x) * l.lw; l.tgt.z += (l.lockPos.z - l.base.z) * l.lw;
        } else l.tgt.copy(l.base);
        drop = Math.max(drop, l.anim.y - l.tgt.y);
        // 够不着（锁住的脚被身体甩远了）：胯往下沉一点
        l.thigh.getWorldPosition(_v);
        const reach = _v.distanceTo(l.tgt) - legLen * 0.985;
        if (reach > 0) drop = Math.max(drop, Math.min(reach, 0.06 * hipH));
      }
      // 转身踏步时身子略沉
      if (legs.some(l => l.step)) drop += 0.012 * hipH;
      drop = clamp(drop, 0, 0.4 * hipH);
      S.drop += (drop - S.drop) * dk(drop > S.drop ? 16 : 7, dt);
      const w = S.ikW;
      if (S.drop > 1e-4) moveWorld(hips, _v.set(0, -S.drop * w, 0));
      for (const l of legs) {
        l.foot.getWorldPosition(_v);
        _v2.copy(_v).lerp(l.tgt, w);
        solveLeg(l.thigh, l.calf, l.foot, _v2, _f);
        // 脚的朝向：锁着的脚保持着地那一刻的朝向（转身时不跟着身子拧）
        let dy = 0;
        if (l.step) dy = wrap(l.step.fromYaw - yaw) * (1 - ease(clamp(l.step.s, 0, 1)));
        else if (l.lw > 1e-3) dy = wrap(l.lockYaw - yaw) * l.lw;
        if (dy) { _hq.setFromAxisAngle(UP, dy * w); l.q.premultiply(_hq); }
        // 着地的脚掌顺着坡面（按着地程度渐入，抬脚时回到动画原来的朝向）
        if (l.nrm && l.nrm.y < 0.9995) {
          const cw = clamp(l.step ? 1 - Math.sin(Math.PI * clamp(l.step.s, 0, 1)) : Math.max(clamp(l.contact, 0, 1), l.lw), 0, 1) * w;
          if (cw > 1e-3) { _hq.setFromUnitVectors(UP, l.nrm); _mq2.identity().slerp(_hq, cw); l.q.premultiply(_mq2); }
        }
        setWorldQuat(l.foot, l.q);
      }
    } else for (const l of legs) { l.locked = false; l.lw = 0; l.step = null; }

    // ---- 4b) 走路补强（B线）：摆臂反相 / 骨盆重心 / 头微动。相位不猜 st.phase 惯例，
    //   直接量两脚相对胯的前后位置：左脚在前 → 左臂往后、右臂往前（真人反相）。
    //   gate：walk/run 权重 × 速度 × stillBody（单次动作关）× 非坐姿 × 非远景；
    //   audioGest 说话手势时压到 1/4；每只手再按 reach 权重与 busy 手别单独关。幅度小（上臂 ≤5°），只补不动画本身。
    {
      const gaitT = clamp((st.w.walk || 0) + (st.w.run || 0), 0, 1) * stillBody * (1 - seatedW) * (far ? 0 : 1)
        * clamp((speed - 0.35) / 0.9, 0, 1) * (api.audioGest ? 0.25 : 1);
      S.gaitW = (S.gaitW || 0) + (gaitT - (S.gaitW || 0)) * dk(gaitT > (S.gaitW || 0) ? 5 : 8, dt);
      const fL = (legs[0].anim.x - S.hip0.x) * _f.x + (legs[0].anim.z - S.hip0.z) * _f.z;
      const fR = (legs[1].anim.x - S.hip0.x) * _f.x + (legs[1].anim.z - S.hip0.z) * _f.z;
      const swing = clamp((fL - fR) / (0.55 * hk), -1, 1);
      const prevSwing = S.gaitSwing ?? swing;
      S.gaitSwing = swing;
      S.gaitLag = (S.gaitLag ?? swing) + (swing - (S.gaitLag ?? swing)) * dk(9, dt);   // 前臂滞后于上臂
      const swingVel = clamp((swing - prevSwing) / dt, -6, 6);
      S.gaitPitch = clamp(swingVel * 0.22, -1.4, 1.4) * DEG * S.gaitW;   // 头随步态的微俯仰（6) 里叠加）
      if (S.gaitW > 0.01) {
        const amp = (4.2 + 2.2 * clamp(st.w.run || 0, 0, 1)) * DEG * S.gaitW;
        _g.crossVectors(UP, _f).normalize();   // 绕此轴正转 = 垂下的手往后摆
        for (const s of ['L', 'R']) {
          const A = arms[s]; if (!A) continue;
          const handGate = (1 - clamp(A.w || 0, 0, 1)) * (S.busy === 'b' || S.busy === s.toLowerCase() ? 0 : 1);
          if (handGate <= 0.01) continue;
          const dir = s === 'L' ? 1 : -1;
          rotWorld(A.up, _g, dir * swing * amp * handGate);
          rotWorld(A.lo, _g, dir * S.gaitLag * amp * 0.45 * handGate);
        }
        // 重心：往着地脚那边挪 1 cm 级 + 骨盆微滚，脊椎反向一点（头不跟着歪）
        const cDiff = clamp((legs[0].contact || 0) - (legs[1].contact || 0), -1, 1);
        moveWorld(hips, _v2.copy(_l).multiplyScalar(-cDiff * 0.011 * hk * S.gaitW));
        rotWorld(hips, _f, cDiff * 1.1 * DEG * S.gaitW);
        if (spine[1]) rotWorld(spine[1], _f, -cDiff * 0.7 * DEG * S.gaitW);
      }
    }

    // ---- 5) 说话：手势按句子节奏触发，头随音节轻点
    const talking = S.t < S.talkUntil;
    // audioGest: talk-gesture.js drives arms / nods from the voice audio for this line → no clip gestures / text nods fighting its IK layer
    if (talking && api.audioGest) for (const ph of S.phrases) ph.done = true;   // gated phrases never fire late when the gate opens
    if (talking && !api.audioGest) {
      for (const ph of S.phrases) {
        if (ph.done || S.t < ph.t) continue;
        ph.done = true;
        const p = ph.first ? 0.8 : ph.len >= 5 ? 0.55 : ph.len >= 3 ? 0.3 : 0.12;
        const kind = ASK.test(ph.p) ? 'ask' : STRONG.test(ph.p) ? 'strong' : S.lineKind;
        const sitG = (st.seatW || 0) > 0.5;
        const GL = sitG ? gestSeat : gest;
        if (!far && Math.random() < p && (st.aw < 0.4 || sitG) && st.ovW < 0.3 && !(GL.busy && GL.w > 0.25)) {
          const g = pickGesture(kind);
          if (g) {
            const a = rand(0.55, 0.88) * (kind === 'strong' ? 1.08 : kind === 'calm' ? 0.9 : 1) * (g.amp || 1);
            if (GL.start(g.id, clamp(a, 0.35, 0.95), rand(0.85, 1.18), 0)) { S.lastG.unshift(g.id); S.lastG.length = Math.min(S.lastG.length, 2); }
          }
        }
        if (sitG) S.seatKick = ph.first ? rand(2, 3.5) : rand(0.8, 2);
        // 句首重音 + 头的小幅歪斜换一下
        api.nod(1, S.t + 0.02, ph.first ? rand(3, 4.5) : rand(1.8, 3.2));
        S.rollT = rand(-3, 3) * DEG;
        if (ASK.test(ph.p)) { S.rollT = rand(3, 5) * DEG * (Math.random() < 0.5 ? -1 : 1); S.nods.push({ t: ph.end - 0.15, d: 0.5, a: -2.5 * DEG }); }
      }
      // 音节重音：句子中间每 0.25–0.55 秒一下很轻的点
      if (S.t > S.accentNext) {
        const inPhrase = S.phrases.some(ph => S.t >= ph.t && S.t < ph.end);
        if (inPhrase) S.nods.push({ t: S.t, d: rand(0.2, 0.3), a: rand(0.8, 2.0) * DEG });
        S.accentNext = S.t + rand(0.25, 0.55);
      }
    } else if (S.rollT && S.t > S.talkUntil + 0.5) S.rollT = 0;

    // ---- 6) 头：看向 + 待机四处看 + 转身时头先转 + 点头
    if (!api.headLife || far) return;
    const yawLim = (72 + 23 * seatedW) * DEG, corrLim = (85 + 25 * seatedW) * DEG; let tgt = false, wT = 0;
    if (S.look && S.t > S.look.until) S.look = null;
    if (S.convLook && S.t > S.convLook.until) S.convLook = null;
    const lk = S.look && S.t >= S.look.from ? S.look : (S.convLook && S.t >= S.convLook.from ? S.convLook : null);
    head.getWorldPosition(_v);
    let tYaw = 0, tPitch = 0;
    if (lk) {
      const p = resolve(lk.tg, _v2);
      if (p) {
        p.sub(_v);
        const hl = Math.hypot(p.x, p.z);
        if (hl > 0.05) {
          tYaw = Math.atan2(_g.crossVectors(_f, p).dot(UP), _f.dot(p));
          tPitch = Math.atan2(p.y, hl);
          tgt = true; wT = lk.w ?? 1;
          // 在背后：头转到极限就算了，不硬扭
          if (Math.abs(tYaw) > 115 * DEG) wT *= 0.5;
        }
      }
    }
    if (!tgt) {
      // 留意（没有对话目标时）：
      //   主角（camLook）：头顺着镜头看的方向转（GTA 式，镜头往哪看人就往哪瞟），镜头正对着脸时看镜头
      //   路人：主角走近（4.5 m 内、在身前 ±80°）时偶尔看过去 1.5–3.5 秒
      let att = false;
      if (CAM && idleW > 0.45 && !talking && st.aw < 0.3) {
        if (api.camLook) {
          _v2.set(0, 0, -1).applyQuaternion(CAM.quaternion);
          let y = Math.atan2(_g.crossVectors(_f, _v2).dot(UP), _f.dot(_v2)), pch = Math.asin(clamp(_v2.y, -1, 1)) * 0.55;
          if (Math.abs(y) > 112 * DEG) {               // 镜头在前面对着人：看镜头
            _v2.copy(CAM.position).sub(_v); y = Math.atan2(_g.crossVectors(_f, _v2).dot(UP), _f.dot(_v2)); pch = Math.atan2(_v2.y, Math.hypot(_v2.x, _v2.z));
          }
          if (Math.abs(y) < 95 * DEG) { tYaw = y * 0.8; tPitch = clamp(pch, -25 * DEG, 18 * DEG); wT = 0.7 * idleW; att = true; }
        } else if (ATT && performance.now() - ATT.at < 250) {
          const pt = ATT.fn(_v2);
          if (pt && S.t > S.attendNext) {
            pt.sub(_v); const d = pt.length();
            const y = Math.atan2(_g.crossVectors(_f, pt).dot(UP), _f.dot(pt));
            if (!S.attend && d < 4.5 && d > 0.4 && Math.abs(y) < 80 * DEG && Math.random() < dt * 0.9) S.attend = { until: S.t + rand(1.5, 3.5) };
            if (S.attend && (S.t > S.attend.until || d > 6)) { S.attend = null; S.attendNext = S.t + rand(3, 8); }
            if (S.attend) { tYaw = y; tPitch = Math.atan2(pt.y, Math.hypot(pt.x, pt.z)); wT = 0.9; att = true; }
          }
        }
      } else if (S.attend) { S.attend = null; S.attendNext = S.t + rand(2, 5); }
      // 待机四处看
      if (!att && idleW > 0.6 && !talking) {
        if (!S.gaze && S.t > S.gazeNext) {
          const r = Math.random();
          S.gaze = r < 0.7 ? { yaw: rand(14, 42) * DEG * (Math.random() < 0.5 ? -1 : 1), pitch: rand(-10, 6) * DEG, until: S.t + rand(0.9, 2.4) }
            : r < 0.85 ? { yaw: rand(-10, 10) * DEG, pitch: rand(-22, -14) * DEG, until: S.t + rand(0.8, 1.8) }
            : { yaw: rand(-6, 6) * DEG, pitch: rand(4, 10) * DEG, until: S.t + rand(0.8, 1.6) };
        }
        if (S.gaze && S.t > S.gaze.until) { S.gaze = null; S.gazeNext = S.t + rand(2.5, 8); }
      } else if (S.gaze) { S.gaze = null; S.gazeNext = S.t + rand(2, 5); }
      if (!att && S.gaze) { tYaw = S.gaze.yaw; tPitch = S.gaze.pitch; wT = 0.85; }
    }
    // 转身时头先往要转的方向看
    const lead = clamp(S.yawRate * 0.28, -38 * DEG, 38 * DEG) * (1 - st.aw);
    if (!tgt) { tYaw += lead; wT = Math.max(wT, clamp(Math.abs(lead) / (12 * DEG), 0, 1)); }
    tYaw = clamp(tYaw, -yawLim, yawLim); tPitch = clamp(tPitch, -38 * DEG, 30 * DEG);
    const W = S.lookW.step(wT, dt);
    const sy = S.yaw.step(wT > 0 ? tYaw : S.yaw.x, dt), sp = S.pitch.step(wT > 0 ? tPitch : S.pitch.x, dt);
    // 动画当前的视线（相对身体）
    head.getWorldQuaternion(_hq);
    _v2.copy(headFwdLocal).applyQuaternion(_hq);
    const aYaw = Math.atan2(_g.crossVectors(_f, _v2).dot(UP), _f.dot(_v2));
    const aPitch = Math.asin(clamp(_v2.y, -1, 1));
    const Wc = clamp(W, 0, 1);
    const dYaw = clamp(wrap(sy - aYaw), -corrLim, corrLim) * Wc;
    let dPitch = clamp(sp - aPitch, -40 * DEG, 40 * DEG) * Wc;
    S.dbgLook = [tYaw, tPitch, sy, sp, aYaw, aPitch, Wc].map((v, i) => +(i < 6 ? v / DEG : v).toFixed(1)); S.dbgLook.push(+(corrLim / DEG).toFixed(1));
    // 点头 / 重音
    let nod = 0;
    for (let i = S.nods.length - 1; i >= 0; i--) {
      const n = S.nods[i], x = (S.t - n.t) / n.d;
      if (x >= 1) { S.nods.splice(i, 1); continue; }
      if (x > 0) nod += n.a * Math.sin(Math.PI * x);
    }
    dPitch -= nod;
    dPitch += S.gaitPitch || 0;   // 4b) 步态头微动
    const roll = S.roll.step(S.rollT, dt);
    if (Math.abs(dYaw) > 1e-4) {
      if (chest) rotWorld(chest, UP, dYaw * 0.18);
      if (neck) rotWorld(neck, UP, dYaw * (chest ? 0.34 : 0.45));
      rotWorld(head, UP, dYaw * (neck ? 0.48 : 0.55));
    }
    if (Math.abs(dPitch) > 1e-4) {
      // 绕 up×fwd 正转会把脸往下压，所以抬头取负
      const ax = _g.crossVectors(UP, _f);
      if (neck) rotWorld(neck, ax, -dPitch * 0.4);
      rotWorld(head, ax, -dPitch * (neck ? 0.6 : 1));
    }
    if (Math.abs(roll) > 1e-4) { head.getWorldQuaternion(_hq); _v2.copy(headFwdLocal).applyQuaternion(_hq); rotWorld(head, _v2, roll); }
    // ---- 6b) 眼睛：有看向目标时两只眼各自对准目标（自然带出聚散），相对头限制在 ±30° / ±22°；再叠扫视
    //   默认关：眼球归面部那边（web/face-life.js / lipsync.js）管，两边都转眼骨会叠加。面部那边要用这一套就设 life.eyesOn = true
    if (eyes.length && api.eyesOn) {
      if (S.t > S.sacNext) {
        const r = lk ? 1.3 : talking ? 2.5 : 5;
        S.sacY = rand(-r, r) * DEG; S.sacP = rand(-r, r) * 0.55 * DEG;
        S.sacNext = S.t + (lk ? rand(0.3, 1.1) : rand(0.5, 1.8));
      }
      head.getWorldQuaternion(_hq);
      const hf = _eF.copy(headFwdLocal).applyQuaternion(_hq).normalize();
      const hr = _eR.crossVectors(hf, UP); if (hr.lengthSq() < 1e-6) hr.copy(_l); hr.normalize();
      const hu = _eU.crossVectors(hr, hf).normalize();
      const tp = lk ? resolve(lk.tg, _eT) : null;
      for (const e of eyes) {
        e.b.getWorldPosition(_eP);
        let ey = 0, ep = 0;
        if (tp) { _eD.subVectors(tp, _eP); const x = _eD.dot(hr), y = _eD.dot(hu), z = _eD.dot(hf); ey = Math.atan2(x, z); ep = Math.atan2(y, Math.hypot(x, z)); }
        ey = clamp(ey + S.sacY, -30 * DEG, 30 * DEG); ep = clamp(ep + S.sacP, -22 * DEG, 20 * DEG);
        e.y += (ey - e.y) * dk(28, dt); e.p += (ep - e.p) * dk(28, dt);
        _eD.copy(hf).multiplyScalar(Math.cos(e.p) * Math.cos(e.y)).addScaledVector(hr, Math.cos(e.p) * Math.sin(e.y)).addScaledVector(hu, Math.sin(e.p));
        e.b.getWorldQuaternion(_eQ); _eC.copy(e.fwd).applyQuaternion(_eQ);
        if (_eC.lengthSq() > 1e-8 && _eD.lengthSq() > 1e-8) { _eQ2.setFromUnitVectors(_eC.normalize(), _eD.normalize()); rotWorldQ(e.b, _eQ2); }
      }
    }
  };
  const _eF = new THREE.Vector3(), _eR = new THREE.Vector3(), _eU = new THREE.Vector3(), _eT = new THREE.Vector3(), _eP = new THREE.Vector3(), _eD = new THREE.Vector3(), _eC = new THREE.Vector3();
  const _eQ = new THREE.Quaternion(), _eQ2 = new THREE.Quaternion();
  // ---------------------------------------------------------------- 7) 手：够东西（拍棋子、敲骰子、掷骰、推杯子……）
  //   reach('L' | 'R' | 'auto', 目标（Vector3 | Object3D | (out)=>Vector3）, { dur 淡入秒, lean 最多前倾弧度, keepRot 手腕保持原朝向的比例 })
  //   reach(side, null, { dur }) 放开。目标是手腕的位置（调用方自己按物体加偏移）；够不着时上身往目标那边前倾一点
  //   在所有程序化层（锁脚 / 看向 / 体态校正）之后做，由 hero-motion 的 update 最后调用 hands()
  const _rt = new THREE.Vector3(), _rs = new THREE.Vector3(), _rax = new THREE.Vector3(), _rh = new THREE.Vector3(), _rf = new THREE.Vector3();
  const _rq0 = new THREE.Quaternion(), _rq1 = new THREE.Quaternion(), _leanDir = new THREE.Vector3();
  api.reach = (side, target, o = {}) => {
    if (side === 'auto') {
      const p = target && resolve(target, _rt);
      if (!p) return false;
      const dl = arms.L ? arms.L.up.getWorldPosition(_rs).distanceToSquared(p) : 1e9, dr = arms.R ? arms.R.up.getWorldPosition(_rs).distanceToSquared(p) : 1e9;
      side = dl < dr ? 'L' : 'R';
    }
    const A = arms[side]; if (!A) return false;
    if (target) {
      // 手已经伸着、换一个目标：从旧目标点平滑移过去（不然手腕一帧跳到新位置）
      if (A.w > 0.01 && A.tg) { const p0 = resolve(A.tg, new THREE.Vector3()); if (p0) { A.from = p0; A.bt = 0; A.bd = o.dur ?? 0.35; } } else A.from = null;
      A.tg = target; A.tw = o.weight ?? 1; A.inT = o.dur ?? 0.35; A.lean = o.lean ?? 0.4; A.keepRot = o.keepRot ?? 0.7; A.aim = o.aim || null;
      // avoid：手臂要绕开的静态网格（屏风、桌沿……）：手腕位置不变，手肘绕“肩-腕”轴转（肘部摆位），挑不穿的角度
      // rise：够不着时允许从椅子上欠身（米，胯往上 / 往目标挪，脚钉在原地）；只有显式给了才用，默认 0
      if (o.avoid !== undefined) A.avoid = o.avoid; else if (!A.w) A.avoid = null;
      if (o.rise !== undefined) A.rise = o.rise; else if (!A.w) A.rise = 0;
      A.pad = o.pad ?? A.pad ?? 0.045;
      // grip：手到了以后手指握合的程度（0 张开 · 0.3 捏 / 按 · 0.6 握小东西 · 0.8 握听筒 / 杯子）；换目标时没给就松开
      A.grip = o.grip ?? 0;
      // grasp：目标点是“手里握着的那个点”（拇指尖和食指 / 中指第二节的中点），不是手腕 —— 解完 IK 再按实际的抓握点补一次，
      //   手指正好落在物体上（原来目标是手腕 + 估计的偏移，手常常停在物体旁边 5–10 cm）
      A.grasp = !!o.grasp;
      // carry：{ obj, off }：手握住以后物体跟着抓握点走（物体原点 = 抓握点 + off，off 是世界坐标偏移，可以是函数）；
      //   换目标时不给就保持，放开手（reach(side, null)）或给 carry: null 时物体留在当时的位置
      if (o.carry !== undefined) { A.carry = o.carry; A.carryW = 0; }
      // aim：手指朝向这个点（捏棋子、抓骰子）；手指方向取中指（没有就食指 / 第一根子骨）
      if (A.aim && !A.fing) A.fing = A.hd.children.find(c => c.isBone && /middle/i.test(c.name)) || A.hd.children.find(c => c.isBone && /index/i.test(c.name)) || A.hd.children.find(c => c.isBone);
    }
    else { A.tw = 0; A.outT = o.dur ?? 0.35; A.carry = null; }
    return side;
  };
  // 手里的抓握点（世界坐标）：拇指末节和食指 / 中指第二节的中点；没有手指骨的模型退回手腕
  const _gv = new THREE.Vector3(), _gv2 = new THREE.Vector3(), _gp = new THREE.Vector3(), _gd = new THREE.Vector3(), _gq = new THREE.Quaternion();
  const graspBones = A => {
    if (A.gb) return A.gb;
    const chainOf = re => { const c = A.hd.children.find(x => x.isBone && re.test(x.name)); const ch = []; let b = c; while (b && b.isBone && ch.length < 4) { ch.push(b); b = b.children.find(x => x.isBone); } return ch; };
    const th = chainOf(/thumb/i), md = chainOf(/middle/i), ix = chainOf(/index/i);
    return (A.gb = { th: th.length ? th[Math.min(th.length - 1, 2)] : null, md: md[1] || md[0] || null, ix: ix[1] || ix[0] || null });
  };
  const graspPt = (A, out) => {
    const g = graspBones(A);
    if (!g.th || !(g.md || g.ix)) return A.hd.getWorldPosition(out);
    g.th.getWorldPosition(out);
    if (g.md && g.ix) { g.md.getWorldPosition(_gv); g.ix.getWorldPosition(_gv2); _gv.add(_gv2).multiplyScalar(0.5); } else (g.ix || g.md).getWorldPosition(_gv);
    return out.add(_gv).multiplyScalar(0.5);
  };
  api.graspPoint = (side, out = new THREE.Vector3()) => (arms[side] ? graspPt(arms[side], out) : null);
  api.reachW = side => (arms[side] ? arms[side].w : 0);
  api.reachDbg = side => { const A = arms[side]; return A ? { w: +A.w.toFixed(2), sw: +((A.sw || 0) / DEG).toFixed(1), pen: A.swPen || 0, rise: +(S.riseS || 0).toFixed(3), gap: A.gap ?? null, arc: +(A.arcH || 0).toFixed(3) } : null; };
  // 手肘摆位避障：手腕不动，整条手臂绕“肩-腕”连线转 θ（肘部抬起 / 外展），在 ±120° 里挑穿得最少、转得最少的角度；
  //   穿插量 = 上臂 / 前臂 / 手掌上的采样点落进障碍物（局部包围盒外扩 pad）的深度之和。挑出来的角度弹簧平滑，不会一帧甩过去
  const _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _sc = new THREE.Vector3(), _sd = new THREE.Vector3(), _sp = new THREE.Vector3(), _sax = new THREE.Vector3();
  const _sq = new THREE.Quaternion(), _sm = new THREE.Matrix4();
  const SW_CAND = []; for (let d = -120; d <= 120; d += 12) SW_CAND.push(d * DEG);
  // 从 a 到 b 的直线路径要往上拱多高才能从障碍上沿越过去（米）。只看局部 y 朝上的板（屏风、桌沿挡板）：
  //   路径点落在板的 x / z 范围里（外扩 pad）且低于上沿 + pad，就要抬；拱形 4t(1-t)，所以需要的高度 / 4t(1-t)
  const _ra = new THREE.Vector3(), _aq = new THREE.Vector3(), _ab = new THREE.Vector3();
  const arcNeed = (A, a, b) => {
    const list = typeof A.avoid === 'function' ? A.avoid() : A.avoid;
    if (!list || !list.length) return 0;
    const pad = (A.pad || 0.045) + 0.02;
    let need = 0;
    for (const m of list) {
      if (!m || !m.geometry) continue;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      m.updateWorldMatrix(true, false);
      const inv = (m.userData.__inv || (m.userData.__inv = new THREE.Matrix4())).copy(m.matrixWorld).invert(), bb = m.geometry.boundingBox;
      for (let i = 1; i < 12; i++) {
        const t = i / 12;
        _aq.lerpVectors(a, b, t).applyMatrix4(inv);
        if (_aq.x < bb.min.x - pad || _aq.x > bb.max.x + pad || _aq.z < bb.min.z - pad || _aq.z > bb.max.z + pad) continue;
        if (_aq.y > bb.max.y + pad || _aq.y < bb.min.y - 0.3) continue;
        _ab.set(_aq.x, bb.max.y + pad, _aq.z).applyMatrix4(m.matrixWorld);
        const h = _ab.y - _aq.copy(a).lerp(b, t).y;
        if (h > 0) need = Math.max(need, h / Math.max(4 * t * (1 - t), 0.35));
      }
    }
    return Math.min(need, 0.35);
  };
  const swivel = (A, e, dt) => {
    const list = typeof A.avoid === 'function' ? A.avoid() : A.avoid;
    if (!list || !list.length) return;
    const boxes = [];
    for (const m of list) {
      if (!m || !m.geometry) continue;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      m.updateWorldMatrix(true, false);
      boxes.push({ inv: (m.userData.__inv || (m.userData.__inv = new THREE.Matrix4())).copy(m.matrixWorld).invert(), bb: m.geometry.boundingBox });
    }
    if (!boxes.length) return;
    const pad = A.pad;
    const pen = () => {
      A.up.getWorldPosition(_sa); A.lo.getWorldPosition(_sb); A.hd.getWorldPosition(_sc);
      if (A.fing) A.fing.getWorldPosition(_sd).sub(_sc).multiplyScalar(2.2).add(_sc); else _sd.copy(_sc);
      let s = 0;
      for (const [p0, p1, t0] of [[_sa, _sb, 0.25], [_sb, _sc, 0], [_sc, _sd, 0]]) {
        for (let i = 0; i <= 5; i++) {
          const t = t0 + (1 - t0) * i / 5;
          for (const B of boxes) {
            _sp.lerpVectors(p0, p1, t).applyMatrix4(B.inv);
            const b = B.bb;
            const d = Math.min(_sp.x - b.min.x + pad, b.max.x + pad - _sp.x, _sp.y - b.min.y + pad, b.max.y + pad - _sp.y, _sp.z - b.min.z + pad, b.max.z + pad - _sp.z);
            if (d > 0) s += d;
          }
        }
      }
      return s;
    };
    A.up.getWorldPosition(_sa); A.hd.getWorldPosition(_sc);
    _sax.subVectors(_sc, _sa); if (_sax.lengthSq() < 1e-8) return; _sax.normalize();
    _sq.copy(A.up.quaternion);
    const cur = A.sw || 0;
    let best = 0, bc = Infinity, cc = Infinity;
    for (const th of SW_CAND) {
      A.up.quaternion.copy(_sq); A.up.updateMatrixWorld(true); rotWorld(A.up, _sax, th);
      const c = pen() * 40 + Math.abs(th) * 0.01 + Math.abs(th - cur) * 0.004;
      if (c < bc) { bc = c; best = th; }
    }
    // 现在的角度也算一次：差不多一样好就别换（防抖）
    A.up.quaternion.copy(_sq); A.up.updateMatrixWorld(true); rotWorld(A.up, _sax, cur);
    cc = pen() * 40 + Math.abs(cur) * 0.01;
    const goal = cc - bc > 0.01 ? best : cur;
    A.swT = goal;
    // 限速：弹簧一帧能追上 75% 的差距（卡一帧 dt=0.1 时 ±120° 候选角会一拍转 60°+），摆臂最多每秒 300°
    const swStep = (goal - cur) * dk(goal === 0 && cc < 0.02 ? 6 : 14, dt), swMax = 300 * DEG * dt;
    A.sw = cur + Math.max(-swMax, Math.min(swMax, swStep));
    A.up.quaternion.copy(_sq); A.up.updateMatrixWorld(true);
    rotWorld(A.up, _sax, A.sw * clamp(e * 3, 0, 1));
    A.swPen = +pen().toFixed(4);
  };
  // 手指握合：每根手指的三节绕“手指方向 × 手心法线”转（往手心里弯）。手心法线在静止姿态里求（食指根 − 小指根、手腕 → 中指根叉乘，
  //   取朝下的那一面：T / A 姿态手心朝下），存成手骨局部方向。末节没有子骨的模型（麦克）末节不弯
  const CURL = [48, 60, 42], CURL_T = [14, 22, 18];
  const _ca = new THREE.Vector3(), _cb = new THREE.Vector3(), _cv = new THREE.Vector3(), _cx = new THREE.Vector3(), _cn = new THREE.Vector3(), _cq = new THREE.Quaternion();
  const fingersOf = A => {
    if (A.fingers) return A.fingers;
    const ch = [];
    for (const c of A.hd.children) if (c.isBone && /thumb|index|middle|ring|pinky/i.test(c.name)) {
      const chain = []; let b = c; while (b && b.isBone && chain.length < 3) { chain.push(b); b = b.children.find(x => x.isBone); }
      ch.push({ thumb: /thumb/i.test(c.name), chain });
    }
    const RP = n => T.rest[n] && T.rest[n].p;
    const f0 = re => ch.find(f => re.test(f.chain[0].name));
    const idx = f0(/index/i), pk = f0(/pinky/i), md = f0(/middle/i);
    let nrm = null;
    if (idx && pk && md && RP(A.hd.name) && RP(idx.chain[0].name) && RP(pk.chain[0].name) && RP(md.chain[0].name)) {
      const fd = RP(md.chain[0].name).clone().sub(RP(A.hd.name)), ac = RP(idx.chain[0].name).clone().sub(RP(pk.chain[0].name));
      const n = fd.cross(ac);
      if (n.lengthSq() > 1e-10) { n.normalize(); if (n.dot(T.basis.up) > 0) n.negate(); nrm = n.applyQuaternion(T.rest[A.hd.name].q.clone().invert()); }
    }
    return (A.fingers = { ch: nrm ? ch : [], nrm });
  };
  const curl = (A, g) => {
    const F = fingersOf(A); if (!F.nrm) return;
    A.hd.getWorldQuaternion(_cq); _cn.copy(F.nrm).applyQuaternion(_cq);
    for (const f of F.ch) for (let i = 0; i < f.chain.length; i++) {
      const b = f.chain[i], nx = f.chain[i + 1] || b.children.find(x => x.isBone);
      if (!nx) continue;
      b.getWorldPosition(_ca); nx.getWorldPosition(_cb);
      _cv.subVectors(_cb, _ca); _cx.crossVectors(_cv, _cn);
      if (_cx.lengthSq() < 1e-12) continue;
      rotWorld(b, _cx.normalize(), g * (f.thumb ? CURL_T[i] : CURL[i]) * DEG);
    }
  };
  api.hands = dt => {
    if (!ok) return;
    dt = Math.min(Math.max(dt, 1e-4), 0.1);
    let act = null;
    for (const s of ['L', 'R']) {
      const A = arms[s]; if (!A || (!A.tg && A.w <= 0)) continue;
      const rate = 1 / Math.max(A.tw > A.w ? A.inT : A.outT, 0.05);
      A.w = A.tw > A.w ? Math.min(A.tw, A.w + rate * dt) : Math.max(A.tw, A.w - rate * dt);
      if (A.w <= 0) { A.tg = null; A.w = 0; A.from = null; A.sw = 0; A.gs = 0; A.arcH = 0; A.elbA = undefined; A.elbU = undefined; continue; }
      const p = resolve(A.tg, A.p || (A.p = new THREE.Vector3())); if (!p) continue;
      if (A.from) { A.bt += dt; const k = ease(clamp(A.bt / A.bd, 0, 1)); p.lerpVectors(A.from, p.clone(), k); if (k >= 1) A.from = null; }
      (act || (act = [])).push(A);
    }
    if (!act) return;
    model.updateMatrixWorld(true);
    // 欠身（只对给了 rise 的手）：够不着的距离一部分靠胯离开椅面、往目标挪，脚由腿 IK 钉在原地（膝盖跟着伸开）
    let rise = 0;
    for (const A of act) {
      if (!(A.rise > 0) || !LIFE_FIX.rise) continue;
      A.up.getWorldPosition(_rs);
      const len = _rs.distanceTo(A.lo.getWorldPosition(_rh)) + _rh.distanceTo(A.hd.getWorldPosition(_rf));
      const over = _rs.distanceTo(A.p) - len * 0.9;
      const r = clamp(over * 0.6, 0, A.rise) * ease(A.w);
      if (r > rise) { rise = r; _leanDir.subVectors(A.p, _rs).setY(0); }
    }
    S.riseS = (S.riseS || 0) + (rise - (S.riseS || 0)) * dk(rise > (S.riseS || 0) ? 7 : 5, dt);
    if (S.riseS > 1e-3 && _leanDir.lengthSq() > 1e-6) {
      const feet = legs.map(l => [l.foot.getWorldPosition(new THREE.Vector3()), l.foot.getWorldQuaternion(new THREE.Quaternion())]);
      _leanDir.normalize();
      moveWorld(hips, _v.set(_leanDir.x * S.riseS * 0.8, S.riseS, _leanDir.z * S.riseS * 0.8));
      legs.forEach((l, i) => { solveLeg(l.thigh, l.calf, l.foot, feet[i][0], _leanDir); setWorldQuat(l.foot, feet[i][1]); });
      model.updateMatrixWorld(true);
    }
    // 够不着：整个上身从腰往目标方向前倾（两只手一起够时取最大的那个）；分到两节脊椎上（背弯成弧，不是从腰折一下）
    let lean = 0;
    for (const A of act) {
      const p = A.p;
      A.up.getWorldPosition(_rs);
      const len = _rs.distanceTo(A.lo.getWorldPosition(_rh)) + _rh.distanceTo(A.hd.getWorldPosition(_rf));
      const over = _rs.distanceTo(p) - len * 0.9;
      if (over > 0 && A.lean > 0) {
        const a = clamp(over / 0.42, 0, A.lean) * ease(A.w);
        if (a > lean) { lean = a; _leanDir.subVectors(p, _rs).setY(0); }
      }
    }
    if (lean > 1e-3 && _leanDir.lengthSq() > 1e-6 && spine.length) {
      _leanDir.normalize();
      _rax.crossVectors(UP, _leanDir).normalize();
      if (spine.length > 1) { rotWorld(spine[0], _rax, lean * 0.65); rotWorld(spine[1], _rax, lean * 0.35); } else rotWorld(spine[0], _rax, lean);
    }
    for (const A of act) {
      const p = A.p;
      const e = ease(A.w);
      A.hd.getWorldQuaternion(_rq0);
      A.hd.getWorldPosition(_rh).lerp(p, e);
      // 手的路径绕过障碍（屏风）：从动画里手的位置直线插到目标会从屏风中间穿过去 —— 沿这条线采样，
      //   落在某块板的投影里、又低于板的上沿（+ 手的厚度）的地方，整条路径往上拱，拱高按最需要的那一点定（弹簧平滑）。
      //   手到了以后（e=1）不拱；目标自己从屏风上方移过去的时候（拍怪物）也按同样的办法检查手腕 → 目标这一段
      if (A.avoid && LIFE_FIX.avoid) {
        A.hd.getWorldPosition(_ra);
        const need = arcNeed(A, _ra, p);
        A.arcH = (A.arcH || 0) + (need - (A.arcH || 0)) * dk(need > (A.arcH || 0) ? 30 : 8, dt);
        const bump = 4 * e * (1 - e);
        if (A.arcH > 1e-3 && bump > 1e-3) _rh.y += A.arcH * bump;
      }
      _rf.copy(S.fw || UP).negate();        // 手臂伸直时的弯曲方向提示：手肘往后
      solveLeg(A.up, A.lo, A.hd, _rh, _rf);
      // 肘部朝向：两段骨 IK 保留动画里手臂的弯曲平面，坐着 / 垂手的素材伸手时手肘常常朝前或朝里（手臂像假人一样平伸）。
      //   往“朝下、略朝外、略朝后”转过去一半（真人够东西时手肘自然下垂外展）；有避障时以这个为起点再挑角度
      if (LIFE_FIX.elbow && A.elbow !== false) {
        A.up.getWorldPosition(_sa); A.lo.getWorldPosition(_sb); A.hd.getWorldPosition(_sc);
        _sax.subVectors(_sc, _sa);
        if (_sax.lengthSq() > 1e-6) {
          _sax.normalize();
          _sp.subVectors(_sb, _sa); _sp.addScaledVector(_sax, -_sp.dot(_sax));
          _sd.crossVectors(S.fw || _f, UP).normalize();          // 角色的右
          if (A === arms.L) _sd.negate();                          // 这只手臂的外侧
          _sd.multiplyScalar(0.55).add(_v2.set(0, -1, 0)).addScaledVector(S.fw || _f, -0.25);
          _sd.addScaledVector(_sax, -_sd.dot(_sax));
          if (_sp.lengthSq() > 1e-6 && _sd.lengthSq() > 1e-6) {
            _sp.normalize(); _sd.normalize();
            const ang = Math.atan2(_v2.crossVectors(_sp, _sd).dot(_sax), _sp.dot(_sd));
            // atan2 在 ±180°（动画里的肘平面正好跟目标方向相反）翻号，ang × 0.5 就是一帧 ±90° 的跳变（m02 乔伊斯递听筒时右臂）：对这个角度做弹簧平滑，翻号变成约 0.1 s 的过渡
            // 先把角度接续到上一帧（解缠，翻号处连续地走过 180° 而不是跳到 -180°），再弹簧平滑
            let u = ang;
            if (A.elbU !== undefined) { let d = ang - A.elbU; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); u = A.elbU + d; }
            A.elbU = u;
            const th = u * 0.5;
            A.elbA = A.elbA === undefined ? th : A.elbA + (th - A.elbA) * dk(14, dt);
            rotWorld(A.up, _sax, A.elbA * e);
          }
        }
      }
      if (A.avoid && LIFE_FIX.avoid) swivel(A, e, dt);
      // 手腕：保持动画里的世界朝向（不跟着上臂一起甩），按比例
      if (A.keepRot > 0) { A.hd.getWorldQuaternion(_rq1); _rq1.slerp(_rq0, A.keepRot * e); setWorldQuat(A.hd, _rq1); }
      if (A.aim && A.fing) {
        const ap = resolve(A.aim, _rt);
        if (ap) {
          A.hd.getWorldPosition(_rh); A.fing.getWorldPosition(_rs);
          _rs.sub(_rh); ap.sub(_rh);
          if (_rs.lengthSq() > 1e-8 && ap.lengthSq() > 1e-8) { _rq1.setFromUnitVectors(_rs.normalize(), ap.normalize()); _rq0.identity().slerp(_rq1, e); rotWorldQ(A.hd, _rq0); }
        }
      }
      // 手指握合 / 松开都有个过程（约 0.1 s），换目标时不会一帧张开
      A.gs = (A.gs || 0) + ((A.grip || 0) * clamp((e - 0.5) / 0.5, 0, 1) - (A.gs || 0)) * dk(16, dt);
      const g = A.gs;
      if (g > 1e-3 && LIFE_FIX.grip) curl(A, g);
      // 按实际抓握点补一次（手腕整体平移、手的世界朝向不变，手指的弯曲是局部的、跟着走）
      if (A.grasp && LIFE_FIX.grip) {
        for (let it = 0; it < 2; it++) {
          graspPt(A, _gp); _gd.subVectors(p, _gp).multiplyScalar(e);
          if (_gd.lengthSq() < 1e-8) break;
          A.hd.getWorldQuaternion(_gq); A.hd.getWorldPosition(_rh).add(_gd);
          solveLeg(A.up, A.lo, A.hd, _rh, _rf); setWorldQuat(A.hd, _gq);
        }
        A.gap = +graspPt(A, _gp).distanceTo(p).toFixed(3);
      }
      // 拿着的东西跟着手走：手到了（e > 0.85）以后 0.1 s 内从原位挪进手里，之后每帧贴在抓握点上
      if (A.carry && A.carry.obj && LIFE_FIX.grip) {
        const c = A.carry, ob = c.obj;
        A.carryW = e > 0.85 ? Math.min(1, (A.carryW || 0) + dt / 0.1) : A.carryW || 0;
        if (A.carryW > 0 && ob.parent) {
          graspPt(A, _gp);
          if (c.off) _gp.add(typeof c.off === 'function' ? c.off(_gv) : c.off);
          ob.parent.updateWorldMatrix(true, false);
          ob.parent.worldToLocal(_gp);
          if (A.carryW < 1) ob.position.lerp(_gp, A.carryW); else ob.position.copy(_gp);
        }
      }
    }
  };
  return api;
}
