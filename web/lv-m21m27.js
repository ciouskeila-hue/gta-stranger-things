// lv-m21m27.js — 第五幕 · 门（前段）m21–m27（C 批次）
//   m21 地下三层（霍普）：楼梯 → 望孔 → 拍主门 → 对回路图、圈学校支路、低声报台 → 门对面掠过的东西、红区遮板 → 主楼货梯
//       检查点：stairs | port（望孔前）| map | exit
//   m22 被抓（霍普）：取移交夹页、装防水袋（011 私页放内层）、按住交袋 → 换班人进门 → 推开保全、守住开门的夜班员、撑住卷帘 →
//       被扣进收容 B 隔间、肩台报位 → 警局调度桌     检查点：pack | melee（近身段）| capture
//   m23 十一来了（十一）：地下室三人 → 维修口、洗衣标牌背面、B 柱 → 收容大厅潜行（洗衣车铁盖 / 轻栅 / 盲区）→ B 隔间门外报码
//       检查点：basement | entry | hall（大厅前）| door
//   m24 开门（十一）：隔门看滑闩 → 念力蓄力推开滑闩 → 霍普接住门 → 维修道（观察口 / 维修梯绕路）→ 泄压口外与乔伊斯会合
//       检查点：door（开门前）| escape | outside
//   m25 他们知道她（霍普）：三件证据 → 私人页交给十一、目录只记一笔、复印件交县方 → 调查图标体育馆和地窖支路 → 三路离场
//       检查点：table | map | leave
//   m26 回家（麦克）：门锁留给她 → 外衣、水 / 毯子 / 华夫饼（任意顺序）→ 守夜 → 时间跳到下午、白骰、接线盖板
//       检查点：door | care | sleep
//   m27 她看见了（十一）：调白噪、碰白骰、看水面 → 颠倒侧器材间下层、换一下灯的节拍、威尔回两短一长 → 认 B 层和校徽 → 举手、乔伊斯报给霍普
//       检查点：tune | vision | mark | call
//   失败与回接：每关都有明确的「任务失败」画面（原因写在屏幕上），过 3 秒回到最近的检查点；念力能用在任何人身上，用在自己人身上即任务失败。
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { createLevel, V, clamp, lerp, ease } from './levelkit.js';
import { buildSet, SP, stripeBand, makeCamera, makeBag, makeKeys } from './set-m21m27.js';
import { pedChaseSpeed, COPPED } from './kit-action.js';
import { makeCoat } from './kit-coat.js';
import { roundedBox } from './prologue-set.js';

const COLORS = { '霍普': '#e8c878', '调度': '#c8d0ff', '技术员': '#bfe6c8', '夜班员': '#e8d2a8', '保全队员': '#ff9a8a', '保全': '#ff9a8a', '警卫': '#ff9a8a',
  '十一': '#f2d4e2', '麦克': '#9fd0ff', '乔伊斯': '#ffb0a6', '副警长': '#bfe6c8', '威尔': '#b8e0a0' };
const angWrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();

export function createMission(api) {
  const f = { m21: levelM21, m22: levelM22, m23: levelM23, m24: levelM24, m25: levelM25, m26: levelM26, m27: levelM27 }[api.mission] || levelM21;
  return f(api);
}

// =====================================================================
//  骨骼工具（照 lv-m10.js：骨骼 IK 叠加在动作层之后，不改骨架）
// =====================================================================
function bone(actor, ...names) {
  let b = null;
  if (actor.model) actor.model.traverse(o => { if (b || !o.isBone) return; const n = o.name.replace(/^mixamorig:?/, ''); if (names.some(x => (x instanceof RegExp ? x.test(n) : n === x))) b = o; });
  return b;
}
function turnBone(b, from, to, w) {
  if (!b || w <= 0) return;
  const f = from.clone().normalize(), t = to.clone().normalize();
  if (f.lengthSq() < 1e-8 || t.lengthSq() < 1e-8) return;
  _q.setFromUnitVectors(f, t); if (w < 1) _q.slerp(_q3.identity(), 1 - w);
  b.getWorldQuaternion(_q2); _q.multiply(_q2);
  b.parent.getWorldQuaternion(_q2); _q2.invert();
  b.quaternion.copy(_q2.multiply(_q)); b.updateMatrixWorld(true);
}
function armIK(A, target, pole, w) {
  if (!A || !A.up || !A.lo || !A.hand || w <= 0.001) return;
  A.up.updateMatrixWorld(true);
  const S = A.up.getWorldPosition(_v1).clone(), E = A.lo.getWorldPosition(_v2).clone(), H = A.hand.getWorldPosition(_v3).clone();
  const l1 = S.distanceTo(E), l2 = E.distanceTo(H);
  const dir = _v4.copy(target).sub(S); const d = clamp(dir.length(), 0.05, (l1 + l2) * 0.995); dir.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pd = _v5.copy(pole).sub(S); pd.addScaledVector(dir, -pd.dot(dir)); if (pd.lengthSq() < 1e-8) pd.set(0, -1, 0); pd.normalize();
  const Ed = S.clone().addScaledVector(dir, a).addScaledVector(pd, hgt);
  turnBone(A.up, E.clone().sub(S), Ed.clone().sub(S), w);
  const E2 = A.lo.getWorldPosition(new THREE.Vector3()), H2 = A.hand.getWorldPosition(new THREE.Vector3());
  const T2 = S.clone().addScaledVector(dir, d);
  turnBone(A.lo, H2.clone().sub(E2), T2.sub(E2), w);
}
function armRig(actor, side) {
  const l = side === 'l';
  return {
    up: bone(actor, l ? 'LeftArm' : 'RightArm', l ? 'upperarm_l' : 'upperarm_r'),
    lo: bone(actor, l ? 'LeftForeArm' : 'RightForeArm', l ? 'lowerarm_l' : 'lowerarm_r'),
    hand: bone(actor, l ? 'LeftHand' : 'RightHand', l ? 'hand_l' : 'hand_r'),
  };
}
// 手伸到 target（世界坐标），肘往身体外侧下方弯
function reach(actor, A, target, w, side = 'r') {
  if (!actor.ok || w <= 0.01 || !A.up) return;
  const yaw = actor.root.rotation.y, rt = V(-Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(side === 'r' ? 1 : -1);
  const s = A.up.getWorldPosition(new THREE.Vector3());
  armIK(A, target, s.clone().addScaledVector(rt, 0.4).add(V(0, -0.5, 0)), w);
}
// 手持道具挂到手骨上（世界朝向不管，跟着手走）
function holdIn(actor, A, mesh, off = V(0, -0.06, 0.04)) {
  if (!A.hand) return mesh;
  const s = 1 / (actor.model.scale.x || 1);
  mesh.position.copy(off).multiplyScalar(s); mesh.scale.setScalar(s); A.hand.add(mesh); return mesh;
}
// 演员换个颜色（通用人物换角色用）：皮肤 / 头发不动
function tint(a, k, col) {
  if (!a.model) return;
  a.model.traverse(o => { if (!o.isMesh || !o.material) return; const n = (o.material.name || '').toLowerCase(); if (/skin|face|head|eye|hair|teeth|brow|lash/.test(n)) return; o.material.color.multiplyScalar(k); if (col) o.material.color.multiply(new THREE.Color(col)); });
}
function attachBand(a) {
  const b = bone(a, 'LeftArm', 'upperarm_l'); if (!b) return;
  const g = stripeBand(); const s = 1 / (a.model.scale.x || 1);
  g.scale.setScalar(s); g.position.set(0, 0.12 * s, 0); b.add(g);
}
const goto = (L, a, x, z, speed = 1.0) => { a.want = { x, z, speed, res: () => {}, rej: () => {}, ep: L.epoch }; };
// 2D 视线：a → b 之间有没有实体盒子（墙、柜子）
function los2D(S, a, b, extra = []) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.2);
  const all = extra.length ? S.solids.concat(extra) : S.solids;
  for (let i = 1; i < n; i++) { const x = a.x + dx * i / n, z = a.z + dz * i / n; for (const s of all) if (x > s[0] + 0.03 && x < s[2] - 0.03 && z > s[1] + 0.03 && z < s[3] - 0.03) return false; }
  return true;
}

// =====================================================================
//  公共：样式、任务失败画面、念力、过肩镜头、动态分辨率、黑场预热
// =====================================================================
const KCSS = `
#lvl .mfail{position:absolute;left:0;right:0;top:34%;padding:22px 0 18px;text-align:center;background:linear-gradient(90deg,transparent,rgba(0,0,0,.76) 16%,rgba(0,0,0,.76) 84%,transparent);opacity:0;transform:scale(1.08);transition:opacity .35s,transform .5s;pointer-events:none;z-index:40}
#lvl .mfail.on{opacity:1;transform:none}
#lvl .mfail .t{font:900 54px/1 Impact,"Arial Black","Microsoft YaHei",sans-serif;letter-spacing:8px;color:#d23a2e;text-shadow:0 3px 0 #000,0 0 18px rgba(210,58,46,.45)}
#lvl .mfail .r{margin-top:12px;font:500 19px/1.45 "Microsoft YaHei",system-ui,sans-serif;color:#f2f2ee;letter-spacing:1px}
#lvl .mfail .k{margin-top:10px;font:600 13px/1.4 "Microsoft YaHei",sans-serif;color:#ffd23c;letter-spacing:2px}
#lvl .ret{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;opacity:0;transition:opacity .2s;z-index:5}
#lvl .ret::before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(var(--c,#bff) calc(var(--p,0)*1turn), rgba(255,255,255,.12) 0);-webkit-mask:radial-gradient(circle,transparent 17px,#000 18px);mask:radial-gradient(circle,transparent 17px,#000 18px)}
#lvl .ret::after{content:"";position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:50%;background:var(--c,#bff);box-shadow:0 0 6px var(--c,#bff)}
#lvl .meter{position:absolute;left:50%;bottom:27vh;transform:translateX(-50%);width:260px;height:8px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);opacity:0;transition:opacity .2s;z-index:5}
#lvl .meter i{display:block;height:100%;width:0;background:#e8d070}
#lvl .meter span{position:absolute;left:-40px;right:-40px;top:-22px;text-align:center;font-size:13px;color:#eef2ee;text-shadow:0 1px 3px #000;white-space:nowrap}
#lvl .meter.warn i{background:#e8603a}
#lvl .beat{position:absolute;left:50%;top:26%;transform:translateX(-50%);font:700 38px/1 "Courier New",monospace;color:#ffe8a0;letter-spacing:14px;text-shadow:0 0 18px rgba(255,200,100,.7),0 2px 4px #000;opacity:0;transition:opacity .15s;z-index:5;white-space:nowrap}
#lvl .ovl{z-index:7;background:rgba(0,0,0,.25)!important;align-items:flex-start!important;padding-top:8vh}
#lvl .sub{z-index:8}#lvl .obj,#lvl .hint,#lvl .toast{z-index:8}
#lvl .obj small{font-size:12px;color:#9fb0aa}
#lvl .pz{background:#e8e1cc;color:#2a2418;border-radius:3px;box-shadow:0 12px 44px rgba(0,0,0,.75);font:14px/1.55 "Microsoft YaHei",sans-serif;padding:14px 18px 12px;width:860px;max-width:92vw;position:relative}
#lvl .pz h3{margin:0 0 8px;font-size:16px;letter-spacing:1px;color:#3a2c1c}
#lvl .pz .msg{margin:10px 0 0;min-height:1.5em;color:#6a3a20;font-size:13px}
#lvl .pz button{font:13px "Microsoft YaHei";background:#3a3226;color:#f1ead6;border:0;border-radius:3px;padding:5px 12px;margin:3px 6px 3px 0;cursor:pointer}
#lvl .pz button:disabled{opacity:.35;cursor:default}#lvl .pz button.on{background:#8a2a1a}#lvl .pz button.ok{background:#2a5a3a}
#lvl .pz .row{display:flex;gap:12px;margin-top:10px;flex-wrap:wrap}
#lvl .pz .card{flex:1;min-width:180px;background:#f6f2e6;border:1px solid #c8bc9c;padding:8px 10px;font-size:13px}
#lvl .pz .card b{display:block;color:#1e2a52;margin-bottom:3px}
#lvl .pz .card.done{border-color:#3a6a3a;background:#eef4e4}
#lvl .pz img{max-width:220px;display:block;box-shadow:0 3px 10px rgba(0,0,0,.4);margin:4px 0}
#lvl .pz .blue{background:#20345a;color:#d8e4f0;font:13px/1.6 "Courier New","Microsoft YaHei";padding:10px 14px;border-radius:2px}
#lvl .vf.hit{border-color:#fff;box-shadow:inset 0 0 0 3px rgba(255,255,255,.85),0 0 0 2px rgba(255,255,255,.5)}
`;
function makeKit(L, api, o = {}) {
  const K = { fails: [], failOn: false, failVis: 0, o, pending: null };
  const css = document.createElement('style'); css.textContent = KCSS + (o.css || ''); L.ui.appendChild(css);
  const div = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; L.ui.appendChild(d); return d; };
  const mfail = div('mfail', '<div class="t">任务失败</div><div class="r"></div><div class="k"></div>');
  const ret = div('ret'), meter = div('meter', '<i></i><span></span>'), beat = div('beat');
  K.el = { mfail, ret, meter, beat };
  K.meter = (label, v, warn) => { if (label == null) { meter.style.opacity = '0'; return; } meter.style.opacity = '1'; meter.classList.toggle('warn', !!warn); meter.querySelector('span').textContent = label; meter.querySelector('i').style.width = (clamp(v, 0, 1) * 100).toFixed(1) + '%'; };
  let beatT = 0; K.beat = (t, s = 1.2) => { beat.textContent = t; beat.style.opacity = '1'; beatT = s; };
  // ---------------------------------------------------------------- 任务失败（GTA 式）：灰掉 + 低沉的失败音 + 中间一条黑带写原因，3 秒后回检查点
  K.fail = (reason, cp) => {
    if (K.failOn || !L.active) return;
    K.failOn = true; K.pending = { reason, cp: cp || L.cp };
    K.fails.push({ reason, cp: K.pending.cp, phase: L.phase, t: +L.t.toFixed(1) });
    if (K.tk.holding) K.tkRelease(true);
    if (L.mode === 'vf' && L.setVF) L.setVF(false);
    L.restartFrom('__fail');           // 整批作废正在跑的流程（不会卡在旧的等待里）
  };
  K.failRun = async () => {
    const f = K.pending || { reason: '', cp: L.cp };
    L.fade(false, 0); L.el.toast.style.opacity = '0';
    L.canMove = false; L.objective(''); L.hint(''); K.meter(null);
    L.au().ev.missionFail(); L.shake = Math.max(L.shake, 0.1);
    K.failVis = 1; mfail.querySelector('.r').textContent = f.reason; mfail.querySelector('.k').textContent = '回到最近的检查点 …'; mfail.classList.add('on');
    await L.wait(3.0);
    L.fade(true, 450); await L.wait(0.5);
    mfail.classList.remove('on'); K.failVis = 0; K.failOn = false;
    L.restartFrom(f.cp);
  };
  // ---------------------------------------------------------------- 念力（十一）：锁定 → 蓄力 → 推 / 持续撑 → 松手；撑太久透支、失手
  const TK = K.tk = { allowed: false, holding: false, charge: 0, strain: 0, fatigue: 0, target: null, cand: null, flash: 0, uses: 0, strainRate: o.strainRate || 1 / 2.3 };
  K.targets = [];
  K.tkTarget = t0 => { const t = { range: 7, cone: 0.2, on: () => true, ...t0 }; K.targets.push(t); return t; };
  function pick() {
    const cam = api.camera, fwd = cam.getWorldDirection(_a); let best = null, bs = 1e9;
    const ph = L.player.head(_c);
    for (const t of K.targets) {
      if (!t.on()) continue;
      const p = t.point(_b); if (p.distanceTo(ph) > t.range) continue;
      const dir = _d.copy(p).sub(cam.position).normalize();
      const ang = Math.acos(clamp(dir.dot(fwd), -1, 1)), sc = ang + (t.person ? 0.08 : 0);
      if (ang < t.cone && sc < bs) { best = t; bs = sc; }
    }
    return best;
  }
  K.tkPick = pick;
  K.tkPress = () => {
    if (!TK.allowed || TK.holding || !L.canMove || L.inCine) return false;
    if (TK.fatigue > 0) { L.hintFlash('手还在抖 — 缓一缓再试', 1.6); return true; }
    const t = TK.cand || pick(); if (!t) { L.hintFlash('前方没有能用念力的东西 — 把准星对准它', 1.8); return true; }
    TK.target = t; TK.holding = true; TK.charge = 0; L.aimLock = true; TK.uses++;
    if (L.player.motion && !K.seated) L.player.motion.setOverlay('tk_hold');
    t.onStart && t.onStart();
    return true;
  };
  K.tkRelease = forced => {
    if (!TK.holding) return;
    const t = TK.target, c = TK.charge;
    TK.holding = false; TK.target = null; L.aimLock = false;
    if (L.player.motion) L.player.motion.setOverlay(null);
    if (forced) { L.au().ev.slip(); TK.fatigue = 2.2; L.hintFlash('撑不住了 — 松手缓一缓再试', 2.4); }
    else { TK.flash = 0.4; if (t.onPush) { t.onPush(c); L.au().ev.push(0.4 + c); L.shake = Math.max(L.shake, 0.03 + c * 0.04); if (!K.seated && L.player.motion) L.player.play('push'); } }
    t.onRelease && t.onRelease(c, !!forced);
    TK.charge = 0;
  };
  // 人：每个演员都是念力目标；自己人（key）被举起来 0.7 秒后任务失败
  const lifted = new Map();
  K.lifted = lifted;
  K.person = (a, info) => {
    K.tkTarget({ person: a, range: 10, cone: 0.16, on: () => a.ok && a.vis && !L.inCine && !K.failOn && (!info.on || info.on()),
      point: out => a.head(out).add(_v1.set(0, -0.35, 0)),
      onStart: () => liftPerson(a, info), onHold: (dt, c) => { const l = lifted.get(a); if (l) l.charge = c; },
      onRelease: (c, forced) => dropPerson(a, forced ? 0 : c) });
  };
  function liftPerson(a, info) {
    a.want = null; a.speed = 0; a.release(); a.hold('fear');
    lifted.set(a, { t: 0, mode: 'held', charge: 0, info, down: 0 });
    L.au().ev.sting(); L.shake = Math.max(L.shake, 0.05);
    if (info.onLift) info.onLift(a);
  }
  function dropPerson(a, c) {
    const l = lifted.get(a); if (!l) return;
    l.mode = 'drop'; l.t = 0;
    const f = api.camera.getWorldDirection(_v2); f.y = 0; f.normalize();
    l.push = f.multiplyScalar(0.4 + c * 1.6);
    if (l.info.onDrop) l.info.onDrop(a, c);
  }
  K.downed = a => { const l = lifted.get(a); return !!(l && l.mode !== 'held' && l.mode !== 'done'); };
  function updateLifted(dt) {
    for (const [a, l] of lifted) {
      l.t += dt;
      if (l.mode === 'held') {
        a.yOff = lerp(a.yOff || 0, 0.25 + l.charge * 0.55 + Math.sin(L.t * 3) * 0.04, Math.min(1, dt * 4));
        a.root.rotation.z = Math.sin(L.t * 2.3) * 0.05;
        if (l.info.key && l.t > 0.7) { K.fail(l.info.why || `念力用在了${l.info.name}身上`, l.info.cp ? l.info.cp() : L.cp); }
      } else if (l.mode === 'drop') {
        a.yOff = Math.max(0, (a.yOff || 0) - dt * 3.2); a.root.rotation.z *= 0.8;
        if (l.push) { const k = Math.min(1, dt * 3); a.pos.x += l.push.x * k; a.pos.z += l.push.z * k; l.push.multiplyScalar(1 - k); L.collide(a.pos); }
        if (a.yOff <= 0) { l.mode = 'down'; l.t = 0; a.hold('knocked'); L.au().ev.thud(); }
      } else if (l.mode === 'down') {
        if (l.t > (l.info.downFor || 4)) { l.mode = 'up'; l.t = 0; a.release(); a.play('stand_up'); }
      } else if (l.mode === 'up') { if (l.t > 1.4) { l.mode = 'done'; if (l.info.onUp) l.info.onUp(a); lifted.delete(a); } }
    }
  }
  K.reset = () => {
    for (const [a] of lifted) { a.yOff = 0; a.root.rotation.z = 0; }
    lifted.clear();
    TK.holding = false; TK.target = null; TK.charge = 0; TK.strain = 0; TK.fatigue = 0; L.aimLock = false;
    if (L.player && L.player.motion) L.player.motion.setOverlay(null);
    K.meter(null); beat.style.opacity = '0';
  };
  // 念力时手抖（透支越多抖得越厉害）
  let foreL = null, foreR = null;
  K.update = dt => {
    if (!foreL && L.player && L.player.ok) { foreL = bone(L.player, 'LeftForeArm', 'lowerarm_l'); foreR = bone(L.player, 'RightForeArm', 'lowerarm_r'); }
    TK.fatigue = Math.max(0, TK.fatigue - dt);
    if (TK.holding) {
      TK.charge = Math.min(1, TK.charge + dt / (o.chargeT || 1.05));
      if (TK.charge >= 1 || TK.target.strainAlways) TK.strain = Math.min(1, TK.strain + dt * TK.strainRate * (TK.target.strainK || 1));
      TK.target.onHold && TK.target.onHold(dt, TK.charge);
      if (TK.strain >= 1) K.tkRelease(true);
      if (!TK.allowed || L.inCine) K.tkRelease(false);
    } else TK.strain = Math.max(0, TK.strain - dt * 0.5);
    TK.cand = TK.allowed && !TK.holding && L.canMove ? pick() : TK.target;
    updateLifted(dt);
    const U = L.post.uniforms;
    U.uStrain.value = Math.max(Math.pow(TK.strain, 1.1) * 0.9, K.extraStrain || 0);
    TK.flash = Math.max(0, TK.flash - dt);
    const tkOn = !L.inCine && (TK.holding || TK.flash > 0) ? 1 : 0;
    U.uTK.value += (tkOn - U.uTK.value) * Math.min(1, dt * (tkOn ? 7 : 3));
    U.uFail.value += ((K.failVis ? 1 : 0) - U.uFail.value) * Math.min(1, dt * 3);
    if (beatT > 0) { beatT -= dt; if (beatT <= 0) beat.style.opacity = '0'; }
    // 准星
    const t = TK.allowed ? (TK.holding ? TK.target : TK.cand) : null;
    if (t && !L.inCine && L.canMove) {
      const p = t.point(_a).project(api.camera);
      ret.style.left = ((p.x * 0.5 + 0.5) * innerWidth) + 'px'; ret.style.top = ((-p.y * 0.5 + 0.5) * innerHeight) + 'px'; ret.style.opacity = '1';
      ret.style.setProperty('--p', TK.holding ? TK.charge.toFixed(3) : '0');
      ret.style.setProperty('--c', TK.strain > 0.4 ? '#ff7a5a' : TK.fatigue > 0 ? '#777' : '#c8fff0');
    } else if (TK.allowed && !L.inCine && L.canMove) {
      ret.style.left = innerWidth / 2 + 'px'; ret.style.top = innerHeight / 2 + 'px'; ret.style.opacity = '0.35'; ret.style.setProperty('--p', '0'); ret.style.setProperty('--c', '#9aa');
    } else ret.style.opacity = '0';
  };
  K.postAnim = () => {
    if (TK.holding && foreL && foreR) for (const b of [foreL, foreR]) { const k = 0.01 + TK.strain * 0.05 + (K.tremble || 0); b.rotateX((Math.random() - 0.5) * k); b.rotateZ((Math.random() - 0.5) * k); }
    else if (K.tremble && foreL && foreR) for (const b of [foreL, foreR]) { b.rotateX((Math.random() - 0.5) * K.tremble); b.rotateZ((Math.random() - 0.5) * K.tremble); }
  };
  // 念力的声音（levelkit 每帧给的是 0，这里接上蓄力 / 透支）
  { const A = L.au(); if (A && A.update && !A.__tkWrap) { const u0 = A.update.bind(A); A.__tkWrap = true; A.update = (dt, s) => u0(dt, { ...s, charge: TK.holding ? TK.charge : 0, strain: Math.max(TK.strain, K.extraStrain || 0), tk: TK.holding }); } }
  // 鼠标：取景时左键 = 快门（取景框边角亮一下，不打闪光）；十一左键 = 念力；别的角色交给关卡（近身推开）
  K.onMouse = e => {
    if (L.mode === 'vf' && e.button === 0) { L.snap(); L.el.vf.classList.add('hit'); setTimeout(() => L.el.vf.classList.remove('hit'), 220); return true; }
    if (e.button === 0) { if (TK.allowed) { K.tkPress(); return true; } if (o.onClick) { o.onClick(e); return true; } }
    return false;
  };
  K.onMouseUp = e => { if (e.button === 0 && TK.holding) K.tkRelease(false); };
  // DOM 面板（拼图 / 图纸 / 桌面）
  K.panel = (html) => {
    document.exitPointerLock && document.exitPointerLock();
    const ov = L.el.ovl; ov.innerHTML = ''; ov.style.display = 'flex';
    const box = document.createElement('div'); box.className = 'pz'; box.innerHTML = html; ov.appendChild(box);
    L.uiXY = sel => { const e = typeof sel === 'string' ? ov.querySelector(sel) : sel; if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; };
    return { box, close: () => { ov.style.display = 'none'; ov.innerHTML = ''; } };
  };
  K.closePanels = () => { L.el.ovl.style.display = 'none'; L.el.ovl.innerHTML = ''; };
  return K;
}
// 过肩镜头（照 lv-m08m09 的 makeTpCam：枢轴贴墙时往人身上收，不穿墙）；取景（相机）时走第一人称
function makeTpCam(L, api, cfg) {
  const FR = [1, 0.875, 0.75, 0.625, 0.5, 0.375, 0.25, 0.125];
  const st = { dist: 2.3, cur: null }, pv = new THREE.Vector3(), eu = new THREE.Euler();
  const inBox = (x, z, bl, m) => { for (const s of bl) if (x > s[0] - m && x < s[2] + m && z > s[1] - m && z < s[3] + m) return true; return false; };
  const tp = (dt, camera, post) => {
    const P = L.player, S = L.S, state = api.state; if (!P) return;
    if (L.mode === 'vf') {
      state.pitch = clamp(state.pitch, -1.2, 0.9);
      const h = P.head(_a), fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
      camera.position.set(h.x + fx * 0.12, h.y + 0.08, h.z + fz * 0.12); camera.up.set(0, 1, 0);
      camera.quaternion.setFromEuler(eu.set(state.pitch, state.yaw, 0, 'YXZ'));
      camera.fov += (2 * Math.atan(12 / 50) * 180 / Math.PI - camera.fov) * Math.min(1, dt * 8); camera.updateProjectionMatrix();
      post.uniforms.uAperture.value = 0.02; post.uniforms.uFocus.value = 6;
      if (P.root) P.root.visible = false;
      return;
    }
    state.pitch = clamp(state.pitch, -0.95, 0.55);
    const p = P.pos, inn = S.indoor(p.x, p.z, p.y + 1);
    st.dist += ((inn ? (cfg.camIn || 2.1) : (cfg.camOut || 2.9)) - st.dist) * Math.min(1, dt * 2);
    const rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw), ds = L.dynSolids(), bl = ds.length ? S.solids.concat(ds) : S.solids;
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw), hy = p.y + 1;
    const door = [[fx, fz], [1, 0], [0, 1]].some(([a, b]) => S.indoor(p.x + a * 0.45, p.z + b * 0.45, hy) !== S.indoor(p.x - a * 0.45, p.z - b * 0.45, hy));
    const bad = (x, z) => inBox(x, z, bl, 0.16) || (!door && inn !== S.indoor(x, z, p.y + 1));
    let side = cfg.camSide ?? 0.36;
    while (side > 0.001 && bad(p.x + rx * side, p.z + rz * side)) side = Math.max(0, side - 0.05);
    pv.set(p.x + rx * side, p.y + P.headH * 0.93, p.z + rz * side);
    const cp = Math.cos(state.pitch), vx = -Math.sin(state.yaw) * cp, vy = Math.sin(state.pitch), vz = -Math.cos(state.yaw) * cp;
    let d = st.dist;
    for (let k = 0; k < 16; k++) { let hit = false; for (const f of FR) { if (bad(pv.x - vx * d * f, pv.z - vz * d * f)) { hit = true; break; } } if (!hit) break; d *= 0.82; if (k === 15) d = 0.05; }
    st.cur = st.cur == null ? d : (d < st.cur ? d : st.cur + (d - st.cur) * Math.min(1, dt * 3));
    let cy = pv.y - vy * st.cur;
    if (st.cur < 0.7) cy += (0.7 - st.cur) * 0.95;
    if (S.ceilingAt) cy = Math.min(cy, S.ceilingAt(pv.x - vx * st.cur, pv.z - vz * st.cur) - 0.2, S.ceilingAt(p.x, p.z) - 0.2);
    cy = Math.max(cy, (S.groundY ? S.groundY(pv.x - vx * st.cur, pv.z - vz * st.cur) : 0) + 0.25, p.y + 0.4);
    camera.position.set(pv.x - vx * st.cur, cy, pv.z - vz * st.cur);
    camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(eu.set(state.pitch, state.yaw, 0, 'YXZ'));
    const fovT = 2 * Math.atan(12 / (inn ? 28 : 30)) * 180 / Math.PI;
    camera.fov += (fovT - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    post.uniforms.uAperture.value += (0.05 - post.uniforms.uAperture.value) * Math.min(1, dt * 3);
    post.uniforms.uFocus.value = st.cur + 0.3;
  };
  tp.reset = () => { st.cur = null; };
  return tp;
}
function handsFree(L) { L.canMove = true; L.mode = 'walk'; L.customCam = L.tpCam; L.tpCam.reset(); L.camMode = 'custom'; L.ply.camCur = null; }
// 动态分辨率（照 lv-m08m09）：<31 fps 就降，>50 再升回去；可玩时最低 0.6 倍、过场 0.5 倍
function dynRes(L, api, dt) {
  const d = L.dynRes; if (!d) return;
  const m = L._dr || (L._dr = { t: 0, n: 0, log: [] });
  d.t = 0; d.n = 0;
  m.t += dt; m.n++;
  if (m.t < 1.0) return;
  const f = m.n / m.t; m.t = 0; m.n = 0; L.fpsNow = +f.toFixed(1);
  if (L.booted) { m.log.push(L.fpsNow); if (m.log.length > 600) m.log.shift(); }
  if (!L.booted) return;
  let p = d.p;
  const lo = d.base * (L.inCine ? 0.5 : 0.6);
  if (f < 31 && p > lo + 1e-3) p = Math.max(lo, +(p * Math.max(0.7, Math.min(0.9, Math.sqrt(f / 38)))).toFixed(2));
  else if (f > 50 && p < d.base - 1e-3) p = Math.min(d.base, +(p + 0.05).toFixed(2));
  if (p !== d.p) { d.p = p; api.renderer.setPixelRatio(p); L.post.resize(); }
}
// 过场镜头被挡检测（照 lv-m08m09）：每个镜头开拍 / 收尾时，机位到看点之间有没有不透明网格
function guardShots(L) {
  const rc = new THREE.Raycaster(); L.blockedShots = []; L.shotLog = [];
  const orig = L.shot;
  const ignorable = (o, roots, subj) => {
    for (let p = o; p; p = p.parent) { if (roots.has(p) || (subj && subj.includes(p))) return true; if (p.userData && p.userData.noBlock) return true; if (!p.visible) return true; }
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    return ms.every(m => !m || m.transparent || m.opacity < 0.9 || m.isLineBasicMaterial || m.isPointsMaterial || m.side === THREE.BackSide);
  };
  const val = v => (typeof v === 'function' ? v() : v).clone();
  function check(pos, look, tag, subj) {
    const d = look.clone().sub(pos), len = d.length(); if (len < 0.05) return;
    rc.set(pos, d.normalize()); rc.near = 0.02; rc.far = len - 0.18;
    const roots = new Set(L.cast.map(c => c.root));
    const cand = []; const walk = o => { if (roots.has(o) || !o.visible || (o.userData && o.userData.noBlock)) return; if (o.isMesh && !o.isSkinnedMesh) cand.push(o); for (const c of o.children) walk(c); };
    for (const c of L.scene.children) walk(c);
    const hits = rc.intersectObjects(cand, false).filter(h => !ignorable(h.object, roots, subj));
    if (hits.length) L.blockedShots.push({ ph: L.phase, tag, pos: pos.toArray().map(v => +v.toFixed(2)), look: look.toArray().map(v => +v.toFixed(2)), by: hits[0].object.name || (hits[0].object.material && hits[0].object.material.name) || hits[0].object.type, at: +hits[0].distance.toFixed(2) });
  }
  L.shot = o => {
    const p = orig(o);
    const subj = o.subject ? [].concat(o.subject) : null;
    if (!L.skipping) try { L.scene.updateMatrixWorld(); check(val(o.pos), val(o.look), 'start', subj); check(val(o.pos2 || o.pos), val(o.look2 || o.look), 'end', subj); L.shotLog.push(L.phase); } catch (e) { }
    return p;
  };
}
// 黑场预热（照 lv-m08m09）：主光阴影图里每个蒙皮角色的深度着色器、各机位各画一帧
async function prewarm(L, api, views = []) {
  const ks = L.S.lights.keySpot, r = api.renderer, cam = api.camera;
  const sv = { p: ks.position.clone(), t: ks.target.position.clone(), i: ks.intensity, a: ks.angle, d: ks.distance, au: ks.shadow.autoUpdate };
  try {
    for (const a of L.cast) {
      if (!a.ok) continue;
      const vis = a.root.visible; a.root.visible = true;
      ks.position.copy(a.pos).add(V(0.01, 3.2, 0.01)); ks.target.position.copy(a.pos); ks.angle = 1.2; ks.intensity = 1; ks.distance = 0;
      ks.updateMatrixWorld(); ks.target.updateMatrixWorld(); ks.shadow.autoUpdate = true; ks.shadow.needsUpdate = true; r.shadowMap.needsUpdate = true;
      L.scene.updateMatrixWorld(); r.render(L.scene, cam);
      a.root.visible = vis;
    }
    cam.fov = 100; cam.updateProjectionMatrix();
    const shown = (L.warmShow || []).filter(o => o && !o.visible); shown.forEach(o => { o.visible = true; });
    const vis = L.cast.map(a => a.root.visible); L.cast.forEach(a => { if (a.ok) a.root.visible = true; });
    for (const [p, q] of views) {
      cam.position.copy(p); cam.up.set(0, 1, 0); cam.lookAt(q); cam.updateMatrixWorld();
      if (L.S.update) L.S.update(0.016, cam.position);
      r.shadowMap.needsUpdate = true; r.render(L.scene, cam); L.post.render(L.scene, cam, 0.016);
    }
    for (const [p, q] of views.slice(0, 8)) { L.dbgCam = { pos: p.toArray(), look: q.toArray(), mm: 30, ap: 0.3 }; let k = 0; await L.until(() => ++k > 3); }
    L.dbgCam = null;
    L.cast.forEach((a, i) => { a.root.visible = vis[i]; }); shown.forEach(o => { o.visible = false; });
  } catch (e) { L.dbgCam = null; if (!e || !e.abort) console.info('prewarm', e && e.message); }
  ks.position.copy(sv.p); ks.target.position.copy(sv.t); ks.intensity = sv.i; ks.angle = sv.a; ks.distance = sv.d; ks.shadow.autoUpdate = sv.au;
  cam.fov = 40; cam.updateProjectionMatrix();
  let n = 0; await L.until(() => ++n > 20);
}
async function boot(L, api, ms = 1200) {
  L.fade(true, 0);
  if (L.el && L.el.fade) L.el.fade.style.opacity = '0.985';
  await L.lmReady;
  if (!L.booted) { capRes(L, api, 0.8); await prewarm(L, api, L.warmViews || []); }
  L.booted = true; L.fade(false, ms);
}
function capRes(L, api, k) {
  const d = L.dynRes; if (!d) return;
  const p = Math.max(d.base * 0.5, +(d.base * k).toFixed(2));
  if (d.p > p + 1e-3) { d.p = p; api.renderer.setPixelRatio(p); L.post.resize(); }
}
const views = list => list.map(([a, b, c, d, e, f]) => [V(a, b, c), V(d, e, f)]);
const head = a => () => a.head(V()).add(V(0, 0.085, 0));
const off = (a, x, y, z) => () => a.head(V()).add(V(x, y, z));
// 每关的流程：检查点从哪个开始，就从哪个节拍往下跑；'__fail' 是任务失败画面
function chain(L, K, api, CPS, seq, next, id) {
  return async cp => {
    if (cp === '__fail') return K.failRun();
    let i = Math.max(0, CPS.indexOf(cp || CPS[0]));
    const first = i;
    for (; i < seq.length; i++) await seq[i](i === first);
    if (api.onMission) api.onMission(id);
    L.finish(next ? { next } : {});
  };
}
// 共用的 cfg 外壳
function baseCfg(id, CPS, o) {
  return { id, colors: COLORS, firstCp: CPS[0], build: r => buildSet(id, r), expoIn: 1.6, expoOut: 2.2, camIn: 2.0, walkSpeed: 1.45, runSpeed: 3.8, ...o };
}

// =====================================================================
//  m21 · 地下三层（霍普）1983/11/9 00:05
// =====================================================================
function levelM21(api) {
  const P = SP.m21, G = P.gate, B3 = P.b3, CH = P.chamberY;
  const CPS = ['stairs', 'port', 'map', 'exit'];
  let L, K;
  const W = { photo: false, mapOpen: false, mapped: false, atPort: false, elev: false, patrolOn: false, seen: 0, pat: { dir: 1, wait: 0 }, thudT: 3, thudN: 0, thudGap: 0, techReach: 0, said: {} };
  const cfg = baseCfg('m21', CPS, {
    expoIn: 1.9, camIn: 1.9, torchI: 24, photoMax: 12, photoMiss: '这张没拍到主门 — 贴着望孔，把锁环放在取景框中间',
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { photo: W.photo, mapped: W.mapped, atPort: W.atPort, seen: +W.seen.toFixed(2), patrol: patrol.pos.toArray().map(v => +v.toFixed(2)) }, fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, { css: '#lvl .flash{display:none!important}' });
  cfg.run = chain(L, K, api, CPS, [beatStairs, beatPort, beatMap, beatExit], 'm22', 'm21');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('eric', { player: true, name: '霍普' });
  const tech = L.actor('claudia', { name: '技术员' });
  const patrol = L.actor('brenner', { name: '保全' });
  tint(patrol, 0.35); attachBand(patrol);
  tint(tech, 1.0, 0xe8ece8);
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '技术员': tech, '保全': patrol };
  const TR = armRig(tech, 'r');
  // 保全的手电（光锥 + 一盏跟着走的灯）
  const coneM = new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const pCone = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5.5, 18, 1, true), coneM); pCone.geometry.translate(0, -2.75, 0); pCone.geometry.rotateX(-Math.PI / 2); pCone.userData.noBlock = true; L.scene.add(pCone);
  const pLamp = { pos: V(0, 0, 0), color: 0xfff0d0, I: 2.2, power: 1, dir: V(0, -0.3, 1), angle: 0.5, spotUp: 0, keyGain: 1.4 };
  S.fixtures.push(pLamp);
  L.warmViews = views([[1.2, 1.6, 1.6, 1.2, 0, -5], [1.2, -1.4, -6, 1.2, -4.8, -14], [1.2, -3.3, -14, 1.2, -3.3, -24], [2.1, -3.25, -19, 13, -5.6, -20],
    [4.0, -6.2, -26.5, 13, -5.6, -20], [10.8, -5.2, -21.6, 12.9, -6.4, -20], [1.0, -3.15, -18.2, 1.9, -3.3, -19], [0.95, -3.2, -16.6, 0.16, -3.22, -16.6],
    [6, -5.2, -22.5, 7.5, -4.8, -27.8], [1.95, -3.3, -17, 0.6, -3.8, -25.2], [-3, -3.3, -12.6, 1, -3.6, -12.6], [18, -5.6, -20, 24, -5.6, -20]]);
  L.warmShow = [S.shadeFig];
  const toPort = () => hopper.pos.distanceTo(_v3.set(2.0, hopper.pos.y, P.port[1]));

  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels();
    for (const a of [hopper, tech, patrol]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    hopper.overlay(null);
    W.photo = at >= 2; W.mapOpen = false; W.mapped = at >= 3; W.atPort = false; W.elev = false; W.seen = 0; W.techReach = 0;
    W.patrolOn = true; W.pat = { dir: 1, wait: 0 };
    S.redShutter.position.y = CH + 3.65; S.shadeFig.visible = false; S.shadeFig.position.set(19, G.y - 1.85, G.z - 6);
    S.flakes.material.opacity = 0;
    S.ruler.position.set(G.x - 1.9, S.techFloor + 0.95, G.z + 0.15); S.ruler.rotation.set(0, 0, 0);
    tech.place(P.tech[0], P.tech[1], Math.PI / 2); tech.yOff = S.techFloor - CH; tech.show(at < 3);
    patrol.place(-6.5, -12.6, Math.PI / 2);
    L.photoTargets = []; L.vfAllowed = false; if (L.mode === 'vf') L.setVF(false);
    L.torchAllowed = true;
    if (at === 0) { hopper.place(P.start[0], P.start[1], Math.PI); state.yaw = 0; state.pitch = -0.32; L.torchOn = true; }
    if (at === 1) { hopper.place(1.6, -17.2, Math.PI); state.yaw = 0; state.pitch = -0.1; L.torchOn = false; }
    if (at === 2) { hopper.place(1.0, -17.6, -Math.PI / 2); state.yaw = Math.PI / 2; state.pitch = -0.1; L.torchOn = false; }
    if (at === 3) { hopper.place(1.85, -19.0, Math.PI / 2); state.yaw = -Math.PI / 2; state.pitch = -0.1; L.torchOn = false; }
    hopper.overlay(L.torchOn ? 'flashlight' : null);
    L.dynSolids = () => [];
  }
  // ---- 21A【可玩】低光过肩，翻栏后下降半个身位：跟着工程标识往下，三次等距沉响
  async function beatStairs(first) {
    L.phase = 'm21-A'; L.cp = 'stairs';
    if (first) { au().fade('rain', 0.3, 2); au().fade('hvac', 0.22, 2); await boot(L, api, 1500); }
    await L.cine(async () => {
      L.card('第五幕 · 门', '地下三层', '霍金斯实验室 · 地下三层 · 1983 年 11 月 9 日 00:05');
      // 霍普侧身擦过湿管，手电压向地面
      await L.shot({ pos: V(0.55, 1.75, 1.75), pos2: () => hopper.head(V()).add(V(-0.45, 0.2, 1.3)), look: V(1.6, 0.6, -1.5), look2: () => hopper.head(V()).add(V(0.2, -0.6, -2.4)), mm: 26, mm2: 30, dur: 4.4, ap: 0.08 });
      L.cardOff();
    });
    handsFree(L);
    L.objective('跟着和排水渠一样的工程标识往下走<br><small>CKT 7-B3 ▼ · 前头的路口有人巡逻 — 等他走过去</small>');
    L.hint('W/A/S/D 走 · Shift 跑 · F 手电 · 鼠标看'); setTimeout(() => { if (L.phase === 'm21-A') L.hint(''); }, 5000);
    await L.until(() => hopper.pos.z < -14.8);
    L.objective('去东墙的望孔<br><small>那三下沉响就是从里面传出来的</small>');
    L.addInteract({ pos: V(2.2, B3 + 1.5, P.port[1]), r: 1.7, cone: 1.2, label: '贴近望孔', on: () => !W.atPort, use: () => { W.atPort = true; } });
    await L.until(() => W.atPort);
    L.clearInteract();
  }
  // ---- 21B【混合】主门大全景，经霍普的望孔推成极远景；技术员的检尺；拍下主门
  async function beatPort(first) {
    L.phase = 'm21-B'; L.cp = 'port';
    if (first) { au().fade('hvac', 0.22, 2); await boot(L, api, 900); }
    L.toast('▸ 检查点 · 望孔前');
    L.canMove = false; L.objective('');
    W.thudN = 0;
    await L.cine(async () => {
      await Promise.race([hopper.walkTo(1.85, P.port[1], 1.0), L.wait(2.5)]); hopper.faceYaw(Math.PI / 2);
      if (L.torchOn) { L.torchOn = false; hopper.overlay(null); }
      // 透过耐压玻璃：一圈金属爪拉住红色裂边
      await L.shot({ pos: V(4.0, CH + 1.5, -26.6), pos2: V(4.7, CH + 1.8, -25.6), look: V(G.x, G.y - 0.2, G.z), mm: 18, mm2: 20, dur: 3.6, ap: 0.04 });
      // 经霍普的望孔推成极远景
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.6, 0.12, 0.28)), pos2: V(2.12, B3 + 1.6, P.port[1]), look: V(G.x, G.y, G.z), mm: 28, mm2: 80, dur: 3.4, ap: 0.08 });
      // 技术员用标尺穿过红色边界
      W.techReach = 1;
      await L.shot({ pos: V(G.x - 2.6, G.y + 0.5, G.z - 1.9), look: V(G.x - 0.3, G.y - 0.75, G.z + 0.1), mm: 45, dur: 0.1, ap: 0.25 });
      au().ev.scrape(0.5);
      await L.tween(1.5, k => { S.ruler.position.x = lerp(G.x - 1.9, G.x - 1.05, k); });
      au().ev.static_(0.8); L.shake = 0.02;
      await L.wait(0.7);
      await L.tween(1.2, k => { S.ruler.position.x = lerp(G.x - 1.05, G.x - 1.9, k); });
      S.flakes.material.opacity = 0.95;
      // 抽回时尺端挂着灰屑
      await L.shot({ pos: () => S.ruler.localToWorld(V(1.45, 0.25, -0.45)), look: () => S.ruler.localToWorld(V(1.38, 0, 0)), mm: 60, dur: 2.0, focus: 0.5, ap: 0.6, subject: S.ruler });
      W.techReach = 0;
      // 霍普把相机抵在望孔内侧，关掉闪光
      await L.shot({ pos: V(1.05, B3 + 1.7, -18.15), look: head(hopper), mm: 40, dur: 0.1, ap: 0.4 });
      hopper.play('photo');
      await L.say('霍普', '原来你们一直开着它。');
    });
    // 可玩：举相机拍主门
    handsFree(L); state.yaw = -Math.PI / 2 + 0.05; state.pitch = -0.12;
    L.vfAllowed = true;
    L.photoTargets = [{ id: 'gate', pos: V(G.x, G.y, G.z), maxD: 14, minD: 5, frame: 0.42, label: '主门 · 锁环（CKT 7-B3 / 0419）',
      need: () => toPort() < 1.0, onShot: () => { W.photo = true; } }];
    L.objective('举起相机（右键或 C），透过望孔拍下主门（左键快门）<br><small>闪光已经关了 · 贴着望孔，锁环放在取景框中间</small>');
    await L.until(() => W.photo);
    await L.wait(0.8); if (L.mode === 'vf') L.setVF(false); L.vfAllowed = false;
  }
  // ---- 21C【可玩】顶视工程图：把锁环铭牌和旧检修回路图对上，圈出学校支路；低声报台
  async function beatMap(first) {
    L.phase = 'm21-C'; L.cp = 'map';
    if (first) { au().fade('hvac', 0.22, 2); await boot(L, api, 900); }
    handsFree(L);
    L.objective('把刚拍的锁环铭牌和西墙上的旧检修回路图对上');
    L.addInteract({ pos: V(0.25, B3 + 1.5, P.drawing[1]), r: 1.9, cone: 1.3, label: '看旧检修回路图', on: () => !W.mapped, use: () => { W.mapOpen = true; } });
    await L.until(() => W.mapOpen);
    L.clearInteract(); L.canMove = false; L.objective('');
    await L.cine(async () => {
      await Promise.race([hopper.walkTo(0.75, P.drawing[1], 1.0), L.wait(2)]); hopper.faceYaw(-Math.PI / 2);
      await L.shot({ pos: V(1.25, B3 + 1.75, P.drawing[1] + 0.2), pos2: V(0.85, B3 + 1.65, P.drawing[1]), look: V(0.16, B3 + 1.58, P.drawing[1]), mm: 35, mm2: 45, dur: 1.4, ap: 0.2 });
    });
    await mapPanel();
    await L.cine(async () => {
      await L.shot({ pos: off(hopper, 0.45, 0.12, 0.55), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      hopper.play('radio'); au().ev.radio();
      await L.say('霍普（低声报台）', '看见了母线。地下到学校的旧线还通着。把这条记进案卷。');
      au().ev.radioEnd(); au().ev.static_(0.6);
      L.showSub('', '电台那头复述了学校的地点。记录落盘。'); await L.wait(2.4); L.hideSub();
    });
    W.mapped = true;
    L.toast('▸ 支路已抄录 · 学校地点已报台');
  }
  function mapPanel() {
    const ph = L.photos.filter(p => p.id === 'gate').pop();
    const { box, close } = K.panel(`<h3>旧检修回路图 · 总图（1979 修订）</h3>
      <div class="row"><div class="card"><b>刚拍的锁环铭牌</b>${ph && ph.url ? `<img src="${ph.url}">` : ''}HNL · B3 主门锁环　<b style="display:inline">CKT 7-B3 / 0419</b></div>
      <div class="card blue" style="flex:1.4"><span class="st">图上标着四块设备铭牌。找出和照片同号的那一块：</span><div class="opts"></div></div></div>
      <p class="msg">先对铭牌。</p>`);
    const msg = box.querySelector('.msg'), opts = box.querySelector('.opts'), stx = box.querySelector('.st');
    let res; const done = new Promise(r => { res = r; });
    const items = [['CKT 7-B1 / 0233 · 通风机', false], ['CKT 7-B3 / 0418 · 回水泵', false], ['CKT 7-B3 / 0419 · 机械锁环', true], ['CKT 2-A / 0107 · 货梯', false]];
    let step = 0;
    function stepOne() {
      opts.innerHTML = ''; items.forEach(([t, ok], i) => { const b = document.createElement('button'); b.textContent = t; b.dataset.i = i; b.onclick = () => pickPlate(i); opts.appendChild(b); });
    }
    function pickPlate(i) {
      if (step !== 0) return;
      if (!items[i][1]) { au().ev.tap(0.4); W.mismatch = (W.mismatch || 0) + 1; msg.textContent = '铭牌对不上。照片保留着：上面是 CKT 7-B3 / 0419 — 找同一块设备铭牌。'; return; }
      step = 1; au().ev.papers();
      stx.innerHTML = '对上了。图上只有一道<b style="display:inline;color:#ffd890">持续开放的主门</b>（B3 · 机械锁环），两条旧回路从它分出去：<br>支路 A —— 学校体育馆（旧检修回路）　支路 B —— 地窖（转接口）<br>把通学校的那条圈出来：';
      opts.innerHTML = '';
      for (const [t, k] of [['圈出 支路 A · 学校体育馆', 'A'], ['圈出 支路 B · 地窖', 'B']]) { const b = document.createElement('button'); b.textContent = t; b.dataset.k = k; b.onclick = () => circle(k); opts.appendChild(b); }
      msg.textContent = '主门只有一道。学校和地窖是它的两个支路。';
    }
    function circle(k) {
      if (step !== 1) return;
      if (k !== 'A') { au().ev.tap(0.4); msg.textContent = '这条通地窖。霍普要圈的是到学校的那条旧线。'; return; }
      step = 2; au().ev.scrape(0.3); msg.textContent = '霍普用笔把学校支路圈了一圈。'; W.circled = true;
      setTimeout(() => { close(); res(); }, 900);
    }
    stepOne();
    L.mapApi = { plate: i => pickPlate(i), circle: k => circle(k) };
    return done;
  }
  // ---- 21D【演出 5 秒】门对面有东西掠过；技术员离开；值班员拉下红区遮板；霍普收相机转向货梯
  async function beatExit(first) {
    L.phase = 'm21-D'; L.cp = 'exit';
    if (first) { au().fade('hvac', 0.22, 2); await boot(L, api, 900); }
    L.canMove = false;
    await L.cine(async () => {
      await Promise.race([hopper.walkTo(1.85, P.port[1], 1.0), L.wait(2.5)]); hopper.faceYaw(Math.PI / 2);
      // 玻璃里的门和霍普叠在一起（他的脸贴着望孔，门在他肩后）
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.28, 0.06, 0.2)), look: V(G.x, G.y, G.z), mm: 70, dur: 0.1, ap: 0.1 });
      S.shadeFig.visible = true; au().ev.sting();
      await L.tween(1.5, k => { S.shadeFig.position.z = lerp(G.z - 5, G.z + 5, k); S.shadeFig.position.x = 18.5 + Math.sin(k * 3) * 0.3; });
      S.shadeFig.visible = false;
      tech.faceYaw(Math.PI / 2 - 0.3); await L.wait(0.5);
      tech.walkTo(G.x - 2.2, G.z + 1.4, 1.2);
      // 另一端的值班员拉下进入红区的遮板
      await L.shot({ pos: V(5.2, CH + 2.4, -22.8), look: V(7.5, CH + 3.0, -27.8), mm: 32, dur: 0.1, ap: 0.1 });
      au().ev.creak(0.8);
      await L.tween(1.1, k => { S.redShutter.position.y = lerp(CH + 3.65, CH + 2.4, k); });
      au().ev.doorShut();
      // 霍普把相机收进包，转向撤离图标注的主楼货梯；镜头沿安全栏滑开，露出货梯外的档案工作台
      hopper.play('pickup'); await L.wait(0.6); hopper.faceYaw(Math.PI);
      await L.shot({ pos: V(1.95, B3 + 1.5, -17.2), pos2: V(1.85, B3 + 1.35, -22.6), look: V(1.0, B3 + 1.1, -21), look2: V(0.6, B3 + 1.0, -25.4), mm: 30, dur: 3.0, ap: 0.08 });
    });
    tech.show(false);
    handsFree(L); state.yaw = 0; state.pitch = -0.1;
    L.objective('沿撤离图去主楼货梯');
    L.addInteract({ pos: V(2.1, B3 + 1.25, -26.6), r: 1.8, cone: 1.4, label: '按下货梯按钮', use: () => { W.elev = true; } });
    await L.until(() => W.elev);
    L.clearInteract(); L.canMove = false; L.objective('');
    au().ev.lockClick();
    L.toast('▸ 主门已目击 · 支路已抄录 · 学校地点已报台');
    await L.wait(1.4); au().ev.doorOpen();
    L.fade(true, 900); await L.wait(1.1);
  }
  // ---------------------------------------------------------------- 每帧
  function update(dt) {
    S.update(dt, api.camera.position);
    // 警示灯转动：灯罩反光扫过楼梯，灯的亮度跟着转
    for (const b of S.beacons) { b.piv.rotation.y += dt * 3.2; b.f.power = 0.25 + 0.75 * Math.max(0, Math.cos(b.piv.rotation.y)); b.dome.material.emissiveIntensity = 1.2 + b.f.power * 2; }
    // 红色裂边：呼吸一样的亮度
    S.rim.material.opacity = 0.75 + Math.sin(L.t * 2.1) * 0.12 + Math.sin(L.t * 7.3) * 0.05;
    for (let i = 0; i < S.claws.length; i++) S.claws[i].children[0].position.y = SP.m21.gate.r + 0.08 + Math.sin(L.t * 1.3 + i) * 0.008;
    // 三次等距沉响（序章里那三下）：越往下越响；上面的水声越来越小
    const depth = clamp(-hopper.pos.y / 4.8, 0, 1);
    if (L.phase === 'm21-A' || L.phase === 'm21-B') au().fade('rain', 0.32 * (1 - depth) + 0.02, 0.6);
    else au().fade('rain', 0.03, 1);
    W.thudT -= dt;
    if (W.thudT <= 0 && L.phase !== 'm21-D' && !K.failOn) {
      if (W.thudN < 3) { if (W.thudGap <= 0) { au().ev.thud(); L.shake = Math.max(L.shake, 0.006 + depth * 0.02); W.thudN++; W.thudGap = 0.9; } else W.thudGap -= dt; }
      else { W.thudN = 0; W.thudT = 7.5; W.thudGap = 0; }
    }
    updatePatrol(dt);
    // 技术员伸手握着检尺
    if (W.techReach > 0.01 || tech.vis) {
      const grip = S.ruler.localToWorld(V(0.05, 0, 0));
      if (W.techReach > 0.01) reach(tech, TR, grip, W.techReach, 'r');
    }
    K.postAnim();
  }
  // 巡逻的保全：横廊里来回走，到主走廊口停下往楼梯上照一下；被他看见 = 任务失败
  function updatePatrol(dt) {
    if (!W.patrolOn) return;
    const g = patrol, pts = P.patrol, p = W.pat;
    if (!K.downed(g) && !K.lifted.has(g)) {
      if (p.wait > 0) { p.wait -= dt; if (p.dir < 0) g.faceYaw(0.25 * Math.sin(L.t * 0.8)); }
      else if (!g.want) {
        const t = pts[p.dir > 0 ? 1 : 0];
        if (Math.hypot(g.pos.x - t[0], g.pos.z - t[1]) < 0.15) { p.wait = p.dir > 0 ? 3.0 : 4.0; p.dir *= -1; }
        else goto(L, g, t[0], t[1], 1.05);
      }
    }
    const yaw = g.root.rotation.y, fw = _v1.set(Math.sin(yaw), 0, Math.cos(yaw));
    const hp = g.head(_v2); pCone.position.set(hp.x + fw.x * 0.3, hp.y - 0.25, hp.z + fw.z * 0.3); pCone.rotation.set(0, yaw, 0); pCone.rotateX(0.18);
    pLamp.pos.set(hp.x + fw.x * 0.35, hp.y - 0.2, hp.z + fw.z * 0.35); pLamp.dir.set(fw.x, -0.25, fw.z);
    if (!L.canMove || L.inCine || K.failOn) { W.seen = Math.max(0, W.seen - dt); return; }
    const me = hopper.pos, d = Math.hypot(me.x - g.pos.x, me.z - g.pos.z);
    let see = false;
    if (d < 7 && !K.lifted.has(g)) { const tx = (me.x - g.pos.x) / d, tz = (me.z - g.pos.z) / d; if (tx * fw.x + tz * fw.z > Math.cos(0.55) && los2D(S, g.pos, me)) see = true; }
    W.seen = see ? W.seen + dt * (1.8 - d / 6) : Math.max(0, W.seen - dt * 0.6);
    if (see && !W.said.see) { W.said.see = true; L.hintFlash('手电扫过来了 — 退回暗处，等他走开', 2.4); }
    if (!see) W.said.see = false;
    if (W.seen > 0.15) K.meter('被看见', W.seen, true); else if (L.phase === 'm21-A') K.meter(null);
    if (W.seen >= 1) K.fail('被巡逻的保全看见了 — 在暗处等他走开，再过路口', L.cp);
  }

  L.start(api.from || 'stairs');
  return L;
}

// =====================================================================
//  m22 · 被抓（霍普）00:25
// =====================================================================
function levelM22(api) {
  const P = SP.m22;
  const CPS = ['pack', 'melee', 'capture'];
  let L, K;
  const W = { folder: false, packed: false, handed: false, give: 0, gripped: false, tug: 0, phase: '', unlock: 0, shutH: 0.9, holdT: 0, crawl: -1, said: {}, shoves: 0, keysUp: false, handsOpen: 0, bagOwner: 'hopper' };
  const cfg = baseCfg('m22', CPS, {
    expoIn: 1.7, camIn: 2.2, walkSpeed: 1.5,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { folder: W.folder, packed: W.packed, handed: W.handed, give: +W.give.toFixed(2), tug: +W.tug.toFixed(2), phase: W.phase, unlock: +W.unlock.toFixed(2), shutH: +W.shutH.toFixed(2), crawl: +W.crawl.toFixed(2), shoves: W.shoves },
      worker: worker.pos.toArray().map(v => +v.toFixed(2)), g1: g1.pos.toArray().map(v => +v.toFixed(2)), g2: g2.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, { onClick: () => shoveNearest() });
  cfg.run = chain(L, K, api, CPS, [beatPack, beatMelee, beatCapture], 'm23', 'm22');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state, keys } = api, S = L.S, au = L.au;
  const hopper = L.actor('eric', { player: true, name: '霍普' });
  const worker = L.actor('claudia', { name: '夜班员' });
  const g1 = L.actor('brenner', { name: '保全队员' }), g2 = L.actor('brenner', { name: '保全队员' });
  const disp = L.actor('claudia', { name: '调度' });
  for (const g of [g1, g2]) { tint(g, 0.32); attachBand(g); }
  tint(worker, 0.9, 0xb8c8d8); tint(disp, 0.85, 0xa8b8d0);
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '夜班员': worker, '保全队员': g1, '调度': disp };
  const HR = armRig(hopper, 'r'), HL = armRig(hopper, 'l'), WR = armRig(worker, 'r'), G1R = armRig(g1, 'r'), DR = armRig(disp, 'r');
  // 防水袋：先在霍普手里，交出去后在夜班员手里
  const bag = makeBag(); bag.scale.setScalar(0.9); L.scene.add(bag);
  const gun = new THREE.Group(); gun.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.17), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, metalness: 0.7 }))); L.scene.add(gun);
  const hipB = bone(hopper, 'Hips', 'pelvis');
  L.warmViews = views([[3.2, 0.5, 1.9, 9.9, 0.6, 4.2], [5.6, 1.5, 7.6, 5.6, 0.9, 7.35], [6.0, 1.6, 2.2, 9.6, 1.0, 4.2], [5.2, 1.6, 1.8, 8.6, 1.2, 8.6], [8.0, 1.2, 3.0, 10.0, 0.8, 4.2],
    [8.6, 1.6, 6.0, 6.6, 1.0, -5.0], [3.6, 1.6, -4.4, 4.6, 1.2, -5.2], [41.6, 1.5, -0.2, 39.8, 0.8, -1.4], [12.5, 1.5, 4.2, 9.5, 1.0, 4.2]]);
  L.warmShow = [S.keys];
  L.dynSolids = () => [];
  const near = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
  function putBag(owner) {
    W.bagOwner = owner;
    if (bag.parent) bag.parent.remove(bag);
    const A = owner === 'hopper' ? HR : owner === 'worker' ? WR : null;
    const actor = owner === 'hopper' ? hopper : worker;
    if (A && A.hand) { bag.rotation.set(0, 0, 0); holdIn(actor, A, bag, V(0, -0.2, 0.05)); bag.scale.multiplyScalar(0.9); }
    else { L.scene.add(bag); bag.scale.setScalar(0.9); }
    bag.visible = owner !== 'none';
  }
  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels();
    for (const a of [hopper, worker, g1, g2, disp]) { a.release(); a.show(true); a.yOff = 0; a.want = null; a.downT = 0; }
    W.phase = ''; W.give = 0; W.gripped = false; W.tug = 0; W.unlock = 0; W.holdT = 0; W.crawl = -1; W.said = {}; W.handsOpen = 0; W.keysUp = false;
    S.extDoor.rotation.y = 0; S.keys.visible = false; S.alarm.I = 0; S.planCircle.material.opacity = 0;
    S.cellDoor.rotation.y = 1.4;
    for (const d of S.elevDoors) d.visible = true;
    disp.place(P.desk[0] - 0.1, P.desk[1] - 0.5, Math.PI);
    if (gun.parent) gun.parent.remove(gun);
    if (hipB) { const s = 1 / (hopper.model.scale.x || 1); gun.position.set(0.16 * s, 0.02 * s, 0); gun.scale.setScalar(s); hipB.add(gun); } else L.scene.add(gun);
    if (at === 0) {
      W.folder = false; W.packed = false; W.handed = false; S.folder.visible = true;
      hopper.place(P.start[0], P.start[1], Math.PI / 2); state.yaw = -Math.PI / 2; state.pitch = -0.12;
      worker.place(P.worker[0], P.worker[1], -Math.PI / 2); worker.hold('search', { instant: true, loop: true });
      g1.place(8.2, 9.6, Math.PI); g2.place(9.0, 9.7, Math.PI); g1.show(false); g2.show(false);
      W.shutH = 0.9; putBag('none');
    } else if (at === 1) {
      W.folder = true; W.packed = true; W.handed = true; S.folder.visible = false;
      hopper.place(7.6, 2.9, Math.PI / 2); state.yaw = -Math.PI / 2; state.pitch = -0.12;
      worker.place(8.6, 3.0, -Math.PI / 2);
      g1.place(8.2, 9.6, Math.PI); g2.place(9.0, 9.7, Math.PI); g1.show(false); g2.show(false);
      W.shutH = 0.9; putBag('worker');
    } else {
      W.folder = true; W.packed = true; W.handed = true; S.folder.visible = false;
      hopper.place(9.25, 4.2, -Math.PI / 2); state.yaw = Math.PI / 2; state.pitch = -0.1;
      worker.show(false); worker.place(12.6, 4.2, Math.PI / 2);
      g1.place(7.8, 4.9, Math.PI / 2); g2.place(7.9, 3.4, Math.PI / 2);
      W.shutH = 0; putBag('none'); S.extDoor.rotation.y = 1.2;
    }
    setShutter(W.shutH);
    L.dynSolids = () => {
      const out = [S.elevSolid, [9.9, 3.0, 10.05, 5.4]];
      if (S.extDoor.rotation.y < 0.3) out.push(S.extDoorSolid);
      return out;
    };
  }
  function setShutter(h) { W.shutH = clamp(h, 0, 2.4); S.shutter.scale.y = Math.max(0.002, (2.4 - W.shutH) / 2.4); S.shutterHandle.position.y = W.shutH + 0.02; }
  // ---- 1【可玩】把袋子带出去：取移交夹页 → 装袋（011 私页放内层）→ 按住交袋，等他抓稳再松手
  async function beatPack(first) {
    L.phase = 'm22-1'; L.cp = 'pack';
    if (first) { au().fade('hvac', 0.25, 2); await boot(L, api, 1400); }
    await L.cine(async () => {
      L.card('第五幕 · 门', '被抓', '霍金斯实验室 · 主楼货梯 · 11 月 9 日 00:25');
      // 低机位从货箱间越到卷帘下
      await L.shot({ pos: V(3.3, 0.45, 2.0), pos2: V(6.4, 0.5, 2.9), look: V(9.9, 0.55, 4.2), look2: V(9.6, 0.6, 3.6), mm: 28, mm2: 32, dur: 3.8, ap: 0.1 });
      L.cardOff();
      // 夜班员缩在靠墙的推车后
      await L.shot({ pos: V(7.4, 1.0, 0.7), look: () => worker.head(V()).add(V(0, -0.1, 0)), mm: 45, dur: 1.8, ap: 0.4 });
    });
    handsFree(L);
    L.objective('去货梯外的档案台，取走移交夹页');
    L.addInteract({ pos: V(P.bench[0] + 0.25, 0.95, P.bench[1] - 0.12), r: 1.7, cone: 1.3, label: '取走移交夹页', on: () => !W.folder, use: () => { W.folder = true; S.folder.visible = false; hopper.play('pickup'); au().ev.papers(); L.toast('移交夹页 · 封面写着「个体 011」，里面夹着一张私人附页'); } });
    await L.until(() => W.folder);
    L.clearInteract();
    L.objective('把证据装进防水袋<br><small>主门照片、支路图、移交夹页 · 011 私人附页另放内层</small>');
    L.addInteract({ pos: () => hopper.pos.clone().add(V(0, 1, 0)), r: 5, cone: 3.2, label: '整理防水袋', on: () => W.folder && !W.packed, use: () => { W.packOpen = true; } });
    await L.until(() => W.packOpen);
    L.clearInteract(); L.canMove = false;
    await packPanel();
    putBag('hopper'); L.canMove = true;
    L.objective('把防水袋交给推车后面的夜班员<br><small>走到他跟前，按住 E — 等他抓稳了再松手</small>');
    await L.until(() => W.handed);
    K.meter(null); L.canMove = false; L.objective('');
    await L.cine(async () => {
      hopper.face(worker.pos.x, worker.pos.z); worker.face(hopper.pos.x, hopper.pos.z);
      await L.shot({ pos: () => hopper.head(V()).lerp(worker.head(V()), 0.5).add(V(-0.3, 0.1, -1.4)), look: () => hopper.head(V()).lerp(worker.head(V()), 0.5).add(V(0, -0.15, 0)), mm: 35, dur: 0.1, ap: 0.3 });
      await L.say('霍普', '沿外梯下到 B3 回水口。鲍威尔在那儿等。交到他手上就行。');
      await L.shot({ pos: off(hopper, 0.25, 0.05, -0.55), look: head(worker), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('夜班员', '他们锁过规定的出口。外梯的钥匙还在我这儿。');
    });
    L.toast('▸ 检查点 · 近身段');
  }
  function packPanel() {
    const items = [['photo', '主门照片（m21 望孔拍下）', 'out'], ['drawing', '支路工程图（抄录页）', 'out'], ['folder', '移交夹页', 'out'], ['priv', '011 私人附页', 'in']];
    const { box, close } = K.panel(`<h3>防水袋 · 证据装袋</h3><div class="row">${items.map(([k, t]) => `<div class="card" data-k="${k}"><b>${t}</b><button data-p="out">放外层</button><button data-p="in">放内层</button></div>`).join('')}</div><p class="msg">照片、图纸和夹页进外层；那张 011 的私人附页单独放内层。</p>`);
    const msg = box.querySelector('.msg'); let left = items.length, res; const done = new Promise(r => { res = r; });
    const put = (k, p) => {
      const it = items.find(i => i[0] === k), el = box.querySelector(`.card[data-k="${k}"]`); if (!it || el.classList.contains('done')) return;
      if (it[2] !== p) { au().ev.tap(0.4); W.packErr = (W.packErr || 0) + 1; msg.textContent = k === 'priv' ? '011 的私人附页另放内层 — 不和别的纸混在一起。' : '内层只放那张 011 私人附页。'; return; }
      el.classList.add('done'); el.querySelectorAll('button').forEach(b => b.remove()); el.insertAdjacentHTML('beforeend', `<span>✓ ${p === 'in' ? '内层' : '外层'}</span>`); au().ev.papers();
      if (--left === 0) { W.packed = true; msg.textContent = '封好了。'; setTimeout(() => { close(); res(); }, 700); }
    };
    box.querySelectorAll('.card').forEach(el => el.querySelectorAll('button').forEach(b => { b.onclick = () => put(el.dataset.k, b.dataset.p); }));
    L.packApi = { put };
    return done;
  }
  // ---- 2【混合】换班人进门 + 3【可玩】给他留出一扇门（推开保全 → 守住开门 → 撑住卷帘）
  async function beatMelee(first) {
    L.phase = 'm22-2'; L.cp = 'melee';
    if (first) { au().fade('hvac', 0.25, 2); await boot(L, api, 900); }
    L.canMove = false;
    await L.cine(async () => {
      worker.release(); worker.walkTo(9.25, 3.9, 1.0);
      // 横移：货梯与外梯门同框；货梯门开了
      au().ev.lockClick(); au().ev.doorOpen();
      for (const d of S.elevDoors) d.visible = false;
      g1.show(true); g2.show(true);
      g1.walkPath([[8.4, 7.2], [9.2, 5.2]], 1.6); g2.walkPath([[8.9, 7.0], [9.1, 6.0]], 1.4);
      await L.shot({ pos: V(5.0, 1.55, 2.2), pos2: V(5.6, 1.5, 2.6), look: V(8.6, 1.3, 7.4), look2: V(9.4, 1.0, 4.6), mm: 30, dur: 3.0, ap: 0.1 });
      g1.face(worker.pos.x, worker.pos.z);
      await L.shot({ pos: V(7.0, 1.55, 5.6), look: head(g1), mm: 45, dur: 0.1, ap: 0.3 });
      await L.say('保全队员', '就是渠口那个。把袋子拿回来。');
      // 他伸手拽袋子；夜班员脚下打滑，钥匙落地，在原地闪一下光
      W.tug = 0.05; W.phase = 'tug';
      worker.play('fear'); au().ev.keys(0.6); S.keys.visible = true; W.keysUp = false;
      await L.shot({ pos: V(9.1, 0.35, 3.4), look: V(P.keys[0], 0.05, P.keys[1]), mm: 55, dur: 1.2, focus: 1.2, ap: 0.5 });
      // 霍普把人拉回卷帘内侧
      hopper.walkTo(8.5, 3.5, 1.4); worker.walkTo(8.9, 3.6, 1.0);
      await L.shot({ pos: V(6.6, 1.5, 2.2), look: () => worker.head(V()).lerp(hopper.head(V()), 0.5), mm: 35, dur: 1.2, ap: 0.2 });
      await L.say('霍普', '接着往门边走。我跟着你。');
    });
    handsFree(L); state.yaw = -Math.PI / 2 + 0.6; state.pitch = -0.1;
    L.phase = 'm22-3';
    addMeleeInteract();
    L.objective('推开拽袋子的保全<br><small>贴近他按 左键 或 E 推开 · 别让袋子被抢走</small>');
    W.phase = 'tug';
    await L.until(() => W.phase !== 'tug');
    // 夜班员去捡钥匙、蹲到卷帘下开外梯门；霍普守着
    L.objective('守住夜班员，直到他打开外梯门<br><small>保全靠近他就推开（左键 / E）</small>');
    await L.until(() => W.phase === 'opened');
    L.objective('');
    worker.face(hopper.pos.x, hopper.pos.z);
    await L.say('夜班员', '门开了！跟我走！');
    await L.say('霍普', '你先走。他们会跟我。');
    // 新的脚步从背后压来，卷帘开始下落
    au().ev.step(false, 2); au().ev.step(false, 2); au().ev.creak(1.2);
    W.phase = 'shutter';
    L.objective('撑住卷帘，让夜班员带着袋子钻过去<br><small>站到卷帘边按住 E · 等他全身过线再松手</small>');
    await L.until(() => W.phase === 'done');
    K.meter(null); L.objective('');
    L.cp = 'capture';
    L.toast('▸ 护送成功 · 夜班员带着防水袋出了外梯门');
  }
  // 推开最近的保全（左键 / E）
  function shoveNearest() {
    if (!L.canMove || L.inCine || !(W.phase === 'tug' || W.phase === 'guard' || W.phase === 'unlock')) return;
    const yaw = hopper.root.rotation.y, fw = V(Math.sin(yaw), 0, Math.cos(yaw));
    let best = null, bd = 1.7;
    for (const g of [g1, g2]) { if (!g.vis || g.downT > 0) continue; const d = near(g, hopper); if (d < bd) { bd = d; best = g; } }
    hopper.play('fight'); W.shoves++;
    if (!best) { L.hintFlash('够不着 — 再靠近一点', 1.4); return; }
    hopper.face(best.pos.x, best.pos.z);
    const dir = best.pos.clone().sub(hopper.pos).setY(0).normalize();
    setTimeout(() => {
      if (!L.active) return;
      au().ev.push(0.8); L.shake = Math.max(L.shake, 0.05);
      best.want = null; best.release(); best.hold('knocked'); best.downT = 3.6;
      best.pushV = dir.multiplyScalar(2.2);
      if (best === g1 && W.phase === 'tug') { W.phase = 'guard'; W.tug = 0; K.meter(null); worker.release(); }
    }, 320);
  }
  function addMeleeInteract() {
    L.addInteract({ pos: () => (g1.vis && g1.downT <= 0 && (g2.downT > 0 || near(g1, hopper) < near(g2, hopper)) ? g1.head(V()) : g2.head(V())), r: 1.8, cone: 1.4, label: '推开保全',
      on: () => (W.phase === 'tug' || W.phase === 'guard' || W.phase === 'unlock') && [g1, g2].some(g => g.vis && g.downT <= 0 && near(g, hopper) < 1.8), use: () => shoveNearest() });
  }
  // ---- 4【演出 12 秒】卷帘隔断视线；霍普慢慢张开手，佩枪被取走，推进收容 B 隔间；肩台报位
  // ---- 5【演出 8 秒】电台杂音接警局桌面：调度圈出主楼 B，拨约定回线
  async function beatCapture(first) {
    L.phase = 'm22-4'; L.cp = 'capture';
    if (first) { au().fade('hvac', 0.25, 2); await boot(L, api, 900); }
    L.canMove = false;
    await L.cine(async () => {
      worker.show(false);
      for (const g of [g1, g2]) { g.release(); g.downT = 0; g.show(true); }
      g1.place(7.6, 4.9, Math.PI / 2); g2.place(7.7, 3.3, Math.PI / 2);
      hopper.place(9.1, 4.2, -Math.PI / 2); hopper.walkTo(8.7, 4.15, 0.8);
      await L.shot({ pos: V(9.5, 1.35, 5.2), pos2: V(9.4, 1.4, 5.0), look: () => hopper.head(V()).add(V(-0.4, -0.2, -0.6)), mm: 32, dur: 1.8, ap: 0.15 });
      // 他走到灯下，慢慢张开手
      W.handsOpen = 0; await L.tween(1.4, k => { W.handsOpen = k; });
      g1.walkTo(8.15, 4.6, 0.8);
      await L.wait(0.8);
      // 队员取走他的佩枪
      await L.shot({ pos: V(9.3, 1.1, 3.2), look: () => hopper.pos.clone().add(V(0, 1.0, 0)), mm: 45, dur: 0.1, ap: 0.4 });
      W.takeGun = 1; await L.wait(0.7);
      if (gun.parent) gun.parent.remove(gun); holdIn(g1, G1R, gun, V(0, -0.06, 0.05)); W.takeGun = 0; au().ev.lockClick();
      await L.wait(0.4);
      // 推向有字牌的收容隔间（收容门的 B 字与霍普同框）
      W.handsOpen = 0;
      hopper.walkPath([[6.6, 2.0], [6.6, -5.2], [4.6, -5.2]], 1.0);
      g1.walkPath([[7.0, 2.6], [6.8, -3.6], [6.4, -5.0]], 1.0); g2.walkPath([[6.8, 2.8], [6.9, -2.4]], 1.0);
      await L.shot({ pos: V(7.3, 1.6, -7.6), look: () => hopper.head(V()).add(V(0, -0.2, 0)), mm: 35, dur: 0.1, ap: 0.2 });
      await L.until(() => hopper.pos.z < -2.0 || L.skipping);
      // 霍普抢在肩台被摘下前报了位置
      await L.say('霍普（肩台）', '主楼，收容 B 隔间。夜班员出来了。');
      au().ev.radioEnd();
      await L.until(() => !hopper.want || L.skipping);
      hopper.place(4.6, -5.2, Math.PI / 2);
      g1.place(6.5, -5.0, -Math.PI / 2);
      au().ev.creak(0.6);
      await L.tween(0.9, k => { S.cellDoor.rotation.y = lerp(1.4, 0, k); });
      au().ev.lockClick(); au().ev.doorShut();
      // 门锁响，画面仍在霍普一侧停一拍
      await L.shot({ pos: V(3.55, 1.55, -4.35), look: head(hopper), mm: 40, dur: 2.2, ap: 0.4 });
    });
    L.phase = 'm22-5';
    await L.cine(async () => {
      au().ev.static_(1.4);
      const D = P.desk;
      disp.place(D[0] - 0.1, D[1] - 0.55, Math.PI);
      await L.shot({ pos: V(D[0] + 1.3, 1.55, D[1] - 0.2), pos2: V(D[0] + 0.9, 1.5, D[1] - 0.4), look: V(D[0] - 0.1, 0.85, D[1] - 1.35), mm: 32, mm2: 40, dur: 2.2, ap: 0.3 });
      // 调度员在平面图上圈出主楼 B，公共路线副本单独装袋
      W.dispReach = 1; await L.tween(1.0, k => { S.planCircle.material.opacity = k; }); W.dispReach = 0;
      au().ev.papers();
      // 拨乔伊斯家的约定回线
      W.dispPhone = 1; au().ev.phonePick();
      await L.shot({ pos: off(disp, 0.5, 0.05, -0.75), look: head(disp), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('调度', '他还活着，主楼 B。他进渠前约了零点二十分回话。鲍威尔刚在渠口接到袋子，会把公共路线的副本给你。');
      W.dispPhone = 0;
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  // ---------------------------------------------------------------- 每帧
  function update(dt) {
    S.update(dt, api.camera.position);
    // 钥匙闪光
    if (S.keys.visible) S.keys.children[0].material.emissiveIntensity = 0.6 + Math.max(0, Math.sin(L.t * 6)) * 2.4;
    // 交袋：按住 E 直到他抓稳
    if (L.phase === 'm22-1' && W.packed && !W.handed) {
      const d = near(worker, hopper);
      if (d < 2.6 && worker.motion && worker.motion.playing === 'search' && !W.said.up) { W.said.up = true; worker.release(); worker.play('stand_up'); setTimeout(() => worker.face(hopper.pos.x, hopper.pos.z), 300); }
      const holding = keys.KeyE && d < 1.6 && L.canMove;
      if (holding) { W.give = Math.min(1, W.give + dt / 1.3); worker.face(hopper.pos.x, hopper.pos.z); hopper.face(worker.pos.x, worker.pos.z); if (W.give >= 1) W.gripped = true; K.meter(W.gripped ? '他抓稳了 — 松开 E' : '递过去 — 等他抓稳', W.give); }
      else if (W.give > 0) {
        if (W.gripped) { W.handed = true; putBag('worker'); au().ev.papers(); }
        else { L.hintFlash('他还没抓稳 — 霍普没松手', 1.8); W.give = 0; K.meter(null); }
      } else if (d < 1.6 && L.canMove) L.hint('按住 E 把防水袋递给他'); else if (L.el.hint.textContent === '按住 E 把防水袋递给他') L.hint('');
    }
    // 手：递袋子 / 接袋子 / 抓着卷帘 / 张开手
    const give = W.give, wr = W.give;
    if (hopper.ok && L.phase === 'm22-1' && give > 0.01 && !W.handed) { const m = worker.pos.clone().lerp(hopper.pos, 0.5).add(V(0, 1.0, 0)); reach(hopper, HR, m, Math.min(1, give * 2), 'r'); if (WR.hand) reach(worker, WR, m.clone().add(V(0, 0.05, 0)), Math.min(1, wr * 1.6), 'r'); }
    if (W.phase === 'tug' && g1.vis && WR.hand) { const b = bag.getWorldPosition(V()); reach(g1, G1R, b, 0.95, 'r'); }
    if (W.phase === 'shutter' && W.holdT > 0) { const yb = W.shutH + 0.03; reach(hopper, HR, V(9.9, yb, 4.0), 1, 'r'); reach(hopper, HL, V(9.9, yb, 4.45), 1, 'l'); }
    if (W.handsOpen > 0.01) { const yaw = hopper.root.rotation.y, rt = V(-Math.cos(yaw), 0, Math.sin(yaw)), fw = V(Math.sin(yaw), 0, Math.cos(yaw)), c = hopper.pos.clone().add(V(0, 1.15, 0)); reach(hopper, HR, c.clone().addScaledVector(rt, 0.55).addScaledVector(fw, 0.25), W.handsOpen, 'r'); reach(hopper, HL, c.clone().addScaledVector(rt, -0.55).addScaledVector(fw, 0.25), W.handsOpen, 'l'); }
    if (W.takeGun) reach(g1, G1R, hopper.pos.clone().add(V(0, 0.95, 0)), 1, 'r');
    if (W.dispReach) reach(disp, DR, S.planCircle.position.clone(), 1, 'r');
    if (W.dispPhone) reach(disp, DR, disp.head(V()).add(V(0.12, -0.02, 0)), 1, 'r');
    updateMelee(dt);
    K.postAnim();
  }
  function updateMelee(dt) {
    // 被推开的人：滑出去、倒地、爬起来
    for (const g of [g1, g2]) {
      if (g.pushV) { const k = Math.min(1, dt * 4); g.pos.x += g.pushV.x * k * dt * 4; g.pos.z += g.pushV.z * k * dt * 4; g.pushV.multiplyScalar(1 - k); L.collide(g.pos); if (g.pushV.length() < 0.05) g.pushV = null; }
      if (g.downT > 0) { g.downT -= dt; if (g.downT <= 0) { g.release(); g.play('stand_up'); g.upT = 1.3; } }
      else if (g.upT > 0) g.upT -= dt;
    }
    if (!L.canMove || L.inCine || K.failOn) return;
    const ph = W.phase;
    if (ph === 'tug') {
      W.tug = Math.min(1, W.tug + dt / 8.5);
      K.meter('防水袋被拽住了', W.tug, true);
      if (g1.downT <= 0) { goto(L, g1, worker.pos.x - 0.55, worker.pos.z + 0.45, 0.6); }
      if (W.tug >= 1) { worker.release(); putBag('none'); K.fail('防水袋被保全抢走了 — 先把拽袋子的那个人推开', 'melee'); }
    }
    if (ph === 'guard' || ph === 'unlock') {
      // 夜班员：捡钥匙 → 蹲到卷帘下开外梯门
      if (ph === 'guard') {
        if (!W.keysUp) {
          if (!worker.want && Math.hypot(worker.pos.x - P.keys[0] + 0.3, worker.pos.z - P.keys[1]) > 0.12) goto(L, worker, P.keys[0] - 0.3, P.keys[1], 1.6);
          else if (!worker.want) { W.keysUp = true; S.keys.visible = false; worker.play('pickup'); W.pickT = 1.2; au().ev.keys(0.4); }
        } else if ((W.pickT -= dt) <= 0) {
          if (Math.hypot(worker.pos.x - 9.6, worker.pos.z - 4.2) > 0.1) goto(L, worker, 9.6, 4.2, 1.2);
          else { worker.faceYaw(Math.PI / 2); worker.hold('search'); W.phase = 'unlock'; }
        }
      }
      if (W.phase === 'unlock') {
        W.unlock = Math.min(1, W.unlock + dt / 4.0); K.meter('夜班员在开外梯门', W.unlock);
        if (Math.random() < dt * 3) au().ev.keys(0.15);
        if (W.unlock >= 1) { au().ev.doorOpen(); S.extDoor.rotation.y = 1.2; worker.release(); W.phase = 'opened'; K.meter(null); for (const g of [g1, g2]) { g.want = null; } }
      }
      // 保全：去抓夜班员（被推开就爬起来再来）
      for (const g of [g1, g2]) {
        if (!g.vis || g.downT > 0 || g.upT > 0 || W.phase === 'opened') continue;
        const tx = worker.pos.x - 0.5, tz = worker.pos.z + (g === g1 ? 0.35 : -0.35);
        goto(L, g, tx, tz, g === g1 ? 0.95 : 0.85);
        if (near(g, worker) < 0.75) { K.fail('夜班员被截住了 — 守住他，直到外梯门打开', 'melee'); return; }
      }
    }
    if (ph === 'shutter') {
      const at = Math.hypot(hopper.pos.x - 9.6, hopper.pos.z - 4.2) < 1.25;
      const hold = keys.KeyE && at;
      W.holdT = hold ? W.holdT + dt : 0;
      if (hold) { setShutter(Math.min(0.95, W.shutH + dt * 0.6)); hopper.faceYaw(Math.PI / 2); }
      else setShutter(W.shutH - dt * 0.32);
      if (!hold && !W.said.hold) { W.said.hold = true; L.hintFlash('卷帘在往下落 — 站到卷帘边按住 E', 2.4); }
      if (hold) W.said.hold = false;
      // 夜班员：卷帘还撑着就钻（蹲下 → 从下面钻过去 → 站起来，5.3 秒前进 1.17 米）
      if (W.crawl < 0 && W.shutH > 0.55) { W.crawl = 0; worker.faceYaw(Math.PI / 2); worker.play('crawl'); }
      if (W.crawl >= 0 && W.crawl < 1) { W.crawl = Math.min(1, W.crawl + dt / 5.3); worker.pos.x = lerp(9.6, 10.95, ease(W.crawl)); worker.pos.z = 4.2; }
      const crossing = W.crawl >= 0 && W.crawl < 0.97;
      K.meter(crossing ? '夜班员正在钻过去 — 撑住' : (W.crawl >= 0.97 ? '他过去了 — 可以松手' : '撑住卷帘'), crossing ? W.crawl : (W.crawl >= 0.97 ? 1 : W.shutH / 0.95), !hold && crossing);
      if (crossing && W.shutH < 0.5) { K.fail('卷帘压了下来 — 撑住它，等夜班员全身过线再松手', 'melee'); return; }
      if (W.crawl < 0 && W.shutH <= 0.02) { K.fail('卷帘落到底了 — 夜班员没能过去', 'melee'); return; }
      if (W.crawl >= 1 && !hold) { W.phase = 'closing'; worker.walkTo(12.8, 4.2, 1.6).then(() => worker.show(false)).catch(() => {}); }
      // 背后的脚步：保全先被挡在后面
      for (const g of [g1, g2]) if (g.vis && g.downT <= 0) goto(L, g, 7.6, g === g1 ? 4.8 : 3.4, 0.5);
    }
    if (ph === 'closing') { setShutter(W.shutH - dt * 0.8); if (W.shutH <= 0.001) { au().ev.doorShut(); W.phase = 'done'; } }
  }

  L.start(api.from || 'pack');
  return L;
}

// =====================================================================
//  m23–m27 共用的小件：任务标记、鼻血、手电光锥（巡逻的人）
// =====================================================================
function makeMarker(L) {
  const g = new THREE.Group(); g.userData.noBlock = true;
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.85, depthTest: false }));
  m.scale.y = 1.7; m.renderOrder = 20; g.add(m); g.visible = false; L.scene.add(g);
  let tgt = null;
  const set = p => { tgt = p || null; L.__markT = tgt; };
  set.update = dt => {
    if (!tgt || L.inCine || !L.canMove) { g.visible = false; return; }
    const p = typeof tgt === 'function' ? tgt() : tgt; g.visible = true;
    g.position.set(p.x, p.y + 0.3 + Math.sin(L.t * 3) * 0.05, p.z); m.rotation.y += dt * 2.2;
    m.material.opacity = 0.55 + 0.3 * Math.sin(L.t * 4);
  };
  return set;
}
// 鼻血（照序章：一条细长的暗红面片挂在头骨上，透明度 0 → 1）
function noseBlood(actor) {
  if (!actor.ok || !actor.bones || !actor.bones.head) return { material: { opacity: 0 } };
  const hb = actor.bones.head; actor.root.updateMatrixWorld(true); hb.updateMatrixWorld(true);
  const yaw = actor.root.rotation.y, fwd = V(Math.sin(yaw), 0, Math.cos(yaw));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.035), new THREE.MeshStandardMaterial({ color: 0x6a0306, roughness: 0.2, transparent: true, opacity: 0 }));
  const wp = hb.getWorldPosition(V()).addScaledVector(fwd, 0.095).add(V(0.006, 0.045, 0));
  const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw);
  const m = new THREE.Matrix4().compose(wp, q, V(1, 1, 1)).premultiply(hb.matrixWorld.clone().invert());
  m.decompose(mesh.position, mesh.quaternion, mesh.scale); hb.add(mesh);
  return mesh;
}
// 巡逻的人手里的手电：光锥 + 一盏跟着走的灯（照 m21 的保全）
function makeTorchMan(L, S, a, I = 2.0) {
  const coneM = new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.3, 5.2, 18, 1, true), coneM); cone.geometry.translate(0, -2.6, 0); cone.geometry.rotateX(-Math.PI / 2); cone.userData.noBlock = true; L.scene.add(cone);
  const lamp = { pos: V(0, -50, 0), color: 0xfff0d0, I, power: 1, dir: V(0, -0.3, 1), angle: 0.5, spotUp: 0, keyGain: 1.3 };
  S.fixtures.push(lamp);
  const t = { a, cone, lamp, on: true };
  t.update = (yawOff = 0) => {
    const vis = t.on && a.vis; cone.visible = vis; lamp.I = vis ? I : 0;
    if (!vis) return;
    const yaw = a.root.rotation.y + yawOff, fw = _v1.set(Math.sin(yaw), 0, Math.cos(yaw));
    const hp = a.head(_v2); cone.position.set(hp.x + fw.x * 0.3, hp.y - 0.28, hp.z + fw.z * 0.3); cone.rotation.set(0, yaw, 0); cone.rotateX(0.2);
    lamp.pos.set(hp.x + fw.x * 0.35, hp.y - 0.22, hp.z + fw.z * 0.35); lamp.dir.set(fw.x, -0.28, fw.z);
  };
  return t;
}
// 视野：a 看不看得见 b（距离、朝向锥、2D 遮挡）
function sees(S, a, yaw, b, range, cosHalf, extra) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d > range || d < 1e-3) return 0;
  if ((dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d < cosHalf) return 0;
  if (!los2D(S, a, b, extra || [])) return 0;
  return 1 - d / (range * 1.25);
}

// =====================================================================
//  m23 · 十一来了（十一）00:45
//   23A 惠勒家地下室三人（演出）→ 23B 维修口、洗衣标牌背面、B 柱（可玩）→ 23C 收容大厅潜行（混合）→ 23D B 隔间门外报码（演出）
// =====================================================================
function levelM23(api) {
  const P = SP.m23;
  const CPS = ['basement', 'entry', 'hall', 'door'];
  let L, K;
  const W = { said: {}, sign: false, colB: false, hallOn: false, keysT: 6, keysOn: 0, lidShut: false, lidA: -1.6, gateZ: -10.85, gateMoving: false, gatePushed: false,
    blockerOut: false, blockerT: 0, atInner: false, slot: false, call: false, seenMax: 0, jR: 0, mR: 0, eR: 0, jPt: V(), mPt: V(), ePt: V(), searchSaid: false };
  const cfg = baseCfg('m23', CPS, {
    expoIn: 1.7, camIn: 2.0, walkSpeed: 1.35, runSpeed: 3.4, torchI: 20,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { sign: W.sign, colB: W.colB, hallOn: W.hallOn, keysOn: +W.keysOn.toFixed(1), lidShut: W.lidShut, gateZ: +W.gateZ.toFixed(2), gatePushed: W.gatePushed, blockerOut: W.blockerOut, seen: +W.seenMax.toFixed(2), slot: W.slot },
      guards: G.map(g => ({ m: g.mode, p: g.a.pos.toArray().map(v => +v.toFixed(2)), s: +g.seen.toFixed(2) })), eleven: eleven.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, { strainRate: 1 / 2.6 });
  cfg.run = chain(L, K, api, CPS, [beatBasement, beatEntry, beatHall, beatDoor], 'm24', 'm23');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au, TK = K.tk;
  const eleven = L.actor('eleven', { player: true, name: '十一' });
  const coat = makeCoat(eleven); coat.wear();
  const mike = L.actor('mike', { name: '麦克' });
  const joyce = L.actor('carla', { name: '乔伊斯' });
  const hopper = L.actor('eric', { name: '霍普' });
  tint(joyce, 0.95, 0xd8c8b8);
  const G = [0, 1, 2, 3].map(i => { const a = L.actor('brenner', { name: '警卫' }); tint(a, 0.32); attachBand(a); return { i, a, t: null, mode: 'idle', seen: 0, wait: 0, dir: 1, base: null, look: null, tgt: null, timer: 0 }; });
  for (const g of G) g.t = makeTorchMan(L, S, g.a, 1.9);
  L.setPlayer(eleven); L.speakers = { '十一': eleven, '麦克': mike, '乔伊斯': joyce, '霍普': hopper, '警卫': G[0].a };
  const ER = armRig(eleven, 'r'), EL = armRig(eleven, 'l'), MR = armRig(mike, 'r'), JR = armRig(joyce, 'r');
  const mark = makeMarker(L);
  L.warmViews = views([[1.6, 1.55, 0.4, -1.0, 0.85, 0.4], [-0.3, 1.2, 1.5, -1.05, 0.75, 0.35], [60.6, 1.7, 5.2, 66, 1.2, 2.5], [69.6, 2.0, 2.5, 70.5, 2.3, 2.5],
    [73.2, 2.9, -0.6, 85, 1.0, -8], [77.2, 1.5, 0.4, 77.5, 1.6, -1.0], [88.0, 1.5, -6.2, 91.0, 1.0, -8.0], [93.2, 1.35, -8.0, 99.5, 1.3, -7.25], [99.5, 1.6, -6.3, 99.5, 1.6, -7.4], [95.5, 1.5, -8.2, 99.2, 1.3, -7.6]]);
  // 念力目标：洗衣车铁盖（一次短念力合上）、轻栅（有人堵住内门时推到你们中间）
  K.tkTarget({ range: 7.5, cone: 0.2, on: () => L.phase === 'm23-C' && !W.lidShut, point: o => o.set(P.cart[0], 1.0, P.cart[1] - 0.2),
    onPush: c => { if (c < 0.25) { L.hintFlash('力道太小 — 按住多蓄一会儿再松手', 1.8); return; } shutLid(); } });
  K.tkTarget({ range: 7, cone: 0.22, on: () => L.phase === 'm23-C' && W.blockerOut && !W.gatePushed, point: o => o.set(P.gate[0], 0.7, W.gateZ),
    onPush: c => { if (c < 0.3) { L.hintFlash('轻栅只晃了一下 — 多蓄一会儿', 1.8); return; } pushGate(); } });
  // 念力能用在任何人身上：麦克 / 乔伊斯 → 任务失败；警卫 → 摔倒，动静会把别的警卫引过来
  K.person(mike, { name: '麦克', key: true, why: '念力用在了麦克身上 — 他是按约定陪你到维修口的朋友', on: () => mike.vis });
  K.person(joyce, { name: '乔伊斯', key: true, why: '念力用在了乔伊斯身上 — 她送你来，在外面等你回来', on: () => joyce.vis });
  for (const g of G) K.person(g.a, { name: '警卫', downFor: 6, on: () => g.a.vis && W.hallOn, onLift: a => alertAll(a.pos, g), onUp: () => { g.mode = g.base ? g.base.mode : 'idle'; } });
  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);

  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null); K.tremble = 0; K.extraStrain = 0;
    for (const a of [eleven, mike, joyce, hopper, ...G.map(g => g.a)]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.jR = W.mR = W.eR = 0; W.keysOn = 0; W.keysT = 6; W.seenMax = 0; W.said = {};
    W.searchSaid = false;
    if (at <= 1) { W.sign = false; W.signGo = false; W.colB = false; }
    if (at <= 3) { W.slot = false; W.call = false; }
    W.lidShut = false; W.lidA = -1.6; S.cartLid.rotation.x = -1.6;
    W.gateZ = -10.85; W.gatePushed = false; W.gateMoving = false; W.blockerOut = false; W.blockerT = 0;
    S.innerDoor.rotation.y = -1.25; S.mDoor.rotation.y = -1.3;
    TK.allowed = at >= 1 && at <= 2;
    // 警卫：大厅里四个人，纵深不同（第四个在内门后面，十一靠近了才出来）
    const posts = [
      { mode: 'count', x: 88.6, z: -2.4, yaw: Math.PI / 2 },
      { mode: 'patrol', pts: [[86.5, -2.8], [86.5, -10.4]], speed: 0.95, waitT: 2.4, x: 86.5, z: -2.8, yaw: Math.PI },
      { mode: 'patrol', pts: [[74.8, -8.0], [85.2, -8.0]], speed: 0.85, waitT: 3.0, x: 85.2, z: -8.0, yaw: -Math.PI / 2 },
      { mode: 'hidden', x: 93.6, z: -8.0, yaw: -Math.PI / 2 },
    ];
    G.forEach((g, i) => { const b = posts[i]; g.base = b; g.mode = b.mode; g.seen = 0; g.wait = 0; g.dir = 1; g.timer = 0; g.tgt = null; g.look = null; g.a.place(b.x, b.z, b.yaw); g.a.show(b.mode !== 'hidden'); g.t.on = b.mode !== 'hidden'; });
    G[0].a.hold('search', { instant: true, loop: true });
    hopper.place(99.5, -5.6, Math.PI); hopper.show(at >= 3);
    S.copy.visible = true; S.torchProp.visible = at > 0 || false; S.watch.visible = at > 0 || false; S.coatFolded.visible = at === 0;
    if (at === 0) {
      S.torchProp.visible = false; S.watch.visible = false; S.coatFolded.visible = false;
      joyce.place(-1.95, 0.35, Math.PI / 2); mike.place(-0.55, 1.35, Math.PI); eleven.place(-0.75, -0.55, 0);
      for (const g of G) { g.a.show(false); g.t.on = false; }
      state.yaw = -Math.PI / 2; state.pitch = -0.1;
    } else if (at === 1) {
      eleven.place(62.2, 3.0, Math.PI / 2); joyce.place(64.7, 3.7, -Math.PI / 2 + 0.4); mike.place(64.5, 1.6, -Math.PI / 2 - 0.4);
      state.yaw = -Math.PI / 2; state.pitch = -0.08;
    } else if (at === 2) {
      eleven.place(77.0, -0.35, Math.PI); joyce.place(64.7, 3.7, -Math.PI / 2 + 0.4); mike.place(64.5, 1.6, -Math.PI / 2 - 0.4);
      state.yaw = 0; state.pitch = -0.12; W.sign = true; W.colB = true;
    } else {
      eleven.place(92.7, -8.0, Math.PI / 2); mike.show(false); joyce.show(false);
      for (const g of G) { g.a.show(false); g.t.on = false; }
      state.yaw = -Math.PI / 2; state.pitch = -0.08; W.sign = true; W.colB = true;
    }
    W.hallOn = false;
    if (at === 0) coat.off(); else coat.wear();
    L.dynSolids = () => [[P.gate[0] - 0.08, W.gateZ - 0.95, P.gate[0] + 0.08, W.gateZ + 0.95]];
  }
  // ---------------------------------------------------------------- 23A【演出 15 秒】惠勒家地下室：固定三人景，桌灯维持同一轴线
  async function beatBasement(first) {
    L.phase = 'm23-A'; L.cp = 'basement';
    if (first) { au().fade('hvac', 0.0, 0.5); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '十一来了', '惠勒家地下室 · 11 月 9 日 00:40');
      // 固定三人景：东墙一侧平视，吊灯在牌桌正上方，和三个人在同一条轴线上
      await L.shot({ pos: V(1.55, 1.42, 0.42), look: V(-1.0, 0.92, 0.42), mm: 30, dur: 2.6, ap: 0.12 });
      L.cardOff();
      // 乔伊斯摊开调度送来的副本：先指主楼，再指 B
      W.jPt.set(-1.06, 0.76, 0.26); await L.tween(0.7, k => { W.jR = k; });
      au().ev.papers(); await L.wait(0.7);
      await L.tween(0.5, k => { W.jPt.set(-1.06, 0.76, lerp(0.26, 0.34, k)); });
      await L.shot({ pos: V(-0.55, 1.35, 0.95), look: V(-1.06, 0.74, 0.34), mm: 50, dur: 1.6, ap: 0.55, focus: 0.75 });
      await L.tween(0.5, k => { W.jR = 1 - k; });
      // 麦克把手电、旧表、干外衣排在桌面
      const items = [[S.torchProp, V(-0.55, 0.78, 0.62)], [S.watch, V(-0.7, 0.76, 0.66)], [S.coatFolded, V(-0.85, 0.79, 0.7)]];
      await L.shot({ pos: V(1.55, 1.42, 0.42), look: V(-0.9, 0.88, 0.55), mm: 34, dur: 0.1, ap: 0.15 });
      for (const [o, p] of items) { W.mPt.copy(p).add(V(0, 0.04, 0)); await L.tween(0.45, k => { W.mR = k; }); o.visible = true; au().ev.tap(0.2); await L.tween(0.35, k => { W.mR = 1 - k; }); }
      await L.shot({ pos: () => mike.head(V()).add(V(-0.9, 0.0, -1.4)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '我们能叫外面的大人。你可以留在这儿。');
      // 十一揭下发放给她的纸腕带，折好收进口袋，伸手拿外衣
      await L.shot({ pos: () => eleven.pos.clone().add(V(0.55, 0.95, 0.55)), look: () => eleven.pos.clone().add(V(-0.05, 0.92, 0.25)), mm: 55, dur: 0.1, ap: 0.65, focus: 0.6 });
      W.ePt.copy(eleven.pos).add(V(0.12, 0.92, 0.28)); await L.tween(0.6, k => { W.eR = k; });
      au().ev.tear(0.3); await L.wait(0.5);
      W.ePt.copy(eleven.pos).add(V(0.2, 0.85, 0.05)); await L.wait(0.5); au().ev.papers();
      await L.tween(0.4, k => { W.eR = 1 - k; });
      await L.shot({ pos: () => eleven.head(V()).add(V(0.5, 0.05, 1.3)), look: head(eleven), mm: 50, dur: 0.1, ap: 0.5 });
      W.ePt.copy(S.coatFolded.position).add(V(0, 0.03, 0)); await L.tween(0.6, k => { W.eR = k; });
      await L.say('十一', '他们把门反锁。霍普去找威尔。现在我去找他。');
      S.coatFolded.visible = false; coat.wear(); au().ev.papers(); await L.tween(0.4, k => { W.eR = 1 - k; });
      await L.shot({ pos: V(-0.4, 1.55, -0.9), look: head(joyce), mm: 40, dur: 0.1, ap: 0.4 });
      await L.say('乔伊斯', '鲍威尔在正门交涉。我把证据交县里。我们送你到维修口，进不去就回来，外面的人还在走程序。');
      await L.shot({ pos: V(1.55, 1.42, 0.42), pos2: V(1.35, 1.45, 0.42), look: V(-1.0, 0.92, 0.42), mm: 30, mm2: 32, dur: 1.6, ap: 0.12 });
    });
    L.fade(true, 800); await L.wait(0.9);
  }
  // ---------------------------------------------------------------- 23B【可玩】维修口身后宽角：交棒到十一；洗衣标牌背面；副本图上的 B 柱
  async function beatEntry(first) {
    L.phase = 'm23-B'; L.cp = 'entry';
    stage('entry'); TK.allowed = true;
    au().fade('hvac', 0.0, 0.5);
    if (first) await boot(L, api, 1000); else { L.fade(false, 900); }
    await L.cine(async () => {
      L.card('', '', '霍金斯实验室 · 主楼维修口 · 00:45');
      // 乔伊斯和麦克从独立室外入口陪她到维修口
      eleven.walkTo(65.2, 2.6, 1.0); joyce.walkTo(64.9, 3.55, 0.95); mike.walkTo(64.75, 1.75, 0.95);
      await L.shot({ pos: V(60.7, 1.65, 5.1), pos2: V(61.2, 1.55, 4.6), look: V(66, 1.2, 2.5), mm: 24, mm2: 26, dur: 3.4, ap: 0.08 });
      L.cardOff();
      // 按约留在外侧
      joyce.face(eleven.pos.x, eleven.pos.z); mike.face(eleven.pos.x, eleven.pos.z); eleven.faceYaw(Math.PI / 2);
      await L.shot({ pos: V(66.9, 1.35, 2.5), look: () => eleven.head(V()).add(V(0, -0.15, 0)), mm: 40, dur: 1.8, ap: 0.3 });
    });
    joyce.faceYaw(Math.PI / 2); mike.faceYaw(Math.PI / 2);
    handsFree(L); state.yaw = -Math.PI / 2; state.pitch = -0.06;
    L.objective('进维修口<br><small>麦克和乔伊斯按约定留在外面 · 这条廊通到序章那块洗衣标牌的背面</small>');
    L.hint('W/A/S/D 走 · Shift 跑 · E 互动 · 左键按住 念力'); setTimeout(() => { if (L.phase === 'm23-B') L.hint(''); }, 5000);
    mark(V(P.sign[0], 1.9, P.sign[1]));
    L.addInteract({ pos: V(P.sign[0], 2.2, P.sign[1]), r: 2.2, cone: 1.1, label: '看洗衣标牌的背面', on: () => !W.sign, use: () => { W.signGo = true; } });
    await L.until(() => W.signGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      eleven.face(P.sign[0], P.sign[1]);
      await L.shot({ pos: V(69.55, 1.95, 2.25), look: V(P.sign[0], 2.3, P.sign[1]), mm: 50, dur: 1.4, ap: 0.4 });
      // 她认得：序章里从另一面看过这块牌子（一闪的旧画面 = 声场收窄一下）
      au().ev.static_(0.5); K.extraStrain = 0.35; await L.wait(0.35); K.extraStrain = 0;
      await L.shot({ pos: () => eleven.head(V()).add(V(-0.35, 0.05, -0.6)), look: () => eleven.head(V()).add(V(0.6, 0.15, 0.4)), mm: 45, dur: 1.4, ap: 0.5 });
    });
    W.sign = true; handsFree(L);
    L.toast('洗衣标牌 LDRY-2 的背面 — 序章里她从另一面走过这条廊');
    L.objective('对照副本，找图上圈着的那根柱子<br><small>副本上 A · B · C 三根，红圈圈的是 B — 进收容区就在那根后面</small>');
    for (const k of ['A', 'B', 'C']) {
      const c = S.cols[k];
      L.addInteract({ pos: V(c.x, 1.7, c.z + 0.3), r: 1.9, cone: 1.2, label: `对照副本 · ${k} 柱`, on: () => !W.colB,
        use: () => { if (k !== 'B') { au().ev.tap(0.4); L.hintFlash(`这根漆的是 ${k} — 副本上红圈圈的是 B`, 2.2); } else { W.colB = true; au().ev.papers(); } } });
    }
    await L.until(() => W.colB);
    L.clearInteract();
    L.toast('▸ B 柱 · 副本和油漆字对上了');
  }
  // ---------------------------------------------------------------- 23C【混合】沿柱滑过：四名警卫、隔墙的钥匙声、洗衣车铁盖、轻栅
  async function beatHall(first) {
    L.phase = 'm23-C'; L.cp = 'hall';
    if (first) { au().fade('hvac', 0.22, 2); await boot(L, api, 1000); }
    else { au().fade('hvac', 0.22, 2); }
    L.toast('▸ 检查点 · 大厅前');
    L.canMove = false;
    await L.cine(async () => {
      // 大厅：四名警卫在不同纵深，警戒线随手电移动
      await L.shot({ pos: V(73.4, 2.6, -0.7), pos2: V(74.2, 2.4, -1.2), look: V(84, 1.0, -7), look2: V(87, 1.0, -6), mm: 24, mm2: 26, dur: 3.2, ap: 0.06 });
      // 夜班警卫在大厅另一头清点
      await L.shot({ pos: V(85.6, 1.5, -1.0), look: () => G[0].a.head(V()).add(V(0.2, -0.3, 0)), mm: 60, dur: 1.6, ap: 0.4 });
      // 隔墙传来的钥匙声
      keysNow(); G[0].a.faceYaw(Math.PI / 2 - 0.4);
      await L.shot({ pos: () => eleven.head(V()).add(V(0.35, 0.05, 0.65)), look: () => eleven.head(V()).add(V(-0.3, -0.1, -2)), mm: 35, dur: 1.4, ap: 0.3 });
    });
    handsFree(L); state.yaw = 0; state.pitch = -0.12; TK.allowed = true; W.hallOn = true;
    L.objective('穿过收容大厅，到东头的内门<br><small>借立柱和隔板后的暗处走 · 隔墙钥匙声一响，警卫都会扭头去听 · 念力：洗衣车铁盖 / 轻栅</small>');
    L.hintFlash('被手电照到会被发现 — 被照一下还能退回暗处，一直被照就失败', 4);
    mark(V(91.6, 1.2, -8.0));
    await L.until(() => eleven.pos.x > 91.75 && eleven.pos.z > -8.8 && eleven.pos.z < -7.2);
    mark(null); W.hallOn = false; TK.allowed = false; K.meter(null); L.objective('');
    L.cp = 'door';
  }
  // ---------------------------------------------------------------- 23D【演出 6 秒】走廊长焦；门缝内外的一对眼睛
  async function beatDoor(first) {
    L.phase = 'm23-D'; L.cp = 'door';
    if (first) { au().fade('hvac', 0.22, 2); await boot(L, api, 1000); }
    hopper.show(true); hopper.place(99.5, -5.6, Math.PI); hopper.hold('slump', { instant: true, loop: true });
    for (const g of G) { if (g.i === 3) { g.a.show(false); g.t.on = false; } }
    handsFree(L);
    L.objective('找到 B 隔间<br><small>先核对门卡槽上的字</small>');
    mark(V(100.0, 1.4, -7.3));
    L.addInteract({ pos: V(100.0, 1.15, -7.3), r: 1.5, cone: 1.2, label: '核对门卡槽', on: () => !W.slot, use: () => { W.slot = true; } });
    await L.until(() => W.slot);
    L.clearInteract(); L.canMove = false;
    await L.cine(async () => {
      eleven.walkTo(99.9, -7.65, 0.8); await L.wait(0.6); eleven.faceYaw(0);
      // 走廊长焦压缩空间
      await L.shot({ pos: V(93.2, 1.35, -8.05), look: () => eleven.head(V()).add(V(0, -0.2, 0)), mm: 85, dur: 1.6, ap: 0.2 });
      await L.shot({ pos: V(100.35, 1.25, -7.85), look: V(100.0, 1.15, -7.25), mm: 70, dur: 1.4, ap: 0.6, focus: 0.55 });
    });
    L.toast('门卡槽 · B 隔间 — 和副本上的红圈一样');
    handsFree(L);
    L.objective('对着锁孔轻声叫霍普');
    L.addInteract({ pos: V(100.0, 1.15, -7.3), r: 1.4, cone: 1.2, label: '对着锁孔叫他', on: () => !W.call, use: () => { W.call = true; } });
    await L.until(() => W.call);
    L.clearInteract(); mark(null); L.canMove = false; L.objective('');
    await L.cine(async () => {
      eleven.faceYaw(0);
      await L.shot({ pos: () => eleven.head(V()).add(V(0.45, -0.05, -0.55)), look: V(100.0, 1.2, -7.25), mm: 55, dur: 0.1, ap: 0.6 });
      L.showSub('十一', '霍普。'); await L.wait(1.2); L.hideSub();
      // 门后霍普停住起身的动作（门窗里面：他的眼睛）
      hopper.release(); hopper.play('stand_up');
      await L.shot({ pos: V(99.5, 1.62, -6.2), look: V(99.5, 1.6, -7.3), mm: 50, dur: 1.4, ap: 0.3, subject: S.cellDoor });
      await L.wait(0.4); hopper.faceYaw(Math.PI);
      await L.shot({ pos: V(99.25, 1.6, -7.75), look: V(99.5, 1.62, -7.0), mm: 65, dur: 0.1, ap: 0.5, subject: S.cellDoor });
      await L.say('霍普', '谁告诉你这个地方的？');
      await L.shot({ pos: V(99.5, 1.62, -6.35), look: () => eleven.head(V()), mm: 55, dur: 0.1, ap: 0.4, subject: S.cellDoor });
      await L.say('十一', '你自己。');
      // 她移到合页一侧，让走廊尽头的灯留在画里
      eleven.walkTo(98.6, -7.75, 0.8);
      await L.shot({ pos: V(95.4, 1.5, -8.25), look: V(99.4, 1.3, -7.6), mm: 35, dur: 2.2, ap: 0.12 });
      eleven.faceYaw(Math.PI / 2);
    });
    handsFree(L); state.yaw = -Math.PI / 2;
    await L.wait(0.8);
  }
  // ---------------------------------------------------------------- 念力：铁盖、轻栅
  function shutLid() {
    W.lidShut = true; const a0 = S.cartLid.rotation.x;
    L.tween(0.22, k => { S.cartLid.rotation.x = lerp(a0, 0, k * k); }).then(() => { au().ev.clang(0.7); L.shake = Math.max(L.shake, 0.03); noise(V(P.cart[0], 0, P.cart[1]), 11, 6.5); }).catch(() => {});
  }
  function pushGate() {
    W.gatePushed = true; W.gateMoving = true; au().ev.cartRoll && au().ev.cartRoll(0.6);
    const z0 = W.gateZ;
    L.tween(0.9, k => { W.gateZ = lerp(z0, -8.0, ease(k)); }).then(() => { W.gateMoving = false; au().ev.clang(0.45); K.tremble = 0.02;
      // 守门的警卫：以为响声从侧道那头来，沿着栅栏往南找（错向）
      const g = G[3]; g.mode = 'search'; g.tgt = V(90.4, 0, -10.9); g.timer = 7.5; g.look = V(87.5, 0, -12.6);
      L.hintFlash('他往侧道那头找去了 — 从轻栅北头绕过去，进内门', 3);
    }).catch(() => {});
  }
  // 动静：range 内的警卫去看 dur 秒
  function noise(p, range, dur) {
    for (const g of G) { if (!g.a.vis || g.mode === 'hidden' || K.lifted.has(g.a) || K.downed(g.a)) continue; if (near(g.a, p.x, p.z) > range) continue; g.mode = 'check'; g.tgt = V(p.x + 0.9, 0, p.z - 0.9); g.timer = dur; g.look = p.clone(); }
    if (!W.said.noise) { W.said.noise = true; L.hintFlash('响声把警卫引过去了 — 趁现在走', 2.6); }
  }
  function alertAll(p, src) {
    au().ev.thud(); for (const g of G) { if (g === src || !g.a.vis || g.mode === 'hidden') continue; if (near(g.a, p.x, p.z) < 12) { g.mode = 'search'; g.tgt = p.clone(); g.tgt.z = Math.max(g.tgt.z, -11.3); g.timer = 5; g.look = p.clone(); } }
  }
  function keysNow() { W.keysOn = 4.2; au().ev.keys(0.5); setTimeout(() => L.active && au().ev.keys(0.35), 700); setTimeout(() => L.active && au().ev.keys(0.4), 1600); W.keysT = 12 + Math.random() * 3; }
  // ---------------------------------------------------------------- 每帧
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    S.lightGate.position.z = W.gateZ;
    updateGuards(dt);
    if (W.jR > 0.01) reach(joyce, JR, W.jPt, W.jR, 'r');
    if (W.mR > 0.01) reach(mike, MR, W.mPt, W.mR, 'r');
    if (W.eR > 0.01) reach(eleven, ER, W.ePt, W.eR, 'r');
    K.postAnim();
  }
  function updateGuards(dt) {
    W.keysOn = Math.max(0, W.keysOn - dt);
    if (W.hallOn && !K.failOn) { W.keysT -= dt; if (W.keysT <= 0) { keysNow(); if (!W.said.keys) { W.said.keys = true; L.hintFlash('隔墙的钥匙声 — 警卫都扭头去听了', 2.4); } } }
    // 第四个人：十一往内门靠，他从内门出来堵住
    if (W.hallOn && !W.blockerOut && eleven.pos.x > 85.6) {
      W.blockerOut = true; const g = G[3]; g.a.show(true); g.t.on = true; g.mode = 'block'; g.tgt = V(91.15, 0, -8.0); au().ev.doorOpen();
      L.hintFlash('有人从内门出来堵住了 — 侧跨一步躲开他的手电，用念力把轻栅推到你们中间', 4);
    }
    let maxSeen = 0;
    const me = eleven.pos;
    for (const g of G) {
      const a = g.a;
      if (!a.vis || g.mode === 'hidden') { g.t.update(); continue; }
      const held = K.lifted.has(a) || K.downed(a);
      if (!held && W.hallOn) {
        if (g.mode === 'count') {
          g.timer += dt; const ph = g.timer % 10;
          if (ph < 6.5) a.faceYaw(Math.PI / 2); else a.faceYaw(-Math.PI / 2 + Math.sin(g.timer * 1.2) * 0.45);
        } else if (g.mode === 'patrol') {
          if (g.wait > 0) { g.wait -= dt; a.faceYaw(a.root.rotation.y + Math.sin(L.t * 0.9) * 0.01); }
          else if (!a.want) { const t = g.base.pts[g.dir > 0 ? 1 : 0]; if (near(a, t[0], t[1]) < 0.15) { g.wait = g.base.waitT; g.dir *= -1; } else goto(L, a, t[0], t[1], g.base.speed); }
        } else if (g.mode === 'check' || g.mode === 'search') {
          g.timer -= dt;
          if (g.mode === 'search' && g.seen > 0.3 && W.hallOn) { g.tgt.set(me.x, 0, Math.max(me.z, -11.3)); }
          const chaseD = Math.hypot(me.x - a.pos.x, me.z - a.pos.z);
          // 照 re3 CopPed：看得见人 → 按距离跑 / 快走过去抓；看不见 → 走到最后看见的地方搜
          const sp = g.mode === 'search' && g.seen > 0.3 ? pedChaseSpeed(chaseD, 3.4, 1.35) : (g.mode === 'search' ? 1.0 : 0.9);
          if (g.tgt && near(a, g.tgt.x, g.tgt.z) > 0.25) { if (!a.want || Math.abs(a.want.speed - sp) > 0.2 || Math.hypot(a.want.x - g.tgt.x, a.want.z - g.tgt.z) > 0.6) goto(L, a, g.tgt.x, g.tgt.z, sp); }
          if (g.mode === 'search' && g.seen > 0.6 && chaseD < COPPED.arrest && W.hallOn && !K.failOn) { K.fail('被警卫抓住了 — 被照到就先退回侧道，别让他追到跟前', 'hall'); return; }
          else if (g.look) { a.want = null; a.face(g.look.x, g.look.z); }
          if (g.timer <= 0) { g.mode = g.i === 3 ? 'block' : g.base.mode; g.tgt = g.i === 3 ? V(91.15, 0, -8.0) : null; g.look = null; a.want = null; if (g.base.mode === 'count') { a.place(a.pos.x, a.pos.z); goto(L, a, g.base.x, g.base.z, 0.9); g.mode = 'return'; } }
        } else if (g.mode === 'return') {
          if (!a.want) { if (near(a, g.base.x, g.base.z) < 0.2) { g.mode = 'count'; a.hold('search', { instant: false, loop: true }); } else goto(L, a, g.base.x, g.base.z, 0.9); }
        } else if (g.mode === 'block') {
          if (g.tgt && near(a, g.tgt.x, g.tgt.z) > 0.2) { if (!a.want) goto(L, a, g.tgt.x, g.tgt.z, 1.0); }
          else { a.want = null; a.faceYaw(-Math.PI / 2 + Math.sin(L.t * 0.7) * 0.35); }
        }
      }
      // 钥匙声响时，没在找人的警卫扭头去听（朝东墙）
      let yawOff = 0;
      const listening = W.keysOn > 0 && (g.mode === 'count' || g.mode === 'patrol');
      if (listening && !held) { const want = Math.atan2(92 - a.pos.x, -1.0 - a.pos.z); yawOff = angWrap(want - a.root.rotation.y) * Math.min(1, (4.2 - W.keysOn) * 2); }
      g.t.update(yawOff);
      // 看见十一
      if (!L.canMove || L.inCine || K.failOn || !W.hallOn || held) { g.seen = Math.max(0, g.seen - dt); continue; }
      const yaw = a.root.rotation.y + yawOff;
      let s = sees(S, a.pos, yaw, me, 7.5, Math.cos(0.5));
      if (s > 0 && W.gatePushed) { const gx = P.gate[0]; if ((a.pos.x - gx) * (me.x - gx) < 0 && me.z > W.gateZ - 1.0 && me.z < W.gateZ + 1.0) s *= 0.35; }
      if (listening) s *= 0.25;
      if (S.indoor && me.z < -11.8) s *= 0.4;            // 隔板后面的侧道很暗
      g.seen = s > 0 ? g.seen + dt * (0.6 + s * 1.6) : Math.max(0, g.seen - dt * 0.55);
      if (g.seen > 0.45 && g.mode !== 'search' && g.mode !== 'block') { g.mode = 'search'; g.tgt = me.clone(); g.tgt.z = Math.max(g.tgt.z, -11.3); g.timer = 5; g.look = me.clone(); au().ev.sting(); if (!W.searchSaid) { W.searchSaid = true; L.hintFlash('他发现了动静，过来找了 — 退回侧道，别让他一直照着你', 3); } }
      maxSeen = Math.max(maxSeen, g.seen);
      if (g.seen >= 1) { K.fail('被警卫的手电一直照着 — 先退回隔板后的侧道，等钥匙声响起再走', 'hall'); return; }
    }
    W.seenMax = maxSeen;
    if (W.hallOn && !K.failOn) { if (maxSeen > 0.08) K.meter(maxSeen > 0.45 ? '他在找你' : '被照到', maxSeen, maxSeen > 0.45); else K.meter(null); }
  }

  L.start(api.from || 'basement');
  return L;
}

// =====================================================================
//  m24 · 开门（十一）01:00
//   24A 隔门看滑闩、念力推开（可玩）→ 24B 门旋开、鼻血、霍普接住门（混合）→ 24C 维修道：观察口 / 维修梯绕路（可玩）→ 24D 泄压口外会合（演出）
// =====================================================================
function levelM24(api) {
  const P = SP.m24;
  const CPS = ['door', 'escape', 'outside'];
  let L, K;
  const W = { said: {}, peek: false, bolt: 0, boltHold: 0, stuck: 0, boltDone: false, doorA: 0, doorHold: false, hopGrab: false, released: false, handsOpen: 0,
    seen: 0, opLook: 0, opT: 3, cover: 0, catwalk: false, climbK: 0, onLadder: false, exitGo: false, hopStep: 0, bellR: 0, hoodR: 0 };
  const cfg = baseCfg('m24', CPS, {
    expoIn: 1.7, camIn: 1.9, walkSpeed: 1.3, runSpeed: 3.2,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { peek: W.peek, bolt: +W.bolt.toFixed(2), stuck: +W.stuck.toFixed(2), boltDone: W.boltDone, doorA: +W.doorA.toFixed(2), hopGrab: W.hopGrab, released: W.released, seen: +W.seen.toFixed(2), opLook: W.opLook > 0, hopStep: W.hopStep, catwalk: W.catwalk, climbK: +W.climbK.toFixed(2) },
      eleven: eleven.pos.toArray().map(v => +v.toFixed(2)), hopper: hopper.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, { strainRate: 1 / 2.4, chargeT: 0.9 });
  cfg.run = chain(L, K, api, CPS, [beatDoor, beatEscape, beatOutside], 'm25', 'm24');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au, TK = K.tk;
  const eleven = L.actor('eleven', { player: true, name: '十一' });
  const coat = makeCoat(eleven); coat.wear();
  const hopper = L.actor('eric', { name: '霍普' });
  const mike = L.actor('mike', { name: '麦克' });
  const joyce = L.actor('carla', { name: '乔伊斯' });
  const op = L.actor('claudia', { name: '值班员' });
  tint(joyce, 0.95, 0xd8c8b8); tint(op, 1.0, 0xe8ece8);
  L.setPlayer(eleven); L.speakers = { '十一': eleven, '霍普': hopper, '麦克': mike, '乔伊斯': joyce };
  const HR = armRig(hopper, 'r'), HL = armRig(hopper, 'l'), MR = armRig(mike, 'r'), ML = armRig(mike, 'l');
  const blood = noseBlood(eleven);
  const mark = makeMarker(L);
  // 维修梯 / 检修走道：走道上 groundY = 2.2
  S.groundY = (x, z) => (W.catwalk && x > 102.9 && x < 116.7 && z < -9.1 ? 2.2 * W.climbK : 0);
  L.warmViews = views([[99.3, 1.5, -8.4, 99.5, 1.62, -7.2], [99.55, 1.3, -7.6, 100.0, 1.12, -7.12], [97.6, 1.4, -8.4, 99.5, 1.2, -6.0], [101.8, 1.5, -8.2, 104.5, 1.2, -9.8],
    [104.0, 1.4, -9.5, 109, 1.2, -10.4], [107.5, 1.6, -12.0, 106, 1.2, -9.8], [116.6, 1.5, -9.6, 118.4, 1.2, -9.8], [124.2, 0.45, -9.2, 118.6, 1.2, -9.7], [120.4, 1.5, -11.2, 119.6, 1.3, -9.6]]);
  // 念力目标：滑闩（锁定 → 蓄力 → 抖半格时保持 → 滑到底再松手）、门扇（撑住回弹，等霍普接住）
  K.tkTarget({ range: 3.2, cone: 0.25, on: () => L.phase === 'm24-A' && W.peek && !W.boltDone, point: o => S.bolt.getWorldPosition(o), strainAlways: true, strainK: 0.8,
    onStart: () => { au().ev.scrape(0.25); },
    onHold: (dt, c) => {
      // 前半格：蓄力越足推得越快；到半格卡住抖一下（要一直撑着），过了半格滑到底
      if (W.bolt < 0.5) W.bolt = Math.min(0.5, W.bolt + dt * c * 0.42);
      else if (W.stuck < 1) { W.stuck = Math.min(1, W.stuck + dt / 1.4); if (Math.random() < dt * 8) au().ev.scrape(0.15); }
      else W.bolt = Math.min(1, W.bolt + dt * 0.7);
      if (W.bolt >= 1 && !W.said.full) { W.said.full = true; au().ev.lockClick(); L.hintFlash('锁舌滑到底了 — 松手', 2); }
    },
    onRelease: (c, forced) => {
      if (W.bolt >= 1) { W.boltDone = true; return; }
      if (W.bolt > 0.02) { au().ev.slip(); L.hintFlash(forced ? '撑不住了，锁舌弹回原位 — 歇一下再试' : '松手早了 — 锁舌弹回原位了', 2.4); }
      W.said.full = false; L.tween(0.25, k => { W.bolt *= 1 - k; }).catch(() => {}); W.stuck = 0;
    } });
  K.tkTarget({ range: 4, cone: 0.3, on: () => L.phase === 'm24-B' && W.boltDone && !W.released, point: o => S.cellDoor.localToWorld(o.set(0.75, 1.1, 0)), strainAlways: true, strainK: 0.55,
    onHold: (dt, c) => { W.doorHold = true; W.doorA = Math.min(1.35, W.doorA + dt * (0.6 + c)); },
    onRelease: (c, forced) => { W.doorHold = false; if (W.hopGrab) { W.released = true; return; } au().ev.slip(); L.hintFlash(forced ? '撑不住了 — 门弹回去了，再撑开' : '霍普还没接住 — 门弹回去了，再撑开它', 2.2); } });
  // 念力能用在任何人身上
  K.person(hopper, { name: '霍普', key: true, why: '念力用在了霍普身上 — 他是你来救的人', on: () => hopper.vis && (L.phase !== 'm24-A' || W.doorA > 0.4) });
  K.person(mike, { name: '麦克', key: true, why: '念力用在了麦克身上 — 他在出口外面接应你', on: () => mike.vis });
  K.person(joyce, { name: '乔伊斯', key: true, why: '念力用在了乔伊斯身上 — 她在外面接应', on: () => joyce.vis });
  K.person(op, { name: '值班员', downFor: 6, on: () => op.vis && L.phase === 'm24-C', onLift: () => { W.seen = 1; } });
  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);

  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null); K.tremble = 0; K.extraStrain = 0;
    for (const a of [eleven, hopper, mike, joyce, op]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.said = {}; W.peek = false; W.peekGo = false; W.bolt = 0; W.stuck = 0; W.seen = 0; W.opLook = 0; W.opT = 3; W.hopStep = 0; W.catwalk = false; W.climbK = 0; W.onLadder = false; W.exitGo = false; W.handsOpen = 0; W.bellR = 0; W.hoodR = 0; W.doorHold = false; W.alarm = at > 0;
    S.exitDoor.rotation.y = 0; S.cellAlarm.I = 0;
    op.place(107.5, -12.75, Math.PI); op.hold('search', { instant: true, loop: true });
    mike.place(119.1, -9.35, -Math.PI / 2); joyce.place(121.8, -9.2, -Math.PI / 2); mike.show(at === 2); joyce.show(at === 2);
    TK.allowed = at < 2;
    if (at === 0) {
      W.boltDone = false; W.doorA = 0; W.hopGrab = false; W.released = false; blood.material.opacity = 0;
      eleven.place(99.5, -7.9, 0); hopper.place(99.45, -6.25, Math.PI);
      state.yaw = Math.PI; state.pitch = -0.04;
    } else if (at === 1) {
      W.boltDone = true; W.doorA = 1.35; W.hopGrab = true; W.released = true; blood.material.opacity = 0.95; K.extraStrain = 0.25;
      eleven.place(101.6, -8.3, Math.PI); hopper.place(101.85, -9.45, -Math.PI / 2 + 0.6);
      state.yaw = 0.3; state.pitch = -0.08;
    } else {
      W.boltDone = true; W.doorA = 1.35; W.hopGrab = true; W.released = true; blood.material.opacity = 0.95;
      eleven.place(117.2, -9.8, Math.PI / 2); hopper.place(116.6, -9.75, Math.PI / 2);
      state.yaw = -Math.PI / 2; state.pitch = -0.05;
    }
    S.cellDoor.rotation.y = W.doorA;
    S.bolt.position.x = S.boltX0 - (W.boltDone ? 0.3 : 0);
    L.dynSolids = () => { const out = []; if (W.doorA < 0.25) out.push([98.9, -7.3, 100.1, -7.1]); if (Math.abs(S.exitDoor.rotation.y) < 0.3) out.push([117.95, -10.25, 118.05, -9.35]); return out; };
  }
  // ---------------------------------------------------------------- 24A【可玩】双人隔门的三分构图；滑闩近景；念力推开
  async function beatDoor(first) {
    L.phase = 'm24-A'; L.cp = 'door';
    if (first) { au().fade('hvac', 0.22, 2); await boot(L, api, 1200); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '开门', '霍金斯实验室 · 主楼 B 隔间 · 11 月 9 日 01:00');
      // 隔门两人：十一在门外右三分，门窗里的霍普在左三分
      await L.shot({ pos: V(98.35, 1.45, -8.55), look: V(99.6, 1.45, -7.2), mm: 32, dur: 2.4, ap: 0.18 });
      L.cardOff();
      // 霍普把双手放远，后退到墙线边
      hopper.walkTo(99.45, -4.85, 0.7);
      await L.shot({ pos: V(99.5, 1.6, -7.55), look: V(99.5, 1.45, -5.0), mm: 45, dur: 2.0, ap: 0.3, subject: S.cellDoor });
      hopper.faceYaw(Math.PI); await L.tween(0.9, k => { W.handsOpen = k; });
      await L.say('霍普', '我离开门了。你说开始就开始。');
    });
    handsFree(L); state.yaw = Math.PI; state.pitch = -0.04; TK.allowed = true;
    L.objective('先从门窗里看清滑闩');
    mark(V(99.5, 1.75, -7.2));
    L.addInteract({ pos: V(99.5, 1.62, -7.25), r: 1.3, cone: 1.0, label: '从门窗看滑闩', on: () => !W.peek, use: () => { W.peekGo = true; } });
    await L.until(() => W.peekGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      // 瞄准时给出门闩近景：从里往外卡住的滑闩
      await L.shot({ pos: V(99.55, 1.62, -7.55), look: V(100.05, 1.12, -7.1), mm: 55, dur: 1.8, ap: 0.6, focus: 0.55, subject: S.cellDoor });
    });
    W.peek = true; handsFree(L); state.yaw = Math.PI - 0.25; state.pitch = -0.3;
    L.objective('用念力推开滑闩<br><small>准星对准门里的锁舌，按住左键蓄力 · 锁舌抖到半格时撑住别松 · 滑到底再松手</small>');
    await L.until(() => W.boltDone);
    K.meter(null); L.objective('');
  }
  // ---------------------------------------------------------------- 24B【混合】门旋开：报警灯、鼻血、声音收窄；霍普接住回弹的门
  async function beatDoorOpen() {
    L.phase = 'm24-B';
    L.canMove = false;
    await L.cine(async () => {
      au().ev.lockClick(); au().ev.creak(1.0);
      await L.shot({ pos: V(98.75, 1.15, -7.5), look: V(99.0, 1.05, -7.15), mm: 55, dur: 0.1, ap: 0.5, subject: S.cellDoor });
      await L.tween(0.55, k => { W.doorA = lerp(0, 0.95, ease(k)); });
      au().ev.clang(0.5); W.alarm = true;
      // 十一鼻下渗出血迹，面前音量收窄
      await L.shot({ pos: () => eleven.head(V()).add(V(-0.25, -0.02, 0.32)), look: () => eleven.head(V()).add(V(0, 0.02, 0)), mm: 70, dur: 0.1, ap: 0.8, focus: 0.35 });
      await L.tween(0.9, k => { blood.material.opacity = 0.95 * k; K.extraStrain = 0.55 * k; });
    });
    handsFree(L); state.yaw = Math.PI - 0.4; state.pitch = -0.05; TK.allowed = true;
    L.objective('门在往回弹 — 用念力撑住它，等霍普接住<br><small>按住左键对准门扇</small>');
    let said = false;
    await L.until(() => {
      if (W.hopGrab && !said) { said = true; L.say('霍普', '到这里就够。剩下我推。').catch(() => {}); L.objective('霍普接住门了 — 松手'); }
      return W.released;
    });
    K.meter(null); TK.allowed = false;
    await L.tween(0.8, k => { K.extraStrain = 0.55 * (1 - k) + 0.2 * k; });
    L.cp = 'escape';
    L.toast('▸ 检查点 · 撤离');
  }
  // ---------------------------------------------------------------- 24C【可玩】十一视线高度，窄道：霍普用身体掩住观察口；维修梯绕路
  async function beatEscape(first) {
    if (first) { au().fade('hvac', 0.22, 2); await boot(L, api, 1000); W.alarm = true; }
    else if (L.phase === 'm24-A') await beatDoorOpen();
    L.phase = 'm24-C'; L.cp = 'escape';
    W.hopStep = 1;
    handsFree(L); TK.allowed = true;
    L.objective('跟着霍普穿过维修道<br><small>南墙两个观察口后面有人 — 等霍普用身子挡住再过 · 或者爬维修梯从上面绕</small>');
    mark(V(118, 1.3, -9.8));
    L.addInteract({ pos: V(P.ladder[0], 1.2, P.ladder[1] - 0.15), r: 1.3, cone: 1.4, label: '爬上维修梯（绕路）', on: () => !W.catwalk && !W.onLadder && eleven.pos.x < 104, use: () => climb(true) });
    L.addInteract({ pos: V(116.4, 2.6, -9.4), r: 1.2, cone: 1.5, label: '从维修梯下去', on: () => W.catwalk && !W.onLadder && eleven.pos.x > 115.6, use: () => climb(false) });
    L.addInteract({ pos: V(117.95, 1.3, -9.8), r: 1.4, cone: 1.3, label: '推开维修门', on: () => !W.catwalk && !W.exitGo, use: () => { W.exitGo = true; } });
    await L.until(() => W.exitGo);
    L.clearInteract(); mark(null); K.meter(null); TK.allowed = false; L.canMove = false; L.objective('');
    L.cp = 'outside';
  }
  async function climb(up) {
    W.onLadder = true; L.canMove = false;
    const x = up ? P.ladder[0] : 116.4;
    await Promise.race([eleven.walkTo(x, -9.55, 0.8), L.wait(1.5)]); eleven.faceYaw(0);
    W.catwalk = true;
    au().ev.step(false, 0.3);
    await L.tween(1.6, k => { W.climbK = up ? k : 1 - k; if (Math.random() < 0.08) au().ev.step(false, 0.25); });
    if (!up) W.catwalk = false;
    W.onLadder = false; handsFree(L);
    if (up) L.hintFlash('检修走道 — 观察口看不到这么高', 2.4);
  }
  // ---------------------------------------------------------------- 24D【演出 9 秒】从泄压口低位看室外；麦克压着维修铃；兜帽；乔伊斯
  async function beatOutside(first) {
    L.phase = 'm24-D'; L.cp = 'outside';
    if (first) { au().fade('hvac', 0.22, 2); await boot(L, api, 1000); }
    mike.show(true); joyce.show(true);
    mike.place(119.1, -9.35, -Math.PI / 2); joyce.place(121.8, -9.2, -Math.PI / 2);
    L.canMove = false;
    await L.cine(async () => {
      // 麦克在外面压下铃舌，门打开时铃不响
      W.bellR = 1;
      await L.shot({ pos: V(118.6, 1.9, -10.6), look: V(117.9, 2.2, -9.6), mm: 50, dur: 1.0, ap: 0.5 });
      au().ev.doorOpen(); await L.tween(0.8, k => { S.exitDoor.rotation.y = lerp(0, -1.3, ease(k)); });
      // 泄压口低位看室外：两人钻出去
      eleven.walkTo(119.4, -9.9, 0.9); hopper.walkTo(119.3, -10.6, 0.9);
      await L.shot({ pos: V(124.3, 0.42, -9.3), look: V(118.8, 1.1, -9.8), mm: 28, dur: 2.4, ap: 0.08 });
      W.bellR = 0; mike.walkTo(119.95, -9.55, 0.9); await L.wait(0.6);
      // 麦克把外衣兜帽拉到十一头上
      mike.face(eleven.pos.x, eleven.pos.z); eleven.face(mike.pos.x, mike.pos.z);
      await L.shot({ pos: () => eleven.head(V()).add(V(0.9, 0.1, 0.9)), look: () => eleven.head(V()).lerp(mike.head(V()), 0.4), mm: 40, dur: 0.1, ap: 0.4 });
      await L.tween(0.9, k => { W.hoodR = Math.sin(k * Math.PI); });
      // 霍普等她站稳才松开手，向乔伊斯确认
      joyce.walkTo(120.9, -9.6, 1.0);
      await L.shot({ pos: V(119.0, 1.5, -11.3), look: () => joyce.head(V()).add(V(0, -0.1, 0)), mm: 40, dur: 1.4, ap: 0.3 });
      joyce.face(hopper.pos.x, hopper.pos.z); hopper.face(joyce.pos.x, joyce.pos.z);
      await L.say('乔伊斯', '人和袋子都到了。县里已经收了复印件。');
      await L.shot({ pos: () => hopper.head(V()).add(V(0.9, -0.05, -0.8)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '好，那我们也到齐了。');
      await L.shot({ pos: V(124.3, 0.6, -9.6), pos2: V(124.6, 0.8, -9.6), look: V(120.0, 1.0, -9.8), mm: 28, dur: 2.0, ap: 0.08 });
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  // ---------------------------------------------------------------- 每帧
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    // 滑闩、门扇（没人撑就往回弹）
    S.bolt.position.x = S.boltX0 - W.bolt * 0.3 + (W.bolt >= 0.5 && W.stuck < 1 && TK.holding ? (Math.random() - 0.5) * 0.008 : 0);
    if (L.phase === 'm24-B' && !W.released) {
      if (!W.doorHold && !W.hopGrab) W.doorA = Math.max(0.15, W.doorA - dt * 0.9);
      // 霍普：门开到能伸手，他抢先扶住回弹的门（背靠门扇把出口让给十一）
      if (W.doorA > 0.8 && !W.hopGrab && !hopper.want && near(hopper, 99.95, -7.5) > 0.2) goto(L, hopper, 99.95, -7.5, 1.6);
      if (!W.hopGrab && near(hopper, 99.95, -7.5) < 0.25 && W.doorA > 0.8) { W.hopGrab = true; hopper.want = null; hopper.faceYaw(-1.84); au().ev.thud(); }
      if (W.hopGrab) W.doorA = Math.max(W.doorA, 1.0);
    }
    if (W.released && W.doorA < 1.35) W.doorA = Math.min(1.35, W.doorA + dt * 0.8);
    S.cellDoor.rotation.y = W.doorA;
    // 报警灯
    if (W.alarm) S.cellAlarm.I = Math.max(0, Math.sin(L.t * 9)) * 2.6;
    // 手：张开手 / 扶门 / 麦克压铃舌 / 兜帽
    if (W.handsOpen > 0.01 && L.phase === 'm24-A') { const yaw = hopper.root.rotation.y, rt = V(-Math.cos(yaw), 0, Math.sin(yaw)), fw = V(Math.sin(yaw), 0, Math.cos(yaw)), c = hopper.pos.clone().add(V(0, 1.2, 0)); reach(hopper, HR, c.clone().addScaledVector(rt, 0.55).addScaledVector(fw, 0.2), W.handsOpen, 'r'); reach(hopper, HL, c.clone().addScaledVector(rt, -0.55).addScaledVector(fw, 0.2), W.handsOpen, 'l'); }
    if (W.hopGrab && L.phase === 'm24-B') { const e = S.cellDoor.localToWorld(V(1.1, 1.2, 0.05)); reach(hopper, HR, e, 1, 'r'); reach(hopper, HL, e.clone().add(V(0, -0.25, 0)), 0.8, 'l'); }
    if (W.bellR > 0.01) reach(mike, MR, S.bell.position.clone().add(V(0.12, -0.05, 0)), W.bellR, 'r');
    if (W.hoodR > 0.01) { const h = eleven.head(V()).add(V(0, 0.12, 0)); reach(mike, MR, h.clone().add(V(0.08, 0, 0.1)), W.hoodR, 'r'); reach(mike, ML, h.clone().add(V(-0.08, 0, 0.1)), W.hoodR, 'l'); }
    // 检修走道：贴着北墙走
    if (W.catwalk && W.climbK > 0.9 && !W.onLadder) { eleven.pos.z = clamp(eleven.pos.z, -9.66, -9.3); eleven.pos.x = clamp(eleven.pos.x, 103.0, 116.5); }
    if (L.phase === 'm24-C') updateEscape(dt);
    K.postAnim();
  }
  function updateEscape(dt) {
    // 控制间的值班员：一会儿低头看台面，一会儿抬头往观察口外看
    W.opT -= dt;
    if (W.opT <= 0) { if (W.opLook > 0) { W.opLook = 0; W.opT = 4 + Math.random() * 2.5; op.faceYaw(Math.PI); op.hold('search', { loop: true }); } else { W.opLook = 1; W.opT = 3.2 + Math.random(); op.release(); op.faceYaw(0); au().ev.step(false, 0.15); } }
    // 霍普：走到第一个观察口前，用身子挡住、打手势；十一过去了再去挡第二个；最后去出口
    const wins = P.win, hs = W.hopStep, ex = eleven.pos.x;
    if (!K.lifted.has(hopper) && !K.downed(hopper)) {
      if (hs === 1 && hopper.pos.x < 102.3) { if (!hopper.want) goto(L, hopper, 101.8, -9.8, 1.1); }
      else if (hs === 1) { if (!hopper.want && near(hopper, wins[0][0], -10.05) > 0.15) goto(L, hopper, wins[0][0], -10.05, 1.1); else if (!hopper.want) { hopper.face(eleven.pos.x, eleven.pos.z); hopper.play('wave'); setTimeout(() => { if (L.active) hopper.faceYaw(Math.PI); }, 1500); W.hopStep = 2; L.hintFlash('霍普挡住了第一个观察口 — 过去', 2.4); } }
      else if (hs === 2) { if (ex > wins[0][0] + 0.9) { W.hopStep = 3; } }
      else if (hs === 3) { if (!hopper.want && near(hopper, wins[1][0], -10.05) > 0.15) goto(L, hopper, wins[1][0], -10.05, 1.1); else if (!hopper.want) { hopper.face(eleven.pos.x, eleven.pos.z); hopper.play('wave'); setTimeout(() => { if (L.active) hopper.faceYaw(Math.PI); }, 1500); W.hopStep = 4; L.hintFlash('第二个也挡住了 — 走', 2); } }
      else if (hs === 4) { if (ex > wins[1][0] + 0.9) W.hopStep = 5; }
      else if (hs === 5) { if (!hopper.want && near(hopper, 116.9, -9.6) > 0.2) goto(L, hopper, 116.9, -9.6, 1.1); }
    }
    // 观察口：值班员抬头时，十一站在没挡住的口子前就会被看见
    if (!L.canMove || L.inCine || K.failOn) return;
    let s = 0;
    if (W.opLook > 0 && !K.lifted.has(op) && !K.downed(op) && !(W.catwalk && W.climbK > 0.5)) {
      wins.forEach(([wx], i) => {
        if (Math.abs(eleven.pos.x - wx) > 0.6 || eleven.pos.z > -9.25) return;
        const covered = Math.abs(hopper.pos.x - wx) < 0.4 && hopper.pos.z < -9.85 && !hopper.want && W.hopStep >= (i === 0 ? 2 : 4);
        if (!covered) s = 1;
      });
    }
    W.seen = s ? W.seen + dt * 1.5 : Math.max(0, W.seen - dt * 0.7);
    if (W.seen > 0.06) K.meter('观察口', W.seen, true); else K.meter(null);
    if (W.seen > 0.2 && !W.said.win) { W.said.win = true; L.hintFlash('控制间的人抬头了 — 退开观察口', 2.2); }
    if (W.seen >= 1) K.fail('被控制间里的人从观察口看见了 — 等霍普用身子挡住观察口再过', 'escape');
  }

  L.start(api.from || 'door');
  return L;
}
// =====================================================================
//  m25 · 他们知道她（霍普）01:20 警局侧室
//   25A 三件证据（可玩）→ 25B 私人页交给十一、目录只记一笔、复印件交县方（混合）→ 25C 调查图标体育馆和地窖支路（可玩）→ 25D 三路离场（演出）
// =====================================================================
function levelM25(api) {
  const P = SP.m25;
  const CPS = ['table', 'map', 'leave'];
  let L, K;
  const W = { said: {}, bagGo: false, spread: false, looked: {}, pushed: false, logGo: false, logged: false, copies: false, filed: false, mapGo: false, marked: [], recs: false,
    hR: 0, hPt: V(), eR: 0, ePt: V(), jR: 0, jPt: V(), dR: 0, dPt: V() };
  const cfg = baseCfg('m25', CPS, {
    expoIn: 1.15, camIn: 2.0, walkSpeed: 1.45,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { spread: W.spread, looked: Object.keys(W.looked), pushed: W.pushed, logged: W.logged, copies: W.copies, filed: W.filed, marked: W.marked.slice(), recs: W.recs },
      hopper: hopper.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const hopper = L.actor('eric', { player: true, name: '霍普' });
  const eleven = L.actor('eleven', { name: '十一' }); makeCoat(eleven).wear();
  const mike = L.actor('mike', { armDamp: 0.45, name: '麦克' });
  const joyce = L.actor('carla', { name: '乔伊斯' });
  const deputy = L.actor('claudia', { name: '副警长' });
  tint(joyce, 0.95, 0xd8c8b8); tint(deputy, 0.9, 0xc8b898);
  L.setPlayer(hopper); L.speakers = { '霍普': hopper, '十一': eleven, '麦克': mike, '乔伊斯': joyce, '副警长': deputy };
  const HR = armRig(hopper, 'r'), ER = armRig(eleven, 'r'), JR = armRig(joyce, 'r'), DR = armRig(deputy, 'r');
  const mark = makeMarker(L);
  const EV = { photo: S.ev_photo, drawing: S.ev_drawing, folder: S.ev_folder };
  const HOME = {}; for (const k in EV) HOME[k] = EV[k].position.clone();
  const PRIV0 = S.privPage.position.clone();
  const BAGP = S.evBag.position.clone();
  L.warmViews = views([[1.0, 1.9, 0.6, 3.2, 0.8, 2.2], [3.2, 1.95, 2.25, 3.2, 0.79, 2.1], [1.6, 1.25, 0.7, 2.9, 0.85, 1.85], [5.2, 1.6, 0.6, 2.8, 1.0, 2.2],
    [6.2, 1.6, 2.5, 7.6, 0.9, 3.8], [7.6, 2.1, 3.0, 7.6, 0.9, 3.8], [9.6, 1.7, 1.2, 6.6, 1.2, 8.0], [5.6, 1.5, 1.0, 5.9, 0.8, 1.55]]);
  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);

  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null);
    for (const a of [hopper, eleven, mike, joyce, deputy]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.hR = W.eR = W.jR = W.dR = 0; W.said = {};
    for (const k in EV) { EV[k].position.copy(HOME[k]); EV[k].visible = at === 0 ? false : false; }
    S.privPage.position.copy(PRIV0); S.privPage.scale.set(1, 1, 1); S.privPage.visible = false;
    S.evBag.position.copy(BAGP); S.evBag.visible = true;
    S.copies.visible = at >= 1; S.joyceRecs.visible = at >= 2;
    for (const k in S.marks) { const on = at >= 2; S.marks[k].visible = on; S.marks[k].userData.ring.visible = on; }
    if (at === 0) {
      W.bagGo = false; W.spread = false; W.looked = {}; W.pushed = false; W.logGo = false; W.logged = false; W.copies = false; W.filed = false; W.mapGo = false; W.marked = []; W.recs = false;
      hopper.place(3.0, 3.15, Math.PI); eleven.place(P.seatE[0], P.seatE[1], 0); eleven.hold('sit', { instant: true, loop: true });
      mike.place(3.85, 1.0, -0.5); joyce.place(1.5, 1.95, Math.PI / 2); deputy.place(6.4, 2.7, -Math.PI / 2);
      state.yaw = 0; state.pitch = -0.32;
    } else if (at === 1) {
      W.spread = true; W.pushed = true; W.logged = true; W.copies = true; W.filed = true; W.mapGo = false; W.marked = []; W.recs = false;
      S.evBag.visible = false;
      hopper.place(6.6, 2.9, 0.4); eleven.place(6.3, 4.6, Math.PI / 2 + 0.3); mike.place(6.6, 5.15, Math.PI / 2 + 0.6); joyce.place(8.6, 5.1, -Math.PI / 2 - 0.4); deputy.place(1.0, 6.9, Math.PI);
      state.yaw = Math.PI + 0.9; state.pitch = -0.2;
    } else {
      W.spread = true; W.pushed = true; W.logged = true; W.copies = true; W.filed = true; W.marked = ['gym', 'cellar']; W.recs = true;
      S.evBag.visible = false;
      hopper.place(7.0, 3.0, 0.3); eleven.place(6.6, 4.5, Math.PI / 2 + 0.4); mike.place(6.6, 5.15, Math.PI / 2 + 0.6); joyce.place(8.3, 4.65, -Math.PI / 2 - 0.4); deputy.place(5.2, 2.6, Math.PI / 2);
      state.yaw = Math.PI; state.pitch = -0.2;
    }
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 25A【可玩】桌上顶拍观物镜：三件证据
  async function beatTable(first) {
    L.phase = 'm25-A'; L.cp = 'table';
    if (first) { await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '他们知道她', '霍金斯警局 · 侧室 · 11 月 9 日 01:20');
      await L.shot({ pos: V(0.85, 1.85, 0.55), pos2: V(1.05, 1.8, 0.7), look: V(3.2, 0.85, 2.2), mm: 26, mm2: 28, dur: 3.0, ap: 0.12 });
      L.cardOff();
    });
    handsFree(L); state.yaw = 0; state.pitch = -0.35;
    L.objective('把防水袋里的三件证据在桌上摆开');
    mark(V(BAGP.x, 0.95, BAGP.z));
    L.addInteract({ pos: V(BAGP.x, 0.9, BAGP.z), r: 1.6, cone: 1.3, label: '打开防水袋', on: () => !W.spread, use: () => { W.bagGo = true; } });
    await L.until(() => W.bagGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      hopper.face(3.2, 2.1);
      W.hPt.copy(BAGP).add(V(0, 0.05, 0)); await L.tween(0.5, k => { W.hR = k; });
      au().ev.papers();
      // 主门照片、支路图、移交夹页依次摊开
      for (const k of ['photo', 'drawing', 'folder']) {
        const m = EV[k]; m.visible = true; const to = HOME[k];
        await L.tween(0.45, e => { m.position.lerpVectors(BAGP, to, ease(e)); m.position.y = to.y + Math.sin(e * Math.PI) * 0.06; W.hPt.copy(m.position).add(V(0, 0.04, 0)); });
        au().ev.tap(0.15);
      }
      S.privPage.visible = true;
      await L.tween(0.4, k => { W.hR = 1 - k; });
      S.evBag.position.set(BAGP.x - 0.15, BAGP.y, BAGP.z + 0.1);
      // 顶拍观物镜
      await L.shot({ pos: V(3.22, 1.85, 2.2), look: V(3.22, 0.79, 2.06), mm: 32, dur: 1.4, ap: 0.25 });
    });
    W.spread = true;
    await examinePanel();
    await L.cine(async () => {
      // 视线离开文件，还原肩后
      await L.shot({ pos: () => hopper.head(V()).add(V(0.45, 0.12, 0.6)), look: V(3.3, 0.8, 2.05), mm: 40, dur: 0.1, ap: 0.4 });
      await L.say('霍普', '能证明她在找你。她现在在哪里，文件没说。');
    });
  }
  function examinePanel() {
    const img = m => { try { return m.material.map.image.toDataURL('image/png'); } catch (e) { return ''; } };
    const cards = [
      ['photo', '主门照片', img(EV.photo), '照片背面的批号是 <b style="display:inline">7-B3</b> — 和实验室的批次同号。'],
      ['drawing', '支路工程图', img(EV.drawing), '旧检修回路总图。<b style="display:inline">缺最近一版的关停页</b>。'],
      ['folder', '移交夹页', img(EV.folder), '封面写着「个体 011」。从 1976 年起，<b style="display:inline">同一位母亲</b>一次又一次来寻访；最后一页只登记了收件。'],
    ];
    const { box, close } = K.panel(`<h3>三件证据 · 霍普的桌面</h3><div class="row">${cards.map(([k, t, u]) => `<div class="card" data-k="${k}"><b>${t}</b>${u ? `<img src="${u}">` : ''}<button data-k="${k}">细看</button><div class="d"></div></div>`).join('')}</div><p class="msg">三件都细看一遍。</p>`);
    let res; const done = new Promise(r => { res = r; });
    const look = k => {
      if (W.looked[k]) return; W.looked[k] = true; au().ev.papers();
      const c = cards.find(x => x[0] === k), el = box.querySelector(`.card[data-k="${k}"]`);
      el.classList.add('done'); el.querySelector('button').remove(); el.querySelector('.d').innerHTML = c[3];
      if (Object.keys(W.looked).length === 3) { box.querySelector('.msg').textContent = '照片、图纸、夹页 — 三件都对上了。'; setTimeout(() => { close(); res(); }, 1200); }
    };
    box.querySelectorAll('button[data-k]').forEach(b => { b.onclick = () => look(b.dataset.k); });
    L.evApi = { look };
    return done;
  }
  // ---------------------------------------------------------------- 25B【混合】私人页推到半程；十一收下；目录只记一笔；复印件交县方
  async function beatPrivate() {
    L.phase = 'm25-B';
    L.canMove = false;
    await L.cine(async () => {
      // 四人桌面侧角
      await L.shot({ pos: V(1.25, 1.3, 2.75), look: V(3.0, 0.9, 1.9), mm: 30, dur: 1.8, ap: 0.15 });
      // 霍普把私人页推到半程便停住
      W.hPt.copy(S.privPage.position).add(V(0, 0.03, 0)); await L.tween(0.45, k => { W.hR = k; });
      const a = S.privPage.position.clone(), b = V(2.95, a.y, 1.88);
      await L.tween(1.0, k => { S.privPage.position.lerpVectors(a, b, ease(k)); W.hPt.copy(S.privPage.position).add(V(0.02, 0.03, 0.04)); });
      await L.tween(0.4, k => { W.hR = 1 - k; });
      // 轻移至与十一平眼
      await L.shot({ pos: () => eleven.head(V()).add(V(0.55, 0.0, 0.75)), pos2: () => eleven.head(V()).add(V(0.4, 0.0, 0.6)), look: head(eleven), mm: 40, mm2: 45, dur: 1.6, ap: 0.45 });
      // 她先看申请上那枚重复七年的签名
      await L.shot({ pos: V(2.75, 1.08, 1.55), look: V(2.95, 0.79, 1.88), mm: 60, dur: 1.6, ap: 0.7, focus: 0.4 });
      W.ePt.copy(S.privPage.position).add(V(0, 0.03, 0)); await L.tween(0.5, k => { W.eR = k; });
      au().ev.papers();
      await L.tween(0.6, k => { S.privPage.scale.set(1, 1 - 0.5 * k, 1); S.privPage.position.y = 0.792 + k * 0.03; W.ePt.copy(S.privPage.position).add(V(0, 0.02, 0)); });
      S.privPage.visible = false;
      W.ePt.copy(eleven.pos).add(V(0.12, 0.95, 0.1)); await L.wait(0.4); await L.tween(0.4, k => { W.eR = 1 - k; });
      await L.shot({ pos: () => eleven.head(V()).add(V(0.4, 0.02, 0.65)), look: head(eleven), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('十一', '这个给我。什么时候看，我说。');
      await L.shot({ pos: () => hopper.head(V()).add(V(-0.45, 0.0, -0.75)), look: head(hopper), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('霍普', '行。');
    });
    handsFree(L); state.yaw = 0.3; state.pitch = -0.3;
    L.objective('在证物目录上登记');
    mark(V(3.1, 0.95, 2.15));
    L.addInteract({ pos: V(3.1, 0.9, 2.15), r: 1.6, cone: 1.3, label: '翻开证物目录', on: () => !W.logged, use: () => { W.logGo = true; } });
    await L.until(() => W.logGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await logPanel();
    handsFree(L);
    L.objective('把复印件交给县方签收<br><small>大厅里的签收托盘 · 副本留一份在场</small>');
    mark(V(P.tray[0] + 0.15, 0.95, P.tray[1]));
    L.addInteract({ pos: V(P.tray[0] + 0.15, 0.85, P.tray[1]), r: 1.5, cone: 1.3, label: '复印件放进县方签收托盘', on: () => !W.copies, use: () => { W.copies = true; } });
    await L.until(() => W.copies);
    L.clearInteract(); mark(null);
    hopper.play('pickup'); au().ev.papers(); S.copies.visible = true;
    L.toast('县方签收 · 复印件一份交出，副本留在场');
    // 其余物证由副警长归档
    deputy.walkPath([[4.2, 3.95], [3.6, 2.95]], 1.1).then(() => { if (!L.active) return; deputy.face(3.2, 2.1); deputy.play('pickup'); setTimeout(() => { if (!L.active) return; for (const k in EV) EV[k].visible = false; S.evBag.visible = false; au().ev.papers(); W.filed = true; deputy.walkPath([[4.2, 3.95], [1.2, 6.6]], 1.0).catch(() => {}); }, 900); }).catch(() => {});
    L.toast('▸ 检查点 · 证据已登记');
    L.cp = 'map';
  }
  function logPanel() {
    const opts = [['011 寻访纪录 · 全文抄录附后', false, '霍普只记一笔 — 那几页是她的，不进案卷。'], ['私人附件 · 已交本人', true, ''], ['私人附件 · 随案归档', false, '附页已经在十一的口袋里了 — 目录上只写交给了谁。']];
    const { box, close } = K.panel(`<h3>证物目录 · 第 7 号（B3 主门）</h3><div class="blue">1. 主门照片（批 7-B3）　　　　　→ 归档<br>2. 支路工程图（缺关停页）　　 → 归档 · 复印件交县方<br>3. 移交夹页（个体 011）　　　 → 归档<br>4. ______________</div><div class="row opts"></div><p class="msg">第 4 行写什么？</p>`);
    const msg = box.querySelector('.msg'), row = box.querySelector('.opts');
    let res; const done = new Promise(r => { res = r; });
    const pick = i => { const [t, ok, why] = opts[i]; if (!ok) { au().ev.tap(0.4); msg.textContent = why; return; } W.logged = true; au().ev.scrape(0.25); msg.textContent = '4. 私人附件 · 已交本人。'; setTimeout(() => { close(); res(); }, 900); };
    opts.forEach(([t], i) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => pick(i); row.appendChild(b); });
    L.logApi = { pick };
    return done;
  }
  async function beatTableAll(first) { await beatTable(first); await beatPrivate(); }
  // ---------------------------------------------------------------- 25C【可玩】从桌边转向市政地图：标出体育馆和地窖支路；乔伊斯的记录
  async function beatMap(first) {
    L.phase = 'm25-C'; L.cp = 'map';
    if (first) { await boot(L, api, 1000); }
    handsFree(L);
    L.objective('去大厅的调查图，依次标出「体育馆」和「地窖支路」');
    mark(V(P.map[0], 1.1, P.map[1]));
    if (!W.said.walk) { W.said.walk = true; eleven.release(); eleven.play('stand_up'); setTimeout(() => { if (L.active && L.phase === 'm25-C') { eleven.walkPath([[4.2, 3.95], [6.3, 4.6]], 1.0).catch(() => {}); mike.walkPath([[4.2, 3.95], [6.6, 5.15]], 1.0).catch(() => {}); joyce.walkPath([[4.2, 3.95], [8.6, 5.1]], 1.0).catch(() => {}); } }, 1300); }
    L.addInteract({ pos: V(P.map[0], 0.95, P.map[1]), r: 1.9, cone: 1.4, label: '看调查图', on: () => W.marked.length < 2, use: () => { W.mapGo = true; } });
    await L.until(() => W.mapGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => { hopper.face(P.map[0], P.map[1]); await L.shot({ pos: V(P.map[0] - 0.9, 1.95, P.map[1] - 0.8), look: V(P.map[0], 0.92, P.map[1]), mm: 32, dur: 1.2, ap: 0.2 }); });
    await mapPanel();
    await L.cine(async () => {
      // 画内两处标识同框
      for (const k of ['gym', 'cellar']) { const p = S.marks[k]; p.visible = true; p.userData.ring.visible = true; au().ev.tap(0.3); }
      await L.shot({ pos: V(P.map[0] + 0.15, 1.7, P.map[1] - 0.7), look: V(P.map[0], 0.92, P.map[1]), mm: 35, dur: 1.4, ap: 0.4 });
      // 乔伊斯拿出灯墙那晚的记录
      joyce.face(P.map[0], P.map[1]);
      W.jPt.set(P.map[0] + 0.55, 0.95, P.map[1] + 0.35); await L.tween(0.5, k => { W.jR = k; }); S.joyceRecs.visible = true; au().ev.papers(); await L.tween(0.4, k => { W.jR = 1 - k; });
      await L.shot({ pos: () => joyce.head(V()).add(V(-0.7, 0.05, -0.9)), look: head(joyce), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '威尔能让灯响。我要让他听见，也有人在找他。');
      // 十一指向体育馆的器材间
      eleven.face(P.map[0], P.map[1]);
      W.ePt.copy(S.marks.gym.position).add(V(0, 0.08, 0)); await L.tween(0.6, k => { W.eR = k; });
      await L.shot({ pos: () => eleven.head(V()).add(V(0.6, 0.05, 0.8)), look: () => eleven.head(V()).lerp(S.marks.gym.position, 0.35), mm: 40, dur: 0.1, ap: 0.4 });
      await L.say('十一', '等我睡过。用威尔的东西，像找那个女孩。再让灯动一下，看看他会不会跟。');
      await L.tween(0.4, k => { W.eR = 1 - k; });
    });
    W.recs = true;
    L.toast('▸ 检查点 · 离场');
    L.cp = 'leave';
  }
  function mapPanel() {
    const c = document.createElement('canvas'); c.width = 520; c.height = 340; const g = c.getContext('2d');
    g.fillStyle = '#e6dfc8'; g.fillRect(0, 0, 520, 340); g.strokeStyle = '#8a7a5a'; g.lineWidth = 2;
    for (const [x0, y0, x1, y1] of [[30, 170, 490, 170], [260, 20, 260, 320], [60, 60, 460, 300], [90, 290, 430, 60]]) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
    g.fillStyle = '#3a3226'; g.font = 'bold 15px "Microsoft YaHei"';
    for (const [t, x, y] of [['霍金斯中学 · 体育馆', 330, 90], ['惠勒家', 120, 120], ['拜尔斯家（林道）', 60, 250], ['镇公所', 270, 190], ['实验室（B3 主门）', 340, 280], ['旧回路 · 地窖转接口', 110, 320]]) { g.fillRect(x - 6, y - 6, 8, 8); g.fillText(t, x + 6, y + 4); }
    const url = c.toDataURL();
    const { box, close } = K.panel(`<h3>霍金斯 · 调查图</h3><div class="row"><div class="card" style="flex:2"><img src="${url}" style="max-width:100%"></div><div class="card"><b>标记</b><div class="opts"></div></div></div><p class="msg">先标学校的体育馆，再标地窖支路。</p>`);
    const msg = box.querySelector('.msg'), row = box.querySelector('.opts');
    let res; const done = new Promise(r => { res = r; });
    const items = [['gym', '红钉 · 霍金斯中学体育馆'], ['cellar', '蓝钉 · 地窖支路（转接口）'], ['town', '镇公所'], ['lab', '实验室正门']];
    const put = k => {
      if (W.marked.includes(k)) return;
      if (k === 'town' || k === 'lab') { au().ev.tap(0.4); msg.textContent = k === 'lab' ? '实验室早就在图上了 — 要标的是主门连出去的两条支路。' : '镇公所跟这事没关系。'; return; }
      if (k === 'cellar' && !W.marked.includes('gym')) { au().ev.tap(0.4); msg.textContent = '先标体育馆 — 威尔在那边。'; return; }
      W.marked.push(k); au().ev.tap(0.3);
      const b = row.querySelector(`button[data-k="${k}"]`); if (b) { b.disabled = true; b.classList.add('ok'); }
      if (W.marked.length === 2) { msg.textContent = '两枚钉子都钉上了。'; setTimeout(() => { close(); res(); }, 800); }
    };
    items.forEach(([k, t]) => { const b = document.createElement('button'); b.textContent = t; b.dataset.k = k; b.onclick = () => put(k); row.appendChild(b); });
    L.mapApi = { put };
    return done;
  }
  // ---------------------------------------------------------------- 25D【演出 7 秒】门廊固定广角，三路离场可见
  async function beatLeave(first) {
    L.phase = 'm25-D'; L.cp = 'leave';
    if (first) { await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      // 霍普叫副警长守证，先送十一去休息
      deputy.walkTo(4.95, 3.0, 1.1); hopper.face(deputy.pos.x, deputy.pos.z);
      await L.shot({ pos: V(10.6, 1.75, 1.0), look: V(6.4, 1.15, 6.0), mm: 22, dur: 2.0, ap: 0.06 });
      hopper.play('wave');
      // 乔伊斯收拾记录回家找威尔的随身物；麦克跟十一一同离开
      S.joyceRecs.visible = false; au().ev.papers();
      eleven.walkPath([[6.6, 7.2], [6.6, 9.2]], 0.95).catch(() => {}); mike.walkPath([[6.9, 7.1], [6.9, 9.2]], 0.95).catch(() => {});
      joyce.walkPath([[10.6, 3.6], [12.6, 3.6]], 1.05).catch(() => {});
      await L.shot({ pos: V(10.6, 1.75, 1.0), pos2: V(10.3, 1.7, 1.3), look: V(6.4, 1.15, 6.0), look2: V(7.0, 1.1, 7.2), mm: 22, mm2: 24, dur: 4.6, ap: 0.06 });
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  // ---------------------------------------------------------------- 每帧
  function update(dt) {
    S.update && S.update(dt, api.camera.position);
    mark.update(dt);
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    if (W.eR > 0.01) reach(eleven, ER, W.ePt, W.eR, 'r');
    if (W.jR > 0.01) reach(joyce, JR, W.jPt, W.jR, 'r');
    // 证据还没交接就出了警局
    if ((L.phase === 'm25-A' || L.phase === 'm25-B') && L.canMove && !K.failOn && hopper.pos.z > 7.95) K.fail('证据还没登记交接，霍普就出了警局 — 先把三件证据的去向留下', L.cp);
    K.postAnim();
  }
  cfg.run = chain(L, K, api, CPS, [beatTableAll, beatMap, beatLeave], 'm26', 'm25');
  L.start(api.from || 'table');
  return L;
}

// =====================================================================
//  m26 · 回家（麦克）01:40 → 16:30 惠勒家地下室
//   26A 门锁留给她（混合）→ 26B 外衣 / 水 / 毯子 / 华夫饼，任意顺序（可玩）→ 26C 守夜（演出）→ 26D 时间跳到下午、白骰、接线盖板（演出）
// =====================================================================
function levelM26(api) {
  const P = SP.m26;
  const CPS = ['door', 'care', 'sleep'];
  let L, K;
  const W = { said: {}, lockGo: false, lockOpen: false, carry: null, placed: {}, careDone: false, restGo: false, doorA: 0, mR: 0, mPt: V(), mL: 0, mLPt: V(), eR: 0, ePt: V(), hR: 0, hPt: V() };
  const cfg = baseCfg('m26', CPS, {
    expoIn: 1.35, camIn: 1.75, walkSpeed: 1.35, runSpeed: 3.0,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { lockOpen: W.lockOpen, carry: W.carry, placed: Object.keys(W.placed), careDone: W.careDone, doorA: +W.doorA.toFixed(2) }, mike: mike.pos.toArray().map(v => +v.toFixed(2)), fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, {});
  cfg.run = chain(L, K, api, CPS, [beatDoor, beatCare, beatSleep], 'm27', 'm26');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state } = api, S = L.S, au = L.au;
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  const eleven = L.actor('eleven', { name: '十一' });
  const hopper = L.actor('eric', { name: '霍普' });
  L.setPlayer(mike); L.speakers = { '麦克': mike, '十一': eleven, '霍普': hopper };
  const MR = armRig(mike, 'r'), ML = armRig(mike, 'l'), ER = armRig(eleven, 'r'), HR = armRig(hopper, 'r');
  const mark = makeMarker(L);
  // 十一脱下来的外衣（搭到椅背）
  const coat = new THREE.Mesh(roundedBox(0.42, 0.5, 0.06, 0.03), new THREE.MeshStandardMaterial({ color: 0x6a5a3a, roughness: 0.95 })); coat.castShadow = true; L.scene.add(coat);
  // 华夫饼盘、水杯、毯子的初始位置（牌桌上 / 沙发上）和要放的位置（床边小桌 / 床上）
  const TT = P.table, SPOT = {
    water: { from: V(-0.65, 0.79, 0.55), to: V(TT[0] + 0.18, 0.565, TT[1] - 0.06), label: '水' },
    plate: { from: V(-1.2, 0.745, 0.42), to: V(TT[0] - 0.12, 0.522, TT[1] + 0.04), label: '一碟华夫饼' },
    blanket: { from: V(-3.3, 0.62, -1.6), to: V(P.bed[0], 0.17, P.bed[1] - 0.5), label: '毯子' },
  };
  const OBJ = { water: S.cup, plate: S.plate, blanket: S.blanketFold };
  L.warmViews = views([[5.0, 1.3, 1.6, 4.0, 1.0, 0.3], [2.6, 1.4, 1.8, 4.0, 1.0, 0.6], [-0.2, 1.4, 0.4, -2.2, 0.5, 2.4], [-0.4, 1.0, 2.0, -1.75, 0.55, 2.55],
    [0.2, 1.35, 1.2, -2.4, 0.6, 2.2], [1.6, 1.5, 0.2, -1.7, 0.7, 2.2], [3.0, 1.0, 2.6, 3.92, 0.45, 1.55]]);
  const near = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);

  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); mark(null); K.tremble = 0;
    for (const a of [mike, eleven, hopper]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.mR = W.mL = W.eR = W.hR = 0; W.said = {}; W.carry = null; W.restGo = false;
    S.searchLight.I = 4.0; S.winLight.I = 0.25; S.winLight.color = 0x506080; S.winGlow.material.color.setHex(0x0a1020);
    S.upDoor.rotation.x = -0.6; S.emptyPlate.visible = false; S.whiteDie.visible = false;
    S.coverBox.position.set(3.62, 0.25, P.cover[1]);
    S.blanket.visible = false;
    if (at === 0) {
      W.lockGo = false; W.lockOpen = false; W.placed = {}; W.careDone = false; W.doorA = 0;
      for (const k in SPOT) { OBJ[k].position.copy(SPOT[k].from); OBJ[k].visible = true; }
      S.waffles.forEach((w, i) => w.position.set(-0.025 + i * 0.05, 0.016, 0));
      coat.position.set(4.6, -5, 0); coat.visible = false;
      mike.place(2.6, 1.0, Math.PI / 2); eleven.place(3.55, 0.35, Math.PI / 2); hopper.place(5.9, 2.2, -Math.PI / 2 - 0.5);
      state.yaw = -Math.PI / 2; state.pitch = -0.08;
    } else {
      W.lockOpen = true; W.doorA = 0.6;
      if (at === 1) { W.placed = {}; W.careDone = false; for (const k in SPOT) { OBJ[k].position.copy(SPOT[k].from); OBJ[k].visible = true; } coat.visible = false; }
      else { W.careDone = true; for (const k in SPOT) { W.placed[k] = true; OBJ[k].position.copy(SPOT[k].to); OBJ[k].visible = k !== 'blanket'; } S.blanket.visible = true; coatOnChair(); }
      S.waffles.forEach((w, i) => w.position.set(-0.025 + i * 0.05, 0.016, 0));
      mike.place(-0.6, 1.7, -Math.PI / 2 - 0.6); eleven.place(P.chair[0], P.chair[1], Math.PI * 0.85); eleven.hold('sit', { instant: true, loop: true }); hopper.place(5.9, 2.2, -Math.PI / 2 - 0.5);
      if (at === 1) coatOnChairOff();
      state.yaw = Math.PI / 2 + 0.6; state.pitch = -0.2;
    }
    if (at >= 1) S.basementDoor.rotation.y = W.doorA; else S.basementDoor.rotation.y = 0;
    L.dynSolids = () => (W.doorA < 0.2 ? [[3.95, -0.2, 4.08, 0.82]] : []);
  }
  function coatOnChair() { coat.visible = true; coat.position.set(P.chair[0] + 0.0, 0.7, P.chair[1] + 0.2); coat.rotation.set(0.15, Math.PI * 0.85, 0); }
  function coatOnChairOff() { coat.visible = false; }
  // ---------------------------------------------------------------- 26A【混合】隔着门框的低位广角：门锁留给她
  async function beatDoor(first) {
    L.phase = 'm26-A'; L.cp = 'door';
    if (first) { await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '回家', '惠勒家地下室 · 11 月 9 日 01:40');
      // 十一回到原本试过能力的门前，手停在锁上
      await L.shot({ pos: V(2.35, 0.55, 1.55), pos2: V(2.55, 0.6, 1.4), look: V(3.95, 1.05, 0.5), mm: 24, mm2: 26, dur: 2.6, ap: 0.1 });
      L.cardOff();
      W.ePt.copy(S.doorLock.getWorldPosition(V())).add(V(-0.06, 0, 0)); await L.tween(0.6, k => { W.eR = k; });
      await L.shot({ pos: V(3.35, 1.15, 1.05), look: () => S.doorLock.getWorldPosition(V()), mm: 55, dur: 1.4, ap: 0.6, focus: 0.7 });
    });
    handsFree(L); state.yaw = -Math.PI / 2 + 0.2; state.pitch = -0.08;
    L.objective('先把门锁推到开位');
    mark(() => S.doorLock.getWorldPosition(V()).add(V(-0.05, 0.05, 0)));
    L.addInteract({ pos: () => S.doorLock.getWorldPosition(V()), r: 1.4, cone: 1.2, label: '把锁推到开位', on: () => !W.lockOpen, use: () => { W.lockGo = true; } });
    await L.until(() => W.lockGo);
    L.clearInteract(); mark(null); L.canMove = false;
    await L.cine(async () => {
      mike.face(4.0, 0.5);
      W.mPt.copy(S.doorLock.getWorldPosition(V())).add(V(-0.04, 0, 0.02)); await L.tween(0.45, k => { W.mR = k; W.eR = 1 - k; });
      au().ev.lockClick(); S.doorLock.position.z -= 0.05; W.lockOpen = true;
      // 再把门留出一条缝
      await L.tween(0.7, k => { W.doorA = 0.12 * k; W.mPt.copy(S.basementDoor.localToWorld(V(-0.04, 1.0, 0.85))); });
      au().ev.creak(0.4); await L.tween(0.3, k => { W.mR = 1 - k; });
      await L.shot({ pos: () => mike.head(V()).add(V(-0.8, 0.0, 0.55)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '要开还是要关，你来。');
      // 十一把门扣在半开的止挡上，才拉开椅子坐下
      eleven.face(4.0, 0.6);
      W.ePt.copy(S.basementDoor.localToWorld(V(-0.04, 1.0, 0.85))); await L.tween(0.4, k => { W.eR = k; });
      await L.shot({ pos: V(3.0, 1.0, 1.6), look: V(4.2, 0.7, 0.5), mm: 35, dur: 0.1, ap: 0.3 });
      await L.tween(0.9, k => { W.doorA = lerp(0.12, 0.6, ease(k)); W.ePt.copy(S.basementDoor.localToWorld(V(-0.04, 1.0, 0.85))); });
      au().ev.clang(0.25);
      await L.tween(0.3, k => { W.eR = 1 - k; });
      eleven.walkTo(P.chair[0] + 0.05, P.chair[1] - 0.25, 0.85);
      await L.shot({ pos: V(1.4, 1.35, 0.1), look: V(-1.4, 0.7, 1.9), mm: 30, dur: 2.6, ap: 0.12 });
      await L.until(() => !eleven.want || L.skipping);
      eleven.place(P.chair[0], P.chair[1], Math.PI * 0.85); eleven.hold('sit', { loop: true });
      await L.wait(0.8);
    });
    L.cp = 'care'; L.toast('▸ 检查点');
  }
  // ---------------------------------------------------------------- 26B【可玩】床位与小桌共框：外衣、水、毯子、华夫饼（任意顺序）
  async function beatCare(first) {
    L.phase = 'm26-B'; L.cp = 'care';
    if (first) { await boot(L, api, 1000); }
    handsFree(L); state.yaw = Math.PI / 2 + 0.6; state.pitch = -0.2;
    L.objective('把地下室整理成能休息的地方<br><small>外衣搭到椅背 · 水、毯子、华夫饼放到床边 — 顺序随你</small>');
    // 外衣：十一手边
    L.addInteract({ pos: () => eleven.pos.clone().add(V(0.2, 0.9, 0.1)), r: 1.5, cone: 1.3, label: '帮她把外衣搭到椅背', on: () => !W.placed.coat && !W.carry, use: () => placeCoat() });
    for (const k of Object.keys(SPOT)) {
      L.addInteract({ pos: () => OBJ[k].position.clone().add(V(0, 0.08, 0)), r: 1.5, cone: 1.3, label: `拿起${SPOT[k].label}`, on: () => !W.placed[k] && !W.carry, use: () => pick(k) });
      L.addInteract({ pos: () => SPOT[k].to.clone().add(V(0, 0.1, 0)), r: 1.5, cone: 1.3, label: `放下${SPOT[k].label}`, on: () => W.carry === k, use: () => drop(k) });
    }
    await L.until(() => ['coat', 'water', 'plate', 'blanket'].every(k => W.placed[k]));
    L.clearInteract(); mark(null); L.canMove = false; L.objective('');
    await L.cine(async () => {
      // 十一把两块华夫饼分开，推一块给麦克
      mike.walkTo(-1.25, 2.15, 0.9); await L.wait(0.8); mike.face(TT[0], TT[1]);
      await L.shot({ pos: V(TT[0] + 0.45, 0.95, TT[1] - 0.55), look: V(TT[0] - 0.1, 0.53, TT[1] + 0.04), mm: 55, dur: 0.1, ap: 0.6, focus: 0.6 });
      W.ePt.copy(S.plate.position).add(V(0.02, 0.03, 0)); await L.tween(0.5, k => { W.eR = k; });
      const w1 = S.waffles[1], p0 = w1.position.clone();
      await L.tween(0.8, k => { w1.position.set(lerp(p0.x, 0.13, k), 0.016 - 0.008 * k, lerp(p0.z, -0.05, k)); });
      au().ev.tap(0.2); await L.tween(0.3, k => { W.eR = 1 - k; });
      // 她抬眼看见霍普正把门外的探照灯降暗
      eleven.face(4.6, 0.8);
      await L.shot({ pos: () => eleven.head(V()).add(V(-0.45, 0.05, 0.4)), look: V(5.4, 1.1, 1.4), mm: 40, dur: 0.1, ap: 0.2 });
      W.hPt.set(5.5, 1.25, 1.55); await L.tween(0.5, k => { W.hR = k; });
      await L.tween(1.2, k => { S.searchLight.I = lerp(4.0, 1.1, k); });
      await L.tween(0.3, k => { W.hR = 1 - k; });
      await L.shot({ pos: () => eleven.head(V()).add(V(0.5, 0.05, -0.6)), look: head(eleven), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('十一', '这个蘸什么？');
      await L.shot({ pos: () => mike.head(V()).add(V(0.55, 0.0, 0.7)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '你可以先吃边。边最脆。');
      // 霍普听着，把空盘放到门旁，轻轻带上楼门
      hopper.walkTo(4.55, 0.85, 0.8);
      await L.shot({ pos: V(2.4, 0.9, 1.6), look: V(4.4, 0.4, 0.7), mm: 40, dur: 1.4, ap: 0.3 });
      hopper.play('pickup'); await L.wait(0.7); S.emptyPlate.visible = true; S.emptyPlate.position.set(4.35, 0.008, 0.7); au().ev.tap(0.15);
      hopper.walkTo(5.9, 2.2, 0.8);
      await L.tween(1.2, k => { S.upDoor.rotation.x = lerp(-0.6, 0, ease(k)); });
      au().ev.doorShut();
    });
    W.careDone = true;
    handsFree(L);
    L.objective('十一想现在就试 — 让她先睡<br><small>下一次感知等她睡过再做</small>');
    L.addInteract({ pos: () => eleven.head(V()).add(V(0, -0.2, 0)), r: 1.8, cone: 1.4, label: '让她先睡（推迟感知）', use: () => { W.restGo = true; } });
    mark(() => eleven.head(V()));
    await L.until(() => W.restGo);
    L.clearInteract(); mark(null); L.canMove = false; L.objective('');
    L.cp = 'sleep';
  }
  function pick(k) {
    W.carry = k; mike.play('pickup'); au().ev.tap(0.2);
    setTimeout(() => { if (!L.active || W.carry !== k) return; mark(SPOT[k].to.clone().add(V(0, 0.12, 0))); }, 300);
  }
  function drop(k) {
    W.carry = null; W.placed[k] = true; W.mR = 0; W.mL = 0; mark(null); mike.play('pickup'); au().ev.tap(0.25);
    const o = OBJ[k];
    if (k === 'blanket') { o.visible = false; S.blanket.visible = true; au().ev.bed && au().ev.bed(0.4); }
    else o.position.copy(SPOT[k].to);
    const left = ['coat', 'water', 'plate', 'blanket'].filter(x => !W.placed[x]).length;
    L.toast(left ? `${SPOT[k].label}放好了 · 还剩 ${left} 样` : '都放好了');
  }
  function placeCoat() {
    W.placed.coat = true; mike.face(eleven.pos.x, eleven.pos.z);
    W.mPt.copy(eleven.pos).add(V(0.15, 1.0, 0.1)); L.tween(0.4, k => { W.mR = k; }).then(() => { coatOnChair(); au().ev.papers(); return L.tween(0.3, k => { W.mR = 1 - k; }); }).catch(() => {});
    const left = ['coat', 'water', 'plate', 'blanket'].filter(x => !W.placed[x]).length;
    L.toast(left ? `外衣搭好了 · 还剩 ${left} 样` : '都放好了');
  }
  // ---------------------------------------------------------------- 26C【演出 14 秒】静态双人中景，焦点从门缝转向手抖 · 26D【演出 8 秒】窗井由深夜到下午
  async function beatSleep(first) {
    L.phase = 'm26-C'; L.cp = 'sleep';
    if (first) { await boot(L, api, 1000); }
    L.canMove = false;
    await L.cine(async () => {
      mike.place(-1.2, 1.95, -Math.PI / 2 - 0.4);
      // 静态双人中景：焦点先在门缝
      await L.shot({ pos: V(0.55, 1.15, 0.6), look: V(-1.6, 0.75, 1.9), mm: 40, dur: 1.4, ap: 0.5, focus: 3.6 });
      // 十一想站，扶的杯子响起来；麦克按住盘沿消掉响声
      eleven.face(TT[0], TT[1]); K.tremble = 0.05;
      W.ePt.copy(S.cup.position).add(V(0, 0.05, 0)); await L.tween(0.4, k => { W.eR = k; });
      au().ev.cupShake && au().ev.cupShake(0.6);
      await L.tween(0.8, k => { S.cup.position.x = SPOT.water.to.x + Math.sin(k * 40) * 0.004; });
      await L.shot({ pos: V(TT[0] + 0.5, 0.9, TT[1] - 0.6), look: V(TT[0], 0.56, TT[1]), mm: 60, dur: 0.1, ap: 0.7, focus: 0.75 });
      W.mPt.copy(S.plate.position).add(V(0.08, 0.02, 0)); await L.tween(0.35, k => { W.mR = k; });
      S.cup.position.x = SPOT.water.to.x; K.tremble = 0.015;
      await L.shot({ pos: V(0.55, 1.15, 0.6), look: V(-1.6, 0.75, 1.9), mm: 40, dur: 0.1, ap: 0.5, focus: 2.6 });
      await L.say('麦克', '那就睡。我守夜。');
      await L.tween(0.3, k => { W.mR = 1 - k; W.eR = 1 - k; });
      await L.say('十一', '如果我醒了，门还会开着？');
      // 麦克把椅子拖到能看到楼梯的位置
      const ch = S.chairs[0], c0 = ch.position.clone();
      mike.walkTo(c0.x + 0.3, c0.z + 0.3, 0.9); await L.wait(0.9);
      au().ev.drag();
      await L.tween(1.0, k => { ch.position.set(lerp(c0.x, 0.2, k), 0, lerp(c0.z, 1.9, k)); ch.rotation.y = lerp(Math.PI, Math.PI / 2 + 0.4, k); mike.place(ch.position.x + 0.35, ch.position.z + 0.1); });
      await L.say('麦克', '按你留的位置开着。');
      // 她把毯子往身边拽
      eleven.release(); eleven.play('stand_up'); await L.wait(1.1);
      eleven.walkTo(P.bed[0] + 0.15, P.bed[1] - 0.6, 0.7); await L.until(() => !eleven.want || L.skipping);
      eleven.place(P.bed[0], P.bed[1] - 0.25, Math.PI); eleven.hold('slump', { loop: true });
      await L.shot({ pos: V(-1.0, 1.05, 1.35), look: V(P.bed[0], 0.35, P.bed[1] - 0.3), mm: 40, dur: 0.1, ap: 0.4 });
      await L.tween(0.8, k => { S.blanket.position.set(P.bed[0], 0.17 + k * 0.2, P.bed[1] - 0.5 + k * 0.1); });
      await L.say('十一', '朋友。');
      mike.place(0.55, 1.95, -Math.PI / 2 - 0.35); mike.hold('sit', { loop: true });
      await L.shot({ pos: V(1.6, 1.3, 0.2), look: V(-1.6, 0.6, 2.1), mm: 32, dur: 2.0, ap: 0.12 });
    });
    // 26D：同机位时间跳切，窗井由深夜到下午
    L.phase = 'm26-D';
    await L.cine(async () => {
      L.fade(true, 600); await L.wait(0.7);
      L.card('', '', '11 月 9 日 16:30');
      S.winLight.I = 1.6; S.winLight.color = 0xffe2b0; S.winGlow.material.color.setHex(0xe8d8b0); S.searchLight.I = 0;
      L.fade(false, 900);
      await L.shot({ pos: V(1.6, 1.3, 0.2), look: V(-1.6, 0.6, 2.1), mm: 32, dur: 1.6, ap: 0.12 });
      L.cardOff();
      // 十一从毯上坐起来，手稳当地举起杯子
      K.tremble = 0;
      W.ePt.copy(S.cup.position).add(V(0, 0.05, 0)); await L.tween(0.5, k => { W.eR = k; });
      await L.shot({ pos: () => eleven.head(V()).add(V(0.7, -0.1, -0.55)), look: () => eleven.head(V()).add(V(0.1, -0.2, 0.15)), mm: 45, dur: 1.2, ap: 0.5 });
      await L.tween(0.4, k => { W.eR = 1 - k; });
      // 麦克把威尔在末局借给自己的白骰放在她看得见的桌面
      mike.release(); mike.play('stand_up'); await L.wait(1.0);
      mike.walkTo(TT[0] + 0.55, TT[1] - 0.35, 0.9); await L.until(() => !mike.want || L.skipping); mike.face(TT[0], TT[1]);
      W.mPt.set(TT[0] + 0.05, 0.54, TT[1] - 0.12); await L.tween(0.45, k => { W.mR = k; });
      S.whiteDie.visible = true; S.whiteDie.position.set(TT[0] + 0.05, 0.523, TT[1] - 0.12); au().ev.dice && au().ev.dice(0.3);
      await L.shot({ pos: V(TT[0] + 0.3, 0.75, TT[1] - 0.5), look: S.whiteDie.position.clone(), mm: 70, dur: 1.2, ap: 0.8, focus: 0.5 });
      await L.tween(0.3, k => { W.mR = 1 - k; });
      // 台灯在插座旁轻轻嗡了一声
      au().ev.static_(0.35); S.tableLamp.I = 0.4; await L.wait(0.15); S.tableLamp.I = 1.4; await L.wait(0.1); S.tableLamp.I = 0.6;
      // 麦克挪开桌旁的纸箱，露出接线盖板上与体育馆相同的旧检修印记
      mike.walkTo(3.15, 1.55, 1.0); await L.until(() => !mike.want || L.skipping); mike.faceYaw(Math.PI / 2);
      W.mPt.set(3.45, 0.45, P.cover[1]); await L.tween(0.4, k => { W.mR = k; });
      au().ev.drag(); await L.tween(0.8, k => { S.coverBox.position.z = lerp(P.cover[1], P.cover[1] - 0.75, k); W.mPt.set(3.45, 0.45, S.coverBox.position.z); });
      await L.tween(0.3, k => { W.mR = 1 - k; });
      await L.shot({ pos: V(3.1, 0.75, 1.4), look: V(P.cover[0], 0.45, P.cover[1]), mm: 55, dur: 1.4, ap: 0.6, focus: 0.85 });
      // 灯随即恢复稳定
      S.tableLamp.I = 1.1;
      await L.shot({ pos: () => eleven.head(V()).add(V(0.6, 0.0, -0.7)), look: head(eleven), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('十一', '现在我可以试。');
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  // ---------------------------------------------------------------- 每帧
  function update(dt) {
    S.update(dt, api.camera.position);
    mark.update(dt);
    S.basementDoor.rotation.y = W.doorA;
    // 手里拿着的东西
    if (W.carry) { const o = OBJ[W.carry]; const yaw = mike.root.rotation.y, fw = V(Math.sin(yaw), 0, Math.cos(yaw)); o.position.copy(mike.pos).addScaledVector(fw, 0.32).add(V(0, 0.95, 0)); W.mPt.copy(o.position).add(V(0.03, 0.02, -0.02)); W.mR = Math.min(1, W.mR + dt * 4); W.mL = W.mR; W.mLPt.copy(o.position).add(V(-0.05, 0.02, 0)); }
    if (W.mR > 0.01) reach(mike, MR, W.mPt, W.mR, 'r');
    if (W.mL > 0.01 && W.carry) reach(mike, ML, W.mLPt, W.mL, 'l');
    if (W.eR > 0.01) reach(eleven, ER, W.ePt, W.eR, 'r');
    if (W.hR > 0.01) reach(hopper, HR, W.hPt, W.hR, 'r');
    // 别把地下室的人吓走：麦克上楼梯就提醒（这一段不会失败，也不会卡住）
    if (L.phase === 'm26-B' && L.canMove && mike.pos.x > 1.7 && mike.pos.z < -0.5 && !W.said.stairs) { W.said.stairs = true; L.hintFlash('还没整理好 — 先把东西放到床边', 2.2); }
    if (mike.pos.z >= -0.5) W.said.stairs = false;
    K.postAnim();
  }

  L.start(api.from || 'door');
  return L;
}

// =====================================================================
//  m27 · 她看见了（十一）17:00 体育馆器材间
//   27A 调白噪、碰白骰、看水面（可玩）→ 27B 颠倒侧下层、换一下灯的节拍、威尔回两短一长（混合）→ 27C 认 B 层和校徽（可玩）→ 27D 举手、乔伊斯报给霍普（演出）
// =====================================================================
function levelM27(api) {
  const P = SP.m27;
  const CPS = ['tune', 'vision', 'mark', 'call'];
  const BAND = [0.56, 0.7];
  const VX = P.vision[0];
  let L, K;
  const W = { said: {}, fp: false, knob: 0, inBandT: 0, tuned: false, dieGo: false, dieDone: false, lockT: 0, offT: 0, stepT: 0, pattern: null, last: null, found: [], lookT: 0, jR: 0, jPt: V(), mR: 0, mPt: V(), eR: 0, ePt: V(), wR: 0, wPt: V(), visionCam: null };
  const cfg = baseCfg('m27', CPS, {
    expoIn: 1.45, camIn: 1.8, walkSpeed: 1.3,
    setup(cp) { if (cp !== '__fail') stage(cp); },
    update(dt) { dynRes(L, api, dt); K.update(dt); update(dt); },
    onKey: e => { if (W.fp && e.code === 'KeyE' && !e.repeat) { if (W.onE) W.onE(); return true; } return false; },
    onMouse: e => K.onMouse(e), onMouseUp: e => K.onMouseUp(e),
    debug: () => ({ W: { fp: W.fp, knob: +W.knob.toFixed(2), tuned: W.tuned, dieDone: W.dieDone, lockT: +W.lockT.toFixed(2), pattern: W.pattern, last: W.last, found: W.found.slice() }, fails: K.fails, blocked: L.blockedShots.length, fps: L.fpsNow }),
  });
  L = createLevel(api, cfg);
  K = makeKit(L, api, { css: '#lvl .xh{position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px;border:1.5px solid rgba(220,255,240,.7);border-radius:50%;opacity:0;transition:opacity .2s;z-index:6}#lvl .xh.on{opacity:1}#lvl .xh.lock{border-color:#ffe08a;box-shadow:0 0 10px #ffe08a}' });
  cfg.run = chain(L, K, api, CPS, [beatTune, beatVision, beatMark, beatCall], 'm28', 'm27');
  guardShots(L); L.tpCam = makeTpCam(L, api, cfg); L.K = K; L.W = W; L.api = api;
  const { state, keys } = api, S = L.S, au = L.au, cam = api.camera;
  const eleven = L.actor('eleven', { player: true, name: '十一' });
  const coat = makeCoat(eleven); coat.wear();
  const joyce = L.actor('carla', { name: '乔伊斯' });
  const mike = L.actor('mike', { armDamp: 0.45, name: '麦克' });
  const will = L.actor('mike', { name: '威尔' });
  tint(joyce, 0.95, 0xd8c8b8); tint(will, 0.62, 0x9aa4b0);
  L.setPlayer(eleven); L.speakers = { '十一': eleven, '乔伊斯': joyce, '麦克': mike, '威尔': will };
  const ER = armRig(eleven, 'r'), EL = armRig(eleven, 'l'), JR = armRig(joyce, 'r'), MR = armRig(mike, 'r'), WR = armRig(will, 'r');
  const xh = document.createElement('div'); xh.className = 'xh'; L.ui.appendChild(xh);
  const BAS = V(P.basin[0], 0.15, P.basin[1]);
  const LM = { list: V(VX + 3.2, 1.35, -2.44), crest: V(VX + 2.2, 1.55, 1.19) };
  const VCAM = V(VX + 0.2, 1.05, 1.6);     // 感知里的视点（水面焦点：贴着威尔身后、低位）
  // 乔伊斯的听筒（27D）
  const handset = new THREE.Mesh(roundedBox(0.05, 0.2, 0.05, 0.015), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4 })); handset.visible = false; L.scene.add(handset);
  L.warmViews = views([[3.5, 1.15, 0.9, 3.5, 0.15, 2.6], [2.2, 1.6, 0.6, 5.1, 1.0, 5.15], [4.3, 1.2, 1.2, 5.1, 0.8, 5.15], [VX - 5.5, 0.5, 0.2, VX + 2, 0.5, 0.2],
    [VX - 1.5, 0.6, 1.8, VX + 1.4, 0.3, 0.6], [VX + 0.2, 1.05, 1.6, VX + 3.2, 1.35, -2.44], [VX + 0.2, 1.05, 1.6, VX + 2.2, 1.55, 1.19], [VX + 2.4, 0.9, 1.6, VX + 4.6, 0.35, 2.4], [5.6, 1.4, 2.0, 4.9, 1.0, 3.4]]);
  const inBand = () => W.knob >= BAND[0] && W.knob <= BAND[1];
  const knobSet = v => { W.knob = clamp(v, 0, 1); S.knob.rotation.z = -W.knob * 4.2; S.needle.position.x = -0.1 + W.knob * 0.2; };
  const looking = (p, c, d) => { if (p.distanceTo(cam.position) > d) return false; return _v1.copy(p).sub(cam.position).normalize().dot(cam.getWorldDirection(_v2)) > c; };
  // 第一人称（坐在盆前）/ 感知视点
  const eu = new THREE.Euler();
  function fpCam(dt, camera, post) {
    state.pitch = clamp(state.pitch, -1.25, 0.5);
    let p;
    if (W.inVision) p = VCAM; else { p = eleven.head(_v3).clone(); p.y += 0.05; }
    camera.position.copy(p); camera.up.set(0, 1, 0); camera.quaternion.setFromEuler(eu.set(state.pitch, state.yaw, 0, 'YXZ'));
    camera.fov += (2 * Math.atan(12 / 32) * 180 / Math.PI - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
    post.uniforms.uAperture.value = W.inVision ? 0.08 : 0.04; post.uniforms.uFocus.value = W.inVision ? 3 : 0.9;
  }
  function fpOn() { W.fp = true; L.canMove = false; L.mode = 'fp'; L.camMode = 'custom'; L.customCam = fpCam; if (eleven.bones && eleven.bones.head) eleven.bones.head.scale.setScalar(0.001); }
  function fpOff() { W.fp = false; L.mode = 'walk'; if (eleven.bones && eleven.bones.head) eleven.bones.head.scale.setScalar(1); xh.className = 'xh'; }
  // 念力能用在任何人身上：乔伊斯 / 麦克 → 任务失败
  K.person(joyce, { name: '乔伊斯', key: true, why: '念力用在了乔伊斯身上 — 她守着开关，等你举手', on: () => joyce.vis && !W.fp });
  K.person(mike, { name: '麦克', key: true, why: '念力用在了麦克身上 — 他守在你旁边', on: () => mike.vis && !W.fp });
  const lampSet = (who, on) => { if (who === 'j') { S.joyceLamp.I = on ? 1.6 : 0; S.joyceBulb.material.emissiveIntensity = on ? 3.2 : 0.2; } else { S.willLamp.I = on ? 1.4 : 0.1; S.willBulb.material.emissiveIntensity = on ? 3.0 : 0.1; } };
  async function flash(who, seq) { for (const s of seq) { lampSet(who, true); au().ev.lockClick(); await L.wait(s === 'L' ? 0.75 : 0.22); lampSet(who, false); await L.wait(0.32); } }

  function stage(cp) {
    L.cp = cp; const at = Math.max(0, CPS.indexOf(cp));
    K.reset(); K.closePanels(); fpOff(); K.tremble = 0; K.extraStrain = 0; handset.visible = false;
    for (const a of [eleven, joyce, mike, will]) { a.release(); a.show(true); a.yOff = 0; a.want = null; }
    W.jR = W.mR = W.eR = W.wR = 0; W.said = {}; W.inVision = false; W.lockT = 0; W.offT = 0; W.inBandT = 0; W.onE = null;
    eleven.place(P.seat[0], P.seat[1], 0); eleven.hold('sit', { instant: true, loop: true });
    joyce.place(P.joyce[0], P.joyce[1], -Math.PI / 2 - 0.3); mike.place(P.mike[0], P.mike[1], 0.6);
    will.place(VX + 0.6, -0.15, Math.PI / 2); will.hold('search', { instant: true, loop: true });
    S.canteen.visible = true; S.crackers.visible = true;
    lampSet('j', false); lampSet('w', false); S.joyceBulb.material.emissiveIntensity = 0.2;
    if (at === 0) { W.tuned = false; W.dieDone = false; W.dieGo = false; W.pattern = null; W.last = null; W.found = []; knobSet(0); state.yaw = Math.PI; state.pitch = -0.6; }
    else { W.tuned = true; W.dieDone = true; knobSet(0.63); }
    if (at >= 2) { W.pattern = W.pattern || 'SSL'; W.last = W.last || 'L'; S.canteen.visible = false; S.crackers.visible = false; will.release(); will.place(S.grillePos.x - 0.3, S.grillePos.z - 0.1, Math.PI / 2 + 0.3); will.hold('search', { instant: true, loop: true }); }
    if (at === 2) W.found = [];
    if (at === 3) { W.found = ['list', 'crest']; knobSet(0); }
    L.dynSolids = () => [];
  }
  // ---------------------------------------------------------------- 27A【可玩】平水盆半俯瞰：收音机、线路小灯与三人同框
  async function beatTune(first) {
    L.phase = 'm27-A'; L.cp = 'tune';
    if (first) { au().fade('hum', 0.05, 2); await boot(L, api, 1400); }
    L.canMove = false;
    await L.cine(async () => {
      L.card('第五幕 · 门', '她看见了', '霍金斯中学 · 体育馆器材间 · 11 月 9 日 17:00');
      await L.shot({ pos: V(1.4, 2.25, 0.7), pos2: V(1.7, 2.1, 0.8), look: V(3.8, 0.4, 2.8), mm: 24, mm2: 26, dur: 3.0, ap: 0.08 });
      L.cardOff();
      // 乔伊斯将备用灯组的一盏接在器材间旧回路上，坐在开关旁
      W.jPt.copy(S.switchBox.position).add(V(0, 0, -0.05)); await L.tween(0.6, k => { W.jR = k; });
      au().ev.lockClick(); S.joyceBulb.material.emissiveIntensity = 0.6; await L.wait(0.3); S.joyceBulb.material.emissiveIntensity = 0.2;
      await L.shot({ pos: V(4.3, 1.2, 4.0), look: V(P.lamp[0], 0.8, P.lamp[1]), mm: 40, dur: 1.4, ap: 0.4 });
      await L.tween(0.4, k => { W.jR = 1 - k; });
      // 麦克把 m17 的收音机摆到她右手边
      W.mPt.copy(S.radio.position).add(V(0.05, 0.2, 0)); await L.tween(0.5, k => { W.mR = k; });
      await L.shot({ pos: V(P.radio[0] - 0.4, 0.7, P.radio[1] - 0.5), look: () => S.knob.getWorldPosition(V()), mm: 55, dur: 1.2, ap: 0.7, focus: 0.65 });
      await L.tween(0.4, k => { W.mR = 1 - k; });
      await L.shot({ pos: () => joyce.head(V()).add(V(-0.9, 0.0, -0.6)), look: head(joyce), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '你需要出来就举手。我会关掉声音。');
    });
    fpOn(); state.yaw = Math.PI + 0.35; state.pitch = -0.7;
    L.objective('把白噪调到平稳的区间<br><small>A / D 拧旋钮 · 和找芭芭拉那次一样</small>');
    await L.until(() => W.inBandT > 1.6);
    W.tuned = true; L.toast('白噪平稳了');
    L.objective('先用指节碰一下白骰的磨角<br><small>E</small>');
    W.onE = () => { if (!W.dieDone && inBand()) W.dieGo = true; else if (!inBand()) L.hintFlash('白噪跑偏了 — 先拧回来', 1.8); };
    await L.until(() => W.dieGo);
    W.onE = null;
    W.ePt.copy(S.die.position).add(V(0, 0.02, 0)); await L.tween(0.5, k => { W.eR = k; });
    au().ev.dice && au().ev.dice(0.15); await L.wait(0.4); await L.tween(0.4, k => { W.eR = 1 - k; });
    W.dieDone = true;
    L.objective('再看水面<br><small>准星对准盆中间别动 · 旋钮别跑偏（A / D）</small>');
    const t1 = L.t; W.drift = true;
    await L.until(() => {
      const on = looking(BAS, Math.cos(0.09), 3);
      W.lockT = on && inBand() ? W.lockT + 1 / 60 : Math.max(0, W.lockT - 1 / 120);
      xh.className = 'xh on' + (on ? ' lock' : '');
      if (!inBand()) { W.offT += 1 / 60; if (W.offT > 2.5) K.fail('偏离了白噪 — 信号丢了', 'tune'); } else W.offT = 0;
      if (L.t - t1 > 34) K.fail('盯着水面太久 — 十一撑不住了，信号断了', 'tune');
      return W.lockT > 2.6;
    });
    W.drift = false; xh.className = 'xh'; K.meter(null); L.objective('');
    au().ev.snap(); S.ceilLamp.I = 0.7; await L.wait(0.15); S.ceilLamp.I = 2.6;
    L.fade(true, 700); await L.wait(0.8);
    L.cp = 'vision';
  }
  // ---------------------------------------------------------------- 27B【混合】水面纵切到低视点的主观镜头；换一下灯的节拍；威尔回两短一长
  async function beatVision(first) {
    L.phase = 'm27-B'; L.cp = 'vision';
    if (first) { au().fade('hum', 0.05, 2); await boot(L, api, 900); }
    fpOff(); W.inVision = true;
    au().fade('hum', 0.12, 1.5);
    await L.cine(async () => {
      L.fade(false, 900);
      // 沿虚影的更衣廊低行
      await L.shot({ pos: V(VX - 5.6, 0.48, 0.25), pos2: V(VX - 1.6, 0.42, 0.6), look: V(VX - 1.0, 0.35, 0.25), look2: V(VX + 1.0, 0.3, 0.3), mm: 22, mm2: 26, dur: 3.6, ap: 0.08 });
      // 威尔把剩下的一小口水咽下，将瘪水壶和空饼干袋塞回口袋
      W.wPt.copy(S.canteen.position).add(V(0, 0.1, 0)); await L.tween(0.5, k => { W.wR = k; });
      await L.shot({ pos: () => will.head(V()).add(V(-0.75, -0.1, 0.55)), look: () => will.head(V()).add(V(0.1, -0.3, 0)), mm: 45, dur: 0.1, ap: 0.45 });
      S.canteen.position.y = 0.6; await L.tween(0.6, k => { W.wPt.copy(will.head(V())).add(V(0.05, -0.08, 0.08)); S.canteen.position.copy(W.wPt); });
      au().ev.breath && au().ev.breath(0.4); await L.wait(0.6);
      S.canteen.visible = false; S.crackers.visible = false; au().ev.papers(); await L.tween(0.4, k => { W.wR = 1 - k; });
      // 拖着鞋底蹭过下层的排水隔板；地上的粉笔路线
      will.release(); will.walkTo(VX + 1.6, 0.6, 0.45);
      await L.shot({ pos: V(VX + 0.2, 0.35, 1.9), look: V(VX - 0.4, 0.0, 0.9), mm: 30, dur: 2.2, ap: 0.15 });
      au().ev.scrape(0.35);
      await L.shot({ pos: V(VX - 0.6, 1.9, 1.5), look: V(VX - 0.6, 0.0, 0.85), mm: 28, dur: 1.6, ap: 0.2 });
    });
    // 现实侧由玩家打手势：让乔伊斯临时选一串灯闪，再改最后一下的长短
    await patternPanel();
    await L.cine(async () => {
      const seq = W.pattern.slice(0, -1).split('').concat([W.last]);
      // 现实侧：乔伊斯面前的灯
      await L.shot({ pos: V(4.4, 1.2, 4.0), look: V(P.lamp[0], 0.75, P.lamp[1]), mm: 40, dur: 0.1, ap: 0.4 });
      W.jPt.copy(S.switchBox.position).add(V(0, 0, -0.05)); W.jR = 1;
      K.beat(seq.map(s => (s === 'L' ? '—' : '·')).join(' '), 3.5);
      await flash('j', seq); W.jR = 0;
      // 威尔头顶的旧灯重复了这次变动
      await L.shot({ pos: V(VX + 1.2, 0.5, 1.9), look: V(VX + 3.2, 2.3, 0.0), mm: 30, dur: 0.1, ap: 0.15 });
      will.faceYaw(Math.PI / 2 + 0.6); will.play('fear');
      await flash('w', seq);
      // 他循着灯挪到斑驳的器材清单前，虚弱地打出两短一长
      will.walkTo(VX + 3.1, -1.85, 0.5);
      await L.shot({ pos: V(VX + 1.6, 1.2, 0.6), look: V(VX + 3.2, 1.2, -2.3), mm: 35, dur: 2.4, ap: 0.2 });
      await L.until(() => !will.want || L.skipping); will.faceYaw(Math.PI);
      for (const s of ['S', 'S', 'L']) { W.wPt.copy(LM.list).add(V(0.2, -0.05, 0.12)); W.wR = 1; au().ev.knock(s === 'L' ? 0.8 : 0.45); await L.wait(s === 'L' ? 0.75 : 0.3); W.wR = 0.6; await L.wait(0.25); }
      W.wR = 0;
      // 乔伊斯面前的旧回路灯跟着闪
      await L.shot({ pos: V(4.4, 1.2, 4.0), look: V(P.lamp[0], 0.75, P.lamp[1]), mm: 45, dur: 0.1, ap: 0.4 });
      K.beat('· · —', 3); await flash('j', ['S', 'S', 'L']);
    });
    L.cp = 'mark';
  }
  function patternPanel() {
    const pats = [['SSL', '· · —（麦克的节拍）'], ['LSS', '— · ·'], ['SLS', '· — ·']];
    const { box, close } = K.panel(`<h3>打手势 · 让乔伊斯换一串灯闪</h3><div class="row"><div class="card"><b>1 · 选一串</b><div class="p"></div></div><div class="card"><b>2 · 最后一下</b><div class="l"></div></div></div><p class="msg">先选一串，再把最后一下改长或改短。</p>`);
    const msg = box.querySelector('.msg'), pr = box.querySelector('.p'), lr = box.querySelector('.l');
    let res; const done = new Promise(r => { res = r; });
    const choose = k => { W.pattern = k; pr.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === k)); msg.textContent = '最后一下呢 — 改长还是改短？'; };
    const last = k => { if (!W.pattern) { au().ev.tap(0.4); msg.textContent = '先选一串。'; return; } W.last = k; au().ev.tap(0.3); const seq = W.pattern.slice(0, -1) + k; msg.textContent = '乔伊斯会打：' + seq.split('').map(s => (s === 'L' ? '—' : '·')).join(' '); setTimeout(() => { close(); res(); }, 900); };
    pats.forEach(([k, t]) => { const b = document.createElement('button'); b.textContent = t; b.dataset.k = k; b.onclick = () => choose(k); pr.appendChild(b); });
    [['S', '改短 ·'], ['L', '改长 —']].forEach(([k, t]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => last(k); lr.appendChild(b); });
    L.patApi = { choose, last };
    return done;
  }
  // ---------------------------------------------------------------- 27C【可玩】缩到水面焦点：先认器材表上的「B 层」，再认立柱上的校徽
  async function beatMark(first) {
    L.phase = 'm27-C'; L.cp = 'mark';
    if (first) { au().fade('hum', 0.12, 2); await boot(L, api, 900); }
    W.inVision = true; fpOn();
    state.yaw = Math.atan2(-(LM.list.x - VCAM.x), -(LM.list.z - VCAM.z)) + 0.5; state.pitch = 0.05;
    L.objective('在画面里认出两个地标<br><small>先看器材表上的「B 层」，再看立柱上的校徽 · 准星对准按 E</small>');
    W.found = W.found.filter(x => x === 'list' || x === 'crest');
    const t0 = L.t;
    W.onE = () => {
      if (looking(LM.list, Math.cos(0.09), 8)) { if (!W.found.includes('list')) { W.found.push('list'); au().ev.tap(0.3); L.toast('器材清单 · B 层 · 下层储物'); } return; }
      if (looking(LM.crest, Math.cos(0.09), 8)) { if (!W.found.includes('list')) { L.hintFlash('先认器材表上写的是哪一层', 1.8); return; } if (!W.found.includes('crest')) { W.found.push('crest'); au().ev.tap(0.3); L.toast('立柱上的校徽 · 和找芭芭拉那次同一个'); } return; }
      L.hintFlash('准星对准器材表或校徽再按 E', 1.6);
    };
    await L.until(() => {
      const on = looking(LM.list, Math.cos(0.09), 8) || looking(LM.crest, Math.cos(0.09), 8);
      xh.className = 'xh on' + (on ? ' lock' : '');
      K.extraStrain = clamp((L.t - t0) / 40, 0, 0.6);
      if (L.t - t0 > 40) K.fail('在感知里待得太久 — 十一撑不住了', 'mark');
      return W.found.length >= 2;
    });
    W.onE = null; xh.className = 'xh'; L.objective('');
    fpOff();
    await L.cine(async () => {
      // 威尔已经把自己藏到离回路最近的暖风格栅边
      await L.shot({ pos: V(VX + 2.6, 0.75, 1.6), look: () => will.head(V()).add(V(0, -0.1, 0)), mm: 40, dur: 1.4, ap: 0.3 });
      // 摄影机留住他的粉笔路线和他望向脚步声的视线半秒
      au().ev.step(false, 0.4); au().ev.step(false, 0.35); will.faceYaw(-Math.PI / 2);
      await L.shot({ pos: V(VX - 0.2, 1.2, 1.9), look: V(VX + 0.4, 0.1, 0.7), mm: 30, dur: 0.6, ap: 0.2 });
      await L.shot({ pos: () => eleven.head(V()).add(V(0.5, 0.0, 0.6)), look: head(eleven), mm: 45, dur: 0.1, ap: 0.5 });
      W.inVision = false;
      await L.say('十一', '他看见了。学校下面，旧器材表的 B 层。');
    });
    K.extraStrain = 0;
    L.cp = 'call';
  }
  // ---------------------------------------------------------------- 27D【演出 10 秒】焦点从水中轮廓回到乔伊斯手上
  async function beatCall(first) {
    L.phase = 'm27-D'; L.cp = 'call';
    if (first) { await boot(L, api, 900); }
    W.inVision = false; fpOff();
    await L.cine(async () => {
      // 十一举手，乔伊斯立即关机
      eleven.overlay('wave_up');
      await L.shot({ pos: V(3.5, 1.15, 0.95), look: V(3.5, 0.5, 2.6), mm: 45, dur: 0.8, ap: 0.6, focus: 1.2 });
      joyce.face(P.radio[0], P.radio[1]);
      W.jPt.copy(S.knob.getWorldPosition(V())); await L.tween(0.4, k => { W.jR = k; });
      knobSet(0); au().ev.lockClick(); au().fade('hum', 0.02, 0.3);
      await L.shot({ pos: () => S.knob.getWorldPosition(V()).add(V(0.35, 0.25, -0.3)), look: () => S.knob.getWorldPosition(V()), mm: 70, dur: 0.8, ap: 0.8, focus: 0.45 });
      await L.tween(0.3, k => { W.jR = 1 - k; }); eleven.overlay(null);
      // 麦克把两处地标画到脱页的体育馆平面上
      W.mPt.copy(S.gymPlan.position).add(V(0.08, 0.02, -0.05)); await L.tween(0.4, k => { W.mR = k; });
      const g = S.gymPlanTex.image.getContext('2d'); g.strokeStyle = '#c01a10'; g.lineWidth = 5;
      g.beginPath(); g.arc(410, 120, 26, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#c01a10'; g.font = 'bold 22px "Microsoft YaHei"'; g.fillText('B 层', 380, 180);
      g.beginPath(); g.moveTo(250, 220); g.lineTo(270, 200); g.lineTo(290, 220); g.lineTo(270, 245); g.closePath(); g.stroke(); g.fillText('校徽柱', 230, 270);
      S.gymPlanTex.needsUpdate = true; au().ev.scrape(0.3);
      await L.shot({ pos: V(2.3, 1.15, 1.75), look: S.gymPlan.position.clone(), mm: 50, dur: 1.4, ap: 0.6, focus: 0.6 });
      await L.tween(0.3, k => { W.mR = 1 - k; });
      // 乔伊斯对着电话
      handset.visible = true;
      await L.shot({ pos: () => joyce.head(V()).add(V(-0.7, 0.0, -0.75)), look: head(joyce), mm: 45, dur: 0.1, ap: 0.5 });
      joyce.play('radio');
      await L.say('乔伊斯（对着电话）', '霍普，威尔在体育馆的另一边，B 层。我刚换了一个灯的节拍，他看见了，也回了麦克的节拍。他还在等我们。请把乔纳森也叫回来，他该知道威尔还活着。');
      await L.shot({ pos: V(1.4, 2.2, 0.7), look: V(3.8, 0.5, 2.9), mm: 24, dur: 1.8, ap: 0.08 });
    });
    L.fade(true, 900); await L.wait(1.0);
  }
  // ---------------------------------------------------------------- 每帧
  function update(dt) {
    S.update(dt, api.camera.position);
    if (W.fp && !W.inVision && L.phase === 'm27-A') {
      const d = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
      if (d) knobSet(W.knob + d * dt * 0.32);
      if (W.drift && W.tuned) { W.driftV = clamp((W.driftV || 0) + (Math.random() - 0.5) * dt * 0.5, -0.06, 0.06); knobSet(W.knob + W.driftV * dt); }
      W.inBandT = inBand() ? W.inBandT + dt : 0;
      K.meter(W.tuned ? '白噪（别让它跑偏）' : '白噪 — A / D 拧旋钮', W.knob, !inBand());
      W.stepT -= dt;
      if (W.knob > 0.04 && W.stepT <= 0) { W.stepT = 0.5; au().ev.static_(0.5); if (!inBand()) au().ev.snap(); }
      S.basinWater.material.opacity = 0.82 + (W.tuned ? Math.sin(L.t * 5) * 0.04 : 0);
    }
    if (handset.visible && JR.hand) { JR.hand.getWorldPosition(handset.position); handset.position.y += 0.02; reach(joyce, JR, joyce.head(V()).add(V(0.1, -0.03, 0.05)), 1, 'r'); }
    if (W.jR > 0.01) reach(joyce, JR, W.jPt, W.jR, 'r');
    if (W.mR > 0.01) reach(mike, MR, W.mPt, W.mR, 'r');
    if (W.eR > 0.01) reach(eleven, ER, W.ePt, W.eR, 'r');
    if (W.wR > 0.01) reach(will, WR, W.wPt, W.wR, 'r');
    K.postAnim();
  }

  L.start(api.from || 'tune');
  return L;
}

// 公共工具：D 批之后的关卡（lv-m28m33.js 等）共用同一套任务失败、念力、过肩镜头、动态分辨率、预热
export { makeKit, makeTpCam, handsFree, dynRes, guardShots, boot, prewarm, capRes, chain, views, head, off, reach, armRig, bone, turnBone, armIK, holdIn, tint, attachBand, goto, los2D, makeMarker, noseBlood, makeTorchMan, sees, angWrap };
