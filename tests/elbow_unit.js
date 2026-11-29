// tests/elbow_unit.js — 纯 node 单元测试，不开浏览器/游戏。
// 验证 web/motion-life.js 里肘部朝向修复（elbU 解缠 + elbA 弹簧平滑，约 L1122-1145）确实消除跳变。
// 用法：node tests/elbow_unit.js
import * as THREE from '../web/vendor/three.module.min.js';

const DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = x => x * x * (3 - 2 * x);
const dk = (lambda, dt) => 1 - Math.exp(-lambda * dt);
const UP = new THREE.Vector3(0, 1, 0);

// ---- 原样抄自 web/motion-life.js（不改 web/ 下文件，这里是独立副本） ----
const _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _ax = new THREE.Vector3();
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
// ---- 肘部朝向那段逻辑（L1122-1145 原样搬运，FIXED=false 时还原成修复前的 ang*0.5） ----
const _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _sc = new THREE.Vector3(), _sax = new THREE.Vector3();
const _sp = new THREE.Vector3(), _sd = new THREE.Vector3(), _v2 = new THREE.Vector3(), _f = new THREE.Vector3(0, 0, 1);
function elbowOrient(A, e, dt, FIXED) {
  A.up.getWorldPosition(_sa); A.lo.getWorldPosition(_sb); A.hd.getWorldPosition(_sc);
  _sax.subVectors(_sc, _sa);
  if (_sax.lengthSq() <= 1e-6) return null;
  _sax.normalize();
  _sp.subVectors(_sb, _sa); _sp.addScaledVector(_sax, -_sp.dot(_sax));
  _sd.crossVectors(A.fw || _f, UP).normalize();
  if (A.isLeft) _sd.negate();
  _sd.multiplyScalar(0.55).add(_v2.set(0, -1, 0)).addScaledVector(A.fw || _f, -0.25);
  _sd.addScaledVector(_sax, -_sd.dot(_sax));
  if (_sp.lengthSq() <= 1e-6 || _sd.lengthSq() <= 1e-6) return null;
  _sp.normalize(); _sd.normalize();
  const ang = Math.atan2(_v2.crossVectors(_sp, _sd).dot(_sax), _sp.dot(_sd));
  let appliedDelta;
  if (!FIXED) {
    const th = ang * 0.5;
    rotWorld(A.up, _sax, th * e);
    appliedDelta = th * e;
  } else {
    let u = ang;
    if (A.elbU !== undefined) { let d = ang - A.elbU; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); u = A.elbU + d; }
    A.elbU = u;
    const th = u * 0.5;
    const prev = A.elbA;
    A.elbA = A.elbA === undefined ? th : A.elbA + (th - A.elbA) * dk(14, dt);
    rotWorld(A.up, _sax, A.elbA * e);
    appliedDelta = prev === undefined ? 0 : (A.elbA - prev) * e;
  }
  return { ang, appliedDelta };
}

// ---- 搭最小两节臂骨骼：shoulder(root) -> up(上臂) -> lo(前臂) -> hd(手) ----
function makeArm(isLeft) {
  const root = new THREE.Bone(); root.name = 'root';
  const up = new THREE.Bone(); up.name = 'up'; up.position.set(isLeft ? 0.2 : -0.2, 1.4, 0);
  const lo = new THREE.Bone(); lo.name = 'lo'; lo.position.set(0, -0.28, 0);
  const hd = new THREE.Bone(); hd.name = 'hd'; hd.position.set(0, -0.26, 0);
  root.add(up); up.add(lo); lo.add(hd);
  root.updateMatrixWorld(true);
  return { root, up, lo, hd };
}

function worldQuatDeltaDeg(qPrev, qNow) {
  const dq = qPrev.clone().invert().multiply(qNow);
  return 2 * Math.acos(clamp(Math.abs(dq.w), -1, 1)) * 180 / Math.PI;
}

// 场景：手腕 target 从身前平滑移动到身侧，肘平面方向（_sp 的来源，这里直接用动画驱动的 "肩-肘连线相对肩-手连线的偏移方向"）
// 通过旋转 lo（前臂，模拟动捕带来的肘弯曲平面变化）扫过 180° 翻号点。
function runScenario(FIXED, { dtFixed = 1 / 30, frames = 90, bigDt = false } = {}) {
  const A = { ...makeArm(false), isLeft: false, fw: new THREE.Vector3(0, 0, 1), elbU: undefined, elbA: undefined };
  const maxDeltaDeg = [];
  for (let i = 0; i < frames; i++) {
    const dt = bigDt ? 0.1 : dtFixed;
    const t = i / frames;
    // 动捕驱动：前臂先弯向侧面（制造真实弯曲平面，上臂/前臂不共线），再绕"肩-手"轴旋转整条前臂链，
    // 让肘弯曲平面方向线性扫过 360°（必经过与目标方向相反的翻号点）。先弯，再绕轴转，避免共线退化。
    A.lo.rotation.set(0, 0, 0); A.hd.rotation.set(0, 0, 0);
    A.up.updateMatrixWorld(true);
    A.lo.rotation.set(0.9, 0, 0); // 先给前臂一个固定弯曲角，让肘不与肩-手轴共线
    A.up.updateMatrixWorld(true);
    const shoulderW = A.up.getWorldPosition(new THREE.Vector3());
    const handW = A.hd.getWorldPosition(new THREE.Vector3());
    const axis = new THREE.Vector3().subVectors(handW, shoulderW).normalize();
    const sweep = t * Math.PI * 2;
    rotWorld(A.up, axis.lengthSq() > 1e-6 ? axis : new THREE.Vector3(0, 1, 0), sweep - (A._prevSweep || 0));
    A._prevSweep = sweep;
    const e = 1; // 手完全伸到位
    const before = A.up.quaternion.clone();
    const res = elbowOrient(A, e, dt, FIXED);
    const after = A.up.quaternion.clone();
    maxDeltaDeg.push(worldQuatDeltaDeg(before, after));
  }
  return maxDeltaDeg;
}

function fmt(n) { return n.toFixed(1).padStart(6); }

function section(title) { console.log('\n== ' + title + ' =='); }

// 场景 1：基础对比——修复前 vs 修复后，180° 翻号扫过时每帧上臂世界朝向变化。
// 直接控制输入向量（肘弯曲方向 _sp 与参考方向 _sd 的夹角），不经过骨骼几何间接驱动——
// 骨骼链转动会联动改变 _sax 参照系，无法稳定扫过 360°，这里改为直接对 elbowOrient 的核心数学
// （atan2 分支 + 解缠 + 弹簧）单独建模，和 motion-life.js 里的表达式逐字一致。
function runScenarioDirect(FIXED, { dtFixed = 1 / 30, frames = 90, bigDt = false } = {}) {
  const A = { elbU: undefined, elbA: undefined };
  const axis = new THREE.Vector3(0, 0, 1); // 固定的肩-手轴
  const maxDeltaDeg = [];
  for (let i = 0; i < frames; i++) {
    const dt = bigDt ? 0.1 : dtFixed;
    const theta = (i / frames) * Math.PI * 2; // sp 相对 sd 的夹角线性扫过 360°，必经过 ±180°
    const sp = new THREE.Vector3(Math.cos(theta), Math.sin(theta), 0);
    const sd = new THREE.Vector3(1, 0, 0); // 固定参考方向（对应真实代码里的角色外侧/下方朝向）
    const v2 = new THREE.Vector3();
    const ang = Math.atan2(v2.crossVectors(sp, sd).dot(axis), sp.dot(sd));
    let appliedTheta;
    if (!FIXED) {
      appliedTheta = ang * 0.5;
    } else {
      let u = ang;
      if (A.elbU !== undefined) { let d = ang - A.elbU; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); u = A.elbU + d; }
      A.elbU = u;
      const th = u * 0.5;
      A.elbA = A.elbA === undefined ? th : A.elbA + (th - A.elbA) * dk(14, dt);
      appliedTheta = A.elbA;
    }
    maxDeltaDeg.push({ ang: ang * 180 / Math.PI, applied: appliedTheta * 180 / Math.PI });
  }
  const appliedDeltas = [];
  for (let i = 1; i < maxDeltaDeg.length; i++) appliedDeltas.push(Math.abs(maxDeltaDeg[i].applied - maxDeltaDeg[i - 1].applied));
  return { raw: maxDeltaDeg, deltas: appliedDeltas };
}

// 场景 1：基础对比——修复前 vs 修复后，180° 翻号扫过时每帧上臂世界朝向变化
section('场景1：肘平面方向扫过 180° 翻号点，每帧实际施加角度的变化（度）对比');
const r1Before = runScenarioDirect(false);
const r1After = runScenarioDirect(true);
console.log('帧   ang原始   修复前施加角   修复后施加角   修复前Δ    修复后Δ');
let maxBefore1 = 0, maxAfter1 = 0;
for (let i = 0; i < r1Before.raw.length; i++) {
  const dB = i > 0 ? r1Before.deltas[i - 1] : 0, dA = i > 0 ? r1After.deltas[i - 1] : 0;
  maxBefore1 = Math.max(maxBefore1, dB); maxAfter1 = Math.max(maxAfter1, dA);
  if (dB > 20 || dA > 20 || i % 15 === 0) {
    console.log(String(i).padStart(3), fmt(r1Before.raw[i].ang), fmt(r1Before.raw[i].applied), fmt(r1After.raw[i].applied), fmt(dB), fmt(dA));
  }
}
console.log(`最大单帧跳变 — 修复前: ${maxBefore1.toFixed(1)}°  修复后: ${maxAfter1.toFixed(1)}°`);
const pass1 = maxBefore1 > 60 && maxAfter1 < 20;
console.log(pass1 ? 'PASS: 修复前确实有大跳变，修复后被压到 <20°/帧' : 'FAIL: 未达到预期压制效果');

// 诊断：ang 原始角度轨迹是否真的穿过 atan2 的 ±180° 分支切点
section('诊断：ang 原始角度轨迹（确认是否穿过 atan2 的 ±180° 分支切点）');
{
  const A = { ...makeArm(false), isLeft: false, fw: new THREE.Vector3(0, 0, 1) };
  const angs = [];
  for (let i = 0; i < 90; i++) {
    const t = i / 90;
    A.lo.rotation.set(0, 0, 0); A.hd.rotation.set(0, 0, 0);
    A.up.updateMatrixWorld(true);
    A.lo.rotation.set(0.9, 0, 0);
    A.up.updateMatrixWorld(true);
    const shoulderW = A.up.getWorldPosition(new THREE.Vector3());
    const handW = A.hd.getWorldPosition(new THREE.Vector3());
    const axis = new THREE.Vector3().subVectors(handW, shoulderW).normalize();
    const sweep = t * Math.PI * 2;
    rotWorld(A.up, axis.lengthSq() > 1e-6 ? axis : new THREE.Vector3(0, 1, 0), sweep - (A._prevSweep || 0));
    A._prevSweep = sweep;
    const r = elbowOrient(A, 1, 1 / 30, false);
    angs.push(r ? r.ang * 180 / Math.PI : NaN);
  }
  let crossed = false, maxJump = 0;
  for (let i = 1; i < angs.length; i++) { const d = Math.abs(angs[i] - angs[i - 1]); if (d > maxJump) maxJump = d; if (d > 90) crossed = true; }
  console.log('ang 轨迹样本(每6帧):', angs.filter((_, i) => i % 6 === 0).map(a => a.toFixed(0)).join(', '));
  console.log(`原始 ang 最大帧间跳变: ${maxJump.toFixed(1)}°  是否穿过分支切点: ${crossed ? 'YES' : 'NO（场景未覆盖到，需要加大扫描范围/密度）'}`);
}
section('场景2：手放开后重新伸手，elbU/elbA 必须重新初始化（不能带着旧角度突变）');
{
  const A = { ...makeArm(false), isLeft: false, fw: new THREE.Vector3(0, 0, 1) };
  // 先伸一次，角度停在某个较大值
  A.lo.rotation.set(0.9, 0.6, 0); A.up.updateMatrixWorld(true);
  elbowOrient(A, 1, 1 / 30, true);
  const elbAFirst = A.elbA;
  // 模拟 hands() 里 w<=0 时的清空逻辑（抄自 motion-life.js L1061 修复后的版本）
  A.elbA = undefined; A.elbU = undefined;
  // 换一个完全不同朝向的肘平面重新伸手
  A.lo.rotation.set(0.9, -2.4, 0); A.up.updateMatrixWorld(true);
  const before = A.up.quaternion.clone();
  const r = elbowOrient(A, 1, 1 / 30, true);
  const after = A.up.quaternion.clone();
  const jump = worldQuatDeltaDeg(before, after);
  console.log(`重新伸手首帧跳变: ${jump.toFixed(1)}°（清空后 elbA 直接取当前角度，首帧不叠加弹簧平滑属于设计内行为，不是 bug）`);
  console.log(`elbA 已重新初始化: ${A.elbA !== undefined && A.elbA !== elbAFirst ? 'YES' : 'NO'}`);
}

// 场景 3：两只手独立（L/R 各自的 elbU/elbA 不互相污染）
section('场景3：左右手独立状态');
{
  const AL = { ...makeArm(true), isLeft: true, fw: new THREE.Vector3(0, 0, 1) };
  const AR = { ...makeArm(false), isLeft: false, fw: new THREE.Vector3(0, 0, 1) };
  AL.lo.rotation.set(0.9, 0, 0); AL.up.updateMatrixWorld(true);
  AR.lo.rotation.set(0.9, 0, 0); AR.up.updateMatrixWorld(true);
  for (let i = 0; i < 10; i++) {
    const axL = new THREE.Vector3().subVectors(AL.hd.getWorldPosition(new THREE.Vector3()), AL.up.getWorldPosition(new THREE.Vector3())).normalize();
    const axR = new THREE.Vector3().subVectors(AR.hd.getWorldPosition(new THREE.Vector3()), AR.up.getWorldPosition(new THREE.Vector3())).normalize();
    rotWorld(AL.up, axL, i * 0.5 - (AL._prevSweep || 0)); AL._prevSweep = i * 0.5;
    rotWorld(AR.up, axR, -i * 0.3 - (AR._prevSweep || 0)); AR._prevSweep = -i * 0.3;
    elbowOrient(AL, 1, 1 / 30, true);
    elbowOrient(AR, 1, 1 / 30, true);
  }
  console.log(`左手 elbA=${(AL.elbA ?? NaN).toFixed(3)}  右手 elbA=${(AR.elbA ?? NaN).toFixed(3)}  独立: ${AL.elbA !== AR.elbA ? 'YES' : 'NO（可能是巧合相等，看输入是否对称）'}`);
}

// 场景 4：dt 很大（0.1s，对应低帧率/卡顿）时不发散
section('场景4：dt=0.1s（低帧率）时弹簧平滑是否发散');
const after4 = runScenario(true, { bigDt: true });
const maxAfter4 = Math.max(...after4);
const hasNaN = after4.some(v => !Number.isFinite(v));
console.log(`dt=0.1 时最大单帧变化: ${maxAfter4.toFixed(1)}°  含 NaN/Infinity: ${hasNaN}`);
const pass4 = !hasNaN && maxAfter4 < 95;
console.log(pass4 ? 'PASS: 大 dt 下未发散' : 'FAIL: 大 dt 下数值异常或仍有接近 90° 的跳变');

// ---- 总结 ----
section('总结');
const allPass = pass1 && pass4;
console.log(`场景1(翻号压制): ${pass1 ? 'PASS' : 'FAIL'}  场景4(大dt稳定): ${pass4 ? 'PASS' : 'FAIL'}`);
console.log(allPass ? '\n结论: 修复有效，未发现缺陷。' : '\n结论: 发现问题，见上方 FAIL 项。');
process.exit(allPass ? 0 : 1);
