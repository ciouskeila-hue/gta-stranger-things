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
  const stance = new PoseLayer(model, sClips, n => UPPER(n) && !/spine/i.test(n), () => 1, true);
  stance.inL = 2.2; stance.outL = 2.6;
  const gestures = lib.gestures.filter(g => gest.has(g.id));

  // 状态
  const S = {
    t: Math.random() * 10, prevPos: new THREE.Vector3(), prevYaw: 0, init: false, yawRate: 0, accel: 0, prevSpeed: 0,
    acc: new THREE.Vector3(), tilt: 0, tiltAxis: new THREE.Vector3(1, 0, 0), drop: 0,
    shift: 0, shiftT: 0, shiftNext: rand(3, 8), breath: Math.random() * 6, breathRate: rand(0.21, 0.27), exert: 0,
    look: null, convLook: null, lookW: new Spring(7), yaw: new Spring(8.5), pitch: new Spring(8.5),
    gaze: null, gazeNext: rand(1.5, 5),
    nods: [], accentNext: 0, roll: new Spring(5), rollT: 0,
    talkUntil: -1, phrases: [], busy: '', lastG: [], listenUntil: -1, stanceUntil: -1, lineKind: 'calm',
    ikW: 0, legLen: 0, legLenK: 1, moveT: -9, stepEnd: -9, steps: 0, ankleH: 0,
    attend: null, attendNext: rand(1, 3), stale: 0, rateAdj: 1, lift: 0,
  };
  const _f = new THREE.Vector3(), _l = new THREE.Vector3(), _p = new THREE.Vector3(), _g = new THREE.Vector3();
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
    headLife: true, ikOn: true, camLook: false,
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
        look: !!(S.look || S.convLook), lookW: +S.lookW.x.toFixed(2), lookDeg: S.dbgLook, attend: !!S.attend, steps: S.steps, stale: S.stale, rateAdj: +S.rateAdj.toFixed(3), talking: S.t < S.talkUntil, nods: S.nods.length,
        gesture: gest.id, gW: +gest.w.toFixed(2), stance: stance.id, sW: +stance.w.toFixed(2),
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
    // 站姿：走起来 / 时间到就放下
    if (stance.id && (S.t > S.stanceUntil || moving > 0.3)) stance.stop();
    stance.apply(dt, gain * (1 - moving), false);
    gest.apply(dt, gain * (1 - moving * 0.5), true);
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
      const lt = (st.seatLift || 0) * (st.seatW || 0);
      S.lift = lt >= S.lift ? lt : S.lift + (lt - S.lift) * dk(3, dt);
      if (S.lift > 1e-4 && hips) {
        for (const l of legs) { l.foot.getWorldPosition(l.anim); l.foot.getWorldQuaternion(l.q); }
        moveWorld(hips, _v.set(0, S.lift, 0));
        for (const l of legs) { solveLeg(l.thigh, l.calf, l.foot, l.anim, _f); setWorldQuat(l.foot, l.q); }
      }
    }
    if (!LIFE_ON) { api.warpOK = false; return; }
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

    // ---- 4) 脚：着地锁定 + 贴地 + 转身踏步，然后两段骨 IK
    const ikTarget = (api.ikOn && !far ? 1 : 0) * stillBody;
    S.ikW += (ikTarget - S.ikW) * dk(ikTarget > S.ikW ? 6 : 12, dt);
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
          (l.nrm || (l.nrm = new THREE.Vector3())).set(-clamp(sx, -0.6, 0.6), 1, -clamp(sz, -0.6, 0.6)).normalize();
        } else if (l.nrm) l.nrm.set(0, 1, 0);
      }
      // 待机 / 原地转身：锁住的脚离动画位置远了就踏一步（一次只动一只）
      const idleMode = idleW > 0.6 && speed < 0.35;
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
          if (!idleMode) {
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
          if (idleMode) {
            l.lw += (1 - l.lw) * dk(20, dt);
            // 刚停下的 1.4 秒里阈值降低：停步时后脚 / 偏开的脚收一步回到站姿（停步过渡），之后才放宽
            const settling = S.t - S.moveT < 1.4;
            const thr = (settling ? 0.035 : 0.085) * hk;
            if (!other.step && S.t - S.stepEnd > 0.06 && (drift > thr || ydrift > 26 * DEG)) {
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
          if (l.walkLock && !idleMode && speed > 0.5 && S.t - l.lockT > 0.12) {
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

    // ---- 5) 说话：手势按句子节奏触发，头随音节轻点
    const talking = S.t < S.talkUntil;
    if (talking) {
      for (const ph of S.phrases) {
        if (ph.done || S.t < ph.t) continue;
        ph.done = true;
        const p = ph.first ? 0.8 : ph.len >= 5 ? 0.55 : ph.len >= 3 ? 0.3 : 0.12;
        const kind = ASK.test(ph.p) ? 'ask' : STRONG.test(ph.p) ? 'strong' : S.lineKind;
        if (!far && Math.random() < p && st.aw < 0.4 && st.ovW < 0.3 && !(gest.busy && gest.w > 0.25)) {
          const g = pickGesture(kind);
          if (g) {
            const a = rand(0.55, 0.88) * (kind === 'strong' ? 1.08 : kind === 'calm' ? 0.9 : 1) * (g.amp || 1);
            if (gest.start(g.id, clamp(a, 0.35, 0.95), rand(0.85, 1.18), 0)) { S.lastG.unshift(g.id); S.lastG.length = Math.min(S.lastG.length, 2); }
          }
        }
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
    let tgt = false, wT = 0;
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
    tYaw = clamp(tYaw, -72 * DEG, 72 * DEG); tPitch = clamp(tPitch, -38 * DEG, 30 * DEG);
    const W = S.lookW.step(wT, dt);
    const sy = S.yaw.step(wT > 0 ? tYaw : S.yaw.x, dt), sp = S.pitch.step(wT > 0 ? tPitch : S.pitch.x, dt);
    // 动画当前的视线（相对身体）
    head.getWorldQuaternion(_hq);
    _v2.copy(headFwdLocal).applyQuaternion(_hq);
    const aYaw = Math.atan2(_g.crossVectors(_f, _v2).dot(UP), _f.dot(_v2));
    const aPitch = Math.asin(clamp(_v2.y, -1, 1));
    const Wc = clamp(W, 0, 1);
    const dYaw = clamp(wrap(sy - aYaw), -85 * DEG, 85 * DEG) * Wc;
    let dPitch = clamp(sp - aPitch, -40 * DEG, 40 * DEG) * Wc;
    S.dbgLook = [tYaw, tPitch, sy, sp, aYaw, aPitch, Wc].map((v, i) => +(i < 6 ? v / DEG : v).toFixed(1));
    // 点头 / 重音
    let nod = 0;
    for (let i = S.nods.length - 1; i >= 0; i--) {
      const n = S.nods[i], x = (S.t - n.t) / n.d;
      if (x >= 1) { S.nods.splice(i, 1); continue; }
      if (x > 0) nod += n.a * Math.sin(Math.PI * x);
    }
    dPitch -= nod;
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
  };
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
      // aim：手指朝向这个点（捏棋子、抓骰子）；手指方向取中指（没有就食指 / 第一根子骨）
      if (A.aim && !A.fing) A.fing = A.hd.children.find(c => c.isBone && /middle/i.test(c.name)) || A.hd.children.find(c => c.isBone && /index/i.test(c.name)) || A.hd.children.find(c => c.isBone);
    }
    else { A.tw = 0; A.outT = o.dur ?? 0.35; }
    return side;
  };
  api.reachW = side => (arms[side] ? arms[side].w : 0);
  api.reachDbg = side => { const A = arms[side]; return A ? { w: +A.w.toFixed(2), sw: +((A.sw || 0) / DEG).toFixed(1), pen: A.swPen || 0, rise: +(S.riseS || 0).toFixed(3) } : null; };
  // 手肘摆位避障：手腕不动，整条手臂绕“肩-腕”连线转 θ（肘部抬起 / 外展），在 ±120° 里挑穿得最少、转得最少的角度；
  //   穿插量 = 上臂 / 前臂 / 手掌上的采样点落进障碍物（局部包围盒外扩 pad）的深度之和。挑出来的角度弹簧平滑，不会一帧甩过去
  const _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _sc = new THREE.Vector3(), _sd = new THREE.Vector3(), _sp = new THREE.Vector3(), _sax = new THREE.Vector3();
  const _sq = new THREE.Quaternion(), _sm = new THREE.Matrix4();
  const SW_CAND = []; for (let d = -120; d <= 120; d += 12) SW_CAND.push(d * DEG);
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
    A.sw = cur + (goal - cur) * dk(goal === 0 && cc < 0.02 ? 6 : 14, dt);
    A.up.quaternion.copy(_sq); A.up.updateMatrixWorld(true);
    rotWorld(A.up, _sax, A.sw * clamp(e * 3, 0, 1));
    A.swPen = +pen().toFixed(4);
  };
  api.hands = dt => {
    if (!ok) return;
    dt = Math.min(Math.max(dt, 1e-4), 0.1);
    let act = null;
    for (const s of ['L', 'R']) {
      const A = arms[s]; if (!A || (!A.tg && A.w <= 0)) continue;
      const rate = 1 / Math.max(A.tw > A.w ? A.inT : A.outT, 0.05);
      A.w = A.tw > A.w ? Math.min(A.tw, A.w + rate * dt) : Math.max(A.tw, A.w - rate * dt);
      if (A.w <= 0) { A.tg = null; A.w = 0; A.from = null; A.sw = 0; continue; }
      const p = resolve(A.tg, A.p || (A.p = new THREE.Vector3())); if (!p) continue;
      if (A.from) { A.bt += dt; const k = ease(clamp(A.bt / A.bd, 0, 1)); p.lerpVectors(A.from, p.clone(), k); if (k >= 1) A.from = null; }
      (act || (act = [])).push(A);
    }
    if (!act) return;
    model.updateMatrixWorld(true);
    // 欠身（只对给了 rise 的手）：够不着的距离一部分靠胯离开椅面、往目标挪，脚由腿 IK 钉在原地（膝盖跟着伸开）
    let rise = 0;
    for (const A of act) {
      if (!(A.rise > 0)) continue;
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
      _rf.copy(S.fw || UP).negate();        // 手臂伸直时的弯曲方向提示：手肘往后
      solveLeg(A.up, A.lo, A.hd, _rh, _rf);
      if (A.avoid) swivel(A, e, dt);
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
    }
  };
  return api;
}
